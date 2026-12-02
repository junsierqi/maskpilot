# MaskPilot

MaskPilot is a profile-driven fingerprint browser project.

This repository starts from a clean architecture baseline. The project documentation links below define the architecture, ownership, development, and acceptance model.

## Architecture

Architecture and module ownership are defined in [Project Charter](docs/engineering/00-project-charter.md), [Architecture Overview](docs/engineering/01-architecture-overview.md), and [Module Boundaries](docs/engineering/02-module-boundaries.md).

## Documentation

Execution, contribution, and acceptance policy are defined in the linked governance documents. The roadmap is linked as the task ledger.

Key documents:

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

Documentation ownership and localization structure are indexed in [Documentation Index](docs/README.md) and defined in the governance documents.

## Development

Lightweight platform CI uses ordinary Windows, Linux and macOS GitHub runners for locked dependency installation, script syntax and TypeScript checks. Windows runs the complete canonical `npm test`; Linux/macOS run the explicit input-hashed portable logic inventory in `scripts/testing/run-portable-tests.mjs`. This separate suite does not remove canonical tests or claim protected file-store, native browser or formal Desktop acceptance. Run `node scripts/testing/check-script-syntax.mjs` locally to parse maintained JavaScript, Bash and Windows PowerShell scripts without executing them; PowerShell parsing runs in the Windows matrix job. These checks do not fetch or compile Chromium. Native Linux/macOS builds and packaging require separately provisioned owned kernels, platform protection and signing dependencies; mobile applications are separate work.

Engineering outputs are centralized under the ignored `artifacts/` root. Build, package, test, evidence, scratch and historical archive locations follow [Development Rules](docs/engineering/03-development-rules.md). Use `npm run artifacts:list` to inspect consolidated locations and `npm run artifacts:locate -- <original-path>` to resolve a retained historical artifact after relocation. Original observations keep their original provenance; the location catalog records the move. Catalogs and raw historical files may later be explicitly retired; location lookup applies only while those records are retained. Current configured compiler/runtime inputs remain normal outputs and are protected from historical cleanup.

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

Approved source paths are defined in [Module Boundaries](docs/engineering/02-module-boundaries.md) and [Development Rules](docs/engineering/03-development-rules.md).

## Language

Language rules are defined in [Development Rules](docs/engineering/03-development-rules.md) and indexed in [Documentation Index](docs/README.md).

## Current Stage

The current implementation stage is recorded in [Roadmap and Backlog](docs/engineering/roadmap-and-backlog.md).
