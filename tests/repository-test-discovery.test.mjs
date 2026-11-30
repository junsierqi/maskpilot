import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

test("repository command includes canonical nested tests and excludes scratch copies with strict exit propagation", async () => {
  const command = JSON.parse(await readFile("package.json", "utf8")).scripts.test;
  const entry = command.match(/node ([^&\s]+run-repository-tests\.mjs)\s*$/u)?.[1];
  assert.ok(entry, "npm test must use the exercised canonical discovery entry point");
  const source = await readFile(entry, "utf8"), root = await mkdtemp(join(tmpdir(), "maskpilot-test-discovery-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-test-discovery-"));
  const environment = { ...process.env }; delete environment.NODE_TEST_CONTEXT;
  delete environment.MASKPILOT_REPOSITORY_TEST_CONCURRENCY;
  const run = (overrides = {}) => execFileSync(process.execPath, [join(root, entry)], { cwd: root, env: { ...environment, ...overrides }, windowsHide: true, encoding: "utf8", stdio: "pipe", timeout: 15000 });
  const put = async (path, contents) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), contents); };
  try {
    await put(entry, source);
    for (const name of ["paths.mjs", "environment.mjs"]) {
      const dependency = `scripts/artifacts/${name}`;
      await put(dependency, await readFile(dependency, "utf8"));
    }
    await put("tests/owned.test.mjs", 'import test from "node:test";test("canonical-only",()=>{});');
    await put("tests/nested/also.test.mjs", 'import test from "node:test";test("nested-owned",()=>{});');
    await put("tests/helpers/fixture-only.mjs", 'throw Error("FIXTURE_MUST_NOT_RUN");');
    await put("runtime/private-worktree/tests/stale.test.mjs", 'throw Error("SCRATCH_MUST_NOT_RUN");');
    await put("unapproved.test.mjs", 'throw Error("ROOT_COPY_MUST_NOT_RUN");');
    const output = run();
    assert.match(output, /canonical-only/u); assert.match(output, /nested-owned/u);
    assert.match(output, /tests 2\b/u); assert.match(output, /pass 2\b/u); assert.match(output, /fail 0\b/u);
    assert.doesNotMatch(output, /MUST_NOT_RUN/u);
    assert.match(output, /"repositoryFileConcurrency":4/u);
    const bounded = run({ MASKPILOT_REPOSITORY_TEST_CONCURRENCY: "2" });
    assert.match(bounded, /"repositoryFileConcurrency":2/u); assert.match(bounded, /tests 2\b/u); assert.match(bounded, /pass 2\b/u);
    for (const value of ["0", "5", "2.5", "02", "invalid"]) {
      assert.throws(() => run({ MASKPILOT_REPOSITORY_TEST_CONCURRENCY: value }), error =>
        error.status === 1 && /between 1 and 4/u.test(error.stderr) && !/canonical-only/u.test(error.stdout));
    }
    await put("missing-runtime.mjs", `Object.defineProperty(process,"execPath",{value:${JSON.stringify(join(root, "unavailable-node-executable"))}});`);
    assert.throws(() => execFileSync(process.execPath, ["--import", pathToFileURL(join(root, "missing-runtime.mjs")).href, join(root, entry)], {
      cwd: root, env: environment, windowsHide: true, encoding: "utf8", stdio: "pipe", timeout: 15000
    }), error => error.status === 1 && /Repository test runner could not start/u.test(error.stderr));
    await put("tests/owned.test.mjs", 'import test from "node:test";test("approved-test-failure",()=>{throw Error("expected fixture failure");});');
    assert.throws(() => run(), error => error.status === 1 && /approved-test-failure/u.test(error.stdout));
    await rm(join(root, "tests/owned.test.mjs")); await rm(join(root, "tests/nested/also.test.mjs"));
    assert.throws(() => run(), error => error.status === 1 && /No canonical repository test files/u.test(error.stderr));
  } finally {
    assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-test-discovery-"));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
