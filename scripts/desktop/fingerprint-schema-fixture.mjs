import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Supporting fixture only; native acceptance uses actual persisted Core resources.
const fixtureModule = { exports: {} };
runInNewContext(ts.transpileModule(readFileSync(new URL("../../src/fingerprint-core/defaults.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: fixtureModule.exports });
export const fixtureFingerprintSchema = fixtureModule.exports.defaultSchema;
