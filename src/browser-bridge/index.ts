import { assertChromiumIdentityText, chromiumIdentityTextIssues } from "./chromium-identity-text.js";
export { ChromiumIdentityTextError, CHROMIUM_IDENTITY_TEXT_FIELDS } from "./chromium-identity-text.js";
export { chromiumGraphicsConstraintsExpectation } from "./chromium-graphics-constraints.js";
export { chromiumMobileRasterExpectation } from "./chromium-numbers.js";
import type { RequirementPayloads } from "./requirement-values.js";
import { resolveClientHints, resolveClientHintsFullVersions, resolveTimezone, type FingerprintSchema } from "../fingerprint-core/index.js";
import { parseProfileBrowserAction, type ProfileBrowserAction, type ProfileBrowserActionIntent } from "../profile-core/index.js";
import { isPositiveChromiumUint32, positiveChromiumFloat32 } from "./chromium-numbers.js";
export type { ProfileBrowserAction, ProfileBrowserActionResult } from "../profile-core/index.js";

export const browserBridgeModule = "Browser Bridge";

export type BrowserBridgeTarget = "chromium";
export type BridgeGroup =
  | "Config Bridge"
  | "Identity Bridge"
  | "Locale/Time Bridge"
  | "Graphics Bridge"
  | "Font/Text Bridge"
  | "Network Identity Bridge"
  | "Capability Bridge"
  | "Context Propagation Bridge";
export type CarrierRequirementKind = "patch" | "hook" | "inject" | "cdp" | "args" | "proxy" | "config-only" | "diagnostic-only";
export type ProductInputOwner = "Profile Core" | "Fingerprint Core" | "Browser Storage" | "Proxy Core" | "Runtime Settings";

const supportedBridgeGroups: readonly BridgeGroup[] = [
  "Config Bridge",
  "Identity Bridge",
  "Locale/Time Bridge",
  "Graphics Bridge",
  "Font/Text Bridge",
  "Network Identity Bridge",
  "Capability Bridge",
  "Context Propagation Bridge"
];
const supportedCarrierKinds: readonly CarrierRequirementKind[] = [
  "patch",
  "hook",
  "inject",
  "cdp",
  "args",
  "proxy",
  "config-only",
  "diagnostic-only"
];
const supportedProductInputOwners: readonly ProductInputOwner[] = [
  "Profile Core",
  "Fingerprint Core",
  "Browser Storage",
  "Proxy Core",
  "Runtime Settings"
];

export interface BrowserBridgeInput {
  readonly profileId: string;
  readonly fingerprint: FingerprintBridgeInput;
  readonly browserStorage?: BrowserStorageBridgeInput;
  readonly proxy?: ProxyBridgeInput;
  readonly runtimeSettings: RuntimeSettingsBridgeInput;
  readonly policy?: BrowserBridgePolicy;
  readonly requestedAt?: Date;
}

export interface FingerprintBridgeInput {
  readonly id: string;
  readonly schemaVersion: 1;
  readonly schema: FingerprintSchema;
}

export interface BrowserStorageBridgeInput {
  readonly id: string;
}

export interface ProxyBridgeInput {
  readonly id: string;
  readonly mode: "none" | "http" | "socks5";
  readonly endpoint?: string;
  readonly requiresAuthentication?: boolean;
}

export interface RuntimeSettingsBridgeInput {
  readonly id: string;
  readonly target: BrowserBridgeTarget;
  readonly headless: boolean;
  readonly browserUiLocale?: string;
  readonly certificateErrorPolicy?: "default" | "ignore";
  readonly allowedCarriers?: readonly CarrierRequirementKind[];
  readonly startupUrl?: string;
}

export interface BrowserBridgePolicy {
  readonly allowDiagnosticOnly?: boolean;
}

export interface ExecutionPlan {
  readonly id: string;
  readonly profileId: string;
  readonly target: BrowserBridgeTarget;
  readonly createdAt: Date;
  readonly requirements: readonly CarrierRequirement[];
}

export interface BrowserControlExecutionPlan extends ExecutionPlan {
  readonly control: {
    readonly sessionId: string;
    readonly launchPlanId: string;
    readonly action: ProfileBrowserAction;
    readonly purpose?: "startup";
  };
}

export interface ProfileStorageTransferPlan extends ExecutionPlan {
  readonly storageTransfer: {
    readonly direction: "export" | "import";
    readonly browserStorageId: string;
    readonly fingerprintId: string;
    readonly transactionId?: string;
    readonly parentProfileId?: string;
    readonly offlineInspection?: true;
  };
}

/** Storage transfer retains the same owner configuration without applying launch carriers. */
export function createProfileStorageTransferPlan(configuration: BrowserBridgeInput, direction: "export" | "import", transactionId?: string): ProfileStorageTransferPlan {
  if (!configuration.browserStorage?.id || !["export", "import"].includes(direction)) {
    throw new BrowserBridgeValidationError("Profile storage transfer requires an owned binding.", []);
  }
  if (transactionId !== undefined && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(transactionId)) throw new BrowserBridgeValidationError("Storage transfer transaction is invalid.", []);
  return { ...createExecutionPlan(configuration), storageTransfer: {
    direction, browserStorageId: configuration.browserStorage.id, fingerprintId: configuration.fingerprint.id, ...(transactionId ? { transactionId } : {})
  } };
}

export function createProfileStorageCleanupPlan(input: { readonly profileId: string; readonly browserStorageId: string; readonly fingerprintId: string; readonly transactionId: string }): ProfileStorageTransferPlan {
  if (!input.profileId || !input.browserStorageId || !input.fingerprintId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(input.transactionId)) {
    throw new BrowserBridgeValidationError("Storage cleanup ownership is invalid.", []);
  }
  return { id: `${input.profileId}:storage-cleanup:${input.transactionId}`, profileId: input.profileId, target: "chromium", createdAt: new Date(), requirements: [],
    storageTransfer: { direction: "import", browserStorageId: input.browserStorageId, fingerprintId: input.fingerprintId, transactionId: input.transactionId } };
}

/** Logical target writes execute the Bridge-owned offline import policy. */
export function createPortableProfileStorageImportPlan(configuration: BrowserBridgeInput, transactionId: string): ProfileStorageTransferPlan {
  const plan = createProfileStorageTransferPlan(configuration, "import", transactionId);
  return { ...plan, storageTransfer: { ...plan.storageTransfer, offlineInspection: true, parentProfileId: plan.profileId } };
}

/** A transient storage job remains subordinate to its parent Core transfer command. */
export function createProfileStorageInspectionPlan(parent: ProfileStorageTransferPlan, transactionId: string): ProfileStorageTransferPlan {
  if (!parent.profileId || !parent.storageTransfer?.browserStorageId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(transactionId)) {
    throw new BrowserBridgeValidationError("Storage inspection ownership is invalid.", []);
  }
  return { ...parent, id: `${parent.id}:inspection:${transactionId}`, profileId: `transfer-${transactionId}`, requirements: [],
    storageTransfer: { ...parent.storageTransfer, direction: "import", parentProfileId: parent.profileId, offlineInspection: true, transactionId } };
}

export function createBrowserControlExecutionPlan(input: {
  readonly configuration: BrowserBridgeInput;
  readonly intent: ProfileBrowserActionIntent;
  readonly actionId: string;
  readonly sessionId: string;
  readonly launchPlanId: string;
  readonly purpose?: "startup";
}): BrowserControlExecutionPlan {
  const action = parseProfileBrowserAction(input.intent.action);
  if (input.intent.profileId !== input.configuration.profileId) {
    throw new BrowserBridgeValidationError("Browser action does not match the Profile configuration.", []);
  }
  if (input.purpose === "startup" && (action.action !== "navigate" || action.url !== input.configuration.runtimeSettings.startupUrl)) {
    throw new BrowserBridgeValidationError("Startup navigation must match Runtime Settings.", []);
  }
  const plan: BrowserControlExecutionPlan = {
    id: `${input.intent.profileId}:control:${input.actionId}`,
    profileId: input.intent.profileId,
    target: input.configuration.runtimeSettings.target,
    createdAt: input.intent.requestedAt,
    control: { sessionId: input.sessionId, launchPlanId: input.launchPlanId, action, ...(input.purpose ? { purpose: input.purpose } : {}) },
    requirements: [requirement("runtime.browser-control", "Config Bridge", input.purpose === "startup" ? "Runtime Settings" : "Profile Core", input.purpose === "startup" ? "runtimeSettings.startupUrl" : "profile.browserAction", "cdp", {
      expectedValue: { action: action.action, ...(input.purpose ? { purpose: input.purpose } : {}) },
      observable: `Browser Control ${action.action}`,
      evidenceSource: "Runtime Adapter owned browser action"
    })]
  };
  assertValidExecutionPlan(input.configuration, plan);
  assertBrowserControlExecutionPlan(plan);
  if (!input.actionId.trim()) throw new BrowserBridgeValidationError("Browser action ID is required.", []);
  return plan;
}

export function createStartupNavigationExecutionPlan(input: {
  readonly configuration: BrowserBridgeInput;
  readonly actionId: string;
  readonly sessionId: string;
  readonly launchPlanId: string;
  readonly requestedAt?: Date;
}): BrowserControlExecutionPlan | undefined {
  const url = input.configuration.runtimeSettings.startupUrl;
  if (!url) return undefined;
  return createBrowserControlExecutionPlan({ ...input, purpose: "startup", intent: {
    profileId: input.configuration.profileId, action: { action: "navigate", url },
    requestedAt: input.requestedAt ?? input.configuration.requestedAt ?? new Date()
  } });
}

export function assertBrowserControlExecutionPlan(plan: BrowserControlExecutionPlan): void {
  const control = plan.control;
  const requirement = plan.requirements[0];
  const sourceMatches = control?.purpose === "startup"
    ? requirement?.owner === "Runtime Settings" && requirement.sourcePath === "runtimeSettings.startupUrl"
    : control?.purpose === undefined && requirement?.owner === "Profile Core" && requirement.sourcePath === "profile.browserAction";
  if (!plan.id || !plan.profileId || plan.target !== "chromium" || !control?.sessionId || !control.launchPlanId ||
      plan.requirements.length !== 1 || requirement.id !== "runtime.browser-control" || requirement.kind !== "cdp" ||
      requirement.bridgeGroup !== "Config Bridge" || !sourceMatches) {
    throw new BrowserBridgeValidationError("Browser control requires an owned bounded execution plan.", []);
  }
  const action = parseProfileBrowserAction(control.action);
  const expected = requirement.expectedValue as { action?: unknown; purpose?: unknown };
  if (expected?.action !== action.action || expected.purpose !== control.purpose || control.purpose === "startup" && action.action !== "navigate") {
    throw new BrowserBridgeValidationError("Browser control action differs from its execution requirement.", []);
  }
}

export interface CarrierRequirement {
  readonly id: string;
  readonly bridgeGroup: BridgeGroup;
  readonly owner: ProductInputOwner;
  readonly sourcePath: string;
  readonly kind: CarrierRequirementKind;
  readonly expectedValue: unknown;
  readonly diagnostic: DiagnosticExpectation;
}

export interface DiagnosticExpectation {
  readonly observable: string;
  readonly evidenceSource: string;
}

export interface BrowserBridgeValidationIssue {
  readonly path: string;
  readonly message: string;
}


export class BrowserBridgeValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly BrowserBridgeValidationIssue[]
  ) {
    super(message);
    this.name = "BrowserBridgeValidationError";
  }
}

export function createExecutionPlan(input: BrowserBridgeInput): ExecutionPlan {
  assertChromiumIdentityText(input.fingerprint.schema);
  const requirements = [
    requirement("runtime.launch", "Config Bridge", "Runtime Settings", "runtimeSettings", "args", {
      expectedValue: { headless: input.runtimeSettings.headless, browserUiLocale: input.runtimeSettings.browserUiLocale, certificateErrorPolicy: input.runtimeSettings.certificateErrorPolicy ?? "default" },
      observable: "browser launch mode and runtime policy",
      evidenceSource: "Runtime Adapter launch arguments"
    }),
    ...identityRequirements(input.fingerprint.schema),
    ...localeTimeRequirements(input.fingerprint.schema),
    ...configRequirements(input.fingerprint.schema),
    ...mobileRequirements(input.fingerprint.schema),
    ...graphicsRequirements(input.fingerprint.schema, input.fingerprint.id),
    ...fontTextRequirements(input.fingerprint.schema, input.fingerprint.id),
    ...capabilityRequirements(input.fingerprint.schema),
    ...networkRequirements(input.fingerprint.schema, input.proxy),
    ...contextPropagationRequirements(input.fingerprint.schema)
  ];

  const plan: ExecutionPlan = {
    id: `${input.profileId}:${input.runtimeSettings.target}:${input.requestedAt?.toISOString() ?? new Date().toISOString()}`,
    profileId: input.profileId,
    target: input.runtimeSettings.target,
    createdAt: input.requestedAt ?? new Date(),
    requirements
  };

  assertValidExecutionPlan(input, plan);

  return plan;
}

export function assertValidExecutionPlan(input: BrowserBridgeInput, plan: ExecutionPlan): void {
  const issues = validateExecutionPlan(input, plan);

  if (issues.length > 0) {
    throw new BrowserBridgeValidationError("Browser Bridge input cannot produce a valid execution plan.", issues);
  }
}

export function validateExecutionPlan(
  input: BrowserBridgeInput,
  plan: ExecutionPlan
): readonly BrowserBridgeValidationIssue[] {
  const issues: BrowserBridgeValidationIssue[] = [];
  issues.push(...chromiumIdentityTextIssues(input.fingerprint.schema).map(issue => ({ path: `fingerprint.schema.${issue.field}`, message: issue.message })));
  const allowedCarriers = input.runtimeSettings.allowedCarriers;
  const requirementIds = new Set<string>();

  requireText(issues, "profileId", input.profileId);
  requireText(issues, "fingerprint.id", input.fingerprint.id);
  requireText(issues, "runtimeSettings.id", input.runtimeSettings.id);

  if (input.fingerprint.schemaVersion !== 1) {
    issues.push({ path: "fingerprint.schemaVersion", message: "must be schema version 1" });
  }

  if (input.runtimeSettings.target !== "chromium") {
    issues.push({ path: "runtimeSettings.target", message: "must be chromium" });
  }

  for (const requirement of plan.requirements) {
    if (requirementIds.has(requirement.id)) {
      issues.push({ path: `requirements.${requirement.id}`, message: "must be unique" });
    }

    requirementIds.add(requirement.id);

    if (!supportedBridgeGroups.includes(requirement.bridgeGroup)) {
      issues.push({
        path: `requirements.${requirement.id}.bridgeGroup`,
        message: `bridge group ${String(requirement.bridgeGroup)} is not supported`
      });
    }

    if (!supportedProductInputOwners.includes(requirement.owner)) {
      issues.push({
        path: `requirements.${requirement.id}.owner`,
        message: `product input owner ${String(requirement.owner)} is not supported`
      });
    }

    if (!supportedCarrierKinds.includes(requirement.kind)) {
      issues.push({
        path: `requirements.${requirement.id}.kind`,
        message: `carrier requirement ${String(requirement.kind)} is not supported`
      });
    }

    if (allowedCarriers && !allowedCarriers.includes(requirement.kind)) {
      issues.push({
        path: `requirements.${requirement.id}.kind`,
        message: `carrier requirement ${requirement.kind} is not allowed by runtime settings`
      });
    }

    if (requirement.kind === "proxy" && (!input.proxy || input.proxy.mode === "none")) {
      issues.push({
        path: `requirements.${requirement.id}.kind`,
        message: "proxy requirement needs a Proxy Core input"
      });
    }

    if (requirement.id === "network.proxy" && requirement.kind === "args") {
      const value = requirement.expectedValue;
      const direct = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
      if (!input.proxy || input.proxy.mode !== "none" || requirement.owner !== "Proxy Core" || !direct ||
          !Object.hasOwn(direct, "mode") || direct.mode !== "none" || !Object.hasOwn(direct, "proxyId") ||
          typeof direct.proxyId !== "string" || !direct.proxyId || direct.proxyId !== input.proxy.id ||
          direct.endpoint !== undefined && direct.endpoint !== "" || direct.authentication !== undefined) {
        issues.push({ path: `requirements.${requirement.id}.expectedValue`,
          message: "Direct network arguments require matching validated Proxy Core input without an endpoint or authentication." });
      }
    }

    if (requirement.owner === "Browser Storage" && !input.browserStorage) {
      issues.push({
        path: `requirements.${requirement.id}.owner`,
        message: "Browser Storage requirement needs a Browser Storage input"
      });
    }

    requireText(issues, `requirements.${requirement.id}.sourcePath`, requirement.sourcePath);
    requireText(issues, `requirements.${requirement.id}.diagnostic.observable`, requirement.diagnostic.observable);
    requireText(issues, `requirements.${requirement.id}.diagnostic.evidenceSource`, requirement.diagnostic.evidenceSource);

    if (requirement.kind === "diagnostic-only" && input.policy?.allowDiagnosticOnly === false) {
      issues.push({
        path: `requirements.${requirement.id}.kind`,
        message: "diagnostic-only requirement is disabled by policy"
      });
    }
  }

  return issues;
}

function identityRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  return [
    requirement("identity.clientHintsMetadata", "Identity Bridge", "Fingerprint Core", "fingerprint.schema.browser", "patch", {
      expectedValue: resolveClientHints(schema),
      observable: "navigator.userAgentData low and high entropy values",
      evidenceSource: "browser Client Hints probe and request headers"
    }),
    requirement("identity.clientHintsFullVersions", "Identity Bridge", "Fingerprint Core", "fingerprint.schema.browser", "diagnostic-only", {
      expectedValue: resolveClientHintsFullVersions(schema),
      observable: "full user-agent version and native Client Hints full versions",
      evidenceSource: "native isolated-reader full-version coherence probe"
    }),
    requirement("identity.userAgent", "Identity Bridge", "Fingerprint Core", "fingerprint.schema.browser.userAgent", "hook", {
      expectedValue: schema.browser.userAgent,
      observable: "navigator.userAgent",
      evidenceSource: "browser script probe"
    }),
    requirement("identity.browserMajor", "Identity Bridge", "Fingerprint Core", "fingerprint.schema.browser.majorVersion", "diagnostic-only", {
      expectedValue: schema.browser.majorVersion,
      observable: "configured major versus observed Chromium user-agent token",
      evidenceSource: "native user-agent version coherence probe"
    }),
    requirement(
      "identity.clientHintsPlatform",
      "Identity Bridge",
      "Fingerprint Core",
      "fingerprint.schema.browser.clientHintsPlatform",
      "patch",
      {
        expectedValue: schema.browser.clientHintsPlatform,
        observable: "navigator.userAgentData.platform",
        evidenceSource: "browser script probe and request headers"
      }
    ),
    requirement("identity.platform", "Identity Bridge", "Fingerprint Core", "fingerprint.schema.hardware.platform", "hook", {
      expectedValue: schema.hardware.platform,
      observable: "navigator.platform and UA platform coherence",
      evidenceSource: "browser script probe"
    })
  ];
}

function localeTimeRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  return [
    requirement("locale.geolocation", "Locale/Time Bridge", "Fingerprint Core", "fingerprint.schema.location", "patch", {
      expectedValue: schema.location,
      observable: "permission-preserving native W3C geolocation coordinates and errors",
      evidenceSource: "native fixed-provider gate and independently observed position callbacks"
    }),
    requirement("locale.primary", "Locale/Time Bridge", "Fingerprint Core", "fingerprint.schema.locale.locale", "patch", {
      expectedValue: schema.locale.locale,
      observable: "navigator.language",
      evidenceSource: "browser script probe"
    }),
    requirement("locale.languages", "Locale/Time Bridge", "Fingerprint Core", "fingerprint.schema.locale.languages", "hook", {
      expectedValue: schema.locale.languages,
      observable: "navigator.languages",
      evidenceSource: "browser script probe"
    }),
    requirement("locale.timezone", "Locale/Time Bridge", "Fingerprint Core", "fingerprint.schema.locale.timezone", "patch", {
      expectedValue: resolveTimezone(schema.locale.timezone),
      observable: "Intl.DateTimeFormat().resolvedOptions().timeZone",
      evidenceSource: "browser script probe"
    })
  ];
}

function mobileRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  const mobile = schema.mobile;
  if (!mobile || !["native", "android"].includes(mobile.mode)) {
    throw new BrowserBridgeValidationError("Mobile intent is invalid.", [{ path: "fingerprint.schema.mobile", message: "must declare native or android mode" }]);
  }
  const mode = requirement("mobile.mode", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.mobile.mode", "diagnostic-only", {
    expectedValue: mobile.mode, observable: "configured native mobile mode versus current saved intent", evidenceSource: "native parser receipt and protected browser observation"
  });
  if (mobile.mode === "native") return [mode];
  const { model, orientation, maxTouchPoints } = mobile;
  if (typeof model !== "string" || (orientation !== "portrait" && orientation !== "landscape") || typeof maxTouchPoints !== "number") {
    throw new BrowserBridgeValidationError("Android intent is incomplete.", [{ path: "fingerprint.schema.mobile", message: "requires model, orientation and touch contacts" }]);
  }
  return [mode, requirement("mobile.android", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.mobile", "patch", {
    expectedValue: { mode: "android", model, orientation, maxTouchPoints },
    observable: "native mobile model, viewport, orientation, pointer and touch", evidenceSource: "protected browser snapshot and native input"
  })];
}

function configRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  if (!isPositiveChromiumUint32(schema.hardware.concurrency)) {
    throw new BrowserBridgeValidationError("Hardware concurrency exceeds native numeric limits.", [
      { path: "fingerprint.schema.hardware.concurrency", message: "must be a positive unsigned 32-bit integer" }
    ]);
  }
  return [
    requirement("display.screen", "Config Bridge", "Fingerprint Core", "fingerprint.schema.display", "patch", {
      expectedValue: chromiumDisplayExpectation(schema.display),
      observable: "native logical screen dimensions and device media queries",
      evidenceSource: "browser script and CSS media probes"
    }),
    requirement("display.viewport", "Config Bridge", "Fingerprint Core", "fingerprint.schema.display", "args", {
      expectedValue: chromiumDisplayExpectation(schema.display),
      observable: "initial native window bounds and content viewport",
      evidenceSource: "browser script probe"
    }),
    requirement("hardware.concurrency", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.hardware.concurrency", "hook", {
      expectedValue: schema.hardware.concurrency,
      observable: "navigator.hardwareConcurrency",
      evidenceSource: "browser script probe"
    }),
    requirement("hardware.deviceMemory", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.hardware.deviceMemory", "hook", {
      expectedValue: chromiumFloat32Expectation(schema.hardware.deviceMemory, "fingerprint.schema.hardware.deviceMemory"),
      observable: "navigator.deviceMemory",
      evidenceSource: "browser script probe"
    })
  ];
}

function chromiumDisplayExpectation(display: FingerprintSchema["display"]): FingerprintSchema["display"] {
  return {
    width: display.width,
    height: display.height,
    deviceScaleFactor: chromiumFloat32Expectation(display.deviceScaleFactor, "fingerprint.schema.display.deviceScaleFactor")
  };
}

function chromiumFloat32Expectation(value: number, path: string): number {
  const projected = positiveChromiumFloat32(value);
  if (projected === undefined) {
    throw new BrowserBridgeValidationError("Fingerprint value exceeds native numeric limits.", [
      { path, message: "must have a positive finite native float32 representation" }
    ]);
  }
  return projected;
}

function graphicsRequirements(schema: FingerprintSchema, fingerprintId: string): readonly CarrierRequirement[] {
  return [
    ...([Object.keys(schema.graphicsConstraints.webglLimits).length, schema.graphicsConstraints.webglDisabledExtensions.length,
      Object.keys(schema.graphicsConstraints.webgpuLimits).length, schema.graphicsConstraints.webgpuDisabledFeatures.length].some(Boolean)
      ? [requirement("graphics.constraints", "Graphics Bridge", "Fingerprint Core", "fingerprint.schema.graphicsConstraints", "patch", {
        expectedValue: schema.graphicsConstraints, observable: "bounded native limits and disabled optional capabilities",
        evidenceSource: "protected GPU observations and independent allocation/device-request controls"
      })] : []),
    requirement("graphics.shaderPrecision", "Graphics Bridge", "Fingerprint Core", "fingerprint.schema.graphics", "diagnostic-only", {
      expectedValue: "native", observable: "actual native shader precision ranges and arithmetic backend",
      evidenceSource: "protected native getShaderPrecisionFormat observations; no numeric precision simulation"
    }),
    requirement("graphics.webgl", "Graphics Bridge", "Fingerprint Core", "fingerprint.schema.graphics", "hook", {
      expectedValue: {
        vendor: schema.graphics.webglVendor,
        renderer: schema.graphics.webglRenderer
      },
      observable: "WebGL vendor and renderer",
      evidenceSource: "browser WebGL probe"
    }),
    requirement("graphics.canvasNoise", "Graphics Bridge", "Fingerprint Core", "fingerprint.schema.graphics.canvasNoise", noiseCarrier(schema.graphics.canvasNoise), {
      expectedValue: {
        policy: schema.graphics.canvasNoise,
        seed: schema.graphics.canvasNoiseSeed
      },
      observable: "canvas readback and encoding hash",
      evidenceSource: "browser canvas probe"
    }),
    requirement("graphics.audioNoise", "Graphics Bridge", "Fingerprint Core", "fingerprint.schema.graphics.audioNoise", schema.graphics.audioNoise === "stable" ? "patch" : "diagnostic-only", {
      expectedValue: { policy: schema.graphics.audioNoise, seed: fingerprintId },
      observable: "OfflineAudioContext hash",
      evidenceSource: "browser audio probe"
    }),
    requirement("graphics.webgpu", "Graphics Bridge", "Fingerprint Core", "fingerprint.schema.graphics.webgpu", webGpuCarrier(schema.graphics.webgpu), {
      expectedValue: schema.graphics.webgpu,
      observable: "WebGPU API presence and adapter availability",
      evidenceSource: "browser WebGPU probe"
    })
  ];
}

function fontTextRequirements(schema: FingerprintSchema, fingerprintId: string): readonly CarrierRequirement[] {
  return [
    requirement("fontText.expectedFamilies", "Font/Text Bridge", "Fingerprint Core", "fingerprint.schema.fontText.expectedFamilies", "patch", {
      expectedValue: schema.fontText.expectedFamilies,
      observable: "font availability and fallback samples",
      evidenceSource: "browser font probe"
    }),
    requirement("fontText.clientRects", "Font/Text Bridge", "Fingerprint Core", "fingerprint.schema.fontText.clientRects", clientRectsCarrier(schema.fontText.clientRects), {
      expectedValue: { policy: schema.fontText.clientRects, seed: fingerprintId },
      observable: "Element DOMRect and Range DOMRect",
      evidenceSource: "browser layout probe"
    })
  ];
}

function capabilityRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  const pdfVisibility = schema.media.plugins === "hidden" || schema.media.pdfViewer === "hidden" ? "hidden" : "real";
  return [
    ...(schema.media.mediaDevices === "metadata" ? [requirement("media.deviceLabels", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.mediaMetadata.deviceLabels", "patch", {
      expectedValue: schema.mediaMetadata.deviceLabels,
      observable: "native permission-visible device labels and local capture track labels",
      evidenceSource: "native isolated-reader enumeration and separate actual capture"
    })] : []),
    ...(schema.media.speechVoices === "custom" ? [requirement("media.voiceNames", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.mediaMetadata.voiceNames", "patch", {
      expectedValue: schema.mediaMetadata.voiceNames,
      observable: "native voice display names with unchanged source URI and synthesis binding",
      evidenceSource: "native isolated-reader voice catalog and separate selected-voice playback"
    })] : []),
    requirement("media.plugins", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.media", visibilityCarrier(pdfVisibility), {
      expectedValue: pdfVisibility,
      observable: "navigator.plugins",
      evidenceSource: "browser script probe"
    }),
    requirement("media.pdfViewer", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.media", visibilityCarrier(pdfVisibility), {
      expectedValue: pdfVisibility,
      observable: "PDF viewer exposure",
      evidenceSource: "browser script probe"
    }),
    requirement("media.mediaDevices", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.media.mediaDevices", mediaDevicesCarrier(schema.media.mediaDevices), {
      expectedValue: schema.media.mediaDevices,
      observable: "navigator.mediaDevices.enumerateDevices",
      evidenceSource: "browser script probe and permission probe"
    }),
    requirement("media.speechVoices", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.media.speechVoices", speechVoicesCarrier(schema.media.speechVoices), {
      expectedValue: schema.media.speechVoices,
      observable: "speechSynthesis.getVoices",
      evidenceSource: "browser script probe"
    }),
    requirement("media.highSignalApis", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.media.highSignalApis", highSignalApiCarrier(schema.media.highSignalApis), {
      expectedValue: schema.media.highSignalApis,
      observable: "high-signal API presence",
      evidenceSource: "browser script probe"
    }),
    requirement("capabilities.permissions", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.capabilities.permissions", permissionsCarrier(schema.capabilities.permissions), {
      expectedValue: schema.capabilities.permissions,
      observable: "permissions API state",
      evidenceSource: "browser permissions probe"
    })
  ];
}

function networkRequirements(schema: FingerprintSchema, proxy: ProxyBridgeInput | undefined): readonly CarrierRequirement[] {
  const requirements: CarrierRequirement[] = [
    requirement("privacy.doNotTrack", "Network Identity Bridge", "Fingerprint Core", "fingerprint.schema.privacy.doNotTrack", schema.privacy.doNotTrack === "native" ? "diagnostic-only" : "patch", {
      expectedValue: schema.privacy.doNotTrack === "native" ? undefined : schema.privacy.doNotTrack === "enabled" ? "1" : null,
      observable: "native navigator.doNotTrack; request headers require separate active evidence",
      evidenceSource: "native isolated-reader page snapshot"
    }),
    requirement("network.webRtc", "Network Identity Bridge", "Fingerprint Core", "fingerprint.schema.network.webRtc", webRtcCarrier(schema.network.webRtc), {
      expectedValue: schema.network.webRtc,
      observable: "WebRTC ICE candidates and local address exposure",
      evidenceSource: "browser WebRTC probe"
    }),
    requirement("network.portGuard", "Network Identity Bridge", "Fingerprint Core", "fingerprint.schema.network.portGuard", portGuardCarrier(schema.network.portGuard), {
      expectedValue: {
        policy: schema.network.portGuard,
        allowlist: schema.network.portAllowlist
      },
      observable: "localhost port probe behavior",
      evidenceSource: "browser network probe"
    })
  ];

  if (!proxy) {
    return requirements;
  }

  requirements.push(
    requirement("network.proxy", "Network Identity Bridge", "Proxy Core", "proxy", proxy.mode === "none" ? "args" : "proxy", {
      expectedValue: {
        proxyId: proxy.id,
        mode: proxy.mode,
        endpoint: proxy.endpoint,
        ...(proxy.requiresAuthentication ? { authentication: proxy.mode === "http" ? "native-http-basic" : "unsupported" } : {})
      },
      observable: "network exit",
      evidenceSource: "diagnostics endpoint"
    })
  );

  return requirements;
}

function contextPropagationRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  return [
    requirement("context.propagation", "Context Propagation Bridge", "Fingerprint Core", "fingerprint.schema", "inject", {
      expectedValue: {
        identity: schema.browser.userAgent,
        locale: schema.locale.languages,
        display: chromiumDisplayExpectation(schema.display),
        graphics: {
          webglVendor: schema.graphics.webglVendor,
          webglRenderer: schema.graphics.webglRenderer
        },
        capabilities: {
          mediaDevices: schema.media.mediaDevices,
          highSignalApis: schema.media.highSignalApis
        }
      },
      observable: "runtimePropagation",
      evidenceSource: "browser worker and iframe probes"
    })
  ];
}

function requirement<K extends keyof RequirementPayloads>(
  id: K,
  bridgeGroup: BridgeGroup,
  owner: ProductInputOwner,
  sourcePath: string,
  kind: CarrierRequirementKind,
  diagnostic: DiagnosticExpectation & { readonly expectedValue: NoInfer<RequirementPayloads[K]> }
): CarrierRequirement {
  return {
    id,
    bridgeGroup,
    owner,
    sourcePath,
    kind,
    expectedValue: diagnostic.expectedValue,
    diagnostic: {
      observable: diagnostic.observable,
      evidenceSource: diagnostic.evidenceSource
    }
  };
}

function noiseCarrier(policy: "off" | "stable"): CarrierRequirementKind {
  return policy === "stable" ? "hook" : "diagnostic-only";
}

function webGpuCarrier(policy: "disabled" | "report-only"): CarrierRequirementKind {
  return policy === "disabled" ? "patch" : "diagnostic-only";
}

function clientRectsCarrier(policy: "native" | "stable-noise" | "diagnostic-only"): CarrierRequirementKind {
  if (policy === "stable-noise") return "patch";
  if (policy === "diagnostic-only") return "diagnostic-only";
  return "config-only";
}

function visibilityCarrier(policy: "real" | "hidden"): CarrierRequirementKind {
  return policy === "hidden" ? "patch" : "diagnostic-only";
}

function mediaDevicesCarrier(policy: "real" | "empty" | "metadata"): CarrierRequirementKind {
  return policy === "real" ? "diagnostic-only" : "patch";
}

function speechVoicesCarrier(policy: "real" | "empty" | "custom"): CarrierRequirementKind {
  return policy === "real" ? "diagnostic-only" : "patch";
}

function highSignalApiCarrier(policy: "real" | "hidden" | "diagnostic-only"): CarrierRequirementKind {
  return policy === "hidden" ? "patch" : "diagnostic-only";
}

function permissionsCarrier(permissions: readonly unknown[]): CarrierRequirementKind {
  return permissions.length > 0 ? "cdp" : "config-only";
}

function webRtcCarrier(policy: "default" | "block" | "relay-only"): CarrierRequirementKind {
  if (policy === "block") return "patch";
  if (policy === "relay-only") return "proxy";
  return "diagnostic-only";
}

function portGuardCarrier(policy: "off" | "block-localhost"): CarrierRequirementKind {
  return policy === "block-localhost" ? "patch" : "config-only";
}

function requireText(issues: BrowserBridgeValidationIssue[], path: string, value: string | undefined): void {
  if (!value?.trim()) {
    issues.push({ path, message: "must be a non-empty string" });
  }
}
