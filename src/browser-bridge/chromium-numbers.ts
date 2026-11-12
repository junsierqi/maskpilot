export function positiveChromiumFloat32(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  const projected = Math.fround(value);
  return Number.isFinite(projected) && projected > 0 ? projected : undefined;
}

export function isPositiveChromiumUint32(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0xffffffff;
}

/** WidgetBase scales DIP dimensions to ceiled raster pixels using native float32. */
export function chromiumMobileRasterExpectation(display: { readonly width: number; readonly height: number; readonly deviceScaleFactor: number }): {
  readonly width: number; readonly height: number; readonly widthPrecision: number; readonly heightPrecision: number;
} {
  const width = Math.ceil(Math.fround(display.width * display.deviceScaleFactor));
  const height = Math.ceil(Math.fround(display.height * display.deviceScaleFactor));
  // Bound the accumulated precision of the native float32 scale/division reads.
  return { width, height, widthPrecision: Math.max(1, width) * 2 ** -21, heightPrecision: Math.max(1, height) * 2 ** -21 };
}
