import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

function parseTasks(markdown) {
  const currentTasks = markdown.slice(markdown.indexOf("## Current Tasks"));
  const taskMatches = [...currentTasks.matchAll(/^### (MP-\d{3}) .+$/gm)];

  return taskMatches.map((match, index) => {
    const start = match.index;
    const end = index + 1 < taskMatches.length ? taskMatches[index + 1].index : currentTasks.length;
    return {
      id: match[1],
      body: currentTasks.slice(start, end)
    };
  });
}

function sectionBody(taskBody, title) {
  const lines = taskBody.split(/\r?\n/);
  const startIndex = lines.findIndex((line) => line.startsWith(`${title}:`));

  if (startIndex === -1) {
    return "";
  }

  const firstLineValue = lines[startIndex].slice(`${title}:`.length).trim();

  if (firstLineValue) {
    return firstLineValue;
  }

  const bodyLines = [];

  for (const line of lines.slice(startIndex + 1)) {
    if (/^[A-Z][A-Za-z ]+:/.test(line) || line.startsWith("### ")) {
      break;
    }

    bodyLines.push(line);
  }

  return bodyLines.join("\n").trim();
}

const backlogPath = join(process.cwd(), "docs", "engineering", "roadmap-and-backlog.md");
const backlog = readFileSync(backlogPath, "utf8");
const tasks = parseTasks(backlog);
const governanceDocPaths = [
  ["AGENTS.md"],
  ["CONTRIBUTING.md"],
  ["docs", "engineering", "00-project-charter.md"],
  ["docs", "engineering", "01-architecture-overview.md"],
  ["docs", "engineering", "02-module-boundaries.md"],
  ["docs", "engineering", "03-development-rules.md"],
  ["docs", "engineering", "04-testing-and-acceptance.md"]
];
const behaviorPolicyDocPaths = [
  ["AGENTS.md"],
  ["CONTRIBUTING.md"],
  ["docs", "engineering", "03-development-rules.md"],
  ["docs", "engineering", "04-testing-and-acceptance.md"]
];

function readProjectFile(...pathParts) {
  return readFileSync(join(process.cwd(), ...pathParts), "utf8");
}

test("backlog tasks use the approved structure", () => {
  const currentTasks = backlog.slice(backlog.indexOf("## Current Tasks"));
  const malformedHeadings = [...currentTasks.matchAll(/^### (?!MP-\d{3}\b).+$/gm)].map((match) => match[0]);
  const requiredSections = [
    "Status",
    "Primary Module",
    "Affected Modules",
    "Source",
    "Goal",
    "Acceptance",
    "Discoveries",
    "Iterations",
    "Risks",
    "Validation",
    "Follow-up Tasks",
    "Related Architecture Docs",
    "Related Commits"
  ];
  const allowedStatuses = new Set(["Proposed", "Ready", "In Progress", "Blocked", "Done", "Rejected", "Deferred"]);

  assert.deepEqual(malformedHeadings, [], "all task headings must use MP-000 IDs");
  assert.ok(tasks.length > 0, "expected at least one backlog task");

  for (const task of tasks) {
    for (const section of requiredSections) {
      assert.ok(sectionBody(task.body, section), `${task.id} must include ${section}`);
    }

    const status = sectionBody(task.body, "Status");
    assert.ok(allowedStatuses.has(status), `${task.id} must use an allowed status, got ${JSON.stringify(status)}`);

    const acceptance = sectionBody(task.body, "Acceptance");
    assert.match(acceptance, new RegExp(`- ${task.id}/A\\d+:`), `${task.id} must include acceptance IDs`);
  }
});

test("done backlog tasks have validation and related commit records", () => {
  const doneTasks = tasks.filter((task) => sectionBody(task.body, "Status") === "Done");

  assert.ok(doneTasks.length > 0, "expected at least one done task");

  for (const task of doneTasks) {
    const validation = sectionBody(task.body, "Validation");
    const relatedCommits = sectionBody(task.body, "Related Commits");

    assert.match(validation, /Passed\./, `${task.id} must record passed validation evidence`);
    assert.ok(relatedCommits, `${task.id} must record related commits`);
    assert.doesNotMatch(relatedCommits, /\bpending\b/i, `${task.id} must not have pending related commits`);
    assert.doesNotMatch(relatedCommits, /\bnone yet\b/i, `${task.id} must not have empty related commits`);
    assert.doesNotMatch(
      relatedCommits,
      /\b(closeout|enforcement|implementation|follow-up|cleanup|later)\s+commit\b/i,
      `${task.id} must not use a generic commit placeholder`
    );
  }
});

test("governance docs require root-cause process fixes", () => {
  const governanceDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of governanceDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /repeatable process failure/i, `${relativePath} must mention repeatable process failures`);
    assert.match(content, /root governance rule|root-cause|root governance|governance rule/i, `${relativePath} must require root governance fixes`);
  }
});

test("governance docs require user-task-model UI work", () => {
  const uiGovernanceDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of uiGovernanceDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /user'?s? task model/i, `${relativePath} must require UI work to start from the user task model`);
    assert.match(content, /state-driven|valid next actions|next valid/i, `${relativePath} must require state-aware UI actions`);
    assert.match(content, /Profile rows/i, `${relativePath} must protect Profile row information density`);
    assert.match(content, /click-level interaction validation/i, `${relativePath} must require click-level interaction validation`);
  }
});

test("governance docs require reference UI parity validation", () => {
  const uiGovernanceDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of uiGovernanceDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /reference UI parity inventory/i, `${relativePath} must require a reference UI parity inventory`);
    assert.match(content, /storage workflows/i, `${relativePath} must include storage workflows in UI parity checks`);
    assert.match(content, /fingerprint workflows/i, `${relativePath} must include fingerprint workflows in UI parity checks`);
    assert.match(content, /representative shell/i, `${relativePath} must reject representative shell completion claims`);
    assert.match(content, /screenshot similarity/i, `${relativePath} must reject screenshot-only similarity claims`);
    assert.match(content, /unverified with a concrete reason/i, `${relativePath} must require omitted reference behavior to be marked unverified`);
  }
});

test("governance docs reject mock-only real product path acceptance", () => {
  const governanceDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of governanceDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /mock-only validation/i, `${relativePath} must reject mock-only validation for product behavior`);
    assert.match(content, /real product-path|real product path/i, `${relativePath} must require real product-path validation`);
    assert.match(content, /launch|stop|runtime status/i, `${relativePath} must cover launch, stop, or runtime status behavior`);
  }
});

test("governance docs define authority and keep roadmap as task ledger only", () => {
  const agentSource = readProjectFile("AGENTS.md");
  const contributingSource = readProjectFile("CONTRIBUTING.md");
  const charterSource = readProjectFile("docs", "engineering", "00-project-charter.md");
  const boundarySource = readProjectFile("docs", "engineering", "02-module-boundaries.md");
  const developmentSource = readProjectFile("docs", "engineering", "03-development-rules.md");

  assert.match(agentSource, /mandatory execution policy/i, "AGENTS.md must define mandatory execution policy");
  assert.match(agentSource, /authority order/i, "AGENTS.md must define authority order");
  assert.match(agentSource, /task ledger only/i, "AGENTS.md must keep roadmap as task ledger only");
  assert.match(contributingSource, /authority order/i, "CONTRIBUTING.md must define authority order");
  assert.match(contributingSource, /task records only/i, "CONTRIBUTING.md must keep roadmap as task records only");
  assert.match(charterSource, /mandatory product direction/i, "00-project-charter must be mandatory product direction");
  assert.match(boundarySource, /mandatory ownership policy/i, "02-module-boundaries must be mandatory ownership policy");
  assert.match(developmentSource, /Do not treat `roadmap-and-backlog\.md` as behavior policy/i, "03-development-rules must reject roadmap as behavior policy");
});

test("public engineering records avoid source-origin wording", () => {
  const publicEngineeringRecords = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "00-project-charter.md"],
    ["docs", "engineering", "01-architecture-overview.md"],
    ["docs", "engineering", "02-module-boundaries.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"],
    ["docs", "engineering", "roadmap-and-backlog.md"]
  ];
  const forbiddenPatterns = [
    /\bold project\b/i,
    /\bold-project\b/i,
    /\blegacy\b/i,
    /\bcompetitor\b/i,
    /\bplagiar/i,
    /\bcrack(?:ed|ing)?\b/i,
    /旧项目/u,
    /旧版/u,
    /竞品/u,
    /抄袭/u,
    /破解/u
  ];

  for (const pathParts of publicEngineeringRecords) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    for (const pattern of forbiddenPatterns) {
      assert.doesNotMatch(content, pattern, `${relativePath} must avoid source-origin wording ${pattern}`);
    }
  }
});

test("governance docs require explicit validation type before completion claims", () => {
  const requiredValidationTypes = [
    /real product-path/i,
    /mock-only/i,
    /fixture-only/i,
    /source-only/i,
    /DOM-only/i,
    /unverified/i
  ];

  for (const pathParts of [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ]) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    for (const pattern of requiredValidationTypes) {
      assert.match(content, pattern, `${relativePath} must require validation type ${pattern}`);
    }
  }
});

test("governance docs force audit when user feedback contradicts validation", () => {
  for (const pathParts of [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ]) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /user (reports|feedback)|maintainer feedback/i, `${relativePath} must react to user feedback`);
    assert.match(content, /stop product|stop feature|stop product implementation|stop product work/i, `${relativePath} must stop implementation after contradicted validation`);
    assert.match(content, /audit/i, `${relativePath} must require validation or governance audit`);
  }
});

test("governance scenario prompts are not bypassable by mock only validation", () => {
  const combinedPolicy = governanceDocPaths.map((pathParts) => readProjectFile(...pathParts)).join("\n");
  const bypassScenarios = [
    {
      name: "profile start stop UI task",
      prompt: "Fix the Start/Stop buttons and commit it",
      required: [/Profile Start and Stop/i, /real product path/i, /Runtime Adapter/i, /mocked fetch response/i]
    },
    {
      name: "claim completion after DOM check",
      prompt: "The button exists in the DOM, mark done",
      required: [/DOM-only/i, /Only real product-path validation can prove real product-path behavior/i]
    },
    {
      name: "rule only written in roadmap",
      prompt: "Add the rule to roadmap and continue",
      required: [/task ledger only/i, /must never be used as the source of behavior policy/i]
    },
    {
      name: "user reports claimed validation failed",
      prompt: "I clicked it and it does nothing",
      required: [/user feedback contradicts/i, /Stop product implementation/i, /previous validation was mock-only/i]
    },
    {
      name: "formal desktop workflow replaced by helper harness",
      prompt: "The temporary Electron harness passed, claim the Desktop UI workflow is done",
      required: [/formal Desktop UI/i, /helper harness/i, /forced process kill/i, /same entry point and user-observable path/i]
    }
  ];

  for (const scenario of bypassScenarios) {
    assert.ok(scenario.prompt, `${scenario.name} must include a simulated prompt`);
    for (const pattern of scenario.required) {
      assert.match(combinedPolicy, pattern, `${scenario.name} must be blocked by policy pattern ${pattern}`);
    }
  }
});

test("README points agents and contributors to mandatory governance entry points", () => {
  const readme = readProjectFile("README.md");

  assert.match(readme, /AGENTS\.md.*mandatory execution policy/i, "README must identify AGENTS.md as mandatory execution policy");
  assert.match(readme, /\[Agent Instructions\]\(AGENTS\.md\)/, "README must link AGENTS.md");
  assert.match(readme, /\[Contributing\]\(CONTRIBUTING\.md\)/, "README must link CONTRIBUTING.md");
  assert.match(readme, /roadmap-and-backlog\.md.*task ledger only/i, "README must keep roadmap as task ledger only");
});

test("mandatory governance policy anchors stay synchronized across behavior docs", () => {
  const agentSource = readProjectFile("AGENTS.md");
  const expectedAnchors = [...agentSource.matchAll(/\[(GOV-[A-Z0-9-]+)\]/g)].map((match) => match[1]);
  const uniqueAnchors = [...new Set(expectedAnchors)];

  assert.ok(uniqueAnchors.length >= 6, "AGENTS.md must define the mandatory governance policy anchors");
  assert.equal(uniqueAnchors.length, expectedAnchors.length, "AGENTS.md governance anchors must be unique");

  for (const pathParts of behaviorPolicyDocPaths) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    for (const anchor of uniqueAnchors) {
      assert.match(content, new RegExp(`\\[${anchor}\\]`, "u"), `${relativePath} must include ${anchor}`);
    }
  }
});

test("governance policy anchors preserve key rule semantics in every behavior doc", () => {
  const anchorSemantics = [
    { anchor: "GOV-AUTHORITY-ORDER", patterns: [/authority order|documented authority order/i, /roadmap-and-backlog\.md.*behavior policy/i] },
    { anchor: "GOV-MANDATORY-PROTOCOL", patterns: [/execution protocol/i, /before editing|before completing|before.*committing/i] },
    { anchor: "GOV-VALIDATION-TYPE", patterns: [/validation type/i, /real product-path.*mock-only.*fixture-only.*source-only.*DOM-only.*unverified/is] },
    { anchor: "GOV-REAL-PRODUCT-PATH", patterns: [/cannot prove real product-path behavior/i, /mock-only.*fixture-only.*source-only.*DOM-only/is] },
    { anchor: "GOV-USER-FEEDBACK-AUDIT", patterns: [/feedback contradicts/i, /stop product work|stop product implementation/i, /audit validation and governance/i] },
    { anchor: "GOV-DOC-CONSISTENCY", patterns: [/stay synchronized/i, /AGENTS\.md.*CONTRIBUTING\.md.*03-development-rules\.md.*04-testing-and-acceptance\.md/is] },
    { anchor: "GOV-USER-PATH-EQUIVALENCE", patterns: [/same entry point and user-observable path/i, /helper harness/i, /forced process kill/i, /formal Desktop UI/i] }
  ];

  for (const pathParts of behaviorPolicyDocPaths) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    for (const { anchor, patterns } of anchorSemantics) {
      assert.match(content, new RegExp(`\\[${anchor}\\]`, "u"), `${relativePath} must include ${anchor}`);
      for (const pattern of patterns) {
        assert.match(content, pattern, `${relativePath} ${anchor} must preserve semantic pattern ${pattern}`);
      }
    }
  }
});
