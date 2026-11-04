import { assertReadOnlyBrowserQuery } from "./browser-query.js";

export const PROFILE_BROWSER_ACTION_LIMITS = { selector: 2048, text: 65536, expression: 8192, url: 8192, timeoutMs: 30000 } as const;

export type ProfileBrowserAction =
  | { readonly action: "listPages" | "pageState" | "listDownloads" }
  | { readonly action: "screenshot"; readonly fullPage: boolean }
  | { readonly action: "navigate"; readonly url: string }
  | { readonly action: "waitForSelector"; readonly selector: string; readonly timeoutMs: number }
  | { readonly action: "click"; readonly selector: string }
  | { readonly action: "type"; readonly selector: string; readonly text: string }
  | { readonly action: "evaluateJson"; readonly expression: string };

export interface ProfileBrowserActionIntent {
  readonly profileId: string;
  readonly action: ProfileBrowserAction;
  readonly requestedAt: Date;
}

export interface ProfileBrowserActionResult {
  readonly action: ProfileBrowserAction["action"];
  readonly status: "completed" | "failed";
  readonly data?: Record<string, unknown>;
  readonly code?: string;
  readonly message?: string;
}

export class ProfileBrowserActionError extends Error {
  constructor(message: string, readonly kind: "invalid" | "unavailable" = "invalid") {
    super(message);
    this.name = "ProfileBrowserActionError";
  }
}

export function parseProfileBrowserAction(input: unknown): ProfileBrowserAction {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ProfileBrowserActionError("Browser action must be an object.");
  }
  const value = input as Record<string, unknown>;
  const fields: Readonly<Record<string, readonly string[]>> = {
    listPages: [], pageState: [], listDownloads: [], screenshot: ["fullPage"], navigate: ["url"],
    waitForSelector: ["selector", "timeoutMs"], click: ["selector"], type: ["selector", "text"], evaluateJson: ["expression"]
  };
  if (typeof value.action !== "string" || !Object.hasOwn(fields, value.action)) {
    throw new ProfileBrowserActionError("Browser action is unsupported.");
  }
  if (Object.keys(value).some(key => key !== "action" && !fields[value.action as string].includes(key))) {
    throw new ProfileBrowserActionError("Browser action contains unsupported fields.");
  }
  const text = (key: string, maximum: number, empty = false): string => {
    const item = value[key];
    if (typeof item !== "string" || (!empty && !item.trim()) || item.length > maximum || item.includes("\0")) {
      throw new ProfileBrowserActionError(`Browser action ${key} is invalid or exceeds its limit.`);
    }
    return item;
  };
  switch (value.action) {
    case "listPages": case "pageState": case "listDownloads": return { action: value.action };
    case "screenshot":
      if (value.fullPage !== undefined && typeof value.fullPage !== "boolean") throw new ProfileBrowserActionError("Browser action fullPage must be boolean.");
      return { action: "screenshot", fullPage: value.fullPage === true };
    case "navigate": {
      let url: URL;
      try { url = new URL(text("url", PROFILE_BROWSER_ACTION_LIMITS.url)); }
      catch { throw new ProfileBrowserActionError("Browser navigation requires a valid HTTP or HTTPS URL."); }
      if (!/^https?:$/u.test(url.protocol) || url.username || url.password) {
        throw new ProfileBrowserActionError("Browser navigation requires HTTP or HTTPS without embedded credentials.");
      }
      return { action: "navigate", url: url.href };
    }
    case "waitForSelector":
      if (!Number.isInteger(value.timeoutMs) || (value.timeoutMs as number) < 0 || (value.timeoutMs as number) > PROFILE_BROWSER_ACTION_LIMITS.timeoutMs) {
        throw new ProfileBrowserActionError(`Browser action timeoutMs must be an integer between 0 and ${PROFILE_BROWSER_ACTION_LIMITS.timeoutMs}.`);
      }
      return { action: "waitForSelector", selector: text("selector", PROFILE_BROWSER_ACTION_LIMITS.selector), timeoutMs: value.timeoutMs as number };
    case "click": return { action: "click", selector: text("selector", PROFILE_BROWSER_ACTION_LIMITS.selector) };
    case "type": return { action: "type", selector: text("selector", PROFILE_BROWSER_ACTION_LIMITS.selector), text: text("text", PROFILE_BROWSER_ACTION_LIMITS.text, true) };
    case "evaluateJson": {
      const expression = text("expression", PROFILE_BROWSER_ACTION_LIMITS.expression);
      try { assertReadOnlyBrowserQuery(expression); }
      catch { throw new ProfileBrowserActionError("Browser JSON queries allow only bounded native reads and JSON expressions."); }
      return { action: "evaluateJson", expression };
    }
    default: throw new ProfileBrowserActionError("Browser action is unsupported.");
  }
}
