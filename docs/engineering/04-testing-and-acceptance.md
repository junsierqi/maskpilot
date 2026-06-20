# Testing and Acceptance

## Acceptance Philosophy

A feature is complete only when it is implemented, verified, and explainable through the right module boundary.

Evidence matters. A browser fingerprint capability is not complete because a field exists. It is complete when the system can show the expected value, the execution plan, the carrier behavior, and the observed browser evidence or a clearly documented limitation.

Mock-only validation is not acceptance for real product-path behavior. Mock, fixture, source, and DOM tests can support development, but launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, and packaged Chromium behavior require real product-path validation when the local dependency exists.

Every validation record must name the validation type:

- Real product-path validation.
- Mock-only validation.
- Fixture-only validation.
- Source-only validation.
- DOM-only validation.
- Manual inspection.
- Unverified with a concrete missing dependency.

Only real product-path validation can prove real product-path behavior.

Real product-path validation must also be path-equivalent to the affected user workflow. A helper harness, forced process kill, direct API call, or lower-level shortcut can support debugging, but it cannot be claimed as acceptance for a formal Desktop UI user workflow unless that lower-level path is the task target.

## Governance Policy Anchors

These anchors mirror `AGENTS.md`, `CONTRIBUTING.md`, and `03-development-rules.md`. They are tested for consistency.

- [GOV-AUTHORITY-ORDER] Acceptance must follow the documented authority order and must not use `roadmap-and-backlog.md` as behavior policy.
- [GOV-MANDATORY-PROTOCOL] Acceptance requires the execution protocol to be satisfied before editing, completing, or committing.
- [GOV-VALIDATION-TYPE] Acceptance records must name the validation type before any completion or commit claim: real product-path, mock-only, fixture-only, source-only, DOM-only, manual inspection, or unverified.
- [GOV-REAL-PRODUCT-PATH] Mock-only, fixture-only, source-only, and DOM-only validation cannot prove real product-path behavior.
- [GOV-USER-FEEDBACK-AUDIT] If user or maintainer feedback contradicts a validation or completion claim, stop product work and audit validation and governance before changing product code.
- [GOV-DOC-CONSISTENCY] Mandatory behavior policy must stay synchronized across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- [GOV-USER-PATH-EQUIVALENCE] Real product-path validation must use the same entry point and user-observable path affected by the task. A helper harness, forced process kill, direct API call, or lower-level shortcut cannot be claimed as validation for a formal Desktop UI workflow unless the task explicitly targets that lower-level path.

Acceptance must be recorded in `roadmap-and-backlog.md` for tracked tasks.

If a task cannot be fully verified, the unverified item must name the missing fact. Vague deferrals are not acceptable.

Public engineering records must describe current MaskPilot goals, module responsibilities, acceptance, validation, and risks. Validation must reject source-origin labels, third-party comparison labels, copying-accusation labels, unauthorized-access labels, predecessor-source labels, or equivalent non-English terms in public tasks, commits, and engineering docs.

## Test Layers

### Workspace Core

Validate:

- Workspace membership.
- Permissions.
- Entitlements.
- Sync policy.

### Profile Core

Validate:

- Profile CRUD.
- Profile lifecycle.
- Binding rules.
- Import and export.
- Launch entry behavior.

### Fingerprint Core

Validate:

- Schema.
- Defaults.
- Templates.
- Validation.
- Migration.
- Coherence rules.

### Browser Storage

Validate:

- Cookie import and export.
- Storage isolation.
- Storage migration.
- Session persistence.

### Proxy Core

Validate:

- Proxy schema.
- Proxy validation.
- Geo resolution.
- WebRTC policy.
- Network exit consistency.

### Runtime Settings

Validate:

- Browser version selection.
- Chromium source root reference validation.
- Chromium build output reference validation.
- Product executable path validation.
- Runtime path validation.
- Launch args allowlist and denylist.
- Extension policy.
- Headless and headful settings.

### Browser Bridge

Validate:

- Bridge contract.
- Execution plan generation.
- Fingerprint mapping.
- Consistency rules.
- Failure handling.

### Browser Carriers

Validate:

- Patch carrier behavior.
- Hook carrier behavior.
- Inject carrier behavior.
- CDP carrier behavior.
- Args carrier behavior.
- Proxy carrier behavior.
- Carrier evidence emission.
- Whether a carrier is runtime-level, Chromium-source-level, or both.
- Version-scoped Chromium patchset artifacts when source-level behavior is required.

### Runtime Adapter

Validate:

- MaskPilot-owned Chromium product browser launch.
- Local source/build path discovery when Chromium-source validation is required.
- Runtime discovery.
- CDP attach.
- Automation framework attach.
- Process state.
- Shutdown.

### Automation API

Validate:

- API contract.
- SDK examples.
- Agent Tool behavior.
- Browser Control behavior.
- Audit entries.
- Permission and bounds.

### Diagnostics Center

Validate:

- Profile health.
- Expected versus actual evidence.
- Carrier evidence.
- Network evidence.
- Automation evidence.
- Logs.
- Audit.
- Reports.

Minimum diagnostics reports must keep these records separate:

- Planned configuration: what Browser Bridge intended for a profile action.
- Carrier evidence: what Browser Carriers attempted or applied.
- Observed evidence: what the browser or external evidence source reported.
- Acceptance: the pass, fail, partial, pending or unverified summary.

Planned configuration is not proof by itself. It may keep a report pending when no carrier or browser evidence exists, but it must not make a report pass without evidence.

### Desktop UI

Validate:

- Rendering.
- i18n.
- Interaction.
- ViewModel mapping.
- API integration.
- No business logic ownership.
- User task model.
- State-driven action availability.
- Primary, secondary, batch, and diagnostic action separation.
- Information required for the main workflow is visible without relying on a selected-details panel.
- click-level interaction validation for buttons, selection controls, forms, navigation, mode controls, and other changed interactive controls.

Profile workspace acceptance must verify:

- Profile is the primary managed object.
- Profile rows show bound Fingerprint, Proxy, Browser Storage, Runtime Settings, diagnostics state, runtime state, and updated time.
- Each Profile row exposes exactly one valid primary runtime action for the current state.
- Running profiles expose Stop, while non-running profiles expose Start.
- Start and Stop are not shown together as equivalent row actions.
- Batch actions use explicit selection controls and bounded Automation API endpoints.
- Changed row actions, batch selection, edit, diagnose, navigation, and form controls can be clicked and dispatch the expected bounded Automation API request or state transition.

Source checks, DOM presence, and visual presence are not enough for interactive Desktop UI acceptance. When a task changes an interactive control, validation must include a renderer interaction smoke, browser automation, or equivalent click-level interaction evidence.

When Desktop UI work restores, matches, or uses a reference UI, acceptance must validate against a reference UI parity inventory. The inventory must cover screens, navigation, primary workflows, secondary workflows, forms, field groups, row actions, batch actions, empty states, disabled states, drawers, modals, storage workflows, fingerprint workflows, and critical visual structure. A representative shell, partial workflow, or screenshot similarity is not sufficient acceptance. Every omitted reference behavior must be explicitly recorded as unverified with a concrete reason.

If an interactive Desktop UI control triggers real product behavior, acceptance must also validate the real product path when locally available. For Profile Start and Stop, this means exercising Desktop UI or Local API against Profile Core and Runtime Adapter instead of relying only on mocked renderer requests.

If the task affects the running desktop product, acceptance must exercise the formal Desktop UI entry point, such as `desktop:electron` or the packaged desktop entry point. A hidden temporary Electron harness may support debugging, but it cannot replace the formal entry point for visible workflow acceptance.

For browser lifecycle workflows, user-window close must be validated with the closest real user action available. Forced process termination is not equivalent to a user closing the browser window and cannot be used as the acceptance proof for runtime status reconciliation.

Electron desktop startup validation must not pass on process liveness alone. A valid desktop startup smoke must prove:

- Electron binary preflight passed.
- Local API sidecar emitted connection metadata.
- Electron loaded the Desktop UI artifact.
- The main process emitted the deterministic desktop-ready marker.
- The smoke failed on early exit, stderr output, or timeout.

### Persistence Infrastructure

Validate:

- Database migration.
- File storage.
- Backup and restore.
- Secret handling.
- Data integrity.

## Minimum Closeout Standard

Every completed task must report:

- Changes.
- Completed items.
- Pending items.
- Validation results.
- Unverified items and reasons.
- Residual risks.
- Key technical details.

For tracked tasks, the task entry must include:

- Final status.
- Acceptance result.
- Validation evidence.
- Unverified items and reasons.
- Residual risks.
- Related commits when available.

## Validation Preference

Prefer direct automated tests.

Prefer real product-path validation over mock-only validation for behavior that users execute in the running product. If the real path is unavailable, the validation record must name the missing dependency and the behavior must remain explicitly unverified.

When automated tests are not available, use the closest practical validation:

- Typecheck.
- Lint.
- Build.
- Script validation.
- Service startup.
- Manual inspection of critical flows.
- Diagnostic evidence.

## Failure Handling

When validation fails:

- Identify whether the failure is related to the current change.
- Fix related failures when feasible.
- Report unrelated failures without hiding them.
- Report blockers clearly when they cannot be fixed in the current task.

When validation reveals a repeatable process failure:

- Identify the missing or weak governance rule.
- Update the authoritative governance document before closing the task.
- Add or update automated validation when practical.
- Record the discovery, iteration, validation result, residual risk, and related commit in `roadmap-and-backlog.md`.

Automated tests are enforcement. They are not a replacement for the documented rule that future humans and AI agents must read.

When user feedback contradicts a previous completion or validation claim:

- Stop product implementation.
- Reproduce or inspect the reported behavior with the closest real path available.
- Identify whether the previous validation was mock-only, fixture-only, source-only, DOM-only, incomplete, or genuinely real product-path.
- Correct the governance rule first if the failure can recur.
- Do not re-claim completion until the corrected validation standard passes or the missing dependency is explicitly recorded as unverified.

## Fingerprint Acceptance Standard

Fingerprint-related work must show:

- Fingerprint Core schema or template ownership.
- Browser Bridge mapping, carrier selection, and ExecutionPlan output.
- Browser Carriers execution or diagnostic-only classification.
- Runtime Adapter impact.
- Diagnostics Center evidence plan.
- UI or Automation API exposure only after the previous items are clear.
- Regression tests or the closest practical validation.

Product fingerprint acceptance requires browser observations from a MaskPilot-owned Chromium build produced from source with the relevant Browser Carrier implementations. System Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries can support development diagnostics, but they cannot make a fingerprint behavior accepted.

UI presence alone does not complete fingerprint behavior.

Stored JSON alone does not complete fingerprint behavior.

Diagnostic-only observation must be labeled as diagnostic-only.

## UI Acceptance Standard

Desktop UI work must show:

- ViewModel or API projection source.
- No business logic ownership.
- No hardcoded user-facing product text once localization infrastructure exists.
- click-level interaction validation for changed interactive controls.
- Relevant screenshots or manual inspection when visual behavior matters.
- Reference UI parity inventory and parity validation when the task restores, matches, or uses a reference UI.

## Automation Acceptance Standard

Automation API work must show:

- Stable input and output schemas.
- Permission or scope behavior when relevant.
- Audit behavior for controlled actions.
- No raw CDP exposure unless explicitly approved.
- Tests or examples that use MaskPilot Profile paths.
