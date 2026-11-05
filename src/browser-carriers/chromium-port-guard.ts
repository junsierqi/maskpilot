import type { ExecutionPlan } from "../browser-bridge/index.js";

export interface ChromiumPortGuardConfiguration {
  readonly policy: "block-localhost";
  readonly allowlistBitmap: string;
}

/** Keep the native file and utility-process binding bounded for every valid port list. */
export function chromiumPortGuardConfiguration(plan: ExecutionPlan): ChromiumPortGuardConfiguration | undefined {
  const requirement = plan.requirements.find(entry => entry.id === "network.portGuard" && entry.kind === "patch");
  const value = requirement?.expectedValue;
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const configuration = value as { readonly policy?: unknown; readonly allowlist?: unknown };
  if (configuration.policy !== "block-localhost") return undefined;
  if (!Array.isArray(configuration.allowlist)) {
    throw new Error("Local port allowlist must contain integer ports from 1 through 65535.");
  }
  const bitmap = Buffer.alloc(8192);
  for (const port of configuration.allowlist as readonly unknown[]) {
    if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("Local port allowlist must contain integer ports from 1 through 65535.");
    }
    const byte = port >>> 3;
    bitmap[byte] = bitmap[byte]! | (1 << (port & 7));
  }
  return { policy: "block-localhost", allowlistBitmap: bitmap.toString("base64") };
}
