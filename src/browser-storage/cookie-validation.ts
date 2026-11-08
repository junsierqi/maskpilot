import { BrowserStorageError } from "./errors.js";
import type { BrowserCookie, CookieSameSite } from "./model.js";

export function parseLiveCookies(input: unknown): readonly BrowserCookie[] {
  if (!Array.isArray(input) || input.length > 500) {
    throw new BrowserStorageError("Cookie import requires an array with at most 500 entries.", ["cookies must be a bounded array"]);
  }
  return input.map((entry, index) => {
    const fail = (field: string): never => { throw new BrowserStorageError(`Cookie row ${index + 1} has an invalid ${field}.`, [`cookies[${index}].${field}`]); };
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail("object");
    const cookie = entry as Record<string, unknown>;
    if (cookie.partitionKey !== undefined) fail("partitionKey");
    if (typeof cookie.name !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/u.test(cookie.name) || cookie.name.length > 256) fail("name");
    if (typeof cookie.value !== "string" || /[\x00-\x1f\x7f;]/u.test(cookie.value) || new TextEncoder().encode(cookie.value).byteLength > 4096) fail("value");
    for (const key of ["secure", "httpOnly"]) if (cookie[key] !== undefined && typeof cookie[key] !== "boolean") fail(key);
    if (cookie.sameSite !== undefined && !["Strict", "Lax", "None"].includes(String(cookie.sameSite))) fail("sameSite");
    if (cookie.sameSite === "None" && cookie.secure !== true) fail("sameSite");
    let url: string | undefined;
    if (cookie.url !== undefined) {
      if (typeof cookie.url !== "string") fail("url");
      try {
        const parsed = new URL(cookie.url as string);
        if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || !parsed.hostname) fail("url");
        url = parsed.href;
      } catch { fail("url"); }
    }
    const domain = cookie.domain === undefined ? undefined : typeof cookie.domain === "string" ? cookie.domain.trim().toLowerCase() : fail("domain");
    if (domain !== undefined && (!/^\.?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u.test(domain) || domain.length > 253 || domain.includes(".."))) fail("domain");
    if (!url && !domain) fail("domain or url");
    if (url && domain && new URL(url).hostname !== domain.replace(/^\./u, "") && !new URL(url).hostname.endsWith(`.${domain.replace(/^\./u, "")}`)) fail("domain");
    const path = cookie.path ?? "/";
    if (typeof path !== "string" || !path.startsWith("/") || /[\x00-\x1f\x7f;]/u.test(path) || path.endsWith(" ") || path.length > 1024) fail("path");
    let expires: number | undefined;
    if (cookie.expires !== undefined && cookie.expires !== "" && cookie.expires !== "session" && cookie.expires !== -1) {
      expires = typeof cookie.expires === "number" ? cookie.expires : typeof cookie.expires === "string" ? (/^\d+(?:\.\d+)?$/u.test(cookie.expires) ? Number(cookie.expires) : Date.parse(cookie.expires) / 1000) : NaN;
      if (!Number.isFinite(expires) || expires < 0 || expires > 253402300799) fail("expires");
    }
    if ((cookie.name as string).startsWith("__Secure-") && cookie.secure !== true) fail("secure");
    if ((cookie.name as string).startsWith("__Host-") && (cookie.secure !== true || domain || path !== "/" || !url?.startsWith("https:"))) fail("host prefix");
    return { name: cookie.name as string, value: cookie.value as string, domain, url, path: path as string, expires,
      secure: cookie.secure as boolean | undefined, httpOnly: cookie.httpOnly as boolean | undefined, sameSite: cookie.sameSite as CookieSameSite | undefined };
  });
}
