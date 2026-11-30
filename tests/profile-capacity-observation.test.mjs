import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:net";
import { capacityConfiguration, mapCapacity, latencySummary, steadyResourceSummary, prepareCapacityPort } from "./helpers/profile-capacity-observation.mjs";

const env = { MASKPILOT_CAPACITY_RUN: "1", MASKPILOT_CAPACITY_CHROMIUM_122: "owned122", MASKPILOT_CAPACITY_CHROMIUM_149: "owned149" };
test("capacity ports remain reserved through acknowledgement and release on success or configuration failure", async () => {
  const probe = port => new Promise((done, reject) => {
    const server = createServer(); server.once("error", reject);
    server.listen(port, "127.0.0.1", () => server.close(error => error ? reject(error) : done()));
  });
  const selected = await prepareCapacityPort(async port => {
    await assert.rejects(probe(port), error => error.code === "EADDRINUSE");
  });
  await probe(selected);
  let rejectedPort; const original = new Error("Configuration was rejected");
  await assert.rejects(prepareCapacityPort(async port => { rejectedPort = port; throw original; }), error => error === original);
  await probe(rejectedPort);
});
test("capacity qualification refuses accidental, undersized sustained, malformed and unbounded runs", () => {
  assert.throws(() => capacityConfiguration({}));
  for (const values of [{ MASKPILOT_CAPACITY_PROFILES: "17" }, { MASKPILOT_CAPACITY_PROFILES: "1" },
    { MASKPILOT_CAPACITY_SOAK_SECONDS: "30" }, { MASKPILOT_CAPACITY_SOAK_SECONDS: "7201" },
    { MASKPILOT_CAPACITY_INTERVAL_SECONDS: "0" }, { MASKPILOT_CAPACITY_PROFILES: "4.5" },
    { MASKPILOT_CAPACITY_CHROMIUM_149: "" }]) assert.throws(() => capacityConfiguration({ ...env, ...values }));
  assert.deepEqual(capacityConfiguration(env).levels, [2, 4, 8, 16]);
  const trial = capacityConfiguration({ ...env, MASKPILOT_CAPACITY_TRIAL: "1", MASKPILOT_CAPACITY_PROFILES: "2", MASKPILOT_CAPACITY_SOAK_SECONDS: "30" });
  assert.equal(trial.trial, true); assert.equal(trial.soakSeconds, 30);
});
test("capacity operation scheduling settles every admitted owner and preserves every original failure", async () => {
  await assert.rejects(mapCapacity([1], 0, async () => {}));
  let active = 0, peak = 0; const visited = [];
  await assert.rejects(mapCapacity([0, 1, 2, 3, 4, 5], 2, async value => {
    peak = Math.max(peak, ++active); await new Promise(done => setTimeout(done, 5));
    active--; visited.push(value); if (value === 1 || value === 4) throw new Error("owner-" + value);
  }), error => error instanceof AggregateError && error.errors.length === 2 && error.errors.map(e => e.message).sort().join() === "owner-1,owner-4");
  assert.equal(active, 0); assert.equal(peak, 2); assert.deepEqual(visited.sort(), [0, 1, 2, 3, 4, 5]);
});
test("capacity reports retain tail latency and reject unknown or empty resource evidence", () => {
  assert.deepEqual(latencySummary([1, 2, 3, 4, 1000]), { count: 5, p50Ms: 3, p95Ms: 1000, maxMs: 1000 });
  const sample = { known: true, privateBytes: 100, workingSetBytes: 120, handles: 10, processes: 2, freePhysicalBytes: 5000 };
  assert.throws(() => steadyResourceSummary([sample]));
  assert.throws(() => steadyResourceSummary([sample, sample, { ...sample, known: false }, sample]));
  assert.throws(() => steadyResourceSummary([sample, sample, sample, { ...sample, processes: 0 }]));
  assert.throws(() => steadyResourceSummary([sample, sample, sample, { ...sample, privateBytes: NaN }]));
  const summary = steadyResourceSummary([sample, sample, { ...sample, privateBytes: 120 }, { ...sample, privateBytes: 200, handles: 15 }]);
  assert.equal(summary.privateGrowthBytes, 100); assert.equal(summary.handleGrowth, 5); assert.equal(summary.peakPrivateBytes, 200);
});
