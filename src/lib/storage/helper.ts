import { stripKeychainKey } from "./local-keys";

// Provider selections whose API keys must never be written to localStorage.
const KEY_STRIPPED = new Set([
  "curl_selected_ai_provider",
  "curl_selected_stt_provider",
]);

export const safeLocalStorage = {
  getItem: (key: string): string | null => {
    if (typeof window === "undefined") return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        key,
        KEY_STRIPPED.has(key) ? stripKeychainKey(value) : value
      );
    } catch {}
  },
  removeItem: (key: string): void => {
    if (typeof window === "undefined") return;
    try {
      localStorage.removeItem(key);
    } catch {}
  },
};
