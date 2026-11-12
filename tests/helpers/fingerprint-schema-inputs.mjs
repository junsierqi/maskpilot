const malformed = [null, false, 3, "invalid", []];
export const invalidFingerprintSchemaInputs = [
  ...malformed.map((schema, index) => ({ tag: `root-${index}`, schema })),
  ...["browser", "locale", "display", "hardware", "graphics", "fontText", "media", "network", "capabilities"]
    .flatMap(group => malformed.map((value, index) => ({ tag: `${group}-${index}`, schema: { [group]: value } }))),
  ...[
    { locale: { languages: null } }, { fontText: { expectedFamilies: null } },
    { network: { portAllowlist: null } }, { capabilities: { permissions: null } },
    { locale: { locale: 42 } }, { locale: { languages: 42 } }, { locale: { languages: [42] } },
    { fontText: { expectedFamilies: 42 } }, { fontText: { expectedFamilies: [null] } },
    { network: { portAllowlist: {} } }, { network: { portAllowlist: ["80"] } },
    { capabilities: { permissions: {} } }, { capabilities: { permissions: [null] } },
    { capabilities: { permissions: [{ name: "geolocation", state: "prompt", origin: 42 }] } },
    { browser: { userAgent: 42 } }, { graphics: { webglVendor: 42 } },
    { locale: { timezone: true } }, { locale: { timezone: "Not/A_Timezone" } }, { locale: { timezone: " UTC " } },
    { locale: { timezone: "+05:00" } }, { locale: { timezone: "-08:00" } },
    { browser: { browserFamily: "not-chromium" } }, { browser: { browserFamily: null } }, { hardware: { platform: [] } },
    { unsupportedGroup: { value: "must-not-be-dropped" } },
    ...[null, false, 3, {}, []].map(canvasNoiseSeed => ({ graphics: { canvasNoiseSeed } })),
    { browser: { majorVersion: Number.MAX_SAFE_INTEGER + 1 } },
    { hardware: { concurrency: Number.MAX_SAFE_INTEGER + 1 } },
    { display: { width: Number.MAX_SAFE_INTEGER + 1 } },
    { locale: { languages: [] } }, { fontText: { expectedFamilies: [] } }
  ].map((schema, index) => ({ tag: `leaf-${index}`, schema })),
  ...[
    { locale: { locale: "fr-CA" } },
    { locale: { languages: ["fr-CA", "fr"] } },
    { locale: { locale: "fr-CA", languages: ["fr-FR", "fr"] } },
    ...[" fr-FR", "fr-FR ", "fr_FR", "fr-FR,en", "fr-FR;q=0.9", "fr\nFR"].map(value => ({ locale: { locale: value, languages: [value] } }))
  ].map((schema, index) => ({ tag: `locale-coherence-${index}`, schema }))
];
