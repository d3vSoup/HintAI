import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyIcon,
  LoaderIcon,
  Mic,
  Sparkles,
  TrashIcon,
} from "lucide-react";
import { useApp } from "@/contexts";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components";
import { getLocalKeys, refreshLocalKeys } from "@/lib/storage";

const GEMINI_MODELS = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (fastest, recommended)" },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash (smarter, a bit slower)" },
  { id: "gemini-flash-latest", label: "Gemini Flash (latest alias)" },
  { id: "gemini-pro-latest", label: "Gemini Pro (latest alias, slowest)" },
];

type SttEngine = "gemini-stt" | "elevenlabs-stt";

const ELEVENLABS_MODEL = "scribe_v2";

const SecretInput = ({
  value,
  onChange,
  placeholder,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onEnter: () => void;
}) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative flex-1">
      <Input
        type={show ? "text" : "password"}
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onEnter()}
        className="h-10 pr-10 border-1 border-input/50 focus:border-primary/50 font-mono text-xs"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setShow((p) => !p)}
        className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8"
        title={show ? "Hide key" : "Show key"}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </Button>
    </div>
  );
};

export const PluelyApiSetup = () => {
  const {
    selectedAIProvider,
    onSetSelectedAIProvider,
    selectedSttProvider,
    onSetSelectedSttProvider,
  } = useApp();

  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("gemini-3.5-flash-lite");
  const [customModel, setCustomModel] = useState("");
  const [sttEngine, setSttEngine] = useState<SttEngine>("gemini-stt");
  const [elevenKey, setElevenKey] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Load current values (keys come from the Keychain, not localStorage).
  useEffect(() => {
    refreshLocalKeys().then((keys) => {
      setApiKey(keys.gemini || "");
      setElevenKey(keys.elevenlabs || "");
      const m =
        keys.model ||
        (selectedAIProvider?.provider === "gemini"
          ? selectedAIProvider.variables?.model
          : "") ||
        "gemini-3.5-flash-lite";
      if (GEMINI_MODELS.some((g) => g.id === m)) {
        setModel(m);
      } else {
        setModel("custom");
        setCustomModel(m);
      }
      const engine =
        (keys.sttProvider as SttEngine) ||
        (selectedSttProvider?.provider === "elevenlabs-stt"
          ? "elevenlabs-stt"
          : "gemini-stt");
      setSttEngine(engine);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolvedModel =
    model === "custom" ? customModel.trim() || "gemini-3.5-flash-lite" : model;

  const isConfigured = Boolean(
    selectedAIProvider?.provider === "gemini" &&
      selectedAIProvider?.variables?.api_key?.trim()
  );

  const clearMessages = () => {
    setError(null);
    setSuccess(null);
  };

  /** Save keys to the Keychain first, then update in-memory provider state. */
  const persist = async (geminiKey: string, eleven: string) => {
    await invoke("save_local_gemini_config", {
      apiKey: geminiKey,
      model: resolvedModel,
      elevenlabsApiKey: eleven,
      sttProvider: sttEngine,
    });
    await refreshLocalKeys();

    onSetSelectedAIProvider({
      provider: "gemini",
      variables: { api_key: geminiKey, model: resolvedModel },
    });

    if (sttEngine === "elevenlabs-stt" && eleven) {
      onSetSelectedSttProvider({
        provider: "elevenlabs-stt",
        variables: { api_key: eleven, model: ELEVENLABS_MODEL },
      });
    } else {
      onSetSelectedSttProvider({
        provider: "gemini-stt",
        variables: { api_key: geminiKey, model: resolvedModel },
      });
    }
  };

  const verifyGemini = async (key: string): Promise<string | null> => {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          resolvedModel
        )}`,
        { headers: { "x-goog-api-key": key } }
      );
      if (res.ok) return null;
      try {
        const j = await res.json();
        return j?.error?.message || `Gemini API returned ${res.status}`;
      } catch {
        return `Gemini API returned ${res.status}`;
      }
    } catch {
      return null; // Offline: save anyway.
    }
  };

  const handleSave = async () => {
    const key = apiKey.trim();
    const eleven = elevenKey.trim();
    clearMessages();
    if (!key) {
      setError("Please enter your Gemini API key.");
      return;
    }
    if (sttEngine === "elevenlabs-stt" && !eleven) {
      setError("Enter your ElevenLabs API key, or switch speech-to-text to Gemini.");
      return;
    }
    setIsSaving(true);
    try {
      const problem = await verifyGemini(key);
      if (problem) {
        setError(problem);
        return;
      }
      await persist(key, eleven);
      setSuccess(
        `Saved to your macOS Keychain. Answers: ${resolvedModel}. Speech-to-text: ${
          sttEngine === "elevenlabs-stt" ? "ElevenLabs Scribe v2" : "Gemini"
        }.`
      );
    } catch (err) {
      setError(
        `Could not save: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = async () => {
    clearMessages();
    setApiKey("");
    try {
      await persist("", getLocalKeys().elevenlabs || elevenKey.trim());
      setSuccess("Gemini API key removed from this Mac.");
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <Card className="shadow-none border border-border/70 rounded-xl">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="text-md lg:text-lg flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              Your keys
            </CardTitle>
            <CardDescription className="text-xs lg:text-sm">
              Keys are stored in the macOS Keychain and only ever sent to
              Google (and ElevenLabs, if you choose it). No telemetry, no
              account, no update server.
            </CardDescription>
          </div>
          {isConfigured && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-green-600 dark:text-green-400 bg-green-500/10 border border-green-500/20 px-2.5 py-1 rounded-full shrink-0">
              <CheckCircle2 className="size-3.5" />
              Active
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label className="text-xs lg:text-sm font-medium">Gemini API key</Label>
          <div className="flex gap-2">
            <SecretInput
              value={apiKey}
              placeholder="AIzaSy..."
              onChange={(v) => {
                setApiKey(v);
                clearMessages();
              }}
              onEnter={handleSave}
            />
            {isConfigured && (
              <Button
                variant="destructive"
                size="icon"
                onClick={handleClear}
                className="h-10 w-10 shrink-0"
                title="Remove Gemini API key"
              >
                <TrashIcon className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-xs lg:text-sm font-medium">Answer model</Label>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger className="w-full h-10 border-1 border-input/50">
                <SelectValue placeholder="Choose Gemini model" />
              </SelectTrigger>
              <SelectContent>
                {GEMINI_MODELS.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.label}
                  </SelectItem>
                ))}
                <SelectItem value="custom">Custom model ID…</SelectItem>
              </SelectContent>
            </Select>
            {model === "custom" && (
              <Input
                placeholder="e.g. gemini-3.1-flash-lite"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                className="h-10 border-1 border-input/50"
              />
            )}
          </div>

          <div className="space-y-2">
            <Label className="text-xs lg:text-sm font-medium flex items-center gap-1.5">
              <Mic className="size-3.5" /> Speech-to-text
            </Label>
            <Select
              value={sttEngine}
              onValueChange={(v) => {
                setSttEngine(v as SttEngine);
                clearMessages();
              }}
            >
              <SelectTrigger className="w-full h-10 border-1 border-input/50">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="gemini-stt">
                  Gemini (same key, free tier)
                </SelectItem>
                <SelectItem value="elevenlabs-stt">
                  ElevenLabs Scribe v2 (most accurate)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {sttEngine === "elevenlabs-stt" && (
          <div className="space-y-2">
            <Label className="text-xs lg:text-sm font-medium">
              ElevenLabs API key
            </Label>
            <SecretInput
              value={elevenKey}
              placeholder="sk_..."
              onChange={(v) => {
                setElevenKey(v);
                clearMessages();
              }}
              onEnter={handleSave}
            />
            <p className="text-[11px] text-muted-foreground">
              ElevenLabs bills transcription per hour of audio; its free tier
              has a monthly limit.
            </p>
          </div>
        )}

        <div className="flex items-center gap-3">
          <Button
            onClick={handleSave}
            disabled={isSaving || !apiKey.trim()}
            className="h-10 px-5"
          >
            {isSaving ? (
              <>
                <LoaderIcon className="h-4 w-4 animate-spin" />
                Verifying…
              </>
            ) : (
              <>
                <KeyIcon className="h-4 w-4" />
                Save
              </>
            )}
          </Button>
          {error && <p className="text-xs text-destructive">{error}</p>}
          {success && (
            <p className="text-xs text-green-700 dark:text-green-400">
              {success}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
