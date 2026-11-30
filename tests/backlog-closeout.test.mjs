import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const taskSectionTitles = [
  "Status",
  "Primary Module",
  "Affected Modules",
  "Source",
  "Goal",
  "Acceptance",
  "Validation Matrix",
  "Discoveries",
  "Iterations",
  "Role Gates",
  "Risks",
  "Residual Risks",
  "Validation",
  "Unverified Items",
  "Follow-up Tasks",
  "Related Architecture Docs",
  "Related Commits"
];
const taskSectionTitleSet = new Set(taskSectionTitles);

test("Chromium source downloads require explicit confirmation beyond general repair authority", () => {
  const development = readFileSync("docs/engineering/03-development-rules.md", "utf8");
  assert.match(development, /Starting or resuming any Chromium source download requires explicit maintainer confirmation for that download/u);
  assert.match(development, /including clone, fetch, sync, and source-archive retrieval/u);
  assert.match(development, /General authorization to repair, audit, build, or complete the project does not authorize downloading Chromium source or expanding the selected kernel versions/u);
});

test("dependent stages require terminal tool success and published-file readback", () => {
  const development = readFileSync("docs/engineering/03-development-rules.md", "utf8");
  assert.match(development, /A running tool session is not terminal success/u);
  assert.match(development, /Await its terminal result and inspect the exit status before dependent edits, reads, validation, or stage transitions/u);
  assert.match(development, /read back the intended result after terminal success/u);
  assert.match(development, /must not assume its unfinished output or overwrite files it may still publish/u);
  assert.match(development, /Planner publication is a dependent-stage gate/u);
  assert.match(development, /await terminal success and independently read back that ledger entry before issuing any implementation edit/u);
  assert.match(development, /must not share a batch with an unfinished Planner write/u);
  assert.match(development, /does not retroactively qualify an earlier edit/u);
  assert.match(development, /reapply and revalidate the change after the gate is current/u);
});

test("Unicode source editing and evidence rules stay in their owning documents", () => {
  const development = readFileSync("docs/engineering/03-development-rules.md", "utf8");
  const acceptance = readFileSync("docs/engineering/04-testing-and-acceptance.md", "utf8");
  assert.match(development, /Source edits must preserve Unicode end to end/u);
  assert.match(development, /UTF-8 for every native pipeline boundary/u);
  assert.match(development, /expected match count/u);
  assert.match(development, /Read back changed multilingual text and non-BMP fixtures as actual code points/u);
  assert.match(acceptance, /Unicode acceptance must establish the actual input code points/u);
  assert.match(acceptance, /encoding-loss trials cannot count as Unicode coverage/u);
  assert.match(acceptance, /Source-editing mechanics and replacement\/readback requirements belong to `03-development-rules\.md`/u);
});

test("standalone acceptance exports preserve earlier artifacts and honest recovery provenance", () => {
  const acceptance = readFileSync("docs/engineering/04-testing-and-acceptance.md", "utf8");
  assert.match(acceptance, /explicit attempt-specific destination and publish with exclusive creation/u);
  assert.match(acceptance, /Existing targets, including symlinks, must be refused rather than replaced/u);
  assert.match(acceptance, /Export failure must not skip resource cleanup/u);
  assert.match(acceptance, /quarantine the replacement and retain an explicit unavailable-original record/u);
});

test("portable migration acceptance requires native sending-scope evidence and preserves absent security dimensions", () => {
  const acceptance = readFileSync("docs/engineering/04-testing-and-acceptance.md", "utf8");
  assert.match(acceptance, /security dimension that the source or target cannot represent from an explicit false\/default value/u);
  assert.match(acceptance, /Cookie counts or exported JSON equality cannot prove equivalent sending scope/u);
  assert.match(acceptance, /actual same-site and cross-site requests and server-observed headers/u);
  assert.match(acceptance, /never drop the attribute while keeping a broader Cookie/u);
  assert.match(acceptance, /Preserve the original record in the protected backup and test both migration directions/u);
});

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

  const bulletOnlySections = new Set([
    "Affected Modules",
    "Source",
    "Acceptance",
    "Validation Matrix",
    "Discoveries",
    "Iterations",
    "Role Gates",
    "Risks",
    "Residual Risks",
    "Validation",
    "Unverified Items",
    "Follow-up Tasks",
    "Related Architecture Docs",
    "Related Commits"
  ]);
  if (bulletOnlySections.has(title)) {
    assert.equal(firstLineValue, "", `${title} section must put records on following bullet lines`);
  } else if (firstLineValue) {
    return firstLineValue;
  }

  const bodyLines = [];

  for (const line of lines.slice(startIndex + 1)) {
    const heading = line.match(/^([A-Z][A-Za-z -]+):/)?.[1];
    if ((heading && taskSectionTitleSet.has(heading)) || line.startsWith("### ")) {
      break;
    }

    bodyLines.push(line);
  }

  return bodyLines.join("\n").trim();
}

function assertTemplateSectionOrder(task) {
  const headingMatches = [...task.body.matchAll(/^([A-Z][A-Za-z -]+):/gm)]
    .map((match) => ({ title: match[1], index: match.index }))
    .filter((match) => taskSectionTitleSet.has(match.title));
  const seen = new Set();
  let previousOrder = -1;

  for (const heading of headingMatches) {
    assert.ok(!seen.has(heading.title), `${task.id} must not duplicate ${heading.title} section headings`);
    seen.add(heading.title);
    const order = taskSectionTitles.indexOf(heading.title);
    assert.ok(order > previousOrder, `${task.id} section ${heading.title} must follow the approved task template order`);
    previousOrder = order;
  }
}

const repoRoot = process.cwd();
const backlogPath = join(repoRoot, "docs", "engineering", "roadmap-and-backlog.md");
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

function acceptanceIdsForTask(task) {
  return bulletLines(sectionBody(task.body, "Acceptance"))
    .map((line) => {
      const match = line.match(new RegExp(`^-\\s*(${escapeRegExp(task.id)}/A\\d+):\\s*(.+)$`));
      return match && normalizedEvidenceText(match[2]).split(/\s+/).filter(Boolean).length >= 3 ? match[1] : undefined;
    })
    .filter(Boolean);
}

function acceptanceLineForId(acceptance, acceptanceId) {
  return bulletLines(acceptance).find((line) => new RegExp(`^-\\s*${escapeRegExp(acceptanceId)}:`).test(line)) ?? "";
}

function rawAcceptanceIdsForTask(task) {
  return bulletLines(sectionBody(task.body, "Acceptance"))
    .map((line) => line.match(new RegExp(`^-\\s*(${escapeRegExp(task.id)}/A\\d+):`))?.[1])
    .filter(Boolean);
}

function taskNumber(task) {
  return Number(task.id.replace("MP-", ""));
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function bulletLines(section) {
  return section.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.startsWith("- "));
}

function sectionContinuationLines(section) {
  return section.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("- "));
}

function linesForAcceptance(section, acceptanceId) {
  const escapedId = escapeRegExp(acceptanceId);
  return section.split(/\r?\n/).filter((line) => new RegExp(`^\\s*-\\s*${escapedId}:`).test(line));
}

function lineForAcceptance(section, acceptanceId) {
  return linesForAcceptance(section, acceptanceId)[0] ?? "";
}

function matrixFieldsAreDelimited(matrixLine, matrixFields) {
  let remainder = matrixLine;

  for (let index = 0; index < matrixFields.length; index += 1) {
    const field = matrixFields[index];
    const separator = index === matrixFields.length - 1 ? "[^;]+\\.?\\s*$" : "[^;]+;\\s*";
    const pattern = new RegExp(`^\\s*${escapeRegExp(field)}:\\s*${separator}`, "i");
    const match = remainder.match(pattern);
    if (!match) {
      return false;
    }
    remainder = remainder.slice((match.index ?? 0) + match[0].length);
  }

  return true;
}

function matrixFieldValues(matrixLine, matrixFields) {
  let remainder = matrixLine;
  const values = new Map();

  for (let index = 0; index < matrixFields.length; index += 1) {
    const field = matrixFields[index];
    const separator = index === matrixFields.length - 1 ? "([^;]+)\\.?\\s*$" : "([^;]+);\\s*";
    const match = remainder.match(new RegExp(`^\\s*${escapeRegExp(field)}:\\s*${separator}`, "i"));
    if (!match) {
      return values;
    }
    values.set(field, match[1].trim());
    remainder = remainder.slice(match[0].length);
  }

  return values;
}

function normalizedEvidenceText(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function hasConcreteBacktick(value) {
  return [...value.matchAll(/`([^`]+)`/g)]
    .map((match) => match[1].trim())
    .some((content) => /\b(node|npm|git)\s+|(^|[\\/])((docs|tests?|src|scripts)[\\/][^`]+|AGENTS\.md|CONTRIBUTING\.md)\b|^(docs|test|tests|fix|feat|chore|refactor|governance|validation|ledger|closeout|mp-\d{3})[:(]\s+\S|\b[a-f0-9]{7,40}\b|MP-\d{3}\/[A-Z]+\d+/i.test(content));
}

function hollowBackticks(value) {
  return [...value.matchAll(/`([^`]+)`/g)]
    .map((match) => match[1].trim())
    .filter((content) => !/\b(node|npm|git)\s+|(^|[\\/])((docs|tests?|src|scripts)[\\/][^`]+|AGENTS\.md|CONTRIBUTING\.md)\b|^(docs|test|tests|fix|feat|chore|refactor|governance|validation|ledger|closeout|mp-\d{3})[:(]\s+\S|\b[a-f0-9]{7,40}\b|MP-\d{3}\/[A-Z]+\d+/i.test(content));
}

function assertNoLowerLevelRealProductPathClaim(value, message) {
  const normalizedValue = normalizedEvidenceText(value);
  const lowerLevelType = "(mock(?: only)?|fixture(?: only)?|source(?: only)?|dom(?: only)?|helper harness|helper|direct shortcut|direct api|direct service(?: call)?|forced process termination|forced process kill|temporary electron harness|electron harness|lower level|shortcut)";
  const equivalenceVerb = "(prove|proves|proven|proving|validated|validates|demonstrate|demonstrates|confirm|confirms|satisfy|satisfies|count|counts|accepted|acceptance|replace|replaces|equivalent|equals?|covers?|evidence|acts|serves|provides?|functions)";
  const productPathTerm = "(real product path|real product path (behavior|evidence|validation)|launch behavior|desktop ui workflow|desktop workflow|product workflow|user workflow|user window close workflow|window close workflow|formal workflow)";
  assert.doesNotMatch(normalizedValue, new RegExp(`\\b${lowerLevelType}\\b.*\\b${productPathTerm}\\b|\\b${lowerLevelType}\\b.*\\b${equivalenceVerb}\\b.*\\b${productPathTerm}\\b|\\b${productPathTerm}\\b.*\\b${equivalenceVerb}\\b.*\\b${lowerLevelType}\\b|\\b${lowerLevelType}\\b.*\\bis\\b.*\\b(real product path (evidence|validation)|product workflow evidence|workflow validation)\\b|\\b${lowerLevelType}\\b.*\\b(functions|acts|serves) as\\b.*\\b(real product path|product workflow|user workflow)\\b`, "i"), message);
}

function assertNoPolicyOwnerClaim(value, message) {
  const normalizedValue = normalizedEvidenceText(value);
  const ownershipVerb = "(defines?|owns?|governs?|provides?|determines?|is responsible for|is|becomes?|acts? as|serves? as|source of truth)";
  assert.doesNotMatch(normalizedValue, new RegExp(`\\b(roadmap and backlog md|roadmap and backlog|docs readme md|docs readme|readme md|repository readme|readme)\\b.*\\b${ownershipVerb}\\b.*\\b(behavior|policy|rule|governance|acceptance authority|policy ownership|acceptance routing|validation routing)\\b|\\b(behavior|policy|rule|governance|acceptance authority|policy ownership|acceptance routing|validation routing)\\b.*\\b(defines?|owned by|comes from|governed by|provided by|determined by|responsibility of|source of truth)\\b.*\\b(roadmap and backlog md|roadmap and backlog|docs readme md|docs readme|readme md|repository readme|readme)\\b`, "i"), message);
  assert.doesNotMatch(normalizedValue, new RegExp(`\\bcontributing md\\b.*\\b${ownershipVerb}\\b.*\\b(ai execution protocol|agent execution|agents?)\\b|\\bagents md\\b.*\\b${ownershipVerb}\\b.*\\b(human contributor|contributor entry|commit expectations)\\b|\\b03 development rules md\\b.*\\b${ownershipVerb}\\b.*\\b(acceptance evidence|acceptance routing|validation evidence)\\b|\\b04 testing and acceptance md\\b.*\\b${ownershipVerb}\\b.*\\b(standing development behavior|implementation constraints|development rules)\\b`, "i"), message);
  assert.doesNotMatch(normalizedValue, /\b(acceptance evidence|acceptance routing|validation evidence)\b.*\b(defined by|defined in|governed by|governed in|provided by|provided in|determined by|determined in|owned by|comes from|responsibility of|is governed by|is defined by)\b.*\b03 development rules md\b|\b(standing development behavior|implementation constraints|development rules)\b.*\b(defined by|defined in|governed by|governed in|provided by|provided in|determined by|determined in|owned by|comes from|responsibility of|is governed by|is defined by)\b.*\b04 testing and acceptance md\b|\b(ai execution protocol|agent execution|agents?)\b.*\b(defined by|defined in|governed by|governed in|provided by|provided in|determined by|determined in|owned by|comes from|responsibility of|is governed by|is defined by)\b.*\bcontributing md\b|\b(human contributor|contributor entry|commit expectations)\b.*\b(defined by|defined in|governed by|governed in|provided by|provided in|determined by|determined in|owned by|comes from|responsibility of|is governed by|is defined by)\b.*\bagents md\b/i, message);
}

function assertBacktickedPathsExist(value, message) {
  for (const backtickMatch of value.matchAll(/`([^`]+)`/g)) {
    const content = backtickMatch[1].trim().replace(/[.,;:!?]+$/u, "");
    if (/^(docs|tests|test|src|scripts)[\\/]/i.test(content)) {
      assert.ok(existsSync(join(repoRoot, content)), message);
    }
  }
}

function assertReferencedPathsExist(value, message) {
  assertBacktickedPathsExist(value, message);
  for (const pathMatch of value.matchAll(/\b(?:docs|tests|test|src|scripts)[\\/][A-Za-z0-9._()[\]\-\\/]+/g)) {
    const candidatePath = pathMatch[0].replace(/[.,;:!?]+$/u, "");
    assert.ok(existsSync(join(repoRoot, candidatePath)), message);
  }
  for (const pathMatch of value.matchAll(/(?<![\\/\w.-])(?:AGENTS|CONTRIBUTING|README|[A-Za-z0-9][A-Za-z0-9._-]+)\.md\b/g)) {
    const candidatePath = pathMatch[0].replace(/[.,;:!?]+$/u, "");
    assert.ok(existsSync(join(repoRoot, candidatePath)), message);
  }
}

function referencedPathValues(value) {
  const paths = [];
  for (const backtickMatch of value.matchAll(/`([^`]+)`/g)) {
    paths.push(backtickMatch[1].trim().replace(/[.,;:!?]+$/u, ""));
  }
  for (const pathMatch of value.matchAll(/\b(?:docs|tests|test|src|scripts)[\\/][A-Za-z0-9._()[\]\-\\/]+/g)) {
    paths.push(pathMatch[0].replace(/[.,;:!?]+$/u, ""));
  }
  for (const pathMatch of value.matchAll(/(?<![\\/\w.-])(?:AGENTS|CONTRIBUTING|README|[A-Za-z0-9][A-Za-z0-9._-]+)\.md\b/g)) {
    paths.push(pathMatch[0].replace(/[.,;:!?]+$/u, ""));
  }
  return [...new Set(paths)];
}

function assertConcreteEvidenceText(value, message) {
  const normalizedValue = normalizedEvidenceText(value);
  assert.doesNotMatch(normalizedValue, /^(source only|mock only|fixture only|dom only|manual inspection|real product path|unverified) validation( evidence| recorded| was recorded| mapped| was mapped| completed| passed| checked| confirmed| reviewed| inspected| output| fixture| fixtures| test| tests)?$/i, message);
  assert.doesNotMatch(normalizedValue, /^(source only|mock only|fixture only|dom only|manual inspection|real product path|unverified) validation (checked|confirmed|reviewed|inspected|mapped|recorded|output|fixture|fixtures|test|tests)( governance)?( output| evidence| notes| details| coverage)?$/i, message);
  assert.doesNotMatch(normalizedValue, /^(source only|mock only|fixture only|dom only|manual inspection|real product path|unverified) validation (foo|bar|baz|details|notes|evidence)$/i, message);
  assert.doesNotMatch(normalizedValue, /^(source only|mock only|fixture only|dom only|manual inspection|real product path|unverified) validation (reviewed|checked|confirmed|inspected|mapped|recorded|output|tests?) (by )?(reviewer|agent|validator|user|item|nonsense)$/i, message);
  assert.doesNotMatch(normalizedValue, /^(source only|mock only|fixture only|dom only|manual inspection|real product path|unverified) validation (passed|completed|checked|confirmed|reviewed|inspected)( with)? (output|evidence|details|notes)( reviewed| checked| confirmed)?$/i, message);
  assert.doesNotMatch(normalizedValue, /\b(inspected|reviewed|checked|confirmed)\s+(docs|doc|tests|test|src|scripts)\b$/i, message);
  assert.ok(hasConcreteBacktick(value) || /\b(node|npm|git)\s+|\b(inspect(?:ed|ion)?|reviewed|checked|confirmed|completed|passed|output|mapped|recorded|records?|fixtures?|tests?)\b/i.test(value), message);
}

function assertConcreteRoleEvidence(roleLine, role, message) {
  const evidence = roleLine.replace(new RegExp(`^\\s*-\\s*${role}:\\s*`, "i"), "");
  const normalizedEvidence = normalizedEvidenceText(evidence);
  assert.deepEqual(hollowBackticks(evidence), [], message);
  assert.doesNotMatch(normalizedEvidence.replace(/\bfixture only\b/gi, ""), /\bfixture\b/i, message);
  assertNoPolicyOwnerClaim(evidence, message);
  assert.doesNotMatch(normalizedEvidence, /^(goal|scope|acceptance|planned|planned work|classification|changed file|changed files|implemented|review|reviewed validation|reconciled|reconciled evidence|reconciled planner evidence|source only mp \d{3} a\d+|goal scope acceptance classification planned validation( record complete| details exist| details recorded| for the task| with reviewed output)?|planned goal scope acceptance classification product path|planned goal scope acceptance classification planned validation for the task|implemented changed file test fixture rule( record complete| scope change| details exist| details recorded| for the task| with reviewed output)?|changed file test fixture rule( record complete| details exist| details recorded)?|source only validation type( mapped)? mp \d{3} a\d+( record complete| records complete| details exist| details recorded| for the task| with reviewed output)?|review boundary scope risk coverage validation( record complete| acceptance| details exist| details recorded| for the task| with reviewed output)?|reviewed boundary scope risk coverage validation( record complete| details exist| details recorded)?|reconciled planner implementer validator reviewer (evidence( record complete| details exist| details recorded| for the task| with reviewed output)?|done gate evidence))$/i, message);
  assert.doesNotMatch(normalizedEvidence, /^(goal scope acceptance classification planned validation|implemented changed file test fixture rule|source only validation type mapped mp \d{3} a\d+|review boundary scope risk coverage validation|reviewed boundary scope risk coverage validation|reconciled planner implementer validator reviewer evidence) mp \d{3} i\d+$/i, message);
  assert.doesNotMatch(normalizedEvidence, /^(goal scope acceptance classification planned validation|implemented changed file test fixture rule|source only validation type mapped mp \d{3} a\d+|review boundary scope risk coverage validation|reviewed boundary scope risk coverage validation|reconciled planner implementer validator reviewer evidence) (foo|bar|baz|details|notes|evidence)$/i, message);
  assert.doesNotMatch(normalizedEvidence, /^(planned )?goal scope acceptance classification planned validation fixture item|implemented changed file test fixture rule item|source only validation type mapped mp \d{3} a\d+ fixture item|review boundary scope risk coverage validation fixture item|reconciled planner implementer validator reviewer evidence fixture item$/i, message);
  assert.doesNotMatch(normalizedEvidence, /\b(separate|independent|another|additional|distinct|second|different|third party|third-party|assistant)\s+(?:\w+\s+)*(reviewer|validator|planner|implementer|closer|agent)\b|\b(reviewer|validator|planner|implementer|closer)\s+bot\b|\bexternal\s+(consultant|reviewer|validator|agent)\b/i, message);
  for (const pathMatch of evidence.matchAll(/\b(?:docs|tests|src|scripts)[\\/][A-Za-z0-9._()[\]\-\\/]+/g)) {
    const candidatePath = pathMatch[0].replace(/[.,;:!?]+$/u, "");
    assert.ok(existsSync(join(repoRoot, candidatePath)), message);
  }
  assert.ok(/MP-\d{3}\/[A-Z]+\d+|\b(node|npm|git)\s+|Planner, Implementer, Validator, and Reviewer evidence/i.test(evidence) || hasConcreteBacktick(evidence), message);
  assert.ok(normalizedEvidence.split(/\s+/).filter(Boolean).length >= 5, message);
}

function gitCommitExists(hash) {
  try {
    execFileSync("git", ["cat-file", "-e", `${hash}^{commit}`], { cwd: repoRoot, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function assertStructuredDoneCloseout(task) {
  assert.equal(sectionBody(task.body, "Status"), "Done", `${task.id} fixture must be Done before closeout validation`);
  assertTemplateSectionOrder(task);
  for (const section of taskSectionTitles) {
    assert.ok(sectionBody(task.body, section), `${task.id} must include ${section}`);
  }

  const acceptanceIds = acceptanceIdsForTask(task);
  const rawAcceptanceIds = rawAcceptanceIdsForTask(task);
  assert.ok(acceptanceIds.length > 0, `${task.id} must define acceptance IDs`);
  assert.ok(rawAcceptanceIds.length > 0, `${task.id} must define acceptance IDs`);

  const acceptance = sectionBody(task.body, "Acceptance");
  const primaryModule = sectionBody(task.body, "Primary Module");
  const affectedModules = sectionBody(task.body, "Affected Modules");
  const validationMatrix = sectionBody(task.body, "Validation Matrix");
  const validation = sectionBody(task.body, "Validation");
  const roleGates = sectionBody(task.body, "Role Gates");
  const residualRisks = sectionBody(task.body, "Residual Risks");
  const unverifiedItems = sectionBody(task.body, "Unverified Items");
  const followUpTasks = sectionBody(task.body, "Follow-up Tasks");
  const relatedCommits = sectionBody(task.body, "Related Commits");
  const relatedArchitectureDocs = sectionBody(task.body, "Related Architecture Docs");

  assert.ok(acceptance, `${task.id} must include acceptance records`);
  assert.ok(primaryModule, `${task.id} must include a primary module`);
  assert.ok(affectedModules, `${task.id} must include affected modules`);
  assert.ok(validationMatrix, `${task.id} must include a validation matrix`);
  assert.ok(validation, `${task.id} must include validation evidence`);
  assert.ok(roleGates, `${task.id} must include role gate evidence`);
  assert.ok(residualRisks, `${task.id} must include residual risk records`);
  assert.ok(unverifiedItems, `${task.id} must include unverified item records`);
  assert.ok(followUpTasks, `${task.id} must include follow-up task records`);
  assert.ok(relatedCommits, `${task.id} must include related commits`);
  assert.ok(relatedArchitectureDocs, `${task.id} must include related architecture docs`);

  assert.deepEqual(new Set(rawAcceptanceIds).size, rawAcceptanceIds.length, `${task.id} must not duplicate acceptance IDs`);
  assert.deepEqual(rawAcceptanceIds, acceptanceIds, `${task.id} acceptance IDs must include substantive acceptance text`);
  assert.deepEqual(sectionContinuationLines(acceptance), [], `${task.id} acceptance must not use continuation lines`);
  for (const acceptanceLine of bulletLines(acceptance)) {
    assert.match(acceptanceLine, new RegExp(`^-\\s*${escapeRegExp(task.id)}/A\\d+:`), `${task.id} Acceptance bullets must use declared acceptance IDs`);
    const acceptanceText = acceptanceLine.replace(new RegExp(`^-\\s*${escapeRegExp(task.id)}/A\\d+:\\s*`), "");
    const normalizedAcceptanceText = normalizedEvidenceText(acceptanceText);
    const acceptanceWords = normalizedAcceptanceText.split(/\s+/).filter(Boolean);
    assert.doesNotMatch(normalizedAcceptanceText, /^(done|done done done|tested|works|implemented|complete|completed|all good|fixed|passed|everything is completed successfully|all acceptance criteria (are )?(demonstrably )?satisfied|all acceptance criteria passed|all criteria are covered|all requirements are satisfied|requirements are satisfied|all requirements satisfied|requirements satisfied|all requirements are met|requirements are met|all requirements met)$/i, `${task.id} acceptance text must not be a completion placeholder`);
    assertNoPolicyOwnerClaim(acceptanceText, `${task.id} acceptance text must not define behavior policy from a ledger or README`);
    assert.ok(new Set(acceptanceWords).size >= 3, `${task.id} acceptance text must be substantive`);
  }

  const residualRiskLines = bulletLines(residualRisks);
  assert.deepEqual(sectionContinuationLines(residualRisks), [], `${task.id} residual risks must not use continuation lines`);
  assert.ok(residualRiskLines.length > 0, `${task.id} must include residual risk bullets`);
  if (residualRiskLines.length === 1 && /^-\s*none$/i.test(residualRiskLines[0])) {
    // Explicitly verified as no residual risks.
  } else {
    for (const residualRiskLine of residualRiskLines) {
      assert.doesNotMatch(residualRiskLine, /\b(pending|todo|tbd|unknown|none yet)\b/i, `${task.id} residual risks must be concrete or be '- none'`);
      assert.doesNotMatch(residualRiskLine, /\b(deferred|defer)\s+validation\b/i, `${task.id} residual risks must not defer acceptance validation`);
      assert.doesNotMatch(residualRiskLine, /\b(unverified|source-only validation cannot prove|cannot prove launch|cannot prove product|cannot prove runtime)\b/i, `${task.id} residual risks must not hide unverified acceptance`);
      assert.doesNotMatch(residualRiskLine, /\b(product runtime proof|proof remains missing|executable unavailable|product executable is unavailable)\b/i, `${task.id} residual risks must not hide unverified acceptance`);
      assert.doesNotMatch(residualRiskLine, /\b(product executable|formal entry point|product runtime|browser observation|user workflow)\b.*\b((was not|not)\s+(exercised|observed|covered|validated|visited|tested|reached)|never opened|was skipped|skipped|did not run|only inferred|remained outside|remains absent|lacks exercised coverage|still lacks exercised coverage)\b|\bnot\s+(exercised|observed|covered|validated|visited|tested|reached)\b.*\b(product executable|formal entry point|product runtime|browser observation|user workflow)\b|\b(product executable|browser observation|formal entry point)\b.*\b(absent|outside this validation|lacks exercised coverage)\b/i, `${task.id} residual risks must not contradict claimed real product-path validation`);
      assertNoPolicyOwnerClaim(residualRiskLine, `${task.id} residual risks must not define behavior policy from a ledger or README`);
      assert.doesNotMatch(normalizedEvidenceText(residualRiskLine.replace(/^-\s*/, "")), /^(risk|residual risk|deferred|reason|because|missing|unavailable|because source only|because manual|because tests|because manual source only limitation remains|because manual source only limitation remains for later validation)$/i, `${task.id} residual risks must not use bare placeholders`);
      assert.match(residualRiskLine, /\bbecause\b|\brisk\b|\bmissing\b|\bunavailable\b|\bdepends\b|\bremains\b|\blimit\b|\blimitation\b|\bmanual\b|\bsource-only\b/i, `${task.id} residual risks must name concrete remaining risk or be '- none'`);
      assert.ok(normalizedEvidenceText(residualRiskLine).split(/\s+/).filter(Boolean).length >= 6, `${task.id} residual risks must be concrete or be '- none'`);
    }
  }

  const validationContinuationLines = validation.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("- "));
  assert.deepEqual(validationContinuationLines, [], `${task.id} validation evidence must not use continuation lines`);
  const matrixContinuationLines = validationMatrix.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("- "));
  assert.deepEqual(matrixContinuationLines, [], `${task.id} validation matrix must not use continuation lines`);

  const acceptedIdSet = new Set(acceptanceIds);
  const allUndeclaredAcceptanceIds = [...new Set([...task.body.matchAll(/MP-\d{3}\/A\d+/g)].map((match) => match[0]).filter((id) => !acceptedIdSet.has(id)))];
  const extraMatrixIds = [...new Set(bulletLines(validationMatrix).flatMap((line) => [...line.matchAll(/MP-\d{3}\/A\d+/g)].map((match) => match[0])).filter((id) => !acceptedIdSet.has(id)))];
  const extraValidationIds = [...new Set(bulletLines(validation).flatMap((line) => [...line.matchAll(/MP-\d{3}\/A\d+/g)].map((match) => match[0])).filter((id) => !acceptedIdSet.has(id)))];
  const extraRoleGateIds = [...new Set(bulletLines(roleGates).flatMap((line) => [...line.matchAll(/MP-\d{3}\/A\d+/g)].map((match) => match[0])).filter((id) => !acceptedIdSet.has(id)))];
  const malformedMatrixIdLines = bulletLines(validationMatrix).filter((line) => new RegExp(`${escapeRegExp(task.id)}/A\\d+`).test(line) && !new RegExp(`^-\\s*${escapeRegExp(task.id)}/A\\d+:`).test(line));
  const malformedValidationIdLines = bulletLines(validation).filter((line) => new RegExp(`${escapeRegExp(task.id)}/A\\d+`).test(line) && !new RegExp(`^-\\s*${escapeRegExp(task.id)}/A\\d+:`).test(line));
  const unmappedMatrixBullets = bulletLines(validationMatrix).filter((line) => !new RegExp(`^-\\s*${escapeRegExp(task.id)}/A\\d+:`).test(line));
  const unmappedValidationBullets = bulletLines(validation).filter((line) => !new RegExp(`^-\\s*${escapeRegExp(task.id)}/A\\d+:`).test(line));
  assert.deepEqual(allUndeclaredAcceptanceIds, [], `${task.id} task record must not include undeclared acceptance IDs`);
  assert.deepEqual(extraMatrixIds, [], `${task.id} validation matrix must not include undeclared acceptance IDs`);
  assert.deepEqual(extraValidationIds, [], `${task.id} validation evidence must not include undeclared acceptance IDs`);
  assert.deepEqual(extraRoleGateIds, [], `${task.id} role gates must not include undeclared acceptance IDs`);
  assert.deepEqual(malformedMatrixIdLines, [], `${task.id} validation matrix acceptance bullets must use '- ${task.id}/A0:' format`);
  assert.deepEqual(malformedValidationIdLines, [], `${task.id} validation evidence acceptance bullets must use '- ${task.id}/A0:' format`);
  assert.deepEqual(unmappedMatrixBullets, [], `${task.id} validation matrix must not include unmapped bullets`);
  assert.deepEqual(unmappedValidationBullets, [], `${task.id} validation evidence must not include unmapped bullets`);

  const unverifiedLines = bulletLines(unverifiedItems);
  assert.deepEqual(sectionContinuationLines(unverifiedItems), [], `${task.id} unverified items must not use continuation lines`);
  assert.ok(unverifiedLines.length > 0, `${task.id} must include unverified item bullets`);
  assert.deepEqual(unverifiedLines, ["- none"], `${task.id} Done tasks must not include unverified items`);

  const followUpLines = bulletLines(followUpTasks);
  assert.deepEqual(sectionContinuationLines(followUpTasks), [], `${task.id} follow-up tasks must not use continuation lines`);
  assert.ok(followUpLines.length > 0, `${task.id} must include follow-up task bullets`);
  for (const followUpLine of followUpLines) {
    assertNoPolicyOwnerClaim(followUpLine, `${task.id} follow-up tasks must not define behavior policy from a ledger, README, or wrong owner doc`);
  }
  const deferredAcceptanceFollowUps = followUpLines.filter((line) => !/^-\s*none$/i.test(line) && /\b(validate|validation|verify|test|check|prove|proof|run|smoke|coverage|integration suite|end-to-end|acceptance|unverified|blocked|failed|later|defer(?:red)?|pending|todo|exercise|subsequent|future|next task|another task|before release|release|after packaging|real product-path|product path|formal desktop ui|desktop ui click|click path|browser window close|window close|user workflow|product workflow|runtime status|packaged chromium)\b|MP-\d{3}\/A\d+/i.test(line));
  assert.deepEqual(deferredAcceptanceFollowUps, [], `${task.id} Done follow-up tasks must not defer acceptance validation`);

  for (const acceptanceId of acceptanceIds) {
    const matrixLine = lineForAcceptance(validationMatrix, acceptanceId);
    const matrixLines = linesForAcceptance(validationMatrix, acceptanceId);
    const validationLines = linesForAcceptance(validation, acceptanceId);
    const validationLine = lineForAcceptance(validation, acceptanceId);

    assert.ok(matrixLine, `${task.id} must map ${acceptanceId} in the validation matrix`);
    assert.equal(matrixLines.length, 1, `${task.id} must map ${acceptanceId} exactly once in the validation matrix`);
    assert.equal(validationLines.length, 1, `${task.id} must map ${acceptanceId} exactly once to validation evidence`);
    const acceptanceLine = acceptanceLineForId(acceptance, acceptanceId);
    const matrixFields = [
      "expected path",
      "negative and invalid inputs",
      "boundary cases",
      "unavailable dependencies",
      "state transitions",
      "rollback or cancellation",
      "error reporting",
      "observability",
      "real product-path effects",
      "module-specific requirements"
    ];
    const matrixContent = matrixLine.replace(new RegExp(`^\\s*-\\s*${escapeRegExp(acceptanceId)}:\\s*`), "");
    const acceptanceText = normalizedEvidenceText(acceptanceLine);
    const documentOwnership = /^Governance$/i.test(primaryModule) &&
      /\b(docs?|documentation|documented|backlog|ledger)\b/i.test(acceptanceText) &&
      /\b(stored|documented|defined|listed|located)\b/i.test(acceptanceText);
    let requiresRealProductPathValidation = /\b(real product path|launch(?:es|ing)?|start(?:s|ing)?|stop|runtime status|service path|local api|formal workflow|entrypoint|entry point|same user observable entry point|same user observable|end to end|profile start|running browser|browser process|persistence|diagnostics|api routing|packaged chromium|desktop ui|formal desktop ui|user window close|window close|user workflow|product workflow|click path)\b/i.test(acceptanceText) ||
      (!documentOwnership && /\b(browser bridge|browser carriers)\b/i.test(acceptanceText));
    assert.ok(matrixFieldsAreDelimited(matrixContent, matrixFields), `${task.id} ${acceptanceId} validation matrix must use semicolon-delimited fields in template order`);
    const parsedMatrixFields = matrixFieldValues(matrixContent, matrixFields);
    for (const field of matrixFields) {
      const fieldValue = parsedMatrixFields.get(field) ?? "";
      const normalizedFieldValue = normalizedEvidenceText(fieldValue);
      assertNoPolicyOwnerClaim(fieldValue, `${task.id} ${acceptanceId} validation matrix ${field} must not define behavior policy from a ledger or README`);
      assert.ok(fieldValue, `${task.id} ${acceptanceId} validation matrix must cover ${field} with concrete content`);
      assert.notEqual(normalizedFieldValue, normalizedEvidenceText(field), `${task.id} ${acceptanceId} validation matrix must not use the ${field} label as its own content`);
      assert.doesNotMatch(normalizedFieldValue, /^(covered|present|provided|included|yes|ok|none|n a|na|tbd|todo|pending|not applicable|not required|same as above|see validation)$/i, `${task.id} ${acceptanceId} validation matrix ${field} must not be placeholder content`);
      assert.doesNotMatch(normalizedFieldValue, /^(recorded|checked|confirmed|reviewed|mapped|completed|passed)$/i, `${task.id} ${acceptanceId} validation matrix ${field} must not be placeholder content`);
      assert.doesNotMatch(normalizedFieldValue, /^n a\b/i, `${task.id} ${acceptanceId} validation matrix ${field} must not be placeholder content`);
      assert.doesNotMatch(normalizedFieldValue, /^covered by\b/i, `${task.id} ${acceptanceId} validation matrix ${field} must name concrete evidence instead of a covered-by placeholder`);
      if (field === "real product-path effects") {
        assert.doesNotMatch(normalizedFieldValue, /\b(mock(?: only)?|fixture(?: only)?|source(?: only)?|dom(?: only)?|helper harness|helper|direct shortcut|direct api|lower level|shortcut)\b.*\b(cover|covered|covers|launch|behavior|workflow|product)\b/i, `${task.id} ${acceptanceId} validation matrix ${field} must not claim lower-level validation covers product behavior`);
        if (!/\b(no|none|not affected|not applicable|unaffected|not changed)\b/i.test(normalizedFieldValue)) {
          requiresRealProductPathValidation = true;
        }
      }
      assertNoLowerLevelRealProductPathClaim(fieldValue, `${task.id} ${acceptanceId} validation matrix ${field} must not claim lower-level validation proves real product-path behavior`);
    }

    for (const line of validationLines) {
      const contradiction = `${task.id} ${acceptanceId} must not have contradictory failed, blocked, or unverified validation evidence`;
      assert.doesNotMatch(line, new RegExp(`^\\s*-\\s*${escapeRegExp(acceptanceId)}:\\s*(Failed|Blocked|Unverified)\\b`, "i"), contradiction);
      assert.doesNotMatch(line, /\b(?:acceptance|validation|evidence|criterion|requirement)\s+(?:(?:is|was|remains?)\s+)?(?:failed|blocked|unverified)\b|\b(?:failed|blocked|unverified)\s+(?:acceptance|validation|evidence)\b/i, contradiction);
    }

    assert.match(validationLine, new RegExp(`^\\s*-\\s*${escapeRegExp(acceptanceId)}:\\s*Passed\\.`), `${task.id} must map ${acceptanceId} to passed validation evidence on its own line`);
    if (requiresRealProductPathValidation) {
      assert.match(validationLine, /\breal product-path\b/i, `${task.id} ${acceptanceId} real product-path acceptance must use real product-path validation evidence`);
      assert.doesNotMatch(validationLine, /`?(node --test|npm test|git (status|diff|grep|show|log|rev-parse|cat-file)|rg|grep)\b[^`]*`?|tests[\\/]|docs[\\/]|backlog-closeout\.test\.mjs/i, `${task.id} ${acceptanceId} real product-path validation evidence must not be a source-only governance test command`);
      assert.doesNotMatch(validationLine, /\b(System Chrome|third-party Chromium|Playwright bundled|Puppeteer bundled|downloaded browser)\b/i, `${task.id} ${acceptanceId} real product-path validation evidence must use the MaskPilot product runtime`);
      assert.doesNotMatch(normalizedEvidenceText(validationLine), /\breal product path validation inspected runtime output\b/i, `${task.id} ${acceptanceId} real product-path validation evidence must identify concrete product evidence`);
      assert.doesNotMatch(normalizedEvidenceText(validationLine), /\breal product path validation (used|ran) (npm run )?desktop electron (and|with)?\b.*\b(output reviewed|reviewed output)\b/i, `${task.id} ${acceptanceId} real product-path validation evidence must identify concrete product evidence`);
      assert.doesNotMatch(normalizedEvidenceText(validationLine), /\breal product path validation\b.*\b(product executable|runtime adapter|desktop electron|profile core|local api)\b.*\b(output reviewed|reviewed output|browser observation recorded|recorded)\b/i, `${task.id} ${acceptanceId} real product-path validation evidence must identify concrete product evidence`);
      assert.match(validationLine, /\b(packaged|product executable|Local API|Profile Core|Runtime Adapter|MaskPilot Chromium|product runtime)\b/i, `${task.id} ${acceptanceId} real product-path validation evidence must identify concrete product route or runtime evidence`);
      const apiPath = parsedMatrixFields.get("real product-path effects") ?? "";
      const apiOnlyCriterion = /\bAPI[- ]only\b/i.test(apiPath) && /\bLocal API\b/i.test(apiPath) &&
        !/\b(browser|chromium|desktop|window|click|keyboard|launch|start|stop|user action|user workflow|formal workflow|runtime adapter|browser bridge|browser carriers)\b/i.test(
          `${acceptanceText} ${parsedMatrixFields.get("expected path")} ${apiPath}`);
      const concreteApiResponse = apiOnlyCriterion && /\bAPI response field\s+`?[A-Za-z_][\w.\[\]-]*`?\s*=\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null)(?=\s|[,.;)]|$)/i.test(validationLine);
      if (!concreteApiResponse) {
        assert.match(validationLine, /\b(browser observation artifact|user click result|window close result|runtime[- ]status transition|launch evidence|real ready marker value|sidecar metadata field|UI artifact load result|stderr (line|excerpt)|early-exit (code|handling path))\b/i, `${task.id} ${acceptanceId} real product-path validation evidence must identify concrete product observation evidence`);
      }
      assert.doesNotMatch(normalizedEvidenceText(validationLine), /\bruntime[- ]status transition (passed|completed|succeeded|recorded|confirmed|checked|reviewed|validated|observed|finalized)\b/i, `${task.id} ${acceptanceId} real product-path validation evidence must identify the actual runtime status transition or artifact`);
      if (/\bruntime[- ]status transition\b/i.test(validationLine)) {
        assert.match(validationLine, /\bruntime[- ]status transition\b.*\bfrom\b\s+\S+.*\bto\b\s+\S+|\bruntime[- ]status transition\b.*\S+\s*->\s*\S+|\b(browser observation artifact|UI artifact load result|sidecar metadata field|real ready marker value)\b/i, `${task.id} ${acceptanceId} real product-path runtime status transition evidence must name actual states or artifact`);
      }
    }
    const normalizedValidationLine = normalizedEvidenceText(validationLine);
    assertNoPolicyOwnerClaim(validationLine, `${task.id} ${acceptanceId} validation evidence must not define behavior policy from a ledger or README`);
    assertReferencedPathsExist(validationLine, `${task.id} ${acceptanceId} validation evidence paths must exist`);
    assert.doesNotMatch(normalizedValidationLine, /\b(tested|done|works|implemented|all good|test passed)\b/i, `${task.id} ${acceptanceId} validation evidence must not be a free-form completion note`);
    assert.doesNotMatch(normalizedValidationLine, /\b(not run|not executed|not validated|not performed|no evidence|no supporting evidence|skipped|omitted)\b/i, `${task.id} ${acceptanceId} validation evidence must not contradict execution`);
    assertNoLowerLevelRealProductPathClaim(validationLine, `${task.id} ${acceptanceId} lower-level validation must not claim to prove real product-path behavior`);
    assert.match(validationLine, /\b(source-only|real product-path|mock-only|fixture-only|DOM-only|manual inspection|unverified)\b|`[^`]+`|\b(node|npm|git)\s+/i, `${task.id} ${acceptanceId} validation evidence must name validation type, command, or inspection path`);
    assertConcreteEvidenceText(validationLine.replace(new RegExp(`^\\s*-\\s*${escapeRegExp(acceptanceId)}:\\s*Passed\\.\\s*`), ""), `${task.id} ${acceptanceId} validation evidence must include concrete command, inspection path, output, or evidence detail`);
  }

  for (const role of ["Planner", "Implementer", "Validator", "Reviewer", "Closer"]) {
    assert.match(roleGates, new RegExp(`- ${role}:[^\\S\\r\\n]+\\S`, "u"), `${task.id} must record ${role} evidence`);
    const roleContinuationLines = sectionContinuationLines(roleGates);
    assert.deepEqual(roleContinuationLines, [], `${task.id} role gates must not use continuation lines`);
    const roleLines = roleGates.split(/\r?\n/).filter((line) => new RegExp(`^\\s*-\\s*${role}:`, "i").test(line));
    const malformedRoleLines = roleGates.split(/\r?\n/).filter((line) => new RegExp(`^\\s*-\\s*${role}\\s+:`, "i").test(line) && !new RegExp(`^\\s*-\\s*${role}:`).test(line));
    assert.deepEqual(malformedRoleLines, [], `${task.id} ${role} evidence bullets must use '- ${role}:' format`);
    assert.equal(roleLines.length, 1, `${task.id} must record ${role} evidence exactly once`);
    const roleLine = roleLines[0] ?? "";
    assert.doesNotMatch(roleLine, /\b(pending|todo|none|tbd|n\/a)\b/i, `${task.id} ${role} evidence must not be a placeholder`);
    assertConcreteRoleEvidence(roleLine, role, `${task.id} ${role} evidence must be substantive`);
  }
  const invalidRoleGateBullets = bulletLines(roleGates).filter((line) => /^-\s*(Planner|Implementer|Validator|Reviewer|Closer)\b/i.test(line) && !/^-\s*(Planner|Implementer|Validator|Reviewer|Closer):/i.test(line));
  assert.deepEqual(invalidRoleGateBullets, [], `${task.id} role gate bullets must use '- Role:' format`);

  assert.match(roleGates, /- Planner:.*(goal|scope|acceptance|classification|planned validation|product path)/i, `${task.id} Planner evidence must describe planning work`);
  assert.match(roleGates, /- Implementer:.*(implemented|changed|updated|added|removed|tightened|split|aligned|recorded).*(file|doc|test|template|rule|fixture|scope|change)/i, `${task.id} Implementer evidence must describe implementation work`);
  assert.match(roleGates, /- Validator:.*(validation type|source-only|real product-path|mock-only|fixture-only|DOM-only|manual inspection|unverified).*MP-\d{3}\/A\d+/i, `${task.id} Validator evidence must name validation type and acceptance mapping`);
  assert.match(roleGates, /- Reviewer:.*review.*(boundary|scope|risk|coverage|validation|acceptance|diff|tests)/i, `${task.id} Reviewer evidence must describe substantive review work`);
  assert.match(roleGates, /- Closer:.*(reconciled|closeout|Done gate).*(Planner|Implementer|Validator|Reviewer|evidence|Done gate)/i, `${task.id} Closer evidence must describe reconciliation evidence`);

  const moduleSpecificModules = [
    { name: "Automation API", checklist: /\b(route coverage|schema validation|error codes|audit behavior|permission|bounds behavior)\b/i },
    { name: "Profile Core", checklist: /\b(lifecycle state transitions|valid next actions|resource binding|profile data|launch-intent boundaries)\b/i },
    { name: "Fingerprint Core", checklist: /\b(schema|defaults|invalid fields|coherence rules|migration impact|Browser Bridge mapping|browser-observable diagnostics)\b/i },
    { name: "Browser Bridge", checklist: /\b(ExecutionPlan|carrier selection|owned input mapping|unavailable carrier|failure handling)\b/i },
    { name: "Browser Carriers", checklist: /\b(carrier application evidence|diagnostic-only status|diagnostics evidence|runtime-level|Chromium-source-level|reopen conditions)\b/i },
    { name: "Runtime Adapter", checklist: /\b(launch arguments|profile directory|process state|shutdown behavior|product executable path handling)\b/i },
    { name: "Browser Storage", checklist: /^(?=.*\bimport\b)(?=.*\bexport\b)(?=.*\bclear\b)(?=.*\bpersistence\b)(?=.*\bisolation\b)(?=.*\binvalid input handling\b)(?=.*\bunavailable dependency feedback\b)(?=.*\b(sensitive|sensitive-value|redaction|redacted)\b).+$/i },
    { name: "Proxy Core", checklist: /\b(proxy schema|check behavior|binding behavior|failure feedback|unavailable proxy handling|browser network exit evidence)\b/i },
    { name: "Runtime Settings", checklist: /\b(policy validation|argument filtering|default behavior|settings persistence|runtime integration limits)\b/i },
    { name: "Diagnostics Center", checklist: /\b(evidence section|audit event|launch log|observation probe|comparison result|report output)\b/i },
    { name: "Desktop UI", checklist: /\b(control inventory|click-level interaction matrix|input and focus matrix|component consistency|formal entry-point validation)\b/i },
    { name: "Persistence Infrastructure", checklist: /^(?=.*\b(read\/write|read write)\b)(?=.*\bmigration\b)(?=.*\bcorruption handling\b)(?=.*\b(concurrent or repeated writes|concurrent writes|repeated writes)\b)(?=.*\b(rollback|recovery)\b)(?=.*\bdata integrity\b).+$/i }
  ];
  for (const { name: moduleName, checklist } of moduleSpecificModules) {
    if (new RegExp(`\\b${escapeRegExp(moduleName)}\\b`, "i").test(`${primaryModule}\n${affectedModules}`)) {
      const moduleRequirementValues = bulletLines(validationMatrix)
        .map((line) => matrixFieldValues(line.replace(new RegExp(`^\\s*-\\s*${escapeRegExp(task.id)}\\/A\\d+:\\s*`), ""), [
          "expected path",
          "negative and invalid inputs",
          "boundary cases",
          "unavailable dependencies",
          "state transitions",
          "rollback or cancellation",
          "error reporting",
          "observability",
          "real product-path effects",
          "module-specific requirements"
        ]).get("module-specific requirements") ?? "")
        .join(" ");
      assert.match(moduleRequirementValues, new RegExp(`\\b${escapeRegExp(moduleName)}\\b`, "i"), `${task.id} ${moduleName} tasks must name ${moduleName} module-specific requirements`);
      assert.match(moduleRequirementValues, checklist, `${task.id} ${moduleName} tasks must include concrete ${moduleName} checklist requirements`);
      assert.doesNotMatch(relatedArchitectureDocs, /^-\s*none\s*$/im, `${task.id} ${moduleName} tasks must include related governance or architecture docs`);
      assert.match(relatedArchitectureDocs, /04-testing-and-acceptance\.md|03-development-rules\.md|02-module-boundaries\.md|01-architecture-overview\.md|chromium-bridge-architecture\.md|fingerprint-implementation-matrix\.md/i, `${task.id} ${moduleName} tasks must include related governance or architecture docs`);
      assert.doesNotMatch(relatedArchitectureDocs, /^-\s*(tests|test|src|scripts)[\\/]/im, `${task.id} ${moduleName} related architecture docs must not use test, source, or script files as architecture docs`);
    }
  }
  assert.match(relatedArchitectureDocs, /AGENTS\.md|CONTRIBUTING\.md|04-testing-and-acceptance\.md|03-development-rules\.md|02-module-boundaries\.md|01-architecture-overview\.md|00-project-charter\.md|chromium-bridge-architecture\.md|fingerprint-implementation-matrix\.md/i, `${task.id} related architecture docs must include a governance or architecture owner doc`);
  assert.deepEqual(referencedPathValues(relatedArchitectureDocs).filter((pathValue) => /^(tests|test|src|scripts)[\\/]/i.test(pathValue)), [], `${task.id} related architecture docs must not use test, source, or script files as architecture docs`);
  for (const relatedDocLine of bulletLines(relatedArchitectureDocs)) {
    const relatedPath = relatedDocLine.replace(/^-\s*/, "").replace(/`/g, "").trim().replace(/[.,;:!?]+$/u, "");
    if (/^(AGENTS\.md|CONTRIBUTING\.md|README\.md|docs[\\/])/.test(relatedPath)) {
      assert.ok(existsSync(join(repoRoot, relatedPath)), `${task.id} related architecture docs paths must exist`);
    }
  }

  const commitLines = bulletLines(relatedCommits);
  assert.ok(commitLines.length > 0, `${task.id} must include related commit bullets`);
  const continuationLines = relatedCommits.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("- "));
  assert.deepEqual(continuationLines, [], `${task.id} related commits must not use untyped continuation lines`);
  for (const commitLine of commitLines) {
    assertNoPolicyOwnerClaim(commitLine, `${task.id} related commits must not define behavior policy from a ledger, README, or wrong owner doc`);
    assert.doesNotMatch(commitLine, /\b(pending|none yet|later)\b/i, `${task.id} must not have placeholder related commits`);
    assert.doesNotMatch(commitLine, /\b(implementation|validation|governance|ledger-only|follow-up|closeout|cleanup)\s+commit\b/i, `${task.id} must not use generic commit placeholders`);
    assert.doesNotMatch(commitLine, /\b(implementation|validation|governance|ledger-only|follow-up|closeout)\s+(changes|update|work|entry|record)\b/i, `${task.id} must not use generic commit placeholders`);
    const hasBacktickedSubject = /`[^`]+`/.test(commitLine);
    const concreteHashes = [...commitLine.matchAll(/\b[a-f0-9]{7,40}\b/gi)].map((match) => match[0]);
    const hasConcreteHash = concreteHashes.some((hash) => gitCommitExists(hash));
    const unresolvedHashes = concreteHashes.filter((hash) => !gitCommitExists(hash));
    assert.deepEqual(unresolvedHashes, [], `${task.id} related commit hash tokens must resolve to Git commits`);
    assert.ok(hasBacktickedSubject || hasConcreteHash, `${task.id} must include a concrete commit hash or backticked subject`);
    const backtickedSubjects = [...commitLine.matchAll(/`([^`]+)`/g)].map((match) => normalizedEvidenceText(match[1]));
    for (const subject of backtickedSubjects) {
      assert.doesNotMatch(subject, /^(fix|feat|test|docs|chore|refactor|cleanup|update|change|changes|work|entry|record|closeout|fixture|mp \d{3})$/i, `${task.id} must not use generic backticked commit subjects`);
      assert.doesNotMatch(subject, /^(fix|update|change|clean up|cleanup|adjust|revise|edit|add|improve) (docs|documentation|tests|rules|governance|ledger|backlog|records|stuff|things|files)$/i, `${task.id} must not use vague two-word backticked commit subjects`);
      assert.doesNotMatch(subject, /^(test|docs|documentation|rules|governance|ledger|backlog|record|records|stuff|things|files) (stuff|things|work|changes|update|record|records|docs|tests)$/i, `${task.id} must not use vague two-word backticked commit subjects`);
      assert.doesNotMatch(subject, /^(fix|update|change|clean up|cleanup|adjust|revise|edit|add|improve|test) (governance|docs|documentation|tests|rules|ledger|backlog|records|stuff|things|files|closeout|acceptance) (docs|documentation|tests|rules|ledger|backlog|records|stuff|things|files|changes|updates|work|checks|coverage)$/i, `${task.id} must not use vague backticked commit subjects`);
      assert.doesNotMatch(subject, /^(feat|fix|docs|test|chore|refactor) (done|complete|completed|closeout|implement|implemented|task|tasks|work)( task| tasks| work)?$/i, `${task.id} must not use hollow conventional commit subjects`);
      assert.doesNotMatch(subject, /^(feat|fix|docs|test|chore|refactor) (update|change|adjust|revise|edit) mp \d{3}$/i, `${task.id} must not use hollow conventional commit subjects`);
      assert.ok(subject.split(/\s+/).filter(Boolean).length >= 2, `${task.id} backticked commit subjects must be concrete enough to identify the change`);
    }
    assert.match(commitLine, /\(type: (implementation|validation|governance|ledger-only|follow-up|closeout)\)/, `${task.id} must type every related commit`);
  }
}

function taskFixture(body) {
  return parseTasks(`## Current Tasks\n\n${body}`)[0];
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
  const taskIds = tasks.map((task) => task.id);

  assert.deepEqual(malformedHeadings, [], "all task headings must use MP-000 IDs");
  assert.ok(tasks.length > 0, "expected at least one backlog task");
  assert.equal(new Set(taskIds).size, taskIds.length, "task IDs must be unique");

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

function assertPlaceholderOnlyTemplate(markdown) {
  const starts = [...markdown.matchAll(/^## Task Template\r?$/gm)];
  const ends = [...markdown.matchAll(/^## Status Values\r?$/gm)];
  assert.equal(starts.length, 1, "ledger requires one Task Template boundary");
  assert.equal(ends.length, 1, "ledger requires one Status Values boundary");
  assert.ok(ends[0].index > starts[0].index, "template boundaries must be ordered");
  const template = markdown.slice(starts[0].index, ends[0].index);
  const ids = [...template.matchAll(/\bMP-\d{3}\b/gu)].map(match => match[0]);
  assert.ok(ids.length > 0, "template requires placeholder task identifiers");
  assert.ok(ids.every(id => id === "MP-000"), "real-task evidence must not appear in the fenced Task Template");
}

test("ledger template rejects misplaced real-task evidence without mutating actual task records", () => {
  assertPlaceholderOnlyTemplate(backlog);
  const fixture = backlog.replace("### MP-000 Task title", "### MP-000 Task title\n- MP-094/V1: misplaced evidence");
  assert.throws(() => assertPlaceholderOnlyTemplate(fixture), /real-task evidence/u);
  assert.throws(() => assertPlaceholderOnlyTemplate(backlog.replace("## Task Template", "## Missing Template")), /Task Template boundary/u);
  assert.throws(() => assertPlaceholderOnlyTemplate(backlog + "\n## Task Template\n"), /Task Template boundary/u);
  const development = readFileSync("docs/engineering/03-development-rules.md", "utf8");
  assert.match(development, /Scope ledger edits to the unique actual task heading/u);
  assert.match(development, /outside fenced examples/u);
});

test("backlog template exposes structured acceptance and typed commits", () => {
  const template = backlog.slice(backlog.indexOf("## Task Template"), backlog.indexOf("## Status Values"));
  const expectedMatrixTemplate = "- MP-000/A1: expected path: ...; negative and invalid inputs: ...; boundary cases: ...; unavailable dependencies: ...; state transitions: ...; rollback or cancellation: ...; error reporting: ...; observability: ...; real product-path effects: ...; module-specific requirements: ...";

  assert.match(template, /Validation Matrix:/u, "task template must include a validation matrix section");
  assert.ok(template.includes(expectedMatrixTemplate), "task template validation matrix row must match the enforced labeled field format");
  assert.match(template, /Role Gates:/u, "task template must include role gates");
  assert.match(template, /Planner:/u, "task template must include Planner evidence");
  assert.match(template, /Implementer:/u, "task template must include Implementer evidence");
  assert.match(template, /Validator:/u, "task template must include Validator evidence");
  assert.match(template, /Reviewer:/u, "task template must include Reviewer evidence");
  assert.match(template, /Closer:/u, "task template must include Closer evidence");
  assert.match(template, /Residual Risks:/u, "task template must include residual risks");
  assert.match(template, /Unverified Items:/u, "task template must include unverified items");
  assert.match(template, /type: implementation \| validation \| governance \| ledger-only \| follow-up \| closeout/u, "task template must require typed related commits");
});

test("structured Done closeout validation rejects malformed task fixtures", () => {
  const validTask = taskFixture(`### MP-900 Valid structured closeout fixture

Status: Done

Primary Module: Governance

Affected Modules:

- Governance

Source:

- Fixture.

Goal:

Validate the structured closeout checker.

Acceptance:

- MP-900/A1: Fixture acceptance is mapped to evidence.

Validation Matrix:

- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.

Discoveries:

- MP-900/D1: Fixture discovery.

Iterations:

- MP-900/I1: Fixture iteration.

Role Gates:

- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.
- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.
- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.
- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.
- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.

Risks:

- MP-900/R1: Fixture risk.

Residual Risks:

- none

Validation:

- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- docs/engineering/04-testing-and-acceptance.md

Related Commits:

- \`test: structured closeout fixture\` (type: validation)
`);

  assert.doesNotThrow(() => assertStructuredDoneCloseout(validTask), "valid structured fixture should pass");
  const expectedNegativeOutcome = taskFixture(validTask.body.replace(
    "Source-only fixture validation mapped to acceptance evidence.",
    "Fixture-only governance validation records the expected runtime status failed and the Unverified Items metadata field."
  ));
  assert.doesNotThrow(() => assertStructuredDoneCloseout(expectedNegativeOutcome), "observed negative outcomes and metadata names are not acceptance dispositions");
  for (const contradiction of ["Acceptance remains unverified.", "Validation failed.", "Evidence is blocked."]) {
    const unsupportedAcceptance = taskFixture(validTask.body.replace(
      "Source-only fixture validation mapped to acceptance evidence.", `Source-only validation records the example. ${contradiction}`
    ));
    assert.throws(() => assertStructuredDoneCloseout(unsupportedAcceptance), /contradictory failed, blocked, or unverified validation evidence/u);
  }

  const documentOwnershipTask = taskFixture(validTask.body.replace(
    "Fixture acceptance is mapped to evidence.",
    "Browser Bridge and Browser Carriers design is documented in its engineering owner rather than stored in the backlog."
  ));
  assert.doesNotThrow(() => assertStructuredDoneCloseout(documentOwnershipTask), "document ownership references are source-only governance acceptance");
  const documentTaskWithRuntimeEffects = taskFixture(documentOwnershipTask.body.replace(
    "real product-path effects: not applicable for governance fixture",
    "real product-path effects: native configuration is observed through the running browser"
  ));
  assert.throws(() => assertStructuredDoneCloseout(documentTaskWithRuntimeEffects), /real product-path acceptance must use real product-path validation evidence/u,
    "declared runtime effects still require actual product evidence");
  for (const behavior of [
    "Browser Bridge launches the configured browser through the real product path.",
    "Desktop UI click path starts the bound Profile.",
    "Local API preserves newly written resources after restart."
  ]) {
    const runtimeTask = taskFixture(documentOwnershipTask.body.replace(
      "Browser Bridge and Browser Carriers design is documented in its engineering owner rather than stored in the backlog.", behavior
    ));
    assert.throws(() => assertStructuredDoneCloseout(runtimeTask), /real product-path acceptance must use real product-path validation evidence/u,
      "a Governance label and a no-effect matrix cannot replace runtime evidence");
  }

  const concreteFixtureValidation = taskFixture(validTask.body.replace(
    "- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.",
    "- Validator: fixture-only validation for MP-900/A1 executed node --test tests/backlog-closeout.test.mjs with malformed acceptance records rejected and the valid structured record accepted."
  ));
  assert.doesNotThrow(() => assertStructuredDoneCloseout(concreteFixtureValidation), "approved fixture-only labels must preserve concrete role evidence");

  const firstMatrixRow = validTask.body.match(/^- MP-900\/A1: expected path: .+$/m)[0];
  const persistenceMatrixRow = firstMatrixRow.replace("Governance structured closeout checks.", "Persistence Infrastructure read/write migration corruption handling concurrent writes rollback data integrity.");
  const multiplePersistenceRows = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Persistence Infrastructure")
    .replace("- Governance\n", "- Persistence Infrastructure\n")
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Fixture acceptance is mapped to evidence.\n- MP-900/A2: Additional parsing acceptance is mapped to evidence.")
    .replace(firstMatrixRow, `${persistenceMatrixRow}\n${persistenceMatrixRow.replace("MP-900/A1:", "MP-900/A2:")}`)
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n- MP-900/A2: Passed. Source-only fixture validation mapped to acceptance evidence."));
  assert.doesNotThrow(() => assertStructuredDoneCloseout(multiplePersistenceRows), "module checklists must aggregate across multiple acceptance rows");

  const freeFormValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- tested and done"));
  assert.throws(() => assertStructuredDoneCloseout(freeFormValidation), /validation evidence must not include unmapped bullets|must map MP-900\/A1 exactly once to validation evidence|must map MP-900\/A1 to passed validation evidence|free-form note/u);

  const mappedFreeFormValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. tested and done"));
  assert.throws(() => assertStructuredDoneCloseout(mappedFreeFormValidation), /free-form completion note/u);

  const failedThenPassedValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Failed. Source-only fixture validation failed.\n- MP-900/A2: Passed. Unrelated later evidence."));
  assert.throws(() => assertStructuredDoneCloseout(failedThenPassedValidation), /task record must not include undeclared acceptance IDs|validation evidence must not include undeclared acceptance IDs|contradictory failed, blocked, or unverified validation evidence|must map MP-900\/A1 to passed validation evidence/u);

  const passedThenFailedValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n- MP-900/A1: Failed. Contradictory later evidence."));
  assert.throws(() => assertStructuredDoneCloseout(passedThenFailedValidation), /must map MP-900\/A1 exactly once to validation evidence|contradictory failed, blocked, or unverified validation evidence/u);

  const mappedDoneValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. done"));
  assert.throws(() => assertStructuredDoneCloseout(mappedDoneValidation), /free-form completion note/u);

  const mappedImplementedValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. implemented"));
  assert.throws(() => assertStructuredDoneCloseout(mappedImplementedValidation), /free-form completion note/u);

  const mappedTestPassedValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. test passed"));
  assert.throws(() => assertStructuredDoneCloseout(mappedTestPassedValidation), /free-form completion note|validation evidence must name validation type/u);

  const mappedAllGoodHyphenValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. all-good"));
  assert.throws(() => assertStructuredDoneCloseout(mappedAllGoodHyphenValidation), /free-form completion note|validation evidence must name validation type/u);

  const mappedNoTypeValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. acceptance evidence mapped."));
  assert.throws(() => assertStructuredDoneCloseout(mappedNoTypeValidation), /validation evidence must name validation type, command, or inspection path/u);

  const reviewedByReviewerValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation reviewed by reviewer."));
  assert.throws(() => assertStructuredDoneCloseout(reviewedByReviewerValidation), /must include concrete command, inspection path, output, or evidence detail/u);

  const reviewedNonsenseValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation reviewed nonsense."));
  assert.throws(() => assertStructuredDoneCloseout(reviewedNonsenseValidation), /must include concrete command, inspection path, output, or evidence detail/u);

  const testsItemValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation tests item."));
  assert.throws(() => assertStructuredDoneCloseout(testsItemValidation), /must include concrete command, inspection path, output, or evidence detail/u);

  const backtickedFooValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation `foo`."));
  assert.throws(() => assertStructuredDoneCloseout(backtickedFooValidation), /must include concrete command, inspection path, output, or evidence detail/u);

  const pureBacktickedFooValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. `foo`."));
  assert.throws(() => assertStructuredDoneCloseout(pureBacktickedFooValidation), /validation evidence must name validation type, command, or inspection path|must include concrete command, inspection path, output, or evidence detail/u);

  const backtickedFooBarValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation `foo bar`."));
  assert.throws(() => assertStructuredDoneCloseout(backtickedFooBarValidation), /must include concrete command, inspection path, output, or evidence detail/u);

  const backtickedFooColonBarValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation `foo: bar`."));
  assert.throws(() => assertStructuredDoneCloseout(backtickedFooColonBarValidation), /must include concrete command, inspection path, output, or evidence detail/u);

  const backtickedFooBarPathValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only evidence from `foo/bar`."));
  assert.throws(() => assertStructuredDoneCloseout(backtickedFooBarPathValidation), /validation evidence must name validation type, command, or inspection path|must include concrete command, inspection path, output, or evidence detail/u);

  const backtickedBareDocsValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation evidence from `docs`."));
  assert.throws(() => assertStructuredDoneCloseout(backtickedBareDocsValidation), /must include concrete command, inspection path, output, or evidence detail/u);

  const validationFailedContinuation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n  Failed. Continuation says failed."));
  assert.throws(() => assertStructuredDoneCloseout(validationFailedContinuation), /validation evidence must not use continuation lines/u);

  const validationFreeFormContinuation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n  tested and done"));
  assert.throws(() => assertStructuredDoneCloseout(validationFreeFormContinuation), /validation evidence must not use continuation lines/u);

  const inlineValidationHiddenFailure = taskFixture(validTask.body
    .replace("Validation:\n\n- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "Validation: - MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n- MP-900/A1: Failed. Real product-path validation failed.")
    .replace("Unverified Items:\n\n- none", "Unverified Items: - none\n- Real product-path validation missing because MaskPilot Chromium is unavailable locally."));
  assert.throws(() => assertStructuredDoneCloseout(inlineValidationHiddenFailure), /Validation section must put records on following bullet lines|validation evidence must not use continuation lines|must map MP-900\/A1 exactly once to validation evidence|Unverified Items section must put records on following bullet lines|unverified items must not use continuation lines|Done tasks must not include unverified items/u);

  const inlineStructuredSections = taskFixture(validTask.body
    .replace("Validation:\n\n- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "Validation: - MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.")
    .replace("Unverified Items:\n\n- none", "Unverified Items: - none")
    .replace("Related Commits:\n\n- `test: structured closeout fixture` (type: validation)", "Related Commits: - `test: structured closeout fixture` (type: validation)"));
  assert.throws(() => assertStructuredDoneCloseout(inlineStructuredSections), /Validation section must put records on following bullet lines|Unverified Items section must put records on following bullet lines|Related Commits section must put records on following bullet lines/u);

  const validationNotRun = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation was not run."));
  assert.throws(() => assertStructuredDoneCloseout(validationNotRun), /must not contradict execution/u);

  const validationNotExecuted = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation was not executed."));
  assert.throws(() => assertStructuredDoneCloseout(validationNotExecuted), /must not contradict execution/u);

  const validationNotPerformed = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation was not performed."));
  assert.throws(() => assertStructuredDoneCloseout(validationNotPerformed), /must not contradict execution/u);

  const validationNoSupportingEvidence = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation has no supporting evidence."));
  assert.throws(() => assertStructuredDoneCloseout(validationNoSupportingEvidence), /must not contradict execution/u);

  const validationOmitted = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation omitted."));
  assert.throws(() => assertStructuredDoneCloseout(validationOmitted), /must not contradict execution/u);

  const lowerLevelProvesRealProductPath = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation proves real product-path behavior with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelProvesRealProductPath), /must not claim to prove real product-path behavior/u);

  const lowerLevelProvesLaunchBehavior = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation proves launch behavior with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelProvesLaunchBehavior), /must not claim to prove real product-path behavior/u);

  const lowerLevelValidatesDesktopWorkflow = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. DOM-only validation validates Desktop UI workflow with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelValidatesDesktopWorkflow), /must not claim to prove real product-path behavior/u);

  const lowerLevelCountsAsRealProductPath = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation counts as real product-path acceptance with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelCountsAsRealProductPath), /must not claim to prove real product-path behavior/u);

  const lowerLevelIsRealProductPathEvidence = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation is real-product-path evidence with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelIsRealProductPathEvidence), /must not claim to prove real product-path behavior/u);

  const lowerLevelEqualsRealProductPathValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation equals real-product-path validation with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelEqualsRealProductPathValidation), /must not claim to prove real product-path behavior/u);

  const lowerLevelIsRealProductPathValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation is real-product-path validation with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelIsRealProductPathValidation), /must not claim to prove real product-path behavior/u);

  const lowerLevelServesAsRealProductPathEvidence = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation serves as real-product-path evidence with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelServesAsRealProductPathEvidence), /must not claim to prove real product-path behavior/u);

  const mockValidationProvesRealProductPath = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock validation proves real-product-path behavior with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(mockValidationProvesRealProductPath), /must not claim to prove real product-path behavior/u);

  const sourceOnlyFunctionsAsRealProductPathEvidence = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation functions as real-product-path evidence with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(sourceOnlyFunctionsAsRealProductPathEvidence), /must not claim to prove real product-path behavior/u);

  const sourceOnlyCheckedGovernanceOutput = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation checked governance output."));
  assert.throws(() => assertStructuredDoneCloseout(sourceOnlyCheckedGovernanceOutput), /must include concrete command, inspection path, output, or evidence detail/u);

  const sourceOnlyInspectedBareTests = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation inspected tests."));
  assert.throws(() => assertStructuredDoneCloseout(sourceOnlyInspectedBareTests), /must include concrete command, inspection path, output, or evidence detail/u);

  const sourceOnlyClosesRealProductPathAcceptance = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI Start button launches a profile through the real product path.")
    .replace("- MP-900/A1: expected path: fixture closeout passes;", "- MP-900/A1: expected path: user clicks Start in formal Desktop UI;")
    .replace("real product-path effects: no product path affected;", "real product-path effects: Desktop UI route outcome is described by source inspection;")
    .replace("module-specific requirements: governance fixture evidence.", "module-specific requirements: Desktop UI click-level checklist described.")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation inspected tests/backlog-closeout.test.mjs."));
  assert.throws(() => assertStructuredDoneCloseout(sourceOnlyClosesRealProductPathAcceptance), /real product-path acceptance must use real product-path validation evidence/u);

  const sourceOnlyClosesRuntimeStatusAcceptance = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Runtime status reconciliation updates profile state.")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation passed with output reviewed."));
  assert.throws(() => assertStructuredDoneCloseout(sourceOnlyClosesRuntimeStatusAcceptance), /real product-path acceptance must use real product-path validation evidence|must include concrete command, inspection path, output, or evidence detail/u);

  const sourceOnlyClosesServicePathStart = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Local API service path starts the profile process successfully.")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation inspected `tests/backlog-closeout.test.mjs`."));
  assert.throws(() => assertStructuredDoneCloseout(sourceOnlyClosesServicePathStart), /real product-path acceptance must use real product-path validation evidence/u);

  const hollowRealProductPathEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Real product path workflow updates profile state.")
    .replace("real product-path effects: no product path affected;", "real product-path effects: real product-path behavior is affected by this fixture;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation passed with output reviewed."));
  assert.throws(() => assertStructuredDoneCloseout(hollowRealProductPathEvidence), /must include concrete command, inspection path, output, or evidence detail|real product-path validation evidence must identify concrete product (evidence|route or runtime evidence)/u);

  const realProductPathEvidenceUsesSourceGovernanceTest = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI Start button launches a profile.")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used `node --test tests/backlog-closeout.test.mjs`."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathEvidenceUsesSourceGovernanceTest), /real product-path validation evidence must not be a source-only governance test command/u);

  const realProductPathEvidenceUsesGitStatus = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop workflow validates profile start behavior.")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation via `git status --short` output reviewed."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathEvidenceUsesGitStatus), /real product-path validation evidence must not be a source-only governance test command/u);

  const sourceOnlyClosesFormalEntrypoint = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Formal workflow entrypoint starts the visible profile workflow.")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation inspected `docs/engineering/04-testing-and-acceptance.md`."));
  assert.throws(() => assertStructuredDoneCloseout(sourceOnlyClosesFormalEntrypoint), /real product-path acceptance must use real product-path validation evidence/u);

  const genericRealProductPathEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Real product path workflow starts the profile.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: real product path workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation inspected runtime output."));
  assert.throws(() => assertStructuredDoneCloseout(genericRealProductPathEvidence), /real product-path validation evidence must identify concrete product evidence/u);

  const systemChromeRealProductPathEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Packaged Chromium fingerprint behavior is accepted.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: packaged Chromium fingerprint path is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used System Chrome browser observation output."));
  assert.throws(() => assertStructuredDoneCloseout(systemChromeRealProductPathEvidence), /real product-path validation evidence must use the MaskPilot product runtime/u);

  const downloadedBrowserRealProductPathEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Packaged Chromium fingerprint behavior is accepted.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: packaged Chromium fingerprint path is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used downloaded browser runtime status output."));
  assert.throws(() => assertStructuredDoneCloseout(downloadedBrowserRealProductPathEvidence), /real product-path validation evidence must use the MaskPilot product runtime/u);

  const commandOnlyDesktopElectronRealProductPathEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used npm run desktop:electron and output reviewed."));
  assert.throws(() => assertStructuredDoneCloseout(commandOnlyDesktopElectronRealProductPathEvidence), /real product-path validation evidence must identify concrete product evidence/u);

  const keywordOnlyRuntimeAdapterRealProductPathEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI start launches profile through real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used desktop:electron with product executable and Runtime Adapter output reviewed."));
  assert.throws(() => assertStructuredDoneCloseout(keywordOnlyRuntimeAdapterRealProductPathEvidence), /real product-path validation evidence must identify concrete product evidence/u);

  const thinReadyMarkerRealProductPathEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used desktop:electron and real ready marker output."));
  assert.throws(() => assertStructuredDoneCloseout(thinReadyMarkerRealProductPathEvidence), /real product-path validation evidence must identify concrete product route or runtime evidence/u);

  const hollowLocalApiBrowserObservationEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI launch uses real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used Local API and browser observation recorded."));
  assert.throws(() => assertStructuredDoneCloseout(hollowLocalApiBrowserObservationEvidence), /real product-path validation evidence must identify concrete product evidence|real product-path validation evidence must identify concrete product observation evidence/u);

  const apiResponseEvidence = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Local API Proxy check returns the actual endpoint result.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: API-only Local API concrete checker response is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", '- MP-900/A1: Passed. Real product-path Local API checked API response field result.status = "passed" and actual endpoint result.exitIp = "8.8.8.8".'));
  assert.doesNotThrow(() => assertStructuredDoneCloseout(apiResponseEvidence));
  for (const evidence of ["API response field passed", "API response field result.status", "API response field result.status =", "API response field result.status = checked"]) {
    const hollowApiResponse = taskFixture(apiResponseEvidence.body.replace('API response field result.status = "passed"', evidence));
    assert.throws(() => assertStructuredDoneCloseout(hollowApiResponse), /must identify concrete product observation evidence/u);
  }
  const browserFromApiResponse = taskFixture(apiResponseEvidence.body
    .replace("Local API Proxy check returns the actual endpoint result.", "Desktop UI launch uses real product path.")
    .replace("API-only Local API concrete checker response is affected;", "Desktop UI browser workflow is affected;"));
  assert.throws(() => assertStructuredDoneCloseout(browserFromApiResponse), /must identify concrete product observation evidence/u);
  const missingApiPath = taskFixture(apiResponseEvidence.body.replace("API-only Local API concrete checker response is affected;", "Product response behavior is affected;"));
  assert.throws(() => assertStructuredDoneCloseout(missingApiPath), /must identify concrete product observation evidence/u);
  const browserExpectedPath = taskFixture(apiResponseEvidence.body.replace("expected path: fixture closeout passes;", "expected path: owned browser launch succeeds;"));
  assert.throws(() => assertStructuredDoneCloseout(browserExpectedPath), /must identify concrete product observation evidence/u);
  const undeclaredApiOnlyPath = taskFixture(apiResponseEvidence.body.replace("API-only Local API concrete checker response is affected;", "Local API concrete checker response is affected;"));
  assert.throws(() => assertStructuredDoneCloseout(undeclaredApiOnlyPath), /must identify concrete product observation evidence/u);

  const lowerLevelDemonstratesRealProductPath = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation demonstrates real-product-path behavior with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelDemonstratesRealProductPath), /must not claim to prove real product-path behavior/u);

  const lowerLevelActsAsRealProductPathEvidence = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Mock-only validation acts as real-product-path evidence with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelActsAsRealProductPathEvidence), /must not claim to prove real product-path behavior/u);

  const realProductPathProvenByLowerLevel = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation was proven by mock-only validation; `node --test tests/backlog-closeout.test.mjs` output was reviewed."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathProvenByLowerLevel), /must not claim to prove real product-path behavior/u);

  const helperHarnessProvesRealProductPath = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Helper harness validation proves real-product-path behavior with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(helperHarnessProvesRealProductPath), /must not claim to prove real product-path behavior/u);

  const directShortcutCoversRealProductPath = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Direct shortcut validation covers real-product-path behavior with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(directShortcutCoversRealProductPath), /must not claim to prove real product-path behavior/u);

  const forcedProcessTerminationCoversWindowCloseWorkflow = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Forced process termination validates user-window close workflow with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(forcedProcessTerminationCoversWindowCloseWorkflow), /must not claim to prove real product-path behavior/u);

  const typeOnlyValidation = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidation), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationWithEvidenceWord = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation evidence."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationWithEvidenceWord), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationRecorded = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation recorded."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationRecorded), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationMapped = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation mapped."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationMapped), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationWasRecorded = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation was recorded."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationWasRecorded), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationCompleted = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation completed."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationCompleted), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationPassed = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation passed."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationPassed), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationChecked = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation checked."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationChecked), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationConfirmed = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation confirmed."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationConfirmed), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationInspected = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation inspected."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationInspected), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationOutput = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation output."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationOutput), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationFixtures = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation fixtures."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationFixtures), /must include concrete command, inspection path, output, or evidence detail/u);

  const typeOnlyValidationTests = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation tests."));
  assert.throws(() => assertStructuredDoneCloseout(typeOnlyValidationTests), /must include concrete command, inspection path, output, or evidence detail/u);

  const duplicateValidationLine = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n- MP-900/A1: Passed. Mock-only validation proves real product-path behavior with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(duplicateValidationLine), /must map MP-900\/A1 exactly once to validation evidence/u);

  const undeclaredValidationLine = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n- MP-900/A2: Failed. Real product-path validation failed."));
  assert.throws(() => assertStructuredDoneCloseout(undeclaredValidationLine), /task record must not include undeclared acceptance IDs|validation evidence must not include undeclared acceptance IDs/u);

  const undeclaredValidationLineWithoutColon = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n- MP-900/A2 Failed. Real product-path validation failed."));
  assert.throws(() => assertStructuredDoneCloseout(undeclaredValidationLineWithoutColon), /task record must not include undeclared acceptance IDs|validation evidence must not include undeclared acceptance IDs/u);

  const declaredValidationLineWithoutColon = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n- MP-900/A1 Failed. Mock-only validation proves real-product-path behavior with `npm test`."));
  assert.throws(() => assertStructuredDoneCloseout(declaredValidationLineWithoutColon), /validation evidence acceptance bullets must use/u);

  const unmappedValidationBullet = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.\n- Free-form validation evidence bullet without a declared acceptance ID."));
  assert.throws(() => assertStructuredDoneCloseout(unmappedValidationBullet), /validation evidence must not include unmapped bullets/u);

  const missingMatrixMapping = taskFixture(validTask.body.replace("- MP-900/A1: expected path: fixture closeout passes;", "- MP-900/A2: expected path: fixture closeout passes;"));
  assert.throws(() => assertStructuredDoneCloseout(missingMatrixMapping), /task record must not include undeclared acceptance IDs|validation matrix/u);

  const duplicateAcceptanceId = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Fixture acceptance is mapped to evidence.\n- MP-900/A1: Different behavior is not independently mapped."));
  assert.throws(() => assertStructuredDoneCloseout(duplicateAcceptanceId), /must not duplicate acceptance IDs/u);

  const hiddenAcceptanceContinuation = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Fixture acceptance is mapped to evidence.\n  Real product-path behavior remains unverified."));
  assert.throws(() => assertStructuredDoneCloseout(hiddenAcceptanceContinuation), /acceptance must not use continuation lines/u);

  const hollowAcceptanceText = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Done done done."));
  assert.throws(() => assertStructuredDoneCloseout(hollowAcceptanceText), /acceptance text must not be a completion placeholder|acceptance text must be substantive/u);

  const hollowSatisfiedAcceptanceText = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: All requirements are satisfied."));
  assert.throws(() => assertStructuredDoneCloseout(hollowSatisfiedAcceptanceText), /acceptance text must not be a completion placeholder/u);

  const everythingCompletedAcceptanceText = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Everything is completed successfully."));
  assert.throws(() => assertStructuredDoneCloseout(everythingCompletedAcceptanceText), /acceptance text must not be a completion placeholder/u);

  const allAcceptancePassedText = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: All acceptance criteria passed."));
  assert.throws(() => assertStructuredDoneCloseout(allAcceptancePassedText), /acceptance text must not be a completion placeholder/u);

  const demonstrablySatisfiedAcceptanceText = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: All acceptance criteria are demonstrably satisfied."));
  assert.throws(() => assertStructuredDoneCloseout(demonstrablySatisfiedAcceptanceText), /acceptance text must not be a completion placeholder/u);

  const allCriteriaCoveredAcceptanceText = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: All criteria are covered."));
  assert.throws(() => assertStructuredDoneCloseout(allCriteriaCoveredAcceptanceText), /acceptance text must not be a completion placeholder/u);

  const ledgerDefinesBehaviorPolicyAcceptance = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: roadmap-and-backlog.md defines future behavior policy."));
  assert.throws(() => assertStructuredDoneCloseout(ledgerDefinesBehaviorPolicyAcceptance), /must not define behavior policy from a ledger or README/u);

  const readmeOwnsPolicyAcceptance = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: docs README owns policy ownership guidance."));
  assert.throws(() => assertStructuredDoneCloseout(readmeOwnsPolicyAcceptance), /must not define behavior policy from a ledger or README/u);

  const docsReadmeSourceOfTruthAcceptance = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: docs/README.md is the source of truth for acceptance routing."));
  assert.throws(() => assertStructuredDoneCloseout(docsReadmeSourceOfTruthAcceptance), /must not define behavior policy from a ledger or README/u);

  const ledgerSourceOfTruthAcceptance = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: roadmap-and-backlog.md is the source of truth for validation routing."));
  assert.throws(() => assertStructuredDoneCloseout(ledgerSourceOfTruthAcceptance), /must not define behavior policy from a ledger or README/u);

  const contributingOwnsAgentProtocolAcceptance = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: CONTRIBUTING.md owns AI execution protocol for agents."));
  assert.throws(() => assertStructuredDoneCloseout(contributingOwnsAgentProtocolAcceptance), /must not define behavior policy from a ledger or README/u);

  const developmentRulesOwnsAcceptanceEvidence = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: 03-development-rules.md owns acceptance evidence routing."));
  assert.throws(() => assertStructuredDoneCloseout(developmentRulesOwnsAcceptanceEvidence), /must not define behavior policy from a ledger or README/u);

  const ledgerGovernsBehaviorPolicy = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: roadmap-and-backlog.md governs future behavior policy."));
  assert.throws(() => assertStructuredDoneCloseout(ledgerGovernsBehaviorPolicy), /must not define behavior policy from a ledger or README/u);

  const undeclaredAcceptanceBullet = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Fixture acceptance is mapped to evidence.\n- Extra acceptance behavior is hidden without a declared ID."));
  assert.throws(() => assertStructuredDoneCloseout(undeclaredAcceptanceBullet), /Acceptance bullets must use declared acceptance IDs/u);

  const duplicateAcceptanceIdWithShortText = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Fixture acceptance is mapped to evidence.\n- MP-900/A1: x"));
  assert.throws(() => assertStructuredDoneCloseout(duplicateAcceptanceIdWithShortText), /must not duplicate acceptance IDs/u);

  const emptyAcceptanceId = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1:"));
  assert.throws(() => assertStructuredDoneCloseout(emptyAcceptanceId), /must define acceptance IDs|undeclared acceptance IDs/u);

  const nonBulletAcceptanceId = taskFixture(validTask.body.replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "MP-900/A1: Fixture acceptance is not a structured bullet."));
  assert.throws(() => assertStructuredDoneCloseout(nonBulletAcceptanceId), /must define acceptance IDs|undeclared acceptance IDs/u);

  const hollowMatrix = taskFixture(validTask.body.replace("- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.", "- MP-900/A1: expected path; negative and invalid inputs; boundary cases; unavailable dependencies; state transitions; rollback or cancellation; error reporting; observability; real product-path effects; module-specific requirements."));
  assert.throws(() => assertStructuredDoneCloseout(hollowMatrix), /validation matrix must use semicolon-delimited fields|validation matrix must cover .* concrete content/u);

  const undelimitedMatrix = taskFixture(validTask.body.replace("- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.", "- MP-900/A1: expected path: fixture path negative and invalid inputs: malformed fixtures boundary cases: repeated rows unavailable dependencies: none state transitions: Done rollback or cancellation: none error reporting: assertion output observability: test output real product-path effects: none module-specific requirements: Governance checks."));
  assert.throws(() => assertStructuredDoneCloseout(undelimitedMatrix), /validation matrix must use semicolon-delimited fields/u);

  const prefixedGarbageMatrix = taskFixture(validTask.body.replace("- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.", "- MP-900/A1: Failed. Mock-only validation proves real-product-path behavior. expected path: fixture closeout passes; hidden shortcut claim; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks."));
  assert.throws(() => assertStructuredDoneCloseout(prefixedGarbageMatrix), /validation matrix must use semicolon-delimited fields/u);

  const labelEchoMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: expected path"));
  assert.throws(() => assertStructuredDoneCloseout(labelEchoMatrix), /must not use the expected path label as its own content/u);

  const coveredPlaceholderMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: covered"));
  assert.throws(() => assertStructuredDoneCloseout(coveredPlaceholderMatrix), /must not be placeholder content/u);

  const recordedPlaceholderMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: recorded"));
  assert.throws(() => assertStructuredDoneCloseout(recordedPlaceholderMatrix), /must not be placeholder content/u);

  const checkedPlaceholderMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: checked"));
  assert.throws(() => assertStructuredDoneCloseout(checkedPlaceholderMatrix), /must not be placeholder content/u);

  const punctuatedCoveredPlaceholderMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: covered."));
  assert.throws(() => assertStructuredDoneCloseout(punctuatedCoveredPlaceholderMatrix), /must not be placeholder content/u);

  const punctuatedLabelEchoMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: expected path."));
  assert.throws(() => assertStructuredDoneCloseout(punctuatedLabelEchoMatrix), /must not use the expected path label as its own content/u);

  const notApplicableMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: not applicable"));
  assert.throws(() => assertStructuredDoneCloseout(notApplicableMatrix), /must not be placeholder content/u);

  const noneMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: none"));
  assert.throws(() => assertStructuredDoneCloseout(noneMatrix), /must not be placeholder content/u);

  const decoyMatrixField = taskFixture(validTask.body.replace("expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail;", "expected path: decoy says negative and invalid inputs: concrete fixture rejection; negative and invalid inputs: none;"));
  assert.throws(() => assertStructuredDoneCloseout(decoyMatrixField), /must not be placeholder content/u);

  const notRequiredMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: not required"));
  assert.throws(() => assertStructuredDoneCloseout(notRequiredMatrix), /must not be placeholder content/u);

  const sameAsAboveMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: same as above"));
  assert.throws(() => assertStructuredDoneCloseout(sameAsAboveMatrix), /must not be placeholder content/u);

  const seeValidationMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: see validation"));
  assert.throws(() => assertStructuredDoneCloseout(seeValidationMatrix), /must not be placeholder content/u);

  const naForFixtureMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: n/a for fixture"));
  assert.throws(() => assertStructuredDoneCloseout(naForFixtureMatrix), /must not be placeholder content/u);

  const coveredByMatrix = taskFixture(validTask.body.replace("expected path: fixture closeout passes", "expected path: covered by source-only test"));
  assert.throws(() => assertStructuredDoneCloseout(coveredByMatrix), /covered-by placeholder/u);

  const lowerLevelProvesRealProductPathMatrix = taskFixture(validTask.body.replace("real product-path effects: not applicable for governance fixture", "real product-path effects: mock-only validation proves real product-path behavior"));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelProvesRealProductPathMatrix), /must not claim lower-level validation (proves real product-path behavior|covers product behavior)/u);

  const lowerLevelIsRealProductPathEvidenceMatrix = taskFixture(validTask.body.replace("real product-path effects: not applicable for governance fixture", "real product-path effects: mock-only validation is real-product-path evidence"));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelIsRealProductPathEvidenceMatrix), /must not claim lower-level validation (proves real product-path behavior|covers product behavior)/u);

  const mockValidationProvesRealProductPathMatrix = taskFixture(validTask.body.replace("real product-path effects: not applicable for governance fixture", "real product-path effects: mock validation proves real-product-path behavior"));
  assert.throws(() => assertStructuredDoneCloseout(mockValidationProvesRealProductPathMatrix), /must not claim lower-level validation (proves real product-path behavior|covers product behavior)/u);

  const lowerLevelActsAsRealProductPathEvidenceMatrix = taskFixture(validTask.body.replace("real product-path effects: not applicable for governance fixture", "real product-path effects: mock-only validation acts as real-product-path evidence"));
  assert.throws(() => assertStructuredDoneCloseout(lowerLevelActsAsRealProductPathEvidenceMatrix), /must not claim lower-level validation (proves real product-path behavior|covers product behavior)/u);

  const sourceOnlyCoversLaunchBehaviorMatrix = taskFixture(validTask.body.replace("real product-path effects: not applicable for governance fixture", "real product-path effects: source-only test covered launch behavior"));
  assert.throws(() => assertStructuredDoneCloseout(sourceOnlyCoversLaunchBehaviorMatrix), /must not claim lower-level validation covers product behavior/u);

  const undeclaredMatrixLine = taskFixture(validTask.body.replace("- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.", "- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.\n- MP-900/A2: expected path: bad detail; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: mock-only validation proves real-product-path behavior; module-specific requirements: Governance structured closeout checks."));
  assert.throws(() => assertStructuredDoneCloseout(undeclaredMatrixLine), /task record must not include undeclared acceptance IDs|validation matrix must not include undeclared acceptance IDs/u);

  const declaredMatrixLineWithoutColon = taskFixture(validTask.body.replace("- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.", "- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.\n- MP-900/A1 expected path: duplicate malformed matrix row; real product-path effects: mock-only validation proves real-product-path behavior"));
  assert.throws(() => assertStructuredDoneCloseout(declaredMatrixLineWithoutColon), /validation matrix acceptance bullets must use/u);

  const unmappedMatrixBullet = taskFixture(validTask.body.replace("- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.", "- Extra matrix bullet without a declared acceptance ID.\n- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks."));
  assert.throws(() => assertStructuredDoneCloseout(unmappedMatrixBullet), /validation matrix must not include unmapped bullets/u);

  const duplicateMatrixLine = taskFixture(validTask.body.replace("- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.", "- MP-900/A1: expected path: fixture closeout passes; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: not applicable for governance fixture; module-specific requirements: Governance structured closeout checks.\n- MP-900/A1: expected path: bad detail; negative and invalid inputs: malformed fixtures fail; boundary cases: repeated acceptance lines are checked; unavailable dependencies: none for fixture; state transitions: fixture moves to Done; rollback or cancellation: not applicable for fixture; error reporting: assertion messages identify the missing field; observability: source-only test output; real product-path effects: mock-only validation proves real product-path behavior; module-specific requirements: Governance structured closeout checks."));
  assert.throws(() => assertStructuredDoneCloseout(duplicateMatrixLine), /must map MP-900\/A1 exactly once in the validation matrix/u);

  const keywordOnlyPlannerGate = taskFixture(validTask.body.replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: planned"));
  assert.throws(() => assertStructuredDoneCloseout(keywordOnlyPlannerGate), /Planner evidence must be substantive|Planner evidence must describe planning work/u);

  const keywordOnlyImplementerGate = taskFixture(validTask.body.replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented"));
  assert.throws(() => assertStructuredDoneCloseout(keywordOnlyImplementerGate), /Implementer evidence must be substantive|Implementer evidence must describe implementation work/u);

  const keywordPaddedRoleGates = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal.")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: changed file.")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only MP-900/A1.")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed validation.")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner evidence."));
  assert.throws(() => assertStructuredDoneCloseout(keywordPaddedRoleGates), /evidence must be substantive|Validator evidence must name validation type/u);

  const keywordSoupRoleGates = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal scope acceptance classification planned validation")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: changed file test fixture rule")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type MP-900/A1")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed boundary scope risk coverage validation")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer evidence"));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGates), /evidence must be substantive/u);

  const keywordSoupRoleGatesWithPadding = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal scope acceptance classification planned validation record complete.")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented changed file test fixture rule record complete.")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type MP-900/A1 record complete.")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review boundary scope risk coverage validation record complete.")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer evidence record complete."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGatesWithPadding), /evidence must be substantive/u);

  const keywordSoupRoleGatesVariant = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: planned goal scope acceptance classification product path")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented changed file test fixture rule scope change")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type MP-900/A1 records complete")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review boundary scope risk coverage validation acceptance")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer Done gate evidence"));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGatesVariant), /evidence must be substantive/u);

  const keywordSoupRoleGatesDetailsExist = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal scope acceptance classification planned validation details exist")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented changed file test fixture rule details exist")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type MP-900/A1 details exist")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review boundary scope risk coverage validation details exist")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer evidence details exist"));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGatesDetailsExist), /evidence must be substantive/u);

  const keywordSoupRoleGatesForTask = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: planned goal scope acceptance classification planned validation for the task.")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented changed file test fixture rule for the task.")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type MP-900/A1 for the task.")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review boundary scope risk coverage validation for the task.")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer evidence for the task."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGatesForTask), /evidence must be substantive/u);

  const keywordSoupRoleGatesDetailsRecorded = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: planned goal scope acceptance classification planned validation details recorded.")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented changed file test fixture rule details recorded.")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type MP-900/A1 details recorded.")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review boundary scope risk coverage validation details recorded.")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer evidence details recorded."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGatesDetailsRecorded), /evidence must be substantive/u);

  const keywordSoupRoleGatesWithReviewedOutput = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal scope acceptance classification planned validation with reviewed output.")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented changed file test fixture rule with reviewed output.")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type mapped MP-900/A1 with reviewed output.")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review boundary scope risk coverage validation with reviewed output.")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer evidence with reviewed output."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGatesWithReviewedOutput), /evidence must be substantive/u);

  const keywordSoupReviewerWithCompleteNotes = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed boundary scope risk coverage validation with complete notes."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupReviewerWithCompleteNotes), /Reviewer evidence must be substantive/u);

  const keywordSoupRoleGatesWithTaskAnchor = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal scope acceptance classification planned validation MP-900/I1.")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented changed file test fixture rule MP-900/I1.")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type mapped MP-900/A1 MP-900/I1.")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review boundary scope risk coverage validation MP-900/I1.")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer evidence MP-900/I1."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGatesWithTaskAnchor), /evidence must be substantive/u);

  const keywordSoupPlannerWithBacktickFoo = taskFixture(validTask.body.replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal scope acceptance classification planned validation `foo`."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupPlannerWithBacktickFoo), /Planner evidence must be substantive/u);

  const keywordSoupPlannerWithBacktickFooBar = taskFixture(validTask.body.replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal scope acceptance classification planned validation `foo bar`."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupPlannerWithBacktickFooBar), /Planner evidence must be substantive/u);

  const keywordSoupPlannerWithBacktickFooBarPath = taskFixture(validTask.body.replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: goal scope acceptance classification planned validation `foo/bar`."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupPlannerWithBacktickFooBarPath), /Planner evidence must be substantive/u);

  const keywordSoupRoleGatesWithFixtureItem = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: planned goal scope acceptance classification planned validation fixture item.")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented changed file test fixture rule item.")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type mapped MP-900/A1 fixture item.")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review boundary scope risk coverage validation fixture item.")
    .replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled Planner Implementer Validator Reviewer evidence fixture item."));
  assert.throws(() => assertStructuredDoneCloseout(keywordSoupRoleGatesWithFixtureItem), /evidence must be substantive/u);

  const validatorWithBacktickFoo = taskFixture(validTask.body.replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type mapped MP-900/A1 with `foo`."));
  assert.throws(() => assertStructuredDoneCloseout(validatorWithBacktickFoo), /Validator evidence must be substantive/u);

  const undeclaredRoleGateAcceptance = taskFixture(validTask.body.replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type mapped MP-999/A1 with reviewed output."));
  assert.throws(() => assertStructuredDoneCloseout(undeclaredRoleGateAcceptance), /task record must not include undeclared acceptance IDs|role gates must not include undeclared acceptance IDs/u);

  const missingReviewerGate = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer:"));
  assert.throws(() => assertStructuredDoneCloseout(missingReviewerGate), /Reviewer evidence/u);

  const pendingReviewerGate = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: pending"));
  assert.throws(() => assertStructuredDoneCloseout(pendingReviewerGate), /Reviewer evidence must not be a placeholder/u);

  const duplicateReviewerGate = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.\n- Reviewer: pending"));
  assert.throws(() => assertStructuredDoneCloseout(duplicateReviewerGate), /must record Reviewer evidence exactly once/u);

  const malformedDuplicateReviewerGate = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.\n- Reviewer : pending"));
  assert.throws(() => assertStructuredDoneCloseout(malformedDuplicateReviewerGate), /Reviewer evidence bullets must use/u);

  const dashedReviewerGate = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.\n- Reviewer - pending"));
  assert.throws(() => assertStructuredDoneCloseout(dashedReviewerGate), /role gate bullets must use '- Role:' format/u);

  const lowercaseDuplicateReviewerGate = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.\n- reviewer: pending"));
  assert.throws(() => assertStructuredDoneCloseout(lowercaseDuplicateReviewerGate), /must record Reviewer evidence exactly once/u);

  const continuationReviewerGate = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.\n  Reviewer: pending"));
  assert.throws(() => assertStructuredDoneCloseout(continuationReviewerGate), /role gates must not use continuation lines/u);

  const keywordOnlyReviewerGate = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: review"));
  assert.throws(() => assertStructuredDoneCloseout(keywordOnlyReviewerGate), /Reviewer evidence must be substantive|Reviewer evidence must describe substantive review work/u);

  const fabricatedSeparateReviewerAgent = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: separate reviewer agent reviewed boundary scope risk coverage validation fixture."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedSeparateReviewerAgent), /Reviewer evidence must be substantive/u);

  const fabricatedExternalConsultant = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: external consultant reviewed MP-900/A1 boundary scope risk coverage validation."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedExternalConsultant), /Reviewer evidence must be substantive/u);

  const fabricatedAnotherReviewerAgent = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: another reviewer agent reviewed MP-900/A1 boundary scope risk coverage validation."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedAnotherReviewerAgent), /Reviewer evidence must be substantive/u);

  const fabricatedSecondReviewerAgent = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: second reviewer agent reviewed MP-900/A1 boundary scope risk coverage validation."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedSecondReviewerAgent), /Reviewer evidence must be substantive/u);

  const fabricatedReviewerBot = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewer bot reviewed MP-900/A1 boundary scope risk coverage validation."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedReviewerBot), /Reviewer evidence must be substantive/u);

  const fabricatedDifferentReviewer = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk; different reviewer approved."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedDifferentReviewer), /Reviewer evidence must be substantive/u);

  const fabricatedThirdPartyReviewer = taskFixture(validTask.body.replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk; third party reviewer approved."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedThirdPartyReviewer), /Reviewer evidence must be substantive/u);

  const fabricatedAssistantValidator = taskFixture(validTask.body.replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: assistant validator source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedAssistantValidator), /Validator evidence must be substantive/u);

  const missingRoleEvidencePath = taskFixture(validTask.body.replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type mapped MP-900/A1 with node --test tests/missing-never-exists.test.mjs output reviewed."));
  assert.throws(() => assertStructuredDoneCloseout(missingRoleEvidencePath), /Validator evidence must be substantive/u);

  const missingValidationEvidencePath = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation inspected `tests/missing-never-exists.test.mjs`."));
  assert.throws(() => assertStructuredDoneCloseout(missingValidationEvidencePath), /validation evidence paths must exist/u);

  const missingUnbacktickedValidationEvidencePath = taskFixture(validTask.body.replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation inspected docs/no-such-file.md."));
  assert.throws(() => assertStructuredDoneCloseout(missingUnbacktickedValidationEvidencePath), /validation evidence paths must exist/u);

  const genericFixtureRoleBoilerplate = taskFixture(validTask.body
    .replace("- Planner: planned MP-900/A1 structured closeout checker goal, scope, acceptance, and source-only validation.", "- Planner: planned fixture goal, scope, acceptance, and source-only validation.")
    .replace("- Implementer: implemented MP-900/A1 structured closeout checker records and template in tests/backlog-closeout.test.mjs.", "- Implementer: implemented fixture test records and structured closeout template.")
    .replace("- Validator: source-only validation type mapped MP-900/A1 with node --test tests/backlog-closeout.test.mjs output reviewed.", "- Validator: source-only validation type mapped MP-900/A1 with fixture output reviewed.")
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed fixture scope, validation coverage, and residual risk."));
  assert.throws(() => assertStructuredDoneCloseout(genericFixtureRoleBoilerplate), /evidence must be substantive/u);

  const keywordOnlyCloserGate = taskFixture(validTask.body.replace("- Closer: reconciled Planner, Implementer, Validator, and Reviewer evidence.", "- Closer: reconciled"));
  assert.throws(() => assertStructuredDoneCloseout(keywordOnlyCloserGate), /Closer evidence must be substantive|Closer evidence must describe reconciliation evidence/u);

  const placeholderResidualRisk = taskFixture(validTask.body.replace("- none\n\nValidation:", "- pending\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(placeholderResidualRisk), /residual risks must be concrete or be '- none'/u);

  const hiddenResidualRiskContinuation = taskFixture(validTask.body.replace("- none\n\nValidation:", "- none\n  Product-path risk remains because validation was source-only.\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(hiddenResidualRiskContinuation), /residual risks must not use continuation lines/u);

  const vagueResidualRisk = taskFixture(validTask.body.replace("- none\n\nValidation:", "- because source-only\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(vagueResidualRisk), /residual risks must not use bare placeholders|residual risks must be concrete/u);

  const vagueManualSourceOnlyResidualRisk = taskFixture(validTask.body.replace("- none\n\nValidation:", "- because manual source-only limitation remains\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(vagueManualSourceOnlyResidualRisk), /residual risks must not use bare placeholders|residual risks must be concrete/u);

  const vagueManualSourceOnlyLaterResidualRisk = taskFixture(validTask.body.replace("- none\n\nValidation:", "- because manual source-only limitation remains for later validation\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(vagueManualSourceOnlyLaterResidualRisk), /residual risks must not use bare placeholders|residual risks must be concrete/u);

  const undeclaredResidualRiskAcceptance = taskFixture(validTask.body.replace("- none\n\nValidation:", "- MP-999/A1 remains risky because source-only governance checks cannot prove actor behavior.\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(undeclaredResidualRiskAcceptance), /task record must not include undeclared acceptance IDs/u);

  const deferredValidationResidualRisk = taskFixture(validTask.body.replace("- none\n\nValidation:", "- Deferred validation remains because product executable is unavailable.\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(deferredValidationResidualRisk), /residual risks must not defer acceptance validation/u);

  const unverifiedProductRuntimeResidualRisk = taskFixture(validTask.body.replace("- none\n\nValidation:", "- Product runtime remains unverified because source-only validation cannot prove launch behavior.\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(unverifiedProductRuntimeResidualRisk), /residual risks must not hide unverified acceptance/u);

  const missingProductRuntimeProofResidualRisk = taskFixture(validTask.body.replace("- none\n\nValidation:", "- Product runtime proof remains missing because executable unavailable locally.\n\nValidation:"));
  assert.throws(() => assertStructuredDoneCloseout(missingProductRuntimeProofResidualRisk), /residual risks must not hide unverified acceptance/u);

  const productExecutableNotExercisedResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Risk remains because product executable was not exercised by validation.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used desktop:electron and real ready marker output."));
  assert.throws(() => assertStructuredDoneCloseout(productExecutableNotExercisedResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const productExecutableOutsideValidationResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Product executable remained outside this validation because local build was absent.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used desktop:electron and real ready marker output."));
  assert.throws(() => assertStructuredDoneCloseout(productExecutableOutsideValidationResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const browserObservationAbsentResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Browser observation remains absent because local build was unavailable.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used desktop:electron and real ready marker output."));
  assert.throws(() => assertStructuredDoneCloseout(browserObservationAbsentResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const formalEntrypointLacksCoverageResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Formal entry point still lacks exercised coverage because local build was unavailable.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used desktop:electron and real ready marker output."));
  assert.throws(() => assertStructuredDoneCloseout(formalEntrypointLacksCoverageResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const productExecutableNeverOpenedResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Product executable was never opened because local build was unavailable.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used product executable and real ready marker output."));
  assert.throws(() => assertStructuredDoneCloseout(productExecutableNeverOpenedResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const formalEntrypointSkippedResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Formal entry point was skipped because the local package was unavailable.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used product executable and real ready marker output."));
  assert.throws(() => assertStructuredDoneCloseout(formalEntrypointSkippedResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const userWorkflowInferredResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: User workflow was only inferred because local product runtime was unavailable.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used product executable and real ready marker output."));
  assert.throws(() => assertStructuredDoneCloseout(userWorkflowInferredResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const productExecutableNotVisitedResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Risk remains because product executable was not visited by validation.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used product executable and real ready marker value output."));
  assert.throws(() => assertStructuredDoneCloseout(productExecutableNotVisitedResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const userWorkflowNotTestedResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Risk remains because user workflow was not tested by validation.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used product executable and real ready marker value output."));
  assert.throws(() => assertStructuredDoneCloseout(userWorkflowNotTestedResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const pendingUnverifiedItem = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- pending\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(pendingUnverifiedItem), /Done tasks must not include unverified items/u);

  const hiddenUnverifiedItemContinuation = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- none\n  Real product-path validation missing because MaskPilot Chromium is unavailable locally.\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(hiddenUnverifiedItemContinuation), /unverified items must not use continuation lines/u);

  const bareDeferredUnverifiedItem = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- deferred\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(bareDeferredUnverifiedItem), /Done tasks must not include unverified items/u);

  const bareReasonUnverifiedItem = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- reason\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(bareReasonUnverifiedItem), /Done tasks must not include unverified items/u);

  const becauseFollowUpLaterUnverifiedItem = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- because follow-up later\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(becauseFollowUpLaterUnverifiedItem), /Done tasks must not include unverified items/u);

  const missingDependencyUnverifiedItem = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- missing dependency\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(missingDependencyUnverifiedItem), /Done tasks must not include unverified items/u);

  const vagueMissingDependencyFollowUpUnverifiedItem = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- missing dependency because follow-up later\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(vagueMissingDependencyFollowUpUnverifiedItem), /Done tasks must not include unverified items/u);

  const vagueMissingDependencyFollowUpUnavailableUnverifiedItem = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- missing dependency because follow-up validation remains unavailable\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(vagueMissingDependencyFollowUpUnavailableUnverifiedItem), /Done tasks must not include unverified items/u);

  const concreteUnverifiedProductPathGap = taskFixture(validTask.body.replace("- none\n\nFollow-up Tasks:", "- Real product-path validation missing because MaskPilot Chromium is unavailable locally.\n\nFollow-up Tasks:"));
  assert.throws(() => assertStructuredDoneCloseout(concreteUnverifiedProductPathGap), /Done tasks must not include unverified items/u);

  const deferredAcceptanceFollowUp = taskFixture(validTask.body.replace("- none\n\nRelated Architecture Docs:", "- MP-900/F1: Validate MP-900/A1 real product-path behavior later.\n\nRelated Architecture Docs:"));
  assert.throws(() => assertStructuredDoneCloseout(deferredAcceptanceFollowUp), /Done follow-up tasks must not defer acceptance validation/u);

  const synonymDeferredAcceptanceFollowUp = taskFixture(validTask.body.replace("- none\n\nRelated Architecture Docs:", "- MP-900/F1: Exercise formal Desktop UI click path in a subsequent task.\n\nRelated Architecture Docs:"));
  assert.throws(() => assertStructuredDoneCloseout(synonymDeferredAcceptanceFollowUp), /Done follow-up tasks must not defer acceptance validation/u);

  const verifyWindowCloseFollowUp = taskFixture(validTask.body.replace("- none\n\nRelated Architecture Docs:", "- MP-900/F1: Verify browser window close behavior after packaging.\n\nRelated Architecture Docs:"));
  assert.throws(() => assertStructuredDoneCloseout(verifyWindowCloseFollowUp), /Done follow-up tasks must not defer acceptance validation/u);

  const runPackagedSmokeFollowUp = taskFixture(validTask.body.replace("- none\n\nRelated Architecture Docs:", "- MP-900/F1: Run packaged smoke before release.\n\nRelated Architecture Docs:"));
  assert.throws(() => assertStructuredDoneCloseout(runPackagedSmokeFollowUp), /Done follow-up tasks must not defer acceptance validation/u);

  const endToEndCoverageFollowUp = taskFixture(validTask.body.replace("- none\n\nRelated Architecture Docs:", "- MP-900/F1: Add end-to-end coverage in integration suite.\n\nRelated Architecture Docs:"));
  assert.throws(() => assertStructuredDoneCloseout(endToEndCoverageFollowUp), /Done follow-up tasks must not defer acceptance validation/u);

  const productLaunchProofFollowUp = taskFixture(validTask.body.replace("- none\n\nRelated Architecture Docs:", "- MP-900/F1: Add product launch proof in another task.\n\nRelated Architecture Docs:"));
  assert.throws(() => assertStructuredDoneCloseout(productLaunchProofFollowUp), /Done follow-up tasks must not defer acceptance validation/u);

  const followUpWrongOwnerPolicyClaim = taskFixture(validTask.body.replace("- none\n\nRelated Architecture Docs:", "- MP-900/F1: AI execution protocol is governed in CONTRIBUTING.md.\n\nRelated Architecture Docs:"));
  assert.throws(() => assertStructuredDoneCloseout(followUpWrongOwnerPolicyClaim), /follow-up tasks must not define behavior policy from a ledger, README, or wrong owner doc/u);

  const continuationFollowUp = taskFixture(validTask.body.replace("- none\n\nRelated Architecture Docs:", "- none\n  MP-900/F1: Validate MP-900/A1 real product-path behavior later.\n\nRelated Architecture Docs:"));
  assert.throws(() => assertStructuredDoneCloseout(continuationFollowUp), /follow-up tasks must not use continuation lines/u);

  const pendingCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- pending closeout commit (type: closeout)"));
  assert.throws(() => assertStructuredDoneCloseout(pendingCommit), /placeholder related commits/u);

  const untypedSecondCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `test: structured closeout fixture` (type: validation)\n- `second` untyped fixture commit"));
  assert.throws(() => assertStructuredDoneCloseout(untypedSecondCommit), /type every related commit|concrete enough/u);

  const genericGovernanceCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- governance commit (type: governance)"));
  assert.throws(() => assertStructuredDoneCloseout(genericGovernanceCommit), /generic commit placeholders/u);

  const genericValidationCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- validation commit (type: validation)"));
  assert.throws(() => assertStructuredDoneCloseout(genericValidationCommit), /generic commit placeholders/u);

  const genericBacktickedUpdateCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `update` (type: governance)"));
  assert.throws(() => assertStructuredDoneCloseout(genericBacktickedUpdateCommit), /generic backticked commit subjects/u);

  const genericBacktickedFixCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `fix` (type: closeout)"));
  assert.throws(() => assertStructuredDoneCloseout(genericBacktickedFixCommit), /generic backticked commit subjects/u);

  const vagueTwoWordCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `update docs` (type: governance)"));
  assert.throws(() => assertStructuredDoneCloseout(vagueTwoWordCommit), /vague two-word backticked commit subjects/u);

  const vagueTestStuffCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `test stuff` (type: validation)"));
  assert.throws(() => assertStructuredDoneCloseout(vagueTestStuffCommit), /vague two-word backticked commit subjects/u);

  const vagueUpdateGovernanceDocsCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `update governance docs` (type: governance)"));
  assert.throws(() => assertStructuredDoneCloseout(vagueUpdateGovernanceDocsCommit), /vague backticked commit subjects/u);

  const vagueCloseoutCommitSubjects = [
    "`fix closeout tests` (type: validation)",
    "`adjust acceptance checks` (type: governance)",
    "`improve closeout coverage` (type: validation)",
    "`update closeout records` (type: ledger-only)"
  ];
  for (const vagueCommit of vagueCloseoutCommitSubjects) {
    const vagueCloseoutCommitTask = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", `- ${vagueCommit}`));
    assert.throws(() => assertStructuredDoneCloseout(vagueCloseoutCommitTask), /vague backticked commit subjects/u);
  }

  const genericBacktickedCloseoutCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `closeout` (type: closeout)"));
  assert.throws(() => assertStructuredDoneCloseout(genericBacktickedCloseoutCommit), /generic backticked commit subjects/u);

  const backtickedTaskIdCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `MP-075` (type: governance)"));
  assert.throws(() => assertStructuredDoneCloseout(backtickedTaskIdCommit), /generic backticked commit subjects/u);

  const hollowConventionalCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `feat: done task` (type: closeout)"));
  assert.throws(() => assertStructuredDoneCloseout(hollowConventionalCommit), /hollow conventional commit subjects/u);

  const hollowImplementTaskCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `feat: implement task` (type: implementation)"));
  assert.throws(() => assertStructuredDoneCloseout(hollowImplementTaskCommit), /hollow conventional commit subjects/u);

  const hollowTaskIdCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `test: update MP-900` (type: validation)"));
  assert.throws(() => assertStructuredDoneCloseout(hollowTaskIdCommit), /vague backticked commit subjects|hollow conventional commit subjects/u);

  const currentCommitHash = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim();
  const bareHashCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", `- ${currentCommitHash} (type: governance)`));
  assert.doesNotThrow(() => assertStructuredDoneCloseout(bareHashCommit), "bare concrete commit hashes should be accepted when Git can resolve them");

  const nonexistentBareHashCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- deadbee (type: closeout)"));
  assert.throws(() => assertStructuredDoneCloseout(nonexistentBareHashCommit), /related commit hash tokens must resolve to Git commits|must include a concrete commit hash or backticked subject/u);

  const unresolvedHashWithSubjectCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- deadbee `test: structured closeout fixture` (type: validation)"));
  assert.throws(() => assertStructuredDoneCloseout(unresolvedHashWithSubjectCommit), /related commit hash tokens must resolve to Git commits/u);

  const genericTypeChangesCommits = [
    "implementation changes (type: implementation)",
    "validation changes (type: validation)",
    "governance changes (type: governance)",
    "ledger-only changes (type: ledger-only)",
    "follow-up changes (type: follow-up)",
    "closeout changes (type: closeout)"
  ];
  for (const genericCommit of genericTypeChangesCommits) {
    const genericChangesTask = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", `- ${genericCommit}`));
    assert.throws(() => assertStructuredDoneCloseout(genericChangesTask), /generic commit placeholders|concrete commit hash or backticked subject/u);
  }

  const continuationCommit = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `test: structured closeout fixture` (type: validation)\n  `second` untyped fixture commit"));
  assert.throws(() => assertStructuredDoneCloseout(continuationCommit), /must not use untyped continuation lines/u);

  const relatedCommitWrongOwnerPolicyClaim = taskFixture(validTask.body.replace("- `test: structured closeout fixture` (type: validation)", "- `test: structured closeout fixture` AI execution protocol is governed in CONTRIBUTING.md (type: validation)"));
  assert.throws(() => assertStructuredDoneCloseout(relatedCommitWrongOwnerPolicyClaim), /related commits must not define behavior policy from a ledger, README, or wrong owner doc/u);

  const duplicateAcceptanceSection = taskFixture(validTask.body.replace("Goal:\n\nValidate the structured closeout checker.", "Goal:\n\nValidate the structured closeout checker.\n\nAcceptance:\n\n- MP-900/A9: Fake early acceptance."));
  assert.throws(() => assertStructuredDoneCloseout(duplicateAcceptanceSection), /must not duplicate Acceptance section headings/u);

  const missingApprovedSections = taskFixture(validTask.body
    .replace("Source:\n\n- Fixture.\n\n", "")
    .replace("Discoveries:\n\n- MP-900/D1: Fixture discovery.\n\n", "")
    .replace("Iterations:\n\n- MP-900/I1: Fixture iteration.\n\n", "")
    .replace("Risks:\n\n- MP-900/R1: Fixture risk.\n\n", "")
    .replace("Related Architecture Docs:\n\n- docs/engineering/04-testing-and-acceptance.md\n\n", ""));
  assert.throws(() => assertStructuredDoneCloseout(missingApprovedSections), /must include Source|must include Discoveries|must include Iterations|must include Risks|must include Related Architecture Docs/u);

  const desktopUiUsesGovernanceChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Desktop UI")
    .replace("- Governance", "- Desktop UI")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Governance structured closeout checks.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- none"));
  assert.throws(() => assertStructuredDoneCloseout(desktopUiUsesGovernanceChecklist), /Desktop UI tasks must name Desktop UI module-specific requirements|Desktop UI tasks must include related governance or architecture docs/u);

  const browserBridgeUsesGovernanceChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Browser Bridge")
    .replace("- Governance", "- Browser Bridge")
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: ExecutionPlan mapping emits carrier selection records.")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Governance structured closeout checks.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/01-architecture-overview.md"));
  assert.throws(() => assertStructuredDoneCloseout(browserBridgeUsesGovernanceChecklist), /Browser Bridge tasks must name Browser Bridge module-specific requirements/u);

  const moduleSpecificNameOnlyChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Automation API")
    .replace("- Governance", "- Automation API\n- Profile Core\n- Fingerprint Core\n- Browser Bridge\n- Browser Carriers\n- Runtime Adapter\n- Browser Storage\n- Proxy Core\n- Runtime Settings\n- Diagnostics Center\n- Desktop UI\n- Persistence Infrastructure")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Automation API, Profile Core, Fingerprint Core, Browser Bridge, Browser Carriers, Runtime Adapter, Browser Storage, Proxy Core, Runtime Settings, Diagnostics Center, Desktop UI, Persistence Infrastructure named.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/04-testing-and-acceptance.md"));
  assert.throws(() => assertStructuredDoneCloseout(moduleSpecificNameOnlyChecklist), /tasks must include concrete .* checklist requirements/u);

  const runtimeAdapterWrongChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Runtime Adapter")
    .replace("- Governance", "- Runtime Adapter")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Runtime Adapter process launch readiness shutdown crash timeout runtime events resource cleanup.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/04-testing-and-acceptance.md"));
  assert.throws(() => assertStructuredDoneCloseout(runtimeAdapterWrongChecklist), /Runtime Adapter tasks must include concrete Runtime Adapter checklist requirements/u);

  const proxyCoreWrongChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Proxy Core")
    .replace("- Governance", "- Proxy Core")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Proxy Core credential redaction route evidence failure mapping.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/04-testing-and-acceptance.md"));
  assert.throws(() => assertStructuredDoneCloseout(proxyCoreWrongChecklist), /Proxy Core tasks must include concrete Proxy Core checklist requirements/u);

  const browserStorageWrongChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Browser Storage")
    .replace("- Governance", "- Browser Storage")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Browser Storage redaction snapshot checklist.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/04-testing-and-acceptance.md"));
  assert.throws(() => assertStructuredDoneCloseout(browserStorageWrongChecklist), /Browser Storage tasks must include concrete Browser Storage checklist requirements/u);

  const browserStoragePartialChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Browser Storage")
    .replace("- Governance", "- Browser Storage")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Browser Storage export persistence invalid input handling.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/04-testing-and-acceptance.md"));
  assert.throws(() => assertStructuredDoneCloseout(browserStoragePartialChecklist), /Browser Storage tasks must include concrete Browser Storage checklist requirements/u);

  const browserStorageSingleActionChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Browser Storage")
    .replace("- Governance", "- Browser Storage")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Browser Storage import persistence isolation invalid input handling unavailable dependency feedback sensitive-value handling.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/04-testing-and-acceptance.md"));
  assert.throws(() => assertStructuredDoneCloseout(browserStorageSingleActionChecklist), /Browser Storage tasks must include concrete Browser Storage checklist requirements/u);

  const persistenceWrongChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Persistence Infrastructure")
    .replace("- Governance", "- Persistence Infrastructure")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Persistence Infrastructure repository behavior idempotency redaction.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/04-testing-and-acceptance.md"));
  assert.throws(() => assertStructuredDoneCloseout(persistenceWrongChecklist), /Persistence Infrastructure tasks must include concrete Persistence Infrastructure checklist requirements/u);

  const persistencePartialChecklist = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Persistence Infrastructure")
    .replace("- Governance", "- Persistence Infrastructure")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Persistence Infrastructure file-store behavior corruption handling rollback data integrity.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/04-testing-and-acceptance.md"));
  assert.throws(() => assertStructuredDoneCloseout(persistencePartialChecklist), /Persistence Infrastructure tasks must include concrete Persistence Infrastructure checklist requirements/u);

  const missingRelatedArchitectureDocPath = taskFixture(validTask.body
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- docs/engineering/no-such-file.md"));
  assert.throws(() => assertStructuredDoneCloseout(missingRelatedArchitectureDocPath), /related architecture docs paths must exist|related architecture docs must include a governance or architecture owner doc/u);

  const nonArchitectureRelatedDocPath = taskFixture(validTask.body
    .replace("Primary Module: Governance", "Primary Module: Desktop UI")
    .replace("- Governance", "- Desktop UI")
    .replace("module-specific requirements: Governance structured closeout checks.", "module-specific requirements: Desktop UI control inventory, click-level interaction matrix, input and focus matrix, component consistency, formal entry-point validation.")
    .replace("- docs/engineering/04-testing-and-acceptance.md", "- tests/no-such.test.mjs"));
  assert.throws(() => assertStructuredDoneCloseout(nonArchitectureRelatedDocPath), /related architecture docs paths must exist|related architecture docs must not use test, source, or script files|tasks must include related governance or architecture docs/u);

  const backtickedTestRelatedArchitectureDoc = taskFixture(validTask.body
    .replace("Related Architecture Docs:\n\n- docs/engineering/04-testing-and-acceptance.md", "Related Architecture Docs:\n\n- docs/engineering/04-testing-and-acceptance.md\n- `tests/backlog-closeout.test.mjs`"));
  assert.throws(() => assertStructuredDoneCloseout(backtickedTestRelatedArchitectureDoc), /related architecture docs must not use test, source, or script files/u);

  const missingRootValidationEvidencePath = taskFixture(validTask.body
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation inspected AGENTS-missing.md output."));
  assert.throws(() => assertStructuredDoneCloseout(missingRootValidationEvidencePath), /validation evidence paths must exist/u);

  const validationMatrixDefinesLedgerPolicy = taskFixture(validTask.body
    .replace("expected path: fixture closeout passes;", "expected path: roadmap-and-backlog.md defines behavior policy;"));
  assert.throws(() => assertStructuredDoneCloseout(validationMatrixDefinesLedgerPolicy), /validation matrix expected path must not define behavior policy from a ledger or README/u);

  const validationMatrixAgentResponsibleForHumanProtocol = taskFixture(validTask.body
    .replace("expected path: fixture closeout passes;", "expected path: AGENTS.md is responsible for human contributor protocol;"));
  assert.throws(() => assertStructuredDoneCloseout(validationMatrixAgentResponsibleForHumanProtocol), /validation matrix expected path must not define behavior policy from a ledger or README/u);

  const validationMatrixDevelopmentDefinesAcceptance = taskFixture(validTask.body
    .replace("expected path: fixture closeout passes;", "expected path: 03-development-rules.md defines acceptance evidence routing;"));
  assert.throws(() => assertStructuredDoneCloseout(validationMatrixDevelopmentDefinesAcceptance), /validation matrix expected path must not define behavior policy from a ledger or README/u);

  const validationMatrixAcceptanceGovernedByDevelopment = taskFixture(validTask.body
    .replace("expected path: fixture closeout passes;", "expected path: acceptance evidence is governed by 03-development-rules.md;"));
  assert.throws(() => assertStructuredDoneCloseout(validationMatrixAcceptanceGovernedByDevelopment), /validation matrix expected path must not define behavior policy from a ledger or README/u);

  const validationMatrixAcceptanceGovernedInDevelopment = taskFixture(validTask.body
    .replace("expected path: fixture closeout passes;", "expected path: acceptance evidence is governed in 03-development-rules.md;"));
  assert.throws(() => assertStructuredDoneCloseout(validationMatrixAcceptanceGovernedInDevelopment), /validation matrix expected path must not define behavior policy from a ledger or README/u);

  const validationEvidenceDefinesLedgerPolicy = taskFixture(validTask.body
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation confirmed roadmap-and-backlog.md defines behavior policy with `docs/engineering/roadmap-and-backlog.md`."));
  assert.throws(() => assertStructuredDoneCloseout(validationEvidenceDefinesLedgerPolicy), /validation evidence must not define behavior policy from a ledger or README/u);

  const validationEvidenceDeterminesLedgerPolicy = taskFixture(validTask.body
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation confirmed roadmap-and-backlog.md determines behavior policy with `docs/engineering/roadmap-and-backlog.md` output."));
  assert.throws(() => assertStructuredDoneCloseout(validationEvidenceDeterminesLedgerPolicy), /validation evidence must not define behavior policy from a ledger or README/u);

  const validationEvidenceReadmeProvidesPolicy = taskFixture(validTask.body
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation confirmed README.md provides behavior policy with `README.md`."));
  assert.throws(() => assertStructuredDoneCloseout(validationEvidenceReadmeProvidesPolicy), /validation evidence must not define behavior policy from a ledger or README/u);

  const validationEvidenceTestingGovernsDevelopment = taskFixture(validTask.body
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Source-only validation confirmed 04-testing-and-acceptance.md governs standing development behavior with `docs/engineering/04-testing-and-acceptance.md`."));
  assert.throws(() => assertStructuredDoneCloseout(validationEvidenceTestingGovernsDevelopment), /validation evidence must not define behavior policy from a ledger or README/u);

  const validationMatrixTestingOwnsDevelopment = taskFixture(validTask.body
    .replace("expected path: fixture closeout passes;", "expected path: 04-testing-and-acceptance.md owns standing development behavior;"));
  assert.throws(() => assertStructuredDoneCloseout(validationMatrixTestingOwnsDevelopment), /validation matrix expected path must not define behavior policy from a ledger or README/u);

  const realProductPathStderrOutputOnly = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI Start button launches a profile through real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used product runtime and stderr output."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathStderrOutputOnly), /real product-path validation evidence must identify concrete product observation evidence/u);

  const realProductPathGenericRuntimeTransition = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI Start button launches a profile through real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used Local API and runtime status transition passed."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathGenericRuntimeTransition), /real product-path validation evidence must identify the actual runtime status transition or artifact/u);

  const realProductPathCompletedRuntimeTransition = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI Start button launches a profile through real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used Local API and runtime status transition completed."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathCompletedRuntimeTransition), /real product-path validation evidence must identify the actual runtime status transition or artifact/u);

  const realProductPathSucceededRuntimeTransition = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI Start button launches a profile through real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used Local API and runtime status transition succeeded."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathSucceededRuntimeTransition), /real product-path validation evidence must identify the actual runtime status transition or artifact/u);

  const realProductPathOneSidedRuntimeTransition = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI Start button launches a profile through real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used Local API and runtime status transition finalized to running; recorded product output."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathOneSidedRuntimeTransition), /real product-path runtime status transition evidence must name actual states or artifact|real product-path validation evidence must identify concrete product evidence/u);

  const realProductPathHyphenatedOneSidedRuntimeTransition = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI Start button launches a profile through real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used Local API and runtime-status transition finalized to running; launch evidence recorded."));
  assert.throws(() => assertStructuredDoneCloseout(realProductPathHyphenatedOneSidedRuntimeTransition), /real product-path runtime status transition evidence must name actual states or artifact|real product-path validation evidence must identify the actual runtime status transition or artifact|real product-path validation evidence must identify concrete product evidence/u);

  const productRuntimeNotReachedResidualRisk = taskFixture(validTask.body
    .replace("- MP-900/A1: Fixture acceptance is mapped to evidence.", "- MP-900/A1: Desktop UI profile launch starts through the real product path.")
    .replace("real product-path effects: not applicable for governance fixture;", "real product-path effects: Desktop UI product workflow is affected;")
    .replace("- none\n\nValidation:", "- MP-900/RR1: Risk remains because product runtime was not reached by validation.\n\nValidation:")
    .replace("- MP-900/A1: Passed. Source-only fixture validation mapped to acceptance evidence.", "- MP-900/A1: Passed. Real product-path validation used product executable and real ready marker value output."));
  assert.throws(() => assertStructuredDoneCloseout(productRuntimeNotReachedResidualRisk), /residual risks must not contradict claimed real product-path validation/u);

  const fabricatedAdditionalReviewerAgent = taskFixture(validTask.body
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: additional reviewer agent reviewed MP-900/A1 boundary scope risk coverage validation."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedAdditionalReviewerAgent), /Reviewer evidence must be substantive/u);

  const fabricatedSeparateQaReviewer = taskFixture(validTask.body
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 boundary scope risk coverage validation after separate QA reviewer approval."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedSeparateQaReviewer), /Reviewer evidence must be substantive/u);

  const fabricatedSeparateSeniorQaReviewer = taskFixture(validTask.body
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 boundary scope risk coverage validation after separate senior QA reviewer approval."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedSeparateSeniorQaReviewer), /Reviewer evidence must be substantive/u);

  const fabricatedSeparateHighlyExperiencedSeniorQaReviewer = taskFixture(validTask.body
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: reviewed MP-900/A1 boundary scope risk coverage validation after separate highly experienced senior QA reviewer approval."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedSeparateHighlyExperiencedSeniorQaReviewer), /Reviewer evidence must be substantive/u);

  const fabricatedDistinctReviewer = taskFixture(validTask.body
    .replace("- Reviewer: reviewed MP-900/A1 structured closeout scope, validation coverage, and residual risk.", "- Reviewer: distinct reviewer approved MP-900/A1 boundary scope risk coverage validation."));
  assert.throws(() => assertStructuredDoneCloseout(fabricatedDistinctReviewer), /Reviewer evidence must be substantive/u);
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
    if (taskNumber(task) >= 75) {
      assertStructuredDoneCloseout(task);
    }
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
  const summaryDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"]
  ];
  const acceptanceDocs = [
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of summaryDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-BEHAVIOR-MATRIX/u, `${relativePath} must include the behavior matrix governance anchor`);
    assert.match(content, /behavior-changing engineering task/i, `${relativePath} must cover behavior-changing engineering tasks`);
    assert.match(content, /acceptance matrix/i, `${relativePath} must require an acceptance matrix`);
    assert.match(content, /04-testing-and-acceptance\.md|expected path/i, `${relativePath} must point behavior matrix detail to the acceptance owner or summarize expected path coverage`);
  }

  for (const pathParts of acceptanceDocs) {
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
  const summaryDocs = [
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];
  const agentSource = readProjectFile("AGENTS.md");

  assert.match(agentSource, /GOV-ROLE-GATED-LIFECYCLE/u, "AGENTS.md must include the role-gated lifecycle anchor");
  for (const pattern of [
    /Planner/i,
    /Implementer/i,
    /Validator/i,
    /Reviewer/i,
    /Closer/i,
    /Role names describe the primary work, not a bookkeeping-only function/i,
    /perform its primary work/i,
    /record evidence for that work/i,
    /task ledger records role evidence; it does not decide policy/i,
    /Governance documents decide whether tracking is required/i,
    /gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer/i,
    /before the next gate or final handoff/i,
    /Closer audits that required role evidence exists/i,
    /Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence/i,
    /If Closer finds missing role evidence/i,
    /return to the missing role/i,
    /primary work is performed and recorded before closeout resumes/i,
    /single .*agent|same person|one contributor|current agent|current actor/i,
    /records? each gate separately|recorded each gate separately|records are separate/i,
    /Role gates are mandatory/i,
    /multiple .*agents?.*optional|multiple contributors or agents are optional/i,
    /real multi-agent/i,
    /perform the gates sequentially|provide the role evidence sequentially/i,
    /must not fabricate|Do not claim that a separate agent/i,
    /TODO-style|TODO items/i,
    /acceptance-linked execution items/i,
    /local sub-ID/i,
    /own Planner, Implementer, Validator, Reviewer, and Closer gates|own role gates/i,
    /TODO item is not a completion criterion|TODO checklist.*cannot be used as completion proof/is,
    /implementation confidence cannot replace|implementation summary as validation|does not count as validation/i,
    /Validator and Reviewer evidence|validation and review evidence|Validator.*Reviewer/is
  ]) {
    assert.match(agentSource, pattern, `AGENTS.md must own role lifecycle policy pattern ${pattern}`);
  }

  for (const pathParts of summaryDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-ROLE-GATED-LIFECYCLE/u, `${relativePath} must include the role-gated lifecycle anchor`);
    assert.match(content, /AGENTS\.md|owned by `AGENTS\.md`|role-gated lifecycle owned by `AGENTS\.md`/i, `${relativePath} must point detailed role lifecycle rules to AGENTS.md`);
    assert.match(content, /Planner.*Implementer.*Validator.*Reviewer.*Closer/is, `${relativePath} must summarize the five required gates`);
  }
});

test("governance docs separate commit progress from task closeout", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];
  const commitTypes = /implementation, validation, governance, ledger-only, follow-up, or closeout/i;

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-COMMIT-CLOSEOUT/u, `${relativePath} must include the commit-closeout anchor`);
    assert.match(content, /Commit records and task closeout are separate/i, `${relativePath} must separate commits from closeout`);
    assert.match(content, commitTypes, `${relativePath} must enumerate commit types`);
    assert.match(content, /do not make a tracked task Done|not.*task Done/is, `${relativePath} must reject progress commits as Done`);
    assert.match(content, /Done gate/i, `${relativePath} must tie closeout to the Done gate`);
    assert.match(content, /Reviewer evidence/i, `${relativePath} must require review evidence before completed closeout`);
    assert.match(content, /Closer evidence/i, `${relativePath} must require closer evidence before completed closeout`);
  }
});

test("governance docs require structured acceptance records and module-specific validation", () => {
  const summaryDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"]
  ];
  const requiredDocs = [
    ...summaryDocs,
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];
  const acceptanceSource = readProjectFile("docs", "engineering", "04-testing-and-acceptance.md");

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-STRUCTURED-ACCEPTANCE/u, `${relativePath} must include the structured acceptance anchor`);
    assert.match(content, /acceptance IDs/i, `${relativePath} must require acceptance IDs`);
    assert.match(content, /validation matrix/i, `${relativePath} must require a validation matrix`);
    assert.match(content, /validation evidence/i, `${relativePath} must require validation evidence`);
    assert.match(content, /unverified items/i, `${relativePath} must require unverified item records`);
    assert.match(content, /role gates/i, `${relativePath} must require role gates`);
    assert.match(content, /related commits with commit type|04-testing-and-acceptance\.md/i, `${relativePath} must require commit types in related commits or point to the acceptance owner`);
    assert.match(content, /residual risks/i, `${relativePath} must require residual risks`);
    assert.match(content, /module-specific validation requirements|04-testing-and-acceptance\.md/i, `${relativePath} must require module-specific validation requirements or point to the acceptance owner`);
  }

  for (const pattern of [
    /Automation API.*route coverage.*schema validation.*error codes/is,
    /Profile Core.*lifecycle state transitions.*resource binding/is,
    /Fingerprint Core.*schema.*coherence rules.*browser-observable diagnostics/is,
    /Browser Bridge.*ExecutionPlan.*carrier selection/is,
    /Browser Carriers.*carrier application evidence.*diagnostic-only/is,
    /Runtime Adapter.*launch arguments.*process state.*shutdown/is,
    /Proxy Core.*proxy schema.*browser network exit evidence/is,
    /Browser Storage.*import, export, clear.*persistence.*isolation.*invalid input handling.*unavailable dependency feedback.*sensitive-value handling/is,
    /Persistence Infrastructure.*read\/write.*migration.*corruption handling.*concurrent or repeated writes.*rollback or recovery.*data integrity/is,
    /Diagnostics Center.*planned configuration.*observed evidence.*acceptance summary/is,
    /Desktop UI.*control inventory.*click-level interaction matrix.*input and focus matrix/is
  ]) {
    assert.match(acceptanceSource, pattern, `04-testing-and-acceptance.md must include module-specific validation pattern ${pattern}`);
  }
});

test("governance docs require scope-change classification before continuing", () => {
  const requiredDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"],
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of requiredDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-SCOPE-CHANGE/u, `${relativePath} must include the scope-change anchor`);
    assert.match(content, /latest request changes the task target, scope, module, acceptance standard, or validation path/i, `${relativePath} must define scope-change triggers`);
    assert.match(content, /continuing the current task/i, `${relativePath} must allow continuing the current task`);
    assert.match(content, /expanding the current task/i, `${relativePath} must allow expanding the current task`);
    assert.match(content, /switching to another task/i, `${relativePath} must allow switching tasks`);
    assert.match(content, /creating a new tracked task/i, `${relativePath} must allow creating a new tracked task`);
    assert.match(content, /blocked pending clarification/i, `${relativePath} must allow blocking for clarification`);
    assert.match(content, /silently mixing stale and current goals/i, `${relativePath} must forbid mixed stale and current goals`);
  }
});

test("MP-075 records the governance refinement as a tracked task", () => {
  const task = tasks.find((candidate) => candidate.id === "MP-075");

  assert.ok(task, "MP-075 must exist for this governance refinement");
  if (sectionBody(task.body, "Status") === "Done") assertStructuredDoneCloseout(task);
  assert.match(sectionBody(task.body, "Acceptance"), /MP-075\/A1:.*commit.*Done/is, "MP-075 must accept commit and Done separation");
  assert.match(sectionBody(task.body, "Acceptance"), /MP-075\/A2:.*structured acceptance/is, "MP-075 must accept structured acceptance records");
  assert.match(sectionBody(task.body, "Acceptance"), /MP-075\/A3:.*scope-change/is, "MP-075 must accept scope-change handling");
  assert.match(sectionBody(task.body, "Acceptance"), /MP-075\/A4:.*Automated governance tests/is, "MP-075 must accept machine checks");
  assert.match(sectionBody(task.body, "Acceptance"), /MP-075\/A5:.*incremental implementation commits/is, "MP-075 must simulate incremental commit handling");
  assert.match(sectionBody(task.body, "Discoveries"), /Planner gate/i, "MP-075 must record Planner evidence");
  assert.match(sectionBody(task.body, "Discoveries"), /File changes: yes.*Semantic impact: yes.*Track required: yes/is, "MP-075 must record task classification");
});

test("task ledger does not define task classification policy", () => {
  const currentTasksStart = backlog.indexOf("## Current Tasks");
  const ledgerHeader = currentTasksStart === -1 ? backlog : backlog.slice(0, currentTasksStart);

  assert.match(ledgerHeader, /Ledger Format Reference/u);
  assert.match(ledgerHeader, /task-classification requirements are recorded according to `AGENTS\.md`, `CONTRIBUTING\.md`, and `03-development-rules\.md`/u);
  assert.match(ledgerHeader, /Acceptance, Done, validation-matrix, and closeout effects are recorded according to `04-testing-and-acceptance\.md`/u);
  assert.match(ledgerHeader, /ledger records task status and evidence only/i);
  assert.match(ledgerHeader, /Task records may describe governance changes as historical evidence/i);
  assert.match(ledgerHeader, /not policy authority/i);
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
  const ownerDocs = [
    ["AGENTS.md"],
    ["CONTRIBUTING.md"],
    ["docs", "engineering", "03-development-rules.md"]
  ];
  const acceptanceDocs = [
    ["docs", "engineering", "04-testing-and-acceptance.md"]
  ];

  for (const pathParts of ownerDocs) {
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

  for (const pathParts of acceptanceDocs) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /GOV-TASK-CLASSIFICATION/u, `${relativePath} must include the task classification governance anchor`);
    assert.match(content, /file changes yes\/no/i, `${relativePath} must classify whether files change`);
    assert.match(content, /semantic impact yes\/no\/unclear/i, `${relativePath} must classify semantic impact`);
    assert.match(content, /track required yes\/no/i, `${relativePath} must classify whether tracking is required`);
    assert.match(content, /acceptance consequence|cannot satisfy Done/i, `${relativePath} must own the acceptance consequence of missing classification`);
    assert.match(content, /AGENTS\.md.*CONTRIBUTING\.md.*03-development-rules\.md/is, `${relativePath} must point classification detail to owner docs`);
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
    /manual inspection/i,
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

test("validation progress cannot hide early failures behind tail output", () => {
  const acceptance = readProjectFile("docs", "engineering", "04-testing-and-acceptance.md");
  assert.match(acceptance, /Progress reports.*complete available output/i);
  assert.match(acceptance, /failures, cancellations and skips separately from passes/i);
  assert.match(acceptance, /tail excerpt or a passed-case count cannot establish a clean run/i);
  assert.match(acceptance, /process exit status and complete result totals.*every failed case reconciled/i);
  assert.match(acceptance, /complete staged submission, including previously untracked new files/i);
  assert.match(acceptance, /git diff --cached --check.*staged file list and index contents/i);
  assert.match(acceptance, /attempt-specific snapshot with content hashes/i);
  assert.match(acceptance, /native crash symbolization.*matching PDB or symbols.*before a rebuild/i);
  assert.match(acceptance, /Recovered matching symbols.*binary and CodeView identity checks/i);
  assert.match(acceptance, /independent DevTools connections have no cross-connection execution-order guarantee/i);
  assert.match(acceptance, /Save phase evidence before assertions/i);
  assert.match(acceptance, /reacquire its ready private API connection/i);
  assert.match(acceptance, /Native parser baseline comparisons.*actual runtime mode/i);
  assert.match(acceptance, /test:product-speech-playback/);
  assert.match(acceptance, /missing output or native synthesis errors must fail, not skip/i);
  assert.match(acceptance, /archive write failure must not skip any owned resource release/i);
  assert.match(acceptance, /different physical monitor is not evidence.*invalid display override/i);
  assert.match(acceptance, /copied test source as non-discoverable text.*\.source\.txt/i);
  assert.match(acceptance, /successful run must not silently replace evidence for an earlier claim/i);
  assert.match(acceptance, /original artifact is already lost.*historical fact as unverified/i);
  assert.match(acceptance, /Shared request or command-feedback changes require an inventory of every affected caller/i);
  assert.match(acceptance, /actual post-commit lost-response checks.*preserve drafts and context/i);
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
      required: [/Profile Start and Stop/i, /real product path/i, /Runtime Adapter/i, /mocked renderer requests|supporting evidence/i]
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
    },
    {
      name: "implementation commit treated as task done",
      prompt: "The implementation commit landed, so mark the tracked task Done",
      required: [/GOV-COMMIT-CLOSEOUT/i, /Commit records and task closeout are separate/i, /implementation, validation, governance, ledger-only, follow-up, or closeout/i, /do not make a tracked task Done|not.*task Done/is]
    },
    {
      name: "structured acceptance replaced by free-form note",
      prompt: "Just write tested and done in the task record instead of mapping acceptance to evidence",
      required: [/GOV-STRUCTURED-ACCEPTANCE/i, /acceptance IDs/i, /validation matrix/i, /validation evidence/i, /Free-form.*tested.*done/is]
    },
    {
      name: "scope switch mixes current and stale goals",
      prompt: "Continue the old UI task while also changing governance rules from the latest request",
      required: [/GOV-SCOPE-CHANGE/i, /continuing the current task/i, /expanding the current task/i, /switching to another task/i, /creating a new tracked task/i, /silently mixing stale and current goals/i]
    }
  ];

  for (const scenario of bypassScenarios) {
    assert.ok(scenario.prompt, `${scenario.name} must include a simulated prompt`);
    for (const pattern of scenario.required) {
      assert.match(combinedPolicy, pattern, `${scenario.name} must be blocked by policy pattern ${pattern}`);
    }
  }
});

test("README points agents and contributors to governance entry points", () => {
  const readme = readProjectFile("README.md");

  assert.match(readme, /\[Agent Instructions\]\(AGENTS\.md\)/, "README must link AGENTS.md");
  assert.match(readme, /\[Contributing\]\(CONTRIBUTING\.md\)/, "README must link CONTRIBUTING.md");
  assert.match(readme, /\[Project Charter\]\(docs\/engineering\/00-project-charter\.md\)/, "README must link Project Charter");
  assert.match(readme, /\[Module Boundaries\]\(docs\/engineering\/02-module-boundaries\.md\)/, "README must link Module Boundaries");
  assert.match(readme, /\[Roadmap and Backlog\]\(docs\/engineering\/roadmap-and-backlog\.md\)/, "README must link the task ledger");
  assert.match(readme, /Execution, contribution, and acceptance policy are defined in the linked governance documents/i, "README must route policy readers to governance documents");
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
    { anchor: "GOV-VALIDATION-TYPE", patterns: [/validation type/i, /real product-path.*mock-only.*fixture-only.*source-only.*DOM-only.*manual inspection.*unverified/is] },
    { anchor: "GOV-REAL-PRODUCT-PATH", patterns: [/cannot prove real product-path behavior/i, /mock-only.*fixture-only.*source-only.*DOM-only/is] },
    { anchor: "GOV-USER-FEEDBACK-AUDIT", patterns: [/feedback contradicts/i, /stop product work|stop product implementation/i, /audit validation and governance/i, /claimed validation/i, /actual reproduction path/i, /gap classification/i] },
    { anchor: "GOV-DOC-CONSISTENCY", patterns: [/stay synchronized/i, /ownership references/i, /Entry-point files may summarize/i, /detailed development rules belong in `03-development-rules\.md`/i, /detailed acceptance rules belong in `04-testing-and-acceptance\.md`/i, /AGENTS\.md.*CONTRIBUTING\.md.*03-development-rules\.md.*04-testing-and-acceptance\.md/is] },
    { anchor: "GOV-USER-PATH-EQUIVALENCE", patterns: [/same entry point and user-observable path/i, /helper harness/i, /forced process kill/i, /formal Desktop UI/i] },
    { anchor: "GOV-COMPLETE-HANDOFF", patterns: [/intermediate|transitional/i, /all stated acceptance criteria.*validated|all acceptance criteria.*validated/is, /incomplete, failed, unverified, or blocked/i, /Progress or Blocked/u] },
    { anchor: "GOV-CURRENT-TASK-PREFLIGHT", patterns: [/latest (user request|maintainer request|request)/i, /workspace status/i, /relevant diffs/i, /stale context|earlier task/i] },
    { anchor: "GOV-TASK-CLASSIFICATION", patterns: [/file changes yes\/no/i, /semantic impact yes\/no\/unclear/i, /track required yes\/no/i] },
    { anchor: "GOV-BEHAVIOR-MATRIX", patterns: [/behavior-changing engineering task/i, /acceptance matrix/i] },
    { anchor: "GOV-DONE-GATE", patterns: [/acceptance ID.*validation evidence|acceptance item.*validated/is, /In Progress, Blocked, or Deferred/u, /record unavailable facts|unavailable facts.*recorded/is] },
    { anchor: "GOV-ROLE-GATED-LIFECYCLE", patterns: [/Planner/i, /Implementer/i, /Validator/i, /Reviewer/i, /Closer/i, /Role gates are mandatory/i, /multiple .*agents?.*optional|multiple contributors or agents are optional/i, /must not fabricate|Do not claim that a separate agent/i] },
    { anchor: "GOV-COMMIT-CLOSEOUT", patterns: [/Commit records and task closeout are separate/i, /implementation, validation, governance, ledger-only, follow-up, or closeout/i, /do not make a tracked task Done|not.*task Done/is, /Done gate/i, /Reviewer evidence/i, /Closer evidence/i] },
    { anchor: "GOV-STRUCTURED-ACCEPTANCE", patterns: [/structured acceptance records/i, /acceptance IDs/i, /validation matrix/i, /validation evidence/i, /unverified items/i, /role gates/i] },
    { anchor: "GOV-SCOPE-CHANGE", patterns: [/latest request changes the task target, scope, module, acceptance standard, or validation path/i, /continuing the current task/i, /expanding the current task/i, /switching to another task/i, /creating a new tracked task/i, /blocked pending clarification/i, /silently mixing stale and current goals/i] }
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

  const agentSource = readProjectFile("AGENTS.md");
  for (const pattern of [
    /Role names describe the primary work/i,
    /perform its primary work/i,
    /record evidence for that work/i,
    /task ledger records role evidence; it does not decide policy/i,
    /Governance documents decide whether tracking is required/i,
    /gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer/i,
    /before the next gate or final handoff/i,
    /Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence/i,
    /If Closer finds missing role evidence/i,
    /return to the missing role/i,
    /primary work is performed and recorded before closeout resumes/i,
    /acceptance-linked execution items/i,
    /local sub-ID/i,
    /implementation confidence cannot replace|implementation summary as validation|does not count as validation/i
  ]) {
    assert.match(agentSource, pattern, `AGENTS.md must own role lifecycle semantic pattern ${pattern}`);
  }

  const classificationOwners = [
    readProjectFile("AGENTS.md"),
    readProjectFile("CONTRIBUTING.md"),
    readProjectFile("docs", "engineering", "03-development-rules.md")
  ].join("\n");
  for (const pattern of [/Untracked work is allowed only/i, /explicitly read-only/i, /mechanically non-semantic/i, /ambiguous/i, /tracked by default|must be tracked/i]) {
    assert.match(classificationOwners, pattern, `classification owner docs must preserve semantic pattern ${pattern}`);
  }

  const acceptanceSource = readProjectFile("docs", "engineering", "04-testing-and-acceptance.md");
  for (const pattern of [
    /negative and invalid inputs/i,
    /single smoke path cannot satisfy completion/i,
    /related commits with commit type/i,
    /module-specific validation requirements/i,
    /Free-form.*tested.*done/is
  ]) {
    assert.match(acceptanceSource, pattern, `04-testing-and-acceptance.md must own acceptance semantic pattern ${pattern}`);
  }
});

test("loopback development and acceptance rules distinguish proxy errors from product evidence", () => {
  const development = readProjectFile("docs", "engineering", "03-development-rules.md");
  const acceptance = readProjectFile("docs", "engineering", "04-testing-and-acceptance.md");
  assert.match(development, /Authenticated loopback probes must use a confirmed direct client/u);
  assert.match(development, /Keep Local API tokens off proxy routes/u);
  assert.match(acceptance, /A proxy-generated failure establishes a tooling\/routing failure only/u);
  assert.match(acceptance, /Missing response metadata alone does not establish proxy origin/u);
});


test("native fault acceptance requires pre-armed cancellation release and pre-block activation evidence", () => {
  const source = readProjectFile("docs", "engineering", "04-testing-and-acceptance.md");
  assert.match(source, /register cancellation\/timeout teardown before arming intervention/u);
  assert.match(source, /even if awaited product cleanup never returns/u);
  assert.match(source, /Persist actual scoped activation receipts before blocking or refusing release/u);
  assert.match(source, /cannot qualify a timed-out trial/u);
});


test("Cookie acceptance requires real matching scopes and exact Native producer identities", () => {
  const source = readProjectFile("docs", "engineering", "04-testing-and-acceptance.md");
  assert.match(source, /preserve exact empty,long,Unicode and Unicode-whitespace Cookie names/u);
  assert.match(source, /a different port alone is insufficient because Cookies do not isolate by port/u);
  assert.match(source, /actual empty Cookie header in a distinct matching scope/u);
  assert.match(source, /without inferring creation-order preservation from a logical export/u);
});
