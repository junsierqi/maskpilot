import type { ExecutionPlan } from "../browser-bridge/index.js";
import { chromiumCanvasSeed, chromiumAudioSeed, chromiumClientRectsSeed } from "../browser-carriers/index.js";

/** Fixed private samples; these are native carrier checks, not product fingerprint defaults. */
export const CHROMIUM_DIAGNOSTIC_SAMPLE = Object.freeze({
  canvas: Object.freeze({ width: 8, height: 8, rgba: Object.freeze([64, 128, 192, 255]) }),
  audio: Object.freeze({ length: 64, sampleRate: 44100, value: 0.125 })
});

export interface ChromiumDiagnosticExpectations {
  readonly canvasHash: string;
  readonly audioHash: string;
  readonly clientRectsScale: { readonly x: number; readonly y: number };
}

export function chromiumDiagnosticExpectations(plan: ExecutionPlan): ChromiumDiagnosticExpectations {
  const value = (id: string) => {
    const expected = plan.requirements.find(requirement => requirement.id === id)?.expectedValue;
    return expected && typeof expected === "object" && !Array.isArray(expected) ? expected as Record<string, unknown> : {};
  };
  const canvasIntent = value("graphics.canvasNoise"), audioIntent = value("graphics.audioNoise"), rectsIntent = value("fontText.clientRects");
  const canvasSeed = canvasIntent.policy === "stable" ? chromiumCanvasSeed(canvasIntent.seed === undefined ? undefined : String(canvasIntent.seed)) : undefined;
  const audioSeed = audioIntent.policy === "stable" ? chromiumAudioSeed(audioIntent.seed) : undefined;
  const pixels: number[] = [], canvas = CHROMIUM_DIAGNOSTIC_SAMPLE.canvas;
  for (let index = 0; index < canvas.width * canvas.height; index++) {
    const delta = canvasSeed !== undefined ? ((canvasSeed + index * 4) >>> 0) % 3 - 1 : 0;
    pixels.push(canvas.rgba[0] + delta, canvas.rgba[1], canvas.rgba[2], canvas.rgba[3]);
  }
  const audio = CHROMIUM_DIAGNOSTIC_SAMPLE.audio, samples = new DataView(new ArrayBuffer(audio.length * 4));
  samples.setFloat32(0, audio.value, true);
  const original = samples.getUint32(0, true);
  for (let index = 0; index < audio.length; index++) {
    const direction = audioSeed !== undefined ? (mix(audioSeed, (index + 0x9e3779b9) >>> 0) & 1 ? 1 : -1) : 0;
    samples.setUint32(index * 4, original + direction, true);
  }
  const seed = rectsIntent.policy === "stable-noise" ? chromiumClientRectsSeed(rectsIntent.seed) : undefined;
  const scale = (salt: number) => seed === undefined ? 1
    : 1 + (((mix(seed, salt) & 0xffff) + 0.5) / 65536 - 0.5) * 0.000003;
  return { canvasHash: bytesHash(pixels), audioHash: bytesHash(new Uint8Array(samples.buffer)),
    clientRectsScale: { x: scale(0x9e3779b9), y: scale(0x85ebca6b) } };
}

function mix(seed: number, salt: number): number {
  let hash = (seed ^ salt) >>> 0;
  hash ^= hash >>> 16; hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15; hash = Math.imul(hash, 0x846ca68b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function bytesHash(bytes: Iterable<number>): string {
  let hash = 2166136261;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}
