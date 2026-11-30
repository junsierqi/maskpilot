# Chromium Bridge Architecture

This file is the long-lived design reference for Browser Bridge and Browser Carriers behavior in Chromium-based runtimes.

It records bridge groups, carrier taxonomy, carrier inventory, execution constraints, diagnostics requirements, and Chromium-specific reopen conditions.

It is not the task ledger. Task status and validation runs belong in `roadmap-and-backlog.md`.

Windows application branding is distribution presentation,not a fingerprint capability or a Browser Bridge input. The selected Desktop artwork is packaged as a multi-resolution ICO; independent version-scoped Chromium resource patches embed the same icon and increment the native Profile shortcut icon version. The Windows Desktop caption uses a separate optical ICO for16/20/24-pixel readability while retaining the original32-pixel-and-larger payloads; executable and Chromium branding resources remain independent of that caption adjustment. Existing runtime contracts and Profile launch orchestration are unchanged. Desktop executable resources are updated only in the unpublished package stage before inventory hashing; old distributions remain independent. Reopen branding verification when artwork,Windows resources,shortcut migration or packaging changes.

Managed session Cookie restoration is independent of managed tab startup. The normal native Profile restores its stored session Cookies when MaskPilot owns Cookie handling, while tab restoration remains deferred until Browser Bridge applies carriers. Unmanaged and off-the-record behavior stays native. Complete Profile import/restore requires the owned `managed-session-cookies/v1` package capability in addition to matching full engine version and supported native encryption; an older target package must be rejected before transfer publication. Read-only capture may use a baseline verified earlier same-version source package after native absence and stable owned storage are confirmed. Capture never launches that older source. Session and partitioned Cookie semantics remain native rather than being converted to persistent Cookies.

Complete transfer composition publishes fresh Profile, Browser Storage, Proxy and Runtime Settings ownership while retaining the validated Fingerprint identity. An ownership-only durable import journal and opaque transaction tags authorize recovery of exact fresh native stages; recovery preserves an already committed Profile and reconciles its bindings. Durable import identifiers bind package hashes to results. Target paths replace source machine paths, including download/save preferences; source debugging endpoints are excluded. Passwords, raw keys, packages and website state never enter transfer audit metadata. These controls do not guarantee that a remote website accepts an expired or externally bound session.

Whole-Profile storage transfer uses a typed Browser Bridge storage-transfer plan with the owning Profile, Browser Storage binding, stable Fingerprint ID and direction. This plans a stopped-data operation without applying launch carriers. Runtime Adapter captures the complete ordinary owned Chromium directory, including all-origin Cookie databases, LocalStorage, IndexedDB, cache, service-worker and session files, plus empty directories. Exact root ownership/lock/private-debugging entries are operational exclusions rather than browser data. Capture checks native absence and a stable file inventory; restore validates the complete bounded payload and compatible owned engine before publishing a fresh private directory. Windows v10 storage retains its native key through portable protected transfer and target-current-user DPAPI rewrapping; app-bound or unknown key metadata is rejected. Generic encryption and private-directory protection are injected infrastructure ports, not reverse module dependencies. Fingerprint identity is retained because audio and client-rect noise currently derive seeds from its ID. This native contract alone does not establish Profile/API/Desktop or distinct-machine acceptance.

Portable logical storage transfer is distinct from raw Native recovery. A typed transient Browser Bridge inspection plan is subordinate to the parent Profile Core transfer command and keeps explicit parent ownership,an offline requirement and a fresh temporary identity. Runtime Adapter copies only inert Cookie/LocalStorage/key files from the complete captured backup into a protected inspection directory; service-worker scripts,extensions,preferences and tab/session startup state do not enter that copy. The complete exported backup retains those ordinary files. The selected owned browser opens only a managed blank page,uses an owned deny proxy with implicit loopback bypass removed,and blocks resolver/QUIC/non-proxied UDP paths. Browser-root private Storage methods enumerate every LocalStorage key and transfer tagged native bytes without navigating origins. All three methods require a trusted debugger client as well as valid owned runtime configuration before resolving any storage partition; an ordinary debugger extension must not gain all-origin storage access through this contract. Browser Storage validates complete Native-produced Cookie collections with the actual Native name/value grammar and combined UTF8 byte bound,independently of manual editor input limits. Logical Cookie strings require lossless UTF8. The owned cookie-encoding-validation/v1 contract rejects unsupported Native name/value/domain/path bytes before protocol JSON serialization; logical capture requires this contract,while complete native-only backup/recovery preserves the original binary stores. Desktop export keeps native-only full backup available separately from optional all-origin logical data. Native Cookie names remain exact in archive creation and restoration; backup snapshot validation preserves both existing manual records and Native-produced records without changing pending initialization policy. Logical UTF16 values and version-neutral Cookie partitions are rewritten into target-native fresh databases,with semantic readback and normal native shutdown before publication. An absent122 partition ancestor dimension remains absent; it is never defaulted to149 false. Both122 and149 refuse sameParty=true because their Native implementations cannot preserve that policy; the deprecated122 protocol field is not evidence of support. False or absent intent retains Native behavior. Direct Cookie writes refuse unrepresentable policies before any batch writes. Full logical Profile import may omit an entire incompatible Cookie only with a stable indexed reason and explicit report acknowledgement,never by stripping a security attribute. Browser Storage owns the filtered logical and pending-initialization copies; the encrypted file retains every original record. Logical Cookie records do not retain creation/access timestamps; fresh-record behavior must not be described as complete historical Cookie-state equivalence. Native-only recovery retains the original stores. Compatibility tokens bind the complete safe report as well as the chosen local runtime,and journal/receipt recovery persists the original not-restored list rather than recalculating warnings after software or settings changes. Unsupported or opaque mapping faults reject the attempt. The owned portable-local-storage/v1 contract is conditional on logical transfer and does not replace normal fingerprint execution or prove cross-machine acceptance.

Live Cookie export independently validates the connected runtime's cookie-encoding-validation/v1 capability before requesting Cookie values. Missing,malformed or unreadable capability evidence refuses the operation before archive creation with an explicit runtime-unavailable reason; actual unsupported Cookie octets retain their separate encoding refusal. This export-specific requirement does not prohibit an older owned runtime from launching,importing or clearing Cookies,or creating and restoring a compatible complete Native-only backup.

Owned Windows native debugging uses a private per-launch capability derived from the randomly generated browser WebSocket path. Native HTTP inventory and page WebSocket upgrades require the `x-maskpilot-debug-capability` header; an exact unguessable browser-root WebSocket path remains an authorized bearer endpoint. Missing or incorrect capability requests receive a metadata-free403 response. Owned fixed-port launches also publish DevToolsActivePort in the private Profile directory for authorized local clients. Runtime Adapter retains the capability outside RuntimeSession, binds it only from the owned child endpoint, uses direct loopback HTTP/WebSocket transport and releases the binding on child exit. Product artifact admission requires `private-debugger-capability/v1`; public session projections must not include this private material. This protects the protocol control boundary, not against a compromised current-user host. Reopen on native routing, file publication, private-directory permissions, transport or public-projection changes.

Native carrier queues are scoped by Chromium major version. A newer queue must preserve its upstream native API and target boundaries:149 uses standard optional types, dictionary/list values with explicit JSON parsing options, vector Client Hints form factors, span-based audio buffers, typed WebGPU promises and separate browser implementation targets. Native149 readers explicitly preserve the common122 JSON extensions (comments, hexadecimal escapes, escaped vertical tab and newlines) using upstream parser options; canonical generated configuration remains standard JSON. The removed broad arbitrary unescaped-control-character option is not reimplemented. The shared wire configuration remains Browser Bridge output; version-specific source adaptation must not redefine Fingerprint Core data. Verification must select the configured queue and must not inherit another kernel's build or runtime status. For149, renderer initialization seeds ICU from the existing native configuration before script/worker time caches. TimeZoneController retains that configured base across host notifications; transient native DevTools timezone overrides clear back to that base. This replaces the removed upstream testing switch without changing Core timezone data or launch readiness.

The149 private fixed-location context retains native PermissionResult, precision level, client ID and activity lifecycle. Permission downgrades must not create a physical subscription or expose a precise fixed coordinate to an approximate-only grant. An unsupported fixed approximate result is explicitly unavailable; it is not evidence of implemented approximate simulation. Ordinary native providers keep their native precision behavior. Each selected kernel requires actual permission-transition and context acceptance.

## Core Model

```text
Profile Core
  -> Fingerprint Core / Browser Storage / Proxy Core / Runtime Settings
  -> Browser Bridge
  -> Browser Carriers
  -> Runtime Adapter
  -> Diagnostics Center
```

Browser Bridge owns the browser boundary, bridge contract, mapping, and orchestration. It translates profile-owned configuration into browser execution through Browser Carriers.

ExecutionPlan is an output artifact produced by Browser Bridge for a launch or runtime action. It is not the definition of Browser Bridge itself.

`identity.clientHintsFullVersions` is a diagnostic-only Identity Bridge requirement derived by Fingerprint Core from the declared UA and brand data. It does not add an execution carrier or persisted schema field. Runtime Adapter reads actual full-version metadata; Diagnostics owns missing-value classification and coherence comparison. Native UA full-version extraction recognizes a unique valid Chrome/Chromium token, including supported closing delimiters, while unknown declarations keep ordinary native behavior and cannot be diagnosed as declared-version passes. Each kernel queue must independently prove native full versions, accepted request headers, context propagation and Stop/relaunch behavior.

Native renderer configuration uses an ASCII JSON child-switch contract. Its serializer escapes non-ASCII Unicode code units, preserving supplementary-character pairs; it must not pass raw UTF8 to an ASCII command-line API. Native configured Navigator and WebGL string getters decode UTF8 explicitly. Both version-scoped queues require actual Unicode/ASCII/fallback/context acceptance after this transport correction.

Identity transport preserves each existing requirement independently. `identity.platform` maps to native `fingerprint.hardware.platform` and renderer snapshots; explicit values take precedence over the existing Client Hints-derived fallback. Native Client Hints parsing retains presence separately from string contents for platform version, architecture and bitness, so an explicit empty value overrides host metadata while an absent native field keeps native behavior. This version-scoped carrier correction requires patch verification, owned build/package and observed header/context/diagnostic evidence; source presence alone does not establish acceptance.

Browser Carriers are the implementation carriers selected by Browser Bridge. They own execution mechanisms, but they do not own product data.

Browser Carriers must never bypass Browser Bridge, reverse-drive Fingerprint Core schema, or become a public product control model.

Runtime Adapter applies the execution plan to concrete Chromium launch, automation, and runtime integration paths.

Windows headful startup disables `CalculateNativeWinOcclusion` by default to keep covered windows rendering for browser control and cross-process frame propagation. The adapter merges this concrete integration default into the effective last `disable-features` switch without replacing unrelated features. An explicit choice in the effective last enable/disable feature lists remains authoritative, including native trial and enable-parameter forms. Headless and non-Windows launches are unchanged. Disabling occlusion trades native covered-window power saving for continued rendering; explicit native occlusion may restore throttling and unavailable capture/bounds in covered windows. This startup behavior uses no test-only switch, forced focus, emulated getter or new fingerprint setting. It does not establish formal Desktop window actions or physical display behavior.

Runtime Adapter assigns the user data directory, Profile marker and native configuration file for each launch. Extra launch arguments cannot replace these generated bindings, even when a Runtime Settings allowlist permits the spelling. Enforcement recognizes the native platform's prefixes, case and surrounding whitespace. Explicit adapter configuration remains the entry point for directory/configuration paths; argument allowlists do not grant ownership over these bindings. Existing requested debugging ports remain supported.

Rejected binding overrides stop before process launch and release managed configuration. Composition maps only the typed owned-argument failure to a static Profile operation reason with the switch name and corrective action; supplied values and arbitrary runtime exception messages are not forwarded. The existing public launch response remains generic, while launch logs expose the safe reason.

Profile IDs are opaque product identifiers, not native directory names. Composition supplies the configured user data root and Profile/root binding inventory. Runtime Adapter allocates new directories in a versioned internal namespace using SHA-256 over the UTF-16LE encoding of the exact ID code units, with an exact Profile ownership marker. This avoids filename case, reserved-name, normalization and traversal aliases without changing Profile IDs. Root canonicalization permits an explicitly configured root alias; linked or invalid children inside the owned namespace are rejected. Directory allocation is serialized per canonical root within a process; concurrent independent processes may fail safely during an incomplete ownership claim rather than use unknown data.

Unambiguous ordinary directories already inside the root remain in place. Adoption requires the binding inventory and excludes other Profiles resolving to the same actual path before writing an owner marker. Existing valid markers preserve their owner; another Profile gets its own internal directory. Conflicting or unknown namespace/marker ownership and linked existing children fail without deleting or moving native data. Unsafe existing paths outside the root or within the internal namespace are never adopted; new opaque IDs use their safe internal directory and expose a static launch notice that existing data remains untouched and requires explicit ownership resolution. Explicit lower-level adapter userDataDir requests remain distinct from the Profile root-allocation path and cannot establish Profile API acceptance by themselves.

Diagnostics Center proves expected values against observed browser evidence.

MaskPilot product runtime is a MaskPilot-owned Chromium build produced from source with MaskPilot Browser Carriers. System Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries may support development diagnostics and adapter tests, but they cannot satisfy product fingerprint acceptance.

Chromium source roots, build output roots, and packaged product executable paths are local configuration. They must not be hardcoded into committed code or engineering docs.

Engineering output values are additionally constrained by the managed repository artifact policy in `03-development-rules.md`. External source checkouts and toolchains remain inputs. This tooling constraint does not move Profile-owned data or change Browser Bridge requirements,carrier mechanisms or fingerprint acceptance.

Fixed geolocation maps `locale.geolocation` into browser-only native configuration. Runtime Adapter starts fixed mode on a blank document and requires a positive native fixed-provider acknowledgement before configured navigation and permission application; a missing/false gate cancels launch and releases the owned process/configuration. The acknowledgement is not coordinate observation. After the ordinary Chromium geolocation permission/policy checks grant access, the carrier creates a private device `GeolocationContext` with its fixed result initialized before `BindGeolocation`, and retains native W3C objects, callbacks, watch and revocation. Only this private context selects the native fixed-result refresh mode: pending `GeolocationImpl` queries receive fresh timestamps on a bounded 500 ms cadence, with no timer running without a pending query. Native receiver/context destruction and permission revocation cancel its timer. This avoids repeated `SetOverride` calls and their native pending-error behavior; ordinary device and DevTools contexts retain their existing implementation path. It never falls back to the physical context when that private connection is unavailable. Native mode leaves the existing provider context unchanged. Geolocation permission subscriptions use the actual requesting document origin URL, matching native origin-scoped notification keys; subscriptions are unsubscribed/reset before replacement and during service destruction or revocation. Provider binding, subscription and revocation share the requesting document security origin. Ordinary-context and cross-origin active-watch regression evidence is required for this shared permission lifecycle path. Coordinate configuration is not permission configuration and does not propagate to renderer switches. Source parsing independently validates finite coordinate ranges and accuracy.

Native device bindings, permission subscriptions and revocation use the requesting frame's committed security origin and its canonical origin URL, including about:blank/srcdoc documents with inherited origins. A subframe revoke must not stop separately granted parent watches; ordinary-provider acceptance uses preinstalled controlled native position input to verify this without physical location, alongside the fixed-context controls.

Native local-only, non-uploaded histograms expose fixed-provider enablement and request counts without coordinates. Runtime Adapter reads the native safety gate using standard read-only histogram access and records only successfully acknowledged native geolocation permission commands under the existing privileged-connection lifetime. Composition cannot authorize collection from saved intent. Passive collection matches retained grants against the isolated native global security origin, including inherited-origin documents, and never substitutes the URL origin. An unavailable native security origin skips location collection. It additionally checks the actual current native permission and uses only the owned isolated reader; missing/false gate, absent retained grant, unsupported context or unavailable callbacks remain explicit. The gate proves native mode selection only; Diagnostics Center compares independently returned W3C coordinates. No physical-location or permission-prompt claim follows from the gate.

Timezone readiness is completed before configured navigation for native patch plans as well as CDP plans. Runtime Adapter reads the requested zone through an explicit native Intl timezone option in its isolated reader and independently reads the actual native default zone; target-native canonical equivalence confirms application without treating the configured string as an observation. Unsupported, mismatched and unavailable results are distinct typed failures owned by `locale.timezone`, with safe static reasons and native cleanup. About:blank starts also require this completion. Valid named IANA product data remains preserved when an older target lacks a zone; no fallback identifier is silently saved or used for a configured page. This bounded readiness check is not complete fingerprint acceptance; Diagnostics Center still compares its independent observations. Direct lower native parser fixtures remain distinct from completed Profile execution.

## Minimum Bridge Contract

Android simulation intent enters through Fingerprint Core `schema.mobile`, shared display data and existing identity fields. Model resolves only from active `mobile.model`; historical opaque properties are not executable controls. Active Android produces a typed `mobile.android` Capability Bridge requirement and conditionally requires the compiled native contract before spawn. Native mode emits no executable mobile object. The diagnostic-only `mobile.mode` expectation compares current saved intent with the immutable running native mode, including an explicit native reset. Runtime Adapter independently checks parser facts and protected actual mobile values before configured navigation and initial Cookie acknowledgement; missing, unsupported, invalid or mismatched readiness fails closed with safe typed reasons and owned cleanup. The historical pre-integration refusal code remains readable in audit records. Saving intent or prepared carrier evidence is not runtime application. Catalog availability still requires complete runtime/context/input/diagnostic/formal acceptance.

The mobile carrier contract is `android-mobile/v3`. Typed `mobile.android` requirements serialize to one `fingerprint.mobile` object containing mode/model/orientation/maxTouchPoints; Client Hints model remains an expected identity value but is not duplicated in the native `clientHints` wire object. Both version-scoped queues parse this group atomically, require the shared valid display and Android Client Hints platform, preserve the model without trimming, and forward valid intent through the ASCII renderer configuration. Mobile dimensions additionally respect the existing native emulation technical maximum10000000 per axis. `Browser.getMaskPilotMobileState` reports valid/configured parser facts only; compiled support and configuration reflection cannot prove emulation application. `Page.getMaskPilotMobileModel` independently reads the current native renderer window metadata used by NavigatorUA, guarded by owned runtime and a live active frame/document. Runtime compares that actual model before configured navigation even when initial blank does not expose the webpage Client Hints API. Web security context and document permissions remain unchanged; this private native read is not evidence of webpage API availability. Native high-entropy metadata reads model from this active group. The native screen metadata overlay uses shared Core display dimensions/DPR in every local root, including OOPIFs; active mobile intent additionally fixes native orientation to portrait-primary/0 or landscape-primary/90. Other configurations retain the existing undefined-type/native-angle desktop branch. Native monitor origins/IDs, color/permission and available-area handling keep their existing ownership. Relying on the top-level emulator's original ScreenInfos alone is insufficient for cross-process frame screen coherence.

The v2 native baseline uses Chromium's device emulator at local main-frame attachment, after its browser host is bound and WidgetBase/Page compositing are initialized. The widget checks a live active document/frame view, attached main-frame identity, bound host, widget lifetime and auto-resize state. Provisional attachment may precede the replacement document view, so the missing baseline is retried at document commit before HTML parsing; attachment/commit preserve an already established emulator. Compositor initialization alone is too early because native mobile layout can report scale through the main-frame host. It is not invoked unconditionally from WebViewCreated. Browser preferences supply native mobile viewport/touch/pointer defaults before document creation, and the main-frame size uses shared virtual dimensions. Releasing a debugger restores the owned native baseline; actual incoming mouse events select the native mobile touch emulator before forwarding. Native and invalid/absent-mobile configurations retain their previous behavior. The earlier v1 development contract lacks these lifecycle defaults, while v2 lacks initial renderer model observation. Neither satisfies v3 execution.

Runtime integration independently verifies compiled/parser facts and actual initial native geometry/touch/pointer values in the owned isolated reader before configured navigation and initial-Cookie acknowledgement. Source-native raster expectations use ceiled float32 DIP-to-pixel conversion and separate per-axis accumulated float32 precision; a large opposite axis must not weaken comparison. Immutable per-session mobile execution configuration also selects Browser Control input. Android actions bring the selected native page forward, observe visible/focused frame readiness, hit-test actual CSS targets, dispatch native touch with acknowledgements/cancellation and retain native focus/text checks. Desktop actions retain their existing mouse path. Diagnostics reads actual model and native mobile observations independently, preserves policy/context unavailable reasons, and reports saved/live mode or parameter mismatches; ordinary native mode is partial backend evidence. A model override, parser receipt or maxTouchPoints getter alone cannot satisfy the complete mobile contract. Initial/replacement widgets, frame/popup inheritance, no-meta/meta layout, native input acknowledgements, controlling-connection close, touch/gesture events and failure release require separate actual observations. No persistent emulation debugger session or JavaScript getter substitution is part of the native baseline scheme.

Browser Bridge accepts profile-owned product inputs through explicit module boundaries:

- Profile Core: profile ID and launch context.
- Fingerprint Core: fingerprint ID, schema version, and product-level fingerprint schema.
- Browser Storage: browser storage reference when storage-dependent planning is needed.
- Proxy Core: proxy mode and endpoint reference when network planning is needed.
- Runtime Settings: target browser, launch mode, and allowed carrier categories.

Runtime Settings validates and restores its owned record before producing Bridge input. Invalid persisted settings cannot enter planning through management inspection or a default substitution. Explicit repair stays in Runtime Settings and uses atomic persistence mutation; Browser Bridge continues consuming only the validated projection. Launch arguments remain complete array entries across this boundary, including comma-containing feature switches. This does not grant an argument permission to replace Runtime Adapter-owned native bindings.

Composed Profile launch resolves its configured resources before planning. A missing configured Proxy is an unavailable dependency, never an omitted Proxy input or implicit direct route. Profile management selects a validated direct Proxy configuration explicitly; Browser Bridge then maps that configuration through the ordinary network requirement. Binding changes are coordinated at Profile Core before launch intent and cannot replace references of an active Profile.

Explicit direct Proxy input remains an executable `network.proxy` requirement with mode `none` and the existing `args` carrier. Runtime Adapter maps that requirement to `--no-proxy-server` before configured startup, preserving the no-proxy intent even when the host has a system proxy. Endpoint HTTP/HTTPS/SOCKS inputs retain their `proxy` carrier and native endpoint mapping. An omitted Proxy input in a lower adapter or development caller is a distinct unspecified state that retains native defaults. The adapter consumes the Bridge requirement rather than raw Proxy Core records and does not modify host proxy settings. Prepared arguments establish configuration only; effective routing still requires independent native/endpoint acceptance.

Browser Bridge outputs an `ExecutionPlan`.

Known Bridge requirement IDs have explicit TypeScript payload types in `src/browser-bridge/requirement-values.ts`. Internal construction checks the ID/payload association; the generic external requirement keeps unknown input and existing runtime validation. Browser Carriers declares its native wire output separately. These types do not change native JSON, carrier application status or observed acceptance.

The minimum `ExecutionPlan` contains:

- Plan ID.
- Profile ID.
- Target browser.
- Creation timestamp.
- Carrier requirements selected by Bridge group.
- Owning product input for each requirement.
- Source path for each product input.
- Expected value for diagnostics.
- Diagnostic observable and evidence source.

Browser Bridge may name carrier categories in the plan. It must not import Browser Carriers implementations, invoke Runtime Adapter behavior, execute CDP commands, install hooks, apply patches, inject scripts, launch browsers, or store product data.

Browser Bridge validation must reject:

- Missing required profile, fingerprint, or runtime input.
- Unsupported schema or target browser versions.
- Duplicate requirement IDs.
- Unsupported Bridge groups, product input owners, or carrier categories.
- Carrier requirements disallowed by Runtime Settings.
- Proxy requirements without Proxy Core input.
- Browser Storage requirements without Browser Storage input.
- Diagnostic-only requirements when policy forbids them.
- Requirements without source paths, diagnostics observables, or diagnostics evidence sources.

## Minimum Browser Carriers Contract

Browser Carriers consume `CarrierRequirement` records produced by Browser Bridge.

The minimum Browser Carriers interface contains:

- Carrier executor kind.
- Carrier execution context with plan ID, profile ID, target browser, and optional runtime session ID.
- Carrier execution result with requirement ID, carrier category, status, Bridge group, owning product input, source path, diagnostics payload, and optional error.
- Carrier diagnostics payload with observable, evidence source, expected value, and optional actual value.
- Carrier executor registry keyed by carrier category.

Browser Carriers may return `prepared`, `applied`, `skipped`, `failed`, `unsupported`, or `diagnostic-only`. A payload, manifest, launch-argument intent, proxy configuration, or native JSON preparation returns `prepared`; it must not claim `applied` without execution acknowledgement. Diagnostics maps preparation to pending and still requires browser observations for acceptance. Process running state is independent of fingerprint acceptance.

Browser Carriers must not accept raw Fingerprint Core, Profile Core, Browser Storage, Proxy Core, or Runtime Settings data directly. They must consume Browser Bridge requirements only.

Browser Carriers must not create an `ExecutionPlan`, select Bridge groups, validate product coherence, or become a public product API. Those responsibilities remain in Browser Bridge, product modules, Automation API, and Diagnostics Center.

## Carrier Taxonomy

- Patch: source or binary-level browser changes maintained as patchsets.
- Hook: runtime or Chromium-source interception inside browser-observable JavaScript or native paths.
- Inject: runtime or Chromium-source script/context installation before page code can observe values.
- CDP: Chrome DevTools Protocol controls used as runtime commands.
- Args: Chromium launch arguments and feature flags.
- Proxy: network exit and proxy behavior beyond JavaScript fingerprint fields.
- Diagnostic-only: evidence collection without spoofing or enforcement.
- Config-only: profile/runtime data that does not require a direct carrier.

Carrier names may appear in execution plans, diagnostics evidence, and runtime logs. They must not become product-level schema names.

Bridge groups describe boundary planning. Carrier categories describe implementation mechanisms. A carrier category is valid only when it is selected by a Bridge group for a profile-owned input.

## Bridge Groups

| Bridge Group | Responsibility | Typical Carriers | Owning Inputs |
| --- | --- | --- | --- |
| Config Bridge | Logical screen, launch and runtime configuration | Patch, args, prefs, CDP | Fingerprint Core, Profile Core, Runtime Settings |
| Identity Bridge | UA, Client Hints, platform, browser identity | Patch, hook, inject, CDP headers, args | Fingerprint Core |
| Locale/Time Bridge | locale, language, timezone, geolocation | CDP, patch, hook, args | Fingerprint Core, Runtime Settings |
| Graphics Bridge | WebGL, WebGPU, canvas, GPU-related behavior | Patch, hook, args, diagnostic-only | Fingerprint Core |
| Font/Text Bridge | fonts, text metrics, layout metrics | Patch, hook, profile font set | Fingerprint Core, Browser Storage where needed |
| Network Identity Bridge | proxy, WebRTC, DNS/TLS/QUIC evidence | Patch, proxy, args, prefs, hook, diagnostic-only | Proxy Core, Runtime Settings |
| Capability Bridge | permissions, media, plugins, high-signal APIs | Patch, hook, CDP, args, policy | Fingerprint Core, Runtime Settings |
| Context Propagation Bridge | workers, service workers, iframes, isolated worlds | Patch, inject, hook | Fingerprint Core, Runtime Adapter |

## Current Bridge Surface Mapping

Browser Bridge maps product-owned fingerprint intent into `CarrierRequirement` records. The mapping selects carrier categories for Browser Carriers and Runtime Adapter to consume later; it does not execute the selected categories.

Current desktop mapping:

| Requirement | Source Path | Bridge Group | Carrier Selection Rule |
| --- | --- | --- | --- |
| `runtime.launch` | `runtimeSettings` | Config Bridge | args for headless/headful mode, browser UI locale, and certificate policy |
| `identity.clientHintsMetadata` | `fingerprint.schema.browser` | Identity Bridge | patch using complete metadata resolved by Fingerprint Core |
| `locale.primary` | `fingerprint.schema.locale.locale` | Locale/Time Bridge | patch for the primary navigator language |
| `identity.userAgent` | `fingerprint.schema.browser.userAgent` | Identity Bridge | hook |
| `identity.browserMajor` | `fingerprint.schema.browser.majorVersion` | Identity Bridge | diagnostic-only comparison with the observed native UA token; no engine-build inference |
| `identity.clientHintsPlatform` | `fingerprint.schema.browser.clientHintsPlatform` | Identity Bridge | patch through native runtime configuration |
| `identity.platform` | `fingerprint.schema.hardware.platform` | Identity Bridge | hook through independent native hardware platform configuration |
| `locale.languages` | `fingerprint.schema.locale.languages` | Locale/Time Bridge | hook |
| `locale.timezone` | `fingerprint.schema.locale.timezone` | Locale/Time Bridge | patch using the Core-resolved canonical timezone; persisted alias remains unchanged |
| `display.screen` | `fingerprint.schema.display` | Config Bridge | patch for native logical screen metadata and device media queries |
| `display.viewport` | `fingerprint.schema.display` | Config Bridge | args for initial native window size and device scale; content viewport remains native |
| `hardware.concurrency` | `fingerprint.schema.hardware.concurrency` | Capability Bridge | hook |
| `hardware.deviceMemory` | `fingerprint.schema.hardware.deviceMemory` | Capability Bridge | hook |
| `graphics.webgl` | `fingerprint.schema.graphics` | Graphics Bridge | hook |
| `graphics.canvasNoise` | `fingerprint.schema.graphics.canvasNoise` | Graphics Bridge | hook when stable, diagnostic-only when off |
| `graphics.audioNoise` | `fingerprint.schema.graphics.audioNoise` | Graphics Bridge | native patch when stable, diagnostic-only when off |
| `graphics.webgpu` | `fingerprint.schema.graphics.webgpu` | Graphics Bridge | native patch when disabled, diagnostic-only when report-only |
| `graphics.constraints` | `fingerprint.schema.graphicsConstraints` | Graphics Bridge | native patch for active maximum limits and disabled optional capabilities |
| `graphics.shaderPrecision` | `fingerprint.schema.graphics` | Graphics Bridge | diagnostic-only actual backend precision; no numeric simulation |
| `fontText.expectedFamilies` | `fingerprint.schema.fontText.expectedFamilies` | Font/Text Bridge | patch |
| `fontText.clientRects` | `fingerprint.schema.fontText.clientRects` | Font/Text Bridge | patch when stable-noise, config-only when native, diagnostic-only when diagnostic-only |
| `media.plugins` | `fingerprint.schema.media` | Capability Bridge | native patch when hidden, diagnostic-only when real |
| `media.pdfViewer` | `fingerprint.schema.media` | Capability Bridge | native patch when hidden, diagnostic-only when real |
| `media.mediaDevices` | `fingerprint.schema.media.mediaDevices` | Capability Bridge | native patch when empty, native patch when metadata, diagnostic-only when real |
| `media.speechVoices` | `fingerprint.schema.media.speechVoices` | Capability Bridge | native patch when empty, native patch when custom, diagnostic-only when real |
| `media.highSignalApis` | `fingerprint.schema.media.highSignalApis` | Capability Bridge | native patch when hidden, diagnostic-only otherwise |
| `capabilities.permissions` | `fingerprint.schema.capabilities.permissions` | Capability Bridge | CDP when non-empty, config-only when empty |
| `network.webRtc` | `fingerprint.schema.network.webRtc` | Network Identity Bridge | patch when block, proxy when relay-only, diagnostic-only when default |
| `network.portGuard` | `fingerprint.schema.network.portGuard` | Network Identity Bridge | native patch when block-localhost, config-only when off |
| `network.proxy` | `proxy` | Network Identity Bridge | proxy when Proxy Core input exists; Runtime Adapter must translate the endpoint into Chromium launch network configuration and Diagnostics Center must still record endpoint evidence |
| `context.propagation` | `fingerprint.schema` | Context Propagation Bridge | inject |

## Carrier Inventory

### Native Runtime Configuration Delivery

Runtime Adapter coordinates managed configuration-directory maintenance,creation,native first consumption and removal in one resolved-directory scope shared by Adapter instances within the process. Windows protection requires a quiescent directory inventory and exclusively pins descendant files; a concurrent Profile must neither change that inventory nor have its first configuration read overlap the pin. Preparation retains its scope until the existing browser native configuration receipt confirms consumption,then releases before later readiness,carrier and navigation work. Each preparation still invokes the configured protection provider and propagates its failure; termination/error cleanup releases the scope before managed removal,duplicate release is harmless,and independent directories remain concurrent. Explicit external configuration paths retain their existing ownership. This coordination changes neither the native JSON contract nor provider security checks and is not a cross-process manager lock.

`src/browser-carriers/chromium-runtime-config.ts` translates Browser Bridge requirements into the versioned native runtime configuration. It consumes ExecutionPlan values only and does not import Fingerprint Core or Profile Core data. `src/runtime-adapter/chromium-runtime-config.ts` owns local file creation; the real Chromium adapter writes the prepared configuration before spawning the product executable. The Local API transport and application composition do not maintain an alternate Fingerprint-to-native mapping or write callback. Existing explicit runtime configuration paths remain a lower-level adapter input, not a public Automation API shortcut. New native fields must first receive schema ownership, Bridge mapping, and diagnostics expectations. Every owned launch, including desktop mode, requires compiled runtime-config-ownership/v1 support and an actual accepted schema1 root with a matching command-line Profile and fingerprint dictionary. The existing native mobile parser receipt must also agree with the expected mode before configured navigation. Missing, malformed or foreign roots fail rather than silently use native defaults.

The `graphics.webgl` requirement carries GPU driver identity. Native translation selects `UNMASKED_VENDOR_WEBGL` and `UNMASKED_RENDERER_WEBGL`; it does not repurpose masked browser strings. The Chromium parameter carrier preserves the native context-loss check and enables these overrides only after the debug renderer extension is enabled, allowing the original invalid-enum path to handle premature reads. Acceptance includes WebGL1/WebGL2 and applicable Window/Worker contexts rather than configuration-file presence alone.

`runtime.launch` carries launch-mode, browser-UI-locale, and certificate policy into Runtime Adapter arguments. Runtime argument generation remains separate from native fingerprint JSON generation, while both consume the same Bridge plan. A prepared configuration establishes delivery intent, not browser observation or complete fingerprint acceptance.

Existing display width/height are logical screen dimensions in CSS pixels. Browser Bridge derives separate screen and launch requirements from the same Fingerprint Core fields; native screen configuration requires patch carrier permission and does not become an args-only policy bypass. Native serialization validates positive signed-integer dimensions, positive representable device scale and scaled dimensions before writing a configuration. The Chromium component forwards screen values to renderers. ChromeClientImpl supplies one adjusted current ScreenInfo to Screen APIs and device media queries, preserves native monitor IDs/list/origins and color/permission metadata, clamps available-area insets within the logical bounds and lets Chromium deduce orientation from those bounds and the native angle. Missing/invalid native screen input retains native screen behavior.

Runtime Adapter maps the paired viewport requirement to initial window-size and device-scale arguments, rejects extra device-scale switches using the platform-native prefixes, case rules and whitespace that would replace Profile identity, and keeps real content layout/window resizing. A window-size extra argument remains an explicit initial-window choice; it does not replace logical screen identity. No innerWidth/innerHeight getter is frozen. Diagnose independently observes logical screen/DPR, while viewport/outer-size, device media queries, frames and popup/resize evidence are separate acceptance probes. Native preparation alone cannot close the display surface.

Native configuration serialization enforces the Chromium reader's 1 MiB UTF-8 byte limit before creating a file. Runtime Adapter rejects invalid or occupied debugging ports and verifies the exact browser endpoint announced by its own child process against the listener response. Another browser's existing listener must not establish readiness for a new Profile.

Runtime Adapter shares a bounded internal Chromium connection between observation and live Cookie operations. Connections validate the owned loopback listener and command responses, retain finite timeouts and size limits, and close after use. Ordinary command replies retain a 4-second default, with internal overrides validated from 1 to 10000 milliseconds. Browser-control navigation shares one 10-second budget across its native navigation handshake and frame/reader checks, rather than applying a 4-second handshake cutoff before a separate load wait. A command deadline retains a safe typed cause without parameters and maps to the existing action-timeout/unconfirmed API outcome; it does not imply rollback, trigger a retry or release an owned running Profile. Live Cookie commands operate only on the active Profile process; Browser Storage retains input validation, archive and isolation semantics. Normal Stop requests browser-owned shutdown so persistent browser data can flush before process exit and succeeds only after a confirmed zero exit without a signal. A bounded force-stop fallback releases an unresponsive owned process, but reports an abnormal shutdown instead of normal Stop. Runtime Adapter observes exit before readiness, retains crashed state over stale stored sessions and retries terminal resource cleanup; Profile Core retains the failure and a valid recovery action. A control connection disappearing is not evidence of a successful close.

Browser Storage initialization uses this same owned live Cookie port after successful carrier launch, before the composed Profile launch reports running. Cookie values stay in the private Browser Storage initialization record and live command; they do not enter fingerprint schemas, ExecutionPlan payloads or diagnostics. Failed import or acknowledgement shuts down the launched session and retains pending intent. A successful generation-bound acknowledgement prevents replay after Clear/relaunch.

For a Profile-owned Runtime Settings startup URL, Bridge plans a separate bounded navigation control action before native execution. Its startup purpose binds the action to the configured URL, Runtime Settings owner and runtimeSettings.startupUrl source; ordinary browser actions retain Profile Core ownership. Purpose is a Bridge artifact, not an exposed browser-action request field. The same CDP mechanism and owned session/launch-plan checks execute both kinds; no new carrier, raw CDP API or fingerprint setting is introduced.

Composition starts that configured case at about:blank, applies carriers, asks Browser Storage to prepare/import pending Cookies, executes the planned navigation and stores Diagnostics Center evidence before acknowledging the exact generation. The first configured network request therefore sees applicable initial Cookies. Shared Settings overrides are resolved to an owned record under the Profile command. Defaults without a Profile startup URL retain existing behavior; arbitrary direct-adapter startup defaults do not gain this Profile-level initialization guarantee.

The existing native network-error-page startup policy is preserved. Runtime Adapter recognizes the owned root error document and unreachable URL instead of assuming normal-navigation loader identity; an error document can use a different loader. A live native error page produces failed startup operational evidence while the Profile remains running and imported initialization can be acknowledged after diagnostic storage succeeds. Actual transport/command failure or unavailable diagnostic persistence closes the partial launch and leaves initialization pending. Native Cookie writes or already-sent requests are not rolled back, so retry remains at least once.

Attachment navigation uses an explicit native download result or a bounded Browser.downloadWillBegin receipt tied to the navigated root frame; ERR_ABORTED alone does not prove download or an error page. Owned event listeners are released when the command settles or the connection closes. Startup execution receipts are Diagnostics Center operational evidence scoped to the exact session, available to later Diagnose calls during that session and removed on Stop/failure. They are not fingerprint-correctness or site-login evidence. Startup messages exclude Cookie values and configured URL text.

Native Profile Diagnose snapshots and Browser Control reuse the same internal reader-world creation helper. The helper selects the current root frame and creates an isolated world without universal access; native diagnostic reads cannot invoke main-world platform getters or overridden globals. New snapshots identify isolated-reader provenance explicitly, while snapshots without that marker retain generic page provenance. Unavailable frames/contexts fail collection without main-world fallback. This read-only evidence path does not apply fingerprint changes or establish equivalence across page script, frames and workers.

The existing `network.webRtc=block` requirement selects a Chromium-source patch carrier. Native serialization derives `fingerprint.network.webRtc=block` only from that Bridge requirement. The component forwards it to every renderer and rejects standard and prefixed PeerConnection construction with native NotSupportedError before backend allocation or ICE traffic. This blocks new connections without replacing browser constructors or page properties. Default behavior remains native. Missing, non-string and unsupported optional native values leave native behavior unchanged. The Core schema rejects invalid product policy values before launch. Running Profiles retain their original launch configuration until relaunch.

The separate `network.webRtc=relay-only` proxy requirement retains the Bridge requirement for a bound Proxy Core route. Browser Carriers maps this requirement to Chrome's existing `--webrtc-ip-handling-policy=disable_non_proxied_udp` preference; Runtime Adapter applies it at launch and rejects extra arguments using either this switch or the force-prefixed spelling, including native platform aliases. This reuses native routing rather than replacing PeerConnection constructors or changing the client's `getConfiguration()` result. The native preference disables non-proxied UDP, STUN and UDP relay allocation; controlled TCP TURN provides the tested usable relay path. No TURN endpoint or credentials are product defaults. Proxy carrier preparation is not endpoint acceptance: absence of candidates alone cannot establish usable relay transport or public proxy exit identity. The block carrier, default configuration, and persisted browser preferences are independent of this per-launch switch.

The local relay product test uses the pinned protocol dependency in `tests/helpers/turn-provider` (Go 1.24 or newer). Build that directory with `go build -mod=readonly -trimpath -o <fixture-executable> .`, set `MASKPILOT_TEST_TURN_EXECUTABLE` to its executable, and run `npm run test:product-webrtc-relay`. The helper uses authenticated loopback TCP ingress, a discovered local IPv4 relay address and owned-process shutdown; it implements no TURN protocol. Missing executable configuration produces an explicit skipped test, never relay acceptance. The fixture requires a usable non-loopback local IPv4 interface. This validates local native transport, not public ICE/proxy egress, arbitrary TURN protocols, or formal Desktop interaction.

The existing `network.portGuard=block-localhost` requirement selects a native patch. Core retains the original numeric `portAllowlist`; Carriers projects it into private `fingerprint.network.portGuard` configuration with the exact policy and an 8192-byte bitmap encoded as base64. Port p uses bit p modulo 8 in byte floor(p divided by 8); port zero is reserved. This bounds both the native file and utility binding for large valid lists without changing stored data, ordering or duplicates. Missing or invalid bitmap data under the exact native block policy permits no local ports; absent or unknown policy preserves default behavior.

The browser forwards only the derived network subset to the Network Service utility using the reserved `maskpilot-network-config` switch. In-process network execution reads the same managed browser configuration. The native network delegate checks HTTP(S)/WebSocket destination URLs before request execution and before its non-URLLoader return, reusing Chromium localhost classification, IPv4-mapped address conversion, loopback/unspecified predicates and effective ports. Allowed ports retain native request handling; excluded canonical local destinations receive a native blocked-client error. Redirects, applicable worker contexts and actual endpoint counters require product evidence. This policy targets destination URLs, so a loopback proxy transport must not implicitly block an otherwise non-loopback destination. Arbitrary-hostname DNS rebinding, LAN-wide or all-protocol filtering, UDP, WebRTC and WebTransport are separate unverified network scope, not consequences of this URL classification. Default/off adds no utility policy. Adapter-owned argument checks protect the new binding; routine diagnostics must not generate port probes.

Controlled endpoint and constructor probes belong to explicit acceptance runs. The read-only live Diagnose collector must not create PeerConnections or network traffic to infer blocking. A prepared patch result is not a network acceptance result; WebRTC egress, relay behavior, DNS, TLS and QUIC retain their own evidence gates.

The existing `graphics.webgpu=disabled` requirement uses a native patch that resolves the original GPU.requestAdapter Promise to null before requesting a Dawn adapter. The native navigator.gpu object, preferred canvas format and IDL argument validation remain exposed; disabled means adapters and derived devices are unavailable, not a replacement JavaScript API. The optional native webgpu policy is serialized only from the Bridge requirement and forwarded to renderers. Report-only and absent/unsupported optional native values preserve the native backend. The shared GPU entry covers exposed dedicated-worker requests as well as document contexts, without disabling WebGL, Canvas or the global GPU process.

WebGPU policy and current backend availability are independent: a null result can come from either, and summary GPU feature status can differ from actual adapter availability. Controlled software backends provide explicit observation fixtures without changing product defaults. Detailed policy acceptance is owned by 04-testing-and-acceptance.md. Routine read-only Profile Diagnose does not create a WebGPU device or allocate user-page rendering resources. Its bounded owned worker may request an adapter for read-only availability/features/limits evidence, without device requests or active allocation controls.

The existing optional `graphics.audioNoise=stable` requirement uses a native patch. Bridge records the persisted Fingerprint resource ID as its stable seed input; Browser Carriers maps all UTF-16 code units with an audio-specific prefix to a native nonnegative 31-bit seed. Sharing a Fingerprint shares that input, independently of the bound Profile ID or Canvas policy. Off remains the default and serializes no native audio override; malformed optional native policy/seed values preserve the unmodified path. No new Core seed field or per-context random state is introduced.

The native audio helper changes finite nonzero generated samples by one float32 step in a deterministic direction; zero and nonfinite values are unchanged, and finite overflow is refused. OfflineAudioContext applies the transform once before the completion event and Promise expose their shared mutable AudioBuffer. AudioBuffer get/copy/write implementations remain native, including offsets, unchanged copy tails and exceptions. RealtimeAnalyser transforms copied time/FFT input samples without writing its live input buffer or rendering graph; original float/byte scaling, clamping, FFT caching and smoothing remain in place. Off skips the processing loops. Positive generated-signal and compatibility tests, not a prepared patch marker, must establish acceptance; this policy alone establishes neither real hardware coherence nor detection resistance. Document contexts expose these constructors; absent worker constructors are inapplicable rather than fabricated. Live read-only Diagnose does not render audio graphs; these explicit controlled acceptance probes remain separate from its observation contract.

Chromium122 and149 native allocation compatibility carries an optional explicit alignment from aligned PartitionAlloc requests through the allocation override hook into GWP-ASan. Ordinary allocations retain the default alignment path; the existing allocation flags, sampling and observer hooks, fallback and free paths remain in place. The native alignment assertion remains enabled. This applies to audio buffer construction in both off and stable modes without changing Bridge data or the audio seed. The native sampling regression verifies actual GWP-owned aligned allocations, zero-fill and fallback independently of the audio transform; owned-browser audio/context and final-package acceptance remain separate evidence.

The existing media.mediaDevices=empty policy maps to a native patch and exact fingerprint.media.mediaDevices=empty configuration. Native enumeration still performs its backend request, permission filtering, request tracking and context/error checks; the completion callback clears the exposed native sequence before its existing record/resolve path. Native interface, Promise/sequence bindings, device object definitions, supported constraints, permission queries and capture methods remain unchanged. The policy filters enumeration, not capture authorization. Real mode serializes no override. Display-only metadata mode uses the separately defined alias contract below; it never creates devices or changes identifiers. Renderer media configuration merges device and speech controls, including media-only forwarding, while PDF remains browser-only.

Enumeration acceptance requires a positive native backend control before empty output can count as evidence. An explicitly test-only synthetic native backend is evidence for native enumeration policy, not physical devices or capture. Native object/promise/array/concurrency, permission-state, lifecycle and combined-media observations remain separate from physical hotplug, active capture cancellation, permission-prompt UI or formal Desktop claims. Configured MediaDevices IDL is Window-only and secure-context-only; absent worker APIs are inapplicable.

Modern native plugin aliases and MIME types describe PDF availability. Capability Bridge resolves either requested plugins=hidden or pdfViewer=hidden into hidden for both effective requirements; both real means native passthrough, not forcibly enabling a user-disabled viewer. Core retains both original requested values. The native carrier serializes only effective hidden as fingerprint.media.pdfViewer=hidden, merged with independent speech configuration. ChromeCommandLinePrefStore sets the existing external-PDF preference in memory, preserving user preferences on disk. Native PluginPrefs, MIME handling, plugin arrays and pdfViewerEnabled then use the same capability; PDF navigation takes the native external/download path. No plugin/MIME getters or objects are replaced. The browser-only override does not require renderer policy forwarding. Missing or malformed optional native values retain defaults. Managed preference precedence remains Chromium-owned.

PDF evidence requires an actual native positive control, all requested combinations, native object compatibility, PDF navigation/interception observations, state isolation and persisted-default restoration. Headless plugin-document DOM/navigation evidence is not a rendered-page or formal Desktop download interaction claim.

The existing `media.speechVoices=empty` policy maps to a native patch and `fingerprint.media.speechVoices=empty` runtime configuration. On native catalog updates, SpeechSynthesis leaves its exposed voice vector empty while retaining backend initialization, the native getVoices sequence binding and voiceschanged dispatch. Real mode serializes no override; absent, malformed or non-empty optional native policy values retain the native default. This bounded mapping defines no custom voice data and manufactures no voices. Getter/object bindings, utterance handling, playback and queue/cancel/pause/resume implementations remain native.

Speech enumeration acceptance requires an actual nonempty installed-voice control and a native catalog callback before treating empty output as policy evidence. Native page/frame/popup object, array, event and lifecycle observations remain separate from physical voice identity or speech playback claims. The configured IDLs expose speech synthesis to Window, so worker globals remain absent. Routine live Diagnose does not initialize speech catalogs; explicit controlled capability probes do not expand its read-only collection contract.

Core numeric data remains unchanged in persistence. Browser Bridge projects device memory and Chromium screen/launch/context device scale expectations to their positive finite float32 representation, so strict diagnostics compare the value the browser can actually expose. Hardware concurrency uses an unsigned 32-bit representation. Out-of-range target values fail planning or artifact validation before native configuration writes; general observation equality is not relaxed. Native hardware parsing accepts positive fractional memory and unsigned concurrency, ignores malformed optional values rather than clamping them into invented hardware, and forwards typed values to renderer contexts.

The existing `fontText.clientRects=stable-noise` policy uses a native patch requirement containing the policy and a stable Fingerprint-resource key. Browser Carriers converts the key with a separate private seed namespace and serializes `fingerprint.fonts.clientRects` with exact policy and a nonnegative signed-32-bit seed. Native/diagnostic-only serialize no rectangle override. Missing, malformed, fractional, negative or oversized optional seeds retain native behavior. The parser forwards this policy to renderers even without other configured capabilities.

Native axis factors are deterministic per resource, positive and within 0.00015% of one; neither axis is exactly one. Element/Range public bounds/list entry points scale fresh native DOMRect results after existing layout and scroll/zoom calculation. One geometry helper preserves native object/list bindings and coordinate/edge relations without changing internal geometry, hit testing, font metrics, SVG local geometry, constructed DOMRect objects or layout state. Repeated reads and renderer contexts use the same factors; two Profiles sharing a Fingerprint share its factors. Actual context, numeric, empty/fragment/transformed/scrolled, mutation/error, resource/state and native build/upgrade evidence is required before accepting this carrier. Worker/worklet scopes have no Element/Range DOM geometry. This bounded scheme does not establish complete text metrics, physical fonts or detection resistance.

The existing nonempty `capabilities.permissions` requirement uses a native CDP executor through a narrow internal permission port. Its optional Core origin denotes the requesting origin, including an embedded requesting frame. Chromium149 natively keys ordinary DevTools overrides by the embedding origin. To preserve explicit product origin policies, Browser Carriers derives `permissions.originScope=requesting-origin` only when final effective commands contain an origin. The149 native override-key carrier honors that exact managed token; unconfigured, global-only and default-only plans retain native149 keys, and native storage-access tuple keys are unchanged. This flag grants no permission itself, changes no persisted Core fields or native user preferences, and does not bypass Permissions Policy. Browser Carriers maps granted/denied/prompt exactly to `Browser.setPermission`, canonicalizes ordinary origins and retains the final exact name/origin record; default omits that exact override rather than forcing prompt or rewriting native preferences. Empty lists remain config-only. Native Chromium validates active permission descriptors and origins; rejection produces failed carrier evidence and closes a partial launch. Applied command evidence remains separate from native observations. Script permission replacement is unsupported.

Runtime Adapter supplies the port only for its owned running process/session/plan and retains the existing browser-level connection for the session. Chromium clears DevTools permission overrides when that connection is disabled. Unexpected connection loss therefore blocks further commands, allows normal browser exit to settle, and otherwise terminates the owned browser with `MP_RUNTIME_PERMISSION_CONNECTION_LOST` and carrier-failure reason; failure to clean up keeps runtime status unavailable. Normal Stop suppresses disconnect-failure handling while closing and releases the binding after the owned process exits. Failed Stop retains a still-live permission connection; if it also disappears, fail-closed recovery remains required. Unexpected loss retains a three-second exit grace before forced cleanup. During actual normal browser teardown, the native carrier emits an exact private shutdown acknowledgement before stopping the debugger, only when BrowserProcess is shutting down. Runtime Adapter authenticates that line against the current child and its private browser capability; valid acknowledgement permits only the remaining part of a15-second normal-exit window from disconnect. Wrong, stale, embedded or absent acknowledgements retain fault cleanup; policy-only debugger shutdown must not emit normal intent. Product packages require the compiled `native-shutdown-ack/v2` contract. Intent alone is insufficient: native child cleanup must report its actual Network Service wait/exit outcome through a second authenticated final result, and actual zero main-process exit without host force is still required. Native10s timeout, abnormal Network Service exit or a missing final result yields `MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED` and failed lifecycle state, even when the main process exits0. Adapter finalization waits for the current-child result before exposing stopped, with a separate bounded1s post-exit pipe drain; expiry fails closed and does not establish successful storage cleanup. Unowned lower-parser controls are distinct from mandatory product admission, and capability material must stay out of public logs/configuration/session projections. This runtime mechanism does not promise atomic override retention after genuine transport loss. Overrides are session-local, while persisted native user choices and browser storage remain intact.

For every plan, adapters with startup completion start with about:blank, apply carriers, complete the configured startup navigation, and only then report ready. The owned122/149 native startup policy also suppresses automatic session, pinned, preference and promotional startup tabs for owned launch markers, including unreadable or malformed managed configuration; native preferences/session files are retained. Explicit restore-last-session does not bypass that product startup selection. Unconfigured native startup stays unchanged. Explicit command-line URLs remain available to lower Runtime Adapter callers, which must be validated as their own entry path. Native transport readiness first confirms both the owned loopback browser endpoint and a readable same-origin page endpoint within the existing startup deadline. An exposed browser endpoint with an empty page inventory is not a completed startup; the subsequent native timezone acknowledgement remains strict. Adapters without that optional stage and direct adapter callers retain existing launch behavior. Native network-error pages do not become failed launches merely because navigation reports an error; startup transport/command failure closes the owned launch. Permission query/context, authorization, native preference, failure, isolation and restart evidence is required independently. Controlled geolocation/notification evidence does not establish physical location/capture, prompt clicks, arbitrary permission descriptors or formal Desktop acceptance.

The bounded `media.highSignalApis=hidden` policy maps to private `fingerprint.media.highSignalApis=hidden`. Browser Carriers disables the native Bluetooth, HID, Serial and USB feature families at the renderer-thread startup hook after ordinary Blink feature/argument initialization and before script contexts. Related worker and Bluetooth scanning/get-devices/advertisement gates are disabled as part of the same native catalog. Native IDL installation removes navigator members and related interface constructors; no script replacement or device chooser is installed. Exact hidden is forwarded even when it is the only renderer configuration field. All other optional values preserve native defaults. Diagnostics compares isolated-reader current-page presence only; broader context/constructor behavior requires explicit native acceptance and does not follow from a prepared carrier result.

The private renderer projection is an execution snapshot, not a second input to merge with the full runtime file. When its switch is present, native configuration consumes that snapshot once and does not read the file again, including malformed or empty snapshot cases. The managed browser path receives the full file and creates the projection; a managed file with no renderer fields still produces an explicit empty fingerprint projection so children cannot fall back to that file. Absence of a projection retains the existing file input path. Runtime Adapter reserves `maskpilot-renderer-config` alongside its other owned bindings and rejects extra-argument spelling aliases before launch. Early native readers must preserve exact lists and typed values rather than appending both sources or repairing duplicate browser output afterward.

### Patch Carriers

Patch carriers are allowed when runtime hooks cannot reliably cover early, native, worker, or encoding paths.

Patch is not the only carrier category that can touch Chromium source. Hook and inject carriers can also be implemented inside Chromium source when the required coverage must happen before runtime script installation, inside Blink/V8/content/browser code, or across workers, service workers, isolated worlds, and native encoding paths. The carrier category describes the execution mechanism; the implementation location can be runtime-level, Chromium-source-level, or both.

Current planned patch areas:

- User agent and Client Hints native paths.
- WebGL scalar limits and optional extensions; the bounded GPU scheme retains native shader precision as diagnostic evidence.
- Canvas readback, encoding, and float paths.
- Service worker and worker navigator inheritance.
- Font availability and fallback paths.

Canvas encoding carriers use the shared ImageDataBuffer preparation helper for supported 8-bit RGBA/BGRA pixels. CanvasAsyncBlobCreator retains a private prepared image for main-thread progressive PNG/JPEG encoding, with an exact-once guard across encoder initialization retries; background and synchronous encoding prepare their own private snapshots. Browser Carriers owns this native pixel and lifetime handling, while Bridge retains the existing Canvas policy and seed mapping. Diagnostics must compare decoded lossless pixels rather than assuming different PNG encoders emit identical bytes.

Patch carriers require:

- Clear Fingerprint Core data ownership.
- Bridge group assignment.
- Runtime upgrade impact analysis.
- Diagnostics evidence.
- Reopen condition for Chromium upgrades.

Chromium-source carrier governance requires:

- Version-scoped patchset path: `browser/chromium/patchsets/chromium-{chromiumMajor}/`.
- One patch carrier record per native capability.
- Fingerprint Core owner field.
- Browser Bridge group.
- Runtime Adapter impact statement.
- Diagnostics evidence list.
- Reopen condition.
- Verification commands separated into local unit tests, Chromium build checks, and runtime browser evidence.
- Concrete unverified facts when Chromium source, build output, or product browser evidence is missing.

Patchset files must not live in Fingerprint Core, Profile Core, Browser Bridge, Runtime Adapter, Diagnostics Center, Desktop UI, Automation API, or generic Persistence Infrastructure.

Missing Chromium source or build artifacts are not vague blockers. Record them as unverified facts, including which verification command could not run and what artifact is missing.

Chromium version policy:

- MaskPilot supports multiple Chromium major versions through version-scoped patchset directories.
- The currently known local verified baseline is Chromium 122, represented by `browser/chromium/patchsets/chromium-122/patch-carriers.json`.
- The Chromium 122 source carrier assets are migrated as patch queue files, `series`, overlay component files, local path examples, and Chromium scripts.
- Chromium 122 is not a permanent product lock. New Chromium major versions must get their own patchset directory, migration notes, build evidence, and diagnostics evidence.
- Local metadata verification can pass through repository tests.
- Chromium apply and build verification are unverified for any version until the configured Chromium source checkout and build output are used by a tracked task.
- Runtime evidence verification is unverified for any version until Runtime Adapter can launch the MaskPilot Chromium product executable and Diagnostics Center can observe the relevant browser values.

Local Chromium path policy:

- The repository may store example path templates, patchsets, overlay files, scripts, metadata, and package output rules.
- The Chromium source checkout should normally live outside the MaskPilot repository.
- Developer-specific values such as source root, build output root, depot tools root, and product executable path must be supplied by local configuration or Runtime Settings.
- Committed code and engineering docs must not rely on a developer machine absolute path.
- A local path may be mentioned in task validation only as local evidence, never as a portable architecture rule.
- `config/chromium/chromium-paths.local.json` is ignored by Git and is the expected home for developer-specific Chromium paths.

Chromium upgrade rule:

- Create a new patchset directory for the target Chromium major version.
- Restore `maskpilot::` helper boundaries first, then restore Chromium call sites.
- Keep Chromium native behavior as fallback.
- Keep each source-level carrier file focused on one purpose.
- Prefix new Chromium switches and build targets with `maskpilot`.
- Record apply, build, runtime, diagnostics, conflict, and remaining issue evidence under the parent backlog task.

### Hook Carriers

Hook carriers are allowed for browser-observable JavaScript behavior when they can run before page observation and can cover relevant contexts.

Current planned hook areas:

- Navigator identity fields.
- `navigator.userAgentData`.
- Do Not Track and capability fields.
- Screen, viewport, DPR, and related getters.
- WebGL parameters and extension enumeration.
- Canvas and audio samples.
- Plugins, MIME types, and PDF viewer exposure.
- Media devices and permissions.
- Speech synthesis voices.
- ClientRects and text metrics.
- WebRTC candidate shaping where safe.
- High-signal API presence or policy behavior.

Hook carriers require context propagation coverage. Page-only hooks are insufficient when workers, iframes, service workers, or isolated worlds can observe different values.

### Inject Carriers

Inject carriers install scripts or wrappers early enough for page and worker contexts.

Current planned inject areas:

- Early page script installation.
- Worker constructor wrapping.
- Iframe and isolated-world propagation.
- Diagnostics probes that must run in browser context.

Inject carriers must be ordered before page code can observe target values.

### Runtime Script Carrier Baseline

The fingerprint runtime script carrier is a Browser Carriers capability. It consumes Browser Bridge `CarrierRequirement` records only.

Supported carrier kinds:

- Hook.
- Inject.

Supported baseline surfaces:

- Identity Bridge: `navigator.userAgent`, `navigator.userAgentData`, `navigator.platform`.
- Locale/Time Bridge: `navigator.languages`, `Intl.DateTimeFormat`.
- Config Bridge: `screen`.
- Capability Bridge: `navigator.hardwareConcurrency`, `navigator.deviceMemory`.
- Graphics Bridge: WebGL, WebGPU API presence, canvas readback or encoding hash, and OfflineAudioContext hash.
- Font/Text Bridge: ClientRects and DOMRect metrics.
- Capability Bridge: plugins, PDF viewer exposure, media devices, speech voices, high-signal API presence, and permissions API state.
- Network Identity Bridge: local port guard is declared unsupported for runtime script execution; its native patch owns request filtering.
- Context Propagation Bridge: runtime propagation markers.

Context coverage classification:

- Page: supported for all baseline surfaces.
- Iframe: supported for all baseline surfaces.
- Worker: evidence-gated.
- Shared worker: evidence-gated.
- Service worker: evidence-gated.
- Worklet: evidence-gated.
- Capability-only: evidence-gated capability checks that are not tied to a stable DOM context.

Payloads must be derived from Browser Bridge `CarrierRequirement` records and include:

- Requirement ID.
- Bridge group.
- Observable.
- Sanitized expected value.
- Context coverage labels.
- Coverage status: supported, evidence-required, or unsupported.
- Evidence gate.

Runtime script carrier output must contain browser-observable values only. It must redact password, token, secret, and cookie-like fields before emitting carrier results or diagnostics payloads.

Runtime script carrier results are not final acceptance evidence. Diagnostics Center must still compare carrier results with browser observations before marking behavior passed.

### CDP Carriers

CDP carriers are runtime controls, not stable product data.

Current planned CDP areas:

- Extra HTTP headers.
- Timezone override.
- Geolocation override.
- Permission state.
- Viewport or device emulation where appropriate.
- Early script installation through runtime adapter paths.

Raw CDP should not be exposed as a stable public Automation API without an explicit architecture review.

### Args Carriers

Args carriers configure Chromium launch.

Current planned args areas:

- Window size and launch mode.
- Proxy server and proxy bypass.
- WebRTC IP handling policy.
- Feature enables/disables when they are part of a documented execution plan.
- Runtime configuration paths.

Args must be generated by Browser Bridge from profile-owned configuration, not assembled ad hoc by UI or Automation API callers.

### Proxy Carriers

Proxy Core owns proxy configuration and credentials. Network Identity Bridge declares the route and supported authentication intent; Browser Carriers implements that intent, and Runtime Adapter manages its launch lifecycle.

Proxy Core serializes valid raw IPv6 literals with URL authority brackets in its Bridge input. Already bracketed literals retain one bracket pair; saved host values, resource identity and credentials remain unchanged. The same endpoint feeds route arguments and protected native authentication binding. This formatting does not establish endpoint reachability or public network privacy; actual owned-browser traffic and independent endpoint receipts qualify those separately.

Proxy Core rejects host values containing URL components or an embedded port and revalidates stored configuration before Bridge conversion. Runtime Adapter rejects an unusable declared proxy endpoint before browser startup; an invalid configured route cannot be interpreted as absent configuration or direct routing. Explicit direct input and an absent proxy requirement keep their separate existing semantics.

They cover:

- Network exit.
- Proxy authentication.
- DNS behavior where controlled.
- WebRTC relay or leak prevention policy.
- Endpoint evidence collection when available.

For configured HTTP Basic authentication, `network.proxy` includes the Proxy ID, credential-free endpoint and `native-http-basic` mechanism. Composition resolves a separate protected credential snapshot from the same Proxy read used to build the plan. Browser Carriers checks its plan, Profile, Proxy and endpoint bindings; passwords never enter ExecutionPlan, fingerprint JSON, public carrier results or browser command-line values. Credential-bearing SOCKS configurations reject before launch until a supported native mechanism exists.

On Windows, Runtime Adapter protects the complete bounded descriptor before opening its exclusive credential file, using a generic private-input protection port supplied by composition from Persistence Infrastructure. The version2 carrier envelope contains only its scheme and CurrentUser DPAPI ciphertext. The Browser Carriers execution binding hashes the purpose plus four big-endian length-framed UTF8 fields: plan ID, Profile ID, Proxy ID and normalized endpoint origin. Its digest is root runtime execution metadata outside fingerprint data, and supplies purpose-bound DPAPI entropy. The native browser decrypts in memory, validates the Profile, exact descriptor shape and normalized endpoint, recomputes the metadata digest and consumes the file before acknowledging configured readiness. Temporary plaintext byte buffers are cleared; the authorized immutable credential snapshot remains in browser memory.

Only the path travels through the browser-only `maskpilot-proxy-auth-config` switch. Extra arguments cannot replace this binding or the authenticated proxy route. An absent OS protection port or compiled `proxy-credentials-dpapi/v1` contract rejects before spawn. The existing native capabilities also report uninitialized, not-requested, invalid or configured private-input state, without credentials; configured navigation requires an affirmative configured observation. Native state and execution binding use the existing component without exposing Proxy semantics to fingerprint schema or adding a dependency from content onto the browser login delegate. An invalid or unconfirmed private input cannot silently become an authenticated launch. Adapter rejection, Stop and native-exit cleanup remove managed launch files. The browser does not rely on a manager-hosted forwarding listener after launch. This contract requires current version-scoped native positive/negative acceptance and is not established by an envelope or capability label alone.

Every declared Proxy route, including explicit direct and unauthenticated endpoints, is protected from extra proxy-server, PAC, autodetection, direct-route and bypass-list replacement. The exact `proxy-bypass-list=<-loopback>` argument is a supported narrowing exception: it removes Chromium's implicit loopback bypass rather than adding destinations that escape the selected route. An unspecified lower adapter route remains distinct from a composed Profile route. Runtime Adapter also applies the public Runtime Settings safety gate before generating arguments, so a lower caller cannot bypass owner checks by skipping management validation.

The native proxy login delegate matches proxy challenge host/port and responds only to the first Basic challenge. Callback delivery is asynchronous and cancellation-safe; repeated or unsupported configured challenges cancel. Origin-server challenges use the original browser delegate without receiving Proxy credentials. HTTP and HTTPS transport, CONNECT and target DNS remain Chromium-owned. Authentication/checker evidence does not establish broader TLS, DNS, QUIC, WebRTC or complete network identity acceptance. Native requests and independent endpoint observations remain required, with version-scoped patch/build/runtime evidence and upgrade review.

Network, TLS, DNS, QUIC, and WebRTC claims require endpoint-backed diagnostics before they are treated as complete.

The version-scoped native language-negotiation patch routes Chrome's reduction service through the existing Profile runtime language override. Origin negotiation/cache and native feature defaults remain upstream-owned; absent overrides use the original preference-backed service. Incognito retains native first-language expansion. The carrier does not persist language preferences or substitute CDP request headers. First navigation, redirect, document/worker requests and restart require independent same-kernel acceptance with reduction default/enabled/disabled.

## Execution Rules

- Browser Bridge produces one ExecutionPlan per launch or runtime action.
- Browser Carriers apply only what the execution plan requests.
- Browser Carriers must not create an independent plan.
- Runtime Adapter may translate the plan into Playwright, Puppeteer, CDP, Chromium args, or desktop launch mechanics.
- Desktop UI and Automation API must request profile actions, not direct carrier actions.
- Diagnostics Center records which carrier produced or attempted each observable value.

On Windows, Runtime Adapter emits owned absolute Profile data, runtime configuration and protected authentication paths in extended-length drive/UNC form only at the native argument boundary. Canonical ownership markers, the complete directory key, configured roots and read-only process inspection continue to identify the same directory; callers cannot replace that binding with extra arguments. Early Windows owned-directory handling uses a bounded dynamic absolute-path result and a full Windows-length ELF handoff. An explicit MaskPilot Profile retains its supplied usable user-data directory; unrelated Chromium registry UserDataDir policy and invalid-directory default fallback cannot redirect it. Ordinary unconfigured Chromium retains its native policy/default path. Package production, artifact preflight and actual native readiness require windows-profile-directory/v1 in addition to windows-storage-path/v1. Version-scoped native SQL support recognizes only the drive/UNC namespace prefix, escapes URI path bytes and retains rejection of query markers in the actual filename and exclusive database locking. LevelDB converts UTF8 Windows paths to native separators before its existing filesystem operations. Native recursive deletion accepts extended drive/UNC paths while preserving lock, permission and ordinary path-length checks. This is native filesystem compatibility for deeper IndexedDB, Cache Storage and service-worker paths, not new fingerprint data or a sandbox relaxation. Qualify the original long-root storage, actual normal Stop/reopen, unavailable paths and native process binding in each owned kernel; a short-path fixture or launch-argument intervention cannot establish product acceptance.

Owned Windows launches resolve mutable spelling dictionaries beneath the validated Profile user-data directory, rather than the executable directory. The native path carrier recognizes a nonempty owned Profile argument without reinterpreting its Unicode value; unconfigured Chromium and other platforms retain upstream path selection. If the dictionary child cannot be created, the validated Profile root remains the private fallback, rather than an installation or relative working-directory path. Spelling remains enabled and dictionary downloads retain their native validation. Distribution integrity still covers the entire immutable package; downloaded dictionaries are browser data, never an exemption to that inventory. Qualification requires actual spelling initialization, independent Profile directories, normal reopen, invalid dictionary and child-path controls, and unchanged package bytes in each selected kernel.

## Bounded Browser Control Execution

Runtime Adapter allows15 seconds for normal owned Chromium exit after its close request. Both supported native source generations permit up to10 seconds for Network Service termination to flush Cookies/cache; the Adapter budget includes bounded remaining-cleanup headroom. It still requires an actual zero main-process exit, retains the separate5-second forced-release bound and reports any host force or abnormal exit as failure. The normal wait settles immediately on actual exit and does not change global Desktop/API request deadlines. A controlled task-owned Network Service delay must validate the real Profile Stop/reopen path; synthetic subprocess timing alone cannot establish native persistence or Desktop Quit behavior.

Profile Core owns typed browser action intent and input validation. Browser Bridge produces a distinct BrowserControlExecutionPlan for each action, bound to the active session and its launch plan, and validates the current CDP carrier policy. Action requirements contain the action name only; private text and expressions stay in the in-memory command payload. Runtime actions do not reapply a changed fingerprint configuration to an already launched browser.

Runtime Adapter executes the nine named Browser Control actions against its own active process and checks session/Profile/launch-plan ownership before and after execution. It selects the first eligible HTTP, HTTPS or about:blank page; page inventory lists eligible pages. Public responses contain the declared action data at the response root. Runtime endpoints, download directories and internal execution artifacts are not public control inputs or response metadata.

| Action | Native execution and bounds |
| --- | --- |
| listPages | Owned bounded page inventory, at most 100 eligible pages |
| pageState | Native DOM URL, title and ready state in the utility world |
| screenshot | PNG/base64, viewport or full-page, at most 4 Mi CSS pixels and 3 MiB encoded characters |
| navigate | HTTP/HTTPS without embedded credentials, at most 8192 URL characters; committed loader/readiness or explicit failure |
| waitForSelector | At most 2048 selector characters and 30000 ms requested wait; found=false after the bounded wait |
| click/type | Native hit-tested pointer input and text insertion; disabled, covered and non-editable targets reject; text at most 65536 characters |
| evaluateJson | Bounded native/DOM data-query syntax, at most 8192 expression characters, 256 syntax nodes, 32 levels and 16384 serialized result bytes |
| listDownloads | At most 1000 completed regular files with name/size only; no directory or arbitrary path input |

User queries are parsed before execution. The supported subset includes JSON values, native/DOM property reads, static property access, arithmetic/conditions and selected native read methods. Functions, callbacks, iterable conversion, loops, constructors, assignments, reflective/event-handler access and dynamic call aliases are excluded. For collections, read native properties such as `document.querySelectorAll('a').length`; `Array.from` is unsupported. Eligible syntax must also pass native side-effect rejection; a nominally read-only native call can still be rejected conservatively. Queries and locator helpers use a named isolated utility world without universal access, so page-defined globals, getters and overwritten query methods do not enter that world. The current owned Chromium build did not reliably interrupt an unbounded function under that native check; the timeout flag is supplementary and cannot establish safety or acceptance. Unbounded function syntax is rejected before dispatch, and the accepted subset and world isolation require actual runtime verification.

Runtime Adapter retains one bounded browser-domain control connection per runtime session because Chromium resets download overrides when that connection detaches. Controlled navigation/input configures the per-Profile download directory derived from Runtime Settings; ordinary page, Cookie and diagnostic connections remain scoped. Stop and native process exit release retained connections and pending commands. Download inventory omits temporary files and links.

Diagnostics Center records sanitized started/completed/failed action audit in the existing auditEvents dataset. Completed records include validated session, launch-plan, action-plan and actual carrier-status evidence, separately from private result data. Failure before execution has no applied evidence. These operational records do not replace fingerprint diagnostic reports or upgrade fingerprint acceptance. POST replay is isolated by authenticated token, method and resource path, with one in-flight execution for an identical key/body; conflicting bodies reject. Replay is process-local, and uncertain external page effects cannot be rolled back by the API.

## Default Browser Carriers Registry

The default Browser Carriers registry is an execution baseline, not a planning layer.

It must register every planned carrier category so Runtime Adapter and Diagnostics Center receive explicit carrier outcomes:

- Hook and inject requirements use the runtime script carrier baseline.
- Patch requirements supported by native configuration report prepared; other patch requirements remain unsupported until their version-scoped implementation exists.
- Bounded Browser Control CDP action plans execute through Runtime Adapter with actual action evidence. The default fingerprint registry has no generic CDP executor; other CDP requirements remain unsupported instead of reusing this action path for fingerprint enforcement.
- Args requirements report prepared because Runtime Adapter prepares launch arguments from the plan; that is not browser-observable application evidence.
- Proxy requirements report prepared from the Browser Bridge `network.proxy` requirement. Explicit direct configuration maps to the existing none mode and `--no-proxy-server`; an omitted Proxy input preserves native defaults. Endpoint reachability and observed exit-IP evidence remain Diagnostics Center evidence and are not proven by preparation status alone.
- Config-only requirements are skipped because no direct browser carrier action is required.
- Diagnostic-only requirements return diagnostic-only results and must not claim spoofing or enforcement.

Default registry results must preserve requirement ID, carrier category, Bridge group, owner, source path, expected value, diagnostic observable, evidence source, optional actual value, and sanitized output.

## Diagnostics Requirements

Every bridge behavior should produce diagnostics that include:

- Expected profile value.
- Observed browser value.
- Bridge group.
- Carrier mechanism.
- Runtime context.
- Evidence source.
- Pass, warn, fail, or unverified status.
- Known limitation or reopen condition.

Logs are inputs. They do not replace diagnostics evidence.

The live Profile diagnostic path uses Runtime Adapter's bounded internal observation transport. It reads the active owned session without navigation, page edits, permission changes or service/shared-worker registration, validates loopback page endpoints, and closes connections after collection or failure. Diagnostics Center owns read selection, fixed diagnostic samples, independent expectation calibration and snapshot-to-probe comparison; transport must not derive observations from Fingerprint Core settings or Bridge expected values. Composition passes neutral bounded read selections to Runtime Adapter. Browser Carriers owns execution and scalar encodings, not diagnostic sample definitions. Existing Carrier preparation remains separate from observed evidence. A changed current plan is compared against the still-running browser and does not replace recorded launch-plan provenance.

Read-only context initialization enables the native Inspector session before frame/world reads, so a fresh reader of an already unavailable target retains the actual bounded crash/detach cause instead of waiting for a generic command timeout. This passive state read belongs to the isolated-reader lifecycle, not every generic navigation/controller connection. Native unavailable fields remain unverified without fabricated values; healthy bootstrap, navigation and Stop/relaunch require independent selected-kernel evidence.

The isolated reader may create one private Blob dedicated worker for Canvas/WebGL/WebGPU and a fingerprint subset, terminating it and revoking its URL on every outcome. No main-thread GPU allocation or main-world fallback is permitted by this collector. CSP/backend/timeouts remain concrete unavailable results. Matching private-worker facts remain partial for unsampled contexts. Private constant-source offline PCM opens no realtime output or capture. FontFace lookup escapes bounded local family names without document installation; permission queries preserve existing choices. Stable root geometry uses native inspector box calibration only when eligible. Native catalog/default facts and viewport retain partial scope; incomplete custom contracts and active endpoint evidence remain unverified. Routine diagnosis creates no peer connections, gathers no ICE and sends no unconfigured external probes. These bounded samples do not replace physical capability, broader context or active network acceptance.

Native speech catalog access can initialize its backend and emit normal catalog-change events. The reader briefly yields for delivery but does not treat that bound as proof of complete loading; an empty voice observation remains partial instead of proving configured filtering or absence of voices. Dedicated native speech acceptance registers its first-load callback before any diagnostic read and uses a nonempty native control. No speech output is opened by the reader.

Automation diagnostics read native `navigator.webdriver` in that isolated world. A separate owned browser connection may read `Browser.getBrowserCommandLine` when the native runtime permits it. Runtime Adapter retains only the deduplicated names `enable-automation`, `headless`, `remote-debugging-port`, `remote-debugging-pipe`, `disable-blink-features` and `test-type`; executable paths, argument values and other names do not enter the snapshot. Collection never enables automation to make that native command readable. Command rejection, malformed data or connection failure leaves valid page facts intact and records a safe unavailable reason. Diagnostics Center exposes these observations without a configured expected value: valid facts are partial/diagnostic-only, and absent or invalid evidence is unverified. Their sources distinguish isolated page reads from native browser-command reads. They do not establish general automation resistance or replace the broader surface acceptance.

Isolated context diagnostics apply the capability-specific expectations in `fingerprint-implementation-matrix.md`. A standard global scope that does not expose navigator does not require a fabricated navigator carrier; any exposed locale/time observable still requires independent comparison. Native configuration preparation and an unrelated context's success cannot stand in for that context's observation.

## Reopen Conditions

Reopen Browser Bridge or Browser Carriers design when:

- A Chromium upgrade changes an observable path.
- A worker, iframe, service worker, or isolated-world context observes divergent values.
- Endpoint network evidence contradicts proxy or WebRTC expectations.
- A carrier cannot run early enough.
- A carrier introduces instability or detectable inconsistency.
- A new fingerprint capability needs a bridge group that current groups cannot cover.

If a new top-level module seems necessary, stop and apply the Architecture Exception Rule before adding it.

Owned149 native Cookie compatibility retains Chromium schema21-to22 and22-to23 transaction mappings, then uses its existing23-to24 encrypted-domain-binding migration. Browser Storage data remains native browser data; application code does not edit SQLite or decrypt/reimport Cookies to simulate an upgrade. The valid managed browser projects the exact private `cookieSchemaCompatibility=chromium-122` token to Network Service alongside the independent port-guard projection, without passing the private full fingerprint file. The native network parser accepts only that exact token; absence and malformed values retain native compatibility behavior. This is bounded upward compatibility for owned122 data, not downgrade support or arbitrary historic-profile acceptance. Existing encrypted-value failure and native database-corruption handling require separate evidence and must not be described as lossless recovery.

Browser Bridge validates identity text against Chromium's target representation before native configuration or process launch. User Agent values must be well-formed Unicode without NUL, CR or LF. Client Hints string values, including brand/version pairs, must use printable ASCII as required by native structured HTTP headers; quotes and backslashes remain supported through native escaping, and empty supported optional metadata stays empty. Fingerprint Core retains stored input for inspection and explicit repair. Unrepresentable text fails with `MP_BRIDGE_IDENTITY_TEXT_UNSUPPORTED` and a bounded browser field name in Profile operational evidence. Diagnostics Center accepts that field only for the corresponding failed operation and reconstructs a safe message; raw input text is not persisted in audit metadata. Actual header/navigator parity, pre-spawn failure, repair and formal Desktop feedback require independent acceptance.

Owned Cookie store readiness is a scoped native execution contract. `Storage.getCookieStoreState` resolves the requested BrowserContext/StoragePartition, forces that CookieStore to finish loading through typed CookieManager IPC, and returns `ready`, `memory-only`, `uninitialized`, `unavailable` or `unknown`. The SQLite backend reports actual completion through per-store atomic state; SessionCleanupCookieStore forwards the underlying status. CookieManager uses the concrete persistent store passed by its NetworkContext factory, with an explicit known memory-only mode; custom contexts without that evidence return unknown. Unrelated CookieStore abstractions do not gain a synthetic readiness claim. Cookie count, process-global histograms and prepared configuration cannot establish readiness. The extension rejects non-owned configuration; existing native Cookie commands retain their response shapes.

The private Network Service projection carries exact `cookieStoreStatus=v1` independently of fingerprint data and prior schema compatibility. Before opening or migrating an owned persistent Cookie store, native initialization checks write access to its directory and any existing database file; an unavailable dependency fails readiness without opening the store. This does not guarantee permissions cannot change after initialization. Owned persistent-store initialization/load failure retains its database instead of native raze/group deletion; unsupported schema and crypto migration failure must remain explicit and retryable. Other SQLite stores and unconfigured native recovery keep their default behavior. Runtime Adapter must confirm `ready` or the explicit `memory-only` mode before managed startup traffic, initial Cookie acknowledgement and live Cookie mutation. Missing contract, unknown state or unavailable store fails explicitly. This is initialization/load evidence, not a per-write durable disk flush receipt. Diagnostics Center owns the corresponding runtime failure evidence; no native state is fabricated in Fingerprint Core or Browser Storage data.

The package producer runs an isolated owned-native persistent Cookie readiness probe and normal browser close before publishing `maskpilot-runtime.json`. Browser Carriers owns its versioned relative-path/hash schema; Runtime Adapter verifies its required `cookie-store-state/v1` contract and runtime file integrity before spawning the exact verified canonical executable on Profile data. Missing, stale, malformed or mixed package evidence fails before native Profile access. The manifest contains observed engine product and package-relative SHA-256 entries, without workstation/Profile paths or Cookie values. It is minimum native contract evidence, not fingerprint qualification or a signature against an attacker controlling the installation. An explicit fixture-only packaging skip emits no accepted manifest. No additional browser process is launched per user startup. Owned launch markers preserve Cookie data and suppress restored tabs even when the managed file is invalid; native readiness then reports unavailable. Truly unconfigured Chromium keeps native defaults.

Current Windows data directories use explicit startup/launch maintenance through the composed private-directory provider before private configuration or native execution. The fixed compiled provider rejects reparse points and hardlinks, bounds traversal, and exclusively pins the complete ordinary tree before changing descendant permissions. The root receives a protected current-user/System/Administrators DACL; descendants inherit their private parent's policy so Chromium can subsequently propagate its required sandbox capability access into populated native databases. Business bytes are preserved, and a second inventory check precedes caching. The version2 data-cache binding includes the canonical root, native file identity and policy, is invalidated before repair, and is reusable only with the expected protected root DACL. Prior version bindings require maintenance. New installation staging adds only the two native Chromium read/execute capability principals and creates no mutable data marker. Ordinary reads do not repair ACLs, missing providers fail closed, and busy upgrade data must become quiescent before first maintenance can succeed; a busy or invalid descendant prevents descendant ACL changes. This is not a defense against same-account malicious code, administrators, untrusted ancestors or a compromised host.

Owned Windows execution additionally requires windows-network-sandbox/v1. Browser Carriers register NetworkServiceSandbox as an owned Profile feature override before trial and command-line feature initialization. Native network sandbox selection requires supported host APIs and keeps the sandbox selected independently of ordinary disabling policy and Chromium failed-launch downgrade behavior. A failed owned sandbox launch must remain a failure; retry cannot become an unsandboxed success. Unowned Chromium retains its ordinary native policy. Runtime Adapter artifact preflight and actual capability readiness reject missing enforcement before configured Profile execution. Actual acceptance must bind renderer and Network Service PIDs to native broker policies, Lockdown jobs and the network AppContainer SID; a feature name or manifest string alone does not prove effective isolation. Explicit hostile native feature controls are fixture interventions, distinct from product argument admission, which continues to refuse disabling switches. This does not create a VM or a same-account security boundary.

The Windows native socket broker classifies IPv4-mapped IPv6 destinations by their canonical IPv4 address for existing loopback and interface-prefix rules. It preserves the actual socket destination and Network Service sandbox. This transport dependency is separate from the fingerprint port policy: allowed/off requests require actual endpoint acknowledgements, while excluded ports still require native rejection and no endpoint traffic.

Owned Windows Profiles retain the native MTA speech sequence and require its queued cleanup to execute before ThreadPool shutdown uninitializes COM. The version-scoped0049 carrier uses BLOCK_SHUTDOWN for that owned sequence because discarding the queued release can leave the native speech voice alive during apartment teardown. Ordinary unowned runtime task traits remain unchanged. This does not change voice selection, synthesis, default-device behavior, normal-exit requirements or shutdown deadlines; real speech and lifecycle acceptance remains required.

Native WebSocket handshake throttles retain shared ownership of their existing extension-reporting pipe, independent of the frame-scoped provider. Frame detach, outstanding handshakes and delayed garbage collection must not leave borrowed reporter interfaces dangling. Sharing the pipe preserves native extension telemetry and sandbox behavior; lifetime checks remain enabled and actual detach/worker/normal release regressions are required.

Runtime package integrity validation keeps complete file hashes and per-file metadata invalidation on every selected executable. Runtime Adapter bounds small-asset reads to their observed size up to64KiB and streams larger assets; post-read signatures reject changed files. Parent canonical-path resolutions may be shared within a single inventory pass, while each leaf is independently inspected and symbolic leaves are resolved and checked against the package root. This directory cache does not survive the pass. Bounded file concurrency avoids serial small-stream overhead without omitting generated resources or weakening startup deadlines. Production packaging selects the owned Chrome target GN runtime dependency closure and preserves relative helper/generated resources; optional debug symbols and initial-link intermediates are excluded. Artifact integrity/contract evidence remains separate from final-package fingerprint and formal Desktop qualification.

Do Not Track intent belongs to Fingerprint Core's privacy schema. Browser Bridge translates it into the Network Identity Bridge requirement `privacy.doNotTrack`; Browser Carriers emits only an explicit boolean in the browser's private runtime configuration for enabled/disabled choices. Native mode emits no override. Owned122/149 native parsers accept only a JSON boolean and expose an optional browser-only value. Chromium's existing command-line preference store overlays `enable_do_not_track` for this process, preserving its stored user preference and native renderer/request propagation. The private value is not a manufactured Navigator property or a generic header injection, and workers must retain their native API exposure. Invalid or unconfigured native inputs leave the browser preference unchanged.

Runtime Adapter verifies the explicit native Navigator value in an isolated reader before configured startup navigation; a missing reader or mismatch fails with a bounded Do Not Track readiness reason and follows existing failed-launch cleanup. Deferred Bridge launch and the direct lower adapter path must both keep startup traffic behind this check. Pending readiness belongs to the owned session and is cleared on release. This getter acknowledgement does not independently prove request headers: active first-navigation, fetch and applicable context observations remain mandatory in native acceptance. Routine Diagnose reads only the isolated native property, preserves explicit null, reports native passthrough as partial evidence and never claims endpoint behavior from it. Separate current native build/package, invalid-input, preference-preservation, lifecycle and formal Desktop evidence is required before acceptance.


## Native media display metadata

Fingerprint Core owns `schema.mediaMetadata.deviceLabels` and `voiceNames`. The device map supports audioinput, videoinput and audiooutput labels. The voice list contains at most32 unique native voiceURI/name pairs. Text is nonempty, well-formed and bounded to512 UTF16 units per field and2048 units in total across aliases, without C0 controls, DEL or Unicode noncharacters; active metadata/custom modes require corresponding nonempty aliases. Valid inactive rules may remain stored but cannot execute. A wholly absent historical group is restored with empty aliases without read-time persistence; opaque historical media fields never become executed inputs.

Browser Bridge emits separate `media.deviceLabels` and `media.voiceNames` patch requirements under Capability Bridge. Browser Carriers validates and serializes mode-specific aliases. Owned122/149 native parsing is atomic across active rules: invalid payloads expose an invalid preparation receipt and no partial aliases. Renderer forwarding contains only validated media rules. Device enumeration changes only already revealed nonempty labels and native toJSON uses the same getter. Local physical input Track labels use the same kind map; native IDs, groups, counts, ordering, selection, permissions and settings remain native. Remote, canvas, display and other non-device tracks retain their labels. Native group IDs retain their document-scoped privacy salt lifecycle: they are stable inside a document and may rotate across navigation/restart. Alias configuration does not freeze them; acceptance compares device identity across normal restart, native same-document group stability and selected Track settings against enumeration.

Existing native voice objects expose display aliases for matching original URI values. URI, language, default/local-service flags, ordering and catalog events remain native. The utterance binds the private original native name to the synthesis backend instead of passing the display alias. No virtual voice engine is created. On Windows the bounded `MaskPilot.NativeVoiceOutput` trace event in the existing audio category records the actual SAPI-selected native description and Speak acceptance for custom-name mode; it contains no utterance text, URL or audio. Controlled acceptance retains only this event, and callbacks/trace do not establish acoustic output.

The owned Browser.getMaskPilotCapabilities protocol returns compiled contracts, parser validity and alias counts without enumerating devices or speaking. The package producer probes native support and publishes `media-metadata/v1` alongside the existing Cookie contract. Active aliases require this contract before Profile access and an exact native preparation receipt before configured traffic. Coalesced/cached artifact hashing must check each caller's contracts independently. Counts prove preparation only; actual native getter, selection, capture and synthesis evidence is separate. Old packages may still run default native policies but cannot silently accept active aliases.

Routine Diagnose passively compares existing visible device labels and matching native voice names. Missing, permission-hidden or asynchronously loading sources remain partial; observed mismatches fail. No grant, capture or utterance is issued by Diagnose. Functional Desktop JSON fields preserve native IDs and clearly state mode activation. Current-source native builds, physical/synthetic capture, selected-voice/context/lifecycle tests and formal Desktop acceptance remain required before release closure.

## Bounded native GPU constraints

Browser Bridge owns `graphics.constraints`, carrying validated `graphicsConstraints` intent, and diagnostic-only `graphics.shaderPrecision`. Browser Carriers owns the native wire representation and `gpu-constraints/v2` compiled package requirement for active rules. The runtime capability response must expose GPU parser readiness separately from media counts and preserve compiled support independently from malformed configuration. Runtime Adapter rejects missing contracts before exposing existing Profile data and requires atomic parser readiness before configured navigation or initial Cookie acknowledgement.

Native WebGL ceilings must update cached validation bounds and corresponding parameter queries together, including mip levels, texture/cube allocation and renderbuffer limits. Disabled extensions must affect both supported listing and case-insensitive retrieval. Native WebGPU restrictions must filter the real adapter feature set used by requestDevice, cap supported maximum limits coherently, reject required values exceeding those effective bounds, and retain actual device/backend allocation enforcement. Default and requested device limits cannot exceed the published adapter bounds. Empty rules preserve native behavior. Source adaptation must respect each selected kernel API and keep renderer/worker snapshots consistent.

Diagnostics observes protected worker facts without consuming the user page GPU quota. It compares explicit ceilings as upper bounds, observes disabled capability absence, and reports actual shader precision without claiming numerical emulation or physical GPU equivalence. Positive render/device/buffer and shader behavior, feature use/error paths, malformed parser atomicity, missing package/repair, contexts, isolation, immutable live edits, normal shutdown/restart and formal editing remain independent required acceptance paths. Future changes to native limits, feature/extension initialization, requestDevice, precision or configuration propagation reopen the affected matrix.

A standard optional WebGPU feature restriction also closes native alias/dependent entry paths. The timestamp ban includes Chromium experimental inside-pass timestamps.149 sliced3D compression features depend on their BC/ASTC base, and native texture-format tiers implicitly enable RG11B10 renderability, so those dependent entries are hidden when their base is banned. These are native execution relationships, not additional Core controls. Diagnostics evaluates the same dependency closure. GPU contract version2 requires this closure and bounded allocation semantics; earlier unqualified version1 development packages cannot satisfy active constraints.

Native browser and package-probe children receive an explicit Runtime Adapter environment projection of required OS, user, temporary-directory and display/session metadata. Windows key aliases are canonicalized and conflicting values fail before spawn. Manager service variables, arbitrary application secrets, loader overrides and TLS key logging are omitted. This reduces inherited authority; it does not isolate another process running as the same OS account or establish VM isolation. Native backend, network, media and formal Desktop qualification must use this environment.
