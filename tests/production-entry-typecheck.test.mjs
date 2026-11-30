import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

test("default TypeScript project includes the production Local API entry point", () => {
  const parsed = ts.getParsedCommandLineOfConfigFile(resolve("tsconfig.json"), {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(diagnostic) {
      assert.fail(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
    }
  });
  assert.ok(parsed);
  assert.deepEqual(parsed.errors, []);
  assert.ok(parsed.fileNames.map((file) => resolve(file)).includes(resolve("scripts/local-api/start-local-api.ts")));
  assert.equal(parsed.options.noEmit, true);
});
