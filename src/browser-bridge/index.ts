import type { FingerprintSchema } from "../fingerprint-core/index.js";

export const browserBridgeModule = "Browser Bridge";

export type BrowserBridgeTarget = "chromium";
export type BridgeGroup =
  | "Config Bridge"
  | "Identity Bridge"
  | "Locale/Time Bridge"
  | "Graphics Bridge"
  | "Network Identity Bridge"
  | "Capability Bridge";
export type CarrierRequirementKind = "patch" | "hook" | "inject" | "cdp" | "args" | "proxy" | "config-only" | "diagnostic-only";
export type ProductInputOwner = "Profile Core" | "Fingerprint Core" | "Browser Storage" | "Proxy Core" | "Runtime Settings";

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
}

export interface RuntimeSettingsBridgeInput {
  readonly id: string;
  readonly target: BrowserBridgeTarget;
  readonly headless: boolean;
  readonly allowedCarriers?: readonly CarrierRequirementKind[];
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
  const requirements = [
    ...identityRequirements(input.fingerprint.schema),
    ...localeTimeRequirements(input.fingerprint.schema),
    ...configRequirements(input.fingerprint.schema),
    ...graphicsRequirements(input.fingerprint.schema),
    ...capabilityRequirements(input.fingerprint.schema),
    ...networkRequirements(input.proxy)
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
    requirement("identity.userAgent", "Identity Bridge", "Fingerprint Core", "fingerprint.schema.browser.userAgent", "hook", {
      expectedValue: schema.browser.userAgent,
      observable: "navigator.userAgent",
      evidenceSource: "browser script probe"
    }),
    requirement(
      "identity.clientHintsPlatform",
      "Identity Bridge",
      "Fingerprint Core",
      "fingerprint.schema.browser.clientHintsPlatform",
      "cdp",
      {
        expectedValue: schema.browser.clientHintsPlatform,
        observable: "navigator.userAgentData.platform",
        evidenceSource: "browser script probe and request headers"
      }
    )
  ];
}

function localeTimeRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  return [
    requirement("locale.languages", "Locale/Time Bridge", "Fingerprint Core", "fingerprint.schema.locale.languages", "hook", {
      expectedValue: schema.locale.languages,
      observable: "navigator.languages",
      evidenceSource: "browser script probe"
    }),
    requirement("locale.timezone", "Locale/Time Bridge", "Fingerprint Core", "fingerprint.schema.locale.timezone", "cdp", {
      expectedValue: schema.locale.timezone,
      observable: "Intl.DateTimeFormat().resolvedOptions().timeZone",
      evidenceSource: "browser script probe"
    })
  ];
}

function configRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  return [
    requirement("display.viewport", "Config Bridge", "Fingerprint Core", "fingerprint.schema.display", "args", {
      expectedValue: {
        width: schema.display.width,
        height: schema.display.height,
        deviceScaleFactor: schema.display.deviceScaleFactor
      },
      observable: "screen and viewport dimensions",
      evidenceSource: "browser script probe"
    })
  ];
}

function graphicsRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  return [
    requirement("graphics.webgl", "Graphics Bridge", "Fingerprint Core", "fingerprint.schema.graphics", "hook", {
      expectedValue: {
        vendor: schema.graphics.webglVendor,
        renderer: schema.graphics.webglRenderer
      },
      observable: "WebGL vendor and renderer",
      evidenceSource: "browser WebGL probe"
    })
  ];
}

function capabilityRequirements(schema: FingerprintSchema): readonly CarrierRequirement[] {
  return [
    requirement("media.plugins", "Capability Bridge", "Fingerprint Core", "fingerprint.schema.media.pluginsEnabled", "hook", {
      expectedValue: schema.media.pluginsEnabled,
      observable: "navigator.plugins",
      evidenceSource: "browser script probe"
    })
  ];
}

function networkRequirements(proxy: ProxyBridgeInput | undefined): readonly CarrierRequirement[] {
  if (!proxy || proxy.mode === "none") {
    return [];
  }

  return [
    requirement("network.proxy", "Network Identity Bridge", "Proxy Core", "proxy", "proxy", {
      expectedValue: {
        mode: proxy.mode,
        endpoint: proxy.endpoint
      },
      observable: "network exit",
      evidenceSource: "diagnostics endpoint"
    })
  ];
}

function requirement(
  id: string,
  bridgeGroup: BridgeGroup,
  owner: ProductInputOwner,
  sourcePath: string,
  kind: CarrierRequirementKind,
  diagnostic: DiagnosticExpectation & { readonly expectedValue: unknown }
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

function requireText(issues: BrowserBridgeValidationIssue[], path: string, value: string | undefined): void {
  if (!value?.trim()) {
    issues.push({ path, message: "must be a non-empty string" });
  }
}
