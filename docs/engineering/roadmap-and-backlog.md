# Roadmap and Backlog

This file is the only task ledger for MaskPilot.

It records work, status, acceptance, validation, risk, and related commits. It does not store long-lived fingerprint implementation schemes or Browser Bridge architecture. Those belong in:

- `fingerprint-implementation-matrix.md`
- `chromium-bridge-architecture.md`

## Task ID Rules

- Global task IDs use `MP-000`.
- Row numbers, P0/P1/P2 labels, D1/D2 labels, phases, sprints, and chat-specific labels are references only.
- Local sub-IDs must include the parent task, such as `MP-012/I1`, `MP-012/D1`, `MP-012/R1`, `MP-012/A1`, `MP-012/V1`, or `MP-012/F1`.
- Multi-session or exploratory work stays under one parent task until it has a separate goal, owner, acceptance standard, or release boundary.
- Small changes do not need a backlog task only when they do not affect behavior, architecture, schema, API, UI workflow, runtime execution, persistence, diagnostics, acceptance, or release output.

## Task Template

```text
### MP-000 Task title

Status:
Primary Module:
Affected Modules:
Source:

Goal:
Acceptance:
- MP-000/A1:

Discoveries:
- MP-000/D1:

Iterations:
- MP-000/I1:

Risks:
- MP-000/R1:

Validation:
- MP-000/V1:

Follow-up Tasks:
- MP-000/F1:

Related Architecture Docs:
- docs/engineering/...

Related Commits:
- pending
```

## Status Values

- Proposed
- Ready
- In Progress
- Blocked
- Done
- Rejected
- Deferred

## Current Tasks

### MP-001 Establish clean architecture documentation baseline

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Diagnostics Center
- Desktop UI
- Automation API

Source:

- Maintainer requested a clean documentation-first restart after clearing the repository.

Goal:

Create a clean governance and architecture documentation baseline that future human and AI sessions can follow without drifting into new terminology, mixed-language engineering docs, or side task ledgers.

Acceptance:

- MP-001/A1: `AGENTS.md` exists and gives AI agents short, strict entry rules.
- MP-001/A2: `CONTRIBUTING.md` exists and matches the agent governance model for human contributors.
- MP-001/A3: Engineering documentation is English-only.
- MP-001/A4: User documentation has locale folders under `docs/user/<locale>`.
- MP-001/A5: Stable architecture modules are defined and protected.
- MP-001/A6: The backlog is the only task ledger and is listed last in the engineering documentation index.
- MP-001/A7: Fingerprint implementation schemes are not stored in the backlog.
- MP-001/A8: Browser Bridge and Browser Carriers design are not stored in the backlog.

Discoveries:

- MP-001/D1: The task ledger must stay separate from long-lived implementation schemes.
- MP-001/D2: `fingerprint-implementation-matrix.md` and `chromium-bridge-architecture.md` are the proper homes for fingerprint and Bridge/Carrier design.
- MP-001/D3: A separate governance file created ambiguity about where agents should record architecture facts.
- MP-001/D4: Fingerprint capability history must be traceable, but task traceability and implementation-scheme traceability are different responsibilities.

Iterations:

- MP-001/I1: Created initial architecture and governance documentation.
- MP-001/I2: Tightened agent and contributor rules to prevent side documents and concept drift.
- MP-001/I3: Removed the separate governance file, kept fingerprint and Chromium Bridge design documents, and moved the task ledger to `roadmap-and-backlog.md`.

Risks:

- MP-001/R1: Too many living documents can cause agents to write records in the wrong place.
- MP-001/R2: Too few design documents can cause long-lived fingerprint implementation schemes to be buried in task history.

Validation:

- MP-001/V1: Passed. Repository file list contains only the approved documentation baseline files.
- MP-001/V2: Passed. Engineering docs, `AGENTS.md`, `CONTRIBUTING.md`, and `README.md` contain no Chinese prose.
- MP-001/V3: Passed. Deleted-document and old-name scan found no active references outside explicit forbidden-name rules.
- MP-001/V4: Passed. Source directory rules are present in `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `02-module-boundaries.md`.
- MP-001/V5: Passed. Testing and acceptance standards are required reading for AI agents.

Follow-up Tasks:

- none

Related Architecture Docs:

- `docs/engineering/00-project-charter.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `67ffa50` docs: establish architecture baseline MP-001

### MP-002 Normalize task ideas into the clean task ledger

Status: Proposed

Primary Module: Governance

Affected Modules:

- Governance
- all product modules as discovered

Goal:

Review task ideas and record still-relevant work in this backlog using `MP-000` IDs, current module names, current acceptance standards, and current architecture vocabulary.

Acceptance:

- MP-002/A1: Tasks are classified as Done, Rejected, Deferred, or recorded as current `MP-000` tasks.
- MP-002/A2: Non-`MP-000` labels are references only.
- MP-002/A3: No P0/P1, D1/D2, row, phase, or sprint label becomes a global task ID.
- MP-002/A4: Ideas must be classified by module and acceptance criteria before becoming tasks.

Validation:

- MP-002/V1: Compare task coverage against maintainer-approved source material for the migration task.

Related Commits:

- none yet

### MP-003 Rebuild fingerprint architecture records

Status: Done

Primary Module: Fingerprint Core

Affected Modules:

- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Automation API
- Desktop UI

Goal:

Record fingerprint design knowledge in the new documentation model without terminology drift or using the backlog as a capability matrix.

Acceptance:

- MP-003/A1: Fingerprint capability implementation schemes are recorded in `fingerprint-implementation-matrix.md`.
- MP-003/A2: Browser Bridge groups, carrier inventory, and Chromium execution rules are recorded in `chromium-bridge-architecture.md`.
- MP-003/A3: The backlog records task progress, risks, and validation only.
- MP-003/A4: Every recorded concept uses current official module names.
- MP-003/A5: Carrier mechanisms do not shape product-level fingerprint data.

Discoveries:

- MP-003/D1: Fingerprint records should cover browser-observable areas: navigator identity, locale/time, screen, graphics, font/text, canvas/audio/layout, media/capability, network, automation, workers, and diagnostics.
- MP-003/D2: Bridge records should separate bridge group, carrier mechanism, diagnostics evidence, and reopen conditions.
- MP-003/D3: `fingerprint-implementation-matrix.md` is the correct place for capability-level schemes.
- MP-003/D4: `chromium-bridge-architecture.md` is the correct place for Browser Bridge and Browser Carriers strategy.

Iterations:

- MP-003/I1: Reviewed fingerprint and bridge design material.
- MP-003/I2: Recorded capability-level scheme records in `fingerprint-implementation-matrix.md`.
- MP-003/I3: Recorded Browser Bridge and Browser Carriers strategy in `chromium-bridge-architecture.md`.

Risks:

- MP-003/R1: A design record is not proof that the repository currently implements the behavior.
- MP-003/R2: Assumptions must not become product evidence without diagnostics.

Validation:

- MP-003/V1: Passed. Capability coverage is recorded in `fingerprint-implementation-matrix.md`.
- MP-003/V2: Passed. Browser Bridge and Browser Carriers summaries are recorded in `chromium-bridge-architecture.md`.

Related Architecture Docs:

- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `67ffa50` docs: establish architecture baseline MP-001

### MP-004 Establish project skeleton and tooling

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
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

Goal:

Create the first runnable engineering skeleton using the approved module paths, TypeScript baseline, npm scripts, and validation commands.

Acceptance:

- MP-004/A1: Root tooling files exist for npm and TypeScript.
- MP-004/A2: Source directories use only approved module paths.
- MP-004/A3: Alias directories such as `carrier/`, `storage/`, `storage-state/`, or `persistence-infrastructure/` are not created.
- MP-004/A4: `npm run typecheck` succeeds.
- MP-004/A5: `npm test` succeeds or reports a concrete unverified reason.
- MP-004/A6: README documents the baseline development commands.

Discoveries:

- MP-004/D1: Existing reference material uses npm and TypeScript. The new project should keep current MaskPilot module paths instead of reproducing the previous package layout.

Iterations:

- MP-004/I1: Create minimal TypeScript project skeleton.

Risks:

- MP-004/R1: Tooling should remain minimal until the first real module needs additional build, lint, test, desktop, or runtime dependencies.

Validation:

- MP-004/V1: Passed. `npm install` completed and produced a minimal npm lockfile.
- MP-004/V2: Passed. `npm run typecheck` completed successfully.
- MP-004/V3: Passed. `npm test` completed successfully with the module path guard test.
- MP-004/V4: Passed. Source directory scan confirmed only approved module paths exist under `src/`.

Follow-up Tasks:

- none

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `73cacc5` chore: establish project skeleton MP-004

### MP-005 Enforce backlog closeout before task commits

Status: Done

Primary Module: Governance

Affected Modules:

- Governance

Goal:

Prevent completed implementation commits from landing while their backlog entries still show stale status, pending commit notes, or missing validation results.

Acceptance:

- MP-005/A1: Agent entry rules require backlog closeout before committing a completed tracked task.
- MP-005/A2: Contributor rules require backlog closeout before committing a completed tracked task.
- MP-005/A3: Development rules make stale backlog closeout a hard-rule violation.
- MP-005/A4: MP-004 backlog status and related commit notes are corrected.

Discoveries:

- MP-005/D1: MP-004 implementation was committed before the backlog entry was fully synchronized to `Done` and before related commit notes were corrected.
- MP-005/D2: The prior rules required backlog updates, but did not explicitly forbid committing while the backlog still contained stale `In Progress` or `pending` values.

Iterations:

- MP-005/I1: Added explicit backlog closeout gates to `AGENTS.md`, `CONTRIBUTING.md`, and `03-development-rules.md`.
- MP-005/I2: Corrected MP-004 task status and related commit notes.

Risks:

- MP-005/R1: Exact commit hashes cannot be known before a commit is created. The backlog should still record status, validation, and a commit subject or task reference before commit; exact hashes may be added in a later ledger maintenance commit when useful.

Validation:

- MP-005/V1: Passed. MP-004 status is `Done`.
- MP-005/V2: Passed. MP-004 validation results are recorded.
- MP-005/V3: Passed. Rules now explicitly prohibit committing completed tracked tasks with stale `In Progress`, `pending`, or missing validation values.

Follow-up Tasks:

- none

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`

Related Commits:

- `test: enforce backlog closeout MP-005`
- `test: tighten backlog closeout validation MP-005`
