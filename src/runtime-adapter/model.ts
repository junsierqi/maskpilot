import { type ProfileBrowserAction, type ExecutionPlan, type BrowserControlExecutionPlan } from "../browser-bridge/index.js";
import { type RuntimeProfileDirectoryBinding } from "./profile-directory.js";
import { type ChromiumProxyCredentials } from "../browser-carriers/chromium-proxy-auth.js";
import { type CarrierExecutionResult, type BrowserCarrierRuntimePort } from "../browser-carriers/index.js";
import { type RuntimeBrowserSnapshot } from "./browser-snapshot.js";
import type { RuntimeBrowserObservationRequest } from "./browser-snapshot-probes.js";
import { type RuntimeCookieRequest, type RuntimeCookieResult } from "./browser-cookies.js";

export const runtimeAdapterModule = "Runtime Adapter";

export const RUNTIME_ADAPTER_SCHEMA_VERSION = 1 as const;

export type RuntimeSessionId = string;

export type RuntimeSessionStatus = "starting" | "running" | "stopping" | "stopped" | "failed" | "crashed" | "timeout";

export type RuntimeStopReason = "normal-stop" | "failed-start" | "carrier-failure" | "crash" | "timeout";

export type RuntimeAdapterKind = "chromium" | "playwright" | "puppeteer" | "desktop";

export type RuntimeEventKind = "launch-started" | "launch-failed" | "launch-ready" | "carrier-results" | "control-action" | "stopped" | "crashed" | "timeout";

export type RuntimeControlActionKind = ProfileBrowserAction["action"];

/** Composition supplies OS protection without coupling execution to a storage backend. */
export interface RuntimePrivateInputProtection {
  protect(value: Buffer, binding: Buffer): Promise<Buffer>;
}

export interface RuntimeLaunchRequest {
  readonly sessionId: RuntimeSessionId;
  readonly plan: ExecutionPlan;
  readonly adapterKind: RuntimeAdapterKind;
  readonly executablePath?: string;
  readonly userDataDir?: string;
  readonly userDataRoot?: string;
  readonly profileDirectoryBindings?: readonly RuntimeProfileDirectoryBinding[];
  readonly downloadDirectory?: string;
  readonly runtimeConfigPath?: string;
  readonly proxyCredentials?: ChromiumProxyCredentials;
  readonly launchArgs?: readonly string[];
  readonly startupUrl?: string;
  readonly deferStartupUntilCarriers?: boolean;
  readonly cdpPort?: number;
  readonly requestedAt: Date;
}

export interface RuntimeSession {
  readonly id: RuntimeSessionId;
  readonly schemaVersion: typeof RUNTIME_ADAPTER_SCHEMA_VERSION;
  readonly profileId: string;
  readonly planId: string;
  readonly adapterKind: RuntimeAdapterKind;
  readonly targetBrowser: ExecutionPlan["target"];
  readonly status: RuntimeSessionStatus;
  readonly processId?: number;
  readonly cdpEndpoint?: string;
  readonly cdpPort?: number;
  readonly startedAt: Date;
  readonly downloadDirectory?: string;
  readonly updatedAt: Date;
  readonly directoryNotice?: string;
  readonly directoryNoticeCode?: "existing-directory-not-adopted";
  readonly endedAt?: Date;
  readonly failure?: RuntimeFailure;
}

export interface RuntimeFailure {
  readonly reason: RuntimeStopReason;
  readonly message: string;
  readonly code?: string;
}

export interface RuntimeLaunchResult {
  readonly session: RuntimeSession;
  readonly carrierResults: readonly CarrierExecutionResult[];
  readonly events: readonly RuntimeEvent[];
}

export interface RuntimeEvent {
  readonly id: string;
  readonly sessionId: RuntimeSessionId;
  readonly profileId: string;
  readonly planId: string;
  readonly kind: RuntimeEventKind;
  readonly createdAt: Date;
  readonly severity: "info" | "warning" | "error";
  readonly message: string;
  readonly data?: Record<string, unknown>;
}

export interface RuntimeSessionRepository {
  readonly save: (session: RuntimeSession) => Promise<void>;
  readonly read: (sessionId: RuntimeSessionId) => Promise<RuntimeSession | undefined>;
  readonly listByProfile: (profileId: string) => Promise<readonly RuntimeSession[]>;
}

export interface RuntimeEventSink {
  readonly record: (event: RuntimeEvent) => Promise<void>;
}

export interface RuntimeControlRequest {
  readonly plan: BrowserControlExecutionPlan;
}

export interface RuntimeControlResult {
  readonly sessionId: RuntimeSessionId;
  readonly profileId: string;
  readonly action: RuntimeControlActionKind;
  readonly status: "completed" | "failed";
  readonly data?: Record<string, unknown>;
  readonly redactedFields: readonly string[];
  readonly message?: string;
  readonly code?: string;
  readonly actionPlanId?: string;
  readonly launchPlanId?: string;
  readonly carrierResult?: CarrierExecutionResult;
}

export interface RuntimeControlPort {
  readonly execute: (session: RuntimeSession, request: RuntimeControlRequest) => Promise<RuntimeControlResult>;
}

export interface RuntimeCdpAttachment {
  readonly sessionId: RuntimeSessionId;
  readonly cdpEndpoint: string;
  readonly attachedAt: Date;
  readonly status: "attached" | "failed";
  readonly message?: string;
}

export interface RuntimeAdapter {
  readonly captureProfileStorage?: (request: import("./profile-transfer.js").NativeProfileTransferRequest) => Promise<import("./profile-transfer.js").NativeProfileSnapshot>;
  readonly capturePortableProfileStorage?: (request: import("./profile-transfer.js").NativeProfileTransferRequest, snapshot: unknown) => Promise<import("./portable-profile-storage.js").RuntimePortableStorage>;
  readonly describeProfileStorageRuntime?: (executablePath: string) => Promise<{ readonly engineProduct: string; readonly portableStorage: boolean }>;
  readonly validatePortableProfileStorage?: (data: unknown, executablePath: string) => Promise<{ readonly engineProduct: string }>;
  readonly inspectPortableProfileStorage?: (data: unknown, executablePath: string) => Promise<{ readonly engineProduct: string; readonly unsupportedCookies: readonly { readonly index: number; readonly reason: "partition-dimension" | "same-party" }[] }>;
  readonly restorePortableProfileStorage?: (request: import("./profile-transfer.js").NativeProfileTransferRequest, data: unknown) => Promise<{ readonly directory: string; readonly fileCount: number }>;
  readonly validateProfileStorage?: (snapshot: unknown, executablePath: string) => Promise<void>;
  readonly discardProfileStorageTransfer?: (request: import("./profile-transfer.js").NativeProfileTransferRequest) => Promise<void>;
  readonly restoreProfileStorage?: (request: import("./profile-transfer.js").NativeProfileTransferRequest, snapshot: unknown) => Promise<{ readonly directory: string; readonly fileCount: number }>;
  readonly inspectProfile?: (input: { readonly profileId: string; readonly executablePath?: string; readonly userDataRoot: string }) => Promise<RuntimeProfileInspection>;
  readonly kind: RuntimeAdapterKind;
  readonly launch: (request: RuntimeLaunchRequest) => Promise<RuntimeSession>;
  readonly shutdown: (sessionId: RuntimeSessionId, requestedAt: Date) => Promise<RuntimeSession>;
  readonly status: (sessionId: RuntimeSessionId) => Promise<RuntimeSession | undefined>;
  readonly attachCdp: (session: RuntimeSession, requestedAt: Date) => Promise<RuntimeCdpAttachment>;
  readonly carrierRuntime?: (session: RuntimeSession) => BrowserCarrierRuntimePort;
  readonly completeLaunch?: (session: RuntimeSession) => Promise<void>;
  readonly observe?: (session: RuntimeSession, request?: RuntimeBrowserObservationRequest) => Promise<RuntimeBrowserSnapshot>;
  readonly cookies?: (session: RuntimeSession, request: RuntimeCookieRequest) => Promise<RuntimeCookieResult>;
  readonly control?: (session: RuntimeSession, plan: BrowserControlExecutionPlan) => Promise<Record<string, unknown>>;
}

export interface RuntimeProfileInspection {
  readonly state: "absent" | "active" | "unavailable";
  readonly source: "native-process-list";
  readonly reason?: "unsupported-platform" | "directory-unavailable" | "process-unavailable" | "ambiguous-binding";
}

export interface RuntimeExecutionBridge {
  readonly launch: (request: RuntimeLaunchRequest) => Promise<RuntimeLaunchResult>;
  readonly shutdown: (sessionId: RuntimeSessionId, requestedAt: Date) => Promise<RuntimeSession>;
  readonly status: (sessionId: RuntimeSessionId) => Promise<RuntimeSession | undefined>;
  readonly control: (request: RuntimeControlRequest) => Promise<RuntimeControlResult>;
  readonly listByProfile: (profileId: string) => Promise<readonly RuntimeSession[]>;
  readonly observe: (sessionId: RuntimeSessionId, request?: RuntimeBrowserObservationRequest) => Promise<RuntimeBrowserSnapshot>;
  readonly cookies: (request: RuntimeCookieRequest) => Promise<RuntimeCookieResult>;
}

export class RuntimeAdapterError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[],
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "RuntimeAdapterError";
  }
}

export class RuntimeProcessExitError extends RuntimeAdapterError {
  readonly code = "MP_RUNTIME_ABNORMAL_EXIT";

  constructor(readonly reason: "abnormal-exit" | "forced-termination" = "abnormal-exit") {
    super(reason === "forced-termination"
      ? "The native browser did not finish normal shutdown and required termination. Browser state may be incomplete; inspect the Profile before restarting."
      : "The native browser exited abnormally. Browser state may be incomplete; inspect the Profile before restarting.",
    ["normal native exit was not confirmed"]);
    this.name = "RuntimeProcessExitError";
  }
}

export class RuntimeNativeShutdownError extends RuntimeAdapterError {
  readonly code = "MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED";

  constructor() {
    super("Native browser storage shutdown could not be confirmed. Browser state may be incomplete; inspect the Profile before restarting.",
      ["authenticated native persistent-storage shutdown was not confirmed"]);
    this.name = "RuntimeNativeShutdownError";
  }
}

/** Package integrity and compatibility are distinct from an initialized Cookie store. */
export class RuntimeArtifactVerificationError extends RuntimeAdapterError {
  readonly code = "MP_RUNTIME_ARTIFACT_UNVERIFIED";

  constructor(options?: ErrorOptions) {
    super("The selected browser package could not be verified. Select a complete, compatible MaskPilot package.",
      ["native package verification failed"], options);
    this.name = "RuntimeArtifactVerificationError";
  }
}

export class RuntimeCookieEncodingUnsupportedError extends RuntimeAdapterError {
  readonly code = "MP_RUNTIME_COOKIE_ENCODING_UNSUPPORTED";
  constructor(readonly reason: "encoding" | "runtime" = "encoding", options?: ErrorOptions) {
    super(reason === "runtime"
      ? "The selected runtime cannot confirm lossless Cookie export. Select an updated owned runtime or use a complete native backup."
      : "Cookie bytes cannot be represented losslessly in logical data. Preserve the source and use a complete native backup.",
      ["native Cookie encoding is unsupported"], options);
    this.name = "RuntimeCookieEncodingUnsupportedError";
  }
}

export class RuntimeCookieStoreUnavailableError extends RuntimeAdapterError {
  readonly code: "MP_RUNTIME_COOKIE_STORE_UNSUPPORTED" | "MP_RUNTIME_COOKIE_STORE_UNAVAILABLE";

  constructor(readonly reason: "unsupported" | "unavailable", options?: ErrorOptions) {
    super(reason === "unsupported"
      ? "The selected browser package does not provide the required Cookie store contract. Select a compatible MaskPilot package."
      : "Native Cookie storage readiness could not be confirmed. Check browser configuration and storage access before retrying.",
    ["native Cookie store readiness was not confirmed"], options);
    this.name = "RuntimeCookieStoreUnavailableError";
    this.code = reason === "unsupported" ? "MP_RUNTIME_COOKIE_STORE_UNSUPPORTED" : "MP_RUNTIME_COOKIE_STORE_UNAVAILABLE";
  }
}

const nativeConfigurationFailures = {
  "runtime.configuration": {
    unsupported: { code: "MP_RUNTIME_CONFIGURATION_UNSUPPORTED", message: "The selected browser cannot confirm owned launch configuration. Select a compatible MaskPilot package." },
    mismatch: { code: "MP_RUNTIME_CONFIGURATION_MISMATCH", message: "Native browser mode does not match this launch. Startup was cancelled before configured navigation." },
    unavailable: { code: "MP_RUNTIME_CONFIGURATION_UNAVAILABLE", message: "Native launch configuration could not be read or validated. Browser startup was cancelled; preserve the Profile data and retry after restoring the dependency." }
  },
  "mobile.android": {
    unsupported: { code: "MP_RUNTIME_MOBILE_UNSUPPORTED", message: "The selected Chromium runtime does not support native Android simulation." },
    mismatch: { code: "MP_RUNTIME_MOBILE_MISMATCH", message: "Native Android simulation does not match this launch." },
    unavailable: { code: "MP_RUNTIME_MOBILE_UNAVAILABLE", message: "Native Android simulation readiness could not be confirmed." }
  },
  "graphics.constraints": {
    unsupported: { code: "MP_RUNTIME_GPU_CONSTRAINTS_UNSUPPORTED", message: "The selected Chromium runtime does not support native GPU constraints." },
    mismatch: { code: "MP_RUNTIME_GPU_CONSTRAINTS_MISMATCH", message: "Native GPU constraint configuration does not match this launch." },
    unavailable: { code: "MP_RUNTIME_GPU_CONSTRAINTS_UNAVAILABLE", message: "Native GPU constraint configuration could not be confirmed." }
  },
  "privacy.doNotTrack": {
      unsupported: { code: "MP_RUNTIME_DNT_UNSUPPORTED", message: "The selected Chromium runtime does not support the configured Do Not Track policy." },
      mismatch: { code: "MP_RUNTIME_DNT_MISMATCH", message: "The configured Do Not Track policy did not apply in the selected Chromium runtime." },
      unavailable: { code: "MP_RUNTIME_DNT_UNAVAILABLE", message: "The selected Chromium runtime could not confirm its configured Do Not Track policy." }
  },
  "locale.timezone": {
      unsupported: { code: "MP_RUNTIME_TIMEZONE_UNSUPPORTED", message: "The selected Chromium runtime does not support the configured timezone. Choose a supported timezone." },
      mismatch: { code: "MP_RUNTIME_TIMEZONE_MISMATCH", message: "The configured timezone did not apply in the selected Chromium runtime." },
      unavailable: { code: "MP_RUNTIME_TIMEZONE_UNAVAILABLE", message: "The selected Chromium runtime could not confirm its configured timezone. Check the runtime before retrying." }
  },
  "media.deviceLabels": {
    unsupported: { code: "MP_RUNTIME_MEDIA_LABELS_UNSUPPORTED", message: "The selected Chromium runtime does not support native device label aliases." },
    mismatch: { code: "MP_RUNTIME_MEDIA_LABELS_MISMATCH", message: "Native device label configuration does not match this launch." },
    unavailable: { code: "MP_RUNTIME_MEDIA_LABELS_UNAVAILABLE", message: "Native device label configuration could not be confirmed." }
  },
  "media.voiceNames": {
    unsupported: { code: "MP_RUNTIME_VOICE_NAMES_UNSUPPORTED", message: "The selected Chromium runtime does not support native voice name aliases." },
    mismatch: { code: "MP_RUNTIME_VOICE_NAMES_MISMATCH", message: "Native voice name configuration does not match this launch." },
    unavailable: { code: "MP_RUNTIME_VOICE_NAMES_UNAVAILABLE", message: "Native voice name configuration could not be confirmed." }
  }
} as const;

export class RuntimeNativeConfigurationError extends RuntimeAdapterError {
  readonly code: string;

  constructor(readonly reason: "unsupported" | "mismatch" | "unavailable", readonly requirementId: keyof typeof nativeConfigurationFailures = "locale.timezone") {
    const failure = nativeConfigurationFailures[requirementId][reason];
    super(failure.message, [`native ${requirementId} configuration acknowledgement failed`]);
    this.code = failure.code;
    this.name = "RuntimeNativeConfigurationError";
  }
}

export class RuntimeLaunchBindingError extends RuntimeAdapterError {
  readonly code = "MP_RUNTIME_OWNED_ARGUMENT";

  constructor(readonly bindingName: "user-data-dir" | "maskpilot-profile-id" | "maskpilot-runtime-config" | "maskpilot-renderer-config" | "maskpilot-proxy-auth-config" | "maskpilot-network-config" | "webrtc-ip-handling-policy" | "force-webrtc-ip-handling-policy") {
    super(`Runtime-owned Profile binding --${bindingName} cannot be replaced. Remove this extra launch argument.`, [`${bindingName} is assigned by Runtime Adapter`]);
  }
}
