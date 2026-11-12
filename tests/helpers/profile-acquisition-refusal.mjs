import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Test-only observation: an uncertain write must never enter an acquisition retry.
export async function assertSafeProfileAcquisitionRefusal({ response, api, root, profileId }) {
  assert.equal(response?.status, 503, JSON.stringify(response?.body));
  assert.equal(response.body?.error?.code, "MP_AUTOMATION_UNAVAILABLE");
  assert.equal(response.body.error.message, "Profile management is busy or unavailable.", "Uncertain writes are not safe acquisition retries");
  assert.equal(typeof response.body.error.requestId, "string");
  assert.equal(response.headers.get("x-maskpilot-request-id"), response.body.error.requestId);
  const listed = await api.request("/v1/profiles");
  assert.equal(listed.status, 200);
  assert.equal(listed.body.profiles.some(row => row.id === profileId), false, "Refused acquisition must not create a Profile");
  for (const dataset of ["browserStorage", "runtimeSettings", "auditEvents"]) {
    const records = JSON.parse(await readFile(join(root, "persistence", `${dataset}.json`), "utf8"));
    assert.equal(records.some(record => record.data.profileId === profileId), false, `Refused acquisition must not write ${dataset}`);
  }
}
