export function positiveChromiumFloat32(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  const projected = Math.fround(value);
  return Number.isFinite(projected) && projected > 0 ? projected : undefined;
}

export function isPositiveChromiumUint32(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0xffffffff;
}
