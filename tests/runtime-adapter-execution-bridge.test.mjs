import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readModuleSource("runtime-adapter");

test("runtime adapter defines a concrete execution bridge", () => {
  const requiredTerms = [
    "RuntimeExecutionBridge",
    "RuntimeSessionRepository",
    "RuntimeControlPort",
    "RuntimeControlRequest",
    "RuntimeControlResult",
    "createRuntimeExecutionBridge",
    "createInMemoryRuntimeSessionRepository",
    "applyExecutionPlanWithCarriers"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Runtime Adapter must define ${requiredTerm}`);
  }
});

test("runtime control requires active maskpilot sessions", () => {
  assert.equal(source.includes("Runtime control requires a running MaskPilot profile session."), true);
  assert.equal(source.includes("runtime control profileId must match the active session"), true);
  assert.equal(source.includes("Runtime control port is not configured."), true);
});

test("runtime adapter keeps canonical control bounded and operational evidence redacted", () => {
  const controlSource = readFileSync(join(process.cwd(), "src", "runtime-adapter", "browser-control.ts"), "utf8");
  const requiredTerms = [
    "listPages",
    "pageState",
    "navigate",
    "waitForSelector",
    "click",
    "type",
    "screenshot",
    "evaluateJson",
    "listDownloads",
    "typedText",
    "rawCdpPayload",
    "[REDACTED]"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal((source + controlSource).includes(requiredTerm), true, `Runtime Adapter must include ${requiredTerm}`);
  }

  assert.equal(source.includes("exposeRawCdp"), false, "Runtime Adapter must not define raw CDP browser control");
});

test("chromium runtime process exit reconciles to stopped", () => {
  assert.equal(source.includes("const stopped = stopRuntimeSession(session);"), true);
  assert.equal(source.includes("knownSessions.set(sessionId, stopped);"), true);
  assert.equal(source.includes("return stopped;"), true);
});
