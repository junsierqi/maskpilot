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

Maintainer-authorized artifact retirement may remove historical packages,test workspaces and raw evidence inside the explicitly named managed output scope. Routine artifact cleanup must preserve Chromium source and the entire compiler-output tree,including outputs not selected by the current local configuration. Protect current runtime/generated-dependency inputs and live user work. Validate canonical roots and refuse linked ancestors,overlapping targets and unavailable process ownership before removal. Child links must be removed as links without following their targets. Record the authorized scope and observed result in the task ledger; do not expand cleanup into source,toolchain or user Profile directories.

Local engineering outputs must be centralized under the repository's ignored `artifacts/` directory. Use `builds/` for compiler and generated dependency outputs and retained compiler baselines, `packages/` for distributable candidates (with `packages/history/` for retained package baselines), `tests/` for fixture workspaces, `evidence/` for acceptance records, `scratch/` for short-lived tool files, and `archive/` for consolidated historical products. Maintained producers must resolve output paths from the repository root and reject lexical traversal, outside absolute paths, and physical escapes through symbolic links or junctions before creating output. Explicit output arguments are subject to the same confinement. Child tools must inherit an in-project temporary directory; scripts that change a caller-owned environment must restore it on exit. Do not create numbered sibling output directories or silently fall back to operating-system temporary locations. Project npm configuration disables automatic bootstrap debug/timing files and isolates their cleanup lookup from global logs. Retain command stdout/stderr and native failure status in managed evidence.

Source checkouts and toolchain dependencies are inputs and may remain external. Product-owned Profile/session data, installed application data and user-directed product exports retain their owning product policies; they are not engineering scratch directories. Generated dependencies used by source execution belong under managed build output, while packaged dependencies remain part of the verified distribution. Historical artifact consolidation must retain original bytes, attempt attribution and an explicit original-to-managed location inventory. Refuse consolidation on platforms without a qualified live-process ownership provider; do not interpret a missing provider as proof of inactivity. Do not rewrite raw historical observations to pretend that their original paths were different, replace cited failures with later success, or delete unique diagnostic inputs solely because they are old. Future tooling and ad-hoc agent commands must use the same managed output categories. Producer inventories must include template expressions,variable-held file paths and embedded child scripts alongside direct writers. Cross-volume consolidation must preserve required access rules as well as file bytes. Permission maintenance must not add files to a historical content inventory. Qualify relocated owned runtime packages at their destination; matching content hashes alone do not establish executable sandbox access. Source input aliases may accommodate older build tools, but generated output must remain physically inside the managed root.

Starting or resuming any Chromium source download requires explicit maintainer confirmation for that download, including clone, fetch, sync, and source-archive retrieval. General authorization to repair, audit, build, or complete the project does not authorize downloading Chromium source or expanding the selected kernel versions. Use existing local source trees within the confirmed task scope until that confirmation is given.

Build and validation wrappers must propagate native-command failures and stop dependent stages. In PowerShell, check native exit codes explicitly; ErrorActionPreference alone does not establish native command success. Restore caller-owned location and script-modified environment when a wrapper returns or throws.

A running tool session is not terminal success. Await its terminal result and inspect the exit status before dependent edits, reads, validation, or stage transitions. When the command publishes or changes files, read back the intended result after terminal success before relying on it. Independent work may continue while the session runs, but must not assume its unfinished output or overwrite files it may still publish.

Planner publication is a dependent-stage gate: when a command writes a tracked task plan, await terminal success and independently read back that ledger entry before issuing any implementation edit. An implementation patch must not share a batch with an unfinished Planner write. A later successful plan write does not retroactively qualify an earlier edit; preserve the affected attempt, return to the missing gate, and reapply and revalidate the change after the gate is current.

Repository validation runners must budget file-level concurrency for the native tools, service processes and child workers that each test launches. Host CPU count alone is not a safe subprocess budget. Scheduling changes must preserve complete canonical discovery, existing assertions, per-operation deadlines and failure propagation; retain failed runs and qualify the same complete entry point after the change.

An encrypted persistence policy must select concrete protection before secret-bearing bytes reach a durable or temporary file. Redaction and an encrypted label are not encryption. Ordinary restoration reads must not rewrite records. Introduce compatible protection through explicit, idempotent maintenance with ownership-fenced publication; unavailable protection or corrupt protected data must preserve existing bytes and must not fall back to plaintext, reset the dataset or report startup readiness. Keep protection material and secret inputs out of executable arguments and logs.

Source edits must preserve Unicode end to end. Use an encoding-safe edit tool or explicitly configured UTF-8 for every native pipeline boundary; an output file's UTF-8 encoding cannot recover text already lost in a shell-to-process pipe. Handle byte-order marks explicitly and restore modified caller encoding. Literal replacement scripts must verify the expected match count instead of silently accepting a no-op. Read back changed multilingual text and non-BMP fixtures as actual code points before relying on those edits or their validation.

Default TypeScript validation must include production entry points and scripts that start or compose the product, in addition to source modules and test contracts. A passing check limited to library code must not be described as production-entry type safety. HTTP transport scripts should compose module services and typed API projections rather than maintain a second routing, authorization, fingerprint-mapping, or record-interpretation implementation.

Module dependency enforcement must inspect every source file, including internal subdirectories, reexports and statically named dynamic imports. Keep application composition dependencies explicit and separate from public Automation API implementation dependencies. Internal refactors must retain stable public exports, avoid cross-module dependency cycles and preserve existing acceptance assertions when source files move. Tests that inspect implementation text must discover the relevant implementation files rather than assume every implementation remains in index.ts.

Cross-module imports must use the module entry or an explicitly documented shared execution/evidence contract. Application composition may connect module ports but must not use that role to reach arbitrary private implementation files. Sibling implementation files should import their local dependencies directly instead of re-entering their public barrel.

Resource metadata editors must expose one canonical name control. Name-only changes preserve existing schemas and unmodified resource data; they must not regenerate defaults from unrelated form fields.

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
- No commit record may be used as a substitute for task Done, validation mapping, Reviewer evidence, or Closer evidence.
- No user-facing delivery or completion claim may present intermediate work, transitional UI, partial migrations, partial refactors, or representative implementations as the completed task.
- No real product-path behavior may be accepted, marked Done, committed as complete, or described as working from mock-only validation.
- No validation claim may omit the validation type: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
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
- [GOV-COMMIT-CLOSEOUT] Commit records and task closeout are separate. A commit must be classified as implementation, validation, governance, ledger-only, follow-up, or closeout. Implementation, validation, governance, ledger-only, or follow-up commits may record progress, but they do not make a tracked task Done or justify completed handoff unless the Done gate, validation mapping, Reviewer evidence, and Closer evidence are satisfied.
- [GOV-STRUCTURED-ACCEPTANCE] Tracked tasks must keep structured acceptance records: acceptance IDs, validation matrix, validation evidence, unverified items with concrete reasons, role gates, related commits with commit type, residual risks, and module-specific validation requirements when applicable. Free-form "tested" or "done" notes cannot replace these fields.
- [GOV-SCOPE-CHANGE] When the maintainer's latest request changes the task target, scope, module, acceptance standard, or validation path, development must classify the change before editing as continuing the current task, expanding the current task, switching to another task, creating a new tracked task, or blocked pending clarification. Work must not proceed by silently mixing stale and current goals.

Untracked work is allowed only when the task is explicitly read-only or when every file change is mechanically non-semantic. Mechanical non-semantic edits are limited to spelling, punctuation, formatting, clearly broken link targets, and pure layout cleanup that do not change rule meaning, authority order, policy ownership, module ownership, validation type, real product-path standard, Done gate, role gates, stop conditions, acceptance criteria, tests, enforcement behavior, product behavior, or release output.

If a request is ambiguous, if semantic impact is unclear, or if the edit can alter what a future human, AI agent, test, product module, runtime path, or acceptance decision must do, the task is tracked by default. The contributor or agent may ask for clarification before editing, but must not use the untracked path for unclear work.

For complex tracked tasks, the execution plan, current progress, completed items, remaining items, risks, validation commands, and validation results must be recorded under the current `MP-000` task in `roadmap-and-backlog.md`. Do not create separate TODO, plan, issue, workflow, or process files for that status record.

For unclear, decomposable, or TODO-style work, follow the detailed execution-item lifecycle owned by `AGENTS.md`. Keep decomposed work under the parent `MP-000` task and do not create new global task IDs only to represent internal TODO items.

Any behavior-changing engineering task must record the acceptance matrix required by `04-testing-and-acceptance.md` in the current `MP-000` task before completion. This applies beyond UI work, including API behavior, runtime behavior, persistence, migrations, diagnostics, automation, build/release behavior, and governance enforcement.

Tracked tasks must not move to Done until each acceptance ID maps to validation evidence in the task record. If an acceptance item remains incomplete, failed, unverified, or blocked, keep the task In Progress, Blocked, or Deferred. The only exception is a task whose explicit goal is to record unavailable facts; in that case, Done requires validation that the unavailable facts were recorded as the accepted output.

Tracked tasks must record role gates in `roadmap-and-backlog.md` before completion. The detailed role-gated lifecycle, including gate order, single-actor fallback, missing-evidence handling, fabricated-role prohibition, and TODO-style decomposition, is owned by `AGENTS.md`.

Before editing, the contributor or agent must restate the current goal, key constraints, and acceptance criteria; confirm the work is for the current user request; record task classification with file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason; check workspace status and relevant diffs; read the relevant implementation, docs, tests, and existing patterns; identify affected modules; and state the intended edits and reason.

If the maintainer changes direction during an active task, record a scope-change classification before editing again. Use one of these classifications:

- Continue current task: the latest request fits the existing goal and acceptance criteria.
- Expand current task: the latest request adds acceptance criteria or affected modules under the same parent `MP-000` task.
- Switch task: the latest request belongs to another existing `MP-000` task.
- Create tracked task: the latest request is a new semantic change that does not fit the current task.
- Blocked pending clarification: the latest request cannot be safely classified from code, docs, tests, or reasonable assumptions.

The classification must identify what prior goal is being continued, expanded, switched away from, or blocked. Do not silently mix earlier goals with the latest request.

Commit records are progress records. Every tracked-task commit reference in `roadmap-and-backlog.md` must identify a commit type:

- `implementation`: product code, test, or script changes that implement scoped behavior.
- `validation`: tests, evidence records, or validation harness changes.
- `governance`: mandatory behavior policy, architecture policy, acceptance policy, or enforcement rule changes.
- `ledger-only`: task status, acceptance, validation, risk, or commit-record updates with no policy or product behavior change.
- `follow-up`: intentionally deferred or corrective work that does not close the parent task by itself.
- `closeout`: final reconciliation after Planner, Implementer, Validator, Reviewer, and Closer evidence exists and the Done gate is satisfied.

An implementation, validation, governance, ledger-only, or follow-up commit may be valid and useful while the task remains In Progress, Blocked, or Deferred. These commit types must not be described as task Done or completed user-facing delivery unless a separate closeout record satisfies `GOV-DONE-GATE` and `GOV-ROLE-GATED-LIFECYCLE`.

When creating or updating tracked task records, use the structured task template literally and satisfy the detailed closeout evidence rules owned by `04-testing-and-acceptance.md`. Do not rely on free-form prose, hidden context, or lower-level validation claims to satisfy acceptance evidence.

Scope ledger edits to the unique actual task heading beneath `Current Tasks`, ending at the next actual task heading. Verify the expected edit match count and read back inserted evidence inside that task, outside fenced examples. The fenced `Task Template` accepts only `MP-000` placeholder identifiers; never append real-task evidence by matching a generic section label that also appears in the template.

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

When one acceptance item awaits a user decision, approval or unavailable dependency, continue independent authorized implementation, validation and review. Name the exact dependent action and its missing prerequisite; do not treat that single item as a reason to stop the remaining authorized work, assume an answer, weaken acceptance or claim the parent task complete.

Destructive Desktop commands that delete persisted records or clear live browser data require an explicit localized confirmation before dispatch. The confirmation identifies the captured target and affected data, including retained resources where relevant. Declining, dismissing or lacking confirmation support must make no destructive request and preserve current drafts. A changed selection cannot retarget a confirmed command; pending commands must exclude duplicate dispatch. Reversible local draft editing is distinct from persisted deletion. Core modules still own lifecycle, dependency and authorization checks; confirmation does not bypass those checks or authorize a cascading purge.

Detailed Desktop UI acceptance mechanics, including realistic field interaction, browser-level input, workflow matrices, reference UI parity, component consistency, formal entry-point validation, and lower-level shortcut limits, are owned by `04-testing-and-acceptance.md`.

Aggregate operational status must account for all owner-projected non-ready results, including failed, partial, pending and unavailable data. A ready banner cannot be inferred solely from the absence of unverified rows. Initial loading, failed reads and an empty workspace cannot establish successful readiness.

Critical operational context must use bounded owner-issued notice/error codes and validated parameters. Privacy filtering must exclude raw paths, values, credentials and free-form payloads while preserving meaningful safe ownership, binding and failure notices.

An acknowledged owner command and a subsequent display read have distinct outcomes. A projection failure must preserve a known command result in the bounded API error response, identify unavailable fields safely and retain the original failure status when applicable. Read-only lists must still report unavailable; missing evidence cannot be replaced with a fabricated summary. Validate both command effects and projection availability before changing their shared composition path.

Desktop command feedback must interpret known owner results independently of HTTP failure caused by unavailable details. A known completed Stop is a completed command with unavailable detail feedback, and its runtime state may advance without replacing unread diagnostic history. Keep runtime actions gated until a fresh complete projection is available; an unknown or mismatched receipt cannot advance the row.

Operational log and audit views must never substitute sample history for loading, empty or failed live evidence reads. Empty persisted evidence remains empty. A failed refresh may retain previously read records only with explicit unavailable feedback; retained records do not establish a current successful read. Demonstration data cannot masquerade as product evidence. Local UI mutations invalidate operational log and audit projections before dispatch and after settlement, including failed or unconfirmed commands. Invalidation must supersede reads started before or during the mutation; later navigation and an active evidence view must read current API projections without requiring an extra manual Refresh. Preserve typed transport outcomes, safe unavailable feedback and protected user editing. This local invalidation does not establish live subscriptions to changes made by another manager.

All live resource views follow the same receipt policy: initial rows are empty, a successful empty list remains empty, and failed reads retain only previously read rows with explicit unavailable status. Reject malformed list or row identities instead of inventing resource IDs. Fixture data must be supplied by explicit fixture APIs and cannot be a production fallback.

Settings editor state is keyed by the owner record. Keep saved projection, draft, pending submission and acknowledgement distinct. Submit only changed fields and preserve each complete argument string. Captured responses cannot navigate or overwrite another record, a newer editor or a focused input. Invalid and uncertain results retain the draft; Revert restores the latest known projection locally. Historical invalid settings require explicit owner-validated repair, never selected default values that hide the invalid record.

The shared Desktop request helper must bound both response-header and body collection, release deadline timers and caller-cancellation listeners after settlement, and preserve explicit caller cancellation. A local response timeout does not cancel or roll back an admitted server operation; write feedback must retain that uncertainty and the local draft until the saved state is checked.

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

The Profile Diagnose native current-page collector must read platform wrappers in an owned isolated reader world, without invoking page-defined globals or getters or granting universal access. If that context cannot be created, report unavailable evidence instead of falling back to the page's main world. Identify the collection world in new evidence provenance; do not relabel historical snapshots as isolated observations.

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

Native call sites that include a MaskPilot helper must declare a permitted GN dependency in their owning target. A private dependency reachable through another target is not an implicit public include contract.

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

Authenticated loopback probes must use a confirmed direct client or explicitly disable inherited development proxies for that loopback request. Keep Local API tokens off proxy routes and use task-owned credentials for transport experiments.

POST idempotency must isolate authenticated callers, request methods and resource paths. Matching in-flight keys and bodies must share one execution; conflicting bodies must fail before executing. A cached result must not cross Profile or token scope, and replay responses must retain the current request ID. Process-local replay does not establish durable exactly-once external effects after restart or uncertain failure.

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
