import { BrowserStorageError } from "./errors.js";
import { parseLiveCookies } from "./cookie-validation.js";
import type { BrowserCookie } from "./model.js";

export type CookieTransferFormat = "json" | "netscape" | "set-cookie";
export interface CookieTransferResult {
  readonly cookies: readonly BrowserCookie[];
  readonly format: CookieTransferFormat;
  readonly text: string;
}
const MAX_TEXT_BYTES = 4 * 1024 * 1024;
const COOKIE_KEYS = new Set(["name", "value", "domain", "path", "url", "secure", "httpOnly", "sameSite", "expires", "partitionKey", "priority", "sameParty", "sourceScheme", "sourcePort"]);

function invalid(message: string, field = "transfer.text"): never {
  throw new BrowserStorageError(message, [field], field);
}

function object(value: unknown, keys: readonly string[], field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype
      || Object.keys(value).some(key => !keys.includes(key))) invalid("Cookie transfer contains unsupported fields.", field);
  return value as Record<string, unknown>;
}

function format(value: unknown): CookieTransferFormat {
  if (value !== "json" && value !== "netscape" && value !== "set-cookie") invalid("Choose a supported Cookie transfer format.", "transfer.format");
  return value;
}

function origin(value: unknown): URL | undefined {
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string" || value.length > 8192 || /[\u0000-\u0020\u007F\uD800-\uDFFF]/u.test(value)) invalid("Cookie origin must be an absolute HTTP(S) URL.", "transfer.origin");
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || !url.hostname || url.hash) throw Error();
    return url;
  } catch { return invalid("Cookie origin must be an absolute HTTP(S) URL without credentials or a fragment.", "transfer.origin"); }
}

function canonical(value: unknown): readonly BrowserCookie[] {
  if (Array.isArray(value)) for (const [index, item] of value.entries()) {
    if (item && typeof item === "object" && Object.keys(item).some(key => !COOKIE_KEYS.has(key))) {
      invalid(`Cookie row ${index + 1} contains unsupported fields; no fields were discarded.`);
    }
  }
  return parseLiveCookies(value);
}

/** All input is validated before the caller may perform any archive or native write. */
export function parseCookiePayload(value: unknown, now = new Date()): readonly BrowserCookie[] {
  const input = object(value, ["cookies", "transfer"], "cookies");
  if ((input.cookies === undefined) === (input.transfer === undefined)) invalid("Supply either cookies or a transfer, but not both.", "cookies");
  return input.transfer === undefined ? canonical(input.cookies) : parseCookieTransfer(input.transfer, now);
}

export function parseCookieTransfer(value: unknown, now = new Date()): readonly BrowserCookie[] {
  const input = object(value, ["format", "text", "origin"], "transfer");
  const selected = format(input.format);
  if (typeof input.text !== "string" || new TextEncoder().encode(input.text).byteLength > MAX_TEXT_BYTES
      || /[\u0000\uD800-\uDFFF]/u.test(input.text)) invalid("Cookie transfer text must be bounded valid Unicode text.");
  const source = origin(input.origin);
  if (selected === "json") {
    let cookies: unknown;
    try { cookies = JSON.parse(input.text); } catch { return invalid("Cookie JSON must be a valid array."); }
    return canonical(cookies);
  }
  const lines = input.text.split(/\r?\n/u);
  const cookies: BrowserCookie[] = [];
  if (lines.length > 10000) invalid("Cookie transfer has too many lines.");
  for (const [index, line] of lines.entries()) {
    if (!line.trim() || (selected === "netscape" && line.startsWith("#") && !line.startsWith("#HttpOnly_"))) continue;
    if (cookies.length >= 500) invalid("Cookie transfer supports at most 500 entries.");
    try { cookies.push(selected === "netscape" ? parseNetscape(line) : parseHeader(line, source, now)); }
    catch (error) {
      if (error instanceof BrowserStorageError) throw new BrowserStorageError(`Cookie transfer line ${index + 1}: ${error.message}`, error.issues, error.field ?? "transfer.text");
      throw error;
    }
  }
  return canonical(cookies);
}

function parseNetscape(line: string): BrowserCookie {
  const httpOnly = line.startsWith("#HttpOnly_");
  const fields = (httpOnly ? line.slice(10) : line).split("\t");
  if (fields.length !== 7) invalid("Netscape records require seven TAB-separated fields.");
  const [host, subdomains, path, secure, expiry, name, value] = fields;
  if (!["TRUE", "FALSE"].includes(subdomains) || !["TRUE", "FALSE"].includes(secure) || !/^\d+$/u.test(expiry)
      || !Number.isSafeInteger(Number(expiry)) || !host || /[\s/;@?#]/u.test(host)) invalid("Netscape domain, boolean or expiry field is invalid.");
  let location: Pick<BrowserCookie, "url" | "domain">;
  if (subdomains === "TRUE") location = { domain: "." + host.replace(/^\./u, "") };
  else {
    if (host.startsWith(".")) invalid("A host-only Netscape record cannot have a leading domain dot.");
    let url: URL;
    try { url = new URL(`${secure === "TRUE" ? "https" : "http"}://${host}/`); } catch { return invalid("Netscape host is invalid."); }
    if (url.host !== host.toLowerCase()) invalid("Netscape host must not include a port or ambiguous address.");
    location = { url: url.href };
  }
  return { name, value, ...location, path, secure: secure === "TRUE", httpOnly, ...(Number(expiry) ? { expires: Number(expiry) } : {}) };
}

function parseHeader(line: string, source: URL | undefined, now: Date): BrowserCookie {
  const parts = line.replace(/^Set-Cookie:\s*/iu, "").split(";");
  const pair = parts.shift()!.trim(), equal = pair.indexOf("=");
  if (equal <= 0) invalid("Set-Cookie requires a name=value pair on each line.");
  const name = pair.slice(0, equal), rawValue = pair.slice(equal + 1);
  const value = rawValue.startsWith('"') && rawValue.endsWith('"') ? rawValue.slice(1, -1) : rawValue;
  if (!/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/u.test(value)) invalid("Set-Cookie value contains unsupported octets or a combined header.");
  const attributes = new Map<string, string | undefined>();
  for (const part of parts) {
    const item = part.trim();
    if (!item) continue;
    const equal = item.indexOf("="), key = (equal < 0 ? item : item.slice(0, equal)).trim().toLowerCase();
    const value = equal < 0 ? undefined : item.slice(equal + 1).trim();
    if (!["domain", "path", "expires", "max-age", "secure", "httponly", "samesite"].includes(key) || attributes.has(key)) invalid("Set-Cookie has unsupported or duplicate attributes; no attributes were discarded.");
    if ((["secure", "httponly"].includes(key) && value !== undefined) || (!["secure", "httponly"].includes(key) && !value)) invalid("Set-Cookie attribute is missing a value or has an invalid flag value.");
    attributes.set(key, value);
  }
  const domain = attributes.get("domain")?.toLowerCase();
  if (!domain && !source) invalid("Host-only Set-Cookie input requires its HTTP(S) origin URL.", "transfer.origin");
  const bareDomain = domain?.replace(/^\./u, "");
  if (source && bareDomain && source.hostname !== bareDomain && !source.hostname.endsWith("." + bareDomain)) invalid("Set-Cookie Domain does not match its origin.", "transfer.origin");
  let path = attributes.get("path");
  if (!path) {
    if (!source) invalid("Set-Cookie without Path requires its origin URL.", "transfer.origin");
    const lastSlash = source.pathname.lastIndexOf("/");
    path = lastSlash <= 0 ? "/" : source.pathname.slice(0, lastSlash);
  }
  let expires: number | undefined;
  if (attributes.has("expires")) {
    const date = attributes.get("expires")!;
    if (!/^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/u.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toUTCString() !== date) invalid("Set-Cookie Expires must be a valid GMT HTTP date.");
    expires = Math.max(0, Date.parse(date) / 1000);
  }
  if (attributes.has("max-age")) {
    const age = attributes.get("max-age")!;
    if (!/^-?\d+$/u.test(age) || !Number.isSafeInteger(Number(age))) invalid("Set-Cookie Max-Age must be an integer number of seconds.");
    expires = Number(age) <= 0 ? 0 : Math.floor(now.getTime() / 1000) + Number(age);
  }
  const sameSite = attributes.get("samesite");
  if (sameSite && !/^(strict|lax|none)$/iu.test(sameSite)) invalid("Set-Cookie SameSite is invalid.");
  return { name, value, ...(domain ? { domain: "." + bareDomain } : { url: source!.origin + "/" }), path,
    secure: attributes.has("secure"), httpOnly: attributes.has("httponly"),
    ...(sameSite ? { sameSite: (sameSite[0].toUpperCase() + sameSite.slice(1).toLowerCase()) as BrowserCookie["sameSite"] } : {}),
    ...(expires === undefined ? {} : { expires }) };
}

export function convertCookieTransfer(value: unknown, now = new Date()): CookieTransferResult {
  const input = object(value, ["cookies", "transfer", "format", "origin"], "transfer");
  const cookies = parseCookiePayload({ ...(input.cookies === undefined ? {} : { cookies: input.cookies }), ...(input.transfer === undefined ? {} : { transfer: input.transfer }) }, now);
  const selected = format(input.format), source = origin(input.origin);
  let text: string;
  if (selected === "json") text = JSON.stringify(cookies, null, 2);
  else text = cookies.map((cookie, index) => {
    const fail = (detail: string): never => invalid(`Cookie row ${index + 1} cannot be represented in ${selected}: ${detail}.`);
    if ([cookie.partitionKey, cookie.priority, cookie.sameParty, cookie.sourceScheme, cookie.sourcePort].some(value => value !== undefined)) fail("extended Cookie attributes require JSON");
    if (cookie.value.includes("\t")) fail("TAB value octets would be lost");
    const domainCookie = cookie.domain?.startsWith(".") === true;
    const host = cookie.domain?.replace(/^\./u, "") ?? new URL(cookie.url!).hostname;
    const expires = cookie.expires as number | undefined;
    if (expires !== undefined && !Number.isInteger(expires)) fail("fractional expiry would be lost");
    if (selected === "netscape") {
      if (cookie.sameSite !== undefined) fail("SameSite is not supported by this format");
      if (expires === 0) fail("expired zero would become a session Cookie");
      return `${cookie.httpOnly ? "#HttpOnly_" : ""}${domainCookie ? "." : ""}${host}\t${domainCookie ? "TRUE" : "FALSE"}\t${cookie.path}\t${cookie.secure ? "TRUE" : "FALSE"}\t${expires ?? 0}\t${cookie.name}\t${cookie.value}`;
    }
    if (!/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/u.test(cookie.value)) fail("value is not a supported Set-Cookie value");
    if (cookie.path !== cookie.path?.trimEnd()) fail("trailing path whitespace would be lost");
    if (!domainCookie && (!source || source.hostname !== host)) fail("host-only export requires the matching origin URL");
    if (domainCookie && source && source.hostname !== host && !source.hostname.endsWith("." + host)) fail("Domain does not match the supplied origin");
    return `Set-Cookie: ${cookie.name}=${cookie.value}${domainCookie ? "; Domain=." + host : ""}; Path=${cookie.path}${expires === undefined ? "" : "; Expires=" + new Date(expires * 1000).toUTCString()}${cookie.secure ? "; Secure" : ""}${cookie.httpOnly ? "; HttpOnly" : ""}${cookie.sameSite ? "; SameSite=" + cookie.sameSite : ""}`;
  }).join("\n") + (cookies.length ? "\n" : "");
  if (new TextEncoder().encode(text).byteLength > MAX_TEXT_BYTES) invalid("Converted Cookie transfer exceeds the supported text size.");
  return { cookies, format: selected, text };
}
