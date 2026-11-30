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

Repository tests must create their own isolated writable workspaces and must not require a developer machine's historical test directories,reports,snapshots or location catalogs. Committed source fixtures and explicitly configured owned product runtimes/toolchains are declared inputs; missing required product dependencies must fail explicitly rather than become successful skips. Qualify artifact retirement by running the canonical checks from fresh generated data after history removal and exercising available current native inputs. Explicit maintainer retirement may delete historical raw evidence after its scope,reason and original execution attribution are recorded in the ledger. Retired files are no longer available for replay or new acceptance claims; keep original reported results as historical records and do not rewrite them as freshly reproduced. Current validation may record concrete commands,totals,exit statuses and observations directly in the ledger when the maintainer requests removal of temporary reports.

Engineering output changes require executable confinement controls for outside absolute paths, traversal, linked ancestors, missing parents and alternate working directories. Qualify inherited child temporary paths,generated/embedded writer paths and real maintained producer entry points when dependencies exist. Artifact migrations must independently reconcile original and managed locations, retained bytes and hashes,required root/descendant access rules,active ownership and reference updates. Windows copy controls must compare actual access entries and retain sandbox capability grants. Build-tree relocation must regenerate the actual native graph and preserve the original executable/module/symbol hashes before accepting repaired references. Original observations retain their original paths and attribution through an explicit location inventory. A source-only prohibition does not establish that a real producer stopped writing outside the repository. The standing output categories and producer requirements are owned by `03-development-rules.md`.

A feature is complete only when it is implemented, verified, and explainable through the right module boundary.

Evidence matters. A browser fingerprint capability is not complete because a field exists. It is complete when the system can show the expected value, the execution plan, the carrier behavior, and the observed browser evidence or a clearly documented limitation.

Progress reports for an ongoing validation run must inspect the complete available output and report observed failures, cancellations and skips separately from passes. Classify each reporter record by its actual status; a case-completion line or duration does not mean the case passed. A tail excerpt or a passed-case count cannot establish a clean run. When a command runs nested test processes, identify the scope of each result summary and reconcile child and final totals instead of assuming there is only one summary. Final validation claims require the process exit status and complete result totals, with every failed case reconciled explicitly.

The repository command `npm test` typechecks and uses `scripts/testing/run-repository-tests.mjs` to enumerate regular `.test.js`, `.test.cjs` and `.test.mjs` files under `tests/`, including nested directories, then passes explicit paths to Node. It excludes runtime artifacts and temporary worktree copies instead of relying on Git ignores or default recursive discovery. Its executable fixture covers scope, nested inclusion, empty discovery and child exit propagation. Product-runtime and formal Desktop acceptance remain separate commands and evidence types.

Explicit test invocations must establish that every requested literal input exists and is selected, and retain the selected input inventory. A zero child exit cannot validate an omitted or unmatched file selection. The native evidence runner rejects missing, patterned or duplicate test inputs before starting dependencies or execution, records their hashes and rejects changed inputs; its non-test script mode remains separately classified. Independent suites clear inherited Node test-worker execution context and use consumer-compatible canonical file arguments; an actual executable positive control must prove that the intended test body ran. Explicit literal selections must use the existing guarded native-test entry or an equivalent wrapper that rejects missing,patterned or duplicate inputs before launching Node and retains the checked file/hash inventory. Ad-hoc invocations require the same input check, while actual test outcomes, skipped cases and product-path evidence still determine acceptance.

Pre-commit whitespace validation must cover the complete staged submission, including previously untracked new files. An unstaged `git diff --check` alone does not inspect untracked file contents. Verify `git diff --cached --check`, the intended staged file list and index contents against the reviewed submission before committing.

Cited validation artifacts must be bound to a specific attempt and source inputs. Before rerunning a command that reuses an artifact path, retain the cited files in an attempt-specific snapshot with content hashes and keep the ledger citation aligned with that snapshot. Preserve copied test source as non-discoverable text (for example `.source.txt`) so evidence artifacts cannot be picked up as executable tests. Preserve failed trials separately. For native crash symbolization, retain the original log/dump and module, matching PDB or symbols, tool invocation/output and content hashes before a rebuild can replace symbols. Recovered matching symbols may analyze a retained original module/dump only after binary and CodeView identity checks; label them recovered, never retained original files. Missing original symbols remain an explicit historical limitation. A later successful run must not silently replace evidence for an earlier claim. If the original artifact is already lost, name that historical fact as unverified and reconcile current acceptance to retained evidence; do not reconstruct the old observation from a newer run.

Standalone evidence-export commands must require an explicit attempt-specific destination and publish with exclusive creation. Existing targets, including symlinks, must be refused rather than replaced. Export failure must not skip resource cleanup. If a historical export was overwritten, quarantine the replacement and retain an explicit unavailable-original record; recovered source history must not be represented as the byte-identical original export.

Shared request or command-feedback changes require an inventory of every affected caller. Uncertainty acceptance for one editor cannot establish other writer behavior. Each writer class must distinguish local validation, a definitive rejection and an unconfirmed remote result; actual post-commit lost-response checks must independently observe server or browser effects, preserve drafts and context, and show uncertainty before fresh inspection. Include metadata editors, resource mutations, archive create/save/rename/delete and live import/export/clear when they share the changed helper. Read-only conversion failure must not imply that a later mutation started.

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

Unicode acceptance must establish the actual input code points, not only the intended text in an editing command. Multilingual and non-BMP boundary fixtures must retain their verified input representation; replacement question marks, unmatched localized edits or encoding-loss trials cannot count as Unicode coverage. Keep lossy trials separate and rerun affected checks after an encoding correction. Source-editing mechanics and replacement/readback requirements belong to `03-development-rules.md`.

Governance assertions about where design is documented, defined, listed or stored use source-only document and record validation. Merely naming Browser Bridge or Browser Carriers in that ownership assertion does not establish a runtime behavior target. Actual execution or user-workflow assertions and any stated product-path effects still require real product-path evidence, including when the task's primary module is Governance.

Acceptance disposition and observed outcome are distinct. A Passed record may describe a correctly rejected request, the expected runtime status `failed`, or the `Unverified Items` metadata field. These observations do not turn the acceptance itself into Failed or Unverified. Failed, blocked or unverified acceptance/validation/evidence cannot be relabeled Passed, and negative outcomes require assertions showing that the observed result matches the acceptance criterion.

Fault-injection acceptance must establish that the intended fault is active in the actual consumer before interpreting its response. A requested environment override, permission change or intercepted operation is setup intent rather than proof. Child environment overrides must account for the host's key identity rules, including case-insensitive names on Windows. If the consumer instead starts successfully or the inspection dependency fails before the fault is established, retain a failed or unverified result and correct the control before relying on it.

An injection arm must remain valid until the existing bounded consumer operation reaches its outcome, the intended consumer acknowledges activation, or validation teardown begins. An unrelated fixture timer must not withdraw the arm while Core preflight can still reach the consumer. For synchronous pre-spawn controls, reconcile the activation receipt after the bounded launch outcome. This does not extend product deadlines or the fault's independently bounded hold and release interval; unconfirmed outcomes remain unverified.

Dependency outcomes and their causes must also remain distinct. An empty device inventory, failed connection or backend error alone does not establish missing physical hardware, an unavailable service or a product defect. Before assigning a concrete environmental cause or requesting physical intervention, inspect the relevant consumer/backend and use a discriminating control when available. Retain the observed failure, label unestablished causes as unknown, and record any later successful control without inventing a reason for the change. On Windows, present-only PnP enumeration cannot substitute for the relevant Core Audio/SAPI availability and execution evidence.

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
- [GOV-TASK-CLASSIFICATION] Acceptance records must include the task classification fields required by the execution and development owner docs: file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason. If classification is missing or shows ambiguous, unclear, or semantic work that was not tracked or clarified, the acceptance record cannot satisfy Done.
- [GOV-BEHAVIOR-MATRIX] Any behavior-changing engineering task must record the acceptance matrix owned by this document before completion. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available. A single smoke path cannot satisfy completion for changed behavior.
- [GOV-DONE-GATE] A tracked task may be marked Done only when each acceptance item is validated and each acceptance ID maps to validation evidence. If any acceptance item is incomplete, failed, unverified, or blocked, the task must remain In Progress, Blocked, or Deferred unless the task goal is explicitly to record unavailable facts and validation proves those facts were recorded.
- [GOV-ROLE-GATED-LIFECYCLE] Every tracked task must record Planner, Implementer, Validator, Reviewer, and Closer gates. Role gates are mandatory; multiple contributors or agents are optional. If real multi-agent or multi-contributor orchestration is unavailable, the current actor must perform the gates sequentially and must not fabricate separate agents or reviewers. Decomposed TODO-style execution items must stay under the parent `MP-000` task, map to acceptance evidence, and pass their own role gates. Implementation confidence cannot replace independent validation, review, or closeout evidence.
- [GOV-COMMIT-CLOSEOUT] Commit records and task closeout are separate. A commit must be classified as implementation, validation, governance, ledger-only, follow-up, or closeout. Implementation, validation, governance, ledger-only, or follow-up commits may record progress, but they do not make a tracked task Done or justify completed handoff unless the Done gate, validation mapping, Reviewer evidence, and Closer evidence are satisfied.
- [GOV-STRUCTURED-ACCEPTANCE] Tracked tasks must keep structured acceptance records: acceptance IDs, validation matrix, validation evidence, unverified items with concrete reasons, role gates, related commits with commit type, residual risks, and module-specific validation requirements when applicable. Free-form "tested" or "done" notes cannot replace these fields.
- [GOV-SCOPE-CHANGE] When the maintainer's latest request changes the task target, scope, module, acceptance standard, or validation path, acceptance must classify the change before editing as continuing the current task, expanding the current task, switching to another task, creating a new tracked task, or blocked pending clarification. Work must not proceed by silently mixing stale and current goals.

Acceptance must be recorded in `roadmap-and-backlog.md` for tracked tasks.

Task-classification detail is owned by `AGENTS.md`, `CONTRIBUTING.md`, and `03-development-rules.md`. This document owns the acceptance consequence: a tracked task cannot be accepted, marked Done, or committed as closeout when its task classification is missing, stale, or inconsistent with the executed work.

Each acceptance ID in a tracked task must map to validation evidence before the task can be marked Done. If any acceptance item is incomplete, failed, unverified, or blocked, the task status must remain In Progress, Blocked, or Deferred. A task may still be Done with unavailable facts only when the stated task goal is to record those unavailable facts and validation proves the record exists.

Any behavior-changing engineering task must validate against an acceptance matrix recorded in the current `MP-000` task before completion. This applies beyond UI work, including API behavior, runtime behavior, persistence, migrations, diagnostics, automation, build/release behavior, and governance enforcement. The matrix must cover the expected path, negative and invalid inputs, boundary cases, permissions or unavailable dependencies, persistence or state transitions, cancellation or rollback where applicable, error reporting, observability, and real product-path effects when locally available. A single smoke path cannot satisfy completion for changed behavior.

Tracked-task acceptance must include role-gate evidence before completion. The detailed role-gated lifecycle is owned by `AGENTS.md`; this document owns whether the recorded role evidence satisfies acceptance and Done gates.

Tracked tasks must use structured acceptance records. The record may be concise, but it must preserve these fields:

- Acceptance IDs: each accepted behavior, rule, or output gets a stable `MP-000/A0` item.
- Validation matrix: each acceptance ID maps to expected path, negative and invalid inputs, boundary cases, unavailable dependencies, state transitions, rollback or cancellation where applicable, error reporting, observability, and real product-path effects when locally available.
- Validation evidence: each acceptance ID maps to command output, manual inspection path, source-only inspection, DOM-only inspection, fixture-only evidence, mock-only evidence, real product-path evidence, or unverified reason.
- Unverified items: every unverified item names the missing dependency, missing environment, unavailable fact, or explicit deferral reason.
- Role gates: Planner, Implementer, Validator, Reviewer, and Closer evidence are separate and current.
- Related commits: each commit record names the commit type as implementation, validation, governance, ledger-only, follow-up, or closeout.
- Residual risks: risks that remain after validation are stated separately from incomplete acceptance items.
- Module-specific validation requirements: module test-layer requirements that apply to the task are named or explicitly marked not applicable.

Free-form notes such as "tested", "works", "done", "implemented", or "all good" are not acceptance evidence unless they point to the structured fields above.

Structured Done records must be parseable without inference or hidden context:

- Tracked task records must keep the approved section order: Status, Primary Module, Affected Modules, Source, Goal, Acceptance, Validation Matrix, Discoveries, Iterations, Role Gates, Risks, Residual Risks, Validation, Unverified Items, Follow-up Tasks, Related Architecture Docs, and Related Commits.
- Done records must include every approved task section. A structured checker or reviewer must not accept a Done record merely because the remaining sections are in order.
- Global `MP-000` task IDs must be unique. A new or duplicate task record must not reuse an older task ID to bypass current structured Done closeout rules.
- Acceptance IDs must be unique, use `- MP-000/A0:` bullets, and include substantive acceptance text.
- Every Acceptance bullet must use a declared acceptance ID. Acceptance text must describe verifiable behavior, record state, or governance outcome. Completion placeholders such as "done", "implemented", "fixed", "passed", "all requirements are satisfied", "everything is completed successfully", or repeated filler words are not acceptance criteria.
- Acceptance, validation matrix, validation evidence, role evidence, residual risks, Follow-up Tasks, Related Architecture Docs, and Related Commits in a Done task must not define or imply behavior policy ownership from the task ledger or documentation indexes. If a task record says `roadmap-and-backlog.md`, `docs/README.md`, or a repository `README.md` defines, determines, governs, provides, owns, is responsible for, acts as acceptance authority, or is the source of truth for acceptance or validation routing, the rule must first be promoted to the authoritative governance document before any Done closeout can rely on it. Done records must not contradict the policy ownership split by using ownership verbs such as defines, determines, governs, provides, owns, or is responsible for with the wrong owner document, whether the sentence starts with the owner document or with the policy concept. For example, `CONTRIBUTING.md` must not be described as owning AI execution protocol, `AGENTS.md` must not be described as owning human contributor entry protocol, `03-development-rules.md` must not be described as owning acceptance evidence, and `04-testing-and-acceptance.md` must not be described as owning standing development behavior.
- Every `MP-000/A0` acceptance reference in a task record must be declared in the task's Acceptance section. Acceptance-linked sections such as Validation Matrix and Validation may contain only declared acceptance-ID bullets and must not contain unmapped bullets.
- Structured list sections such as Acceptance, Validation Matrix, Role Gates, Residual Risks, Validation, Unverified Items, Follow-up Tasks, Related Architecture Docs, and Related Commits must put records on following bullet lines, not inline after the section heading.
- Structured list sections must not hide evidence, failures, risks, deferred acceptance, or contradictions in continuation lines.
- Follow-up Tasks in a Done record must not defer validation, real product-path proof, release smoke, packaging proof, end-to-end coverage, integration-suite coverage, or acceptance evidence for any acceptance item in that same task.
- Each validation matrix row must use the labeled field order from the task template. Matrix fields must contain substantive content rather than labels, `none`, placeholders, or "covered by" references.
- Lower-level validation such as mock-only, fixture-only, source-only, DOM-only, helper harnesses, forced process termination, direct service calls, temporary Electron harnesses, direct shortcuts, or lower-level APIs must not claim to prove real product-path, launch, product workflow, user workflow, user-window close workflow, or formal Desktop UI behavior unless the task explicitly targets that lower-level path.
- Validation evidence for a Done task must map each acceptance ID to a passing validation line and concrete evidence such as a command, output, inspection path, source or fixture detail, DOM evidence, mock evidence, real product-path evidence, or a validated unavailable-facts record. Type names, generic filler, hollow backticked text, bare directory names, "output reviewed" claims without evidence, or reviewer assertions are not evidence.
- Acceptance that claims real product-path, launch, start, stop, Local API service path, formal workflow, same user-observable entry point, end-to-end profile start, running browser, browser process, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, packaged Chromium, Desktop UI, click path, user workflow, product workflow, or window-close behavior must be closed with real product-path validation evidence. Source-only, fixture-only, mock-only, DOM-only, manual-inspection, helper-harness, shortcut evidence, governance source tests, worktree commands, or source inspection commands may support the record, but they cannot close that acceptance item.
- Real product-path validation evidence must identify the product entry point, product executable, Local API/Profile Core/Runtime Adapter route, MaskPilot Chromium runtime, browser observation artifact, user action, or runtime evidence used. Generic "inspected runtime output" wording, disallowed browser runtimes, or unrelated commands cannot satisfy real product-path evidence.
- Real product-path validation evidence must include both the product route or runtime used and the observed product result or artifact. Naming only a product command, entry point, ready marker, product executable, Runtime Adapter, or another product component with "output reviewed", "recorded", "stderr output", or equivalent generic wording is not enough. The evidence must identify the relevant product route or runtime, such as Local API, Profile Core, Runtime Adapter, MaskPilot Chromium, packaged product runtime, or product executable, and also name a concrete observed value or artifact: the actual ready marker value, sidecar metadata field and value, UI artifact path or loaded state, runtime status transition from one named state to another named state, browser observation artifact path or identifier, user action result, stderr line or excerpt, early-exit code or handling path where relevant, or another concrete product-path observation. Generic wording such as "runtime status transition passed", "runtime-status transition completed", "transition succeeded", or "transition recorded" is not enough without the actual transition or artifact.
- For criteria whose acceptance and real-path matrix target only Local API behavior, an actual API response field and its explicit observed value are concrete product observations. The matrix must explicitly identify the API-only Local API path, and records must still identify the route and validation type. A field name without its value or generic response wording is insufficient. This evidence does not replace browser, runtime launch, user action or formal Desktop observation when those are the affected entry point or acceptance target.
- Done records must not carry unverified acceptance items. If the task goal is to record unavailable facts, the unavailable facts must be validated as the acceptance result rather than left as an unverified Done item.
- Residual Risks in a Done record must either be exactly `- none` or name a concrete remaining risk, limitation, dependency, or unavailable condition that does not contradict Done acceptance. Placeholder risk bullets such as "pending", "todo", "unknown", "deferred", "because source-only", deferred validation, unverified product behavior, missing product proof, or other bare reasons do not satisfy closeout.
- Residual Risks must not contradict claimed real product-path validation. A Done task cannot keep a residual risk that says the product executable, formal entry point, product runtime, browser observation, or user workflow was not exercised, not observed, not covered, not visited, not tested, not reached, never opened, skipped, did not run, only inferred, remained outside validation, remains absent, lacks exercised coverage, or was otherwise excluded from validation for an acceptance item claimed as passed.
- Role Gates must contain exactly one current bullet for Planner, Implementer, Validator, Reviewer, and Closer using the canonical `- Role:` form. Duplicated, malformed, case-variant, stale, contradicted, placeholder, keyword-only, or continuation-line role evidence does not satisfy the gate.
- Role evidence must name concrete task evidence such as an acceptance ID, command, inspection path, concrete artifact, or valid role reconciliation record and be substantive enough to stand without hidden context. Referenced command or inspection paths must exist or be otherwise recorded as actual validation evidence in the same task. Role evidence must not claim a separate, independent, another, additional, distinct, second, different, third-party, assistant, bot, consultant, external, QA, or otherwise separate agent, reviewer, validator, planner, implementer, or closer ran unless that actor actually ran and wrote evidence into the same task record. This prohibition applies even when any number of inserted qualifiers appear between the distinct-actor adjective and the role name, such as "separate QA reviewer", "separate senior QA reviewer", or "separate highly experienced senior QA reviewer". Generic fixture boilerplate is not substantive role evidence for a Done task.
- Related Architecture Docs in a Done record must cite existing project governance, architecture, or module-owner documents that are actually relevant to the affected modules and acceptance claim. Test files, smoke scripts, implementation files, missing paths, or `none` cannot satisfy Related Architecture Docs for a Done record unless the task's explicit accepted output is the test file or script itself and the owning governance or architecture doc is also cited. Backticking a test, source, or script path does not make it an architecture document.
- Related Commits must type each commit record. Commit hashes must resolve to real Git commits when used, and any hash-like token on the line must be valid. A backticked subject must identify a concrete change rather than generic or hollow evidence, including conventional-commit-shaped subjects such as `feat: done task` or `test: update MP-000` that still do not name a real change.
- Module-specific requirements and Related Architecture Docs must match the affected module. The module-specific requirements field must include concrete checklist content from that module's acceptance requirements, not only the module name, unrelated Governance checks, or a few adjacent evidence terms. For example, Desktop UI closeout must name Desktop UI acceptance mechanics and relevant governance or architecture docs rather than unrelated Governance checks or `none`; Browser Storage closeout must cover import, export, and clear behavior separately, plus persistence, isolation, invalid input handling, unavailable dependency feedback, and sensitive-value handling instead of only redaction, snapshots, or partial storage terms; Persistence Infrastructure closeout must cover read/write behavior, migration, corruption handling, concurrent or repeated writes, rollback or recovery, and data integrity instead of only repository behavior or idempotency.

Module-specific validation requirements are selected by affected module. The common behavior matrix still applies, and the module-specific checklist adds the minimum extra evidence for that module:

- Automation API: route coverage, schema validation, error codes, audit behavior, permission or bounds behavior, and proof that the route does not bypass owning Core or Browser Bridge modules.
- Profile Core: lifecycle state transitions, valid next actions, resource binding behavior, persistence of profile data, and launch-intent boundaries.
- Fingerprint Core: schema, defaults, invalid fields, coherence rules, migration impact, Browser Bridge mapping expectations, and browser-observable diagnostics plan.
- Browser Bridge: complete ExecutionPlan output, carrier selection, owned input mapping, unavailable carrier behavior, and failure handling.
- Browser Carriers: carrier application evidence, unavailable or diagnostic-only status, diagnostics evidence, runtime-level versus Chromium-source-level classification, and reopen conditions.
- Runtime Adapter: launch arguments, environment, profile directory, process state, shutdown behavior, product executable path handling, and cleanup.
- Proxy Core: proxy schema, check behavior, binding behavior, failure feedback, unavailable proxy handling, and browser network exit evidence when the proxy affects runtime behavior.
- Browser Storage: cookie and storage import, export, clear, persistence, isolation, invalid input handling, unavailable dependency feedback, and sensitive-value handling.
- Persistence Infrastructure: read/write, migration, corruption handling, concurrent or repeated writes, rollback or recovery, and data integrity.

- Diagnostics Center: planned configuration, carrier evidence, observed evidence, acceptance summary, evidence source, and separation between logs and diagnostics evidence.
- Desktop UI: control inventory, click-level interaction matrix, input and focus matrix, visual or component consistency check, formal entry-point validation when applicable, and real product-path validation for controls that trigger product behavior.

Browser Carriers verification metadata, including each version-scoped `patch-carriers.json`, must be reconciled to the same kernel's current source, queue, build and runtime evidence at an acceptance checkpoint. Preserve failed historical receipts, but remove obsolete pending-build/runtime facts only when independent evidence maps every affected verification item. A completed bounded verification does not promote broader surface or physical-platform acceptance; intentional unsupported input behavior belongs in the carrier design scope, rather than a false missing-build reason. Source-only consistency checks may guard known qualified record IDs, but cannot qualify a new record, kernel or behavior.

Concurrency validation must respect documented bounded acquisition. Require every acknowledged write to remain exact and unique after restart, but do not require every simultaneous writer to succeed under arbitrary scheduling. Accept a refusal only when its exact safe pre-write error contract is checked and independent observations prove no partial resource or operational fact was written; uncertain or unknown outcomes must fail that retry path. After the concurrent batch settles, an explicit retry must receive its own successful acknowledgement. Include deterministic held-lease refusal, unchanged-data and release/retry controls. Inventory all affected concurrency tests when repairing this mismatch; do not replace failure analysis with isolated reruns or relax production deadlines to satisfy a test.

If a task affects multiple modules, use every applicable module-specific checklist. If a checklist item is not applicable, the validation record must say why instead of silently omitting it.

If a task cannot be fully verified, the unverified item must name the missing fact. Vague deferrals are not acceptable.

Public engineering records must describe current MaskPilot goals, module responsibilities, acceptance, validation, and risks. Validation must reject prohibited reference, comparison, unauthorized-access, predecessor, or equivalent non-English labels in public tasks, commits, and engineering docs.

## Reusable Acceptance Standard

Role-evidence placeholder checks must preserve approved validation-type labels such as `fixture-only` when the record names concrete acceptance evidence. An approved type label is not itself placeholder or fabricated-role evidence, and it does not turn that validation into real product-path acceptance.

For tasks with multiple acceptance items, module-specific checklist coverage is assessed across the applicable validation-matrix rows. A parser must not reject complete coverage merely because rows are separated by newlines, or require the same complete checklist to be copied into every row.

For reuse in another project, preserve the acceptance principles and replace the product-specific evidence targets.

Reusable principles:

- Classify work before editing; ambiguous or semantically unclear changes are tracked by default.
- Every changed behavior needs stated acceptance criteria.
- Every behavior-changing task needs an acceptance matrix before completion.
- Every validation record must name its validation type.
- Commit records are progress records and must be classified separately from task Done or closeout.
- Real product-path behavior requires validation through the same user-observable entry point when locally available.
- Mock-only, fixture-only, source-only, and DOM-only validation are supporting evidence unless the task explicitly targets that lower-level path.
- Completion requires acceptance-to-validation evidence mapping.
- Structured acceptance records must map acceptance IDs to validation evidence, role gates, unverified items, related commit types, residual risks, and module-specific validation requirements.
- Scope changes must be classified before editing continues, so current and stale task goals are not mixed.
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
- Bounded Profile annotations, Unicode limits, partial updates, empty clearing, owner field errors, earlier-record restoration and durable native editor reopen.

For shared Profile command projections, validate auxiliary read failures after create/update/launch/Stop, including committed identity/metadata/references, known terminal states, safe correlated error details and strict list failure. The owned-native diagnostic-storage failure case must retain the failed Profile result and release native resources. Native Desktop Stop and failed Start under unavailable diagnostics must prove actual command effects, explicit unavailable feedback, restored reads and normal reopen; an exception caused by missing response fields is a regression, not accepted unavailability.

The native UI must also display the known runtime state and matching command outcome: completed Stop must not show Failed or retain Running, and failed Start must not retain Stopped. Verify the visible state, outcome item, preserved last-known report ID, unavailable banner and disabled next runtime action; API-body assertions and boolean evidence flags alone do not prove these user-visible facts.

Bound-resource Desktop acceptance must hold an actual resource read while native navigation establishes a newer editor or view. Release the real response and verify the newer input, focus and selection survive; failed or missing reads must not open editable defaults. Include successive resource reads, exact live-data positive control, declined/confirmed discard, no-write checks and normal reopen. Corrupt Proxy reads return safe correlated unavailable errors; storage-write refusal retains explicit uncertainty and duplicate insertion remains a validation conflict.

### Fingerprint Core

Validate:

- Schema.
- Defaults.
- Templates.
- Validation.
- Migration.
- Coherence rules.

### Browser Storage

Portable migration must distinguish a security dimension that the source or target cannot represent from an explicit false/default value. Derive compatibility from both native implementations; Cookie counts or exported JSON equality cannot prove equivalent sending scope. Validate actual same-site and cross-site requests and server-observed headers. If a partition or policy cannot be preserved, reject the complete Cookie record or report its explicit omission with acknowledgement; never drop the attribute while keeping a broader Cookie. Preserve the original record in the protected backup and test both migration directions. Configuration notices and parser fixtures do not replace these native semantic controls.

Validate:

- Cookie import and export.
- Storage isolation.
- Storage migration.
- Session persistence.
- Snapshot metadata-only Rename: owner name/Unicode limits, exact parent/identity, creation time and Cookie preservation, atomic concurrent content writes, idempotent same-name updates, explicit invalid/unavailable errors and historical-record correction.
- Actual native Rename with dirty raw text, delayed success/server rejection, duplicate pointer input, newer name/row/raw edits and focus, Profile/snapshot/view changes, pending controls, explicit Revert and normal reopen. A metadata acknowledgement cannot prove a Cookie-content save.

Cookie transfer acceptance covers JSON/Netscape/separate Set-Cookie round trips, host-only/domain scope, origin/default path, expiry/session/Max-Age precedence, flags/prefixes, empty/invalid/oversized/unsupported input and explicit representational-loss refusal. Assert no archive writes for pure conversion, invalid Save or refused formatted export; complete-batch invalid import must not partially alter native Cookies. Formal Desktop checks must cover per-snapshot format/origin/raw preservation, explicit preview refresh, Save/import acknowledgement, invalid-field focus, delayed/stale/context changes and metadata-only Rename. Real owned-browser header/HttpOnly/isolation and Stop/relaunch evidence remain separate from parser fixtures or API metadata checks. Native complete collections and archived Native exports must preserve exact empty,long,Unicode and Unicode-whitespace Cookie names under their actual producer charset/combined-byte bounds; manual editor and pending-input constraints remain separately validated. A Cookie-free-origin control requires an actual empty Cookie header in a distinct matching scope with a positive Cookie-header control; a different port alone is insufficient because Cookies do not isolate by port. Compare actual source/target Cookie token bytes and scope,without inferring creation-order preservation from a logical export. Logical Cookie export must establish lossless Native UTF8 validation before JSON serialization; older unguarded capabilities cannot qualify. A controlled raw-octet HTTP producer needs an ASCII positive control and actual source sending evidence. Unsupported bytes must refuse logical/live export without creating a converted archive,while complete native-only backup/import and normal source/target reopen preserve the exact original Cookie octets. Desktop whole-backup mode selection requires actual click-level validation separately from renderer fixtures.

### Proxy Core

Explicit direct Proxy acceptance must distinguish the stored Core choice, its Browser Bridge requirement, native launch arguments and the effective native proxy chain. Validate a direct-origin positive alongside a controlled endpoint-proxy positive, first configured navigation and initial Cookies, separate Profiles, immutable running snapshots, normal Stop/relaunch and persisted mode changes. An empty endpoint or argument list does not prove system-proxy bypass. Where an enabled system proxy is locally available, retain before/after target-correlated native proxy-resolution facts without changing host settings. Unspecified lower runtime plans preserving native defaults cannot establish explicit direct Profile routing. Configuration intent, observed route, controlled transport flags and ordinary transport behavior stay separate; a public exit IP alone does not prove that the route was direct. Missing proxy dependencies and unavailable configured-proxy failures must retain their independent negative evidence.

Network evidence must identify the destination, expected success or failure, actual navigation response, and browser error state. A deliberately unavailable proxy proves only the negative path. A local echo page proves local browser traffic only. Neither establishes normal public-network access. When normal public-network access is claimed and an approved reachable proxy or direct route is available, validate that route through the product browser and keep its positive evidence separate from intentional failure cases. A seeded product Profile must not depend on an intentionally unavailable test proxy. Shell or proxy-check connectivity is supporting evidence and does not replace browser navigation.

Proxy check acceptance must separate configuration-derived route data, TCP reachability, endpoint-reported exit IP and external provider facts. A TCP connection cannot close exit-IP or external-facts criteria. Configuration-only and unavailable-fact requests must not make a network connection in the default implementation; a separately configured capable provider remains an independent path. HTTP exit evidence requires a successful, complete, bounded response with a valid supported public IP payload. Authentication/error/redirect responses cannot pass because their body contains an IP-shaped value. Validate requested targets, framing, whole-operation deadlines, body limits, incomplete responses, unsupported transports, credential redaction, invalid-input rollback and persisted result identity/state. Public IPv4 classification follows the [IANA special-purpose registry](https://www.iana.org/assignments/iana-ipv4-special-registry/); a fixture IP body establishes parser/checker behavior, not public Internet access. Standard framing is provided by the [Node HTTP client](https://nodejs.org/api/http.html) for HTTP targets and the pinned Undici dispatcher for HTTPS CONNECT. Socket inactivity timeouts must not be mistaken for cancellation of the whole request. HTTPS checker acceptance must prove normal certificate trust and hostname verification, proxy-only authentication, no redirect or direct fallback, bounded stalled CONNECT/TLS/body handling and owned socket cleanup. Controlled certificate trust belongs only to isolated test processes. Credential mutation tests must distinguish explicit empty-object clearing from malformed nonempty input and verify that rejected input preserves the stored pair. API credential storage/checker success must not be presented as native browser proxy authentication.

Native proxy authentication acceptance requires actual owned-browser requests with independently observed authentication, rather than checker success or a prepared credential file. Cover supported HTTP/HTTPS proxy routing and default ports, CONNECT/target TLS, first requests and applicable document/worker contexts, wrong/absent credentials, unsupported challenges/mechanisms, separate and shared-resource Profile isolation, immutable running snapshots and relaunch. Distinguish proxy authentication from origin-server challenges and verify that secrets stay out of origin requests, public plans/projections, fingerprint configuration and browser/child arguments. Validate protected-input binding, launch rejection, Stop/native-exit cleanup and credential-file consumption. Manager termination must be compared with an unauthenticated native control; neither keep-alive nor process termination may be inferred from sidecar source alone. Controlled TLS using a public test certificate and an explicit ignore policy is separate from public-network navigation under the normal certificate policy.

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
- Strict raw input types, enums, finite safe versions, bounded arrays/text, unknown fields and immutable metadata; rejected input leaves persisted bytes unchanged. Omitted values and explicit clearing are distinct. Complete argument strings retain commas, ordering and duplicates through persistence and native execution.
- Supported historical invalid records remain visibly invalid and block product reads/launch until explicit complete repair. Inspection is read-only, incomplete repair does not write, and repair preserves ownership, creation metadata, unrelated concurrent fields and existing native browser data. Unsupported envelopes/versions/identities stay unavailable. Validate actual API restart, concurrent disjoint updates, unauthorized access, storage failure and owned Chromium launch/Stop; API evidence alone cannot accept the Desktop Settings editor.
- Startup URL ownership, input rejection, empty/default behavior, shared-default isolation and atomic partial updates.
- Actual first configured request with applicable initial Cookies, redirect/download and native error-page outcomes, separate transport/command and diagnostic-storage failure, acknowledgement/retry state and native cleanup. Fault injection is supporting setup, not user Close/Stop acceptance.

### Browser Bridge

Validate:

- Bridge contract.
- Execution plan generation.
- Fingerprint mapping.
- Affected policy-specific carrier selections in mapping tables and narrative must agree with actual generated ExecutionPlans. An executable consistency check must cover changed policy branches; updating a narrative alone cannot close a stale mapping table.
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

Chromium-source changes that add helper includes or target dependencies require `gn check` for the affected native targets, including the changed helper component when applicable. A successful compile/link alone does not prove GN header dependency correctness. Record the target and actual result alongside build and runtime evidence.

Ordered Chromium patch queues must be verified through sequential application or reversal in disposable state. Independent checks of overlapping patches against unchanged files cannot establish queue applicability or checkout drift. Worktree verification must preserve the source files and caller index, report the failing patch, and remove temporary index state on success and failure; regression coverage must include overlapping patches, additions/deletions and conflicts.

Changed build/validation wrappers require native-command failure injection that verifies the outer process fails, dependent stages do not run, and caller state is restored. Fixture commands validate wrapper control flow; real build/runtime claims still require the configured tools and product artifacts.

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
- Sequential and concurrent idempotency replay, conflicting bodies, token/resource isolation and per-request error/header identity.

### Diagnostics Center

Profile summary acceptance must also check aggregate banners against actual failed, partial, pending, unverified and unavailable results, including loading/empty/error and a positive-ready control. A correct row hidden below the viewport does not excuse a contradictory ready banner; screenshots used for review must expose the asserted row state.

Latest-summary acceptance must compare actual Profile projection/report ID/status/plan/time with independently read saved reports through native Diagnose, launch, replacement and normal reopen. Include no-report, foreign Profile, out-of-order/equal-time/large-year selection, bulk read, corrupt envelope/version/acceptance and unavailable-read feedback. A runtime running state or planned configuration cannot establish diagnostic success. Profile runtime labels must preserve the complete Core vocabulary, with actual native crashed/running/stopped and localized fixture coverage; action eligibility remains Core-owned.

Changes to operational codecs or projections must inventory existing user-observable notices and error details, and run the relevant existing real product-path regressions before closeout. Directory non-adoption/ownership, protected binding names, startup and proxy-authentication notices must survive safe structured projection without supplied values. New-flow smoke alone cannot establish that compatibility. Tests for an intentionally changed retention contract must assert exact acknowledged-record survival, not preserve an expectation that records disappear.

Operational evidence durability acceptance must restart the real service/Desktop before opening log or audit views, verify acknowledged action facts and independent concurrent writes survive, and distinguish intent rejection from uncertain terminal recording failure. Test corrupt/unknown versions, permissions, safe metadata, existing Browser Control compatibility and state preservation. Native first-loading, successful-empty and failed-refresh log/audit cases must reject fabricated sample history; failed reads retain known records only with explicit unavailable feedback. Derived log and audit views must agree with the same canonical records.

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

Desktop validation automation must bound connection and command waits, release pending work when a connection closes, and report the current workflow step on failure. A stalled run with no final result is not acceptance evidence.

Native interaction automation must wait for the actual UI transition after a dialog or command before using the next control. A confirmation RPC acknowledgement alone does not prove that a drawer has closed; backend persistence alone does not prove that its response body reached the renderer. Record the exact control phase and preserve reachable failure screenshots, focus and error context before teardown. Missing failure evidence must be reported explicitly rather than reconstructed.

Settings acceptance must use the default Desktop entry and checked native field/select/button input. Cover pristine/dirty/reverted drafts, field errors and focus, optional clears, complete comma/newline arguments, record switching, duplicate pending Save, actual delayed/lost responses, unavailable storage, explicit supported-invalid repair, unsupported metadata, normal reopen and saved owned-native launch effects. A late acknowledgement must preserve newer record/view/editor input and focus. Validate initial/loading/empty/failed/known-row resource receipts through the shared list policy; at least the affected formal resource path must demonstrate actual empty and unavailable reads without fixture substitution.

Also validate default Desktop bootstrap with supported-invalid stored Settings: Profile reads fail explicitly without rewriting records, Settings remains reachable through native navigation, and explicit repair restores the saved native launch path. Shared request acceptance covers stalled headers and success/error bodies, normal/error responses, caller cancellation and released timers through an actual HTTP fixture. A native held write response must reach the actual product deadline, retain the draft with uncertain feedback, and preserve the independently observed committed value; a short fixture deadline cannot establish the formal Desktop deadline.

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

Lifecycle assertions must inspect the specific object's state marker, localized state label, and valid action controls. CSS text-transform casing or unrelated text in a whole-row innerText value must not determine whether a runtime state transition succeeded. Failure diagnostics should retain the observed state marker and action availability so a stale assertion can be distinguished from a product regression.

When a task changes a Desktop UI form or wizard, acceptance must include realistic field-level interaction evidence. The validation must cover user-typed input, value persistence across step changes or rerenders, invalid submission feedback, and focus or navigation to the invalid field or step. Directly setting an input value in a script is supporting evidence only unless the test also proves the observable user interaction and validation behavior.

Desktop UI user input acceptance must use browser or user input primitives such as keyboard events, browser automation typing, or the closest available OS/browser text input path. Direct DOM value assignment, synthetic input events, direct save calls, and direct state mutation are supporting evidence only. If the screen has polling, auto-refresh, async loads, or rerender paths, acceptance must prove user input remains editable, focused where appropriate, and persisted while those mechanisms are active.

When a task changes a Desktop UI workflow, acceptance must validate against an interaction acceptance matrix recorded in the current backlog task. The matrix must cover the happy path, empty input, invalid input, correction after invalid input, cancel/close, dirty state, disabled and enabled states, step or mode changes, rerenders, loading/error/empty states, keyboard or focus behavior, and real product-path effects where available. A single smoke path cannot satisfy completion for a changed workflow.

When a task changes Desktop UI controls or surfaces, acceptance must validate component and affordance consistency for repeated semantic actions across related surfaces. A close, save, cancel, delete, import, export, selection, tab, drawer, modal, or toolbar action must use the same component pattern, visible label strategy, icon treatment, disabled state, focus behavior, and accessible name unless the validation record names a concrete product reason for a variant.

Shared layout selectors and components require an inventory of every affected view, including populated and empty states with realistic record volume and long content. For list/detail changes, validate finding a later record, opening its exact details, scrolling details, closing by the available pointer and keyboard actions, and returning to the original query, filter, selection, scroll position and focus. Checkbox selection must remain distinct from opening details. An empty view or a short first-row smoke test cannot establish long-list usability for another view sharing that layout.

Destructive-control acceptance must inventory persisted Delete and live Clear callers across affected views. Native confirmation must name the exact target and data scope; Cancel, Escape, dialog close and unavailable confirmation support must prove no request or stored/live mutation. Validate confirmed exact-target effects independently, retained shared resources and drafts, pending duplicate exclusion, changed selection, owner rejection for active or referenced resources, unavailable dependencies, uncertain replies and normal reopen. A successful deletion test without cancellation and confirmation evidence cannot establish safe Desktop deletion. Local draft row removal must be classified separately from persisted record deletion.

When Desktop UI work restores, matches, or uses a reference UI, acceptance must validate against a reference UI parity inventory. The inventory must cover screens, navigation, primary workflows, secondary workflows, forms, field groups, row actions, batch actions, empty states, disabled states, drawers, modals, storage workflows, fingerprint workflows, and critical visual structure. A representative shell, partial workflow, or screenshot similarity is not sufficient acceptance. Every omitted reference behavior must be explicitly recorded as unverified with a concrete reason.

If an interactive Desktop UI control triggers real product behavior, acceptance must also validate the real product path when locally available. For Profile Start and Stop, this means exercising Desktop UI or Local API against Profile Core and Runtime Adapter instead of relying only on mocked renderer requests.

If the task affects the running desktop product, acceptance must exercise the formal Desktop UI entry point, such as `desktop:electron` or the packaged desktop entry point. A hidden temporary Electron harness may support debugging, but it cannot replace the formal entry point for visible workflow acceptance.

Formal pointer and keyboard acceptance requires a visible rendering Desktop window. The real-actions smoke checks animation-frame availability before input, rejects covered pointer targets, and has a ten-minute default deadline configurable through `MASKPILOT_DESKTOP_REAL_ACTIONS_TIMEOUT_MS`. Missing interactive rendering or an unavailable native window-control host must remain a concrete unverified dependency; DOM activation and background process liveness do not replace user interaction.

For browser lifecycle workflows, user-window close must be validated with the closest real user action available. Forced process termination is not equivalent to a user closing the browser window and cannot be used as the acceptance proof for runtime status reconciliation.

Desktop application Quit acceptance must cover one/multiple running owned Profiles, no owned sessions, duplicate close, admitted command draining, rejected new requests, actual unavailable storage/control and successful retry. Verify normal host/service exit, owned browser termination, terminal Profile persistence and resource/browser-data survival with valid actions on normal reopen. A stopped-Profile close cannot prove running-Profile shutdown. Private control receipts, request drain fixtures and forced-manager-loss recovery are supporting or separately targeted paths; they cannot replace native normal window-close evidence. Shutdown timeout or failed confirmation must not be reported as graceful success.

Lost-manager recovery acceptance must separately prove other-manager exclusion, confirmed native absence, retained bindings/browser data and valid actions after distinct normal Desktop reopen. Use native Refresh/Start/Stop for the affected Desktop workflow. Include Unicode Profile IDs, spaced paths, exact owner/executable/argument matching, unavailable or ambiguous inspection, unsupported platforms, no read-time directory mutation and newer-snapshot protection. Deliberate manager termination is fault injection, not normal Quit evidence. Establish Cookie durability through a graceful browser restart before fault injection; do not claim the last unflushed writes survive arbitrary process loss.

Electron desktop startup validation must not pass on process liveness alone. A valid desktop startup smoke must prove:

- Electron binary preflight passed.
- Local API sidecar emitted connection metadata.
- Electron loaded the Desktop UI artifact.
- The main process emitted the deterministic desktop-ready marker.
- The smoke failed on early exit, stderr output, or timeout.

Startup-failure acceptance must also invoke the root launcher against a genuinely unavailable startup dependency and observe nonzero exit, startup-failed phase, no ready marker and preserved stored bytes. Fragmented readiness lines, child spawn/error/early exit, invalid connection data, output limits and deadlines require supporting observer tests. A forced cleanup cannot establish normal exit or successful launch.

### Persistence Infrastructure

Validate:

- Database migration.
- File storage.
- Backup and restore.
- Secret handling.
- Data integrity.

File-store acceptance must exercise concurrent mutations through multiple repository instances and processes, reads during replacement, repeated writes, corrupt existing files, and unavailable write locks. Validation must show that acknowledged independent writes survive reload, readers observe complete files, failed mutations preserve existing data, and lock failures do not remove another writer's lock. A serial write/read smoke does not establish concurrent persistence correctness. When the Local API uses the adapter, include concurrent requests and a sidecar restart through the actual HTTP service.

Encrypted-record acceptance requires the actual current-platform protector, authorized reads from another process, unchanged ordinary-read bytes, explicit old-record migration, repeated no-op migration, record-identity mismatch and ciphertext tamper rejection, unavailable-provider recovery and acknowledged-write integrity. Inspect actual stored output, temporary-write output, process arguments and public projections for synthetic secret values. Deliberate authenticated secret-editor/export operations are separate from redacted management projections. Validate startup migration and failure before readiness through the real Local API and the affected packaged Desktop path; codec roundtrips or policy labels alone do not prove product protection. Record account-bound recovery limitations and keep per-dataset atomic maintenance distinct from a cross-dataset transaction.

Private-directory changes require actual current-platform ACL evidence for owned roots and protected descendants, long Unicode paths, repeated maintenance, copied cache identity, linked/foreign objects, provider failure and retained business bytes. Installation changes must prove exact native capability read/execute grants and absence of broad writes. Permission maintenance must also start from a populated stopped native Profile created before that maintenance, prove byte preservation before native relaunch, retain required native sandbox inheritance, reject busy migration before descendant changes, and invalidate prior cache evidence before any incomplete repair can restore a previously trusted root policy. New empty directories cannot substitute for this existing-data transition. Re-run affected native launch, storage, proxy and formal packaged Desktop workflows after changing these permissions; a source check or ACL fixture alone cannot establish browser compatibility. Distinguish ordinary open files whose metadata may safely change from an actually unavailable handle/provider; do not fabricate a busy failure from an open-file label.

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

Native shutdown acceptance must cover a real bounded persistence-cleanup delay that extends beyond an otherwise premature host cutoff, alongside crash and genuinely forced-release negatives. Pin and validate the exact owned parent/child instances before a controlled Network Service pause, acknowledge activation, restore only the fixture's own thread-suspension increments and verify both normal Profile Stop and external native close with an actual explicit permission binding, native absence and Cookie/state/first-request preservation after reopen. Validate current-child normal-shutdown acknowledgement authentication against forged/stale/embedded markers and real unexpected permission-connection loss; acknowledgement alone cannot establish normal exit. Also exceed the native persistence-cleanup deadline with the exact owned Network Service: final incomplete/missing receipts must prevent stopped even after a zero main-process exit, explicit Stop must report failure, prior committed data must survive, and recovery must not reset storage. Validate late final stderr delivery and bounded inherited-pipe cleanup separately; neither stream closure nor a timeout is a successful storage result. An observed failed transition must record its safe available cause once; unavailable cause readers stay explicit, and delayed cause observations must not overwrite newer commands. Native timeout fault controls for API Stop must acknowledge intervention at actual native close dispatch rather than assuming that a pause begun before Core preflight crosses the cleanup deadline. Lower native browser-root Close supports the regression but does not replace actual Desktop user-window close. Fault tooling needs independent wrong-scope and pause/resume controls. A timed dump can perturb exit latency; sampled failures require an unsampled discriminating control before assigning cause or changing lifecycle budgets. Keep native persistence-cleanup allowances, Adapter grace, forced-release deadlines and outer API/Desktop budgets explicit and independently bounded.

Profile Diagnose native current-page acceptance must include a controlled page that supplies a misleading platform getter and overrides a native global. Compare the independent native value with the reported value and current expected configuration, assert the page getter is not invoked by collection, and verify explicit unavailable feedback for missing reader contexts. Ordinary page-script values alone cannot establish native carrier application. Evidence must identify its collection world; an isolated-reader observation does not establish main-world or cross-context equivalence.

Fingerprint-related work must show:

- Fingerprint Core schema or template ownership.
- Browser Bridge mapping, carrier selection, and ExecutionPlan output.
- Browser Carriers execution or diagnostic-only classification.
- Runtime Adapter impact.
- Diagnostics Center evidence plan.
- UI or Automation API exposure only after the previous items are clear.
- Regression tests or the closest practical validation.

Product fingerprint acceptance requires browser observations from a MaskPilot-owned Chromium build produced from source with the relevant Browser Carrier implementations. System Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries can support development diagnostics, but they cannot make a fingerprint behavior accepted.

Native acceptance fixtures must track launch uncertainty before awaiting a launch response: a failed transport or lost receipt does not establish that no browser started. Cleanup must attempt each owned Profile Stop and each independent connection, sidecar and fixture-server release, preserve the original failure alongside cleanup failures, and require acknowledged browser release before deleting browser data. An `AggregateError` wrapper alone is not sufficient failure evidence; the primary assertion or transport error and each cleanup error must remain separately inspectable in the bound attempt artifact. For Profile Stop, verify HTTP202, the requested Profile identity and terminal `stopped` state together; an accepted failed result does not acknowledge release. Body-only transport wrappers must already have checked the actual HTTP status. Lower Runtime Adapter shutdown controls must verify the matching stopped session or independently confirmed native absence. Never swallow Stop failures or treat a failed process/counter observation as confirmed absence. Retain the verified task-owned temporary root with a concrete reason when a launch outcome, lower-level parser lifetime or cleanup remains unconfirmed. Preserve that root after any failed validation even if all releases succeed, so bootstrap failures and browser assertions retain their original persisted evidence; release success does not authorize deleting a failed trial. Root ownership checks and fixture-only cleanup fault tests support this rule; changed callers also require a real owned-browser lost-response control when their launch/cleanup path changes. Positive smoke evidence cannot establish exception-path cleanup. Evidence and report writes must be independent cleanup operations; an archive write failure must not skip any owned resource release or hide the original validation failure.

When correcting native fixture lifetime or failed-data retention, audit every case and affected shared caller in the modified file against the acceptance inventory. Record progressive phase/observation evidence before assertions, keep archive writes independent from resource release, and test failure paths as well as normal completion. Direct native parser children must separately observe main-process exit and release their owned diagnostic streams after release attempts; diagnostic reader disposal is not native exit evidence. A descendant inheriting stderr must not indefinitely hold the test worker after its main process exits. Forced recovery must retain a failed result and data, including original validation and cleanup errors; it cannot satisfy normal-exit acceptance.

Native patch verification must reject source whitespace errors with Git's strict apply checking. Preserve required unified-diff context prefixes; patch-container whitespace attributes do not replace the source check. Validate both a valid queue and a rejected bad-source fixture while preserving the caller's source/index.

UI presence alone does not complete fingerprint behavior.

Stored JSON alone does not complete fingerprint behavior.

Diagnostic-only observation must be labeled as diagnostic-only.

Canvas enforcement acceptance must compare independently decoded lossless export pixels with configured behavior and browser readback across the affected encoding routes. A stable encoded hash proves byte stability only; it does not prove noise was applied to the correct pixels or channels. Different legitimate codec outputs must not be declared inconsistent from byte hashes alone. Validate source-pixel preservation, repeated operations and native error behavior, and keep lossy-codec comparisons distinct from lossless PNG pixel checks.

WebGPU policy acceptance requires a usable adapter/device positive control under the same backend as the disabled case, including an actual GPU buffer or compute roundtrip. Null adapters in both policies and summary feature-status labels cannot establish enforcement. Validate native API/Promise and IDL behavior, normal/fallback/preference requests, exposed document/worker contexts, Profile isolation and relaunch persistence. Controlled software-backend flags stay in isolated fixtures, not product defaults. Qualify the backend separately for each owned kernel, verify admitted flags in the actual process, and retain device/readback positive controls; successful software rendering does not establish physical GPU availability. WebGL and Canvas require independent regression evidence.

Audio policy acceptance requires the same nonzero generated-signal graph under off and stable policies, with an observable native effect and repeated/context/relaunch stability. Validate the shared offline completion event/Promise buffer, mutable get/copy/write behavior, partial-copy tails, native invalid-channel/FFT errors, silence and special-value handling, and analyser float/byte conversion with unchanged live graph input. A changed hash alone cannot establish compatibility, real hardware coherence or detection resistance. Absent worker constructors are inapplicable; no script-visible audio API is manufactured. Lower-entry optional native parser cases must be identified separately from Local API and formal Desktop workflows.

Native numeric acceptance must cover supported fractional values, native precision, ordinary values and range boundaries including overflow/underflow. Verify that Core persistence is unchanged, Bridge expected values use the actual target representation, and strict diagnostics still reject genuinely different running values. An integer-only sample cannot establish a floating-point hardware contract; widening global comparison tolerance cannot replace correct mapping.

Do Not Track acceptance must observe the native getter and actual first configured request independently. Cover enabled, disabled and native passthrough, conflicting stopped user preferences, malformed native wire inputs, first-request Cookies, frame/popup and exposed worker request paths, independent Profiles, immutable live edits and normal restart. Verify that the native overlay does not rewrite the stored browser choice and does not manufacture worker properties. A package that cannot apply explicit intent must fail before configured startup and initial-Cookie acknowledgement, then permit same-Profile repair. Passive Diagnose must ignore page-defined getters, preserve explicit null and leave unavailable readers unverified; it cannot establish request headers or remote site compliance. Formal Desktop editing and normal close remain separate required user-path evidence.

Geometry hit-test acceptance must distinguish early frames without a usable viewport from settled native hit testing. Preserve early geometry observations and validate the native null result for out-of-viewport points under the CSSOM View contract. Every settled context still requires a usable viewport and a true target hit after bounded readiness. A missing settled viewport, wrong target or absent positive control must fail; early viewport lifecycle differences must not be compared as stable fingerprint geometry.

Media permission evidence must distinguish enumeration, permission queries, actual capture authorization, native frame delivery and capture lifetime. Capture authorization requires positive device/request controls alongside denied and invalid requests; a fake permission UI bypass cannot establish the configured permission behavior. Synthetic-device backends establish controlled native API behavior, not physical devices, actual microphone samples or hardware release. Decode real synthetic video frames for video-data claims, exercise active-capture Stop and subsequent recapture for owned-process lifetime, and separate one-camera context coverage from simultaneous camera sharing. A session cookie is not a persistent-cookie control across browser restarts.

The maintained real-input baseline is explicitly invoked with `npm run test:product-media-physical`; it opens local camera/microphone inputs through an owned Profile and controlled site clicks. It is separate from the general repository/native suites and requires actual available inputs and native authorization. Device/backend/permission failures must fail with observed reasons rather than successful skips. Retain aggregate frame/PCM counts and native device/track coherence only, release tracks and owned processes on completion or failure, and keep any cleanup failure visible. This API-native baseline does not replace formal Desktop permission-prompt or capture workflow acceptance.

The explicit native speech baseline is `npm run test:product-speech-playback`. It requires an available native OS output route and actual owned-browser controlled-site clicks; missing output or native synthesis errors must fail, not skip. Use muted utterances, a nonempty real-catalog control and the empty policy. Verify trusted native single start/end events and pending/speaking/paused transitions through pause, resume and cancellation of an active utterance with queued work. Preserve observation and lifetime evidence and verify terminal Profile release. Muted event/queue evidence does not prove acoustic output, custom voice identity or formal Desktop workflows.

## UI Acceptance Standard

Desktop UI work must show:

- ViewModel or API projection source.
- No business logic ownership.
- No hardcoded user-facing product text once localization infrastructure exists.
- click-level interaction validation for changed interactive controls.
- Relevant screenshots or manual inspection when visual behavior matters.
- Reference UI parity inventory and parity validation when the task restores, matches, or uses a reference UI.

## Automation Acceptance Standard

Local API acceptance must identify the actual service response through confirmed direct loopback access. A proxy-generated failure establishes a tooling/routing failure only; reproduce directly and correlate Local API request IDs or its error schema before classifying a service defect. Missing response metadata alone does not establish proxy origin.

Automation API work must show:

- Stable input and output schemas.
- Permission or scope behavior when relevant.
- Audit behavior for controlled actions.
- No raw CDP exposure unless explicitly approved.
- Tests or examples that use MaskPilot Profile paths.

Native Cookie storage acceptance must distinguish a healthy empty jar from an unavailable persistent store using scoped native completion evidence. Cover locked/unwritable dependencies, malformed schema, encrypted-value failure, retained database data, no startup traffic or initial-Cookie acknowledgement on failure, definitive pre-mutation error reporting, normal recovery/restart and independent Profile state. Replaying migration SQL alone cannot establish native backend initialization, recovery, encryption or live Cookie API behavior.

Production package inventory acceptance must compare the package against the owned Chrome target runtime dependency closure, including helper executables and generated resource paths. Validate excluded linker intermediates/debug symbols, unrelated test outputs, missing and escaped dependencies, prior-package preservation and complete manifest bounds. Native qualification must use the final actual package payload; a previously qualified binary with a different resource closure does not establish final-package acceptance.

Native package acceptance must execute the isolated required-contract probe against the actual staged executable, observe a persistent store ready result and normal process exit, and verify the generated artifact file hashes. Cover old/missing contract, malformed/mixed package metadata, modified/missing files and package publication failure without replacing the prior package. Fixture-only probe skips must emit no accepted manifest. Runtime Adapter must reject incompatible package evidence before spawning the selected binary on existing Profile data; a declared contract string or dummy-binary fixture cannot establish native support. These build-time checks support, and do not replace, current-kernel Profile, Browser Storage, fingerprint and formal Desktop acceptance.

Acceptance fixture setup must use methods, paths and response projections verified against the declared Automation API contract and existing callers before execution; REST-shaped item reads must not be guessed from mutation endpoints. Reuse the explicit Runtime Settings collection reader in acceptance tooling instead of inventing item GETs. A route/setup failure before the affected behavior is a harness failure and cannot establish a product failure or acceptance result. Preserve the original attempt, correct the harness and rerun the affected matrix.

Acceptance tooling must separate one-time module loader/bootstrap initialization from repeated observations. Reuse module initialization within a test process instead of re-registering scoped TypeScript loaders for each observation. Native process/state evidence must still be freshly collected on every observation; a cached module is not permission to cache an absence result. Repeated setup must have bounded regression coverage so a harness loader stall cannot be misreported as browser or storage behavior.

Operational evidence freshness acceptance must first load a real cached log/audit view, perform a local mutation, and return through native navigation without an extra Refresh. Hold an actual earlier evidence response across native Start/Stop and verify it cannot replace the current API projection. Cover failed and unconfirmed mutations, reads begun before/during a write, active-view refresh, current read failure retaining known rows with unavailable feedback, non-mutating requests and protected editing. Source/VM controllers support, but do not replace, default visible Electron controls and actual persisted operational evidence.

Controlled WebRTC UDP acceptance must retain the default Network Service sandbox. A host-loopback endpoint blocked by its native OS sandbox cannot prove fingerprint blocking or relay enforcement. Use an independently reachable controlled endpoint for the default positive and the block/relay negatives. On Windows, `MASKPILOT_TEST_STUN_WSL_DISTRIBUTION` may select an existing WSL distribution with Python3 for the receipt-only native UDP fixture; it installs nothing and changes no product flag or OS firewall policy. Record actual endpoint binding receipts and normal provider exit. An unavailable configured provider fails explicitly, and no packets in both default and restricted cases is insufficient evidence.

The native test runner establishes any configured WSL STUN dependency before browser tests, keeps only its owned readiness process alive for the run, and requires normal release afterward. Dependency setup has a separate60s bound and no retry; observer startup remains15s, normal exit5s, and browser/API/CDP deadlines remain unchanged. An unavailable readiness process prevents qualification rather than increasing product timing allowances. The observer executes exact SHA256-checked source via JSON stdin and explicit Python exec, without default-shell source interpretation.

Native protocol crash/detach events must retain their bounded cause and fail pending/future requests instead of being reclassified as transport timeouts. A child-target crash notification does not establish loss of the browser endpoint. Validate real owned renderer failure separately from normal Profile Stop, process lifetime, retained browser state and formal Desktop diagnostic feedback; a forced renderer fault is negative-path evidence, not a normal close-flow proof. Worker-probe asynchronous failures must propagate explicitly and retain progress/original error evidence rather than disappearing behind a parent timer.

Native parser baseline comparisons across separate browser launches must hold the actual runtime mode and relevant host dependencies constant. Plan metadata alone does not prove that prepared launch arguments reached a lower-entry adapter caller. Verify actual native command-line evidence and record each input, mode and observation before assertions. For display cases, isolate parser controls from monitor placement and keep independent headful and headless product-path coverage; a different physical monitor is not evidence that an invalid display override applied.

Native fault fixtures must register cancellation/timeout teardown before arming intervention, with idempotent release of only the exact owned resource even if awaited product cleanup never returns. Persist actual scoped activation receipts before blocking or refusing release; assertions reached only after return cannot qualify a timed-out trial. Native fault fixtures must bind observers and controllers to the exact connected target. Commands issued on independent DevTools connections have no cross-connection execution-order guarantee. Before inducing a fault, confirm setup execution using an actual acknowledgement on the ordered connection or an explicit native event; do not replace acknowledgement with a sleep or an assumed send order. Save phase evidence before assertions so a setup failure cannot be reported as a native fault result. Default Desktop fault acceptance must reopen the actual host and reacquire its ready private API connection before configuration or commands after a normal close; an exited host does not retain a usable API endpoint.

Concurrent acceptance fixtures using production global Profile ownership inspection must use distinct actual Profile IDs across independent app-data roots, unless ambiguity is the subject under test. Isolated directories alone do not establish an unambiguous ID. Preserve the production ownership guard and verify another concurrent Profile remains running and independent while the inspected fixture stops or recovers; do not weaken inspection or serialize away the collision to obtain a pass.
