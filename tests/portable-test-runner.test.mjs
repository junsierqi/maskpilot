import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createArtifactAttempt } from "../scripts/artifacts/paths.mjs";
import { portableInputInventory } from "../scripts/testing/run-portable-tests.mjs";

test("portable suite rejects missing,duplicate,patterned and escaping inputs and propagates actual bodies", () => {
  const root = createArtifactAttempt("tests", "portable-runner"), file = "tests/probe.test.mjs";
  fs.mkdirSync(path.join(root, "tests"));
  fs.writeFileSync(path.join(root, file), "console.log('PORTABLE_BODY_EXECUTED');\n");
  const moduleUrl = new URL("../scripts/testing/run-portable-tests.mjs", import.meta.url).href;
  try {
    const inventory = portableInputInventory(root, [file]);
    assert.equal(inventory.length, 1); assert.match(inventory[0].sha256, /^[a-f0-9]{64}$/u);
    const invalidInputs = [[], [file, file], [file, "tests/./probe.test.mjs"], [file, "tests//probe.test.mjs"], ["tests/missing.test.mjs"], ["tests/*.test.mjs"], ["tests/../probe.test.mjs"]];
    if (process.platform === "win32") invalidInputs.push([file, "tests/PROBE.test.mjs"]);
    for (const inputs of invalidInputs) assert.throws(() => portableInputInventory(root, inputs));
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const script = `import {runPortableTests} from ${JSON.stringify(moduleUrl)};process.exitCode=(await runPortableTests(${JSON.stringify(root)},[${JSON.stringify(file)}])).code;`;
    const run = () => spawnSync(process.execPath, ["--input-type=module", "-e", script], { env, encoding: "utf8", windowsHide: true, timeout: 15000 });
    const passed = run(); assert.equal(passed.status, 0, passed.stdout + passed.stderr); assert.match(passed.stdout, /PORTABLE_BODY_EXECUTED/u);
    fs.writeFileSync(path.join(root, file), "throw new Error('CONTROLLED_PORTABLE_FAILURE');\n");
    const failed = run(); assert.equal(failed.status, 1); assert.match(failed.stdout + failed.stderr, /CONTROLLED_PORTABLE_FAILURE/u);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
