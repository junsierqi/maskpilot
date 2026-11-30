import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { assertRemoteEventWindow } from "./helpers/remote-network-observer.mjs";

test("bounded remote evidence cannot report absence from restarted, truncated or inconsistent receipts", () => {
  const snapshot = { boot: "owned-observer", seq: 40 };
  const complete = { boot: snapshot.boot, seq: 42, events: [{ boot: snapshot.boot, seq: 41 }, { boot: snapshot.boot, seq: 42 }] };
  assert.equal(assertRemoteEventWindow(complete, snapshot), complete.events);
  assert.deepEqual(assertRemoteEventWindow({ boot: snapshot.boot, seq: 40, events: [] }, snapshot), []);
  for (const value of [
    { ...complete, boot: "restarted" }, { ...complete, events: [] }, { ...complete, events: complete.events.slice(1) },
    { ...complete, events: [complete.events[0], complete.events[0]] },
    { ...complete, events: [...complete.events].reverse() },
    { ...complete, events: [complete.events[0], { ...complete.events[1], boot: "foreign" }] },
    { ...complete, seq: 39 }, { ...complete, seq: 42.5 }, { ...complete, seq: Number.MAX_SAFE_INTEGER + 1 },
    { ...complete, events: null }
  ]) assert.throws(() => assertRemoteEventWindow(value, snapshot));
});
