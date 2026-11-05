export interface ChromiumPermissionCommand {
  readonly permission: { readonly name: string };
  readonly setting: "granted" | "denied" | "prompt";
  readonly origin?: string;
}

export function chromiumPermissionCommands(value: unknown): readonly ChromiumPermissionCommand[] {
  if (!Array.isArray(value)) throw new Error("Permission requirements must contain records.");
  const records = new Map<string, ChromiumPermissionCommand | undefined>();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.name !== "string" || !item.name.trim()) {
      throw new Error("Permission requirements must contain named records.");
    }
    if (!["default", "granted", "denied", "prompt"].includes(item.state)) throw new Error("Permission setting is invalid.");
    if (item.origin !== undefined && (typeof item.origin !== "string" || !item.origin.trim())) {
      throw new Error("Permission origin is invalid.");
    }
    const origin = item.origin === undefined ? undefined : canonicalOrigin(item.origin);
    const key = JSON.stringify([item.name, origin ?? null]);
    records.set(key, item.state === "default" ? undefined : {
      permission: { name: item.name }, setting: item.state, ...(origin === undefined ? {} : { origin })
    });
  }
  return [...records.values()].filter((command): command is ChromiumPermissionCommand => command !== undefined);
}

function canonicalOrigin(value: string): string {
  try {
    const origin = new URL(value).origin;
    if (origin !== "null") return origin;
  } catch { /* Native Chromium rejects unsupported or invalid origins. */ }
  return value;
}
