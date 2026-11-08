import { RuntimeSettingsValidationError } from "./errors.js";

export const MAX_STARTUP_URL_LENGTH = 8192;
export const RUNTIME_SETTINGS_REDACTION_PATHS = ["startupUrl"] as const;

export function parseStartupUrl(value: unknown): string | undefined {
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string" || value.length > MAX_STARTUP_URL_LENGTH || /[\u0000-\u001F\u007F\uD800-\uDFFF]/u.test(value)) {
    throw new RuntimeSettingsValidationError("Startup URL must be a bounded HTTP(S) URL.", ["startupUrl is invalid"], "startupUrl");
  }
  const text = value.trim();
  if (!text) return undefined;
  let url: URL;
  try { url = new URL(text); }
  catch { throw new RuntimeSettingsValidationError("Startup URL must be an absolute HTTP(S) URL.", ["startupUrl is invalid"], "startupUrl"); }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password || !/^https?:\/\//iu.test(text)) {
    throw new RuntimeSettingsValidationError("Startup URL requires HTTP(S), a host and no embedded credentials.", ["startupUrl is invalid"], "startupUrl");
  }
  if (url.href.length > MAX_STARTUP_URL_LENGTH) throw new RuntimeSettingsValidationError("Canonical startup URL exceeds its limit.", ["startupUrl is too long"], "startupUrl");
  return url.href;
}
