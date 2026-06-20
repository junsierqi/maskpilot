# Contributing

MaskPilot is a documentation-governed project. Contributions must preserve the project architecture, module boundaries, and task traceability.

## Governance Model

The repository uses two contributor entry points:

- `AGENTS.md` for AI coding agents.
- `CONTRIBUTING.md` for human contributors.

Both files express the same governance rules. If they conflict, open a governance fix before implementing product code.

Governance documents are mandatory project policy. They are not background notes. Contributors must not use the task ledger as a behavior-policy source.

Authority order:

1. `AGENTS.md` for AI execution protocol.
2. `CONTRIBUTING.md` for human contributor protocol.
3. `00-project-charter.md` for project purpose and product direction.
4. `01-architecture-overview.md` for approved architecture flow.
5. `02-module-boundaries.md` for module ownership.
6. `03-development-rules.md` for standing development rules.
7. `04-testing-and-acceptance.md` for validation and acceptance.
8. `roadmap-and-backlog.md` for task records only.

If a repeated failure exposes a missing rule, update the authoritative governance document before relying on a task record.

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

## Governance Policy Anchors

These anchors mirror `AGENTS.md`. Changing a mandatory behavior policy in one authoritative behavior document requires updating the corresponding anchors in the others.

- [GOV-AUTHORITY-ORDER] Contributors must follow the documented authority order and must not use `roadmap-and-backlog.md` as behavior policy.
- [GOV-MANDATORY-PROTOCOL] Contributors must satisfy the required execution protocol before editing, completing, or committing.
- [GOV-VALIDATION-TYPE] Contributors must name the validation type before any completion or commit claim: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- [GOV-REAL-PRODUCT-PATH] Mock-only, fixture-only, source-only, and DOM-only validation cannot prove real product-path behavior.
- [GOV-USER-FEEDBACK-AUDIT] If maintainer feedback contradicts a validation or completion claim, contributors must stop product work and audit validation and governance before changing product code. The audit record must name the claimed validation, user-reported failure, actual reproduction path, gap classification, whether governance must change, and the condition for resuming product work.
- [GOV-DOC-CONSISTENCY] Mandatory behavior policy anchors, ownership references, and entry summaries must stay synchronized across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`. Entry-point files may summarize required preflight, stop, and handoff behavior, but detailed development rules belong in `03-development-rules.md` and detailed acceptance rules belong in `04-testing-and-acceptance.md` instead of being copied across files.
- [GOV-USER-PATH-EQUIVALENCE] Real product-path validation must use the same entry point and user-observable path affected by the task. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for a formal Desktop UI workflow unless the task explicitly targets that lower-level path.
- [GOV-COMPLETE-HANDOFF] Contributors may decompose work into internal steps and make incremental verified commits when useful, but user-facing delivery or completion claims must not present an intermediate or transitional implementation as the finished task. A completed handoff is allowed only after all stated acceptance criteria are validated. If any acceptance item is incomplete, failed, unverified, or blocked, the response must be labeled Progress or Blocked and must not claim the task is complete, done, fixed, or implemented.
- [GOV-CURRENT-TASK-PREFLIGHT] Before editing after any maintainer correction, interruption, context transition, or resumed work, contributors must re-confirm the latest maintainer request, inspect workspace status and relevant diffs, and ensure the next action targets the current task rather than stale context.
- [GOV-TASK-CLASSIFICATION] Before editing, contributors must record task classification fields: file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason. Untracked work is allowed only for explicitly read-only tasks or mechanically non-semantic edits. If the request is ambiguous, semantic impact is unclear, or the edit may change behavior, policy, architecture, validation, acceptance, tests, product output, or contributor/agent obligations, the task must be tracked or clarified before editing.
- [GOV-BEHAVIOR-MATRIX] Any behavior-changing engineering task must record an acceptance matrix before completion. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available. A single smoke path cannot satisfy completion for changed behavior.
- [GOV-DONE-GATE] A tracked task may be marked Done only when each acceptance item is validated and each acceptance ID maps to validation evidence. If any acceptance item is incomplete, failed, unverified, or blocked, the task must remain In Progress, Blocked, or Deferred unless the task goal is explicitly to record unavailable facts and validation proves those facts were recorded.
- [GOV-ROLE-GATED-LIFECYCLE] Every tracked task must record Planner, Implementer, Validator, Reviewer, and Closer gates. Role gates are mandatory; multiple contributors or agents are optional. If real multi-agent or multi-contributor orchestration is unavailable, the current actor must perform the gates sequentially and must not fabricate separate agents or reviewers. Decomposed TODO-style execution items must stay under the parent `MP-000` task, map to acceptance evidence, and pass their own role gates. Implementation confidence cannot replace independent validation, review, or closeout evidence.

## Role-Gated Lifecycle

Tracked work must use these gates:

Role names describe the primary work, not a bookkeeping-only function. Each role must perform its primary work and then record evidence for that work in `roadmap-and-backlog.md`.

- Planner: plans the task and records the latest goal, constraints, acceptance criteria, affected modules, product path, backlog task, task classification, execution plan, and required validation types.
- Implementer: implements the scoped change and records the implementation, without treating the change itself as completion evidence.
- Validator: validates acceptance and records acceptance evidence, validation type, acceptance-ID mapping, and concrete reasons for unverified items.
- Reviewer: reviews boundary compliance, diff scope, risks, missing tests, acceptance coverage, and whether validation proves the affected user-observable or product path, then records review findings.
- Closer: reconciles Planner, Implementer, Validator, and Reviewer records, updates final task status, related commits, incomplete or unverified items, residual risks, and hands off only when the Done gate is satisfied.

The task ledger records role evidence; it does not decide policy. Governance documents decide whether tracking is required. Once tracking is required, gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer. Each role must write its own ledger evidence before the next gate or final handoff. Closer audits that required role evidence exists, but Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence. If Closer finds missing role evidence, work must return to the missing role so that role's primary work is performed and recorded before closeout resumes.

Role gates are mandatory; multiple contributors or agents are optional. If real multi-agent or multi-contributor orchestration is unavailable, the current actor must perform the gates sequentially and record each gate separately in the current `MP-000` task. Do not claim that a separate agent, reviewer, or validator completed a gate unless that actor actually ran and wrote evidence. The closer may be the original planner, but must close from Validator and Reviewer evidence rather than from the original plan or implementation summary.

For unclear, decomposable, or TODO-style work, convert TODO items into acceptance-linked execution items before implementation. Each execution item must stay under the same parent `MP-000` task using local sub-IDs and must pass its own Planner, Implementer, Validator, Reviewer, and Closer gates. A TODO item is not a completion criterion unless it maps to acceptance evidence and validation type.

## Documentation Entry Points

Before contributing, read:

- `docs/README.md`
- `docs/engineering/00-project-charter.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

For fingerprint, Browser Bridge, or Browser Carriers work, also read:

- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

During repository bootstrap, required governance files may not exist yet. They may be created as governance work. Product feature work should not start until the required governance files exist.

## Task Traceability

MaskPilot uses one task ledger and focused engineering design documents:

- `docs/engineering/roadmap-and-backlog.md`
  - The task ledger.
  - Records current tasks, status, affected modules, acceptance criteria, validation evidence, risks, and related commits.
  - Records complex-task execution plans under the current `MP-000` task instead of creating separate TODO, plan, issue, or workflow files.

- `docs/engineering/fingerprint-implementation-matrix.md`
  - The fingerprint implementation scheme matrix.
  - Records fingerprint capability ownership, schema expectations, Browser Bridge grouping, Browser Carriers strategy, diagnostics, gaps, and reopen conditions.

- `docs/engineering/chromium-bridge-architecture.md`
  - The Browser Bridge and Browser Carriers architecture reference.
  - Records bridge groups, carrier taxonomy, carrier inventory, bridge rules, and Chromium-specific execution constraints.

Use this rule:

```text
Every tracked task updates roadmap-and-backlog.md.
Fingerprint implementation schemes update fingerprint-implementation-matrix.md.
Browser Bridge and Browser Carriers design updates chromium-bridge-architecture.md.
```

Task IDs:

```text
Only MP-000 is a global task ID.
Row numbers, P0/P1/P2 labels, D1/D2 labels, phases, sprints and chat-specific labels are references only.
Local sub-IDs must include the parent task, such as MP-012/I1 or MP-012/D1.
```

Decision guide:

```text
Task status, acceptance, validation, risk -> roadmap-and-backlog.md
Stable module ownership and architecture -> 00/01/02 architecture docs
Fingerprint implementation scheme -> fingerprint-implementation-matrix.md
Browser Bridge and Browser Carriers design -> chromium-bridge-architecture.md
Temporary implementation checklist -> roadmap-and-backlog.md under the parent task
```

Tracked tasks include feature work, bug fixes, migrations, refactors, API changes, UI changes, testing changes, and documentation governance changes.

Untracked work is allowed only when the task is explicitly read-only or when every file change is mechanically non-semantic. Mechanical non-semantic edits are limited to spelling, punctuation, formatting, clearly broken link targets, and pure layout cleanup that do not change rule meaning, authority order, policy ownership, module ownership, validation type, real product-path standard, Done gate, role gates, stop conditions, acceptance criteria, tests, enforcement behavior, product behavior, or release output.

If a request is ambiguous, if semantic impact is unclear, or if the edit can alter what a future human, AI agent, test, product module, runtime path, or acceptance decision must do, the task is tracked by default. The contributor may ask for clarification before editing, but must not use the untracked path for unclear work.

Multi-session or exploratory work should stay under one parent task. Record discoveries, iterations, risks, validation evidence, and follow-up tasks inside the parent task instead of creating session-specific task IDs.

Do not create separate TODO, phase, decision, process, workflow, or planning documents.

When a tracked task is decomposed, keep execution items under the parent `MP-000` task as local sub-IDs. Do not create new global task IDs only to represent internal TODO items.

Do not create, split, merge, rename, delete or repurpose engineering documents unless the maintainer explicitly asks for that documentation-structure change in the current task.

## Module Classification

Every task must identify its primary module and affected modules:

- Workspace Core
- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Automation API
- Diagnostics Center
- Desktop UI
- Persistence Infrastructure
- Governance

If a task cannot fit an existing module, follow the Architecture Exception Rule in `docs/engineering/03-development-rules.md`.

## Source Directories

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

## Development Rules

- Keep changes scoped to the task.
- Prefer existing architecture, naming, tools, and test patterns.
- Do not introduce new frameworks or broad abstractions unless required.
- Treat MaskPilot product runtime as a MaskPilot-owned Chromium build produced from source with MaskPilot Browser Carriers.
- Do not use system Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries as product fingerprint acceptance evidence.
- Keep Chromium source roots, build output roots, and product executable paths in local configuration or runtime settings; do not hardcode developer machine paths in committed code or engineering docs.
- Treat patch, hook, inject, CDP, args, and proxy as carrier mechanisms. Any carrier may require a Chromium-source implementation when early, native, worker, service worker, or cross-context coverage requires it.
- Do not let UI own business logic.
- Start UI work from the user task model before layout or visual polish. Profile workspace rows must expose primary state, bound resources, diagnostics state, and next valid runtime action. Detailed Desktop UI development rules live in `docs/engineering/03-development-rules.md`.
- Interactive Desktop UI work must include click-level interaction validation for changed controls. Detailed Desktop UI acceptance rules live in `docs/engineering/04-testing-and-acceptance.md`.
- Any behavior-changing engineering task must record an acceptance matrix before completion. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available. A single smoke path cannot satisfy completion for changed behavior.
- Real product-path behavior must not be accepted, marked Done, committed as complete, or described as working from mock-only validation. If a change affects launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, or packaged Chromium behavior, validation must exercise the real product path when the local dependency exists. Mock, fixture, source, or DOM tests may support the change, but they cannot replace real product-path validation.
- User-window close, click, edit, selection, navigation, import, export, and stop flows must be tested with the closest real user action available. Forced process termination, direct repository mutation, direct service calls, or synthetic lower-level shortcuts may only be supporting evidence and must be named as such.
- Do not let carrier mechanisms shape the fingerprint data model.
- Treat Browser Carriers as the implementation carriers selected by Browser Bridge, not as an independent product path.
- Do not bypass Profile Core, Fingerprint Core, or Browser Bridge from Automation API.
- Do not claim a feature is complete without validation evidence or explicit unverified status.
- Do not import unapproved terminology or implementation shortcuts without module classification and acceptance criteria.
- Public tasks, commits, and engineering docs must describe current MaskPilot goals, modules, and acceptance criteria, not reference provenance or comparison history. They must not use prohibited reference, comparison, unauthorized-access, predecessor, or equivalent non-English labels.

Stop before implementation when:

- The requested change conflicts with official module ownership.
- The task requires a new top-level module without ownership review.
- The implementation would bypass Profile Core, Fingerprint Core, Browser Bridge, or Diagnostics Center.
- A fingerprint change lacks schema, Browser Bridge, Browser Carriers, or diagnostics ownership.
- Required governance files are missing and the task is not governance bootstrap work.
- The work appears to require a new engineering document or a change to the responsibility of an existing engineering document.

In these cases, contributors must stop and ask for maintainer confirmation before drafting or applying the structure change.

## Language Policy

- Engineering documentation is English-only.
- Code comments are English by default.
- Commit messages are English.
- API names, schema keys, log keys, and error codes are English.
- Localized user documentation belongs under `docs/user/<locale>`.

## Validation

Every contribution must validate the defined acceptance criteria.

Do not mark a task Done unless validation passed and every acceptance ID maps to validation evidence. If any acceptance item is incomplete, failed, unverified, or blocked, keep the task In Progress, Blocked, or Deferred unless the task goal is explicitly to record unavailable facts and validation proves those facts were recorded.

Mock-only validation cannot satisfy acceptance for real product-path behavior. A product path includes the concrete modules and adapters used by the running product, such as Desktop UI, Local API, Profile Core, Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, Persistence Infrastructure, and the packaged MaskPilot Chromium runtime. If that path is locally available, test it before claiming completion or committing the behavior as complete. If it is not locally available, record the exact missing dependency and do not describe the behavior as working.

Desktop UI acceptance details, including realistic field-level interaction, user-typed input, browser or user input primitives, active refresh or rerender paths, reference UI parity, interaction matrices, and component consistency, are owned by `docs/engineering/04-testing-and-acceptance.md`.

Before claiming completion, contributors must identify whether validation was real product-path, mock-only, fixture-only, source-only, or DOM-only. Mock, fixture, source, and DOM checks may support the contribution, but they cannot prove real product behavior.

Contributors must not hand off intermediate work, transitional UI, partial migrations, partial refactors, or representative implementations as a completed user task. Progress updates must be labeled as Progress or Blocked. Completion handoff is allowed only after all stated acceptance criteria are validated. If any acceptance item is incomplete, failed, unverified, or blocked, the response must not claim the task is complete, done, fixed, or implemented.

A user-facing delivery or completion response for tracked work, file-changing work, or a commit-ready handoff must use the closeout report fields: Changes, Completed items, Incomplete items, Validation results, Unverified items with reasons, Residual risks, and Key technical details. Explicitly read-only review or inspection may use a concise findings report, but it must state that no files changed and name any validation performed. If any acceptance item remains incomplete, failed, unverified, or blocked, label the response as Progress or Blocked instead of a completed handoff.

If review or maintainer feedback shows a claimed validation did not cover the behavior, stop product work, audit the validation gap, and update governance when the gap can recur.

The feedback audit record must include:

- Claimed validation.
- User-reported failure.
- Actual reproduction path.
- Gap classification: rule gap, test gap, implementation gap, or environment gap.
- Governance update needed: yes or no.
- Product work resume condition.

If validation, review, or maintainer feedback exposes a repeatable process failure, update the root governance rule in `AGENTS.md`, `CONTRIBUTING.md`, `docs/engineering/03-development-rules.md`, or `docs/engineering/04-testing-and-acceptance.md` before closing the task. Do not only patch the immediate symptom.

Prefer automated tests. If automated tests are not available, use the closest practical validation:

- Typecheck.
- Lint.
- Build.
- Service startup.
- Script validation.
- Manual inspection of critical paths.
- Diagnostics evidence.

Validation failures must be reported clearly. If the failure is related to the change, fix it when feasible.

## Commit Expectations

Commit messages must be English.

Use task IDs from `docs/engineering/roadmap-and-backlog.md` when available.

Examples:

```text
docs: establish architecture baseline MP-001
feat(fingerprint): add WebGPU policy schema MP-012
fix(runtime): preserve profile launch args policy MP-021
```

Before committing:

- Review the diff.
- Confirm Planner, Implementer, Validator, Reviewer, and Closer gates are recorded for completed tracked work.
- Confirm validation results.
- Confirm the validation type: real product-path, mock-only, fixture-only, source-only, DOM-only, or unverified.
- Confirm real product-path validation for launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, and packaged Chromium behavior when those paths are affected and locally available.
- Update the relevant task entry in `roadmap-and-backlog.md`.
- Confirm that repeatable process failures discovered during the task are fixed in the authoritative governance docs, not only in the local implementation.
- Do not commit a completed tracked task while its backlog entry still says `In Progress`, `pending`, or lacks validation results.
- Update `fingerprint-implementation-matrix.md` when fingerprint implementation schemes changed.
- Update `chromium-bridge-architecture.md` when Browser Bridge or Browser Carriers rules changed.
