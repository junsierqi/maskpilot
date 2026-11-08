import { type FingerprintSchema } from "./model.js";

export function resolveClientHints(schema: FingerprintSchema) {
  const browser = schema.browser;
  return {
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
