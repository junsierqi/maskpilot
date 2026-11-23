import type { RuntimeCookie } from "./browser-cookies.js";
export type NativeWireCookie = Omit<RuntimeCookie, "partitionKey"> & { readonly partitionKey?: string | RuntimeCookie["partitionKey"]; readonly partitionKeyOpaque?: boolean; readonly session?: boolean };
export class PortableCookieCompatibilityError extends Error {
  constructor(readonly reason: "partition-dimension" | "same-party") { super("Target cannot preserve this Cookie security policy."); this.name = "PortableCookieCompatibilityError"; }
}

/** Native wire differences are mapped without changing Cookie scope or partition meaning. */
export function portableCookieFromNative(raw: NativeWireCookie): RuntimeCookie {
  if (!raw.domain || raw.partitionKeyOpaque) throw new Error("Opaque Cookie partition or missing scope cannot be transferred.");
  const host = raw.domain.includes(":") && !raw.domain.startsWith("[") ? `[${raw.domain}]` : raw.domain;
  const partition = raw.partitionKey;
  const partitionKey = typeof partition === "string" ? { topLevelSite: partition } : partition;
  return { name: raw.name, value: raw.value,
    ...(raw.domain.startsWith(".") ? { domain: raw.domain } : { url: `${raw.secure ? "https" : "http"}://${host}/` }),
    path: raw.path, secure: raw.secure, httpOnly: raw.httpOnly, sameSite: raw.sameSite,
    ...(raw.session || Number(raw.expires) < 0 || raw.expires === undefined ? {} : { expires: raw.expires }),
    ...(partitionKey === undefined ? {} : { partitionKey }),
    ...(raw.priority === undefined ? {} : { priority: raw.priority }),
    ...(raw.sameParty === undefined ? {} : { sameParty: raw.sameParty }),
    ...(raw.sourceScheme === undefined ? {} : { sourceScheme: raw.sourceScheme }),
    ...(raw.sourcePort === undefined ? {} : { sourcePort: raw.sourcePort }) };
}

export function portableCookieForNative(cookie: RuntimeCookie, major: number): NativeWireCookie {
  if (major !== 122 && major !== 149) throw new Error("Portable Cookie target is unsupported.");
  if (typeof cookie.partitionKey === "string") throw new Error("Cookie partition must use the portable representation.");
  const { partitionKey, sameParty, ...rest } = cookie;
  if (partitionKey && ((major === 122 && partitionKey.hasCrossSiteAncestor !== undefined) || (major === 149 && typeof partitionKey.hasCrossSiteAncestor !== "boolean"))) throw new PortableCookieCompatibilityError("partition-dimension");
  if (sameParty === true) throw new PortableCookieCompatibilityError("same-party");
  return { ...rest, ...(partitionKey ? { partitionKey: major === 122 ? partitionKey.topLevelSite : partitionKey } : {}),
    ...(major === 122 && sameParty !== undefined ? { sameParty } : {}) };
}
