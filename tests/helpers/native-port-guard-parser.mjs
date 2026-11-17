import assert from "node:assert/strict";
import { createServer } from "node:net";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createFingerprint } from "../../src/fingerprint-core/index.ts";
import { createExecutionPlan } from "../../src/browser-bridge/index.ts";
import { createChromiumProcessRuntimeAdapter } from "./native-runtime-adapter.mjs";
import { createNativeParserRuntime } from "./native-parser-runtime.mjs";
import { connectChromiumPage } from "./chromium-cdp.mjs";
import { observeLocalPorts } from "./local-port-observation.mjs";

const root = process.env.MASKPILOT_PORT_PARSER_ROOT;
const executable = process.env.MASKPILOT_PORT_PARSER_EXECUTABLE;
const targetPort = Number(process.env.MASKPILOT_PORT_PARSER_TARGET_PORT);
assert.ok(root && executable && Number.isInteger(targetPort) && targetPort > 0 && targetPort <= 65535);
const bitmap = Buffer.alloc(8192);
bitmap[targetPort >>> 3] |= 1 << (targetPort & 7);
const full = Buffer.alloc(8192, 255); full[0] = 254;
const reserved = Buffer.alloc(8192); reserved[0] = 1;
const cases = [
  { name: "absent", value: undefined, allowed: true },
  { name: "null", value: null, allowed: true },
  { name: "scalar", value: "block-localhost", allowed: true },
  { name: "empty", value: {}, allowed: true },
  { name: "off", value: { policy: "off" }, allowed: true },
  { name: "unknown", value: { policy: "unknown", allowlistBitmap: bitmap.toString("base64") }, allowed: true },
  { name: "wrong-case", value: { policy: "BLOCK-LOCALHOST" }, allowed: true },
  { name: "missing-bitmap", value: { policy: "block-localhost" }, allowed: false },
  ...[null, false, 1, "", "invalid-base64", Buffer.alloc(1).toString("base64"), Buffer.alloc(8193).toString("base64"),
    `@${Buffer.alloc(8192).toString("base64").slice(1)}`, reserved.toString("base64")].map((value, index) => ({
    name: `malformed-bitmap-${index}`, value: { policy: "block-localhost", allowlistBitmap: value }, allowed: false
  })),
  { name: "none-allowed", value: { policy: "block-localhost", allowlistBitmap: Buffer.alloc(8192).toString("base64") }, allowed: false },
  { name: "target-allowed", value: { policy: "block-localhost", allowlistBitmap: bitmap.toString("base64") }, allowed: true },
  { name: "all-allowed", value: { policy: "block-localhost", allowlistBitmap: full.toString("base64") }, allowed: true },
  { name: "in-process-blocked", value: { policy: "block-localhost" }, allowed: false, inProcess: true }
];
const base = createExecutionPlan({ profileId: "port-parser", fingerprint: createFingerprint({ id: "fp", name: "Native parser" }),
  runtimeSettings: { id: "settings", target: "chromium", headless: true } });
const plan = { ...base, requirements: base.requirements.filter(requirement => requirement.id !== "network.portGuard") };
const admission = createChromiumProcessRuntimeAdapter({ defaultExecutablePath: executable, defaultUserDataRoot: join(root, "native") });
const adapter = createNativeParserRuntime({ defaultExecutablePath: executable, defaultUserDataRoot: join(root, "native") });
const observed = [];
for (const [index, item] of cases.entries()) {
  const listener = createServer();
  await new Promise(complete => listener.listen(0, "127.0.0.1", complete));
  const port = listener.address().port;
  await new Promise(complete => listener.close(complete));
  const id = `port-parser-${index}`, path = join(root, `${id}.json`);
  await writeFile(path, JSON.stringify({ schemaVersion: 1, profileId: id, fingerprint: { network: { portGuard: item.value } } }));
  let session, page;
  try {
    if (item.inProcess) {
      await assert.rejects(admission.launch({ sessionId: id + "-refused", adapterKind: "chromium", plan: { ...plan, id, profileId: id },
        runtimeConfigPath: path, launchArgs: ["--enable-features=NetworkServiceInProcess2"], requestedAt: new Date() }),
      error => error.name === "RuntimeAdapterError" && /Unsafe runtime launch arguments/u.test(error.message));
    }
    session = await adapter.launch({ sessionId: id, adapterKind: "chromium", plan: { ...plan, id, profileId: id }, runtimeConfigPath: path,
      launchArgs: [`--remote-debugging-port=${port}`, ...(item.inProcess ? ["--enable-features=NetworkServiceInProcess2"] : [])], requestedAt: new Date() });
    assert.equal(session.status, "running");
    page = await connectChromiumPage(port);
    const targets = [{ id: "http", url: `http://127.0.0.1:${targetPort}/probe` }, { id: "ws", url: `ws://127.0.0.1:${targetPort}/socket` }];
    const result = await page.evaluate(`(${observeLocalPorts.toString()})(${JSON.stringify(targets)})`);
    assert.equal(result.nativeFetch, true); assert.equal(result.nativeWebSocket, true);
    assert.equal(result.invalidFetch, "TypeError"); assert.equal(result.invalidWebSocket, "SyntaxError");
    for (const request of result.requests) {
      assert.equal(request.acknowledged, item.allowed, JSON.stringify({ case: item.name, result }));
      assert.notEqual(request.error, "timeout");
      if (!item.allowed) {
        if (request.id === "http") assert.equal(request.error, "TypeError");
        else assert.ok(["native-error", "closed"].includes(request.error));
      }
    }
    observed.push({ case: item.name, expectedAllowed: item.allowed, productAdmissionRefused: item.inProcess === true, ...result });
  } finally {
    page?.close();
    if (session) await adapter.shutdown(session.id);
  }
}
console.log(JSON.stringify({ validationType: "fixture-only actual owned native parser", entry: "verified owned native/raw bounded parser configuration; separate product policy refusal for in-process control",
  provesLocalApiOrFormalDesktopWorkflow: false, inputs: cases.length, observed }));
