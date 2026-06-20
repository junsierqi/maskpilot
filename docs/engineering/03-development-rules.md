# Development Rules

This document defines standing engineering constraints. Task records belong in `roadmap-and-backlog.md`. Fingerprint capability schemes belong in `fingerprint-implementation-matrix.md`. Browser Bridge and Browser Carriers design belongs in `chromium-bridge-architecture.md`.

## Policy Ownership

Governance policy is split by owning document:

- `AGENTS.md` owns AI execution protocol, required preflight, role-gated lifecycle, stop conditions, and closeout gates.
- `CONTRIBUTING.md` owns human contributor entry protocol and commit expectations.
- `00-project-charter.md` owns product purpose, product priorities, non-goals, stable module vocabulary, and expansion policy.
- `01-architecture-overview.md` owns the approved product path, responsibility chain, dependency direction, and forbidden architecture drift.
- `02-module-boundaries.md` owns module data, lifecycle, validation, execution, and acceptance boundaries.
- `03-development-rules.md` owns standing development behavior, implementation constraints, documentation rules, and governance failure handling.
- `04-testing-and-acceptance.md` owns validation types, acceptance evidence, Done gates, acceptance matrices, and closeout evidence.
- `roadmap-and-backlog.md` owns task status, acceptance records, validation records, risk, and related commits only.

Detailed rules should live in the document that owns them. Entry documents may repeat short summaries or synchronized `GOV-*` anchors, but repeated copies are not a substitute for a clear owning source.

## Language Rules

Default language is English.

- Code comments: English.
- Technical documentation: English.
- Commit messages: English.
- API names: English.
- Schema keys: English.
- Error codes: English.
- Log keys: English.
- Test names: English.

Localized user documentation must live under `docs/user/<locale>`.

## Hard Rules

- Treat `AGENTS.md`, `CONTRIBUTING.md`, and engineering docs `00` through `04` as mandatory policy, not optional reference material.
- Do not treat `roadmap-and-backlog.md` as behavior policy. It is a task ledger only.
- No UI business logic.
- No hardcoded user-facing UI text.
- No new fingerprint behavior without Fingerprint Core ownership.
- No carrier behavior without Browser Bridge planning.
- No carrier mechanism may shape the fingerprint data model.
- No carrier mechanism may bypass Browser Bridge.
- No product fingerprint acceptance on system Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries. Product acceptance requires the MaskPilot-owned Chromium build path.
- No hardcoded Chromium source root, build output root, or product executable path in committed code or engineering docs.
- No Automation API shortcut may bypass Profile Core, Fingerprint Core, or Browser Bridge.
- No new top-level concept without ownership review.
- No completion claim without validation or explicit unverified status.
- No commit without diff review and validation summary.
- No user-facing delivery or completion claim may present intermediate work, transitional UI, partial migrations, partial refactors, or representative implementations as the completed task.
- No real product-path behavior may be accepted, marked Done, committed as complete, or described as working from mock-only validation.
- No validation claim may omit the validation type: real product-path, mock-only, fixture-only, source-only, DOM-only, or unverified.
- No user-facing workflow may be accepted through a non-equivalent shortcut. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for the formal Desktop UI path unless the task explicitly targets that lower-level path.
- No imported unapproved terminology or implementation shortcut without architecture classification.
- No tracked task without `roadmap-and-backlog.md` status and validation updates.
- No completed tracked task commit while its backlog entry still says `In Progress`, `pending`, or lacks validation results.
- No repeatable process failure may be closed by fixing only the immediate symptom. If the failure could recur in a later human or AI session, update the root governance rule in `AGENTS.md`, `CONTRIBUTING.md`, this document, or `04-testing-and-acceptance.md`.
- No fingerprint implementation scheme change without `fingerprint-implementation-matrix.md` updates.
- No Browser Bridge or Browser Carriers design change without `chromium-bridge-architecture.md` updates.
- No engineering document creation, split, merge, rename, deletion or responsibility change unless the maintainer explicitly asks for that documentation-structure change in the current task.

## Governance Policy Anchors

These anchors mirror `AGENTS.md` and `CONTRIBUTING.md`. They are tested for consistency.

- [GOV-AUTHORITY-ORDER] Development must follow the documented authority order and must not use `roadmap-and-backlog.md` as behavior policy.
- [GOV-MANDATORY-PROTOCOL] Development work must satisfy the required execution protocol before editing, completing, or committing.
- [GOV-VALIDATION-TYPE] Development work must name the validation type before any completion or commit claim: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- [GOV-REAL-PRODUCT-PATH] Mock-only, fixture-only, source-only, and DOM-only validation cannot prove real product-path behavior.
- [GOV-USER-FEEDBACK-AUDIT] If user or maintainer feedback contradicts a validation or completion claim, stop product work and audit validation and governance before changing product code. The audit record must name the claimed validation, user-reported failure, actual reproduction path, gap classification, whether governance must change, and the condition for resuming product work.
- [GOV-DOC-CONSISTENCY] Mandatory behavior policy anchors, ownership references, and entry summaries must stay synchronized across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`. Entry-point files may summarize required preflight, stop, and handoff behavior, but detailed development rules belong in `03-development-rules.md` and detailed acceptance rules belong in `04-testing-and-acceptance.md` instead of being copied across files.
- [GOV-USER-PATH-EQUIVALENCE] Real product-path validation must use the same entry point and user-observable path affected by the task. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for a formal Desktop UI workflow unless the task explicitly targets that lower-level path.
- [GOV-COMPLETE-HANDOFF] Development work may be decomposed into internal steps and incremental verified commits when useful, but user-facing delivery or completion claims must not present an intermediate or transitional implementation as the finished task. A completed handoff is allowed only after all stated acceptance criteria are validated. If any acceptance item is incomplete, failed, unverified, or blocked, the response must be labeled Progress or Blocked and must not claim the task is complete, done, fixed, or implemented.
- [GOV-CURRENT-TASK-PREFLIGHT] Before editing after any user or maintainer correction, interruption, context transition, or resumed work, development must re-confirm the latest request, inspect workspace status and relevant diffs, and ensure the next action targets the current task rather than stale context.
- [GOV-TASK-CLASSIFICATION] Before editing, development must record task classification fields: file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason. Untracked work is allowed only for explicitly read-only tasks or mechanically non-semantic edits. If the request is ambiguous, semantic impact is unclear, or the edit may change behavior, policy, architecture, validation, acceptance, tests, product output, or contributor/agent obligations, the task must be tracked or clarified before editing.
- [GOV-BEHAVIOR-MATRIX] Any behavior-changing engineering task must record an acceptance matrix before completion. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available. A single smoke path cannot satisfy completion for changed behavior.
- [GOV-DONE-GATE] A tracked task may be marked Done only when each acceptance item is validated and each acceptance ID maps to validation evidence. If any acceptance item is incomplete, failed, unverified, or blocked, the task must remain In Progress, Blocked, or Deferred unless the task goal is explicitly to record unavailable facts and validation proves those facts were recorded.
- [GOV-ROLE-GATED-LIFECYCLE] Every tracked task must record Planner, Implementer, Validator, Reviewer, and Closer gates. Role gates are mandatory; multiple contributors or agents are optional. If real multi-agent or multi-contributor orchestration is unavailable, the current actor must perform the gates sequentially and must not fabricate separate agents or reviewers. Decomposed TODO-style execution items must stay under the parent `MP-000` task, map to acceptance evidence, and pass their own role gates. Implementation confidence cannot replace independent validation, review, or closeout evidence.

Untracked work is allowed only when the task is explicitly read-only or when every file change is mechanically non-semantic. Mechanical non-semantic edits are limited to spelling, punctuation, formatting, clearly broken link targets, and pure layout cleanup that do not change rule meaning, authority order, policy ownership, module ownership, validation type, real product-path standard, Done gate, role gates, stop conditions, acceptance criteria, tests, enforcement behavior, product behavior, or release output.

If a request is ambiguous, if semantic impact is unclear, or if the edit can alter what a future human, AI agent, test, product module, runtime path, or acceptance decision must do, the task is tracked by default. The contributor or agent may ask for clarification before editing, but must not use the untracked path for unclear work.

For complex tracked tasks, the execution plan, current progress, completed items, remaining items, risks, validation commands, and validation results must be recorded under the current `MP-000` task in `roadmap-and-backlog.md`. Do not create separate TODO, plan, issue, workflow, or process files for that status record.

For unclear, decomposable, or TODO-style work, Planner must convert TODO items into acceptance-linked execution items before implementation. Each execution item must use a local sub-ID under the parent `MP-000` task and must record its own Planner, Implementer, Validator, Reviewer, and Closer gates. A TODO item is not a completion criterion unless it maps to acceptance evidence and validation type. Do not create new global task IDs only to represent internal TODO items.

Any behavior-changing engineering task must record an acceptance matrix in the current `MP-000` task before completion. This applies beyond UI work, including API behavior, runtime behavior, persistence, migrations, diagnostics, automation, build/release behavior, and governance enforcement. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available.

Tracked tasks must not move to Done until each acceptance ID maps to validation evidence in the task record. If an acceptance item remains incomplete, failed, unverified, or blocked, keep the task In Progress, Blocked, or Deferred. The only exception is a task whose explicit goal is to record unavailable facts; in that case, Done requires validation that the unavailable facts were recorded as the accepted output.

Tracked tasks must record role gates in `roadmap-and-backlog.md` before completion:

Role names describe the primary work, not a bookkeeping-only function. Each role must perform its primary work and then record evidence for that work in `roadmap-and-backlog.md`.

- Planner plans the task and records the current goal, constraints, acceptance criteria, affected modules, product path, backlog task, task classification, execution plan, and required validation types.
- Implementer implements the scoped change and records the implementation summary and changed files without claiming completion.
- Validator validates acceptance and records validation commands or evidence, validation type, acceptance-ID mapping, and unverified items with concrete reasons.
- Reviewer reviews boundary compliance, diff scope, risks, missing tests, acceptance coverage, and whether validation proves the affected user-observable or product path, then records review findings.
- Closer reconciles Planner, Implementer, Validator, and Reviewer records, updates final task status, related commits, incomplete or unverified items, residual risks, and writes the handoff only when the Done gate is satisfied.

The task ledger records role evidence; it does not decide policy. Governance documents decide whether tracking is required. Once tracking is required, gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer. Each role must write its own ledger evidence before the next gate or final handoff. Closer audits that required role evidence exists, but Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence. If Closer finds missing role evidence, work must return to the missing role so that role's primary work is performed and recorded before closeout resumes.

Role gates are mandatory; multiple contributors or agents are optional. If real multi-agent or multi-contributor orchestration is unavailable, the current actor must perform the gates sequentially and must not stop merely because separate agents are unavailable. Do not claim that a separate agent, reviewer, or validator completed a gate unless that actor actually ran and wrote evidence into the same `MP-000` task.

Planner and Closer may be the same person or AI session to preserve ownership of the loop, but the Closer must close from Validator and Reviewer evidence. When one actor performs multiple roles, the role records are separate. The Implementer role must not use its own implementation summary as validation or review evidence. If a role gate is missing, stale, or contradicted, the work remains Progress or Blocked.

Before editing, the contributor or agent must restate the current goal, key constraints, and acceptance criteria; confirm the work is for the current user request; record task classification with file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason; check workspace status and relevant diffs; read the relevant implementation, docs, tests, and existing patterns; identify affected modules; and state the intended edits and reason.

After editing and before handoff, the contributor or agent must use the closeout report fields for tracked work, file-changing work, or commit-ready handoff: Changes, Completed items, Incomplete items, Validation results, Unverified items with reasons, Residual risks, and Key technical details. Explicitly read-only review or inspection may use a concise findings report, but it must state that no files changed and name any validation performed. If the task is not fully complete, the report must be labeled as Progress or Blocked rather than a completed handoff.

After interruptions, resumes, context compaction, maintainer corrections, or contradicted feedback, repeat the current-task preflight before editing again. Do not continue from memory of an earlier task until the latest request and relevant diffs have been checked.

Reference material is not product history. Public tasks, commits, and engineering docs must describe current MaskPilot goals, modules, and acceptance criteria, not reference provenance or comparison history. They must not use prohibited reference, comparison, unauthorized-access, predecessor, or equivalent non-English labels.

## Architecture Exception Rule

An exception is allowed when existing modules cannot cover a new requirement.

The exception proposal must explain:

- Why existing modules are insufficient.
- What data the new concept owns.
- What lifecycle it owns.
- What API boundary it owns.
- What permissions or policies it owns.
- What tests and acceptance criteria it requires.
- What existing modules it affects.
- Whether it can start as a sub-capability instead of a new top-level module.

## UI Rules

Desktop UI renders view models or API projections.

Desktop UI work must start from the user's task model before layout, styling, or component polish. A UI change is not acceptable just because the controls exist. The task model must explain:

- The primary user job.
- The object being managed.
- The object's state.
- The valid next actions for that state.
- The difference between primary actions, secondary actions, batch actions, and diagnostic actions.
- What information must be visible without opening a details panel.

Interactive Desktop UI work must prove the interaction, not only the DOM structure. If a task changes buttons, row actions, batch selection, forms, navigation, or mode controls, validation must include click-level interaction validation evidence that the control can be clicked and dispatches the expected bounded Automation API request or state transition.

Changed Desktop UI forms must be validated through realistic field interaction, not programmatic value injection alone. Validation must prove that user-typed input is accepted, values survive mode or step changes and rerenders, invalid submission gives visible feedback, and focus or navigation moves to the field or step that must be fixed.

Desktop UI user input validation must use browser or user input primitives such as keyboard events, browser automation typing, or the closest available OS/browser text input path. Direct DOM value assignment, synthetic input events, direct save calls, and direct state mutation are supporting evidence only. If the screen has polling, auto-refresh, async loads, or rerender paths, validation must prove user input remains editable, focused where appropriate, and persisted while those mechanisms are active.

Changed Desktop UI workflows must have an interaction acceptance matrix recorded in the current backlog task before completion. The matrix must cover the happy path, empty input, invalid input, correction after invalid input, cancel/close, dirty state, disabled and enabled states, step or mode changes, rerenders, loading/error/empty states, keyboard or focus behavior, and real product-path effects where available. A single smoke path cannot satisfy completion for a changed workflow.

Desktop UI work must validate component and affordance consistency for repeated semantic actions across related surfaces. A close, save, cancel, delete, import, export, selection, tab, drawer, modal, or toolbar action must use the same component pattern, visible label strategy, icon treatment, disabled state, focus behavior, and accessible name unless the current task records a concrete product reason for a variant.

Desktop UI work that restores, matches, or uses a reference UI must first record a reference UI parity inventory before product code changes. The inventory must cover screens, navigation, primary workflows, secondary workflows, forms, field groups, row actions, batch actions, empty states, disabled states, drawers, modals, storage workflows, fingerprint workflows, and critical visual structure. Completion cannot be claimed from a representative shell, partial workflow, or screenshot similarity. Every omitted reference behavior must be explicitly recorded as unverified with a concrete reason.

When Desktop UI controls affect real product behavior, click-level validation must reach the real product path when that path is locally available. For example, Profile Start and Stop validation must exercise Desktop UI or Local API through Profile Core and Runtime Adapter. A mocked fetch response can prove renderer event wiring, but it cannot prove Start or Stop works in the product.

When the task affects the running desktop product, Desktop UI validation must use the formal Desktop UI entry point, such as `desktop:electron` or the packaged desktop entry point. A hidden temporary Electron harness may support debugging, but it cannot replace the formal entry point for acceptance of visible user workflows.

User-window close, click, edit, selection, navigation, import, export, and stop flows must be tested with the closest real user action available. Forced process termination, direct repository mutation, direct service calls, or synthetic lower-level shortcuts may only be supporting evidence and must be named as such.

Desktop UI may own:

- Layout.
- Theme.
- Interaction.
- i18n.
- Presentation state.

Desktop UI must not own:

- Fingerprint validation.
- Browser execution planning.
- Carrier behavior.
- Runtime launch logic.
- Profile persistence semantics.
- Diagnostics analysis rules.

User-facing strings must go through localization infrastructure once UI implementation exists. Hardcoded user-facing text is allowed only in temporary prototypes that are not committed as product UI.

Profile workspace UI must treat Profile as the primary managed object. Profile rows must show the profile identity, runtime state, bound Fingerprint, Proxy, Browser Storage, Runtime Settings, diagnostics state, and next valid runtime action directly in the row. Running profiles should expose Stop as the primary runtime action. Non-running profiles should expose Start as the primary runtime action. Start and Stop must not appear together as equivalent row actions.

Batch profile operations must remain explicit through selection controls and bounded Automation API actions. Row selection, details inspection, and batch selection are different interactions and must not be conflated.

## Profile Rules

Profile Core is the entry point for launch and management.

Profile may bind:

- Fingerprint.
- Browser Storage.
- Proxy.
- Runtime Settings.
- Workspace.

Profile must not store temporary runtime details that belong to runtime state, diagnostics, or audit.

Profile is a durable product asset. It should bind related resources by ID or stable reference rather than duplicating their internal data unless a versioned snapshot is explicitly required.

## Fingerprint Rules

Fingerprint Core owns stable fingerprint data.

New fingerprint fields must define:

- Schema key.
- Type.
- Default behavior.
- Validation.
- Migration strategy.
- Coherence rules.
- Diagnostics expectations.

Fingerprint Core must not depend on patch, hook, inject, CDP, args, or proxy implementation details.

Fingerprint implementation schemes must be recorded in `fingerprint-implementation-matrix.md`.

Fingerprint templates should keep coherent groups together:

- OS.
- Browser family and major version.
- UA and Client Hints.
- Locale and timezone.
- Screen, viewport and DPR.
- Hardware.
- Fonts.
- Graphics.
- Media and capability policy.
- Network-related expectations.

Standalone overrides are allowed only when validation and diagnostics can explain the risk.

## Browser Carriers Rules

Browser Carriers own execution mechanisms only.

Browser Carriers are the implementation carriers selected by Browser Bridge. They are not an independent product path.

Carrier categories:

- Patch.
- Hook.
- Inject.
- CDP.
- Args.
- Proxy.

Carrier categories do not define where code is implemented. Patch, hook, inject, CDP, args, and proxy may each be runtime-level or Chromium-source-level work depending on the required browser coverage. When early, native, worker, service worker, isolated-world, or cross-context behavior cannot be proven from runtime code, the carrier implementation must move into the MaskPilot-owned Chromium source/build path or remain unaccepted.

Carrier names may appear in execution plans, diagnostics evidence, and runtime logs. They must not become product-level data models.

Adding a carrier behavior requires:

- Browser Bridge plan.
- Clear owning input from Fingerprint Core, Proxy Core, Runtime Settings, or Browser Storage.
- Runtime Adapter impact analysis.
- Diagnostics evidence.
- Test or validation path.
- Backlog task update.

Chromium-source carrier work also requires:

- Version-scoped patchset artifact under `browser/chromium/patchsets/chromium-{chromiumMajor}/`.
- Local Chromium source root supplied through local configuration or Runtime Settings, not a committed absolute path.
- Build output evidence from the MaskPilot Chromium build.
- Runtime evidence from the MaskPilot Chromium product executable.
- Reopen condition for Chromium upgrades.

Source directories under `src/` should follow official module names in kebab-case unless a shorter approved path is documented in module boundaries.

Required source paths:

- `src/browser-bridge/` for Browser Bridge.
- `src/browser-carriers/` for Browser Carriers.
- `src/browser-storage/` for Browser Storage.
- `src/persistence/` for Persistence Infrastructure.

Do not introduce aliases such as `carrier-layer/`, `carrier/`, `carriers/`, `browser-carrier/`, `storage-state/`, `storage/`, `storage-layer/`, or `persistence-infrastructure/`.

## Automation Rules

Automation API is a first-class product surface.

Automation may expose:

- Local API.
- SDK.
- Agent Tool API.
- Browser Control API.
- MCP.
- OpenAPI contract.

Automation must not:

- Launch non-MaskPilot browsers as the product path.
- Treat automation framework bundled browsers as accepted product runtime evidence.
- Expose raw CDP as a stable public contract without a separate approved decision.
- Bypass Profile Core, Fingerprint Core, Browser Bridge or Diagnostics Center.
- Hide security or audit risks.

Agent tools must be bounded, schema-defined and auditable.

Automation API behavior that routes product actions must be validated against the real service path when locally available. Contract tests, source checks, and mock ports are supporting evidence only; they do not prove the running Local API, profile lifecycle, runtime status, diagnostics, or packaged Chromium behavior works.

## Diagnostics Rules

Diagnostics Center is the acceptance center.

Diagnostics should explain:

- Expected profile configuration.
- Actual browser-observed value.
- Carrier or runtime mechanism used.
- Evidence source.
- Pass, warn, fail or unverified status.
- Known limitations and reopen conditions.

Logs are inputs to Diagnostics Center. They are not a replacement for diagnostics evidence.

## Documentation Rules

Main documentation must be English.

Localized user documentation must be placed under `docs/user/<locale>`.

Architecture docs must use official module names consistently.

Unapproved terminology must not be promoted to official terms without ownership review.

Engineering documents should be split by purpose:

- Stable project purpose and module architecture in `00` through `02`.
- Standing development rules in `03-development-rules.md`.
- Testing and acceptance standards in `04-testing-and-acceptance.md`.
- Fingerprint implementation schemes in `fingerprint-implementation-matrix.md`.
- Browser Bridge and Browser Carriers design in `chromium-bridge-architecture.md`.
- The task ledger in `roadmap-and-backlog.md`, listed last in the documentation index.

Changing this documentation structure is itself a Governance task. The maintainer must explicitly ask for the documentation-structure change before files are added, removed, split, merged, renamed or repurposed. After confirmation, record the task in `roadmap-and-backlog.md`.

## Portability Rules

This governance model may be reused in other projects only by separating reusable execution policy from MaskPilot-specific product policy.

Reusable execution policy includes:

- Audience-specific entry points for AI agents and human contributors.
- A documented authority order for each audience.
- Clear policy ownership by document.
- A task ledger that records status, acceptance, validation, risks, and commits but does not define behavior policy.
- Mandatory preflight before edits.
- Task classification before edits, with ambiguous or semantically unclear changes tracked by default.
- Acceptance criteria, acceptance matrices, validation type labels, and structured closeout reports.
- Mandatory role gates with single-actor fallback when real multi-agent orchestration is unavailable.
- Real product-path validation for user-observable behavior when the local product path is available.
- Governance audits after contradicted validation or repeated process failures.

Project-specific policy must be replaced, not copied blindly:

- Product purpose, priorities, and non-goals.
- Official module names, module boundaries, and source paths.
- Real product path, runtime dependencies, and acceptance targets.
- Domain-specific design records such as fingerprint implementation schemes or Browser Bridge and Browser Carriers strategy.
- Validation commands, local dependency names, and packaging targets.
- Public terminology restrictions and localization rules.

When adapting this model to another repository, first define that repository's product charter, architecture flow, module boundaries, real product path, validation taxonomy, and task ledger format. Do not keep MaskPilot module names, Chromium runtime rules, fingerprint rules, Browser Bridge rules, or Desktop UI rules unless the target project has equivalent concepts and acceptance needs.

## Governance Failure Handling

When a task reveals a repeatable process failure, the fix order is:

1. Identify the repeatable rule that was missing, ambiguous, or too weak.
2. Update the authoritative governance document that owns that rule.
3. Add or update automated validation when practical.
4. Update `roadmap-and-backlog.md` with the discovery, iteration, validation result, residual risk, and related commit.

Do not treat tests as the only source of governance truth. Tests enforce rules; the docs define the rules future humans and AI agents must follow.

If the user reports that a claimed feature does not work, that validation was insufficient, or that governance was ignored, stop product implementation. First audit the claim, identify whether the failure is a rule gap, test gap, implementation gap, or environment gap, and only then continue with the appropriate fix.

The audit record must include the claimed validation, user-reported failure, actual reproduction path, gap classification, whether governance must change, and the condition for resuming product work. Product implementation may resume only after this audit is recorded.
