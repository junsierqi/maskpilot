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

## Mandatory Execution Protocol

Before changing files, the agent must explicitly confirm:

- Current user goal, constraints, and acceptance criteria.
- Relevant governance docs, code, tests, and existing implementation were read.
- Workspace status was checked.
- The affected module and product path were identified.
- The real product path, if affected, was identified before choosing validation.
- Whether any planned validation is mock-only, fixture-only, source-only, DOM-only, or real product-path validation.
- Whether a tracked backlog task is required.

Before claiming completion, marking a task Done, or committing, the agent must explicitly confirm:

- Acceptance criteria were validated against `04-testing-and-acceptance.md`.
- Any real product-path behavior was tested through the real product path when local dependencies existed.
- Mock-only validation was not used to claim real product behavior.
- Every unverified item has a concrete missing dependency or reason.
- `roadmap-and-backlog.md` is updated for tracked tasks.
- Fingerprint implementation schemes and Browser Bridge / Browser Carriers design docs are updated when those areas changed.
- The final response names validation results, unverified items, residual risks, and key technical details.

If the user reports that a claimed feature does not work, that validation was fake or insufficient, that a rule was ignored, or that the agent relied on `roadmap-and-backlog.md` as policy, the agent must stop feature work and run a governance and validation audit before changing product code.

## Governance Policy Anchors

These anchors are consistency markers. Any change to an anchor in this file must be mirrored in `CONTRIBUTING.md`, `docs/engineering/03-development-rules.md`, and `docs/engineering/04-testing-and-acceptance.md`.

- [GOV-AUTHORITY-ORDER] Agents must follow the documented authority order and must not use `roadmap-and-backlog.md` as behavior policy.
- [GOV-MANDATORY-PROTOCOL] Agents must satisfy the Mandatory Execution Protocol before editing, completing, or committing.
- [GOV-VALIDATION-TYPE] Agents must name the validation type before any completion or commit claim: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- [GOV-REAL-PRODUCT-PATH] Mock-only, fixture-only, source-only, and DOM-only validation cannot prove real product-path behavior.
- [GOV-USER-FEEDBACK-AUDIT] If user feedback contradicts a validation or completion claim, agents must stop product work and audit validation and governance before changing product code.
- [GOV-DOC-CONSISTENCY] Mandatory behavior policy must stay synchronized across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- [GOV-USER-PATH-EQUIVALENCE] Real product-path validation must use the same entry point and user-observable path affected by the task. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for a formal Desktop UI workflow unless the task explicitly targets that lower-level path.

## Required Reading

Before any task, read:

1. `docs/README.md`
2. `docs/engineering/03-development-rules.md`
3. `docs/engineering/04-testing-and-acceptance.md`
4. `docs/engineering/roadmap-and-backlog.md`

If the task touches fingerprint schema, fingerprint behavior, browser-observable fields, Browser Bridge behavior, carrier behavior, or diagnostics for fingerprint evidence, also read:

5. `docs/engineering/fingerprint-implementation-matrix.md`
6. `docs/engineering/chromium-bridge-architecture.md`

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

If a task is too small to track in the backlog, say so explicitly before editing.

Small changes do not need a backlog task only when they do not affect behavior, architecture, schema, API, UI workflow, runtime execution, persistence, diagnostics, acceptance, or release output. Examples include typos, formatting-only edits, and non-product comments.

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
- Desktop UI work must start from the user task model before layout or visual polish. For profile operations, Profile rows must make the primary state, bound resources, diagnostics state, and next valid action visible without requiring a separate selected-details panel.
- Interactive Desktop UI work must include click-level interaction validation for the main controls. Source checks and visual presence are not enough when buttons, selection, forms, or navigation are changed.
- Desktop UI work that restores, matches, or uses a reference UI must first record a reference UI parity inventory before product code changes. The inventory must cover screens, navigation, primary workflows, secondary workflows, forms, field groups, row actions, batch actions, empty states, disabled states, drawers, modals, storage workflows, fingerprint workflows, and critical visual structure. Completion cannot be claimed from a representative shell, partial workflow, or screenshot similarity. Every omitted reference behavior must be explicitly recorded as unverified with a concrete reason.
- Real product-path behavior must not be accepted, marked Done, committed as complete, or described as working from mock-only validation. If a change affects launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, or packaged Chromium behavior, validation must exercise the real product path when the local dependency exists. Mock, fixture, source, or DOM tests may support the change, but they cannot replace real product-path validation.
- Desktop UI workflow validation must exercise the formal Desktop UI entry point when the task affects the running desktop product. A hidden temporary Electron harness may support debugging, but it cannot replace `desktop:electron` or the packaged desktop entry point for acceptance of visible user workflows.
- User-window close, click, edit, selection, navigation, import, export, and stop flows must be tested with the closest real user action available. Forced process termination, direct repository mutation, direct service calls, or synthetic lower-level shortcuts may only be supporting evidence and must be named as such.
- Automation API must not bypass Profile Core, Fingerprint Core, or Browser Bridge.
- Reference material is not product history. Public tasks, commits, and engineering docs must describe current MaskPilot goals, modules, and acceptance criteria, not implementation sourcing. They must not use source-origin labels, third-party comparison labels, copying-accusation labels, unauthorized-access labels, predecessor-source labels, or equivalent non-English terms.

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
- Check the current workspace state.
- Read relevant code, docs, tests, and existing implementation.
- Classify the task by affected module.
- Check `roadmap-and-backlog.md` for an existing task, unless the file is being created during bootstrap.
- State what will be changed and why.

## Before Closing

Before closing a task:

- Validate the acceptance criteria.
- If validation, review, or user feedback exposes a repeatable process failure, fix the root governance rule in `AGENTS.md`, `CONTRIBUTING.md`, `docs/engineering/03-development-rules.md`, or `docs/engineering/04-testing-and-acceptance.md` before closing the task. Do not only patch the immediate symptom.
- Do not mark a task Done unless validation passed or every unverified item has a concrete reason.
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
