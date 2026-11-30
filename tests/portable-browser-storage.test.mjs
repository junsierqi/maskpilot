import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const { parsePortableBrowserStorage: parse, parseLiveCookies, convertCookieTransfer, preparePortableBrowserStorage, parseCookieCompatibilityIssues } = await import("../src/browser-storage/index.ts");
const { portableCookieFromNative: fromNative, portableCookieForNative: toNative } = await import("../src/runtime-adapter/portable-cookies.ts");
const { projectPortableFingerprintSchema, createFingerprint } = await import("../src/fingerprint-core/index.ts");
const raw = { name: "session", value: "sensitive-fixture", domain: "example.test", path: "/private", secure: true, httpOnly: true, sameSite: "None", expires: -1, session: true, priority: "High", sourceScheme: "Secure", sourcePort: 443, partitionKey: "https://top.test" };
const bundle = cookie => ({ format: "maskpilot.browser-storage/v1", cookies: [cookie], localStorage: [{ storageKey: "https://example.test/", entries: [["unicode-\u4e2d\ud83d\ude80", "\u0000\ud800value"]] }] });

test("portable Cookie mapping preserves an absent security dimension and rejects incompatible target semantics", () => {
  for (const major of [122, 149]) {
    const native = { ...raw, partitionKey: major === 122 ? raw.partitionKey : { topLevelSite: raw.partitionKey, hasCrossSiteAncestor: false } };
    const portable = fromNative(native), parsed = parse(bundle(portable));
    assert.equal(parsed.cookies[0].expires, undefined);
    assert.equal(parsed.cookies[0].domain, undefined);
    assert.equal(parsed.cookies[0].url, "https://example.test/");
    assert.deepEqual(parsed.cookies[0].partitionKey, major === 122 ? { topLevelSite: raw.partitionKey } : native.partitionKey);
    const wire = toNative(parsed.cookies[0], major);
    assert.equal(wire.priority, "High"); assert.equal(wire.sourcePort, 443); assert.equal(wire.httpOnly, true);
    assert.deepEqual(fromNative({ ...wire, domain: raw.domain, session: true }), portable);
    assert.throws(() => toNative(parsed.cookies[0], major === 122 ? 149 : 122), error => error.reason === "partition-dimension");
    assert.deepEqual(parse(JSON.parse(JSON.stringify(parsed))), parsed);
    assert.equal(parsed.localStorage[0].entries[0][1], "\u0000\ud800value");
  }
  const portable = fromNative(raw);
  for (const hasCrossSiteAncestor of [false, true]) assert.throws(() => toNative({ ...portable, partitionKey: { ...portable.partitionKey, hasCrossSiteAncestor } }, 122));
  for (const major of [122, 149]) {
    assert.throws(() => toNative({ ...portable, partitionKey: undefined, sameParty: true }, major), error => error.reason === "same-party");
    assert.equal(toNative({ ...portable, partitionKey: undefined, sameParty: false }, major).sameParty, major === 122 ? false : undefined);
  }
  assert.throws(() => fromNative({ ...raw, partitionKeyOpaque: true }));
});

test("compatibility preparation omits whole indexed records and pending seeds while preserving the full source", () => {
  const partitioned = fromNative(raw), ordinary = { ...partitioned, name: "ordinary", partitionKey: undefined };
  const backup = { portable: { ...bundle(partitioned), cookies: [ordinary, partitioned] }, initialization: { status: "pending", cookies: [partitioned, ordinary], cookieCount: 2 }, native: { unchanged: true } };
  const original = structuredClone(backup), issues = [{ area: "cookies", index: 1, reason: "partition-dimension" }, { area: "initialization", index: 0, reason: "partition-dimension" }];
  const result = preparePortableBrowserStorage(backup, issues);
  assert.deepEqual(result.portable.cookies, [ordinary]);
  assert.deepEqual(result.portable.localStorage, backup.portable.localStorage);
  assert.deepEqual(result.backup.initialization.cookies, [ordinary]);
  assert.equal(result.backup.initialization.cookieCount, 1);
  assert.deepEqual(result.backup.portable, original.portable);
  assert.deepEqual(backup, original);
  const policyCookie = { ...ordinary, sameParty: true };
  const policyBackup = { ...backup, portable: { ...backup.portable, cookies: [policyCookie] }, initialization: { ...backup.initialization, cookies: [policyCookie], cookieCount: 1 } };
  const policyIssues = ["cookies", "initialization"].map(area => ({ area, index: 0, reason: "same-party" }));
  const policyResult = preparePortableBrowserStorage(policyBackup, policyIssues);
  assert.deepEqual(policyResult.portable.cookies, []);
  assert.deepEqual(policyResult.backup.initialization.cookies, []);
  assert.deepEqual(policyResult.skippedCookies, policyIssues);
  assert.equal(policyBackup.portable.cookies[0].sameParty, true);
  assert.equal(policyBackup.initialization.cookies[0].sameParty, true);
  assert.deepEqual(result.skippedCookies, issues);
  assert.throws(() => preparePortableBrowserStorage(backup, [{ ...issues[0], index: 2 }]));
  assert.throws(() => preparePortableBrowserStorage({ ...backup, initialization: { ...backup.initialization, status: "applied" } }, [issues[1]]));
  for (const bad of [[issues[0], issues[0]], [{ ...issues[0], reason: "unknown" }], [{ ...issues[0], index: -1 }], [{ ...issues[0], extra: true }], [{ ...issues[0], area: ["cookies"] }], [{ ...issues[0], reason: ["partition-dimension"] }]]) assert.throws(() => parseCookieCompatibilityIssues(bad));
});

test("logical collections reject invalid scope unknown attributes duplicate records and lossy formats before writes", () => {
  const cookie = fromNative(raw);
  for (const bad of [{ ...cookie, secure: false }, { ...cookie, partitionKey: {} }, { ...cookie, sourcePort: 0 }, { ...cookie, sourcePort: 65536 }, { ...cookie, sourceScheme: "unknown" }, { ...cookie, priority: "unknown" },
    { ...cookie, priority: ["High"] }, { ...cookie, sameSite: ["None"] }, { ...cookie, sourceScheme: ["Secure"] },
    { ...cookie, value: "invalid-\ud800" }, { ...cookie, path: "/invalid/\udfff" }]) {
    assert.throws(() => parseLiveCookies([bad]));
    assert.throws(() => parse(bundle(bad)));
  }
  assert.throws(() => parse(bundle({ ...cookie, futureScope: true })));
  assert.throws(() => parse({ ...bundle(cookie), cookies: [cookie, cookie] }));
  assert.throws(() => parse({ ...bundle(cookie), localStorage: [bundle(cookie).localStorage[0], bundle(cookie).localStorage[0]] }));
  assert.throws(() => parse({ ...bundle(cookie), localStorage: [{ storageKey: "https://example.test/", entries: [["x", "1"], ["x", "2"]] }] }));
  assert.throws(() => parse({ ...bundle(cookie), cookies: Array(100001).fill(cookie) }));
  for (const format of ["netscape", "set-cookie"]) assert.throws(() => convertCookieTransfer({ cookies: [cookie], format, origin: "https://example.test/" }));
  assert.deepEqual(convertCookieTransfer({ cookies: [cookie], format: "json" }).cookies, parseLiveCookies([cookie]));
});

test("fingerprint portability reports unknown intent without changing known configuration or accepting invalid coherence", () => {
  const original = createFingerprint({ id: "portable-fp", name: "portable" });
  const source = { ...original.schema, futureGroup: { enabled: true }, browser: { ...original.schema.browser, futureOptional: "retained metadata" } };
  const result = projectPortableFingerprintSchema(source);
  assert.deepEqual(result.ignoredFields.sort(), ["schema.browser.futureOptional", "schema.futureGroup"]);
  const imported = createFingerprint({ id: original.id, name: original.name, schema: result.schema });
  assert.equal(imported.id, original.id); assert.equal(imported.schema.browser.userAgent, original.schema.browser.userAgent);
  assert.equal(imported.schema.browser.futureOptional, "retained metadata");
  assert.equal(source.futureGroup.enabled, true);
  assert.throws(() => createFingerprint({ id: "invalid", name: "invalid", schema: projectPortableFingerprintSchema({ ...source, browser: { ...source.browser, majorVersion: "invalid" } }).schema }));
});


test("portable Native Cookie names retain empty long and Unicode producer identities without relaxing manual input", () => {
  const base = { value: "fixture", url: "https://native-cookie.example/", path: "/", secure: true, httpOnly: true, priority: "High", sourceScheme: "Secure", sourcePort: 443 };
  for (const name of ["", "x".repeat(300), "名", "\u00a0bound\u00a0"]) {
    const cookie = { ...base, name };
    assert.equal(parse(bundle(cookie)).cookies[0].name, name);
    assert.throws(() => parseLiveCookies([cookie]), "Manual input policy remains unchanged");
    assert.equal(toNative(parse(bundle(cookie)).cookies[0], 149).name, name);
  }
});

test("portable Native Cookie bounds reject empty pairs invalid bytes oversized combined values and insecure prefixes", () => {
  const base = { name: "cookie", value: "v", url: "https://native-cookie.example/", secure: true };
  assert.equal(parse(bundle({ ...base, name: "n".repeat(4095) })).cookies[0].name.length, 4095);
  for (const cookie of [
    { ...base, name: "", value: "" }, { ...base, name: "n".repeat(4096) },
    ...["bad;name", "bad=name", "bad\u0000name", "bad\u007fname", "\ud800"].map(name => ({ ...base, name })),
    { ...base, value: "\udfff" }, { ...base, name: "__Secure-session", secure: false },
    { ...base, name: "__Host-session", domain: "native-cookie.example" },
    { ...base, name: "__Host-session", path: "/private" }
  ]) assert.throws(() => parse(bundle(cookie)));
});
