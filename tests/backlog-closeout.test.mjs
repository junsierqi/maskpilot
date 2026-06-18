import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

function parseTasks(markdown) {
  const taskMatches = [...markdown.matchAll(/^### (MP-\d{3}) .+$/gm)];

  return taskMatches.map((match, index) => {
    const start = match.index;
    const end = index + 1 < taskMatches.length ? taskMatches[index + 1].index : markdown.length;
    return {
      id: match[1],
      body: markdown.slice(start, end)
    };
  });
}

function sectionBody(taskBody, title) {
  const match = taskBody.match(new RegExp(`^${title}:\\r?\\n\\r?\\n([\\s\\S]*?)(?=\\r?\\n[A-Z][A-Za-z ]+:|\\r?\\n### |$)`, "m"));
  return match ? match[1].trim() : "";
}

test("done backlog tasks have validation and related commit records", () => {
  const backlogPath = join(process.cwd(), "docs", "engineering", "roadmap-and-backlog.md");
  const backlog = readFileSync(backlogPath, "utf8");
  const doneTasks = parseTasks(backlog).filter((task) => /^Status: Done$/m.test(task.body));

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
