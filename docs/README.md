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
