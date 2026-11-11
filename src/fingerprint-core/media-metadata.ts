import type { FingerprintSchema, FingerprintValidationIssue } from "./model.js";

const kinds = new Set(["audioinput", "videoinput", "audiooutput"]);
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const noncharacter = (value: string): boolean => [...value].some(character => {
  const codepoint = character.codePointAt(0)!;
  return codepoint >= 0xfdd0 && codepoint <= 0xfdef || (codepoint & 0xffff) >= 0xfffe;
});

function text(issues: FingerprintValidationIssue[], path: string, value: unknown): void {
  // The native wire uses UTF8; reject lone surrogates instead of silently changing names.
  if (typeof value !== "string" || /^\p{White_Space}*$/u.test(value) || value.length > 512 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value) || noncharacter(value)) {
    issues.push({ path, message: "must be nonempty well-formed text up to 512 UTF16 code units without C0 controls, DEL or noncharacter code points" });
  }
}

export function validateMediaMetadata(issues: FingerprintValidationIssue[], schema: FingerprintSchema): void {
  const labels = schema.mediaMetadata.deviceLabels, voices = schema.mediaMetadata.voiceNames;
  const textUnits = (record(labels) ? Object.values(labels) : []).filter((value): value is string => typeof value === "string").reduce((sum, value) => sum + value.length, 0) +
    (Array.isArray(voices) && voices.length <= 32 ? voices.flatMap(voice => record(voice) ? [voice.voiceURI, voice.name] : []) : []).filter((value): value is string => typeof value === "string").reduce((sum, value) => sum + value.length, 0);
  if (textUnits > 2048) issues.push({ path: "schema.mediaMetadata", message: "must contain at most 2048 UTF16 code units of alias text in total" });
  if (!record(labels)) issues.push({ path: "schema.mediaMetadata.deviceLabels", message: "must be a native device-kind label map" });
  else {
    for (const [kind, label] of Object.entries(labels)) {
      if (!kinds.has(kind)) issues.push({ path: "schema.mediaMetadata.deviceLabels", message: "supports only audioinput, videoinput and audiooutput labels; native identifiers remain unchanged" });
      else text(issues, `schema.mediaMetadata.deviceLabels.${kind}`, label);
    }
  }
  if (schema.media.mediaDevices === "metadata" && (!record(labels) || !Object.keys(labels).length)) {
    issues.push({ path: "schema.mediaMetadata.deviceLabels", message: "must contain at least one label in metadata mode" });
  }
  if (!Array.isArray(voices) || voices.length > 32) issues.push({ path: "schema.mediaMetadata.voiceNames", message: "must be an array of at most 32 native voice name aliases" });
  else {
    const sources = new Set<string>();
    voices.forEach((voice, index) => {
      const path = `schema.mediaMetadata.voiceNames[${index}]`;
      if (!record(voice) || Object.keys(voice).some(key => !["voiceURI", "name"].includes(key))) {
        issues.push({ path, message: "must contain only native voiceURI and display name" }); return;
      }
      text(issues, path + ".voiceURI", voice.voiceURI); text(issues, path + ".name", voice.name);
      if (typeof voice.voiceURI === "string") {
        if (sources.has(voice.voiceURI)) issues.push({ path: path + ".voiceURI", message: "must identify a unique native voice" });
        sources.add(voice.voiceURI);
      }
    });
  }
  if (schema.media.speechVoices === "custom" && (!Array.isArray(voices) || !voices.length)) {
    issues.push({ path: "schema.mediaMetadata.voiceNames", message: "must contain at least one native voice name alias in custom mode" });
  }
}
