import { isDeepStrictEqual } from "node:util";

// This function is serialized into the browser; keep its reads self-contained.
export function workletContextSnapshot() {
  const capabilities = {
    globalScope: globalThis.constructor?.name,
    navigatorAvailable: typeof navigator !== "undefined",
    intlAvailable: typeof Intl !== "undefined",
    dateAvailable: typeof Date !== "undefined"
  };
  const values = {}, unavailable = {}, notApplicable = {};
  const read = (key, getter) => {
    try {
      const value = getter();
      if (value === undefined) unavailable[key] = "This global scope does not expose the observable.";
      else values[key] = value;
    } catch { unavailable[key] = "The observable could not be read in this global scope."; }
  };
  if (capabilities.navigatorAvailable) {
    read("userAgent", () => navigator.userAgent);
    read("language", () => navigator.language);
    read("languages", () => Array.from(navigator.languages || []));
    read("hardware", () => ({ cpuCores: navigator.hardwareConcurrency, memoryGb: navigator.deviceMemory }));
  } else {
    notApplicable.navigator = "AudioWorkletGlobalScope does not define navigator.";
  }
  read("timezone", () => Intl.DateTimeFormat().resolvedOptions().timeZone);
  read("winterOffset", () => new Date("2024-01-15T12:00:00Z").getTimezoneOffset());
  read("summerOffset", () => new Date("2024-07-15T12:00:00Z").getTimezoneOffset());
  read("sampleRate", () => globalThis.sampleRate);
  read("currentFrame", () => globalThis.currentFrame);
  read("currentTime", () => globalThis.currentTime);
  return { capabilities, values, unavailable, notApplicable };
}

export function workletSnapshotIssues(snapshot, expected) {
  const issues = [];
  const compare = (key) => {
    if (!isDeepStrictEqual(snapshot.values?.[key], expected[key])) issues.push(`audioWorklet ${key} differs from the configured expectation.`);
  };
  if (snapshot.capabilities?.navigatorAvailable) {
    for (const key of ["userAgent", "language", "languages", "hardware"]) compare(key);
  }
  if (snapshot.capabilities?.intlAvailable) compare("timezone");
  if (snapshot.capabilities?.dateAvailable) {
    compare("winterOffset");
    compare("summerOffset");
  }
  for (const key of ["sampleRate", "currentFrame", "currentTime"]) {
    const value = snapshot.values?.[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (key === "sampleRate" && value === 0) ||
        (key === "currentFrame" && !Number.isInteger(value))) issues.push(`audioWorklet ${key} is invalid or unavailable.`);
  }
  return issues;
}
