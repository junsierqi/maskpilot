/** Native scalar encoding shared by execution mapping and independent diagnostics. */
export function chromiumCanvasSeed(value: string | undefined): number {
  if (value === undefined) return 1;
  const numeric = Number(value);
  if (Number.isSafeInteger(numeric) && numeric >= 0 && numeric <= 0x7fffffff) return numeric;
  return hashNoiseSeed(value);
}

export function chromiumAudioSeed(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) throw new Error("Audio configuration requires a stable Fingerprint seed.");
  return hashNoiseSeed(("audio:" + value).split(""));
}

export function chromiumClientRectsSeed(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) throw new Error("ClientRects configuration requires a stable Fingerprint seed.");
  return hashNoiseSeed(("client-rects:" + value).split(""));
}

function hashNoiseSeed(value: Iterable<string>): number {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 1;
}
