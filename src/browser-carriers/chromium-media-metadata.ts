import type { ExecutionPlan } from "../browser-bridge/index.js";
import type { RequirementPayloads } from "../browser-bridge/requirement-values.js";

export interface ChromiumMediaMetadataConfiguration {
  readonly deviceLabels?: RequirementPayloads["media.deviceLabels"];
  readonly voiceNames?: RequirementPayloads["media.voiceNames"];
}

const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const text = (value: unknown): value is string => typeof value === "string" && !/^\p{White_Space}*$/u.test(value) &&
  value.length <= 512 && Buffer.byteLength(value, "utf8") <= 4096 && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value) &&
  ![...value].some(character => { const codepoint = character.codePointAt(0)!; return codepoint >= 0xfdd0 && codepoint <= 0xfdef || (codepoint & 0xffff) >= 0xfffe; });

/** Validate the native representation without changing Core alias data or defaults. */
export function chromiumMediaMetadataConfiguration(plan: ExecutionPlan): ChromiumMediaMetadataConfiguration | undefined {
  const value = (id: string) => plan.requirements.find(row => row.id === id)?.expectedValue;
  const devices = value("media.mediaDevices") === "metadata", voices = value("media.speechVoices") === "custom";
  const labels = value("media.deviceLabels"), names = value("media.voiceNames");
  if (!devices && labels !== undefined || !voices && names !== undefined) throw new Error("Inactive native media aliases cannot execute.");
  if (!devices && !voices) return undefined;
  if (devices && (!object(labels) || !Object.keys(labels).length || Object.entries(labels).some(([kind, label]) =>
    !["audioinput", "videoinput", "audiooutput"].includes(kind) || !text(label)))) throw new Error("Native device label configuration is invalid.");
  if (voices && (!Array.isArray(names) || !names.length || names.length > 32 || names.some(name => !object(name) ||
    Object.keys(name).some(key => !["voiceURI", "name"].includes(key)) || !text(name.voiceURI) || !text(name.name)) ||
    new Set(names.map(name => name.voiceURI)).size !== names.length)) throw new Error("Native voice name configuration is invalid.");
  const textUnits = [...(devices ? Object.values(labels as Record<string, string>) : []),
    ...(voices ? (names as RequirementPayloads["media.voiceNames"]).flatMap(name => [name.voiceURI, name.name]) : [])].reduce((sum, value) => sum + value.length, 0);
  if (textUnits > 2048) throw new Error("Native media alias text budget is exceeded.");
  return {
    ...(devices ? { deviceLabels: { ...labels as RequirementPayloads["media.deviceLabels"] } } : {}),
    ...(voices ? { voiceNames: (names as RequirementPayloads["media.voiceNames"]).map(name => ({ voiceURI: name.voiceURI, name: name.name })) } : {})
  };
}
