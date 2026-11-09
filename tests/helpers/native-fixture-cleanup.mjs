import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";

/** Keep native browser data when a release fails or a parser helper has unknown lifetime. */
export async function cleanupNativeFixture({ root, prefix, operations, retainReason, failure }) {
  const target = resolve(root);
  assert.equal(dirname(target), resolve(tmpdir()));
  assert.ok(typeof prefix === "string" && prefix.startsWith("maskpilot-") && basename(target).startsWith(prefix));
  const errors = [];
  for (const operation of operations) {
    try { await operation(); } catch (error) { errors.push(error); }
  }
  if (errors.length || retainReason) console.log(JSON.stringify({ nativeFixtureCleanup: "temporary-data-retained", root: target,
    reason: errors.length ? "cleanup-unconfirmed" : retainReason }));
  else await rm(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  if (errors.length) throw new AggregateError([...(failure ? [failure] : []), ...errors], "Native fixture cleanup failed; temporary Profile retained.");
}
