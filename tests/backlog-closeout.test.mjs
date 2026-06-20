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
