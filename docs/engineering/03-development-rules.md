# Development Rules

This document defines standing engineering constraints. Task records belong in `roadmap-and-backlog.md`. Fingerprint capability schemes belong in `fingerprint-implementation-matrix.md`. Browser Bridge and Browser Carriers design belongs in `chromium-bridge-architecture.md`.

## Language Rules

Default language is English.

- Code comments: English.
- Technical documentation: English.
- Commit messages: English.
- API names: English.
- Schema keys: English.
- Error codes: English.
- Log keys: English.
- Test names: English.

Localized user documentation must live under `docs/user/<locale>`.

## Hard Rules

- Treat `AGENTS.md`, `CONTRIBUTING.md`, and engineering docs `00` through `04` as mandatory policy, not optional reference material.
- Do not treat `roadmap-and-backlog.md` as behavior policy. It is a task ledger only.
- No UI business logic.
- No hardcoded user-facing UI text.
- No new fingerprint behavior without Fingerprint Core ownership.
- No carrier behavior without Browser Bridge planning.
- No carrier mechanism may shape the fingerprint data model.
- No carrier mechanism may bypass Browser Bridge.
- No product fingerprint acceptance on system Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries. Product acceptance requires the MaskPilot-owned Chromium build path.
- No hardcoded Chromium source root, build output root, or product executable path in committed code or engineering docs.
- No Automation API shortcut may bypass Profile Core, Fingerprint Core, or Browser Bridge.
- No new top-level concept without ownership review.
- No completion claim without validation or explicit unverified status.
- No commit without diff review and validation summary.
- No real product-path behavior may be accepted, marked Done, committed as complete, or described as working from mock-only validation.
- No validation claim may omit the validation type: real product-path, mock-only, fixture-only, source-only, DOM-only, or unverified.
- No user-facing workflow may be accepted through a non-equivalent shortcut. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for the formal Desktop UI path unless the task explicitly targets that lower-level path.
- No imported unapproved terminology or implementation shortcut without architecture classification.
- No tracked task without `roadmap-and-backlog.md` status and validation updates.
- No completed tracked task commit while its backlog entry still says `In Progress`, `pending`, or lacks validation results.
- No repeatable process failure may be closed by fixing only the immediate symptom. If the failure could recur in a later human or AI session, update the root governance rule in `AGENTS.md`, `CONTRIBUTING.md`, this document, or `04-testing-and-acceptance.md`.
- No fingerprint implementation scheme change without `fingerprint-implementation-matrix.md` updates.
- No Browser Bridge or Browser Carriers design change without `chromium-bridge-architecture.md` updates.
- No engineering document creation, split, merge, rename, deletion or responsibility change unless the maintainer explicitly asks for that documentation-structure change in the current task.

## Governance Policy Anchors

These anchors mirror `AGENTS.md` and `CONTRIBUTING.md`. They are tested for consistency.

- [GOV-AUTHORITY-ORDER] Development must follow the documented authority order and must not use `roadmap-and-backlog.md` as behavior policy.
- [GOV-MANDATORY-PROTOCOL] Development work must satisfy the required execution protocol before editing, completing, or committing.
- [GOV-VALIDATION-TYPE] Development work must name the validation type before any completion or commit claim: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- [GOV-REAL-PRODUCT-PATH] Mock-only, fixture-only, source-only, and DOM-only validation cannot prove real product-path behavior.
- [GOV-USER-FEEDBACK-AUDIT] If user or maintainer feedback contradicts a validation or completion claim, stop product work and audit validation and governance before changing product code.
- [GOV-DOC-CONSISTENCY] Mandatory behavior policy must stay synchronized across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- [GOV-USER-PATH-EQUIVALENCE] Real product-path validation must use the same entry point and user-observable path affected by the task. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for a formal Desktop UI workflow unless the task explicitly targets that lower-level path.

Small changes do not need a backlog task only when they do not affect behavior, architecture, schema, API, UI workflow, runtime execution, persistence, diagnostics, acceptance, or release output.

Reference material is not product history. Public tasks, commits, and engineering docs must describe current MaskPilot goals, modules, and acceptance criteria, not implementation sourcing. They must not use source-origin labels, third-party comparison labels, copying-accusation labels, unauthorized-access labels, predecessor-source labels, or equivalent non-English terms.

## Architecture Exception Rule

An exception is allowed when existing modules cannot cover a new requirement.

The exception proposal must explain:

- Why existing modules are insufficient.
- What data the new concept owns.
- What lifecycle it owns.
- What API boundary it owns.
- What permissions or policies it owns.
- What tests and acceptance criteria it requires.
- What existing modules it affects.
- Whether it can start as a sub-capability instead of a new top-level module.

## UI Rules

Desktop UI renders view models or API projections.

Desktop UI work must start from the user's task model before layout, styling, or component polish. A UI change is not acceptable just because the controls exist. The task model must explain:

- The primary user job.
- The object being managed.
- The object's state.
- The valid next actions for that state.
- The difference between primary actions, secondary actions, batch actions, and diagnostic actions.
- What information must be visible without opening a details panel.

Interactive Desktop UI work must prove the interaction, not only the DOM structure. If a task changes buttons, row actions, batch selection, forms, navigation, or mode controls, validation must include click-level interaction validation evidence that the control can be clicked and dispatches the expected bounded Automation API request or state transition.

Desktop UI work that restores, matches, or uses a reference UI must first record a reference UI parity inventory before product code changes. The inventory must cover screens, navigation, primary workflows, secondary workflows, forms, field groups, row actions, batch actions, empty states, disabled states, drawers, modals, storage workflows, fingerprint workflows, and critical visual structure. Completion cannot be claimed from a representative shell, partial workflow, or screenshot similarity. Every omitted reference behavior must be explicitly recorded as unverified with a concrete reason.

When Desktop UI controls affect real product behavior, click-level validation must reach the real product path when that path is locally available. For example, Profile Start and Stop validation must exercise Desktop UI or Local API through Profile Core and Runtime Adapter. A mocked fetch response can prove renderer event wiring, but it cannot prove Start or Stop works in the product.

When the task affects the running desktop product, Desktop UI validation must use the formal Desktop UI entry point, such as `desktop:electron` or the packaged desktop entry point. A hidden temporary Electron harness may support debugging, but it cannot replace the formal entry point for acceptance of visible user workflows.

User-window close, click, edit, selection, navigation, import, export, and stop flows must be tested with the closest real user action available. Forced process termination, direct repository mutation, direct service calls, or synthetic lower-level shortcuts may only be supporting evidence and must be named as such.

Desktop UI may own:

- Layout.
- Theme.
- Interaction.
- i18n.
- Presentation state.

Desktop UI must not own:

- Fingerprint validation.
- Browser execution planning.
- Carrier behavior.
- Runtime launch logic.
- Profile persistence semantics.
- Diagnostics analysis rules.

User-facing strings must go through localization infrastructure once UI implementation exists. Hardcoded user-facing text is allowed only in temporary prototypes that are not committed as product UI.

Profile workspace UI must treat Profile as the primary managed object. Profile rows must show the profile identity, runtime state, bound Fingerprint, Proxy, Browser Storage, Runtime Settings, diagnostics state, and next valid runtime action directly in the row. Running profiles should expose Stop as the primary runtime action. Non-running profiles should expose Start as the primary runtime action. Start and Stop must not appear together as equivalent row actions.

Batch profile operations must remain explicit through selection controls and bounded Automation API actions. Row selection, details inspection, and batch selection are different interactions and must not be conflated.

## Profile Rules

Profile Core is the entry point for launch and management.

Profile may bind:

- Fingerprint.
- Browser Storage.
- Proxy.
- Runtime Settings.
- Workspace.

Profile must not store temporary runtime details that belong to runtime state, diagnostics, or audit.

Profile is a durable product asset. It should bind related resources by ID or stable reference rather than duplicating their internal data unless a versioned snapshot is explicitly required.

## Fingerprint Rules

Fingerprint Core owns stable fingerprint data.

New fingerprint fields must define:

- Schema key.
- Type.
- Default behavior.
- Validation.
- Migration strategy.
- Coherence rules.
- Diagnostics expectations.

Fingerprint Core must not depend on patch, hook, inject, CDP, args, or proxy implementation details.

Fingerprint implementation schemes must be recorded in `fingerprint-implementation-matrix.md`.

Fingerprint templates should keep coherent groups together:

- OS.
- Browser family and major version.
- UA and Client Hints.
- Locale and timezone.
- Screen, viewport and DPR.
- Hardware.
- Fonts.
- Graphics.
- Media and capability policy.
- Network-related expectations.

Standalone overrides are allowed only when validation and diagnostics can explain the risk.

## Browser Carriers Rules

Browser Carriers own execution mechanisms only.

Browser Carriers are the implementation carriers selected by Browser Bridge. They are not an independent product path.

Carrier categories:

- Patch.
- Hook.
- Inject.
- CDP.
- Args.
- Proxy.

Carrier categories do not define where code is implemented. Patch, hook, inject, CDP, args, and proxy may each be runtime-level or Chromium-source-level work depending on the required browser coverage. When early, native, worker, service worker, isolated-world, or cross-context behavior cannot be proven from runtime code, the carrier implementation must move into the MaskPilot-owned Chromium source/build path or remain unaccepted.

Carrier names may appear in execution plans, diagnostics evidence, and runtime logs. They must not become product-level data models.

Adding a carrier behavior requires:

- Browser Bridge plan.
- Clear owning input from Fingerprint Core, Proxy Core, Runtime Settings, or Browser Storage.
- Runtime Adapter impact analysis.
- Diagnostics evidence.
- Test or validation path.
- Backlog task update.

Chromium-source carrier work also requires:

- Version-scoped patchset artifact under `browser/chromium/patchsets/chromium-{chromiumMajor}/`.
- Local Chromium source root supplied through local configuration or Runtime Settings, not a committed absolute path.
- Build output evidence from the MaskPilot Chromium build.
- Runtime evidence from the MaskPilot Chromium product executable.
- Reopen condition for Chromium upgrades.

Source directories under `src/` should follow official module names in kebab-case unless a shorter approved path is documented in module boundaries.

Required source paths:

- `src/browser-bridge/` for Browser Bridge.
- `src/browser-carriers/` for Browser Carriers.
- `src/browser-storage/` for Browser Storage.
- `src/persistence/` for Persistence Infrastructure.

Do not introduce aliases such as `carrier-layer/`, `carrier/`, `carriers/`, `browser-carrier/`, `storage-state/`, `storage/`, `storage-layer/`, or `persistence-infrastructure/`.

## Automation Rules

Automation API is a first-class product surface.

Automation may expose:

- Local API.
- SDK.
- Agent Tool API.
- Browser Control API.
- MCP.
- OpenAPI contract.

Automation must not:

- Launch non-MaskPilot browsers as the product path.
- Treat automation framework bundled browsers as accepted product runtime evidence.
- Expose raw CDP as a stable public contract without a separate approved decision.
- Bypass Profile Core, Fingerprint Core, Browser Bridge or Diagnostics Center.
- Hide security or audit risks.

Agent tools must be bounded, schema-defined and auditable.

Automation API behavior that routes product actions must be validated against the real service path when locally available. Contract tests, source checks, and mock ports are supporting evidence only; they do not prove the running Local API, profile lifecycle, runtime status, diagnostics, or packaged Chromium behavior works.

## Diagnostics Rules

Diagnostics Center is the acceptance center.

Diagnostics should explain:

- Expected profile configuration.
- Actual browser-observed value.
- Carrier or runtime mechanism used.
- Evidence source.
- Pass, warn, fail or unverified status.
- Known limitations and reopen conditions.

Logs are inputs to Diagnostics Center. They are not a replacement for diagnostics evidence.

## Documentation Rules

Main documentation must be English.

Localized user documentation must be placed under `docs/user/<locale>`.

Architecture docs must use official module names consistently.

Unapproved terminology must not be promoted to official terms without ownership review.

Engineering documents should be split by purpose:

- Stable project purpose and module architecture in `00` through `02`.
- Standing development rules in `03-development-rules.md`.
- Testing and acceptance standards in `04-testing-and-acceptance.md`.
- Fingerprint implementation schemes in `fingerprint-implementation-matrix.md`.
- Browser Bridge and Browser Carriers design in `chromium-bridge-architecture.md`.
- The task ledger in `roadmap-and-backlog.md`, listed last in the documentation index.

Changing this documentation structure is itself a Governance task. The maintainer must explicitly ask for the documentation-structure change before files are added, removed, split, merged, renamed or repurposed. After confirmation, record the task in `roadmap-and-backlog.md`.

## Governance Failure Handling

When a task reveals a repeatable process failure, the fix order is:

1. Identify the repeatable rule that was missing, ambiguous, or too weak.
2. Update the authoritative governance document that owns that rule.
3. Add or update automated validation when practical.
4. Update `roadmap-and-backlog.md` with the discovery, iteration, validation result, residual risk, and related commit.

Do not treat tests as the only source of governance truth. Tests enforce rules; the docs define the rules future humans and AI agents must follow.

If the user reports that a claimed feature does not work, that validation was insufficient, or that governance was ignored, stop product implementation. First audit the claim, identify whether the failure is a rule gap, test gap, or implementation gap, and only then continue with the appropriate fix.
