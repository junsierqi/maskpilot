export const RUNTIME_ARTIFACT_MANIFEST = "maskpilot-runtime.json";
export const COOKIE_STORE_RUNTIME_CONTRACT = "cookie-store-state/v1";
export const MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT = "managed-session-cookies/v1";
export const PORTABLE_LOCAL_STORAGE_RUNTIME_CONTRACT = "portable-local-storage/v1";
export const COOKIE_ENCODING_RUNTIME_CONTRACT = "cookie-encoding-validation/v1";
export const MEDIA_METADATA_RUNTIME_CONTRACT = "media-metadata/v1";
export const GPU_CONSTRAINTS_RUNTIME_CONTRACT = "gpu-constraints/v2";
export const ANDROID_MOBILE_RUNTIME_CONTRACT = "android-mobile/v3";
export const WINDOWS_STORAGE_RUNTIME_CONTRACT = "windows-storage-path/v1";
export const WINDOWS_PROFILE_DIRECTORY_RUNTIME_CONTRACT = "windows-profile-directory/v1";
export const WINDOWS_NETWORK_SANDBOX_RUNTIME_CONTRACT = "windows-network-sandbox/v1";
export const PRIVATE_DEBUGGER_RUNTIME_CONTRACT = "private-debugger-capability/v1";
export const NATIVE_SHUTDOWN_RUNTIME_CONTRACT = "native-shutdown-ack/v2";
export const RUNTIME_CONFIGURATION_OWNERSHIP_CONTRACT = "runtime-config-ownership/v1";
export const CHROMIUM_CAPABILITIES_METHOD = "Browser.getMaskPilotCapabilities";

/** Native package evidence, separate from Profile and fingerprint input data. */
export interface RuntimeArtifactManifest {
  readonly schemaVersion: 1;
  readonly product: "MaskPilot";
  readonly contracts: readonly string[];
  readonly executable: string;
  readonly engineProduct: string;
  readonly files: Readonly<Record<string, string>>;
}

function relativeArtifactPath(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 32768 &&
    !/[\\:\u0000-\u001f\u007f]/u.test(value) &&
    value.split("/").every(part => part !== "" && part !== "." && part !== "..");
}

export function parseRuntimeArtifactManifest(value: unknown): RuntimeArtifactManifest {
  const invalid = (): never => { throw new Error("Native runtime artifact manifest is invalid or unsupported."); };
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some(key => !["schemaVersion", "product", "contracts", "executable", "engineProduct", "files"].includes(key)) ||
      record.schemaVersion !== 1 || record.product !== "MaskPilot" ||
      !Array.isArray(record.contracts) || record.contracts.length > 32 ||
      !record.contracts.every(contract => typeof contract === "string" && /^[a-z0-9-]+\/v[1-9][0-9]*$/u.test(contract)) ||
      !record.contracts.includes(COOKIE_STORE_RUNTIME_CONTRACT) ||
      !relativeArtifactPath(record.executable) || typeof record.engineProduct !== "string" || record.engineProduct.length > 128 ||
      !/^(?:Chrome|Chromium)\/[1-9][0-9]*(?:\.[0-9]+){3}$/u.test(record.engineProduct) ||
      !record.files || typeof record.files !== "object" || Array.isArray(record.files)) return invalid();
  const entries = Object.entries(record.files);
  if (entries.length === 0 || entries.length > 10000) return invalid();
  const files: Record<string, string> = Object.create(null), seen = new Set<string>();
  for (const [path, hash] of entries) {
    if (!relativeArtifactPath(path) || path.toLowerCase() === RUNTIME_ARTIFACT_MANIFEST || seen.has(path.toLowerCase()) ||
        typeof hash !== "string" || !/^[a-f0-9]{64}$/u.test(hash)) return invalid();
    seen.add(path.toLowerCase()); files[path] = hash;
  }
  if (!Object.hasOwn(files, record.executable)) return invalid();
  return Object.freeze({ schemaVersion: 1, product: "MaskPilot", contracts: Object.freeze([...record.contracts]),
    executable: record.executable, engineProduct: record.engineProduct, files: Object.freeze(files) });
}
