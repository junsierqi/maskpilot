import type { FingerprintSchema, FingerprintValidationIssue, MobileProfile } from "./model.js";
import { chromiumUserAgentFullVersion } from "./user-agent.js";

export const MAX_MOBILE_TOUCH_POINTS = 16;

const fields = ["mode", "model", "orientation", "maxTouchPoints"] as const;
const androidFields = ["model", "orientation", "maxTouchPoints"] as const;
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

export function mergeMobile(base: MobileProfile, patch?: Partial<MobileProfile>): MobileProfile {
  if (patch === undefined) return base;
  // An explicit native reset removes prior Android intent, including malformed members.
  // Members explicitly supplied with that reset still undergo full validation.
  if (patch.mode === "native") return { ...patch } as MobileProfile;
  return { ...(record(base) ? base : {}), ...patch } as MobileProfile;
}

export function validateMobile(issues: FingerprintValidationIssue[], schema: FingerprintSchema): void {
  const mobile = schema.mobile;
  if (Object.keys(mobile).some(key => !fields.includes(key as typeof fields[number]))) {
    issues.push({ path: "schema.mobile", message: "must contain only supported mobile intent fields" });
  }
  if (mobile.mode !== "native" && mobile.mode !== "android") {
    issues.push({ path: "schema.mobile.mode", message: "must be native or android" });
    return;
  }
  if (mobile.mode === "native") {
    for (const key of androidFields) if (mobile[key] !== undefined) {
      issues.push({ path: `schema.mobile.${key}`, message: "must be omitted in native mode" });
    }
    return;
  }

  if (typeof mobile.model !== "string" || !/^[\u0020-\u007e]{1,128}$/u.test(mobile.model) || !mobile.model.trim()) {
    issues.push({ path: "schema.mobile.model", message: "must be nonblank printable ASCII text from 1 through 128 code units" });
  }
  if (mobile.orientation !== "portrait" && mobile.orientation !== "landscape") {
    issues.push({ path: "schema.mobile.orientation", message: "must be portrait or landscape in android mode" });
  } else {
    const { width, height } = schema.display;
    if (Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0 &&
        (mobile.orientation === "portrait" ? width > height : height > width)) {
      issues.push({ path: "schema.mobile.orientation", message: "must agree with the configured display dimensions" });
    }
  }
  if (typeof mobile.maxTouchPoints !== "number" || !Number.isInteger(mobile.maxTouchPoints) || mobile.maxTouchPoints < 1 || mobile.maxTouchPoints > MAX_MOBILE_TOUCH_POINTS) {
    issues.push({ path: "schema.mobile.maxTouchPoints", message: `must be an integer from 1 through ${MAX_MOBILE_TOUCH_POINTS}` });
  }

  const { browser, hardware } = schema;
  if (browser.clientHintsPlatform !== "Android") {
    issues.push({ path: "schema.browser.clientHintsPlatform", message: "must be Android for active Android simulation" });
  }
  if (typeof hardware.platform !== "string" || !/^Linux(?:\s|$)/u.test(hardware.platform)) {
    issues.push({ path: "schema.hardware.platform", message: "must declare a Linux navigator platform for active Android simulation" });
  }
  const ua = browser.userAgent, fullVersion = chromiumUserAgentFullVersion(ua);
  if (typeof ua !== "string" || !/\bAndroid\b/u.test(ua) || !fullVersion || Number(fullVersion.split(".")[0]) !== browser.majorVersion) {
    issues.push({ path: "schema.browser.userAgent", message: "must declare Android and one full Chromium version matching the configured browser major" });
  }
  const mobileHint = browser.clientHintsMobile ?? false;
  if (typeof ua === "string" && typeof mobileHint === "boolean" && /\bMobile\b/u.test(ua) !== mobileHint) {
    issues.push({ path: "schema.browser.clientHintsMobile", message: "must agree with the declared user agent Mobile token" });
  }
}
