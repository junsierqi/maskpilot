import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "index.ts"), "utf8");

test("browser control api defines bounded running-profile actions", () => {
  const requiredTerms = [
    "BrowserControlApiContract",
    "attachment: \"running-maskpilot-profile\"",
    "requiresRunningProfile: true",
    "listPages",
    "pageState",
    "screenshot",
    "navigate",
    "waitForSelector",
    "click",
    "type",
    "evaluateJson",
    "listDownloads"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Browser Control API must define ${requiredTerm}`);
  }
});

test("browser control api blocks raw browser and raw cdp contracts", () => {
  const requiredTerms = [
    "rawCdpAllowed: false",
    "externalBrowserAttachmentAllowed: false",
    "arbitraryScriptAllowed: false",
    "externalBrowserLauncherContract: false",
    "rawCdpPublicContract: false"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Browser Control API must define ${requiredTerm}`);
  }

  assert.equal(source.includes("rawCdpCommand"), false, "Browser Control API must not expose raw CDP commands");
  assert.equal(source.includes("attachExternalChrome"), false, "Browser Control API must not attach to external Chrome");
});

test("browser control api redacts sensitive action inputs and outputs", () => {
  const requiredRedactions = ["input.text", "text", "typedText", "expression", "evaluation.value", "rawEvaluation"];

  for (const requiredRedaction of requiredRedactions) {
    assert.equal(source.includes(requiredRedaction), true, `Browser Control API must redact ${requiredRedaction}`);
  }
});

test("browser control api preserves product module routing", () => {
  const requiredRoutes = ["Profile Core", "Runtime Adapter", "Diagnostics Center"];

  for (const requiredRoute of requiredRoutes) {
    assert.equal(source.includes(requiredRoute), true, `Browser Control API must route through ${requiredRoute}`);
  }

  assert.equal(source.includes("Browser Carriers"), false, "Automation API must not directly invoke Browser Carriers");
});
