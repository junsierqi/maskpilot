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

Profile Core owns runtime action eligibility. Ready, stopped, failed and crashed Profiles may request launch through the existing resource validation and execution chain; starting and running Profiles may request stop. Launch requires a successful query to the configured runtime port and rejects an active or indeterminate runtime. An absent tracked session from that port does not establish ownership of arbitrary external processes. Concurrent launch/stop requests for one Profile are excluded within an application-service instance. Automation API projects these actions, and Desktop UI renders them without duplicating lifecycle eligibility rules. Recovery preserves resource bindings and browser data, and appends lifecycle evidence to the existing operation sink rather than resetting the Profile or its resources.

Profile creation may reuse selected Fingerprint and Proxy records without resetting their values. Browser Storage and Profile-owned Runtime Settings retain their owning Profile and cannot be reassigned by creating another Profile. Unowned Runtime Settings may be reused as defaults without assigning or resetting their owner. New owned records use conditional insertion so a concurrent creation cannot replace an existing owner. Editing a Profile name preserves resource IDs that the editor did not change.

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

Fingerprint Core owns shared boolean media input normalization, validation and nonmutating restoration of missing plugin/PDF/device policies. The shared file/memory repository adapter delegates restoration without rewriting stored records on reads. Execution resource resolution invokes Fingerprint Core validation before Browser Bridge planning; raw stored invalid values are not silently coerced, and owner updates are validated after applying their input. Policy precedence and normalization details belong in `fingerprint-implementation-matrix.md`.

Fingerprint Core validates supplied schema roots and known group object shapes before partial merging. Omitted schema/groups retain defaults or current values; explicit null collection fields fail existing type rules instead of being treated as omissions, and permitted empty arrays retain their existing meaning. Complete-record validation checks shapes and safely evaluates text, list, port and permission rules. Automation API may project public fields and adapt envelopes, but it preserves supplied schema values for Core validation. Invalid mutations do not rewrite fingerprint records; read-time restoration remains nonmutating.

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

Live Cookie import, export and clear resolve the owning Profile's active Runtime Adapter session. Browser Storage validates the complete batch and supported areas before execution. Clearing live cookies does not delete archived Cookie snapshots or the Browser Storage reference; archive deletion is a separate operation. Unavailable runtimes and unsupported storage areas must leave those records intact. Collection projections redact Cookie values. Authenticated per-resource snapshot reads retain values for the editable snapshot workflow, and an explicit live export returns values to its authorized caller.

Existing Cookie snapshots retain their original Profile and Browser Storage ownership. Updates preserve creation metadata, parent-specific reads filter that reference, and deletion requires its owning reference. Browser Storage defines these checks; adapters apply them inside atomic record mutation so concurrent saves or deletes cannot replace another owner's snapshot. Persistence Infrastructure supplies generic mutation, identity checks and rollback without defining Cookie ownership policy.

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

Proxy Core owns check kind semantics, input constraints, checker result correlation and the concrete TCP/HTTP check implementation. Route evidence is derived from configuration without endpoint I/O; external facts require a capable provider and remain unverified in the default checker. TCP success establishes endpoint reachability only. The Node checker belongs under `src/proxy-core/`; Local API composes it and projects results without owning socket protocols, response framing or IP classification. HTTP proxies support HTTP absolute-form and HTTPS CONNECT exit queries; the default destination uses HTTPS. HTTPS uses a per-check dispatcher with normal TLS verification, whole-operation cancellation and terminal destruction, without changing global dispatch or forwarding proxy credentials to the origin. Other proxy transports remain explicitly unverified. The checker reports endpoint-provided IPv4 facts, separately from browser navigation evidence.

Canonical Proxy credentials belong to Proxy Core. API resource adapters forward the existing credentials object without exposing its password in public projections. Omitting the credentials object retains the pair; an explicit object replaces the pair, an empty object clears it, and an explicit transition to direct configuration removes credentials. A nonempty credential object must include username or password; unknown fields alone cannot become a clearing request. Supplied invalid protocol/port values reach Core validation instead of being replaced with creation defaults. Checker authentication and native browser authentication are separate runtime capabilities.

The existing no-proxy choice is represented by a direct configuration with no endpoint or credentials and maps to Browser Bridge mode none. It has no proxy endpoint to check and must not produce a successful proxy check. Seeded Profiles use direct configuration unless a proxy is explicitly selected or configured.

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

Browser Carriers maps planned permission expectations to native commands through a narrow internal Runtime Adapter port. It owns exact setting/origin projection and applied/failed/unsupported evidence, while Fingerprint Core retains data validity and Browser Bridge retains carrier selection. Native permission execution must not be replaced with page-script getters or exposed as a raw command API.

Native local-port execution derives its private compact allowlist from the Bridge requirement; it must not reshape persisted Core arrays or own Proxy Core configuration. Browser Carriers owns the native network-service request hook and selective process forwarding. Runtime Adapter owns the managed launch binding and rejects extra arguments that could replace it. Endpoint acceptance and unresolved network scope remain Diagnostics Center responsibilities.

Proxy credential execution consumes a protected launch descriptor bound to the Bridge plan, Profile, Proxy reference and endpoint. Composition resolves that snapshot from Proxy Core; Browser Carriers must not fetch Proxy repositories or place passwords in plans, fingerprint configuration or public execution results. Native proxy authentication and its browser-only credential transport are execution mechanisms, not Fingerprint Core data. Runtime Adapter manages their launch and terminal cleanup; the detailed native contract is recorded in `chromium-bridge-architecture.md`.

## Runtime Adapter

Owns concrete runtime integration.

Responsibilities:

- Chromium adapter.
- Playwright adapter.
- Puppeteer adapter.
- Desktop launch adapter.
- Future Firefox or mobile adapter.

Runtime Adapter executes plans created by Browser Bridge through Browser Carriers.

Concrete Chromium startup includes platform rendering integration. Windows headful launches disable native window occlusion calculation by default so covered windows can still render for browser control. Explicit Runtime Settings feature choices take precedence; headless and other platforms retain their existing defaults. Runtime Adapter preserves unrelated arguments and native last-switch semantics. This does not change Fingerprint Core screen data, emulate window getters, or establish Desktop interaction acceptance.

Runtime Adapter owns the retained permission connection, process/session binding and terminal cleanup. When an adapter supports startup completion, the execution bridge defers initial navigation for CDP plans until carriers apply, then completes startup before reporting readiness. Native network-error pages retain normal browser-launch semantics; command/transport failures prevent readiness. Unexpected loss of an active permission connection fails the owned session and closes its process, while normal Stop and browser exit retain their normal lifecycle.

Process termination must reconcile the owned child's exit callback within the bounded shutdown wait. A native kill result of false can precede that callback for an already-exited process; it cannot alone establish termination failure or success. Genuine refusal or a missing exit must retain runtime ownership and recovery state, release temporary wait listeners, and keep terminal resource cleanup conditional on confirmed exit.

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
