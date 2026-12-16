import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookmarkPlus,
  FileText,
  Loader2,
  PencilIcon,
  TrashIcon,
  UploadCloud,
} from "lucide-react";
import moment from "moment";
import { PageLayout } from "@/layouts";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Switch,
  Textarea,
} from "@/components";
import {
  ACCEPTED_FILE_TYPES,
  addDocument,
  deleteDocument,
  deleteSavedAnswer,
  isKnowledgeEnabled,
  KnowledgeDocument,
  listDocuments,
  listSavedAnswers,
  SavedAnswer,
  saveAnswer,
  setDocumentEnabled,
  setKnowledgeEnabled,
} from "@/lib/knowledge";
import { cn } from "@/lib/utils";

const formatSize = (chars: number) =>
  chars > 1000 ? `${Math.round(chars / 1000)}k characters` : `${chars} characters`;

type UploadStatus = { name: string; state: "working" | "done" | "error"; message?: string };

const Knowledge = () => {
  const [enabled, setEnabled] = useState(isKnowledgeEnabled());
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [answers, setAnswers] = useState<SavedAnswer[]>([]);
  const [uploads, setUploads] = useState<UploadStatus[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [editingId, setEditingId] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [d, a] = await Promise.all([listDocuments(), listSavedAnswers()]);
      setDocs(d);
      setAnswers(a);
    } catch (e) {
      console.error("Failed to load knowledge base", e);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setUploads(list.map((f) => ({ name: f.name, state: "working" })));
    // Process files in parallel; each PDF is one Gemini request.
    await Promise.all(
      list.map(async (file, i) => {
        try {
          await addDocument(file);
          setUploads((u) =>
            u.map((x, j) => (j === i ? { ...x, state: "done" } : x))
          );
        } catch (e) {
          setUploads((u) =>
            u.map((x, j) =>
              j === i
                ? {
                    ...x,
                    state: "error",
                    message: e instanceof Error ? e.message : String(e),
                  }
                : x
            )
          );
        }
      })
    );
    refresh();
  };

  const submitAnswer = async () => {
    setFormError(null);
    try {
      await saveAnswer(question, answer, editingId);
      setQuestion("");
      setAnswer("");
      setEditingId(undefined);
      refresh();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <PageLayout
      title="Knowledge"
      description="Files and saved answers HintAI uses to answer as you, mid-meeting. Searched locally in milliseconds."
      rightSlot={
        <div className="flex items-center gap-2">
          <Label htmlFor="knowledge-enabled" className="text-xs">
            Use in answers
          </Label>
          <Switch
            id="knowledge-enabled"
            checked={enabled}
            onCheckedChange={(v) => {
              setEnabled(v);
              setKnowledgeEnabled(v);
            }}
          />
        </div>
      }
    >
      {/* Documents */}
      <Card className="shadow-none border border-border/70 rounded-xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-md lg:text-lg">Documents</CardTitle>
          <CardDescription className="text-xs lg:text-sm">
            Resume, job description, notes, slides, code. PDFs and images are
            read once with your Gemini key; text files never leave your Mac.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFiles(e.dataTransfer.files);
            }}
            className={cn(
              "w-full rounded-xl border border-dashed p-6 flex flex-col items-center gap-2 text-sm text-muted-foreground",
              "transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.99]",
              dragOver
                ? "border-primary bg-primary/5"
                : "border-border hover:bg-muted/30"
            )}
          >
            <UploadCloud className="h-5 w-5" />
            <span>
              Drop files here or <span className="text-foreground underline">browse</span>
            </span>
            <span className="text-[11px]">PDF, PNG/JPG, TXT, MD, CSV, code · up to 18 MB each</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_TYPES}
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleFiles(e.target.files);
              e.target.value = "";
            }}
          />

          {uploads.length > 0 && (
            <ul className="space-y-1 text-xs">
              {uploads.map((u, i) => (
                <li key={i} className="flex items-center gap-2">
                  {u.state === "working" && <Loader2 className="h-3 w-3 animate-spin" />}
                  <span className="truncate">{u.name}</span>
                  <span
                    className={cn(
                      "shrink-0",
                      u.state === "error" && "text-destructive",
                      u.state === "done" && "text-green-600 dark:text-green-400",
                      u.state === "working" && "text-muted-foreground"
                    )}
                  >
                    {u.state === "working"
                      ? "reading…"
                      : u.state === "done"
                      ? "added"
                      : u.message}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {docs.length === 0 ? (
            <p className="text-xs text-muted-foreground">No documents yet.</p>
          ) : (
            <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
              {docs.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-3 py-2">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{d.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatSize(d.char_count)} · added {moment(d.created_at).fromNow()}
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(d.enabled)}
                    onCheckedChange={async (v) => {
                      await setDocumentEnabled(d.id, v);
                      refresh();
                    }}
                    aria-label={`Use ${d.name}`}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Delete document"
                    onClick={async () => {
                      await deleteDocument(d.id);
                      refresh();
                    }}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Saved answers */}
      <Card className="shadow-none border border-border/70 rounded-xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-md lg:text-lg">Saved answers</CardTitle>
          <CardDescription className="text-xs lg:text-sm">
            When a question like one of these comes up, your answer appears
            instantly, before the model replies. Save any response with the
            bookmark button on the overlay too.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Input
              placeholder="Question, e.g. Tell me about yourself"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="h-10"
            />
            <Textarea
              placeholder="Your answer, in your own words"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              className="min-h-24"
            />
            <div className="flex items-center gap-2">
              <Button onClick={submitAnswer} className="h-9">
                <BookmarkPlus className="h-4 w-4" />
                {editingId ? "Update answer" : "Save answer"}
              </Button>
              {editingId && (
                <Button
                  variant="ghost"
                  className="h-9"
                  onClick={() => {
                    setEditingId(undefined);
                    setQuestion("");
                    setAnswer("");
                  }}
                >
                  Cancel
                </Button>
              )}
              {formError && <p className="text-xs text-destructive">{formError}</p>}
            </div>
          </div>

          {answers.length === 0 ? (
            <p className="text-xs text-muted-foreground">No saved answers yet.</p>
          ) : (
            <ul className="space-y-2">
              {answers.map((a) => (
                <li
                  key={a.id}
                  className="rounded-lg border border-border/60 px-3 py-2"
                >
                  <div className="flex items-start gap-2">
                    <p className="flex-1 text-sm font-medium">{a.question}</p>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      title="Edit"
                      onClick={() => {
                        setEditingId(a.id);
                        setQuestion(a.question);
                        setAnswer(a.answer);
                      }}
                    >
                      <PencilIcon className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      title="Delete"
                      onClick={async () => {
                        await deleteSavedAnswer(a.id);
                        refresh();
                      }}
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground line-clamp-3">
                    {a.answer}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </PageLayout>
  );
};

export default Knowledge;
