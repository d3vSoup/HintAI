import { useState } from "react";
import { BookmarkCheck, BookmarkPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveAnswer } from "@/lib/knowledge";

type Props = {
  question: string;
  answer: string;
};

const SAVED_PREFIX = /^\*\*Saved answer\*\*\s*/;

/** Save the current question + answer to the knowledge base for instant reuse. */
export function SaveAnswerButton({ question, answer }: Props) {
  const [state, setState] = useState<"idle" | "saved" | "error">("idle");
  const canSave = Boolean(question?.trim() && answer?.trim());

  const onSave = async () => {
    if (!canSave) return;
    try {
      await saveAnswer(question, answer.replace(SAVED_PREFIX, ""));
      setState("saved");
    } catch {
      setState("error");
    }
    setTimeout(() => setState("idle"), 1600);
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-6 w-6"
      disabled={!canSave}
      onClick={onSave}
      aria-label="Save answer for reuse"
      title={
        state === "error"
          ? "Could not save"
          : "Save answer: HintAI will show it instantly next time this question comes up"
      }
    >
      {state === "saved" ? (
        <BookmarkCheck className="h-4 w-4 text-green-500" />
      ) : (
        <BookmarkPlus
          className={state === "error" ? "h-4 w-4 text-destructive" : "h-4 w-4"}
        />
      )}
    </Button>
  );
}
