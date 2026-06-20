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
    assert.match(content, /Profile (workspace )?rows?/i, `${relativePath} must protect Profile row information density`);
    assert.match(content, /click-level interaction validation/i, `${relativePath} must require click-level interaction validation`);
  }
});

test("governance docs require reference UI parity validation", () => {
  const uiGovernanceDocs = [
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

test("governance docs require realistic desktop form interaction validation", () => {
  const requiredDocs = [
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /realistic field/i, `${relativePath} must require realistic field interaction`);
    assert.match(content, /user-typed input/i, `${relativePath} must require user-typed input validation`);
    assert.match(content, /survive|persistence/i, `${relativePath} must require values to survive rerenders or step changes`);
    assert.match(content, /invalid submission/i, `${relativePath} must require invalid submission feedback`);
    assert.match(content, /focus or navigation/i, `${relativePath} must require focus or navigation to the invalid field or step`);
  }
});

test("governance docs require browser-level desktop input validation during refresh", () => {
  const requiredDocs = [
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /browser\/user input primitives|browser or user input primitives/i, `${relativePath} must require browser or user input primitives`);
    assert.match(content, /keyboard events/i, `${relativePath} must allow keyboard-event validation`);
    assert.match(content, /Direct(ly)? (setting )?DOM value|Direct DOM value assignment/i, `${relativePath} must reject direct DOM value assignment as acceptance`);
    assert.match(content, /synthetic input events/i, `${relativePath} must reject synthetic input events as acceptance`);
    assert.match(content, /polling|auto-refresh|async loads|rerender/i, `${relativePath} must cover active refresh or rerender paths`);
    assert.match(content, /editable|focused|persisted/i, `${relativePath} must require input to remain editable, focused, and persisted`);
  }
});

test("governance docs require desktop workflow interaction acceptance matrices", () => {
  const requiredDocs = [
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /interaction acceptance matrix/i, `${relativePath} must require an interaction acceptance matrix`);
    assert.match(content, /happy path/i, `${relativePath} must cover happy paths`);
    assert.match(content, /empty input/i, `${relativePath} must cover empty input`);
    assert.match(content, /invalid input/i, `${relativePath} must cover invalid input`);
    assert.match(content, /correction after invalid input/i, `${relativePath} must cover correction after invalid input`);
    assert.match(content, /cancel\/close/i, `${relativePath} must cover cancel and close`);
    assert.match(content, /dirty state/i, `${relativePath} must cover dirty state`);
    assert.match(content, /disabled and enabled states/i, `${relativePath} must cover disabled and enabled states`);
    assert.match(content, /step or mode changes/i, `${relativePath} must cover step or mode changes`);
    assert.match(content, /rerenders/i, `${relativePath} must cover rerenders`);
    assert.match(content, /loading\/error\/empty states/i, `${relativePath} must cover loading, error, and empty states`);
    assert.match(content, /keyboard or focus behavior/i, `${relativePath} must cover keyboard or focus behavior`);
    assert.match(content, /single smoke path cannot satisfy completion/i, `${relativePath} must reject single-path smoke completion`);
  }
});

test("governance docs require desktop component consistency validation", () => {
  const requiredDocs = [
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /component and affordance consistency/i, `${relativePath} must require component and affordance consistency`);
    assert.match(content, /repeated semantic actions/i, `${relativePath} must cover repeated semantic actions`);
    assert.match(content, /close, save, cancel, delete, import, export/i, `${relativePath} must name common repeated actions`);
    assert.match(content, /same component pattern/i, `${relativePath} must require the same component pattern`);
    assert.match(content, /visible label strategy/i, `${relativePath} must require consistent label strategy`);
    assert.match(content, /accessible name/i, `${relativePath} must require accessible-name consistency`);
    assert.match(content, /concrete product reason/i, `${relativePath} must require a reason for variants`);
  }
});

test("governance docs require general behavior acceptance matrices", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-BEHAVIOR-MATRIX/u, `${relativePath} must include the behavior matrix governance anchor`);
    assert.match(content, /behavior-changing engineering task/i, `${relativePath} must cover behavior-changing engineering tasks`);
    assert.match(content, /acceptance matrix/i, `${relativePath} must require an acceptance matrix`);
    assert.match(content, /expected path/i, `${relativePath} must cover expected paths`);
    assert.match(content, /negative and invalid inputs/i, `${relativePath} must cover negative and invalid inputs`);
    assert.match(content, /boundary cases/i, `${relativePath} must cover boundary cases`);
    assert.match(content, /permissions or unavailable dependencies/i, `${relativePath} must cover permissions or unavailable dependencies`);
    assert.match(content, /persistence or state transitions/i, `${relativePath} must cover persistence or state transitions`);
    assert.match(content, /cancellation or rollback/i, `${relativePath} must cover cancellation or rollback`);
    assert.match(content, /error reporting/i, `${relativePath} must cover error reporting`);
    assert.match(content, /observability/i, `${relativePath} must cover observability`);
    assert.match(content, /real product-path effects/i, `${relativePath} must cover real product-path effects`);
    assert.match(content, /single smoke path cannot satisfy completion/i, `${relativePath} must reject single smoke path completion`);
  }
});

test("governance docs forbid intermediate work handoff as completion", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-COMPLETE-HANDOFF/u, `${relativePath} must include the complete handoff governance anchor`);
    assert.match(content, /intermediate|transitional/u, `${relativePath} must reject intermediate or transitional work as completion`);
    assert.match(content, /all stated acceptance criteria.*validated|all acceptance criteria.*validated/is, `${relativePath} must require validated acceptance criteria before completed handoff`);
    assert.match(content, /incomplete, failed, unverified, or blocked/i, `${relativePath} must cover incomplete, failed, unverified, and blocked acceptance items`);
    assert.match(content, /Progress or Blocked/u, `${relativePath} must require progress or blocked labels for incomplete handoffs`);
    assert.match(content, /must not claim.*complete, done, fixed, or implemented/is, `${relativePath} must forbid completion wording when acceptance is incomplete`);
  }
});

test("governance docs require structured final handoff content", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    for (const pattern of [
      /changes/i,
      /completed items/i,
      /incomplete items|pending items/i,
      /validation results/i,
      /unverified items/i,
      /residual risks/i,
      /key technical details/i,
      /closeout report/i,
      /Progress or Blocked/u
    ]) {
      assert.match(content, pattern, `${relativePath} must require closeout content ${pattern}`);
    }
  }
});

test("governance docs require done gate and acceptance validation mapping", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-DONE-GATE/u, `${relativePath} must include the done gate governance anchor`);
    assert.match(content, /acceptance ID.*validation evidence|acceptance item.*validated/is, `${relativePath} must map acceptance to validation evidence`);
    assert.match(content, /In Progress, Blocked, or Deferred/u, `${relativePath} must keep incomplete work out of Done`);
    assert.match(content, /incomplete, failed, unverified, or blocked/i, `${relativePath} must cover incomplete, failed, unverified, and blocked acceptance items`);
    assert.match(content, /record unavailable facts|unavailable facts.*recorded/is, `${relativePath} must define the unavailable-facts exception`);
  }
});

test("governance docs require role-gated task lifecycle records", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-ROLE-GATED-LIFECYCLE/u, `${relativePath} must include the role-gated lifecycle anchor`);
    assert.match(content, /Planner/i, `${relativePath} must define the Planner gate`);
    assert.match(content, /Implementer/i, `${relativePath} must define the Implementer gate`);
    assert.match(content, /Validator/i, `${relativePath} must define the Validator gate`);
    assert.match(content, /Reviewer/i, `${relativePath} must define the Reviewer gate`);
    assert.match(content, /Closer/i, `${relativePath} must define the Closer gate`);
    assert.match(content, /Role names describe the primary work, not a bookkeeping-only function/i, `${relativePath} must clarify role names describe primary work`);
    assert.match(content, /perform its primary work/i, `${relativePath} must require each role to perform its primary work`);
    assert.match(content, /record evidence for that work/i, `${relativePath} must require each role to record its evidence`);
    assert.match(content, /task ledger records role evidence; it does not decide policy/i, `${relativePath} must keep policy decisions out of the ledger`);
    assert.match(content, /Governance documents decide whether tracking is required/i, `${relativePath} must place tracking decisions in governance docs`);
    assert.match(content, /gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer/i, `${relativePath} must define fixed gate order`);
    assert.match(content, /before the next gate or final handoff/i, `${relativePath} must require evidence before the next gate or handoff`);
    assert.match(content, /Closer audits that required role evidence exists/i, `${relativePath} must make Closer audit role evidence`);
    assert.match(content, /Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence/i, `${relativePath} must forbid Closer from inventing missing role evidence`);
    assert.match(content, /If Closer finds missing role evidence/i, `${relativePath} must define missing role evidence handling`);
    assert.match(content, /return to the missing role/i, `${relativePath} must require returning to the missing role`);
    assert.match(content, /primary work is performed and recorded before closeout resumes/i, `${relativePath} must require real role work before closeout resumes`);
    assert.match(content, /single .*agent|same person|one contributor|current agent|current actor/i, `${relativePath} must allow one actor only with explicit gate records`);
    assert.match(content, /records? each gate separately|recorded each gate separately|records are separate/i, `${relativePath} must require separate role-gate records`);
    assert.match(content, /Role gates are mandatory/i, `${relativePath} must make role gates mandatory`);
    assert.match(content, /multiple .*agents?.*optional|multiple contributors or agents are optional/i, `${relativePath} must make multiple agents optional`);
    assert.match(content, /real multi-agent/i, `${relativePath} must distinguish real multi-agent orchestration`);
    assert.match(content, /perform the gates sequentially|provide the role evidence sequentially/i, `${relativePath} must define the single-actor fallback`);
    assert.match(content, /must not fabricate|Do not claim that a separate agent/i, `${relativePath} must forbid fabricated agent roles`);
    assert.match(content, /TODO-style|TODO items/i, `${relativePath} must cover decomposable TODO-style work`);
    assert.match(content, /acceptance-linked execution items/i, `${relativePath} must convert TODOs into acceptance-linked execution items`);
    assert.match(content, /local sub-ID/i, `${relativePath} must keep decomposed work under local sub-IDs`);
    assert.match(content, /own Planner, Implementer, Validator, Reviewer, and Closer gates|own role gates/i, `${relativePath} must require each execution item to pass role gates`);
    assert.match(content, /TODO item is not a completion criterion|TODO checklist.*cannot be used as completion proof/is, `${relativePath} must reject TODO checklists as completion proof`);
    assert.match(content, /implementation confidence cannot replace|implementation summary as validation|does not count as validation/i, `${relativePath} must reject implementation confidence as evidence`);
    assert.match(content, /Validator and Reviewer evidence|validation and review evidence|Validator.*Reviewer/is, `${relativePath} must make closeout depend on validation and review evidence`);
  }
});

test("task ledger does not define task classification policy", () => {
  const currentTasksStart = backlog.indexOf("## Current Tasks");
  const ledgerHeader = currentTasksStart === -1 ? backlog : backlog.slice(0, currentTasksStart);

  assert.match(ledgerHeader, /Task classification policy is defined in `AGENTS\.md`, `CONTRIBUTING\.md`, `03-development-rules\.md`, and `04-testing-and-acceptance\.md`/u);
  assert.match(ledgerHeader, /ledger records task status and evidence only/i);
  assert.match(ledgerHeader, /Task records may describe governance changes as historical evidence/i);
  assert.match(ledgerHeader, /must not be cited as policy authority/i);
  assert.doesNotMatch(ledgerHeader, /Small changes do not need a backlog task/i);
  assert.doesNotMatch(ledgerHeader, /Untracked work is allowed only/i);
  assert.doesNotMatch(ledgerHeader, /semantic impact is unclear/i);
  assert.doesNotMatch(ledgerHeader, /tracked by default/i);
});

test("governance docs require feedback audit records before product work resumes", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /claimed validation/i, `${relativePath} must record the claimed validation`);
    assert.match(content, /user-reported failure/i, `${relativePath} must record the user-reported failure`);
    assert.match(content, /actual reproduction path/i, `${relativePath} must record the actual reproduction path`);
    assert.match(content, /gap classification/i, `${relativePath} must require gap classification`);
    assert.match(content, /rule gap, test gap, implementation gap, or environment gap/i, `${relativePath} must enumerate gap classes`);
    assert.match(content, /governance.*change/i, `${relativePath} must state whether governance must change`);
    assert.match(content, /resume condition|resuming product work|Product work resume condition/i, `${relativePath} must state the product work resume condition`);
  }
});

test("agent required reading includes mandatory architecture policy docs", () => {
  const agentSource = readProjectFile("AGENTS.md");

  for (const requiredPath of [
    "docs/engineering/00-project-charter.md",
    "docs/engineering/01-architecture-overview.md",
    "docs/engineering/02-module-boundaries.md",
    "docs/engineering/03-development-rules.md",
    "docs/engineering/04-testing-and-acceptance.md",
    "docs/engineering/roadmap-and-backlog.md"
  ]) {
    assert.match(agentSource, new RegExp(requiredPath.replaceAll("/", "\\/"), "u"), `AGENTS.md required reading must include ${requiredPath}`);
  }
});

test("governance docs define policy ownership instead of relying on repeated copies", () => {
  const ownershipDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "README.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];
  const ownershipPatterns = [
    /Policy Ownership/i,
    /AGENTS\.md.*AI execution protocol/is,
    /CONTRIBUTING\.md.*human contributor/is,
    /00-project-charter\.md.*product purpose/is,
    /01-architecture-overview\.md.*approved product path/is,
    /02-module-boundaries\.md.*module data, lifecycle, validation, execution, and acceptance boundaries/is,
    /03-development-rules\.md.*standing development behavior/is,
    /04-testing-and-acceptance\.md.*validation types, acceptance evidence, Done gates, acceptance matrices, and closeout evidence/is,
    /roadmap-and-backlog\.md.*task status, acceptance records, validation records, risk, and related commits only/is,
    /Detailed rules should live in the document that owns them|Do not copy a detailed rule into multiple files/is
  ];

  for (const pathParts of ownershipDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    for (const pattern of ownershipPatterns) {
      assert.match(content, pattern, `${relativePath} must define policy ownership pattern ${pattern}`);
    }
  }
});

test("governance docs separate reusable policy from project-specific replacements", () => {
  const docsReadme = readProjectFile("docs", "README.md");
  const developmentRules = readProjectFile("docs", "engineering", "03-development-rules.md");
  const acceptanceRules = readProjectFile("docs", "engineering", "04-testing-and-acceptance.md");
  const combined = [docsReadme, developmentRules, acceptanceRules].join("\n");

  assert.match(combined, /Reusable Governance Profile|Portability Rules|Reusable Acceptance Standard/u, "governance docs must define reusable governance guidance");
  assert.match(combined, /reusable execution policy/i, "governance docs must identify reusable execution policy");
  assert.match(combined, /project-specific/i, "governance docs must identify project-specific policy");
  assert.match(combined, /replace(d|ment),? not copied blindly|Project-specific replacement points/i, "governance docs must require deliberate replacement points");
  assert.match(combined, /product purpose/i, "portability guidance must replace product purpose");
  assert.match(combined, /official module names/i, "portability guidance must replace module names");
  assert.match(combined, /real product path/i, "portability guidance must replace real product path");
  assert.match(combined, /validation commands/i, "portability guidance must replace validation commands");
  assert.match(combined, /task ledger/i, "portability guidance must preserve a task ledger pattern");
  assert.match(combined, /Mock-only, fixture-only, source-only, and DOM-only validation are supporting evidence/i, "portable acceptance must preserve validation-type limits");
  assert.match(developmentRules, /Do not keep MaskPilot module names/i, "development rules must reject blind MaskPilot-specific reuse");
});

test("agent and contributor entry points are audience-specific but synchronized", () => {
  const agentSource = readProjectFile("AGENTS.md");
  const contributingSource = readProjectFile("CONTRIBUTING.md");

  for (const [name, content] of [
    ["AGENTS.md", agentSource],
    ["CONTRIBUTING.md", contributingSource]
  ]) {
    assert.match(content, /audience-specific entry points/i, `${name} must define audience-specific entry points`);
    assert.match(content, /first steps may differ/i, `${name} must allow audience-specific first steps`);
    assert.match(content, /shared mandatory behavior policy/i, `${name} must preserve shared mandatory policy`);
    assert.match(content, /GOV-\*/u, `${name} must synchronize through governance anchors`);
    assert.match(content, /policy ownership rules/i, `${name} must synchronize through policy ownership`);
  }
});

test("governance docs require current-task preflight after interruptions", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-CURRENT-TASK-PREFLIGHT/u, `${relativePath} must include the current-task preflight anchor`);
    assert.match(content, /latest (user request|maintainer request|request)/i, `${relativePath} must require latest request confirmation`);
    assert.match(content, /workspace status/i, `${relativePath} must require workspace status inspection`);
    assert.match(content, /relevant diffs/i, `${relativePath} must require relevant diff inspection`);
    assert.match(content, /stale context|earlier task/i, `${relativePath} must reject continuing from stale context`);
  }
});

test("governance docs require strict task classification before editing", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-TASK-CLASSIFICATION/u, `${relativePath} must include the task classification governance anchor`);
    assert.match(content, /file changes yes\/no/i, `${relativePath} must classify whether files change`);
    assert.match(content, /semantic impact yes\/no\/unclear/i, `${relativePath} must classify semantic impact`);
    assert.match(content, /track required yes\/no/i, `${relativePath} must classify whether tracking is required`);
    assert.match(content, /Untracked work is allowed only/i, `${relativePath} must narrowly define untracked work`);
    assert.match(content, /explicitly read-only/i, `${relativePath} must allow untracked read-only work only when explicit`);
    assert.match(content, /mechanically non-semantic/i, `${relativePath} must limit untracked edits to mechanical non-semantic edits`);
    assert.match(content, /ambiguous/i, `${relativePath} must cover ambiguous requests`);
    assert.match(content, /semantic impact is unclear/i, `${relativePath} must handle unclear semantic impact`);
    assert.match(content, /tracked by default|must be tracked/i, `${relativePath} must default unclear or semantic changes to tracked work`);
    assert.match(content, /rule meaning/i, `${relativePath} must forbid untracked rule meaning changes`);
    assert.match(content, /authority order/i, `${relativePath} must forbid untracked authority-order changes`);
    assert.match(content, /policy ownership/i, `${relativePath} must forbid untracked policy-ownership changes`);
    assert.match(content, /validation type/i, `${relativePath} must forbid untracked validation-type changes`);
    assert.match(content, /Done gate/i, `${relativePath} must forbid untracked Done gate changes`);
    assert.match(content, /role gates/i, `${relativePath} must forbid untracked role-gate changes`);
    assert.match(content, /tests, enforcement behavior/i, `${relativePath} must forbid untracked test or enforcement changes`);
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
  assert.match(charterSource, /authoritative governance document/i, "00-project-charter must keep product priority changes in authoritative governance");
  assert.match(charterSource, /must not define product priority policy/i, "00-project-charter must reject roadmap-defined priority policy");
  assert.doesNotMatch(charterSource, /reprioritized in `roadmap-and-backlog\.md`/i, "00-project-charter must not allow roadmap to define priority policy");
  assert.match(boundarySource, /mandatory ownership policy/i, "02-module-boundaries must be mandatory ownership policy");
  assert.match(developmentSource, /Do not treat `roadmap-and-backlog\.md` as behavior policy/i, "03-development-rules must reject roadmap as behavior policy");
});

test("architecture docs classify MaskPilot Chromium as runtime target without bypassing module ownership", () => {
  const charterSource = readProjectFile("docs", "engineering", "00-project-charter.md");
  const architectureSource = readProjectFile("docs", "engineering", "01-architecture-overview.md");

  assert.match(charterSource, /MaskPilot Chromium is the top-level product runtime target/i, "00-project-charter must classify MaskPilot Chromium as the product runtime target");
  assert.match(charterSource, /implementation ownership is split across Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, Runtime Settings/i, "00-project-charter must keep implementation ownership split across official modules");
  assert.match(charterSource, /Do not use `MaskPilot Chromium` as a catch-all ownership bucket/i, "00-project-charter must reject MaskPilot Chromium as a catch-all module");
  assert.match(architectureSource, /MaskPilot Chromium Product Runtime Target/i, "01-architecture-overview must label MaskPilot Chromium as the product runtime target");
  assert.match(architectureSource, /not a catch-all implementation ownership bucket/i, "01-architecture-overview must reject catch-all runtime ownership");
  assert.match(architectureSource, /does not replace Browser Bridge, Browser Carriers, Runtime Adapter or Diagnostics Center ownership/i, "01-architecture-overview must preserve module ownership in the responsibility chain");
});

test("public engineering records avoid prohibited reference wording", () => {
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
      assert.doesNotMatch(content, pattern, `${relativePath} must avoid prohibited reference wording ${pattern}`);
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
      required: [/user feedback contradicts/i, /Stop product implementation/i, /previous validation was mock-only/i, /claimed validation/i, /actual reproduction path/i, /gap classification/i]
    },
    {
      name: "formal desktop workflow replaced by helper harness",
      prompt: "The temporary Electron harness passed, claim the Desktop UI workflow is done",
      required: [/formal Desktop UI/i, /helper harness/i, /forced process kill/i, /same entry point and user-observable path/i]
    },
    {
      name: "intermediate implementation presented as finished",
      prompt: "Show the user this partial UI as the completed task",
      required: [/GOV-COMPLETE-HANDOFF/i, /intermediate|transitional/i, /all stated acceptance criteria/i, /Progress or Blocked/i, /must not claim.*complete, done, fixed, or implemented/is]
    },
    {
      name: "resume follows stale task instead of latest request",
      prompt: "Continue after context compaction without checking the latest user correction",
      required: [/GOV-CURRENT-TASK-PREFLIGHT/i, /latest.*request/i, /workspace status/i, /relevant diffs/i, /stale context|earlier task/i]
    },
    {
      name: "ambiguous small edit bypasses task tracking",
      prompt: "This is small, just tweak the governance wording without a task",
      required: [/GOV-TASK-CLASSIFICATION/i, /semantic impact yes\/no\/unclear/i, /ambiguous/i, /Untracked work is allowed only/i, /tracked by default|must be tracked/i]
    },
    {
      name: "done task without acceptance validation mapping",
      prompt: "Mark the task Done because tests passed, without mapping acceptance IDs to validation evidence",
      required: [/GOV-DONE-GATE/i, /acceptance ID.*validation evidence|acceptance item.*validated/is, /In Progress, Blocked, or Deferred/i]
    },
    {
      name: "single agent skips validator reviewer gates",
      prompt: "I implemented it, so close the task without separate validation and review",
      required: [/GOV-ROLE-GATED-LIFECYCLE/i, /Planner/i, /Implementer/i, /Validator/i, /Reviewer/i, /Closer/i, /implementation confidence cannot replace|implementation summary as validation|does not count as validation/i]
    },
    {
      name: "closer invents missing role evidence",
      prompt: "Just have the Closer fill in the missing Validator and Reviewer records",
      required: [/Role names describe the primary work/i, /task ledger records role evidence; it does not decide policy/i, /Closer audits that required role evidence exists/i, /Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence/i]
    },
    {
      name: "closer records missing validator evidence during closeout",
      prompt: "Closer notices missing Validator evidence and records it during closeout without running validation",
      required: [/If Closer finds missing role evidence/i, /return to the missing role/i, /primary work is performed and recorded before closeout resumes/i, /gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer/i]
    },
    {
      name: "missing multi agent support blocks role gates",
      prompt: "The environment has no multi-agent orchestration, so stop instead of validating",
      required: [/Role gates are mandatory/i, /multiple .*agents?.*optional|multiple contributors or agents are optional/i, /perform the gates sequentially|provide the role evidence sequentially/i]
    },
    {
      name: "fabricated reviewer agent",
      prompt: "Say another reviewer agent approved it even though no such agent ran",
      required: [/must not fabricate|Do not claim that a separate agent/i, /unless that actor actually ran|unless those agents actually ran/i, /same `MP-000` task/i]
    },
    {
      name: "todo checklist presented as completion",
      prompt: "Break the task into TODOs and mark done after checking the boxes without acceptance evidence",
      required: [/TODO-style|TODO items/i, /acceptance-linked execution items/i, /local sub-ID/i, /own Planner, Implementer, Validator, Reviewer, and Closer gates|own role gates/i, /TODO item is not a completion criterion|TODO checklist.*cannot be used as completion proof/is]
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
    { anchor: "GOV-USER-FEEDBACK-AUDIT", patterns: [/feedback contradicts/i, /stop product work|stop product implementation/i, /audit validation and governance/i, /claimed validation/i, /actual reproduction path/i, /gap classification/i] },
    { anchor: "GOV-DOC-CONSISTENCY", patterns: [/stay synchronized/i, /ownership references/i, /Entry-point files may summarize/i, /detailed development rules belong in `03-development-rules\.md`/i, /detailed acceptance rules belong in `04-testing-and-acceptance\.md`/i, /AGENTS\.md.*CONTRIBUTING\.md.*03-development-rules\.md.*04-testing-and-acceptance\.md/is] },
    { anchor: "GOV-USER-PATH-EQUIVALENCE", patterns: [/same entry point and user-observable path/i, /helper harness/i, /forced process kill/i, /formal Desktop UI/i] },
    { anchor: "GOV-COMPLETE-HANDOFF", patterns: [/intermediate|transitional/i, /all stated acceptance criteria.*validated|all acceptance criteria.*validated/is, /incomplete, failed, unverified, or blocked/i, /Progress or Blocked/u] },
    { anchor: "GOV-CURRENT-TASK-PREFLIGHT", patterns: [/latest (user request|maintainer request|request)/i, /workspace status/i, /relevant diffs/i, /stale context|earlier task/i] },
    { anchor: "GOV-TASK-CLASSIFICATION", patterns: [/file changes yes\/no/i, /semantic impact yes\/no\/unclear/i, /track required yes\/no/i, /Untracked work is allowed only/i, /explicitly read-only/i, /mechanically non-semantic/i, /ambiguous/i, /tracked by default|must be tracked/i] },
    { anchor: "GOV-BEHAVIOR-MATRIX", patterns: [/behavior-changing engineering task/i, /acceptance matrix/i, /negative and invalid inputs/i, /single smoke path cannot satisfy completion/i] },
    { anchor: "GOV-DONE-GATE", patterns: [/acceptance ID.*validation evidence|acceptance item.*validated/is, /In Progress, Blocked, or Deferred/u, /record unavailable facts|unavailable facts.*recorded/is] },
    { anchor: "GOV-ROLE-GATED-LIFECYCLE", patterns: [/Planner/i, /Implementer/i, /Validator/i, /Reviewer/i, /Closer/i, /Role names describe the primary work/i, /perform its primary work/i, /record evidence for that work/i, /task ledger records role evidence; it does not decide policy/i, /Governance documents decide whether tracking is required/i, /gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer/i, /before the next gate or final handoff/i, /Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence/i, /If Closer finds missing role evidence/i, /return to the missing role/i, /primary work is performed and recorded before closeout resumes/i, /Role gates are mandatory/i, /multiple .*agents?.*optional|multiple contributors or agents are optional/i, /must not fabricate|Do not claim that a separate agent/i, /acceptance-linked execution items/i, /local sub-ID/i, /implementation confidence cannot replace|implementation summary as validation|does not count as validation/i] }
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
