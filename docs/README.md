# Documentation

MaskPilot documentation is split by audience.

## Engineering Documentation

Engineering documentation is English-only and is the source of truth for architecture, development rules, task execution, testing, acceptance, and long-lived implementation schemes.

- [Project Charter](engineering/00-project-charter.md)
- [Architecture Overview](engineering/01-architecture-overview.md)
- [Module Boundaries](engineering/02-module-boundaries.md)
- [Development Rules](engineering/03-development-rules.md)
- [Testing and Acceptance](engineering/04-testing-and-acceptance.md)
- [Fingerprint Implementation Matrix](engineering/fingerprint-implementation-matrix.md)
- [Chromium Bridge Architecture](engineering/chromium-bridge-architecture.md)
- [Roadmap and Backlog](engineering/roadmap-and-backlog.md)

## Policy Ownership

Governance rules are mandatory, but each document has a different owner role:

- `AGENTS.md`: AI execution protocol, required preflight, role-gated lifecycle, stop conditions, and closeout gates.
- `CONTRIBUTING.md`: human contributor entry protocol and commit expectations.
- `00-project-charter.md`: product purpose, product priorities, non-goals, stable module vocabulary, and expansion policy.
- `01-architecture-overview.md`: approved product path, responsibility chain, dependency direction, and forbidden architecture drift.
- `02-module-boundaries.md`: module data, lifecycle, validation, execution, and acceptance boundaries.
- `03-development-rules.md`: standing development behavior, implementation constraints, documentation rules, and governance failure handling.
- `04-testing-and-acceptance.md`: validation types, acceptance evidence, Done gates, acceptance matrices, and closeout evidence.
- `roadmap-and-backlog.md`: task status, acceptance records, validation records, risk, and related commits only.

Detailed rules should live in the document that owns them. Entry documents may repeat short summaries or `GOV-*` anchors, but repeated copies are not a substitute for a clear owning source.

## Reusable Governance Profile

This documentation model is reusable in other engineering projects when the project-specific vocabulary is replaced deliberately. Keep the reusable governance pattern separate from MaskPilot-specific module names and product-runtime rules.

Reusable pattern:

- Audience-specific entry files can exist, such as `AGENTS.md` for AI agents and `CONTRIBUTING.md` for human contributors.
- Stable product direction, architecture flow, module boundaries, development rules, acceptance rules, and task records should have separate owners.
- The task ledger records status, acceptance, validation, risks, and commits only. It must not become behavior policy.
- Task records may describe governance changes as historical evidence, but they must not be cited as policy authority.
- Work should be classified before editing; untracked work should be limited to explicitly read-only tasks or mechanically non-semantic edits, and ambiguous or semantically unclear changes should be tracked by default.
- Behavior-changing work needs acceptance criteria, an acceptance matrix, validation type, and closeout evidence.
- Tracked work needs role-gate records for planning, implementation, validation, review, and closeout; role gates are mandatory, multiple agents are optional, and one person or agent can fill multiple roles only when each gate is recorded separately.
- Role names describe primary work rather than bookkeeping-only functions; each role performs its work and records evidence in order, while the closer reconciles prior evidence without inventing missing records.
- Projects without real multi-agent orchestration must use single-actor sequential role gates and must not fabricate separate agents, reviewers, or validators.
- Decomposed TODO-style work should become acceptance-linked execution items under the parent task, not side TODO files or unrelated global task IDs.
- Mock, fixture, source, or DOM validation cannot prove a real user or runtime path when that path is locally available.
- Repeated process failures should update the owning governance rule and, when practical, an automated governance test.

Project-specific replacement points:

- Product purpose and non-goals.
- Official module names and source paths.
- Real product path and runtime dependencies.
- Required specialist design records.
- Validation commands and local dependency names.
- Public terminology restrictions.

## Living Engineering Documents

These documents change during normal development:

- `roadmap-and-backlog.md`: the only task ledger. It records task status, acceptance, validation, risk, and related commits.
- `fingerprint-implementation-matrix.md`: the fingerprint capability implementation scheme matrix.
- `chromium-bridge-architecture.md`: Browser Bridge and Browser Carriers strategy, inventory, and constraints.

Use this rule:

```text
Every tracked task updates roadmap-and-backlog.md.
Fingerprint implementation schemes update fingerprint-implementation-matrix.md.
Browser Bridge and carrier design updates chromium-bridge-architecture.md.
```

## User Documentation

User documentation may be localized.

- [English user docs](user/en/README.md)
- [Chinese user docs](user/zh-CN/README.md)

## Language Policy

- Engineering docs are English-only.
- Source code comments are English by default.
- Commit messages are English.
- API names, schema keys, log keys, and error codes are English.
- Localized user docs live under `docs/user/<locale>`.
