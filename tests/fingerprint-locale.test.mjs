import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";

register();
const core = await import("../src/fingerprint-core/index.ts");
const make = locale => core.createFingerprint({ id: "locale-owner", name: "Locale owner", schema: { locale } });
const ownerIssue = path => error => error.name === "FingerprintValidationError" && error.issues.some(issue => issue.path === path);

test("primary language and preference edits cannot save conflicting native expectations", () => {
  const original = make({ locale: "fr-FR", languages: ["fr-FR", "fr"] });
  const before = core.serializeFingerprint(original);
  for (const locale of [{ locale: "fr-CA" }, { languages: ["fr-CA", "fr"] }]) {
    assert.throws(() => core.updateFingerprint(original, { schema: { locale } }), ownerIssue("schema.locale.locale"));
    assert.deepEqual(core.serializeFingerprint(original), before);
  }
  assert.throws(() => make({ locale: "fr-CA", languages: ["fr-FR", "fr"] }), ownerIssue("schema.locale.locale"));
});

test("language tokens reject native splitting trimming and underscore rewriting before persistence", () => {
  for (const value of [" fr-FR", "fr-FR ", "fr_FR", "fr-FR,en", "fr-FR;q=0.9", "fr\nFR", "fr\0FR", "fr-😀", "fr--FR"]) {
    assert.throws(() => make({ locale: value, languages: [value] }), ownerIssue("schema.locale.locale"));
    assert.throws(() => make({ locale: "fr-FR", languages: ["fr-FR", value] }), ownerIssue("schema.locale.languages"));
  }
  assert.throws(() => make({ locale: "fr-FR", languages: [] }), ownerIssue("schema.locale.languages"));
});

test("coherent sparse locale updates preserve explicit values and unrelated fingerprint fields", () => {
  const original = make({ locale: "fr-FR", languages: ["fr-FR", "fr"], timezone: "Europe/Paris" });
  const updated = core.updateFingerprint(original, { schema: { locale: { locale: "fr-CA", languages: ["fr-CA", "fr"] } } });
  assert.deepEqual(updated.schema, { ...original.schema, locale: { ...original.schema.locale, locale: "fr-CA", languages: ["fr-CA", "fr"] } });
  const timezoneOnly = core.updateFingerprint(updated, { schema: { locale: { timezone: "America/Toronto" } } });
  assert.equal(timezoneOnly.schema.locale.locale, "fr-CA");
  assert.deepEqual(timezoneOnly.schema.locale.languages, ["fr-CA", "fr"]);
  assert.deepEqual(original.schema.locale, { locale: "fr-FR", languages: ["fr-FR", "fr"], timezone: "Europe/Paris" });
});

test("coherent language token casing and private or extended subtags are preserved without canonicalization", () => {
  for (const language of ["en", "en-us", "zh-Hant-TW", "de-DE-u-nu-latn", "x-custom"]) {
    const saved = make({ locale: language, languages: [language, "en"] });
    assert.equal(saved.schema.locale.locale, language);
    assert.deepEqual(saved.schema.locale.languages, [language, "en"]);
  }
  assert.throws(() => make({ locale: "en-US", languages: ["en-us"] }), ownerIssue("schema.locale.locale"));
});

test("historical conflicting locale records remain inspectable but require explicit repair before execution", () => {
  const stored = core.serializeFingerprint(make({ locale: "fr-FR", languages: ["fr-FR", "fr"] }));
  stored.schema.locale.locale = "fr-CA";
  const before = JSON.stringify(stored), restored = core.deserializeFingerprint(stored, "locale-owner");
  assert.equal(JSON.stringify(stored), before);
  assert.equal(restored.schema.locale.locale, "fr-CA");
  assert.deepEqual(restored.schema.locale.languages, ["fr-FR", "fr"]);
  assert.ok(core.validateFingerprint(restored).some(issue => issue.path === "schema.locale.locale"));
  assert.throws(() => core.assertValidFingerprint(restored), ownerIssue("schema.locale.locale"));
  assert.throws(() => core.updateFingerprint(restored, { name: "Cannot hide invalid locale" }), ownerIssue("schema.locale.locale"));
  const repaired = core.updateFingerprint(restored, { schema: { locale: { languages: ["fr-CA", "fr"] } } });
  assert.deepEqual(core.validateFingerprint(repaired), []);
  assert.equal(JSON.stringify(stored), before);
});
