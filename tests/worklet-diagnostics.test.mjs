import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { workletContextSnapshot, workletSnapshotIssues } from "../scripts/chromium/worklet-observation.mjs";

function observe(globals = {}) {
  const context = { navigator: undefined, sampleRate: 48000, currentFrame: 0, currentTime: 0, ...globals };
  const result = runInNewContext(`(${workletContextSnapshot.toString()})()`, context);
  return { snapshot: JSON.parse(JSON.stringify(result)), context };
}

test("standard Worklet navigator absence does not hide exposed time or audio observations", () => {
  const { snapshot, context } = observe();
  assert.equal(snapshot.error, undefined);
  assert.equal(snapshot.capabilities.navigatorAvailable, false);
  assert.match(snapshot.notApplicable.navigator, /does not define navigator/);
  assert.equal(typeof snapshot.values.timezone, "string");
  assert.equal(typeof snapshot.values.winterOffset, "number");
  assert.equal(snapshot.values.currentFrame, 0);
  assert.equal(snapshot.values.currentTime, 0);
  assert.deepEqual(workletSnapshotIssues(snapshot, snapshot.values), []);
  assert.equal(context.navigator, undefined, "Diagnostics must not manufacture the missing API");
});

test("throwing or absent Worklet capabilities remain field-specific unavailable evidence", () => {
  const { snapshot } = observe({ Intl: { DateTimeFormat() { throw new Error("unavailable"); } } });
  assert.match(snapshot.unavailable.timezone, /could not be read/);
  assert.equal(typeof snapshot.values.winterOffset, "number");
  assert.ok(workletSnapshotIssues(snapshot, { ...snapshot.values, timezone: "Europe/Paris" }).some(issue => issue.includes("timezone")));
  const absent = observe({ Intl: undefined, Date: undefined }).snapshot;
  assert.equal(absent.capabilities.intlAvailable, false);
  assert.ok(absent.unavailable.timezone && absent.unavailable.winterOffset && absent.unavailable.summerOffset);
  assert.deepEqual(workletSnapshotIssues(absent, {}), [], "Absent capabilities must remain explicit rather than acquire invented values");
});

test("exposed Worklet mismatches and invalid native timing cannot pass", () => {
  const { snapshot } = observe({ navigator: { userAgent: "test", language: "en-US", languages: ["en-US"], hardwareConcurrency: 4, deviceMemory: 8 } });
  assert.deepEqual(workletSnapshotIssues(snapshot, snapshot.values), []);
  assert.ok(workletSnapshotIssues(snapshot, { ...snapshot.values, timezone: "wrong" }).some(issue => issue.includes("timezone")));
  assert.ok(workletSnapshotIssues(snapshot, { ...snapshot.values, userAgent: "wrong" }).some(issue => issue.includes("userAgent")));
  assert.equal(workletSnapshotIssues({ ...snapshot, values: { ...snapshot.values, sampleRate: 0, currentFrame: 0.5, currentTime: -1 } }, snapshot.values).length, 3);
});
