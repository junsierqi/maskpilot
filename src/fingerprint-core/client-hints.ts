import { type FingerprintSchema } from "./model.js";
import { chromiumUserAgentFullVersion } from "./user-agent.js";

export function resolveClientHints(schema: FingerprintSchema) {
  const browser = schema.browser;
  return {
    ...(schema.mobile?.mode === "android" ? { model: schema.mobile.model } : {}),
    brands: browser.clientHintsBrands?.length ? browser.clientHintsBrands : [
      { brand: "Chromium", version: String(browser.majorVersion) },
      { brand: "Not A(Brand", version: "99" }
    ],
    platform: browser.clientHintsPlatform,
    platformVersion: browser.clientHintsPlatformVersion ?? "",
    architecture: browser.clientHintsArchitecture ?? (/Win|Intel|x86/iu.test(schema.hardware.platform) ? "x86" : ""),
    bitness: browser.clientHintsBitness ?? (/Win64|WOW64|x86_64|x64|Macintosh/iu.test(browser.userAgent) ? "64" : ""),
    mobile: browser.clientHintsMobile ?? false
  };
}

/** Known browser brands must agree with the declared full UA version. */
export function resolveClientHintsFullVersions(schema: FingerprintSchema) {
  const uaFullVersion = chromiumUserAgentFullVersion(schema.browser.userAgent);
  if (!uaFullVersion) return undefined;
  const major = uaFullVersion.split(".")[0];
  return {
    uaFullVersion,
    fullVersionList: resolveClientHints(schema).brands.map(({ brand, version }) => ({
      brand,
      version: /^(?:Chromium|Google Chrome)$/iu.test(brand) ? uaFullVersion
        : version.includes(".") ? version : version === major ? uaFullVersion : `${version}.0.0.0`
    }))
  };
}
