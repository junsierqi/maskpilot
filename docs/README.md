# Documentation

MaskPilot documentation is split by audience.

## Engineering Documentation

Engineering documentation is split by ownership area. Architecture, development rules, testing, acceptance, and long-lived implementation schemes are defined by the linked owner documents. Audience-specific task execution entry rules are in `AGENTS.md` and `CONTRIBUTING.md`.

- [Project Charter](engineering/00-project-charter.md)
- [Architecture Overview](engineering/01-architecture-overview.md)
- [Module Boundaries](engineering/02-module-boundaries.md)
- [Development Rules](engineering/03-development-rules.md)
- [Testing and Acceptance](engineering/04-testing-and-acceptance.md)
- [Fingerprint Implementation Matrix](engineering/fingerprint-implementation-matrix.md)
- [Chromium Bridge Architecture](engineering/chromium-bridge-architecture.md)
- [Roadmap and Backlog](engineering/roadmap-and-backlog.md)

## Policy Ownership Index

Policy ownership is defined in `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`. This index lists the owner documents for navigation:

- `AGENTS.md`: AI execution protocol, required preflight, role-gated lifecycle, stop conditions, and closeout gates.
- `CONTRIBUTING.md`: human contributor entry protocol and commit expectations.
- `00-project-charter.md`: product purpose, product priorities, non-goals, stable module vocabulary, and expansion policy.
- `01-architecture-overview.md`: approved product path, responsibility chain, dependency direction, and forbidden architecture drift.
- `02-module-boundaries.md`: module data, lifecycle, validation, execution, and acceptance boundaries.
- `03-development-rules.md`: standing development behavior, implementation constraints, documentation rules, and governance failure handling.
- `04-testing-and-acceptance.md`: validation types, acceptance evidence, Done gates, acceptance matrices, and closeout evidence.
- `roadmap-and-backlog.md`: task status, acceptance records, validation records, risk, and related commits only.

Detailed policy text belongs in the owner documents, not this index.

## Reusable Documentation Profile

This project uses a documentation profile that can be adapted elsewhere by replacing project-specific vocabulary in the owner documents.

Replacement points include:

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

Storage reference:

```text
Tracked task records -> roadmap-and-backlog.md
Fingerprint implementation schemes -> fingerprint-implementation-matrix.md
Browser Bridge and carrier design -> chromium-bridge-architecture.md
```

## User Documentation

User documentation may be localized.

- [English user docs](user/en/README.md)
- [Chinese user docs](user/zh-CN/README.md)

## Language Index

Language rules are defined in `docs/engineering/03-development-rules.md`. Localized user documentation is indexed under `docs/user/<locale>`.
