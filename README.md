# MaskPilot

MaskPilot is a profile-driven fingerprint browser project.

This repository starts from a clean architecture baseline. The project uses a small set of stable module names, strict ownership rules, and evidence-based acceptance so future development can grow without drifting into ad hoc implementation details.

## Core Principles

- Profile is the entry point for launch and management.
- Fingerprint Core owns fingerprint data, schema, validation, templates, migration, and CRUD.
- Browser Storage owns cookies, localStorage, IndexedDB, cache, service workers, and session data.
- Browser Bridge owns the browser boundary and translates product configuration into browser execution through Browser Carriers.
- Browser Carriers own execution mechanisms such as patch, hook, inject, CDP, args, and proxy.
- Runtime Adapter owns concrete runtime integration such as Chromium, Playwright, Puppeteer, and desktop launch.
- Diagnostics Center owns evidence, health, logs, audit, and acceptance reports.
- Desktop UI renders view models and API projections only. It does not own business logic.
- Automation API is a first-class product surface for SDKs, local API, browser control, and AI agents.

## Documentation

`AGENTS.md` is mandatory execution policy for AI coding agents. Agents and contributors must not treat `roadmap-and-backlog.md` as behavior policy; it is the task ledger only.

Read these documents before changing code:

- [Agent Instructions](AGENTS.md)
- [Contributing](CONTRIBUTING.md)
- [Documentation Index](docs/README.md)
- [Project Charter](docs/engineering/00-project-charter.md)
- [Architecture Overview](docs/engineering/01-architecture-overview.md)
- [Module Boundaries](docs/engineering/02-module-boundaries.md)
- [Development Rules](docs/engineering/03-development-rules.md)
- [Testing and Acceptance](docs/engineering/04-testing-and-acceptance.md)
- [Fingerprint Implementation Matrix](docs/engineering/fingerprint-implementation-matrix.md)
- [Chromium Bridge Architecture](docs/engineering/chromium-bridge-architecture.md)
- [Roadmap and Backlog](docs/engineering/roadmap-and-backlog.md)

Engineering documentation is English-only and is the source of truth. User documentation can be localized under `docs/user/<locale>`.

## Development

Baseline commands:

```text
npm install
npm run typecheck
npm test
```

Desktop development commands:

```text
npm run desktop:install-electron
npm run desktop:verify-electron
npm run desktop:electron
```

The Electron binary is a development dependency for the desktop shell. It may download during first setup. This is separate from packaged MaskPilot Chromium, which is built and packaged through the Chromium workflow.

Source directories must use the approved module paths under `src/`. See [Module Boundaries](docs/engineering/02-module-boundaries.md) and [Development Rules](docs/engineering/03-development-rules.md).

## Language Policy

- Code comments: English by default.
- Technical documentation: English by default.
- Commit messages: English.
- API names, schema keys, log keys, and error codes: English.
- Localized user documentation: under `docs/user/<locale>`.
- Conversation with maintainers may use Chinese.

## Current Stage

This repository is in the architecture baseline stage. Implementation should be added module by module, with validation and commits after each completed stage.
