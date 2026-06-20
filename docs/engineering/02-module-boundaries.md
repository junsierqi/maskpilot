# Module Boundaries

This document is mandatory ownership policy. Each task must classify affected modules before implementation. A module may not take ownership of data, lifecycle, validation, execution, or acceptance that belongs to another module.

## Workspace Core

Owns future workspace-level product concepts:

- Workspace
- Team
- Member
- Role and permission
- License and entitlement
- Cloud sync

Workspace Core may decide access and feature availability. It must not own fingerprint execution logic.

Does not own:

- Fingerprint schema.
- Browser launch behavior.
- Carrier execution.
- Diagnostics analysis.

Workspace Core may gate access to capabilities, but the capability implementation remains in its owning module.

## Profile Core

Owns the browser profile as a user asset.

Responsibilities:

- Profile lifecycle.
- Binding fingerprint, Browser Storage, proxy, and runtime settings.
- Profile import and export.
- Profile-level state transitions.

Profile Core is the entry point for launch and management.

Does not own:

- Fingerprint field validation internals.
- Cookie parsing or storage internals.
- Proxy protocol implementation.
- Browser runtime launch mechanics.
- Diagnostics analysis rules.

Profile Core owns the binding between these modules and the profile lifecycle.

## Fingerprint Core

Owns fingerprint data and rules.

Responsibilities:

- Fingerprint schema.
- Templates.
- Validation.
- Migrations.
- CRUD.
- Coherence rules across fields.

Fingerprint Core does not know how a browser patch, CDP command, injection script, or launch argument works.

Does not own:

- Browser process startup.
- Runtime adapter behavior.
- Carrier implementation.
- UI layout.
- Cookie or session storage.

Fingerprint Core may define expected diagnostics, but Diagnostics Center owns evidence collection and report interpretation.

## Browser Storage

Owns browser storage data attached to a profile.

Responsibilities:

- Cookies.
- LocalStorage.
- IndexedDB.
- Cache.
- Service workers.
- Session data.

Browser Storage is part of a profile, but it is not Fingerprint Core.

Expected source path:

- `src/browser-storage/`

Does not own:

- Static fingerprint fields.
- Proxy configuration.
- Runtime launch policy.
- UI session state.

Browser Storage should support import, export, backup, restore, migration, and isolation.

## Proxy Core

Owns network exit configuration.

Responsibilities:

- Proxy profiles.
- Proxy validation.
- Geo resolution.
- WebRTC policy.
- Network exit metadata.

Proxy Core must coordinate with Fingerprint Core and Diagnostics Center for consistency checks.

Does not own:

- TLS or browser-native network patching by default.
- Fingerprint schema.
- Browser launch mechanics.
- UI rendering.

Network behavior that cannot be controlled safely should remain diagnostic-only until evidence justifies an implementation path.

## Runtime Settings

Owns launch and runtime configuration.

Responsibilities:

- Browser version.
- Chromium source root reference.
- Chromium build output reference.
- Product executable path.
- Runtime path.
- Launch args policy.
- Headless and headful mode.
- Extension policy.

Chromium source roots, build output roots, and product executable paths are local configuration or profile-bound runtime configuration. They must not be hardcoded to a developer machine path in committed code or engineering docs.

Runtime Settings does not own fingerprint data.

Does not own:

- Fingerprint schema.
- Proxy account secrets beyond launch references.
- UI rendering policy.
- Diagnostics analysis.

Runtime Settings owns launch policy such as allowed and blocked startup arguments.

## Browser Bridge

Owns the browser boundary.

Responsibilities:

- Bridge contract.
- Mapping and translation.
- ExecutionPlan output model.
- Fingerprint-to-browser mapping.
- Carrier selection.
- Consistency rules.

Browser Bridge translates stable product data into browser execution instructions.

Browser Bridge owns the decision of which carrier mechanisms are allowed for a launch or runtime action.

Expected source path:

- `src/browser-bridge/`

Browser Bridge source paths must contain bridge contracts, mappings, translation, orchestration, consistency rules, ExecutionPlan output models, validation, and carrier selection only. They must not contain patch, hook, inject, CDP, args, or proxy executor implementations.

Does not own:

- Durable profile storage.
- Fingerprint CRUD.
- Carrier implementation code.
- Runtime process management.
- UI rendering.

Browser Bridge owns the bridge contract and ExecutionPlan output, not the final runtime side effects.

## Browser Carriers

Own execution mechanisms.

Supported carrier categories:

- Patch carrier.
- Hook carrier.
- Inject carrier.
- CDP carrier.
- Args carrier.
- Proxy carrier.

Browser Carriers are not a product data model.

Browser Carriers are the implementation carriers for Browser Bridge decisions. They may execute patch, hook, inject, CDP, args, or proxy mechanisms only when Browser Bridge planned that behavior.

Patch, hook, inject, CDP, args, and proxy describe execution mechanisms, not where the implementation lives. Any carrier category may include a Chromium-source implementation when early, native, worker, service worker, or cross-context coverage cannot be achieved reliably from runtime code alone.

Expected source path:

- `src/browser-carriers/`

Browser Carriers source paths must contain execution mechanisms only. They must not contain Browser Bridge planning, Fingerprint Core schema, product configuration ownership, UI logic, or public API resources.

Does not own:

- Fingerprint schema.
- Profile lifecycle.
- UI controls.
- Public API resources.
- Browser Bridge planning decisions.

Browser Carriers must emit enough metadata for Diagnostics Center to explain what was attempted.

## Runtime Adapter

Owns concrete runtime integration.

Responsibilities:

- Chromium adapter.
- Playwright adapter.
- Puppeteer adapter.
- Desktop launch adapter.
- Future Firefox or mobile adapter.

Runtime Adapter executes plans created by Browser Bridge through Browser Carriers.

Runtime Adapter must treat the MaskPilot-owned Chromium build as the product browser runtime. Automation frameworks and system browsers may be used as development or comparison adapters only; they do not satisfy product fingerprint acceptance.

Does not own:

- Fingerprint schema.
- Profile CRUD.
- Product permission policy.
- UI layout.

Runtime Adapter may report process state, launch status, CDP endpoints and runtime errors to Diagnostics Center or audit logs.

## Automation API

Owns programmatic access.

Responsibilities:

- Local API.
- SDK.
- Agent Tool API.
- Browser Control API.
- MCP.
- OpenAPI contract.

Automation API must use the same core flow as Desktop UI.

Does not own:

- Separate browser identity rules.
- Raw CDP as a stable product contract.
- External browser launch paths that bypass Profile Core.

Automation API may expose bounded tools and SDK methods, but they must preserve profile runtime config, proxy, Browser Storage, Browser Bridge behavior and diagnostics.

## Diagnostics Center

Owns evidence and acceptance.

Responsibilities:

- Profile health.
- Fingerprint evidence.
- Carrier evidence.
- Network evidence.
- Automation evidence.
- Logs.
- Audit.
- Reports.

Diagnostics Center is not only a log page. It is the system's acceptance center.

Does not own:

- Product configuration source of truth.
- Fingerprint schema.
- Browser execution plans.
- UI layout.

Diagnostics Center may define evidence schemas, report formats, analyzers and pass/warn/fail rules.

## Desktop UI

Owns rendering and interaction only.

Responsibilities:

- ViewModel rendering.
- i18n.
- Theme.
- Layout.
- Interaction.

Desktop UI must not own business logic or direct browser execution logic.

Does not own:

- Product validation rules.
- Fingerprint schema.
- Profile persistence semantics.
- Carrier behavior.
- Runtime launch mechanics.
- Diagnostics interpretation rules.

Desktop UI must use i18n for user-facing text and render view models or API projections.

## Persistence Infrastructure

Owns persistence infrastructure.

Responsibilities:

- Database.
- File store.
- Migration.
- Backup and restore.
- Secrets.
- Dataset repositories for module-owned records.
- Repository backend selection.
- Idempotency record storage.

Persistence Infrastructure stores module-owned data. It does not own module semantics.

Current baseline datasets:

- Profiles.
- Fingerprints.
- Browser Storage metadata.
- Proxies.
- Runtime Settings.
- Diagnostic reports.
- Launch logs.
- Audit events.
- Idempotency records.

Current repository backends:

- Memory.
- File store.
- SQLite declared as a future backend until an adapter exists.

Expected source path:

- `src/persistence/`

Does not own:

- Product rules.
- Fingerprint coherence.
- Profile lifecycle.
- UI behavior.
- Module-specific validation.

Persistence Infrastructure provides persistence, migration, secrets and backup primitives to owning modules.

## Governance

Owns project rules.

Responsibilities:

- Architecture docs.
- Development rules.
- Testing standard.
- Acceptance standard.

Governance documents define behavior policy. The task ledger records task state and validation evidence only; it must not become a substitute behavior-policy source.
