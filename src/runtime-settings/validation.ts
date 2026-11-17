import { RUNTIME_SETTING_ENUMS } from "./model.js";
import { RuntimeSettingsValidationError } from "./errors.js";
import { parseStartupUrl } from "./startup.js";
import { assertRuntimeLaunchArgumentsSafe } from "./launch-safety.js";
import type { RuntimeSettingsIssue, RuntimeSettingsUpdate } from "./model.js";

export const RUNTIME_SETTINGS_LIMITS = { textLength: 32768, arrayLength: 256, localeLength: 128 } as const;
export const MUTABLE_SETTINGS_KEYS = ["target", "mode", "browserMajorVersion", "paths", "launchArgs", "extensionPolicy", "browserUiLocale", "certificateErrorPolicy", "startupUrl", "allowedCarriers"] as const;
const pathKeys = ["userDataRoot", "downloadRoot", "chromiumSourceRoot", "chromiumBuildOutputRoot", "productExecutablePath", "executablePath"];
const policyKeys = ["allowlist", "denylist", "extraArgs"];
const extensionKeys = ["mode", "allowedExtensionIds", "allowedExtensionPaths"];
const optionalKeys = ["browserMajorVersion", "browserUiLocale", "startupUrl"];

export function settingsObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function invalid(field: string, code: RuntimeSettingsIssue["code"] = "invalid-value"): never {
  throw new RuntimeSettingsValidationError("Runtime Settings are invalid.", [`${field} is invalid.`], field, code);
}
function record(value: unknown, field: string, keys: readonly string[]) {
  if (!settingsObject(value)) invalid(field || "runtimeSettings", "invalid-type");
  const unknown = Object.keys(value).find(key => !keys.includes(key));
  if (unknown) invalid(field ? `${field}.${unknown}` : unknown, "unknown-field");
  return value;
}
function text(value: unknown, field: string, optional = false, nativeWhitespace = false): string | undefined {
  if (optional && value === undefined) return undefined;
  if (typeof value !== "string" || value.length > RUNTIME_SETTINGS_LIMITS.textLength || (nativeWhitespace ? /[\u0000-\u0008\u000a-\u001f\u007f\ud800-\udfff]/u : /[\u0000-\u001f\u007f\ud800-\udfff]/u).test(value)) invalid(field, "invalid-type");
  if (!value.trim()) { if (optional) return undefined; invalid(field); }
  return value;
}
function member(value: unknown, field: string, values: readonly string[]) {
  if (typeof value !== "string" || !values.includes(value)) invalid(field);
  return value;
}
function strings(value: unknown, field: string, nativeWhitespace = false): readonly string[] {
  if (!Array.isArray(value) || value.length > RUNTIME_SETTINGS_LIMITS.arrayLength) invalid(field, "invalid-type");
  return value.map((entry, index) => text(entry, `${field}[${index}]`, false, nativeWhitespace)!);
}
function parseField(key: typeof MUTABLE_SETTINGS_KEYS[number], value: unknown, full: boolean): unknown {
  if (key === "target" || key === "mode" || key === "certificateErrorPolicy") return member(value, key, RUNTIME_SETTING_ENUMS[key]);
  if (key === "browserMajorVersion") {
    if (value === undefined) return undefined;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) invalid(key);
    return value;
  }
  if (key === "browserUiLocale") {
    const locale = text(value, key, true);
    if (locale === undefined) return undefined;
    if (locale.length > RUNTIME_SETTINGS_LIMITS.localeLength) invalid(key);
    try { Intl.getCanonicalLocales(locale); } catch { invalid(key); }
    return locale;
  }
  if (key === "startupUrl") return parseStartupUrl(value);
  if (key === "allowedCarriers") {
    const values = strings(value, key);
    for (const entry of values) member(entry, key, RUNTIME_SETTING_ENUMS.carrier);
    if (new Set(values).size !== values.length) invalid(key);
    return values;
  }
  const keys = key === "paths" ? pathKeys : key === "launchArgs" ? policyKeys : extensionKeys;
  const body = record(value, key, keys), result: Record<string, unknown> = {};
  for (const field of keys) {
    const required = key === "paths" ? ["userDataRoot", "downloadRoot"].includes(field) : true;
    if (!Object.hasOwn(body, field) && (!full || !required)) continue;
    const path = `${key}.${field}`, raw = body[field];
    if (!full && raw === undefined && !(key === "paths" && !required)) continue;
    if (key === "paths") result[field] = text(raw, path, !required);
    else if (key === "extensionPolicy" && field === "mode") result[field] = member(raw, path, RUNTIME_SETTING_ENUMS.extensionMode);
    else {
      const values = strings(raw, path, key === "launchArgs");
      if (key === "launchArgs" && field === "extraArgs") assertRuntimeLaunchArgumentsSafe(values);
      result[field] = values;
    }
    if (full && raw !== undefined && result[field] === undefined) invalid(path);
  }
  return result;
}

/** The owner parses raw values. Transport adapters must not stringify, split or discard input. */
export function parseRuntimeSettingsUpdate(input: unknown): RuntimeSettingsUpdate {
  const body = record(input, "", MUTABLE_SETTINGS_KEYS), result: Record<string, unknown> = {};
  for (const key of MUTABLE_SETTINGS_KEYS) {
    if (!Object.hasOwn(body, key)) continue;
    if (body[key] === undefined && !["browserUiLocale", "startupUrl"].includes(key)) continue;
    result[key] = parseField(key, body[key], false);
  }
  return result as RuntimeSettingsUpdate;
}

export function runtimeSettingsIssues(input: unknown): readonly RuntimeSettingsIssue[] {
  if (!settingsObject(input)) return [{ field: "record", code: "invalid-type", message: "Runtime Settings must be an object." }];
  const issues: RuntimeSettingsIssue[] = [];
  function check(field: string, operation: () => unknown, immutable = false) {
    try { operation(); }
    catch (error) {
      const path = error instanceof RuntimeSettingsValidationError ? error.field ?? field : field;
      issues.push({ field: path, code: immutable ? "immutable-record" : error instanceof RuntimeSettingsValidationError ? error.code ?? "invalid-value" : "invalid-value", message: `${path} is invalid.` });
    }
  }
  const keys = [...MUTABLE_SETTINGS_KEYS, "id", "profileId", "schemaVersion", "createdAt", "updatedAt"];
  for (const key of Object.keys(input)) if (!keys.includes(key)) issues.push({ field: key, code: "unknown-field", message: `${key} is unsupported.` });
  check("id", () => opaqueId(input.id, "id"), true);
  if (input.profileId !== undefined) check("profileId", () => opaqueId(input.profileId, "profileId"), true);
  if (input.schemaVersion !== 1) issues.push({ field: "schemaVersion", code: "immutable-record", message: "Runtime Settings schema version is unsupported." });
  for (const field of ["createdAt", "updatedAt"]) check(field, () => settingsDate(input[field], field), true);
  for (const key of MUTABLE_SETTINGS_KEYS) {
    if (optionalKeys.includes(key) && input[key] === undefined) continue;
    check(key, () => {
      const parsed = parseField(key, input[key], true);
      if ((key === "startupUrl" || key === "browserUiLocale") && parsed !== input[key]) invalid(key);
    });
  }
  return issues;
}

export function assertRuntimeSettingsData(input: unknown): void {
  const issues = runtimeSettingsIssues(input);
  if (issues.length) throw new RuntimeSettingsValidationError("Runtime Settings are invalid.", issues.map(issue => issue.message), issues[0].field);
}

export function settingsDate(value: unknown, field: string): Date {
  if (value instanceof Date && Number.isFinite(value.getTime())) return new Date(value.getTime());
  if (typeof value !== "string") invalid(field);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) invalid(field);
  return date;
}

/** Only known mutable keys enter a management repair draft; extra stored payload is never exposed. */
export function editableRuntimeSettings(input: Record<string, unknown>): Readonly<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  for (const key of MUTABLE_SETTINGS_KEYS) {
    if (optionalKeys.includes(key) && input[key] === undefined) continue;
    const value = input[key];
    if (["paths", "launchArgs", "extensionPolicy"].includes(key) && settingsObject(value)) {
      const keys = key === "paths" ? pathKeys : key === "launchArgs" ? policyKeys : extensionKeys;
      result[key] = Object.fromEntries(keys.filter(field => Object.hasOwn(value, field)).map(field => [field, editableValue(value[field])]));
    } else result[key] = editableValue(value);
  }
  return structuredClone(result);
}

function editableValue(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(entry => Array.isArray(entry) || settingsObject(entry) ? null : editableValue(entry));
  return null;
}

function opaqueId(value: unknown, field: string): void { if (typeof value !== "string" || !value.trim()) invalid(field); }
