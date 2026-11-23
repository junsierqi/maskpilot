import { BrowserStorageError } from "./errors.js";
import type { BrowserCookie, CookieSameSite } from "./model.js";

const knownCookieFields = new Set(["name", "value", "domain", "url", "path", "secure", "httpOnly", "sameSite", "expires", "partitionKey", "priority", "sameParty", "sourceScheme", "sourcePort"]);

export function assertKnownBrowserCookieAttributes(cookies: readonly unknown[]): void {
  for (const cookie of cookies) if (!cookie || typeof cookie !== "object" || Array.isArray(cookie) || Object.keys(cookie).some(key => !knownCookieFields.has(key))) {
    throw new BrowserStorageError("Cookie data contains unsupported attributes; preserve the original data.", ["unsupported Cookie attributes"], "cookies");
  }
}

export function parseLiveCookies(input: unknown): readonly BrowserCookie[] {
  return parseCookieBatch(input, false);
}

/** Native-produced records have a wider name grammar than manual editor input. */
export function parsePortableCookieBatch(input: unknown): readonly BrowserCookie[] {
  return parseCookieBatch(input, true);
}

function parseCookieBatch(input: unknown, nativeProducer: boolean): readonly BrowserCookie[] {
  if (!Array.isArray(input) || input.length > 500) {
    throw new BrowserStorageError("Cookie import requires an array with at most 500 entries.", ["cookies must be a bounded array"]);
  }
  assertKnownBrowserCookieAttributes(input);
  return input.map((entry, index) => {
    const fail = (field: string): never => { throw new BrowserStorageError(`Cookie row ${index + 1} has an invalid ${field}.`, [`cookies[${index}].${field}`]); };
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail("object");
    const cookie = entry as Record<string, unknown>;
    let partitionKey: BrowserCookie["partitionKey"];
    if (cookie.partitionKey !== undefined) {
      const key = cookie.partitionKey as Record<string, unknown>;
      if (!key || typeof key !== "object" || Array.isArray(key) || Object.keys(key).some(k => !["topLevelSite", "hasCrossSiteAncestor"].includes(k))
          || typeof key.topLevelSite !== "string" || (key.hasCrossSiteAncestor !== undefined && typeof key.hasCrossSiteAncestor !== "boolean") || cookie.secure !== true) fail("partitionKey");
      try {
        const site = new URL(key.topLevelSite as string);
        if (!["http:", "https:"].includes(site.protocol) || site.username || site.password || site.href !== site.origin + "/") fail("partitionKey");
        partitionKey = { topLevelSite: site.origin, ...(key.hasCrossSiteAncestor === undefined ? {} : { hasCrossSiteAncestor: key.hasCrossSiteAncestor as boolean }) };
      } catch { fail("partitionKey"); }
    }
    if (cookie.priority !== undefined && (typeof cookie.priority !== "string" || !["Low", "Medium", "High"].includes(cookie.priority))) fail("priority");
    if (cookie.sameParty !== undefined && typeof cookie.sameParty !== "boolean") fail("sameParty");
    if (cookie.sourceScheme !== undefined && (typeof cookie.sourceScheme !== "string" || !["Unset", "NonSecure", "Secure"].includes(cookie.sourceScheme))) fail("sourceScheme");
    if (cookie.sourcePort !== undefined && (!Number.isInteger(cookie.sourcePort) || Number(cookie.sourcePort) < -1 || Number(cookie.sourcePort) === 0 || Number(cookie.sourcePort) > 65535)) fail("sourcePort");
    if (nativeProducer) {
      if (typeof cookie.name !== "string" || typeof cookie.value !== "string") fail("name or value");
      const name = cookie.name as string, value = cookie.value as string;
      if ((!name && !value) || /[\x00-\x1f\x7f;=]/u.test(name)
          || Buffer.from(name, "utf8").toString("utf8") !== name || Buffer.from(value, "utf8").toString("utf8") !== value
          || Buffer.byteLength(name, "utf8") + Buffer.byteLength(value, "utf8") > 4096) fail("name or value");
    } else if (typeof cookie.name !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/u.test(cookie.name) || cookie.name.length > 256) fail("name");
    if (typeof cookie.value !== "string" || /[\x00-\x1f\x7f;]/u.test(cookie.value) || Buffer.byteLength(cookie.value, "utf8") > 4096
        || Buffer.from(cookie.value, "utf8").toString("utf8") !== cookie.value) fail("value");
    for (const key of ["secure", "httpOnly"]) if (cookie[key] !== undefined && typeof cookie[key] !== "boolean") fail(key);
    if (cookie.sameSite !== undefined && (typeof cookie.sameSite !== "string" || !["Strict", "Lax", "None"].includes(cookie.sameSite))) fail("sameSite");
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
    if (typeof path !== "string" || !path.startsWith("/") || /[\x00-\x1f\x7f;]/u.test(path) || path.endsWith(" ") || path.length > 1024
        || Buffer.from(path, "utf8").toString("utf8") !== path) fail("path");
    let expires: number | undefined;
    if (cookie.expires !== undefined && cookie.expires !== "" && cookie.expires !== "session" && cookie.expires !== -1) {
      expires = typeof cookie.expires === "number" ? cookie.expires : typeof cookie.expires === "string" ? (/^\d+(?:\.\d+)?$/u.test(cookie.expires) ? Number(cookie.expires) : Date.parse(cookie.expires) / 1000) : NaN;
      if (!Number.isFinite(expires) || expires < 0 || expires > 253402300799) fail("expires");
    }
    if ((cookie.name as string).startsWith("__Secure-") && cookie.secure !== true) fail("secure");
    if ((cookie.name as string).startsWith("__Host-") && (cookie.secure !== true || domain || path !== "/" || !url?.startsWith("https:"))) fail("host prefix");
    return { name: cookie.name as string, value: cookie.value as string, domain, url, path: path as string, expires,
      secure: cookie.secure as boolean | undefined, httpOnly: cookie.httpOnly as boolean | undefined, sameSite: cookie.sameSite as CookieSameSite | undefined,
      ...(partitionKey ? { partitionKey } : {}),
      ...(cookie.priority === undefined ? {} : { priority: cookie.priority as BrowserCookie["priority"] }),
      ...(cookie.sameParty === undefined ? {} : { sameParty: cookie.sameParty as boolean }),
      ...(cookie.sourceScheme === undefined ? {} : { sourceScheme: cookie.sourceScheme as BrowserCookie["sourceScheme"] }),
      ...(cookie.sourcePort === undefined ? {} : { sourcePort: cookie.sourcePort as number }) };
  });
}
