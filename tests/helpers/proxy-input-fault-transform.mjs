import { createHash } from "node:crypto";
import { realpath, readFile, writeFile, unlink, stat } from "node:fs/promises";
import { basename, join, sep, toNamespacedPath } from "node:path";
import { protectWindowsData } from "../../src/persistence/index.ts";
import { transformWindowsProtectedData } from "../../src/persistence/windows-host.ts";
import { chromiumProxyAuthenticationEntropy } from "../../src/browser-carriers/chromium-proxy-auth.ts";

let input = "";
for await (const chunk of process.stdin) { input += chunk; if (input.length > 16 * 1024) throw new Error("Fixture input exceeds its bound."); }
const { root, path, configuration, mode } = JSON.parse(input);
const actualRoot = await realpath(root);
if (!basename(actualRoot).startsWith("maskpilot-proxy-protection-")) throw new Error("Unscoped private-input fixture.");
for (const file of [path, configuration]) {
  if (!toNamespacedPath(await realpath(file)).toLowerCase().startsWith(toNamespacedPath(actualRoot).toLowerCase() + sep) || (await stat(file)).nlink !== 1) throw new Error("Unscoped fixture file.");
}
const modes = ["unchanged", "recovered", "ciphertext", "binding", "missing-binding", "metadata-plan", "metadata-profile", "metadata-proxy", "metadata-endpoint", "empty-credentials", "scheme", "missing", "previous-format", "oversized"];
if (!modes.includes(mode)) throw new Error("Unknown private-input fault.");
const before = await readFile(path), envelope = JSON.parse(before.toString("utf8"));
const config = JSON.parse(await readFile(configuration, "utf8"));
if (envelope.schemaVersion !== 2 || envelope.scheme !== "windows-dpapi-current-user" || typeof envelope.ciphertext !== "string") throw new Error("Actual protected spool was not produced.");
const entropy = chromiumProxyAuthenticationEntropy(config.proxyAuthenticationBinding);
const plaintext = await transformWindowsProtectedData("unprotect", Buffer.from(envelope.ciphertext, "base64"), entropy);
let descriptor;
try { descriptor = JSON.parse(plaintext.toString("utf8")); } finally { plaintext.fill(0); }
if (!descriptor.password || !descriptor.username || before.includes(Buffer.from(descriptor.password))) throw new Error("Protected input control failed.");
let metadataReprotectedWithOriginalEntropy = false;
if (mode.startsWith("metadata-") || mode === "empty-credentials") {
  if (mode === "metadata-plan") descriptor.planId += ":foreign";
  if (mode === "metadata-profile") descriptor.profileId += ":foreign";
  if (mode === "metadata-proxy") descriptor.proxyId += ":foreign";
  if (mode === "metadata-endpoint") descriptor.endpoint = "http://foreign-proxy.invalid:8080";
  if (mode === "empty-credentials") descriptor.username = descriptor.password = "";
  const bytes = Buffer.from(JSON.stringify(descriptor));
  try { envelope.ciphertext = (await protectWindowsData(bytes, entropy)).toString("base64"); }
  finally { bytes.fill(0); }
  metadataReprotectedWithOriginalEntropy = true;
}
if (mode === "ciphertext") envelope.ciphertext = Buffer.alloc(48, 7).toString("base64");
if (mode === "scheme") envelope.scheme = "unrecognized";
if (mode === "oversized") envelope.ciphertext = "A".repeat(180 * 1024);
if (mode === "binding" || mode === "missing-binding") {
  if (mode === "binding") config.proxyAuthenticationBinding = "0".repeat(64);
  else delete config.proxyAuthenticationBinding;
  await writeFile(configuration, JSON.stringify(config));
}
if (mode === "missing") await unlink(path);
else if (mode === "previous-format") await writeFile(path, JSON.stringify(descriptor));
else if (mode !== "unchanged") await writeFile(path, JSON.stringify(envelope));
const after = mode === "missing" ? null : await readFile(path);
await writeFile(join(actualRoot, `private-input-proof-${mode}.json`), JSON.stringify({
  mode, validationType: "fixture-only intervention of actual protected input before unchanged native spawn",
  realAccountDataUsed: false, actualProducerEnvelopeVersion: 2, actualProducerPasswordAbsent: true,
  configurationPathLength: configuration.length, privateInputPathLength: path.length,
  beforeSHA256: createHash("sha256").update(before).digest("hex"),
  afterSHA256: after && createHash("sha256").update(after).digest("hex"),
  metadataReprotectedWithOriginalEntropy, deliberateSyntheticPlaintextFixture: mode === "previous-format"
}), { flag: "wx" });
