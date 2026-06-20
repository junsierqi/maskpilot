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

## Governance Policy Anchors

These anchors mirror `AGENTS.md`. Changing a mandatory behavior policy in one authoritative behavior document requires updating the corresponding anchors in the others.

- [GOV-AUTHORITY-ORDER] Contributors must follow the documented authority order and must not use `roadmap-and-backlog.md` as behavior policy.
- [GOV-MANDATORY-PROTOCOL] Contributors must satisfy the required execution protocol before editing, completing, or committing.
- [GOV-VALIDATION-TYPE] Contributors must name the validation type before any completion or commit claim: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- [GOV-REAL-PRODUCT-PATH] Mock-only, fixture-only, source-only, and DOM-only validation cannot prove real product-path behavior.
- [GOV-USER-FEEDBACK-AUDIT] If maintainer feedback contradicts a validation or completion claim, contributors must stop product work and audit validation and governance before changing product code.
- [GOV-DOC-CONSISTENCY] Mandatory behavior policy must stay synchronized across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- [GOV-USER-PATH-EQUIVALENCE] Real product-path validation must use the same entry point and user-observable path affected by the task. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for a formal Desktop UI workflow unless the task explicitly targets that lower-level path.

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

Tracked tasks include feature work, bug fixes, migrations, refactors, API changes, UI changes, and documentation governance changes.

Small changes do not need a backlog task only when they do not affect behavior, architecture, schema, API, UI workflow, runtime execution, persistence, diagnostics, acceptance, or release output. Examples include typos, formatting-only edits, and non-product comments.

Multi-session or exploratory work should stay under one parent task. Record discoveries, iterations, risks, validation evidence, and follow-up tasks inside the parent task instead of creating session-specific task IDs.

Do not create separate TODO, phase, decision, process, workflow, or planning documents.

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
- Start UI work from the user task model before layout or visual polish. UI acceptance must validate the primary user job, object state, valid next actions, and primary/secondary/batch action separation.
- For Profile workspace UI, Profile rows must show the profile identity, runtime state, bound Fingerprint, Proxy, Browser Storage, Runtime Settings, diagnostics state, and the next valid runtime action directly in the row. Start and Stop must not appear together as equivalent row actions.
- Interactive Desktop UI work must include click-level interaction validation for the main controls. Source checks and visual presence are not enough when buttons, selection, forms, navigation, or mode controls are changed.
- Desktop UI work that restores, matches, or uses a reference UI must first record a reference UI parity inventory before product code changes. The inventory must cover screens, navigation, primary workflows, secondary workflows, forms, field groups, row actions, batch actions, empty states, disabled states, drawers, modals, storage workflows, fingerprint workflows, and critical visual structure. Completion cannot be claimed from a representative shell, partial workflow, or screenshot similarity. Every omitted reference behavior must be explicitly recorded as unverified with a concrete reason.
- Real product-path behavior must not be accepted, marked Done, committed as complete, or described as working from mock-only validation. If a change affects launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, or packaged Chromium behavior, validation must exercise the real product path when the local dependency exists. Mock, fixture, source, or DOM tests may support the change, but they cannot replace real product-path validation.
- Desktop UI workflow validation must exercise the formal Desktop UI entry point when the task affects the running desktop product. A hidden temporary Electron harness may support debugging, but it cannot replace `desktop:electron` or the packaged desktop entry point for acceptance of visible user workflows.
- User-window close, click, edit, selection, navigation, import, export, and stop flows must be tested with the closest real user action available. Forced process termination, direct repository mutation, direct service calls, or synthetic lower-level shortcuts may only be supporting evidence and must be named as such.
- Do not let carrier mechanisms shape the fingerprint data model.
- Treat Browser Carriers as the implementation carriers selected by Browser Bridge, not as an independent product path.
- Do not bypass Profile Core, Fingerprint Core, or Browser Bridge from Automation API.
- Do not claim a feature is complete without validation evidence or explicit unverified status.
- Do not import unapproved terminology or implementation shortcuts without module classification and acceptance criteria.
- Public tasks, commits, and engineering docs must describe current MaskPilot goals, modules, and acceptance criteria, not implementation sourcing. They must not use source-origin labels, third-party comparison labels, copying-accusation labels, unauthorized-access labels, predecessor-source labels, or equivalent non-English terms.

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

Do not mark a task Done unless validation passed or every unverified item has a concrete reason.

Mock-only validation cannot satisfy acceptance for real product-path behavior. A product path includes the concrete modules and adapters used by the running product, such as Desktop UI, Local API, Profile Core, Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, Persistence Infrastructure, and the packaged MaskPilot Chromium runtime. If that path is locally available, test it before claiming completion or committing the behavior as complete. If it is not locally available, record the exact missing dependency and do not describe the behavior as working.

Before claiming completion, contributors must identify whether validation was real product-path, mock-only, fixture-only, source-only, or DOM-only. Mock, fixture, source, and DOM checks may support the contribution, but they cannot prove real product behavior.

If review or maintainer feedback shows a claimed validation did not cover the behavior, stop product work, audit the validation gap, and update governance when the gap can recur.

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
- Confirm validation results.
- Confirm the validation type: real product-path, mock-only, fixture-only, source-only, DOM-only, or unverified.
- Confirm real product-path validation for launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, and packaged Chromium behavior when those paths are affected and locally available.
- Update the relevant task entry in `roadmap-and-backlog.md`.
- Confirm that repeatable process failures discovered during the task are fixed in the authoritative governance docs, not only in the local implementation.
- Do not commit a completed tracked task while its backlog entry still says `In Progress`, `pending`, or lacks validation results.
- Update `fingerprint-implementation-matrix.md` when fingerprint implementation schemes changed.
- Update `chromium-bridge-architecture.md` when Browser Bridge or Browser Carriers rules changed.
