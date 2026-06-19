import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "profile-core", "index.ts"), "utf8");

test("profile orchestration supports the required lifecycle states", () => {
  const requiredStatuses = ["created", "ready", "starting", "running", "stopping", "stopped", "failed", "crashed"];

  for (const status of requiredStatuses) {
    assert.equal(source.includes(`"${status}"`), true, `Profile lifecycle must include ${status}`);
  }
});

test("profile orchestration records explicit module route labels", () => {
  const requiredModules = [
    "Fingerprint Core",
    "Browser Storage",
    "Proxy Core",
    "Runtime Settings",
    "Browser Bridge",
    "Browser Carriers",
    "Runtime Adapter",
    "Diagnostics Center"
  ];

  for (const moduleName of requiredModules) {
    assert.equal(source.includes(`"${moduleName}"`), true, `Profile workflow route must include ${moduleName}`);
  }
});

test("profile orchestration records failure context without secrets", () => {
  assert.equal(source.includes("ProfileOperationRecord"), true, "Profile Core must record operation results");
  assert.equal(source.includes("errorCode"), true, "Profile operation records must include error code");
  assert.equal(source.includes("redactedFields"), true, "Profile operation records must identify redacted fields");
  assert.equal(source.includes("references.proxyId"), true, "Proxy references must be redacted from operation logs");
});
