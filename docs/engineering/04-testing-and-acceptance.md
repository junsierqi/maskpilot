# Testing and Acceptance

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

## Acceptance Philosophy

A feature is complete only when it is implemented, verified, and explainable through the right module boundary.

Evidence matters. A browser fingerprint capability is not complete because a field exists. It is complete when the system can show the expected value, the execution plan, the carrier behavior, and the observed browser evidence or a clearly documented limitation.

Mock-only validation is not acceptance for real product-path behavior. Mock, fixture, source, and DOM tests can support development, but launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, and packaged Chromium behavior require real product-path validation when the local dependency exists.

Every validation record must name the validation type:

- Real product-path validation.
- Mock-only validation.
- Fixture-only validation.
- Source-only validation.
- DOM-only validation.
- Manual inspection.
- Unverified with a concrete missing dependency.

Only real product-path validation can prove real product-path behavior.

Real product-path validation must also be path-equivalent to the affected user workflow. A helper harness, forced process kill, direct API call, or lower-level shortcut can support debugging, but it cannot be claimed as acceptance for a formal Desktop UI user workflow unless that lower-level path is the task target.

## Governance Policy Anchors

These anchors mirror `AGENTS.md`, `CONTRIBUTING.md`, and `03-development-rules.md`. They are tested for consistency.

- [GOV-AUTHORITY-ORDER] Acceptance must follow the documented authority order and must not use `roadmap-and-backlog.md` as behavior policy.
- [GOV-MANDATORY-PROTOCOL] Acceptance requires the execution protocol to be satisfied before editing, completing, or committing.
- [GOV-VALIDATION-TYPE] Acceptance records must name the validation type before any completion or commit claim: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- [GOV-REAL-PRODUCT-PATH] Mock-only, fixture-only, source-only, and DOM-only validation cannot prove real product-path behavior.
- [GOV-USER-FEEDBACK-AUDIT] If user or maintainer feedback contradicts a validation or completion claim, stop product work and audit validation and governance before changing product code. The audit record must name the claimed validation, user-reported failure, actual reproduction path, gap classification, whether governance must change, and the condition for resuming product work.
- [GOV-DOC-CONSISTENCY] Mandatory behavior policy anchors, ownership references, and entry summaries must stay synchronized across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`. Entry-point files may summarize required preflight, stop, and handoff behavior, but detailed development rules belong in `03-development-rules.md` and detailed acceptance rules belong in `04-testing-and-acceptance.md` instead of being copied across files.
- [GOV-USER-PATH-EQUIVALENCE] Real product-path validation must use the same entry point and user-observable path affected by the task. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for a formal Desktop UI workflow unless the task explicitly targets that lower-level path.
- [GOV-COMPLETE-HANDOFF] Acceptance must not treat intermediate work, transitional UI, partial migrations, partial refactors, or representative implementations as a completed task. A completed handoff is allowed only after all stated acceptance criteria are validated. If any acceptance item is incomplete, failed, unverified, or blocked, the response must be labeled Progress or Blocked and must not claim the task is complete, done, fixed, or implemented.
- [GOV-CURRENT-TASK-PREFLIGHT] Before acceptance after any user or maintainer correction, interruption, context transition, or resumed work, the latest request, workspace status, and relevant diffs must be rechecked so validation and handoff target the current task rather than stale context.
- [GOV-TASK-CLASSIFICATION] Before editing, work must record task classification fields: file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason. Untracked work is allowed only for explicitly read-only tasks or mechanically non-semantic edits. If the request is ambiguous, semantic impact is unclear, or the edit may change behavior, policy, architecture, validation, acceptance, tests, product output, or contributor/agent obligations, the task must be tracked or clarified before editing.
- [GOV-BEHAVIOR-MATRIX] Any behavior-changing engineering task must record an acceptance matrix before completion. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available. A single smoke path cannot satisfy completion for changed behavior.
- [GOV-DONE-GATE] A tracked task may be marked Done only when each acceptance item is validated and each acceptance ID maps to validation evidence. If any acceptance item is incomplete, failed, unverified, or blocked, the task must remain In Progress, Blocked, or Deferred unless the task goal is explicitly to record unavailable facts and validation proves those facts were recorded.
- [GOV-ROLE-GATED-LIFECYCLE] Every tracked task must record Planner, Implementer, Validator, Reviewer, and Closer gates. Role gates are mandatory; multiple contributors or agents are optional. If real multi-agent or multi-contributor orchestration is unavailable, the current actor must perform the gates sequentially and must not fabricate separate agents or reviewers. Decomposed TODO-style execution items must stay under the parent `MP-000` task, map to acceptance evidence, and pass their own role gates. Implementation confidence cannot replace independent validation, review, or closeout evidence.

Acceptance must be recorded in `roadmap-and-backlog.md` for tracked tasks.

Untracked work is allowed only when the task is explicitly read-only or when every file change is mechanically non-semantic. Mechanical non-semantic edits are limited to spelling, punctuation, formatting, clearly broken link targets, and pure layout cleanup that do not change rule meaning, authority order, policy ownership, module ownership, validation type, real product-path standard, Done gate, role gates, stop conditions, acceptance criteria, tests, enforcement behavior, product behavior, or release output.

If a request is ambiguous, if semantic impact is unclear, or if the edit can alter what a future human, AI agent, test, product module, runtime path, or acceptance decision must do, the task is tracked by default. The contributor or agent may ask for clarification before editing, but must not use the untracked path for unclear work.

Each acceptance ID in a tracked task must map to validation evidence before the task can be marked Done. If any acceptance item is incomplete, failed, unverified, or blocked, the task status must remain In Progress, Blocked, or Deferred. A task may still be Done with unavailable facts only when the stated task goal is to record those unavailable facts and validation proves the record exists.

Any behavior-changing engineering task must validate against an acceptance matrix recorded in the current `MP-000` task before completion. This applies beyond UI work, including API behavior, runtime behavior, persistence, migrations, diagnostics, automation, build/release behavior, and governance enforcement. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available. A single smoke path cannot satisfy completion for changed behavior.

Tracked-task acceptance must include role-gate evidence before completion:

Role names describe the primary work, not a bookkeeping-only function. Each role must perform its primary work and then record evidence for that work in `roadmap-and-backlog.md`.

- Planner evidence proves the task was planned and defines the latest goal, acceptance criteria, affected modules, product path, task classification, and planned validation types.
- Implementer evidence proves the scoped implementation happened and names changed files, but does not count as validation.
- Validator evidence proves acceptance was validated and names validation type, commands or inspection path, acceptance-ID mapping, and concrete unverified reasons.
- Reviewer evidence proves the work was reviewed for boundary compliance, diff scope, missing tests, residual risks, and whether validation is equivalent to the affected product or user-observable path.
- Closer evidence reconciles the plan, implementation, validation, and review records before any Done status or completed handoff.

The task ledger records role evidence; it does not decide policy. Governance documents decide whether tracking is required. Once tracking is required, gates proceed in this order: Planner, Implementer, Validator, Reviewer, Closer. Each role must write its own ledger evidence before the next gate or final handoff. Closer audits that required role evidence exists, but Closer must not invent missing Planner, Implementer, Validator, or Reviewer evidence. If Closer finds missing role evidence, work must return to the missing role so that role's primary work is performed and recorded before closeout resumes.

Role gates are mandatory; multiple contributors or agents are optional. If real multi-agent or multi-contributor orchestration is unavailable, the current actor must provide the role evidence sequentially and state that the current actor completed each gate. Acceptance must not claim that a separate agent, reviewer, or validator completed a gate unless that actor actually ran and wrote evidence into the same `MP-000` task.

The same person or AI agent may provide multiple role records only when the records are separate. A Closer may be the original Planner, but cannot close from the plan alone. Missing, stale, contradicted, fabricated, or non-equivalent role evidence keeps the task In Progress, Blocked, or Deferred.

When work is decomposed into acceptance-linked execution items, acceptance must validate each execution item separately before the parent task can close. Each local sub-ID must map to acceptance evidence, validation type, unverified reasons when applicable, and its own role-gate evidence. A TODO checklist without acceptance mapping and validation evidence cannot be used as completion proof.

If a task cannot be fully verified, the unverified item must name the missing fact. Vague deferrals are not acceptable.

Public engineering records must describe current MaskPilot goals, module responsibilities, acceptance, validation, and risks. Validation must reject prohibited reference, comparison, unauthorized-access, predecessor, or equivalent non-English labels in public tasks, commits, and engineering docs.

## Reusable Acceptance Standard

For reuse in another project, preserve the acceptance principles and replace the product-specific evidence targets.

Reusable principles:

- Classify work before editing; ambiguous or semantically unclear changes are tracked by default.
- Every changed behavior needs stated acceptance criteria.
- Every behavior-changing task needs an acceptance matrix before completion.
- Every validation record must name its validation type.
- Real product-path behavior requires validation through the same user-observable entry point when locally available.
- Mock-only, fixture-only, source-only, and DOM-only validation are supporting evidence unless the task explicitly targets that lower-level path.
- Completion requires acceptance-to-validation evidence mapping.
- Unverified items require concrete missing dependencies or reasons.
- Contradicted validation claims require an audit before product work resumes.

Project-specific evidence targets must be replaced for each repository:

- Real product path.
- Runtime, service, package, or deployment entry point.
- Domain-specific diagnostics or evidence records.
- Required local dependencies.
- Validation commands.
- Task ID format and ledger sections.

## Test Layers

### Workspace Core

Validate:

- Workspace membership.
- Permissions.
- Entitlements.
- Sync policy.

### Profile Core

Validate:

- Profile CRUD.
- Profile lifecycle.
- Binding rules.
- Import and export.
- Launch entry behavior.

### Fingerprint Core

Validate:

- Schema.
- Defaults.
- Templates.
- Validation.
- Migration.
- Coherence rules.

### Browser Storage

Validate:

- Cookie import and export.
- Storage isolation.
- Storage migration.
- Session persistence.

### Proxy Core

Validate:

- Proxy schema.
- Proxy validation.
- Geo resolution.
- WebRTC policy.
- Network exit consistency.

### Runtime Settings

Validate:

- Browser version selection.
- Chromium source root reference validation.
- Chromium build output reference validation.
- Product executable path validation.
- Runtime path validation.
- Launch args allowlist and denylist.
- Extension policy.
- Headless and headful settings.

### Browser Bridge

Validate:

- Bridge contract.
- Execution plan generation.
- Fingerprint mapping.
- Consistency rules.
- Failure handling.

### Browser Carriers

Validate:

- Patch carrier behavior.
- Hook carrier behavior.
- Inject carrier behavior.
- CDP carrier behavior.
- Args carrier behavior.
- Proxy carrier behavior.
- Carrier evidence emission.
- Whether a carrier is runtime-level, Chromium-source-level, or both.
- Version-scoped Chromium patchset artifacts when source-level behavior is required.

### Runtime Adapter

Validate:

- MaskPilot-owned Chromium product browser launch.
- Local source/build path discovery when Chromium-source validation is required.
- Runtime discovery.
- CDP attach.
- Automation framework attach.
- Process state.
- Shutdown.

### Automation API

Validate:

- API contract.
- SDK examples.
- Agent Tool behavior.
- Browser Control behavior.
- Audit entries.
- Permission and bounds.

### Diagnostics Center

Validate:

- Profile health.
- Expected versus actual evidence.
- Carrier evidence.
- Network evidence.
- Automation evidence.
- Logs.
- Audit.
- Reports.

Minimum diagnostics reports must keep these records separate:

- Planned configuration: what Browser Bridge intended for a profile action.
- Carrier evidence: what Browser Carriers attempted or applied.
- Observed evidence: what the browser or external evidence source reported.
- Acceptance: the pass, fail, partial, pending or unverified summary.

Planned configuration is not proof by itself. It may keep a report pending when no carrier or browser evidence exists, but it must not make a report pass without evidence.

### Desktop UI

Validate:

- Rendering.
- i18n.
- Interaction.
- ViewModel mapping.
- API integration.
- No business logic ownership.
- User task model.
- State-driven action availability.
- Primary, secondary, batch, and diagnostic action separation.
- Information required for the main workflow is visible without relying on a selected-details panel.
- click-level interaction validation for buttons, selection controls, forms, navigation, mode controls, and other changed interactive controls.

Profile workspace acceptance must verify:

- Profile is the primary managed object.
- Profile rows show bound Fingerprint, Proxy, Browser Storage, Runtime Settings, diagnostics state, runtime state, and updated time.
- Each Profile row exposes exactly one valid primary runtime action for the current state.
- Running profiles expose Stop, while non-running profiles expose Start.
- Start and Stop are not shown together as equivalent row actions.
- Batch actions use explicit selection controls and bounded Automation API endpoints.
- Changed row actions, batch selection, edit, diagnose, navigation, and form controls can be clicked and dispatch the expected bounded Automation API request or state transition.

Source checks, DOM presence, and visual presence are not enough for interactive Desktop UI acceptance. When a task changes an interactive control, validation must include a renderer interaction smoke, browser automation, or equivalent click-level interaction evidence.

When a task changes a Desktop UI form or wizard, acceptance must include realistic field-level interaction evidence. The validation must cover user-typed input, value persistence across step changes or rerenders, invalid submission feedback, and focus or navigation to the invalid field or step. Directly setting an input value in a script is supporting evidence only unless the test also proves the observable user interaction and validation behavior.

Desktop UI user input acceptance must use browser or user input primitives such as keyboard events, browser automation typing, or the closest available OS/browser text input path. Direct DOM value assignment, synthetic input events, direct save calls, and direct state mutation are supporting evidence only. If the screen has polling, auto-refresh, async loads, or rerender paths, acceptance must prove user input remains editable, focused where appropriate, and persisted while those mechanisms are active.

When a task changes a Desktop UI workflow, acceptance must validate against an interaction acceptance matrix recorded in the current backlog task. The matrix must cover the happy path, empty input, invalid input, correction after invalid input, cancel/close, dirty state, disabled and enabled states, step or mode changes, rerenders, loading/error/empty states, keyboard or focus behavior, and real product-path effects where available. A single smoke path cannot satisfy completion for a changed workflow.

When a task changes Desktop UI controls or surfaces, acceptance must validate component and affordance consistency for repeated semantic actions across related surfaces. A close, save, cancel, delete, import, export, selection, tab, drawer, modal, or toolbar action must use the same component pattern, visible label strategy, icon treatment, disabled state, focus behavior, and accessible name unless the validation record names a concrete product reason for a variant.

When Desktop UI work restores, matches, or uses a reference UI, acceptance must validate against a reference UI parity inventory. The inventory must cover screens, navigation, primary workflows, secondary workflows, forms, field groups, row actions, batch actions, empty states, disabled states, drawers, modals, storage workflows, fingerprint workflows, and critical visual structure. A representative shell, partial workflow, or screenshot similarity is not sufficient acceptance. Every omitted reference behavior must be explicitly recorded as unverified with a concrete reason.

If an interactive Desktop UI control triggers real product behavior, acceptance must also validate the real product path when locally available. For Profile Start and Stop, this means exercising Desktop UI or Local API against Profile Core and Runtime Adapter instead of relying only on mocked renderer requests.

If the task affects the running desktop product, acceptance must exercise the formal Desktop UI entry point, such as `desktop:electron` or the packaged desktop entry point. A hidden temporary Electron harness may support debugging, but it cannot replace the formal entry point for visible workflow acceptance.

For browser lifecycle workflows, user-window close must be validated with the closest real user action available. Forced process termination is not equivalent to a user closing the browser window and cannot be used as the acceptance proof for runtime status reconciliation.

Electron desktop startup validation must not pass on process liveness alone. A valid desktop startup smoke must prove:

- Electron binary preflight passed.
- Local API sidecar emitted connection metadata.
- Electron loaded the Desktop UI artifact.
- The main process emitted the deterministic desktop-ready marker.
- The smoke failed on early exit, stderr output, or timeout.

### Persistence Infrastructure

Validate:

- Database migration.
- File storage.
- Backup and restore.
- Secret handling.
- Data integrity.

## Minimum Closeout Standard

Every completed task must use this closeout report:

- Changes.
- Completed items.
- Incomplete items.
- Validation results.
- Unverified items and reasons.
- Residual risks.
- Key technical details.

This closeout report is mandatory for every user-facing delivery or completion claim. A response that only says the task is done, fixed, implemented, or updated is not a valid handoff. If any acceptance criterion remains incomplete, failed, unverified, or blocked, the response must label the work as Progress or Blocked and must not claim completed delivery.

After interruptions, resumes, context compaction, maintainer corrections, or contradicted feedback, acceptance must repeat the current-task preflight before handoff. The validation and final report must answer the latest user request, not an earlier task retained in conversation history.

For tracked tasks, the task entry must include:

- Final status.
- Acceptance result.
- Validation evidence.
- Role-gate evidence for Planner, Implementer, Validator, Reviewer, and Closer.
- Local execution item evidence when the task was decomposed.
- Unverified items and reasons.
- Residual risks.
- Related commits when available.

## Validation Preference

Prefer direct automated tests.

Prefer real product-path validation over mock-only validation for behavior that users execute in the running product. If the real path is unavailable, the validation record must name the missing dependency and the behavior must remain explicitly unverified.

When automated tests are not available, use the closest practical validation:

- Typecheck.
- Lint.
- Build.
- Script validation.
- Service startup.
- Manual inspection of critical flows.
- Diagnostic evidence.

## Failure Handling

When validation fails:

- Identify whether the failure is related to the current change.
- Fix related failures when feasible.
- Report unrelated failures without hiding them.
- Report blockers clearly when they cannot be fixed in the current task.

When validation reveals a repeatable process failure:

- Identify the missing or weak governance rule.
- Update the authoritative governance document before closing the task.
- Add or update automated validation when practical.
- Record the discovery, iteration, validation result, residual risk, and related commit in `roadmap-and-backlog.md`.

Automated tests are enforcement. They are not a replacement for the documented rule that future humans and AI agents must read.

When user feedback contradicts a previous completion or validation claim:

- Stop product implementation.
- Reproduce or inspect the reported behavior with the closest real path available.
- Identify whether the previous validation was mock-only, fixture-only, source-only, DOM-only, incomplete, or genuinely real product-path.
- Record the claimed validation.
- Record the user-reported failure.
- Record the actual reproduction path.
- Classify the gap as a rule gap, test gap, implementation gap, or environment gap.
- State whether governance must change.
- State the product work resume condition.
- Correct the governance rule first if the failure can recur.
- Do not re-claim completion until the corrected validation standard passes or the missing dependency is explicitly recorded as unverified.

## Fingerprint Acceptance Standard

Fingerprint-related work must show:

- Fingerprint Core schema or template ownership.
- Browser Bridge mapping, carrier selection, and ExecutionPlan output.
- Browser Carriers execution or diagnostic-only classification.
- Runtime Adapter impact.
- Diagnostics Center evidence plan.
- UI or Automation API exposure only after the previous items are clear.
- Regression tests or the closest practical validation.

Product fingerprint acceptance requires browser observations from a MaskPilot-owned Chromium build produced from source with the relevant Browser Carrier implementations. System Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries can support development diagnostics, but they cannot make a fingerprint behavior accepted.

UI presence alone does not complete fingerprint behavior.

Stored JSON alone does not complete fingerprint behavior.

Diagnostic-only observation must be labeled as diagnostic-only.

## UI Acceptance Standard

Desktop UI work must show:

- ViewModel or API projection source.
- No business logic ownership.
- No hardcoded user-facing product text once localization infrastructure exists.
- click-level interaction validation for changed interactive controls.
- Relevant screenshots or manual inspection when visual behavior matters.
- Reference UI parity inventory and parity validation when the task restores, matches, or uses a reference UI.

## Automation Acceptance Standard

Automation API work must show:

- Stable input and output schemas.
- Permission or scope behavior when relevant.
- Audit behavior for controlled actions.
- No raw CDP exposure unless explicitly approved.
- Tests or examples that use MaskPilot Profile paths.
