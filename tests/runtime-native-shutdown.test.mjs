import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const { trackChromiumNativeShutdown, hasChromiumNativeShutdownAcknowledgement, waitForChromiumNativeShutdownResult } =
  await import("../src/runtime-adapter/chromium-native-lifecycle.ts");
const { closeChromiumProcess } = await import("../src/runtime-adapter/chromium-process.ts");
const { RuntimeNativeShutdownError } = await import("../src/runtime-adapter/index.ts");
function child() { return Object.assign(new EventEmitter(), { stderr: new PassThrough(), exitCode: null, signalCode: null }); }
const endpoint = token => `ws://127.0.0.1:43210/devtools/browser/${token}`;
const marker = token => `MASKPILOT_NATIVE_SHUTDOWN:/devtools/browser/${token}\n`;
const result = (token, value = "complete") => `MASKPILOT_NATIVE_SHUTDOWN_RESULT:/devtools/browser/${token}:${value}\n`;
function exit(owned, code = 0, signal = null) { owned.exitCode = code; owned.signalCode = signal; owned.emit("exit", code, signal); }
function released(owned) {
  for (const event of ["data", "end", "close", "error"]) assert.equal(owned.stderr.listenerCount(event), 0, event);
  assert.equal(owned.listenerCount("exit"), 0);
  assert.equal(hasChromiumNativeShutdownAcknowledgement(owned), false);
}

test("mandatory native shutdown requires exact current-child intent, final result and actual normal exit", async () => {
  const first = child(), second = child();
  trackChromiumNativeShutdown(first, endpoint("first"), true); trackChromiumNativeShutdown(second, endpoint("second"), true);
  for (const value of [marker("wrong"), marker("second"), "console:" + marker("first"), marker("first").trimEnd() + " extra\n", "x".repeat(5000) + marker("first")]) {
    first.stderr.write(value); assert.equal(hasChromiumNativeShutdownAcknowledgement(first), false);
  }
  first.stderr.write("x".repeat(5000)); first.stderr.write(marker("first"));
  assert.equal(hasChromiumNativeShutdownAcknowledgement(first), false);
  first.stderr.write(marker("first").slice(0, 25)); assert.equal(hasChromiumNativeShutdownAcknowledgement(first), false);
  first.stderr.write(marker("first").slice(25)); first.stderr.write(result("first"));
  let settled = false; const completion = waitForChromiumNativeShutdownResult(first).then(value => { settled = true; return value; });
  await Promise.resolve(); assert.equal(settled, false, "A receipt cannot establish process exit.");
  assert.equal(hasChromiumNativeShutdownAcknowledgement(first), true); assert.equal(hasChromiumNativeShutdownAcknowledgement(second), false);
  exit(first); assert.equal(await completion, "complete"); released(first);
  exit(second, 7); assert.equal(await waitForChromiumNativeShutdownResult(second), "unverified"); released(second);
});

test("replaced bindings reject stale intent/results and retain normalized valid default-port authentication", async () => {
  const owned = child(); trackChromiumNativeShutdown(owned, endpoint("old"), true);
  owned.stderr.write(marker("old") + result("old")); const old = waitForChromiumNativeShutdownResult(owned);
  trackChromiumNativeShutdown(owned, endpoint("new"), true); assert.equal(await old, "unverified");
  assert.equal(owned.stderr.destroyed, false, "Replacing a live binding must preserve its native stream.");
  assert.equal(owned.stderr.listenerCount("data"), 1);
  owned.stderr.write(marker("old") + result("old")); assert.equal(hasChromiumNativeShutdownAcknowledgement(owned), false);
  owned.stderr.write((marker("new") + result("new")).replaceAll("\n", "\r\n")); exit(owned);
  assert.equal(await waitForChromiumNativeShutdownResult(owned), "complete"); released(owned);
  trackChromiumNativeShutdown(owned, endpoint("later"), true); owned.stderr.end();
  assert.equal(await waitForChromiumNativeShutdownResult(owned), "unverified"); released(owned);
  const defaultPort = child(); trackChromiumNativeShutdown(defaultPort, "ws://127.0.0.1:80/devtools/browser/default-port", true);
  defaultPort.stderr.write(marker("default-port") + result("default-port")); exit(defaultPort);
  assert.equal(await waitForChromiumNativeShutdownResult(defaultPort), "complete"); released(defaultPort);
  for (const invalid of ["ws://foreign.test:43210/devtools/browser/token", endpoint("token") + "?value=x", endpoint("token") + "#fragment", "ws://u@127.0.0.1:43210/devtools/browser/token", "ws://127.0.0.1:43210/devtools/page/token"]) {
    assert.throws(() => trackChromiumNativeShutdown(child(), invalid, true), /owned private browser endpoint/);
  }
});

test("missing, forged, contradictory and abnormal native completion cannot become successful shutdown", async () => {
  for (const scenario of ["missing", "wrong", "embedded-result", "oversized-result", "no-intent", "reversed-order", "incomplete", "unknown", "conflicting", "failure-first", "pipe-error", "abnormal", "signal"]) {
    const owned = child(); trackChromiumNativeShutdown(owned, endpoint("current"), true);
    if (scenario !== "no-intent" && scenario !== "reversed-order") owned.stderr.write(marker("current"));
    if (scenario === "wrong") owned.stderr.write(result("stale"));
    else if (scenario === "reversed-order") owned.stderr.write(result("current") + marker("current"));
    else if (scenario === "embedded-result") owned.stderr.write("console:" + result("current"));
    else if (scenario === "oversized-result") { owned.stderr.write("x".repeat(5000)); owned.stderr.write(result("current")); }
    else if (scenario === "unknown") owned.stderr.write(result("current", "unsupported") + result("current"));
    else if (scenario === "incomplete") owned.stderr.write(result("current", "incomplete"));
    else if (scenario === "conflicting") owned.stderr.write(result("current") + result("current", "incomplete"));
    else if (scenario === "failure-first") owned.stderr.write(result("current", "incomplete") + result("current"));
    else if (scenario !== "missing") owned.stderr.write(result("current"));
    if (scenario === "pipe-error") owned.stderr.emit("error", new Error("controlled pipe unavailable"));
    exit(owned, scenario === "abnormal" ? 7 : scenario === "signal" ? null : 0, scenario === "signal" ? "SIGTERM" : null);
    owned.stderr.end();
    const expected = ["incomplete", "conflicting", "failure-first"].includes(scenario) ? "incomplete" : "unverified";
    assert.equal(await waitForChromiumNativeShutdownResult(owned), expected, scenario); released(owned);
  }
});

test("late final stderr delivery is reconciled before a normal shutdown result is exposed", async () => {
  const owned = child(); trackChromiumNativeShutdown(owned, endpoint("late"), true); owned.stderr.write(marker("late"));
  exit(owned); let settled = false;
  const completion = waitForChromiumNativeShutdownResult(owned).then(value => { settled = true; return value; });
  await Promise.resolve(); assert.equal(settled, false);
  owned.stderr.write(result("late")); assert.equal(await completion, "complete"); released(owned);
});

test("an inherited open stderr pipe has a bounded fail-closed completion wait", { timeout: 10000 }, async () => {
  const owned = child(); trackChromiumNativeShutdown(owned, endpoint("missing-final"), true); owned.stderr.write(marker("missing-final"));
  const started = performance.now(); exit(owned);
  assert.equal(await waitForChromiumNativeShutdownResult(owned), "unverified");
  assert.ok(performance.now() - started >= 900); assert.ok(performance.now() - started < 5000); released(owned);
});

test("explicit close rejects incomplete zero-exit native storage and leaves unowned lower fixtures distinct", async () => {
  const owned = child(); trackChromiumNativeShutdown(owned, endpoint("incomplete"), true);
  owned.stderr.write(marker("incomplete") + result("incomplete", "incomplete")); exit(owned);
  await assert.rejects(closeChromiumProcess(owned, {}), error => error instanceof RuntimeNativeShutdownError && error.code === "MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED" && !String(error).includes("/devtools/"));
  released(owned);
  const unowned = child(); trackChromiumNativeShutdown(unowned, endpoint("unowned")); exit(unowned);
  assert.equal(await waitForChromiumNativeShutdownResult(unowned), undefined); await closeChromiumProcess(unowned, {}); released(unowned);
});

test("public shutdown failure evidence uses fixed safe details and persists no private native material", async () => {
  const { createOperationalAudit, serializeOperationalAudit, operationalAuditProjection, operationalLaunchLogProjection } = await import("../src/diagnostics-center/index.ts");
  for (const errorCode of ["MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED", "MP_PROFILE_RUNTIME_FAILED"]) {
    const audit = createOperationalAudit({ kind: "profile-operation", id: "failure-" + errorCode, profileId: "controlled", action: "failure", status: "failed",
      occurredAt: new Date("2026-11-16T00:00:00.000Z"), errorCode,
      message: "private-capability-cookie-value", rawCdpPayload: { token: "private-capability-cookie-value" } });
    const rows = [serializeOperationalAudit(audit), operationalAuditProjection(audit), operationalLaunchLogProjection(audit)];
    assert.equal(JSON.stringify(rows).includes("private-capability-cookie-value"), false);
    assert.equal(rows[1].errorCode, errorCode); assert.equal(rows[2].errorCode, errorCode);
    assert.match(rows[1].detail, errorCode === "MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED" ? /storage shutdown could not be confirmed/u : /failure details are unavailable/u);
    assert.equal(rows[1].detail, rows[2].detail);
  }
});

test("an actual inherited stderr handle closes before its live owned descendant exits", () => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "tests/helpers/native-inherited-stderr-control.mjs"],
    { encoding: "utf8", windowsHide: true, timeout: 15000 });
  const receipt = JSON.parse(output.trim());
  assert.equal(receipt.holderAlive, true); assert.equal(receipt.holderReleased, true); assert.equal(receipt.destroyedAtResult, true);
  assert.equal(receipt.result, "unverified"); assert.ok(receipt.closeMs < 3000); assert.equal(receipt.productBrowserProven, false);
});
