/** Read the declared Chromium version token, not the underlying engine build. */
export function chromiumUserAgentMajor(userAgent: unknown): number | undefined {
  if (typeof userAgent !== "string") return undefined;
  const tokens = [...userAgent.matchAll(/\b(?:Chrome|Chromium)\/([1-9]\d*)(?:\.\d+)*(?=$|[\s;)])/gu)];
  if (tokens.length !== 1) return undefined;
  const major = Number(tokens[0][1]);
  return Number.isSafeInteger(major) ? major : undefined;
}
