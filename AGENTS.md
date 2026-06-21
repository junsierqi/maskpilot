# Agent Instructions

This file is the first entry point for AI coding agents working in this repository.

## Authority

Follow this file before any other project-local guidance. If another project file conflicts with this file, stop and report the conflict instead of guessing.

This file is intentionally short and strict. It exists to keep future AI sessions aligned with the project architecture, module boundaries, and task ledger.

This file is mandatory execution policy, not background documentation. An agent must not treat these rules as optional guidance, memory hints, or task notes.

The agent must use this authority order:

1. `AGENTS.md`: mandatory AI execution protocol and stop conditions.
2. `docs/engineering/00-project-charter.md`: project purpose and non-negotiable product direction.
3. `docs/engineering/01-architecture-overview.md`: approved product flow and architecture path.
4. `docs/engineering/02-module-boundaries.md`: module ownership and forbidden cross-boundary behavior.
5. `docs/engineering/03-development-rules.md`: standing development rules.
6. `docs/engineering/04-testing-and-acceptance.md`: acceptance and validation rules.
7. `docs/engineering/roadmap-and-backlog.md`: task ledger only.

`roadmap-and-backlog.md` must never be used as the source of behavior policy. If a task record appears to define a new rule, promote the rule to the authoritative governance document before relying on it.

`AGENTS.md` and `CONTRIBUTING.md` are audience-specific entry points. AI agents enter through `AGENTS.md`; human contributors enter through `CONTRIBUTING.md`. Their first steps may differ, but shared mandatory behavior policy must stay synchronized through the `GOV-*` anchors and policy ownership rules.

## Policy Ownership

Use this ownership split when reading, changing, or applying governance:

- `AGENTS.md` owns AI execution protocol, required preflight, role-gated lifecycle, stop conditions, and closeout gates.
- `CONTRIBUTING.md` owns human contributor entry protocol and commit expectations.
- `docs/engineering/00-project-charter.md` owns product purpose, product priorities, non-goals, stable module vocabulary, and expansion policy.
- `docs/engineering/01-architecture-overview.md` owns the approved product path, responsibility chain, dependency direction, and forbidden architecture drift.
- `docs/engineering/02-module-boundaries.md` owns module data, lifecycle, validation, execution, and acceptance boundaries.
- `docs/engineering/03-development-rules.md` owns standing development behavior, implementation constraints, documentation rules, and governance failure handling.
- `docs/engineering/04-testing-and-acceptance.md` owns validation types, acceptance evidence, Done gates, acceptance matrices, and closeout evidence.
- `docs/engineering/roadmap-and-backlog.md` owns task status, acceptance records, validation records, risk, and related commits only.

Do not copy a detailed rule into multiple files to make it seem more important. Put the detailed rule in its owning document, keep only short entry-point summaries or matching `GOV-*` anchors where needed, and update tests so the ownership stays enforceable.

## Mandatory Execution Protocol

Before changing files, the agent must explicitly confirm:

- Current user goal, constraints, and acceptance criteria.
- Task classification: file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason.
- Planner gate was completed or updated in `roadmap-and-backlog.md` when governance rules classify the work as tracked.
- Relevant governance docs, code, tests, and existing implementation were read.
- Workspace status was checked.
- The affected module and product path were identified.
- The real product path, if affected, was identified before choosing validation.
- Whether any planned validation is real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- Whether a tracked backlog task is required.
- Validator and Reviewer gates that will be required before completion.

Before committing progress for a tracked task that remains In Progress, Blocked, or Deferred, the agent must explicitly confirm:

- Commit intent is identified as implementation, validation, governance, ledger-only, or follow-up.
- Non-closeout commits are not being represented as task Done or completed delivery.
- The task record explains why the task is not being marked Done.
- The commit and handoff, if any, are labeled as Progress or Blocked rather than completed delivery.
- The relevant Planner, Implementer, Validator, or Reviewer evidence for the progress being committed is recorded.
- `roadmap-and-backlog.md` is updated for tracked tasks.

Before claiming completion, marking a task Done, committing a closeout, or presenting a commit as completed delivery, the agent must explicitly confirm:

- Commit intent is identified as closeout, or the non-closeout commit is not being represented as task Done.
- Planner, Implementer, Validator, Reviewer, and Closer gates were recorded for the tracked task.
- Acceptance criteria were validated against `04-testing-and-acceptance.md`.
- Validator evidence is independent from the implementation claim and names validation type.
- Reviewer evidence checked scope, risks, boundaries, and missing acceptance coverage.
- Structured acceptance records exist for tracked work, including acceptance IDs, validation matrix, validation evidence, unverified items, role gates, related commits, residual risks, and module-specific validation requirements when applicable.
- Any real product-path behavior was tested through the real product path when local dependencies existed.
- Mock-only validation was not used to claim real product behavior.
- Every unverified item has a concrete missing dependency or reason.
- `roadmap-and-backlog.md` is updated for tracked tasks.
- Fingerprint implementation schemes and Browser Bridge / Browser Carriers design docs are updated when those areas changed.
- The final response names validation results, unverified items, residual risks, and key technical details.

If the user reports that a claimed feature does not work, that validation was fake or insufficient, that a rule was ignored, or that the agent relied on `roadmap-and-backlog.md` as policy, the agent must stop feature work and run a governance and validation audit before changing product code.

## Role-Gated Lifecycle

Every tracked task must pass through these gates before user-facing completion:

Role names describe the primary work, not a bookkeeping-only function. Each role must perform its primary work and then record evidence for that work in `roadmap-and-backlog.md`.

- Planner: plans the task and records the latest goal, constraints, acceptance criteria, affected modules, product path, backlog task, task classification, execution plan, and required validation types.
- Implementer: implements the scoped change and records what changed, without claiming completion.
- Validator: validates acceptance and records validation evidence, names each validation type, maps acceptance IDs to evidence, and marks unverified items with concrete reasons.
- Reviewer: reviews boundary compliance, diff scope, risks, missing tests, acceptance coverage, and whether validation proves the affected user-observable or product path, then records review findings.
- Closer: reconciles Planner, Implementer, Validator, and Reviewer records, updates final task status, related commits, incomplete or unverified items, residual risks, and writes the final handoff only when the Done gate is satisfied.

The task ledger records role evidence; it does not decide policy. Governance documents decide whether tracking is required. Once tracking is required, gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer. Each role must write its own ledger evidence before the next gate or final handoff. Closer audits that required role evidence exists, but Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence. If Closer finds missing role evidence, work must return to the missing role so that role's primary work is performed and recorded before closeout resumes.

Role gates are mandatory; multiple agents are optional. If the execution environment does not provide real multi-agent orchestration, the current agent must perform the gates sequentially and record each gate separately in the current `MP-000` task. If real multi-agent orchestration exists and is used, each agent must write its gate evidence into the same `MP-000` task before the next gate proceeds.

An agent must not claim that separate agents planned, reviewed, validated, or closed the work unless those agents actually ran. When no real multi-agent orchestration exists, the record must say the current agent completed the role gate. The Implementer role must not close its own work from implementation confidence. The Closer may be the same session that planned the work, but it must close from Validator and Reviewer evidence, not from the original plan or implementation summary. If any gate is missing, stale, contradicted, or based on non-equivalent validation, the task remains In Progress, Blocked, or Deferred.

For unclear, decomposable, or TODO-style work, the Planner must convert TODO items into acceptance-linked execution items before implementation. Each execution item must stay under the same parent `MP-000` task using local sub-IDs and must pass its own Planner, Implementer, Validator, Reviewer, and Closer gates. A TODO item is not a completion criterion unless it maps to acceptance evidence and validation type.

The feedback audit record must include:

- Claimed validation.
- User-reported failure.
- Actual reproduction path.
- Gap classification: rule gap, test gap, implementation gap, or environment gap.
- Governance update needed: yes or no.
- Product work resume condition.

## Governance Policy Anchors

These anchors are consistency markers. Any change to an anchor in this file must be mirrored in `CONTRIBUTING.md`, `docs/engineering/03-development-rules.md`, and `docs/engineering/04-testing-and-acceptance.md`.

- [GOV-AUTHORITY-ORDER] Agents must follow the documented authority order and must not use `roadmap-and-backlog.md` as behavior policy.
- [GOV-MANDATORY-PROTOCOL] Agents must satisfy the Mandatory Execution Protocol before editing, completing, or committing.
- [GOV-VALIDATION-TYPE] Agents must name the validation type before any completion or commit claim: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- [GOV-REAL-PRODUCT-PATH] Mock-only, fixture-only, source-only, and DOM-only validation cannot prove real product-path behavior.
- [GOV-USER-FEEDBACK-AUDIT] If user feedback contradicts a validation or completion claim, agents must stop product work and audit validation and governance before changing product code. The audit record must name the claimed validation, user-reported failure, actual reproduction path, gap classification, whether governance must change, and the condition for resuming product work.
- [GOV-DOC-CONSISTENCY] Mandatory behavior policy anchors, ownership references, and entry summaries must stay synchronized across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`. Entry-point files may summarize required preflight, stop, and handoff behavior, but detailed development rules belong in `03-development-rules.md` and detailed acceptance rules belong in `04-testing-and-acceptance.md` instead of being copied across files.
- [GOV-USER-PATH-EQUIVALENCE] Real product-path validation must use the same entry point and user-observable path affected by the task. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for a formal Desktop UI workflow unless the task explicitly targets that lower-level path.
- [GOV-COMPLETE-HANDOFF] Agents may decompose work into internal steps and make incremental verified commits when useful, but user-facing delivery or completion claims must not present an intermediate or transitional implementation as the finished task. A completed handoff is allowed only after all stated acceptance criteria are validated. If any acceptance item is incomplete, failed, unverified, or blocked, the response must be labeled Progress or Blocked and must not claim the task is complete, done, fixed, or implemented.
- [GOV-CURRENT-TASK-PREFLIGHT] Before editing after any user correction, interruption, context transition, or resumed work, agents must re-confirm the latest user request, inspect workspace status and relevant diffs, and ensure the next action targets the current task rather than stale context.
- [GOV-TASK-CLASSIFICATION] Before editing, agents must record task classification fields: file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason. Untracked work is allowed only for explicitly read-only tasks or mechanically non-semantic edits. If the request is ambiguous, semantic impact is unclear, or the edit may change behavior, policy, architecture, validation, acceptance, tests, product output, or contributor/agent obligations, the task must be tracked or clarified before editing.
- [GOV-BEHAVIOR-MATRIX] Any behavior-changing engineering task must record an acceptance matrix before completion. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available. A single smoke path cannot satisfy completion for changed behavior.
- [GOV-DONE-GATE] A tracked task may be marked Done only when each acceptance item is validated and each acceptance ID maps to validation evidence. If any acceptance item is incomplete, failed, unverified, or blocked, the task must remain In Progress, Blocked, or Deferred unless the task goal is explicitly to record unavailable facts and validation proves those facts were recorded.
- [GOV-ROLE-GATED-LIFECYCLE] Every tracked task must record Planner, Implementer, Validator, Reviewer, and Closer gates. Role gates are mandatory; multiple agents are optional. If real multi-agent orchestration is unavailable, the current agent must perform the gates sequentially and must not fabricate separate agents. Decomposed TODO-style execution items must stay under the parent `MP-000` task, map to acceptance evidence, and pass their own role gates. Implementation confidence cannot replace independent validation, review, or closeout evidence.
- [GOV-COMMIT-CLOSEOUT] Commit records and task closeout are separate. A commit must be classified as implementation, validation, governance, ledger-only, follow-up, or closeout. Implementation, validation, governance, ledger-only, or follow-up commits may record progress, but they do not make a tracked task Done or justify completed handoff unless the Done gate, validation mapping, Reviewer evidence, and Closer evidence are satisfied.
- [GOV-STRUCTURED-ACCEPTANCE] Tracked tasks must keep structured acceptance records: acceptance IDs, validation matrix, validation evidence, unverified items with concrete reasons, role gates, related commits with commit type, residual risks, and module-specific validation requirements when applicable. Free-form "tested" or "done" notes cannot replace these fields.
- [GOV-SCOPE-CHANGE] When the user's latest request changes the task target, scope, module, acceptance standard, or validation path, agents must classify the change before editing as continuing the current task, expanding the current task, switching to another task, creating a new tracked task, or blocked pending clarification. Work must not proceed by silently mixing stale and current goals.

## Required Reading

Before any task, read:

1. `docs/README.md`
2. `docs/engineering/00-project-charter.md`
3. `docs/engineering/01-architecture-overview.md`
4. `docs/engineering/02-module-boundaries.md`
5. `docs/engineering/03-development-rules.md`
6. `docs/engineering/04-testing-and-acceptance.md`
7. `docs/engineering/roadmap-and-backlog.md`

If the task touches fingerprint schema, fingerprint behavior, browser-observable fields, Browser Bridge behavior, carrier behavior, or diagnostics for fingerprint evidence, also read:

8. `docs/engineering/fingerprint-implementation-matrix.md`
9. `docs/engineering/chromium-bridge-architecture.md`

If any required file does not exist yet, state that clearly and do not invent a replacement rule.

## Bootstrap Exception

During repository bootstrap, required governance files may not exist yet.

In that case:

- The task may create the missing governance file if the user is asking to define project structure or governance.
- Do not start feature implementation while required governance files are missing.
- Do not create an alternate TODO, decision, roadmap, phase, or planning file.
- After the governance files exist, every tracked task must follow the Task Ledger Rules below.

## Task Ledger Rules

- Every tracked task updates `docs/engineering/roadmap-and-backlog.md`.
- Fingerprint implementation schemes belong in `docs/engineering/fingerprint-implementation-matrix.md`.
- Browser Bridge and Browser Carriers rules belong in `docs/engineering/chromium-bridge-architecture.md`.
- Stable architecture and module ownership belong in `docs/engineering/00-project-charter.md`, `docs/engineering/01-architecture-overview.md`, and `docs/engineering/02-module-boundaries.md`.
- Do not create side TODO, phase, issue, decision, process, workflow, or planning documents.
- For complex tracked tasks, record the local execution plan under the current `MP-000` task in `roadmap-and-backlog.md`; do not create a separate TODO, plan, issue, or workflow file.
- If complex work is decomposed, each execution item must use a local sub-ID under the parent `MP-000` task and must record its own role gates, acceptance mapping, validation evidence, and closeout state.
- Do not create, split, merge, rename, delete or repurpose engineering documents unless the maintainer explicitly asks for that documentation-structure change in the current task.
- Use `MP-000` as the only global task ID format.
- Row numbers, P0/P1/P2 labels, D1/D2 labels, phases, sprints, and chat-specific labels are references only. They are not task IDs.
- Local sub-IDs must stay attached to their parent task, such as `MP-012/I1`, `MP-012/D1`, `MP-012/R1`, `MP-012/A1`, `MP-012/V1`, or `MP-012/F1`.

Use this decision rule:

```text
Task status, acceptance, validation, risk -> roadmap-and-backlog.md
Stable module ownership and architecture -> 00/01/02 architecture docs
Fingerprint implementation scheme -> fingerprint-implementation-matrix.md
Browser Bridge and Browser Carriers design -> chromium-bridge-architecture.md
Temporary implementation checklist -> roadmap-and-backlog.md under the parent task
```

If governance rules classify a task as untracked, state the task classification reason before editing.

Untracked work is allowed only when the task is explicitly read-only or when every file change is mechanically non-semantic. Mechanical non-semantic edits are limited to spelling, punctuation, formatting, clearly broken link targets, and pure layout cleanup that do not change rule meaning, authority order, policy ownership, module ownership, validation type, real product-path standard, Done gate, role gates, stop conditions, acceptance criteria, tests, enforcement behavior, product behavior, or release output.

If a request is ambiguous, if semantic impact is unclear, or if the edit can alter what a future human, AI agent, test, product module, runtime path, or acceptance decision must do, the task is tracked by default. The agent may ask for clarification before editing, but must not use the untracked path for unclear work.

Bug fixes, feature work, migrations, refactors, API changes, UI behavior changes, runtime changes, diagnostics changes, testing changes, and documentation governance changes are tracked tasks by default.

For multi-session or exploratory work, keep the same `MP-000` task and record discoveries, iterations, risks, validation evidence, and follow-up tasks under that task. Do not create new global task IDs just to represent each development session.

## Architecture Guardrails

- Use the official top-level module names from `docs/engineering/00-project-charter.md`.
- Do not introduce new top-level concepts without ownership review.
- Do not use `Domain`, `Identity`, `State Identity`, `Browser Boundary`, or top-level `Surface` as architecture layers.
- Do not use `Carrier Layer` as an official module name. Use `Browser Carriers`.
- Do not use `Storage State` or `Storage Layer` as official module names. Use `Browser Storage` and `Persistence Infrastructure`.
- `Surface` may only describe an observable browser category inside Fingerprint Core or Diagnostics Center.
- Profile Core is the entry point for launch and management.
- Fingerprint Core owns fingerprint data.
- Browser Storage owns cookies and browser session state.
- Browser Bridge owns the browser boundary, bridge contract, mapping, and orchestration from product configuration to browser execution.
- ExecutionPlan is a Browser Bridge output artifact, not the definition of Browser Bridge itself.
- Browser Carriers are the implementation carriers selected by Browser Bridge.
- MaskPilot product runtime is a MaskPilot-owned Chromium build produced from source with MaskPilot Browser Carriers. System Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries may be development aids only; they cannot satisfy product fingerprint acceptance.
- Chromium source roots, build output roots, and product executable paths are local configuration. Do not hardcode developer machine paths in committed code or engineering docs.
- Patch, hook, inject, CDP, args, and proxy are carrier mechanisms. Any carrier may have a Chromium-source implementation when early, native, worker, service worker, or cross-context coverage requires it.
- Browser Carriers must not bypass Browser Bridge or shape Fingerprint Core data.
- Runtime Adapter owns concrete runtime integration.
- Diagnostics Center owns evidence and acceptance.
- Desktop UI renders view models or API projections only.
- Desktop UI work must start from the user task model before layout or visual polish. For profile operations, Profile rows must expose primary state, bound resources, diagnostics state, and next valid action. Detailed Desktop UI development rules live in `03-development-rules.md`.
- Interactive Desktop UI work must include click-level interaction validation for changed controls. Detailed Desktop UI acceptance rules, including reference UI parity inventory, interaction acceptance matrices, realistic field-level input, component consistency, formal entry-point validation, and unverified-item handling, live in `04-testing-and-acceptance.md`.
- Real product-path behavior must not be accepted, marked Done, committed as complete, or described as working from mock-only validation. If a change affects launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, or packaged Chromium behavior, validation must exercise the real product path when the local dependency exists. Mock, fixture, source, or DOM tests may support the change, but they cannot replace real product-path validation.
- User-window close, click, edit, selection, navigation, import, export, and stop flows must be tested with the closest real user action available. Forced process termination, direct repository mutation, direct service calls, or synthetic lower-level shortcuts may only be supporting evidence and must be named as such.
- Automation API must not bypass Profile Core, Fingerprint Core, or Browser Bridge.
- Reference material is not product history. Public tasks, commits, and engineering docs must describe current MaskPilot goals, modules, and acceptance criteria, not reference provenance or comparison history. They must not use prohibited reference, comparison, unauthorized-access, predecessor, or equivalent non-English labels.

## Source Directory Guardrails

Source directories under `src/` must follow the approved module paths:

- `src/workspace-core/`
- `src/profile-core/`
- `src/fingerprint-core/`
- `src/browser-storage/`
- `src/proxy-core/`
- `src/runtime-settings/`
- `src/browser-bridge/`
- `src/browser-carriers/`
- `src/runtime-adapter/`
- `src/automation-api/`
- `src/diagnostics-center/`
- `src/desktop-ui/`
- `src/persistence/`

Do not create alias directories such as `carrier-layer/`, `carrier/`, `carriers/`, `browser-carrier/`, `storage-state/`, `storage/`, `storage-layer/`, or `persistence-infrastructure/`.

## Language Rules

- Code comments are English by default.
- Engineering documentation is English-only.
- Commit messages are English.
- API names, schema keys, log keys, and error codes are English.
- Localized user documentation belongs under `docs/user/<locale>`.

## Before Editing

Before editing files:

- Restate the current goal, constraints, and acceptance criteria.
- Confirm the task is the current user request, not a stale task from earlier context.
- Record task classification: file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason.
- Complete or refresh the Planner gate in `roadmap-and-backlog.md` when governance rules classify the work as tracked.
- Check the current workspace state.
- Review relevant uncommitted diffs before deciding how to edit.
- Read relevant code, docs, tests, and existing implementation.
- Classify the task by affected module.
- Check `roadmap-and-backlog.md` for an existing task, unless the file is being created during bootstrap.
- State what will be changed and why.

## Before Closing

Before closing a task:

- Validate the acceptance criteria.
- Map each acceptance ID to validation evidence before marking a tracked task Done.
- Confirm Planner, Implementer, Validator, Reviewer, and Closer gates are recorded and current.
- Confirm structured acceptance records satisfy the detailed closeout evidence rules owned by `04-testing-and-acceptance.md`.
- Do not present intermediate work, transitional UI, partial migrations, partial refactors, or representative implementations as the completed user task.
- A user-facing delivery or completion response for tracked work, file-changing work, or a commit-ready handoff must use the closeout report fields: Changes, Completed items, Incomplete items, Validation results, Unverified items with reasons, Residual risks, and Key technical details. Explicitly read-only review or inspection may use a concise findings report, but it must state that no files changed and name any validation performed. If any acceptance item is incomplete, failed, unverified, or blocked, label the response as Progress or Blocked instead of a completed handoff.
- If validation, review, or user feedback exposes a repeatable process failure, fix the root governance rule in `AGENTS.md`, `CONTRIBUTING.md`, `docs/engineering/03-development-rules.md`, or `docs/engineering/04-testing-and-acceptance.md` before closing the task. Do not only patch the immediate symptom.
- Do not mark a task Done unless each acceptance item is validated and each acceptance ID maps to validation evidence. If any acceptance item is incomplete, failed, unverified, or blocked, keep the task In Progress, Blocked, or Deferred unless the task goal is explicitly to record unavailable facts and validation proves those facts were recorded.
- Do not commit product-path behavior as complete unless the real product path was tested, or the commit and task explicitly mark the product-path item unverified with the concrete missing dependency.
- Update `roadmap-and-backlog.md` for tracked tasks before committing the task implementation.
- Do not commit a completed tracked task while its backlog entry still says `In Progress`, `pending`, or lacks validation results.
- Update `fingerprint-implementation-matrix.md` when fingerprint implementation schemes changed.
- Update `chromium-bridge-architecture.md` when Browser Bridge or Browser Carriers rules changed.
- Report changes, completed items, pending items, validation results, unverified items, residual risks, and key technical details.

Do not claim completion without validation or an explicit unverified status.

## Non-Negotiable Stop Conditions

Stop and ask or report before continuing when:

- The current task cannot satisfy the Mandatory Execution Protocol.
- A completion or commit claim would rely on mock-only validation for real product-path behavior.
- A requested change conflicts with official module ownership.
- A task requires a new top-level module but no ownership review exists.
- A feature would bypass Profile Core, Fingerprint Core, Browser Bridge, or Diagnostics Center.
- A fingerprint change lacks schema, Browser Bridge, Browser Carriers, or diagnostics ownership.
- Required governance files are missing and the task is not about creating them.
- A repeated agent or contributor mistake is found but the durable governance rule that would prevent it is unclear or missing.
- User feedback shows a claimed validation did not actually cover the reported behavior.
- The work seems to require a new engineering document, new task ledger, new workflow document, or new top-level concept.
- The work seems to require changing the meaning or ownership of an existing engineering document.

In these cases, do not draft or apply the structure change first. Ask for maintainer confirmation first.
