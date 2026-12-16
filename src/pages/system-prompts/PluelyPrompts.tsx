import { useState, useEffect } from "react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Header,
} from "@/components";
import { CheckCircle2, BotIcon } from "lucide-react";
import { useApp } from "@/contexts";
import { safeLocalStorage } from "@/lib";
import { STORAGE_KEYS } from "@/config";

interface LocalStarterPrompt {
  title: string;
  prompt: string;
  modelId: string;
  modelName: string;
}

const LOCAL_STARTER_PROMPTS: LocalStarterPrompt[] = [
  {
    title: "Interview Copilot",
    prompt:
      "You are an expert technical and behavioral interview assistant. Give concise, structured, directly usable answers with key talking points first, followed by brief examples or code when relevant.",
    modelId: "gemini-3.5-flash-lite",
    modelName: "Gemini 3.5 Flash Lite",
  },
  {
    title: "Live Meeting Assistant",
    prompt:
      "You are listening to a live meeting. Provide immediate, succinct suggestions, answer questions posed in the conversation, clarify technical terms, and highlight action items concisely.",
    modelId: "gemini-3.5-flash-lite",
    modelName: "Gemini 3.5 Flash Lite",
  },
  {
    title: "Code & Debug Helper",
    prompt:
      "You are a senior software engineer helping debug code and screenshots. Identify the root cause quickly, show the exact minimal fix in a fenced code block, and explain why concisely.",
    modelId: "gemini-pro-latest",
    modelName: "Gemini Pro Latest",
  },
  {
    title: "Screen Reader & Analyst",
    prompt:
      "Analyze the attached screenshot directly and accurately. Summarize what is shown, answer any visible question or problem step-by-step, and keep the explanation crisp.",
    modelId: "gemini-3.5-flash-lite",
    modelName: "Gemini 3.5 Flash Lite",
  },
];

const SELECTED_PLUELY_PROMPT_STORAGE_KEY = "selected_pluely_prompt";

export const PluelyPrompts = () => {
  const { setSystemPrompt } = useApp();
  const [selectedPrompt, setSelectedPrompt] =
    useState<LocalStarterPrompt | null>(() => {
      const stored = safeLocalStorage.getItem(
        SELECTED_PLUELY_PROMPT_STORAGE_KEY
      );
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch {
          return null;
        }
      }
      return null;
    });

  useEffect(() => {
    const checkUserPromptSelection = () => {
      const userSelectedPromptId = safeLocalStorage.getItem(
        STORAGE_KEYS.SELECTED_SYSTEM_PROMPT_ID
      );
      if (userSelectedPromptId) {
        setSelectedPrompt(null);
      }
    };

    checkUserPromptSelection();

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.SELECTED_SYSTEM_PROMPT_ID) {
        checkUserPromptSelection();
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  const handleSelectPrompt = (prompt: LocalStarterPrompt) => {
    setSystemPrompt(prompt.prompt);
    setSelectedPrompt(prompt);
    safeLocalStorage.removeItem(STORAGE_KEYS.SELECTED_SYSTEM_PROMPT_ID);
    safeLocalStorage.setItem(STORAGE_KEYS.SYSTEM_PROMPT, prompt.prompt);
    safeLocalStorage.setItem(
      SELECTED_PLUELY_PROMPT_STORAGE_KEY,
      JSON.stringify(prompt)
    );
  };

  const isPromptSelected = (prompt: LocalStarterPrompt) => {
    return (
      selectedPrompt?.title === prompt.title &&
      selectedPrompt?.modelId === prompt.modelId
    );
  };

  return (
    <div className="space-y-4 mt-6">
      <div className="flex items-start justify-between gap-3 border-t border-input/50 pt-6">
        <Header
          title="Starter Prompts"
          description="Pre-configured local prompts ready for Ask and Listen modes."
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 pb-4">
        {LOCAL_STARTER_PROMPTS.map((prompt, index) => {
          const isSelected = isPromptSelected(prompt);
          return (
            <Card
              key={`${prompt.title}-${index}`}
              className={`relative border lg:border-2 shadow-none p-4 pb-10 gap-0 group transition-all hover:shadow-sm cursor-pointer ${
                isSelected
                  ? "!bg-primary/5 dark:!bg-primary/10 border-primary"
                  : "!bg-black/5 dark:!bg-white/5 border-transparent"
              }`}
              onClick={() => handleSelectPrompt(prompt)}
            >
              {isSelected && (
                <CheckCircle2 className="size-5 text-green-500 flex-shrink-0 absolute top-2 right-2" />
              )}
              <CardHeader className="p-0 pb-0 select-none">
                <div className="flex items-start justify-between gap-2 relative">
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-[10px] text-base line-clamp-1 flex-1 pr-3">
                        {prompt.title}
                      </CardTitle>
                    </div>
                    <CardDescription className="h-14 line-clamp-3 text-xs leading-relaxed">
                      {prompt.prompt}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <div className="absolute bottom-2 left-4 w-full flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] lg:text-xs text-muted-foreground select-none">
                  <BotIcon className="size-3" />
                  <span className="line-clamp-1 max-w-[180px]">
                    {prompt.modelName}
                  </span>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
