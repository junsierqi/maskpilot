# Project Charter

## Purpose

MaskPilot is a local-first, profile-driven fingerprint browser platform for controlled browser identity management, browser automation, diagnostics, and AI agent workflows.

The project goal is not to collect unrelated tricks. The goal is to build a maintainable system where fingerprint data, browser execution, browser storage data, automation, diagnostics, and UI are separated by clear ownership.

MaskPilot is also a browser distribution project. The product runtime is a MaskPilot-owned Chromium build produced from source with MaskPilot Browser Carriers. System Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, and downloaded browser binaries may be used for development diagnostics, but they are not the accepted product runtime for fingerprint behavior.

This charter is mandatory product direction. Work that conflicts with this charter must stop for an architecture review before implementation continues.

## Product Direction

MaskPilot should support:

- Profile-based browser identity management.
- MaskPilot-owned Chromium source build, patchset management, build output packaging, and runtime launch.
- Coherent fingerprint configuration and validation.
- Isolated Browser Storage, including cookies and local browser data.
- Proxy and network exit configuration.
- Browser launch and runtime control.
- Local API, SDK, browser control, and AI agent use cases.
- Diagnostics that explain expected values, actual browser evidence, and execution state.
- A desktop UI that can be redesigned without changing core behavior.
- Future workspace, team, license, and cloud sync capabilities.

## Product Priorities

MaskPilot is a fingerprint browser first.

The primary product priority is a coherent, profile-driven browser identity that can be launched, controlled, diagnosed, and maintained through stable module boundaries.

The priority order is:

1. Fingerprint correctness and profile consistency.
2. Browser Bridge and Browser Carriers execution integrity.
3. Diagnostics evidence and acceptance.
4. Profile storage, import, export, and lifecycle.
5. Automation API and AI agent workflows on top of the same product path.
6. Desktop UI usability, localization, and redesign flexibility.
7. Workspace, team, license, and cloud sync expansion.

Workflow polish, commercial features, and broad team or cloud workflows should not outrank fingerprint correctness unless the priority order is explicitly changed in this charter or another authoritative governance document. `roadmap-and-backlog.md` may record the task, decision history, validation, risk, and related commits, but it must not define product priority policy.

## Non-Goals

MaskPilot should not:

- Treat one-off browser patches as the product architecture.
- Let UI components own business rules.
- Let carrier mechanisms shape the fingerprint data model.
- Introduce new top-level concepts without ownership review.
- Claim a capability is complete without diagnostics or equivalent evidence.
- Import unapproved terminology or implementation shortcuts without architecture classification.

## Stable Module Names

These are the official top-level modules:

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

These names are stable architecture vocabulary. New work must classify itself under one or more of these modules before implementation starts.

MaskPilot Chromium is the top-level product runtime target for the fingerprint browser. It is the browser runtime the product builds, packages, launches, and validates. Its implementation ownership is split across Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, Runtime Settings, and related product modules unless this charter explicitly defines a separate `MaskPilot Chromium` module later. Do not use `MaskPilot Chromium` as a catch-all ownership bucket that bypasses those module boundaries.

## Concept Rules

- Do not use `Browser Boundary` as an official module name. Use `Browser Bridge`.
- Do not use `Carrier Layer` as an official module name. Use `Browser Carriers`.
- Do not use `Storage State` or `Storage Layer` as official module names. Use `Browser Storage` and `Persistence Infrastructure`.
- Do not use `Domain` as an official architecture layer.
- Do not use `Identity` or `State Identity` as official architecture layers.
- Do not use `Surface` as a top-level module. It may only describe an observable browser category inside Fingerprint Core or Diagnostics Center.

## Architecture Commitments

- Profile is the entry point for launch and management.
- Fingerprint is a core data model, not a carrier-specific format.
- Cookies and browser storage data belong to Browser Storage, not Fingerprint Core.
- Browser Bridge is the browser boundary and bridge contract. It translates profile-owned configuration into browser execution through Browser Carriers.
- Browser Carriers are the implementation carriers selected by Browser Bridge. They execute mechanisms and do not own product data.
- Browser Carriers must not bypass Browser Bridge, reverse-drive Fingerprint Core schema, or become a product-level control model.
- Patch, hook, inject, CDP, args, and proxy are carrier mechanisms. Any carrier may have a Chromium-source implementation when early, native, worker, service worker, or cross-context coverage requires it.
- Runtime Adapter integrates concrete runtimes and automation frameworks, but product fingerprint acceptance requires the MaskPilot-owned Chromium build path.
- Diagnostics Center is the acceptance gate, not just a log viewer.
- Desktop UI renders projections. It does not own business logic.
- Automation API must not bypass Profile Core, Fingerprint Core, or Browser Bridge.
- Persistence Infrastructure stores module-owned data. It does not own product semantics.

## Traceability Commitments

- `roadmap-and-backlog.md` is the task ledger.
- `fingerprint-implementation-matrix.md` is the fingerprint capability implementation scheme record.
- `chromium-bridge-architecture.md` is the Chromium-specific Browser Bridge and Browser Carriers design reference.
- Commits should reference task IDs when available.
- Claims of completion require validation evidence or an explicit unverified reason.
- The task ledger records work; it does not define behavior policy. Behavior policy belongs in `AGENTS.md`, `CONTRIBUTING.md`, and engineering docs `00` through `04`.

## Expansion Rule

New top-level modules are allowed only when the proposed concept has independent data ownership, lifecycle, API boundary, permission or policy concerns, and acceptance criteria.

If a concept does not meet that bar, it must remain a sub-capability of an existing module.

## Open-Source Commitments

- Engineering documentation is English-only.
- User documentation may be localized under `docs/user/<locale>`.
- Project rules should be discoverable from `README.md`, `docs/README.md`, `AGENTS.md`, and `CONTRIBUTING.md`.
- The project should prefer transparent limitations over unsupported claims.
- Reference material is not product history. Public tasks, commits, and engineering docs should describe current MaskPilot goals, modules, and acceptance criteria.
