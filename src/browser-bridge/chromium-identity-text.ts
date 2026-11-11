import { resolveClientHints, type FingerprintSchema } from "../fingerprint-core/index.js";

export const CHROMIUM_IDENTITY_TEXT_FIELDS = [
  "browser.userAgent", "browser.clientHintsPlatform", "browser.clientHintsBrands",
  "browser.clientHintsPlatformVersion", "browser.clientHintsArchitecture", "browser.clientHintsBitness"
] as const;
export type ChromiumIdentityTextField = typeof CHROMIUM_IDENTITY_TEXT_FIELDS[number];

export class ChromiumIdentityTextError extends Error {
  readonly code = "MP_BRIDGE_IDENTITY_TEXT_UNSUPPORTED";
  constructor(readonly field: ChromiumIdentityTextField) {
    super(`Chromium cannot apply fingerprint field ${field} consistently. Remove unsupported text before starting.`);
    this.name = "ChromiumIdentityTextError";
  }
}

function wellFormed(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const point = value.codePointAt(index)!;
    if (point >= 0xd800 && point <= 0xdfff) return false;
    if (point > 0xffff) index++;
  }
  return true;
}

/** Validate target representations without rewriting stored Fingerprint Core data. */
export function chromiumIdentityTextIssues(schema: FingerprintSchema): readonly { readonly field: ChromiumIdentityTextField; readonly message: string }[] {
  const issues: { field: ChromiumIdentityTextField; message: string }[] = [];
  const userAgent = schema.browser.userAgent;
  if (typeof userAgent !== "string" || !wellFormed(userAgent) || /[\u0000\r\n]/u.test(userAgent)) {
    issues.push({ field: "browser.userAgent", message: "must be well-formed Unicode without NUL, CR or LF" });
  }
  const hints = resolveClientHints(schema);
  const structured = (field: ChromiumIdentityTextField, values: readonly unknown[]) => {
    if (values.some(value => typeof value !== "string" || /[^\u0020-\u007e]/u.test(value))) {
      issues.push({ field, message: "must use printable ASCII for native structured HTTP headers" });
    }
  };
  structured("browser.clientHintsPlatform", [hints.platform]);
  structured("browser.clientHintsBrands", hints.brands.flatMap(brand => [brand.brand, brand.version]));
  structured("browser.clientHintsPlatformVersion", [hints.platformVersion]);
  structured("browser.clientHintsArchitecture", [hints.architecture]);
  structured("browser.clientHintsBitness", [hints.bitness]);
  return issues;
}

export function assertChromiumIdentityText(schema: FingerprintSchema): void {
  const issue = chromiumIdentityTextIssues(schema)[0];
  if (issue) throw new ChromiumIdentityTextError(issue.field);
}
