import { invoke } from "@tauri-apps/api/core";

/**
 * API keys for these providers are kept in the macOS Keychain (via Rust),
 * never in localStorage. Each window keeps them in memory only.
 */
const KEYCHAIN_SOURCE: Record<string, "gemini" | "elevenlabs"> = {
  gemini: "gemini",
  "gemini-stt": "gemini",
  "elevenlabs-stt": "elevenlabs",
};

export const isKeychainProvider = (provider?: string) =>
  Boolean(provider && KEYCHAIN_SOURCE[provider]);

export type LocalKeys = {
  gemini?: string;
  elevenlabs?: string;
  model?: string;
  sttProvider?: string;
};

let cache: LocalKeys = {};

const clean = (v?: string | null) => (v && v.trim() ? v.trim() : undefined);

export async function refreshLocalKeys(): Promise<LocalKeys> {
  try {
    const c = await invoke<{
      api_key?: string;
      model?: string;
      elevenlabs_api_key?: string;
      stt_provider?: string;
    }>("get_local_gemini_config");
    cache = {
      gemini: clean(c?.api_key),
      elevenlabs: clean(c?.elevenlabs_api_key),
      model: clean(c?.model),
      sttProvider: clean(c?.stt_provider),
    };
  } catch {
    // Not running inside Tauri, or config unreadable: keep the last cache.
  }
  return cache;
}

export const getLocalKeys = () => cache;

type ProviderCfg = { provider: string; variables: Record<string, string> };

/** Fill in api_key from the Keychain cache when the config has none. */
export function withKeychainKey<T extends ProviderCfg>(cfg: T): T {
  const source = cfg?.provider ? KEYCHAIN_SOURCE[cfg.provider] : undefined;
  if (!source) return cfg;
  if (cfg.variables?.api_key?.trim()) return cfg;
  const key = cache[source];
  if (!key) return cfg;
  return { ...cfg, variables: { ...(cfg.variables || {}), api_key: key } };
}

/** Remove api_key from a serialized provider selection before persisting it. */
export function stripKeychainKey(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      isKeychainProvider(parsed.provider) &&
      parsed.variables &&
      "api_key" in parsed.variables
    ) {
      const { api_key: _omit, ...rest } = parsed.variables;
      return JSON.stringify({ ...parsed, variables: rest });
    }
  } catch {
    // Not JSON: store as-is.
  }
  return raw;
}
