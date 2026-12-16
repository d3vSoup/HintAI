import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyIcon,
  LoaderIcon,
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
  Switch,
} from "@/components";
import { STORAGE_KEYS } from "@/config";
import { safeLocalStorage } from "@/lib";

const GEMINI_MODELS = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite (Fast, Recommended)" },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash" },
  { id: "gemini-flash-latest", label: "Gemini Flash Latest" },
  { id: "gemini-pro-latest", label: "Gemini Pro Latest" },
];

export const PluelyApiSetup = () => {
  const {
    selectedAIProvider,
    onSetSelectedAIProvider,
    selectedSttProvider,
    onSetSelectedSttProvider,
  } = useApp();

  const existingKey =
    selectedAIProvider?.provider === "gemini"
      ? selectedAIProvider?.variables?.api_key || ""
      : "";
  const existingModel =
    selectedAIProvider?.provider === "gemini" &&
    selectedAIProvider?.variables?.model
      ? selectedAIProvider.variables.model
      : "gemini-3.5-flash-lite";

  const [apiKey, setApiKey] = useState(existingKey);
  const [model, setModel] = useState(existingModel);
  const [customModel, setCustomModel] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [applyToStt, setApplyToStt] = useState(true);
  const [isTesting, setIsTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (selectedAIProvider?.provider === "gemini") {
      setApiKey(selectedAIProvider.variables?.api_key || "");
      const m = selectedAIProvider.variables?.model || "gemini-3.5-flash-lite";
      if (GEMINI_MODELS.some((g) => g.id === m)) {
        setModel(m);
        setCustomModel("");
      } else {
        setModel("custom");
        setCustomModel(m);
      }
    }
  }, [selectedAIProvider]);

  const resolvedModel =
    model === "custom" ? customModel.trim() || "gemini-3.5-flash-lite" : model;

  const isConfigured = Boolean(
    selectedAIProvider?.provider === "gemini" &&
      selectedAIProvider?.variables?.api_key?.trim()
  );

  const saveGeminiConfig = (keyToSave: string, modelToSave: string) => {
    const trimmedKey = keyToSave.trim();
    const aiConfig = {
      provider: "gemini",
      variables: {
        api_key: trimmedKey,
        model: modelToSave,
      },
    };
    onSetSelectedAIProvider(aiConfig);
    safeLocalStorage.setItem(
      STORAGE_KEYS.SELECTED_AI_PROVIDER,
      JSON.stringify(aiConfig)
    );

    if (applyToStt) {
      const sttConfig = {
        provider: "gemini-stt",
        variables: {
          api_key: trimmedKey,
          model: modelToSave,
        },
      };
      onSetSelectedSttProvider(sttConfig);
      safeLocalStorage.setItem(
        STORAGE_KEYS.SELECTED_STT_PROVIDER,
        JSON.stringify(sttConfig)
      );
    }

    invoke("save_local_gemini_config", {
      apiKey: trimmedKey,
      model: modelToSave,
    }).catch(() => {});
  };

  const handleSave = async () => {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
      setError("Please enter your Gemini API key");
      setSuccess(null);
      return;
    }

    setIsTesting(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          resolvedModel
        )}?key=${encodeURIComponent(trimmedKey)}`
      );

      if (!response.ok) {
        let message = `Gemini API returned ${response.status}`;
        try {
          const errJson = await response.json();
          if (errJson?.error?.message) {
            message = errJson.error.message;
          }
        } catch {
          // Ignore JSON parse error
        }
        setError(message);
        return;
      }

      saveGeminiConfig(trimmedKey, resolvedModel);
      setSuccess(
        `Saved! Gemini (${resolvedModel}) is active locally${
          applyToStt ? " for both Ask and Listen/Voice modes" : ""
        }.`
      );
    } catch (err) {
      // Save locally anyway in case user is offline or behind a proxy
      saveGeminiConfig(trimmedKey, resolvedModel);
      setSuccess(
        `Saved locally (${resolvedModel}). Note: network check could not reach Google API (${
          err instanceof Error ? err.message : "offline"
        }).`
      );
    } finally {
      setIsTesting(false);
    }
  };

  const handleClear = () => {
    setApiKey("");
    saveGeminiConfig("", resolvedModel);
    setError(null);
    setSuccess("Gemini API key cleared.");
  };

  return (
    <Card className="shadow-none border border-border/70 rounded-xl">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="text-md lg:text-lg flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              Gemini API Configuration (Free Local Mode)
            </CardTitle>
            <CardDescription className="text-xs lg:text-sm">
              Your Gemini API key stays strictly on this device. All Pluely
              features — transparent overlay, screen capture, shortcuts, and
              audio transcription — are unlocked locally.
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

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label className="text-xs lg:text-sm font-medium">
            Gemini API Key
          </Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                type={showKey ? "text" : "password"}
                placeholder="AIzaSy..."
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setError(null);
                  setSuccess(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleSave();
                  }
                }}
                className="h-10 pr-10 border-1 border-input/50 focus:border-primary/50"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowKey((prev) => !prev)}
                className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8"
                title={showKey ? "Hide key" : "Show key"}
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </Button>
            </div>

            <Button
              onClick={handleSave}
              disabled={isTesting || !apiKey.trim()}
              className="h-10 px-4"
            >
              {isTesting ? (
                <>
                  <LoaderIcon className="h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <KeyIcon className="h-4 w-4" />
                  Save Key
                </>
              )}
            </Button>

            {isConfigured && (
              <Button
                variant="destructive"
                size="icon"
                onClick={handleClear}
                className="h-10 w-10 shrink-0"
                title="Remove Gemini API Key"
              >
                <TrashIcon className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-xs lg:text-sm font-medium">
              Gemini Model
            </Label>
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
                <SelectItem value="custom">Custom model ID...</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {model === "custom" ? (
            <div className="space-y-2">
              <Label className="text-xs lg:text-sm font-medium">
                Custom Model ID
              </Label>
              <Input
                placeholder="e.g., gemini-2.5-flash-lite"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                className="h-10 border-1 border-input/50"
              />
            </div>
          ) : (
            <div className="flex items-center justify-between p-3 rounded-xl border border-border/60 bg-muted/20">
              <div className="space-y-0.5 pr-2">
                <Label className="text-xs lg:text-sm font-medium">
                  Use for Voice &amp; Listen Mode (STT)
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Transcribe mic and system audio with the same Gemini key
                </p>
              </div>
              <Switch
                checked={applyToStt}
                onCheckedChange={setApplyToStt}
                aria-label="Use Gemini for Speech-to-Text"
              />
            </div>
          )}
        </div>

        {model === "custom" && (
          <div className="flex items-center justify-between p-3 rounded-xl border border-border/60 bg-muted/20">
            <div className="space-y-0.5 pr-2">
              <Label className="text-xs lg:text-sm font-medium">
                Use for Voice &amp; Listen Mode (STT)
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Current STT provider:{" "}
                {selectedSttProvider?.provider || "gemini-stt"}
              </p>
            </div>
            <Switch
              checked={applyToStt}
              onCheckedChange={setApplyToStt}
              aria-label="Use Gemini for Speech-to-Text"
            />
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive">
            {error}
          </div>
        )}

        {success && (
          <div className="p-3 rounded-lg border border-green-500/30 bg-green-500/10 text-xs text-green-700 dark:text-green-400">
            {success}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
