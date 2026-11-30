import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readModuleSource("fingerprint-core");
const matrix = readFileSync(join(process.cwd(), "docs", "engineering", "fingerprint-implementation-matrix.md"), "utf8");

test("fingerprint surface closure registry covers required surfaces", () => {
  const requiredSurfaceIds = [
    "identity.ua-client-hints",
    "locale.time",
    "display.hardware",
    "graphics.rendering",
    "font-text.metrics",
    "media.capabilities",
    "network.identity",
    "context.propagation",
    "automation.indicators"
  ];

  for (const surfaceId of requiredSurfaceIds) {
    assert.equal(source.includes(`"${surfaceId}"`), true, `Fingerprint surface registry must include ${surfaceId}`);
    assert.equal(matrix.includes(surfaceId), true, `Fingerprint matrix must document ${surfaceId}`);
  }
});

test("fingerprint surface closure records include closure chain fields", () => {
  const requiredTerms = [
    "FingerprintSurfaceClosureRecord",
    "schemaPath",
    "diagnosticOnlyReason",
    "bridgeGroup",
    "carrierStrategy",
    "runtimeImpact",
    "diagnosticsExpectations",
    "acceptanceState",
    "reopenCondition",
    "validateFingerprintSurfaceClosures"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Fingerprint surface closure must include ${requiredTerm}`);
  }
});

test("fingerprint surface closure uses approved acceptance and carrier classifications", () => {
  const acceptanceStates = ["passed", "failed", "unverified", "config-only", "planned", "deferred"];
  const carrierStrategies = ["patch", "hook", "inject", "cdp", "args", "proxy", "config-only", "diagnostic-only"];

  for (const state of acceptanceStates) {
    assert.equal(source.includes(`"${state}"`), true, `Fingerprint surface closure must allow ${state}`);
  }

  for (const strategy of carrierStrategies) {
    assert.equal(source.includes(`"${strategy}"`), true, `Fingerprint surface closure must allow ${strategy}`);
  }
});

test("fingerprint surface closure records evidence-backed current states", () => {
  const expectedStates = new Map([
    ["identity.ua-client-hints", "passed"],
    ["locale.time", "passed"],
    ["display.hardware", "unverified"],
    ["graphics.rendering", "unverified"],
    ["font-text.metrics", "unverified"],
    ["media.capabilities", "unverified"],
    ["network.identity", "unverified"],
    ["context.propagation", "unverified"],
    ["automation.indicators", "unverified"]
  ]);

  for (const [surfaceId, state] of expectedStates) {
    const recordPattern = new RegExp(`id: "${surfaceId}"[\\s\\S]*?acceptanceState: "${state}"`);
    assert.match(source, recordPattern, `${surfaceId} must be recorded as ${state}`);
    assert.match(matrix, new RegExp(`\\| \`${surfaceId}\` \\|[^\\n]+\\| ${state} \\|`), `${surfaceId} matrix row must be ${state}`);
  }

  assert.equal(source.includes('acceptanceState: "partial"'), false, "current surface states must not remain partial");
  assert.equal(source.includes('acceptanceState: "diagnostic-only"'), false, "current surface states must not use diagnostic-only as acceptance state");
});

test("fingerprint surface closure remains product metadata, not implementation code", () => {
  const forbiddenImplementationTerms = [
    "executeCarrierRequirement",
    "createExecutionPlan",
    "RuntimeExecutionBridge",
    "Page.addScriptToEvaluateOnNewDocument",
    "Network.setExtraHTTPHeaders"
  ];

  for (const forbiddenTerm of forbiddenImplementationTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Fingerprint Core must not implement ${forbiddenTerm}`);
  }
});


test("qualified desktop closure states retain explicit kernel and broader-scope boundaries", () => {
  execFileSync(process.execPath,["--import","tsx","--input-type=module","-e",`
    import assert from 'node:assert/strict';
    import {fingerprintSurfaceClosures,fingerprintSurfaceClosuresByAcceptance} from './src/fingerprint-core/index.ts';
    for(const id of ['identity.ua-client-hints','locale.time']) {
      const record=fingerprintSurfaceClosures.find(row=>row.id===id);
      assert.equal(record.acceptanceState,'passed');assert.match(record.reopenCondition,/122/);assert.match(record.reopenCondition,/149/);
      assert.match(record.reopenCondition,/desktop/);assert.match(record.reopenCondition,/mobile/);assert.match(record.reopenCondition,/Reopen/);
      assert.ok(fingerprintSurfaceClosuresByAcceptance('passed').includes(record));
      assert.equal(fingerprintSurfaceClosuresByAcceptance('unverified').includes(record),false);
      if(id==='locale.time'){assert.match(record.schemaPath,/schema[.]location/);assert.ok(record.diagnosticsExpectations.includes('native geolocation position and permission state'));}
    }
    assert.equal(fingerprintSurfaceClosuresByAcceptance('passed').length,2);
    assert.equal(fingerprintSurfaceClosuresByAcceptance('unverified').length,7);
  `],{encoding:"utf8",windowsHide:true,timeout:20000});
});
