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

Profile deletion is a coordinated owner command. Core confirms inactive runtime availability before removing the Profile record and its Proxy binding, then records bounded deletion evidence. It does not cascade into Fingerprint, Proxy, Browser Storage, Runtime Settings, diagnostics or browser-directory deletion. Configuration projections expose deletion availability; Desktop UI consumes that projection and Automation API delegates to the same command.

Optional Profile annotations own free-text group and business-platform labels, login username and notes. They are descriptive Profile data, not Workspace entities, fingerprint platform fields or browser login execution. The owner validates supported keys, Unicode text, limits, partial updates and explicit empty clearing. Missing annotations in earlier records remain absent; reads do not rewrite records. Private annotation paths are declared by Profile Core and translated into generic redaction rules by composition.


Its application service coordinates Profile configuration commands as well as runtime commands. Resource preparation includes a read-only reference-planning stage before inactive-runtime binding checks, followed by delegated owner writes inside that command; each owning module still validates its own records. Durable references are validated before the Profile write, and a post-write owner acknowledgement failure is reported as an uncertain saved result that requires refresh. This is not a transaction across resource datasets. Binding changes and initial Cookie replacement require an inactive runtime; name-only edits may remain available while running. Core projects configuration actions for Desktop UI instead of exposing lifecycle policy as UI conditionals.

Dependency-aware resource deletion reads canonical Profile references under the same short binding coordination scope used by create/update and launch-intent recording. Proxy binding endpoints update Profile Core references through that command before acknowledging Proxy Core binding records. Explicit direct connection is a validated Proxy Core configuration selected by an intent; an unavailable configured Proxy never means direct connection. Cross-process command coordination is an injected generic port, with per-Profile exclusion separate from short binding mutation exclusion. Background reconciliation must not overwrite a newer Profile snapshot.


Profile Core also owns transient runtime-command availability. Its application service suppresses runtime actions while a command is pending and prevents background status observations from overwriting owned transitions or newer commands. API projections consume that Core decision; pending-operation state is not added to durable Profile data or reimplemented in Desktop UI.

An active persisted Profile without a locally owned session requires read-only Runtime Adapter inspection before recovery. Core distinguishes owned, unowned, unavailable, inactive and unknown availability. An unowned or indeterminate active runtime cannot be stopped or rebound by the current manager. Only confirmed absence permits the coordinated active-to-crashed transition and recovery evidence; newer Profile snapshots must be preserved. Recovery retains references, annotations and browser data, and never adopts another manager's process. Availability is an API projection, not durable Profile semantics.

Profile Core owns runtime action eligibility. Ready, stopped, failed and crashed Profiles may request launch through the existing resource validation and execution chain; starting and running Profiles may request stop. Launch requires a successful query to the configured runtime port and rejects an active or indeterminate runtime. An absent tracked session from that port does not establish ownership of arbitrary external processes. Concurrent configuration/launch/stop requests for one Profile are excluded within an application-service instance and across composed local services sharing the persistence root. Automation API projects these actions, and Desktop UI renders them without duplicating lifecycle eligibility rules. Recovery preserves resource bindings and browser data, and appends lifecycle evidence to the existing operation sink rather than resetting the Profile or its resources.

Profile creation may reuse selected Fingerprint and Proxy records without resetting their values. Browser Storage and Profile-owned Runtime Settings retain their owning Profile and cannot be reassigned by creating another Profile. Unowned Runtime Settings may be reused as defaults without assigning or resetting their owner. New owned records use conditional insertion so a concurrent creation cannot replace an existing owner. Editing a Profile name preserves resource IDs that the editor did not change.

Profile command outcomes are owned facts independent of optional display reads. Automation API composition projects those outcomes and reads auxiliary Proxy, Runtime Settings and Diagnostics data separately. If an auxiliary read fails after a command returns, the API must retain the known Profile/status in its safe unavailable response and name only the unavailable fields. It must not erase the result, imply rollback, or fabricate an empty/default diagnostic summary. Bulk list reads remain strict and return unavailable when their required projections cannot be read.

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

Fingerprint Core also owns the canonical location group, supported missing-group restoration, coordinate validation and explicit native reset. Browser Bridge receives validated intent only; Browser Carriers/Runtime Adapter never infer permission from coordinates. Detailed field and compatibility semantics belong in `fingerprint-implementation-matrix.md`; native provider and passive observation integration belong in `chromium-bridge-architecture.md`.

Fingerprint record updates merge and validate against the latest record inside the required repository atomic mutation callback. Composition adapts that callback to Persistence Infrastructure transactions without owning fingerprint merge rules. A rejected or missing-record update makes no change; disjoint concurrent patches retain both changes. Desktop drafts omit unchanged fields, including the resource name.

Fingerprint creation may carry a copied `schema` snapshot and separate `schemaPatch` edits. Core applies both through its canonical merge rules before final validation and a single conditional insertion. The create-only patch is not persisted as a second schema or accepted by update requests. Desktop UI preserves the copied snapshot and projects changed fields separately; it does not implement schema merge or reset semantics.

## Browser Storage

Owns browser storage data attached to a profile.

Responsibilities:

- Cookies.
- LocalStorage.
- IndexedDB.
- Cache.
- Service workers.
- Session data.

Browser Storage is part of a profile, but it is not Fingerprint Core. Native browser database migrations remain in the owned browser implementation. A kernel switch must validate same-Profile native storage preservation independently of fresh-Profile acceptance; application persistence records and native browser databases are separate stores. Bounded kernel compatibility projection belongs to Browser Carriers/Runtime Adapter and must not turn Fingerprint Core into an owner of Cookie schema or encryption.

Live Cookie import, export and clear resolve the owning Profile's active Runtime Adapter session. Browser Storage validates the complete batch and supported areas before execution. Clearing live cookies does not delete archived Cookie snapshots or the Browser Storage reference; archive deletion is a separate operation. Unavailable runtimes and unsupported storage areas must leave those records intact. Collection projections redact Cookie values. Authenticated per-resource snapshot reads retain values for the editable snapshot workflow, and an explicit live export returns values to its authorized caller.

Initial Cookies are a separate Browser Storage-owned initialization record, not a snapshot or Profile field. The record binds exact Profile/Storage IDs and a generation to pending/applied state. Complete input validation precedes Profile resource allocation. Normal launch applies pending Cookies through the existing owned live port before Profile Core reports running; import or durable acknowledgement failure fails the launch and retains retryable intent. Atomic generation-bound acknowledgement cannot consume a newer replacement and drops Cookie values after success. Public descriptions expose state and count only. Applied initialization is not replayed after live Clear or browser/app restart. This is retryable at-least-once import, not a cross-record transaction or arbitrary first-navigation hook. For a Profile-owned startup URL, preparation imports through the live port and returns only a Profile/Storage/generation token. Navigation and diagnostic storage precede the matching acknowledgement. Failed commands or diagnostic storage can leave imported native data while intent remains pending; neither native data nor remote requests are rolled back. Native network-error pages follow the existing Bridge startup policy and do not themselves invalidate a live browser or a successfully imported batch.

Existing Cookie snapshots retain their original Profile and Browser Storage ownership. Updates preserve creation metadata, parent-specific reads filter that reference, and deletion requires its owning reference. Browser Storage defines these checks; adapters apply them inside atomic record mutation so concurrent saves or deletes cannot replace another owner's snapshot. Persistence Infrastructure supplies generic mutation, identity checks and rollback without defining Cookie ownership policy.

Snapshot names for new create/save/rename writes are nonempty text bounded to 256 Unicode code points, excluding control characters and lone surrogates. Historical records remain readable for explicit correction. Browser Storage owns the name parser and its public field/limit error metadata; the transport forwards raw values, and Desktop UI presents that metadata instead of defining another limit.

Cookie archive creation preserves validated Cookie paths exactly, including supported Unicode whitespace. JSON and Netscape retain those values; Set-Cookie serialization rejects trailing whitespace that its attribute parsing would trim. Unsupported trailing ASCII spaces are rejected before writes or native import. Native Chromium may percent-encode non-ASCII path characters; exports retain that observed canonical path. An unsupported representation cannot silently broaden Cookie scope.

Snapshot Rename is a separate metadata command accepting only a name. Exact snapshot/Profile/Storage checks and the transform run against the stored record inside atomic mutation, preserving Cookie contents, identity and creation time. A same-name rename retains its modification time. The official memory/file adapters implement this capability; an unavailable custom port or storage failure is explicit. A later full snapshot Save can still replace its complete submitted record; Rename never writes client Cookie contents. Its UI acknowledgement updates metadata independently from Cookie data and keeps unsaved or newer raw/row/name edits. Pending command availability and feedback can update without replacing focused editor inputs; a new draft uses Save Changes before stored metadata Rename.

Browser Storage owns bounded Cookie transfer parsing and serialization in cookie-transfer.ts and complete-batch live validation in cookie-validation.ts. Supported transfer inputs are canonical Cookie JSON arrays, seven-TAB-column Netscape records and separate Set-Cookie lines. A host-only Set-Cookie requires its HTTP(S) origin URL; omitted Path uses that URL's default path. Netscape zero means a session Cookie, while Set-Cookie Max-Age takes precedence and nonpositive values expire it. Expires accepts canonical GMT HTTP dates. Unknown fields/attributes, malformed input and unrepresentable conversion are explicit errors; conversion does not silently drop SameSite, partition information or precision. Pure conversion validates an owned Storage reference without persisting; archive Save and live import use the same parser. Formatted live export converts before archiving, so a refused format does not create an archive or modify native Cookies. Transport adapters preserve raw inputs instead of coercing values. Desktop transfer format, origin, preview and raw edits are per-snapshot presentation state; conversion and import acknowledgements are revision/context-bound. A successful import acknowledges a validated local draft, not archive persistence. Raw edits require Save/import acknowledgement or explicit Revert before row editing; row changes invalidate non-JSON previews without resetting format. The explicit Update transfer text command regenerates previews through the owner.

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

Wizard quick-Proxy input is parsed and validated by Proxy Core. Desktop UI forwards the name, connection URL and optional geo fields; application composition validates all Profile command inputs before creating the Proxy and binding the Profile. Invalid URLs have explicit safe errors rather than a fabricated host or port, and embedded credentials do not enter public projections.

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
- Profile startup URL.

Startup URLs are optional canonical absolute HTTP(S) values with bounded text and no embedded credentials. Empty input clears the URL; omission preserves it. Product default startup is blank. Profile-command startup changes require the Core-projected inactive resource policy. Shared unowned Settings are reusable defaults: a Profile-specific startup override creates a validated owned copy and updates that Profile reference instead of modifying the shared record. Existing owned Settings use owner-defined partial merging inside the composed repository's atomic mutation, preserving unrelated concurrent fields, identity and creation metadata. Compatibility repositories without the optional atomic-update port do not establish concurrent-update acceptance. Runtime Settings declares startup URL redaction metadata; composition configures the generic persistence primitive.

Chromium source roots, build output roots, and product executable paths are local configuration or profile-bound runtime configuration. They must not be hardcoded to a developer machine path in committed code or engineering docs.

Runtime Settings does not own fingerprint data.

Does not own:

- Fingerprint schema.
- Proxy account secrets beyond launch references.
- UI rendering policy.
- Diagnostics analysis.

Runtime Settings owns launch policy such as allowed and blocked startup arguments.

Its safety gate is independent of editable argument allow/deny lists. Complete extra arguments cannot supply positional startup targets, turn off recognized sandbox/web-security/process isolation controls, bypass certificate verification or promote insecure origins through hidden extras, expose or replace the private debugging transport, or disable the declared protected isolation features. Screening conservatively recognizes supported Windows switch aliases and preserves accepted whole argument strings without normalization. Invalid historical arguments remain inspectable and require explicit repair; an editable wildcard policy cannot make them valid. Composition supplies this public validator through a Runtime Adapter-owned narrow argument-validation port; nonempty concrete extra arguments require that trusted port before native execution. Runtime Adapter does not import Runtime Settings or own its policy. The explicit certificate-error policy remains the visible owner choice; its generated ignore switch is separate from forbidden raw extras. The gate preserves the selected native baseline and is not evidence that an optional native mitigation is enabled; actual process/sandbox evidence remains necessary for safety acceptance.

Runtime Settings also owns strict parsing, supported-value catalogs and the persisted settings/reference codecs. Input adapters pass raw values to this owner; they must not stringify values, split arguments or substitute defaults for invalid stored fields. Creation defaults apply only to omitted valid input. Arguments are arrays of complete strings; commas, order and duplicates are preserved. Management inspection may expose an allowlisted mutable draft and structured issues for a supported invalid record. Product reads reject that record until an explicit complete repair validates every field. Repair preserves identity, Profile ownership, creation metadata and all unmodified settings; unsupported envelopes, versions, identities or unknown fields remain unavailable. Persistence Infrastructure supplies atomic mutation only; the composition adapter validates its envelope and delegates settings semantics to this owner.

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

Runtime Adapter owns package verification errors separately from native Cookie store readiness errors. Missing or inconsistent deployment evidence fails before spawning the selected binary and must not be reported as a live Cookie backend failure. Public errors expose stable classifications and safe guidance; internal causes retain diagnostic detail without entering operational projections.

Runtime Adapter owns the retained permission connection, process/session binding and terminal cleanup. When an adapter supports startup completion, the execution bridge defers initial navigation for every staged plan until carriers and native Cookie readiness apply, then completes startup before reporting readiness. Native network-error pages retain normal browser-launch semantics; command/transport failures prevent readiness. Unexpected loss of an active permission connection fails the owned session and closes its process, while normal Stop and browser exit retain their normal lifecycle.

Process termination must reconcile the owned child's exit callback within the bounded shutdown wait. A native kill result of false can precede that callback for an already-exited process; it cannot alone establish termination failure or success. Genuine refusal or a missing exit must retain runtime ownership and recovery state, release temporary wait listeners, and keep terminal resource cleanup conditional on confirmed exit.

Read-only Windows inspection verifies the configured executable, existing owned-directory layout/marker and native process arguments. The OS argument parser handles quoting and Unicode. Matching native roots establish activity, never ownership by the inspecting service. Missing, unreadable, linked, unsupported or ambiguous evidence is unavailable rather than absence; a matching Profile ID at a different root is ambiguous. Inspection neither creates/adopts directories nor signals processes. PIDs and process metadata remain temporary adapter facts.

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

Persistent Proxy adapter read failures are unavailable dependencies; write failures remain uncertain. Conditional insertion conflicts are a distinct generic persistence error, not an I/O failure. Public management discovery must match dispatcher paths, operation IDs, scopes and supported idempotency. Operational audit and launch-log resources belong to Diagnostics Center and use the canonical auditEvents dataset.

Automation API request lifecycle owns admission and draining of accepted handler promises, including disconnected callers. Its application composition restricts shutdown to known local owned sessions and delegates reconciliation/Stop to Profile Core; it must not kill processes or rewrite Profile terminal states directly. The Desktop sidecar uses a private correlated parent channel instead of an HTTP shutdown endpoint. New requests receive an explicit unavailable response during drain; failure reopens admission and preserves retry access. Terminal acknowledgement follows application shutdown and HTTP server closure. Request draining is bounded independently from the parent confirmation wait: an expired drain reopens admission while accepted handlers continue, and late completion cannot execute the abandoned shutdown attempt.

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

Diagnostics Center selects the latest persisted report summary by numeric creation time, with report ID as the deterministic equal-time tie-break. Summary fields are status, report ID, plan ID and time; no report means unverified. Persisted acceptance must agree with its saved evidence. Composition adapts a verified bulk read for Profile lists and reports corrupt/unavailable data explicitly, without copying diagnostic state into Profile persistence. The summary describes the latest saved report, not a new acceptance of changed configuration or proof that a running browser passed.

Operational lifecycle facts use a versioned Diagnostics Center metadata-only schema. Profile Core and Proxy Core emit action facts through their sinks; composition maps allowlisted identifiers, action, status, time and safe code into the existing auditEvents dataset. One acknowledged canonical write produces audit and runtime-log projections; view navigation never triggers capture or persistence. Free-form errors, resource snapshots, credentials, Cookies, URLs and raw process arguments are excluded. Unknown/corrupt records are unavailable, not empty history. Launch/Stop intent evidence precedes lifecycle/runtime mutation; terminal evidence failure preserves actual effects and reports uncertainty. This is not a transaction across product state and evidence datasets, and operational records do not prove fingerprint acceptance. Bounded owner-issued binding names, directory reasons and non-adoption notice codes cross the Core operation port; Diagnostics Center validates those parameters and reconstructs safe user-facing messages from its catalog. Raw runtime messages remain excluded.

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

The Electron host owns shell window rendering integration. On Windows it disables native window occlusion by default so the formal desktop can render; explicit enable/disable feature choices and unrelated feature values remain effective. This shell integration trades covered-window power saving for continued rendering and does not configure the Profile's MaskPilot Chromium fingerprint or execution plan.

Desktop projection loading tracks pending reads per view. Automatic polling waits for that view's current reads; explicit user reads retain response-sequence isolation. A slow ownership or storage query must be able to complete without every timer tick making its result stale. This scheduling owns no runtime eligibility or process evidence.

The Electron host also owns application Quit coordination. An initialized service must acknowledge owner shutdown and exit normally before the host releases its window. Duplicate Quit attempts share one pending request. Missing/failed/expired confirmation retains the window and ownership access with localized feedback; it does not imply a successful forced exit. Startup-only child cleanup is distinct from initialized application shutdown. Startup readiness accepts a complete bounded loopback-connection marker, handles child errors and has a finite deadline. Startup failure propagates a nonzero exit through the root launcher; initialized shutdown acknowledgement is still required before host exit. Preload forwards bounded pending/failure status only; the renderer blocks new interaction during closing without deciding Profile lifecycle or process ownership.

Renderer views read prepared projections and do not initialize or mutate editor state. The controller receives API results and selects the active context. Cookie editor state belongs to a focused UI state module, scoped by the exact Profile and Browser Storage IDs, with snapshot drafts retained separately from acknowledged data. API success acknowledges a save; request dispatch does not. Request tickets and context-owned operation tokens prevent older reads or completions from replacing newer local edits. This is a UI lifecycle boundary, not Browser Storage validation, persistence, authorization or cross-process concurrency policy.

Bound-resource navigation owns a captured presentation intent and a fresh read of the exact resource. A superseded navigation or newer selection/editor prevents that old read from opening a drawer. Failed or missing reads cannot become editable placeholder resources. Declining draft-discard confirmation retains the current task and view.

Profile runtime command presentation has a separate captured-execution state. It stores target IDs, display names and per-item outcomes, excludes overlapping renderer commands and receives eligibility from Core projections. The controller continues independent targets after a failure and refreshes the originating Profile projection before releasing pending controls. A lost response is uncertain, not confirmed remote failure. View navigation does not retarget captured commands, and completion cannot displace a newer selection or editor. Failed projection reads retain last-known rows with unavailable actions until a successful refresh. This renderer state is ephemeral; persisted runtime status and diagnostic reports remain module-owned product data. Successful remote actions are not rolled back when another selected item fails.

While a Profile command is pending, its controller owns the final Profile refresh. The Profile timer and manual Profile Refresh are suspended so they cannot supersede that read and release controls against an older projection. Other views retain their normal navigation and reads; normal Profile polling and Refresh resume after settlement.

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

On current Windows, file-store writes use an exclusive native file handle with kernel release on owner death. Validate the opened lock object before scheduling deletion, and publish replacements in the process holding that handle so a lost owner cannot publish through its replacement. Empty prior-format orphan locks can be recovered; live, foreign, linked or malformed objects cannot be stolen or silently removed. The non-Windows adapter is a separate qualification surface.

Windows private-directory maintenance belongs to Persistence Infrastructure. It exposes a public protection operation; composition supplies it through a narrow Runtime Adapter callback for configured owned directories. The Adapter does not import Persistence Infrastructure or implement ACL policy. Desktop and Chromium producers supply the same provider for newly owned staging.

The Windows ownership/protection provider is compiled explicitly from owned source before source execution, tests or packaging. Runtime verifies the source/assembly hashes and loads the complete managed JSON/lease/DPAPI protocol through a minimal system shell without compilation or module autoload. Only required OS environment metadata and the verified assembly path bootstrap are inherited; record values and entropy use the private pipe. Missing or altered dependencies fail without runtime repair or plaintext fallback. Desktop distributions include exactly the verified source, descriptor and immutable assembly alongside the provider loader. An unconfirmed lease release terminates its owned provider so an exceptional unlock cannot retain a live owner indefinitely.

Source execution reads the generated descriptor and assembly from managed Persistence build output while retaining the versioned native source as its input. Packaged and isolated fixture execution read their verified local native bundle. Source reads do not fall back to obsolete generated files beside source or rebuild missing dependencies implicitly.

Declared encrypted field rules select protection of the complete record data using current-user Windows DPAPI, bound to its dataset, identifier, schema version and timestamps. Record metadata remains readable; protection is account-bound rather than protection from arbitrary code running as that same account. Reads restore authorized data without mutation. Explicit startup maintenance migrates old plaintext secret-bearing records before service readiness, validates each complete dataset, atomically publishes it under the write lease and leaves repeated maintenance unchanged. This is dataset-atomic maintenance, not a transaction across datasets; earlier successfully migrated datasets remain protected if a later dataset fails. No plaintext fallback or plaintext backup is produced on protection failure. Composition translates infrastructure availability through its existing module ports; the protection codec does not decide Cookie, Proxy or Profile semantics.

Generic coordination admits same-coordinator, same-scope calls in FIFO order within their original acquisition deadline; expired queued calls cannot release a live predecessor. Different scopes remain independent. It uses a read-only live-lease precheck to avoid write-lock contention while waiting; every actual claim or reclaim still rechecks ownership inside the atomic mutation. It uses atomic lease-record mutations with opaque scope keys, live-process ownership, bounded acquisition and ownership-checked release. A lease does not hold a data-file lock during the caller's asynchronous work. An exited owner can be reclaimed; a live owner is not displaced by elapsed time. Invalid lease metadata fails closed. Failure to release is explicitly distinct from failure to acquire, because the caller's operation may already have completed. These primitives do not provide a cross-record transaction or establish browser-process ownership.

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

## Internal Source Organization

The public entries remain the existing module index.ts files. Focused internal files expose implementation responsibilities without introducing another module or changing data ownership:

| Module | Internal responsibilities |
| --- | --- |
| Profile Core | index.ts retains stable public contracts, lifecycle and coordinated commands; annotations.ts owns bounded descriptive data and redaction metadata; errors.ts owns stable error classes. |
| Runtime Settings | index.ts exposes the stable entry point and launch/Bridge policies; model.ts owns contracts and supported-value catalogs; validation.ts owns strict input and record checks; records.ts owns detached codecs, reference validation, management inspection and metadata-preserving partial repair; startup.ts owns URL input and redaction metadata; errors.ts owns stable errors. |
| Fingerprint Core | model.ts defines product types; defaults.ts and catalog.ts hold defaults/templates; client-hints.ts resolves metadata; user-agent.ts parses declared UA versions; validation.ts owns raw shape/value/merge validation and canonical timezone resolution; location.ts validates and merges native/fixed coordinate data; schema-fields.ts classifies canonical fields and preserved non-executable group metadata with an exhaustive optional-field inventory; record-codec.ts owns pure record encoding/restoration, raw metadata/version/date and envelope identity checks while preserving supported schema repair; lifecycle.ts validates resource metadata and owns resource operations; metadata.ts records field and closure descriptions. |
| Browser Storage | model.ts defines stable storage contracts; index.ts coordinates archive and live-operation services; cookie-snapshots.ts owns snapshot name, metadata and ownership transforms; cookie-validation.ts validates complete Cookie batches; cookie-transfer.ts owns strict transfer formats and representational-loss checks; errors.ts defines stable validation/unavailable errors; initial-cookies.ts owns generation-bound initialization intent, staged preparation/import and acknowledgement. Generic persistence adapters implement atomic record operations without deciding storage policy. |
| Automation API | model.ts defines public contracts; capability and contract files describe discovery; schema/definition builders construct those descriptions; local-service.ts owns authorization/replay; request-lifecycle.ts owns bounded transport admission/drain; routes.ts dispatches through ports; Fingerprint and Runtime Settings routes preserve explicit raw null for owner rejection; responses.ts preserves response/error projection. Composition resources.ts projects Core-classified Fingerprint metadata notices; resource-inputs.ts validates transport envelopes and adapts typed validation/conflict versus unavailable failures. Entry scripts forward raw Fingerprint writes rather than filtering fields before the owning composition adapter. Local API bootstrap delegates local package path resolution to scripts/local-api/product-runtime-path.ts: an explicit environment path or selected local package remains selected when its output is unavailable; Runtime Adapter owns launch availability failure. The bootstrap must not substitute another Chromium version. |
| Automation API composition | composition.ts is the stable application factory entry. composition/application.ts connects module services; profile-management.ts plans and prepares owner resources, isolated Settings copies and references through Profile Core commands; profile-projections.ts separates known command outcomes from optional display reads and strict bulk list projections; browser-storage-api.ts maps Browser Storage owner errors to generic API validation/unavailable problems without owner imports in public routing; repositories.ts adapts module repositories to generic persistence; runtime-settings-repository.ts adapts settings envelopes and atomic mutations to owner codecs; records.ts owns remaining composition record encoding; resource-inputs.ts and resources.ts adapt inputs and resolve resources; shutdown.ts coordinates owned Profile shutdown through Core commands; operational-evidence.ts adapts owner facts and canonical audit persistence without in-memory mirrors; unconfigured-runtime.ts reports the absent runtime dependency. |
| Runtime Adapter | model.ts defines runtime contracts/errors; sessions.ts owns session records/evidence; execution.ts coordinates owned sessions and carriers; chromium-process.ts integrates the native process; launch-arguments.ts generates policy-checked arguments; profile-inspection.ts reads bounded native process evidence and profile-directory.ts verifies existing ownership without allocation. browser-snapshot.ts and browser-snapshot-probes.ts execute neutral bounded native reads in the isolated reader/private worker and release owned resources; they do not own diagnostic samples, expected fingerprint values or acceptance decisions. Existing connection, control, storage and configuration helpers keep their dedicated responsibilities. The owned connection exposes temporary event subscriptions; control classifies navigation from actual frame/download evidence, removes listeners after the command and exposes typed outcomes without deciding Profile lifecycle. |
| Diagnostics Center | index.ts owns report execution and acceptance analysis; report-summary.ts selects metadata-only latest summaries; report-storage.ts validates report codecs and acceptance consistency; operational-audit.ts validates safe lifecycle facts and derives log/audit projections; browser-control-audit.ts owns controlled-action evidence. browser-evidence.ts selects diagnostic reads and verifies provenance; chromium-diagnostic-samples.ts defines fixed samples and independent Bridge-intent calibration using Carrier-owned scalar encodings; fingerprint-observations.ts interprets measured values and preserves scoped partial/unverified limitations. Composition connects its read selection to Runtime Adapter; Runtime Adapter must not import these diagnostic owners. |
| Persistence Infrastructure | model.ts defines public storage contracts; index.ts implements repository and file-store primitives; coordination.ts implements generic process-owned command leases. |
| Desktop UI | artifact/app.js owns interaction orchestration, API projection receipt, selection and polling; artifact/cookie-editor-state.js owns context-scoped editor drafts and acknowledgements; artifact/profile-action-state.js owns captured runtime-command presentation and per-item settlement; artifact/view-refresh-state.js coordinates active pointers and deferred view rendering without owning projection data or command eligibility; artifact/views.js reads prepared data through explicit presentation dependencies; artifact/api-client.js owns bounded request and projection helpers. artifact/fingerprint-editor-state.js owns saved-schema field projection, local representation parsing and sparse submission/copy drafts; Core retains defaults, validation, merge and execution policy. Profile wizard Fingerprint controls select a reference and show its saved read-only configuration, rather than editing a shared resource implicitly. artifact/index.html defines script order for the product and supporting renderer checks. Editor writes capture their originating session, request body and stable create identifier; resource-option reads and write acknowledgements cannot close or replace a newer editor. Electron host integration remains under apps/desktop. |

Existing shared contract paths outside a module index are explicit: Browser Bridge chromium-numbers.ts and requirement-values.ts describe native numeric representation and known execution payloads; Browser Carriers chromium-network.ts, chromium-proxy-auth.ts and chromium-runtime-config.ts expose selected mechanism translations; Diagnostics Center browser-control-audit.ts, browser-evidence.ts and report-storage.ts expose evidence validation/projection/storage codecs. Their ownership remains in those modules. Other implementation files remain private across module boundaries.

## Governance

Owns project rules.

Responsibilities:

- Architecture docs.
- Development rules.
- Testing standard.
- Acceptance standard.

Governance documents define behavior policy. The task ledger records task state and validation evidence only; it must not become a substitute behavior-policy source.
