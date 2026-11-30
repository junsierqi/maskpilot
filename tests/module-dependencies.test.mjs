import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { moduleDependencyIssues, repositoryModuleSources } from "./helpers/module-dependencies.mjs";

test("every module source respects the approved dependency direction", () => {
  const sources = repositoryModuleSources();
  assert.ok(sources.length > 30, "Inspect the full source inventory, not only module barrels");
  assert.deepEqual(moduleDependencyIssues(sources), []);
});

test("unapproved source owners and root-level orphan code cannot opt out of enforcement", () => {
  for (const path of ["src/storage/invalid.ts", "src/carrier-layer/invalid.ts", "src/toString/invalid.ts", "src/__proto__/invalid.ts", "src/orphan.ts"]) {
    const issues = moduleDependencyIssues([[path, 'import x from "@maskpilot/runtime-adapter";']]);
    assert.ok(issues.some(issue => issue.includes("approved module directory")), path);
  }
});

test("nested imports reexports dynamic imports require and aliases cannot bypass boundaries", () => {
  for (const source of [
    'import { x } from "../../runtime-adapter/index.js";',
    'export { x } from "@maskpilot/runtime-adapter";',
    'const x = import("../../runtime-adapter/index.js");',
    'const x = require("../../runtime-adapter/index.js");',
    'type X = import("../../runtime-adapter/index.js").X;',
    'import x = require("@maskpilot/runtime-adapter");',
    'import x from "@maskpilot/unknown-module";',
    'import x from "../../../scripts/local-api/start-local-api.js";'
  ]) assert.ok(moduleDependencyIssues([["src/fingerprint-core/nested/invalid.ts", source]]).length > 0, source);
  assert.deepEqual(moduleDependencyIssues([["src/automation-api/composition/adapters.ts", 'import { x } from "@maskpilot/runtime-adapter";']]), []);
  assert.ok(moduleDependencyIssues([["src/automation-api/routes.ts", 'import { x } from "@maskpilot/runtime-adapter";']]).length > 0);
});

test("cross-module dependency cycles and illegal reverse dependencies are diagnosed", () => {
  const issues = moduleDependencyIssues([
    ["src/browser-bridge/model.ts", 'import type { X } from "@maskpilot/fingerprint-core";'],
    ["src/fingerprint-core/nested/model.ts", 'import type { X } from "@maskpilot/browser-bridge";']
  ]);
  assert.ok(issues.some(issue => issue.includes("cannot depend")));
  assert.ok(issues.some(issue => issue.includes("cycle")));
});

test("public entries and explicit execution contracts do not expose arbitrary module internals", () => {
  assert.deepEqual(moduleDependencyIssues([
    ["src/browser-bridge/model.ts", 'import type { FingerprintSchema } from "@maskpilot/fingerprint-core";'],
    ["src/browser-carriers/native.ts", 'import type { RequirementPayloads } from "../browser-bridge/requirement-values.js";']
  ]), []);
  for (const file of ["src/browser-bridge/invalid.ts", "src/automation-api/composition/invalid.ts"]) {
    const specifier = file.includes("composition/") ? "../../fingerprint-core/lifecycle.js" : "../fingerprint-core/lifecycle.js";
    assert.ok(moduleDependencyIssues([[file, `import { createFingerprint } from "${specifier}";`]])
      .some(issue => issue.includes("private cross-module import")));
  }
});
