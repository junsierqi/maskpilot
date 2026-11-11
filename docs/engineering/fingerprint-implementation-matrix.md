# Fingerprint Implementation Matrix

This file is the long-lived scheme record for fingerprint capabilities.

It records what each fingerprint capability is, who owns it, how it maps into Browser Bridge planning, which carrier mechanisms may execute it, what diagnostics prove it, and when work should reopen.

It is not the task ledger. Task status, iterations, validation runs, risk updates, and related commits belong in `roadmap-and-backlog.md`.

## Ownership Rules

- Fingerprint Core owns stable fingerprint data, schema, defaults, validation, migrations, and coherence rules.
- Browser Bridge translates profile-owned fingerprint configuration into browser execution through mapping, orchestration, carrier selection, and an ExecutionPlan output.
- Browser Carriers execute patch, hook, inject, CDP, args, and proxy mechanisms.
- Runtime Adapter integrates the plan with a concrete browser runtime.
- Diagnostics Center proves expected versus observed browser behavior.
- Desktop UI and Automation API expose controlled projections only after schema, bridge, carrier, and diagnostics ownership are clear.

Carrier mechanisms must not become product-level data models. A fingerprint field is justified by product data and diagnostics, not by the existence of an easy hook or patch.

## Minimum Schema Baseline

Fingerprint Core starts with schema version `1`.

The minimum product schema groups are:

- `browser`: browser family, major version, user agent, and Client Hints platform expectation.

Schema version `1` also accepts optional `browser.clientHintsPlatformVersion`, `browser.clientHintsArchitecture`, `browser.clientHintsBitness`, `browser.clientHintsMobile`, and `browser.clientHintsBrands`. Fingerprint Core validates these values and owns their compatible defaults through `resolveClientHints`: unspecified platform version stays empty, architecture and bitness use the desktop hardware/UA expectations, mobile defaults to false, and an absent or empty brand list uses the configured Chromium major version. Explicit empty architecture/bitness values remain explicit. Invalid versions, unsupported architecture/bitness values, nonboolean mobile values, and malformed brand records are rejected. Older records require no storage rewrite; Browser Bridge resolves their optional values when creating a plan. These fields do not claim mobile-device emulation.

The native identity scheme distinguishes absent wire fields from explicit empty strings for platform version, architecture and bitness. Core-resolved empty values must not fall back to host metadata. `hardware.platform` independently specifies `navigator.platform`; it is not the Client Hints platform label. Browser Carriers transports that existing Bridge requirement through native hardware configuration and renderer snapshots. Renderer configuration remains ASCII JSON across native child switches: non-ASCII UTF16 code units are JSON-escaped after UTF8 serialization, including surrogate pairs, and configured Navigator/WebGL strings are decoded as UTF8 at their native getters. Unicode values must roundtrip without disabling unrelated renderer overrides. Native inputs without the new platform field preserve the existing fallback; these compatibility controls require actual browser acceptance after build/package. Core additionally rejects unsupported browser families and invalid IANA timezone identifiers before persistence, preserving valid explicit timezone aliases without rewriting them.

Named IANA timezone validation excludes numeric offset identifiers accepted by newer host Intl versions; named fixed-offset zones such as `Etc/GMT+5` remain supported. Host validation does not establish an older target's timezone database support. Before a Profile reaches configured navigation, native completion independently verifies explicit-zone support and actual default-zone application; unsupported targets fail with a specific reason while preserving the saved IANA value. Native timezone database versions and civil-time rules remain properties of the selected kernel, not a claim of current global timezone-data maintenance.

Core resolves valid timezone aliases to the canonical execution/observation value consumed by Browser Bridge; saved user input remains unchanged. The `identity.browserMajor` diagnostic-only requirement compares the configured major with a single valid Chrome/Chromium version token from the existing native isolated UA observation. It reports mismatches and explicitly unverified unknown or ambiguous UA strings. It neither rewrites explicit user agents nor identifies the underlying engine build. Catalog generation continues to own coherent new defaults.
- `locale`: locale, language list, and timezone.
- `location`: native provider mode or fixed WGS84 coordinates with horizontal accuracy; permission remains separate.
- `display`: screen width, screen height, and device scale factor.
- `hardware`: hardware concurrency, device memory, and platform string.
- `graphics`: WebGL vendor, WebGL renderer, canvas/audio noise policy, WebGPU policy, and optional canvas noise seed.
- `graphicsConstraints`: maximum-limit ceilings and disabled optional extensions/features; empty rules preserve native capabilities. Shader precision remains a read-only backend observation.
- `fontText`: expected font families and ClientRects policy.
- `media`: plugin, PDF viewer, media device, speech voice, and high-signal API policy.
- `mediaMetadata`: display-only device-kind labels and original-native-URI voice-name aliases; native IDs/groups/selection and synthesis engines are preserved.
- `network`: WebRTC policy, local port guard policy, and port allowlist.
- `privacy`: Do Not Track intent, independent from network resource or proxy configuration.
- `capabilities`: permission expectations owned by the fingerprint profile.

These groups are product-level fingerprint data. They must not contain Browser Carrier mechanism names, Browser Bridge execution output, runtime process state, diagnostics evidence, profile lifecycle state, Browser Storage data, or proxy account configuration.

Core validates raw metadata and known schema fields without string coercion. Creation defaults apply only to omitted fields. Unsupported schema roots reject instead of disappearing during merge; optional Canvas seed and optional templateId metadata accept strings (including explicit empty strings), and positive integer fields must be safe JavaScript integers. ID/name remain nonempty. Valid explicit empty Client Hints values and supported media normalization remain compatible.

Existing opaque members inside schema groups and brand/permission records remain preserved as non-executable data. Core's field inventory derives required fields from defaults and requires an exhaustive declaration of optional fields. It classifies opaque paths; Automation API composition adds schemaMetadataFields to management projections only when needed, and Desktop editors explain that those paths do not configure browser behavior. These notices are not persisted fingerprint data. Browser Bridge consumes only its declared canonical inputs. Adding a field requires owner validation, inventory, mapping and acceptance; an existing opaque member cannot implicitly become an executed capability.

The Local API entry point forwards raw Fingerprint input to composition. Composition validates object envelopes and supported mutable metadata, preserves explicit null for rejection, and delegates value/schema rules to Core. Typed invalid input and known record conflicts remain400; other Fingerprint data failures return safe503 unavailable rather than raw filesystem errors or a false validation rejection. A failed write acknowledgement does not establish whether data committed; Desktop retains uncertain drafts until refreshed/reconciled.

Fingerprint Core owns record encoding/restoration. Supported version1, raw identity/metadata and timestamps are checked without coercion or an assumed version; repository decoding also binds data identity to its persistence envelope. Unsupported headers remain unchanged/unavailable with safe correlated fields. Supported invalid schema values retain their existing inspection/explicit-repair path, and the full schema is validated before product use or persistence. Management notices are not encoded as product data. Local API replay distinguishes omitted bodies from explicit null, preserving strict input semantics before a cached result can be returned.

New fields must follow the record format below and define schema key, type, default behavior, validation, migration strategy, coherence rules, diagnostics expectations, Bridge group, runtime impact, acceptance rule, and reopen condition.

Fingerprint Core owns `schema.location`: `mode` is `native` (default) or `override`; fixed mode requires finite WGS84 `latitude` in [-90,90], `longitude` in [-180,180] and nonnegative finite horizontal `accuracy` in metres. Native mode omits coordinates. Missing location groups in supported historical records restore as native without background writes; malformed explicitly present groups stay invalid. Explicit native-mode updates clear prior coordinates unless coordinates are explicitly supplied, in which case normal validation rejects them. Omitted/empty sparse patches preserve current intent. Create-time `schemaPatch` applies the same owner merge/reset to a copied schema before a single record insertion; Desktop UI keeps source and edits separate. New location data is a fresh root group, not promoted opaque metadata. Configuration does not grant permission, derive coordinates from Proxy/locale, or establish physical location, timezone/geography coherence, motion or actual Android hardware.

Locale/Time Bridge emits `locale.geolocation`; Browser Carriers emits browser-only fixed-provider configuration and preserves native permission/IDL/result behavior. The native implementation and private-context safety contract belong in `chromium-bridge-architecture.md`. Native snapshot comparisons require the owned isolated-reader provenance for basic identity/locale/hardware fields as well as extended observations; ordinary-page or missing-world snapshots remain unverified. Routine Diagnose requires a positively observed native fixed-provider gate and an acknowledged explicit permission grant retained for the current native session/origin before requesting a W3C position. User/default/prompt permissions alone do not authorize this diagnostic request. Native-provider mode never triggers physical location reads; skipped/unknown gates and absent grants remain explicit scoped evidence. Actual callbacks, permission errors, watch lifetime, contexts and restart require real owned-runtime acceptance; prepared configuration or the safety gate alone cannot establish coordinate observation.

Selected-kernel acceptance is version-specific. The149 carrier adaptation uses native RGBA unorm8, float16 and float32 Canvas storage and the current image encoder path;122 storage enums must not be treated as149 formats. Expected noise, unmodified source pixels, channel preservation and encoding/worker consistency require actual observations for each exposed format. Full UA and full-version Client Hints must be observed together with brands, platform fields and context/header behavior; low-entropy agreement alone cannot establish that coverage. No prior kernel result promotes149 capabilities automatically. When native document policy omits high-entropy metadata, Diagnostics retains the observed low-entropy subset and marks the combined metadata unverified. Missing fields are not replaced with empty strings; complete observed mismatches still fail.

## Capability Matrix

| Capability | Owner | Observable Category | Bridge Group | Carrier Strategy | Diagnostics / Acceptance | Gap / Reopen Condition |
| --- | --- | --- | --- | --- | --- | --- |
| User agent and browser version | Fingerprint Core | navigator / headers | Identity Bridge | Patch, hook, CDP headers, args where required | JS UA, UA-CH, request headers, version coherence | Reopen when Chromium version changes UA-CH behavior |
| Client Hints | Fingerprint Core | navigator / headers | Identity Bridge | Patch, hook, CDP headers | `navigator.userAgentData`, low/high entropy hints, request headers | Reopen when new hints ship or permission behavior changes |
| Accept-Language and navigator languages | Fingerprint Core | locale/time | Locale/Time Bridge | Patch, hook, CDP headers, args when available | JS languages, request header, Intl locale consistency | Reopen when browser locale paths diverge |
| Timezone | Fingerprint Core | locale/time | Locale/Time Bridge | Native Chromium patch through plan-derived runtime configuration | Intl timezone, Date offset, diagnostics timestamp sample | Reopen when native timezone or cross-context observations diverge |
| Geolocation | Fingerprint Core | location | Locale/Time Bridge | Native fixed-provider context and existing native permission control | Actual W3C positions, errors, permission, watch, context and lifecycle evidence; passive safety gate | Reopen when native provider, permission lifetime or reader safety changes |
| Screen, viewport, DPR | Fingerprint Core / Runtime Settings | screen/display | Config Bridge | Native screen patch and paired native launch args | logical `screen`, device media queries, orientation, viewport, DPR and native resize | Reopen when window manager or headless behavior changes |
| Hardware concurrency and device memory | Fingerprint Core | hardware | Capability Bridge | Hook, patch where stable | JS values and coherence with profile template | Reopen when native value leaks through workers |
| Platform and OS fields | Fingerprint Core | navigator | Identity Bridge | Patch, hook | `platform`, UA OS, CH platform, Intl and fonts coherence | Reopen for mobile emulation claims |
| WebGL vendor, renderer, parameters | Fingerprint Core | graphics | Graphics Bridge | Native Chromium parameter patch through plan-derived configuration | Unmasked GPU vendor/renderer, native masked strings, extension/error semantics, context loss, parameters and cross-context observations | Reopen when new WebGL paths bypass the native parameter contract |
| WebGPU adapter policy | Fingerprint Core | graphics | Graphics Bridge | Native requestAdapter patch for disabled, diagnostic-only for report-only | Native API and Promise shape, adapter/device availability, usable backend, options and context observations | Reopen when requestAdapter, backend availability or context exposure changes |
| Bounded GPU constraints and native precision | Fingerprint Core | graphicsConstraints / graphics | Graphics Bridge | Native ceilings and optional capability gating; diagnostic-only native precision | Native queries plus texture/renderbuffer/device-request/allocation effects, unchanged shader precision, contexts and lifecycle | Reopen when limit validation, feature/extension gating, precision or selected kernel scope changes |
| Canvas readback | Fingerprint Core | canvas/audio/layout | Graphics Bridge | Patch and hook | Canvas samples, readback hash, text rendering sample | Reopen when encoding path bypasses readback |
| Audio fingerprint | Fingerprint Core | canvas/audio/layout | Graphics Bridge | Patch | OfflineAudioContext sample hash and stability | Reopen when output diverges across runs |
| Fonts | Fingerprint Core | font/text | Font/Text Bridge | Patch, hook, profile font set | font availability probes, text metrics, fallback behavior | Reopen when OS font fallback leaks |
| Text and ClientRects metrics | Fingerprint Core | font/text / layout | Font/Text Bridge | Native public geometry patch for stable-noise; native/diagnostic-only passthrough | Element/Range bounds/lists, resource stability, native layout/contracts, scroll/transform/empty geometry, zoom/DPR coherence and broader text metrics | Reopen when public binding, coordinate precision or resource propagation changes |
| Plugins, MIME types, PDF viewer | Fingerprint Core | media/capability | Capability Bridge | Hook, patch | `navigator.plugins`, MIME types, PDF viewer presence | Reopen when Chromium plugin model changes |
| Media devices | Fingerprint Core / Runtime Settings | media/capability | Capability Bridge | Native display alias and empty-catalog patches, permission control | device enumeration, native selection/track coherence, permissions and bounded real capture | Reopen when native device selection, metadata, permissions or capture behavior changes |
| Speech synthesis | Fingerprint Core | media/capability | Capability Bridge | Native patch for empty/custom display aliases, native passthrough for real | native voice list shape, catalog events, object compatibility and locale coherence limits | Reopen when native catalog/bindings/events or policy propagation changes |
| Permissions | Runtime Settings / Fingerprint Core | capability | Capability Bridge | Native CDP overrides for configured states; default/native passthrough | native permission queries/authorization, origin/lifetime/state and browser prompt behavior | Reopen when permission state diverges from runtime settings |
| WebRTC IP policy | Fingerprint Core / Proxy Core / Runtime Settings | network | Network Identity Bridge | Native patch for block, native Chrome routing preference for relay-only proxy requirement, diagnostics for default | ICE candidates, controlled relay payload, local IP exposure, public exit still unverified | Reopen with public endpoint-backed leak evidence |
| Local port protection | Fingerprint Core | network | Network Identity Bridge | Native patch for canonical localhost HTTP(S)/WebSocket requests, native passthrough when off | Actual endpoint arrivals and payloads, native errors, numeric allowlist, redirects and available context/lifecycle evidence; arbitrary-hostname DNS rebinding and other protocols remain unverified | Reopen when native localhost classification, request delegate, utility binding or endpoint evidence changes |
| Do Not Track | Fingerprint Core | privacy / navigator / headers | Network Identity Bridge | Native browser preference overlay; native passthrough by default | Isolated native getter, independent first-request/context headers, preserved user preference, policy transitions, unavailable readers and normal lifecycle | Reopen when native preference precedence, renderer/worker request propagation or selected-kernel behavior changes |
| Proxy consistency | Proxy Core | network | Network Identity Bridge | Explicit direct args requirement maps to native no-proxy-server; endpoint proxy requirement maps native route/authentication through protected non-fingerprint launch input; routine endpoint checks remain diagnostic-only | Actual native DIRECT or proxy chain and endpoint traffic, exit IP and authentication separately from checker results, DNS/TLS/QUIC facts where available; empty endpoint alone cannot prove bypass and a dead configured proxy must not fall back | Reopen when network-layer evidence conflicts |
| Service worker navigator inheritance | Fingerprint Core / Runtime Adapter | worker | Context Propagation Bridge | Patch, inject, hook | worker navigator sample equals page expectations | Reopen when worker context misses a capability |
| Dedicated/shared worker propagation | Fingerprint Core / Runtime Adapter | worker | Context Propagation Bridge | Inject and hook wrappers | worker samples for navigator, screen, locale, graphics where available | Reopen when new worker creation paths appear |
| Automation indicators | Runtime Adapter / Diagnostics Center | automation | Capability Bridge | Args, inject, hook, diagnostics | webdriver, automation side-channel checks, warning status | Reopen when diagnostics detect new automation leakage |
| High-signal APIs | Fingerprint Core / Diagnostics Center | capability | Capability Bridge | Hook, policy, diagnostic-only | API presence, allowed/blocked policy, evidence status | Reopen when an API becomes controllable with evidence |

The existing `fontText.clientRects` stable-noise scheme uses independent resource-stable positive axis factors within 0.00015% of one. A separate private native seed namespace is derived from the Fingerprint resource by Browser Bridge/Browser Carriers; no seed setting is added to Fingerprint Core. Native public Element/Range bounds and lists transform fresh DOMRect output after existing geometry calculation. Native/diagnostic-only preserve the baseline; internal layout/hit testing, explicit DOMRect construction and SVG local geometry stay native. Bounded native build/context/contract/state acceptance passes, including early same/cross frames, popups, scroll/CSS zoom/fractional DPR, resource isolation, normal restart and sixteen direct parser inputs. This does not move the broader font/text surface beyond unverified. Additional bounded installed-font observations cover four actual Windows font controls, case matching, native local FontFace restriction, repeated Canvas/CSS/Range/SVG Latin advance, explicit fallback, immutable launch snapshots, invalid-update rollback and normal API restart with retained browser state. These observations do not establish other scripts/fonts/platforms, arbitrary font aliases, complete webfont behavior, physical font identity or formal Desktop interactions. The native integration and reopen contract are described in `chromium-bridge-architecture.md`.

Nonempty `capabilities.permissions` selects native CDP permission commands. Explicit origin records retain requesting-origin intent across owned kernels. An optional derived native scope marker preserves that intent on149 without changing its unconfigured native override key or the Core schema. Query/state evidence must distinguish configured requesting-origin isolation from each kernel's ordinary native permission scope. Default retains native user choices; granted/denied/prompt use exact native settings with final exact permission/origin precedence. Commands apply before configured startup execution and use a session-retained owned browser connection; descriptor/origin rejection, partial application, startup failure and unexpected connection loss require fail-closed cleanup. Native preferences are not rewritten. Query/controlled authorization and prompt/physical-media acceptance stay separate; broader permission coverage remains unverified until independent observations exist. Detailed startup/lifetime integration belongs in `chromium-bridge-architecture.md`.

## Bounded GPU constraints

Fingerprint Core owns `schema.graphicsConstraints` with four fields: `webglLimits`, `webglDisabledExtensions`, `webgpuLimits`, and `webgpuDisabledFeatures`. Each supplied map/list replaces that field; omission preserves it. A wholly absent supported historical group restores all-empty native defaults without read-time writes. Explicit invalid groups remain inspectable for repair. Opaque members previously stored under `graphics` never become execution intent.

WebGL ceilings support `MAX_TEXTURE_SIZE`, `MAX_CUBE_MAP_TEXTURE_SIZE` and `MAX_RENDERBUFFER_SIZE`, each a power of two from2048 through32768. Extension names are bounded browser extension tokens, with case-insensitive duplicate detection and native gating. WebGPU ceilings support `maxTextureDimension1D/2D` (8192..32768), `maxTextureDimension3D` (2048..32768), `maxTextureArrayLayers` (256..65536), `maxUniformBufferBindingSize` (65536..1073741824), `maxStorageBufferBindingSize` (134217728..1099511627776), and `maxBufferSize` (268435456..1099511627776). WebGPU ceilings are safe integers and configured binding sizes cannot exceed a configured buffer ceiling. Native effective values take the smaller backend value and requested ceiling; dependent binding limits additionally cannot exceed the effective buffer limit. These values never grant unsupported hardware functionality.

Disabled WebGPU features are the audited optional common names `depth-clip-control`, `depth32float-stencil8`, `texture-compression-bc`, `texture-compression-etc2`, `texture-compression-astc`, `timestamp-query`, `indirect-first-instance`, `shader-f16`, `rg11b10ufloat-renderable`, `bgra8unorm-storage`, and `float32-filterable`. Core/default feature markers and private experimental names are not editable controls. Each disabled list has at most64 distinct names; names are bounded to128 characters. An unavailable named backend capability is an absence fact, not evidence of successful positive restriction.

Shader Precision preserves native `getShaderPrecisionFormat` and actual shader arithmetic. Diagnostics must label its observed shader/type ranges and precision as backend facts rather than configured simulation. Browser Bridge emits only validated canonical constraints. Browser Carriers implement native query, allocation and optional capability gating together; Runtime Adapter requires native readiness before startup. Native behavior and reopening conditions belong in the Chromium Bridge design record. Core data and prepared receipts do not establish implemented GPU restrictions: actual allocation, extension use, device-request/errors, native precision and context/lifecycle evidence are required on each owned kernel, with separate formal Desktop controls.

## Device Profile Catalog

Fingerprint Core owns the device profile catalog used to generate coherent defaults.

Current available catalog entries:

- `desktop_windows_chrome_us`
- `desktop_macos_chrome_us`
- `desktop_linux_chrome_us`

Future gated catalog entries:

- `future_android_chrome`
- `future_ios_webkit`

Catalog generation rules:

- Generation must be stable for the same profile ID, catalog entry ID, and optional salt.
- Explicit overrides may replace generated defaults.
- Generated defaults must keep OS, browser major version, Client Hints platform, locale, timezone, display, hardware, graphics, media, and diagnostics expectations coherent.
- Mobile families must stay future-gated until runtime behavior, viewport, DPR, touch, sensors, media behavior, and diagnostics evidence are designed and validated.
- A catalog entry is not complete unless Browser Bridge mapping, Browser Carriers execution or diagnostic-only handling, Runtime Adapter impact, and Diagnostics Center evidence are defined.

## Current Surface Closure Registry

Fingerprint Core exposes a surface closure registry for the current desktop scope. This registry is product metadata for closure tracking. It is not the fingerprint schema and it does not execute Browser Carrier behavior.

| Surface ID | Surface | Schema / Reason | Bridge Group | Carrier Strategy | Acceptance State | Reopen Condition |
| --- | --- | --- | --- | --- | --- | --- |
| `identity.ua-client-hints` | User agent, Client Hints, browser version, platform | `schema.browser`, `schema.hardware.platform` | Identity Bridge | patch, hook, CDP, args | passed | Bounded122/149 desktop evidence covers full-version parsing, Unicode renderer transport, headers, applicable native contexts, Diagnose and default Desktop workflows independently per kernel. Missing high-entropy metadata remains explicitly unverified; desktop observations do not establish mobile or untested-context closure. |
| `locale.time` | Locale, languages, timezone and fixed location | `schema.locale`, `schema.location` | Locale/Time Bridge | patch, hook, CDP, args | passed | Bounded122/149 desktop evidence independently covers timezone initialization/base restoration, configured permissions, fixed location and renderer transport. Physical provider, mobile and untested-context behavior require their own actual observations; these desktop results do not establish global closure. |
| `display.hardware` | Screen, viewport, DPR, CPU, memory | `schema.display`, `schema.hardware` | Config Bridge | patch, hook, CDP, args | unverified | Native logical screen, device media queries and DPR have bounded page/frame/popup evidence in headless and headful modes. Windows headful runtime integration keeps covered windows rendering by default while preserving explicit native feature choices. Full display acceptance still requires physical monitor/window manager and formal Desktop actions beyond API native viewport observations and existing CPU/memory evidence. |
| `graphics.rendering` | WebGL, WebGPU, canvas, audio | `schema.graphics, schema.graphicsConstraints` | Graphics Bridge | patch, hook, diagnostic-only | unverified | Version-scoped native WebGL, Canvas, generated audio buffer/analyser and bounded WebGPU adapter/optional-feature/maximum-limit observations are recorded. General GPU/rendering identity coherence remains unverified; controlled software backends do not establish physical GPU identity. |
| `font-text.metrics` | Fonts, fallback, text metrics, ClientRects | `schema.fontText` | Font/Text Bridge | patch, hook, diagnostic-only | unverified | Broader font, script, platform, fallback and text-metric coherence remains unverified beyond bounded native geometry and installed Latin-font observations. |
| `media.capabilities` | Plugins, PDF viewer, media devices, speech, permissions, high-signal APIs | `schema.media` | Capability Bridge | patch, hook, CDP, diagnostic-only | unverified | Bounded native speech catalog, plugin/MIME/PDF and empty device enumeration observations are recorded. Basic nonempty native PDF RGB graphics additionally pass actual API navigation/capture with independently checked pixels. Bounded native geolocation/notification query, controlled geolocation authorization, origin/Profile isolation, startup/default/lifetime and rollback/state evidence also pass. Controlled camera/microphone permissions additionally govern actual native requests and decoded video frames under a synthetic single-camera backend in page and same/cross-origin frames. Controlled synthetic input also delivers finite nonzero PCM through native AudioWorklet, with track silence/restoration, live permission snapshots, normal API Stop and recapture evidence. Bluetooth, HID, Serial and USB have bounded native navigator/constructor and isolated-reader evidence on the configured desktop runtime. A separate explicitly opt-in owned-native physical-input baseline now observes real video frames and finite PCM blocks, coherent native device IDs/groups/labels, separate/joint capture, explicit track stop, active Profile Stop, sidecar restart/recapture and independent/persisted denial. This baseline uses controlled site clicks through the Local API and does not establish formal Desktop prompt/capture workflows. Prompt clicks, physical location and remaining permission descriptors are not established. Current122/149 bounded device/voice display aliases preserve native selection and synthesis identity, with actual selected Windows playback, physical video/nonzero microphone PCM and trusted muted single/queue events through normal state/restart. Functional Desktop alias configuration and protected diagnostics are observed. Acoustic fidelity, native permission prompts, general physical capture/sharing, broader PDF text/forms/printing and formal capture/PDF workflows, other optional devices/platforms and general capability coherence require separate acceptance. |
| `network.identity` | WebRTC, proxy consistency, HTTP/TLS/DNS evidence | Endpoint-backed evidence is required before enforcement | Network Identity Bridge | args, proxy, hook, diagnostic-only | unverified | Requires endpoint-backed WebRTC, proxy exit, DNS, TLS, QUIC, and HTTP evidence before network identity can pass. |
| `context.propagation` | Iframe, worker, shared worker, service worker, worklet propagation | Context-specific evidence is required | Context Propagation Bridge | patch, inject, hook, diagnostic-only | unverified | Navigator, locale/time and hardware evidence covers applicable contexts, including exposed AudioWorklet time fields. WebGL and Canvas observations cover page, iframe, dedicated/shared workers and applicable service-worker APIs; context-specific display and capability expectations remain unverified. AudioWorklet navigator is not applicable. |
| `automation.indicators` | Automation indicators and controlled browser actions | Product-runtime automation evidence is required | Capability Bridge | args, inject, hook, diagnostic-only | unverified | Current-page native webdriver and conditionally readable command-line flag names are observed without new fingerprint expectations. Broader automation side-channel and controlled-browser evidence still requires acceptance. |

Context observations follow each global scope's actual API exposure. The [Web Audio specification](https://www.w3.org/TR/2021/REC-webaudio-20210617/#AudioWorkletGlobalScope) defines AudioWorkletGlobalScope without navigator; its absence is not applicable navigator evidence, not a missing fingerprint implementation. Isolated context probes still collect exposed Intl timezone, Date offsets, sample rate and native timing independently, report per-field unavailable reads, and reject observable mismatches. No navigator is manufactured. Applicable navigator/time/hardware samples and AudioWorklet time observations do not establish worker-context graphics coverage. These active isolated probes do not change the read-only live Profile page-snapshot contract.

`graphics.webglVendor` and `graphics.webglRenderer` describe the GPU driver strings exposed by [WEBGL_debug_renderer_info](https://registry.khronos.org/webgl/extensions/WEBGL_debug_renderer_info/), not the masked browser implementation strings. Browser Bridge retains those product values in graphics requirements; Browser Carriers maps them to native `UNMASKED_VENDOR_WEBGL` and `UNMASKED_RENDERER_WEBGL` parameters. Stored schema version 1 and existing values remain unchanged. Native `VENDOR`/`RENDERER`, disabled-extension errors, invalid enums and context-loss behavior remain browser-owned semantics. Controlled page/frame/worker probes collect raw values before comparison and never substitute configured values for unavailable APIs.

### Surface Intent Migration

Schema version `1` keeps the original baseline groups and adds optional surface intent with defaults during merge:

- `graphics.canvasNoise`: defaults to `stable`.
- `graphics.audioNoise`: defaults to `off`. Explicit `stable` maps the persisted Fingerprint resource ID through Browser Bridge to a deterministic native seed, applies once to generated offline buffers and consistently to analyser time/FFT copies, and preserves native buffer mutation and byte conversion. It adds no Core schema field. This bounded policy does not establish hardware coherence or detection resistance.
- `graphics.webgpu`: defaults to `disabled`.
- `fontText.expectedFamilies`: defaults from the selected device profile catalog entry.
- `fontText.clientRects`: defaults to `native`.
- `media.plugins`, `media.pdfViewer`, `media.mediaDevices`, `media.speechVoices`, and `media.highSignalApis`: default to conservative real-mode desktop behavior unless a profile overrides them.

- `network.webRtc`: defaults to `default`.
- `network.portGuard`: defaults to `off`.
- `network.portAllowlist`: defaults to an empty list.
- `capabilities.permissions`: defaults to an empty list.

### Optional Device API Visibility

Fingerprint Core's `HIGH_SIGNAL_API_IDS` defines the bounded desktop catalog for `media.highSignalApis`: Bluetooth (`navigator.bluetooth`), HID (`navigator.hid`), Serial (`navigator.serial`) and USB (`navigator.usb`). The existing enum controls this catalog only. It does not change battery/network information, GPU, WebRTC, media devices, permissions, speech, PDF or mobile/NFC behavior, which retain their existing owners and native defaults.

`real` is the unchanged default and preserves native platform, secure-context, feature and permission behavior. `diagnostic-only` also preserves native behavior and records availability without forcing interfaces to exist. `hidden` requests native removal of this catalog's navigator and constructor exposure in the contexts where the native browser supports it. Native absence in other contexts is preserved; it is not a positive enforcement control or permission grant.

Browser Bridge selects the native patch carrier only for `hidden`. Browser Carriers projects that exact value as the optional private `fingerprint.media.highSignalApis` field and owns the version-specific native feature mapping. The native policy must apply after normal runtime feature/argument initialization and before page or worker contexts; it must cover related worker and Bluetooth subfeatures without script getters, replacement objects or changes to unrelated capabilities. Missing, malformed or non-hidden native input preserves defaults. A catalog expansion requires corresponding Core, Bridge, carrier and diagnostic acceptance changes.

Runtime Adapter supplies isolated-reader current-page boolean facts without device requests. Diagnostics Center uses the Core catalog to compare `hidden` with actual absence. Real/diagnostic-only observations remain factual and partial, without an invented availability expectation. Missing reader data, wrong Profile/world or malformed values remain unverified. Current-page evidence does not establish worker, physical-device, chooser or detection-resistance acceptance; native product-path controls establish those scopes independently.

Fingerprint Core resolves existing boolean media inputs through one shared mapping:

| Boolean input | Canonical policy | False | True |
| --- | --- | --- | --- |
| `pluginsEnabled` | `plugins` | `hidden` | `real` |
| `pdfViewerEnabled` | `pdfViewer` | `hidden` | `real` |
| `mediaDevicesEnabled` | `mediaDevices` | `empty` | `real` |

An explicit policy property in the same input always wins, including invalid explicit values which must reject rather than fall back. Other partial edits retain current policies. Provided boolean values must have boolean type; strings, numbers, null, arrays and objects are invalid. Booleans are compatibility inputs, not separate carrier policies or observations. Explicit conflicting enums are not guessed or mirrored away. Real remains native passthrough, not forced capability installation or enabling.

Stored records with missing policy properties are restored by Core from their valid booleans; if both fields of a mapping are absent, the existing real default applies. Explicit stored policies remain authoritative. Restoration preserves other fields, IDs, state and timestamps, leaves malformed values invalid and never rewrites the dataset during read/list/launch. A normal valid owner update may persist restored canonical fields. The shared repository adapter delegates to Core for file and memory backends. Execution resolution calls Core validation before Bridge planning; invalid stored values cannot silently reach native execution, and ordinary valid owner updates can correct them without API-owned or generic persistence rules. The existing Bridge PDF capability coupling remains unchanged: either hidden request hides plugin/MIME/PDF availability together through its native mechanism.

Media migration evidence distinguishes fixture-only preparation of a stopped task-owned dataset from actual API reads, planned expectations and owned-native launches. Positive native synthetic device inventory tests policy behavior, not physical media capture or a formal Desktop edit workflow.

## Record Format For New Capabilities

New capability records must include:

- Capability name.
- Owning module.
- Observable category.
- Schema key or explicit reason for diagnostic-only status.
- Coherence rules.
- Browser Bridge group.
- Carrier strategy.
- Runtime Adapter impact.
- Diagnostics evidence.
- Acceptance rule.
- Gap or reopen condition.

## Configuration Presentation Boundary

Desktop Fingerprint editing projects the saved Core schema into supported controls and submits only explicit changes. Untouched create fields are omitted for Core defaults; updates retain unrelated schema through the owner merge; copies carry the actual saved schema and template association plus explicit changes. JSON, numeric and boolean representation errors remain local draft errors, while owning validation projects a safe field path through API composition. Local parsing does not define fingerprint defaults or coherence rules. Profile wizard controls bind the selected resource and display its saved configuration read-only.

Optional select fields distinguish an unset saved value from an explicit empty string. The disabled unset presentation state is never submitted as fingerprint data; choosing an actual empty architecture or bitness remains an explicit Core change. Captured initial drafts retain absent select state even when native FormData omits the disabled option.

A visible placeholder or an enum alone is not an implementation. Detailed GPU controls execute only the declared bounded native constraints; shader precision remains a read-only backend observation. Do Not Track and display-only media aliases have explicit owner/Bridge/carrier/diagnostic schemes, whose release acceptance still requires current native and formal workflow evidence. Fixed-coordinate location has its own Core/Bridge/native/diagnostic contract and bounded native/default Desktop evidence; it does not establish physical location, motion or Android behavior. Presentation must identify that state instead of ignoring editable values or claiming native application. Android simulation also remains gated by its explicit schema, native behavior and actual acceptance; the Client Hints mobile flag alone does not establish it.

Do Not Track uses the fresh Core-owned `schema.privacy.doNotTrack` enum `native`, `enabled` or `disabled`, defaulting to `native`. An absent privacy group in a supported stored record restores that default without a read-time write; malformed explicitly present values remain inspectable and invalid until an explicit repair. Creation, sparse edits and copies use the same Core validation/merge. Existing opaque `network.doNotTrack` or browser members stay non-executable metadata. The intent does not promise that a remote site honors tracking preferences.

Browser Bridge emits `privacy.doNotTrack` in Network Identity Bridge: native mode is diagnostic-only with no expected override, enabled expects the native string `1`, and disabled expects native null. Browser Carriers maps explicit choices to a boolean private native configuration; neither native passthrough nor invalid plans may silently become enabled or disabled. The native preference integration is defined in the Bridge design. Runtime Adapter acknowledges the isolated native value before configured startup, including its direct adapter path. Diagnostics compares the current isolated page value for explicit intent, reports native mode as partial facts, and keeps unavailable readers unverified. It never sends a request to infer headers. Actual first-request/header coherence, eligible frame/popup/worker behavior, independent Profiles, browser preference preservation, rejected writes, immutable live edits, normal Stop/restart and Desktop editing require independent selected-kernel acceptance. Implementation under development is not qualified by the earlier package's tests; task state and evidence remain in MP-078.

## Diagnostics Evidence Baseline

Full-version coherence has its own diagnostic-only `identity.clientHintsFullVersions` requirement. Fingerprint Core derives a full version only from one valid four-part Chrome/Chromium UA token; ambiguous or unknown declarations remain unverified without an engine-version fallback. Known Chromium and Google Chrome brand full versions must agree with that declared version. Other configured brand versions retain their explicit values or native major-to-full expansion. Browser Carriers preserves the configured brands, so an inconsistent known brand produces observed failure rather than silent repair. Runtime Adapter reads native `uaFullVersion` and `fullVersionList` independently in the isolated reader. Diagnostics compares their complete observed subset, marks policy-denied/missing/malformed evidence unverified, and preserves prior persisted reports across configuration changes. A saved same-major full-version edit requires normal Stop/relaunch to affect the immutable running configuration. New version-scoped native parsing and diagnostic behavior require actual kernel and formal Desktop acceptance before closure.

The full Client Hints metadata is mapped into `identity.clientHintsMetadata`, and primary locale into `locale.primary`. Browser Carriers translates these and the other supported requirements into native Chromium JSON from the ExecutionPlan only. Runtime Adapter owns writing that JSON before launching MaskPilot Chromium. Runtime headers and `navigator.userAgentData.getHighEntropyValues` must be observed through the Profile launch path to accept changed metadata; a configuration file or a prepared carrier payload alone is insufficient. Stable canvas seed strings are deterministically mapped by the native carrier to a bounded integer seed, so catalog-generated strings do not become JSON null.

The Chromium Canvas carrier normalizes supported RGBA/BGRA 8-bit encoding snapshots to private unpremultiplied RGBA pixels before applying stable noise. The149 float path keeps native storage precision and uses the same scalar red transformation for readback and encoding: normalized inputs remain bounded, HDR values retain their range, and zero-delta/nonfinite components are not rewritten. Float encoding uses private public-Skia row conversions and copies changed red components only; native channel bits, source pixels and encoding precision remain independent acceptance requirements. Synchronous encoding, background encoding and main-thread progressive encoding share that preparation; progressive retries retain the prepared snapshot through the existing image owner and do not apply noise twice. Original canvas pixels remain unchanged. Acceptance compares independently decoded lossless PNG pixels with readback across applicable page and worker contexts, including off mode, alpha, clipping, native errors and repeated export. Encoding hashes establish repeatability within a route, not equivalent pixel content between routes. WebGPU adapter-policy control has bounded headless evidence; broader GPU identity coherence and OfflineAudioContext remain separate graphics observations.

Diagnostics Center proves fingerprint behavior by comparing planned configuration, carrier evidence, observed browser evidence, and operational evidence as separate sections.

Current browser observation probe categories:

- `identity`: user agent, platform, and navigator identity.
- `client-hints`: Client Hints browser observations.
- `language`: navigator language observations.
- `timezone`: Intl and Date timezone observations.
- `screen-dpr`: screen, viewport, and DPR observations.
- `hardware`: CPU and memory browser observations.
- `webgl-webgpu`: WebGL and WebGPU observations.
- `canvas-audio`: canvas and OfflineAudioContext observations.
- `fonts-text`: font, text metrics, ClientRects, and DOMRect observations.
- `media-capability`: plugins, PDF viewer, media devices, speech, permissions, and high-signal API observations.
- `webrtc-network`: WebRTC and local network guard observations.
- `workers`: iframe, worker, shared worker, service worker, and worklet propagation observations.
- `automation`: automation indicator observations.

Acceptance rules:

- Planned configuration alone is pending.
- Carrier evidence alone is partial, unverified, or failed, never final browser acceptance.
- Prepared carrier configuration remains pending: native JSON, hook/inject manifests, proxy configuration, and launch-argument intent are not browser application acknowledgements. Runtime process readiness is tracked independently from fingerprint acceptance. Runtime Adapter owns generated configuration cleanup, and Profile Core records failed lifecycle state when runtime execution fails or is unavailable.
- Observed evidence can pass, fail, become unverified, or remain partial per requirement.
- Diagnostic-only and config-only requirements still need observed evidence or an explicit unverified reason before they are explainable.
- Operational evidence can degrade acceptance but does not replace browser observations.
- Profile Diagnose collects current-page UA, platform, Client Hints, language, languages, timezone, CPU and memory through the active Runtime Adapter session. Diagnostics Center compares actual values with the current Bridge plan and records session, runtime plan and collection time as provenance. Reports are sanitized before storage in the diagnosticReports dataset and remain available after a service restart. Request headers and unsampled contexts still require separate evidence.
- Diagnostics Center owns fixed diagnostic samples and independent expected results derived from Bridge intent: an 8x8 RGBA readback, 64-frame constant-source offline PCM and calibrated rectangle axis factors. Browser Carriers owns scalar seed encoding only; execution configuration is not reused as its own expected result. Runtime Adapter accepts neutral bounded sample/font/permission selections wired by composition, without importing Diagnostics Center or interpreting fingerprint policy.
- Private worker probes read Canvas/WebGL/WebGPU and a UA/languages/platform/hardware subset, then terminate and revoke their Blob URL. They allocate no main-thread GPU contexts, respect document worker policy and never fall back to page-defined globals. A matched worker subset remains partial: it does not census or establish frames, popups, shared/service/user-owned workers or worklets. Backend-unavailable and blocked probes retain concrete unverified reasons. WebGPU report-only preserves native availability; disabled-mode observations do not by themselves prove physical GPU identity or enforcement on every backend.
- Private offline PCM creates no realtime output or capture. Local font lookup samples at most16 configured families via escaped native FontFace sources without installation, document font mutation or network font URLs; missing families fail and truncated/timed-out samples remain partial. Stable untransformed, unzoomed nonzero HTML-root geometry is compared with independently sampled native inspector boxes; unstable, transformed, zero-area or unsupported layouts remain partial and do not establish all DOM/Range/text geometry.
- Native catalogs and PDF exposure are observed under existing permissions. Hidden/empty expectations are compared, except that an empty voice snapshot remains partial: native loading is asynchronous and an interim empty list cannot establish filtering or backend absence. Speech catalog access may initialize the native catalog and emit its normal change events; it never speaks or opens audio output. Real and custom-mode catalog rows report partial native facts. Separate display-alias rows compare only available native sources; hidden/absent/loading sources remain partial and mismatches fail. Capture and synthesis require separate active evidence. At most32 existing permission states are queried without prompts or grants; other origins, unsupported queries and truncated expectations remain partial. Viewport resizing and port policy retain scoped facts, not inferred enforcement. Native Inspector unavailable-state evidence is collected before isolated frame/world reads; crash/detach causes stay explicit and no missing field is replaced with a default. Routine Diagnose neither creates peer connections nor gathers ICE or sends unconfigured endpoint traffic; active WebRTC, proxy, DNS, TLS and QUIC evidence remains separate.
- Browser Control uses an isolated utility world for bounded native/DOM queries and locator helpers. Its API product test observes the configured native UA in that world; this does not establish all fingerprint fields or page-defined JavaScript state there. Runtime action plans bind to the original launch and do not reapply later fingerprint edits. Browser Control audit is operational evidence, not a substitute for Profile Diagnose or full context-propagation acceptance.
- New native Profile Diagnose snapshots use the shared isolated reader world and label that provenance. A page-defined UA getter or overridden Intl global cannot supply native evidence or turn an unchanged native value into a passing comparison against edited expectations. Snapshots without the isolated-reader marker retain generic provenance and remain unverified for native comparisons; their values are not accepted as native evidence. Unavailable reader contexts do not fall back to the page's globals; this evidence does not promote broader surface or context acceptance.
- Display width/height identify the logical screen in CSS pixels. Native screen configuration and paired initial window/device-scale arguments are separate Bridge requirements; actual content viewport and user/browser resizing remain native. Diagnose compares observed screen width/height/DPR with the current plan instead of accepting prepared JSON. Native screen metadata also supplies device media queries and orientation deduction, preserving other display metadata and bounded available area. Page, iframe and popup observations do not establish physical multi-monitor/window-manager interactions or screen APIs in contexts where Window is absent.

## Fingerprint Task Flow

Any change that adds, changes, or removes browser-observable fingerprint behavior must follow this order:

1. Create or update the parent task in `roadmap-and-backlog.md`.
2. Define Fingerprint Core ownership: schema key, type, default behavior, validation, migration strategy, and coherence rules.
3. Add or update the capability record in this file.
4. Define the Browser Bridge mapping, orchestration, carrier selection, and ExecutionPlan output.
5. Select Browser Carriers execution: patch, hook, inject, CDP, args, proxy, config-only, or diagnostic-only.
6. Update `chromium-bridge-architecture.md` if the work changes Bridge groups, Browser Carriers rules, or Chromium-specific constraints.
7. Define Runtime Adapter responsibilities.
8. Define Diagnostics Center evidence: expected value, observed value, carrier, pass/warn/fail rule, and unverified cases.
9. Add API and UI exposure only after schema, Browser Bridge, Browser Carriers, and diagnostics ownership are clear.
10. Validate and update the parent task with discoveries, iterations, risks, evidence, and follow-up work.

Do not create a separate global task for every schema, Browser Bridge, Browser Carriers, diagnostics, or UI step unless the work has a separate goal, owner, acceptance criteria, or release boundary.

The existing WebRTC block policy is implemented at native PeerConnection creation through the Network Identity Bridge requirement and version-scoped Chromium patch. Blocking leaves the native constructors exposed but rejects new standard/prefixed connections before backend allocation; it does not masquerade as a UDP-only restriction. Default remains native. The separate relay-only proxy requirement maps through Browser Carriers to Chrome's built-in `webrtc-ip-handling-policy=disable_non_proxied_udp` launch preference; Runtime Adapter rejects conflicting native switch spellings. Native client configuration and constructors are preserved. Acceptance requires actual TCP TURN relay/relay payload with valid credentials, no host fallback without a server or with invalid credentials, and restoration, context, independent-Profile and persisted relaunch controls. A local relay fixture does not establish public proxy/ICE identity or support for every TURN transport. Owned-runtime headless page/frame/popup construction and controlled STUN observations cover blocking, independent Profiles, immutable running configuration, return to default and persistent relaunch. Nine separate native parser inputs preserve default behavior except for the exact block setting. This capability does not promote the broader `network.identity` surface, and routine read-only diagnostics must not create connections.

The WebGPU disabled policy preserves native API exposure and resolves adapter requests to null before Dawn allocation; report-only preserves actual adapter availability. An unavailable backend can also return null regardless of policy, so adapter/device observations distinguish availability from enforcement under the testing owner standard. Optional native policy data comes from the Bridge requirement and propagates into renderers and applicable workers. This is adapter availability control, not GPU vendor/renderer spoofing or complete graphics acceptance. WebGL/Canvas must retain independent native behavior; physical GPU identity and broader graphics evidence remain separate requirements.

Native numeric mapping keeps Core schema values intact. Bridge expectations for device memory and Chromium screen/viewport/context device scale use the target float32 representation; concurrency is a positive unsigned 32-bit value. Native configuration validates target bounds and forwards fractional memory without integer coercion. Strict diagnostics retain mismatch detection when the running launch differs from current configuration. Numeric evidence includes ordinary/fractional inputs, range boundaries and caller-visible failed launches, not a blanket hardware acceptance claim.

## Completion Meaning

A capability is not complete just because a carrier exists. Completion requires:

- Product data ownership.
- Browser Bridge planning.
- Carrier execution or explicit diagnostic-only status.
- Runtime integration path.
- Diagnostics evidence.
- Validation recorded under the relevant backlog task.

Browser identity text has a Chromium-target validation boundary in Browser Bridge. NUL/CR/LF and unpaired UTF-16 UA text cannot reach native launch; structured Client Hints metadata uses printable ASCII with native quote/backslash escaping. Fingerprint Core records remain readable and editable for repair. The safe failure exposes a bounded field and `MP_BRIDGE_IDENTITY_TEXT_UNSUPPORTED` through Profile/Diagnostics, without echoing private input. This validation is distinct from full-version coherence diagnostics and does not claim arbitrary native engine impersonation or accepted browser behavior without current kernel observations.

Native execution dependencies must retain selected-kernel behavior and memory ownership.149 WebSocket throttles share their extension reporter pipe beyond frame-provider destruction; iframe removal and delayed collection remain active lifetime checks. Windows mapped IPv4 addresses use canonical broker classification without changing their destination or sandbox. Controlled graphics backends are qualified per kernel:149 Windows GL uses D3D11 WARP with the selected Dawn backend, while122 retains its separately qualified Vulkan configuration. These isolated software controls do not establish physical GPU identity. Real/diagnostic-only optional-device policy preserves the selected kernel context catalog, including the observed dedicated-worker HID exposure difference, instead of imposing an older kernel catalog.


## Display-only media alias scheme

`schema.mediaMetadata` defaults to `{deviceLabels:{},voiceNames:[]}`. Device maps replace explicitly supplied maps; voice lists replace explicitly supplied lists, while sparse updates preserve the omitted member. Both active and inactive rules are strictly validated, with at most512 UTF16 units per text field and2048 units across all alias text. Unsupported ID/group/language/default overrides reject rather than silently changing native identity. Native group IDs remain document-scoped and rotate with the native privacy salt; cross-document persistence is not an alias acceptance criterion. Same-document enumeration and selected capture Track settings must remain coherent. Entirely missing historical groups restore in Core without storage writes; malformed explicit groups stay inspectable and invalid. Old opaque media members are not promoted.

Metadata mode maps each configured native device kind to a display label after normal permission filtering; empty hidden labels stay empty. Existing physical input Track labels follow the same mapping, while non-device/remote/display/canvas labels remain native. Custom voice mode renames existing native URI matches, preserves the original private synthesis binding and creates no sources. A source that is missing, hidden or still loading cannot establish alias application. Passive diagnosis does not capture or speak. Native support/count receipts and `media-metadata/v1` package integrity gate startup, but never substitute for observed labels, selected native sources, physical capture and actual muted native speech. Active and negative tests must cover native IDs/groups/settings, denial, selection, Unicode, contexts, isolation, live-edit mismatch and normal restart on both owned kernels. Formal editor and complete integrated acceptance remain separate gates.
