import { CHROMIUM_IDENTITY_TEXT_FIELDS } from "../browser-bridge/index.js";

const profileActions = ["create", "delete", "launch", "stop", "failure", "recovery"] as const;
const profileStatuses = ["created", "ready", "starting", "running", "stopping", "stopped", "failed", "crashed", "archived"];
const proxyActions = ["proxy.create", "proxy.update", "proxy.delete", "proxy.check", "profile.proxy.bind", "profile.proxy.unbind"];

export interface OperationalAuditRecord {
  readonly schemaVersion: 1;
  readonly kind: "profile-operation" | "proxy-operation";
  readonly id: string;
  readonly profileId?: string;
  readonly proxyId?: string;
  readonly action: string;
  readonly status: string;
  readonly occurredAt: Date;
  readonly errorCode?: string;
  readonly context?: { readonly field?: string; readonly binding?: string; readonly reason?: string; readonly notice?: "existing-directory-not-adopted" };
}

/** Persist metadata only. Free-form errors, resource snapshots and action input never enter this format. */
export function createOperationalAudit(input: Omit<OperationalAuditRecord, "schemaVersion">): OperationalAuditRecord {
  return parseOperationalAudit({ ...input, schemaVersion: 1, occurredAt: input.occurredAt.toISOString() });
}

export function serializeOperationalAudit(record: OperationalAuditRecord): Record<string, unknown> {
  const safe = createOperationalAudit(record);
  return { ...safe, occurredAt: safe.occurredAt.toISOString() };
}

export function parseOperationalAudit(data: Record<string, unknown>): OperationalAuditRecord {
  const occurredAt = typeof data.occurredAt === "string" ? new Date(data.occurredAt) : new Date(NaN);
  if (data.schemaVersion !== 1 || !member(data.kind, ["profile-operation", "proxy-operation"]) || !identifier(data.id)
      || (!Number.isFinite(occurredAt.getTime()) || occurredAt.toISOString() !== data.occurredAt) || (data.profileId !== undefined && !identifier(data.profileId))
      || (data.proxyId !== undefined && !identifier(data.proxyId))
      || (data.errorCode !== undefined && (typeof data.errorCode !== "string" || !/^[A-Z0-9_]{1,128}$/u.test(data.errorCode)))) invalid();
  const profile = data.kind === "profile-operation";
  if (profile) {
    if (!identifier(data.profileId) || data.proxyId !== undefined || !member(data.action, profileActions) || !member(data.status, profileStatuses)) invalid();
  } else if (!member(data.action, proxyActions) || !member(data.status, ["completed", "failed"]) || (!identifier(data.profileId) && !identifier(data.proxyId))) invalid();
  const context = parseContext(data);
  return { schemaVersion: 1, kind: data.kind as OperationalAuditRecord["kind"], id: data.id as string,
    ...(data.profileId === undefined ? {} : { profileId: data.profileId as string }),
    ...(data.proxyId === undefined ? {} : { proxyId: data.proxyId as string }), action: data.action as string, status: data.status as string, occurredAt,
    ...(data.errorCode === undefined ? {} : { errorCode: data.errorCode as string }), ...(context ? { context } : {}) };
}

export function operationalAuditProjection(record: OperationalAuditRecord): Record<string, unknown> {
  const event = createOperationalAudit(record), profile = event.kind === "profile-operation";
  return { id: event.id, ...(event.profileId === undefined ? {} : { profileId: event.profileId }),
    ...(event.proxyId === undefined ? {} : { proxyId: event.proxyId }), actor: "system", category: event.kind,
    action: event.action, scope: event.profileId ? `profile:${event.profileId}` : `proxy:${event.proxyId}`,
    status: event.status, detail: operationalMessage(event), errorCode: event.errorCode, ...(event.context ? { context: event.context } : {}), updatedAt: event.occurredAt.toISOString() };
}

export function operationalLaunchLogProjection(record: OperationalAuditRecord): Record<string, unknown> | undefined {
  const event = createOperationalAudit(record);
  if (event.kind !== "profile-operation" || ["create", "delete"].includes(event.action)) return undefined;
  return { id: `launch-${event.id}`, profileId: event.profileId, name: `Profile ${event.profileId}`, operation: event.action,
    status: event.status, detail: operationalMessage(event), errorCode: event.errorCode, ...(event.context ? { context: event.context } : {}), updatedAt: event.occurredAt.toISOString() };
}

const ownedBindings = ["user-data-dir", "maskpilot-profile-id", "maskpilot-runtime-config", "maskpilot-renderer-config", "maskpilot-proxy-auth-config", "maskpilot-network-config", "webrtc-ip-handling-policy", "force-webrtc-ip-handling-policy"];
function parseContext(data: Record<string, unknown>): OperationalAuditRecord["context"] {
  if (data.context === undefined) return undefined;
  if (data.kind !== "profile-operation" || !data.context || typeof data.context !== "object" || Array.isArray(data.context)) invalid();
  const context = data.context as Record<string, unknown>;
  if (Object.keys(context).some(key => !["binding", "reason", "notice", "field"].includes(key))) invalid();
  if (context.field !== undefined) {
    const identity = data.errorCode === "MP_BRIDGE_IDENTITY_TEXT_UNSUPPORTED" && member(context.field, CHROMIUM_IDENTITY_TEXT_FIELDS);
    const mobile = data.errorCode === "MP_BRIDGE_MOBILE_UNAVAILABLE" && context.field === "schema.mobile";
    if (data.action !== "failure" || data.status !== "failed" || (!identity && !mobile)) invalid();
  }
  if (context.binding !== undefined && (data.errorCode !== "MP_RUNTIME_OWNED_ARGUMENT" || !member(context.binding, ownedBindings))) invalid();
  if (context.reason !== undefined && (data.errorCode !== "MP_RUNTIME_PROFILE_DIRECTORY" || !member(context.reason, ["ownership", "linked", "unavailable"]))) invalid();
  if (context.notice !== undefined && (context.notice !== "existing-directory-not-adopted" || data.action !== "launch" || data.status !== "running")) invalid();
  return { ...(context.field === undefined ? {} : { field: context.field as string }), ...(context.binding === undefined ? {} : { binding: context.binding as string }), ...(context.reason === undefined ? {} : { reason: context.reason as string }),
    ...(context.notice === undefined ? {} : { notice: "existing-directory-not-adopted" }) };
}
function operationalMessage(event: OperationalAuditRecord): string {
  if (event.kind === "profile-operation" && event.action === "delete") return "Profile record deleted. Resource records and browser data were retained.";
  if (event.errorCode === "MP_BRIDGE_IDENTITY_TEXT_UNSUPPORTED") return event.context?.field
    ? `Chromium cannot apply fingerprint field ${event.context.field} consistently. Remove unsupported text before starting.`
    : "Chromium cannot apply configured fingerprint text consistently. Edit the browser identity fields before starting.";
  if (event.errorCode === "MP_RUNTIME_OWNED_ARGUMENT") return `Runtime-owned Profile binding${event.context?.binding ? ` --${event.context.binding}` : ""} cannot be replaced. Remove this extra launch argument.`;
  if (event.errorCode === "MP_RUNTIME_PROFILE_DIRECTORY") {
    if (event.context?.reason === "ownership") return "Profile directory ownership is conflicting or unknown. Preserve the existing data and resolve its ownership before launching.";
    if (event.context?.reason === "linked") return "Profile directory contains a linked or invalid child. Restore an ordinary owned directory before launching.";
    return "Profile directory is unavailable. Check the configured root and filesystem permissions before launching.";
  }
  const messages: Readonly<Record<string, string>> = {
    MP_BRIDGE_MOBILE_UNAVAILABLE: "Android simulation requires qualified native Browser Carriers integration before starting. Preserve the configuration or explicitly select native mode.",
    MP_RUNTIME_PROXY_AUTH_UNAVAILABLE: "Configured proxy authentication cannot be applied to this launch. Check the supported proxy mechanism and credential binding.",
    MP_PROFILE_STARTUP_NAVIGATION_FAILED: "Configured startup navigation failed; check the URL and network before retrying.",
    MP_PROFILE_RUNTIME_LAUNCH_FAILED: "Profile runtime launch was unavailable or failed.",
    MP_PROFILE_RUNTIME_STOP_FAILED: "Profile runtime stop was unavailable or failed.",
    MP_PROFILE_RUNTIME_FAILED: "Profile runtime failed. Additional failure details are unavailable; inspect the Profile before restarting.",
    MP_RUNTIME_CARRIER_FAILED: "Browser Carrier execution failed.",
    MP_RUNTIME_STARTUP_FAILED: "Product startup navigation failed.",
    MP_RUNTIME_ARTIFACT_UNVERIFIED: "The selected browser package could not be verified. Select a complete, compatible MaskPilot package.",
    MP_RUNTIME_COOKIE_STORE_UNSUPPORTED: "The selected browser package does not provide the required Cookie store contract. Select a compatible MaskPilot package.",
    MP_RUNTIME_COOKIE_STORE_UNAVAILABLE: "Native Cookie storage readiness could not be confirmed. Check browser configuration and storage access before retrying.",
    MP_RUNTIME_TIMEZONE_UNSUPPORTED: "This Chromium build does not support the configured timezone. Choose a supported named timezone before starting again.",
    MP_RUNTIME_TIMEZONE_MISMATCH: "The configured timezone was not applied by Chromium. Check the configuration and browser build before starting again.",
    MP_RUNTIME_TIMEZONE_UNAVAILABLE: "Chromium timezone readiness could not be verified. Check browser availability before starting again.",
    MP_RUNTIME_DNT_UNSUPPORTED: "The selected Chromium runtime does not support the configured Do Not Track policy.",
    MP_RUNTIME_DNT_MISMATCH: "The configured Do Not Track policy was not applied. Check browser configuration and package before retrying.",
    MP_RUNTIME_DNT_UNAVAILABLE: "Chromium Do Not Track readiness could not be verified. Check browser availability before retrying.",
    MP_RUNTIME_MOBILE_UNSUPPORTED: "The selected Chromium runtime does not support native Android simulation.",
    MP_RUNTIME_MOBILE_MISMATCH: "Native Android simulation does not match this launch.",
    MP_RUNTIME_MOBILE_UNAVAILABLE: "Native Android simulation readiness could not be confirmed.",
    MP_RUNTIME_GPU_CONSTRAINTS_UNSUPPORTED: "The selected Chromium runtime does not support native GPU constraints.",
    MP_RUNTIME_GPU_CONSTRAINTS_MISMATCH: "Native GPU constraint configuration does not match this launch.",
    MP_RUNTIME_GPU_CONSTRAINTS_UNAVAILABLE: "Native GPU constraint configuration could not be confirmed.",
    MP_RUNTIME_MEDIA_LABELS_UNSUPPORTED: "The selected Chromium runtime does not support native device label aliases.",
    MP_RUNTIME_MEDIA_LABELS_MISMATCH: "Native device label configuration does not match this launch.",
    MP_RUNTIME_MEDIA_LABELS_UNAVAILABLE: "Native device label configuration could not be confirmed.",
    MP_RUNTIME_VOICE_NAMES_UNSUPPORTED: "The selected Chromium runtime does not support native voice name aliases.",
    MP_RUNTIME_VOICE_NAMES_MISMATCH: "Native voice name configuration does not match this launch.",
    MP_RUNTIME_VOICE_NAMES_UNAVAILABLE: "Native voice name configuration could not be confirmed.",
    MP_RUNTIME_PERMISSION_CONNECTION_LOST: "Native permission connection was lost.",
    MP_RUNTIME_ABNORMAL_EXIT: "The native browser exited abnormally or required termination. Browser state may be incomplete; inspect the Profile before restarting.",
    MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED: "Native browser storage shutdown could not be confirmed. Browser state may be incomplete; inspect the Profile before restarting.",
    MP_RUNTIME_CONFIGURATION_UNSUPPORTED: "The selected browser cannot confirm owned launch configuration. Select a compatible MaskPilot package.",
    MP_RUNTIME_CONFIGURATION_MISMATCH: "Native browser mode does not match this launch. Startup was cancelled before configured navigation.",
    MP_RUNTIME_CONFIGURATION_UNAVAILABLE: "Native launch configuration could not be read or validated. Preserve Profile data and restore the local dependency before retrying.",
    MP_PROFILE_RUNTIME_CRASHED: "The native browser stopped unexpectedly. Browser state may be incomplete; inspect the Profile before restarting.",
    MP_PROFILE_MANAGER_SESSION_LOST: "The previous manager session has no matching native product process. Profile resources and browser data were retained for a new Start."
  };
  const message = messages[event.errorCode ?? ""] ?? `${event.kind === "profile-operation" ? "Profile" : "Proxy"} operation recorded: ${event.status}.`;
  return event.context?.notice === "existing-directory-not-adopted" ? `${message} Existing directory was not adopted. Existing data requires explicit ownership resolution and remains untouched.` : message;
}

function member(value: unknown, values: readonly string[]): value is string { return typeof value === "string" && values.includes(value); }
function identifier(value: unknown): value is string { return typeof value === "string" && value.trim().length > 0; }
function invalid(): never { throw new Error("Stored operational evidence is corrupt or unsupported."); }
