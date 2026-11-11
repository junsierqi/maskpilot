import type { FingerprintValidationIssue, GraphicsConstraintsProfile, WebGlLimitName, WebGpuLimitName } from "./model.js";

/** Product ceilings, not promised backend capabilities. Native execution takes the smaller value. */
export const WEBGL_LIMIT_BOUNDS = {
  MAX_TEXTURE_SIZE: [2048, 32768],
  MAX_CUBE_MAP_TEXTURE_SIZE: [2048, 32768],
  MAX_RENDERBUFFER_SIZE: [2048, 32768]
} as const satisfies Record<WebGlLimitName, readonly [number, number]>;

export const WEBGPU_LIMIT_BOUNDS = {
  maxTextureDimension1D: [8192, 32768],
  maxTextureDimension2D: [8192, 32768],
  maxTextureDimension3D: [2048, 32768],
  maxTextureArrayLayers: [256, 65536],
  maxUniformBufferBindingSize: [65536, 1073741824],
  maxStorageBufferBindingSize: [134217728, 1099511627776],
  maxBufferSize: [268435456, 1099511627776]
} as const satisfies Record<WebGpuLimitName, readonly [number, number]>;

export const RESTRICTABLE_WEBGPU_FEATURES = [
  "depth-clip-control", "depth32float-stencil8", "texture-compression-bc", "texture-compression-etc2",
  "texture-compression-astc", "timestamp-query", "indirect-first-instance", "shader-f16",
  "rg11b10ufloat-renderable", "bgra8unorm-storage", "float32-filterable"
] as const;

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const fields = ["webglLimits", "webglDisabledExtensions", "webgpuLimits", "webgpuDisabledFeatures"];

export function validateGraphicsConstraints(issues: FingerprintValidationIssue[], value: GraphicsConstraintsProfile): void {
  const root = "schema.graphicsConstraints";
  if (!record(value)) { issues.push({ path: root, message: "must be a graphics constraint object" }); return; }
  if (Object.keys(value).some(key => !fields.includes(key))) issues.push({ path: root, message: "contains an unsupported graphics constraint field" });
  const limits = (key: string, bounds: Record<string, readonly [number, number]>, powerOfTwo: boolean) => {
    const input = value[key];
    if (!record(input)) { issues.push({ path: `${root}.${key}`, message: "must be a supported maximum-limit map" }); return; }
    for (const [name, limit] of Object.entries(input)) {
      const range = Object.hasOwn(bounds, name) ? bounds[name] : undefined;
      if (!range || typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < range[0] || limit > range[1] || powerOfTwo && !Number.isInteger(Math.log2(limit))) {
        issues.push({ path: `${root}.${key}.${name}`, message: range ? `must be ${powerOfTwo ? "a power of two" : "an integer"} from ${range[0]} to ${range[1]}` : "is not a supported maximum limit" });
      }
    }
  };
  limits("webglLimits", WEBGL_LIMIT_BOUNDS, true);
  limits("webgpuLimits", WEBGPU_LIMIT_BOUNDS, false);
  for (const key of ["webglDisabledExtensions", "webgpuDisabledFeatures"] as const) {
    const input = value[key], seen = new Set<string>();
    if (!Array.isArray(input) || input.length > 64) { issues.push({ path: `${root}.${key}`, message: "must be an array of at most 64 distinct capability names" }); continue; }
    input.forEach((name, index) => {
      const valid = typeof name === "string" && name.length <= 128 && (key === "webglDisabledExtensions"
        ? /^(?:ANGLE|EXT|KHR|OES|OVR|WEBGL)_[A-Za-z0-9_]+$/u.test(name)
        : (RESTRICTABLE_WEBGPU_FEATURES as readonly string[]).includes(name));
      const identity = typeof name === "string" ? name.toLowerCase() : "";
      if (!valid || seen.has(identity)) issues.push({ path: `${root}.${key}[${index}]`, message: "must identify a distinct supported optional capability" });
      seen.add(identity);
    });
  }
  const gpu = value.webgpuLimits;
  if (record(gpu) && typeof gpu.maxBufferSize === "number") {
    for (const key of ["maxUniformBufferBindingSize", "maxStorageBufferBindingSize"] as const) {
      if (typeof gpu[key] === "number" && gpu[key] > gpu.maxBufferSize) issues.push({ path: `${root}.webgpuLimits.${key}`, message: "must not exceed the configured maximum buffer size" });
    }
  }
}
