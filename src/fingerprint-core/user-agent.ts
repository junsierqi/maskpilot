/** Parse a declared Chromium token without identifying the underlying engine. */
function chromiumUserAgentVersionToken(userAgent: unknown): string | undefined {
  if (typeof userAgent !== "string") return undefined;
  const tokens = [...userAgent.matchAll(/\b(?:Chrome|Chromium)\/([1-9]\d*(?:\.\d+)*)(?=$|[\s;)])/gu)];
  if (tokens.length !== 1) return undefined;
  return Number.isSafeInteger(Number(tokens[0][1].split(".")[0])) ? tokens[0][1] : undefined;
}

export function chromiumUserAgentMajor(userAgent: unknown): number | undefined {
  const version = chromiumUserAgentVersionToken(userAgent);
  return version === undefined ? undefined : Number(version.split(".")[0]);
}

export function chromiumUserAgentFullVersion(userAgent: unknown): string | undefined {
  const version = chromiumUserAgentVersionToken(userAgent);
  return version?.split(".").length === 4 ? version : undefined;
}
