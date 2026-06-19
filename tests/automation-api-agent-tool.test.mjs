import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "index.ts"), "utf8");

test("agent tool api defines bounded tools over product APIs", () => {
  const requiredTools = [
    "discoverCapabilities",
    "createProfile",
    "selectProfile",
    "startProfile",
    "inspectProfile",
    "capturePageState",
    "captureScreenshot",
    "capturePageBundle",
    "actOnPage",
    "runDiagnostics"
  ];

  for (const requiredTool of requiredTools) {
    assert.equal(source.includes(`"${requiredTool}"`), true, `Agent Tool API must define ${requiredTool}`);
  }

  assert.equal(source.includes("AgentToolApiContract"), true, "Agent Tool API contract must exist");
  assert.equal(source.includes("wraps"), true, "Agent tools must name wrapped product operations");
  assert.equal(source.includes("requiredScopes"), true, "Agent tools must name required scopes");
  assert.equal(source.includes("outputSummary"), true, "Agent tools must define output summaries");
});

test("agent tool api does not expose raw browser primitives", () => {
  const requiredRestrictions = [
    "rawCdpAllowed: false",
    "arbitraryScriptAllowed: false",
    "externalBrowserLaunchAllowed: false"
  ];

  for (const requiredRestriction of requiredRestrictions) {
    assert.equal(source.includes(requiredRestriction), true, `Agent Tool API must define ${requiredRestriction}`);
  }

  assert.equal(source.includes("rawCdpCommand"), false, "Agent Tool API must not expose raw CDP commands");
  assert.equal(source.includes("attachExternalChrome"), false, "Agent Tool API must not attach to external Chrome");
});

test("agent actOnPage uses only bounded browser actions", () => {
  assert.equal(source.includes('"actOnPage"'), true, "actOnPage must exist");
  assert.equal(source.includes('["navigate", "waitForSelector", "click", "type"]'), true, "actOnPage must allow only bounded actions");
  assert.equal(source.includes('["browserControl.navigate", "browserControl.waitForSelector", "browserControl.click", "browserControl.type"]'), true);
});

test("agent active-browser tools require running profiles", () => {
  assert.match(source, /"capturePageState",\s*"browserControl\.pageState",\s*true/u);
  assert.match(source, /"actOnPage",\s*"browserControl\.click",\s*true/u);
});
