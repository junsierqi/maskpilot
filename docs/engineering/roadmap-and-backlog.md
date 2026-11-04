# Roadmap and Backlog

This file is the only task ledger for MaskPilot.

It records work, status, acceptance, validation, risk, and related commits. It does not store long-lived fingerprint implementation schemes or Browser Bridge architecture. Those belong in:

- `fingerprint-implementation-matrix.md`
- `chromium-bridge-architecture.md`

## Ledger Format Reference

Task ID, local sub-ID, multi-session, decomposition, and task-classification requirements are recorded according to `AGENTS.md`, `CONTRIBUTING.md`, and `03-development-rules.md`. Acceptance, Done, validation-matrix, and closeout effects are recorded according to `04-testing-and-acceptance.md`.

The ledger format uses:

- Global task records shaped like `MP-000`.
- Local sub-records shaped like `MP-012/I1`, `MP-012/D1`, `MP-012/R1`, `MP-012/A1`, `MP-012/V1`, or `MP-012/F1`.
- Reference labels such as row numbers, P0/P1/P2 labels, D1/D2 labels, phases, sprints, and chat-specific labels as non-task-ID metadata.

This ledger records task status and evidence only. Task records may describe governance changes as historical evidence, but they are not policy authority.

## Task Template

```text
### MP-000 Task title

Status:
Primary Module:
Affected Modules:
Source:

Goal:
Acceptance:
- MP-000/A1:

Validation Matrix:
- MP-000/A1: expected path: ...; negative and invalid inputs: ...; boundary cases: ...; unavailable dependencies: ...; state transitions: ...; rollback or cancellation: ...; error reporting: ...; observability: ...; real product-path effects: ...; module-specific requirements: ...

Discoveries:
- MP-000/D1:

Iterations:
- MP-000/I1:

Role Gates:
- Planner:
- Implementer:
- Validator:
- Reviewer:
- Closer:

Risks:
- MP-000/R1:

Residual Risks:
- none

Validation:
- MP-000/V1:

Unverified Items:
- none

Follow-up Tasks:
- MP-000/F1:

Related Architecture Docs:
- docs/engineering/...

Related Commits:
- pending (type: implementation | validation | governance | ledger-only | follow-up | closeout)
```

## Status Values

- Proposed
- Ready
- In Progress
- Blocked
- Done
- Rejected
- Deferred

## Current Tasks

### MP-087 Preserve the meaning of Proxy check evidence

Status: Ready

Primary Module: Proxy Core

Affected Modules:

- Proxy Core
- Automation API
- Persistence Infrastructure
- Diagnostics Center

Source:

- Actual Local API negative reproduction with a controlled TCP/HTTP proxy fixture in runtime/proxy-evidence-api-probe.log.

Goal:

Make each exposed Proxy check report only the facts its implementation establishes. Keep route configuration and unavailable external facts in Proxy Core, move concrete TCP/HTTP checking out of the Local API entry script into the owning module, and reject unsuccessful HTTP exit responses instead of treating an IP-shaped error body as successful evidence. Validate the public API target and separately retain actual browser/proxy connectivity evidence without claiming formal Desktop controls.

Task Classification: file changes yes; semantic impact yes; track required yes; reason: real API returns passed external facts from a TCP connection and passed exit-IP evidence from an HTTP 407 response.

Acceptance:

- MP-087/A1: Route evidence remains configuration-derived with its route fields, unavailable external facts stay explicitly unverified, and neither kind is mislabeled as endpoint-backed success or dispatched as a TCP check.
- MP-087/A2: TCP checks establish reachability only; HTTP exit checks require a successful bounded HTTP response and valid IP payload, honor the supported target/transport contract, and report timeout/authentication/protocol/body failures truthfully without leaking credentials.
- MP-087/A3: Protocol implementation belongs to Proxy Core, Local API is a composition/normalization adapter, and existing supported public HTTP proxy checks retain actual positive browser/network evidence where the approved proxy is available.
- MP-087/A4: Public API validation, authorization, invalid/unavailable dependencies, persisted latest-check state and unchanged bound resources are validated with clearly separated actual API, controlled fixture, supporting functional and actual owned-browser evidence; no formal Desktop interaction equivalence is claimed.

Validation Matrix:

- MP-087/A1: expected path: Core-derived route fields and explicitly unavailable external facts; negative and invalid inputs: unknown check kind cannot silently become a different successful check; boundary cases: direct/HTTP/HTTPS/SOCKS configurations and absent checker; unavailable dependencies: no external facts provider is configured; persistence/state: latest check is saved with its actual status; cancellation/rollback: no socket for configuration-only or unavailable-fact requests; error reporting: explicit evidence scope; observability: counted fixture sockets and typed results; real product-path effects: authenticated public Local API -> Proxy Core; module-specific requirements: Proxy Core evidence ownership and API route contracts.
- MP-087/A2: expected path: real local TCP reachability and controlled successful HTTP/IP response; negative and invalid inputs: 407/4xx/5xx, arbitrary error text, malformed JSON/IP and unsupported transport; boundary cases: chunked/partial/oversized responses, credentials, target URL and timeout bounds; unavailable dependencies: disconnected or stalled proxy; persistence/state: failed check cannot become passed from an IP-shaped payload; cancellation/rollback: bounded lifetime and closed sockets; error reporting: static typed scope without secrets; observability: fixture requests and exact response status/body handling; real product-path effects: actual API with explicitly fixture-only proxy payloads, not public Internet proof; module-specific requirements: Proxy Core transport/authentication, Automation API error handling and Persistence latest-check integrity.
- MP-087/A3: expected path: one owned checker implementation composed by the entry script; negative and invalid inputs: unsupported check mechanisms remain unavailable rather than guessed; boundary cases: actual approved HTTP proxy and owned native browser; unavailable dependencies: external proxy evidence is conditional on the already approved local configuration; persistence/state: no default Proxy/resource replacement; cancellation/rollback: native Profiles are stopped and fixture data cleaned up; error reporting: evidence type stays explicit; observability: source boundaries plus current actual native/HTTP observations; real product-path effects: API checker and separate Profile -> Browser Bridge -> owned Chromium route; module-specific requirements: Proxy Core protocol ownership and existing native launch regression.
- MP-087/A4: expected path: authorized API checks preserve results across restart; negative and invalid inputs: unauthorized and invalid requests reject before checking; boundary cases: independent resources, failed and unavailable results; unavailable dependencies: formal Desktop control host remains unavailable and is outside this API-targeted acceptance; persistence/state: latest result and existing bindings are retained; cancellation/rollback: rejected input leaves resources unchanged; error reporting: static failures with request IDs; observability: independent API processes and supporting fixtures with honest classification; real product-path effects: public API, no Desktop completion claim; module-specific requirements: API authorization/contracts, Persistence Infrastructure data integrity and Diagnostics evidence scope.

Discoveries:

- MP-087/D1: Actual Local API reproduction with a counted TCP fixture: tcp-connectivity, route-evidence and external-facts each make a TCP connection and return passed, although route-evidence has no route fields and no external provider exists. An exit-ip request receives HTTP 407 Proxy Authentication Required with a JSON public-IP-shaped error body and still returns passed with exitIp. This is actual API behavior using a fixture-only proxy response, not evidence of public connectivity or the cause of the user's earlier No Internet report. Source explains the result: the entry-script checker treats every non-exit kind as TCP, and the exit parser ignores HTTP status. Existing Core fallback already distinguishes derived route evidence and unavailable external facts, so no new product evidence policy is needed.

Iterations:

- MP-087/I1: Planner by current agent: classify this as a new tracked Proxy Core bug/ownership task, distinct from MP-078 native audio. Latest user intent authorizes independently decidable real fixes with rigorous acceptance, no invented requirements and synced documentation. Read current Proxy Core check service/fallback/route contracts, concrete entry-script checker and public network test; actual D1 establishes the failures. A1-A4 matrices and product paths are recorded before product edits. Finish and Progress-commit MP-078/I20 first, then read remaining protocol/validation tests, implement Core dispatch and a bounded standard-library checker in the owning module, preserve unsupported mechanisms explicitly, and run actual API negative matrices plus approved-proxy/native positives. No new top-level module or engineering document. Role gates will be performed sequentially by the current agent; this record is planning only, not implementation or completed delivery.

Role Gates:

- Planner: Current agent I1 records actual D1, goal, classification, scope, matrices and validation types before edits.
- Implementer: Pending.
- Validator: Pending.
- Reviewer: Pending.
- Closer: Pending.

Risks:

- MP-087/R1: Promoting a socket connection or IP-shaped error payload to stronger evidence can mislead callers about connectivity and available external facts.

Residual Risks:

- Public network evidence depends on the configured approved proxy and endpoint availability; controlled TCP/HTTP fixture bodies cannot establish Internet or native browser behavior.

Validation:

- MP-087/A1: Failed before implementation in D1, real API with fixture-only TCP transport.
- MP-087/A2: Failed before implementation in D1, actual HTTP 407 response is accepted as passed exit-IP evidence.
- MP-087/A3: Pending implementation and real positive regression.
- MP-087/A4: Pending scoped API/fixture/native acceptance.

Unverified Items:

- Implementation and acceptance matrices are pending; no fix is claimed.
- Formal Desktop clicks are outside this API-targeted item and remain unverified under the existing Desktop tasks because the native control host is unavailable.

Follow-up Tasks:

- none outside A1-A4.

Related Architecture Docs:

- docs/engineering/02-module-boundaries.md
- docs/engineering/03-development-rules.md
- docs/engineering/04-testing-and-acceptance.md

Related Commits:

- `feat(carriers): apply stable native audio policy MP-078 (Progress)` (type: ledger-only; Progress planning of actual D1, no Proxy product implementation or completed acceptance).

### MP-086 Restore actionable Profile launch recovery

Status: In Progress

Primary Module: Profile Core

Affected Modules:

- Profile Core
- Automation API
- Runtime Adapter
- Desktop UI
- Diagnostics Center
- Persistence Infrastructure

Source:

- Actual public API failure/corrected-configuration retry in runtime/profile-recovery-probe.log during MP-078/I19 validation.

Goal:

Provide a safe retry path for a failed or crashed Profile through the existing Profile Core launch responsibility chain, with the latest bound configuration and consistent caller-visible valid actions. Keep real runtime ownership checks and formal Desktop acceptance distinct from lower-level API evidence.

Task Classification: file changes yes; semantic impact yes; track required yes; reason: corrected configuration cannot currently recover a failed Profile through the exposed management path.

Acceptance:

- MP-086/A1: After a real launch failure, correcting the configuration/dependency allows the existing launch action to revalidate current resources and recover through Profile Core, Browser Bridge and the owned runtime; invalid configuration remains an explicit failure.
- MP-086/A2: Recovery cannot launch over an active runtime or bypass non-launchable lifecycle/resource boundaries; prior failure, audit, storage and unrelated Profile state remain intact.
- MP-086/A3: Valid next actions are owned by Profile Core and consistently projected to API/Desktop consumers instead of duplicating lifecycle policy in the renderer.
- MP-086/A4: Actual API recovery/state/persistence/error coverage and formal Desktop interaction evidence are recorded independently, with unavailable native control/rendering dependencies preventing a completed UI handoff.

Validation Matrix:

- MP-086/A1: expected path: actual failed launch -> corrected resources/dependency -> retry -> running -> stop; negative and invalid inputs: retry with still-invalid configuration remains explicit failed launch; boundary cases: failed and crashed metadata, latest resources and process restart; unavailable dependencies: configured owned Chromium exists locally; state transitions: failure recovery remains Profile Core-owned; rollback or cancellation: no active process or config leak after rejected launch; error reporting: static structured status/error and launch log; observability: actual API/native state and controlled runtime evidence; real product-path effects: existing launch management action, no direct adapter shortcut; module-specific requirements: Profile Core lifecycle/resource binding, Automation API permission/error/route coverage and Runtime Adapter process ownership.
- MP-086/A2: expected path: inactive recoverable state may revalidate, active runtime stays protected; negative and invalid inputs: draft/archived/starting/running and malformed resources cannot bypass state checks; boundary cases: stale metadata versus actual runtime and concurrent requests; unavailable dependencies: absent runtime status is recorded rather than fabricated as active/inactive proof; state transitions: guarded retry and preserved previous evidence; rollback or cancellation: no duplicate child, destructive reset or Cookie rewrite; error reporting: visible unavailable/validation reason; observability: process/session counts, independent Profiles, existing failure records and persistent resources; real product-path effects: actual API re-entry with supporting failure/ownership fixtures separately labeled; module-specific requirements: Profile Core valid next actions, Runtime Adapter ownership and Diagnostics Center audit/launch evidence.
- MP-086/A3: expected path: one Core lifecycle action contract feeds API projections and rendered controls; negative and invalid inputs: unknown states/actions are not granted by UI guesses; boundary cases: transitional and unavailable runtime states; unavailable dependencies: source/model tests are supporting evidence only while native UI control host is unavailable; state transitions: action availability follows authoritative state; rollback or cancellation: no UI-only successful retry; error reporting: localized control/operation feedback; observability: Core/DTO/model tests and current renderer diff; real product-path effects: Desktop uses projected allowed actions and the existing API path; module-specific requirements: Profile Core policy ownership, Automation API schema projections and Desktop UI component/control consistency.
- MP-086/A4: expected path: real API failure/correction/retry matrices and equivalent formal Desktop inputs/clicks; negative and invalid inputs: malformed/unauthorized and failed retry outcomes; boundary cases: restart, state transitions and missing interactive rendering; unavailable dependencies: native Desktop pipe/browser host and visible headful session are currently unavailable; state transitions: recorded recovery and incomplete UI acceptance; rollback or cancellation: preserve user data and stop owned test browsers; error reporting: explicit failed or unverified criteria instead of a full success claim; observability: independently typed validation artifacts and acceptance mapping; real product-path effects: API evidence cannot close formal Desktop interaction; module-specific requirements: Desktop UI formal entry-point validation and realistic input, Persistence Infrastructure read/write data integrity and retained Diagnostics Center evidence.

Discoveries:

- MP-086/D1: Actual isolated Local API probe: invalid native numeric configuration returns HTTP 503 and failed Profile; after correcting canonical concurrency/deviceMemory, the same launch action returns HTTP 400 MP_AUTOMATION_VALIDATION_FAILED, Profile is not ready to launch, and state stays failed. Source Core launch intent and renderer canStart both allow only ready/stopped. A low-level markProfileReady helper exists but no corresponding exposed management recovery flow was found. This is a missing management path; the numeric implementation must not bypass state checks to hide it.

Iterations:

- MP-086/I1: Planner by current agent: latest user intent authorizes fixing real independently decidable defects with clear ownership and real acceptance. Classification and A1-A4 above are recorded before this task's product edits. Read current Core lifecycle/service, API launch handler, composition and renderer gating; actual D1 proves the blocked corrected retry. Scope is separate from MP-078 numeric mapping because Profile Core owns this behavior. Finish the numeric delivery first, then inspect existing lifecycle/readiness/runtime contracts and implement a guarded retry plus authoritative action projection through existing modules. Native API dependency is available, while formal Desktop control/rendering remains missing. Required types: actual API/owned-runtime recovery and persistence plus functional/source ownership/state checks; formal native Desktop clicks remain independently required for A4. No new top-level module or engineering document. Sequential current-agent role gates required; this task cannot be Done from API or DOM evidence alone.

- MP-086/I2: Planner refinement by current agent before product edits: continue this task, file changes yes/semantic impact yes/tracked yes. One integrated recovery execution item maps to A1-A4: Core owns launch/stop action eligibility and guards launch with an explicitly configured successful runtime-status query; running/starting/stopping or an unknown/unavailable query cannot authorize launch. A successful undefined status means no session tracked by that runtime port, not proof about arbitrary processes or independent services. Same-service per-Profile launch/stop exclusion prevents overlapping requests and is released on all outcomes. Failed/crashed become eligible for revalidated launch, never a forced reset to ready. Existing launch composition rebuilds from latest bound resources, preserving prior records and data. Automation API owns projection serialization, and Desktop UI consumes availableActions instead of status-based runtime policy. Tests: functional status/action matrix, absent/throwing runtime and active stale-state protection, concurrent launch/stop and independent Profiles; actual native API bad configuration -> failed -> repeated invalid retry -> corrected running, immutable unrelated resources, latest configuration, audit evidence, stop/restart and permissions. Supporting rendered-control source/model coverage cannot close A4 formal Desktop clicks while host/rendering is unavailable. No native source change or Chromium rebuild is required. Sequential current-agent Implementer/Validator/Reviewer/Closer evidence remains mandatory; Progress only unless all formal criteria become available.

- MP-086/I3: Implementer by current agent: Profile Core now owns runtime action eligibility, allows failed/crashed launch requests through the existing composition, queries the configured runtime before any starting write, rejects active/unknown/unavailable status, and excludes overlapping launch/stop requests per Profile within the service instance. Unavailable queries return a static typed error mapped to API 503 without mutating the Profile or leaking dependency details. Automation API projection adds availableActions to Profile create/update/list/launch/stop responses; Desktop UI uses those actions for row, selection and mixed batch controls, with no status-policy fallback. Updated the owning module documentation and added supporting functional state, unavailable, permissions, rollback and concurrency matrices plus an actual native API recovery test. No native source or private environment setting changed. Typecheck and 27 focused functional/source cases pass. Initial actual API/native run reached recovery, corrected native concurrency, concurrent rejection, stop/restart and Cookie export, then failed because the new test incorrectly expected export HTTP 202 instead of its established 200 contract; corrected that assertion without product changes and strengthened structured failure-history checks. Actual final validation, review and formal UI coverage remain pending; no completed claim.

- MP-086/I4: Validator by current agent: actual native API recovery passes in runtime/mp-086-product-final-2.log and again in the full runtime/mp-086-product-all.log. A1 observes invalid launch 503/failed, repeated invalid retry 503, persistence of failed state after independent API restart, corrected concurrency 6 in the launched native page and isolated native Diagnostics, then valid stop/relaunch. A2 observes exactly one 202 for concurrent same-service launch requests with a rejected second request, rejection while running, unchanged original createdAt/references and unrelated Profile, retained existing snapshot contents, persistent Cookie after another independent API/browser restart, and unchanged runtime-config contents after rejected numeric input. Structured failure records survive recovery within their service instance; this slice does not add durable lifecycle-log storage. Supporting functional-only tests cover created/ready/starting/running/stopping/stopped/failed/crashed/archived/unknown action policy, active stale failed metadata, stop failure with a still-active runtime, missing/throwing/unknown runtime status without state/evidence mutation, launch/stop overlap and released exclusion after failures. A3 Core projection and discovery schema checks pass; source-only renderer review covers row/selection/mixed-batch eligibility with no duplicated status rule. Actual unauthorized launch returns 401; supporting scoped API fixture returns 403, and unavailable status produces static 503 without dependency leakage. npm/typecheck regression passes 258 cases (runtime/mp-086-repository.log), containing actual metadata API tests plus supporting functional/source/fixture checks; subsequent focused source/functional review passes 31 (runtime/mp-086-review-functional.log). Full owned-runtime regression is 20 passed/1 failed/0 skipped: the existing MP-078/U7 headful/cross viewport-bounds failure remains, so there is no complete native-regression pass or A4 formal UI acceptance. Earlier test failures were corrected test assumptions: export uses HTTP 200 and deliberately appends an export archive; original archive/reference equality is now checked by identity/content rather than incorrectly forbidding that new record. No product change was made to accommodate those assertions. No forced process termination, direct repository mutation or synthetic Desktop clicks are claimed as recovery acceptance.

- MP-086/I5: Reviewer by current agent: independently reviewed the complete Core/API/renderer diff, functional matrices and actual native logs after Validator I4. Lifecycle policy is in Profile Core; Automation API only serializes actions and maps typed unavailable errors, and Desktop UI consumes the projected actions for row, selection and mixed batch controls without imports or duplicated status eligibility. Existing launch composition still resolves the latest resources through Browser Bridge and owned carriers. The exclusion is acquired before asynchronous repository reads and released in finally on successful, rejected and throwing paths; independent Profiles are not serialized. Runtime status failures are rejected before starting/evidence writes and error details are static. Active stale metadata and failed stop protection are exercised in functional fixtures, not relabeled as native user-window-close acceptance. Native API tests prove failure correction, same-service concurrent rejection, current configuration, persistence and original Cookie/archive preservation. The intentionally created export archive is allowed by its established contract. Discovery schemas now describe the actual Profile/action response instead of the old unused executionPlanId fields. No data migration, seed reset, global proxy change, native patch or extra ownership module appears. Remaining limitations are material: no formal Desktop click/typing evidence, no global cross-service exclusion/durable lifecycle history guarantee, and native regression retains U7 at 20/21. No blocker found for implementation Progress; A4 prevents Done and completed delivery.

- MP-086/I6: Closer by current agent: reconciled Planner I1/I2, Implementer I3, independently observed Validator I4 and substantive Reviewer I5. A1 and scoped A2 Core/API recovery evidence pass; A3's policy/projection ownership is supported by functional/API and renderer source evidence. A4 remains incomplete for the concrete missing native Desktop control/visible-session dependency, and the current 20/21 native regression is explicitly not a full pass. Commit intent is implementation Progress, not closeout. Parent stays In Progress; this is a reviewable recovery increment, not completed Desktop delivery. Existing operation history and runtime ownership scope are documented rather than expanded silently. Final ledger/source/functional checks pass 65 cases (runtime/mp-086-validation-ledger.log); full npm/typecheck passes 258 and 20 native cases including approved-proxy connectivity pass, with the remaining headful case still failed. No Browser Bridge or fingerprint scheme changed, so those design documents need no update for this task. No incomplete criterion is marked Done and no separate agent role is claimed.

Role Gates:

- Planner: Current agent I1/I2 records source failure, scope, classification, A1-A4 matrices, boundaries and real versus unavailable formal paths.
- Implementer: Current agent I3 records Core guards, action projections, UI consumption, tests and scope; no completion claim.
- Validator: Current agent I4 maps A1-A4 to actual native/API and supporting functional/source evidence, 258 repository cases and the explicit 20/21 native limitation.
- Reviewer: Current agent I5 reviews Core ownership, error/state safety, API contracts, UI projection use, current native evidence and uncovered formal interaction.
- Closer: Current agent I6 reconciles all gates for implementation Progress only; missing formal Desktop A4 prevents Done.

Risks:

- MP-086/R1: Permitting retry without checking actual runtime ownership could duplicate a process after stale failed/crashed metadata.

Residual Risks:

- Current visible native Desktop session and control host remain unavailable, so formal interaction acceptance cannot yet be established.
- Runtime ownership and operation exclusion are scoped to the configured runtime port/service instance. Independent service instances and arbitrary external browser processes are not globally coordinated by this change.
- Existing lifecycle operation records are kept in the current operation sink; this slice does not add durable history across API restarts.

Validation:

- MP-086/A1: Passed. Actual native/API failed and repeated invalid launch, independent-process failed-state reload, corrected launch with observed concurrency 6, stop/relaunch and latest bindings are verified by I4; crashed lifecycle eligibility is supporting functional evidence, not a real crash/user-window-close claim.
- MP-086/A2: Passed for the configured runtime-port/application-service boundary. I4 actual API concurrent/running protection and preserved resources/browser data are supported by functional active-stale-state, unavailable-status, stop-failure and exclusion matrices. No cross-service or arbitrary external-process ownership guarantee is asserted.
- MP-086/A3: Passed for Core/API action ownership and source-level renderer consumption. I4 validates the Core status matrix, projected API state and discovery response schema; formal click/typing behavior stays under incomplete A4.
- MP-086/A4: Incomplete. Actual API recovery matrices pass, but formal native Desktop control/visible rendering is unavailable. Full native regression also retains the pre-existing MP-078/U7 headful bounds failure (20/21), and cannot be described as fully passed.

Unverified Items:

- Formal Desktop pipe/browser host and visible native window rendering are currently unavailable; source/API evidence cannot close A4.
- Current native headful/cross bounds remain failed under MP-078/U7; a visible native session is needed to complete that acceptance.
- Crash eligibility is functional-only; no real user-window-close or native crash recovery workflow is claimed.

Follow-up Tasks:

- none outside A1-A4.

Related Architecture Docs:

- docs/engineering/01-architecture-overview.md
- docs/engineering/02-module-boundaries.md
- docs/engineering/03-development-rules.md
- docs/engineering/04-testing-and-acceptance.md

Related Commits:

- `fix(bridge): preserve native hardware numeric precision MP-078 (Progress)` (type: ledger-only; Progress planning of reproduced retry failure, no recovery implementation or completion).

- `fix(profile): restore guarded launch recovery MP-086 (Progress)` (type: implementation; Progress only, A4 formal Desktop acceptance remains incomplete).

### MP-085 Preserve independently created resources with generated IDs

Status: Done

Primary Module: Automation API

Affected Modules:

- Automation API
- Fingerprint Core
- Proxy Core
- Browser Storage
- Persistence Infrastructure

Source:

- Continued authorized defect verification after MP-077; actual public Local API concurrent requests reproduce generated-ID collisions.

Goal:

Preserve distinct resource creations when callers omit IDs, without changing explicit identifiers, schema validation, ownership or persisted data layout. This task targets the Local API resource creation path, not formal Desktop controls or native fingerprint behavior.

Task Classification: file changes yes; semantic impact yes; track required yes; reason: reproduced API creation failures and silent record replacement change persisted product output.

Acceptance:

- MP-085/A1: Concurrent ID-omitting Fingerprint, Proxy and Cookie snapshot HTTP creates each produce a distinct successful persisted resource.
- MP-085/A2: Explicit identifiers and same-owner snapshot updates retain existing semantics; invalid and unauthorized requests remain rejected without replacing accepted resources.
- MP-085/A3: Independent Local API restart retains exact generated resource IDs and contents, with unchanged module validation ownership and record layout.

Validation Matrix:

- MP-085/A1: expected path: concurrent public creates without IDs return distinct IDs and retain every resource; negative and invalid inputs: malformed resource data is rejected; boundary cases: same-millisecond requests and independent API processes sharing a store; unavailable dependencies: none for local metadata HTTP; state transitions: absent -> individually created -> individually readable; rollback or cancellation: test roots are isolated and removed after sidecars stop; error reporting: existing structured API errors remain; observability: response IDs, status and stored lists/counts; real product-path effects: actual HTTP sidecar resource creation, not browser execution or formal Desktop input; module-specific requirements: Automation API route coverage and permission rejection, Fingerprint Core schema/defaults unchanged, Proxy Core proxy schema validation retained, Browser Storage metadata persistence and isolation with invalid input handling and sensitive-value redaction unchanged, import/export/clear native paths are unaffected by the three metadata fallbacks and unavailable dependency feedback remains module-owned.
- MP-085/A2: expected path: explicit IDs pass through and same-owner snapshot save updates that entity; negative and invalid inputs: unauthorized or invalid create fails without accepted-record changes; boundary cases: UUID defaults apply only when ID is omitted, preserving explicit strings and existing validation; unavailable dependencies: local metadata sidecars and file-store root are available; state transitions: create -> update or reject; rollback or cancellation: no successful overwrite by unrelated generated resource; error reporting: existing HTTP status/error contracts; observability: exact explicit IDs and before/after lists; real product-path effects: actual metadata API requests; module-specific requirements: Fingerprint/Proxy/Browser Storage validation remains module-owned, no generic Persistence policy.
- MP-085/A3: expected path: stop/restart separate API process on same root and compare generated IDs and resource contents; negative and invalid inputs: no reseeding overwrite; boundary cases: IDs remain opaque and existing dataset records remain readable; unavailable dependencies: none for API metadata, native browser is not affected; state transitions: stored -> process restart -> same records; rollback or cancellation: no migration or user data rewrite; error reporting: persistence failures continue to surface; observability: exact API list comparisons and source diff/typecheck; real product-path effects: public metadata persistence across process lifetime; module-specific requirements: Persistence Infrastructure read/write data integrity under concurrent writes, no migration, existing corruption handling and rollback regression retained, unchanged dataset/schema and module boundaries require actual API restart evidence.

Discoveries:

- MP-085/D1: Actual Local API probe runtime/generated-id-probe.log: 60 concurrent Fingerprint creates without IDs returned 27 HTTP 201 and 33 HTTP 400; 60 Proxy creates all returned 201 but only 23 unique IDs/resources remained; 60 snapshot saves all returned 200 but only 10 unique IDs/resources remained. Default IDs use Date.now in API normalization; explicit IDs were not involved. These are real metadata HTTP observations, with no native Cookie or formal Desktop claim.

Iterations:

- MP-085/I1: Planner by current agent: latest user goal remains continued evidence-based fixes, rigorous tests, synchronized documentation and authorized commits. Workspace is clean except untouched .idea-to-code; previous snapshot Progress commit is 80da3ed. Read affected normalization/service/repository code, current tests and governance. Scope classification: new bounded tracked defect after MP-077, not an expansion into UI/native behavior. Replace only three ID-omission fallbacks with the existing Node crypto UUID primitive; preserve resource prefixes and explicit identifiers, avoid counters/shared mutable generators or new dependencies. The existing composition already imports randomUUID. Add actual independent-sidecar concurrent HTTP creation, invalid/auth/explicit-ID checks and exact restart persistence assertions. Required validation types: real product-path metadata HTTP plus source/typecheck/regression; no mock or native launch is needed to prove this metadata-only change. Sequential Implementer, Validator, Reviewer and Closer gates are required before closeout.

- MP-085/I2: Implementer by current agent: replaced exactly three ID-omission fallbacks with node:crypto randomUUID, reusing the existing composition import and adding the existing built-in import to the HTTP entry point. Resource prefixes and explicitly supplied IDs remain unchanged. Added an actual two-sidecar HTTP case with 180 concurrent generated creates across three resource types, explicit identifiers, same-owner snapshot updates, invalid/unauthorized requests and exact persisted-content comparison after an independent restart. Focused metadata product-path test passes; final repository validation and independent diff review remain required. No schema, module ownership, fingerprint scheme, native patch or Desktop UI code changed.

- MP-085/I3: Validator by current agent: real product-path focused HTTP test passes with two independent sidecars, 180 distinct generated resources, exact explicit IDs, same-owner snapshot creation-time retention, three invalid requests and three unauthorized requests rejected, and exact resource contents retained after independent process restart (`runtime/mp-085-api-focused.log`). Final npm test passes all 254 cases with zero failures/skips, including typecheck, the new actual metadata case and prior snapshot/persistence/authorization cases (runtime/mp-085-repository.log). No native fingerprint execution or formal Desktop input is inferred from these results. The initial 60-request probe remains the actual pre-fix counterexample.

- MP-085/I4: Reviewer by current agent: reviewed the three fallback substitutions, crypto imports, entire added real-API case and passing test output. Defaults remain in existing API normalization, resource prefixes and explicit-ID branches stay unchanged, and no counters, dependencies, schema migrations or generic storage business rules were added. Actual pre-fix collisions establish a concrete defect; normal-clock concurrent sidecars and exact restarted records prove corrected public behavior. Invalid/auth cases and the existing snapshot-owner regression retain negative-path coverage. UUID uniqueness is probabilistic, not a universal proof; historical overwritten records are not recoverable. No native/runtime/UI acceptance is required for these metadata-only changes, and none is claimed. No missing A1-A3 coverage or boundary blocker found.

- MP-085/I6: Validation return by current agent: the Done ledger check rejected acceptance punctuation (Passed comma versus required Passed period); subsequent checks required an explicit residual-risk description and exact empty unverified marker; corrected record formats only, with no product change or new behavior claim. Further record checks required explicit Local API observation provenance and module checklist text; reconciled those fields with existing actual HTTP and repository results without adding acceptance claims. Required final Done check is rerun before commit.

- MP-085/I5: Closer by current agent: reconciled Planner I1, Implementer I2, Validator I3 and Reviewer I4 with current mapped A1-A3 results. All bounded metadata criteria have actual API evidence, including independent processes, rejected inputs, state updates and persistence; full 254-case/typecheck regression and focused governance checks pass. No accepted item is incomplete or unverified. Mark MP-085 Done with commit intent closeout. MP-076/MP-077/MP-078/MP-081 and the overall autonomous goal remain open for their separate requirements. No formal Desktop or whole-fingerprint completion is represented.

Role Gates:

- Planner: Current agent MP-085/I1 records goal, scope, MP-085/A1 through MP-085/A3, classification, boundaries and planned real product-path metadata validation before edits.
- Implementer: Current agent MP-085/I2 changed three API default-ID fallbacks and added the actual two-sidecar metadata test without changing core schema or storage layout.
- Validator: Current agent MP-085/I3 maps real product-path Local API HTTP evidence to MP-085/A1 through MP-085/A3 and supporting source-only/typecheck regression to the unchanged validation boundaries; 254 cases pass.
- Reviewer: Current agent MP-085/I4 reviewed diff scope, module boundary, collision risk, validation coverage and explicit-ID preservation for MP-085/A1 through MP-085/A3.
- Closer: Current agent MP-085/I5 reconciled Planner, Implementer, Validator and Reviewer evidence for bounded MP-085/A1 through MP-085/A3 metadata closeout.

Risks:

- MP-085/R1: Random UUID identifiers have probabilistic uniqueness; no claim of mathematical impossibility of collision is made. Existing resource validation remains responsible for explicit ID conflicts.

Residual Risks:

- MP-085/RR1: Historical-data limitation: records overwritten before this correction cannot be reconstructed because their earlier values are absent.

Validation:

- MP-085/A1: Passed. Real product-path Local API HTTP output exposes sidecar metadata field id is unique for all 180 generated Fingerprint, Proxy and snapshot creations through two independent sidecars, with 60 retained resources per kind in `runtime/mp-085-api-focused.log`. Initial D1 retains the pre-fix counterexample.
- MP-085/A2: Passed. Real product-path Local API HTTP output exposes sidecar metadata field id retains each explicit value and snapshot createdAt survives same-owner update; invalid requests return 400 and unauthorized requests return 401 without changing accepted lists (`runtime/mp-085-api-focused.log`).
- MP-085/A3: Passed. Real product-path Local API HTTP output exposes sidecar metadata field id and complete resource contents match before and after independent process restart in `runtime/mp-085-api-focused.log`; supporting source-only/typecheck review confirms unchanged schema/layout and module-owned validation.

Unverified Items:

- none

Follow-up Tasks:

- none outside this bounded metadata defect.

Related Architecture Docs:

- docs/engineering/02-module-boundaries.md
- docs/engineering/04-testing-and-acceptance.md

Related Commits:

- `fix(api): generate collision-resistant resource IDs MP-085` (type: closeout)

### MP-084 Preserve Profile directory ownership across filesystem aliases

Status: Done

Primary Module: Runtime Adapter

Affected Modules:

- Profile Core
- Browser Storage
- Runtime Settings
- Automation API

Source:

- Maintainer-authorized evidence-based continuation. Source inspection finds Profile IDs are non-empty opaque strings while composition directly appends them to userDataRoot; filesystem aliases need actual verification.

Goal:

Reproduce or disprove native storage aliasing from accepted Profile IDs, then preserve distinct Profile directory ownership within the configured root without silently discarding existing native browsing data.

Acceptance:

- MP-084/A1: Record actual controlled native Cookie isolation observations for distinct case-sensitive Profile IDs, distinguishing filesystem aliasing from the extra-argument hypothesis disproven in MP-083.
- MP-084/A2: Accepted opaque Profile IDs resolve to distinct, root-contained owned native directories without path traversal or platform filename aliasing. Preserve unambiguous existing data safely and report conflicting or unsafe existing ownership explicitly rather than assigning another Profile's data or deleting it.
- MP-084/A3: Real Local API/owned-Chromium launch/import/export/Stop/relaunch and API restart prove isolation and persistence for the affected IDs. Supporting functional filesystem checks cover aliasing, migration conflicts, unavailable paths, cleanup and error observability with module boundaries intact.

Validation Matrix:

- MP-084/A1: expected path: two temporary Profiles through authenticated Local API and native persistent Cookies; negative and invalid inputs: independently named baseline Profiles; boundary cases: case-only IDs on the configured Windows filesystem; unavailable dependencies: locally available owned Chromium required; state transitions: create/launch/import/stop/other launch/export; rollback or cancellation: normal Stop and guarded temporary-root cleanup; error reporting: actual API observations; observability: sanitized browser observation artifact; real product-path effects: actual native jars; module-specific requirements: Browser Storage import, export, clear, persistence, isolation, invalid input handling, unavailable dependency feedback and sensitive-value handling through product regressions.
- MP-084/A2: expected path: stable opaque-ID directory mapping and explicit ownership; negative and invalid inputs: traversal/alias names and conflicting existing ownership; boundary cases: case-only IDs and existing directories; unavailable dependencies: inaccessible or unsafe filesystem locations; state transitions: first launch and existing-data adoption; rollback or cancellation: fail without deleting native data or borrowing another owner; error reporting: safe static corrective reason; observability: filesystem integrity and launch log evidence; real product-path effects: adapter-owned directories; module-specific requirements: Runtime Adapter profile directory and launch arguments, Runtime Settings runtime integration limits, Profile Core resource binding and lifecycle state transitions, Automation API route coverage and error codes.
- MP-084/A3: expected path: independent native Cookie jars across Stop and restart; negative and invalid inputs: conflicting/unsafe old directories; boundary cases: valid opaque IDs and existing paths; unavailable dependencies: explicit failure instead of false launch success; state transitions: running/stopped/restarted; rollback or cancellation: normal Stop and owned cleanup; error reporting: correlated API outcomes; observability: independent Cookie values and untouched rejected data; real product-path effects: packaged Chromium and composed Local API; module-specific requirements: Browser Storage persistence/isolation and sensitive data, Runtime Adapter process state/shutdown behavior and cleanup, no new product schema or top-level module.

Discoveries:

- MP-084/D1: Source-only inspection: Profile validation requires non-empty ID but does not define filesystem names. Composition currently appends the opaque ID directly to userDataRoot.
- MP-084/D2: Actual controlled Local API/owned-Chromium reproduction passes its defect assertion: Case-Owner and case-owner are distinct accepted Profiles, both launches return HTTP 202, and the second exports the first Profile's persistent synthetic Cookie after normal Stop (runtime/mp-084-directory-alias-red.log). This is a reproduced implementation/isolation boundary gap, unlike MP-083's disproven duplicate-switch storage hypothesis. Prior ordinary-ID isolation tests did not cover Windows filename equivalence.

Iterations:

- MP-084/I1: Planner by current agent: current user goal remains uninterrupted high-quality development with rigorous actual acceptance, following confirmation that the approved proxy resolves No Internet. Scope classification: new directory-ownership task distinct from MP-083 argument binding. File changes yes, semantic impact yes, track required yes because concrete path/persistence/migration behavior and tests may change. Workspace checked after 1260172: only pre-existing untracked .idea-to-code/. Governance and relevant Profile validation, native launch, composition, Browser Storage live operations and test helpers read. Product route: Automation API -> Profile Core -> Browser Bridge -> Runtime Adapter -> owned Chromium/Browser Storage. Execute a controlled two-Profile native reproduction before choosing a correction. Refine the implementation and existing-data plan from evidence before product edits. Validator and Reviewer must independently execute/check A1-A3 before Closer, with real product-path and supporting filesystem/source/functional types explicitly separated. Formal Desktop native control is unavailable and is not the entry point targeted here.

- MP-084/I2: Planner refinement by current agent from D2: replace direct ID filename mapping at the concrete Runtime Adapter boundary with a versioned internal namespace and SHA-256 keys over UTF-16 code units, preserving opaque IDs including non-scalar strings without Windows case/name aliases. Composition supplies configured roots and the existing Profile/root binding inventory, not filesystem rules. Keep explicit lower-level adapter userDataDir configuration as a distinct trusted entry. New native directories require ownership markers and reject linked/unowned namespace children. Retain existing unambiguous root-contained existing directories in place, claiming them only after all configured bindings exclude an alias owner; do not move/rewrite Chromium data. An existing ownership marker is authoritative, so new case-only Profiles get fresh internal directories. Ambiguous or linked existing paths fail safely without deleting data. Unsafe existing paths outside the root are never read/adopted: opaque IDs still get safe new directories with an explicit static launch notice, preserving any external browser data untouched rather than silently treating it as migrated. Add root/child/marker/concurrency functional tests and actual case-only/opaque-ID isolation, restart, existing preservation/conflict and notice coverage before acceptance. No native Chromium patch or fingerprint schema change is required.

- MP-084/I3: Implementer by current agent: added a Runtime Adapter-local directory allocator with canonical-root serialization, versioned namespace, exact UTF-16 hashed keys, bounded ownership markers and child-link checks. Composition passes root/binding inventory instead of joining Profile IDs into paths, maps only the typed safe directory failure, and preserves explicit adapter paths as a separate target. Unique safe existing directories stay in place and require inventory before adoption, while conflicts fail and unsafe existing candidates get a static notice without opening external browser data. Added functional opaque-ID/concurrency/existing/link/corruption/unavailable-root tests and actual API case-only/traversal-ID Cookie restart and genuine native existing-data fixture checks. Functional tests initially compared short Windows temp paths against canonical real paths incorrectly; corrected those expectations to realpath, and both functional cases pass. Product tests are being exercised as implementation checks before independent Validator acceptance. No native binary or fingerprint schema changed. Updated the existing Bridge design owner.

- MP-084/I4: Implementer refinement by current agent: implementation checks pass both actual API directory cases (runtime/mp-084-directory-product.log), including genuine persisted Cookie retention and two conflicting-owner rejections with unchanged native database bytes. Added missing-inventory, linked existing/target children, semantic wrong-owner, unknown namespace and root-alias filesystem coverage. Unsafe-path notices now remain visible on subsequent launches. Initial full repository run found only prohibited wording in the new public task record, corrected to current-data terminology without changing governance or acceptance. The refined 41-case directory/ledger supporting run passes (runtime/mp-084-refined-functional.log). Final independent full repository/product validation is still required after these refinements.

- MP-084/I5: Implementer review/refinement by current agent: a real-filesystem counterexample shows that checking only equal roots misses a second configured root plus parent-relative ID resolving to the same existing directory (runtime/mp-084-cross-root-red.log, expected rejection absent). Updated adoption inventory comparison to canonical actual directory paths across all configured roots, including a missing intermediate root normalized before launch. Inventory comparison inspects path metadata only and does not open external browser data. Supporting coverage now rejects the cross-root alias and preserves its files. Added an actual Local API negative launch using separate configured roots and a filesystem fixture to verify composition passes the complete binding inventory. Earlier full runs are not final acceptance for this refinement, so repeat repository and actual product validation before closure.

- MP-084/I6: Validator/Planner return by current agent: full reviewed repository/typecheck suite passes 248 cases (runtime/mp-084-reviewed-repository.log). The reviewed product run passes 13 of 14 cases, including all new directory and cross-root targets, but the existing corrupt-diagnostic-store cleanup request exceeds the helper's 10-second timeout (runtime/mp-084-reviewed-product.log). Isolated rerun passes its full native lifecycle/diagnostic/corrupt-store assertions (runtime/mp-084-diagnostic-timeout-isolation.log). No orphaned test main-browser process was found in the sanitized process inventory. These observations do not establish a product regression or a definitive resource cause. Scope refinement: bound cross-file native workload concurrency at two in the product test command, retaining existing timeout assertions and each file's concurrent multi-Profile coverage. This is a tracked validation-orchestration change, not product behavior or a relaxed acceptance condition. Repeat the full bounded suite before final acceptance.
- MP-084/I7: Implementer validation-orchestration return by current agent: product-runtime command now uses --test-concurrency=2 for its eight native test files. Per-file API assertions, 10-second request budget and multi-Profile cases are unchanged. No product code changed after the reviewed repository run. Final product evidence is still required.

- MP-084/I8: Validator by current agent: final product command with bounded cross-file concurrency passes all 14 cases without skips or failures (runtime/mp-084-bounded-product.log), including the earlier timeout target, approved-proxy HTTPS 200 and all native identity/graphics/display/control/Cookie regressions. The current implementation's repository/typecheck run passes 248 cases (runtime/mp-084-reviewed-repository.log). After adding explicit resolved-root containment assertions before the stopped-data fixture directory move, all three directory product cases pass again (runtime/mp-084-guarded-directory-product.log). A1 maps to the actual Cookie alias defect in D2 and passing case-only isolation/restart. A2 maps to exact-key/owner/concurrency/link/marker/unavailable-root functional evidence (runtime/mp-084-cross-root-green.log), actual root-confined parent-relative IDs and static notices, unique existing-directory retention, two ambiguous-owner rejections and separate-root API rejection. A3 maps to persistent independent jars across Stop/API restart, genuine native Cookie preservation in an in-place existing directory, byte-identical native database after rejected claims and unchanged supplied data. Existing-layout preparation is explicitly a filesystem fixture using stopped genuine native data, followed by real API/native execution, not a formal Desktop action. Explicit adapter directory requests are separately retained by existing native parser regression. All checks use the configured owned Windows runtime; other platform spelling/key checks are supporting evidence only. No product code changed after the reviewed repository run. git diff --check passes. Reviewer/Closer still required before completion.

- MP-084/I9: Reviewer by current agent after Validator I8: inspected allocator and full launch/composition diff against the actual test observations. Exact UTF-16LE keys and owner checks separate case/reserved/path-normalized IDs without changing Profile data; canonical root and child-link checks keep native allocation within the configured target. Unambiguous existing directories are retained rather than copied/moved, missing inventory/unknown markers fail, and all configured binding paths participate in adoption conflict detection across roots. Reviewed the cross-root counterexample remediation and separate actual API test, namespace lock cleanup and safe independent-process failure, marker bounds/exclusive creation, static error/notice privacy and trusted explicit adapter entry distinction. Composition supplies product data while Runtime Adapter owns concrete filesystem integration; Browser Storage retains Cookie/state ownership, Profile Core retains lifecycle, and Bridge/native fingerprint behavior is unchanged. Reviewed genuine native fixture setup, resolved-path move guards and byte-integrity rejection assertions without promoting fixture setup or API checks to formal Desktop workflow acceptance. Cross-file test concurrency is bounded, original request assertions are intact, and the earlier timeout remains recorded alongside isolated and final passing evidence. Design text now specifies UTF-16LE byte order. No blocker remains for A1-A3 on the configured runtime.

- MP-084/I10: Closer by current agent: reconciled Planner I1/I2, implementation I3/I4/I5/I7, actual counterexamples and Validator I6/I8 with Reviewer I9. All A1-A3 have current mapped actual product-path and supporting filesystem evidence. Original case-only Cookie sharing and the cross-root adoption gap are covered; existing native data is preserved in place and ambiguous claims retain unchanged data with explicit errors. The timeout run remains a recorded validation return, followed by passing isolated and bounded full execution. Mark this configured-runtime/API task Done; commit intent closeout. MP-078, MP-081 and the overall autonomous goal remain open for their separately recorded fingerprint/network/formal-UI requirements. No whole-project or formal Desktop completion is claimed.

Role Gates:

- Planner: Current agent recorded MP-084/I1/I2 goal, classification, acceptance matrix and real product route, then refined concrete ownership and validation orchestration from actual counterexamples.
- Implementer: Current agent recorded MP-084/I3/I4/I5/I7 allocator, root/binding DTO changes, safe failure/notice mapping, filesystem/product tests and bounded test orchestration without native/schema changes.
- Validator: Current agent recorded MP-084/I6 and MP-084/I8 real product-path validation for MP-084/A1 through MP-084/A3, 14 product cases, 248 repository checks and concrete existing-data/alias artifacts.
- Reviewer: Current agent recorded MP-084/I9 review of allocator boundaries, root/case/path alias handling, existing-data safety, safe errors, timeout evidence and formal UI coverage limits.
- Closer: Current agent reconciled MP-084/I10 Planner, Implementer, Validator, and Reviewer evidence for A1-A3 and bounded closeout while the overall development goal remains open.

Risks:

- MP-084/R1: Changing directory naming can silently abandon existing data unless existing ownership is handled explicitly.

Residual Risks:

- MP-084/RR1: Integration limitation: native acceptance targets the configured Windows runtime. Directory claim serialization is process-local and independent processes may receive a safe ownership error during an incomplete claim. Ambiguous pre-existing ownership requires explicit resolution because automatic assignment could disclose another Profile's data.

Validation:

- MP-084/A1: Passed. Real product-path Local API/MaskPilot Chromium browser observation artifact runtime/mp-084-directory-alias-red.log records distinct case-sensitive Profiles sharing a persistent test Cookie under the direct filename mapping. Browser observation artifact runtime/mp-084-bounded-product.log records independent jars for the same case-only IDs and the parent-relative ID across normal Stop/API restart/relaunch.
- MP-084/A2: Passed. Real product-path Local API browser observation artifact runtime/mp-084-bounded-product.log records root-confined opaque-ID execution, explicit non-adoption notice with unchanged external data, genuine native Cookie retention in the same existing directory, two conflicting-owner HTTP 503 outcomes and rejection through different configured roots. Supporting real-filesystem functional evidence in runtime/mp-084-cross-root-green.log covers key uniqueness, exact markers, same-process concurrency, short/canonical root aliases, links, corruption, unknown ownership and unavailable roots. Supporting filesystem checks and controlled existing-layout preparation are classified separately in MP-084/I8, with actual API/native launch or negative launch evidence above.
- MP-084/A3: Passed. Real product-path MaskPilot Chromium browser observation artifact runtime/mp-084-bounded-product.log records 14 passing cases including independent Cookie persistence, unchanged database bytes after rejected adoption, live Cookie archive/invalid-input/unavailable-state regression, native identity/display/graphics/control/diagnostics and approved-proxy HTTPS 200. Browser observation artifact runtime/mp-084-guarded-directory-product.log records all three directory cases with explicit resolved-root guards before controlled existing-layout preparation. The separately classified 248-case repository/typecheck and timeout-return analysis are detailed in I6/I8. No native data is moved by product code and no formal Desktop click acceptance is inferred.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- docs/engineering/00-project-charter.md
- docs/engineering/01-architecture-overview.md
- docs/engineering/02-module-boundaries.md
- docs/engineering/03-development-rules.md
- docs/engineering/04-testing-and-acceptance.md
- docs/engineering/chromium-bridge-architecture.md

Related Commits:

- `fix(runtime): isolate native Profile directory ownership MP-084` (type: closeout)

### MP-083 Protect runtime-owned Profile launch configuration

Status: Done

Primary Module: Runtime Adapter

Affected Modules:

- Runtime Settings
- Browser Bridge
- Browser Storage
- Automation API
- Diagnostics Center

Source:

- Maintainer-authorized continuation of unfinished isolation and runtime integrity work; current launch code appends allowed user-data-dir arguments after the owned directory.

Goal:

Verify the suspected storage override through actual product execution and prevent extra launch arguments from replacing runtime-owned Profile storage and native configuration bindings. Preserve supported configuration, normal persistence and module ownership.

Acceptance:

- MP-083/A1: Record an actual controlled Local API/owned-Chromium reproduction or disproof of extra-argument storage replacement, distinguishing implementation evidence from hypothesis.
- MP-083/A2: Runtime-owned user data directory, native configuration path and Profile marker cannot be replaced through extra launch arguments, including native platform spellings and custom allowlists. Supported unrelated arguments and the existing explicit remote-debugging-port workflow remain usable. Rejection occurs before process launch with an actionable error and no leaked managed configuration.
- MP-083/A3: Actual Local API launch/import/export/stop/relaunch and API restart preserve each Profile's persistent Cookies independently; rejected overrides do not mutate an existing browser directory. Regression checks and boundary review prove the change remains within runtime execution/policy ownership.

Validation Matrix:

- MP-083/A1: expected path: authenticated loopback API with two temporary Profiles and controlled persistent Cookies; negative and invalid inputs: no override baseline; boundary cases: sequential launch against a shared argument path; unavailable dependencies: owned Chromium must exist; state transitions: create/launch/import/stop/launch/export; rollback or cancellation: normal Stop and guarded temporary-root cleanup; error reporting: HTTP result and actual Cookie observations; observability: sanitized reproduction log without tokens or real browsing data; real product-path effects: actual Chromium storage; module-specific requirements: Browser Storage import, export, clear, persistence, isolation, invalid input handling, unavailable dependency feedback and sensitive-value handling through the existing product regression, with Profile ownership unchanged.
- MP-083/A2: expected path: generated runtime-owned bindings; negative and invalid inputs: reserved overrides and custom allowlist attempts; boundary cases: native prefixes, case, whitespace, separated values and benign lookalikes; unavailable dependencies: failure before child spawn; state transitions: rejected launch becomes failed without an active process; rollback or cancellation: managed configuration released; error reporting: explicit runtime failure and request correlation; observability: API errors and filesystem evidence; real product-path effects: native aliases rejected through composed launch; module-specific requirements: Runtime Settings argument filtering and runtime integration limits, Runtime Adapter launch arguments and process state, Browser Bridge owned input mapping and failure handling, Automation API route coverage/error codes and Diagnostics Center launch log evidence.
- MP-083/A3: expected path: independent persistent jars across normal Stop/relaunch and API restart; negative and invalid inputs: attempted replacement must not write the supplied path; boundary cases: two Profiles and supported debugging port; unavailable dependencies: formal Desktop native control host remains unavailable, API entry is the target here; state transitions: running/stopped/restarted; rollback or cancellation: normal Stop and owned cleanup; error reporting: correlated public API results; observability: Cookie values and storage artifacts in isolated test roots; real product-path effects: actual packaged Chromium and composed API; module-specific requirements: existing cookie metadata/archive/lifecycle regressions and runtime boundary tests.

Discoveries:

- MP-083/D1: Source-only inspection finds generated --user-data-dir before extraArgs and the default allowlist includes --user-data-dir=*. This was a hypothesis, not a confirmed Cookie isolation failure.
- MP-083/D2: Actual two-Profile probes did not reproduce storage replacement or Cookie leakage on the configured Windows browser (runtime/mp-083-owned-launch-red.log and runtime/mp-083-native-argument-observation.log). Both arguments reached Chromium but the shared test directory was not created. The first probe deliberately asserted the hypothesis and failed; it is not passing defect evidence. Local Chromium chrome/install_static/install_util.cc GetSwitchValueFromCommandLine returns the first canonical user-data-dir occurrence during early Windows initialization, explaining the observation. No Linux/macOS runtime claim is made.
- MP-083/D3: Actual native configuration replacement is reproduced: an authenticated Runtime Settings update with a custom allowlist permits --maskpilot-runtime-config pointing to a controlled alternate JSON. Profile launch returns HTTP 202 and the isolated native Browser Control reader observes the alternate UA instead of the bound fingerprint (runtime/mp-083-native-binding-red.log). This bypass of the owned configuration is the demonstrated implementation gap. Directory and marker guards enforce the same existing launch-ownership contract; they are not a claim of reproduced Windows storage leakage.

Iterations:

- MP-083/I1: Planner by current agent. Current request continues autonomous, evidence-based development after maintainer confirmation that the approved proxy resolves No Internet. Scope change classification: switch from accepted MP-078/I16 to a new runtime-isolation task, not a new session ID for the same fingerprint work. File changes yes; semantic impact yes; track required yes because launch/policy/tests and acceptance may change. Workspace checked: only pre-existing untracked .idea-to-code/ after a64fd2a. Required governance, relevant launch/settings/composition code and real cookie/product fixtures read. Product path: Automation API -> Profile Core -> Browser Bridge/Runtime Settings -> Runtime Adapter -> owned Chromium -> Browser Storage live cookie operations. First run a controlled reproduction; implement only an evidenced gap, then validate A1-A3 and review boundaries before Closer. Validation types: real product-path, supporting functional/fixture/source-only; no formal Desktop acceptance. No product edits precede this plan. Validator and Reviewer gates required, performed sequentially by the current agent.

- MP-083/I2: Planner refinement by current agent after actual probes: retain A1-A3, with A1 explicitly recording the disproven Windows storage hypothesis and reproduced native-config replacement. Implement a single platform-native switch-name parser inside Runtime Adapter; use it for existing scale ownership and reserved user-data-dir/maskpilot-profile-id/maskpilot-runtime-config protection. Keep Runtime Settings configurable allowlists and explicit debugging port behavior; allowlist permission cannot replace generated execution bindings. Add functional native spelling/lookalike coverage and real API rejection/cleanup plus two-Profile persistent Cookie restart coverage. No native source/binary, schema, module structure or Desktop behavior change is needed.

- MP-083/I3: Implementer by current agent: added a Runtime Adapter-local platform-native switch-name parser and reused it for the existing scale guard and three owned launch bindings. Rejected bindings raise RuntimeAdapterError before child spawn; the existing launch catch releases managed configuration. Runtime Settings filtering and supported requested ports remain unchanged. Added functional platform/name/lookalike tests and actual API native-alias rejection, supplied-path integrity, two independent native jars, supported arguments and normal Stop/API restart fixtures; included them in the product suite. Updated the existing Browser Bridge design owner without new documents or modules. No native source, binary or fingerprint schema changed. Implementation is ready for independent execution checks, not yet accepted.

- MP-083/I4: Validator return by current agent: supporting four functional cases pass. Initial repository run has one ledger-format failure; standalone affected-module/source fields were corrected and all 39 ledger checks then pass. Initial product run has nine passing cases, one failing new rejection assertion and one unavailable proxy-positive skip (runtime/mp-083-product.log). The failure proves rejection returns HTTP 503/failed state, but generic public launch handling loses the actionable owned-argument reason; do not weaken the acceptance assertion. Two-Profile native Cookie persistence/API restart/requested-port coverage passes. Resume implementation to retain a typed, static safe failure in existing Profile operation/launch-log evidence without forwarding arbitrary runtime exceptions; then repeat the full matrix with the approved test proxy configured only for the command. No completed delivery is claimed.

- MP-083/I5: Implementer return by current agent: added typed RuntimeLaunchBindingError with a static switch-name/removal message and code MP_RUNTIME_OWNED_ARGUMENT. Composition maps only this typed error into the existing Profile failure operation; generic exception sanitization and public launch responses stay unchanged. Actual API tests now require the actionable launch-log reason and absence of the supplied value, alongside rejection/cleanup. The corrected ledger format and final design description are current.

- MP-083/I6: Validator by current agent: final npm test passes typecheck and all 246 repository cases without failures/skips (runtime/mp-083-final-repository.log). Final npm run test:product-runtime passes all 11 cases without failures/skips using the approved proxy as command-local environment configuration (runtime/mp-083-final-product.log). A1 maps to the explicit Windows storage disproof and native-config replacement observations in D2/D3. A2 maps to 18 actual native-alias rejections with HTTP 503/failed Profile, safe switch/removal launch-log reasons, untouched supplied paths and released generated configurations; functional tests additionally cover native Linux/macOS spelling semantics and benign lookalikes without claiming execution on those platforms. A3 maps to actual simultaneous independent native jars, normal Stop/API restart/relaunch, requested debugging ports and unrelated arguments; existing actual native graphics, display, diagnostics, cookie archive/invalid-input/unavailable-state and public HTTPS proxy regressions also pass. git diff --check passes. This is real product-path API/native validation plus supporting functional/source/fixture evidence, not formal Desktop UI acceptance.
- MP-083/I7: Reviewer by current agent: independently reviewed final launch/composition diff, parser against configured Chromium base/command_line.cc and the separate Windows early directory parser, and the assertions/logs rather than implementation confidence. Reserved binding checks run before spawn and use a single native-name parser also covering the existing DPR guard. Runtime Settings retains filtering ownership; Runtime Adapter enforces concrete execution bindings; Profile Core still owns lifecycle/operation records and Browser Storage still owns Cookie operations. Composition recognizes only the static typed binding error, keeping supplied paths and arbitrary exceptions out of operation evidence. Real API negative cases prove rejection/cleanup and the supported path proves persistence/port compatibility. No native changes, new schema, module, documentation structure or fabricated Windows Cookie leakage. Reviewed source/fixture versus real-platform evidence and missing formal UI coverage; no blocker remains for A1-A3 scope.
- MP-083/I8: Closer by current agent: reconciled Planner I1/I2, implementation I3/I5, the failing Validator return I4 and final Validator I6/Reviewer I7. All A1-A3 map to passing evidence, including explicit disproof rather than a fabricated storage defect. Mark this bounded task Done; commit intent closeout. Broader directory-name ownership, other operating-system integration and formal Desktop controls are not represented as accepted by this task. The overall autonomous development goal and MP-078/MP-081 remain unfinished; this closeout does not claim whole-project completion.

Role Gates:

- Planner: Current agent recorded MP-083/I1 and I2 goal, classification, bounded acceptance matrix and actual product route before implementation, refining the storage hypothesis from concrete probes.
- Implementer: Current agent recorded MP-083/I3 and I5 native-name parsing, owned-binding guards, typed safe failure mapping, product tests and existing design-owner changes without native/schema changes.
- Validator: Current agent recorded MP-083/I4 failures and final I6 real product-path acceptance for MP-083/A1 through MP-083/A3, 18 native aliases, 11 product cases and 246 repository checks with concrete logs.
- Reviewer: Current agent recorded MP-083/I7 review of native parser behavior, actual counterexamples, module boundaries, failure privacy, persistence, cleanup and missing formal UI coverage.
- Closer: Current agent reconciled MP-083/I8 Planner, Implementer, Validator, and Reviewer evidence for A1-A3 and bounded closeout without a whole-project completion claim.

Risks:

- MP-083/R1: Additional native switch spellings can bypass textual checks; use the configured Chromium parser behavior and actual negative launches rather than one canonical spelling.

Residual Risks:

- MP-083/RR1: Integration limitation: actual native integration runs on the locally configured Windows runtime. Linux/macOS name parsing has functional supporting coverage only; broader filesystem directory-name ownership and unrelated native switches are outside this bounded task. No blanket runtime-isolation guarantee is inferred.

Validation:

- MP-083/A1: Passed. Real product-path Local API and owned MaskPilot Chromium browser observation artifact runtime/mp-083-native-argument-observation.log and runtime/mp-083-native-binding-red.log record no Windows storage replacement and actual native configuration replacement; the controlled alternate UA is observed through the isolated reader. The deliberate failing hypothesis assertion in runtime/mp-083-owned-launch-red.log is classified in D2, not counted as a passing defect reproduction.
- MP-083/A2: Passed. Real product-path Local API browser observation artifact runtime/mp-083-final-product.log records 18 rejected native binding variants, HTTP 503, safe switch/removal launch logs, unchanged supplied files/directories and released managed configurations. Supporting platform-name and benign-lookalike functional evidence is recorded in I6.
- MP-083/A3: Passed. Real product-path Local API and MaskPilot Chromium browser observation artifact runtime/mp-083-final-product.log records independent persistent Cookies across normal Stop/API restart/relaunch, supported requested debugging ports and unrelated arguments. Eleven API/runtime regression cases pass, including native fingerprint/diagnostic/graphics/display observations, Cookie archive/invalid-input/unavailable-state handling and approved-proxy public HTTPS 200. The separately classified 246-case repository/typecheck regression is detailed in I6. No storage migration or native schema changes occur.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- docs/engineering/00-project-charter.md
- docs/engineering/01-architecture-overview.md
- docs/engineering/02-module-boundaries.md
- docs/engineering/03-development-rules.md
- docs/engineering/04-testing-and-acceptance.md
- docs/engineering/chromium-bridge-architecture.md

Related Commits:

- `fix(runtime): protect owned Profile launch bindings MP-083` (type: closeout)

### MP-082 Execute bounded Browser Control on live Profiles

Status: Done

Primary Module: Automation API

Affected Modules:

- Profile Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Runtime Settings
- Persistence Infrastructure

Source:

- Maintainer requested continuous completion of independently actionable existing work with clear boundaries and rigorous product-path acceptance. MP-026/F1 explicitly defers real Runtime Adapter execution of its nine bounded actions.

Goal:

Replace the Local API Browser Control unavailable placeholder with the existing nine-action contract executed against running MaskPilot-owned Profile browsers. Preserve the approved Profile Core -> Browser Bridge -> Runtime Adapter path, carrier policy, diagnostics/audit ownership and sensitive-data boundaries. This API task does not establish formal Desktop UI acceptance or resolve the separately unverified window/network workflow.

Acceptance:

- MP-082/A1: The existing listPages, pageState, screenshot, navigate, waitForSelector, click, type, evaluateJson and listDownloads actions execute through actual Profile-owned MaskPilot Chromium. Public actions accept no raw CDP, executable or filesystem-path controls and expose no runtime-owned private paths or external browser attachment.
- MP-082/A2: Profile Core validates bounded product intent and live lifecycle; Browser Bridge produces a runtime-action ExecutionPlan respecting current allowed carriers and binding to the tracked launch/session; Runtime Adapter executes only that owned session and reports capability/connection failures explicitly.
- MP-082/A3: Invalid/unknown fields, unsupported actions, non-HTTP navigation, excessive input/output, invalid selectors, unavailable targets, stopped/crashed or mismatched sessions and timeouts fail explicitly. JSON evaluation is read-only with native side-effect rejection; input and screenshot operations preserve normal page behavior and isolation. Pending actions release connections and cannot report success after session shutdown.
- MP-082/A4: Token scopes protect every action and success/failure audit records survive service restart through the existing auditEvents dataset. Diagnostics Center owns audit records; typed text, evaluation expressions/results, screenshot bytes, cookie values and private paths do not enter audit/log persistence. Authorized API results retain the values the action is explicitly meant to return.
- MP-082/A5: Functional acceptance covers all nine actions through the real Local API launch/control/stop path, two Profiles, persistence/restart, failure and bounds cases. Existing fingerprint, Cookie, proxy/public-network and repository regression checks remain green; design/contract docs describe the final supported behavior and limitations accurately.

Validation Matrix:

- MP-082/A1: expected path: controlled page/list/state/navigation/input/screenshot/evaluation/download metadata through the nine existing actions; negative and invalid inputs: unknown action/raw protocol fields reject; boundary cases: default eligible owned page and absent page; unavailable dependencies: actual configured product executable and local controlled HTTP fixture; state transitions: native page state changes and download completion; rollback or cancellation: disconnect/stop releases pending work; error reporting: structured operation status without fake success; observability: HTTP result plus independent controlled page/server observations; real product-path effects: Local API -> Profile Core -> Browser Bridge -> Runtime Adapter -> owned Chromium, not a helper bypass; module-specific requirements: Automation API route coverage, schema validation, error codes, audit behavior and permission, Profile Core lifecycle state transitions, valid next actions and resource binding.
- MP-082/A2: expected path: typed Profile intent produces one bounded action plan; negative and invalid inputs: mismatched session/Profile/launch plan and disallowed CDP carrier reject; boundary cases: current settings versus already launched identity remain distinct; unavailable dependencies: absent runtime/control capability is unavailable; state transitions: stored and live session state must agree; rollback or cancellation: shutdown during action cannot commit success; error reporting: safe boundary/status messages; observability: action plan identity and sanitized carrier/runtime evidence; real product-path effects: each native command remains attached to its tracked product session; module-specific requirements: Browser Bridge ExecutionPlan, carrier selection, owned input mapping, unavailable carrier and failure handling, Runtime Adapter process ownership, launch, stop and status.
- MP-082/A3: expected path: bounded selector/navigation/input/JSON/screenshot/download operations; negative and invalid inputs: invalid URL/selectors/types/expressions, write-side effects, oversized payload and timeout; boundary cases: empty text, delayed/absent selector, full-page limits, JSON-only values, isolated regular download files; unavailable dependencies: no page/connection/API fails explicitly; state transitions: input changes actual controlled form state while failed reads do not mutate it; rollback or cancellation: session stop and connection close reject pending work; error reporting: no echoed secret inputs or private endpoints; observability: actual native state, controlled server requests and negative assertions; real product-path effects: two simultaneous owned product browsers prove isolation and native behavior; module-specific requirements: Runtime Adapter native command bounds, process ownership and cleanup, Browser Carriers carrier application evidence and failure handling, Runtime Settings policy validation, argument filtering and launch policy and path ownership.
- MP-082/A4: expected path: scoped request and sanitized durable action audit; negative and invalid inputs: missing/wrong scope and invalid action do not execute; boundary cases: authorized returned values versus persisted audit metadata; unavailable dependencies: audit store corruption/write failure is explicit; state transitions: audit survives restart and remains tied to Profile/request/action; rollback or cancellation: failed actions record failure without pretending rollback; error reporting: safe status/code only; observability: HTTP audit projection and ignored persisted-file inspection for secret absence; real product-path effects: actual Local API requests and restart; module-specific requirements: Automation API permission and audit behavior, Diagnostics Center audit event and evidence provenance and acceptance, Persistence Infrastructure read/write behavior, corruption handling, concurrent writes and data integrity.
- MP-082/A5: expected path: all acceptance IDs map to actual and supporting tests; negative and invalid inputs: network bad-proxy and existing runtime unavailable cases stay explicit; boundary cases: five existing product-runtime cases and new action matrix; unavailable dependencies: formal Windows control interface remains unavailable under MP-081 and is not substituted with API evidence; state transitions: current docs/source agree; rollback or cancellation: temporary Profiles/browsers/servers clean up; error reporting: exact failed acceptance item; observability: named test/log evidence; real product-path effects: configured owned build only, with approved proxy supplied via local environment and never committed; module-specific requirements: Automation API route coverage and schema validation, Profile Core lifecycle state transitions, Browser Bridge ExecutionPlan, Browser Carriers carrier application evidence, Runtime Adapter launch arguments, profile directory, process state and shutdown behavior, Diagnostics Center audit event and evidence provenance, Runtime Settings policy validation, argument filtering and launch policy, Persistence Infrastructure read/write behavior, migration, corruption handling, concurrent writes, recovery and data integrity.


Discoveries:

- MP-082/D1: Current-task preflight classifies a switch from accepted MP-078 tooling iterations to a new tracked delivery derived from MP-026/F1, not a new task for another session of MP-078. File changes yes; semantic impact yes; track required yes because this changes live API/runtime behavior, permissions and audit evidence. Workspace checked after commit 824e50e: no tracked changes; unrelated .idea-to-code preserved. Required governance, module boundaries, existing API definitions, Profile/runtime services, shared bounded connection helper and tests were read. Local product executable/source/build exist. The HTTP sidecar currently returns status unavailable with the original input, while RuntimeExecutionBridge has an unused generic control port. The public contract is a baseline definition, not proof of live actions.
- MP-082/D2: Browser Bridge's existing owner rule requires one ExecutionPlan per runtime action and owns carrier permission. Do not implement the placeholder by calling CDP directly from HTTP/composition or by reusing a launch bypass. Existing RuntimeControlRequest is referenced only by its unconfigured port and contract fixture; consolidate that internal placeholder around the bounded action plan rather than preserve a second planless product execution path. Profile Core must remain independent of execution modules; Runtime Adapter consumes Bridge contracts, not Profile Core imports.

Iterations:

- MP-082/I1: Planner by current agent: implement the bounded live action delivery against A1-A5 as one acceptance-linked execution item. Use a canonical typed product action/validation owned by Profile Core; Profile service checks lifecycle and invokes its runtime port. Browser Bridge maps that intent and current carrier policy into an owned session/launch-bound runtime ExecutionPlan; Runtime Adapter translates only the bounded plan using the shared loopback transport. Consolidate unused generic control placeholders and separate authorized result values from sanitized operational audit. Implement all nine existing actions with bounded reads, native input, read-only JSON evaluation, screenshot limits and isolated download metadata. Compose Diagnostics Center audit through the existing Persistence dataset, wire Local API scopes and remove the echoed-input unavailable placeholder. Inspect the locally configured Chromium protocol definitions and relevant primary implementation references before choosing native command semantics. Validate fixtures/negative inputs, then actual Local API product actions, isolation, stop/timeouts, audit restart/redaction and existing product/network regressions; update Bridge design and contract instructions. Current agent performs sequential Implementer, Validator, Reviewer and Closer gates; no additional agents are claimed.
- MP-082/I1: Implementation exploration: typed intent/validation, session-bound CDP plans, native actions, durable sanitized audit and Local API wiring now typecheck; supporting behavior fixtures pass. First real-product run fails at downloads, so no acceptance is claimed. Source inspection confirms BrowserHandler Disable resets overridden download policy when its debugging connection detaches; a short-lived setup connection therefore cannot own the download policy. Refine A2/A3 execution lifetime: retain one bounded browser-domain connection per owned runtime session for control/download policy, keep ordinary page/Cookie/diagnostic connections scoped, and release the retained connection on stop/process exit or failed opening. Reuse the shared transport rather than create another protocol client. The real product matrix must pass download isolation and shutdown cancellation after this refinement.
- MP-082/I1: Planner refinement after the second real-product run: retained connection fixes actual download metadata/isolation, but concurrent POST replay with the same idempotency key dispatches duplicate native clicks (three observed form submissions where two were expected; runtime/mp-082-control-product-second.log). Existing service only caches after completion. It also keys replay by operation and user key without Profile path/token, a candidate cross-Profile collision requiring its own real counterexample. Extend A3/A4 with exactly one in-flight execution per token/method/path/key and matching body, conflict feedback for changed bodies, independent Profile/token replay scopes and accurate per-request headers. Keep the existing process-local success cache semantics and do not claim durable exactly-once external effects. Implement the shared Automation API coordinator only after reproducing the scope collision, then rerun Browser Control and existing management API regressions.
- MP-082/I1: Scope-collision reproduction confirms the third real run returns profile-1's cached result for the same user key on control-profile-2 (runtime/mp-082-control-replay-scope-red.log). Implement scoped in-flight coordination for shared POST routing. Contract review also found the old unavailable route's result envelope disagrees with the already published per-action schemas and SDK examples. Follow those existing root action-data responses when replacing the placeholder; keep session/plan/carrier metadata internal, add the explicit screenshot data and JSON value schema fields, and update functional port fixtures to completed typed results. This is A5 contract synchronization, not a new public action or parallel API design.
- MP-082/I1: Boundary validation refinement: a broader native run passed policy isolation, Unicode input and input/result limits, but a pure infinite function expression hung the renderer despite the configured native timeout; an independent owned-runtime protocol probe also timed out after ten seconds, and an added Runtime.terminateExecution command did not recover it (ignored runtime/mp-082-eval-protocol-observation.log and runtime/mp-082-eval-watchdog-observation.log). Do not treat the timeout parameter as protection. Enforce the existing arbitrary-script prohibition with a bounded AST data-query subset, using exact-version MIT Acorn 8.19.0 (registry/version metadata inspected), and evaluate permitted queries in a native isolated reader world so page-defined getters/functions cannot enter the query scope. Reject functions, loops, constructors, assignments, dynamic access/callbacks and unapproved calls before browser execution; preserve ordinary DOM/native value queries and native side-effect rejection. Update A3/A5 contract descriptions and tests for the supported subset, isolated-world behavior and immediate rejected-code responsiveness. No Chromium source patch or invented claim of native timeout correctness is planned.
- MP-082/I1: Regression follow-up: the first full suite found two validation-record/fixture issues, not additional product failures: the new ledger entry omitted required Risks/Follow-up headings, and an actual Git apply fixture rewrote baseline content without refreshing its index stat cache, causing a timing-dependent native --index mismatch. Restored required ledger sections and refreshed only the disposable fixture index before its integrity snapshot. The focused 44-case ledger/toolchain run passes. Official native window-control inventory was rechecked after the environment transition and still reports missing native pipe/browser host; formal Desktop UI remains unverified.
- MP-082/I1: Implementer by current agent: completed canonical action validation/limits and Acorn AST data-query policy in Profile Core; explicit Profile lifecycle/runtime port; one current-policy, session/launch-bound Bridge plan per action; bounded owned Chromium execution of all nine actions; persistent browser control connection lifetime with scoped page/Cookie transport; native utility-world queries/locators and input; isolated download metadata; typed safe errors and post-stop ownership checks. Consolidated the unused planless control port around action plans rather than add a parallel path. Automation API now returns the declared root action data, exposes accurate schemas/limits, and coalesces in-flight replay with token/path/method isolation. Diagnostics Center owns strict audit serialization/projection and validated execution metadata; the facade persists started/final records before returning, and audit corruption fails closed with safe errors. Input/results never enter audit payloads. The native product run in runtime/mp-082-isolated-query-product.log passes all nine actions plus query isolation, malicious getter avoidance, policy, Unicode, size limits, downloads, replay isolation, stop cancellation and audit restart. Added actual execution evidence checks afterward; final combined validation and review remain required. Existing native carriers/fingerprint schema were not changed. Bridge design/matrix and standing concurrency/acceptance rules are synchronized; the exact production parser dependency is locked and no extra browser distribution is introduced.
- MP-082/I1: Final boundary refinement: actual native side-effect checking rejects Array.from(NodeList), so iterable conversion is explicitly excluded and tested as unsupported; native collection length reads provide the bounded query path. Do not remove the native guard to make unsupported calls succeed. Utility-world ownership, changed-fingerprint non-reapplication, decoded audit privacy (including escaped Windows paths), audit read corruption and execution metadata are now covered by the actual product matrix. A previous combined run passed 241 repository checks, six product cases and native rendering/worker/font flags; the expanded run caught the unsupported conversion before acceptance. Official Desktop entry startup passes with DOM readiness, while physical control/network-window interaction remains unverified under MP-081.
- MP-082/I1: Validator by current agent, after implementation refinements: real product-path final combined run passes all six cases without skips (runtime/mp-082-closeout-product.log), including the complete nine-action API case, native fingerprint diagnostics, page/worker GPU/Canvas, live Cookie isolation/persistence, unavailable-proxy failure and approved-proxy public HTTPS HTTP 200. A1 maps to actual nine-action results and native server/form/download observations. A2 maps to two Profiles, current CDP-only/disallowed policy, unchanged launched UA after fingerprint edits and validated audit execution IDs/carrier status. A3 maps to Unicode/empty/max text, JSON result bounds, full-page/viewport limits, invalid/covered/disabled/readonly targets, rejected arbitrary code/getters/iterable conversions, isolated malicious page globals/query overrides, in-flight wait stop and stopped runtime feedback. A4 maps to scope fixtures plus actual unauthorized HTTP, replay/concurrent/path isolation, explicit authorized Cookie/value returns, decoded persisted audit secret/path/image absence, pre-action corruption refusal, safe read errors and restart equality. A5 maps to 241 passing repository/typecheck/fixture/source checks (runtime/mp-082-final-expanded-tests.log), 40 later behavior/ledger checks (runtime/mp-082-closeout-governance.log), successful native flags (runtime/mp-082-final-native.log) and formal Electron entry startup with DOM readiness (runtime/mp-082-desktop-startup.log). Supporting fixtures prove token/in-flight/error-header ownership and stale/mismatched runtime rejection; they are not substituted for the actual API/browser path. Native timeout/terminate failures are retained as rejected-path evidence, not reclassified as pass. Formal native window clicks/network-window workflow remain outside this API delivery and unverified under MP-081 because the official control host is missing. No MP-082 acceptance ID remains unverified within the documented bounded query/API scope.
- MP-082/I1: Reviewer refinement returned to Implementer: restrict replay error-body request-ID rewriting to failing HTTP responses, keeping successful action payloads untouched. The coordinator's successful/error paths and caller/resource isolation require focused revalidation after this small change; no native action, parser, fingerprint or audit schema behavior changes.
- MP-082/I1: Implementer/Validator return from review: applied the error-response-only refinement and reran 11 focused Automation API/service/behavior checks (runtime/mp-082-review-refinement.log), all passing. Native/control behavior and the successful action data shapes exercised by the six-case product run are unchanged; failure coalescing still returns each caller's request ID. No supporting test is relabeled as new native evidence.
- MP-082/I1: Reviewer by current agent after Validator: reviewed the final module/data-flow diff, canonical input limits, AST query policy and escape cases, current-policy action plans, real-owned process/session lookup, loopback endpoint checks, connection open/release paths, default isolated-world access policy, audit constructor/projection and result-versus-audit separation. Confirmed native source defaults isolated worlds to no universal access. Actual tests cover changed user-observable paths, independent form/download observations, ownership/policy failures, decoded private-data absence, restart and current native regression. No generic CDP, alternative browser, new architecture module, schema migration or fingerprint acceptance promotion is introduced. The single dependency is exact-version Acorn with a small reviewed lockfile change; official Desktop startup still loads successfully. Earlier Git fixture refinement only refreshes its disposable index and leaves user checkouts unchanged. No blocker remains within A1-A5. Residual limits are the explicit query subset/conservative native rejection, process-local replay, uncertain page effects and separately missing formal UI host.
- MP-082/I1: Current-task preflight and Reviewer return: resumed workspace/diff inspection confirms the pending API delivery remains tracked (file changes yes, semantic impact yes, track required yes). An actual 20-request service probe produced only three distinct default request IDs because the default uses milliseconds. Extend the existing A4 per-request identity validation to generated IDs; replace only the default factory with UUIDs, preserve explicit caller IDs and injected factories, then repeat functional/API and repository validation before final review. Existing native ownership, audit privacy and real product-path evidence remain required.

- MP-082/I1: Implementer return: replaced the default millisecond request ID with a UUID while preserving explicit IDs and injected factories; added concurrent default-ID and compatibility assertions. Validator return: runtime/mp-082-final-gates-tests.log records 241 passing repository/typecheck tests; runtime/mp-082-final-gates-product.log records six passing real product-path cases with zero skips, including approved-proxy HTTPS 200. Reviewer return: checked the small factory change and functional assertions; no payload/audit/ownership regression or unresolved acceptance gap remains within MP-082/A1 through MP-082/A5.

- MP-082/I1: Closer by current agent: reconciled the recorded Planner, Implementer, Validator and Reviewer gates, MP-082/A1 through MP-082/A5 matrices and the five acceptance evidence mappings. All API-scoped acceptance items pass actual product-path and supporting checks; no item is unverified in this task. Commit intent is closeout for MP-082 only. The query subset, process-local replay and uncertain external side effects remain explicit residual limits; MP-081 formal Desktop/window networking remains In Progress and is not closed by this API evidence.

Role Gates:

- Planner: Current agent planned MP-082/I1 goal, tracked classification, acceptance matrices, module/product-path ownership and real/supporting validation after source/contract review and before product edits.
- Implementer: Current agent implemented the MP-082/I1 source/test changes and recorded actual failures/refinements before final validation. Profile intent, Bridge action plans, owned native control, query isolation, scoped replay, safe durable audit and contract/design synchronization are implemented; no completion claim follows from this gate.
- Validator: Current agent completed MP-082/I1 real product-path validation against MP-082/A1 through MP-082/A5, with actual Local API/product Chromium evidence, supporting negative/permission/concurrency fixtures, native regression, source/typecheck and startup evidence. See the five acceptance evidence mappings; formal UI evidence remains explicitly outside this API task.
- Reviewer: Current agent reviewed MP-082/I1 boundaries, scoped replay and generated request identity, query isolation and native behavior, safe durable audit, diff scope and acceptance coverage after actual validation, including the final refinement return. The current agent performed this review; MP-081 formal Desktop acceptance remains separate.
- Closer: Current agent reconciled Planner, Implementer, Validator and Reviewer records and MP-082/I1 evidence, full acceptance mapping and actual product results against the testing owner. MP-082 is Done within its documented API scope, with no unverified acceptance item; related MP-081 formal Desktop and broader MP-078 fingerprint work retain their own statuses.

Risks:

- MP-082/R1: Native page actions can take effect before an uncertain transport/cancellation failure; responses and audit must not imply rollback.
- MP-082/R2: Internal input, evaluation and screenshot data must remain outside persisted audit/projections while authorized action data stays usable.

Residual Risks:

- Query/replay limitation: JSON evaluation supports the documented bounded native-read subset and conservative native rejection; arbitrary scripts, callbacks and main-world application globals are unsupported. Replay caches are process-local and do not promise durable exactly-once external effects.
- External side-effect risk: runtime actions can mutate external page state and cannot promise rollback; failure and cancellation must be reported accurately.
- Browser control is an API acceptance target. The separate MP-081 formal Desktop UI/network-window workflow depends on the currently unavailable native control host; this delivery cannot close that task.

Validation:

- MP-082/A1: Passed. Real product-path Local API -> Profile Core -> Browser Bridge -> Runtime Adapter -> MaskPilot Chromium executed all nine actions. Browser observation artifact runtime/mp-082-final-gates-product.log records native input effects, readable page state, PNG dimensions, JSON values and completed download name/size metadata. Independent controlled server/form observations establish actual effects.
- MP-082/A2: Passed. Real product-path Local API exercised two owned Profiles, current CDP-only and disallowed carrier policy, and unchanged native UA after editing the stored fingerprint. Browser observation artifact runtime/mp-082-final-gates-product.log records session/action/launch evidence and the runtime-status transition from running to stopped with no stale success. Supporting ownership fixtures are recorded in MP-082/I1.
- MP-082/A3: Passed. Real product-path Local API exercised Unicode/empty/maximum input, JSON and screenshot bounds, invalid/covered/disabled/readonly selectors, rejected arbitrary code, isolated malicious page getters/query overrides, download isolation and in-flight stop cancellation. Browser observation artifact runtime/mp-082-final-gates-product.log records all six successful cases and explicit unavailable-runtime responses; the bounded query/native-read limitations remain documented.
- MP-082/A4: Passed. Real product-path Local API exercised unauthorized requests, concurrent and per-Profile replay effects, safe execution evidence, audit corruption refusal, decoded secret/path/image absence and audit equality after restart. Browser observation artifact runtime/mp-082-final-gates-product.log records native click counts and durable safe audit. Additional request-identity and token cases are detailed separately in MP-082/I1.
- MP-082/A5: Passed. Real product-path regression through MaskPilot Chromium passed all six API/runtime/Cookie/graphics/network cases in runtime/mp-082-final-gates-product.log, including approved-proxy HTTPS 200 and the separately intentional unavailable-proxy error. Browser observation artifact runtime/mp-082-final-native.log reports native Canvas/Float/WebGL/Fonts/Worker status ok. The separately classified 241-case repository/typecheck regression is detailed in MP-082/I1. UI artifact load result MASKPILOT_DESKTOP_SMOKE_OK in runtime/mp-082-desktop-startup.log establishes entry startup/DOM readiness only; the separate MP-081 native interaction dependency is outside this API acceptance.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- docs/engineering/02-module-boundaries.md
- docs/engineering/03-development-rules.md
- docs/engineering/04-testing-and-acceptance.md
- docs/engineering/chromium-bridge-architecture.md

Related Commits:

- `feat(automation): execute bounded live browser control MP-082` (type: closeout)


### MP-081 Complete live Profile cookie operations

Status: In Progress

Primary Module: Browser Storage

Affected Modules:

- Browser Storage
- Profile Core
- Fingerprint Core
- Proxy Core
- Runtime Settings
- Runtime Adapter
- Automation API
- Desktop UI
- Persistence Infrastructure
- Governance

Source:

- Maintainer requested continuous completion of all independently actionable unfinished work, without routine decision or permission pauses.

Goal:

Complete isolated live Cookie import/export/clear through existing Profile-owned runtime sessions and the formal Desktop storage controls, including the reproduced Profile-binding, Stop-persistence and default-network prerequisites. Preserve archived snapshots and storage bindings, validate input before browser mutation, isolate Profiles, and keep cookie values out of public projections and operational evidence. Clear in this task affects cookies only; other storage areas must fail explicitly until their own implementation exists.

Acceptance:

- MP-081/A1: Shared bounded internal CDP transport supports existing diagnostic snapshots and live cookie operations through a currently running owned Profile session, validates loopback endpoints, and releases sockets/timers on success, failure and timeout.
- MP-081/A2: Browser Storage validates complete cookie batches before mutation, imports/exports actual browser cookies including HTTP-only/secure/SameSite/expiry semantics, and rejects invalid fields or unsupported clear areas without modifying the browser or archived snapshots.
- MP-081/A3: Authenticated Local API live import/export/clear reaches Browser Storage through Profile-owned running sessions, preserves Profile isolation, reports stopped/unavailable runtime explicitly, and retains references and archived snapshots across clear, failure and restart. Secret values remain limited to authenticated per-resource snapshot reads and explicit Cookie export; collection projections and diagnostics remain redacted.
- MP-081/A4: Formal Desktop live-cookie controls use the selected Profile's storage binding, expose import/export/clear results and failures, preserve editable snapshot/focus state, and pass real pointer/keyboard interaction plus actual product browser verification.

- MP-081/A5: Creating a Profile preserves all existing resources, reuses selected shared Fingerprint/Proxy records without overwriting them, and allocates separate Profile-owned Browser Storage and Runtime Settings unless an existing unowned settings default is explicitly selected. Duplicate/colliding ownership fails explicitly, including concurrent inserts, before replacing existing records.

- MP-081/A6: Seeded Profiles use direct mode unless explicitly configured, positive public-network acceptance uses an approved session-configured proxy and actual product-browser HTTP/document evidence, and deliberate proxy failure is isolated and labeled as negative evidence.

Validation Matrix:

- MP-081/A1: expected path: Profile launch plan owns session and bounded internal CDP transport; negative and invalid inputs: foreign listeners malformed payloads and protocol errors reject; boundary cases: missing pages do not prevent browser-level cookie access; unavailable dependencies: missing adapter or stopped process reports unavailable; state transitions: session liveness is checked before operation; rollback or cancellation: timers and sockets close on command completion and failure; error reporting: no raw cookie data is included in transport failures; observability: actual product-browser cookies and diagnostic snapshot regression; real product-path effects: actual MaskPilot Chromium launched by Local API Profile Core Bridge and Runtime Adapter; module-specific requirements: Runtime Adapter launch arguments environment profile directory process state shutdown crash timeout product executable path handling cleanup and bounded transport.
- MP-081/A2: expected path: validated complete Cookie batch maps to native cookie commands; negative and invalid inputs: invalid names values dates URLs domains flags and unsupported clear areas fail before mutation; boundary cases: session versus persistent expiry and HTTP-only cookies remain accurate; unavailable dependencies: no live runtime port fails explicitly; state transitions: imported cookies become browser-observable and clear removes only live cookies; rollback or cancellation: validation failure leaves browser and archived data intact, protocol partial failure remains explicit; error reporting: field paths identify invalid rows without echoing values; observability: export fields and browser request headers; real product-path effects: product browser serves imported cookies and no longer serves them after clear; module-specific requirements: Browser Storage import export clear persistence isolation invalid input handling unavailable dependency feedback sensitive-value redaction.
- MP-081/A3: expected path: existing token/scopes guard live operations and explicit secret export; negative and invalid inputs: missing token insufficient scopes wrong bindings and stopped runtime reject; boundary cases: two launched Profiles retain different cookies; unavailable dependencies: crashed browser and unavailable storage ports are explicit failures; state transitions: clear preserves reference and snapshots before and after restart; rollback or cancellation: unavailable runtime never deletes persisted metadata; error reporting: structured status code request ID and operation reason; observability: HTTP responses redacted projections and persisted snapshot counts; real product-path effects: Local API operates on actual running product Profiles; module-specific requirements: Automation API route coverage structured errors token scopes idempotency and audit, Persistence Infrastructure read/write migration corruption handling concurrent or repeated writes recovery and data integrity, Browser Storage import export clear persistence isolation invalid input handling unavailable dependency feedback sensitive-value redaction.
- MP-081/A4: expected path: user selects Profile and imports editor rows exports browser cookies or clears live cookies; negative and invalid inputs: malformed editor JSON and stopped Profile show errors; boundary cases: focus and unsaved snapshot edits survive unrelated refresh; unavailable dependencies: live controls explain the running-Profile requirement; state transitions: selected Profile browser cookies change without deleting local archives; rollback or cancellation: errors retain editor input and snapshot; error reporting: visible action feedback with no fake success; observability: formal user pointer action and actual browser cookie contents; real product-path effects: formal Electron entry to authenticated Local API Browser Storage and Runtime Adapter; module-specific requirements: Desktop UI control inventory click-level interaction matrix input and focus matrix component consistency formal entry-point validation, Browser Storage import export clear persistence isolation invalid input handling unavailable dependency feedback sensitive-value redaction.

- MP-081/A5: expected path: Profile creation preserves selected resources and allocates distinct owned bindings; negative and invalid inputs: duplicate Profile IDs and foreign Storage or Settings IDs reject without replacement; boundary cases: simultaneous conditional creates cannot both replace a key; unavailable dependencies: persistence faults remain explicit; state transitions: existing Profile binding stays unchanged after creating another; rollback or cancellation: validation rejects known ownership collisions before resource writes; error reporting: duplicate or ownership error names the conflicting resource without secrets; observability: original record values and owner IDs after create and restart; real product-path effects: formal Profile Create followed by live Cookie operations on the original Profile succeeds; module-specific requirements: Profile Core profile data resource binding lifecycle state transitions and launch-intent boundaries, Fingerprint Core schema defaults validation existing-data preservation migration impact and browser-observable diagnostics plan, Proxy Core binding behavior failure feedback and proxy schema, Runtime Settings policy validation settings persistence default behavior and runtime integration limits, Persistence Infrastructure read/write migration corruption handling concurrent writes recovery and data integrity.

- MP-081/A6: expected path: configured approved proxy loads a public diagnostic page in the product browser with HTTP 200 and no browser error; negative and invalid inputs: a deliberately unavailable loopback proxy fails in a separate headless negative case; boundary cases: local echo and shell checks are supporting evidence only for public connectivity; unavailable dependencies: absent approved proxy configuration skips only the named external-network case with a concrete reason; state transitions: seeded direct configuration becomes explicitly configured HTTP proxy through the existing management path; rollback or cancellation: isolated app data and browsers are stopped after verification; error reporting: actual navigation error and response status are retained; observability: public document response valid exit IP and formal browser screenshot; real product-path effects: formal Electron Profile Start to actual MaskPilot Chromium public-page load; module-specific requirements: Proxy Core proxy schema check behavior binding behavior failure feedback and browser network exit evidence, Runtime Adapter launch arguments profile directory process state shutdown behavior product executable path handling, Desktop UI formal entry-point validation control inventory click-level interaction matrix input and focus matrix component consistency, Governance feedback audit and positive/negative evidence separation.

Discoveries:

- MP-081/D1: Current-task preflight after maintainer steering: continue the latest development objective as new tracked Cookie workflow work; file changes yes, semantic impact yes, track required yes. Workspace is clean except unrelated .idea-to-code history. Required governance, module ownership, existing storage service/repository, Local API placeholders, renderer controls, runtime transport and tests were read. Existing live routes are placeholders and renderer disables them. Browser Storage clear currently deletes snapshots and references before runtime confirmation, an actual source-grounded ownership/error-boundary defect. Runtime Adapter will own native commands and reusable bounded transport, Browser Storage owns validation/action semantics, Profile Core remains the session-management entry, composition wires existing ports, Desktop UI only renders and invokes projections. No new module or engineering document is needed. Local product Chromium and Electron exist. Validation types: real product-path API/browser/header and formal Desktop interaction; fixture-only invalid inputs/transport/state faults; source-only ownership/governance; manual inspection of actual UI when needed. The current agent will perform all five role gates sequentially. Commit intent is closeout after all four acceptance items pass.

- MP-081/D2: Maintainer reiterated evidence-grounded changes, exhaustive regression and synchronized docs. Continue the current task without new product scope. First integration checks exposed the API boundary test rejecting a direct Runtime Adapter error import; preserve that guard and translate runtime faults through the existing API-owned unavailable error in composition. Preserve the existing authenticated detail-read contract needed by the editable snapshot UI; the secret-exclusion assertion targets collection projections and diagnostics rather than silently changing authorized snapshot editing. Core validation and real product tests remain the acceptance source, not implementation confidence.

- MP-081/D3: Real product validation reproduced persistent native Cookies disappearing after Stop and relaunch. The adapter currently terminates the process directly, preventing the browser from reliably flushing its Cookie database. Extend A3 persistence validation to native persistent Cookie reload and use bounded browser-owned graceful shutdown before the existing force-stop fallback. This is a reproduced runtime/persistence gap within the live Cookie workflow. The formal keyboard helper also targeted an editor field below the visible viewport; add scroll/geometry/focus evidence to the helper rather than changing product input behavior from that harness failure. No completion claim has been made for this task.

- MP-081/D4: Scope expansion for a reproduced A3 prerequisite: the formal Create wizard submitted browser-storage-1/runtime-settings-1 for a new Profile, and persisted metadata proved seedProfileResources reassigned the first Profile's Storage owner to the new non-running Profile. Runtime status of profile-1 stayed running but live Cookie resolution found the new owner. Add A5 and local I2 for Profile/resource ownership: generate distinct owned IDs, reuse selected existing Fingerprint/Proxy data without resetting it, validate foreign ownership before allocation, and make new-record insertion conditional under the existing Persistence Infrastructure lock. This is an implementation/test gap found by actual formal-path validation before current-task completion. No new product capability or module is introduced.

- MP-081/D5: User-feedback audit and current-task preflight: maintainer observed No Internet in opened product browser windows and questioned acceptance; maintainer then supplied an approved HTTP proxy endpoint through session input. Stop feature edits and audit validation first. Claimed validation: previous formal smoke passed Start/Stop/WM_CLOSE, current-page diagnostics and a deliberately unavailable-proxy navigation; actual Cookie positive traffic used local HTTP echo pages. User-reported failure: visible product pages showed No Internet, contradicting an impression of normal public-network acceptance. Actual reproduction path: formal Electron -> seeded profile-1 -> bound HTTP proxy at loopback port 18080 -> product Chromium navigation to an external URL -> ERR_PROXY_CONNECTION_FAILED assertion in probeProfileBrowserNetwork. Source and isolated persisted metadata confirm the seeded HTTP proxy; the smoke passed by expecting that failure. Gap classification: implementation gap in the seeded default (a knowingly unavailable endpoint), test gap in positive public-network coverage, and completion-report scope ambiguity; no public-network success was proven by local echo or negative assertions. Governance update needed: yes, clarify positive versus negative network evidence in the acceptance owner document without changing policy anchors or module ownership. Product work resume condition: audit recorded, owner acceptance rule updated, and a real product-browser run through the approved session-configured proxy records the actual navigation response, document and error state. The default must become direct unless explicitly configured; deliberate proxy failure stays a separately labeled negative test. File changes yes, semantic impact yes, track required yes under existing MP-081 scope expansion. Private/local proxy configuration must remain environment or local data, not a committed machine endpoint.

- MP-081/D6: Feedback-audit outcome: the approved session proxy returned supporting shell HTTP 200. An actual isolated Local API Profile launch through Browser Bridge/Runtime Adapter/MaskPilot Chromium loaded a public document with responseStatus 200, readyState complete and no navigation error; the first command still rejected a stale body-text assertion after the public page content changed, and that command was not represented as passing. A second real product run to an IP diagnostic endpoint passed HTTP 200, complete document, valid IP JSON and no browser error, with raw JSON and PNG artifacts under runtime. The acceptance owner document now separates positive public access, local echo and intentional failure, and rejects intentionally unavailable seeded defaults. Audit resume conditions are satisfied. Resume product work under A6: remove the hardcoded unavailable seeded endpoint, configure positive formal/network tests from session environment, retain the negative case headlessly and record exact scope in the handoff. The user-provided endpoint remains local/session configuration and will not be committed.

- MP-081/D7: I2 Planner clarification: the existing Create wizard offers No proxy and Browser Bridge already accepts mode none, but Proxy Core previously could not represent that configuration. Represent the existing user choice as a direct Proxy Core record with empty endpoint, map it to the existing none mode, and avoid endpoint checks that would fabricate proxy evidence. Bootstrap test configuration is separate from product defaults. Validate direct/HTTP invalid combinations and no-checker invocation for direct mode. This closes an existing visible choice mismatch rather than introducing a new top-level concept.

- MP-081/D8: I2 contract review found RuntimeSettings.profileId is optional, so ownership rejection must apply only to Profile-owned settings. Preserve reuse of an unowned defaults record without assigning or resetting its owner; add an explicit existing-schema compatibility case. Browser Storage remains Profile-owned. This narrows the in-progress implementation to the existing contract and avoids inventing a restriction on global defaults.

- MP-081/D9: Real product Cookie roundtrip validation added a host-only __Host-prefixed Cookie. Import succeeded, but importing the exported batch returned HTTP 400 because the native export mapper converted every native host into a Domain attribute. This loses host-only semantics and makes __Host exports invalid. Correct native protocol translation to use the existing Cookie url field for host-only cookies and retain domain only for domain-scoped cookies, then repeat actual export/import/header/clear/persistence validation. This is an A2 implementation gap, not a new Cookie feature or schema key.

- MP-081/D10: Final formal validation reported a bounded Page.captureScreenshot timeout at the native public-network stage rather than a networking failure. That run is not passing evidence. Activate the observed page before taking its view screenshot, retain the timeout and HTTP/document assertions, and rerun the full formal path. The formal harness is also being aligned with closest-user-action requirements: real mouse controls and keyboard select-all/backspace replace older DOM click/value assignments. This changes validation mechanics, not product configuration or fingerprint observables.

- MP-081/D11: Current-task preflight after context transition confirms continuation of MP-081 and the No Internet feedback audit, not a new feature task. File changes yes, semantic impact yes for validation, tracking remains required. Workspace and relevant diffs, authoritative governance and affected formal entry were reviewed. The latest physical-input formal run again timed out after the configured-proxy Start click while persisted Profile state stayed stopped; it is not passing evidence. This does not establish a runtime launch failure. Refresh I1/I3 validation mechanics first: activate the renderer before measuring, settle scrolling, assert the actual pointer hit target, and persist HTTP/document observations before screenshot collection. Product edits remain stopped until the failure is classified from those observations. Required Validator, Reviewer and Closer evidence will be refreshed after a passing equivalent formal path.

- MP-081/D12: Focused formal-entry reproduction classified a validation gap: the bound Fingerprint resource action opens an edit drawer, but the old New Template check used a synthetic DOM click behind that drawer and accepted any matching name. Physical hit testing correctly reported an input label covering New Template. Earlier evidence did not prove separate-template creation. Close the actual resource drawer before New Template, assert a distinct new ID and unchanged original Fingerprint, and retain hit-target guards for every physical click. A first settling experiment using animation frames timed out in a background renderer and was not accepted; bounded timer settling replaces it. Governance update needed: no, the acceptance owner already requires closest-user interaction and actual state effects; enforce the existing rule in the formal harness. Resume condition is a passing corrected formal path, without inferring a product-code defect from the harness mistake.

- MP-081/D13: The next physical run rejected a Cookie control because elementFromPoint returned no target after the settling delay. This observation alone does not establish whether asynchronous rendering, scrolling or clipping caused the geometry mismatch. Keep browser scrolling, geometry measurement and hit testing in one synchronous renderer evaluation after connecting/activating the page; the forced layout read supplies current coordinates without a background animation/timer dependency or a stale pre-connection rectangle. This is validation-tooling repair under I1/I3, not passing evidence and not proof of a runtime defect. The current source-only regression run passed all 226 tests; equivalent formal-path validation remains required.

- MP-081/D14: Independent pointer-event instrumentation proved that a planned Stop click reached profile-readiness instead of the button, so the ensuing timeout cannot establish a runtime Stop defect. A focused formal-entry experiment could not activate the owned native window and its animation-frame evaluation timed out. The installed native window helper returned `Computer Use native pipe is unavailable` on the initial call, retry and post-reset retry; the alternate supported inventory also returned no apps/browsers and explicit native-pipe/browser-host errors. Classify the remaining formal-input failure as a validation/environment gap, not a proven product implementation defect. Stop native input attempts, remove the unsuccessful activation workaround, retain actual hit testing and separate-template assertions, and add bounded interactive-frame preflight plus an overall deadline. The acceptance owner now documents this concrete prerequisite. Earlier synthetic/mixed-input formal results remain historical supporting evidence and do not close MP-081/A4 or the formal part of MP-081/A6. Resume their acceptance when a visible rendering desktop and functioning native window-control host are available. Independent API/native-browser and source work may continue without promoting those items.

- MP-081/D15: Resumed feedback audit for the maintainer's report of "No Internet": claimed validation was positive Local API/browser HTTPS access, while formal Desktop evidence was already withdrawn in D14. The exact visible window/Profile has not been identified or reproduced because the supported native window-control host is unavailable. Re-ran the actual owned product browser with the approved environment-only proxy: the positive HTTPS diagnostic document returned HTTP 200, complete readiness, valid IP and no browser error; separate unavailable-proxy negative returned ERR_PROXY_CONNECTION_FAILED (runtime/network-feedback-recheck.log, two passing tests, no skips). Manual inspection of runtime/product-network-positive.png shows the IP JSON document. Gap classification: environment/validation gap for the specific formal window; no additional product defect is established by this retest. Governance update needed: no, the existing positive/negative and user-path-equivalence rules already require this distinction. Product work resume condition: independent API work may continue from the passing actual API path, while MP-081/A4 and formal MP-081/A6 remain unverified until a functioning supported window host permits equivalent Profile/Proxy/Start/navigation checks. Do not present this retest as fixing the maintainer's visible window.

- MP-081/D16: Maintainer now confirms that "No Internet" disappears after using the proxy. Validation type: manual inspection reported by the maintainer, combined with the independently passing actual product-browser public HTTPS HTTP 200 evidence. The reported connectivity symptom is resolved with the approved proxy; no new Profile identification or product-code change is needed for that feedback. This confirmation does not describe the missing physical Desktop control inventory, resource-editing flow or full Proxy/Start click sequence, so it does not fabricate the remaining formal A4/A6 interaction evidence. Latest official inventory still returns unavailable native pipe/browser host. Two ad-hoc Python local probes were also distinguished from product results: inherited proxy gives 503 without Local API metadata, direct loopback gives the expected 401/request ID, and the verified Node client returns authenticated 200. The idle task-owned helper was stopped and its old temporary token expired. Direct-loopback development and intermediary-error acceptance rules now prevent repeating that tooling mistake.

Iterations:

- MP-081/I1: Planner by current agent: implement A1 through A4 as one acceptance-linked workflow item. Extract internal bounded CDP client from browser observation transport; add neutral runtime cookie operations and active-session resolution; validate complete Cookie batches in Browser Storage and preserve archives on clear; replace API placeholders with composition ports; enable selected-Profile live controls with actual export feedback; test fixtures, real two-Profile native Cookie paths, stopped/error/archive behavior, restart and formal pointer/keyboard UI controls. No arbitrary CDP API or non-cookie storage clear will be exposed. Chromium's official Storage/Network protocol definitions were consulted for cookie commands and session expiry mapping; actual product binary behavior remains acceptance evidence.

- MP-081/I2: Planner by current agent: A5 addresses the exact formal-path resource collision in D4. Implement conditional record insertion in the existing persistence repository, preserve shared resources during Profile allocation, guard owned Storage/Settings IDs, and generate per-Profile owned IDs in the existing wizard. Validate concurrent same-key rejection, unchanged original records, explicit duplicate/foreign-owner errors, selected shared-resource reuse, and formal Create followed by original-Profile live operations. Then perform separate Validator, Reviewer and Closer gates for I2 before I1 closeout.

- MP-081/I3: Planner by current agent: A6 and D5/D6 define the feedback-driven network acceptance item. Separate an always-headless unavailable-proxy negative case from an environment-configured approved-proxy positive case, remove unavailable product defaults, preserve formal user Profile Start and Proxy configuration, and assert HTTP 200, complete document, real public IP and no browser error. Keep endpoint values outside committed code. Record governance and validation audit evidence before resuming feature work, then perform Implementer, Validator, Reviewer and Closer gates for this item.

- MP-081/I2: Implementer by current agent: added conditional insertion to memory/file persistence under existing write locks; Profile Core rejects duplicate IDs and composition validates resource ownership before allocation. Selected Fingerprint/Proxy records are reused without resetting their data, Storage/Settings references reject foreign ownership and new inserts cannot replace existing records. The Create wizard generates distinct owned IDs while name edits preserve existing bindings. Proxy Core represents the existing no-proxy choice as direct and maps to the existing none Bridge mode without endpoint checks. Source tests and executable race/resource tests cover these boundaries, and owner/design docs were synchronized.

- MP-081/I1: Implementer by current agent: extracted src/runtime-adapter/chromium-connection.ts and reused it for existing observations and live Cookie commands; Browser Storage validates bounded batches and owned references and no longer deletes archives on live clear. Composition resolves current owned runtime sessions and translates unavailable runtime faults into API-owned errors; the sidecar only wires the ports. Desktop controls now import/export/clear actual cookies with retained drafts, combined flags, JSON error preservation and pending guards. Added actual two-Profile Cookie/header/HTTP-only/secure/expiry/clear/stopped/restart coverage, strict invalid batch and permission-scope checks. Normal Stop requests browser-owned shutdown before a bounded force fallback, correcting the reproduced native persistence loss.

- MP-081/I3: Implementer by current agent: removed the unavailable seeded proxy default, retained a separate headless negative network case, and added environment-configured positive public-network assertions and screenshots in actual product and formal Desktop paths. The formal positive case now checks HTTPS response 200, no browser error and public exit IP, rather than accepting a No Internet page. Updated 04-testing-and-acceptance.md with positive/negative/local/shell evidence boundaries and synchronized Browser Bridge/Proxy ownership records. No session-provided proxy endpoint is committed.

- MP-081/I1: Implementer refinement by current agent: live operation feedback now updates both local and global status, preserves invalid JSON text, prevents overlapping requests and rejects stale results after a Profile switch. The renderer selects only a matching declared Storage owner instead of falling back to another Profile's row. Normal authenticated snapshot detail reads keep their prior editable-value contract; collection projections remain redacted. The formal helper now shares bounded CDP request handling with existing test helpers and reports command timeouts instead of hanging on a closed connection; a stalled run was stopped and was not counted as passing.

- MP-081/I2: Implementer compatibility refinement by current agent: preserved the existing optional RuntimeSettings.profileId contract by allowing unowned defaults to be selected without assigning or rewriting them. Added fixture-only two-Profile reuse of the same global default and verified the original stored record remains identical.

- MP-081/I2: Validator by current agent: fixture-only conditional insertion tests passed for memory and file stores with exactly one successful owner among 20 concurrent inserts and no replacement after conflict. Existing-schema fixture checks preserve one unowned Runtime Settings default across two Profiles without changing the stored data. Real product-path Local API resource tests preserved original Fingerprint/Proxy/Storage/Profile values after a second create, rejected duplicate and foreign-owned IDs, and returned one 201 plus one 400 for racing Storage ownership. Formal product-path name edit retained original bindings and Create allocated separate owned IDs; original-profile Start and live Cookie workflows then passed. Source-only import inventory found 13 approved modules and no inter-module cycles.

- MP-081/I3: Validator by current agent: real product-path network tests passed both explicitly named cases with the approved proxy supplied only through environment: the headless negative produced net::ERR_PROXY_CONNECTION_FAILED and did not claim normal access; the positive product browser returned HTTPS HTTP 200, a complete IP diagnostic document and a valid public IP. Formal Electron Proxy configuration/Profile Start plus actual browser navigation also returned HTTP 200 with browserError false and emitted MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK. Manual inspection of runtime/desktop-real-profile-actions-smoke/browser-network.png showed the actual IP JSON page instead of No Internet. Local echo and shell evidence remain distinct from public-browser access.

- MP-081/I1: Implementer final boundary refinement by current agent: native Cookie export now preserves host-only scope using the existing url field rather than inventing a Domain attribute; domain-scoped Cookies retain their domain. Added actual __Host-prefixed export/import roundtrip verification and preserved numeric zero expiry in the editor. No new Cookie schema fields or carrier mechanisms were introduced.

- MP-081/I1: Validator by current agent: npm test passed 226 tests with default production typecheck. Fixture-only cases cover complete-batch rejection, malformed fields/dates/flags/prefixes, bounded input, owned references, archive retention on clear and runtime failure, permission scopes before port calls, endpoint/message/timeout failures and diagnostic snapshot regression. Real product-path API tests passed two actual product Profiles with distinct Cookies, Cookie request headers before clear and absent headers after clear, HTTP-only visibility rules, secure/SameSite/expiry values, stopped HTTP 503 and token 401, archive/reference reload after sidecar restart, and native persistent Cookie recovery after normal Stop/relaunch. A new actual host-only/__Host export/import roundtrip first reproduced HTTP 400 and then passed after protocol mapping correction; exported fields remained identical. Formal real product-path mouse/keyboard tests passed live import, export, clear, invalid JSON preservation, stopped error feedback, editable focus, Profile Create/Edit/Start/Stop/WM_CLOSE and configured positive public networking. Fixture-only renderer interaction smoke emitted MASKPILOT_DESKTOP_UI_INTERACTION_SMOKE_OK; formal startup emitted MASKPILOT_DESKTOP_SMOKE_OK. The latest host-only mapping and numeric-zero UI refinements will receive final targeted/typecheck and regression confirmation before parent closeout.

- MP-081/I2: Reviewer by current agent: inspected Profile Core duplicate checks, pre-allocation ownership reads, conditional persistence insertion inside existing locks, unchanged selected shared-resource data, creation-only ID generation and name-edit fallback. The optional unowned Runtime Settings contract is explicitly preserved and exercised. Formal Create/Edit followed by original-profile live operations proves the reported ownership failure is repaired through the affected user path; concurrent HTTP and repository cases cover the same-key boundary. No cross-dataset transactional rollback is claimed and that limitation remains explicit.

- MP-081/I2: Closer by current agent: reconciled the local Planner, Implementer, Validator and Reviewer evidence against A5. Accepted existing-resource preservation, owned-resource collision handling, direct default semantics and unowned-settings compatibility from actual HTTP/formal paths plus targeted fixtures. I2 is closed within the parent task; remaining I1/I3 and parent reconciliation do not inherit completion from this local closeout.

- MP-081/I3: Reviewer by current agent: inspected the feedback audit, acceptance-owner rule, seeded direct default, headless failure isolation, session-configured public test, formal Proxy controls/Start/navigation and actual screenshot. Positive HTTP 200 and valid IP come from the MaskPilot Chromium browser, while deliberate proxy refusal, local echo and shell connectivity are separately labeled. No private endpoint is hardcoded and no TLS/DNS/QUIC/WebRTC fingerprint acceptance is inferred from basic HTTPS connectivity. Public validation absent configuration now reports a concrete reason rather than silently becoming networking proof.

- MP-081/I3: Closer by current agent: reconciled the audit and local role evidence against A6. The user-visible No Internet feedback has a documented reproduction/classification and a durable acceptance correction; actual approved-proxy public-browser and formal-window positive observations pass, and the deliberate failure remains a headless negative case. A6 is accepted without treating unrelated fingerprint network surfaces as complete.

- MP-081/I1: Validator final refresh by current agent: npm test passed all 226 tests with production typecheck after the final host-only mapping and zero-expiry display changes. Approved-environment npm run test:product-runtime passed four real product cases with zero skips, including __Host roundtrip, persistent Cookie reload, metadata and diagnostic regression, separately labeled negative proxy refusal and positive public HTTPS/IP. Formal real-actions smoke passed the JSON error-preservation/input-focus/live Cookie/stopped-feedback paths plus Proxy/Start/Stop/WM_CLOSE and positive public browser navigation; the fixture-only interaction smoke and formal startup smoke also passed. Static 13-module inspection found zero cycles and git diff --check passed.

- MP-081/I1: Reviewer by current agent: inspected final Storage validation/reference checks, neutral Runtime Adapter Cookie translation, bounded shared transport, graceful Stop/fallback, thin API wiring, typed unavailable errors and Desktop projection/actions. Real headers and native storage values independently establish effects; complete-batch invalid input fails before port invocation, host-only/__Host and session/persistent cases roundtrip, and live clear retains archived records and references. The UI preserves invalid JSON and shows actual operation/error status instead of stale success. Existing authorized snapshot-detail behavior is preserved. No new module or raw CDP product API is introduced. Input caps and unsupported partitioned/non-cookie operations are explicit; inherited plaintext file-store archives require separate Persistence Infrastructure hardening and are not represented as encrypted.

- MP-081/I1: Validator correction by current agent: runtime/mp-081-tests-final.log confirms 226 passing source-only/fixture-only tests with production typecheck; runtime/mp-081-product.log confirms four real product-path cases, zero skips, including live Cookie fields/headers/isolation/archive reload/native persistent reload and approved-proxy HTTPS HTTP 200. The corrected physical-input formal runs did not pass: hit-target guards exposed a covered Fingerprint control and pointer instrumentation exposed input delivered to a different element. The native host and interactive frame prerequisite are unavailable as recorded in D14. Ten source-only formal-entry guard tests passed after forbidding DOM click/value substitution. No formal Desktop completion is claimed from those source checks.

- MP-081/I1: Reviewer correction by current agent: reviewed the latest harness diff and failures against 04-testing-and-acceptance.md. The original bound-resource editor must be closed through its real control before New Template, creation must preserve the original ID/data, and physical targets must be hit-tested. The native activation experiment is removed rather than committed as a dependency that currently cannot succeed. Core/API/native Cookie evidence remains valid, but the same-session Reviewer withholds formal workflow acceptance pending a visible rendering desktop and functioning window host. The existing module boundaries and authorized detail-read contract remain preserved.

- MP-081/I3: Closer correction by current agent: reopen the prior local A6 closeout because the strengthened equivalent formal-input workflow remains unverified. The audit and actual public HTTPS/browser evidence pass at the Local API product path, but they do not substitute for the required formal Desktop Profile Start workflow. Keep I3 and parent In Progress; no closeout commit is authorized by this evidence.

- MP-081/I1: Closer progress checkpoint by current agent: reconcile the latest Planner, implementation, independent command evidence and Reviewer corrections without closing A4. Commit intent is implementation/validation progress, not closeout or completed delivery. I1 remains In Progress because the current environment lacks interactive renderer/window-host evidence; API/native Cookie results and remaining risk are recorded below. Continue independent locally actionable work after this checkpoint without representing MP-081 as Done.

- MP-081/I3: Current-task Planner refresh after feedback: continue the same network feedback item, not a new global task. File changes yes (ledger and ignored local runtime configuration), semantic impact yes (local Profile/proxy launch), track required yes. Workspace after MP-082 commit 03ae468 contains only unrelated .idea-to-code. Existing D5/D6/D14/D15 audit and positive/negative network rules were read. Use a separate ignored app-data root and real Local API -> Profile Core -> Browser Bridge -> Runtime Adapter -> owned Chromium in headful mode with the approved local-only proxy, navigate to the public HTTPS IP document, assert HTTP 200/no error, save the API screenshot and retain the successful browser for maintainer inspection. Do not alter existing user Profiles or claim formal Desktop manager clicks. Required sequential Implementer, Validator and Reviewer evidence will distinguish native headful observation from the still-missing formal interaction host.

- MP-081/I3: Implementer return: configured an isolated ignored local app-data Profile, approved proxy and headful mode through the existing Local API, launched the owned product executable and navigated via the accepted Browser Control path. No product source changed and no existing user Profile was edited. The independent sidecar and browser remain running for maintainer inspection; local credentials/configuration stay ignored.
- MP-081/I3: Validator return: real product-path headful Local API navigation completed at the public HTTPS IP document; read-only API observation returned complete readiness and a valid public IP with no browser error. API screenshot runtime/network-feedback-visible/browser-positive.png was manually inspected and shows the IP JSON document. runtime/network-feedback-visible/observation.json records entry/mode/path without endpoint credentials. This headful check does not independently collect HTTP status; the separate two-case real-browser rerun in runtime/network-feedback-recheck.log records HTTP 200. No formal Desktop manager click or the maintainer's original window is proven.
- MP-081/I3: Reviewer return: checked the isolated app-data/session boundary, native headful mode, actual page observation and screenshot, and the distinction from prior negative tests. Approved proxy values are absent from tracked changes; no raw token/log contents are published. Closer Progress checkpoint: retain MP-081 In Progress because formal native interaction remains unavailable. Commit intent is ledger-only progress, not closeout; local visible network success does not close A4 or formal A6.

Role Gates:

- Planner: Current agent recorded the goal, tracked classification, scope, acceptance matrix and planned validation for MP-081/A1 through MP-081/A6 in MP-081/I1, MP-081/I2 and MP-081/I3, including evidence-grounded scope expansions and the feedback audit before corresponding edits.
- Implementer: Current agent implemented MP-081/A1 through MP-081/A6 in the owning runtime/storage/profile/proxy/persistence modules, composition, API transport, Desktop controls and tests, with separate I1/I2/I3 implementation records above.
- Validator: Current agent recorded real product-path Local API/native-browser evidence for MP-081/A1 through MP-081/A3, MP-081/A5 and the API/public-network part of MP-081/A6, plus supporting fixture-only/source-only checks. MP-081/A4 and the equivalent formal Desktop portion of MP-081/A6 remain unverified after corrected pointer validation; prior formal smoke results do not override MP-081/D12 through MP-081/D14.
- Reviewer: Current agent reviewed scope, boundaries, actual Cookie/header/persistence evidence, host-only roundtrip and the corrected formal workflow. MP-081/I1 review corrections withhold MP-081/A4 and formal MP-081/A6 acceptance because the current window host and rendering prerequisites are unavailable. No additional reviewer agent is claimed.
- Closer: Current agent reconciled Planner, Implementer, Validator and Reviewer evidence as a Progress checkpoint. The Done gate is not satisfied for MP-081/A4 and MP-081/A6. Keep In Progress, classify the next commit as implementation/validation progress, and preserve the concrete dependencies and risks below.

Risks:

- MP-081/R1: A native protocol batch failure can occur after some browser mutations; input validation prevents malformed batches but is not a transactional browser rollback guarantee.

Residual Risks:

- Native Cookie command errors can occur after partial browser mutation; schema prevalidation does not provide browser-level transactional rollback.
- Unresponsive browsers still require force-stop fallback; recent data may not flush in that exceptional path. Normal graceful Stop/relaunch persistence is exercised.
- Profile allocation protects existing resources but is not a transaction across all datasets; a later allocation failure can leave newly unbound records.
- Cookie archives inherit plaintext file-store persistence. At-rest protection remains separate Persistence Infrastructure work; no encryption claim is made here.
- Existing explicitly configured user proxies are preserved; the direct default applies to newly seeded resources.

Validation:

- MP-081/A1: Passed. Real product-path Local API owned-session Cookie commands and diagnostic snapshots reached MaskPilot Chromium; browser observation artifact runtime/mp-081-product.log contains native Cookie/header observations and nine diagnostic fields. Fixture-only endpoint, malformed-message, timeout and cleanup cases pass in the 226-test regression.
- MP-081/A2: Passed. Real product-path browser observation artifact runtime/mp-081-product.log confirms host-only/__Host export/import equality, HTTP-only visibility, secure/SameSite/expiry semantics, imported request headers and absent headers after clear. Fixture-only invalid complete batches, prefixes, dates, bounds and unsupported areas reject before mutation.
- MP-081/A3: Passed. Real product-path Local API browser observation artifact runtime/mp-081-product.log confirms two-Profile isolation, token HTTP 401, stopped HTTP 503, preserved archives/reference after restart and persistent native Cookies after normal Stop/relaunch. Collection projections omit secret values; explicitly authenticated resource reads retain the prior contract.
- MP-081/A4: Unverified. Product controls and supporting fixture-only interaction checks exist, but the corrected formal physical-input run lacks an equivalent successful user click result. The visible renderer frame and native window-control host are unavailable; source checks do not replace that acceptance.
- MP-081/A5: Passed. Real product-path Local API resource tests preserve original selected Fingerprint/Proxy/Storage/Profile records and reject ownership collisions; concurrent creates return one HTTP 201 and one HTTP 400. Formal Profile Create/Edit supporting observations preserve original bindings and allocate distinct owned IDs; fixture-only tests preserve unowned Settings compatibility and allow exactly one of 20 conditional inserts.
- MP-081/A6: Partial. Real product-path Local API MaskPilot Chromium browser observation artifact runtime/product-network-positive.json and runtime/mp-081-product.log show approved-session-proxy public HTTPS HTTP 200, complete document, valid public exit IP and no navigation error. The separate headless negative proxy case does not prove public access. Corrected formal Desktop Profile Start/navigation remains unverified for the interactive-window dependency.

Unverified Items:

- MP-081/A4: A visible rendering formal Electron window and working native window-control host are missing. Native helper initial/retry/reset and alternate inventory report unavailable host; physical-input runs cannot close the required user workflow.
- MP-081/A6: Formal Desktop configured-proxy Start/navigation must be repeated after the same interactive dependency is restored. Basic public-network success is independently proven through the real Local API product browser, without broader DNS/TLS/QUIC/WebRTC fingerprint claims.

Follow-up Tasks:

- none

Related Architecture Docs:

- docs/engineering/02-module-boundaries.md
- docs/engineering/04-testing-and-acceptance.md
- docs/engineering/chromium-bridge-architecture.md

Related Commits:

- `feat(storage): wire isolated live cookie workflows MP-081` (type: implementation/validation progress; formal Desktop acceptance remains In Progress, not completed delivery)
- `docs(validation): record visible proxy navigation and display gaps MP-081` (type: ledger-only progress; MP-081 and MP-078 remain In Progress)
- `feat(carriers): apply native profile screen metrics MP-078` (type: ledger-only; Progress for MP-081 feedback/user-confirmation and direct-probe audit records)

### MP-080 Collect and persist live Profile diagnostic evidence

Status: Done

Primary Module: Diagnostics Center

Affected Modules:

- Diagnostics Center
- Runtime Adapter
- Automation API
- Persistence Infrastructure
- Desktop UI

Source:

- Maintainer requested continued implementation of unfinished work after reviewing and committing MP-079.

Goal:

Connect the existing Profile Diagnose workflow to bounded read-only observations from its actual running product browser, compare supported identity/locale/hardware values against the current Bridge plan, and preserve reports across Local API restarts. This has a separate product workflow goal from MP-078's offline verification scripts. Unsupported contexts and endpoint-backed surfaces remain explicit limitations.

Acceptance:

- MP-080/A1: Runtime Adapter collects a bounded page snapshot only from the active owned Profile session without navigation, page edits, permissions prompts, or persistent browser changes; absent sessions/pages, unavailable capabilities, transport errors and timeouts yield concrete unavailable reasons.
- MP-080/A2: Diagnostics Center compares actual UA, platform, Client Hints, language, languages, timezone, CPU and memory against the current plan; mismatches fail, unsupported probes remain unverified, and collected data is correlated with Profile/session/runtime plan without using expected configuration as observation.
- MP-080/A3: Sanitized diagnostic reports retain their identity, date, evidence and comparison after Local API restart, with profile isolation and explicit corruption/storage errors.
- MP-080/A4: Existing authenticated Local API and formal Desktop Diagnose controls expose actual observed evidence for a running product browser and explicit unavailable reasons after stop, preserving Start/Stop/window-close workflows.

Validation Matrix:

- MP-080/A1: expected path: active Profile session read through Runtime Adapter CDP transport; negative and invalid inputs: foreign websocket endpoints malformed messages and failed evaluations reject; boundary cases: absent page and unavailable userAgentData remain explicit; unavailable dependencies: no runtime or no observation port reports a concrete reason; state transitions: running session becomes stopped during observation without stale success; rollback or cancellation: bounded timers and sockets close without navigation or browser mutation; error reporting: stable transport failure reasons omit sensitive page content; observability: actual snapshot and runtime correlation; real product-path effects: actual packaged MaskPilot Chromium is read through the launched session; module-specific requirements: Runtime Adapter launch arguments environment profile directory process state shutdown crash timeout product executable path handling cleanup and bounded observation transport.
- MP-080/A2: expected path: supported observed values compare against current Bridge expectations; negative and invalid inputs: altered expected UA produces mismatch against unchanged browser; boundary cases: Client Hints object ordering is normalized and omitted capabilities are not accepted; unavailable dependencies: unsupported contexts and endpoint observations remain unverified; state transitions: report keeps actual runtime plan provenance while current configuration changes; rollback or cancellation: report construction never writes fingerprint data; error reporting: each unverified probe names its reason; observability: requirement-level actual expected status and evidence source; real product-path effects: current Profile launch values are independently observed; module-specific requirements: Diagnostics Center planned configuration carrier evidence observed evidence acceptance summary observation probe comparison result report output.
- MP-080/A3: expected path: report save then restart reload retains evidence; negative and invalid inputs: corrupt report data fails explicitly; boundary cases: repeated runs and multiple Profiles remain isolated; unavailable dependencies: file-store errors propagate without pretending to save; state transitions: in-memory result becomes durable history; rollback or cancellation: Persistence Infrastructure atomic write ownership remains unchanged; error reporting: corrupt records identify report shape failure; observability: stable report ID date actual values and comparisons after restart; real product-path effects: authenticated diagnostics history survives sidecar restart; module-specific requirements: Persistence Infrastructure read/write migration corruption handling repeated writes rollback and data integrity, Diagnostics Center report serialization and sanitization.
- MP-080/A4: expected path: user clicks Diagnose on running Profile and sees actual evidence; negative and invalid inputs: authenticated route checks remain enforced and stopped Profile cannot supply live observations; boundary cases: pending native preparation is separate from observed values; unavailable dependencies: missing browser evidence remains visible as unverified; state transitions: Start Diagnose Stop Diagnose retains accurate process state; rollback or cancellation: diagnostics does not alter running page or Profile settings; error reporting: explicit unavailable rows and existing UI error feedback; observability: API projection and formal window report; real product-path effects: formal Electron entry to Local API Profile Core Bridge Runtime Adapter and Diagnostics Center; module-specific requirements: Automation API route coverage structured errors token scopes idempotency and audit, Desktop UI control inventory click-level interaction matrix formal entry-point validation and input/focus behavior.

Discoveries:

- MP-080/D1: Current-task preflight after commit 01fe066: goal continues the latest maintainer request as a new tracked workflow task; file changes yes, semantic impact yes, track required yes. Workspace is clean except unrelated .idea-to-code history. Governance, module contracts, existing runner/probes/composition/runtime/persistence and formal smoke were read. Existing Diagnose builds planned reports with zero observations and an in-memory repository. Local product Chromium and Electron dependencies exist. Runtime Adapter owns bounded transport, Diagnostics Center owns probe mapping/comparison and report semantics, composition wires ports and repository adapters, Persistence Infrastructure stores generic records, Desktop UI keeps rendering existing projections. Real product-path validation will use actual API launch/Diagnose/stop/restart and formal Electron clicks; fixture-only transport failures and report corruption support those observations. No new module, raw CDP product API, schema rule, or endpoint acceptance is introduced.

- MP-080/D2: Integration validation found Runtime Adapter retained starting in its own known-session map after actual debugging readiness while the execution bridge stored running. Reconciliation then downgraded the repository to starting and excluded the live session from collection. Correct the adapter state after confirmed readiness and validate actual launch/observe/status/stop again. This is an implementation gap found by new product-path validation before any completion claim, within A1/A4 lifecycle ownership. Report serialization fixtures also compared in-memory undefined optional properties against JSON-omitted properties; compare serialized semantics while checking revived Date separately.

- MP-080/D3: Implementation review identified a new report-persistence failure boundary: after a real browser launch, report-save failure must not leave a live browser behind a failed Profile result. Extend the launch transaction cleanup to shut down its owned session if initial report persistence fails, preserve the original storage error, release carrier cache entries on stop/reconciliation, and add an actual product launch with corrupted diagnostic storage. This is within A1/A3/A4 cleanup and storage-error acceptance.

- MP-080/D4: Report identity review confirmed buildDiagnosticReport used only plan ID and timestamp, so repeated runs with one fixed clock instant produced the same key and overwrote history. Add a report-owned unique suffix while preserving creation time, and validate concurrent fixed-time runs remain distinct after reload. This is the repeated-write boundary of A3, not a new module or product rule.

Iterations:

- MP-080/I1: Planner by current agent: A1 through A4 and the matrix define one acceptance-linked implementation item. Add a scoped page snapshot port to Runtime Adapter, translate snapshot fields to existing probes in Diagnostics Center, inject the provider through composition, and wire the existing diagnosticReports dataset. Validate supported matches, changed expected UA mismatch, stopped/absent runtime, same-page preservation, durable reload, corrupt reports, bounded CDP failure cleanup and formal Diagnose click. Reviewer must check module boundaries, sensitive data, unsupported evidence and product-path equivalence before Closer reconciles the task.

- MP-080/I1: Implementer by current agent: added src/runtime-adapter/browser-snapshot.ts for bounded current-page collection, an optional adapter observation port and session-correlated execution-bridge observation. The real adapter records running only after its owned listener is ready. Added Diagnostics Center snapshot mapping and report serialization, preserved computed comparison outcomes during normalization, wired the existing diagnosticReports dataset and evidence provider in composition, and added typed observed rows rendered by the existing Desktop diagnostics view with English/Chinese labels. Updated fingerprint and bridge implementation records. Added failure/corruption/provenance fixtures and actual API launch/diagnose/mismatch/stop/restart plus formal Diagnose click coverage. No worker, network or raw CDP API capability is claimed.

- MP-080/I1: Implementer refinement by current agent: initial diagnostic save errors now stop the owned launch session and clear its cached carrier evidence; status reconciliation also clears stopped-session cache entries. Report IDs have a UUID suffix so concurrent fixed-time runs cannot overwrite history. The formal smoke additionally asserts evidence-card wrapping and captures runtime/desktop-real-profile-actions-smoke/diagnostics-observed.png for manual inspection. Product tests cover actual corrupted-store launch cleanup and preservation of the corrupt dataset.

- MP-080/I1: Validator by current agent: npm test passed all 223 tests and default production typecheck. Fixture-only live-diagnostics tests independently covered missing capabilities, reversed Client Hints object ordering, mismatch preservation, foreign Profile/session provenance, browser closure during collection, wrong endpoints, absent pages, oversized/malformed inventory, malformed websocket response, bounded timeout, corrupt report shape/date/acceptance and dataset preservation/recovery. Concurrent runs with a fixed clock retained four distinct same-Profile reports after reload, and another Profile stayed isolated. Real product-path npm run test:product-runtime observed actual MaskPilotAudit UA, Client Hints, fr-FR and Europe/Paris, detected changed expected UA against the unchanged running page, preserved location.href, returned unavailable observations after Stop, restored identical API reports after sidecar restart, and stopped the real launch after corrupt diagnostic storage without leaking native files or overwriting corruption. Real product-path npm run desktop:real-actions-smoke emitted MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK for running and stopped Diagnose clicks, visible actual/provenance/unavailable rows, plus existing create/edit/Start/Stop/WM_CLOSE/error paths. npm run desktop:smoke emitted MASKPILOT_DESKTOP_SMOKE_OK. Manual inspection of the captured formal diagnostics PNG confirmed expected/actual fields, status, provenance and wrapping; layout assertions found no horizontal overflow. No new editable fields exist, so existing name typing/focus regression is the relevant input matrix; no reference UI parity task is involved.

- MP-080/I1: Implementer final refinement by current agent: report reload rejects malformed evidence statuses/required fields in addition to header/date/acceptance corruption. Client Hints normalization and imports were aligned with surrounding code style. Diagnose smoke clicks now use renderer mouse movement/press/release events against visible control coordinates.

- MP-080/I1: Validator refresh by current agent: default production typecheck passed; fixture-only live-diagnostics suite passed all three executable cases after stricter evidence validation. Real product-path runtime suite passed and emitted nine actual observed values, a differing expected UA against the unchanged actual UA, four identical restored reports, the stopped-session reason and corrupt-store launch cleanup. Formal physical-pointer Diagnose validation is the final pending check before review/closeout.

- MP-080/I1: Validator final refresh by current agent: real product-path formal Electron smoke passed with actual mouse movement/press/release Diagnose clicks for running and stopped Profiles and emitted MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK. Existing Profile controls, real keyboard focus, process lifecycle and WM_CLOSE regression still pass. Manual inspection of the captured diagnostics image showed readable expected/observed values and provenance using the existing evidence-card style, and layout checks found no horizontal overflow. Source-only TypeScript import inventory found 13 approved modules and zero inter-module cycles. git diff --check passed.

- MP-080/I1: Reviewer by current agent: reviewed final runtime transport, snapshot mapping, report serialization, composition, UI projection rendering, tests and actual runtime/desktop outputs after validation. Runtime Adapter has no Diagnostics Center/Fingerprint Core imports or expected-value derivation; it uses bounded loopback transport and closes sockets. Diagnostics Center owns typed comparisons, report identity, sanitization and corruption checks. Composition only wires ports/adapters and cleans its launch transaction when initial report storage fails. Desktop UI renders provided observed rows without business acceptance logic, reuses evidence-card/status styling, escapes values and localizes field labels. Fixed-time and concurrent history tests cover overwrites, actual changed-expected-UA evidence prevents configuration-as-observation acceptance, and stopped snapshots cannot pass as live evidence. No new module, raw CDP product API, source Chromium patch or schema acceptance promotion is introduced; the 13-module import inventory has no cycles. Reviewed one-page and broader network/context limitations and recorded them as residual scope limits rather than accepted full fingerprint coverage. No missing A1 through A4 coverage remains.

- MP-080/I1: Closer by current agent: reconciled the local Planner, Implementer, Validator and Reviewer evidence with A1 through A4 and the structured validation matrix. All scoped items have actual product-route observations plus appropriate supporting negative fixtures; formal Diagnose uses pointer input, and report persistence is verified across a real sidecar restart. Unsupported fingerprint surfaces and unrelated unfinished features are explicit scope limits under the existing broader backlog, not hidden acceptance claims. The Done gate is satisfied for this independently deliverable diagnostic workflow. Commit intent is closeout under the maintainer request and excludes unrelated .idea-to-code history and runtime artifacts.

Role Gates:

- Planner: Current agent recorded the goal, tracked task classification, scope, acceptance matrix and planned validation for MP-080/A1 through MP-080/A4 in MP-080/I1 before product edits with module boundaries, expected and negative behavior, real product-path dependencies and supporting fixture-only and source-only checks.
- Implementer: Current agent implemented MP-080/A1 through MP-080/A4 in src/runtime-adapter/browser-snapshot.ts, src/diagnostics-center/browser-evidence.ts, src/diagnostics-center/report-storage.ts, composition and the Desktop UI projection renderer, with integration corrections and test additions recorded in MP-080/I1.
- Validator: Current agent recorded real product-path evidence for MP-080/A1 through MP-080/A4 and supporting fixture-only, source-only and manual inspection evidence in MP-080/I1. All 223 default tests, actual product runtime and formal desktop smokes passed; the structured mappings below identify actual observations.
- Reviewer: Current agent reviewed MP-080/A1 through MP-080/A4 implementation boundaries, diff scope, privacy, cleanup risks, actual runtime evidence, formal user clicks, component consistency and negative acceptance coverage in MP-080/I1 after Validator evidence. No missing scoped acceptance coverage remains.
- Closer: Current agent reconciled Planner, Implementer, Validator and Reviewer evidence for MP-080/A1 through MP-080/A4 and MP-080/I1 against the Done gate. Structured mappings below all pass, no scoped item is unverified, owner design docs are current, and residual one-page/stale-lock limitations plus unfinished broader features are explicitly separated. Commit intent is maintainer-authorized closeout.

Risks:

- MP-080/R1: Current page capabilities can be unavailable; collecting page values cannot prove worker, network or header behavior.

Residual Risks:

- Live collection observes one existing eligible page context only. It does not establish headers, iframe/worker/worklet, rendering/media/network or automation acceptance; these remain outside this scoped task with explicit per-probe reasons. The current page may disable a capability, in which case that value remains unavailable rather than inferred. Broader browser-control and live Browser Storage ports remain unfinished outside this task, and endpoint-backed network work retains the concrete missing dependencies recorded in MP-078.
- Persistence Infrastructure retains the manual stale-lock recovery risk documented in MP-079 after a writer crash.

Validation:

- MP-080/A1: Passed. Real product-path Local API to Runtime Adapter and MaskPilot Chromium collection returned nine actual browser values. The browser observation artifact reports preservedCurrentPage true, and runtime-status transition from running to stopped yielded the concrete No running product browser session reason with no stale actual values. Transport bounds, invalid endpoints and concurrent-close evidence are separately recorded in I1.
- MP-080/A2: Passed. Real product-path npm run test:product-runtime browser observation artifact contains UA MaskPilotAudit/1.0, Client Hints platformVersion 10.0.0, x86, 64, mobile false and MaskPilotAudit brand, locale fr-FR and timezone Europe/Paris. After changing the current expected UA to include UpdatedExpected, Local API diagnostics retained the original actual UA and reported a mismatch. Session/runtime-plan/time provenance and availability reasons remained separate from prepared carrier configuration.
- MP-080/A3: Passed. Real product-path Local API stop and sidecar restart restored four identical report projections with original IDs dates and actual evidence. The browser observation artifact reports restoredReports 4 and corruptStoreLaunchCleanup true. A corrupted diagnostic dataset produced HTTP 503 during launch, preserved its original bytes and released generated native configuration. Fixed-clock concurrency and record-shape validation evidence are separately recorded in I1.
- MP-080/A4: Passed. Real product-path formal Desktop UI to Local API to Runtime Adapter and Diagnostics Center emitted user click result showing expected/actual UA, runtime provenance and availability reasons after mouse-driven Diagnose actions on running and stopped Profiles. Formal entry startup emitted MASKPILOT_DESKTOP_SMOKE_OK and the operation suite emitted MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK. The existing create/edit/Start/Stop/WM_CLOSE/error paths and input focus regression also passed.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- docs/engineering/02-module-boundaries.md
- docs/engineering/04-testing-and-acceptance.md
- docs/engineering/fingerprint-implementation-matrix.md
- docs/engineering/chromium-bridge-architecture.md

Related Commits:

- `feat(diagnostics): collect and persist live browser evidence MP-080` (type: closeout)

### MP-079 Repair persistence, API routing, and fingerprint execution consistency

Status: Done

Primary Module: Runtime Adapter

Affected Modules:

- Persistence Infrastructure
- Automation API
- Profile Core
- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Runtime Settings
- Desktop UI
- Governance

Source:

- Maintainer requested sequential repairs for the architecture review findings while preserving module boundaries, code quality, and existing style.

Goal:

Repair the confirmed data races, unauthenticated projections, production-entry typecheck omissions, native configuration mapping drift, and misleading carrier application evidence without adding top-level modules or implementing deferred browser-control and live-storage capabilities. Preserve truthful validation labels in closeout tooling.

Acceptance:

- MP-079/A1: Concurrent file-store mutations preserve independent records, readers never observe partially written JSON, and corrupt files or unavailable write locks fail explicitly without deleting existing data.
- MP-079/A2: Local API projections and regular routes share token and scope enforcement, preserve Desktop UI response shapes, and return structured errors and request identifiers.
- MP-079/A3: Production TypeScript entry points participate in the default typecheck and operational projections use actual Profile Core record fields.
- MP-079/A4: Native Chromium configuration is derived from Browser Bridge requirements by Browser Carriers, with Fingerprint Core ownership of exposed Client Hints data and Runtime Adapter ownership of file delivery.
- MP-079/A5: Carrier results distinguish prepared configuration from application evidence, preserve process lifecycle semantics, and diagnostics do not turn missing browser observations into passed fingerprint acceptance.
- MP-079/A6: Acceptance tooling permits concrete role evidence labeled fixture-only and aggregates module checklists across acceptance rows while still rejecting placeholder and fabricated-role evidence.
- MP-079/A7: Pre-commit runtime review rejects invalid or occupied debugging ports, requires readiness from the launched process, and rejects native configuration exceeding the Chromium reader limit without leaking generated files or misreporting a running Profile.

Validation Matrix:

- MP-079/A1: expected path: concurrent repository and Local API Profile creates retain every acknowledged record; negative and invalid inputs: corrupt JSON and wrong datasets fail without overwrite; boundary cases: multiple repository instances and multiple writers target one dataset; unavailable dependencies: lock timeout reports the dataset without removing another writer lock; state transitions: old valid file becomes a complete new file through atomic replacement; rollback or cancellation: unsuccessful writes remove only their own temporary artifacts; error reporting: failed mutations propagate concrete errors; observability: repository counts and HTTP create/list/restart results; real product-path effects: authenticated Local API Profile creation persists bound resources across restart; module-specific requirements: Persistence Infrastructure read/write migration corruption handling repeated writes rollback and data integrity, Profile Core lifecycle state transitions and resource binding, Automation API route coverage errors permission scope enforcement and audit.
- MP-079/A2: expected path: all projection reads use the same authenticated service as management routes; negative and invalid inputs: missing invalid or insufficient-scope tokens are rejected; boundary cases: read aliases preserve items-based Desktop UI payloads; unavailable dependencies: absent module ports return structured unavailable errors; state transitions: authorized read succeeds and unauthorized read has no side effects; rollback or cancellation: denied requests do not mutate resources; error reporting: request IDs accompany structured errors; observability: HTTP response codes scopes and projection content; real product-path effects: Local API projections retain the Desktop UI resource contract; module-specific requirements: Automation API route coverage structured errors token scopes idempotency and audit, Diagnostics Center planned configuration carrier evidence observed evidence acceptance summary observation probe comparison result report output.
- MP-079/A3: expected path: npm run typecheck checks src tests and production TypeScript scripts; negative and invalid inputs: nonexistent operation fields fail compilation; boundary cases: launch and audit projections use kind and createdAt; unavailable dependencies: TypeScript is an installed development dependency; state transitions: compiler coverage includes the actual sidecar entry; rollback or cancellation: no emitted files or app-data changes; error reporting: compiler locations identify invalid fields; observability: default typecheck and real operational HTTP projection results; real product-path effects: Local API log and audit projections expose valid action and timestamp fields; module-specific requirements: Automation API route coverage structured errors and audit, Profile Core lifecycle state transitions and operation recording.
- MP-079/A4: expected path: Profile Core launch creates a Bridge plan consumed by a native Browser Carrier configuration translator and Runtime Adapter writer; negative and invalid inputs: invalid Client Hints values are rejected by Fingerprint Core; boundary cases: old fingerprints retain compatible defaults and explicit values survive roundtrip; unavailable dependencies: configured MaskPilot Chromium executable is required for browser observations; state transitions: profile settings become a versioned native runtime configuration before process launch; rollback or cancellation: failed configuration preparation must not claim browser application; error reporting: unsupported requirements remain explicit in carrier diagnostics; observability: generated native configuration and browser-observed Client Hints; real product-path effects: Local API Profile launch uses the packaged MaskPilot Chromium with plan-derived values; module-specific requirements: Fingerprint Core schema defaults validation migration coherence diagnostics plan, Browser Bridge input validation mapping carrier selection ExecutionPlan output failure handling, Browser Carriers runtime-level versus Chromium-source-level classification carrier application diagnostics evidence reopen conditions, Runtime Adapter launch arguments inherited environment profile directory process state shutdown behavior crash timeout product executable path handling cleanup, Runtime Settings policy validation argument filtering default behavior settings persistence runtime integration limits, Diagnostics Center planned configuration carrier evidence observed evidence acceptance summary observation probe comparison result report output.
- MP-079/A5: expected path: payload-only carrier preparation is labeled separately from actual browser application; negative and invalid inputs: missing executors and absent observations cannot pass fingerprint acceptance; boundary cases: a running process may coexist with unverified fingerprint requirements; unavailable dependencies: native browser or endpoint absence stays explicitly unverified; state transitions: prepared carrier configuration does not automatically become accepted browser evidence; rollback or cancellation: failed launch cleanup is tested through runtime ownership; error reporting: carrier failures and unsupported requirements retain their reason; observability: carrier statuses diagnostic sections and browser observations; real product-path effects: Local API launch diagnostics preserve process and fingerprint evidence distinctions; module-specific requirements: Browser Carriers runtime-level versus Chromium-source-level classification carrier application diagnostics evidence reopen conditions, Runtime Adapter launch arguments profile directory process state shutdown crash timeout product executable path handling, Diagnostics Center planned configuration carrier evidence observed evidence acceptance summary, Desktop UI existing Start and Stop control inventory click-level interaction matrix formal entry-point validation and input/focus behavior with unchanged renderer components.
- MP-079/A6: expected path: concrete role evidence keeps its approved fixture-only type; negative and invalid inputs: placeholder and fabricated actor records remain rejected; boundary cases: the full fixture-only label is distinguished from bare fixture filler; unavailable dependencies: parser checks use installed Node and local governance files; state transitions: valid evidence remains eligible for closeout and malformed evidence remains rejected; rollback or cancellation: no product records or runtime state are mutated; error reporting: assertions identify malformed role evidence; observability: the positive typed record and existing negative parser cases; real product-path effects: not applicable because this item changes only acceptance text parsing; module-specific requirements: Governance structured acceptance format and truthful validation-type enforcement.
- MP-079/A7: expected path: a new Profile becomes running only on its own available debugging port; negative and invalid inputs: occupied invalid ports and oversized native JSON produce explicit failures; boundary cases: zero selects an available port and UTF-8 size is measured in bytes; unavailable dependencies: absent executables or occupied listeners do not satisfy readiness; state transitions: invalid launch moves the Profile to failed while another running Profile remains running; rollback or cancellation: rejected launches leave no generated files or owned child processes; error reporting: Local API returns a structured 503 for runtime unavailability; observability: separate Profile statuses and exact child-announced listener endpoint; real product-path effects: two real Local API Profile launches cannot share another browser listener as readiness evidence; module-specific requirements: Runtime Adapter launch arguments environment profile directory process state shutdown cleanup product executable path handling, Browser Carriers native configuration serialization and boundary diagnostics, Automation API structured errors and Profile Core lifecycle state transitions.

Discoveries:

- MP-079/D10: Current-task preflight and scope expansion: maintainer now authorizes review, repair, and closeout commit of the local changes, followed by continued unfinished implementation. File changes yes, semantic impact yes, track required yes under MP-079. Workspace/diffs were inspected; the pre-existing untracked .idea-to-code history is unrelated and excluded. Real product-path reproduction launched two distinct Profiles with one debugging port and both returned running, because readiness trusted whichever process already occupied the port. A separate Profile-directory override hypothesis was disproved by chrome://version inspection and is not a defect claim. Source review also found native JSON writing lacked the Chromium reader's 1 MiB limit. I7 will repair owned-process readiness and wire-size validation, add actual API negative coverage and fixtures, then refresh all closeout gates. Validation types are real product-path for actual API/product Chromium, fixture-only for invalid/boundary configurations, and source-only for governance/boundaries. Commit intent is closeout only after all MP-079 acceptance is current and passing.
- MP-079/D8: Scope expansion and Planner preflight for local item I6: final structured closeout rejected the valid fixture-only type in Validator evidence because assertConcreteRoleEvidence banned the word fixture without distinguishing approved validation types. This is a repeatable test gap against the acceptance owner's approved validation vocabulary, not a product regression. Preserve truthful labels, exempt only the complete approved fixture-only label from the placeholder-word check, add a positive fixture, retain all negative fixtures, and clarify the owner rule. File changes yes, semantic impact yes, track required yes under the existing Governance scope. Source-only parser validation is appropriate and has no browser effect. Parent closeout is reopened until I6 completes all role gates.
- MP-079/D9: I6 Planner refresh after final-record validation: the Persistence Infrastructure checklist regex anchors a single string but moduleRequirementValues joined all acceptance rows with newlines without multiline support. This rejected complete multi-row coverage and explains a repeatable closeout-format failure. Extend A6 to normalize row separators, add a positive multi-row persistence fixture, retain all omission checks, and clarify aggregate checklist coverage in the acceptance owner document. No product code or ownership changes are involved.
- MP-079/D1: Current-agent Planner preflight: latest scope continues the read-only architecture review as new tracked repair work. File changes yes, semantic impact yes, track required yes because persistence, API authorization, production validation, fingerprint mapping, and carrier evidence change. Workspace has only the pre-existing untracked .idea-to-code directory. No commits are requested. Existing governance documents and affected implementations/tests were read. Product paths are Desktop UI/Local API -> Profile Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter -> MaskPilot Chromium -> Diagnostics Center, plus Local API file-store metadata operations. Validation types are real product-path HTTP/runtime checks, fixture-only repository fault/concurrency checks, source-only boundary/governance tests, typecheck, and explicit unverified records for missing dependencies.
- MP-079/D2: Feedback/claim audit: prior review used 212 passing tests plus fixture-only and real HTTP checks. Maintainer requested verification that findings are real. Real Local API reproduced unauthenticated runtime-settings reads and two rounds of six unique concurrent Profile creates yielding one success per round with JSON parsing or missing-proxy failures. Independent entry-point typecheck found seven invalid ProfileOperationRecord field accesses. Diagnostics returned pending with 24 planned and zero observed records rather than a false pass. Product work may resume on these confirmed findings without treating seven unverified fingerprint categories or deferred features as seven new defects. Governance update needed yes for production-entry compiler coverage and persistence concurrency validation in their owning documents.
- MP-079/D3: Scope expansion after maintainer steering: reduce long-term maintenance cost and refactor confirmed architectural defects rather than layering special cases. Current-task preflight rechecked workspace status and the persistence diff. Preserve official top-level modules. Consolidate projection routing under Automation API authorization, move Chromium translation into Browser Carriers and file delivery into Runtime Adapter, and add executable boundary/behavior tests. No documentation-structure changes or new top-level modules are needed.
- MP-079/D4: A1 first fixture run found a Windows directory-lock race where mkdir returns EPERM while a competing writer removes the lock directory. Treat transient lock-contention errors as bounded retries and preserve their cause on timeout rather than bypassing the lock.
- MP-079/D5: Validation audit before further product edits: claimed validation is 220 passing repository tests, real Local API/native metadata and stop checks, and formal desktop startup only. The formal desktop real-actions regression failed after WM_CLOSE: the Local API runtime-status request reached stopped and profiles.json contains stopped, but the UI Start/Stopped assertion timed out. Actual reproduction is npm run desktop:real-actions-smoke, including visible-window WM_CLOSE rather than forced termination. Gap classification is an implementation or stale-test-expectation gap in the UI observation stage, pending DOM capture. Governance update needed no because existing formal-entry and user-window-close rules correctly exposed the failure. Product work resume condition is capture the UI state and determine whether the API projection, renderer refresh, or smoke assertion is incorrect before changing product behavior.
- MP-079/D6: Formal-window-close audit resolved: diagnostic DOM capture showed start true, stop false, editor closed, active element BODY, persisted Profile stopped, and rendered row text STOPPED. The smoke still required the case-sensitive string Stopped, while existing CSS uppercases the state pill. Gap classification test gap, not runtime or renderer failure. Product work resume condition met by captured DOM/API evidence. Fix the smoke to inspect the specific runtime status textContent rather than CSS-transformed whole-row innerText. Governance update needed yes: UI acceptance tests should target the named state/control and avoid treating text-transform casing as a lifecycle defect.
- MP-079/D7: A5 review found that a failed Profile result must also become a structured HTTP error, otherwise the existing renderer would present Start completed for a 202 response carrying failed status. Automation API now returns 503 MP_AUTOMATION_UNAVAILABLE together with the failed Profile, keeping failure interpretation in the API and existing error presentation in Desktop UI. Added a formal visible Start-click negative path using an unavailable executable configured through Runtime Settings.

Iterations:

- MP-079/I1: Planner by current agent for A1: serialize dataset mutations across repository instances/processes, atomically replace complete files, preserve corruption errors, test concurrent HTTP creates and restart before moving to A2. This initial Planner gate precedes the completed local role entries below.
- MP-079/I1: Implementer by current agent for A1: src/persistence/index.ts now locks each dataset across processes, syncs unique temporary files, atomically renames them, bounds Windows contention retries, and preserves corruption and lock errors. tests/persistence-concurrency.test.mjs covers multiple processes, concurrent reads, deletion, wrong datasets, corruption, recovery, and foreign-lock timeout. tests/local-api-product-path.test.mjs and tests/helpers/local-api-process.mjs exercise actual HTTP creation/restart with isolated app data. The persistence acceptance owner document now requires concurrent and restart evidence. No product-module validation was moved into Persistence Infrastructure.
- MP-079/I1: Implementer refinement by current agent for A1: replaced directory-lock contention with exclusive lock-file creation and a shared process-local dataset queue. This avoids Windows directory-deletion races and same-process lock starvation while retaining cross-process exclusion. Atomic replacement retries never delete the target dataset.
- MP-079/I1: Validator by current agent for A1: node --test tests/persistence-concurrency.test.mjs tests/local-api-product-path.test.mjs passed both tests. Fixture-only evidence covers 60 records from local and three independent process writers, concurrent read/replace, deletion, corrupt-file preservation, recovery, and foreign-lock timeout. Real product-path HTTP evidence covers 12 simultaneous authenticated POST /v1/profiles responses with status 201, sidecar restart, and reloaded Profile/Fingerprint/Proxy/Browser Storage/Runtime Settings records. No browser process was needed or claimed for metadata persistence.
- MP-079/I1: Reviewer by current agent for A1: reviewed src/persistence/index.ts and the executable tests after validation. Locking, serialization, atomic replacement, bounded contention retries, and cleanup remain inside Persistence Infrastructure. Tests exercise separate processes and preserve corrupt files and foreign locks. git diff --check passed. Remaining limitation is explicit recovery of a lock left by a crashed writer, not silent overwrite or unsafe lock stealing.
- MP-079/I1: Closer by current agent for A1: reconciled local Planner, Implementer, Validator, and Reviewer evidence and accepted A1 concurrent mutation/restart behavior. Parent MP-079 remains In Progress because A2 through A5 are not accepted. No commit or completed parent delivery is claimed.
- MP-079/I2: Planner by current agent for A2: remove sidecar projection bypass, route read aliases through createLocalAutomationService, preserve items payloads alongside existing collection keys, expose all-profile diagnostics and operation reads through module ports, and verify missing/invalid/insufficient-scope tokens plus real HTTP responses before A3. Operational record cleanup remains A3 work.
- MP-079/I2: Implementer by current agent for A2: removed routeProjection from scripts/local-api/start-local-api.ts. src/automation-api/index.ts now owns read aliases and their scope declarations, adds optional module-owned aggregate-read ports, and preserves both items and existing runtimeSettings/browserStorage collection keys. The sidecar supplies projections through the service ports and aggregates diagnostics across Profiles instead of hardcoding profile-1. Added actual HTTP missing/invalid token tests and executable scope/unavailable-port tests. No raw execution or carrier imports were introduced in the service router.
- MP-079/I2: Validator by current agent for A2: npm run typecheck passed, and node --test tests/automation-api-projection-authorization.test.mjs tests/automation-api-local-service.test.mjs tests/local-api-product-path.test.mjs passed eight tests. Real product-path HTTP checks reject missing/invalid tokens with 401 for all six projections and accept valid tokens with 200, items arrays, and request IDs. Fixture-only executable service checks reject insufficient scopes with 403 before calling a port and report missing diagnostics ports with structured 503 errors.
- MP-079/I2: Reviewer by current agent for A2: inspected router, sidecar, and authorization tests after validation. All product HTTP routes now enter service.handle, scope declarations live with routes, missing ports are bounded, and no Browser Carriers or Runtime Adapter import entered the router. Existing typed collection keys are retained together with items for Desktop UI compatibility. git diff --check passed. CORS is not used as an authorization substitute.
- MP-079/I2: Closer by current agent for A2: reconciled local role evidence and accepted the unified authenticated read path. A3 through A5 remain outstanding, so MP-079 remains In Progress with no parent completion claim.
- MP-079/I3: Planner by current agent for A3: include scripts/**/*.ts in tsconfig.json, move typed runtime/log/audit presentation into src/automation-api/projections.ts, and use actual ProfileOperationRecord.kind/createdAt fields. Add real HTTP audit timestamp/action checks and default-check coverage enforcement. Update standing development guidance for production entry-point typecheck coverage. No Desktop UI control or core record shape changes are planned.
- MP-079/I3: Implementer by current agent for A3: tsconfig.json now includes production scripts; src/automation-api/projections.ts owns typed runtime settings, launch-log, and audit view projections; the sidecar wires those functions without reading nonexistent record fields. Audit uses kind and createdAt, and launch logs exclude Profile creation records. Added compiler-input coverage enforcement and real HTTP operation projection assertions. docs/engineering/03-development-rules.md now records production-entry compiler coverage and thin transport composition requirements.
- MP-079/I3: Validator by current agent for A3: default npm run typecheck passed with scripts/local-api/start-local-api.ts now included. node --test tests/production-entry-typecheck.test.mjs tests/local-api-product-path.test.mjs tests/automation-api-local-service.test.mjs passed eight tests. Source-only compiler configuration checks resolve the actual script into the project inputs. Real product-path HTTP audit evidence contains action create and a parseable updatedAt timestamp, while runtime log projections exclude Profile creation.
- MP-079/I3: Reviewer by current agent for A3: inspected typed API projections, compiler inputs, sidecar wiring, and HTTP assertions after validation. Core record ownership is unchanged, projection functions have no runtime side effects, production scripts are checked by the normal command, and launch/audit presentation no longer guesses nonexistent fields. git diff --check passed.
- MP-079/I3: Closer by current agent for A3: reconciled local role evidence and accepted production-entry compiler coverage and operational projections. MP-079 remains In Progress pending A4 and A5.
- MP-079/I4: Planner by current agent for A4: add optional Client Hints metadata to Fingerprint Core with validation and compatible schema-v1 defaults, map complete metadata and primary locale through Browser Bridge requirements, prepare native Chromium JSON only from that plan in Browser Carriers, and write it inside the real Runtime Adapter before launch. Remove the sidecar translation and composition writeRuntimeConfig escape hatch. Runtime launch settings also remain plan-owned. Validate schema rejection/defaults, generated native payloads, actual Local API launches, browser Client Hints, and matching design records before A5. Local Chromium source/build/dist dependencies are present.
- MP-079/I4: Implementer by current agent for A4: Fingerprint Core owns validated optional Client Hints metadata and compatible resolveClientHints defaults. Browser Bridge emits complete metadata, primary locale, and runtime launch requirements. Native JSON preparation lives in src/browser-carriers/chromium-runtime-config.ts and local writing in src/runtime-adapter/chromium-runtime-config.ts. The real adapter prepares the file before spawning, consumes plan-owned launch settings, and reconciles configured debugging ports with its session endpoint. Removed sidecar translation and composition write callback. Updated both long-lived fingerprint/bridge design records and added fixture/boundary tests plus npm run test:product-runtime for actual Local API-to-Chromium observations. Browser-control and live-cookie features remain out of scope.
- MP-079/I4: Validator by current agent for A4: npm run typecheck passed. Fixture-only and source-only native configuration/boundary checks passed, including 20 targeted tests. Real product-path npm run test:product-runtime launched the configured packaged MaskPilot Chromium through Local API -> Profile Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter and observed User-Agent MaskPilotAudit/1.0, language fr-FR, timezone Europe/Paris, Client Hints platformVersion 10.0.0, architecture x86, bitness 64, mobile false, and custom MaskPilotAudit brand in navigator data and HTTP headers. The generated native file matched observed metadata. Local API Stop returned stopped. No complete fingerprint-surface or Desktop UI workflow claim is made from these scoped observations.
- MP-079/I4: Reviewer by current agent for A4: reviewed schema validation/default ownership, plan-only native translation, Runtime Adapter file writing, thin sidecar wiring, launch settings, executable boundary tests, and product observations. No new top-level module or Chromium source patch was introduced. Native headers and navigator values came from the product launch route rather than a standalone handcrafted native configuration. Remaining carrier status/registry alignment and runtime file cleanup are explicitly the next A5 item, so parent completion is not claimed.
- MP-079/I4: Closer by current agent for A4: reconciled the local roles and accepted plan-derived native configuration and explicit Client Hints preservation using actual packaged product-browser observations. MP-079 remains In Progress for A5 and final regression.
- MP-079/I5: Planner by current agent for A5: add prepared carrier semantics for payload/native configuration preparation, align Bridge native carrier selections and application registry with the actual path, keep diagnostics pending/unverified without browser observations, and retain process state separately. Ensure generated config files and failed launches are cleaned up inside Runtime Adapter, and translate runtime exceptions into failed Profile lifecycle records rather than leaving starting state. Validate unavailable executables, preparation-only executors, carrier failure cleanup, real launch/stop/evidence, and formal desktop regression. No live browser-control or automatic browser observation collector is added.
- MP-079/I5: Implementer by current agent for A5: added prepared carrier outcomes and pending diagnostics messages, aligned native metadata/timezone selection and the composed registry, and removed the implicit synthetic runtime fallback. Runtime Adapter now waits for actual Chromium debugging readiness, cleans owned generated configuration on failed startup/stop/status reconciliation, and shuts down a launched session after carrier failure or exception. Profile Core turns runtime exceptions or missing ports into failed lifecycle records, and API operation status follows the returned Profile rather than always claiming running/stopped. Fixture tests now inject their fake adapter explicitly. Added preparation/failure-cleanup tests and extended actual product-runtime tests with pending evidence, generated-file cleanup, and missing-executable failure states.

- MP-079/I5: Validator by current agent for A5: npm test passed all 220 tests including the default production-entry typecheck. Fixture-only executable checks cover preparation without application, pending diagnostics, carrier error/exception cleanup, rejected non-browser startup cleanup, and unavailable adapter lifecycle failure. Real product-path npm run test:product-runtime passed native Client Hints, language/timezone, header values, generated-file removal after Stop, and a missing executable returning HTTP 503 with failed Profile state. Formal real product-path npm run desktop:smoke emitted MASKPILOT_DESKTOP_SMOKE_OK. npm run desktop:real-actions-smoke emitted MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK after real keyboard name entry, create/edit, visible Start/Stop clicks, WM_CLOSE reconciliation, and unavailable-executable error feedback. Static inspection found 13 approved modules and no module import cycles. git diff --check passed.

- MP-079/I5: Reviewer by current agent for A5: reviewed the final diff, scoped native observations, all 220 passing tests, formal startup, and formal WM_CLOSE/Start/Stop/unavailable-runtime feedback after the validation audit. Preparation never becomes application evidence by itself, product status follows actual runtime/Core results, generated files are owned and cleaned by Runtime Adapter, and injected fixtures are explicit. No UI rendering change was required. The accepted scope excludes new browser-control, live-cookie, or automatic observation-collector features.
- MP-079/I5: Closer by current agent for A5: reconciled the local Planner, Implementer, Validator, and Reviewer records against MP-079/A5, including scoped product runtime and formal Desktop UI success/error paths. Accepted preparation evidence, runtime failure cleanup, and truthful status/error projection. All five local execution items now have separate role evidence and can proceed to parent closeout.

- MP-079/I6: Planner by current agent: MP-079/D8 records the confirmed parser gap, existing scope expansion, owner rule, positive/negative acceptance cases, and source-only verification for MP-079/A6.
- MP-079/I6: Implementer by current agent: tests/backlog-closeout.test.mjs now exempts only the complete approved fixture-only label from the bare-fixture placeholder guard, adds a concrete accepted role fixture, and retains existing malformed-record cases. The acceptance owner document explicitly preserves approved validation labels.

- MP-079/I6: Validator by current agent: source-only node --test tests/backlog-closeout.test.mjs passed all 38 tests, including the new concrete fixture-only role record and every existing malformed/fabricated-record assertion. The exemption is limited to the approved full label and does not permit a bare fixture placeholder.

- MP-079/I6: Reviewer by current agent: inspected the test and owner-document diff after validation. Approved validation labels remain truthful, only the exact fixture-only phrase bypasses the bare-word placeholder check, all original negative assertions remain present, and this correction changes no product execution path. git diff --check passed.

- MP-079/I6: Closer by current agent: reconciled local Planner, Implementer, Validator, and Reviewer evidence for MP-079/A6. The source-only parser correction is accepted and all seven local execution items now satisfy their recorded gates. No product acceptance was inferred from parser checks.

- MP-079/I6: Implementer refinement by current agent: module-specific checklist aggregation now joins acceptance rows with spaces, and a positive two-row persistence fixture guards the newline regression. The acceptance owner document clarifies aggregate coverage without duplicating full checklists in each row.

- MP-079/I6: Validator refresh by current agent: source-only node --test tests/backlog-closeout.test.mjs passed all 38 tests with both approved-type and multi-row persistence positive cases, while every existing malformed and missing-checklist case remains rejected.

- MP-079/I6: Reviewer refresh by current agent: reviewed the final test diff and confirmed checklist term requirements are unchanged, only the separator between matrix rows is normalized. Positive coverage demonstrates complete multi-row records are accepted, and existing incomplete checklist fixtures still fail. No product-path evidence requirement was relaxed. git diff --check passed.

- MP-079/I6: Closer refresh by current agent: reconciled the refreshed I6 Planner, Implementer, Validator, and Reviewer evidence for both approved labels and multi-row checklist aggregation. MP-079/A6 is accepted as source-only acceptance-tooling correctness. All scoped product-path evidence remains the previously validated real HTTP, packaged Chromium, and formal Desktop UI results.

- MP-079/I7: Planner by current agent: MP-079/D10 records A7's code-grounded port reproduction, configuration reader boundary, scope, ownership, and validation plan before edits. Runtime Adapter owns port/process readiness, Browser Carriers owns the native wire limit, Profile Core and Automation API retain failure translation, and tests isolate app data and product processes.

- MP-079/I7: Implementer by current agent: Runtime Adapter validates and preflights explicit ports, captures the exact browser endpoint from its own child stderr, and matches that endpoint before reporting readiness. Browser Carriers enforces the native reader UTF-8 size cap before file creation. Added invalid/numeric and exact-size/multibyte fixture cases, two-Profile occupied-port and oversized API launch checks, and scoped formal-window test process selection to its isolated profile directory. No product directory-override defect was inferred from the disproved hypothesis.

- MP-079/I7: Validator by current agent: fixture-only and source-only npm test passed all 220 tests with default typecheck, exact 1 MiB and multibyte wire-size boundaries, invalid numeric ports, and prior concurrency/authorization/lifecycle cases. Real product-path npm run test:product-runtime passed: occupied-port and oversized-config launches returned HTTP 503 with failed Profile state, the original Profile stayed running, and only its owned native file remained. Actual native UA, Client Hints, language, timezone, and Stop cleanup remained correct. Formal desktop real-actions smoke emitted MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK.

- MP-079/I7: Reviewer by current agent: inspected runtime/carrier/composition diffs and the passing actual browser and formal Desktop results. Port validation precedes file/process allocation, exact child-announced endpoint matching closes the readiness ownership gap, and byte serialization stays inside Browser Carriers. Runtime Adapter retains file/process cleanup and Profile Core retains lifecycle failure translation. Exact-limit, multibyte, invalid-port, occupied-port, oversized launch, and unaffected existing-session cases cover the confirmed omissions. No unsupported directory-override claim or unrelated .idea-to-code history enters the change. git diff --check passed.

- MP-079/I7: Closer by current agent: reconciled all local role evidence against A7, accepted the owned-process readiness and bounded native configuration changes using independent product/fixture evidence, and confirmed formal startup and real-actions smokes both pass. All seven scoped items now satisfy their acceptance mapping. Commit intent is maintainer-authorized closeout; unrelated untracked skill history is excluded.

Role Gates:

- Planner: Current agent refreshed A7 for the maintainer-authorized pre-commit review and recorded MP-079/A1 through MP-079/A7, the execution order, code-grounded findings, module boundaries, product paths, validation types, and matrix before implementation. A5 includes the audited state-assertion correction and structured failure response with formal Desktop UI negative-path verification.
- Implementer: Current agent implemented A7 owned-process readiness and native configuration byte limits as recorded in I7, and implemented MP-079/A1 through MP-079/A7 in the owning modules and changed files including src/persistence/index.ts, src/automation-api/index.ts, src/browser-carriers/chromium-runtime-config.ts, src/runtime-adapter/index.ts, and tests/backlog-closeout.test.mjs, recorded each local Implementer gate above, removed the transport projection/mapping bypasses and synthetic runtime fallback, and added actual HTTP, native runtime, cleanup, compiler, and formal desktop regression coverage. The final A5 refinement uses structured HTTP 503 errors so existing UI error feedback is accurate, and corrects only the stale smoke state assertion rather than product rendering.
- Validator: Current agent recorded real product-path and fixture-only validation for MP-079/A7 in I7, reran all 220 tests, the product runtime suite and both formal desktop smokes successfully, and mapped real product-path validation to MP-079/A1 through MP-079/A5, source-only parser validation to MP-079/A6, and supporting fixture-only checks to the corresponding local I1 through I6 records. The source-only closeout parser checks also pass all 38 cases after preserving the approved fixture-only label. Real product-path evidence covers concurrent HTTP create/restart, authenticated projections, audit fields, configured packaged Chromium metadata, runtime file cleanup, unavailable executable errors, and formal Desktop UI Start/Stop/WM_CLOSE/error feedback. Fixture-only and source-only evidence separately covers failure injection, preparation status, schema rejection/defaults, compiler inputs, and module boundaries. npm test passed 220 tests and npm run test:product-runtime plus both formal desktop smokes passed.
- Reviewer: Current agent reviewed A7 runtime ownership, file-size boundaries, error/state and cleanup evidence in I7, and reviewed MP-079/A1 through MP-079/A7 after validation using git diff and the actual HTTP/runtime/desktop results. Data synchronization stays in Persistence Infrastructure, permission routing and typed views in Automation API, schema/defaults in Fingerprint Core, selection in Browser Bridge, native preparation in Browser Carriers, process/file cleanup in Runtime Adapter, and evidence interpretation in Diagnostics Center. No renderer business logic, new top-level module, or new engineering document was introduced. Static inspection found no cycles among the 13 source modules. Negative coverage includes corrupt data, foreign locks, scopes, invalid metadata, unavailable runtime, carrier exceptions, cleanup, and actual UI error feedback. The stale uppercase-text smoke assertion was corrected from captured UI evidence rather than by changing working product behavior. Residual risk is explicit stale-lock recovery after a writer crash; full network/audio/media capabilities remain outside this scoped repair.
- Closer: Current agent reconciled Planner, Implementer, Validator, and Reviewer evidence for MP-079/A1 through MP-079/A7 and all seven local execution items, including the approved validation-label parser correction. Each acceptance ID maps to passing validation with real Local API, packaged Chromium, and formal Desktop UI observations where affected. The standing acceptance rules and fingerprint/bridge design records were updated in their owner documents. No scoped acceptance remains incomplete. Commit intent is closeout under the maintainer request; Related Commits records the exact closeout subject. The current agent reconciled A7 and I7 evidence before this handoff. The residual stale-lock recovery limitation is separate from validated unavailable-lock behavior.

Risks:

- MP-079/R1: A crashed writer can leave a dataset lock that requires explicit recovery rather than unsafe automatic deletion.
- MP-079/R2: Native runtime changes need product-browser observations and cannot be closed from source or fixture checks alone.

Residual Risks:

- Manual recovery remains necessary when a writer process crash leaves an exclusive dataset lock file, because safe recovery requires confirming that no writer owns the lock before removing it. Subsequent writes time out without overwriting data.

Validation:

- MP-079/A1: Passed. Real product-path Local API HTTP concurrency returned 201 for all twelve unique Profile creates, and a sidecar restart reloaded concurrent-0 through concurrent-11 with their Fingerprint, Proxy, Browser Storage, and Runtime Settings references. The sidecar metadata field persistenceRoot pointed to the isolated app-data persistence directory. Separate fixture checks verified cross-process records, complete-file reads, deletion, corrupt-file preservation, and foreign-lock timeout as detailed in MP-079/I1.
- MP-079/A2: Passed. Real product-path Local API entry `node --import tsx scripts/local-api/start-local-api.ts` reads of all six projection resources returned 401 for missing or invalid tokens, 200 with items arrays for the configured token, and x-maskpilot-request-id headers. The sidecar metadata field url supplied the authenticated loopback service address. Scoped service checks rejected insufficient scopes with 403 before port invocation and returned structured 503 for absent ports, as detailed in MP-079/I2.
- MP-079/A3: Passed. Default npm run typecheck now includes scripts/local-api/start-local-api.ts and reports zero compiler errors. Real product-path Local API /v1/audit-events returned action create with a parseable updatedAt timestamp for profile-1, while /v1/launch-logs excluded the create event. The sidecar metadata field url identified the same running service used for these reads. The compiler-input check and typed projection evidence are detailed in MP-079/I3.
- MP-079/A4: Passed. Real product-path npm run test:product-runtime exercised Local API, Profile Core, Browser Bridge, Browser Carriers, Runtime Adapter, and the packaged MaskPilot Chromium. Its browser observation artifact emitted as JSON contains platformVersion 10.0.0, architecture x86, bitness 64, mobile false, MaskPilotAudit brand, language fr-FR, timezone Europe/Paris, and User-Agent MaskPilotAudit/1.0. Native configuration values matched navigator metadata and HTTP headers. MP-079/I4 separately documents schema/default and boundary checks.
- MP-079/A5: Passed. Real product-path npm run test:product-runtime retained zero browser observations in automatic diagnostic reports while prepared configuration stayed pending and never established acceptance. The runtime-status transition from running to stopped removed generated native files. An unavailable product executable returned HTTP 503 MP_AUTOMATION_UNAVAILABLE. Formal npm run desktop:real-actions-smoke produced user click result Start/Stop success, WM_CLOSE restoration of Start with the stopped state marker, unavailable-runtime error feedback, and MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK. Formal desktop startup emitted MASKPILOT_DESKTOP_SMOKE_OK. MP-079/I5 separately covers carrier exceptions and preparation-only evidence.
- MP-079/A6: Passed. Source-only validation: node --test tests/backlog-closeout.test.mjs passed 38 tests, including a concrete fixture-only Validator record and a complete two-row persistence matrix, while existing placeholder, fabricated actor, malformed acceptance, and unsupported product-proof records remained rejected.

- MP-079/A7: Passed. Real product-path Local API to MaskPilot Chromium validation with npm run test:product-runtime rejected occupied-port and oversized-native-config Profile launches with HTTP 503 while the original runtime stayed running and retained exactly its own generated configuration. The browser observation artifact retained MaskPilotAudit Client Hints and the runtime-status transition from running to stopped cleaned the remaining file. Fixture-only validation covers invalid numeric ports, exact 1 MiB acceptance, one-byte overflow and UTF-8 multibyte overflow. I7 records the complete validation and review evidence.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `fix(runtime): unify profile execution and durable state MP-079` (type: closeout)

### MP-001 Establish clean architecture documentation baseline

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Diagnostics Center
- Desktop UI
- Automation API

Source:

- Maintainer requested a clean documentation-first restart after clearing the repository.

Goal:

Create a clean governance and architecture documentation baseline that future human and AI sessions can follow without drifting into new terminology, mixed-language engineering docs, or side task ledgers.

Acceptance:

- MP-001/A1: `AGENTS.md` exists and gives AI agents short, strict entry rules.
- MP-001/A2: `CONTRIBUTING.md` exists and matches the agent governance model for human contributors.
- MP-001/A3: Engineering documentation is English-only.
- MP-001/A4: User documentation has locale folders under `docs/user/<locale>`.
- MP-001/A5: Stable architecture modules are defined and protected.
- MP-001/A6: The backlog is the only task ledger and is listed last in the engineering documentation index.
- MP-001/A7: Fingerprint implementation schemes are not stored in the backlog.
- MP-001/A8: Browser Bridge and Browser Carriers design are not stored in the backlog.

Validation Matrix:

- MP-001/A1: expected path: AGENTS.md mandatory execution sections and links to authoritative owner documents; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance document ownership, language, entry consistency and task-record separation for this criterion.
- MP-001/A2: expected path: CONTRIBUTING.md human entry and the shared GOV anchors in both audience entries; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance document ownership, language, entry consistency and task-record separation for this criterion.
- MP-001/A3: expected path: English prose in all eight tracked engineering Markdown documents; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance document ownership, language, entry consistency and task-record separation for this criterion.
- MP-001/A4: expected path: existing docs/user/en and docs/user/zh-CN directories and localized guide links; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance document ownership, language, entry consistency and task-record separation for this criterion.
- MP-001/A5: expected path: charter and architecture ownership vocabulary with approved src module paths; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance documentation ownership, Fingerprint Core schema ownership, Browser Bridge ExecutionPlan ownership, Browser Carriers carrier application evidence rules, Diagnostics Center evidence section ownership, Desktop UI control inventory rules and Automation API route coverage obligations are checked as documented boundaries only, with runtime implementation checks not applicable because this task accepts documentation records.
- MP-001/A6: expected path: docs/README.md engineering index with the sole official task ledger linked last; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance document ownership, language, entry consistency and task-record separation for this criterion.
- MP-001/A7: expected path: fingerprint-implementation-matrix.md authoritative scheme tables and ledger task-history separation; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance document ownership, language, entry consistency and task-record separation for this criterion.
- MP-001/A8: expected path: chromium-bridge-architecture.md authoritative design sections and ledger task-history separation; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance document ownership, language, entry consistency and task-record separation for this criterion.

Discoveries:

- MP-001/D1: The task ledger must stay separate from long-lived implementation schemes.
- MP-001/D2: `fingerprint-implementation-matrix.md` and `chromium-bridge-architecture.md` are the proper homes for fingerprint and Bridge/Carrier design.
- MP-001/D3: A separate governance file created ambiguity about where agents should record architecture facts.
- MP-001/D4: Fingerprint capability history must be traceable, but task traceability and implementation-scheme traceability are different responsibilities.

Iterations:

- MP-001/I1: Created initial architecture and governance documentation.
- MP-001/I2: Tightened agent and contributor rules to prevent side documents and concept drift.
- MP-001/I3: Removed the separate governance file, kept fingerprint and Chromium Bridge design documents, and moved the task ledger to `roadmap-and-backlog.md`.

- MP-001/I4: Planner by current agent: Refresh documentation baseline acceptance against the current maintainer-approved execution protocol, document ownership and tracked file inventory. Current maintainer intent is continued independently decidable development with rigorous acceptance and synchronized code/docs. Scope classification: continue the existing MP-001 task after MP-075, not a new global task. File changes yes, semantic impact yes, track required yes because acceptance/status/evidence records change. Workspace checked after 5accb0d, with only pre-existing untracked .idea-to-code/. Required governance and the current record, documentation index, owner files, locale folders and source checks read. Affected path is Governance documentation and record validation only. Current product architecture and the supplied AGENTS.md protocol remain authoritative, including its required detail rather than an invented line-count limit. Refreshed A1-A8 matrices before reconciliation. Plan: preserve historical records, add current structured gates/mappings, execute existing source checks and concrete file/identifier inspection, then perform separate Reviewer/Closer gates. Required validation types are source-only and manual inspection, with no native or formal Desktop behavior accepted by these tasks.

- MP-001/V1: Passed. Repository file list contains only the approved documentation baseline files.
- MP-001/V2: Passed. Engineering docs, `AGENTS.md`, `CONTRIBUTING.md`, and `README.md` contain no Chinese prose.
- MP-001/V3: Passed. Deleted-document and old-name scan found no active references outside explicit forbidden-name rules.
- MP-001/V4: Passed. Source directory rules are present in `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `02-module-boundaries.md`.
- MP-001/V5: Passed. Testing and acceptance standards are required reading for AI agents.

- MP-001/I5: Implementer by current agent: reconciled this existing documentation task into the current structured acceptance format, retaining historical notes and validation records under Iterations. Added current matrices, role gate placeholders, explicit residual/unverified fields and typed related commits. No product code, architecture ownership, source directory, policy anchor or engineering document structure changed. Current acceptance is not yet claimed.

- MP-001/I6: Validator by current agent: source-only checks pass all 44 existing governance/module-path/user-guide cases (runtime/mp-001-mp-002-source-checks.log). Concrete document/identifier observation passes (runtime/mp-001-mp-002-document-observation.log). A1/A2: manual entry/owner inspection and 16 matching GOV anchors across AGENTS.md, CONTRIBUTING.md and the two rule owners. A3: all eight tracked engineering documents pass the non-English prose scan. A4: en and zh-CN folders and localized guide links exist. A5: approved module vocabulary and source-path checks pass. A6: the official ledger is the sole tracked engineering planning record and last engineering-index link. A7/A8: manual inspection confirms stable scheme/design tables remain in the two owning documents while the ledger records task history, supported by owner-claim guard checks. The supplied current execution protocol is retained without an invented size limit. Validation types are source-only and manual inspection, with no product execution or formal UI claim. Reviewer/Closer remain required.

- MP-001/I7: Reviewer by current agent: reviewed current acceptance scope, document/source observations and Git history where applicable against the supplied authority order. This closeout accepts documentation structure, vocabulary and task traceability only, with no product module behavior inferred from source checks. Historical implementation/validation notes remain preserved, current module names and owner links are consistent, and the current role gates are actual sequential work by this agent. The mandatory supplied AGENTS.md detail remains intact. No new side ledger, engineering document, top-level module or policy owner is introduced. No blocker remains for the declared documentation criteria once the final structured record passes.

- MP-001/I8: Closer by current agent: reconciled current Planner, Implementer, Validator and Reviewer records against A1-A8, the 44-case source run, concrete file/identifier observations and applicable Git history. All documentation criteria map to current source/manual evidence with no native behavior accepted. Historical notes remain preserved and the current structured record is ready for its final Done check. Mark this existing Governance task Done after that check, with commit intent closeout. Product-runtime and formal Desktop tasks retain their own incomplete states; the overall development goal remains active.

Role Gates:

- Planner: Current agent recorded MP-001/I4 goal, tracked classification, documentation acceptance matrix and source/manual inspection plan before record changes.
- Implementer: Current agent recorded MP-001/I5 structured record changes, owner links and historical evidence preservation without product code changes.
- Validator: Current agent recorded MP-001/I6 source-only and manual inspection for MP-001/A1 through MP-001/A8, including the 44-case run and concrete source observations.
- Reviewer: Current agent reviewed MP-001/I7 scope, ownership references, historical traceability and documentation acceptance coverage without native claims.
- Closer: Current agent reconciled MP-001/I8 Planner, Implementer, Validator, and Reviewer evidence for A1-A8 and bounded documentation closeout.

Risks:

- MP-001/R1: Too many living documents can cause agents to write records in the wrong place.
- MP-001/R2: Too few design documents can cause long-lived fingerprint implementation schemes to be buried in task history.

Residual Risks:

- MP-001/RR1: Documentation limitation: later edits can introduce drift despite current source checks and ownership review.

Validation:

- MP-001/A1: Passed. Source-only and manual inspection of `AGENTS.md` confirm the scoped AI execution protocol, owner links and mandatory gates. Existing checks pass in runtime/mp-001-mp-002-source-checks.log while preserving the maintainer-supplied detail.
- MP-001/A2: Passed. Source-only inspection of `CONTRIBUTING.md` and the two rule owners confirms audience-specific entry and 16 matching GOV anchors. The concrete observation is recorded in runtime/mp-001-mp-002-document-observation.log.
- MP-001/A3: Passed. Source-only scan of all eight tracked engineering Markdown files and manual language inspection confirm English engineering prose. The recorded scan in runtime/mp-001-mp-002-document-observation.log has no prohibited prose finding.
- MP-001/A4: Passed. Source-only directory and link inspection confirms docs/user/en and docs/user/zh-CN. `tests/user-docs-chromium-guide.test.mjs` checks both localized guides and links in the 44-case source run.
- MP-001/A5: Passed. Source-only `tests/module-paths.test.mjs` and governance ownership checks confirm approved names, src paths and documented responsibility boundaries. The 44-case run in runtime/mp-001-mp-002-source-checks.log passes without accepting module execution behavior.
- MP-001/A6: Passed. Source-only inspection of `docs/README.md` and the tracked engineering file inventory confirms the sole official ledger is the final engineering-index link. The concrete observation log records both conditions.
- MP-001/A7: Passed. Source-only manual inspection of `docs/engineering/fingerprint-implementation-matrix.md` confirms stable scheme tables and owner references. Governance owner-claim scenarios in `tests/backlog-closeout.test.mjs` pass, with task iteration history retained separately.
- MP-001/A8: Passed. Source-only manual inspection of `docs/engineering/chromium-bridge-architecture.md` confirms authoritative design sections and references. Governance document-ownership classification and owner-claim checks in `tests/backlog-closeout.test.mjs` pass for the documentation target.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/README.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/00-project-charter.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `67ffa50` docs: establish architecture baseline MP-001 (type: governance)

- `docs(governance): reconcile baseline task acceptance MP-001 MP-002` (type: closeout)

### MP-002 Normalize task ideas into the clean task ledger

Status: Done

Primary Module: Governance

Affected Modules:

- Governance

Source:

- Maintainer asked for the next todo list and whether prioritized tasks should be generated before feature work.

Goal:

Review task ideas and record still-relevant work in this backlog using `MP-000` IDs, current module names, current acceptance standards, and current architecture vocabulary.

Acceptance:

- MP-002/A1: Tasks are classified as Done, Rejected, Deferred, or recorded as current `MP-000` tasks.
- MP-002/A2: Non-`MP-000` labels are references only.
- MP-002/A3: No P0/P1, D1/D2, row, phase, or sprint label becomes a global task ID.
- MP-002/A4: Ideas must be classified by module and acceptance criteria before becoming tasks.

Validation Matrix:

- MP-002/A1: expected path: 84 unique MP-numbered current task records with valid declared statuses; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance unique task identifiers, valid statuses, module classification and acceptance-linked records.
- MP-002/A2: expected path: reference-only labels remaining outside global task headings; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance unique task identifiers, valid statuses, module classification and acceptance-linked records.
- MP-002/A3: expected path: global heading identifiers using MP plus three digits with no row/priority/sprint identifiers; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance unique task identifiers, valid statuses, module classification and acceptance-linked records.
- MP-002/A4: expected path: Primary Module and declared acceptance bullets in every current task record; negative and invalid inputs: missing files, inconsistent owners, invalid identifiers or undeclared records are rejected by existing checks; boundary cases: audience-specific entries and documentation-only module references; unavailable dependencies: required repository files and Git objects are locally available; state transitions: current record moves to Done only after fresh role evidence; rollback or cancellation: record-only changes preserve historical implementation notes; error reporting: source assertions identify the affected document or record; observability: source-only checks and manual file inspection are recorded per criterion; real product-path effects: no product behavior or runtime execution is changed by this documentation-record task; module-specific requirements: Governance unique task identifiers, valid statuses, module classification and acceptance-linked records.

Discoveries:

- MP-002/D1: The next development step should be a backlog normalization pass before feature implementation, otherwise implementation work can outrun task traceability.
- MP-002/D2: Governance hardening should stay ahead of feature work because later Profile, Fingerprint, Browser Bridge, Browser Carriers, Diagnostics, and Automation tasks depend on consistent task records.

Iterations:

- MP-002/I1: Recorded the next prioritized tasks as `MP-006` through `MP-012`.
- MP-002/I2: Kept `MP-006` as Ready and later feature tasks as Proposed so validation hardening is completed before product module implementation.

- MP-002/I3: Planner by current agent: Reconcile recorded task ideas, global identifiers, module classification and current acceptance vocabulary without creating a new plan or changing product scope. Current maintainer intent is continued independently decidable development with rigorous acceptance and synchronized code/docs. Scope classification: continue the existing MP-002 task after MP-075, not a new global task. File changes yes, semantic impact yes, track required yes because acceptance/status/evidence records change. Workspace checked after 5accb0d, with only pre-existing untracked .idea-to-code/. Required governance and the current record, documentation index, owner files, locale folders and source checks read. Affected path is Governance documentation and record validation only. Current product architecture and the supplied AGENTS.md protocol remain authoritative, including its required detail rather than an invented line-count limit. Refreshed A1-A4 matrices before reconciliation. Plan: preserve historical records, add current structured gates/mappings, execute existing source checks and concrete file/identifier inspection, then perform separate Reviewer/Closer gates. Required validation types are source-only and manual inspection, with no native or formal Desktop behavior accepted by these tasks.

- MP-002/V1: Passed. Current next-step work is recorded as `MP-006` through `MP-012` using current module names, acceptance criteria, and backlog status values.

- MP-002/I4: Implementer by current agent: reconciled this existing documentation task into the current structured acceptance format, retaining historical notes and validation records under Iterations. Added current matrices, role gate placeholders, explicit residual/unverified fields and typed related commits. No product code, architecture ownership, source directory, policy anchor or engineering document structure changed. MP-002's non-module catch-all affected label is scoped to Governance for this record-only work. Current acceptance is not yet claimed.

- MP-002/I5: Validator by current agent: source-only checks pass all 44 existing governance/module-path/user-guide cases (runtime/mp-001-mp-002-source-checks.log). Concrete document/identifier observation passes (runtime/mp-001-mp-002-document-observation.log). A1: all 84 current task records have unique MP IDs and permitted statuses. A2/A3: all global headings use the declared MP-number format and other labels remain local/reference text. A4: every current record declares a primary module and acceptance bullets. Git history inspection of 2c57812 independently confirms MP-006 through MP-012 had module/acceptance declarations before the Profile model implementation in 5cb6cb6 (runtime/mp-002-history-observation.log). Validation types are source-only and manual inspection, with no product execution or formal UI claim. Reviewer/Closer remain required.

- MP-002/I6: Reviewer by current agent: reviewed current acceptance scope, document/source observations and Git history where applicable against the supplied authority order. This closeout accepts documentation structure, vocabulary and task traceability only, with no product module behavior inferred from source checks. Historical implementation/validation notes remain preserved, current module names and owner links are consistent, and the current role gates are actual sequential work by this agent. The mandatory supplied AGENTS.md detail remains intact. No new side ledger, engineering document, top-level module or policy owner is introduced. No blocker remains for the declared documentation criteria once the final structured record passes.

- MP-002/I7: Closer by current agent: reconciled current Planner, Implementer, Validator and Reviewer records against A1-A4, the 44-case source run, concrete file/identifier observations and applicable Git history. All documentation criteria map to current source/manual evidence with no native behavior accepted. Historical notes remain preserved and the current structured record is ready for its final Done check. Mark this existing Governance task Done after that check, with commit intent closeout. Product-runtime and formal Desktop tasks retain their own incomplete states; the overall development goal remains active.

Role Gates:

- Planner: Current agent recorded MP-002/I3 goal, tracked classification, documentation acceptance matrix and source/manual inspection plan before record changes.
- Implementer: Current agent recorded MP-002/I4 structured record changes, owner links and historical evidence preservation without product code changes.
- Validator: Current agent recorded MP-002/I5 source-only and manual inspection for MP-002/A1 through MP-002/A4, including the 44-case run and concrete source observations.
- Reviewer: Current agent reviewed MP-002/I6 scope, ownership references, historical traceability and documentation acceptance coverage without native claims.
- Closer: Current agent reconciled MP-002/I7 Planner, Implementer, Validator, and Reviewer evidence for A1-A4 and bounded documentation closeout.

Risks:

- MP-002/R1: The new task list is intentionally high-level. Each task must refine implementation details inside its own task entry before code changes begin.

Residual Risks:

- MP-002/RR1: Documentation limitation: later edits can introduce drift despite current source checks and ownership review.

Validation:

- MP-002/A1: Passed. Source-only inspection records 84 unique current MP task IDs with permitted statuses in runtime/mp-001-mp-002-document-observation.log. `tests/backlog-closeout.test.mjs` enforces task structure and unique global identifiers.
- MP-002/A2: Passed. Source-only heading inspection and `tests/backlog-closeout.test.mjs` confirm other labels remain references or local sub-identifiers rather than global tasks. The current record inventory contains only MP-numbered task headings.
- MP-002/A3: Passed. Source-only identifier inspection records all global headings in the approved three-digit MP form without priority, row or sprint identifiers. The concrete 84-record observation and existing governance tests pass.
- MP-002/A4: Passed. Source-only Git history inspection of `2c57812` confirms MP-006 through MP-012 had module and acceptance declarations before the Profile model commit `5cb6cb6`. Current inspection also confirms those fields for all 84 records in runtime/mp-002-history-observation.log and runtime/mp-001-mp-002-document-observation.log.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `2c57812` docs: normalize next backlog tasks MP-002 (type: governance)

- `docs(governance): reconcile baseline task acceptance MP-001 MP-002` (type: closeout)

### MP-003 Rebuild fingerprint architecture records

Status: Done

Primary Module: Fingerprint Core

Affected Modules:

- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Automation API
- Desktop UI

Source:

- Maintainer asked to preserve fingerprint architecture records in the new documentation model.

Goal:

Record fingerprint design knowledge in the new documentation model without terminology drift or using the backlog as a capability matrix.

Acceptance:

- MP-003/A1: Fingerprint capability implementation schemes are recorded in `fingerprint-implementation-matrix.md`.
- MP-003/A2: Browser Bridge groups, carrier inventory, and Chromium execution rules are recorded in `chromium-bridge-architecture.md`.
- MP-003/A3: The backlog records task progress, risks, and validation only.
- MP-003/A4: Every recorded concept uses current official module names.
- MP-003/A5: Carrier mechanisms do not shape product-level fingerprint data.

Discoveries:

- MP-003/D1: Fingerprint records should cover browser-observable areas: navigator identity, locale/time, screen, graphics, font/text, canvas/audio/layout, media/capability, network, automation, workers, and diagnostics.
- MP-003/D2: Bridge records should separate bridge group, carrier mechanism, diagnostics evidence, and reopen conditions.
- MP-003/D3: `fingerprint-implementation-matrix.md` is the correct place for capability-level schemes.
- MP-003/D4: `chromium-bridge-architecture.md` is the correct place for Browser Bridge and Browser Carriers strategy.

Iterations:

- MP-003/I1: Reviewed fingerprint and bridge design material.
- MP-003/I2: Recorded capability-level scheme records in `fingerprint-implementation-matrix.md`.
- MP-003/I3: Recorded Browser Bridge and Browser Carriers strategy in `chromium-bridge-architecture.md`.

Risks:

- MP-003/R1: A design record is not proof that the repository currently implements the behavior.
- MP-003/R2: Assumptions must not become product evidence without diagnostics.

Validation:

- MP-003/V1: Passed. Capability coverage is recorded in `fingerprint-implementation-matrix.md`.
- MP-003/V2: Passed. Browser Bridge and Browser Carriers summaries are recorded in `chromium-bridge-architecture.md`.

Follow-up Tasks:

- none

Related Architecture Docs:

- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `67ffa50` docs: establish architecture baseline MP-001

### MP-004 Establish project skeleton and tooling

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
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

Source:

- Maintainer asked to start running the new project from the clean engineering skeleton.

Goal:

Create the first runnable engineering skeleton using the approved module paths, TypeScript baseline, npm scripts, and validation commands.

Acceptance:

- MP-004/A1: Root tooling files exist for npm and TypeScript.
- MP-004/A2: Source directories use only approved module paths.
- MP-004/A3: Alias directories such as `carrier/`, `storage/`, `storage-state/`, or `persistence-infrastructure/` are not created.
- MP-004/A4: `npm run typecheck` succeeds.
- MP-004/A5: `npm test` succeeds or reports a concrete unverified reason.
- MP-004/A6: README documents the baseline development commands.

Discoveries:

- MP-004/D1: Existing reference material uses npm and TypeScript. The new project should keep current MaskPilot module paths instead of reproducing the previous package layout.

Iterations:

- MP-004/I1: Create minimal TypeScript project skeleton.

Risks:

- MP-004/R1: Tooling should remain minimal until the first real module needs additional build, lint, test, desktop, or runtime dependencies.

Validation:

- MP-004/V1: Passed. `npm install` completed and produced a minimal npm lockfile.
- MP-004/V2: Passed. `npm run typecheck` completed successfully.
- MP-004/V3: Passed. `npm test` completed successfully with the module path guard test.
- MP-004/V4: Passed. Source directory scan confirmed only approved module paths exist under `src/`.

Follow-up Tasks:

- none

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `73cacc5` chore: establish project skeleton MP-004

### MP-005 Enforce backlog closeout before task commits

Status: Done

Primary Module: Governance

Affected Modules:

- Governance

Source:

- Maintainer reported that a completed task had not been marked Done in the backlog before commit.

Goal:

Prevent completed implementation commits from landing while their backlog entries still show stale status, pending commit notes, or missing validation results.

Acceptance:

- MP-005/A1: Agent entry rules require backlog closeout before committing a completed tracked task.
- MP-005/A2: Contributor rules require backlog closeout before committing a completed tracked task.
- MP-005/A3: Development rules make stale backlog closeout a hard-rule violation.
- MP-005/A4: MP-004 backlog status and related commit notes are corrected.

Discoveries:

- MP-005/D1: MP-004 implementation was committed before the backlog entry was fully synchronized to `Done` and before related commit notes were corrected.
- MP-005/D2: The prior rules required backlog updates, but did not explicitly forbid committing while the backlog still contained stale `In Progress` or `pending` values.

Iterations:

- MP-005/I1: Added explicit backlog closeout gates to `AGENTS.md`, `CONTRIBUTING.md`, and `03-development-rules.md`.
- MP-005/I2: Corrected MP-004 task status and related commit notes.

Risks:

- MP-005/R1: Exact commit hashes cannot be known before a commit is created. The backlog should still record status, validation, and a commit subject or task reference before commit; exact hashes may be added in a later ledger maintenance commit when useful.

Validation:

- MP-005/V1: Passed. MP-004 status is `Done`.
- MP-005/V2: Passed. MP-004 validation results are recorded.
- MP-005/V3: Passed. Rules now explicitly prohibit committing completed tracked tasks with stale `In Progress`, `pending`, or missing validation values.

Follow-up Tasks:

- none

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`

Related Commits:

- `test: enforce backlog closeout MP-005`
- `test: tighten backlog closeout validation MP-005`

### MP-006 Strengthen backlog structure validation

Status: Done

Primary Module: Governance

Affected Modules:

- Governance

Source:

- Maintainer asked whether future tasks will always be traceable from entry through completion, testing, acceptance, and commits.

Goal:

Add automated validation that protects the task ledger structure before feature development grows the backlog.

Acceptance:

- MP-006/A1: Backlog tests verify every task has required sections.
- MP-006/A2: Backlog tests verify every task ID uses `MP-000`.
- MP-006/A3: Backlog tests verify every task status is one of the documented status values.
- MP-006/A4: Backlog tests verify Done tasks contain passed validation and concrete related commit records.
- MP-006/A5: Validation failures point to the task ID and missing or invalid section.
- MP-006/A6: Governance docs require root-cause governance updates when validation or review exposes a repeatable process failure.

Discoveries:

- MP-006/D1: Existing tests protected Done-task closeout, but did not enforce full task block structure or allowed status values.
- MP-006/D2: Several completed tasks were valid in intent but did not yet include every template section, so structure validation had to normalize existing records first.
- MP-006/D3: A structural test alone is not enough. Future agents also need an explicit governance rule that process failures must be fixed at the root documentation level.

Iterations:

- MP-006/I1: Added required-section, status-value, task-ID, and acceptance-ID checks to the backlog test.
- MP-006/I2: Preserved the existing Done-task closeout checks for passed validation and concrete related commit records.
- MP-006/I3: Normalized existing task records so all current tasks follow the task template.
- MP-006/I4: Added root-cause governance failure handling rules to agent, contributor, development, and testing documentation.

Risks:

- MP-006/R1: Over-strict validation can make legitimate planning tasks hard to record. Tests should enforce structure without forcing implementation-level detail before discovery.

Validation:

- MP-006/V1: Passed. `npm test` validates task IDs, required sections, allowed statuses, acceptance IDs, Done-task validation evidence, and Done-task related commit records.
- MP-006/V2: Passed. `npm test` validates that authoritative governance docs contain root-cause process failure handling rules.

Follow-up Tasks:

- none

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `test: strengthen backlog structure validation MP-006`

### MP-007 Establish Profile Core minimum model

Status: Done

Primary Module: Profile Core

Affected Modules:

- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Persistence Infrastructure

Source:

- Architecture rule: Profile Core is the launch and management entry point.

Goal:

Define the minimum Profile Core model and API boundary so profile-driven development can start without letting browser execution mechanisms shape product data.

Acceptance:

- MP-007/A1: Profile data model owns references to Fingerprint, Browser Storage, Proxy, and Runtime Settings.
- MP-007/A2: Profile lifecycle states are defined without mixing runtime diagnostics or carrier details into Profile Core.
- MP-007/A3: Profile create, read, update, delete, and launch-intent boundaries are represented in code or contract tests.
- MP-007/A4: Persistence ownership is explicit and does not move product semantics into `src/persistence/`.

Discoveries:

- MP-007/D1: Profile Core can define stable references to other product modules without importing those modules or duplicating their internal data.
- MP-007/D2: Launch should start as a ProfileLaunchIntent product request. Browser Bridge and Runtime Adapter can consume later boundaries, but Profile Core must not own ExecutionPlan or runtime side effects.
- MP-007/D3: The current test runner executes `.test.ts` files as runtime tests under Node, so TypeScript-only contract tests should not use the `.test.ts` suffix until a TS runtime/build path exists.

Iterations:

- MP-007/I1: Added Profile, ProfileReferences, ProfileLifecycleStatus, CRUD input, repository port, validation error, lifecycle helpers, and launch intent contract.
- MP-007/I2: Added a TypeScript contract file for Profile Core API shape.
- MP-007/I3: Added a runtime boundary test that prevents Profile Core from importing execution or diagnostics modules and from owning ExecutionPlan or carrier details.

Risks:

- MP-007/R1: Adding too much launch behavior to Profile Core can blur the boundary with Runtime Adapter and Browser Bridge.

Validation:

- MP-007/V1: Passed. `npm test` completed successfully.
- MP-007/V2: Passed. TypeScript contract validates Profile references, lifecycle helpers, CRUD repository boundary, and launch intent shape.
- MP-007/V3: Passed. Runtime boundary test confirms Profile Core does not import Browser Bridge, Browser Carriers, Runtime Adapter, or Diagnostics Center.

Follow-up Tasks:

- MP-007/F1: Future Persistence Infrastructure work should provide concrete repository adapters without moving Profile Core lifecycle semantics into `src/persistence/`.

Related Architecture Docs:

- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`

Related Commits:

- `feat(profile): establish minimum profile model MP-007`

### MP-008 Establish Fingerprint Core minimum schema

Status: Done

Primary Module: Fingerprint Core

Affected Modules:

- Fingerprint Core
- Profile Core
- Browser Bridge
- Diagnostics Center
- Persistence Infrastructure

Source:

- Architecture rule: Fingerprint Core owns fingerprint data and must remain profile-driven.

Goal:

Define the minimum fingerprint schema, validation model, and update path that can support future add, edit, delete, and diagnostics workflows.

Acceptance:

- MP-008/A1: Fingerprint schema separates product-level fingerprint data from Browser Carrier execution details.
- MP-008/A2: Fingerprint records are attachable to Profile Core without duplicating profile lifecycle data.
- MP-008/A3: Schema supports future field-level additions without changing carrier contracts first.
- MP-008/A4: Fingerprint validation errors are structured and testable.
- MP-008/A5: Fingerprint implementation scheme updates are reflected in `fingerprint-implementation-matrix.md` when needed.

Discoveries:

- MP-008/D1: Fingerprint Core can define product-level schema groups without importing Browser Bridge, Browser Carriers, Runtime Adapter, or Diagnostics Center.
- MP-008/D2: The minimum schema should start with coherent groups: browser, locale, display, hardware, graphics, and media.
- MP-008/D3: Field definitions need to record default behavior, validation, migration strategy, coherence rules, and diagnostic expectations so future fields can be added without carrier-driven schema drift.

Iterations:

- MP-008/I1: Added Fingerprint, FingerprintSchema, grouped schema types, field definitions, repository port, validation issue model, lifecycle helpers, and CRUD helpers.
- MP-008/I2: Added a TypeScript contract file for Fingerprint Core schema and repository shape.
- MP-008/I3: Added runtime boundary tests that prevent Fingerprint Core from importing execution modules or modeling execution mechanisms.
- MP-008/I4: Updated `fingerprint-implementation-matrix.md` with the minimum schema baseline.

Risks:

- MP-008/R1: Naming drift can reintroduce top-level concepts such as Identity or Surface. Schema names must stay within approved architecture vocabulary.

Validation:

- MP-008/V1: Passed. `npm test` completed successfully.
- MP-008/V2: Passed. TypeScript contract validates Fingerprint schema, field definitions, repository boundary, lifecycle helpers, and structured validation issues.
- MP-008/V3: Passed. Runtime boundary test confirms Fingerprint Core does not import Browser Bridge, Browser Carriers, or Runtime Adapter.
- MP-008/V4: Passed. Runtime boundary test confirms Fingerprint Core does not model ExecutionPlan or execution mechanisms.

Follow-up Tasks:

- MP-008/F1: MP-009 should consume Fingerprint Core schema through Browser Bridge input contracts without changing Fingerprint Core ownership.

Related Architecture Docs:

- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`

Related Commits:

- `feat(fingerprint): establish minimum schema MP-008`

### MP-009 Establish Browser Bridge minimum contract

Status: Done

Primary Module: Browser Bridge

Affected Modules:

- Browser Bridge
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Browser Carriers
- Diagnostics Center

Source:

- Architecture rule: Browser Bridge owns the browser boundary, mapping, orchestration, carrier selection, and ExecutionPlan output.

Goal:

Create the minimum Browser Bridge contract that converts profile-driven product configuration into an ExecutionPlan without implementing carrier mechanisms inside Browser Bridge.

Acceptance:

- MP-009/A1: Browser Bridge input contract accepts Profile-owned configuration through explicit module boundaries.
- MP-009/A2: ExecutionPlan output records selected carrier requirements without exposing product data ownership to Browser Carriers.
- MP-009/A3: Browser Bridge validation rejects unsupported or conflicting carrier requirements.
- MP-009/A4: Browser Bridge and Browser Carriers rules are updated in `chromium-bridge-architecture.md` when design details change.

Discoveries:

- MP-009/D1: Browser Bridge can consume Fingerprint Core schema and profile-owned references without importing Browser Carriers or Runtime Adapter implementations.
- MP-009/D2: ExecutionPlan is useful as an output artifact only when each requirement preserves owner module, source path, Bridge group, carrier category, expected value, and diagnostic expectation.
- MP-009/D3: Runtime Settings must be able to restrict allowed carrier categories so Browser Bridge validation can reject unsupported requirements before execution.

Iterations:

- MP-009/I1: Added BrowserBridgeInput, FingerprintBridgeInput, BrowserStorageBridgeInput, ProxyBridgeInput, RuntimeSettingsBridgeInput, ExecutionPlan, CarrierRequirement, diagnostics expectation, validation issue, and validation error contracts.
- MP-009/I2: Added createExecutionPlan and validation for required inputs, schema version, target browser, duplicate requirement IDs, disallowed carrier categories, proxy requirements, and diagnostic-only policy.
- MP-009/I3: Added a TypeScript contract file for Browser Bridge input and ExecutionPlan shape.
- MP-009/I4: Added runtime boundary tests that prevent Browser Bridge from importing Browser Carriers or Runtime Adapter and from implementing execution behavior.
- MP-009/I5: Updated `chromium-bridge-architecture.md` with the minimum Bridge contract.

Risks:

- MP-009/R1: Defining ExecutionPlan too early as a product model would weaken the Browser Bridge boundary.

Validation:

- MP-009/V1: Passed. `npm test` completed successfully.
- MP-009/V2: Passed. TypeScript contract validates Browser Bridge input, ExecutionPlan, CarrierRequirement, and validation issue shapes.
- MP-009/V3: Passed. Runtime boundary test confirms Browser Bridge does not import Browser Carriers or Runtime Adapter.
- MP-009/V4: Passed. Runtime boundary test confirms Browser Bridge exposes planning only and does not implement execution operations.

Follow-up Tasks:

- MP-009/F1: MP-010 should define Browser Carriers interfaces that consume ExecutionPlan requirements without accepting raw Fingerprint Core data directly.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`

Related Commits:

- `feat(bridge): establish execution plan contract MP-009`

### MP-010 Establish Browser Carriers minimum interfaces

Status: Done

Primary Module: Browser Carriers

Affected Modules:

- Browser Carriers
- Browser Bridge
- Runtime Adapter
- Diagnostics Center

Source:

- Architecture rule: Browser Carriers implement patch, hook, inject, CDP, args, and proxy mechanisms selected by Browser Bridge.

Goal:

Define minimum Browser Carrier interfaces for execution mechanisms while keeping carrier behavior dependent on Browser Bridge planning.

Acceptance:

- MP-010/A1: Carrier interfaces are grouped by mechanism without becoming product-level modules.
- MP-010/A2: Carrier implementations cannot accept raw Fingerprint Core data directly.
- MP-010/A3: Carrier results produce diagnostics evidence hooks or structured execution output.
- MP-010/A4: Carrier names may appear in ExecutionPlan and diagnostics only, not as product schema ownership.

Discoveries:

- MP-010/D1: Browser Carriers can depend on Browser Bridge `CarrierRequirement` records without importing product data modules directly.
- MP-010/D2: Carrier execution results should preserve Bridge group, owner, source path, expected value, observable, and evidence source so Diagnostics Center can consume structured evidence later.
- MP-010/D3: Unsupported carrier categories should produce structured `unsupported` results instead of allowing ad hoc execution paths.

Iterations:

- MP-010/I1: Added CarrierExecutionContext, CarrierExecutionResult, CarrierDiagnosticPayload, CarrierExecutor, CarrierExecutorRegistry, and CarrierExecutionError.
- MP-010/I2: Added registry creation, single requirement execution, batch requirement execution, and result creation helpers.
- MP-010/I3: Added a TypeScript contract file proving Browser Carriers consume Browser Bridge requirements.
- MP-010/I4: Added runtime boundary tests preventing direct product data imports and ExecutionPlan creation.
- MP-010/I5: Updated `chromium-bridge-architecture.md` with the minimum Browser Carriers contract.

Risks:

- MP-010/R1: Carrier interfaces can accidentally become the real fingerprint schema if Browser Bridge input and output contracts are too loose.

Validation:

- MP-010/V1: Passed. `npm test` completed successfully.
- MP-010/V2: Passed. TypeScript contract validates carrier executor, registry, execution context, and execution result shapes.
- MP-010/V3: Passed. Runtime boundary test confirms Browser Carriers do not import Fingerprint Core, Profile Core, Browser Storage, Proxy Core, or Runtime Settings.
- MP-010/V4: Passed. Runtime boundary test confirms Browser Carriers consume `CarrierRequirement` and do not create ExecutionPlan or own Browser Bridge input.

Follow-up Tasks:

- MP-010/F1: MP-011 should define Diagnostics Center records that can consume CarrierExecutionResult without making Diagnostics own product configuration.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`

Related Commits:

- `feat(carriers): establish execution interfaces MP-010`

### MP-011 Establish Diagnostics Center acceptance model

Status: Done

Primary Module: Diagnostics Center

Affected Modules:

- Diagnostics Center
- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Automation API
- Desktop UI

Source:

- Architecture rule: Diagnostics Center owns evidence and acceptance.

Goal:

Define the minimum diagnostics model that can record runtime evidence for fingerprint behavior, Browser Bridge planning, carrier execution, and UI/API status reporting.

Acceptance:

- MP-011/A1: Diagnostics records separate planned configuration, executed carrier behavior, observed browser evidence, and acceptance result.
- MP-011/A2: Diagnostics can represent pending, passed, failed, partial, and unverified evidence states.
- MP-011/A3: Diagnostics data can be rendered by Desktop UI without UI owning analysis rules.
- MP-011/A4: Automation API can read diagnostics through bounded contracts without bypassing product modules.

Discoveries:

- MP-011/D1: Diagnostics Center can consume Browser Bridge plans and Browser Carriers results without importing product configuration modules directly.
- MP-011/D2: Planned configuration is not proof by itself. It can explain intent and keep a report pending when no evidence exists, but acceptance must come from carrier or observed browser evidence.
- MP-011/D3: UI/API projections should render diagnostics reports and rows without owning analysis rules.

Iterations:

- MP-011/I1: Added DiagnosticReportInput, BrowserObservation, DiagnosticReport, PlannedConfigurationEvidence, CarrierEvidenceRecord, DiagnosticAcceptance, and DiagnosticViewModel.
- MP-011/I2: Added report builder, acceptance summarizer, carrier-result mapping, and UI/API view model projection.
- MP-011/I3: Added TypeScript contract coverage for report and view model shapes.
- MP-011/I4: Added runtime boundary tests that prevent Diagnostics Center from importing product configuration modules or owning profile, fingerprint, bridge, or carrier operations.
- MP-011/I5: Updated testing and acceptance standards to define the minimum diagnostics report separation.

Risks:

- MP-011/R1: Diagnostics can become a second product state store if it starts owning Profile or Fingerprint data instead of evidence.

Validation:

- MP-011/V1: Passed. `npm test` completed successfully.
- MP-011/V2: Passed. TypeScript contract validates Diagnostics report, browser observation, and view model shapes.
- MP-011/V3: Passed. Runtime boundary test confirms Diagnostics Center does not import Profile Core, Fingerprint Core, Browser Storage, Proxy Core, or Runtime Settings.
- MP-011/V4: Passed. Runtime boundary test confirms Diagnostics Center owns evidence and acceptance only.

Follow-up Tasks:

- MP-011/F1: MP-025 should add audit and launch logs as diagnostics evidence inputs without treating logs as diagnostics reports.

Related Architecture Docs:

- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`

Related Commits:

- `feat(diagnostics): establish acceptance model MP-011`

### MP-012 Establish Automation API minimum boundary

Status: Done

Primary Module: Automation API

Affected Modules:

- Automation API
- Profile Core
- Fingerprint Core
- Browser Bridge
- Diagnostics Center
- Desktop UI

Source:

- Maintainer identified secondary development and AI Agent usage as a development priority.

Goal:

Define the minimum Automation API boundary for external development and AI Agent usage without allowing API shortcuts around Profile Core, Fingerprint Core, Browser Bridge, or Diagnostics Center.

Acceptance:

- MP-012/A1: Automation API exposes bounded operations for profile, fingerprint, launch, and diagnostics workflows.
- MP-012/A2: Automation API contracts do not expose carrier implementation shortcuts as product actions.
- MP-012/A3: Automation API calls are auditable and schema-defined.
- MP-012/A4: Desktop UI and Automation API share product behavior through the same module boundaries rather than duplicated business logic.

Discoveries:

- MP-012/D1: Automation API needs to describe product operations, Agent Tool mappings, and Browser Control entry points as one bounded contract so later SDK, Browser Control, and Agent Tool work cannot become separate product paths.
- MP-012/D2: Browser Control and Agent Tool capabilities must remain routed through Profile Core, Fingerprint Core, Browser Bridge, and Diagnostics Center instead of exposing carrier operations or raw browser control as product-level shortcuts.

Iterations:

- MP-012/I1: Added the Automation API capability model with schema version, namespace, scopes, compatibility policy, shared behavior boundary, operation descriptors, Agent Tool definitions, structured errors, and audit records.
- MP-012/I2: Added type and boundary tests that enforce Automation API contracts and prevent direct imports of Browser Carriers or Runtime Adapter.

Risks:

- MP-012/R1: Agent convenience methods can bypass architecture unless contracts explicitly route through product modules.

Validation:

- MP-012/V1: Passed. `npm test` validates Automation API type contracts, boundary rules, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-012/F1: MP-026 should implement Browser Control API behavior behind the Automation API contract.
- MP-012/F2: MP-027 should implement Agent Tool API behavior behind the Automation API contract.

Related Architecture Docs:

- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`

Related Commits:

- `feat(automation): establish api boundary MP-012`

### MP-013 Normalize reference capability coverage into the current backlog

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Automation API
- Desktop UI
- Persistence Infrastructure

Source:

- Maintainer requested autonomous development toward functional parity by decomposing approved reference material into current architecture tasks.

Goal:

Convert relevant product capabilities into current `MP-000` backlog tasks using current module names, current architecture boundaries, and current acceptance standards without treating reference material as public product history.

Acceptance:

- MP-013/A1: Relevant capabilities are represented as current MaskPilot backlog tasks.
- MP-013/A2: Tasks use official module names and do not introduce old package names as architecture concepts.
- MP-013/A3: Tasks describe current product goals, boundaries, acceptance, validation, and risks.
- MP-013/A4: Existing `MP-011` and `MP-012` remain the next interface-boundary tasks before broader runtime/API implementation.

Discoveries:

- MP-013/D1: The current skeleton has stable Profile, Fingerprint, Browser Bridge, and Browser Carriers contracts, but still needs Diagnostics, Automation API, Persistence, Browser Storage, Proxy, Runtime Settings, Runtime Adapter, Local API, Desktop UI, audit/logging, device catalog, runtime script, and Chromium governance capabilities before functional parity.
- MP-013/D2: Reference material includes both completed product capabilities and lower-priority polish. The current backlog should prioritize core engine closure and product boundaries before workflow polish.
- MP-013/D3: Browser Control and Agent Tool API work should remain behind the shared Automation API boundary, not become separate paths that bypass Profile Core, Browser Bridge, or Diagnostics Center.
- MP-013/D4: Chromium patch and runtime verification work belongs behind Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics evidence gates.

Iterations:

- MP-013/I1: Preserved `MP-011` as the next Ready task for Diagnostics Center.
- MP-013/I2: Preserved `MP-012` as the Automation API boundary task.
- MP-013/I3: Added follow-on tasks for persistence, browser storage, proxy, runtime settings, runtime adapter, profile orchestration, device catalog, runtime scripts, Chromium governance, Local API, Desktop UI, audit/logging, Browser Control, Agent Tool, SDK, and product validation.

Risks:

- MP-013/R1: Capability decomposition is intentionally architecture-level. Each task must refine implementation details inside its own task before code changes begin.
- MP-013/R2: Some reference capabilities depend on local Chromium builds, external proxy/network evidence, Electron packaging, or real browser devices; those must remain explicit validation gates instead of vague deferrals.

Validation:

- MP-013/V1: Passed. Current tasks are recorded as `MP-011` through `MP-028` using current module names and current acceptance standards.
- MP-013/V2: Passed. Reference material was classified as input only; task descriptions use current MaskPilot goals rather than implementation sourcing.

Follow-up Tasks:

- MP-013/F1: Continue with `MP-011` before implementing broader runtime and API tasks.

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `docs: normalize reference capability backlog MP-013`

### MP-014 Establish Persistence Infrastructure baseline

Status: Done

Primary Module: Persistence Infrastructure

Affected Modules:

- Persistence Infrastructure
- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Diagnostics Center

Source:

- Current architecture requires durable local storage for module-owned data.

Goal:

Define the local persistence baseline for repositories, migrations, data integrity, and sensitive-field boundaries without moving product semantics into `src/persistence/`.

Acceptance:

- MP-014/A1: Persistence interfaces and migration model are defined under `src/persistence/`.
- MP-014/A2: Product modules keep lifecycle and validation semantics outside Persistence Infrastructure.
- MP-014/A3: Repository contracts cover profiles, fingerprints, browser storage references, proxies, runtime settings, diagnostics, launch logs, and audit events where appropriate.
- MP-014/A4: Sensitive-field handling and redaction requirements are explicit before storing proxy credentials, cookies, tokens, or secrets.

Discoveries:

- MP-014/D1: Persistence Infrastructure must describe durable datasets and storage primitives without importing product modules or owning lifecycle, coherence, launch, or diagnostics semantics.
- MP-014/D2: Sensitive data handling needs to be part of the baseline because browser storage, proxy credentials, diagnostics evidence, runtime paths, and audit payloads can contain secrets or local machine details.

Iterations:

- MP-014/I1: Added the Persistence Infrastructure baseline with dataset inventory, repository port, migration plan, integrity check records, sensitive-field rules, and redaction helper.
- MP-014/I2: Added type and boundary tests that enforce dataset coverage and prevent Persistence Infrastructure from importing product modules or owning product actions.

Risks:

- MP-014/R1: A repository layer can become an accidental product model if it starts owning validation or lifecycle transitions.

Validation:

- MP-014/V1: Passed. `npm test` validates Persistence Infrastructure contracts, product-boundary rules, required dataset coverage, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-014/F1: MP-015 should define Browser Storage product data on top of Persistence Infrastructure without moving cookie or session semantics into `src/persistence/`.
- MP-014/F2: A later backend implementation task should add concrete SQLite or file-store adapters behind the repository port.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(persistence): establish infrastructure baseline MP-014`

### MP-015 Establish Browser Storage baseline

Status: Done

Primary Module: Browser Storage

Affected Modules:

- Browser Storage
- Profile Core
- Persistence Infrastructure
- Runtime Adapter
- Diagnostics Center

Source:

- Current architecture treats cookies, localStorage, IndexedDB, cache, service workers, and session data as Browser Storage attached to Profile.

Goal:

Define Browser Storage data contracts for profile-bound cookies and site storage operations without mixing them into Fingerprint Core or generic persistence semantics.

Acceptance:

- MP-015/A1: Browser Storage owns cookie snapshot and site storage contracts.
- MP-015/A2: Browser Storage references attach to Profile Core by stable ID.
- MP-015/A3: Import, export, clear, and isolation semantics are represented in contracts or tests.
- MP-015/A4: Sensitive cookie values and storage payloads have redaction or encryption requirements before durable storage.

Discoveries:

- MP-015/D1: Browser Storage needs to own cookies, localStorage, IndexedDB, cache, service workers, and session data as profile-bound product data, while Persistence Infrastructure only stores durable records.
- MP-015/D2: Cookie and browser storage data can affect account state, but it must not become Fingerprint Core schema because it is mutable profile storage rather than static fingerprint configuration.

Iterations:

- MP-015/I1: Added Browser Storage references, cookie snapshots, site storage bundles, import/export/clear action plans, isolation checks, repository port, sensitive-field rules, and cookie redaction.
- MP-015/I2: Added type and boundary tests that cover storage areas, import/export/clear semantics, isolation, sensitive handling, and separation from Fingerprint Core and execution modules.

Risks:

- MP-015/R1: Browser Storage can be mistaken for Fingerprint Core because cookies affect account state. It must remain profile storage data, not static fingerprint schema.

Validation:

- MP-015/V1: Passed. `npm test` validates Browser Storage contracts, storage-area coverage, sensitive handling, module boundary rules, backlog closeout rules, and existing tests.

Follow-up Tasks:

- MP-015/F1: Runtime Adapter work should implement concrete browser import, export, and clear execution for Browser Storage action plans.
- MP-015/F2: A later Persistence adapter task should store Browser Storage records through `src/persistence/` without moving Browser Storage semantics into Persistence Infrastructure.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`

Related Commits:

- `feat(browser-storage): establish storage baseline MP-015`

### MP-016 Establish Proxy Core baseline

Status: Done

Primary Module: Proxy Core

Affected Modules:

- Proxy Core
- Profile Core
- Runtime Settings
- Browser Bridge
- Diagnostics Center
- Persistence Infrastructure

Source:

- Current architecture requires per-profile proxy configuration and network consistency evidence.

Goal:

Define proxy configuration, validation, redaction, binding, and route evidence contracts without making network spoofing claims that lack Diagnostics evidence.

Acceptance:

- MP-016/A1: Proxy Core schema supports HTTP, HTTPS, SOCKS5, authentication metadata, and public redaction.
- MP-016/A2: Proxy binding to Profile is represented by stable references.
- MP-016/A3: Proxy checks distinguish TCP connectivity, exit IP, route evidence, and external facts that may be unavailable locally.
- MP-016/A4: Browser Bridge consumes only bounded proxy input and Diagnostics records network evidence separately.

Discoveries:

- MP-016/D1: Proxy Core should use network exit and route evidence language, not broader identity terminology, so it does not overclaim what proxy configuration proves.
- MP-016/D2: TCP connectivity, exit IP, route evidence, and external facts need separate result types because some facts require endpoint-backed evidence and may be unavailable locally.

Iterations:

- MP-016/I1: Added Proxy Core schema for HTTP, HTTPS, SOCKS5, credentials, geo hints, public redaction, Profile binding, Bridge input projection, route evidence, WebRTC policy expectation, and unverified external facts.
- MP-016/I2: Added type and boundary tests that cover proxy schema, public redaction, binding, checks, and prevention of execution-module imports or browser-native network patching claims.

Risks:

- MP-016/R1: Network Identity work can overpromise TLS, JA3, DNS, or proxy-layer control unless evidence is endpoint-backed.

Validation:

- MP-016/V1: Passed. `npm test` validates Proxy Core contracts, redaction, Profile binding, network evidence separation, module boundary rules, backlog closeout rules, and existing tests.

Follow-up Tasks:

- MP-016/F1: Browser Bridge work should consume `ProxyBridgeInput` only and keep proxy execution decisions in the Bridge plan.
- MP-016/F2: Diagnostics Center work should store TCP, exit IP, route evidence, and external facts as separate network evidence records.
- MP-016/F3: Runtime or infrastructure work should implement concrete proxy checks without moving network execution into Proxy Core.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(proxy): establish core baseline MP-016`

### MP-017 Establish Runtime Settings baseline

Status: Done

Primary Module: Runtime Settings

Affected Modules:

- Runtime Settings
- Profile Core
- Browser Bridge
- Runtime Adapter
- Automation API

Source:

- Current architecture requires runtime path, browser version, launch policy, startup args, extension policy, and headless/headful settings.

Goal:

Define runtime settings contracts that can feed Browser Bridge and Runtime Adapter without letting UI, Automation API, or raw startup args bypass product policy.

Acceptance:

- MP-017/A1: Runtime Settings owns browser target, runtime path, launch args policy, extension policy, headless/headful mode, and allowed carrier categories.
- MP-017/A2: Startup args are filtered through an allowlist/denylist contract.
- MP-017/A3: Browser UI locale and certificate error policy are represented as runtime policies, not fingerprint fields.
- MP-017/A4: Runtime Settings can be attached to Profile Core by stable ID.

Discoveries:

- MP-017/D1: Runtime Settings must own launch policy inputs, including browser UI locale and certificate error policy, without moving those settings into Fingerprint Core.
- MP-017/D2: Startup args need explicit allowlist and denylist decisions before they can reach Browser Bridge or Runtime Adapter, because raw args can change browser behavior outside product policy.

Iterations:

- MP-017/I1: Added Runtime Settings schema for browser target, runtime paths, browser version, headless/headful mode, launch args policy, extension policy, browser UI locale, certificate error policy, allowed carrier categories, and Profile attachment.
- MP-017/I2: Added startup arg filtering, Bridge input projection, type tests, and boundary tests that prevent Runtime Settings from owning browser launch, ExecutionPlan creation, carrier execution, or fingerprint schema.

Risks:

- MP-017/R1: Advanced launch args can alter browser behavior and weaken fingerprint consistency if treated as normal UI fields.

Validation:

- MP-017/V1: Passed. `npm test` validates Runtime Settings contracts, startup arg filtering, Profile reference, Bridge input projection, module boundary rules, backlog closeout rules, and existing tests.

Follow-up Tasks:

- MP-017/F1: Runtime Adapter work should verify concrete Chromium compatibility for allowed and blocked startup args.
- MP-017/F2: Browser Bridge work should consume Runtime Settings through bounded input projections rather than raw UI or Automation API fields.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(runtime-settings): establish launch policy baseline MP-017`

### MP-018 Establish Runtime Adapter baseline

Status: Done

Primary Module: Runtime Adapter

Affected Modules:

- Runtime Adapter
- Browser Bridge
- Browser Carriers
- Runtime Settings
- Diagnostics Center

Source:

- Current architecture requires concrete runtime integration after Browser Bridge and Browser Carriers contracts.

Goal:

Define runtime session, launch, shutdown, process state, CDP attach, and browser adapter contracts that apply ExecutionPlan requirements without owning product data.

Acceptance:

- MP-018/A1: Runtime Adapter consumes ExecutionPlan and Browser Carrier results without changing product configuration.
- MP-018/A2: Runtime sessions record process ID, CDP endpoint, target browser, status, timestamps, and failure details.
- MP-018/A3: Launch and shutdown contracts distinguish normal stop, failed start, crash, and timeout.
- MP-018/A4: Runtime Adapter emits diagnostics/audit-ready events without owning Diagnostics analysis rules.

Discoveries:

- MP-018/D1: Runtime Adapter is the first module that may consume both Browser Bridge plans and Browser Carriers, but it must not read product modules or create plans.
- MP-018/D2: Runtime events should be diagnostics/audit-ready evidence records while Diagnostics Center remains responsible for interpreting acceptance.

Iterations:

- MP-018/I1: Added Runtime Adapter contracts for launch requests, runtime sessions, process and CDP fields, stop reasons, failures, CDP attachment, adapter ports, and runtime events.
- MP-018/I2: Added carrier-application coordination that consumes an ExecutionPlan and CarrierExecutorRegistry, records carrier results, and updates session state without changing product configuration.
- MP-018/I3: Added type and boundary tests that prevent Runtime Adapter from importing product modules or owning Profile, Fingerprint, Runtime Settings, or ExecutionPlan creation.

Risks:

- MP-018/R1: Runtime Adapter can become a hidden orchestration layer if it creates plans or reads product modules directly.

Validation:

- MP-018/V1: Passed. `npm test` validates Runtime Adapter contracts, carrier-result consumption, process/CDP/session state fields, module boundary rules, backlog closeout rules, and existing tests.

Follow-up Tasks:

- MP-018/F1: A concrete Chromium adapter should implement process spawn, CDP readiness polling, shutdown, crash detection, and timeout handling behind the Runtime Adapter contract.
- MP-018/F2: Diagnostics Center work should consume Runtime Adapter events as evidence without moving acceptance rules into Runtime Adapter.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(runtime-adapter): establish adapter baseline MP-018`

### MP-019 Establish profile orchestration service

Status: Done

Primary Module: Profile Core

Affected Modules:

- Profile Core
- Persistence Infrastructure
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Browser Bridge
- Runtime Adapter
- Diagnostics Center

Source:

- Current architecture requires an end-to-end profile lifecycle from durable creation through launch, stop, diagnostics, and failure recording.

Goal:

Create a profile orchestration boundary that coordinates module references while preserving each module's ownership.

Acceptance:

- MP-019/A1: Profile lifecycle supports created, ready, starting, running, stopping, stopped, failed, and crashed or an explicitly justified current subset.
- MP-019/A2: Create flow binds Fingerprint, Browser Storage, Proxy, and Runtime Settings references.
- MP-019/A3: Launch flow routes through Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics-ready events.
- MP-019/A4: Stop/failure flow records status, errors, and launch log information without leaking secrets.

Discoveries:

- MP-019/D1: Profile orchestration fits inside Profile Core only if it remains an intent and lifecycle boundary; Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics Center must still own their concrete work.
- MP-019/D2: The existing test setup runs `.mjs` tests as JavaScript and `.ts` contract files through typecheck, so runtime `.mjs` tests must not import TypeScript source files directly.

Iterations:

- MP-019/I1: Expanded Profile lifecycle from the initial subset to created, ready, starting, running, stopping, stopped, failed, crashed, and archived.
- MP-019/I2: Added Profile launch and stop intents, explicit workflow route labels, operation records, failure context, and redacted fields for launch log style records.
- MP-019/I3: Added orchestration boundary tests while preserving the existing Profile Core rule that it does not import execution or diagnostics modules and does not own ExecutionPlan.

Risks:

- MP-019/R1: Orchestration can blur module ownership unless boundaries stay explicit in contracts and tests.

Validation:

- MP-019/V1: Passed. `npm test` validates Profile orchestration lifecycle, module route labels, redacted operation records, Profile Core boundary rules, backlog closeout rules, and existing tests.

Follow-up Tasks:

- MP-019/F1: A later service implementation should connect Profile launch intent to Browser Bridge and Runtime Adapter through explicit application-layer composition.
- MP-019/F2: Launch log persistence should store Profile operation records without leaking proxy references, runtime paths, tokens, or browser storage secrets.

Related Architecture Docs:

- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`

Related Commits:

- `feat(profile): establish orchestration boundary MP-019`

### MP-020 Establish device profile catalog and template generation

Status: Done

Primary Module: Fingerprint Core

Affected Modules:

- Fingerprint Core
- Profile Core
- Diagnostics Center
- Automation API
- Desktop UI

Source:

- Current product model requires coherent device-profile templates rather than random field stitching.

Goal:

Define a desktop-first, mobile-ready device profile catalog that can generate coherent fingerprint defaults and explain future device-family gates.

Acceptance:

- MP-020/A1: Catalog entries group OS, browser major, Client Hints, locale/timezone, screen/DPR, hardware, fonts, graphics, media, and diagnostics expectations.
- MP-020/A2: Desktop templates are available without promising unsupported mobile behavior.
- MP-020/A3: Android and iOS families are represented only as future gated families until runtime behavior is designed and validated.
- MP-020/A4: Template generation is stable per profile and supports explicit overrides without regenerating on every launch.

Discoveries:

- MP-020/D1: Device profile catalog belongs in Fingerprint Core as coherent data defaults and diagnostics expectations, while execution readiness still depends on Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics Center.
- MP-020/D2: Mobile families must remain future-gated because a mobile user agent alone does not prove viewport, DPR, touch, sensors, media, or engine behavior.

Iterations:

- MP-020/I1: Added available desktop catalog entries for Windows, macOS, and Linux Chromium profiles with coherent browser, locale, display, hardware, graphics, media, and diagnostics expectation data.
- MP-020/I2: Added future-gated Android and iOS catalog entries with explicit gates instead of exposing them as available product presets.
- MP-020/I3: Added stable generation by profile ID, catalog entry ID, and optional salt, with explicit override support for selected schema fields.
- MP-020/I4: Updated `docs/engineering/fingerprint-implementation-matrix.md` with device profile catalog entries and generation rules.

Risks:

- MP-020/R1: Mobile templates can become misleading if represented by desktop Chromium plus a mobile user agent alone.

Validation:

- MP-020/V1: Passed. `npm test` validates device catalog entries, mobile gating, stable generation hooks, override support, Fingerprint Core boundary rules, backlog closeout rules, and existing tests.

Follow-up Tasks:

- MP-020/F1: Browser Bridge work should map catalog-generated schema fields without treating catalog IDs as execution mechanisms.
- MP-020/F2: Diagnostics Center work should expose catalog expectations in reports without making future mobile families appear supported.
- MP-020/F3: Mobile families require separate runtime and diagnostics design before becoming available catalog entries.

Related Architecture Docs:

- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(fingerprint): establish device catalog MP-020`

### MP-021 Establish fingerprint runtime script carrier baseline

Status: Done

Primary Module: Browser Carriers

Affected Modules:

- Browser Carriers
- Browser Bridge
- Fingerprint Core
- Runtime Adapter
- Diagnostics Center

Source:

- Current engine plan requires hook and inject carriers for browser-observable JavaScript surfaces.

Goal:

Define and implement the first safe runtime script carrier boundary for page and context propagation without turning runtime script helpers into product schema.

Acceptance:

- MP-021/A1: Runtime script carrier consumes Browser Bridge requirements only.
- MP-021/A2: Supported hook/inject surfaces are grouped by Bridge group and diagnostics expectation.
- MP-021/A3: Context coverage for page, iframe, worker, shared worker, service worker, or worklet is explicit and evidence-gated.
- MP-021/A4: Runtime script output avoids secrets and exposes only browser-observable non-sensitive values.

Discoveries:

- MP-021/D1: Runtime script behavior belongs in Browser Carriers and must consume Browser Bridge requirements only; it must not introduce a second fingerprint schema.
- MP-021/D2: Page and iframe coverage can be declared as baseline surfaces, while worker, shared worker, service worker, and worklet coverage must remain evidence-gated until browser observations prove propagation.

Iterations:

- MP-021/I1: Added a fingerprint runtime script manifest with supported hook/inject carrier kinds, Bridge-grouped surfaces, context coverage, evidence gates, and output policy.
- MP-021/I2: Added runtime script payload generation from CarrierRequirement records with sensitive value redaction.
- MP-021/I3: Added hook/inject runtime script carrier executor factories that emit carrier results without reading product modules or defining product schema.
- MP-021/I4: Updated `docs/engineering/chromium-bridge-architecture.md` with the runtime script carrier baseline and evidence requirements.

Risks:

- MP-021/R1: Runtime scripts can silently become a second fingerprint schema if they introduce fields not owned by Fingerprint Core.

Validation:

- MP-021/V1: Passed. `npm test` validates runtime script carrier contracts, context coverage, sensitive output redaction, Browser Carriers boundary rules, backlog closeout rules, and existing tests.

Follow-up Tasks:

- MP-021/F1: Runtime Adapter work should install hook/inject runtime script payloads into concrete browser contexts and report per-context evidence.
- MP-021/F2: Diagnostics Center work should compare runtime script carrier results with page, iframe, worker, shared worker, service worker, and worklet observations before marking acceptance passed.

Related Architecture Docs:

- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(carriers): establish runtime script baseline MP-021`

### MP-022 Establish Chromium patchset governance and verification

Status: Done

Primary Module: Browser Carriers

Affected Modules:

- Browser Carriers
- Browser Bridge
- Runtime Adapter
- Diagnostics Center

Source:

- Current engine plan requires native patch carriers only behind Bridge group ownership and diagnostics evidence.

Goal:

Define patchset structure, version targeting, apply/export/verify workflow, and runtime evidence gates for Chromium-native carrier work.

Acceptance:

- MP-022/A1: Patch carriers require Fingerprint Core ownership, Browser Bridge group, Runtime Adapter impact, Diagnostics evidence, and reopen condition.
- MP-022/A2: Patchset files are version-scoped and do not live inside product schema modules.
- MP-022/A3: Verification commands distinguish local unit tests, Chromium build checks, and runtime browser evidence.
- MP-022/A4: Missing Chromium source/build artifacts are recorded as concrete unverified facts, not vague blockers.

Discoveries:

- MP-022/D1: Patch carriers need a governance record before any native patch file exists, because patch work can otherwise bypass Fingerprint Core ownership and Diagnostics evidence gates.
- MP-022/D2: Missing Chromium source trees, build outputs, or runtime evidence must be recorded as concrete unverified facts tied to verification commands, not as vague blockers.

Iterations:

- MP-022/I1: Added Chromium patchset governance contracts for version-scoped targets, patch carrier records, verification commands, and unverified facts.
- MP-022/I2: Added validation that each patch carrier record requires Fingerprint Core ownership, Browser Bridge group, Runtime Adapter impact, Diagnostics evidence, reopen condition, version-scoped patchset path, and local/build/runtime verification layers.
- MP-022/I3: Added tests for patchset governance ownership, version-scoped paths, verification layers, and unverified facts.
- MP-022/I4: Updated `docs/engineering/chromium-bridge-architecture.md` with patchset governance and verification rules.

Risks:

- MP-022/R1: Native patch work can dominate the architecture unless every patch is tied to a current product field and diagnostics gate.

Validation:

- MP-022/V1: Passed. `npm test` validates patchset governance contracts, verification-layer separation, unverified fact handling, Browser Carriers boundary rules, backlog closeout rules, and existing tests.

Follow-up Tasks:

- MP-022/F1: Future native patch work must add version-scoped patch carrier records before adding patch files.
- MP-022/F2: Concrete Chromium build verification remains unverified until a Chromium source checkout and build output are available.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(carriers): establish patchset governance MP-022`

### MP-023 Establish Local Management API baseline

Status: Done

Primary Module: Automation API

Affected Modules:

- Automation API
- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Diagnostics Center
- Persistence Infrastructure

Source:

- Current architecture requires a local API used by Desktop UI, SDKs, and agents through the same profile-driven product path.

Goal:

Define the local Management API boundary for durable resources, structured errors, auth scopes, idempotency, and audit-ready operations.

Acceptance:

- MP-023/A1: Management API exposes bounded profile, fingerprint/template, browser storage, proxy, runtime settings, diagnostics, launch log, and audit resources.
- MP-023/A2: API contracts preserve module ownership and do not expose Browser Carrier shortcuts as product actions.
- MP-023/A3: Error model, request ID, token scope, idempotency, and compatibility metadata are defined.
- MP-023/A4: Desktop UI and Automation API share the same module behavior instead of duplicated business logic.

Discoveries:

- MP-023/D1: Local Management API belongs inside Automation API as a contract over product modules, not as a separate side API or carrier-facing shortcut.
- MP-023/D2: Durable resources need explicit owners, scopes, persistence datasets, sensitive fields, and audit categories before a concrete local server can be implemented safely.

Iterations:

- MP-023/I1: Added Local Management API contract metadata for namespace, request ID, local token header, structured errors, token scopes, idempotency, compatibility, resources, and endpoints.
- MP-023/I2: Added bounded resources for profiles, fingerprints, fingerprint templates, browser storage, proxies, runtime settings, diagnostics, launch logs, and audit events.
- MP-023/I3: Added structured Automation API error responses and tests for resource coverage, metadata, shared module routing, and no Browser Carrier shortcuts.

Risks:

- MP-023/R1: Local API can become a bypass around product modules if endpoint convenience outruns module contracts. Current contract mitigates this by recording route-through modules and refusing raw carrier actions.

Validation:

- MP-023/V1: Passed. `npm test` validates Local Management API contract shape, durable resource coverage, request/auth/error/idempotency/compatibility metadata, shared Desktop UI and Automation API behavior, no Browser Carrier shortcuts, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-023/F1: Future concrete local server work must implement this contract behind Automation API without duplicating product module logic.
- MP-023/F2: Desktop UI should consume API projections derived from this contract rather than owning product behavior.

Related Architecture Docs:

- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`

Related Commits:

- `feat(automation): establish management api baseline MP-023`

### MP-024 Establish Desktop UI foundation

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API
- Profile Core
- Diagnostics Center

Source:

- Current product requires a desktop operator workflow while keeping UI rendering separate from product logic.

Goal:

Define and implement the first Desktop UI foundation for profile, proxy, settings, diagnostics, and status workflows through API projections only.

Acceptance:

- MP-024/A1: Desktop UI renders view models or API projections without owning business logic.
- MP-024/A2: User-facing text is prepared for localization infrastructure.
- MP-024/A3: Profile create/edit/start/stop/diagnose flows use product APIs or module boundaries.
- MP-024/A4: Diagnostics view renders evidence reports without owning analysis rules.

Discoveries:

- MP-024/D1: Desktop UI should start as a view-model and action-projection contract over Automation API, not as a renderer that owns product behavior.
- MP-024/D2: Start, stop, and diagnose controls need bounded Automation API operation IDs before a concrete Electron or web renderer can wire buttons safely.
- MP-024/D3: UI localization can be enforced early by using text keys in committed UI contracts instead of committed user-facing labels.

Iterations:

- MP-024/I1: Added Desktop UI model contracts for navigation, views, action projections, localization keys, API projection metadata, and status polling.
- MP-024/I2: Added Desktop UI workflows for profile create/edit/start/stop/diagnose, proxy create/check, browser storage import/export/clear, settings update, diagnostics export/compare, and runtime status polling.
- MP-024/I3: Added bounded `profile.stop` Automation API contract so the Desktop UI stop action routes through product modules instead of raw browser control.
- MP-024/I4: Added Desktop UI contract and boundary tests for API projection ownership, i18n keys, workflow coverage, and no business logic ownership.

Risks:

- MP-024/R1: Desktop UI can accidentally become the schema if forms drive product fields instead of rendering product contracts. Current tests block direct product-module imports and business-logic ownership in `src/desktop-ui`.

Validation:

- MP-024/V1: Passed. `npm test` validates Desktop UI view-model contracts, action coverage, localization-key usage, API projection source, no direct imports of product modules, no UI-owned business logic, updated Automation API stop contract, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-024/F1: Future concrete renderer work should consume `DesktopUiModel` and localization resources instead of creating product logic in UI components.
- MP-024/F2: Browser Storage cookie import/export/clear and proxy check need concrete Automation API operations before renderer buttons become available product actions.
- MP-024/F3: Visual UI parity with the previous desktop application remains a later renderer implementation task after the API and view-model contracts are stable.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(desktop-ui): establish projection foundation MP-024`

### MP-025 Establish audit and launch log model

Status: Done

Primary Module: Diagnostics Center

Affected Modules:

- Diagnostics Center
- Profile Core
- Runtime Adapter
- Automation API
- Persistence Infrastructure

Source:

- Current architecture requires traceable operations, launch lifecycle records, and safe redaction.

Goal:

Define audit events and launch logs as evidence inputs that support diagnostics, API, and UI traceability without logging secrets.

Acceptance:

- MP-025/A1: Audit events record actor, category, action, resource references, risk level, redacted payload, and timestamp.
- MP-025/A2: Launch logs record profile ID, runtime session, status, timings, process metadata, and failure summaries.
- MP-025/A3: Logs do not store proxy passwords, cookies, tokens, typed text, raw CDP payloads, or other secrets.
- MP-025/A4: Diagnostics Center can consume logs as evidence inputs without treating logs as diagnostics reports.

Discoveries:

- MP-025/D1: Audit events and launch logs belong to Diagnostics Center as operational evidence inputs; they must not be counted as browser-observed acceptance proof.
- MP-025/D2: Redaction has to happen at the log model boundary and at Persistence sensitive-field policy, because failures and audit payloads can carry tokens, cookies, typed text, raw CDP payloads, credentials, or local runtime paths.

Iterations:

- MP-025/I1: Added audit event records with actor, category, action, resource references, risk, redacted payload, and timestamp.
- MP-025/I2: Added launch log records with profile ID, runtime session, plan ID, status, timings, process summary, failure summary, duration, and redacted fields.
- MP-025/I3: Added operational evidence conversion for audit events and launch logs while keeping acceptance calculation based on planned, carrier, and observed evidence only.
- MP-025/I4: Added Persistence sensitive-field rules for launch logs and tests for redaction and Diagnostics input separation.

Risks:

- MP-025/R1: Logs can be mistaken for diagnostics evidence unless they are clearly labeled as inputs. Current implementation labels them as `operationalEvidence` and keeps them out of acceptance scoring.

Validation:

- MP-025/V1: Passed. `npm test` validates audit event and launch log contracts, secret redaction, operational evidence conversion, logs not being acceptance proof, Persistence sensitive-field rules, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-025/F1: Future concrete Profile Core, Runtime Adapter, Automation API, and Desktop UI flows should write these records through Persistence without adding a second log schema.
- MP-025/F2: Browser Control and Agent Tool APIs must reuse the audit event model and keep sensitive action inputs redacted.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(diagnostics): establish audit launch log model MP-025`

### MP-026 Establish Browser Control API

Status: Done

Primary Module: Automation API

Affected Modules:

- Automation API
- Profile Core
- Runtime Adapter
- Diagnostics Center
- Desktop UI

Source:

- Current architecture requires bounded active-browser actions for running MaskPilot Profiles.

Goal:

Define Browser Control API actions for running profile sessions without exposing raw CDP or external browser launch paths.

Acceptance:

- MP-026/A1: Browser Control attaches only to running MaskPilot profile sessions.
- MP-026/A2: Actions are bounded and schema-defined, such as page listing, page state, screenshot, navigate, wait, click, type, JSON-value evaluation, and downloads metadata.
- MP-026/A3: Browser Control writes audit events without storing typed text, secrets, or raw evaluation contents.
- MP-026/A4: Browser Control preserves Profile, Runtime Settings, Browser Bridge, Browser Carriers, proxy, Browser Storage, and Diagnostics boundaries.

Discoveries:

- MP-026/D1: Browser Control belongs inside Automation API as bounded action definitions for running MaskPilot profile sessions, not as raw CDP or external browser attachment.
- MP-026/D2: JSON-value evaluation must be a named high-risk action with redacted expression/output fields; arbitrary script execution remains outside the stable contract.

Iterations:

- MP-026/I1: Added `BrowserControlApiContract` with running-profile attachment, raw CDP disabled, external browser attachment disabled, arbitrary script disabled, route-through modules, and bounded action definitions.
- MP-026/I2: Added schema-defined actions for list pages, page state, screenshot, navigate, wait for selector, click, type, JSON-value evaluation, and downloads metadata.
- MP-026/I3: Added audit redaction for typed text, expression input, raw evaluation, and evaluation values.
- MP-026/I4: Added Browser Control contract and boundary tests.

Risks:

- MP-026/R1: Browser Control can become raw CDP exposure if action schemas are not bounded. Current tests enforce `rawCdpAllowed: false`, no external browser attachment, and no raw CDP command contract.

Validation:

- MP-026/V1: Passed. `npm test` validates Browser Control action coverage, running-profile attachment, raw CDP and external browser restrictions, sensitive audit redaction, product module routing, Automation API contract types, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-026/F1: Future Runtime Adapter implementation must execute these actions only against active MaskPilot profile sessions.
- MP-026/F2: Agent Tool API must wrap Browser Control through these bounded actions and must not expose `evaluateJson` as a general act-on-page tool without separate risk gating.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(automation): establish browser control api MP-026`

### MP-027 Establish Agent Tool API

Status: Done

Primary Module: Automation API

Affected Modules:

- Automation API
- Profile Core
- Browser Bridge
- Runtime Adapter
- Diagnostics Center

Source:

- Current architecture requires AI Agent-safe actions over product boundaries.

Goal:

Define an Agent Tool API manifest and bounded run contract that wraps Management API, Browser Control API, and Diagnostics without exposing raw browser control primitives.

Acceptance:

- MP-027/A1: Agent tools have explicit names, input schemas, risk levels, required scopes, and output summaries.
- MP-027/A2: Agent tools create, select, start, inspect, capture, act, and diagnose through product modules only.
- MP-027/A3: Agent actions write audit events and avoid storing sensitive page input or raw browser protocol payloads.
- MP-027/A4: Agent Tool API does not expose raw CDP, arbitrary script execution, or external Chrome launch as stable product actions.

Discoveries:

- MP-027/D1: Agent Tool API should be a manifest and run contract over Management API, Browser Control API, and Diagnostics, not a new execution path.
- MP-027/D2: `actOnPage` must expose only bounded browser actions and must not include JSON evaluation or arbitrary script execution by default.

Iterations:

- MP-027/I1: Added `AgentToolApiContract` with endpoint, manifest version, raw CDP disabled, arbitrary script disabled, external browser launch disabled, and tool definitions.
- MP-027/I2: Expanded agent tool definitions with required scopes, wrapped product operations, output summaries, running-profile requirements, and bounded Browser Control action allowlists.
- MP-027/I3: Added tools for discover, create, select, start, inspect, capture, act, and diagnose workflows.
- MP-027/I4: Added Agent Tool API contract and boundary tests.

Risks:

- MP-027/R1: Agent convenience can bypass architecture unless every tool maps to a product boundary and permission scope. Current contract requires `requiredScopes`, `wraps`, and raw-browser restrictions for every tool.

Validation:

- MP-027/V1: Passed. `npm test` validates Agent Tool API tool coverage, required scopes, wrapped product operations, output summaries, running-profile requirements, bounded `actOnPage` actions, raw CDP/arbitrary script/external browser restrictions, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-027/F1: Future concrete agent runner implementation must create audit events with redacted sensitive inputs for every tool call.
- MP-027/F2: Any future agent access to JSON-value evaluation needs separate risk gating and must not be added to `actOnPage` silently.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(automation): establish agent tool api MP-027`

### MP-028 Establish SDK and contract examples

Status: Done

Primary Module: Automation API

Affected Modules:

- Automation API
- Desktop UI
- Diagnostics Center

Source:

- Current architecture requires developer-facing contracts for second-party development without bypassing local product APIs.

Goal:

Define SDK contract examples for Management API, Browser Control API, Agent Tool API, diagnostics, errors, scopes, and idempotency.

Acceptance:

- MP-028/A1: SDK contracts mirror public API namespace, schema version, error model, scopes, and compatibility policy.
- MP-028/A2: SDK examples use MaskPilot Profile paths and do not launch external Chrome.
- MP-028/A3: Contract tests exercise representative profile lifecycle, browser control, agent tool, and diagnostics paths.
- MP-028/A4: SDK artifacts do not become a separate source of product truth from Automation API contracts.

Discoveries:

- MP-028/D1: SDK examples should be generated from Automation API contracts and marked as examples, not treated as an independent SDK product truth.
- MP-028/D2: Examples need to cover error, scope, and idempotency behavior early because these are the parts most likely to be copied incorrectly by second-party integrations.

Iterations:

- MP-028/I1: Added SDK contract example records for Management API profile creation, Browser Control page state, Agent Tool page bundle capture, diagnostics reads, structured errors, scopes, and idempotency.
- MP-028/I2: Added SDK examples to Automation API capabilities while keeping `sourceOfTruth` set to Automation API contract.
- MP-028/I3: Added contract and boundary tests for namespace, schema version, errors, scopes, idempotency, MaskPilot-managed profile paths, and no SDK-as-product-truth behavior.

Risks:

- MP-028/R1: SDKs can freeze unstable API behavior if contract versioning and compatibility policy are weak. Current examples carry namespace and schema version metadata and point back to the Automation API contract as the only product truth.

Validation:

- MP-028/V1: Passed. `npm test` validates SDK example coverage for Management API, Browser Control API, Agent Tool API, diagnostics, structured errors, scopes, idempotency, MaskPilot-managed profile paths, no external Chrome launcher path, no SDK product-truth ownership, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-028/F1: Future concrete SDK packages must consume these contract examples without duplicating business rules.
- MP-028/F2: When HTTP server implementation lands, SDK examples should be exercised against live local API responses.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(automation): establish sdk contract examples MP-028`

### MP-029 Expand implementation backlog for functional parity

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Automation API
- Persistence Infrastructure
- Profile Core
- Browser Storage
- Proxy Core
- Diagnostics Center
- Runtime Adapter
- Desktop UI

Source:

- The current backlog reached the end of the initial architecture and contract sequence while functional parity still requires concrete services, repositories, runtime wiring, and UI surfaces.

Goal:

Record the next implementation tasks needed to move from contracts to functional parity while preserving current module ownership and task traceability.

Acceptance:

- MP-029/A1: Next implementation tasks use `MP-000` IDs and current module names.
- MP-029/A2: Tasks are concrete enough to implement and validate one at a time.
- MP-029/A3: Tasks do not describe implementation sourcing or reference history as product narrative.
- MP-029/A4: The backlog remains the only task ledger.

Discoveries:

- MP-029/D1: Current modules define contracts and boundaries, but concrete local service runtime, repository adapters, profile application orchestration, runtime execution, desktop renderer, and browser storage operations still need implementation tasks.

Iterations:

- MP-029/I1: Added MP-030 through MP-037 as the next functional implementation sequence.

Risks:

- MP-029/R1: Large parity work can drift if tasks are too broad. Each follow-up task has its own module owner and acceptance criteria.

Validation:

- MP-029/V1: Passed. `npm test` validates backlog structure and existing module boundary tests after adding the next implementation tasks.

Follow-up Tasks:

- MP-029/F1: Start with MP-030 and commit each completed task separately.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `docs: expand implementation backlog MP-029`

### MP-030 Establish local Automation API service runtime

Status: Done

Primary Module: Automation API

Affected Modules:

- Automation API
- Profile Core
- Persistence Infrastructure
- Diagnostics Center

Source:

- Automation API contracts now exist but do not yet have a concrete local service boundary.

Goal:

Implement a minimal local service runtime contract that routes requests through product modules, enforces request IDs, token scopes, structured errors, and idempotency, and remains independent from Desktop UI.

Acceptance:

- MP-030/A1: Service runtime exposes capabilities and representative Management API routes through Automation API contracts.
- MP-030/A2: Token scopes, request IDs, structured errors, and idempotency behavior are enforced in tests.
- MP-030/A3: Service runtime does not import Browser Carriers or expose raw CDP/external browser launch.
- MP-030/A4: Desktop UI can consume API projections without owning service logic.

Discoveries:

- MP-030/D1: The first service runtime can stay inside Automation API as a request dispatcher over module ports; it does not need an HTTP server to validate routing, scopes, errors, and idempotency.
- MP-030/D2: Profile creation should route through Profile Core even in an in-memory service port, otherwise Automation API would become a profile model owner.

Iterations:

- MP-030/I1: Added local Automation API request/response contracts, service runtime creation, token-scope enforcement, request ID handling, structured error responses, idempotency replay/conflict behavior, and representative `/v1/capabilities` and `/v1/profiles` routes.
- MP-030/I2: Added an in-memory profile port that creates profiles through Profile Core and keeps Desktop UI independent from service logic.
- MP-030/I3: Added contract and boundary tests for local service runtime behavior and no execution shortcuts.

Risks:

- MP-030/R1: A service runtime can become a business-logic shortcut if it duplicates Profile Core, Fingerprint Core, Browser Bridge, or Diagnostics rules. Current service routes profile creation through Profile Core and exposes only representative routes.

Validation:

- MP-030/V1: Passed. `npm test` validates local Automation API service contracts, Profile Core routing, request ID handling, token scopes, structured errors, idempotency behavior, no Browser Carriers or Runtime Adapter imports, no raw CDP shortcuts, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-030/F1: Future HTTP server work should wrap this service runtime instead of duplicating routing, auth, errors, or idempotency.
- MP-030/F2: Additional Management API routes should be added through module ports as their owning modules gain concrete services.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(automation): establish local service runtime MP-030`

### MP-031 Establish concrete Persistence repositories

Status: Done

Primary Module: Persistence Infrastructure

Affected Modules:

- Persistence Infrastructure
- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Diagnostics Center

Source:

- Product modules need durable repository adapters without moving product semantics into Persistence Infrastructure.

Goal:

Implement repository adapters for profiles, fingerprints, browser storage, proxies, runtime settings, diagnostic reports, launch logs, and audit events with redaction and integrity checks.

Acceptance:

- MP-031/A1: Repository adapters cover all approved persistence datasets.
- MP-031/A2: Sensitive field rules are applied for browser storage, proxy credentials, runtime settings, diagnostics, launch logs, and audit payloads.
- MP-031/A3: Persistence tests prove storage behavior without importing product execution modules.
- MP-031/A4: Product validation remains in owning modules, not persistence adapters.

Discoveries:

- MP-031/D1: A generic repository adapter can cover all Persistence datasets while keeping product validation in owning modules.
- MP-031/D2: Redacted read APIs are safer than requiring every caller to remember to call redaction helpers manually.

Iterations:

- MP-031/I1: Added persistence record creation, in-memory repository adapters, repository factory for all datasets, redacted single/list reads, query filtering, and repository integrity checks.
- MP-031/I2: Updated repository contracts and tests for redacted reads and all-dataset coverage.

Risks:

- MP-031/R1: Persistence can accidentally become the product model if repository adapters validate business semantics. Current adapters only check dataset ownership and storage/query mechanics.

Validation:

- MP-031/V1: Passed. `npm test` validates repository contracts, all approved dataset adapters, redacted reads, integrity checks, no product/execution module imports, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-031/F1: Future SQLite or file-store adapters must match the same repository contract and redaction behavior.
- MP-031/F2: Product services should depend on repository ports without moving validation rules into Persistence Infrastructure.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(persistence): establish repository adapters MP-031`

### MP-032 Establish profile application service

Status: Done

Primary Module: Profile Core

Affected Modules:

- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Browser Bridge
- Runtime Adapter
- Diagnostics Center
- Persistence Infrastructure

Source:

- Profile Core has model and orchestration boundaries but not a concrete application service that coordinates repositories and runtime calls.

Goal:

Implement a profile application service for create, read, update, delete, launch, stop, status reconciliation, audit, and launch log coordination while preserving module ownership.

Acceptance:

- MP-032/A1: Profile create/update/delete routes through Profile Core and repository ports.
- MP-032/A2: Launch/stop routes through Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, audit, and launch logs.
- MP-032/A3: Runtime secrets, local paths, proxy credentials, cookies, tokens, typed text, and raw protocol payloads are not logged.
- MP-032/A4: Tests cover lifecycle transitions and failure handling.

Discoveries:

- MP-032/D1: Profile application service can coordinate lifecycle through repository, runtime, and operation sink ports without importing Browser Bridge, Runtime Adapter, Browser Carriers, or Diagnostics Center implementations.
- MP-032/D2: Operation records provide audit/launch-log-ready coordination inside Profile Core while concrete persistence and diagnostics interpretation remain outside the module.

Iterations:

- MP-032/I1: Added Profile application service, runtime port, operation sink, create/read/update/delete, launch, stop, and status reconciliation methods.
- MP-032/I2: Added tests for lifecycle orchestration ports, module boundary preservation, launch/stop flows, operation records, and status reconciliation.

Risks:

- MP-032/R1: Profile service orchestration can blur ownership if it starts validating fingerprint schema, carrier behavior, or diagnostics acceptance directly. Current service uses ports and does not import execution or diagnostics modules.

Validation:

- MP-032/V1: Passed. `npm test` validates Profile application service contracts, lifecycle transitions, operation recording, status reconciliation, no forbidden implementation imports, no ExecutionPlan ownership, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-032/F1: Future composition should connect the service ports to Persistence, Browser Bridge, Runtime Adapter, and Diagnostics without moving their rules into Profile Core.
- MP-032/F2: Audit event and launch log persistence should consume operation records through an external composition layer.

Related Architecture Docs:

- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`

Related Commits:

- `feat(profile): establish application service MP-032`

### MP-033 Establish Browser Storage operations

Status: Done

Primary Module: Browser Storage

Affected Modules:

- Browser Storage
- Profile Core
- Runtime Adapter
- Automation API
- Persistence Infrastructure

Source:

- Browser Storage owns cookies and browser session state, but concrete import, export, clear, snapshot, and isolation operations are not implemented yet.

Goal:

Implement Browser Storage operation contracts and service helpers for cookie snapshots, live import/export, cache clearing, localStorage origin clearing, and sensitive-value redaction.

Acceptance:

- MP-033/A1: Cookie snapshot operations are durable and profile-bound.
- MP-033/A2: Live browser import/export routes through Runtime Adapter and running MaskPilot profile sessions.
- MP-033/A3: Cookie values and session storage values are redacted unless an explicit secret-export path exists.
- MP-033/A4: Tests cover import, export, clear, snapshot, and isolation behavior.

Discoveries:

- MP-033/D1: Live Browser Storage import, export, and clear operations need a runtime port boundary so Browser Storage can request running-profile storage work without importing Runtime Adapter implementation.
- MP-033/D2: Snapshot listing should redact cookie values by default. Explicit secret export remains a future bounded path instead of the default read behavior.
- MP-033/D3: Live operations must fail when no runtime port is provided; silently returning completed would weaken running MaskPilot profile session evidence.

Iterations:

- MP-033/I1: Added `BrowserStorageRuntimePort`, `BrowserStorageActionResult`, `BrowserStorageService`, and an in-memory repository helper.
- MP-033/I2: Added service flows for saving references, saving snapshots, listing redacted snapshots, importing live cookies, exporting live cookies into snapshots, and clearing selected storage areas.
- MP-033/I3: Added redaction for site storage bundles and required live operations to use an active runtime port.
- MP-033/I4: Added Browser Storage operation contract and boundary tests for runtime-port routing, redaction, snapshot behavior, and forbidden imports.

Risks:

- MP-033/R1: Browser Storage can become a fingerprint shortcut if cookies/session state are mixed into Fingerprint Core.
- MP-033/R2: The current runtime port is a contract boundary only; concrete Runtime Adapter enforcement of active MaskPilot sessions lands in the runtime execution task.

Validation:

- MP-033/V1: Passed. `npm test` validates Browser Storage operation contracts, live runtime-port requirements, redacted cookie and site storage values, no Runtime Adapter implementation imports, no Fingerprint Core imports, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-033/F1: Future Automation API routes should expose Browser Storage operations through module ports without duplicating Browser Storage rules.
- MP-033/F2: Runtime Adapter implementation must enforce active MaskPilot profile sessions for Browser Storage live import, export, and clear requests.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(browser-storage): establish storage operations MP-033`

### MP-034 Establish proxy management and check service

Status: Done

Primary Module: Proxy Core

Affected Modules:

- Proxy Core
- Profile Core
- Automation API
- Diagnostics Center
- Persistence Infrastructure

Source:

- Proxy Core has schema and validation baseline but needs concrete management, profile binding, checking, and diagnostics-ready route evidence.

Goal:

Implement proxy create, update, delete, bind, check, redaction, and route evidence helpers without taking ownership of browser network patching.

Acceptance:

- MP-034/A1: Proxy records validate type, endpoint, credentials, region metadata, and redaction.
- MP-034/A2: Profile proxy binding is explicit and auditable.
- MP-034/A3: Proxy checking reports route evidence without claiming browser-native network behavior.
- MP-034/A4: Tests cover direct, HTTP, SOCKS5, invalid, redacted, and bound proxy flows.

Discoveries:

- MP-034/D1: Proxy Core needs a management service over repository, checker, and operation sink ports so Automation API and Profile Core can compose proxy behavior without owning proxy rules.
- MP-034/D2: Proxy Core can derive route evidence from configuration, but TCP connectivity and exit IP checks need endpoint-backed checker evidence before they are treated as verified.
- MP-034/D3: Proxy Core bridge input should expose the Browser Bridge-consumable `id`, `mode`, and `endpoint` shape without importing Browser Bridge.

Iterations:

- MP-034/I1: Added `ProxyManagementService`, `ProxyCheckerPort`, `ProxyOperationRecord`, operation sink, and in-memory repository helper.
- MP-034/I2: Added create, update, delete, list, read, bind, unbind, read binding, and check service flows with public redacted proxy output.
- MP-034/I3: Added default route-evidence check results that remain unverified when endpoint-backed TCP or exit IP evidence is missing.
- MP-034/I4: Aligned `toProxyBridgeInput` with Browser Bridge proxy input shape while keeping Proxy Core free of Browser Bridge imports.
- MP-034/I5: Added management contract and boundary tests for service ports, redaction, route evidence, checker-port evidence, and operation records.

Risks:

- MP-034/R1: Proxy checks can be mistaken for full browser network identity diagnostics if evidence labels are weak.
- MP-034/R2: The current default checker does not open sockets or query public endpoints. Runtime or Automation composition must inject a checker port for verified TCP or exit IP evidence.

Validation:

- MP-034/V1: Passed. `npm test` validates proxy schema, redaction, profile binding, route evidence, management service contracts, checker-port behavior, no execution-module imports, no browser-native network patching claims, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-034/F1: Future Automation API routes should compose `ProxyManagementService` instead of duplicating proxy validation or redaction.
- MP-034/F2: Diagnostics runner should consume proxy check results as network evidence and keep unverified endpoint facts separate from browser-observed evidence.
- MP-034/F3: Runtime Adapter or a dedicated composition layer should provide endpoint-backed TCP and exit IP checker ports when real network checks are enabled.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(proxy): establish management and checks MP-034`

### MP-035 Establish diagnostics runner integration

Status: Done

Primary Module: Diagnostics Center

Affected Modules:

- Diagnostics Center
- Profile Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Automation API
- Persistence Infrastructure

Source:

- Diagnostics Center has acceptance and operational evidence models but needs a concrete runner integration path.

Goal:

Implement diagnostics runner contracts that combine planned configuration, carrier evidence, observed browser evidence, audit events, launch logs, and persisted reports.

Acceptance:

- MP-035/A1: Diagnostics runner produces reports with planned, carrier, observed, operational, and acceptance sections.
- MP-035/A2: Planned configuration alone never passes acceptance.
- MP-035/A3: Reports are persisted and exposed through Automation API projections.
- MP-035/A4: Tests cover pass, fail, partial, pending, and unverified diagnostics outcomes.

Discoveries:

- MP-035/D1: Diagnostics Center already had report construction, but needed a runner boundary that persists reports and returns API-ready projections.
- MP-035/D2: Planned configuration must stay an input section only. Acceptance remains pending until carrier or observed evidence exists.
- MP-035/D3: Evidence collection should be injectable through a provider port so Diagnostics Center does not create profiles, fingerprints, execution plans, or runtime actions.

Iterations:

- MP-035/I1: Added `DiagnosticRunRequest`, `DiagnosticReportRepository`, `DiagnosticsEvidenceProvider`, `DiagnosticsRunner`, and `DiagnosticApiProjection`.
- MP-035/I2: Added an in-memory diagnostic report repository and `createDiagnosticsRunner` to build, persist, read, and list reports by profile.
- MP-035/I3: Added `toDiagnosticApiProjection` so API layers can expose report status, section counts, acceptance, and rows without owning diagnostics rules.
- MP-035/I4: Added runner contract and boundary tests for persistent reports, section separation, API projections, and planned-only pending acceptance.
- MP-035/I5: Corrected contract assertions to validate the `DiagnosticEvidenceStatus` union instead of over-narrowing runtime acceptance values to literals.

Risks:

- MP-035/R1: Diagnostics can become a display-only feature if observed evidence and carrier evidence are not kept separate.
- MP-035/R2: The runner persists reports through a repository port only. Concrete Persistence and Automation API wiring still need composition work.

Validation:

- MP-035/V1: Passed. `npm test` validates diagnostics runner contracts, persistent report repository behavior, API projections, planned/carrier/observed/operational section separation, planned-only pending acceptance, pass/fail/partial/unverified acceptance paths, redaction, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-035/F1: Future Automation API implementation should call `DiagnosticsRunner` for diagnostics read/run instead of building report projections itself.
- MP-035/F2: Persistence composition should provide a concrete `DiagnosticReportRepository` adapter matching the runner port.
- MP-035/F3: Runtime Adapter and Browser Carriers should provide carrier and observed evidence through `DiagnosticsEvidenceProvider`.

Related Architecture Docs:

- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(diagnostics): establish runner integration MP-035`

### MP-036 Establish concrete Runtime Adapter execution bridge

Status: Done

Primary Module: Runtime Adapter

Affected Modules:

- Runtime Adapter
- Browser Bridge
- Browser Carriers
- Profile Core
- Diagnostics Center
- Automation API

Source:

- Runtime Adapter has session contracts but needs concrete launch, shutdown, status, and bounded Browser Control execution adapters.

Goal:

Implement concrete Runtime Adapter ports for launching MaskPilot Chromium sessions, applying Browser Carrier results, tracking status, stopping sessions, attaching control safely, and exposing bounded Browser Control actions.

Acceptance:

- MP-036/A1: Runtime Adapter launches only MaskPilot-managed browser sessions.
- MP-036/A2: Browser Control actions run only against active profile sessions.
- MP-036/A3: Raw CDP is not exposed as a stable Automation API contract.
- MP-036/A4: Runtime events are diagnostics/audit-ready and do not log secrets.

Discoveries:

- MP-036/D1: Runtime Adapter needs a composition boundary that accepts only `ExecutionPlan` plus Browser Carrier registry output, not raw product configuration.
- MP-036/D2: Bounded Browser Control must be guarded by active MaskPilot session state and matching profile ID before any runtime control port is invoked.
- MP-036/D3: Runtime events and control outputs can contain typed text, cookies, tokens, endpoints, or raw protocol payloads, so the runtime boundary needs built-in redaction.

Iterations:

- MP-036/I1: Added `RuntimeExecutionBridge`, runtime session repository, event sink, bounded control request/result, control port, and in-memory session repository.
- MP-036/I2: Added launch orchestration that records launch events, calls the concrete adapter, validates the returned session boundary, applies Browser Carrier requirements, saves session status, and emits diagnostics-ready events.
- MP-036/I3: Added shutdown, status reconciliation, profile session listing, and bounded control execution guarded by running session and profile matching.
- MP-036/I4: Added runtime event and control result redaction for sensitive runtime data.
- MP-036/I5: Added execution bridge contract and boundary tests for launch, shutdown, status, active-session Browser Control, bounded actions, redaction, and no raw CDP control exposure.

Risks:

- MP-036/R1: Runtime Adapter can bypass Browser Bridge if it accepts product configuration directly instead of ExecutionPlan and carrier outputs.
- MP-036/R2: The current concrete bridge is a composition contract and in-memory session repository. Real Chromium process launch and Browser Control drivers still need adapter implementation.

Validation:

- MP-036/V1: Passed. `npm test` validates Runtime Adapter execution bridge contracts, session repository behavior, launch through ExecutionPlan and Browser Carriers, shutdown/status/control boundaries, active running profile session checks, bounded control actions, sensitive event/control redaction, no product module imports, no product planning ownership, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-036/F1: Future concrete Chromium adapter should implement process launch, shutdown, status, CDP attach, and Browser Control ports behind `RuntimeExecutionBridge`.
- MP-036/F2: Automation API Browser Control routes should call bounded Runtime Adapter control actions and keep raw CDP out of the stable public contract.
- MP-036/F3: Diagnostics runner should consume Runtime Adapter events and carrier results as evidence inputs.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(runtime): establish execution bridge MP-036`

### MP-037 Establish Desktop UI renderer shell

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API
- Diagnostics Center

Source:

- Desktop UI has projection contracts but no concrete renderer shell yet.

Goal:

Implement a concrete Desktop UI shell that renders localized API projections for profiles, proxies, browser storage, diagnostics, settings, launch logs, and audit events without owning product logic.

Acceptance:

- MP-037/A1: UI text uses localization resources, not committed hardcoded user-facing strings.
- MP-037/A2: Profile, proxy, browser storage, diagnostics, settings, logs, and audit views consume Automation API projections.
- MP-037/A3: UI does not import Profile Core, Fingerprint Core, Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics analysis, or Persistence directly.
- MP-037/A4: Tests or screenshots validate key desktop workflows.

Discoveries:

- MP-037/D1: Desktop UI already had an API projection model, but needed a renderer shell that binds navigation, actions, views, status polls, and data slots without owning product logic.
- MP-037/D2: Audit events need a first-class UI view alongside launch logs so Diagnostics, logs, and audit are not collapsed into one display concept.
- MP-037/D3: This task can validate renderer structure through contract tests. Visual screenshots should wait until a concrete browser/Electron app runtime exists.

Iterations:

- MP-037/I1: Added `DesktopShellRenderInput`, `DesktopShellDocument`, `DesktopDataBinding`, and `renderDesktopShell`.
- MP-037/I2: Added audit view support through the Automation API `auditEvents` resource projection.
- MP-037/I3: Rendered navigation, toolbar actions, view slots, status polls, i18n references, and API data bindings using projection metadata only.
- MP-037/I4: Added contract and boundary tests for shell rendering, localization keys, audit/diagnostics bindings, no hardcoded user-facing labels, and no business module imports.

Risks:

- MP-037/R1: UI forms can accidentally become schema owners if field definitions diverge from product contracts.
- MP-037/R2: The current shell is a structural renderer, not a full visual Electron or browser app. Screenshot validation remains unverified until a concrete UI runtime exists.

Validation:

- MP-037/V1: Passed. `npm test` validates Desktop UI projection contracts, renderer shell output, audit view binding, localization-key rendering, API projection data bindings, status poll wiring, no forbidden business-module imports, no hardcoded user-facing labels, backlog closeout rules, and existing module boundary tests.
- MP-037/V2: Unverified. Screenshot validation was not run because this task does not introduce a concrete browser or Electron runtime.

Follow-up Tasks:

- MP-037/F1: Future concrete Electron or web UI should consume `renderDesktopShell` or the same projection model and add visual/screenshot tests.
- MP-037/F2: UI forms for profile, fingerprint, proxy, storage, settings, diagnostics, logs, and audit should continue to derive fields from Automation API projections instead of local schema copies.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(desktop-ui): establish renderer shell MP-037`

### MP-038 Expand implementation backlog for composition and runtime parity

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Profile Core
- Automation API
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Desktop UI
- Persistence Infrastructure

Source:

- The MP-030 through MP-037 implementation sequence is complete and no open backlog task remains, while functional parity still needs composition, route wiring, concrete carrier registry behavior, diagnostics integration, and a runnable UI artifact.

Goal:

Record the next implementation sequence needed to move from module-level contracts to end-to-end product workflows without creating side task ledgers or bypassing module boundaries.

Acceptance:

- MP-038/A1: New tasks use `MP-000` IDs and current official module names.
- MP-038/A2: Tasks are concrete enough to implement and validate one at a time.
- MP-038/A3: Tasks preserve Profile-driven flow and do not describe implementation sourcing as product history.
- MP-038/A4: The backlog remains the only task ledger.

Discoveries:

- MP-038/D1: The next functional gap is not another isolated module contract. The project now needs composition boundaries that wire existing services without moving ownership rules into a central shortcut.
- MP-038/D2: Runtime and UI parity should be split: API and service composition first, then concrete UI/runtime artifacts.

Iterations:

- MP-038/I1: Added MP-039 through MP-043 as the next implementation sequence.

Risks:

- MP-038/R1: Composition work can accidentally become a new top-level module or business-logic shortcut. Each task must keep ownership in the existing modules and use ports/projections.

Validation:

- MP-038/V1: Passed. `npm test` validates backlog structure and existing module boundary tests after adding the next implementation tasks.

Follow-up Tasks:

- MP-038/F1: Start with MP-039 and commit each completed task separately.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `docs: expand composition backlog MP-038`

### MP-039 Establish application composition root

Status: Done

Primary Module: Profile Core

Affected Modules:

- Profile Core
- Persistence Infrastructure
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Automation API

Source:

- Product modules now expose services and ports, but there is no composition root that wires in-memory repositories, profile orchestration, bridge planning, runtime execution, diagnostics, storage, and proxy services into one testable product workflow.

Goal:

Implement an application composition root that creates MaskPilot product services from approved module ports while preserving module ownership and Profile-driven flow.

Acceptance:

- MP-039/A1: Composition creates profile, fingerprint, browser storage, proxy, runtime settings, diagnostics, runtime, and automation service ports without new top-level modules.
- MP-039/A2: Profile launch path routes through Profile Core, Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, audit, and launch logs.
- MP-039/A3: Composition tests cover create profile, bind proxy/storage references, launch, status, diagnostics report creation, and stop.
- MP-039/A4: Composition does not import Desktop UI and does not move product validation into Persistence Infrastructure.

Discoveries:

- MP-039/D1: The composition root belongs at an application edge under an approved module path, not as a new top-level module. `src/automation-api/composition.ts` keeps the stable Automation API contract separate from composition wiring.
- MP-039/D2: Profile Core must remain free of Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics imports. Composition wires those through `ProfileRuntimePort`.
- MP-039/D3: Proxy state must use one shared Proxy Repository. A duplicate proxy store would let Bridge input drift from the managed proxy service state.

Iterations:

- MP-039/I1: Added `createMaskPilotApplication`, `MaskPilotApplication`, seed resource helpers, in-memory repositories, Profile service, Browser Storage service, Proxy service, Runtime execution bridge, and Diagnostics runner wiring.
- MP-039/I2: Implemented composed profile launch through Fingerprint Core data, Browser Storage reference, Proxy Core bridge input, Runtime Settings bridge input, Browser Bridge execution plan, Browser Carriers registry, Runtime Adapter execution bridge, and Diagnostics Runner.
- MP-039/I3: Added composed profile stop and diagnostics listing helpers.
- MP-039/I4: Added contract and boundary tests for seed, launch, diagnostics, stop, profile-driven references, no Desktop UI import, and no new top-level module concept.
- MP-039/I5: Reworked proxy composition to use a single shared Proxy Repository for service management and Browser Bridge input.

Risks:

- MP-039/R1: A composition root can become an unofficial product module if it starts owning validation or schema decisions.
- MP-039/R2: The composition root currently uses in-memory repositories and a simulated Chromium Runtime Adapter. Real process launch, durable storage, and concrete browser control remain follow-up work.

Validation:

- MP-039/V1: Passed. `npm test` validates the application composition contract, profile resource seeding, profile launch through composed module ports, diagnostics report creation, profile stop, shared proxy repository behavior, no Desktop UI import, no new top-level module concept, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-039/F1: MP-040 should expose the composed services through local Automation API routes.
- MP-039/F2: MP-041 should replace the minimal carrier registry with a concrete Browser Carriers registry baseline.
- MP-039/F3: Future persistence work should replace in-memory repositories without moving product rules into Persistence Infrastructure.

Related Architecture Docs:

- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`

Related Commits:

- `feat(automation): establish application composition MP-039`

### MP-040 Expand Automation API service routes

Status: Done

Primary Module: Automation API

Affected Modules:

- Automation API
- Profile Core
- Browser Storage
- Proxy Core
- Runtime Adapter
- Diagnostics Center
- Persistence Infrastructure

Source:

- Automation API service runtime currently covers representative capabilities and profile creation, but product workflows need concrete routes for proxy, browser storage, diagnostics, runtime status, audit, launch logs, and bounded browser control.

Goal:

Expand local Automation API service routing through module ports and application composition without duplicating business rules or exposing raw browser mechanisms.

Acceptance:

- MP-040/A1: Routes cover proxy create/check/bind, browser storage import/export/clear/list, diagnostics read/run, runtime status, audit events, launch logs, and bounded browser control.
- MP-040/A2: Scopes, request IDs, structured errors, idempotency, and audit behavior are enforced.
- MP-040/A3: Routes use Profile Core, Browser Storage, Proxy Core, Runtime Adapter, and Diagnostics Center ports rather than owning their rules.
- MP-040/A4: Tests cover success, missing scope, idempotency replay/conflict, redaction, and no raw CDP/external browser launch shortcuts.

Discoveries:

- MP-040/D1: Local Automation API route expansion can stay inside `index.ts` as stable contract and router code if concrete module work is accessed only through local port interfaces.
- MP-040/D2: Runtime Adapter and Browser Carriers must remain outside Automation API imports. Browser Control and runtime status are exposed through `AutomationRuntimePort`.
- MP-040/D3: Missing composed ports should return structured `MP_AUTOMATION_UNAVAILABLE` errors instead of falling through to validation failures.

Iterations:

- MP-040/I1: Added local service ports for Proxy Core, Browser Storage, Diagnostics Center, Runtime Adapter, launch logs, and audit events.
- MP-040/I2: Expanded local management endpoints for profile launch/stop/runtime status, proxy list/create/check/bind, browser storage read/import/export/clear, diagnostics read/run, launch logs, audit events, and bounded Browser Control.
- MP-040/I3: Added path parameter matching, request body helpers, and missing-port unavailable errors while keeping existing scope, request ID, structured error, and idempotency behavior.
- MP-040/I4: Added contract and boundary tests for expanded ports, routes, shared auth/error/idempotency behavior, and no Runtime Adapter or Browser Carriers imports.

Risks:

- MP-040/R1: API route expansion can become a shortcut around core modules if handlers construct product data directly.
- MP-040/R2: The expanded service routes use local ports and fake contract tests. Full end-to-end behavior depends on later composition wiring from MP-039 into these route ports.

Validation:

- MP-040/V1: Passed. `npm test` validates expanded Automation API port contracts, proxy/storage/diagnostics/runtime/audit route coverage, token scopes, request IDs, structured errors, idempotency path reuse, missing-port unavailable errors, no Runtime Adapter imports, no Browser Carriers imports, no raw CDP/external browser launch shortcuts, backlog closeout rules, and existing module boundary tests.

Follow-up Tasks:

- MP-040/F1: Future service composition should bind MP-039 application services into the expanded route ports.
- MP-040/F2: Browser Control handlers should map Automation API action names to bounded Runtime Adapter control actions without exposing raw CDP.
- MP-040/F3: Route-level runtime tests should be added when the service has an HTTP wrapper or direct executable route harness.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(automation): expand local service routes MP-040`

### MP-041 Establish concrete Browser Carriers registry baseline

Status: Done

Primary Module: Browser Carriers

Affected Modules:

- Browser Carriers
- Browser Bridge
- Runtime Adapter
- Diagnostics Center

Source:

- Browser Carriers have contracts and runtime script baseline tests, but application composition needs a concrete registry that can execute planned requirements consistently for hook, inject, CDP, args, proxy, config-only, and diagnostic-only requirements.

Goal:

Implement a concrete Browser Carriers registry baseline that consumes Browser Bridge requirements only and returns diagnostics-ready carrier results without claiming unsupported browser-side behavior.

Acceptance:

- MP-041/A1: Registry covers planned carrier categories with explicit applied, skipped, unsupported, or diagnostic-only results.
- MP-041/A2: Registry consumes only `CarrierRequirement` records and does not import Fingerprint Core, Profile Core, Proxy Core, Browser Storage, Runtime Settings, or Automation API.
- MP-041/A3: Carrier results include bridge group, owner, source path, expected value, observable, evidence source, actual value when known, and sanitized output.
- MP-041/A4: Tests cover supported, skipped, unsupported, failed, and diagnostic-only carrier outcomes.

Discoveries:

- MP-041/D1: The default Browser Carriers registry can cover all planned carrier categories without becoming a planning layer when each executor consumes only one `CarrierRequirement`.
- MP-041/D2: Conservative baseline outcomes are required for carrier categories that are not yet connected to concrete runtime behavior. Unsupported and skipped results are safer than claiming browser-side behavior.
- MP-041/D3: `diagnostic-only` needs to be an explicit carrier result status so Diagnostics Center can separate evidence collection from spoofing or enforcement.

Iterations:

- MP-041/I1: Added `createDefaultCarrierExecutorRegistry` with hook and inject runtime script executors plus baseline executors for patch, CDP, args, proxy, config-only, and diagnostic-only requirements.
- MP-041/I2: Added `createBaselineCarrierExecutor` for explicit applied, skipped, failed, unsupported, and diagnostic-only outcomes while preserving requirement metadata.
- MP-041/I3: Sanitized carrier diagnostic expected and actual values before returning carrier results.
- MP-041/I4: Updated the Chromium Bridge architecture reference with the default Browser Carriers registry behavior and diagnostic-only status.
- MP-041/I5: Added Browser Carriers contract and boundary tests for default registry coverage, explicit outcomes, failed outcome support, and sanitized diagnostics output.

Risks:

- MP-041/R1: A carrier registry can accidentally become Browser Bridge planning if it selects requirements instead of executing planned requirements.
- MP-041/R2: Patch, CDP, and proxy default executors currently return unsupported until concrete Runtime Adapter and browser-side integrations exist.

Validation:

- MP-041/V1: Passed. `npm test` validates Browser Carriers default registry coverage, supported hook/inject baseline, skipped args/config-only outcomes, unsupported patch/CDP/proxy outcomes, failed outcome support, diagnostic-only classification, sanitized carrier output, module boundary rules, and existing repository tests.

Follow-up Tasks:

- MP-041/F1: MP-042 should consume these explicit carrier results in Diagnostics Center without treating carrier results as final observed browser evidence.
- MP-041/F2: Future Runtime Adapter work should replace unsupported CDP, proxy, and patch baselines with bounded concrete integrations only after diagnostics evidence exists.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(browser-carriers): establish default registry MP-041`

### MP-042 Integrate runtime evidence with diagnostics

Status: Done

Primary Module: Diagnostics Center

Affected Modules:

- Diagnostics Center
- Runtime Adapter
- Browser Carriers
- Profile Core
- Persistence Infrastructure
- Automation API

Source:

- Runtime Adapter now emits session events and carrier results, and Diagnostics Center has a runner, but runtime evidence is not yet composed into persisted diagnostic reports and operational evidence.

Goal:

Wire runtime session events, carrier results, launch logs, audit events, and observed evidence into Diagnostics Runner through ports so diagnostics can explain profile launch and browser-control outcomes.

Acceptance:

- MP-042/A1: Diagnostics reports can include runtime launch events, carrier results, launch logs, audit events, and observed evidence in separate sections.
- MP-042/A2: Planned configuration alone still cannot pass acceptance.
- MP-042/A3: Runtime failures, skipped carriers, unsupported carriers, and unverified observations produce correct acceptance states.
- MP-042/A4: Tests cover pass, fail, partial, pending, unverified, launch failure, and redaction paths.

Discoveries:

- MP-042/D1: Diagnostics already separated planned, carrier, observed, and operational evidence, but carrier `applied` results were still able to count as passed acceptance without browser observation.
- MP-042/D2: Runtime events can be represented as Diagnostics Center evidence records without importing Runtime Adapter implementation types.
- MP-042/D3: Successful launch logs, audit events, and runtime events are operational context, not proof. Only operational failures, warnings, or unverified states should degrade acceptance.

Iterations:

- MP-042/I1: Added runtime event evidence input and operational evidence mapping for runtime events.
- MP-042/I2: Changed carrier `applied` results to partial diagnostic evidence until browser-observed evidence passes.
- MP-042/I3: Reworked acceptance summarization to evaluate each planned requirement against observed evidence first, carrier evidence second, and operational risk separately.
- MP-042/I4: Added an empty-evidence guard so reports without planned or observed evidence remain pending instead of passing by default.
- MP-042/I5: Extended diagnostics contracts and boundary tests for runtime events, launch failures, carrier-only partial acceptance, planned-only pending acceptance, pass/fail/partial/unverified outcomes, and redaction.

Risks:

- MP-042/R1: Diagnostics can overstate runtime success if carrier results are treated as browser observations.
- MP-042/R2: Runtime events are normalized by Diagnostics Center shape rather than importing Runtime Adapter types, so future composition must map Runtime Adapter events into this evidence shape carefully.

Validation:

- MP-042/V1: Passed. `npm test` validates runtime event evidence, separated planned/carrier/observed/operational sections, pass/fail/partial/pending/unverified acceptance, launch failure degradation, carrier-only partial acceptance, planned-only pending acceptance, empty-evidence pending guard, redaction, module boundaries, and existing repository tests.

Follow-up Tasks:

- MP-042/F1: Future composition should map Runtime Adapter session events into `RuntimeEventEvidenceRecord` without exposing Runtime Adapter internals to Diagnostics Center callers.
- MP-042/F2: Browser-observed probes should be added before Diagnostics Center marks fingerprint behavior passed for real browser sessions.

Related Architecture Docs:

- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(diagnostics): integrate runtime evidence MP-042`

### MP-043 Establish runnable Desktop UI artifact

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API

Source:

- Desktop UI has a renderer shell model, but there is no runnable static or Electron/browser artifact for manual inspection or screenshot validation.

Goal:

Create a runnable Desktop UI artifact that renders localized Automation API projections for profiles, proxies, browser storage, diagnostics, settings, launch logs, and audit events without owning product logic.

Acceptance:

- MP-043/A1: UI artifact renders from Desktop UI projection model and localization keys.
- MP-043/A2: User-facing text is provided through localization resources, not hardcoded component labels.
- MP-043/A3: UI artifact does not import product core modules or persistence directly.
- MP-043/A4: Tests or screenshots validate navigation, action buttons, status poll placeholders, diagnostics/logs/audit views, and responsive layout.

Discoveries:

- MP-043/D1: A runnable Desktop UI artifact can stay inside `src/desktop-ui/` as static files without introducing a frontend framework or a new top-level module.
- MP-043/D2: Static file execution should avoid fetch-based model or locale loading so the artifact can open directly from `index.html`.
- MP-043/D3: User-facing UI labels can remain localized when the renderer consumes `labelKey`, `titleKey`, and `emptyKey` values from a projection model and resolves them through locale resources.

Iterations:

- MP-043/I1: Added a static Desktop UI artifact under `src/desktop-ui/artifact/` with `index.html`, `model.js`, `locales.js`, `app.js`, and `styles.css`.
- MP-043/I2: Implemented navigation, action toolbar, projection table, detail panel, language switcher, diagnostics/logs/audit views, status poll placeholders, and responsive layout.
- MP-043/I3: Kept UI runtime behavior limited to rendering projection data, selection state, active view state, and locale switching.
- MP-043/I4: Added artifact tests for static runnability, localization key coverage, workflow/view coverage, module boundary restrictions, action/status-poll inspection targets, and responsive layout markers.

Risks:

- MP-043/R1: A runnable UI can drift into business logic if it serializes schemas or validation rules locally.
- MP-043/R2: The static artifact uses sample projection rows until live Automation API service integration is available.

Validation:

- MP-043/V1: Passed. `npm test` validates direct static artifact structure, Desktop UI projection source, localization resources for supported locales, profile/proxy/storage/diagnostics/settings/logs/audit workflows, action buttons, status poll placeholders, responsive layout markers, no product module imports, no UI-owned business logic, and existing repository tests.

Follow-up Tasks:

- MP-043/F1: Future UI integration should replace sample projection rows with bounded Automation API calls without moving product validation into Desktop UI.
- MP-043/F2: Visual screenshot validation should be added when a browser automation dependency or UI runner is introduced.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(desktop-ui): add runnable static artifact MP-043`

### MP-044 Expand fingerprint-engine implementation backlog

Status: Done

Primary Module: Governance

Affected Modules:

- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Desktop UI
- Automation API
- Persistence Infrastructure

Source:

- The project has completed the initial architecture, composition, Automation API, Diagnostics, Browser Carriers, and Desktop UI artifact baseline. The remaining implementation sequence needs to return to fingerprint-engine closure before broader workflow polish.

Goal:

Add the next implementation tasks in MaskPilot terms so follow-up sessions can continue from fingerprint surface closure through runtime, diagnostics, Chromium patchset, persistence, and UI/API integration without creating side plans.

Acceptance:

- MP-044/A1: Add follow-up tasks using only the `MP-000` task ID format.
- MP-044/A2: Order tasks by fingerprint correctness and architecture dependency, not UI polish.
- MP-044/A3: Keep source wording focused on current MaskPilot modules and acceptance criteria, not reference-material history.
- MP-044/A4: Validate backlog structure after the tasks are added.

Discoveries:

- MP-044/D1: The current backlog had no remaining Proposed or Ready tasks after MP-043, so autonomous continuation required adding the next approved implementation sequence before writing more feature code.
- MP-044/D2: The next highest-risk gap is not another UI screen; it is the lack of a current surface-by-surface closure chain across Fingerprint Core, Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics Center.

Iterations:

- MP-044/I1: Added MP-045 through MP-052 as the next implementation sequence.
- MP-044/I2: Kept each task scoped to an existing approved module boundary and recorded acceptance criteria before implementation starts.

Risks:

- MP-044/R1: If the backlog becomes too broad, future sessions can drift into workflow polish before the fingerprint engine is verifiable.

Validation:

- MP-044/V1: Passed. `npm test` validates backlog structure, closeout requirements, and existing module boundary tests after adding the next implementation tasks.

Follow-up Tasks:

- MP-044/F1: Start with MP-045 and commit each completed task separately.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `docs: expand fingerprint engine backlog MP-044`

### MP-045 Reconcile fingerprint surface closure chain

Status: Done

Primary Module: Fingerprint Core

Affected Modules:

- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center

Source:

- Fingerprint capabilities are documented at a high level, but the current code does not yet expose a machine-checkable closure chain for each surface: schema source, bridge group, carrier strategy, runtime impact, diagnostics evidence, acceptance state, and reopen condition.

Goal:

Create a current fingerprint surface closure registry that classifies each implemented or planned surface without adding carrier mechanisms or UI controls prematurely.

Acceptance:

- MP-045/A1: Fingerprint Core exposes stable surface records for identity, locale/time, display/hardware, graphics, font/text, media/capability, network identity, context propagation, and automation indicators.
- MP-045/A2: Each surface records schema path or diagnostic-only reason, Bridge group, carrier strategy, diagnostics expectation, acceptance state, and reopen condition.
- MP-045/A3: The registry does not contain Browser Carrier implementation code or UI layout state.
- MP-045/A4: Tests validate required surfaces, allowed acceptance states, no forbidden carrier-owned schema keys, and documentation alignment.

Discoveries:

- MP-045/D1: The previous Fingerprint Core boundary test was too broad because it banned carrier terminology anywhere in the file. The correct rule is that `FingerprintSchema` must not model execution mechanisms, while surface closure metadata may record carrier strategy for traceability.
- MP-045/D2: A surface closure registry belongs in Fingerprint Core as product metadata only. It must not import Browser Bridge or Browser Carriers and must not execute carrier behavior.
- MP-045/D3: Several current surfaces are intentionally partial or diagnostic-only until Browser Bridge mapping, runtime payloads, and browser observations are expanded in later tasks.

Iterations:

- MP-045/I1: Added `FingerprintSurfaceClosureRecord`, surface IDs, acceptance states, carrier strategy classifications, and validation helpers.
- MP-045/I2: Added closure records for identity, locale/time, display/hardware, graphics, font/text, media/capability, network identity, context propagation, and automation indicators.
- MP-045/I3: Updated the Fingerprint Implementation Matrix with the current surface closure registry.
- MP-045/I4: Narrowed the schema boundary test to the `FingerprintSchema` block and added dedicated surface closure tests for required surfaces, closure fields, classifications, implementation-code absence, and matrix alignment.

Risks:

- MP-045/R1: A closure registry can become stale if later surface work updates code but not the registry and matrix.
- MP-045/R2: The registry is descriptive metadata. It does not mean the listed carrier strategies are implemented or accepted without later Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics evidence.

Validation:

- MP-045/V1: Passed. `npm test` validates required fingerprint surface closure records, schema path or diagnostic-only reason, Bridge group, carrier strategy, diagnostics expectations, acceptance states, reopen conditions, documentation alignment, no Browser Bridge/Carriers/Runtime imports, no implementation-code ownership, and existing repository tests.

Follow-up Tasks:

- MP-045/F1: MP-046 should expand executable surface intent in the schema only where product data ownership is clear.
- MP-045/F2: MP-047 should map these surface records into Browser Bridge requirements without using Fingerprint Core as an execution layer.

Related Architecture Docs:

- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(fingerprint): add surface closure registry MP-045`

### MP-046 Expand fingerprint schema for executable surface intent

Status: Done

Primary Module: Fingerprint Core

Affected Modules:

- Fingerprint Core
- Browser Bridge
- Diagnostics Center
- Automation API
- Desktop UI

Source:

- The current fingerprint schema covers the minimum baseline, but executable surface intent for canvas, audio, fonts, WebGPU, WebRTC policy, permissions, media devices, speech, ClientRects, high-signal APIs, and port guard is not yet represented as CRUD-friendly product data.

Goal:

Extend Fingerprint Core with surface-oriented schema records and validation for high-risk fingerprint intent while keeping carrier mechanisms out of the product schema.

Acceptance:

- MP-046/A1: Schema includes surface-oriented product intent for graphics, font/text, media/capability, network policy, and context-related fields needed by the current desktop scope.
- MP-046/A2: Defaults and validation keep coherent device-profile groups together.
- MP-046/A3: Migration strategy is explicit for new optional fields.
- MP-046/A4: Tests cover create/update/default/coherence behavior and reject carrier-mechanism schema drift.

Discoveries:

- MP-046/D1: Expanded surface intent can fit in Fingerprint Core without introducing carrier mechanism fields into `FingerprintSchema`.
- MP-046/D2: Font/text is no longer only a future closure record because `schema.fontText` now owns expected font families and ClientRects policy.
- MP-046/D3: New surface intent fields need explicit default and migration behavior because old fingerprints should merge into a complete schema without a data migration step in the current in-memory baseline.

Iterations:

- MP-046/I1: Added surface intent types for visibility, noise, WebGPU, WebRTC, port guard, media devices, speech voices, permissions, high-signal APIs, and ClientRects.
- MP-046/I2: Expanded `FingerprintSchema` with `fontText`, `network`, and `capabilities` groups, and added additional graphics and media policy fields.
- MP-046/I3: Updated default schemas, desktop catalog schemas, merge behavior, validation, and field definitions for the new surface intent fields.
- MP-046/I4: Updated the Fingerprint Implementation Matrix with the expanded schema baseline and surface intent migration defaults.
- MP-046/I5: Added contract and boundary tests for defaults, overrides, validation, and no carrier-mechanism fields in `FingerprintSchema`.

Risks:

- MP-046/R1: Adding too many fields at once can make the schema broad but unverified.
- MP-046/R2: These fields are product intent only. Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics Center still need later tasks before the expanded intent can be accepted as browser behavior.

Validation:

- MP-046/V1: Passed. `npm test` validates expanded fingerprint surface intent groups, defaults, overrides, validation, migration documentation, catalog compatibility, schema boundary rules, no carrier-mechanism fields in `FingerprintSchema`, and existing repository tests.

Follow-up Tasks:

- MP-046/F1: MP-047 should map expanded surface intent into Browser Bridge requirements without adding executor behavior.
- MP-046/F2: MP-049 should add browser observation probes before any expanded surface intent is marked accepted.

Related Architecture Docs:

- `docs/engineering/fingerprint-implementation-matrix.md`

Related Commits:

- `feat(fingerprint): expand surface intent schema MP-046`

### MP-047 Expand Browser Bridge surface mapping

Status: Done

Primary Module: Browser Bridge

Affected Modules:

- Browser Bridge
- Fingerprint Core
- Runtime Settings
- Proxy Core
- Browser Carriers
- Diagnostics Center

Source:

- Browser Bridge currently maps a minimal set of identity, locale, display, graphics, capability, and proxy requirements. Expanded fingerprint surfaces need explicit carrier requirements and diagnostics metadata without Browser Bridge executing carriers.

Goal:

Expand Browser Bridge mapping so the execution plan represents current desktop fingerprint surfaces and their diagnostic-only or config-only classifications.

Acceptance:

- MP-047/A1: ExecutionPlan includes requirements for the expanded surface registry where product intent exists.
- MP-047/A2: Diagnostic-only, config-only, hook, inject, CDP, args, proxy, and patch carrier categories are selected only through Bridge rules.
- MP-047/A3: Bridge validation rejects unsupported carrier categories and missing required owner inputs.
- MP-047/A4: Tests cover surface-to-requirement mapping, carrier selection, diagnostic metadata, and no Browser Carriers imports.

Discoveries:

- MP-047/D1: Browser Bridge can represent the expanded Fingerprint Core surface intent as planning requirements without importing Browser Carriers or Runtime Adapter.
- MP-047/D2: Runtime Settings allowed carrier taxonomy needed to include `patch`, `inject`, `config-only`, and `diagnostic-only`, otherwise valid Bridge plans would reject their own expanded planning output.
- MP-047/D3: Default real-mode or native policies should still create diagnostic or config-only requirements so Diagnostics Center can explain unmodified browser behavior later.

Iterations:

- MP-047/I1: Added Font/Text Bridge and Context Propagation Bridge groups to Browser Bridge.
- MP-047/I2: Expanded execution plan requirement mapping for identity platform, hardware, canvas/audio/WebGPU, font/text, media capabilities, permission intent, WebRTC, port guard, proxy, and context propagation.
- MP-047/I3: Added carrier selection helpers that classify hook, inject, CDP, args, proxy, patch, config-only, and diagnostic-only requirements without executing carriers.
- MP-047/I4: Strengthened execution plan validation for unsupported bridge groups, unsupported carrier kinds, unsupported product owners, missing owner inputs, duplicate IDs, source paths, and diagnostics metadata.
- MP-047/I5: Updated Runtime Settings carrier taxonomy and defaults so allowed carrier policy matches the Browser Bridge taxonomy without importing Bridge or Carrier modules.
- MP-047/I6: Updated Browser Bridge architecture documentation with the current surface mapping table.
- MP-047/I7: Added contract and boundary tests for expanded mapping, carrier selection, validation, and planning-only behavior.

Risks:

- MP-047/R1: Browser Bridge can accidentally become an executor if mapping code starts performing runtime behavior.
- MP-047/R2: Some expanded requirements intentionally resolve to unsupported or diagnostic/config-only carrier outcomes until MP-048 and MP-049 add carrier payloads and browser observations.

Validation:

- MP-047/V1: Passed. `npm test` validates expanded Browser Bridge surface mapping, carrier taxonomy selection, diagnostics metadata, runtime settings taxonomy alignment, planning-only boundary rules, no Browser Carriers or Runtime Adapter imports in Browser Bridge, and existing repository tests.

Follow-up Tasks:

- MP-047/F1: MP-048 should consume the expanded hook and inject requirements from Browser Bridge and generate runtime script payloads without reading product modules directly.
- MP-047/F2: MP-049 should add browser observation probes for diagnostic-only, config-only, and unsupported requirements before acceptance can pass.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(browser-bridge): expand surface mapping MP-047`

### MP-048 Expand runtime script carrier baseline

Status: Done

Primary Module: Browser Carriers

Affected Modules:

- Browser Carriers
- Browser Bridge
- Runtime Adapter
- Diagnostics Center

Source:

- Browser Carriers has a default registry and runtime script baseline for selected hook/inject surfaces, but current desktop scope needs more complete hook/inject payload coverage for capability, graphics, font/text, network guard, and context propagation surfaces.

Goal:

Expand the runtime script carrier baseline to produce diagnostics-ready payloads for current desktop hook and inject surfaces without claiming native patch coverage.

Acceptance:

- MP-048/A1: Runtime script manifest covers navigator identity, language/time, screen/DPR, WebGL, WebGPU hide/report, canvas/audio, plugins/PDF, media devices, speech, ClientRects, high-signal APIs, port guard, and worker propagation where applicable.
- MP-048/A2: Payloads are generated only from Browser Bridge `CarrierRequirement` records.
- MP-048/A3: Context coverage labels distinguish page, iframe, worker, shared worker, service worker, and worklet/capability-only.
- MP-048/A4: Tests cover payload generation, redaction, supported/evidence-required/unsupported contexts, and no product module imports.

Discoveries:

- MP-048/D1: Runtime script carrier can cover more current desktop surfaces by matching Browser Bridge `CarrierRequirement.id` and diagnostics observable without importing product modules.
- MP-048/D2: WebGPU runtime script coverage should stay `unsupported` in the manifest baseline even when Bridge can plan a hook category, because runtime evidence and stable payload behavior are not established yet.
- MP-048/D3: Capability-only context is useful for browser capability checks that are not tied to a stable DOM execution context.

Iterations:

- MP-048/I1: Expanded runtime script context labels with `capability-only`.
- MP-048/I2: Added requirement ID matching, coverage status, and evidence gate metadata to runtime script surfaces and payloads.
- MP-048/I3: Expanded the runtime script manifest for identity, language/time, screen/DPR, hardware, WebGL, WebGPU, canvas/audio, ClientRects, plugins/PDF, media devices, speech, permissions, high-signal APIs, port guard, and context propagation.
- MP-048/I4: Updated Browser Carriers tests for surface coverage, context labels, payload derivation from `CarrierRequirement`, sanitization, and no product-module imports.
- MP-048/I5: Updated the Browser Bridge architecture reference with the expanded runtime script baseline and payload contract.

Risks:

- MP-048/R1: Runtime hook coverage can be mistaken for native browser coverage if context and evidence gates are not explicit.
- MP-048/R2: Runtime script payload coverage still does not prove browser acceptance. MP-049 must compare planned, carrier, observed, and operational evidence before behavior can pass.

Validation:

- MP-048/V1: Passed. `npm test` validates runtime script manifest coverage, context classification, coverage status and evidence gate metadata, payload derivation from Browser Bridge requirements, redaction, no product-module imports, and existing repository tests.

Follow-up Tasks:

- MP-048/F1: MP-049 should define browser observation probes and comparison rules for the expanded carrier payload surfaces.
- MP-048/F2: A later Runtime Adapter task should connect concrete early-script installation to the expanded runtime script payload contract.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(browser-carriers): expand runtime script baseline MP-048`

### MP-049 Add browser observation diagnostics probes

Status: Done

Primary Module: Diagnostics Center

Affected Modules:

- Diagnostics Center
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Automation API

Source:

- Diagnostics Center can summarize planned, carrier, observed, and operational evidence, but current browser observation inputs are generic and do not yet define the probe set for current desktop fingerprint surfaces.

Goal:

Define diagnostics probe records and report comparison rules for current desktop fingerprint surfaces so browser observations can close or reopen surface acceptance.

Acceptance:

- MP-049/A1: Diagnostics Center defines probe records for identity, Client Hints, language, timezone, screen/DPR, hardware, WebGL/WebGPU, canvas/audio, fonts/text, media/capability, WebRTC/network, workers, and automation indicators.
- MP-049/A2: Report comparison keeps planned configuration, carrier evidence, observed evidence, and acceptance separate.
- MP-049/A3: Partial, failed, unverified, diagnostic-only, and unsupported outcomes remain explainable per surface.
- MP-049/A4: Tests cover pass, mismatch, missing observation, unsupported carrier, diagnostic-only observation, and redaction.

Discoveries:

- MP-049/D1: Diagnostics Center can derive browser observation probes from Browser Bridge requirements without importing product configuration modules.
- MP-049/D2: Explicit probe categories are needed so current desktop fingerprint evidence remains explainable across identity, Client Hints, language, timezone, screen/DPR, hardware, graphics, canvas/audio, font/text, media, network, workers, and automation surfaces.
- MP-049/D3: Browser observations need comparison metadata because passed, failed, missing, unsupported, diagnostic-only, and explicit-status observations have different acceptance meanings.

Iterations:

- MP-049/I1: Added browser observation probe records, probe categories, observation comparisons, and probe generation from `ExecutionPlan`.
- MP-049/I2: Added `createBrowserObservation` to compare expected and actual browser values, classify match, mismatch, missing, diagnostic-only, unsupported, or provided observations, and redact diagnostic values.
- MP-049/I3: Updated diagnostic report construction to normalize observed evidence while preserving planned configuration, carrier evidence, observed evidence, and operational evidence sections.
- MP-049/I4: Updated Diagnostic View Model rows to include expected values for observed evidence when available.
- MP-049/I5: Added Diagnostics Center tests for probe records, category coverage, comparison outcomes, evidence section separation, and no product-module ownership drift.
- MP-049/I6: Updated the Fingerprint Implementation Matrix with the diagnostics evidence baseline and acceptance meaning.

Risks:

- MP-049/R1: Diagnostics can create false confidence if probe definitions are broad but not tied to concrete surface expectations.
- MP-049/R2: Probe definitions are now present, but real browser collection still needs Runtime Adapter and Automation API wiring before observations can be gathered automatically.

Validation:

- MP-049/V1: Passed. `npm test` validates browser observation probe records, current desktop probe categories, comparison outcomes, redaction, evidence section separation, acceptance rules, no product-module imports in Diagnostics Center, and existing repository tests.

Follow-up Tasks:

- MP-049/F1: A later Runtime Adapter task should collect real browser observations for the probe records.
- MP-049/F2: A later Automation API task should expose diagnostics probe runs through bounded profile diagnostics APIs.

Related Architecture Docs:

- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/fingerprint-implementation-matrix.md`

Related Commits:

- `feat(diagnostics): add browser observation probes MP-049`

### MP-050 Establish Chromium patchset artifact baseline

Status: Done

Primary Module: Browser Carriers

Affected Modules:

- Browser Carriers
- Browser Bridge
- Runtime Adapter
- Diagnostics Center

Source:

- Browser Carriers defines patchset governance records, but the repository does not yet contain a version-scoped Chromium patchset artifact baseline for native carrier work and verification metadata.

Goal:

Create a version-scoped Chromium patchset artifact baseline that records native carrier intent, verification commands, unverified facts, and upgrade reopen conditions without claiming unavailable build evidence.

Acceptance:

- MP-050/A1: Patchset artifact paths follow the approved version-scoped pattern.
- MP-050/A2: Patch carrier records identify capability, Fingerprint Core owner, Bridge group, Runtime Adapter impact, diagnostics evidence, verification commands, and reopen condition.
- MP-050/A3: Missing Chromium source/build/runtime evidence is recorded as explicit unverified facts.
- MP-050/A4: Tests validate patchset governance metadata and no product module ownership drift.

Discoveries:

- MP-050/D1: The repository has patchset governance types, but Chromium native patch work also needs version-scoped artifact metadata outside product modules.
- MP-050/D2: Chromium source, build output, and runtime evidence are not present in this repository, so native patch records must remain explicitly unverified beyond local metadata tests.
- MP-050/D3: A small set of Chromium 126 native intent records is enough to anchor the current patch carrier baseline without creating placeholder patch files.

Iterations:

- MP-050/I1: Added `browser/chromium/patchsets/126/` as the version-scoped patchset artifact baseline.
- MP-050/I2: Added Chromium 126 patch carrier metadata for identity and Client Hints native paths, WebGL/canvas native paths, and font/worker native paths.
- MP-050/I3: Recorded local-unit, Chromium-build, and runtime-evidence verification commands for each patch carrier record.
- MP-050/I4: Recorded explicit unverified facts for missing Chromium source, missing patched build output, and missing runtime browser evidence.
- MP-050/I5: Added artifact tests for version-scoped path, ownership fields, verification layers, and unavailable evidence.
- MP-050/I6: Updated Browser Bridge architecture documentation with the Chromium 126 patchset artifact baseline.

Risks:

- MP-050/R1: Patchset placeholders can be misread as implemented native behavior if verification status is not explicit.
- MP-050/R2: These artifacts are metadata only. Native Chromium patch files, build verification, Runtime Adapter launch integration, and browser observations remain follow-up work.

Validation:

- MP-050/V1: Passed. `npm test` validates Chromium 126 patchset artifact paths, patch carrier ownership metadata, verification layers, explicit unverified facts, Browser Carriers patchset governance, and existing repository tests.

Follow-up Tasks:

- MP-050/F1: A later patch implementation task should add actual Chromium patch files under the same version-scoped directory and update each record with build and runtime evidence.
- MP-050/F2: Runtime Adapter should later support launching a patched Chromium artifact before any patch carrier can be accepted.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `feat(browser-carriers): add chromium patchset baseline MP-050`

### MP-051 Establish durable persistence and migration baseline

Status: Done

Primary Module: Persistence Infrastructure

Affected Modules:

- Persistence Infrastructure
- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Diagnostics Center
- Automation API

Source:

- Current composition uses in-memory repositories. Product behavior needs durable repositories and migration boundaries without letting Persistence Infrastructure own product semantics.

Goal:

Add a durable persistence baseline and migration contract for profiles, fingerprints, browser storage metadata, proxies, runtime settings, diagnostics reports, launch logs, audit events, and idempotency records.

Acceptance:

- MP-051/A1: Persistence exposes dataset repositories and migration metadata without product validation rules.
- MP-051/A2: Sensitive fields are classified and redacted in public reads.
- MP-051/A3: Composition can choose in-memory or durable repositories through ports.
- MP-051/A4: Tests cover migration metadata, CRUD persistence contracts, redaction, and module boundary restrictions.

Discoveries:

- MP-051/D1: Persistence already had in-memory repositories and migration metadata, but durable baseline needed a selectable file-store repository adapter.
- MP-051/D2: `idempotencyRecords` is a required dataset for API and agent workflows and was missing from the baseline dataset list.
- MP-051/D3: SQLite should remain declared but explicitly unimplemented until a concrete adapter exists, so composition can choose memory or file-store without false claims.

Iterations:

- MP-051/I1: Added `idempotencyRecords` to the persistence dataset list, baseline, repository map, and sensitive field rules.
- MP-051/I2: Added file-store persistence repositories that serialize generic `PersistenceRecord` data per dataset without product validation.
- MP-051/I3: Added a repository factory that can choose memory or file-store repositories and rejects missing file-store roots.
- MP-051/I4: Added file-store cleanup and serialization helpers for repository tests and future adapters.
- MP-051/I5: Updated module boundary documentation with current datasets, repository backend selection, and Persistence non-ownership rules.
- MP-051/I6: Added contract and boundary tests for durable baseline, backend selection, idempotency redaction, CRUD repository contracts, and module boundary restrictions.

Risks:

- MP-051/R1: Persistence can accidentally become the source of product schema truth if repositories validate product behavior instead of storing module-owned records.
- MP-051/R2: File-store is a durable baseline only. Production-grade locking, concurrency, encryption, backup, and SQLite migration execution remain follow-up work.

Validation:

- MP-051/V1: Passed. `npm test` validates dataset coverage, migration metadata, file-store repository baseline, repository factory backend selection, redacted reads, idempotency redaction, module boundary restrictions, and existing repository tests.

Follow-up Tasks:

- MP-051/F1: A later persistence task should add production-grade file locking, encryption integration, backup/restore commands, and SQLite adapter execution.
- MP-051/F2: Automation API composition should later choose the desired persistence backend through explicit application configuration.

Related Architecture Docs:

- `docs/engineering/02-module-boundaries.md`

Related Commits:

- `feat(persistence): add durable repository baseline MP-051`

### MP-052 Wire Desktop UI artifact to live Automation API projections

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API

Source:

- The runnable Desktop UI artifact renders static projection rows. Normal product operation needs a bounded live projection adapter over Automation API routes while keeping Desktop UI free of business logic.

Goal:

Replace static sample rows with a live Automation API projection adapter for supported views, with offline fallback and explicit error state rendering.

Acceptance:

- MP-052/A1: Desktop UI artifact can read profiles, proxies, browser storage, diagnostics, launch logs, audit events, and runtime status through Automation API projection endpoints.
- MP-052/A2: UI still owns only rendering, selection state, locale switching, and error display.
- MP-052/A3: User-facing errors are localized.
- MP-052/A4: Tests or browser validation cover success, offline fallback, loading, error, empty, action button, status poll, and responsive states.

Discoveries:

- MP-052/D1: The artifact already had static projection rows and i18n; live wiring can be added as a browser-side Automation API projection adapter without importing product modules.
- MP-052/D2: Direct `file://` usage needs offline fallback because live `/v1` requests are unavailable without the local Automation API service.
- MP-052/D3: HTTP API failures and offline fallback should be distinct UI states so localized user-facing errors remain explainable.
- MP-052/D4: Playwright is installed in the environment, but the Chromium browser binary is missing, so browser-render validation could not run without downloading browsers.

Iterations:

- MP-052/I1: Added projection endpoint metadata and live request timeout metadata to the Desktop UI artifact model.
- MP-052/I2: Added localized loading, API error, offline fallback, empty, and action result state keys.
- MP-052/I3: Added a browser-side Automation API projection adapter that reads live rows, normalizes projection rows, resolves bounded action endpoints, and falls back to sample rows when offline.
- MP-052/I4: Added loading, error, offline, ready, and failed state rendering while keeping selection, locale, and rendering state inside Desktop UI.
- MP-052/I5: Added state banner styling with stable dimensions and responsive-safe rendering.
- MP-052/I6: Updated Desktop UI artifact tests for live loading, offline fallback, error states, action binding, status poll markers, bounded adapter behavior, and no product-module imports.

Risks:

- MP-052/R1: Live UI wiring can drift into business logic if it starts validating product schemas or assembling runtime actions locally.
- MP-052/R2: Browser screenshot validation is not available until Playwright browser binaries or another local browser are installed.

Validation:

- MP-052/V1: Passed. `npm test` validates live Automation API projection wiring, localized loading/error/offline states, offline fallback, action endpoint binding, status poll markers, responsive artifact structure, and no product-module or business-logic drift.
- MP-052/V2: Unverified. Playwright browser rendering check could not run because the Chromium executable was missing from the local Playwright installation.

Follow-up Tasks:

- MP-052/F1: A later UI task should run browser screenshot validation after Playwright browser binaries or a local browser executable are available.
- MP-052/F2: A later Automation API task should provide complete projection endpoints for every Desktop UI view and action.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`

Related Commits:

- `feat(desktop-ui): wire live projection adapter MP-052`

### MP-053 Clarify MaskPilot-owned Chromium build architecture

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Runtime Settings
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center

Source:

- Maintainer clarified that MaskPilot must build and launch its own Chromium browser from source, not treat third-party or framework-provided browser binaries as the product runtime.
- Maintainer clarified that local Chromium 122 is only a previously verified baseline, not a permanent product lock, and future Chromium major versions must be supported through version-scoped migration and verification.
- Maintainer clarified that patch is not the only carrier category that may touch Chromium source; hook and inject carriers may also require Chromium-source implementation when runtime-only coverage is insufficient.

Goal:

Make the MaskPilot-owned Chromium source/build/product-runtime path explicit in governance, architecture, Browser Bridge/Carriers design, Runtime Settings boundaries, patchset artifacts, and automated validation without hardcoding developer machine paths or locking the project to Chromium 122.

Acceptance:

- MP-053/A1: Governance and architecture docs state that product fingerprint acceptance requires a MaskPilot-owned Chromium build produced from source.
- MP-053/A2: Governance and acceptance docs reject system Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, and downloaded browser binaries as product fingerprint acceptance evidence.
- MP-053/A3: Runtime Settings owns local Chromium source root, build output root, and product executable references without hardcoded developer machine paths.
- MP-053/A4: Browser Bridge/Carriers docs state that patch, hook, inject, CDP, args, and proxy are carrier mechanisms, and that hook or inject carriers may also require Chromium-source implementation.
- MP-053/A5: Patchset artifacts use a version-scoped multi-version pattern and record Chromium 122 only as the current verified baseline, not as a permanent product lock.
- MP-053/A6: Automated tests enforce the owned Chromium build rule, local path rule, carrier/source distinction, and version-scoped patchset baseline.

Discoveries:

- MP-053/D1: The previous architecture allowed future agents to treat Runtime Adapter, Playwright, Puppeteer, or system Chrome as the product browser path because the MaskPilot-owned Chromium build requirement was not explicit enough.
- MP-053/D2: The previous patchset artifact baseline used Chromium 126 metadata, which conflicted with the local verified Chromium 122 source baseline and could be misread as a product version lock.
- MP-053/D3: Existing internal migration notes recorded a Chromium 122 patch queue and upgrade playbook showing that patchsets are version-scoped migration artifacts and future Chromium major versions need separate apply, build, runtime, and diagnostics evidence.
- MP-053/D4: Source-level implementation is not limited to patch carriers. Hook and inject carriers may also need Chromium-source implementation for early, native, worker, service worker, isolated-world, or cross-context coverage.

Iterations:

- MP-053/I1: Updated `AGENTS.md`, `CONTRIBUTING.md`, and core engineering docs with the MaskPilot-owned Chromium build rule and non-product browser rejection.
- MP-053/I2: Updated Runtime Settings boundaries and contract fields for local Chromium source root, build output root, and product executable references.
- MP-053/I3: Updated Browser Bridge/Carriers architecture to distinguish carrier mechanisms from implementation location and to define multi-version Chromium patchset policy.
- MP-053/I4: Replaced the misleading Chromium 126 patchset artifact baseline with a Chromium 122 current-baseline artifact using the multi-version `chromium-{major}` path pattern.
- MP-053/I5: Added governance tests for product runtime ownership, local path rules, carrier/source distinction, and version-scoped patchset policy.

Risks:

- MP-053/R1: Chromium source patch files and scripts from the previous implementation are not migrated yet. They require a follow-up task with apply, build, runtime, and diagnostics evidence.
- MP-053/R2: Runtime Adapter still needs a concrete product-launch adapter for the MaskPilot Chromium executable before runtime evidence can pass.
- MP-053/R3: Chromium 122 evidence from the previous implementation is informative but not accepted for the clean repository until migrated patches are applied and verified through the new task ledger.

Validation:

- MP-053/V1: Passed. `npm test` validates the MaskPilot-owned Chromium product runtime rule, rejection of non-product browser binaries for fingerprint acceptance, Runtime Settings Chromium path ownership, carrier mechanism versus source implementation distinction, version-scoped `chromium-{major}` patchset policy, and the Chromium 122 current-baseline artifact.

Follow-up Tasks:

- MP-053/F1: Add a follow-up task to migrate the previous Chromium 122 patch queue, overlay files, local path examples, build scripts, package scripts, and runtime verification scripts into the new module and governance structure.
- MP-053/F2: Add a later task to implement Runtime Adapter launch support for the MaskPilot Chromium product executable and collect Diagnostics Center runtime evidence.
- MP-053/F3: Add a later task to define the Chromium major-version upgrade workflow as executable scripts and validation records.

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/00-project-charter.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/chromium-bridge-architecture.md`

Related Commits:

- `docs(architecture): clarify owned chromium build MP-053`

### MP-054 Migrate Chromium 122 source carrier assets

Status: Done

Primary Module: Browser Carriers

Affected Modules:

- Browser Carriers
- Browser Bridge
- Runtime Settings
- Runtime Adapter
- Diagnostics Center
- Governance

Source:

- MP-053 clarified that MaskPilot product runtime is a MaskPilot-owned Chromium build produced from source.
- The previous implementation contains a Chromium 122 patch queue, overlay component, local path examples, build scripts, package scripts, and runtime verification scripts that must be migrated into the clean repository under the current architecture and documentation rules.

Goal:

Migrate the Chromium 122 source carrier assets into the new repository without hardcoding developer machine paths, without turning reference history into public product history, and without claiming runtime acceptance before apply, build, launch, and diagnostics evidence exists.

Acceptance:

- MP-054/A1: Chromium 122 patch files and series are migrated under `browser/chromium/patchsets/chromium-122/`.
- MP-054/A2: MaskPilot Chromium overlay files are migrated under the approved browser Chromium workspace path and remain focused on `maskpilot::` helper boundaries.
- MP-054/A3: Cross-platform local path examples and Chromium scripts are migrated without committed developer-specific absolute paths.
- MP-054/A4: Patch metadata records are updated to reference migrated patch files and source-level carrier coverage.
- MP-054/A5: Validation includes repository tests, patch apply check against the configured Chromium 122 source tree when available, Chromium build command evidence when available, and explicit unverified reasons for any unavailable local source/build/runtime evidence.
- MP-054/A6: No migrated asset introduces a new top-level product module, bypasses Browser Bridge, or turns carrier mechanisms into Fingerprint Core data.

Discoveries:

- MP-054/D1: The previous Chromium assets are split across patch queue files, an overlay `components/maskpilot` helper boundary, cross-platform local path examples, build/package/apply/export/sync scripts, and runtime verification scripts.
- MP-054/D2: The previous local path example files contained developer-machine-style paths. The clean repository needs placeholder examples and an ignored `chromium-paths.local.json` for actual local paths.
- MP-054/D3: Migrated patch files are source-level carrier assets, but apply, build, launch, and Diagnostics Center evidence remain separate validation layers.

Iterations:

- MP-054/I1: Migrated the Chromium 122 patch queue and `series` file under `browser/chromium/patchsets/chromium-122/`.
- MP-054/I2: Migrated the `components/maskpilot` overlay helper files under `browser/chromium/overlay/components/maskpilot/`.
- MP-054/I3: Migrated Chromium scripts under `scripts/chromium/` and exposed npm commands for path resolution, fetch, sync, apply, verify, export, build, and package operations.
- MP-054/I4: Added clean local path examples under `config/chromium/` without developer-specific absolute paths and ignored `chromium-paths.local.json`.
- MP-054/I5: Updated patch metadata to reference migrated patch files and source-level implementation records.
- MP-054/I6: Added repository tests for patch queue completeness, overlay migration, script migration, local path rules, and version-scoped metadata.

Risks:

- MP-054/R1: Local Chromium source path and toolchain availability vary by developer machine, so path discovery and build validation must remain configurable.
- MP-054/R2: Patch files may not apply cleanly if the local Chromium 122 tree differs from the previously verified checkout.
- MP-054/R3: Passing patch apply or Chromium build checks does not complete fingerprint acceptance without Runtime Adapter launch and Diagnostics Center browser observations.

Validation:

- MP-054/V1: Passed. `npm test` validates migrated Chromium 122 patch queue completeness, patch metadata references, overlay helper boundary, Chromium scripts, local path examples, local path ignore rules, Browser Carriers verification layers, and existing repository behavior.
- MP-054/V2: Passed. `npm run chromium:paths` resolved the ignored local Chromium config for the maintainer machine without committing local paths.
- MP-054/V3: Passed. `npm run chromium:verify-patches` checked all 11 Chromium 122 patch files against the configured Chromium 122 source tree using the clean-index apply path.
- MP-054/V4: Passed. Desktop UI artifact served over local HTTP with status 200 at `http://127.0.0.1:5173/src/desktop-ui/artifact/index.html`.
- MP-054/V5: Unverified. Chromium build was not run in this task because it can be long-running and must be handled as a separate build evidence step.
- MP-054/V6: Unverified. Runtime Adapter product launch and Diagnostics Center browser observations are not implemented yet, so product fingerprint acceptance is not complete.

Follow-up Tasks:

- MP-054/F1: After migration, add Runtime Adapter support for launching the MaskPilot Chromium product executable and collecting Diagnostics Center observations.
- MP-054/F2: After Chromium 122 migration is stable, define and test the first newer Chromium major-version migration.
- MP-054/F3: Add a dedicated build verification task for `autoninja -C out/MaskPilot components/maskpilot:maskpilot` and `autoninja -C out/MaskPilot chrome` with recorded duration and output evidence.
- MP-054/F4: Restore the full UI/runtime parity path by wiring Local API startup, Runtime Adapter product browser launch, and live diagnostics into the Desktop UI.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `feat(browser-carriers): migrate chromium source assets MP-054`

### MP-055 Verify Chromium 122 patched build

Status: Done

Primary Module: Browser Carriers

Affected Modules:

- Browser Carriers
- Runtime Adapter
- Diagnostics Center

Source:

- Maintainer asked the agent to build Chromium directly so build errors are visible in the current session.
- MP-054 migrated Chromium 122 source carrier assets and verified clean-index patch application.

Goal:

Build the configured patched Chromium 122 source tree and record build evidence for the MaskPilot Chromium product runtime path.

Acceptance:

- MP-055/A1: Confirm the configured Chromium source version and revision.
- MP-055/A2: Confirm the Chromium source worktree contains the MaskPilot patchset state or apply the patchset if needed.
- MP-055/A3: Build `components/maskpilot:maskpilot` successfully or record the concrete build failure.
- MP-055/A4: Build `chrome` successfully or record the concrete build failure.
- MP-055/A5: Keep local Chromium paths out of committed code and engineering docs except as local validation evidence.
- MP-055/A6: Record validation results and residual risks in this task before committing.

Discoveries:

- MP-055/D1: The configured Chromium source is Chromium 122.0.6261.112 at revision `d5c7410e6b1f1`.
- MP-055/D2: The Chromium source worktree already contains MaskPilot patchset changes before this task starts.
- MP-055/D3: The first short build command timed out at the shell layer, but the Chromium `.ninja_log` showed `chrome.exe` and `chrome.stamp` were generated. Re-running the same targets produced clean successful no-op confirmations.
- MP-055/D4: AudioWorklet does not expose `navigator` in the current runtime verification, so worker-native acceptance covers service worker evidence and records AudioWorklet as unavailable capability evidence rather than a failed spoof.

Iterations:

- MP-055/I1: Started build verification from the existing patched Chromium 122 source tree instead of applying patches again.
- MP-055/I2: Re-ran `components/maskpilot:maskpilot` with a longer timeout and confirmed `Build Succeeded: 0 steps`.
- MP-055/I3: Re-ran `chrome` with a longer timeout and confirmed `Build Succeeded: 0 steps`.
- MP-055/I4: Packaged the built Chromium executable to the ignored `browser/chromium/dist/win64-dev/` output path.
- MP-055/I5: Ran basic and extended runtime verification against the built MaskPilot Chromium executable.
- MP-055/I6: Updated Chromium 122 patch metadata to mark patch apply, Chromium build, and runtime evidence as passed.

Risks:

- MP-055/R1: Chromium build can be long-running and may fail from local toolchain, generated files, or prior Chromium worktree state.
- MP-055/R2: Build success is not product fingerprint acceptance until Runtime Adapter launches the built executable and Diagnostics Center records browser observations.

Validation:

- MP-055/V1: Passed. Chromium source version confirmed as 122.0.6261.112 from `chrome/VERSION`.
- MP-055/V2: Passed. Chromium source revision confirmed as `d5c7410e6b1f1`.
- MP-055/V3: Passed. Chromium worktree contained MaskPilot patchset changes at task start, so patches were not applied a second time.
- MP-055/V4: Passed. `autoninja -C C:\chromium.org\chromium\src\out\MaskPilot components/maskpilot:maskpilot` completed successfully on rerun with `Build Succeeded: 0 steps`.
- MP-055/V5: Passed. `autoninja -C C:\chromium.org\chromium\src\out\MaskPilot chrome` completed successfully on rerun with `Build Succeeded: 0 steps`.
- MP-055/V6: Passed. `npm run chromium:package` packaged Chromium to `browser\chromium\dist\win64-dev`.
- MP-055/V7: Passed. `npm run chromium:verify-runtime` returned status `ok` for UA, Client Hints, Accept-Language, timezone, iframe, and worker evidence.
- MP-055/V8: Passed. `powershell -ExecutionPolicy Bypass -File scripts/chromium/verify-runtime.ps1 -CanvasNative -CanvasFloat -WebGlNative -FontsNative -WorkerNative` returned status `ok` for native canvas, float canvas, WebGL, fonts, service worker, and related identity evidence.
- MP-055/V9: Passed. `npm test` validates updated patch metadata, verification layer handling, governance rules, and existing repository behavior.

Follow-up Tasks:

- MP-055/F1: Wire Runtime Adapter to launch the packaged MaskPilot Chromium executable through Runtime Settings `productExecutablePath`.
- MP-055/F2: Convert the runtime verification script evidence into Diagnostics Center report records.
- MP-055/F3: Add CI-friendly handling for the long Chromium build steps so shell timeouts do not obscure completed build output.

Related Architecture Docs:

- `docs/engineering/chromium-bridge-architecture.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `build(chromium): verify patched chromium 122 MP-055`

### MP-056 Restore desktop Electron product launch path

Status: Done

Primary Module: Runtime Adapter

Affected Modules:

- Desktop UI
- Automation API
- Profile Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center

Source:

- Maintainer asked to restore `npm run desktop:electron` as the product desktop start command.
- MP-055 verified and packaged the MaskPilot-owned Chromium build.

Goal:

Make the desktop command start Electron, start the Local API sidecar, render the Desktop UI, and launch packaged MaskPilot Chromium through the product module chain:

`Desktop UI -> Automation API / Local API -> Profile Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter -> packaged MaskPilot Chromium`.

Acceptance:

- MP-056/A1: `npm run desktop:electron` exists and starts the Electron shell with the Desktop UI artifact.
- MP-056/A2: The Electron shell starts a Local API sidecar and exposes only connection metadata to the renderer.
- MP-056/A3: `npm run local-api:start` starts a local HTTP service and prints connection metadata without hardcoded developer paths.
- MP-056/A4: Profile launch from Local API reaches Profile Core, Browser Bridge, Browser Carriers, Runtime Adapter, and the packaged MaskPilot Chromium executable.
- MP-056/A5: Runtime Adapter launches the packaged product Chromium with profile user data isolation, remote debugging port, and a runtime config path supplied through runtime settings or local runtime configuration.
- MP-056/A6: Desktop UI remains render-only and consumes Automation API projections and bounded actions.
- MP-056/A7: Validation covers typecheck, repository tests, Local API startup, and a product launch/shutdown smoke path when the packaged Chromium executable is present.

Discoveries:

- MP-056/D1: Current `createMaskPilotApplication` already composes Profile Core, Browser Bridge, Browser Carriers, Runtime Adapter, and Diagnostics Center, but its Runtime Adapter uses a stub session.
- MP-056/D2: Current Local Automation API launch and stop routes return accepted responses instead of calling Profile Core lifecycle methods.
- MP-056/D3: The previous Chromium package script copied only `chrome.exe` on Windows, so the packaged executable could not start because runtime DLL, PAK, locale, and resource files were missing.

Iterations:

- MP-056/I1: Inspect current Desktop UI, Automation API, application composition, Runtime Adapter, and packaged Chromium configuration before editing.
- MP-056/I2: Added a real Chromium process Runtime Adapter that consumes launch request paths and args without importing Profile Core, Fingerprint Core, Runtime Settings, or Browser Carriers internals beyond the existing execution contract.
- MP-056/I3: Added a Local API sidecar that seeds a default profile, writes MaskPilot runtime config JSON from Fingerprint Core schema through the application composition layer, and routes launch/stop through Profile Core.
- MP-056/I4: Added Electron main/preload shell and connected Desktop UI fetches to preload-provided Local API connection metadata.
- MP-056/I5: Updated Chromium package scripts so packaged runtime output includes required executable resources, not only `chrome.exe`.

Risks:

- MP-056/R1: Full visual UI acceptance still needs a screenshot review pass after the desktop UI evolves beyond the current artifact.
- MP-056/R2: Browser Control API actions still return an unavailable placeholder from the Local API sidecar until bounded runtime control is implemented.
- MP-056/R3: Packaged Chromium resource allowlists may need adjustment for future Chromium major versions or platform-specific runtime dependencies.

Validation:

- MP-056/V1: Passed. `npm install` completed after one shell timeout retry and installed Electron/tsx with no vulnerabilities.
- MP-056/V2: Passed. `npm test` completed successfully with 140 passing tests.
- MP-056/V3: Passed. `npm run chromium:package` produced a packaged Windows runtime with executable resources under `browser/chromium/dist/win64-dev`.
- MP-056/V4: Passed. Direct Node spawn of `browser/chromium/dist/win64-dev/chrome.exe` succeeded after package script resource copying was fixed.
- MP-056/V5: Passed. Local API smoke started the sidecar, listed one profile, launched `profile-1`, reported runtime status `running`, stopped it, and used the packaged Chromium executable.
- MP-056/V6: Passed. `npm run desktop:electron` smoke kept the Electron process running for 14 seconds with empty stderr, then the validation script cleaned up the process tree.

Follow-up Tasks:

- MP-056/F1: Implement bounded Browser Control API runtime actions over the active MaskPilot Chromium session.
- MP-056/F2: Add visual screenshot validation for the Electron-rendered Desktop UI.
- MP-056/F3: Add platform-specific packaged Chromium dependency verification for future Chromium major-version package outputs.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/chromium-bridge-architecture.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `feat(desktop): restore electron product launch path MP-056`

### MP-057 Add localized Chromium build and patch user guide

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Browser Carriers
- Runtime Adapter
- User Documentation

Source:

- Maintainer asked whether the Chromium patch, build, package, runtime, and desktop startup commands are already documented in help documentation.
- Maintainer confirmed that engineering documentation and comments remain English by default, while user help documentation should exist in English and Chinese for now.

Goal:

Add localized user help for configuring Chromium paths, applying version-scoped patch/hook/inject patchsets, building packaged MaskPilot Chromium, verifying runtime evidence, and starting the desktop UI.

Acceptance:

- MP-057/A1: English user guide documents the Chromium patch/build/package/verify/start workflow.
- MP-057/A2: Chinese user guide documents the same workflow.
- MP-057/A3: User documentation indexes link to the new guides.
- MP-057/A4: The guide preserves official architecture vocabulary: Browser Bridge, Browser Carriers, Runtime Adapter, packaged MaskPilot Chromium, and version-scoped patchsets.
- MP-057/A5: The guide keeps local Chromium source/build paths as local configuration, not committed defaults.
- MP-057/A6: Validation confirms docs are linked and repository tests pass.

Discoveries:

- MP-057/D1: Existing user documentation only contains placeholder README files.
- MP-057/D2: The command sequence exists in scripts and task history, but not as a user-facing guide.

Iterations:

- MP-057/I1: Add localized Chromium build and patch guides under `docs/user/en/` and `docs/user/zh-CN/`.
- MP-057/I2: Link the localized guides from both user documentation indexes.
- MP-057/I3: Add tests that protect guide links, required command coverage, architecture vocabulary, and local path rules.

Risks:

- MP-057/R1: Future Chromium major-version workflows may require additional troubleshooting sections as real upgrade conflicts appear.

Validation:

- MP-057/V1: Passed. `npm test` completed successfully with 144 passing tests.
- MP-057/V2: Passed. User documentation tests confirm both localized indexes link the Chromium guide.
- MP-057/V3: Passed. User documentation tests confirm both guides include the required Chromium patch/build/package/verify/start workflow.
- MP-057/V4: Passed. User documentation tests confirm both guides preserve official architecture vocabulary and do not include committed developer-machine paths.

Follow-up Tasks:

- MP-057/F1: Add more troubleshooting examples after the first real Chromium major-version upgrade task records conflict and resolution evidence.

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/chromium-bridge-architecture.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `docs(user): add chromium build patch guide MP-057`

### MP-058 Clarify Electron desktop dependency bootstrap

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- User Documentation
- Governance

Source:

- Maintainer reported that running `npm run desktop:electron` can trigger an Electron download and asked whether this is expected and whether the flow needs optimization.

Goal:

Make the Electron desktop shell dependency bootstrap explicit, documented, and validated so first-time setup does not look like an unexpected product Chromium download.

Acceptance:

- MP-058/A1: Desktop scripts include an explicit Electron binary install command.
- MP-058/A2: `npm run desktop:electron` performs a preflight check and gives actionable guidance if the Electron binary is missing.
- MP-058/A3: User documentation explains that Electron is a development desktop shell dependency and may be downloaded during first setup, separate from packaged MaskPilot Chromium.
- MP-058/A4: Tests cover the desktop dependency preflight and documentation references.

Discoveries:

- MP-058/D1: The `electron` npm package is present, but `node_modules/electron/dist/electron.exe` may be missing if Electron install scripts are skipped or still downloading.
- MP-058/D2: The existing user guide documents `desktop:electron` but does not explain first-time Electron binary download or recovery commands.

Iterations:

- MP-058/I1: Add Electron desktop dependency preflight and localized user documentation updates.
- MP-058/I2: Add `desktop:install-electron` and `desktop:verify-electron` scripts.
- MP-058/I3: Update `desktop:electron` to run the Electron binary preflight before starting the desktop shell.
- MP-058/I4: Add tests for the preflight script, package scripts, and localized guide wording.

Risks:

- MP-058/R1: Electron package download behavior depends on npm install script policy and network availability.

Validation:

- MP-058/V1: Passed. `npm run desktop:verify-electron` failed with the expected actionable message in an environment where the Electron package exists but the binary is missing.
- MP-058/V2: Passed. `npm test` completed successfully with 146 passing tests.
- MP-058/V3: Passed. Tests confirm `desktop:electron` runs `desktop:verify-electron` before Electron startup.
- MP-058/V4: Passed. Tests confirm user guides distinguish Electron desktop shell download from packaged MaskPilot Chromium.

Follow-up Tasks:

- none

Related Architecture Docs:

- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `chore(desktop): clarify electron bootstrap MP-058`

### MP-059 Tighten desktop Electron smoke acceptance

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API
- Runtime Adapter
- Governance

Source:

- Maintainer pointed out that the previous `desktop:electron` smoke validation was insufficient because it treated a still-running process as success without proving the Electron binary was installed or the desktop window was ready.

Goal:

Strengthen desktop startup acceptance so future validation proves Electron binary readiness, Local API sidecar readiness, and Electron renderer load completion instead of relying on process liveness.

Acceptance:

- MP-059/A1: Electron main process emits a deterministic desktop-ready marker only after the UI file has loaded and Local API connection metadata exists.
- MP-059/A2: A desktop smoke script waits for the ready marker and fails on early exit, stderr output, or timeout.
- MP-059/A3: Testing and acceptance rules explicitly reject process-liveness-only desktop startup validation.
- MP-059/A4: Tests protect the ready marker, smoke script, and acceptance rule.

Discoveries:

- MP-059/D1: The previous smoke command could pass while npm/Electron was still downloading or waiting, because it checked that the process stayed alive for a short time.
- MP-059/D2: `node_modules/electron` can exist without `node_modules/electron/path.txt` or the platform Electron executable when install scripts are skipped or incomplete.
- MP-059/D3: Windows with Node v25 can fail direct `spawn("npm.cmd", ...)` with `EINVAL`; the smoke runner must use a Windows-safe command invocation.
- MP-059/D4: Electron stdout is not a reliable sole readiness evidence channel on Windows; a ready marker file is needed for deterministic smoke validation.
- MP-059/D5: Electron ESM main code must not wait for `app.whenReady()` through top-level await because it can deadlock Electron ready delivery.

Iterations:

- MP-059/I1: Add a deterministic desktop ready marker and an Electron smoke script that waits for it.
- MP-059/I2: Add a smoke-only phase marker file so startup failures show the last reached Electron main phase.
- MP-059/I3: Launch Electron through the desktop app directory and remove top-level await from the Electron main bootstrap.
- MP-059/I4: Add Windows process-tree cleanup for the smoke runner.

Risks:

- MP-059/R1: The full smoke script still requires the Electron binary to be installed locally; first-time environments must run `npm install` or `npm run desktop:install-electron`.

Validation:

- MP-059/V1: Passed. `npm run desktop:verify-electron` found `D:\code\maskpilot\node_modules\electron\dist\electron.exe` after the Electron package download completed.
- MP-059/V2: Passed. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK` after Electron binary preflight, Electron ready, Local API metadata, Desktop UI load, and deterministic ready-file validation.
- MP-059/V3: Passed. `npm test` completed successfully with 147 passing tests.

Follow-up Tasks:

- none

Related Architecture Docs:

- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `test(desktop): tighten electron smoke acceptance MP-059`

### MP-060 Rebuild desktop Profile workspace

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API

Source:

- Maintainer reported that the runnable desktop UI no longer makes Profile editing, launching, stopping, and multi-profile parallel operation convenient enough for a fingerprint browser.

Goal:

Rework the Desktop UI artifact so the first screen behaves like a Profile workspace for a fingerprint browser while preserving the rule that Desktop UI renders Automation API projections and does not own product logic.

Acceptance:

- MP-060/A1: The Profiles view is the first-class workspace and shows fingerprint, proxy, Browser Storage, Runtime Settings, diagnostics, runtime status, and updated time per profile.
- MP-060/A2: Profiles support multi-selection and batch start, stop, and diagnose actions through bounded Automation API endpoints.
- MP-060/A3: Profile edit action targets the Profile resource rather than treating a selected profile ID as a fingerprint ID.
- MP-060/A4: Desktop UI remains render-only: no imports from product modules, no fingerprint validation, no Browser Bridge planning, no carrier execution, and no runtime launch logic.
- MP-060/A5: Localized UI strings cover the new Profile workspace controls.
- MP-060/A6: Tests protect the Profile-first workflow, batch controls, endpoint mapping, and render-only boundary.

Discoveries:

- MP-060/D1: The previous runnable UI validated the product chain but presented modules as separate navigation views, making the core fingerprint-browser workflow secondary.
- MP-060/D2: The previous `profile.edit` endpoint pointed at `/v1/fingerprints/{fingerprintId}` even though the selected row was a Profile row.
- MP-060/D3: Profile detail selection and batch selection must remain separate interactions; clicking a row should not force it into the batch selection set.

Iterations:

- MP-060/I1: Rebuild the Profiles view into a workspace with multi-select profile rows, inline run controls, profile-bound resource columns, and batch actions.
- MP-060/I2: Keep generic module views available while making Profiles the first-class workspace.
- MP-060/I3: Separate selected detail row from selected batch rows so users can inspect one profile without forcing batch actions.

Risks:

- MP-060/R1: The current Local API only seeds one profile, so multi-profile UI behavior is structurally validated with sample/projection data until profile creation and persistence mature.
- MP-060/R2: Full product usefulness still depends on future durable Profile CRUD and richer Automation API projections for multiple real profiles.

Validation:

- MP-060/V1: Passed. `npm test` completed successfully with 149 passing tests.
- MP-060/V2: Passed. Tests confirm Profiles expose batch start, stop, and diagnose actions; Profile edit targets `/v1/profiles/{profileId}`; and profile rows carry fingerprint, proxy, Browser Storage, Runtime Settings, and diagnostics projection fields.
- MP-060/V3: Passed. Tests confirm Desktop UI remains render-only and does not import product modules or own fingerprint validation, Browser Bridge planning, carrier execution, or runtime launch logic.
- MP-060/V4: Passed. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`.

Follow-up Tasks:

- MP-060/F1: Add durable multi-profile create/edit persistence and richer Local API projections so the workspace can operate on more than the seeded profile without relying on sample fallback rows.

Related Architecture Docs:

- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `feat(desktop): rebuild profile workspace MP-060`

### MP-061 Polish Profile workspace density and actions

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI

Source:

- Maintainer reported that the MP-060 Profile workspace still had an unnecessary selected-details area, hid information behind selection, and used unprofessional placeholder action icons.

Goal:

Polish the Profile workspace so profile rows carry the operational information directly, batch selection does not require a separate status strip, and profile actions use icon-only controls with clearer visual affordance.

Acceptance:

- MP-061/A1: Profiles view does not render a separate selected-details panel or selected status strip.
- MP-061/A2: Profile item rows show profile identity, runtime status, fingerprint, proxy, Browser Storage, Runtime Settings, diagnostics, updated time, and inline actions in the row itself.
- MP-061/A3: Batch selection remains available through checkboxes and toolbar actions without adding a separate standalone selected area.
- MP-061/A4: Inline profile actions use icon-only buttons with accessible labels and tooltips, not text placeholder glyphs.
- MP-061/A5: Desktop UI remains render-only and localized.
- MP-061/A6: Tests protect the no-selected-panel layout, row-level information density, icon-only action controls, and UI boundary.

Discoveries:

- MP-061/D1: A separate selected-details area is not useful for high-volume profile operation because profile operators need to scan and act from the row itself.
- MP-061/D2: Placeholder text glyphs such as `>`, `[]`, and `~` are not a professional action icon system.

Iterations:

- MP-061/I1: Remove the selected-details panel from the Profiles workspace and move all important information into each profile row.
- MP-061/I2: Replace placeholder inline action text with accessible SVG icon controls.
- MP-061/I3: Add regression tests so a separate selected panel or placeholder action glyphs cannot return silently.

Risks:

- MP-061/R1: Without a committed icon library, the artifact uses small inline SVG icons for the static desktop artifact; a future component system can replace them with a shared icon package.

Validation:

- MP-061/V1: Passed. `npm test` completed successfully with 150 passing tests.
- MP-061/V2: Passed. Tests confirm Profiles view does not render `profileSelectionBar` or `profileDetail`.
- MP-061/V3: Passed. Tests confirm Profile rows still carry fingerprint, proxy, Browser Storage, Runtime Settings, and diagnostics projection fields.
- MP-061/V4: Passed. Tests confirm inline profile actions use icon-only controls with accessible labels and no placeholder `>`, `[]`, or `~` glyphs.
- MP-061/V5: Passed. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`.
- MP-061/V6: Unverified. Visual screenshot review was not performed in this task because no screenshot capture path is currently wired into the desktop UI validation scripts.

Follow-up Tasks:

- MP-061/F1: Add a desktop screenshot validation path for UI polish tasks so layout and visual regressions are reviewed with image evidence, not only static structure tests.

Related Architecture Docs:

- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `style(desktop): polish profile workspace actions MP-061`

### MP-062 Fix Profile workspace operation logic

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Governance

Source:

- Maintainer reported that the Profile workspace still lacked a clear table header and showed both Start and Stop inline actions at the same time, which is not a sensible operation model.

Goal:

Make the Profile workspace operation model state-driven and easier to scan: profile rows must have a clear header, one primary runtime action per row, and secondary edit/diagnose actions.

Acceptance:

- MP-062/A1: Profile workspace renders a clear table header including an Actions column.
- MP-062/A2: Inline row actions never show Start and Stop together.
- MP-062/A3: Running profiles show Stop as the runtime action; stopped, ready, partial, or unverified profiles show Start.
- MP-062/A4: Edit and Diagnose remain available as secondary row actions.
- MP-062/A5: Tests protect the state-driven action model, header, and render-only boundary.
- MP-062/A6: Governance rules require future UI work to start from the user task model and validate state-driven action logic.

Discoveries:

- MP-062/D1: Showing both Start and Stop makes the UI look like a control demo instead of a profile runtime manager.
- MP-062/D2: The table header existed structurally, but the action column was unlabeled and the header was not visually strong enough for a high-density profile list.
- MP-062/D3: The existing governance protected UI module boundaries, but did not strongly require UI tasks to start from the user's task model, object state, and valid next actions.
- MP-062/D4: The old desktop implementation used a state-driven profile toggle action and a table-oriented profile operations model, which is a better operation model to preserve even if future visual styling changes.

Iterations:

- MP-062/I1: Replace fixed Start/Stop/Diagnose row actions with a state-driven runtime action plus secondary Edit and Diagnose actions.
- MP-062/I2: Strengthen the Profile table header and label the Actions column.
- MP-062/I3: Add UI task-model governance rules to `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- MP-062/I4: Add automated governance validation for user task model, state-aware actions, and Profile row information-density rules.

Risks:

- MP-062/R1: The state-driven rule depends on normalized status projection values; unknown statuses default to Start until richer runtime projections exist.
- MP-062/R2: Visual screenshot review is still not automated, so this task validates operation logic and startup rather than final visual polish.

Validation:

- MP-062/V1: Passed. `npm test` completed successfully with 152 passing tests.
- MP-062/V2: Passed. Tests confirm the Profile workspace includes an Actions header, state-driven runtime action logic, secondary Edit and Diagnose actions, and no fixed Start/Stop pair.
- MP-062/V3: Passed. Tests confirm governance docs require UI work to start from the user task model and protect state-aware Profile row design.
- MP-062/V4: Passed. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`.
- MP-062/V5: Unverified. Visual screenshot review remains unavailable until a desktop screenshot validation path is implemented.

Follow-up Tasks:

- MP-062/F1: Implement desktop screenshot validation so future UI tasks can verify visual layout quality, not only structure and startup.

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(desktop): enforce state-driven profile actions MP-062`

### MP-063 Add click-level Desktop UI interaction acceptance

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Governance

Source:

- Maintainer reported that Profile workspace buttons were not clickable in practice and that previous validation checked implementation structure without proving user interactions worked.

Goal:

Add real renderer interaction validation for Desktop UI so future UI tasks prove buttons are clickable and dispatch the expected bounded Automation API requests, not only that source code contains controls.

Acceptance:

- MP-063/A1: A desktop UI interaction smoke runs in Electron renderer context and clicks Profile row actions.
- MP-063/A2: The smoke verifies running Profile rows dispatch Stop, stopped Profile rows dispatch Start, and Diagnose/Edit dispatch their expected endpoints.
- MP-063/A3: The smoke verifies checkbox selection enables batch actions and dispatches the expected batch endpoint.
- MP-063/A4: Desktop UI acceptance rules require click-level interaction validation for interactive UI tasks.
- MP-063/A5: Tests protect the interaction smoke script and governance rule.

Discoveries:

- MP-063/D1: Source-level tests can prove controls exist but cannot prove a user can click them or that event handlers dispatch correct requests.
- MP-063/D2: `desktop:smoke` proves Electron startup and UI load, but it does not prove renderer interactions.
- MP-063/D3: Rules written only in this backlog are not durable governance. Repeatable UI validation failures must be promoted to `AGENTS.md`, `CONTRIBUTING.md`, development rules, testing rules, and automated checks.
- MP-063/D4: Profile row click handling and inline action click handling can interfere through event bubbling unless row actions and selection controls stop propagation.

Iterations:

- MP-063/I1: Added an Electron renderer interaction smoke with a test harness that stubs Automation API responses and records clicked requests.
- MP-063/I2: Promoted click-level interaction validation into `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- MP-063/I3: Added governance tests so the click-level interaction rule cannot live only in the backlog.
- MP-063/I4: Stopped Profile checkbox and inline action click events from bubbling into row selection.

Risks:

- MP-063/R1: The interaction smoke validates renderer behavior with a mocked Automation API projection; product backend behavior still needs Local API route tests.
- MP-063/R2: This does not replace visual screenshot review; it proves interaction dispatch, not final visual quality.

Validation:

- MP-063/V1: Passed. `npm test` completed successfully with 153 passing tests.
- MP-063/V2: Passed. `npm run desktop:interaction-smoke` emitted `MASKPILOT_DESKTOP_UI_INTERACTION_SMOKE_OK`.
- MP-063/V3: Passed. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`.
- MP-063/V4: Passed. Tests confirm authoritative governance docs require click-level interaction validation instead of leaving the rule only in this backlog.

Follow-up Tasks:

- None.

Related Architecture Docs:

- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/03-development-rules.md`
- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `test(desktop): add click interaction smoke MP-063`

### MP-064 Harden real product-path acceptance governance

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Desktop UI
- Automation API

Source:

- Maintainer stated that code without real testing must not be accepted or committed, and that behavior rules must be enforced from authoritative governance documents rather than task ledger notes.

Goal:

Strengthen authoritative governance so mock-only validation cannot be used to accept, mark Done, commit as complete, or describe real product-path behavior as working.

Acceptance:

- MP-064/A1: `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md` explicitly reject mock-only validation for real product-path behavior.
- MP-064/A2: The rules require real product-path validation for launch, stop, runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, and packaged Chromium behavior when the local dependency exists.
- MP-064/A3: The rules state that unavailable real paths must be recorded as explicitly unverified with the concrete missing dependency.
- MP-064/A4: Automated tests protect the governance rule across the authoritative documents.

Discoveries:

- MP-064/D1: MP-063 proved renderer click wiring with mocked API responses, but that was not sufficient evidence for actual Start/Stop product behavior.
- MP-064/D2: A real Local API audit showed Start/Stop works through the Local API when called in the correct state sequence, while the Desktop UI can still display stale sample fallback data if its projection parser does not understand the real API payload shape.
- MP-064/D3: `roadmap-and-backlog.md` is a task ledger only. Durable behavior rules must live in `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.

Iterations:

- MP-064/I1: Added authoritative rules that reject mock-only acceptance for real product-path behavior.
- MP-064/I2: Added governance tests that require the mock-only and real product-path rules across all authoritative governance documents.
- MP-064/I3: Kept this task record limited to traceability and validation evidence rather than treating the roadmap as the rule source.

Risks:

- MP-064/R1: The governance rule is now documented and tested, but future product work still needs concrete real-path smoke scripts for affected workflows such as Desktop UI Start/Stop.
- MP-064/R2: This task does not fix the Desktop UI projection mismatch discovered during audit; that must be handled as a separate product code task with real product-path validation.

Validation:

- MP-064/V1: Passed. `npm test` completed successfully with 154 passing tests.
- MP-064/V2: Passed. Governance tests confirm authoritative docs reject mock-only real product-path acceptance and require real product-path validation for launch, stop, or runtime status behavior.
- MP-064/V3: Passed. Real Local API audit manually verified `GET /v1/profiles`, failed `POST /v1/profiles/profile-1/stop` from non-active state with `400 Profile is not active`, successful `POST /v1/profiles/profile-1/launch`, runtime status `running`, successful `POST /v1/profiles/profile-1/stop`, and runtime status `stopped`.

Follow-up Tasks:

- MP-064/F1: Add a formal real product-path Desktop UI Start/Stop smoke that uses the running Local API payload and prevents sample fallback data from being accepted as product behavior.
- MP-064/F2: Fix the Desktop UI projection parser so real `/v1/profiles` payloads are rendered instead of falling back to sample rows.

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `docs(governance): require real product path validation MP-064`

### MP-065 Stabilize governance execution prompts

Status: Done

Primary Module: Governance

Affected Modules:

- Governance

Source:

- Maintainer asked to make the behavior rules hard for future AI agents to ignore, and to iteratively test bypass scenarios before continuing product development.

Goal:

Turn the governance documents from descriptive guidance into explicit execution policy, authority order, validation-claim rules, and stop/audit behavior that future AI agents and contributors must follow.

Acceptance:

- MP-065/A1: `AGENTS.md` defines mandatory execution policy, authority order, pre-edit checks, pre-completion checks, and user-feedback audit behavior.
- MP-065/A2: `CONTRIBUTING.md` mirrors the authority model and completion validation rules for human contributors.
- MP-065/A3: Engineering docs `00` through `04` define mandatory product direction, architecture policy, ownership policy, development rules, and acceptance rules.
- MP-065/A4: Tests simulate bypass scenarios for mock-only validation, DOM-only completion claims, task-ledger-only rules, and user feedback contradicting validation.
- MP-065/A5: The roadmap remains a task ledger only and is not used as the behavior-policy source.

Discoveries:

- MP-065/D1: The prior governance contained correct ideas but was too easy to treat as background text because the execution protocol, authority order, validation type, and user-feedback audit behavior were not grouped tightly enough.
- MP-065/D2: Keyword-only tests are insufficient; scenario-oriented governance tests are needed to guard against common bypass prompts.
- MP-065/D3: Product-direction language may still use `should`, but execution policy and validation claims need mandatory language such as `must`, `must not`, `do not`, and explicit stop conditions.

Iterations:

- MP-065/I1: Added `AGENTS.md` mandatory execution policy, authority order, pre-edit checklist, pre-completion checklist, and governance/validation audit trigger.
- MP-065/I2: Added matching `CONTRIBUTING.md` authority and validation-claim rules.
- MP-065/I3: Marked `00`, `01`, and `02` as mandatory product, architecture, and ownership policy.
- MP-065/I4: Strengthened `03` and `04` with validation-type and user-feedback contradiction rules.
- MP-065/I5: Added scenario governance tests for common bypass cases.

Risks:

- MP-065/R1: Text rules and tests improve future agent behavior, but they cannot guarantee compliance from agents that do not read repository instructions.
- MP-065/R2: Some validation still requires concrete workflow smoke scripts; this task defines the policy but does not implement product workflow smokes.

Validation:

- MP-065/V1: Passed. `npm test` completed successfully with 158 passing tests.
- MP-065/V2: Passed. Scenario tests cover Start/Stop mock-only bypass, DOM-only completion bypass, roadmap-only rule bypass, and user feedback contradiction handling.
- MP-065/V3: Passed. Manual second-pass review checked for optional-language weaknesses around authority, roadmap usage, validation type, and stop/audit behavior.

Follow-up Tasks:

- MP-065/F1: Add concrete real product-path smoke scripts for high-risk workflows as product tasks require them.

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/00-project-charter.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `docs(governance): stabilize agent execution policy MP-065`

### MP-066 Add governance policy anchor consistency checks

Status: Done

Primary Module: Governance

Affected Modules:

- Governance

Source:

- Maintainer asked whether the governance tests were sufficient and whether mandatory `AGENTS.md` behavior is guaranteed to stay mirrored in `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.

Goal:

Reduce governance drift by adding stable policy anchors and automated consistency checks across the authoritative behavior-policy documents.

Acceptance:

- MP-066/A1: `README.md` identifies `AGENTS.md` as mandatory execution policy and keeps `roadmap-and-backlog.md` as task ledger only.
- MP-066/A2: `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md` share mandatory governance policy anchors.
- MP-066/A3: Tests parse the anchors from `AGENTS.md` and require every anchor to exist in the other behavior-policy documents.
- MP-066/A4: Tests verify each anchor preserves its core semantics across the behavior-policy documents.

Discoveries:

- MP-066/D1: MP-065 strengthened governance behavior, but did not yet enforce the specific consistency rule that mandatory `AGENTS.md` behavior must be mirrored in the other behavior-policy documents.
- MP-066/D2: Agents that ignore all repository files cannot be fully controlled by repository governance, but putting mandatory policy in `README.md` and `AGENTS.md` reduces the chance that normal repo-aware tools miss it.
- MP-066/D3: Stable policy anchors make future governance drift easier to detect than prose-only keyword checks.

Iterations:

- MP-066/I1: Added `GOV-*` policy anchors to `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- MP-066/I2: Added README entry-point language for AI agents and contributors.
- MP-066/I3: Added tests that parse `AGENTS.md` anchors and enforce matching anchors plus core semantics in the other behavior-policy documents.

Risks:

- MP-066/R1: Repository tests can enforce committed docs, but cannot force an external agent that refuses to read any repository instruction to comply.
- MP-066/R2: Anchor consistency prevents silent drift, but future rule changes still need thoughtful wording review.

Validation:

- MP-066/V1: Passed. `npm test` completed successfully with 161 passing tests.
- MP-066/V2: Passed. Tests confirm README points to mandatory governance entry points.
- MP-066/V3: Passed. Tests confirm all `AGENTS.md` governance anchors are synchronized across `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- MP-066/V4: Passed. Tests confirm the anchors preserve core semantics for authority order, mandatory execution protocol, validation type, real product-path evidence, feedback audit, and document consistency.

Follow-up Tasks:

- None.

Related Architecture Docs:

- `README.md`
- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `docs(governance): enforce policy anchor consistency MP-066`

### MP-067 Fix Desktop UI real Profile Start/Stop actions

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API
- Runtime Adapter

Source:

- Maintainer reported that Desktop UI Profile Start/Stop buttons did not react when clicked.
- Prior real product-path audit found that the Local API Start/Stop sequence works, but the Desktop UI can fall back to sample profile data because it does not normalize the real `/v1/profiles` payload shape.

Goal:

Fix the running Desktop UI so Profile Start/Stop actions render and update from the real Local API profile projection instead of stale sample data.

Acceptance:

- MP-067/A1: Desktop UI normalizes the real `/v1/profiles` response shape, including `{ profiles: [...] }`.
- MP-067/A2: Desktop UI renders bound profile resource references from real Local API rows without importing product modules.
- MP-067/A3: Real product-path validation proves the initial real profile state shows Start, not Stop, when the Local API reports a non-running profile.
- MP-067/A4: Real product-path validation proves clicking Start through the Electron Desktop UI reaches Local API, Profile Core, and Runtime Adapter, then updates the UI to Stop.
- MP-067/A5: Real product-path validation proves clicking Stop through the Electron Desktop UI reaches Local API, Profile Core, and Runtime Adapter, then updates the UI to Start.
- MP-067/A6: Source tests cover the real payload parser and the real product-path smoke script contract.

Discoveries:

- MP-067/D1: The Desktop UI parser did not include the real Local API `{ profiles: [...] }` response shape, so `/v1/profiles` could load successfully while the UI still rendered sample fallback rows.
- MP-067/D2: The sample fallback contained a running `profile-1`, while the real seeded Local API profile starts as `ready`; this made the row render Stop for a profile that was not active.
- MP-067/D3: Mock renderer interaction validation proved click wiring but could not prove real Start/Stop behavior through Local API, Profile Core, Runtime Adapter, and the packaged Chromium runtime.

Iterations:

- MP-067/I1: Updated Desktop UI projection normalization to accept `payload.profiles` before generic collection keys.
- MP-067/I2: Updated Desktop UI profile resource projection normalization to read `references.fingerprintId`, `references.proxyId`, `references.browserStorageId`, and `references.runtimeSettingsId` from real Local API profile rows.
- MP-067/I3: Added `desktop:real-actions-smoke`, which starts `local-api:start`, opens the real Desktop UI artifact in Electron, clicks Profile Start/Stop, and checks real `runtime-status` after each click.
- MP-067/I4: Added source tests for the real payload parser and real product-path smoke script contract.

Risks:

- MP-067/R1: The real product-path smoke depends on a locally available Electron binary and packaged MaskPilot Chromium executable.
- MP-067/R2: The UI still uses seeded Local API data and in-memory profile state; durable multi-profile CRUD remains a later product task.

Validation:

- MP-067/V1: Passed. Source validation. `npm test` completed successfully with 162 passing tests.
- MP-067/V2: Passed. Real product-path validation. `npm run desktop:real-actions-smoke` emitted `MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK` after loading the real Desktop UI, proving initial Start, Start -> running/Stop, and Stop -> stopped/Start through Local API runtime status.
- MP-067/V3: Passed. Real product-path validation. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`, confirming the desktop shell and Local API startup path still reaches the ready marker.

Follow-up Tasks:

- MP-067/F1: Design the next multi-profile management UI task so each profile item exposes enough status, bound resources, and actions without relying on a separate selected-details panel.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(desktop): render real profile actions MP-067`

### MP-068 Reconcile closed browser status and restore Profile resource action entry points

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API
- Profile Core
- Runtime Adapter

Source:

- Maintainer reported that closing the launched browser window leaves the Desktop UI showing the profile as running.
- Maintainer reported that fingerprint, proxy, storage, and runtime configuration values in the Profile workspace have no direct edit or navigation entry point, breaking the expected fingerprint-browser workflow.

Goal:

Make the Profile workspace behave like a usable fingerprint browser control surface where real runtime state updates after the browser exits, and each profile row exposes direct action entry points for the profile and its bound resources.

Acceptance:

- MP-068/A1: Runtime status reconciliation detects a closed browser process and no longer leaves the profile stuck as running.
- MP-068/A2: Profile list projection refreshes running profile state without requiring a manual page reload.
- MP-068/A3: Profile rows expose direct UI entry points for editing or opening the bound fingerprint, proxy, browser storage, and runtime settings records.
- MP-068/A4: Direct resource entry points navigate to the corresponding resource view and select the bound resource when present.
- MP-068/A5: Source tests cover runtime status reconciliation, profile polling/refresh wiring, and resource action entry points.
- MP-068/A6: Real product-path validation covers Start, browser-close/status reconciliation, and UI transition back to Start.
- MP-068/A7: Desktop UI button validation audits every visible action and prevents unsupported product actions from rendering as clickable failures.

Discoveries:

- MP-068/D1: New Runtime Adapter could detect a closed child process, but the composition `status(profileId)` path only inspected stored sessions and did not call live Runtime Adapter status.
- MP-068/D2: Local API profile list returned stored profile status without reconciling runtime status first, so the Desktop UI could keep rendering running after the browser was manually closed.
- MP-068/D3: Desktop UI only refreshed a view once unless an explicit action reset it, so browser-close status changes were invisible without a manual reload.
- MP-068/D4: Several Desktop UI buttons were rendered as active even though their real product path was not ready. `profile.create`, `profile.edit`, `proxy.create`, `proxy.check`, browser storage actions, and settings save could fail or do nothing.
- MP-068/D5: The target workflow requires stronger closure for profile, fingerprint, proxy, and cookie editing. The current product must not treat those edit flows as optional, but full editors require their own durable CRUD tasks.

Iterations:

- MP-068/I1: Updated Runtime Adapter process-exit status to reconcile a closed Chromium process to stopped instead of leaving a stale running session.
- MP-068/I2: Updated composition runtime status to call live Runtime Adapter status and map stopped, crashed, failed, and timeout states back into Profile Core.
- MP-068/I3: Updated Local API profile listing to reconcile every profile before returning the projection.
- MP-068/I4: Added Desktop UI profile polling for views with status polls so running status refreshes without a manual reload.
- MP-068/I5: Added row-level bound resource entry points for fingerprint, proxy, browser storage, and runtime settings.
- MP-068/I6: Disabled product actions whose real UI/form/API path is not implemented yet, instead of letting them render as clickable failures.
- MP-068/I7: Added state-aware toolbar gating for Profile Start, Stop, batch Start, and batch Stop.
- MP-068/I8: Expanded Desktop UI interaction smoke to audit visible buttons across Profiles, Proxies, Browser Storage, Settings, and Diagnostics.
- MP-068/I9: Expanded real product-path smoke to cover Start, manual browser close, polling reconciliation, Start/Stop, and resource-entry navigation.

Risks:

- MP-068/R1: Full edit/save forms for fingerprint, proxy, storage, and runtime settings depend on durable CRUD endpoints that are not complete yet.
- MP-068/R2: Disabled planned buttons avoid broken UX but also make the missing editor surface obvious until follow-up tasks restore workflow parity.

Validation:

- MP-068/V1: Passed. Source validation. `npm test` completed successfully with 167 passing tests.
- MP-068/V2: Passed. Button interaction validation. `npm run desktop:interaction-smoke` emitted `MASKPILOT_DESKTOP_UI_INTERACTION_SMOKE_OK` after auditing active and disabled buttons across visible Desktop UI views.
- MP-068/V3: Invalidated by MP-069 audit. `npm run desktop:real-actions-smoke` used forced process termination for the browser-close step, so it was not path-equivalent validation for a user closing the visible browser window.
- MP-068/V4: Passed. Real product-path validation. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`.

Follow-up Tasks:

- MP-068/F1: Restore full profile create/edit forms with real request bodies, validation, persistence, and button-level acceptance.
- MP-068/F2: Restore full fingerprint editor workflow, using required field coverage as reference while preserving new Fingerprint Core boundaries.
- MP-068/F3: Restore proxy create/edit/check wiring through Local API and Proxy Core.
- MP-068/F4: Restore browser storage and cookie editor workflow, including cookie row editing and profile-bound storage operations.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(desktop): reconcile profile controls MP-068`

### MP-069 Enforce formal Desktop UI user-path validation for browser close

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API
- Runtime Adapter
- Governance

Source:

- Maintainer reported that closing the browser after `npm run desktop:electron` still leaves the Profile row showing running.
- Maintainer challenged the prior validation because the smoke used forced process termination instead of the real user close path.
- Maintainer asked whether Automation API and agent-control interfaces are sufficient to control and validate real UI operations.

Goal:

Correct the governance and product validation gap so Profile Start, user-window close, runtime status reconciliation, and resource navigation are validated through the formal Desktop UI entry point and bounded Automation API path.

Acceptance:

- MP-069/A1: Governance rules require user-path-equivalent validation and reject helper harnesses, forced process kills, direct API calls, or lower-level shortcuts as acceptance for formal Desktop UI workflows.
- MP-069/A2: The formal Desktop UI entry point can be automated for click-level validation without bypassing Desktop UI behavior.
- MP-069/A3: `desktop:real-actions-smoke` exercises the formal Desktop UI entry point, clicks Profile Start, closes the visible browser window with a user-window-close equivalent, and waits for the UI to return to Start.
- MP-069/A4: Profile runtime status refreshes quickly enough that users are not left in a stale running state after the backend observes the browser is stopped.
- MP-069/A5: The smoke proves the API path is sufficient for UI operations by checking Desktop UI action dispatch, Local API runtime status, and UI row state after each operation.
- MP-069/A6: The prior MP-068 validation gap is recorded and no longer described as accepted browser-close evidence.

Discoveries:

- MP-069/D1: MP-068 claimed real browser-close validation, but the smoke used forced process termination rather than a user-window-close equivalent.
- MP-069/D2: A direct Local API audit shows the backend can reconcile a WM_CLOSE browser exit to `stopped`.
- MP-069/D3: Formal `desktop:electron` UI audit shows the backend can report `stopped` while the UI can remain stale until the next profile poll.
- MP-069/D4: Existing Automation API is sufficient for Profile launch, stop, runtime status, and diagnostics operations, but API calls alone cannot prove a visible Desktop UI workflow.

Iterations:

- MP-069/I1: Added user-path-equivalence governance rules to authoritative behavior-policy documents.
- MP-069/I2: Reduced Profile runtime polling interval for Desktop UI status reconciliation.
- MP-069/I3: Replaced the helper Electron real-actions smoke with formal Desktop UI entry-point automation.
- MP-069/I4: Added source tests that require formal Desktop UI automation, WM_CLOSE user-window close validation, and governance anchor consistency.

Risks:

- MP-069/R1: Formal Desktop UI automation depends on Electron DevTools availability during local validation.
- MP-069/R2: The current smoke validates one seeded profile. Multi-profile concurrent runtime UX still needs a separate task.
- MP-069/R3: Browser-close reconciliation still uses polling rather than a push event channel. The polling interval is now shorter, but future runtime event streaming would improve responsiveness further.

Validation:

- MP-069/V1: Passed. Source and governance validation. `npm test` completed successfully with 167 passing tests.
- MP-069/V2: Passed. Real product-path validation. `npm run desktop:real-actions-smoke` emitted `MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK` after launching the formal Desktop UI entry point, clicking Profile Start, posting WM_CLOSE to the visible profile browser window, verifying Local API runtime status `stopped`, verifying the formal UI returned to Start, running a second Start/Stop cycle, and validating resource navigation.
- MP-069/V3: Passed. Button interaction validation. `npm run desktop:interaction-smoke` emitted `MASKPILOT_DESKTOP_UI_INTERACTION_SMOKE_OK`.
- MP-069/V4: Passed. Desktop startup validation. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`.

Follow-up Tasks:

- MP-069/F1: Restore full profile, fingerprint, proxy, and browser storage editors through formal Desktop UI workflows.

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(desktop): validate formal browser close path MP-069`

### MP-070 Restore formal Desktop UI edit workflows

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API
- Profile Core
- Fingerprint Core
- Proxy Core
- Browser Storage
- Runtime Settings

Source:

- Maintainer reported that all Edit controls are currently unavailable in the running Desktop UI.
- Maintainer expects the Profile workspace to preserve a complete fingerprint-browser management loop: profile edit, fingerprint edit, proxy edit, browser storage or cookie entry, and validated buttons.

Goal:

Restore real, clickable edit entry points for Profile workspace resources without reintroducing fake active buttons. Supported edits must route through bounded Automation API / Local API paths and unsupported storage operations must be visibly classified instead of pretending to work.

Acceptance:

- MP-070/A1: Profile row Edit is active, opens an edit panel from the formal Desktop UI, saves through `PATCH /v1/profiles/{profileId}`, and refreshes the row.
- MP-070/A2: Fingerprint and Proxy resource entries expose active edit paths from the formal Desktop UI and save through bounded Local API routes.
- MP-070/A3: Browser Storage and Runtime Settings resource entries open clear management panels; unsupported destructive or runtime-dependent operations are not rendered as completed edits.
- MP-070/A4: Interactive Desktop UI validation clicks the edit controls, submits supported edits, and verifies the expected bounded API requests.
- MP-070/A5: Formal Desktop UI validation covers the Profile Edit path through the real desktop entry point and Local API.
- MP-070/A6: Tests no longer accept disabled Profile Edit as completion evidence.

Discoveries:

- MP-070/D1: MP-068 intentionally disabled edit actions whose real product paths were not ready. That avoided broken active buttons, but it left the main fingerprint-browser management workflow incomplete.
- MP-070/D2: Profile Core, Fingerprint Core, and Proxy Core already have update capability, but the Automation API and Local API composition do not expose all of those update paths to Desktop UI yet.
- MP-070/D3: Browser Storage and Runtime Settings need dedicated management forms before destructive storage actions or launch-path edits can be safely rendered as saveable workflows.

Iterations:

- MP-070/I1: Added bounded Local API update routes and ports for Profile, Fingerprint, and Proxy edit paths.
- MP-070/I2: Added Desktop UI management panels for Profile, Fingerprint, Proxy, Browser Storage, and Runtime Settings, with unsupported storage/settings saves rendered as read-only management states.
- MP-070/I3: Updated interaction and formal Desktop UI smoke coverage to stop accepting disabled Profile Edit as completion evidence.

Risks:

- MP-070/R1: Full cookie row editing depends on Browser Storage runtime/session semantics and may need a follow-up if the current Browser Storage path cannot support safe edits without a running profile.
- MP-070/R2: Runtime Settings editing remains read-only in Desktop UI until launch-path validation and path picking are implemented.

Validation:

- MP-070/V1: Passed. Source validation. `npm test` completed successfully with 167 passing tests, including Automation API update route contracts and Desktop UI artifact tests that no longer accept disabled Profile Edit as completion evidence.
- MP-070/V2: Passed. Button interaction validation. `npm run desktop:interaction-smoke` emitted `MASKPILOT_DESKTOP_UI_INTERACTION_SMOKE_OK` after clicking Profile, Fingerprint, and Proxy edit controls, submitting supported edits, verifying PATCH requests, and confirming Browser Storage opens a read-only management panel.
- MP-070/V3: Passed. Real product-path validation. `npm run desktop:real-actions-smoke` emitted `MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK` after launching the formal Desktop UI entry point, editing the seeded profile through `PATCH /v1/profiles/{profileId}`, verifying Local API persistence, verifying the UI row refresh, and preserving the Start/Stop/browser-close flow.
- MP-070/V4: Passed. Real product-path startup validation. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`.
- MP-070/V5: Unverified. Full Browser Storage cookie row editing and Runtime Settings save workflows are intentionally not claimed because dedicated form inputs, destructive-action confirmation, runtime/session semantics, and launch-path validation are not implemented in this task.

Follow-up Tasks:

- MP-070/F1: Restore full cookie row import, export, clear, and edit workflows once Browser Storage has safe dedicated form inputs and runtime/session semantics for those actions.
- MP-070/F2: Restore full Runtime Settings editing once launch-path validation and local path selection are available in the formal Desktop UI.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(desktop): restore edit workflows MP-070`

### MP-071 Restore prior Desktop UI workspace structure

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API

Source:

- Maintainer rejected the MP-070 Desktop UI layout as poor user experience and asked to restore the prior workspace baseline first.
- Maintainer asked whether the design problem came from missing constraints or from insufficient design execution.

Goal:

Restore the pre-MP-070 Desktop UI workbench structure while preserving the real Profile, Fingerprint, and Proxy edit paths introduced by MP-070. The edit workflow must live inside the existing workspace context instead of appearing as a disconnected bottom panel.

Acceptance:

- MP-071/A1: The Profile workspace returns to the prior workbench rhythm: summary, profile grid, and contextual detail/editor area.
- MP-071/A2: Profile, Fingerprint, Proxy, Browser Storage, and Runtime Settings entry points remain real clickable paths and do not regress to disabled or fake actions.
- MP-071/A3: Edit and management panels render in the active workspace context, near the selected row or selected resource, instead of as a detached full-width panel below the main workflow.
- MP-071/A4: Desktop UI artifact tests assert the restored profile detail/editor structure and preserve source-boundary rules.
- MP-071/A5: Interactive validation clicks the main edit/resource actions and verifies that supported saves still use bounded PATCH routes.
- MP-071/A6: Formal Desktop UI real product-path validation preserves Profile edit, Start, Stop, and browser-close reconciliation.
- MP-071/A7: Visual/manual inspection is recorded so functional smoke tests are not used as the only evidence for a UI quality claim.

Discoveries:

- MP-071/D1: MP-070 validation proved button and API paths, but it did not prove acceptable information architecture or workflow ergonomics.
- MP-071/D2: Treating a detached bottom editor as completion evidence violated the product expectation that profile operations keep primary state, bound resources, diagnostics state, and next actions visible in one coherent path.
- MP-071/D3: The existing reference-wording rule was present but not closed by automated scanning, so public engineering records could still include prohibited reference wording.

Iterations:

- MP-071/I1: Restore the contextual detail area and move edit/management rendering into that context.
- MP-071/I2: Added interaction-smoke assertions that Profile, Fingerprint, Proxy, and Browser Storage panels render inside the active workspace detail context and that detached workspace-level editors do not return.
- MP-071/I3: Tightened governance rules and tests so public engineering records avoid prohibited reference wording instead of relying on agent memory.

Risks:

- MP-071/R1: Full cookie row editing and Runtime Settings save workflows remain outside this restoration unless their real product-path dependencies are added.

Validation:

- MP-071/V1: Passed. Source validation. `npm test` completed successfully with 168 passing tests, including the restored profile detail/editor structure and public engineering record wording scan.
- MP-071/V2: Passed. Button interaction validation. `npm run desktop:interaction-smoke` emitted `MASKPILOT_DESKTOP_UI_INTERACTION_SMOKE_OK` after clicking Profile, Fingerprint, Proxy, and Browser Storage entry points, verifying supported PATCH requests, and verifying editors/panels render in the active detail context rather than as detached workspace-level panels.
- MP-071/V3: Passed. Real product-path validation. `npm run desktop:real-actions-smoke` emitted `MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK`, preserving Profile edit, Start, Stop, browser-close reconciliation, and Local API persistence through the formal Desktop UI entry path.
- MP-071/V4: Passed. Real product-path startup validation. `npm run desktop:smoke` emitted `MASKPILOT_DESKTOP_SMOKE_OK`.
- MP-071/V5: Passed. Manual visual inspection. Electron screenshot `runtime/desktop-ui-visual-smoke/profile-editor.png` showed the Profile workspace as summary, profile grid, contextual detail/editor area, and status poll, with no detached page-level editor panel.
- MP-071/V6: Unverified. Full cookie row editing and Runtime Settings save workflows remain outside this restoration because their dedicated form inputs, destructive-action confirmation, runtime/session semantics, and launch-path validation are not implemented.

Follow-up Tasks:

- None.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(desktop): restore prior workspace UI MP-071`

### MP-072 Rebuild Desktop UI artifact from prior workspace baseline

Status: Done

Primary Module: Desktop UI

Affected Modules:

- Desktop UI
- Automation API
- Governance

Source:

- Maintainer reported that MP-071 still did not materially change the Desktop UI experience.
- Maintainer clarified that the repository was restarted so Desktop UI could be redesigned freely without changing core product behavior.
- Maintainer asked for an architecture check before a full Desktop UI rebuild.

Goal:

Rebuild the Desktop UI artifact as a full workspace-level redesign using the prior production workspace baseline as the visual and interaction source, while preserving the current architecture rule that Desktop UI renders Automation API projections only.

Acceptance:

- MP-072/A1: Architecture audit confirms whether Desktop UI can be replaced without changing Profile Core, Fingerprint Core, Browser Bridge, Browser Carriers, Runtime Adapter, or Persistence Infrastructure.
- MP-072/A2: The Desktop UI artifact uses a full app workspace structure with dark sidebar, sticky topbar, view headers, metric cards, table panels, right-side drawers, and dense resource workspaces.
- MP-072/A3: Profile, Proxy, Fingerprint, Browser Storage, Diagnostics, Logs, and Settings views remain reachable from the formal Desktop UI entry path.
- MP-072/A4: Profile Start, Stop, Diagnose, Edit, Fingerprint Edit, Proxy Edit, and Browser Storage management controls remain clickable and route through bounded Automation API / Local API paths where implemented.
- MP-072/A5: Unsupported Browser Storage destructive actions and Runtime Settings save behavior remain visibly non-completed until their real product paths exist.
- MP-072/A6: Source tests protect the new workspace structure and confirm Desktop UI still imports Automation API projections only.
- MP-072/A7: Interaction validation clicks the main controls and verifies supported PATCH/POST requests.
- MP-072/A8: Formal Desktop UI real product-path validation preserves Profile edit, Start, Stop, and browser-close reconciliation.
- MP-072/A9: Screenshot/manual visual inspection confirms the rebuilt UI materially matches the prior workspace baseline and is not the MP-071 table-with-bottom-editor layout.
- MP-072/A10: Reference UI parity inventory is implemented or every omitted item is explicitly recorded as unverified with a concrete missing dependency.
- MP-072/A11: Profile wizard parity includes Account, Proxy, Fingerprint, Cookies, and Review steps with drawer navigation, previous/next controls, randomize/reset, save, close, invalid-field routing, and unsaved-change guard behavior.
- MP-072/A12: Fingerprint workflow parity includes template list, template detail, duplicate, edit, create, template editor sections, Profile fingerprint section rail, six fingerprint surface cards, advanced controls, and visible diagnostics/context metadata.
- MP-072/A13: Browser Storage workflow parity includes profile selector, cookie snapshot selector, snapshot rename, new snapshot, clear profile cookies, cookie summary, cookie row editor, add/remove/revert/save row actions, raw buffer editor, import/export/delete snapshot, and storage clear controls where a real path exists or an unverified state is explicit.
- MP-072/A14: Proxy workflow parity includes create, edit, check, delete, batch check, region/status/usage columns, and profile quick-add proxy from the Profile wizard where a real path exists or an unverified state is explicit.
- MP-072/A15: Diagnostics, Logs, and Settings parity includes runtime status, diagnostic report filters, export/compare controls, audit and launch log panels, and runtime/profile/network/safety settings panels with save behavior where a real path exists or an unverified state is explicit.
- MP-072/A16: Profile create interaction acceptance matrix covers expected create, empty Account submit, invalid Account correction, browser-level keyboard Profile Name input, Profile Name persistence across wizard step changes and active polling, cancel/close dirty state, disabled/enabled action state, loading/error feedback where the Local API responds, keyboard/focus routing to the invalid field or Account step, and real product-path create effects where available.
- MP-072/A17: Profiles toolbar separates object-scoped row actions from batch actions. Edit, Start, Stop, and Diagnose are not rendered as ambiguous single-profile toolbar actions; each Profile row keeps its own state-driven Start or Stop action plus Edit and Diagnose, and the toolbar keeps only Create and explicit selected-profile batch actions.
- MP-072/A18: Drawer close controls use one visible text component pattern across Profile and asset drawers, with the same label, accessible name, disabled behavior, and close interaction.
- MP-072/A19: Cookie manager local snapshot controls have visible, click-level behavior for profile selection, snapshot selection, rename, new snapshot, delete snapshot, add row, remove row, save, revert, raw buffer save, and row search. Live Import, Export, and Clear remain disabled with a visible unavailable reason until a running Browser Storage runtime path exists.
- MP-072/A20: Desktop UI top-level layout reduces low-frequency and technical controls: Language moves to Settings, Refresh is scoped to the active view header, Automation API connection details are summarized without dominating the topbar, and action feedback is shown in a persistent status strip with a specific message.
- MP-072/A21: Launch Logs and Audit no longer render as interchangeable pages. Launch Logs present runtime launch/stop evidence, Audit presents controlled action records, and any projection limitation is explicit in UI copy and task evidence.
- MP-072/A22: Proxies uses a proxy-specific workspace instead of the generic resource table. Rows show proxy type, endpoint, location, profile usage, check status, Last check time, and state-appropriate Edit and Check actions; Direct or unconfigured entries must not appear as a healthy checked proxy.

Discoveries:

- MP-072/D1: Desktop UI replacement is architecturally valid because the artifact continues to consume Automation API projections and Local API connection metadata only; it does not import Profile Core, Fingerprint Core, Browser Bridge, Browser Carriers, Runtime Adapter, or Persistence Infrastructure.
- MP-072/D2: The MP-071 implementation was structurally swappable but still mixed renderer state, request loading, layout, and edit behavior in a single table-oriented surface, which made broad UI replacement possible but easy to under-deliver through small patches.
- MP-072/D3: Maintainer feedback invalidated the completion claim because reference UI parity was not validated. Browser Storage and fingerprint workflows were under-covered even though the workspace shell, profile table, and bounded edit paths passed validation.
- MP-072/D4: Reference UI parity inventory: navigation includes Profiles, Proxies, Fingerprints, Browser Storage, Diagnostics, Logs, and Settings; Profiles include summary metrics, searchable account table, profile lifecycle actions, profile drawer wizard, proxy quick-add, fingerprint overrides, cookie initialization, and review; Proxies include asset table, create/edit/check/delete, batch check, region/status/usage; Fingerprints include template list, template detail metrics, duplicate/edit/create, template editor sections, and profile-level fingerprint surface editor; Browser Storage includes per-profile cookie snapshots, snapshot name save, new snapshot, clear profile cookies, cookie row editor, add/remove/revert/save, raw buffer, import/export/delete, and storage clear controls; Diagnostics include runtime status, report filters, export, and compare; Logs include audit and launch panels; Settings include runtime, profile defaults, network, and safety panels.
- MP-072/D5: Maintainer feedback invalidated the Profile create interaction validation because the prior smoke test proved only drawer opening and request dispatch. It did not prove realistic field input, invalid Account step feedback, focus movement to the required field, or value persistence across wizard rerenders.
- MP-072/D6: Profile create must use renderer-owned validation rather than relying on browser-native required-field behavior, because native form blocking can prevent the app from routing users to the correct wizard step and visible error state.
- MP-072/D7: Profile create input can be interrupted by active status polling if silent refresh rerenders the open drawer. Input validation must prove text entry remains editable, focused, and persisted while polling is active.
- MP-072/D8: Maintainer feedback invalidated Browser Storage button validation. The previous interaction smoke asserted live Import, Export, and Clear were enabled and only proved POST dispatch, while Local API did not wire a Browser Storage runtime port and Browser Storage live operations require a running profile storage runtime path.
- MP-072/D9: Maintainer feedback exposed that local Browser Storage snapshot actions were not tested. `runCookieAction` could throw during Add, Save, Delete Snapshot, or similar local cookie actions because it referenced an undefined options object.
- MP-072/D10: Maintainer feedback exposed a component consistency gap: Profile and asset drawer close controls used different visible components for the same close action.
- MP-072/D11: Maintainer feedback exposed that the Fingerprints page workflow validation was incomplete. The edit action was not visible at the template-list level, and New Template save could submit empty schema fields that invalidated Fingerprint Core validation.
- MP-072/D12: Maintainer feedback exposed that Profiles toolbar single-object Edit, Start, Stop, and Diagnose actions made the operation target dependent on selection state even though each row already has target-bound actions. The safer Desktop UI task model is row-bound single-object actions plus explicit selected-profile batch actions.
- MP-072/D13: Maintainer feedback clarified that a text Close control is preferable to an icon-only close button in these drawers because it is easier to recognize and keeps repeated close affordances consistent for low-vision and hurried users.
- MP-072/D14: Feedback audit after maintainer report: claimed validation was DOM-only/click-level Electron validation for Browser Storage local Add/Save/Delete Snapshot plus disabled live actions. User-reported failure is that Cookie manager buttons appear to do nothing. Actual inspection path found local snapshot actions mutate only `state.cookieRows` without a snapshot collection, active snapshot state, profile isolation, dirty/revert semantics, or specific visible result; Save also parsed the raw buffer unconditionally, so stale raw JSON could overwrite row edits. Gap classification: implementation gap and test gap. Governance update needed: no, current rules already require interaction matrices and real user-observable validation. Product work resume condition: record this audit and expand Cookie manager implementation plus click-level validation before any completion claim.
- MP-072/D15: Maintainer feedback identified topbar information hierarchy as weak: Automation API request details, Refresh, Language, and a vague Action ready message were all always visible in the global topbar even though only the connection state is broadly relevant.
- MP-072/D16: Launch Logs and Audit duplicated each other because both the Desktop UI renderer and local API projection reused the same profile operations collection for both surfaces. This is not the intended final design because Diagnostics Center keeps Logs and Audit as separate evidence categories and Automation API audit entries need controlled-action semantics.
- MP-072/D17: Maintainer feedback identified the Proxies surface as misleading and visually weak. The generic table used Status and Updated labels without explaining whether status meant configuration readiness, route check result, or last check result; Direct or empty proxy rows could read as Ready even though no proxy route exists.
- MP-072/D18: Closeout audit found MP-072 cannot be honestly closed yet. The blocking items are full same-state reference UI parity validation, Proxies delete and batch-check parity where a real route or explicit unavailable state is needed, and broader workflow parity evidence for Fingerprint surfaces, Browser Storage live operations, Diagnostics, Logs, and Settings.
- MP-072/D19: Proxies delete can use existing Proxy Core management behavior, so it should be implemented through Automation API and Local API instead of rendered as unavailable. Batch check can be implemented as an explicit selected-proxy Desktop UI action over the existing bounded single-proxy check route. While testing this, a stale selection bug was found: ordinary row selection could leak into batch state and enable Check selected without a proxy checkbox selection.
- MP-072/D20: Maintainer feedback showed Proxies still had user-observable gaps after `MP-072/F2`: the Actions header and row buttons could be clipped by the right detail panel, proxy status still came from configuration readiness instead of the latest check result, and Check could appear to do nothing because Local API had no concrete endpoint checker and the list projection did not expose last-check evidence.
- MP-072/D21: Maintainer clarified that `10.20.11.30:10809` has rotating public egress addresses, currently including `144.34.171.35`, `144.34.170.68`, `104.243.20.38`, and `65.49.209.248`, with other addresses possible. Proxies Check acceptance must therefore validate and display an observed valid public exit IP rather than hardcoding a fixed allowlist.
- MP-072/D22: Maintainer feedback exposed a more severe runtime gap than the Proxies UI checker: a profile bound to the default dead proxy endpoint `127.0.0.1:18080` could still browse normally, which means Browser Bridge planned `network.proxy` but Runtime Adapter did not translate that requirement into Chromium network configuration. Fingerprint configuration is not globally absent because runtime config files and carrier requirements are produced, but browser-observed fingerprint acceptance remains partial where carrier execution and Diagnostics Center evidence are incomplete.
- MP-072/D23: Desktop UI functionality audit after the proxy launch fix found one feasible UI-level gap and two non-UI gaps. Diagnostics Export and Compare were defined as `ui-only` actions but effectively disabled by the renderer, so they could be completed over loaded Diagnostics Center projections without changing module ownership. Runtime Settings Save still lacks a bounded Local API write route and validation form. Browser Storage live Import, Export, and Clear still require a running Browser Storage runtime port and must remain visibly unavailable rather than fake-completed in Desktop UI.

Iterations:

- MP-072/I1: Replaced the Desktop UI artifact renderer with a workspace shell that uses the prior production workspace baseline structure: dark sidebar, sticky topbar, view headers, metric cards, dense table panels, selected-resource side panels, and right-side drawers.
- MP-072/I2: Preserved Automation API projection loading, bounded Local API POST/PATCH actions, unsupported-action disabled states, localization keys, and source tests that prevent Desktop UI from importing product modules.
- MP-072/I3: Updated interaction smoke validation from the MP-071 detail-panel editor contract to the rebuilt profile drawer and asset drawer contract.
- MP-072/I4: Added compact Browser Storage and Runtime Settings resource entry points in profile rows so bound resources remain visible and directly reachable from the user task model.
- MP-072/I5: Adjusted profile table panel spacing after visual inspection showed the header area was too tight in the rebuilt workspace screenshot.
- MP-072/I6: Reopened after maintainer feedback because the task must restore workflow parity, not only a representative workspace shell.
- MP-072/I7: Added functional Desktop UI coverage for Profile create wizard, Proxy create/check, Browser Storage import/export/clear actions, cookie row editing, raw cookie buffer handling, Fingerprint template create/update payloads, diagnostics filters, logs/audit workspaces, and runtime settings read-only panels.
- MP-072/I8: Added bounded Fingerprint create support to Automation API and Local API composition so Fingerprint template create/duplicate UI can route through Fingerprint Core rather than local UI state.
- MP-072/I9: Added a repeatable Desktop UI visual smoke entry point that renders current Profile, Profile create, Browser Storage, and Fingerprint editor states in Electron and writes screenshot evidence under `runtime/desktop-ui-visual-smoke/screenshots`.
- MP-072/I10: Fixed Profile create wizard validation so empty Account submit remains in the Account step, shows a field-level Profile Name error, marks the field invalid, and preserves user-typed values across wizard rerenders and step changes.
- MP-072/I11: Expanded Desktop UI interaction smoke to validate the Profile create acceptance matrix for empty submit blocking, visible error feedback, invalid-field routing, user-typed Profile Name input, step advancement, and value persistence.
- MP-072/I12: Prevented silent status polling from rerendering an open editor drawer, preserving active user input while background profile status refresh continues.
- MP-072/I13: Expanded formal Desktop UI real-actions smoke to use mouse click plus browser keyboard events for Profile Name input and to verify the input remains focused and persisted across active polling before saving.
- MP-072/I14: Corrected Browser Storage live Import, Export, and Clear actions to remain visibly disabled until a running Browser Storage runtime path exists; added an inline unavailable reason while keeping local snapshot editing controls available.
- MP-072/I15: Fixed local Browser Storage cookie snapshot actions so Add, Save Changes, Delete Snapshot, New Snapshot, Rename, and Revert no longer throw during UI interaction.
- MP-072/I16: Unified Profile and asset drawer close controls through one icon-button helper with the same icon treatment and accessible name.
- MP-072/I17: Made Fingerprint template edit and duplicate actions visible on each template card and fixed Fingerprint New Template save so empty advanced fields do not overwrite valid default schema values.
- MP-072/I18: Planner gate: current request is to apply the latest governance rules and improve Desktop UI Profiles action ergonomics. Acceptance requires removing ambiguous single-profile Edit, Start, Stop, and Diagnose toolbar actions, preserving row-bound single-profile actions and selected-profile batch actions, making Profile and asset drawer Close controls visually and semantically identical, and validating with source-only, DOM-only click-level, real product-path Desktop UI, startup, visual, and full repository test evidence.
- MP-072/I19: Interaction acceptance matrix for this iteration: expected path keeps Create plus selected-profile batch actions in the Profiles toolbar; negative/invalid path prevents single-profile actions without a clearly bound row target; boundary cases cover running and stopped row runtime states; unavailable dependencies are not introduced; state transitions cover row selection and batch selection independently; cancellation/rollback covers Close on Profile and asset drawers; error reporting remains existing action status behavior; observability is via source assertions and click-level smoke results; real product-path effects are covered by formal Desktop UI smoke for Profile edit/create/start/stop and resource navigation.
- MP-072/I20: Implementer gate: removed ambiguous single-profile Edit, Start, Stop, and Diagnose from the Profiles toolbar model and source Desktop UI projection while keeping row-bound Profile Edit, Diagnose, and state-driven Start/Stop actions. Kept selected-profile batch Start, Stop, and Diagnose in the toolbar.
- MP-072/I21: Implementer gate: changed Profile and asset drawer close controls to one shared localized text Close button component and updated CSS, source assertions, and Electron interaction smoke expectations to protect the visible label strategy.
- MP-072/I22: Validator gate: source-only validation, DOM-only click-level Electron validation, real product-path Desktop UI validation, real product-path startup validation, DOM-only visual smoke, and fixture-backed full repository validation all passed for this iteration.
- MP-072/I23: Reviewer gate: reviewed the diff scope as Desktop UI, tests, smoke script, and MP-072 task ledger only. Confirmed no Profile Core, Fingerprint Core, Browser Bridge, Browser Carriers, Runtime Adapter, Persistence Infrastructure, fingerprint implementation scheme, or Browser Bridge design change was introduced. Confirmed validation covers the changed user-observable controls and does not use mock-only evidence to claim real product-path behavior.
- MP-072/I24: Closer gate: this iteration satisfies MP-072/A17 and MP-072/A18, but MP-072 remains In Progress because MP-072/V12 and the broader workflow parity risks remain open.
- MP-072/I25: Planner gate: current request is to audit the latest behavior-rule changes and fix Browser Storage Cookie manager controls that appear unresponsive. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI behavior, governance audit record, and validation tests change. Affected modules are Desktop UI, Browser Storage as the displayed product resource, Automation API as the bounded route surface, and Governance for audit evidence. Product path: Desktop UI artifact and formal Desktop UI entry; live Browser Storage runtime import/export/clear remains unavailable until Runtime Adapter storage port exists. Planned validation types: source-only governance/UI tests, DOM-only click-level Electron interaction smoke, real product-path Desktop UI smoke for unchanged profile/fingerprint paths, startup smoke, visual smoke, and full repository validation.
- MP-072/I26: Interaction acceptance matrix for Cookie manager local controls: expected path covers profile-bound local snapshot selection, rename, new snapshot, delete snapshot, add/remove cookie rows, save, revert, raw buffer save, and search; negative/invalid path covers invalid raw JSON leaving rows unchanged and showing failure; boundary cases cover empty snapshots, deleting the active snapshot, switching profiles, and hidden rows while searching; unavailable dependencies cover live Import, Export, and Clear disabled with a visible reason; persistence/state transition covers in-session local snapshot state and dirty/revert semantics; cancellation/rollback is Revert; error reporting is action status; observability is visible row counts, selected snapshot names, disabled live controls, and smoke assertions; real product-path effects are explicitly unverified for live browser storage runtime operations.
- MP-072/I27: Governance review gate: inspected the uncommitted behavior-rule changes and found the direction consistent with the authority order. Task classification moved to behavior docs instead of the backlog, role gates now describe primary work before evidence recording, entry-point docs now summarize detailed Desktop UI rules instead of duplicating all acceptance detail, and `MaskPilot Chromium` is clarified as a product runtime target without bypassing official module ownership.
- MP-072/I28: Implementer gate: added stateful local Cookie manager snapshot support in the Desktop UI artifact with per-profile snapshot stores, active snapshot selection, rename, new, delete, save, revert, row remove, raw buffer dirty detection, search filtering, visible saved/unsaved state, and localized status text. Live Browser Storage Import, Export, and Clear remain disabled because their running-profile runtime storage path is still unavailable.
- MP-072/I29: Implementer gate: expanded Desktop UI source tests and Electron interaction smoke so Cookie manager acceptance covers local snapshot controls and disabled live actions rather than only superficial row-count changes.
- MP-072/I30: Validator gate: source-only UI tests, source-only governance tests, DOM-only/click-level Electron interaction smoke, real product-path Desktop UI smoke, real product-path startup smoke, DOM-only visual smoke, and full repository validation all passed for this iteration.
- MP-072/I31: Reviewer gate: reviewed diff scope as Desktop UI artifact, localized UI strings, interaction smoke, source tests, governance docs, governance tests, and task ledger. Confirmed Browser Storage Core, Runtime Adapter storage runtime implementation, Browser Bridge, Browser Carriers, fingerprint schemes, and persistence semantics were not changed. Confirmed validation now covers the reported Cookie manager controls and does not claim live browser cookie import/export/clear behavior.
- MP-072/I32: Closer gate: this iteration satisfies MP-072/A19 for local Cookie manager controls and keeps live Browser Storage runtime operations explicitly unavailable. MP-072 remains In Progress because full Desktop UI functional parity and real live storage runtime operations are still not complete.
- MP-072/I33: Planner gate: current request is to try a revised Desktop UI layout for the global topbar/status information hierarchy and answer whether Launch Logs and Audit should be basically identical. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI workflow, information architecture, local projection semantics, tests, and task evidence change. Affected modules are Desktop UI, Automation API projection, Diagnostics Center as the evidence category owner, and Governance for the task ledger. Product path: Desktop UI artifact, Local API projection, formal Desktop UI entry. Planned validation types: source-only UI tests, source-only governance tests, DOM-only click-level Electron interaction smoke, real product-path Desktop UI smoke for unchanged profile/fingerprint paths, real product-path startup smoke, DOM-only visual smoke, and full repository validation.
- MP-072/I34: Interaction acceptance matrix for this iteration: expected path shows a quieter topbar with connection summary only, active-view Refresh in the view header, Language in Settings, bottom status feedback with specific action text, Launch Logs as runtime evidence, and Audit as controlled-action evidence; negative/invalid path covers unavailable live storage actions still staying disabled and failed actions showing failure in the status strip; boundary cases cover switching views, active selection, no selection, empty/offline projection fallback, and locale switching from Settings; state transitions cover refresh, action completion, failed raw-cookie save, and navigation between Logs and Audit; cancellation/rollback is unchanged drawer Close/Revert behavior; error reporting uses inline view banners plus the status strip; observability is source assertions, click-level smoke, local projection shape, screenshots, and real product-path smoke for unaffected runtime flows.
- MP-072/I35: Implementer gate: revised the Desktop UI topbar/status layout so the topbar shows current view and API connection summary, active-view Refresh lives in each view header, Language lives in Settings, and action feedback appears in a persistent status strip with action-specific success text.
- MP-072/I36: Implementer gate: split Launch Logs and Audit rendering into separate surfaces and changed the Local API projection so `/v1/launch-logs` returns runtime operation evidence while `/v1/audit-events` returns controlled-action audit fields.
- MP-072/I37: Validator gate: source-only UI tests, source-only governance tests, DOM-only/click-level Electron interaction smoke, real product-path Desktop UI smoke, real product-path startup smoke, DOM-only visual smoke, and full repository validation all passed for this iteration.
- MP-072/I38: Reviewer gate: reviewed the diff scope as Desktop UI artifact, localized UI strings, Local API projection, interaction smoke, source tests, and task ledger. Confirmed no Profile Core, Fingerprint Core, Browser Bridge, Browser Carriers, Runtime Adapter, Persistence Infrastructure, fingerprint implementation scheme, or Browser Bridge design change was introduced. Confirmed Launch Logs and Audit are still projection views and are not claimed as Diagnostics Center acceptance proof.
- MP-072/I39: Closer gate: this iteration satisfies MP-072/A20 and MP-072/A21 for a testable layout revision and separated Logs/Audit surfaces. MP-072 remains In Progress because full same-state reference UI parity and live Browser Storage runtime operations are still not complete.
- MP-072/I40: Planner gate: current request is to report open TODO/task state and improve the Proxies page because its status and layout are not acceptable, including clarifying what Updated means. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI workflow, proxy status presentation, localized labels, tests, and task evidence change. Affected modules are Desktop UI, Proxy Core as the displayed resource owner, Automation API projection, and Governance for the task ledger. Product path: Desktop UI artifact and formal Desktop UI entry. Planned validation types: source-only UI tests, source-only governance tests, DOM-only click-level Electron interaction smoke, DOM-only visual smoke, real product-path Desktop UI smoke for unchanged product actions, real product-path startup smoke, and full repository validation.
- MP-072/I41: Interaction acceptance matrix for this iteration: expected path shows proxy records with type, endpoint, location, profile usage, check status, Last check, and Edit/Check actions; negative/invalid path renders Direct or missing endpoint entries as Direct or unverified rather than healthy proxy checks; boundary cases cover empty host, missing port, selected row, no selection, and rows used by multiple profiles; unavailable dependencies are not introduced; state transitions cover selecting, editing, checking, and refreshing Proxies; cancellation/rollback remains drawer Close; error reporting remains status strip plus view banners; observability is source assertions, click-level smoke, and visual smoke screenshots.
- MP-072/I42: Implementer gate: replaced the generic Proxies resource table with a proxy-specific workspace that shows proxy identity, type, endpoint, location, profile usage, Last check, Check, and Edit. Direct or unconfigured proxy rows render as Direct or unverified and do not display as healthy checked proxy routes.
- MP-072/I43: Implementer gate: renamed the Proxies time column from generic Updated semantics to Last check in the UI, added localized proxy-specific labels, preserved proxy geo fields from projections, and added Proxies visual smoke screenshot coverage.
- MP-072/I44: Validator gate: source-only UI tests, source-only governance tests, DOM-only/click-level Electron interaction smoke, DOM-only Electron visual smoke, real product-path Desktop UI smoke, real product-path startup smoke, and full repository validation all passed for this iteration.
- MP-072/I45: Reviewer gate: reviewed the diff scope as Desktop UI artifact, localized UI strings, visual and interaction smoke scripts, source tests, and task ledger only. Confirmed Proxy Core behavior, Automation API route contracts, Profile Core, Browser Bridge, Browser Carriers, Runtime Adapter, Persistence Infrastructure, fingerprint implementation scheme, and Browser Bridge design were not changed. Confirmed validation covers the user-reported Proxies display issue without claiming new proxy network-check semantics.
- MP-072/I46: Closer gate: this iteration satisfies MP-072/A22 for the Proxies UI presentation and validation scope. MP-072 remains In Progress because full same-state reference UI parity and live Browser Storage runtime operations are still not complete.
- MP-072/I47: Closeout audit gate: reviewed the MP-072 acceptance list, remaining risks, validation records, current Desktop UI screenshots, and available Proxy Core / Automation API routes. The current implementation has strong partial validation, but Done would still rely on unverified parity evidence and unsupported proxy delete or batch-check behavior.
- MP-072/I48: Planner gate: current request is to complete the decomposed MP-072 work items if feasible. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI behavior, Automation API proxy route behavior, Local API composition, validation scripts, and MP-072 task evidence. Affected modules are Desktop UI, Automation API, Proxy Core as the owning module reached through the port, Diagnostics Center for proxy check evidence category, and Governance for task evidence. Product path: formal Desktop UI entry through Local API and Automation API proxy ports. Planned validation types: source-only tests, DOM-only click-level Electron interaction smoke, real product-path Desktop UI smoke, DOM-only visual smoke, and full repository validation.
- MP-072/I49: Interaction acceptance matrix for this iteration: expected path supports Proxies Add, row Edit, row Delete, row Check, and selected-proxy Check selected through bounded routes; negative/invalid path keeps Direct or unconfigured proxy Check disabled and keeps Check selected disabled until a checkable proxy checkbox is selected; boundary cases cover row selection versus checkbox selection, stale selection across views, delete refresh, and Direct row display; unavailable dependencies remain explicit for Browser Storage live operations and Runtime Settings save; state transitions cover create, select, batch check, delete, refresh, and action feedback; error reporting remains status strip plus disabled controls; observability is source assertions, click-level smoke request capture, real Desktop UI Local API reads, screenshots, and full test results.
- MP-072/I50: Implementer gate: added Automation API and Local API support for `DELETE /v1/proxies/{proxyId}` through Proxy Core delete, added Desktop UI `proxy.delete` and `proxy.batchCheck`, made Proxies batch selection checkbox-based, disabled Check for Direct or unconfigured proxy rows, and fixed stale cross-view selection so row selection no longer enables batch actions.
- MP-072/I51: Validator gate: source-only route/UI tests, DOM-only click-level Electron interaction smoke, real product-path Desktop UI smoke, DOM-only visual smoke, and full repository validation passed for the proxy delete, batch check, Direct-row disabled state, and stale-selection fix.
- MP-072/I52: Reviewer gate: reviewed the diff scope as Automation API proxy port and route, Local API composition, Desktop UI artifact/model/locales/styles, Desktop UI model contract, smoke scripts, tests, and MP-072 task evidence. Confirmed the UI still consumes Automation API projections and does not import Proxy Core directly; Proxy Core remains the owner of delete/check semantics; Browser Storage live actions remain explicitly unavailable rather than falsely enabled.
- MP-072/I53: Closer gate: MP-072/F2 is resolved by implemented and validated Proxies delete and selected-proxy batch check. MP-072/F3 has functional evidence for Fingerprint surfaces, Browser Storage local and unavailable live operations, Diagnostics, Logs, and Settings from existing and current validation records. MP-072 remains In Progress because MP-072/F1 and MP-072/V12 still require complete same-state Desktop UI parity validation against concrete reference evidence before the parent task can close.
- MP-072/I54: Planner gate: current request is to determine whether MP-072/F1 can be completed and to fix Proxies Actions alignment, incorrect status, and Check appearing ineffective using `10.20.11.30:10809` as a real proxy endpoint. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI layout and state behavior, Local API proxy check behavior, Proxy Core public projection behavior, formal Desktop UI validation, and MP-072 evidence. Affected modules are Desktop UI, Automation API composition, Proxy Core projection, Proxy Core checker port integration, and Governance for task evidence. Product path: formal Desktop UI entry through Local API and Proxy Core check. Planned validation types: source-only tests, DOM-only click-level Electron interaction smoke, real product-path Desktop UI smoke with the provided proxy endpoint, DOM-only visual smoke with screenshot inspection, full repository validation, and source-only governance validation.
- MP-072/I55: Interaction acceptance matrix for this iteration: expected path creates or edits a proxy with a concrete endpoint, Check performs TCP connectivity through the Proxy Core checker port, last-check status and timestamp are visible after refresh, and Proxies Actions header aligns with three row buttons; negative path shows failed checks as Failed rather than Ready and keeps Direct proxy Check disabled; boundary cases cover right-side detail panel width, row actions count, stale status, selected batch checks, and unavailable Direct rows; state transitions cover check result persistence in repository last-check state and projection reload; error reporting uses failed check status and message in the detail panel; observability uses source assertions, click-level smoke, formal Desktop UI check against `10.20.11.30:10809`, visual screenshot inspection, and full tests.
- MP-072/I56: Implementer gate: added `lastCheck` to the public Proxy Core projection, injected a Local API TCP checker through the Automation API composition root, changed the default Local API proxy check kind to `tcp-connectivity`, mapped check `passed` to visible Ready and `failed` to visible Failed in Desktop UI, updated Proxies row detail to show last-check message/timestamp, and tightened Proxies grid widths so the Actions header and three row buttons remain visible beside the detail panel.
- MP-072/I57: Validator gate: source-only Desktop UI and Proxy Core tests passed, DOM-only click-level Electron interaction smoke passed with visible status and Last check updates after Check, real product-path Desktop UI smoke passed with `MASKPILOT_PROXY_SMOKE_HOST=10.20.11.30`, `MASKPILOT_PROXY_SMOKE_PORT=10809`, and `MASKPILOT_PROXY_SMOKE_REQUIRE_PASS=1`, DOM-only visual smoke regenerated Proxies screenshot with the Actions header and all three row buttons visible, full repository validation passed with 192 tests, and governance closeout tests passed with 32 tests.
- MP-072/I58: Reviewer gate: reviewed the diff as Proxy Core public projection, Automation API composition injection, Local API checker, Desktop UI rendering/style/state mapping, smoke scripts, tests, and task evidence. Confirmed Desktop UI still owns only presentation and interaction, Proxy Core still owns proxy data and check result records, Local API provides the concrete checker adapter, and no Browser Bridge, Browser Carriers, Runtime Adapter fingerprint behavior, or Persistence Infrastructure ownership changed.
- MP-072/I59: Closer gate: the Proxies feedback is resolved for alignment, status correctness, and Check visibility through real product-path validation. MP-072 remains In Progress because MP-072/F1 and MP-072/V12 still require a full parity evidence package across every accepted screen and workflow state before the parent task can honestly close.
- MP-072/I60: Planner gate: current request is to finish Proxies Check evidence for a rotating egress proxy. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI behavior, Proxy Core public projection, Local API checker behavior, smoke validation, and task evidence change. Affected modules are Desktop UI, Proxy Core, Automation API/Local API composition, and task ledger. Product path is the formal Desktop UI Proxies workflow through Local API and Proxy Core. Planned validation types are source-only tests, DOM-only/click-level Electron smoke, DOM-only visual smoke, real product-path formal Desktop UI smoke with `10.20.11.30:10809`, full repository tests, and source-only governance tests.
- MP-072/I61: Interaction acceptance matrix for this Proxies exit-IP iteration: expected path creates a checkable HTTP proxy, selects it, runs Check selected, records last-check status, displays Ready, Last check, endpoint, and observed Exit IP; negative path keeps Direct/unconfigured rows uncheckable and failed checks visible; boundary cases include rotating public exit IPs where any valid public IPv4 can pass; unavailable dependencies are SOCKS5 exit-IP checking in the Local API adapter and browser-observed MaskPilot Chromium egress; state transition persists last-check evidence into Proxy Core list/read projections; error reporting uses failed status and detail message; observability is detail-panel Exit IP, check message, smoke assertions, and curl evidence through the same proxy endpoint.
- MP-072/I62: Implementer gate: changed Local API proxy check default to exit-IP evidence over HTTP proxy absolute-form requests to `api.ipify.org`, validated returned IPs as public IPv4, and retained TCP connectivity as an explicit lower-level check kind.
- MP-072/I63: Implementer gate: exposed `lastCheck.exitIp` through Proxy Core public projections and Desktop UI normalized rows, added localized Exit IP detail display, and updated interaction and formal Desktop UI smokes to require observed public exit-IP evidence instead of TCP success text.
- MP-072/I64: Reviewer gate: reviewed the rotating-egress change as Proxy Core projection, Local API adapter, Desktop UI detail display, smoke scripts, tests, and task evidence. Confirmed the implementation does not hardcode the current egress IP list, does not claim Browser Bridge or MaskPilot Chromium carrier egress validation, and keeps Desktop UI as projection rendering only.
- MP-072/I65: Validator gate: source-only tests, DOM-only/click-level Electron smoke, real product-path formal Desktop UI smoke with `10.20.11.30:10809`, DOM-only visual smoke with manual screenshot inspection, full repository tests, direct proxy curl evidence, and source-only governance validation passed for the Proxies exit-IP iteration.
- MP-072/I66: Closer gate: the Proxies rotating-egress Check item is accepted for Local API/Proxy Core/Desktop UI evidence because the UI now records and displays any valid public exit IP instead of a fixed allowlist. MP-072 remains In Progress because MP-072/F1 and MP-072/V12 still require the full same-state parity evidence package.
- MP-072/I67: Planner gate: current request is to fix the Profile launch proxy path and audit whether fingerprint settings are ineffective. Task classification: file changes yes; semantic impact yes; track required yes; reason is Browser Bridge requirement consumption, Runtime Adapter launch behavior, Browser Carriers carrier outcome semantics, fingerprint/proxy architecture evidence, formal Desktop UI validation, and task ledger evidence. Affected modules are Runtime Adapter, Browser Carriers, Browser Bridge architecture records, Fingerprint implementation records, Desktop UI validation scripts, and Governance for task evidence. Product path is the formal Desktop UI Profile Start workflow launching Chromium through Local API, Profile Core, Browser Bridge, Browser Carriers, and Runtime Adapter. Planned validation types are source-only tests, real product-path formal Desktop UI browser launch validation, and full repository validation.
- MP-072/I68: Interaction acceptance matrix for the proxy launch fix: expected path starts `profile-1` from the formal Desktop UI, observes the launched Chromium main process command line with `--proxy-server=http://127.0.0.1:18080`, and proves browser navigation through the dead proxy fails instead of bypassing the proxy. The real-proxy path binds `profile-1` to a newly created `10.20.11.30:10809` proxy, starts it from the Profiles UI, observes the browser command line with the created proxy endpoint, and proves the browser itself observes a public exit IP. Negative path rejects command-line-only success when browser navigation contradicts the proxy expectation; boundary cases keep Local API proxy exit-IP check evidence separate from browser launch egress evidence; unavailable dependencies are authenticated proxy launch and complete fingerprint observed-value acceptance; observability uses actual Chromium process command line, profile browser CDP navigation result, Runtime Adapter source tests, and carrier status tests.
- MP-072/I69: Implementer gate: Runtime Adapter now consumes the Browser Bridge `network.proxy` requirement and emits a controlled Chromium `--proxy-server` launch argument after normalizing the Proxy Core endpoint and stripping credentials. The default Browser Carriers proxy executor now reports `applied` for the launch integration while still requiring endpoint evidence for Diagnostics Center acceptance.
- MP-072/I70: Implementer gate: expanded formal Desktop UI real-actions smoke so Profile Start validation inspects the launched browser process, extracts its remote debugging port, drives that browser through CDP, requires default dead-proxy navigation to fail with proxy evidence, and optionally validates a created real proxy by binding it to the profile and requiring browser-observed public exit-IP evidence.
- MP-072/I71: Planner gate: current request is to inspect remaining Desktop UI functional gaps and complete feasible functions without pretending unavailable runtime paths are done. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI behavior, tests, visual smoke, and MP-072 evidence. Affected modules are Desktop UI, Automation API projection consumption, Diagnostics Center as projection owner, Browser Storage as unavailable live runtime dependency, Runtime Settings as unavailable write dependency, and Governance for task evidence. Product path is the Desktop UI artifact and formal Desktop UI entry; Diagnostics Export/Compare are UI-only projection behavior, not Diagnostics Center acceptance proof. Planned validation types are source-only UI tests, DOM-only click-level Electron smoke, DOM-only visual smoke with screenshot inspection, real product-path Desktop UI smoke for unchanged Profile/Fingerprint/Proxy flows, full repository tests, and source-only governance validation.
- MP-072/I72: Interaction acceptance matrix for the feasible UI gap: expected path loads Diagnostics rows, filters by status, selects two reports, enables Compare, renders side-by-side evidence details, exports the current filtered report set as a JSON payload, and shows specific status-strip feedback. Negative path keeps Compare disabled before two report selections and keeps Browser Storage live actions plus Runtime Settings Save disabled with visible unavailable reasons. Boundary cases cover empty filtered results, mixed Ready/Partial/Unverified statuses, selected report reset on filter/view changes, and export over a filtered subset. Persistence/state transition is UI session state only; no Diagnostics Center record is mutated. Cancellation/rollback is clearing selection or changing filters. Error reporting uses existing action state. Observability uses source assertions, click-level smoke, visual screenshot, and unchanged formal Desktop UI real-actions validation.
- MP-072/I73: Implementer gate: completed Diagnostics Export and Compare in Desktop UI as UI-only behavior over loaded projection rows. The renderer now supports diagnostics status filtering, report checkbox selection, Compare enablement after two selected reports, side-by-side evidence comparison, JSON export payload generation, and localized status feedback. Runtime Settings Save and Browser Storage live Import/Export/Clear remain disabled because their real product paths are not available in the current Local API/runtime integration.

Risks:

- MP-072/R1: Full cookie row editing and Runtime Settings save workflows still require dedicated real product-path work before they can be claimed complete.
- MP-072/R2: Fingerprint template management, Profile wizard fingerprint sections, and Browser Storage cookie snapshot workflows must be restored or explicitly marked unverified before MP-072 can close.
- MP-072/R3: Runtime Settings save remains planned because the current Local API exposes list/read projection but not a validated runtime settings write path.
- MP-072/R4: The current visual smoke confirms the rebuilt key screens render without obvious blank, overlapped, or unusable states, but complete same-state reference UI parity still needs a full screen-by-screen comparison before MP-072 can close.
- MP-072/R5: Profile create field-level validation now covers the reported empty-submit, Account step navigation, required-field feedback, user-typed Profile Name input, step-change persistence, and formal Desktop UI create persistence paths, but MP-072 still cannot close until the broader reference UI parity matrix is completed.
- MP-072/R6: Browser Storage live Import, Export, and Clear remain incomplete product capabilities until Browser Storage is wired to a running Runtime Adapter storage port. The current UI no longer presents those actions as available.
- MP-072/R7: Fingerprint New Template is now validated through formal Desktop UI and Local API persistence, but full fingerprint surface-by-surface editor parity still needs broader same-state reference validation before MP-072 can close.
- MP-072/R8: Launch Logs and Audit are now visually and semantically separated in the Desktop UI and Local API projection, but durable Diagnostics Center/Persistence Infrastructure audit storage remains outside this UI layout iteration.
- MP-072/R9: Proxies now have a concrete Local API HTTP proxy exit-IP checker, public last-check projection, visible passed/failed status, observed Exit IP display, and aligned row actions. The checker proves Local API egress through the configured HTTP proxy endpoint; browser launch proxy enforcement is validated separately through formal Desktop UI Profile Start and browser CDP navigation evidence.
- MP-072/R10: MP-072 remains open because closing it now would conflict with the Done gate: `MP-072/V12` is still unverified and full same-state parity has not been validated against a concrete reference capture. Proxies delete and selected-proxy batch check are now implemented and validated through bounded routes.
- MP-072/R11: Runtime Adapter proxy launch currently supports unauthenticated `http`, `https`, and `socks5` endpoint strings from the Browser Bridge requirement. Proxy Core redacted bridge input does not expose proxy passwords to Runtime Adapter, so authenticated proxy browser launch remains unverified until a credential-safe Browser Bridge / Runtime Adapter contract is designed and validated.
- MP-072/R12: Fingerprint settings are passed into Runtime Adapter and Browser Carriers as plan/config data, but many browser-observable fingerprint surfaces remain partial or diagnostic-only in the implementation matrix. They must not be claimed effective without Diagnostics Center observed browser evidence.
- MP-072/R13: Diagnostics Export and Compare are now complete only as Desktop UI projection operations. They export and compare loaded diagnostic rows; they do not create a durable Diagnostics Center export artifact or mark fingerprint acceptance as passed.
- MP-072/R14: Runtime Settings Save and Browser Storage live Import/Export/Clear are intentionally still unavailable. Completing them requires bounded Runtime Settings write support and a running Browser Storage runtime port, respectively.

Validation:

- MP-072/V1: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs`.
- MP-072/V2: Passed. Source-only and fixture-backed validation: `npm test`.
- MP-072/V3: Passed. DOM-only/click-level Electron harness validation: `npm run desktop:interaction-smoke`.
- MP-072/V4: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke`.
- MP-072/V5: Passed. Real product-path Desktop startup validation: `npm run desktop:smoke`.
- MP-072/V6: Passed. Manual visual inspection from `runtime/desktop-ui-visual-check/desktop-ui.png`, generated with headless Chrome from the Desktop UI artifact harness at 1440x960.
- MP-072/V7: Passed. Source-only and fixture-backed validation: `npm test` completed with 173 passing tests.
- MP-072/V8: Passed. DOM-only/click-level Electron harness validation: `npm run desktop:interaction-smoke`.
- MP-072/V9: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke`.
- MP-072/V10: Passed. Real product-path Desktop startup validation: `npm run desktop:smoke`.
- MP-072/V11: Passed. DOM-only Electron visual smoke and manual screenshot inspection: `npm run desktop:visual-smoke` generated `profiles.png`, `profile-create.png`, `browser-storage.png`, and `fingerprint-editor.png` under `runtime/desktop-ui-visual-smoke/screenshots`.
- MP-072/V12: Unverified. Full same-state reference UI parity comparison across every view, workflow state, drawer, modal, disabled state, and narrow viewport has not been completed.
- MP-072/V13: Passed. DOM-only/click-level Electron harness validation: `npm run desktop:interaction-smoke` validates the Profile create matrix for empty Account submit blocking, visible Profile Name error, invalid-field routing, user-typed Profile Name input, step advancement, value persistence across step changes, and bounded Profile create POST.
- MP-072/V14: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` validates formal Desktop UI Profile create empty-submit feedback, mouse-click plus browser keyboard input, input focus and persistence across active polling, and successful Profile create persistence through Local API.
- MP-072/V15: Passed. Source-only and fixture-backed validation: `npm test` completed with 179 passing tests.
- MP-072/V16: Passed. Real product-path Desktop startup validation: `npm run desktop:smoke`.
- MP-072/V17: Passed. DOM-only Electron visual validation: `npm run desktop:visual-smoke` generated current Desktop UI screenshots under `runtime/desktop-ui-visual-smoke/screenshots`.
- MP-072/V18: Passed. DOM-only/click-level Electron harness validation: `npm run desktop:interaction-smoke` validates Fingerprint per-card edit/duplicate visibility, Fingerprint New Template save and visible refresh, Browser Storage local Add/Save/Delete Snapshot actions, Browser Storage live action disabled states, unavailable reason text, and drawer close control consistency.
- MP-072/V19: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` validates Fingerprint New Template from the formal Desktop UI through browser keyboard input and Local API persistence, in addition to Profile edit/create/start/stop and resource navigation.
- MP-072/V20: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs` validates Profiles toolbar action separation, row-bound Profile actions, and shared text Close drawer controls.
- MP-072/V21: Passed. Source-only validation: `node --test tests\desktop-product-launch-path.test.mjs` validates that the interaction smoke protects row-bound Profile actions, explicit batch selection, and the absence of ambiguous single-profile toolbar actions.
- MP-072/V22: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs`.
- MP-072/V23: Passed. DOM-only/click-level Electron harness validation: `npm run desktop:interaction-smoke` validates row-level Start/Stop/Diagnose/Edit clicks, batch selection enablement, absence of single-profile toolbar actions before and after row selection changes, and consistent text Close controls across Profile and asset drawers.
- MP-072/V24: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` preserves formal Desktop UI Profile edit, create, Start, Stop, browser-close reconciliation, Fingerprint create, and Local API persistence.
- MP-072/V25: Passed. Real product-path Desktop startup validation: `npm run desktop:smoke`.
- MP-072/V26: Passed. DOM-only Electron visual validation: `npm run desktop:visual-smoke` generated current Desktop UI screenshots under `runtime/desktop-ui-visual-smoke/screenshots`.
- MP-072/V27: Passed. Source-only and fixture-backed full repository validation: `npm test` completed with 186 passing tests.
- MP-072/V28: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs` validates stateful local Cookie manager snapshot controls and stale raw-buffer protection.
- MP-072/V29: Passed. DOM-only/click-level Electron validation: `npm run desktop:interaction-smoke` validates Cookie manager Add, Save, Rename, Revert, New Snapshot, Delete Snapshot, raw buffer save, row remove, Search, disabled live Import/Export/Clear, and no Browser Storage live requests.
- MP-072/V30: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs`; 32 tests passed.
- MP-072/V31: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` preserves formal Desktop UI Profile edit, create, Start, Stop, browser-close reconciliation, Fingerprint create, and Local API persistence.
- MP-072/V32: Passed. Real product-path Desktop startup validation: `npm run desktop:smoke`.
- MP-072/V33: Passed. DOM-only Electron visual validation: `npm run desktop:visual-smoke` generated current Desktop UI screenshots under `runtime/desktop-ui-visual-smoke/screenshots`.
- MP-072/V34: Passed. Source-only and fixture-backed full repository validation: `npm test` completed with 190 passing tests.
- MP-072/V35: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs` validates scoped topbar utilities, Settings language placement, view-level Refresh, persistent status strip, separated Launch Logs and Audit renderers, and distinct sample-row semantics.
- MP-072/V36: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs`; 32 tests passed.
- MP-072/V37: Passed. DOM-only/click-level Electron validation: `npm run desktop:interaction-smoke` validates topbar utility scoping, active-view Refresh, Settings Language, action-specific status strip feedback, separated Launch Logs/Audit pages, Cookie manager controls, and existing Profile/Fingerprint/Proxy interactions.
- MP-072/V38: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` preserves formal Desktop UI Profile edit, create, Start, Stop, browser-close reconciliation, Fingerprint create, and Local API persistence.
- MP-072/V39: Passed. Real product-path Desktop startup validation: `npm run desktop:smoke`.
- MP-072/V40: Passed. DOM-only Electron visual validation: `npm run desktop:visual-smoke` generated current Desktop UI screenshots under `runtime/desktop-ui-visual-smoke/screenshots`; manual inspection of `profiles.png` confirmed the simplified topbar and bottom status strip render without obvious overlap, blank content, or clipped primary controls.
- MP-072/V41: Passed. Source-only and fixture-backed full repository validation: `npm test` completed with 191 passing tests.
- MP-072/V42: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs` validates the proxy-specific renderer, Direct status handling, Last check semantics, profile usage, and dedicated proxy row layout.
- MP-072/V43: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs`; 32 tests passed.
- MP-072/V44: Passed. DOM-only/click-level Electron validation: `npm run desktop:interaction-smoke` validates Proxies endpoint, usage, Last check columns, Direct not rendering as healthy Ready, and existing proxy Create/Edit/Check click paths.
- MP-072/V45: Passed. DOM-only Electron visual validation: `npm run desktop:visual-smoke` generated `proxies.png` along with existing Desktop UI screenshots under `runtime/desktop-ui-visual-smoke/screenshots`; manual inspection confirmed Proxies renders proxy-specific columns, Direct as Direct, and Last check as Not checked for Direct rows without obvious overlap.
- MP-072/V46: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` preserves formal Desktop UI Profile edit, create, Start, Stop, browser-close reconciliation, Fingerprint create, and Local API persistence.
- MP-072/V47: Passed. Real product-path Desktop startup validation: `npm run desktop:smoke`.
- MP-072/V48: Passed. Source-only and fixture-backed full repository validation: `npm test` completed with 192 passing tests.
- MP-072/V49: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs tests\automation-api-expanded-routes.test.mjs tests\desktop-ui-boundary.test.mjs` validates Automation API proxy delete route exposure, Desktop UI proxy delete and selected batch-check actions, Direct-row check disablement, row-bound Delete, and scoped batch selection.
- MP-072/V50: Passed. DOM-only/click-level Electron validation: `npm run desktop:interaction-smoke` validates Proxies Add, row Check, selected-proxy Check selected, row Delete removing a proxy from the rendered list, Direct-row Check disabled, Check selected disabled before checkbox selection, and stale row selection not enabling batch actions.
- MP-072/V51: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` validates formal Desktop UI Proxy create persistence through Local API, selected-proxy Check selected through the real Local API path, row Delete through `DELETE /v1/proxies/{proxyId}`, and Local API proxy list removal after delete.
- MP-072/V52: Passed. DOM-only Electron visual validation: `npm run desktop:visual-smoke` generated current Desktop UI screenshots under `runtime/desktop-ui-visual-smoke/screenshots`; Proxies still renders without blank content or obvious overlap after adding row selection and three row actions.
- MP-072/V53: Passed. Source-only and fixture-backed full repository validation: `npm test` completed with 192 passing tests after proxy delete, selected-proxy batch check, and stale-selection fixes.
- MP-072/V54: Passed. Real product-path and DOM-only validation evidence now covers MP-072/F2 and the functional parts of MP-072/F3. MP-072/V12 remains unverified because complete same-state Desktop UI parity still needs concrete reference evidence.
- MP-072/V55: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs tests\proxy-core-management.test.mjs tests\automation-api-composition.test.mjs` validates Proxy Core last-check projection support, Desktop UI last-check status mapping, failed-state localization, and bounded composition of the checker port.
- MP-072/V56: Passed. DOM-only/click-level Electron validation: `npm run desktop:interaction-smoke` validates proxy Check visibly updates status and Last check details, Direct Check remains disabled, Check selected remains explicit, and Delete still removes rows.
- MP-072/V57: Passed. Real product-path Desktop UI validation with provided endpoint: `MASKPILOT_PROXY_SMOKE_HOST=10.20.11.30 MASKPILOT_PROXY_SMOKE_PORT=10809 MASKPILOT_PROXY_SMOKE_REQUIRE_PASS=1 npm run desktop:real-actions-smoke` validates formal Desktop UI Proxy create, endpoint entry, selected Check, visible Ready status, and successful TCP check evidence through Local API and Proxy Core.
- MP-072/V58: Passed. DOM-only Electron visual validation and manual screenshot inspection: `npm run desktop:visual-smoke` regenerated `runtime/desktop-ui-visual-smoke/screenshots/proxies.png`; Actions header and three row buttons are visible and aligned inside the Proxies table beside the right detail panel.
- MP-072/V59: Passed. Source-only and fixture-backed full repository validation: `npm test` completed with 192 passing tests after the Proxies checker, status, and alignment fixes.
- MP-072/V60: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 32 passing tests after updating MP-072 evidence.
- MP-072/V61: Passed. Source-only validation: `npm run typecheck` passed after the rotating-egress exit-IP changes.
- MP-072/V62: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs tests\proxy-core-management.test.mjs` passed with 21 tests after adding public `exitIp` projection and Desktop UI Exit IP display.
- MP-072/V63: Passed. DOM-only/click-level Electron validation: `npm run desktop:interaction-smoke` proved the Proxies check detail shows observed Exit IP evidence.
- MP-072/V64: Passed. Supporting real proxy evidence: `curl.exe -x http://10.20.11.30:10809 --max-time 20 http://api.ipify.org?format=json` returned `104.243.20.38`, confirming a valid rotating public exit IP through the provided endpoint.
- MP-072/V65: Passed. Real product-path formal Desktop UI validation with provided endpoint: `MASKPILOT_PROXY_SMOKE_HOST=10.20.11.30 MASKPILOT_PROXY_SMOKE_PORT=10809 MASKPILOT_PROXY_SMOKE_REQUIRE_PASS=1 npm run desktop:real-actions-smoke` passed by observing a valid public exit IP, not a fixed allowlist.
- MP-072/V66: Passed. DOM-only Electron visual validation and manual screenshot inspection: `npm run desktop:visual-smoke` regenerated `runtime/desktop-ui-visual-smoke/screenshots/proxies.png`; Actions remains aligned and the detail panel shows the Exit IP field.
- MP-072/V67: Passed. Source-only and fixture-backed full repository validation: `npm test` passed with 192 tests after the Proxies exit-IP changes.
- MP-072/V68: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` passed with 32 tests after updating MP-072 evidence.
- MP-072/V69: Passed. Source-only validation: `npm run typecheck` passed after Runtime Adapter proxy launch argument integration and real-actions smoke browser proxy assertions.
- MP-072/V70: Passed. Source-only validation: `node --test tests\runtime-adapter-boundary.test.mjs tests\browser-carriers-default-registry.test.mjs tests\desktop-product-launch-path.test.mjs` passed with 16 tests, covering Runtime Adapter proxy launch terms, Browser Carriers proxy outcome, and formal Desktop UI smoke coverage terms.
- MP-072/V71: Passed. Real product-path formal Desktop UI browser validation: `npm run desktop:real-actions-smoke` starts `profile-1` through the Desktop UI, observes the launched Chromium command line with `--proxy-server=http://127.0.0.1:18080`, and proves browser navigation through the dead default proxy fails instead of bypassing proxy settings.
- MP-072/V72: Passed. Real product-path formal Desktop UI browser validation with provided endpoint: `MASKPILOT_PROXY_SMOKE_HOST=10.20.11.30 MASKPILOT_PROXY_SMOKE_PORT=10809 MASKPILOT_PROXY_SMOKE_REQUIRE_PASS=1 npm run desktop:real-actions-smoke` creates and checks the proxy, binds it to `profile-1`, starts the browser from the Profiles UI, observes `--proxy-server=http://10.20.11.30:10809`, and proves the browser itself sees a public exit IP through the proxy.
- MP-072/V73: Passed. Source-only and fixture-backed full repository validation: `npm test` passed with 192 tests after the Runtime Adapter proxy launch and browser-level smoke changes.
- MP-072/V74: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` passed with 32 tests after updating MP-072 evidence.
- MP-072/V75: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with 18 tests after Diagnostics Export/Compare were enabled as UI-only projection behavior.
- MP-072/V76: Passed. DOM-only/click-level Electron validation: `npm run desktop:interaction-smoke` validates Diagnostics filter, two-report selection, Compare enablement and rendered comparison panel, Export status feedback, and continued disabled states for Runtime Settings Save and Browser Storage live actions.
- MP-072/V77: Passed. DOM-only Electron visual validation and manual screenshot inspection: `npm run desktop:visual-smoke` generated `runtime/desktop-ui-visual-smoke/screenshots/diagnostics.png`; inspection confirmed Diagnostics renders filter, report selection, Export, Compare, evidence detail, and comparison panel without blank content or obvious overlap.
- MP-072/V78: Passed. Source-only validation: `npm run typecheck`.
- MP-072/V79: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` preserves formal Desktop UI Profile edit/create/start/stop, browser close reconciliation, Fingerprint create, Proxy create/check/delete, and browser proxy launch validation after the Diagnostics UI-only change.
- MP-072/V80: Passed. Source-only and fixture-backed full repository validation: `npm test` passed with 192 tests after Diagnostics Export/Compare.

Follow-up Tasks:

- MP-072/F1: Resolve the full same-state Desktop UI parity gate by either validating every accepted parity item against concrete reference evidence or narrowing each unavailable behavior with an explicit product reason and visible UI state.
- MP-072/F2: Completed. Proxies delete and selected-proxy batch check now route through bounded Automation API / Local API paths and have click-level plus real product-path validation.
- MP-072/F3: Completed for functional evidence. Fingerprint surfaces, Browser Storage local operations and explicit live-operation unavailable state, Diagnostics, Logs, and Settings have source, click-level, visual, and formal Desktop UI evidence. This does not close MP-072/F1 full same-state parity.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/00-project-charter.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(desktop): rebuild workspace UI MP-072`
- `6dba27b` feat(desktop): expand real workflow coverage MP-072

### MP-073 Require reference UI parity governance

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Desktop UI

Source:

- Maintainer feedback showed that MP-072 was marked complete after restoring a workspace shell without proving full reference UI workflow parity.
- Browser Storage and fingerprint workflows were under-covered by the MP-072 validation standard.

Goal:

Strengthen mandatory governance so future Desktop UI restoration or matching work cannot be accepted from a representative shell, partial workflow, or screenshot similarity.

Acceptance:

- MP-073/A1: Mandatory agent and contributor rules require a reference UI parity inventory before Desktop UI restoration or matching product code changes.
- MP-073/A2: Development and acceptance rules require parity coverage for screens, navigation, workflows, forms, field groups, row actions, batch actions, empty states, disabled states, drawers, modals, storage workflows, fingerprint workflows, and critical visual structure.
- MP-073/A3: Completion cannot be claimed from a representative shell, partial workflow, or screenshot similarity.
- MP-073/A4: Omitted reference behavior must be recorded as unverified with a concrete reason.
- MP-073/A5: Automated governance tests protect the new parity rule.

Discoveries:

- MP-073/D1: Existing UI governance required user task models and click-level validation, but did not explicitly require a parity inventory when a task restores or matches a reference UI.
- MP-073/D2: The missing parity rule allowed tests to prove the current simplified UI rather than proving coverage against the intended UI workflow.

Iterations:

- MP-073/I1: Added reference UI parity inventory requirements to `AGENTS.md`, `CONTRIBUTING.md`, `docs/engineering/03-development-rules.md`, and `docs/engineering/04-testing-and-acceptance.md`.
- MP-073/I2: Added an automated governance test that requires parity inventory coverage, storage workflow coverage, fingerprint workflow coverage, rejection of representative-shell completion claims, rejection of screenshot-only similarity claims, and explicit unverified records for omitted reference behavior.
- MP-073/I3: Reopened MP-072 because maintainer feedback invalidated its completion claim.

Risks:

- MP-073/R1: The rule prevents false UI closeout, but MP-072 still needs product implementation work to restore the missing workflows.

Validation:

- MP-073/V1: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs`.
- MP-073/V2: Passed. Source-only and fixture-backed validation: `npm test`.

Follow-up Tasks:

- MP-072/F1: Complete the reference UI parity restoration for Desktop UI workflows before closing MP-072 again.

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `test(governance): require reference ui parity MP-073`

### MP-074 Require complete task handoff protocol

Status: Done

Primary Module: Governance

Affected Modules:

- Governance
- Desktop UI

Source:

- Maintainer clarified that tasks may be decomposed internally, but user-facing delivery must not expose intermediate work as the completed task.
- Maintainer clarified that final responses must state what changed, what is complete, what is incomplete, validation results, unverified items, residual risks, and key technical details.
- Existing rules covered validation and task ledger requirements, but did not explicitly forbid intermediate handoff as completion.

Goal:

Strengthen the mandatory execution protocol so complex work can be planned and committed incrementally while final user-facing handoff remains complete, structured, and acceptance-based.

Acceptance:

- MP-074/A1: Behavior policy docs define a complete handoff rule that rejects intermediate or transitional implementation as completed delivery.
- MP-074/A2: Behavior policy docs require complex task execution plans and progress to be recorded under the current `MP-000` task instead of side TODO, plan, issue, or workflow files.
- MP-074/A3: Behavior policy docs require final handoff content to include changes, completed items, incomplete items, validation results, unverified items with reasons, residual risks, and key technical details.
- MP-074/A4: Automated governance tests enforce the complete handoff rule and final handoff content requirement.
- MP-074/A5: Behavior policy docs require current-task preflight after corrections, interruptions, context transitions, or resumed work.
- MP-074/A6: Behavior policy docs require every behavior-changing engineering task to define and validate an acceptance matrix before completion, not only Desktop UI tasks.
- MP-074/A7: Behavior policy docs require Desktop UI component and affordance consistency validation for repeated semantic actions across related surfaces.
- MP-074/A8: `AGENTS.md` required reading includes project charter, architecture overview, and module boundaries before development rules, acceptance, and backlog.
- MP-074/A9: Behavior policy docs distinguish completed handoff from Progress or Blocked handoff when any acceptance item is incomplete, failed, unverified, or blocked.
- MP-074/A10: Automated governance tests enforce the fixed closeout report fields and reject completion wording when acceptance is incomplete.
- MP-074/A11: Behavior policy docs require tracked tasks to map each acceptance ID to validation evidence before marking Done.
- MP-074/A12: Behavior policy docs require contradicted validation feedback audits to record claimed validation, user-reported failure, actual reproduction path, gap classification, governance-change decision, and product-work resume condition.
- MP-074/A13: Governance docs define policy ownership so future agents know which document owns product direction, architecture flow, module boundaries, development behavior, acceptance evidence, entry protocol, and task records.
- MP-074/A14: Automated governance tests enforce policy ownership and reject repeated copies as a substitute for an owning source.
- MP-074/A15: Governance docs separate reusable execution and acceptance policy from MaskPilot-specific product, module, runtime, diagnostics, terminology, and validation replacement points.
- MP-074/A16: Automated governance tests enforce portability guidance and audience-specific entry point synchronization.
- MP-074/A17: Behavior policy docs define a role-gated task lifecycle with Planner, Implementer, Validator, Reviewer, and Closer responsibilities.
- MP-074/A18: Automated governance tests enforce role-gate records, separate gate evidence when one agent performs multiple roles, and rejection of implementation confidence as validation or closeout evidence.
- MP-074/A19: Behavior policy docs define multi-agent orchestration as optional and require single-actor sequential role gates when real multi-agent orchestration is unavailable.
- MP-074/A20: Automated governance tests reject fabricated separate-agent, reviewer, or validator claims.
- MP-074/A21: Behavior policy docs require unclear or TODO-style work to be converted into acceptance-linked execution items under the parent `MP-000` task before implementation.
- MP-074/A22: Automated governance tests reject TODO checklist completion without local sub-ID role gates, acceptance evidence, and validation type.
- MP-074/A23: Behavior policy docs define a unified task-classification standard before editing: file changes yes/no, semantic impact yes/no/unclear, track required yes/no, and reason.
- MP-074/A24: Automated governance tests enforce that untracked work is allowed only for explicitly read-only work or mechanically non-semantic edits, and that ambiguous or semantically unclear work defaults to tracked work or clarification before editing.
- MP-074/A25: Behavior policy docs clarify that Planner, Implementer, Validator, Reviewer, and Closer names describe primary work, not bookkeeping-only functions; each role performs its work and records evidence.
- MP-074/A26: Behavior policy docs clarify that the task ledger records role evidence but does not decide policy, and that Closer audits required role evidence without inventing missing Planner, Implementer, Validator, or Reviewer records.
- MP-074/A27: The backlog header no longer defines small-change or task-classification behavior policy; it points to the owning governance documents instead.
- MP-074/A28: Behavior policy docs define fixed gate order as Planner, Implementer, Validator, Reviewer, Closer.
- MP-074/A29: Behavior policy docs require closeout to return to the missing role when Closer finds missing role evidence; Closer cannot record missing Validator or Reviewer evidence during closeout without that role's primary work being performed.
- MP-074/A30: Backlog guidance clarifies that task records may describe governance changes as historical evidence but must not be cited as policy authority.
- MP-074/A31: Product priority changes must be made in `00-project-charter.md` or another authoritative governance document; `roadmap-and-backlog.md` may record decision history but must not define product priority policy.
- MP-074/A32: Entry-point docs distinguish AI and human contributor entry paths, while shared behavior policy stays synchronized through anchors and ownership rules.
- MP-074/A33: Entry-point docs keep concise Desktop UI and validation summaries, while detailed development and acceptance rules are enforced in their owning governance docs.
- MP-074/A34: Closeout report fields are mandatory for tracked work, file-changing work, and commit-ready handoff, while explicitly read-only review may use a concise findings report that states no files changed and names validation.
- MP-074/A35: Architecture docs classify `MaskPilot Chromium` as the top-level product runtime target while preserving implementation ownership across Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, Runtime Settings, and other official modules.
- MP-074/A36: Automated governance tests enforce that `MaskPilot Chromium` is not used as a catch-all ownership bucket or replacement for official module boundaries.

Discoveries:

- MP-074/D1: The repository already required validation types, backlog records, and closeout fields, but it did not make the no-intermediate-handoff rule explicit across all behavior policy docs.
- MP-074/D2: A literal side TODO or plan file requirement conflicts with existing repository policy. The repository-compatible rule is to record complex task plans under the current `MP-000` task in `roadmap-and-backlog.md`.
- MP-074/D3: Current-task preflight needs to be explicit because resumed sessions and context transitions can otherwise continue an earlier task after the maintainer has redirected the work.
- MP-074/D4: Maintainer feedback exposed that click-level validation was still too coarse for Desktop UI forms. Programmatic input assignment and request-dispatch checks can miss broken user typing, invalid-field feedback, focus routing, and value persistence across wizard rerenders.
- MP-074/D5: Maintainer feedback clarified that a single missed field case is only one example of a broader risk: UI workflow validation can miss other detailed states unless every changed workflow has an explicit interaction acceptance matrix before completion.
- MP-074/D6: Maintainer clarified that the rule must be portable to other engineering work. The generic failure mode is claiming behavior complete from a narrow smoke path without covering negative inputs, boundary cases, permissions, unavailable dependencies, state transitions, cancellation or rollback, error reporting, observability, and real product-path effects.
- MP-074/D7: Maintainer feedback exposed that "user-typed input" was still too ambiguous. Tests that directly assign DOM values or synthesize input events can miss the actual browser text input path, especially when polling, auto-refresh, async loads, or rerenders are active.
- MP-074/D8: Maintainer feedback exposed that visual consistency rules were too implicit. The same close action could render as different components across Profile and asset drawers because acceptance did not require cross-surface component and affordance consistency checks.
- MP-074/D9: Governance review found that `AGENTS.md` required reading did not list `00-project-charter.md`, `01-architecture-overview.md`, or `02-module-boundaries.md`, even though the authority order requires those documents before development and acceptance rules.
- MP-074/D10: The previous complete handoff wording could be misread as allowing completed delivery when remaining items were merely labeled unverified or blocked.
- MP-074/D11: A task can pass broad tests while still failing to prove each acceptance criterion. Done-state governance needs acceptance-to-validation traceability, not only a generic passed validation note.
- MP-074/D12: User feedback audits need a fixed record shape so agents cannot resume product implementation after a contradicted claim without classifying the validation gap and stating the resume condition.
- MP-074/D13: Repeating the same behavior rule across many documents does not reliably make future agents follow it. It increases drift risk unless each rule has a clear owning document and synchronized entry summaries.
- MP-074/D14: `00`, `01`, and `02` are also behavior policy documents: `00` owns product direction, `01` owns the product path, and `02` owns module boundaries.
- MP-074/D15: The governance model can be reused in other repositories, but only if reusable process rules are separated from MaskPilot-specific module names, runtime targets, design records, terminology limits, and validation commands.
- MP-074/D16: `AGENTS.md` and `CONTRIBUTING.md` are intentionally audience-specific entry points. Their first steps may differ while shared mandatory policy remains synchronized through anchors and ownership rules.
- MP-074/D17: Maintainer feedback clarified that a single-agent workflow can lose focus because planning, implementation, validation, review, and closeout are mentally mixed. The durable rule should split those roles as gates even when one agent performs all of them.
- MP-074/D18: Planner and Closer can be the same owner to preserve task loop closure, but closeout must depend on Validator and Reviewer evidence rather than the original plan or implementation summary.
- MP-074/D19: Maintainer feedback clarified a compatibility risk: agents that do not support real multi-agent orchestration must not fail the task or fabricate separate agents. The policy needs to make role gates mandatory while making multiple agents optional.
- MP-074/D20: Maintainer feedback clarified that decomposed TODO items should be completed by independent role-gated execution loops, but should not become separate global task IDs or side TODO files.
- MP-074/D21: Maintainer feedback clarified that multiple lightweight task paths can create interpretation drift when a user request is unclear. The durable standard should use one default rule: unclear or semantically impactful edits are tracked, and untracked work is limited to explicit read-only work or mechanical non-semantic edits.
- MP-074/D22: Maintainer feedback clarified that role names are acceptable, but the rules must distinguish each role's primary work from its evidence-recording duty. The durable standard should say Planner plans, Implementer implements, Validator validates, Reviewer reviews, and Closer reconciles prior evidence.
- MP-074/D23: Governance review found that the backlog header still contained old task-classification behavior policy. That conflicts with the rule that `roadmap-and-backlog.md` is a task ledger only.
- MP-074/D24: Governance review found that the prior "next dependent gate" wording left room for interpretation. The durable standard should state the fixed role order directly.
- MP-074/D25: Governance review found that `00-project-charter.md` allowed priority reprioritization through `roadmap-and-backlog.md`, which conflicted with the ledger-only rule.
- MP-074/D26: Governance review found that `AGENTS.md` and `CONTRIBUTING.md` still duplicated detailed Desktop UI and validation rules despite the policy ownership rule saying detailed rules belong in owning governance docs.
- MP-074/D27: Governance review found that pure read-only review tasks need a lighter report shape than tracked or file-changing completion handoffs, while still naming file-change status and validation.
- MP-074/D28: Maintainer clarified that `MaskPilot Chromium` should remain a top-level product concept because MaskPilot is a fingerprint browser, but it must not blur implementation ownership across Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, Runtime Settings, and other official modules.
- MP-074/D29: Governance review found that "Closer must not invent evidence" should explicitly cover the repair path: closeout pauses and work returns to the missing role.
- MP-074/D30: Governance review clarified that backlog task records may describe policy changes as historical evidence, but future work must cite current governance docs as policy authority.

Iterations:

- MP-074/I1: Added the complete handoff governance anchor to `AGENTS.md`, `CONTRIBUTING.md`, `docs/engineering/03-development-rules.md`, and `docs/engineering/04-testing-and-acceptance.md`.
- MP-074/I2: Added execution-plan and structured final handoff requirements to behavior policy docs.
- MP-074/I3: Added governance tests for complete handoff and structured final handoff requirements.
- MP-074/I4: Added current-task preflight requirements and governance tests for latest request, workspace status, relevant diff, and stale-context checks.
- MP-074/I5: Added realistic Desktop UI form and wizard interaction validation rules to behavior policy docs and governance tests.
- MP-074/I6: Added Desktop UI interaction acceptance matrix requirements covering happy path, empty input, invalid input, correction, cancel/close, dirty state, disabled/enabled states, step or mode changes, rerenders, loading/error/empty states, keyboard/focus behavior, and real product-path effects where available.
- MP-074/I7: Added the general `GOV-BEHAVIOR-MATRIX` rule and governance tests requiring acceptance matrices for all behavior-changing engineering tasks.
- MP-074/I8: Added explicit Desktop UI input validation rules requiring browser/user input primitives and active polling/auto-refresh/rerender coverage before input behavior can be accepted.
- MP-074/I9: Added Desktop UI component and affordance consistency requirements to behavior policy docs and governance tests.
- MP-074/I10: Added `00-project-charter.md`, `01-architecture-overview.md`, and `02-module-boundaries.md` to `AGENTS.md` required reading.
- MP-074/I11: Tightened complete handoff wording so incomplete, failed, unverified, or blocked acceptance items require a Progress or Blocked handoff and forbid complete, done, fixed, or implemented claims.
- MP-074/I12: Standardized the closeout report fields across behavior policy docs and governance tests.
- MP-074/I13: Added `GOV-DONE-GATE` to behavior policy docs and governance tests, requiring acceptance ID to validation evidence mapping before Done.
- MP-074/I14: Added fixed contradicted-feedback audit fields to behavior policy docs and governance tests.
- MP-074/I15: Added Policy Ownership sections to `AGENTS.md`, `CONTRIBUTING.md`, `docs/README.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- MP-074/I16: Tightened `GOV-DOC-CONSISTENCY` so anchors, ownership references, and entry summaries stay synchronized while detailed rules live in their owning governance document.
- MP-074/I17: Added reusable governance and acceptance guidance to `docs/README.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- MP-074/I18: Clarified that `AGENTS.md` and `CONTRIBUTING.md` are audience-specific entry points whose shared mandatory behavior policy stays synchronized through `GOV-*` anchors and policy ownership.
- MP-074/I19: Added governance tests for portability guidance and audience-specific entry point synchronization.
- MP-074/I20: Planner gate: current request is to commit the existing code and documentation baselines separately, then add an uncommitted role/team governance draft for testing before deciding whether to keep it. Affected module is Governance; real product path is not affected; validation type is source-only governance tests and fixture-backed full test suite.
- MP-074/I21: Implementer gate: added `GOV-ROLE-GATED-LIFECYCLE`, role responsibilities, single-agent separate-record requirements, and closeout dependency on Validator and Reviewer evidence across `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`.
- MP-074/I22: Implementer gate: added reusable role-gate guidance to `docs/README.md` and automated governance coverage in `tests/backlog-closeout.test.mjs`.
- MP-074/I23: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; fixture-backed full repository validation passed with `npm test`.
- MP-074/I24: Reviewer gate: reviewed the role-gate diff scope as governance-only, confirmed no product code changed, confirmed `roadmap-and-backlog.md` remains a task ledger rather than behavior policy, and confirmed completion is not claimed because the maintainer requested the team draft remain uncommitted for testing.
- MP-074/I25: Planner gate: maintainer requested compatibility improvements so non-multi-agent AI can still use the role-gate policy safely. Acceptance requires mandatory role gates, optional multi-agent orchestration, single-actor fallback, and no fabricated separate-agent claims.
- MP-074/I26: Implementer gate: updated behavior docs and reusable governance guidance to state that role gates are mandatory, multiple agents are optional, unavailable multi-agent orchestration requires sequential current-actor gates, and separate-agent claims require actual agent evidence.
- MP-074/I27: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; fixture-backed full repository validation passed with `npm test`.
- MP-074/I28: Reviewer gate: confirmed the compatibility rule does not require real multi-agent tooling, does not allow fabricated separate-agent evidence, keeps all role evidence in the same `MP-000` task, and leaves runtime multi-agent orchestration as an explicit residual risk.
- MP-074/I29: Planner gate: maintainer requested decomposed TODO items to be handled by independent team role loops. Acceptance requires TODO-style work to become acceptance-linked local execution items under the parent `MP-000`, with each item carrying its own role gates and validation evidence.
- MP-074/I30: Implementer gate: added decomposed execution item rules to `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, `04-testing-and-acceptance.md`, `docs/README.md`, and governance tests.
- MP-074/I31: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; full repository validation passed on rerun with `npm test`.
- MP-074/I32: Reviewer gate: confirmed decomposed execution items remain under the parent `MP-000`, use local sub-IDs rather than new global task IDs, require their own role gates, and cannot be completed from a TODO checklist without acceptance evidence.
- MP-074/I33: Planner gate: current request is to improve the behavior rules with a unified task-classification standard after committing the existing Desktop UI code. Affected module is Governance; product path is not affected; validation type is source-only governance tests. Acceptance requires ambiguous or semantically unclear edits to default to tracked work, untracked work to be limited to explicit read-only or mechanical non-semantic edits, and tests to enforce the rule.
- MP-074/I34: Implementer gate: added `GOV-TASK-CLASSIFICATION`, required task classification fields, the ambiguous-request tracked default, and mechanical non-semantic edit boundaries to `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, `04-testing-and-acceptance.md`, with reusable guidance in `docs/README.md`.
- MP-074/I35: Implementer gate: added governance test coverage for task classification fields, untracked-work boundaries, ambiguous-request tracked defaults, and scenario coverage for ambiguous small governance edits.
- MP-074/I36: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`.
- MP-074/I37: Reviewer gate: reviewed the classification rule scope as governance-only, confirmed no product code changed after the MP-072 code commit, confirmed untracked work is now narrowly bounded, and confirmed ambiguous user requests cannot use the lightweight path.
- MP-074/I38: Planner gate: current request is to clarify role responsibilities and ledger-writing ownership without renaming Planner, Implementer, Validator, Reviewer, or Closer. Affected module is Governance; product path is not affected; validation type is source-only governance tests. Acceptance requires role names to describe primary work, ledger entries to be evidence records, Closer to reconcile without inventing missing role evidence, and backlog to stop defining classification policy.
- MP-074/I39: Implementer gate: updated role-gated lifecycle wording in `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md` so each role performs its primary work and then records evidence in `roadmap-and-backlog.md`.
- MP-074/I40: Implementer gate: updated reusable guidance in `docs/README.md`, changed `AGENTS.md` Planner-gate preflight wording to apply when governance rules classify work as tracked, and replaced the backlog header's old small-change policy with a pointer to the owning governance documents.
- MP-074/I41: Implementer gate: added governance tests that require primary-work role wording, forbid Closer from inventing missing role evidence, and reject task-classification policy definitions in the backlog header.
- MP-074/I42: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`.
- MP-074/I43: Reviewer gate: reviewed the role-duty diff as governance-only, confirmed role names remain unchanged, confirmed each role's evidence-writing duty is secondary to its primary work, and confirmed the backlog is limited to task status and evidence rather than behavior-policy decisions.
- MP-074/I44: Planner gate: current request is to close remaining role-lifecycle loopholes by fixing gate order, missing-evidence repair flow, backlog historical-evidence boundaries, and `GOV-TASK-CLASSIFICATION` wording consistency. Affected module is Governance; product path is not affected; validation type is source-only governance tests.
- MP-074/I45: Implementer gate: updated behavior docs to replace "next dependent gate" with the fixed order Planner, Implementer, Validator, Reviewer, Closer and to require returning to the missing role when Closer finds missing evidence.
- MP-074/I46: Implementer gate: updated backlog header and README to clarify task records may describe governance changes as historical evidence but must not be cited as policy authority, and standardized the `AGENTS.md` task-classification anchor wording.
- MP-074/I47: Implementer gate: added governance tests for fixed gate order, missing-evidence repair, Closer no-invent scenario coverage, and backlog historical-evidence policy-authority boundaries.
- MP-074/I48: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`.
- MP-074/I49: Reviewer gate: reviewed the loophole-closure diff as governance-only, confirmed no product code changed, confirmed fixed gate order removes dependent-gate ambiguity, confirmed Closer cannot repair missing evidence inside closeout, and confirmed backlog records are historical evidence rather than policy authority.
- MP-074/I50: Planner gate: current request is to apply all governance-review recommendations except the `MaskPilot Chromium` module-label item. Affected module is Governance; product path is not affected; validation type is source-only governance tests. Acceptance requires fixing the charter/roadmap priority conflict, clarifying AI versus human entry points, reducing entry-doc duplication of detailed Desktop UI and validation rules, preserving detailed rules in owning docs, and allowing concise reports for explicit read-only review.
- MP-074/I51: Implementer gate: updated `00-project-charter.md` so product priority changes must occur in the charter or another authoritative governance document, while `roadmap-and-backlog.md` only records decision history and evidence.
- MP-074/I52: Implementer gate: updated `AGENTS.md`, `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md` so `GOV-DOC-CONSISTENCY` separates entry summaries from detailed development and acceptance rules.
- MP-074/I53: Implementer gate: reduced duplicated Desktop UI and validation detail in `AGENTS.md` and `CONTRIBUTING.md`, kept concise entry summaries with pointers to `03-development-rules.md` and `04-testing-and-acceptance.md`, and clarified that AI agents enter through `AGENTS.md` while human contributors enter through `CONTRIBUTING.md`.
- MP-074/I54: Implementer gate: updated closeout wording so tracked work, file-changing work, and commit-ready handoff use fixed closeout fields, while explicit read-only review may use a concise findings report that states no files changed and names validation.
- MP-074/I55: Implementer gate: updated `tests/backlog-closeout.test.mjs` so detailed Desktop UI validation checks are enforced against owning docs rather than requiring entry-point docs to duplicate every detail, and added a regression check that `00-project-charter.md` does not delegate product priority policy to the roadmap.
- MP-074/I56: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 31 tests passed.
- MP-074/I57: Reviewer gate: reviewed the diff as governance-only, confirmed the `MaskPilot Chromium` architecture-label item was intentionally not changed, confirmed no product code changed, confirmed `roadmap-and-backlog.md` remains evidence-only, and confirmed detailed Desktop UI acceptance rules remain present in `03-development-rules.md` and `04-testing-and-acceptance.md`.
- MP-074/I58: Closer gate: compared the current Planner intent against Validator and Reviewer evidence, confirmed the requested recommendations except the `MaskPilot Chromium` item were applied, confirmed source-only governance validation passed, and kept MP-074 In Progress because it is an ongoing governance hardening task rather than a closed standalone release task.
- MP-074/I59: Planner gate: current request is to optimize the `MaskPilot Chromium` architecture wording so it remains a top-level product runtime target without becoming a catch-all official module. Affected module is Governance; product path is not affected; validation type is source-only governance tests.
- MP-074/I60: Implementer gate: updated `00-project-charter.md` to define `MaskPilot Chromium` as the top-level product runtime target and to state that its implementation ownership remains split across Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, Runtime Settings, and related official modules unless the charter later creates a separate module.
- MP-074/I61: Implementer gate: updated `01-architecture-overview.md` to label the tree entry as `MaskPilot Chromium Product Runtime Target` and to clarify that it does not replace Browser Bridge, Browser Carriers, Runtime Adapter, or Diagnostics Center ownership.
- MP-074/I62: Implementer gate: added governance test coverage in `tests/backlog-closeout.test.mjs` to enforce the runtime-target classification and catch-all ownership rejection.
- MP-074/I63: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 32 tests passed.
- MP-074/I64: Reviewer gate: reviewed the `MaskPilot Chromium` wording as governance-only, confirmed it preserves the product-top-level browser concept, confirmed it does not create a new source directory or new official module, and confirmed existing official module ownership remains intact.
- MP-074/I65: Closer gate: compared Planner intent against Validator and Reviewer evidence, confirmed the wording now matches the maintainer's product model, and kept MP-074 In Progress as an ongoing governance hardening task.
- MP-074/I66: Final closeout gate: reviewed all MP-074 acceptance items A1-A36 against validation V1-V30 and the current governance tests. The remaining risks are residual governance limitations, not incomplete acceptance criteria, so MP-074 is closed as Done.

Risks:

- MP-074/R1: The rule prevents false completion claims, but the active Desktop UI implementation remains incomplete until MP-072 validation passes.
- MP-074/R2: Portability guidance is source-only governance. It does not package a reusable template or generator, and each target repository still needs its own product charter, module map, and validation commands.
- MP-074/R3: Role gates are governance constraints, not real separate agents. A single agent can still perform every role, so enforcement depends on recorded gate evidence and tests catching missing policy, not on actual multi-agent execution.
- MP-074/R4: The policy prevents fake team claims in documentation and tests, but it does not add runtime multi-agent orchestration or automatic role assignment.
- MP-074/R5: Local execution item gates add process rigor but can increase ledger verbosity; agents must keep sub-ID records concise and acceptance-linked.
- MP-074/R6: Task classification still depends on the actor honestly assessing semantic impact, but the new rule makes unclear cases tracked by default and gives audits a concrete classification record to inspect.
- MP-074/R7: Role evidence is still written by the actor performing the role, so enforcement depends on review and tests catching missing or fabricated evidence.
- MP-074/R8: The fixed role sequence increases process rigidity, but it reduces ambiguity for audits and for agents without real multi-agent orchestration.
- MP-074/R9: Entry-point docs now rely more on required reading of `03-development-rules.md` and `04-testing-and-acceptance.md`; this reduces drift but makes skipping required reading more harmful.
- MP-074/R10: Read-only review reports are lighter than tracked-task handoffs; audits must still check that the task was explicitly read-only and that the response named file-change status and validation.
- MP-074/R11: `MaskPilot Chromium` is now explicitly a top-level product runtime target, so future agents must still classify implementation work under the owning official modules instead of treating the runtime target as a broad module boundary.

Validation:

- MP-074/V1: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs`.
- MP-074/V2: Passed. Source-only and fixture-backed validation: `npm test` completed with 173 passing tests.
- MP-074/V3: Passed. Real product-path Desktop UI validation remained healthy after the governance and UI/API changes: `npm run desktop:real-actions-smoke`.
- MP-074/V4: Passed. Real product-path Desktop startup validation remained healthy after the governance and UI/API changes: `npm run desktop:smoke`.
- MP-074/V5: Passed. DOM-only Electron visual validation remained runnable after the governance and UI/API changes: `npm run desktop:visual-smoke`.
- MP-074/V6: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` now includes the general `GOV-BEHAVIOR-MATRIX` rule, browser-level Desktop input validation during refresh, and 21 passing governance tests.
- MP-074/V7: Passed. Source-only and fixture-backed validation: `npm test` completed with 177 passing tests after adding the general behavior matrix rule and browser-level Desktop input validation rule.
- MP-074/V8: Passed. Real product-path Desktop UI validation: `npm run desktop:real-actions-smoke` validates Profile create empty-submit feedback, browser keyboard input, focus and persistence across active polling, and Local API persistence.
- MP-074/V9: Passed. DOM-only support validation: `npm run desktop:interaction-smoke` validates the Profile create interaction matrix in the Electron harness.
- MP-074/V10: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` now includes Desktop component consistency validation and 22 passing governance tests.
- MP-074/V11: Passed. Source-only and fixture-backed validation: `npm test` completed with 179 passing tests after adding component consistency rules and UI workflow coverage.
- MP-074/V12: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` now enforces `AGENTS.md` mandatory architecture required reading, Progress or Blocked handoff labels for incomplete acceptance, fixed closeout report fields, and rejection of complete/done/fixed/implemented wording when acceptance is incomplete; 23 governance tests passed.
- MP-074/V13: Passed. Source-only and fixture-backed validation: `npm test` completed with 180 passing tests after tightening handoff semantics and required-reading governance.
- MP-074/V14: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` now enforces `GOV-DONE-GATE`, acceptance ID to validation evidence mapping, In Progress/Blocked/Deferred handling for incomplete acceptance, and fixed contradicted-feedback audit records; 25 governance tests passed.
- MP-074/V15: Passed. Source-only and fixture-backed validation: `npm test` completed with 182 passing tests after adding Done gate and feedback-audit governance.
- MP-074/V16: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` now enforces policy ownership across entry docs, `docs/README.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md`; 26 governance tests passed.
- MP-074/V17: Passed. Source-only and fixture-backed validation: `npm test` completed with 183 passing tests after adding policy ownership governance.
- MP-074/V18: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` now enforces reusable governance guidance, project-specific replacement points, and audience-specific entry point synchronization; 28 governance tests passed.
- MP-074/V19: Passed. Source-only and fixture-backed validation: `npm test` completed with 185 passing tests after adding portability guidance and audience-specific entry point synchronization.
- MP-074/V20: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` now enforces `GOV-ROLE-GATED-LIFECYCLE`, five role gates, separate gate records, and rejection of implementation confidence as validation or closeout evidence; 29 governance tests passed.
- MP-074/V21: Passed. Source-only and fixture-backed validation: `npm test` completed with 186 passing tests after adding role-gated lifecycle governance.
- MP-074/V22: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` enforces optional multi-agent orchestration, single-actor sequential fallback, and fabricated-agent rejection; 29 governance tests passed.
- MP-074/V23: Passed. Source-only and fixture-backed validation: `npm test` completed with 186 passing tests after adding multi-agent compatibility governance.
- MP-074/V24: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` enforces decomposed TODO-style work as acceptance-linked execution items with local sub-IDs, role gates, and validation evidence; 29 governance tests passed.
- MP-074/V25: Passed after rerun. Source-only and fixture-backed validation: first `npm test` run had one transient Desktop UI assertion failure where actual and expected arrays had identical values; `node --test tests\desktop-ui-artifact.test.mjs` then passed with 15 tests, and rerun `npm test` passed with 186 tests.
- MP-074/V26: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` enforces `GOV-TASK-CLASSIFICATION`, task classification fields, untracked-work boundaries, ambiguous-request tracked defaults, and scenario coverage for ambiguous small governance edits.
- MP-074/V27: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` enforces role primary-work wording, ledger evidence ownership, Closer no-invention rules, and backlog header rejection of task-classification policy definitions.
- MP-074/V28: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` enforces fixed role order, missing-evidence repair by returning to the missing role, Closer no-invent scenario coverage, and backlog historical-evidence guidance.
- MP-074/V29: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` enforces charter-owned product priority policy, entry-summary versus owning-doc detail boundaries, and updated document-consistency semantics; 31 tests passed.
- MP-074/V30: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` enforces `MaskPilot Chromium` as top-level product runtime target without bypassing official module ownership; 32 tests passed.
- MP-074/V31: Passed. Source-only governance closeout validation: `node --test tests\backlog-closeout.test.mjs` confirms MP-074 can be marked Done without violating backlog structure, Done gates, or governance policy checks.

Follow-up Tasks:

- MP-072/F1: Complete the Desktop UI functional parity implementation before claiming UI delivery.

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/README.md`
- `docs/engineering/00-project-charter.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `docs(governance): tighten completion protocol MP-074`

### MP-075 Separate commit progress from task closeout

Status: Done

Primary Module: Governance

Affected Modules:

- Governance

Source:

- Maintainer accepted the recommendation to separate code commits from task closeout and to strengthen machine checks, then asked to implement the adjustment and simulate whether the rules are unsuitable before keeping them.

Goal:

Strengthen governance so implementation commits, validation commits, governance commits, ledger-only commits, and closeout are distinguishable, while tracked-task Done status remains acceptance-evidence based and machine-checkable.

Acceptance:

- MP-075/A1: Behavior policy docs define commit record types and explicitly state that an implementation commit is not the same as task Done or completed user-facing handoff.
- MP-075/A2: Behavior policy docs define a structured acceptance record shape that separates acceptance IDs, validation matrix, validation evidence, unverified items, role gates, related commits, residual risks, and module-specific validation requirements.
- MP-075/A3: Behavior policy docs define scope-change handling so work is recorded as continuing, expanding, switching, creating a new tracked task, or blocked before implementation proceeds.
- MP-075/A4: Automated governance tests enforce commit/closeout separation, structured acceptance records, module-specific validation templates, scope-change scenarios, and malformed Done-task fixtures.
- MP-075/A5: Simulation coverage verifies that incremental implementation commits are allowed, but completion, Done, or closeout claims are blocked without acceptance evidence and role-gate records.

Validation Matrix:

- MP-075/A1: expected path: current governance documents and acceptance parser for commit type anchors and progress versus closeout separation; negative and invalid inputs: malformed or misclassified governance records must fail while valid records remain admissible; boundary cases: document ownership references versus actual runtime assertions; unavailable dependencies: source and Git artifacts are locally available; state transitions: progress records cannot become Done without current gates; rollback or cancellation: validation does not mutate product state; error reporting: assertion output identifies the rejected acceptance field; observability: source-only and fixture-only command output with mapped task evidence; real product-path effects: no native product behavior is changed or accepted by these governance checks; module-specific requirements: Governance authority order and validation type alignment with the testing owner.
- MP-075/A2: expected path: current governance documents and acceptance parser for structured acceptance and owner field shape; negative and invalid inputs: malformed or misclassified governance records must fail while valid records remain admissible; boundary cases: document ownership references versus actual runtime assertions; unavailable dependencies: source and Git artifacts are locally available; state transitions: progress records cannot become Done without current gates; rollback or cancellation: validation does not mutate product state; error reporting: assertion output identifies the rejected acceptance field; observability: source-only and fixture-only command output with mapped task evidence; real product-path effects: no native product behavior is changed or accepted by these governance checks; module-specific requirements: Governance authority order and validation type alignment with the testing owner.
- MP-075/A3: expected path: current governance documents and acceptance parser for scope-change classification choices; negative and invalid inputs: malformed or misclassified governance records must fail while valid records remain admissible; boundary cases: document ownership references versus actual runtime assertions; unavailable dependencies: source and Git artifacts are locally available; state transitions: progress records cannot become Done without current gates; rollback or cancellation: validation does not mutate product state; error reporting: assertion output identifies the rejected acceptance field; observability: source-only and fixture-only command output with mapped task evidence; real product-path effects: no native product behavior is changed or accepted by these governance checks; module-specific requirements: Governance authority order and validation type alignment with the testing owner.
- MP-075/A4: expected path: current governance documents and acceptance parser for valid and malformed governance record enforcement including document-only module references; negative and invalid inputs: malformed or misclassified governance records must fail while valid records remain admissible; boundary cases: document ownership references versus actual runtime assertions; unavailable dependencies: source and Git artifacts are locally available; state transitions: progress records cannot become Done without current gates; rollback or cancellation: validation does not mutate product state; error reporting: assertion output identifies the rejected acceptance field; observability: source-only and fixture-only command output with mapped task evidence; real product-path effects: no native product behavior is changed or accepted by these governance checks; module-specific requirements: Governance authority order and validation type alignment with the testing owner.
- MP-075/A5: expected path: current governance documents and acceptance parser for incremental-commit simulation and rejection of unsupported completion; negative and invalid inputs: malformed or misclassified governance records must fail while valid records remain admissible; boundary cases: document ownership references versus actual runtime assertions; unavailable dependencies: source and Git artifacts are locally available; state transitions: progress records cannot become Done without current gates; rollback or cancellation: validation does not mutate product state; error reporting: assertion output identifies the rejected acceptance field; observability: source-only and fixture-only command output with mapped task evidence; real product-path effects: no native product behavior is changed or accepted by these governance checks; module-specific requirements: Governance authority order and validation type alignment with the testing owner.

Discoveries:

- MP-075/D1: Planner gate: current request is governance-only. File changes: yes. Semantic impact: yes. Track required: yes, because the change alters contributor and agent obligations, acceptance records, and enforcement tests. Product path is not affected. Planned validation type is source-only governance tests plus simulated policy scenarios.
- MP-075/D2: The previous governance rules already protected many completion claims, but commit records and task Done state were still easy to conflate when maintainers ask for partial or separated commits.
- MP-075/D3: Scope-change classification: continue and expand current MP-075. The maintainer asked to keep the work uncommitted, fix the identified governance defects, and run multiple independent agent checks before evaluating whether to commit.
- MP-075/D4: Independent read-only review found that `AGENTS.md` treated any commit like completion/Done closeout, while the new policy allows progress commits on In Progress tasks. The same review found that tests checked policy wording but did not include malformed Done-task fixtures.
- MP-075/D5: Independent read-only policy review found the first progress-commit gate still allowed `closeout`, did not cover all non-closeout commit types, and left MP-075 acceptance records narrower than the structured acceptance and scope-change rules.
- MP-075/D6: Independent read-only test review found fixture false positives for cross-line validation matching, free-form mapped notes, placeholder role gates, untyped commit bullets, and hollow validation matrix rows.
- MP-075/D7: Second-round independent test review found remaining fixture false positives for hollow-but-labeled validation matrix fields, mapped `done` or `implemented` validation notes, contradictory repeated acceptance evidence, generic commit placeholders across all commit types, and untyped related-commit continuation lines.
- MP-075/D8: Third-round independent test review found remaining fixture false positives for validation matrix fields that echoed labels or generic placeholders such as `covered`, and for generic related commit records such as `governance changes (type: governance)`.
- MP-075/D9: Fourth-round independent test review found remaining fixture false positives for punctuated matrix placeholders such as `covered.`, hyphenated or generic validation notes such as `all-good` and `test passed`, and recommended clearer human contributor progress-commit guidance.
- MP-075/D10: Fifth-round independent test review found remaining fixture false positives for validation evidence continuation lines and Done-task unverified-item placeholders such as `pending`.
- MP-075/D11: Sixth-round independent test review found remaining fixture false positives for bare unverified reason keywords, validation evidence that claimed pass while saying validation was not run, weak matrix placeholders such as `covered by source-only test`, generic backticked commit subjects, and duplicate section headings.
- MP-075/D12: Seventh-round independent test review found remaining fixture false positives for validation evidence that claimed pass while saying validation was not performed, had no supporting evidence, or was omitted; matrix placeholders such as `same as above`, `see validation`, `not required`, and `n/a for fixture`; unverified reasons such as `because follow-up later` and `missing dependency`; and related commits that used only a backticked task ID or a bare hash.
- MP-075/D13: Eighth-round independent review found that future Done tasks could still bypass structured closeout checks, acceptance IDs could be duplicated, lower-level validation could claim to prove real product-path behavior, role-gate evidence could be keyword-only, related commit subjects could be generic single words, `Progress` was used as an invalid task status in two governance rules, and the task template did not explicitly expose residual risks.
- MP-075/D14: Ninth-round independent test review found remaining fixture false positives for lower-level validation proving real product path inside the validation matrix, placeholder residual risks such as `pending`, validation evidence that names only a validation type, keyword-only Planner and Implementer role gates, and vague two-word commit subjects such as `update docs`.
- MP-075/D15: Tenth-round independent test review found remaining fixture false positives for duplicate validation evidence lines, duplicate validation-matrix rows, lower-level validation phrased as counting as real product-path acceptance, type-only validation padded with `evidence`, keyword-padded role gates, and residual risk bullets such as `because source-only`.
- MP-075/D16: Eleventh-round independent test review found remaining fixture false positives for lower-level validation phrased as real-product-path evidence, type-only validation padded with `recorded` or `mapped`, and keyword-soup role gates that passed keyword and word-count checks without substantive evidence.
- MP-075/D17: Twelfth-round independent test review found remaining fixture false positives for undeclared extra validation matrix or validation evidence acceptance IDs, lower-level validation phrased as equaling or being real-product-path validation, type-only validation phrased as `was recorded`, keyword-soup role gates with `record complete` padding, and vague typed commit subjects such as `test stuff`.
- MP-075/D18: Thirteenth-round independent test review found remaining fixture false positives for undeclared acceptance IDs without colon syntax, lower-level validation phrased as serving as or providing real-product-path evidence, type-only validation padded with `completed` or `passed`, and keyword-soup role gates with slight wording variants.
- MP-075/D19: Fourteenth-round independent test review found remaining fixture false positives for non-hyphenated lower-level validation labels such as `mock validation`, lower-level validation phrased as functioning as real-product-path evidence, vague residual risk and unverified-item reason sentences, keyword-soup role gates with `details exist`, and vague three-word commit subjects such as `update governance docs`.
- MP-075/D20: Fifteenth-round independent test review found remaining fixture false positives for colonless duplicate declared acceptance rows, lower-level validation phrased as demonstrating or acting as real-product-path evidence, keyword-soup role gates padded with `for the task`, vague residual and unverified reason padding, and vague closeout/acceptance commit subjects.
- MP-075/D21: Sixteenth-round independent test review found remaining fixture false positives for extra unmapped validation matrix or validation evidence bullets, reverse lower-level proof wording such as real product-path validation proven by mock-only validation, type-only validation padded with `checked`, and keyword-soup role gates padded with `details recorded`.
- MP-075/D22: Seventeenth-round independent test review found remaining fixture false positives for undeclared acceptance IDs in role gates, validation matrix fields padded with `recorded` or `checked`, validation evidence padded with `confirmed`, and role-gate keyword soup padded with `reviewed output`.
- MP-075/D23: Eighteenth-round independent test review found remaining fixture false positives for acceptance IDs hidden outside structured bullets, non-bullet acceptance declarations, undelimited validation matrix fields, type-only validation padded with `inspected`, `output`, `fixtures`, or `tests`, helper-harness or direct-shortcut validation claiming real product-path coverage, and exact bare commit hashes being rejected despite being stronger evidence than a vague subject.
- MP-075/D24: Nineteenth-round independent semantic review found the task template's validation matrix example still used unlabeled semicolon slots, while the structured Done checker requires labeled `field: value` entries in template order.
- MP-075/D25: Nineteenth-round independent test review found remaining fixture false positives for lower-level coverage claims inside the real product-path effects matrix field, hollow `Source-only validation checked governance output` evidence, Done records carrying concrete unverified product-path gaps, Reviewer role-gate keyword soup with novel padding, and unresolved fake hex commit hashes.
- MP-075/D26: Twentieth-round independent test review found remaining fixture false positives for hidden continuation text after `- none` in Residual Risks and Unverified Items, empty acceptance criteria, and role-gate keyword soup padded with a task evidence anchor.
- MP-075/D27: Twenty-first-round independent test and semantic review found remaining fixture false positives for inline section values hiding later malformed bullets, validation matrix garbage before or between labeled fields, duplicate role-gate bullets, and bare `none` matrix field placeholders.
- MP-075/D28: Twenty-second-round independent semantic and test review found remaining fixture false positives for validation matrix decoy labels inside earlier field values, malformed role-gate labels such as `Reviewer :`, and hollow backticked evidence such as `foo`.
- MP-075/D29: Twenty-third-round independent semantic and test review found remaining fixture false positives for multi-token hollow backticked evidence, pure backticked validation evidence, lowercase duplicate role-gate labels, role-gate continuation lines, and Validator role gates padded with hollow backticks.
- MP-075/D30: Twenty-fourth-round independent semantic and test review found remaining fixture false positives for malformed duplicate acceptance IDs with too-short text, malformed role-gate bullets such as `Reviewer - pending`, hollow colon backticks such as `foo: bar`, unresolved hash tokens hidden beside a valid backticked subject, and filler validation evidence such as `Source-only validation reviewed by reviewer`.
- MP-075/D31: Twenty-fifth-round independent test review found remaining fixture false positives for lower-level validation claiming launch behavior or Desktop UI workflow without saying real product path, hollow path-like backticks such as `foo/bar`, generic validation filler such as `reviewed nonsense` or `tests item`, role-gate keyword soup padded with `fixture item`, and inline list-section bodies.
- MP-075/D32: Maintainer clarified that `tests/backlog-closeout.test.mjs` and `roadmap-and-backlog.md` must not become the only behavior source; stable behavior rules need to be summarized into long-lived governance documents after validation.
- MP-075/D33: Twenty-sixth-round independent test review found remaining fixture false positives for Acceptance continuation lines hiding unverified behavior, Done Follow-up Tasks deferring acceptance validation, bare directory backticks such as `docs` counting as concrete evidence, and forced process termination claiming to validate user-window close workflow.
- MP-075/D34: Twenty-seventh-round independent fixture review found remaining false positives for source-only validation closing real product-path acceptance, hollow Acceptance text such as `Done done done`, Follow-up Tasks deferring validation with synonyms such as `exercise formal Desktop UI click path in a subsequent task`, and bare directory validation evidence such as `inspected tests`.
- MP-075/D35: Twenty-seventh-round independent governance-text review found that the stable approved task section order and declared-before-use acceptance-ID rule were enforced by tests and the backlog template but were not yet owned explicitly by long-lived behavior policy docs.
- MP-075/D36: Twenty-eighth-round independent governance-text review found that entry-point and development-rule summaries had become too detailed compared with the `04-testing-and-acceptance.md` ownership boundary, and that residual-risk concreteness was enforced only by tests instead of the acceptance owner doc.
- MP-075/D37: Twenty-eighth-round independent fixture review found remaining false positives for runtime-status acceptance closed by source-only validation, hollow real product-path evidence such as `Real product-path validation passed with output reviewed`, Follow-up deferral phrased as `Verify browser window close behavior after packaging`, and hollow Acceptance text such as `All requirements are satisfied`.
- MP-075/D38: Twenty-ninth-round independent governance-text review found that tests and `03-development-rules.md` still duplicated detailed Desktop UI acceptance mechanics that should be owned by `04-testing-and-acceptance.md`.
- MP-075/D39: Twenty-ninth-round independent fixture review found remaining false positives for product-path synonyms such as Local API service path starts, placeholder Acceptance text such as `Everything is completed successfully`, undeclared extra Acceptance bullets, deferred-validation residual risks, Follow-up deferrals such as `Run packaged smoke before release`, real-product-path evidence backed only by a governance source test command, fabricated separate reviewer-agent wording, and hollow conventional commit subjects such as `feat: done task`.
- MP-075/D40: Thirtieth-round independent fixture review found remaining false positives for real product-path evidence backed by unrelated worktree commands such as `git status --short`, residual risks hiding unverified product runtime behavior, Follow-up deferrals such as `Add end-to-end coverage in integration suite`, hollow Acceptance text such as `All acceptance criteria are demonstrably satisfied`, generic fixture role-gate boilerplate, hollow conventional commit subjects such as `test: update MP-900`, and structured Done fixtures missing approved sections.
- MP-075/D41: Thirtieth-round independent governance-text review found detailed role-gated lifecycle policy duplicated across non-owner docs and tests, even though `AGENTS.md` owns role-gated lifecycle.
- MP-075/D42: Thirty-first-round independent governance-text review found role-gate evidence specificity was partly test-only and that TODO/decomposition lifecycle detail was still repeated outside the `AGENTS.md` owner document.
- MP-075/D43: Thirty-first-round independent fixture review found remaining false positives for formal workflow entrypoints closed by source-only validation, generic real product-path evidence such as inspected runtime output, disallowed runtimes such as System Chrome or downloaded browsers, product launch proof deferred to another task, residual risks hiding missing product runtime proof, fabricated external consultants, hollow `feat: implement task` commit subjects, placeholder Acceptance text such as `All criteria are covered`, and Desktop UI closeouts using Governance module-specific requirements or no related architecture docs.
- MP-075/D44: Thirty-second-round independent governance-text review found `docs/README.md` had become a non-owner behavior-policy document through normative reusable-pattern language, and `tests/backlog-closeout.test.mjs` enforced full policy ownership content in `docs/README.md` instead of limiting it to index and short-summary checks.
- MP-075/D45: Thirty-second-round independent fixture review found remaining false positives for duplicate or reused pre-`MP-075` task IDs bypassing strict structured closeout, real product-path evidence that only named `desktop:electron` plus generic output review, Done Residual Risks contradicting claimed product-path validation by saying the product executable was not exercised, and Done Acceptance text claiming `roadmap-and-backlog.md` defines future behavior policy.
- MP-075/D46: Thirty-third-round independent governance-text review found remaining non-owner normative wording in `docs/README.md`, root `README.md`, and the `roadmap-and-backlog.md` header, even though those files should act as index, onboarding, or ledger format references rather than behavior-policy owners.
- MP-075/D47: Thirty-third-round independent fixture review found remaining false positives for non-Desktop UI module-specific requirements using unrelated Governance text, hollow real product-path evidence naming product components with generic output review, residual-risk synonyms that excluded product evidence while claiming Done, fabricated role actors such as another reviewer agent or assistant validator, missing role-evidence paths, ledger-as-policy claims in matrix or validation evidence, and `docs/README.md` being cited as a policy owner in Done records.
- MP-075/D48: Thirty-fourth-round independent governance-text review found root `README.md` still duplicated stable module ownership, behavior-policy wording, broad source-of-truth wording, and language policy that should live in owner governance docs.
- MP-075/D49: Thirty-fourth-round independent fixture review found remaining false positives for module-specific requirements that only listed module names, thin real product-path evidence that named only `desktop:electron` and a ready marker, residual-risk contradiction synonyms such as never opened, skipped, did not run, or only inferred, fabricated role actors such as second reviewer agent, validation evidence paths that did not exist, source-of-truth claims for README or the ledger, and owner-doc mismatch claims such as `CONTRIBUTING.md` owning AI execution protocol.
- MP-075/D50: Thirty-fifth-round independent governance-text review found root `README.md` still used entry-protocol wording and `docs/README.md` still carried direct language-policy bullets even though both should be navigation/index documents.
- MP-075/D51: Thirty-fifth-round independent fixture review found remaining false positives for wrong owner-doc policy claims involving `03-development-rules.md` and `04-testing-and-acceptance.md`, ledger or README policy claims using `governs` or `provides`, hollow real product-path evidence with one route word and one generic observation word, residual-risk contradiction synonyms such as not visited or not tested, fabricated actors such as different reviewer or third party reviewer, unbackticked validation paths and Related Architecture Docs paths that do not exist, and Runtime Adapter checklist regex diverging from the documented checklist.
- MP-075/D52: Thirty-sixth-round independent governance-text review found tests still forced detailed task-classification and acceptance-matrix semantics into non-owner docs, `04-testing-and-acceptance.md` repeated pre-edit classification detail owned by execution/development docs, `03-development-rules.md` repeated detailed acceptance-matrix fields owned by `04-testing-and-acceptance.md`, and the ledger header made `04-testing-and-acceptance.md` look like a co-owner of task-classification policy.
- MP-075/D53: Thirty-sixth-round independent fixture review found remaining false positives for owner-doc mismatch wording such as `is responsible for`, ledger policy verbs such as `determines`, hollow real product-path evidence with `product runtime` and generic `stderr output`, residual-risk contradictions using `not reached`, fabricated actors using `additional reviewer agent`, root-level missing Markdown paths such as `AGENTS-missing.md`, and Proxy Core module-specific checklist wording that did not match the `04-testing-and-acceptance.md` checklist.
- MP-075/D54: Final pre-commit governance-text review found no blocking ownership issues and confirmed `AGENTS.md` remains the AI entry point, README files are navigation/index only, the ledger is evidence-only, `03-development-rules.md` owns development behavior, and `04-testing-and-acceptance.md` owns acceptance, Done, matrix, and closeout details.
- MP-075/D55: Final pre-commit fixture review found remaining false positives for non-owner policy verbs such as `defines` and `governs`, generic real product-path evidence such as `runtime status transition passed`, Related Architecture Docs using missing test paths, Browser Storage and Persistence Infrastructure checklist regexes that did not match the `04-testing-and-acceptance.md` checklist, and fabricated role wording with inserted qualifiers such as `separate QA reviewer`.
- MP-075/D56: Post-fix independent fixture review found the exact added fixtures were blocked but generalization gaps remained: reverse owner-doc wording such as `acceptance evidence is governed by 03-development-rules.md`, runtime transition generic verbs such as `completed`, Governance records using a test file alone as Related Architecture Docs, partial Browser Storage and Persistence Infrastructure checklist phrases, and broader fabricated actor qualifiers such as `separate senior QA reviewer` or `distinct reviewer`.
- MP-075/D57: Post-generalization independent fixture review found remaining bypasses for nearby concept-first owner wording such as `acceptance evidence is governed in 03-development-rules.md`, generic runtime transition synonyms such as `succeeded`, Browser Storage checklist rows that covered only one of import/export/clear, backticked test paths in Related Architecture Docs, and fabricated actor wording with more than three inserted qualifiers.
- MP-075/D58: Post-hardening independent fixture review found two remaining bypasses: Follow-up Tasks and Related Commits did not reject wrong-owner policy claims even though `04-testing-and-acceptance.md` applies the ownership rule to those sections, and runtime status transition evidence could pass with a one-sided transition such as `to running` instead of a concrete from/to transition or artifact.
- MP-075/D59: Final narrow independent fixture review found one remaining bypass: hyphenated `runtime-status transition` wording skipped the runtime-transition state check and could pair a one-sided transition with another observation token such as launch evidence.

Iterations:

- MP-075/I1: Planner gate: acceptance requires commit types, task closeout separation, structured acceptance record shape, scope-change handling, and machine checks that permit incremental commits without allowing false Done claims.
- MP-075/I2: Implementer gate: added `GOV-COMMIT-CLOSEOUT`, `GOV-STRUCTURED-ACCEPTANCE`, and `GOV-SCOPE-CHANGE` anchors to behavior docs and updated reusable guidance in `docs/README.md`.
- MP-075/I3: Implementer gate: added commit type definitions, scope-change classifications, structured acceptance fields, module-specific validation requirements, and a structured task template with typed related commits.
- MP-075/I4: Implementer gate: added governance tests for commit/closeout separation, structured acceptance records, module-specific validation templates, scope-change classification, MP-075 tracking, and scenario prompts that simulate unsafe shortcuts.
- MP-075/I5: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; full repository validation passed with `npm test`.
- MP-075/I6: Reviewer gate: reviewed the diff as governance-only, confirmed no product code changed, confirmed implementation commits remain allowed as progress, confirmed Done still depends on acceptance evidence and role gates, and confirmed the added template does not force rewriting older historical tasks.
- MP-075/I7: Closer gate: reconciled Planner, Implementer, Validator, and Reviewer records for the commit-progress separation change, but kept MP-075 In Progress because the maintainer requested the commit be removed while preserving and revising the file changes before any new commit.
- MP-075/I8: Planner gate: current request is to remove commit `ae22554b9a94689674f31db19338c58c519ddcf1` while preserving its file changes, then revise the governance update without committing. File changes: yes. Semantic impact: yes. Track required: yes, because the change alters governance obligations and task evidence. Product path is not affected. Planned validation type is source-only governance tests.
- MP-075/I9: Implementer gate: removed the committed history entry with a soft reset while preserving the file changes, aligned validation-type enumerations, corrected the `AGENTS.md` Done gate wording to match `GOV-DONE-GATE`, and revised MP-075 records so uncommitted progress is not represented as Done.
- MP-075/I10: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 37 tests passed.
- MP-075/I11: Reviewer gate: reviewed the revised governance diff as source-only, confirmed the commit is no longer present at `HEAD`, confirmed no product code changed, confirmed `MP-075` status no longer contradicts its Closer record, and confirmed no new commit was created.
- MP-075/I12: Validator gate: source-only and fixture-backed full repository validation passed with `npm test`; 197 tests passed.
- MP-075/I13: Planner gate: current request continues and expands MP-075 by fixing the independent review findings without committing. File changes: yes. Semantic impact: yes. Track required: yes, because the change alters agent commit obligations and governance test enforcement. Product path is not affected. Planned validation type is source-only governance tests, full repository tests, and independent subagent read-only review.
- MP-075/I14: Implementer gate: split the `AGENTS.md` commit preflight into progress-commit and completion/closeout-commit gates so In Progress governance commits remain allowed without weakening Done or completed-handoff requirements.
- MP-075/I15: Implementer gate: added structured Done-task fixture validation to `tests/backlog-closeout.test.mjs`, including negative fixtures for free-form validation notes, missing acceptance matrix mapping, missing Reviewer gate evidence, and pending related commits.
- MP-075/I16: Implementer gate: removed `closeout` from the progress-commit gate, made all non-closeout commits explicitly non-Done/non-completed-delivery, and aligned the mandatory structured acceptance checklist with residual risks and module-specific validation requirements.
- MP-075/I17: Implementer gate: tightened structured Done-task fixture validation to use per-line acceptance evidence matching, full validation-matrix field checks, placeholder role-gate rejection, Validator/Reviewer/Closer semantic evidence checks, and per-bullet related commit type checks.
- MP-075/I18: Implementer gate: added negative fixtures for failed acceptance followed by unrelated pass evidence, mapped free-form validation notes, hollow validation matrix rows, placeholder Reviewer evidence, pending commit placeholders, and untyped second commit bullets.
- MP-075/I19: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed.
- MP-075/I20: Implementer gate: strengthened malformed Done-task fixture validation so validation matrix fields require concrete content, repeated acceptance evidence cannot contain failed, blocked, or unverified contradictions, mapped free-form notes such as `done` or `implemented` are rejected, generic placeholders for every commit type are rejected, and related commit continuation lines are rejected.
- MP-075/I21: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed.
- MP-075/I22: Implementer gate: tightened matrix field validation to reject field-name echoes and placeholder field content, required related commit bullets to include a concrete hash or backticked subject, rejected generic `<type> changes/update/work/entry/record` commit placeholders, added corresponding negative fixtures, and narrowed `docs/README.md` so task execution entry rules remain owned by `AGENTS.md` and `CONTRIBUTING.md`.
- MP-075/I23: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed.
- MP-075/I24: Implementer gate: normalized matrix and validation evidence text before placeholder checks, rejected punctuated or hyphenated placeholder variants, required validation evidence lines to name a validation type, command, or inspection path, added negative fixtures for those bypasses, and clarified the `CONTRIBUTING.md` progress-commit versus closeout-commit checklist.
- MP-075/I25: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed.
- MP-075/I26: Implementer gate: changed task section parsing to recognize fixed template section headings, rejected validation evidence continuation lines, required Done-task unverified items to be `- none` or concrete non-placeholder reasons, and added negative fixtures for those bypasses.
- MP-075/I27: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed.
- MP-075/I28: Implementer gate: added template-section order and duplicate-heading checks, rejected validation matrix continuation lines, rejected bare unverified reason keywords, rejected validation evidence that contradicts execution, rejected weak matrix placeholders such as `not applicable` and `covered by`, rejected generic backticked commit subjects, and added corresponding negative fixtures.
- MP-075/I29: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed.
- MP-075/I30: Implementer gate: tightened the structured Done-task checker against seventh-round fixture bypasses by rejecting omitted or unsupported validation claims, additional matrix placeholders, bare unverified dependency/follow-up reasons, bare hash related commits, and backticked task-ID commit subjects; added corresponding negative fixtures.
- MP-075/I31: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Whitespace validation passed with `git diff --check`.
- MP-075/I32: Implementer gate: applied structured Done closeout checks to future `MP-075` and later Done tasks, rejected duplicate acceptance IDs, rejected lower-level validation claims that prove real product-path behavior, required substantive Reviewer and Closer evidence, rejected generic one-word backticked commit subjects, corrected invalid `Progress` task-status wording, and added `Residual Risks` to the task template.
- MP-075/I33: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I34: Implementer gate: tightened matrix validation against lower-level real-product-path claims, required concrete residual risk bullets, required validation evidence to include a command, inspection path, output, or evidence detail beyond the validation type, required substantive Planner and Implementer role-gate evidence, and rejected vague two-word backticked commit subjects; added corresponding negative fixtures.
- MP-075/I35: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I36: Implementer gate: rejected duplicate validation evidence and validation-matrix rows per acceptance ID, expanded lower-level real-product-path contradiction wording, rejected type-only validation with `evidence` padding, required substantive role-gate text across all roles, rejected vague residual-risk bullets, and added corresponding negative fixtures.
- MP-075/I37: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I38: Implementer gate: expanded lower-level real-product-path contradiction checks to cover evidence/equivalence/coverage wording, rejected type-only validation padded with `recorded` or `mapped`, rejected keyword-soup role gates, and added corresponding negative fixtures.
- MP-075/I39: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I40: Implementer gate: rejected undeclared extra acceptance IDs in validation matrix and evidence sections, expanded lower-level real-product-path contradiction wording for `equals` and `is real-product-path validation`, rejected type-only `was recorded` padding, rejected padded keyword-soup role gates, rejected vague `test stuff` commit subjects, and added corresponding negative fixtures.
- MP-075/I41: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I42: Implementer gate: tightened undeclared acceptance ID detection across validation matrix and evidence bullets, expanded lower-level real-product-path contradiction wording for serves/provides evidence, rejected type-only `completed` and `passed` padding, rejected additional keyword-soup role-gate variants, and added corresponding negative fixtures.
- MP-075/I43: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I44: Implementer gate: expanded lower-level validation matching to non-hyphenated labels and functions-as evidence wording, rejected vague residual risk and unverified-item reason sentences, rejected keyword-soup role gates with `details exist`, rejected vague three-word commit subjects, and added corresponding negative fixtures.
- MP-075/I45: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I46: Implementer gate: required declared acceptance ID bullets in validation matrix and evidence sections to use declared current-task acceptance bullets, expanded lower-level real-product-path synonym rejection to demonstrate/acts-as wording, rejected additional keyword-soup role-gate filler, rejected vague residual and unverified reason padding, rejected vague closeout/acceptance commit subjects, and added corresponding negative fixtures.
- MP-075/I47: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I48: Implementer gate: required every validation matrix and validation evidence bullet to map to the current task acceptance ID format, expanded lower-level proof wording for proven/proving, rejected type-only `checked` padding, rejected keyword-soup role gates with `details recorded`, and added corresponding negative fixtures.
- MP-075/I49: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I50: Implementer gate: rejected undeclared acceptance IDs in role gates, rejected validation matrix fields padded with `recorded` or `checked`, rejected type-only `confirmed` validation evidence, rejected role-gate keyword soup padded with `reviewed output`, strengthened the valid fixture Validator evidence, and added corresponding negative fixtures.
- MP-075/I51: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I52: Implementer gate: required acceptance IDs to be declared as structured acceptance bullets, rejected undeclared acceptance IDs anywhere in a Done task record, required validation matrix fields to be semicolon-delimited in template order, allowed concrete bare commit hashes as related-commit evidence, expanded lower-level real-product-path rejection to helper harnesses and direct shortcuts, rejected type-only validation padded with `inspected`, `output`, `fixtures`, or `tests`, and added corresponding negative fixtures.
- MP-075/I53: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I54: Implementer gate: aligned the task template validation matrix example with the enforced labeled-field format, added a template regression assertion, rejected lower-level coverage claims in the real product-path effects field even when the value omits the field name, rejected hollow source-only evidence padding, required Done-task unverified items to be `- none`, required role-gate evidence to include a concrete fixture, command, path, or task evidence anchor, verified bare related-commit hashes through Git, and added corresponding negative fixtures.
- MP-075/I55: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I56: Implementer gate: rejected Residual Risks and Unverified Items continuation lines, required acceptance ID bullets to include substantive acceptance text, rejected role-gate keyword soup padded only with a task anchor, avoided helper-name shadowing in the test implementation, and added corresponding negative fixtures.
- MP-075/I57: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I58: Implementer gate: changed section parsing so inline section values cannot hide following bullets, anchored validation matrix field parsing after the acceptance prefix, required each role gate to appear exactly once, rejected bare `none` matrix placeholders, and added corresponding negative fixtures.
- MP-075/I59: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I60: Implementer gate: parsed validation matrix field values from the anchored ordered matrix content instead of searching the full line, rejected malformed spaced role-gate labels, rejected hollow backticked validation and role-gate evidence, and added corresponding negative fixtures.
- MP-075/I61: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I62: Implementer gate: required backticked evidence to contain a command, path, colon-qualified subject, commit hash, or task evidence ID, rejected hollow backticks even when other role-gate anchors exist, rejected role-gate continuation lines, counted role labels case-insensitively, and added corresponding negative fixtures.
- MP-075/I63: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I64: Implementer gate: checked duplicate acceptance IDs before substantive-text filtering, rejected malformed role-gate bullets that name a known role without `:`, narrowed structured backtick evidence so arbitrary colon text is not concrete, required every hash-looking related-commit token to resolve in Git, rejected filler validation evidence such as `reviewed by reviewer`, and added corresponding negative fixtures.
- MP-075/I65: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I66: Implementer gate: expanded lower-level validation rejection to product and workflow behavior terms, narrowed path-like backtick evidence to project paths or commands, rejected additional generic validation filler, rejected role-gate keyword soup padded with fixture-like words, prohibited inline bodies for structured list sections, and added corresponding negative fixtures.
- MP-075/I67: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I68: Implementer gate: promoted stable structured acceptance, validation evidence, role-gate, lower-level validation, related-commit, and inline-section rules from executable test coverage into long-lived governance text in `04-testing-and-acceptance.md`, `03-development-rules.md`, `AGENTS.md`, and `CONTRIBUTING.md`.
- MP-075/I69: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I70: Implementer gate: added durable governance text that Done follow-up tasks cannot defer acceptance validation, structured continuation lines cannot hide deferred acceptance, forced process termination/direct-service/temporary harness validation cannot prove user-window close or product workflows, and bare directory names are hollow evidence.
- MP-075/I71: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed after Acceptance-continuation, Follow-up-deferral, bare-directory-evidence, and forced-process-termination fixture hardening.
- MP-075/I72: Implementer gate: tightened structured Done checks so Acceptance text must be substantive, real product-path acceptance requires real product-path validation evidence, Follow-up Tasks cannot defer acceptance through equivalent wording, and bare directory inspection such as `inspected tests` is rejected as hollow evidence.
- MP-075/I73: Implementer gate: promoted approved task section order and declared-before-use acceptance-ID parseability rules into long-lived governance text in `04-testing-and-acceptance.md`, with execution summaries synchronized in `03-development-rules.md`, `AGENTS.md`, and `CONTRIBUTING.md`.
- MP-075/I74: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I75: Implementer gate: reduced `AGENTS.md`, `CONTRIBUTING.md`, and `03-development-rules.md` structured-closeout summaries so detailed evidence mechanics remain owned by `04-testing-and-acceptance.md`.
- MP-075/I76: Implementer gate: added `04-testing-and-acceptance.md` rules for concrete residual risks, expanded real product-path acceptance triggers to runtime status, persistence, diagnostics, API routing, Browser Bridge, Browser Carriers, and packaged Chromium, and rejected hollow `output reviewed` evidence.
- MP-075/I77: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I78: Implementer gate: moved detailed Desktop UI acceptance mechanics out of `03-development-rules.md` into an ownership pointer to `04-testing-and-acceptance.md`, and narrowed tests so reference parity, realistic input, browser-level input, workflow matrix, and component consistency details are enforced only against the acceptance owner doc.
- MP-075/I79: Implementer gate: hardened structured Done fixtures for Local API service path starts, hollow completion Acceptance text, undeclared Acceptance bullets, deferred-validation residual risks, packaged-smoke Follow-up deferrals, governance source-test commands masquerading as real product-path evidence, fabricated separate reviewer-agent claims, and hollow conventional commit subjects.
- MP-075/I80: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I81: Implementer gate: reduced role-gated lifecycle detail in `CONTRIBUTING.md`, `03-development-rules.md`, and `04-testing-and-acceptance.md` to owner pointers or acceptance summaries, leaving detailed lifecycle policy in `AGENTS.md`.
- MP-075/I82: Implementer gate: hardened structured Done checks for all approved sections, source/worktree commands masquerading as real product-path evidence, unverified product behavior hidden in residual risks, end-to-end coverage Follow-up deferrals, demonstrably-satisfied Acceptance placeholders, generic fixture role boilerplate, and hollow task-ID conventional commit subjects.
- MP-075/I83: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I84: Implementer gate: reduced TODO/decomposition lifecycle detail in `CONTRIBUTING.md` and `03-development-rules.md` to owner pointers so detailed AI role-gated lifecycle policy remains owned by `AGENTS.md`.
- MP-075/I85: Implementer gate: hardened `04-testing-and-acceptance.md` stable closeout rules for real product-path evidence specificity, disallowed browser runtimes, residual-risk contradictions, role-gate evidence substance, hollow commit subjects, and module-specific validation ownership.
- MP-075/I86: Implementer gate: hardened `tests/backlog-closeout.test.mjs` negative fixtures for formal workflow entrypoints, generic real product-path evidence, System Chrome and downloaded browser evidence, `all criteria are covered` Acceptance placeholders, missing product runtime proof residual risks, product launch proof Follow-up deferrals, fabricated external consultants, `feat: implement task` commit subjects, and Desktop UI module ownership mismatches.
- MP-075/I87: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I88: Implementer gate: reduced `docs/README.md` reusable governance content to descriptive index and pattern-overview language, and removed `docs/README.md` from the policy-ownership test document set so README no longer acts as a behavior-policy owner.
- MP-075/I89: Implementer gate: added `04-testing-and-acceptance.md` rules and closeout negative fixtures for unique global task IDs, ledger-as-policy Acceptance claims, command-only `desktop:electron` real product-path evidence, and Residual Risks that contradict claimed real product-path validation.
- MP-075/I90: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I91: Implementer gate: reduced `docs/README.md`, root `README.md`, and `roadmap-and-backlog.md` header wording to index, onboarding, and ledger-format references, leaving task ID, source-path, implementation-stage, and governance ownership rules in their owner documents.
- MP-075/I92: Implementer gate: hardened `04-testing-and-acceptance.md` and `tests/backlog-closeout.test.mjs` for all module-specific requirements, real product-path evidence result artifacts, residual-risk contradiction synonyms, fabricated role-actor synonyms, role-evidence path existence, ledger or README policy-owner claims across Done sections, and related negative fixtures.
- MP-075/I93: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I94: Implementer gate: reduced root `README.md` to navigation for architecture, governance, language, and current-stage references instead of module ownership, policy, source-of-truth, or language-rule restatements.
- MP-075/I95: Implementer gate: tightened `04-testing-and-acceptance.md` and `tests/backlog-closeout.test.mjs` so module-specific requirements must include concrete module checklist content, real product-path evidence must include both route/runtime and observation evidence, residual-risk contradiction synonyms are blocked, second-role actors are blocked, validation evidence paths must exist, source-of-truth policy claims are blocked, and owner-doc mismatch claims are blocked.
- MP-075/I96: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I97: Implementer gate: changed root `README.md` entry wording to navigation and changed `docs/README.md` Language Policy to Language Index pointing to `03-development-rules.md`.
- MP-075/I98: Implementer gate: hardened `04-testing-and-acceptance.md` and `tests/backlog-closeout.test.mjs` for additional owner-doc mismatch claims, `governs` and `provides` policy verbs, concrete product observation wording, not-visited and not-tested residual contradictions, different or third-party fabricated actors, unbackticked validation paths, Related Architecture Docs path existence, and Runtime Adapter checklist alignment.
- MP-075/I99: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/I100: Implementer gate: rebalanced ownership boundaries so `04-testing-and-acceptance.md` owns task-classification acceptance consequences instead of repeating full pre-edit classification detail, `03-development-rules.md` points behavior-changing work to the acceptance matrix owned by `04-testing-and-acceptance.md`, and the ledger header separates execution/development classification requirements from acceptance, Done, validation-matrix, and closeout effects.
- MP-075/I101: Implementer gate: hardened `04-testing-and-acceptance.md` and `tests/backlog-closeout.test.mjs` for `is responsible for` owner-doc mismatch claims, `determines` ledger policy claims, concrete stderr or early-exit observation wording, `not reached` residual-risk contradictions, `additional` fabricated role actors, root-level Markdown path existence, Proxy Core checklist alignment, and corresponding negative fixtures.
- MP-075/I102: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed after ownership-boundary and thirty-sixth-round fixture hardening.
- MP-075/I103: Implementer gate: promoted final pre-commit fixture findings into `04-testing-and-acceptance.md` by adding durable rules for wrong-owner verbs beyond `owns`, real product-path evidence values or artifacts, Related Architecture Docs relevance and path limits, Browser Storage and Persistence Infrastructure checklist completeness, and fabricated role actors with inserted qualifiers.
- MP-075/I104: Implementer gate: hardened `tests/backlog-closeout.test.mjs` for wrong-owner `defines` and `governs` claims, generic runtime-status transition evidence, non-architecture Related Architecture Docs paths, Browser Storage and Persistence Infrastructure checklist mismatch, and `separate QA reviewer` fabricated actor wording.
- MP-075/I105: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed after final pre-commit fixture hardening.
- MP-075/I106: Implementer gate: generalized `04-testing-and-acceptance.md` so wrong-owner policy claims are forbidden whether phrased owner-first or concept-first, real product-path runtime status transitions must name concrete from/to states or an artifact, Related Architecture Docs must include an owning governance or architecture document even for governance/test-output work, Browser Storage and Persistence Infrastructure checklist completeness is explicit, and fabricated distinct-role claims with multiple inserted qualifiers are forbidden.
- MP-075/I107: Implementer gate: generalized `tests/backlog-closeout.test.mjs` with concept-first owner-doc mismatch rejection, broader runtime-transition generic verb rejection, all-Done Related Architecture Docs owner-doc and test/source/script path checks, full Browser Storage and Persistence Infrastructure checklist regexes, broader fabricated-role qualifier matching, and negative fixtures for the post-fix bypass examples.
- MP-075/I108: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed after post-fix generalization hardening.
- MP-075/I109: Implementer gate: tightened `04-testing-and-acceptance.md` so runtime transition generic synonyms such as `succeeded` are non-evidence, Browser Storage requires import, export, and clear separately, Related Architecture Docs rejects backticked test/source/script paths, and distinct-role wording with any number of inserted qualifiers remains fabricated unless the actor actually ran and wrote evidence.
- MP-075/I110: Implementer gate: hardened `tests/backlog-closeout.test.mjs` with extracted referenced-path checks for backticked and unbackticked paths, concept-first `governed in` owner mismatch detection, structural runtime-transition evidence checks requiring actual states or artifact, Browser Storage import/export/clear all-term requirements, unlimited inserted-qualifier fabricated-role matching, and negative fixtures for the post-generalization bypass examples.
- MP-075/I111: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed after post-generalization bypass hardening.
- MP-075/I112: Implementer gate: applied policy-owner claim checks to Follow-up Tasks and Related Commits in structured Done records, tightened real product-path runtime status transition evidence so it must name from and to states or an accepted artifact, and added negative fixtures for the post-hardening bypass examples.
- MP-075/I113: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed after Follow-up/Related Commits owner-claim and runtime-transition evidence hardening.
- MP-075/I114: Implementer gate: normalized runtime transition checks to cover both `runtime status transition` and `runtime-status transition`, updated `04-testing-and-acceptance.md` wording for the hyphenated generic form, and added a negative fixture for the final narrow bypass.
- MP-075/I115: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed after hyphenated runtime-transition hardening.
- MP-075/I116: Reviewer gate: final independent tiny review found no blocking findings for the hyphenated runtime-transition bypass; the review confirmed `runtime-status transition` now triggers the stricter transition branch and `launch evidence` cannot substitute for concrete from/to states or an allowed artifact.
- MP-075/I117: Validator gate: source-only governance validation passed with `node --test tests\backlog-closeout.test.mjs`; 38 tests passed. Full repository validation passed with `npm test`; 198 tests passed. Worktree and cached whitespace validation passed with `git diff --check` and `git diff --cached --check`.

- MP-075/I118: Planner refresh by current agent: continuing the existing governance task to reconcile its actual acceptance and clear a reproduced classifier obstacle before documentation-only closeout. Current maintainer request remains autonomous rigorous completion and synchronized code/docs after confirming proxy resolution. Scope classification: switch from completed MP-084 to existing MP-075, not a new global task. File changes yes, semantic impact yes, track required yes because test enforcement and task acceptance records change. Workspace checked after 0b0111d: only pre-existing untracked .idea-to-code/. Required governance and existing MP-075 record/parser/simulations read. Affected module Governance, target path is document and acceptance-record validation, not native execution or Desktop interaction. Refreshed A1-A5 matrices before code edits. Plan: add a valid document-ownership assertion containing module names and prove the current false runtime demand, correct only that classification with negative actual-runtime cases retained, run source/fixture/full repository checks, review boundaries and reconcile historical validation into final acceptance mapping. Required Validator/Reviewer gates remain sequential current-agent work. Source-only and fixture-only evidence cannot be presented as product behavior. No new engineering document or policy owner is introduced.

- MP-075/I119: Implementer by current agent: reproduced the false runtime demand with a valid source-only document-ownership record naming Browser Bridge and Browser Carriers (runtime/mp-075-document-classification-red.log). The classifier now separates that Governance document-ownership reference from concrete runtime/user-workflow assertions, while product-effect matrix fields continue to require actual execution. Added negative launch/click/persistence cases proving the Governance label and no-effect matrix cannot downgrade runtime acceptance. Clarified validation type ownership in 04-testing-and-acceptance.md without changing GOV anchors or policy ownership. No product code, native binary, module structure or new engineering document changed. Validation and review remain required.

- MP-075/V1: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 37 passing tests, including simulated policy scenarios for implementation commits, free-form acceptance notes, and scope changes.
- MP-075/V2: Passed. Source-only and fixture-backed validation: `npm test` completed with 197 passing tests after adding the governance rules and template checks.
- MP-075/V3: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 37 passing tests after the post-reset rule consistency edits.
- MP-075/V4: Passed. Source-only and fixture-backed validation: `npm test` completed with 197 passing tests after the post-reset rule consistency edits.
- MP-075/V5: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after progress-gate and malformed Done-fixture hardening.
- MP-075/V6: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after progress-gate and malformed Done-fixture hardening.
- MP-075/V7: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after strict matrix-content, contradiction, free-form note, generic commit placeholder, and continuation-line fixture hardening.
- MP-075/V8: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after strict matrix-content, contradiction, free-form note, generic commit placeholder, and continuation-line fixture hardening.
- MP-075/V9: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after matrix placeholder, commit placeholder, and README ownership wording hardening.
- MP-075/V10: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after matrix placeholder, commit placeholder, and README ownership wording hardening.
- MP-075/V11: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after normalized placeholder, validation-evidence, contributor checklist, and additional negative-fixture hardening.
- MP-075/V12: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after normalized placeholder, validation-evidence, contributor checklist, and additional negative-fixture hardening.
- MP-075/V13: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after validation-continuation, unverified-item, parser, and additional negative-fixture hardening.
- MP-075/V14: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after validation-continuation, unverified-item, parser, and additional negative-fixture hardening.
- MP-075/V15: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after duplicate-section, matrix-continuation, contradiction, bare-reason, weak-matrix, generic-backtick, and additional negative-fixture hardening.
- MP-075/V16: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after duplicate-section, matrix-continuation, contradiction, bare-reason, weak-matrix, generic-backtick, and additional negative-fixture hardening.
- MP-075/V17: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after omitted-validation, no-supporting-evidence, additional matrix-placeholder, unverified-reason, bare-hash, and task-ID commit fixture hardening. Whitespace validation passed with `git diff --check`.
- MP-075/V18: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after omitted-validation, no-supporting-evidence, additional matrix-placeholder, unverified-reason, bare-hash, and task-ID commit fixture hardening.
- MP-075/V19: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after future-Done closeout enforcement, duplicate-acceptance, lower-level-real-path-claim, substantive-role-gate, generic-subject, status-wording, and residual-risk hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V20: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after future-Done closeout enforcement, duplicate-acceptance, lower-level-real-path-claim, substantive-role-gate, generic-subject, status-wording, and residual-risk hardening.
- MP-075/V21: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after matrix-real-path, residual-risk, type-only-validation, Planner/Implementer role-gate, and vague-subject hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V22: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after matrix-real-path, residual-risk, type-only-validation, Planner/Implementer role-gate, and vague-subject hardening.
- MP-075/V23: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after duplicate matrix/evidence, expanded lower-level real-path wording, type-only evidence padding, all-role substantive evidence, and vague residual-risk hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V24: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after duplicate matrix/evidence, expanded lower-level real-path wording, type-only evidence padding, all-role substantive evidence, and vague residual-risk hardening.
- MP-075/V25: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after real-product-path evidence wording, recorded/mapped validation padding, and keyword-soup role-gate hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V26: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after real-product-path evidence wording, recorded/mapped validation padding, and keyword-soup role-gate hardening.
- MP-075/V27: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after undeclared-ID, equals/is-real-product-path-validation, was-recorded padding, padded keyword-soup role-gate, and vague-commit-subject hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V28: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after undeclared-ID, equals/is-real-product-path-validation, was-recorded padding, padded keyword-soup role-gate, and vague-commit-subject hardening.
- MP-075/V29: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after colonless undeclared-ID, serves/provides real-product-path evidence, completed/passed validation padding, and variant keyword-soup role-gate hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V30: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after colonless undeclared-ID, serves/provides real-product-path evidence, completed/passed validation padding, and variant keyword-soup role-gate hardening.
- MP-075/V31: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after non-hyphenated lower-level validation, functions-as real-product-path evidence, vague residual/unverified reason, details-exist role-gate, and vague three-word commit-subject hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V32: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after non-hyphenated lower-level validation, functions-as real-product-path evidence, vague residual/unverified reason, details-exist role-gate, and vague three-word commit-subject hardening.
- MP-075/V33: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after declared-ID bullet-format, demonstrate/acts-as real-product-path evidence, for-the-task role-gate filler, vague residual/unverified padding, and vague closeout/acceptance commit-subject hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V34: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after declared-ID bullet-format, demonstrate/acts-as real-product-path evidence, for-the-task role-gate filler, vague residual/unverified padding, and vague closeout/acceptance commit-subject hardening.
- MP-075/V35: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after unmapped matrix/evidence bullet, proven/proving lower-level proof wording, checked validation padding, and details-recorded role-gate hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V36: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after unmapped matrix/evidence bullet, proven/proving lower-level proof wording, checked validation padding, and details-recorded role-gate hardening.
- MP-075/V37: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after role-gate undeclared-ID, matrix recorded/checked placeholder, confirmed validation padding, reviewed-output role-gate filler, and Validator fixture hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V38: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after role-gate undeclared-ID, matrix recorded/checked placeholder, confirmed validation padding, reviewed-output role-gate filler, and Validator fixture hardening.
- MP-075/V39: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after structured acceptance bullet, task-wide undeclared-ID, semicolon-delimited matrix, helper/direct shortcut, type-only padding, and bare-hash commit hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V40: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after structured acceptance bullet, task-wide undeclared-ID, semicolon-delimited matrix, helper/direct shortcut, type-only padding, and bare-hash commit hardening.
- MP-075/V41: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after labeled matrix template, real-product-path field, hollow source-only evidence, Done unverified-item, role-gate anchor, and Git-resolved hash hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V42: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after labeled matrix template, real-product-path field, hollow source-only evidence, Done unverified-item, role-gate anchor, and Git-resolved hash hardening.
- MP-075/V43: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after residual/unverified continuation-line, substantive acceptance-text, and task-anchor role-gate hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V44: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after residual/unverified continuation-line, substantive acceptance-text, and task-anchor role-gate hardening.
- MP-075/V45: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after inline-section, anchored matrix-field, duplicate-role, and bare-none matrix hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V46: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after inline-section, anchored matrix-field, duplicate-role, and bare-none matrix hardening.
- MP-075/V47: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after matrix-decoy, malformed-role-label, and hollow-backtick evidence hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V48: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after matrix-decoy, malformed-role-label, and hollow-backtick evidence hardening.
- MP-075/V49: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after structured-backtick, case-insensitive-role, role-continuation, and Validator hollow-backtick hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V50: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after structured-backtick, case-insensitive-role, role-continuation, and Validator hollow-backtick hardening.
- MP-075/V51: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after duplicate-acceptance, malformed-role-bullet, narrowed-backtick, unresolved-hash, and filler-evidence hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V52: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after duplicate-acceptance, malformed-role-bullet, narrowed-backtick, unresolved-hash, and filler-evidence hardening.
- MP-075/V53: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after lower-level workflow, hollow path-like backtick, validation filler, role filler, and inline list-section hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V54: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after lower-level workflow, hollow path-like backtick, validation filler, role filler, and inline list-section hardening.
- MP-075/V55: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after durable governance summary updates. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V56: Passed. Source-only and fixture-backed validation: `npm test` completed with 198 passing tests after durable governance summary updates.
- MP-075/V57: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after Acceptance-continuation, Follow-up-deferral, bare-directory-evidence, and forced-process-termination fixture hardening.
- MP-075/V58: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after real-product-path acceptance, hollow Acceptance, Follow-up synonym, bare-directory evidence, section-order, and declared-ID governance hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V59: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after ownership-summary, residual-risk, runtime-status, output-reviewed, Follow-up verify, and hollow satisfied-acceptance hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V60: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after Desktop UI ownership, product-path synonym, placeholder Acceptance, undeclared Acceptance bullet, deferred residual-risk, source-governance-test, fabricated-agent, and hollow conventional-commit hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V61: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after role-lifecycle ownership, complete-section, worktree-command, residual unverified-product, end-to-end Follow-up, generic fixture-role, and hollow task-ID commit hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V62: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after formal-entrypoint, generic runtime-output, disallowed browser runtime, product-proof Follow-up, missing product-runtime-proof residual-risk, external-consultant, hollow implement-task commit, all-criteria-covered Acceptance, Desktop UI module-ownership, and governance-text ownership hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V63: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after README ownership, unique task ID, ledger-as-policy Acceptance, command-only real product-path evidence, and residual-risk contradiction hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V64: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after non-owner-doc wording, all-module-specific-requirements, hollow real product-path evidence, residual-risk synonym, fabricated-role synonym, role-path-existence, ledger-or-README policy-owner, and negative-fixture hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V65: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after root README navigation, concrete module-checklist, two-part real product-path evidence, residual-risk contradiction synonym, second-role actor, validation-path existence, source-of-truth policy claim, owner-doc mismatch, and negative-fixture hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V66: Passed. Source-only and fixture-backed validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests and `npm test` completed with 198 passing tests after entry/navigation wording, Language Index wording, owner-doc mismatch expansion, policy verb expansion, concrete product observation wording, residual-risk synonym expansion, fabricated actor synonym expansion, path existence expansion, Runtime Adapter checklist alignment, and negative-fixture hardening. Whitespace validation passed with `git diff --check` and `git diff --cached --check`.
- MP-075/V67: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after ownership-boundary rebalancing, `04-testing-and-acceptance.md` acceptance-consequence wording, `03-development-rules.md` acceptance-owner pointer, ledger-header separation, owner-doc mismatch verb hardening, concrete stderr or early-exit observation hardening, root Markdown path checks, Proxy Core checklist alignment, and negative-fixture additions.
- MP-075/V68: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after final pre-commit fixture hardening for non-owner policy verbs, concrete runtime transition artifacts, Related Architecture Docs path limits, Browser Storage and Persistence Infrastructure checklist alignment, and inserted-qualifier fabricated role actors.
- MP-075/V69: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after post-fix generalization hardening for concept-first owner-doc mismatch wording, generic runtime transition verbs, all-Done Related Architecture Docs owner-doc and path restrictions, full Browser Storage and Persistence Infrastructure checklist requirements, and broader fabricated-role qualifier matching.
- MP-075/V70: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after post-generalization bypass hardening for `governed in` owner wording, `runtime status transition succeeded`, Browser Storage import/export/clear all-term coverage, backticked test paths in Related Architecture Docs, and unlimited inserted-qualifier fabricated role actors.
- MP-075/V71: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after Follow-up Tasks and Related Commits owner-claim enforcement and stricter runtime transition from/to-or-artifact evidence checks.
- MP-075/V72: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests after hyphenated `runtime-status transition` evidence hardening.
- MP-075/V73: Passed. Final pre-commit validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests, `npm test` completed with 198 passing tests, `git diff --check` passed, `git diff --cached --check` passed, and the final independent tiny review reported no blocking findings.
- MP-075/V74: Passed. Source-only governance validation: `node --test tests\backlog-closeout.test.mjs` completed with 38 passing tests during the maintainer closeout review before MP-075 was kept In Progress pending validation-format reconciliation.

- MP-075/I120: Implementer record reconciliation by current agent: preserved the existing V1-V74 historical command records under Iterations so the final Validation section can map A1-A5 exactly once. Added an explicit document-ownership criterion with declared native effects that must still require actual product evidence. All original acceptance criteria, historical implementation/review iterations and policy anchors remain intact. Source-only/fixture-only final validation is pending; this record change does not accept any runtime behavior.

- MP-075/I121: Planner expansion by current agent: current classification remains tracked Governance with no product behavior change. Final record reconciliation identifies the same false-contradiction predicate previously encountered by actual negative-runtime records: the checker rejects any failed/blocked/unverified word, including expected runtime status and the Unverified Items field name. Extend A4/A5 positive/negative record coverage to separate the structured acceptance disposition from observed negative outcomes and metadata labels. Keep Failed/Blocked/Unverified acceptance declarations and explicit unsupported acceptance/validation statements inadmissible. Add a valid counterexample before correcting the predicate, clarify this evidence distinction in the testing owner, then repeat independent validation/review. This expands the current classifier repair rather than creating a new task or relaxing the Done gate.

- MP-075/I122: Implementer by current agent: reproduced keyword-only rejection of a valid expected negative outcome/metadata record (runtime/mp-075-negative-outcome-red.log). Acceptance status parsing now checks declared Failed/Blocked/Unverified dispositions separately from evidence text, while explicit unsupported acceptance/validation/evidence statements remain rejected. Added positive expected-status/metadata cases and negative contradictory-evidence statements, retaining duplicate/disallowed-status and runtime-proof simulations. The testing owner distinguishes criterion disposition from observed negative outcomes; GOV anchors and owner references are unchanged. This is test/governance enforcement only, not a product feature or substitute for browser evidence.

- MP-075/I123: Validator by current agent: source-only and fixture-only validation passes all 39 governance cases, including valid document ownership, declared native effects, unchanged actual launch/click/persistence rejection, expected negative outcomes/metadata fields and explicit contradictory-evidence rejection. Full repository/typecheck validation passes all 248 cases without skips or failures (runtime/mp-075-reviewed-repository.log). The earlier document-only classification run also passes 248 cases (runtime/mp-075-final-repository.log); both counterexample logs remain recorded. A1 maps to synchronized commit-type anchors and progress/closeout simulations, A2 to the structured template/parser/field tests, A3 to policy scope classifications and malformed-scope scenarios, A4 to the full positive/negative parser suite including both repaired classifier cases, and A5 to incremental-commit/role/missing-evidence simulations. git diff --check passes. These are Governance source/fixture results only and do not assert native product behavior. Reviewer and Closer reconciliation remain required.

- MP-075/I124: Reviewer by current agent after Validator I123: reviewed actual parser/diff and both counterexample refinements against the testing owner. The document exception is confined to Governance ownership assertions and does not bypass concrete runtime/user-workflow terms or product-effect fields. Structured acceptance dispositions and explicit unsupported-evidence statements remain inadmissible, while a passing negative assertion can name its actual result. Existing duplicate/malformed/role/scope/commit simulations remain active; no acceptance assertion or timeout was removed. Detailed clarification remains in 04-testing-and-acceptance.md with unchanged anchors and ownership summaries. Product sources, native binaries and user workflows are untouched, and no source-only result is promoted to browser evidence. Historical V1-V74 command records are preserved under Iterations; final mapping uses the current declared A1-A5 IDs. A template-format example in historical prose now names current-task bullets without creating an undeclared synthetic acceptance reference. No blocker remains for A1-A5 governance closeout, subject to the final structured-record check.

- MP-075/I125: Closer by current agent: reconciled refreshed Planner I118/I121, Implementer I119/I120/I122, Validator I123 and Reviewer I124 with A1-A5. Historical command evidence remains preserved and the final acceptance mapping has one current line per criterion. Both observed false rejections have positive/negative regression coverage, full source/typecheck validation passes and no product behavior is accepted from this governance work. Mark MP-075 Done subject to the final structured-record check; commit intent closeout. The former residual request for maintainer evaluation was ledger commentary, not behavior policy or an approval gate, and the maintainer has authorized independently decidable completion. This closeout does not close MP-078, MP-081 or the overall runtime-development goal.

- MP-075/I126: Final-check Validator/Planner return by current agent: the full structured closeout record is admissible, but the task-specific regression hardcodes MP-075 to In Progress forever (runtime/mp-075-closeout-ledger.log). Reopen closeout and return task status to In Progress. The owning Done rule is evidence-based and does not impose a permanent task-specific status. Replace that stale snapshot with the same structured Done gate used for other completed tasks, retaining task existence, acceptance and classification assertions. This is a continuing Governance enforcement correction within A4/A5, not permission to skip evidence. Repeat source/fixture/full repository validation and Reviewer/Closer gates before a completed status or commit.

- MP-075/I127: Implementer return by current agent: replaced the permanent In Progress assertion with conditional application of the unified structured Done validator. Task existence, acceptance criteria, Planner/classification evidence and all general negative closeout checks remain unchanged. No behavior policy or product code changed.

- MP-075/I128: Validator return by current agent: final npm test passes all 248 repository/typecheck cases with zero failures or skips (runtime/mp-075-closeout-repository.log), including all 39 governance cases after the task-specific status correction. Positive document ownership, matrix-declared runtime effects, actual runtime criteria, expected negative status/metadata and explicit contradictory-evidence checks remain covered. A1-A5 mappings remain current because only the stale task-status assertion changed after I123. Final Done record must still pass the unified structured validator before commit; no native behavior was changed or accepted.

- MP-075/I129: Reviewer return by current agent: reviewed the permanent-status correction against the policy-owned Done gate and final Validator I128 output. The task-specific test now uses the same strict completed-record validator as other tasks rather than granting unconditional completion; task existence, A1-A5 and classification assertions remain. Missing evidence, malformed roles, unsupported status declarations and actual-runtime evidence requirements still reject their negative scenarios. No policy ownership or product behavior changed, no additional approval gate is inferred from historical ledger commentary, and no blocker remains for the final A1-A5 record check.

- MP-075/I130: Closer return by current agent: reconciled final-check return I126, Implementer I127, Validator I128 and Reviewer I129 with the current A1-A5 record. The stale permanent-progress assertion is corrected and completion remains evidence-gated. Restore Done only for this Governance task, with final strict record validation before the closeout commit. Current source/fixture results are mapped explicitly, historical evidence is preserved, and the overall product-development goal remains active.

Role Gates:

- Planner: Current agent recorded MP-075/I118 and MP-075/I121 tracked classification, A1-A5 matrices, Governance target and evidence-based classifier refinements before each enforcement change.
- Implementer: Current agent recorded MP-075/I119/I120/I122/I127 test/parser and testing-owner updates plus historical validation preservation without product or native changes.
- Validator: Current agent recorded MP-075/I123/I128 source-only and fixture-only validation for MP-075/A1 through MP-075/A5 with 39 governance cases and 248 repository/typecheck cases.
- Reviewer: Current agent recorded MP-075/I124/I129 review of document ownership classification, observed outcomes versus disposition, actual-runtime safeguards, owner alignment and final acceptance format.
- Closer: Current agent reconciled MP-075/I125/I130 Planner, Implementer, Validator, and Reviewer evidence with A1-A5 and bounded Governance closeout without accepting browser behavior.

Risks:

- MP-075/R1: Over-strict checks could block legitimate in-progress implementation commits. The rule must allow progress commits while preventing those commits from being used as Done evidence without validation and closeout records.
- MP-075/R2: Historical tasks were not rewritten into the expanded template. The new template and tests govern new and future structured records while preserving old task history.
- MP-075/R3: The revised governance changes were committed as a governance progress commit at the maintainer's request, but MP-075 must not be represented as Done until its validation evidence is reconciled into the current Done-task acceptance-bullet format.
- MP-075/R4: Source-only governance tests can prove rule text and malformed ledger fixtures, but they cannot prove that every future human or AI actor will make correct judgment calls. Independent review reduces this risk but cannot eliminate it absolutely.

Residual Risks:

- MP-075/RR1: Checker limitation: structured syntax and bounded natural-language classification do not establish the truth of command or artifact claims. Source-only governance checks cannot eliminate human or agent judgment errors.

Validation:

- MP-075/A1: Passed. Source-only inspection of the synchronized GOV-COMMIT-CLOSEOUT anchors and typed commit rules is enforced by `node --test tests/backlog-closeout.test.mjs`. The 39-case run in runtime/mp-075-closeout-repository.log confirms progress entries remain admissible without becoming completed delivery.
- MP-075/A2: Passed. Source-only and fixture-only validation through `node --test tests/backlog-closeout.test.mjs` checks the task template, all structured fields including Unverified Items, acceptance mappings, role gates and module-specific checklist obligations. Current record reconciliation retains V1-V74 command history under Iterations and final A1-A5 mapping separately.
- MP-075/A3: Passed. Source-only inspection and malformed-scope simulations in `tests/backlog-closeout.test.mjs` confirm GOV-SCOPE-CHANGE and the five permitted scope classifications across the owning policy documents. The full 248-case run in runtime/mp-075-closeout-repository.log passes.
- MP-075/A4: Passed. Source-only and fixture-only `node --test tests/backlog-closeout.test.mjs` passes all 39 cases, including document ownership versus execution target, declared native effects, expected status failed and metadata labels, explicit contradictory-evidence statements, malformed records and concrete module checklist enforcement. Actual counterexample outputs are retained in runtime/mp-075-document-classification-red.log and runtime/mp-075-negative-outcome-red.log.
- MP-075/A5: Passed. Source-only and fixture-only simulations in `tests/backlog-closeout.test.mjs` confirm incremental implementation records remain admissible while unsupported completion, incomplete role gates and missing evidence mappings are rejected. All 248 repository/typecheck cases pass in runtime/mp-075-closeout-repository.log without product behavior changes.

Unverified Items:

- none

Follow-up Tasks:

- none

Related Architecture Docs:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `docs/README.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `test: harden governance closeout checks` (type: governance)
- `fix(governance): classify document ownership acceptance MP-075` (type: closeout)

### MP-076 Persist Local API profile resources across restarts

Status: In Progress

Primary Module: Automation API

Affected Modules:

- Automation API
- Profile Core
- Fingerprint Core
- Browser Storage
- Proxy Core
- Runtime Settings
- Persistence Infrastructure
- Desktop UI
- Governance

Source:

- Maintainer reported that a newly created Profile disappears after reopening the UI.

Goal:

Fix the Local API product path so Profile create persists the Profile and its bound resources across Local API and Desktop UI restarts, without moving product validation semantics into Persistence Infrastructure.

Acceptance:

- MP-076/A1: Feedback audit records the claimed behavior, user-reported failure, reproduction path, gap classification, governance-change decision, and product work resume condition.
- MP-076/A2: Local API uses durable file-store persistence under the configured app data root for Profiles and required bound resources.
- MP-076/A3: Restarting the composed application with the same persistence root preserves a newly created Profile and its Fingerprint, Browser Storage, Proxy, and Runtime Settings bindings.
- MP-076/A4: Default Local API seed data does not overwrite an existing `profile-1` on every startup.
- MP-076/A5: Persistence Infrastructure remains a storage adapter only and does not own Profile, Fingerprint, Proxy, Browser Storage, or Runtime Settings validation.

- MP-076/A6: Formal Desktop Profile creation and reopening the same application data root preserve the visible Profile and bound resources through the original user-observable workflow. Lower-level API or composition checks remain supporting evidence for this UI criterion.

Validation Matrix:

- MP-076/A1: expected path: inspect Local API create/list behavior and record the audit before product edits; negative and invalid inputs: avoid claiming completion from inspection only; boundary cases: distinguish memory-only composition from durable file-store composition; unavailable dependencies: none for audit record; state transitions: reported failure moves work into tracked bug-fix task; rollback or cancellation: no product edits before audit record; error reporting: task records the failure mode; observability: source inspection of `scripts/local-api/start-local-api.ts` and `src/automation-api/composition.ts`; real product-path effects: audit identifies the affected Desktop UI -> Local API -> Profile Core path; module-specific requirements: Automation API route coverage, Profile Core lifecycle persistence, Persistence Infrastructure storage-only boundary, Desktop UI product-path impact.
- MP-076/A2: expected path: Local API app data root creates file-store records for profiles and bound resources; negative and invalid inputs: missing file-store root falls back only when explicitly configured for memory in tests; boundary cases: existing app data should be reused; unavailable dependencies: packaged Chromium is not needed for metadata persistence because the Local API app data root and file-store root are local dependencies; state transitions: create writes records, restart reads records; rollback or cancellation: no destructive reset of app data; error reporting: storage errors surface as Local API request failures; observability: file-store records and service list output; real product-path effects: Desktop UI create uses Local API and durable app data; module-specific requirements: Automation API route coverage, Persistence Infrastructure read/write/data integrity, Profile Core resource binding.
- MP-076/A3: expected path: create a non-default Profile, recreate the app with the same persistence root, and list Profiles; negative and invalid inputs: ensure the test is not satisfied by same-process memory state; boundary cases: bound resource reads are available after restart; unavailable dependencies: no packaged Chromium is required for create/list persistence; state transitions: absent -> created -> persisted -> reloaded; rollback or cancellation: test uses an isolated temp persistence root; error reporting: missing bound resources would fail launch-time reads and test assertions; observability: test evidence names the persisted profile and bindings; real product-path effects: supports the Local API route used by Desktop UI create; module-specific requirements: Profile Core lifecycle state, Persistence Infrastructure read/write, Runtime Settings and Proxy resource binding.
- MP-076/A4: expected path: Local API checks for existing `profile-1` before seeding defaults; negative and invalid inputs: repeated startup must not blindly recreate `profile-1`; boundary cases: empty store still gets seed data; unavailable dependencies: packaged Chromium is not needed because default seeding is a Local API startup and Profile Core record path; state transitions: empty store -> seeded, existing store -> preserved; rollback or cancellation: no deletion of existing records; error reporting: seed failures remain startup failures; observability: source and test evidence; real product-path effects: Desktop UI does not lose edits to seeded default profile after restart; module-specific requirements: Local API startup and Profile Core binding behavior.
- MP-076/A5: expected path: composition adapters call module constructors/validators before writing records and only serialize module-owned objects; negative and invalid inputs: invalid product objects are rejected by owning modules before persistence; boundary cases: Date fields revive correctly after restart; unavailable dependencies: packaged Chromium is not needed because ownership validation occurs in module constructors and repository adapters before browser launch; state transitions: serialized records deserialize back into module-owned shapes; rollback or cancellation: file-store test root is disposable; error reporting: repository errors surface to caller; observability: source tests and typecheck; real product-path effects: durable records support Local API behavior without changing module ownership; module-specific requirements: Automation API route coverage, Profile Core lifecycle state transitions and resource binding, Fingerprint Core schema defaults and migration impact, Browser Storage import export clear persistence isolation invalid input handling unavailable dependency feedback and sensitive-value redaction, Proxy Core proxy schema and binding behavior, Runtime Settings policy validation default behavior settings persistence and runtime integration limits, Desktop UI control inventory and click-level interaction matrix impact, Persistence Infrastructure read/write migration corruption handling repeated writes rollback and data integrity.

- MP-076/A6: expected path: create a Profile through the formal Desktop entry, close and reopen the application with the same configured data root, then inspect its bindings; negative and invalid inputs: no same-process or direct-service shortcut is accepted as that workflow; boundary cases: edited seed and non-default Profile; unavailable dependencies: native desktop pipe and browser access host are unavailable on current inventory; state transitions: UI create -> application restart -> visible persisted Profile; rollback or cancellation: isolated acceptance data and normal user close; error reporting: explicit missing desktop-control dependency; observability: formal UI observations and backend evidence kept distinct; real product-path effects: original Desktop persistence workflow; module-specific requirements: Desktop UI formal entry-point validation and Profile Core resource binding, with backend persistence covered separately.

Discoveries:

- MP-076/D1: Feedback audit record: claimed validation was prior Desktop UI real-actions validation for Profile create through Local API persistence within one running Local API process. User-reported failure is that a newly created Profile disappears after reopening the UI. Actual reproduction path by source inspection found `scripts/local-api/start-local-api.ts` creates a fresh `createMaskPilotApplication()` on startup, while `src/automation-api/composition.ts` uses in-memory repositories for Profiles, Fingerprints, Browser Storage references, Proxies, Runtime Settings, Diagnostics, runtime sessions, and generic persistence. Gap classification: implementation gap and test gap. Governance update needed: no, existing rules already require real product-path persistence validation and feedback audits. Product work resume condition: record this audit, then implement durable Local API persistence and restart validation before any completion claim.

- MP-076/D2: Current feedback/validation audit: claimed evidence in the old Validator summary treated composed-app recreation as real product-path persistence. Original user failure was a Profile disappearing after reopening Desktop. I3 actually exercises an in-process composed file-store fixture, not the formal Desktop workflow. Current actual API subprocess persistence exists and will be rechecked; the formal UI reproduction remains unavailable on current native control inventory. Gap classification: test/evidence-classification gap, with original implementation persistence repaired in the recorded code. Governance update needed: no, current authority/path-equivalence rules already require this distinction. Product work resume condition: API-scoped implementation/verification with actual process evidence and record reconciliation may proceed, while formal Desktop completion requires its actual entry and native interaction evidence.

Iterations:

- MP-076/I1: Planner gate by current agent. Current request is to fix reported Profile persistence loss after reopening the UI. Task classification: file changes yes; semantic impact yes; track required yes; reason is Local API, Profile Core resource binding, Persistence Infrastructure, and Desktop UI product-path behavior change. Affected modules are Automation API, Profile Core, Fingerprint Core, Browser Storage, Proxy Core, Runtime Settings, Persistence Infrastructure, Desktop UI, and Governance. Product path is Desktop UI Profile create through Local API to Profile Core and bound resources, then Local API restart and list. Planned validation types are source-only tests, fixture-backed file-store restart tests, and full repository validation; formal Electron validation is not required for the repository-level persistence fix unless the UI renderer behavior changes.
- MP-076/I2: Implementer gate by current agent. Added optional `persistenceRoot` support to `createMaskPilotApplication`, wired Profile, Fingerprint, Browser Storage, Proxy, and Runtime Settings repository adapters to Persistence Infrastructure file-store records, preserved in-memory behavior when no persistence root is configured, and changed Local API startup to use `appData/persistence` while seeding default `profile-1` only when it does not already exist.
- MP-076/I3: Validator gate by current agent. Added a fixture-backed restart test that creates `profile-persisted` with bound resources, recreates the composed app with the same persistence root, verifies the Profile and bindings are still listed, launches the reloaded Profile through the composed path, recreates the app a third time, and verifies the running status persisted. Added a Local API startup source test that checks durable app data and non-overwriting default seeding.
- MP-076/I4: Reviewer gate by current agent. Reviewed diff scope as Automation API composition, Local API startup, persistence restart tests, Local API source tests, and MP-076 task evidence. Confirmed Persistence Infrastructure remains a storage adapter, module-owned constructors and services still validate product records before persistence writes, Desktop UI renderer files were not changed, and no Browser Bridge, Browser Carriers, Runtime Adapter fingerprint execution, or Chromium design behavior changed.

- MP-076/I5: Planner refresh by current agent: continue the reported persistence task after completed documentation baseline work. File changes yes, semantic impact yes, track required yes because current validation classification, acceptance and task records change. Workspace checked after 3c36703, with only pre-existing untracked .idea-to-code/. Required governance, original feedback audit, API startup/composition tests, formal Desktop sidecar path and current live Cookie wiring read. Scope classification: expand the current acceptance to make the original Desktop restart goal explicit as A6 under the current path-equivalence rule, superseding the earlier I1 formal-UI waiver. No new product feature or UI code is planned. API metadata target: authenticated Local API -> Profile Core/resources -> file-store -> separate process restart. Formal target: actual Desktop create/reopen, currently unavailable because fresh cua inventory reports missing native pipe and browser access host. Validate current API persistence and edited-seed retention with isolated synthetic data, classify old composition evidence correctly, preserve historical implementation notes and keep the parent In Progress until A6 is verified. Required source-only/real product-path/API/manual/unverified types and sequential Validator/Reviewer/Closer gates are recorded before changes.

- MP-076/I6: Implementer reconciliation by current agent: added actual Local API subprocess restart/resource-content/edited-seed/snapshot CRUD regression coverage in the existing product-path test file, shared with MP-077. The original in-process file-store recreation remains supporting fixture evidence and its processId 1234 runtime stub is not native execution proof. A6 makes the original formal Desktop workflow explicit and remains dependent on the missing native control host. No Profile persistence implementation change is made under this reconciliation; the separate MP-077 snapshot mutation correction is tracked in that task. Current record remains Progress, not completed delivery.

- MP-076/I7: Validator by current agent: actual Local API metadata coverage passes in the 253-case repository/typecheck run (runtime/mp-077-snapshot-repository.log), including four real API cases and the new separate-process resource/edited-seed/snapshot CRUD checks. The resource test preserves full Fingerprint, Browser Storage, Proxy and Runtime Settings projections through two API restarts and retains the edited profile-1 name. Original I3 metadata recreation is fixture-only and its processId 1234 launch is mock-only, not native or formal UI evidence. The separate 14-case owned-Chromium suite also passes (runtime/mp-077-snapshot-native-product.log) without changing this API/UI distinction. A1 audit is current, A2-A4 backend behavior passes, A5 ownership review is supported by source checks, and A6 remains unverified because fresh cua inventory reports unavailable native pipe/browser host. Reviewer/Closer reconciliation is still required; no whole-task completion is claimed.

- Historical validation summary retained for provenance; superseded by I7 and current Validation dispositions. Its earlier composition test used a mocked runtime and is not formal Desktop evidence:

- MP-076/A1: Passed. The real product-path Local API and Profile Core audit recorded the user-reported UI artifact load result where a newly created Profile disappeared after reopening, the memory-only restart reproduction path, the implementation and test gap classification, and the no-governance-change resume condition in MP-076/D1.
- MP-076/A2: Passed. The real product-path Local API app data route produced a real ready marker value by reading Profile, Fingerprint, Browser Storage, Proxy, and Runtime Settings records back from the configured persistence root after application composition.
- MP-076/A3: Passed. The real product-path Local API and Profile Core restart route recorded output with the real ready marker value `profile-persisted` after recreating the composed application with the same persistence root, with its Fingerprint, Browser Storage, Proxy, and Runtime Settings bindings still available.
- MP-076/A4: Passed. The real product-path Local API startup route produced a real ready marker value where an existing `profile-1` record remained intact after repeated startup instead of being overwritten by default seeding.
- MP-076/A5: Passed. The real product-path Local API persistence route produced a real ready marker value from module-owned Profile Core and bound-resource records while Persistence Infrastructure only serialized and returned storage records without owning product validation.

- MP-076/I8: Reviewer by current agent: inspected original restart test, current four HTTP/process cases, source composition boundaries and the current diff. Original same-process composition/mock evidence did not prove Desktop reopen. Current tests assert exact bound resource values and edited seed retention across independent API processes; no native Cookie claim is based on metadata. Scope of this task update is evidence reconciliation, with no new persistence behavior attributed to MP-076. A6 remains uncovered because the native Desktop host is unavailable. No policy change is needed because current path-equivalence rules already prohibit the old classification.

- MP-076/I9: Closer by current agent: Reconciled current Planner I5, Implementer I6, Validator I7 and Reviewer I8 with the passing repository/API evidence. A1-A5 are mapped within source/API scope; A6 remains unverified on the unavailable native Desktop host. Keep In Progress. Commit intent ledger-only Progress in the shared snapshot implementation commit; no Desktop or whole-task completion is represented.

- MP-076/I10: Planner evidence refinement by current agent: continue this existing In Progress task, linked to MP-078/I19. File changes yes, semantic impact yes, track required yes because a test input and acceptance evidence meaning change. Review found the API metadata roundtrip case edits schema.hardware.cpuCores, an internal/UI name rather than the canonical Core concurrency field. The API roundtrip proves persisted arbitrary JSON contents, not the claimed change to the actual CPU configuration; it never proved native CPU behavior or formal Desktop reopening. Actual canonical API/native probe independently confirms concurrency 6 works. Gap classification: test input/evidence precision, with no new unknown-field rejection policy inferred. Governance update needed: no, current rules already require valid realistic inputs and scope-equivalent claims. Resume condition: replace this test with canonical concurrency input/assertion, rerun actual independent-process metadata persistence and retain A6's missing native Desktop dependency. No MP-076 product persistence code or schema behavior will change. Sequential Implementer/Validator/Reviewer/Closer Progress evidence remains required.

- MP-076/I11: Implementer by current agent: the existing actual API restart test now updates and asserts schema.hardware.concurrency=6, replacing the internal cpuCores key. This changes test validity and evidence only; no MP-076 persistence implementation, schema policy or UI code changed. Current typecheck and focused functional checks pass; actual metadata API restart validation and review remain required, with A6 still unverified on the missing formal Desktop host.

- MP-076/I12: Validator by current agent: full npm/typecheck regression passes 257 cases in runtime/mp-078-i19-repository.log, including five actual metadata API cases. The resource roundtrip case now writes canonical schema.hardware.concurrency=6 and verifies the actual field and all bound resource contents across two independent process restarts, retaining edited-seed and snapshot CRUD checks. The independent real native numeric case also observes concurrency 6, but that is MP-078/I19 behavior evidence, not a claim that this metadata test launches Chromium. Current A2-A4 API persistence evidence remains valid with corrected realistic input; source audit A1/A5 remains and A6 is still unverified because native Desktop control/rendering is unavailable. No formal UI completion or unknown-field schema policy is inferred.

- MP-076/I13: Reviewer by current agent: inspected the two-line input/assertion correction and actual restart test execution. It now changes the Core concurrency field and retains the exact independent-process resource comparisons. No persistence implementation, unknown-field schema rule, UI path or historical claim is silently expanded. Native numeric observations are separate MP-078 evidence; A6 still lacks the formal Desktop entry point.

- MP-076/I14: Closer by current agent: reconciled I10 Planner, I11 Implementer, I12 Validator and I13 Reviewer. Commit intent is validation Progress; canonical-input metadata API persistence coverage passes, but A6 remains unverified because native Desktop control/rendering is unavailable. Parent remains In Progress and this commit is not completed delivery.

Role Gates:

- Planner: Current agent I10 refreshes the canonical-input scope; I5 refreshes A1-A6, classification, original Desktop path and API supporting validation.
- Implementer: Current agent I11 corrects canonical concurrency test input; I6 reconciles historical/current persistence evidence; original implementation remains in I2.
- Validator: Current agent I7 and current I12 map actual API restart results to A2-A4 and source evidence to A1/A5; I12 corrects the CPU field input and retains A6 as unverified.
- Reviewer: Current agent I13 reviews the canonical-input correction; I8 reviews scope, resource contents, process independence, boundaries and missing formal UI coverage.
- Closer: Current agent I14 refreshes validation Progress and missing A6; I9 reconciles the evidence for Progress only; missing formal Desktop acceptance prevents Done.

Risks:

- MP-076/R1: Persisting Profiles alone is insufficient because launch also needs bound Fingerprint, Browser Storage, Proxy, and Runtime Settings records after restart.
- MP-076/R2: Re-seeding default data on every Local API start can overwrite user edits if startup does not first check for an existing default profile.

Residual Risks:

- MP-076/RR1: Historical-data limitation remains because Profiles created before this fix existed only inside a previous Local API process memory space and cannot be recovered unless they were recorded elsewhere; the fix persists new and subsequently loaded records under `MASKPILOT_APP_DATA/persistence`.

Validation:

- MP-076/A1: Passed, source-only audit record D2 distinguishes original mocked composition evidence from the reported Desktop reopen failure.
- MP-076/A2: Passed, real product-path Local API file-store creation and reload in four metadata HTTP cases in runtime/mp-077-snapshot-repository.log.
- MP-076/A3: Passed for the API target, real product-path independent sidecar restarts preserve exact Profile and Fingerprint, Browser Storage, Proxy and Runtime Settings contents; formal Desktop reopening is tracked separately by A6.
- MP-076/A4: Passed, real product-path edited profile-1 survives two independent Local API process restarts.
- MP-076/A5: Passed, source-only boundary review and typecheck retain module-owned validation and generic Persistence Infrastructure serialization.
- MP-076/A6: Unverified, native Desktop control pipe and browser host are unavailable; no formal create/reopen click validation is claimed.

Unverified Items:

- MP-076/A6: Formal Desktop create/reopen path cannot be exercised because native Desktop control pipe and browser host are unavailable. Independent API restarts support metadata durability but do not satisfy this criterion.

Follow-up Tasks:

- MP-076/F1: Run formal Desktop create/reopen with realistic inputs and the same app data root when native control access returns, then reconcile A6 before Done.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(bridge): preserve native hardware numeric precision MP-078 (Progress)` (type: validation; Progress, canonical input coverage only, formal Desktop A6 remains unverified).

- `fix(local-api): persist state and desktop UI flows MP-076 MP-077` (type: implementation)
- `fix(storage): guard snapshot ownership MP-077 (Progress)` (type: ledger-only; Progress, parent remains In Progress for formal Desktop acceptance).


### MP-078 Advance fingerprint runtime evidence one item at a time

Status: In Progress

Primary Module: Diagnostics Center

Affected Modules:

- Fingerprint Core
- Browser Bridge
- Browser Carriers
- Runtime Adapter
- Diagnostics Center
- Runtime Settings
- Governance

Source:

- Maintainer approved splitting the remaining fingerprint work into five separate implementation and validation items, committing each completed item before moving to the next, and skipping items that require maintainer-provided dependencies.

Goal:

Advance remaining fingerprint runtime work one acceptance-linked item at a time: collect and reconcile product evidence, repair reproduced native/data-flow defects, maintain source/build/package integrity and context propagation, and collect endpoint-backed network evidence where dependencies exist. Keep unsupported surface, window and endpoint work explicit instead of claiming completion from prepared configuration.

Acceptance:

- MP-078/A1: Item 1 records and validates MaskPilot Chromium real fingerprint diagnostics through the product runtime when the local product executable is available, or records the concrete missing dependency without blocking later items.
- MP-078/A2: Item 2 reconciles Fingerprint Core surface acceptance states from partial/diagnostic-only to passed, failed, or unverified only where current evidence justifies the status.
- MP-078/A3: Item 3 records Chromium patch apply, build, package, and runtime evidence from the configured Chromium source/build paths, or records concrete missing artifacts.
- MP-078/A4: Item 4 records worker, shared worker, service worker, iframe, and worklet propagation observations where the current runtime can provide them, with unsupported contexts explicitly labeled.
- MP-078/A5: Item 5 records endpoint-backed WebRTC, proxy, DNS, TLS, HTTP, and network-exit evidence where endpoints are locally available, or records concrete missing endpoint dependencies.
- MP-078/A6: Profile-configured GPU vendor/renderer reaches the standard unmasked WebGL1/WebGL2 parameters in applicable page/frame/worker contexts, preserves native masked strings and extension/error/context-loss semantics, and remains isolated and persistent across Profile launches. Raw worker Canvas observations establish only the configured consistency actually exercised.
- MP-078/A7: Stable Canvas noise produces coherent decoded pixels across supported 8-bit RGBA readback and lossless PNG export paths in page/frame/worker contexts, including main-thread asynchronous export, without mutating the source canvas or applying noise twice. Off mode, native encoding errors, empty/tainted canvases and encoder/context cleanup retain their native behavior. Lossy codec output is not required to be pixel-identical to PNG.
- MP-078/A8: Patch worktree verification evaluates the ordered queue against a private snapshot of affected worktree files, in the requested direction, without modifying the external worktree or real index. Overlapping valid patches must pass; missing/conflicting input must fail with the patch named and temporary state cleaned up. Reconcile the historical checkout-drift claim only from this corrected verification.

- MP-078/A9: Existing logical screen width/height/DPR reach native screen metadata, device media queries and native launch rendering through separate policy-checked screen/window requirements. Normal content viewport/layout/resizing remain native; two Profiles, ordinary/new/frame contexts, portrait/fractional scale, immutable running configuration, numeric/error boundaries, diagnostics and source/build/package integrity have actual evidence.

Validation Matrix:

- MP-078/A1: expected path: run the MaskPilot Chromium product executable configured by Runtime Settings through the existing fingerprint runtime diagnostics script; negative and invalid inputs: missing product executable or broken CDP startup must be recorded as unavailable instead of treated as pass; boundary cases: page and iframe observations must stay separate from worker observations; unavailable dependencies: local Chromium source/build/product executable paths are read from ignored local config and not committed; state transitions: unverified product-runtime facts become observed runtime evidence or concrete unavailable records; rollback or cancellation: diagnostics use temporary user data and clean up after runtime exit; error reporting: runtime verification failure prints stderr excerpt and failing observable; observability: product runtime output names userAgent, headers, timezone, contexts, canvas, fonts, WebGL, and worker evidence where enabled; real product-path effects: MaskPilot-owned Chromium runtime evidence can advance fingerprint acceptance while non-product browsers cannot; module-specific requirements: Fingerprint Core schema and browser-observable diagnostics plan, Browser Bridge ExecutionPlan expectations, Browser Carriers carrier application evidence and diagnostic-only status, Runtime Adapter product executable path handling, Diagnostics Center observed evidence and acceptance summary.
- MP-078/A2: expected path: compare Fingerprint Core surface registry, fingerprint implementation matrix, Browser Bridge mapping, carrier inventory, and diagnostics evidence; negative and invalid inputs: no surface is marked closed from planned configuration alone; boundary cases: diagnostic-only and config-only surfaces remain explicitly labeled; unavailable dependencies: missing runtime or endpoint evidence keeps a surface unverified rather than passed; state transitions: partial surfaces move only to evidence-supported states; rollback or cancellation: status changes are documentation and schema-record changes only; error reporting: mismatched source and matrix states fail tests; observability: source tests inspect surface IDs, states, reopen conditions, and diagnostics expectations; real product-path effects: reconciled states clarify which browser-observable fingerprint behavior is accepted by product evidence; module-specific requirements: Fingerprint Core schema defaults invalid fields coherence rules migration impact Browser Bridge mapping expectations and browser-observable diagnostics plan, Browser Bridge owned input mapping and carrier selection, Browser Carriers diagnostic-only status and reopen conditions, Diagnostics Center evidence source separation.
- MP-078/A3: expected path: run patch verification, apply/build/package/runtime verification against configured Chromium source/build paths; negative and invalid inputs: patch conflicts, missing build output, or package failures remain unverified with exact artifact names; boundary cases: clean-index patch verification is not the same as worktree apply or runtime evidence; unavailable dependencies: local Chromium checkout, depot tools, build output, and package dist are local dependencies; state transitions: patchset metadata evidence becomes apply/build/runtime evidence when commands pass; rollback or cancellation: patch checks must not destructively reset the Chromium checkout; error reporting: failing patch or build command names the patch, GN/Ninja output, or missing executable; observability: command output records clean-index apply, build output, package path, and runtime marker; real product-path effects: Chromium-source carriers can only advance acceptance when MaskPilot Chromium build and runtime evidence exist; module-specific requirements: Browser Carriers runtime-level versus Chromium-source-level classification, carrier application evidence, diagnostics evidence and reopen conditions, Runtime Adapter launch arguments profile directory process state and product executable path handling, Diagnostics Center planned configuration carrier evidence observed evidence and acceptance summary.
- MP-078/A4: expected path: collect context propagation observations from page, iframe, dedicated worker, shared worker, service worker, and worklet contexts; negative and invalid inputs: unsupported contexts must not be counted as passed; boundary cases: worker evidence can be partial by context and observable; unavailable dependencies: contexts unavailable in headless product runtime are recorded with concrete browser capability reasons; state transitions: evidence-gated contexts move to observed pass, fail, or unverified per context; rollback or cancellation: temporary pages, workers, and registrations are removed after validation; error reporting: failed context reports context name and observable; observability: diagnostics output lists context names and observed values; real product-path effects: product runtime context evidence validates cross-context fingerprint propagation; module-specific requirements: Fingerprint Core browser-observable diagnostics plan, Browser Bridge ExecutionPlan context propagation mapping, Browser Carriers runtime-level versus Chromium-source-level evidence and reopen conditions, Runtime Adapter process state and cleanup, Diagnostics Center observed evidence and evidence source separation.
- MP-078/A5: expected path: collect endpoint-backed WebRTC, proxy, DNS, TLS, HTTP header, and network-exit evidence through the product runtime where endpoints are configured; negative and invalid inputs: dead endpoints or missing proxies must produce failure or unavailable records, not pass; boundary cases: proxy configuration evidence does not prove browser network exit without endpoint observations; unavailable dependencies: public or private diagnostic endpoints, proxy credentials, or network permissions may be missing and must be recorded concretely; state transitions: diagnostic-only network surfaces move only when endpoint-backed evidence exists; rollback or cancellation: no proxy secrets or endpoint credentials are committed; error reporting: endpoint failures name the failed evidence type; observability: diagnostics output records ICE candidates, exit IP, HTTP headers, DNS/TLS/QUIC evidence where available; real product-path effects: endpoint-backed network evidence is required before network identity moves beyond diagnostic-only; module-specific requirements: Proxy Core proxy schema check behavior binding behavior unavailable proxy handling and browser network exit evidence, Browser Bridge carrier selection and failure handling, Browser Carriers proxy carrier diagnostics evidence, Runtime Adapter launch arguments and product executable path handling, Diagnostics Center network evidence and acceptance summary.
- MP-078/A6: expected path: Profile Core launch through Bridge plan and native carrier configuration produces configured unmasked GPU strings in WebGL1/WebGL2 across applicable page frame and worker contexts; negative and invalid inputs: disabled debug extension and unknown enums preserve null plus INVALID_ENUM rather than expose configured values; boundary cases: masked browser strings remain native and lost contexts return null; unavailable dependencies: absent WebGL or debug extensions produce explicit unavailable observations rather than synthetic configured values; state transitions: settings survive Stop/relaunch and independent Profiles retain distinct native graphics identity; rollback or cancellation: isolated workers and contexts close and no user Chromium checkout reset is permitted; error reporting: native mismatches identify the context and observable without publishing machine GPU details; observability: raw native observations and plan-to-native parameter keys are separate evidence; real product-path effects: actual Local API Profile launch reaches MaskPilot Chromium page and worker graphics APIs; module-specific requirements: Fingerprint Core schema defaults validation coherence migration and diagnostics expectations, Browser Bridge input mapping and carrier selection, Browser Carriers native parameter execution extension guards and reopen conditions, Runtime Adapter executable launch arguments owned profile directories process state shutdown and cleanup, Diagnostics Center raw versus expected values and capability-specific evidence, Governance complete behavior matrix and progress versus closeout evidence.
- MP-078/A7: expected path: one configured stable-noise transformation feeds supported readback and PNG toDataURL toBlob and OffscreenCanvas convertToBlob paths; negative and invalid inputs: empty canvas and tainted-canvas failures remain native and malformed diagnostic PNG bytes cannot count as pixel evidence; boundary cases: RGBA/BGRA 8-bit layout alpha and clipping are handled explicitly while other encoding formats remain outside bit-exact PNG comparison; unavailable dependencies: unavailable canvas or unsupported diagnostic image format remains explicit rather than filled from expectations; state transitions: repeated export is stable and off mode and distinct Profile settings remain isolated after relaunch; rollback or cancellation: source pixels are not overwritten and removed contexts or disposed encoders release private encoding buffers; error reporting: encoding and pixel mismatches identify the route and scope; observability: decoded controlled PNG pixels are compared with independent browser readback rather than equating arbitrary PNG hashes; real product-path effects: Local API-owned MaskPilot Chromium performs native lossless export in page frame and worker contexts; module-specific requirements: Fingerprint Core existing Canvas policy validation defaults and migration, Browser Bridge owned noise intent mapping, Browser Carriers shared native pixel preparation exact-once application allocation lifetime and codec boundaries, Runtime Adapter process cleanup and product executable provenance, Diagnostics Center raw encoding versus expected pixels and unavailable-format evidence, Governance acceptance matrix and regression coverage.
- MP-078/A8: expected path: sequential forward/reverse apply on a private affected-file index; negative and invalid inputs: conflicting hunk missing patch/config and invalid queue fail explicitly; boundary cases: overlapping edits additions deletions ignored files and names with spaces retain accurate snapshot semantics; unavailable dependencies: missing Git/source checkout is an error, not pass; state transitions: simulated queue changes remain private; rollback or cancellation: real index/worktree and caller index configuration remain unchanged and temporary index/lock files are removed on success/failure; error reporting: first failing patch is named; observability: fixture assertions compare contents/index hashes and actual configured queue output; real product-path effects: this targets the existing Chromium verification CLI, not Desktop UI or new browser behavior; module-specific requirements: Browser Carriers ordered patch evidence and nondestructive external source verification, Governance truthful acceptance and checkout-state classification.

- MP-078/A9: expected path: Local API updates existing display fields and Profile launch maps native screen/window requirements into owned Chromium; negative and invalid inputs: unsupported numeric shapes and conflicting scale flags reject without a running browser or leaked config; boundary cases: early screen identity versus settled geometry, portrait/landscape and DPR 1/2/1.25, absent or invalid raw native config; unavailable dependencies: configured source/build/package exist while formal Desktop window-control remains separately unavailable; state transitions: edited expected display differs from unchanged running native values and applies after normal Stop/relaunch; rollback or cancellation: failed launch removes generated config and patch checks preserve external source/index; error reporting: failed launch returns explicit HTTP status and native parser invalid input retains native values without an application claim; observability: isolated diagnostic expected/actual rows, native server snapshots, device media queries and PNG backing dimensions; real product-path effects: actual Local API -> Profile Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter -> packaged MaskPilot Chromium, plus a separately named native parser supporting path; module-specific requirements: Fingerprint Core screen field coherence and diagnostics, Browser Bridge ExecutionPlan and carrier selection, Browser Carriers native application evidence, Runtime Adapter arguments/profile directory/process state/shutdown/path handling, Runtime Settings argument filtering, Diagnostics Center comparison/provenance, Governance direct loopback validation.

Discoveries:

- MP-078/D1: Planner preflight by current agent. Current request is to execute the five fingerprint evidence items sequentially, commit each completed item independently, and skip items that require maintainer-only confirmation or unavailable local dependencies. Task classification: file changes yes; semantic impact yes; track required yes because the work changes fingerprint diagnostics evidence, Browser Bridge/Carrier validation state, Runtime Adapter/runtime evidence, and task acceptance records. Affected product path is Profile-bound Fingerprint Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter -> MaskPilot Chromium -> Diagnostics Center. Planned validation types are real product-path when local product Chromium dependencies exist, source-only and governance validation for records/tests, and unverified records for missing external endpoints or artifacts.
- MP-078/D2: Local preflight found `config/chromium/chromium-paths.local.json` present and ignored by Git, with existing local Chromium source, build output, `chrome.exe`, depot tools, and `browser/chromium/patchsets/chromium-122` paths. Item 1 can proceed against the configured MaskPilot Chromium build without asking the maintainer for paths.
- MP-078/D3: Item 1 runtime diagnostics discovery: MaskPilot Chromium product executable at the configured local build path produced product-runtime observations for UA, UA-CH, Accept-Language, timezone, page, iframe, dedicated worker, service worker, canvas readback, canvas float, WebGL, and native font behavior. AudioWorklet returned `AudioWorklet navigator unavailable`, which is a concrete context result for MP-078/A4 rather than an MP-078/A1 blocker.
- MP-078/D4: Item 2 surface reconciliation discovery: current evidence supports marking `identity.ua-client-hints` and `locale.time` as passed because product-runtime diagnostics observed UA, UA-CH, request headers, language, timezone, and Date offsets. The remaining surfaces stay unverified because display lacks screen/viewport/DPR/headful evidence, graphics lacks WebGPU and OfflineAudioContext evidence, font-text lacks ClientRects/DOMRect/text metrics evidence, media lacks plugin/PDF/media/speech/permission/high-signal observations, network lacks endpoint-backed evidence, context propagation lacks shared worker and worklet evidence, and automation lacks side-channel observations.
- MP-078/D5: Historical item 3 observation: clean-index patch verification passed for all 11 Chromium 122 patch files. Worktree forward verification failed because MaskPilot component files already existed, and the old independent reverse checks failed at patch 0009. The original inference of a non-fully-applied checkout is withdrawn by I12/V8: sequential snapshot reversal now passes all 11 patches without changing source files/index. The historical build/package/runtime checks passed; I11/V7 supplies the later changed-native build and runtime evidence.
- MP-078/D6: Item 4 context propagation discovery: the runtime verifier now serves and collects `/shared-worker.js` in addition to page, iframe, dedicated worker, service worker, and AudioWorklet probes. Product runtime validation observed contexts `iframe`, `worker`, and `sharedWorker`, and service worker evidence matched the configured UA, platform, language, timezone, Client Hints, and hardware values. AudioWorklet remains explicitly unavailable for navigator evidence with `AudioWorklet navigator unavailable`.
- MP-078/D7: Item 5 endpoint discovery found only generic `http_proxy` and `https_proxy` environment variables and no MaskPilot-specific STUN, TURN, WebRTC, DNS, TLS, QUIC, diagnostic endpoint, or network-exit configuration. Existing code contains Local API/Proxy Core HTTP exit-IP checking through endpoint-backed proxy checks, but the current environment does not provide the broader endpoint set required to validate WebRTC ICE candidates, DNS resolver behavior, TLS/ALPN, QUIC, or product-browser egress for `network.identity`.

- MP-078/D8: Current-task scope classification: switch from the MP-081 Progress checkpoint to continuing existing MP-078/A2 and MP-078/A4 fingerprint evidence work. File changes yes, semantic impact yes, track required yes because diagnostics and acceptance metadata change. Workspace is clean except unrelated .idea-to-code history; required governance and relevant verifier/Core/matrix/design/tests were reviewed. W3C Web Audio and HTML WorkletGlobalScope definitions, plus the configured owned Chromium AudioWorkletGlobalScope IDL, define no navigator member. The current verifier returns early when navigator is absent and therefore hides independently exposed Intl/Date evidence; the registry incorrectly requires worklet navigator evidence. Correct that source-grounded diagnostic requirement without adding a nonstandard navigator or altering spoofing behavior. Raw observations belong to diagnostics support, Fingerprint Core owns capability metadata, and Browser Bridge/Carriers contracts remain unchanged. Product verification uses owned headless Chromium and an actual Local API Profile path; formal headful validation remains separately unavailable under MP-081. Current agent performs role gates sequentially, with real product-path, fixture-only and source-only evidence named separately.

- MP-078/D9: I11 real product exploration confirmed a carrier mapping defect under a normal Local API-launched Profile configured with distinct test GPU values. Page, DedicatedWorker and SharedWorker all expose WebGL1/WebGL2, but configured values appear in masked VENDOR/RENDERER while standard debug-extension unmasked vendor/renderer do not match. The same contexts show stable configured Canvas RGBA; raw machine-specific strings stay in ignored runtime/mp-078-graphics-before.json. Khronos defines unmasked values as driver identity, and the existing native patch supports those enums. Explicit scope expansion: add A6 to correct native carrier parameter mapping and verify extension/error/context-loss boundaries before acceptance, rather than claiming the diagnostic-only plan already fixed runtime behavior. Source review also finds the native override occurs before extension-specific switch validation, so enabling unmasked configuration requires a red/green disabled-extension regression check and any proven native guard correction. No new product schema or carrier mechanism is needed; preserve all unrelated external Chromium checkout edits.

- MP-078/D10: I11 red/green evidence: the new actual Profile test first rejected incorrect GPU identity and changed masked strings in both WebGL versions. After the plan-to-native mapping correction, GPU values and native masked strings match, but the same real product test still exits 1 because both versions return configured unmasked values before WEBGL_debug_renderer_info is enabled. The compiled native override precedes the existing extension switch guard. Correct only that confirmed guard in the owned patch and matching configured source hunk, preserving the existing early context-loss check and fallback error handling. Neither red run is passing evidence; a rebuilt and repackaged product must pass the full behavior matrix before local acceptance.

- MP-078/D11: The guarded native build succeeded in 11 local steps and its packaged DLL hash matches the build. Actual product tests now pass GPU identity and extension/error/context-loss checks but expose different page/worker PNG hashes. Hash differences alone were not classified as a defect: bounded PNG decompression of the controlled 1x1 RGBA8 artifacts proves page/frame toBlob encode [0,0,0,255] while readback is [1,0,0,255]; dedicated/shared worker PNG pixels and readback both equal [1,0,0,255]. Source inspection confirms progressive main-thread CanvasAsyncBlobCreator encoding uses src_data_ directly, bypassing the existing ImageDataBuffer noise helper used by worker encoding. Explicit scope expansion: A7 repairs this real lossless-export inconsistency and replaces overstrict cross-API byte-hash inference with decoded-pixel evidence. No JPEG/WebP bit-exact requirement is invented.

- MP-078/D12: Independent standard createImageBitmap plus WebGL readPixels decoding confirms the compressed-byte inspection and adds a second concrete defect: page/frame toDataURL pixels are [0,0,1,255] while readback is [1,0,0,255]. The existing encoding helper perturbs byte zero without normalizing BGRA versus RGBA. Window OffscreenCanvas asynchronous PNG also omits noise, while worker OffscreenCanvas PNG is coherent. Refine A7 implementation to normalize supported 8-bit pixels to private unpremultiplied RGBA before perturbation and reuse the same helper in progressive encoding, with existing SkImage ownership and a preparation state preventing repeated initialization from applying noise twice. Use browser image decoding and independent WebGL pixel reads instead of building a general image codec or accepting byte-hash differences as proof. Keep the configured source's unrelated edits and native image/export error paths unchanged.

Iterations:

- MP-078/I1: Planner gate by current agent recorded before product edits.
- MP-078/I2: Validator gate for item 1 by current agent. Ran the configured MaskPilot Chromium product executable through `npm run chromium:verify-runtime -- -CanvasNative -CanvasFloat -WebGlNative -FontsNative -WorkerNative` and captured product-runtime fingerprint observations.
- MP-078/I3: Implementer gate for item 2 by current agent. Updated Fingerprint Core surface acceptance state type and current surface records from partial/diagnostic-only states to evidence-backed `passed` or `unverified`, synchronized `fingerprint-implementation-matrix.md`, and added source tests that assert code and matrix state alignment.
- MP-078/I4: Validator gate for item 2 by current agent. `npm test` passed with 209 tests after surface-state reconciliation; `npm run typecheck` was included in the test run and passed. `git diff --check` passed.
- MP-078/I5: Validator gate for item 3 by current agent. Ran Chromium patch verification, build, package, and product runtime verification. No product code changes were needed for item 3 because the configured local Chromium source/build/package scripts already existed.
- MP-078/I6: Implementer gate for item 4 by current agent. Added SharedWorker diagnostics to `scripts/chromium/verify-runtime.mjs`, added source-test coverage for worker propagation probes, and narrowed the context propagation reopen condition in Fingerprint Core and the fingerprint implementation matrix.
- MP-078/I7: Validator gate for item 4 by current agent. `node --test tests\chromium-source-assets.test.mjs tests\fingerprint-surface-closure.test.mjs`, `npm run typecheck`, and `npm run chromium:verify-runtime -- -WorkerNative` passed after shared worker propagation evidence was added.
- MP-078/I8: Validator gate for item 5 by current agent. Inspected local endpoint configuration and relevant network diagnostics code paths. No product code change was made because complete endpoint-backed WebRTC, DNS, TLS, QUIC, and browser-exit evidence requires maintainer-provided diagnostic endpoints or proxy/network credentials that are not locally configured.
- MP-078/I9: Reviewer gate for item 5 by current agent. Confirmed that existing HTTP exit-IP support is useful supporting evidence but cannot be stretched into WebRTC, DNS, TLS, QUIC, or real product-browser network identity acceptance; `network.identity` therefore remains `unverified` until endpoint-backed observations exist.

- MP-078/I10: Planner by current agent before edits: map this local execution item to MP-078/A2 and MP-078/A4. Extract a serializable raw Worklet snapshot into a reusable Chromium diagnostic helper; classify absent navigator as not applicable for this standard global scope, preserve per-field errors and continue observing available Intl/Date and native audio timing fields. Compare exposed locale/time values against configured expectations, so a real mismatch still fails. Reuse the same raw probe in an actual Local API-launched product Profile test, add fixture-only cases for standard absence, available fields and throwing getters, and synchronize the existing fingerprint matrix, Core reopen condition and bridge diagnostics design. Keep the broad context surface unverified unless all applicable observations justify a narrower state. No new schema, runtime carrier, global task, engineering document or UI workflow is introduced. Required gates after implementation: Validator with actual native/Local API observations, Reviewer of applicability and false-pass risks, then Closer for this local item only.

- MP-078/I10: Implementer by current agent: added scripts/chromium/worklet-observation.mjs with a self-contained serialized raw probe and capability-specific comparison, reused by the native verifier and actual Local API Profile test. Missing navigator is notApplicable; exposed Intl/Date fields remain observable and mismatch-checked, native sample/timing fields are validated, and throwing reads remain per-field unavailable. Added functional VM fixtures rather than only source-string checks, plus an actual OfflineAudioContext Worklet under the product Profile without audio playback or permission changes. Updated Core/matrix reopen conditions to remove the nonexistent navigator requirement while retaining the existing worker-graphics evidence gap, and synchronized bridge diagnostic expectations. Development probes observed coherent Worklet time in native New York and Local API Paris configurations; those runs guide the subsequent Validator gate and do not replace its independent regression work.

- MP-078/I10: Validator by current agent after the Implementer record: npm test passed 229 tests with production typecheck in runtime/mp-078-i10-tests.log. Fixture-only execution covers serialized probe independence, standard navigator absence, preserved zero timing, throwing/absent getters, no API creation, actual mismatch detection and invalid audio timing. Real product-path native verification with CanvasNative/CanvasFloat/WebGlNative/FontsNative/WorkerNative returned status ok in runtime/mp-078-i10-native.log: AudioWorkletGlobalScope exposes no navigator, but Intl/Date show America/New_York and winter/summer offsets 300/240, sampleRate 48000 and valid native timing, with empty unavailable fields. Real product-path Local API -> Profile Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter -> MaskPilot Chromium produced Europe/Paris and -60/-120 in an actual OfflineAudioContext Worklet; the four product-runtime cases passed with zero skips in runtime/mp-078-i10-product.log, including Cookie persistence/isolation and separate positive/negative public-network checks. These observations map to MP-078/A2 and MP-078/A4 without claiming full worker graphics coverage.

- MP-078/I10: Reviewer by current agent: reviewed raw probe serialization, independent per-field getters, absence classification, capability-specific comparisons, fixture counterexamples, native scope provenance and actual Profile launch provenance. Navigator absence is expected for this scope; it no longer prevents time observations or causes a fabricated implementation requirement. Available mismatches and invalid timing still reject. The controlled OfflineAudioContext probe requests no device permission or audible playback and does not alter the read-only live Diagnose implementation. Core and matrix retain unverified context graphics coverage already required by the existing dedicated/shared-worker capability scheme. No schema field, Bridge mapping, carrier implementation, product native patch or top-level module is added.

- MP-078/I10: Closer by current agent: reconciled this local item's Planner, Implementer, Validator and Reviewer evidence for MP-078/A2 and MP-078/A4. The applicability correction and exposed Worklet observations are accepted; no unverified item remains within this bounded local correction. The parent remains In Progress because broader context/surface evidence, external patch-queue drift and endpoint-backed network evidence are unresolved. Commit intent is implementation/validation Progress for the parent, not its Done closeout. Existing public-network proxy evidence from MP-081 narrows the network dependency but does not prove DNS/TLS/QUIC/WebRTC behavior.

- MP-078/I11: Planner exploration by current agent: continue MP-078/A2 and MP-078/A4 with the existing worker graphics evidence requirement, after I10 was committed. File changes yes for the ledger and diagnostic validation, semantic impact yes, tracking remains required. Workspace is clean except unrelated .idea-to-code history. Read Fingerprint Core graphics fields, Context Propagation Bridge expected graphics, native parameter patch, plan-to-native translation and existing tests. Khronos distinguishes masked browser strings from unmasked driver identity; the native patch supports both enums, while current plan translation sets VENDOR/RENDERER only. This is a candidate mismatch, not yet a confirmed implementation defect. First collect raw page and dedicated/shared-worker WebGL1/WebGL2/Canvas observations under an actual isolated Local API Profile configured with distinct test GPU values. Keep physical device details in ignored local artifacts. If observations confirm a behavior defect, explicitly expand parent acceptance and the implementation plan before changing carriers. No UI, native source checkout or product schema change is authorized by this exploration alone. Validation types: real product-path observations, fixture-only capability/error cases and source-only contract review; current agent will record all role gates for any confirmed execution item.

- MP-078/I11: Planner implementation refinement by current agent after D9: map the confirmed fix to MP-078/A6 plus evidence updates under MP-078/A2 and MP-078/A4. Translate existing Bridge GPU values to UNMASKED_VENDOR_WEBGL/UNMASKED_RENDERER_WEBGL, add a reusable raw page/worker graphics probe and functional fixtures, and exercise actual page/frame/dedicated/shared contexts plus two Profile values, Stop/relaunch and persisted settings. Test reads before enabling the extension, unknown enums and context loss before accepting the mapping; if the currently compiled native override bypasses those semantics, repair the existing owned native patch and only its matching local source hunk, rebuild/package the owned product and repeat actual tests. Inspect the exact source/diff and configured build/package scripts first; never reset the external checkout or replace unrelated files. Keep unsupported capabilities explicit and broader surface states unverified where observations are still missing. Required subsequent gates are Implementer, actual native/product Validator, boundary/regression Reviewer and local Closer; parent progress commits must not claim its full task Done.

- MP-078/I11: Implementer by current agent: corrected src/browser-carriers/chromium-runtime-config.ts to select existing unmasked GPU parameter keys, retained schema version/data and native masked browser strings, and added the confirmed extension-enabled guard to the existing 0006 native patch. The configured local source replacement matched exactly one owned getParameter hunk; all other source bytes were preserved with an ignored before-copy and hashes. Added scripts/chromium/graphics-observation.mjs with raw page/OffscreenCanvas reads, pre-extension and invalid-enum results, WebGL1/WebGL2 identities, context loss, repeated Canvas reads and encoding hashes. The new real Local API graphics test covers page/frame/dedicated/shared contexts, two Profile configurations and persisted Stop/restart/relaunch. Reused the raw graphics probe in native dedicated/shared/service-worker diagnostics and updated native verifier GPU semantics, package command coverage, Core field description, matrix and bridge design. Ten fixture/source checks and all 11 clean-index patch applies pass during implementation. Offline compilation has produced the changed C++ object and library and is linking the product; rebuilt/package real-product validation remains required before acceptance.

- MP-078/I11: Planner refinement after D11: include MP-078/A7 as a dependency of this same graphics execution item. Expose one shared native encoding-pixmap preparation helper from the existing ImageDataBuffer carrier implementation and call it from the progressive encoder path, retaining private pixel ownership and an exact-once preparation state across idle/fallback initialization. Preserve the worker/background encode paths and original canvas data. Inspect and test 8-bit RGBA/BGRA and alpha handling rather than assuming byte order. Verify each configured source file against the expected existing patch baseline before editing and regenerate only owned patch sections; preserve all unrelated checkout data. Extend raw probes to collect supported lossless export routes and decode bounded controlled PNG pixels independently. Cover stable/off, repeatability, empty/tainted input and context disposal, then rebuild/package and rerun the combined GPU/Canvas matrix. Earlier hash-only assertions are diagnostic experiments, not acceptance proof. Required Validator/Reviewer/Closer gates must be refreshed after this implementation refinement.

- MP-078/I11: Implementer Canvas refinement by current agent: verified all four touched configured source files against upstream HEAD plus the existing owned ImageDataBuffer patch using a temporary index; the real index stayed byte-identical and before-copies were retained locally. Regenerated only the owned 0008 patch sections. The shared helper normalizes supported 8-bit RGBA/BGRA to private unpremultiplied RGBA, then perturbs the correct channel; progressive encoding retains the prepared pixels through the existing SkImage owner and prepares once, while worker/background encoding reuses the same helper. Original canvas pixels remain untouched. Native changed ranges were clang-formatted and the offline build succeeded in 23 local steps. Browser probes now decode each PNG through standard createImageBitmap plus independent WebGL pixel readback, check each route's repeatability, and no longer require arbitrary cross-route PNG bytes to match. Removed duplicate Canvas readers and hardcoded hash-as-enforcement assertions from the native verifier. Added actual stable/off Profile, color/alpha/clipping, empty/tainted input, malformed image, MIME fallback, lossy-format preservation and removed-context checks. The acceptance owner now explicitly rejects encoded-hash-only noise proof. Ten targeted fixture/source checks pass; rebuilt-package product and native validation is next, with no completion claim yet.

- MP-078/I11: Validator by current agent, performed after the final native rebuild/package: real product-path `npm run test:product-runtime` passed all five cases with zero skips (runtime/mp-078-i11-final-product.log), covering actual Profile-owned Chromium GPU/Canvas across page, iframe, dedicated/shared workers; two configurations; persisted relaunch; decoded PNG/readback coherence; alpha/clipping; empty/tainted input; MIME fallback; lossy codec preservation; and removed-context cleanup. The same run also passed live Cookie isolation/persistence, current-page diagnostics, bad-proxy failure and approved-proxy public HTTPS HTTP 200. Native runtime observation `npm run chromium:verify-runtime -- -CanvasNative -CanvasFloat -WebGlNative -FontsNative -WorkerNative` returned status ok (runtime/mp-078-i11-final-native.log), including applicable service-worker graphics. Source-only all 11 clean-index patch applications pass (runtime/mp-078-i11-final-patches.log); fixture-only/source-only/typecheck `npm test` passed 231 tests (runtime/mp-078-i11-acceptance-tests.log), after correcting the documentation wording check failure. Offline native build passed 23 local steps and packaged chrome.dll matched the build hash. MP-078/A6 and MP-078/A7 map to this actual graphics matrix; A3 maps to build/package/patch evidence; A2/A4 map to context-specific source/matrix reconciliation. No item within I11 is unverified. Formal Desktop UI, context display/capabilities, WebGPU, audio fingerprint and endpoint-backed network identity remain outside this bounded item's validation and unverified under their parent tasks.

- MP-078/I11: Reviewer by current agent after Validator evidence: reviewed complete owned patch/config/probe/test/document diffs. Core retains data ownership and unchanged schema version; native translation remains in Browser Carriers and no API, UI or Bridge bypass was introduced. Verified the unmasked override follows extension enablement and context-loss checks. Reviewed private encoding allocation, RGBA/BGRA conversion, existing SkImage lifetime, retries and fallback routes for source mutation or double application. Actual tests cover the changed user-observable pixels, rather than only matching configured JSON or hashes. Independent PNG decode uses ImageBitmap/WebGL, avoiding Canvas2D's own noise path. Source/matrix keep seven broader surfaces unverified; existing Bridge display/capability expectations explain the remaining context gap. No additional blocker found for bounded A6/A7 acceptance. Default git whitespace checking flags three valid blank context lines inside the new patch sections; scoped inspection confirms these are diff syntax, not C++ trailing whitespace, and `git -c core.whitespace=-blank-at-eol diff --check` passes. Parent limitations remain explicit and cannot be closed from these tests.

- MP-078/I11: Closer by current agent: reconciled the sequential Planner, Implementer, Validator and Reviewer records against A6/A7 matrices and V7. Local I11 is accepted with no unverified item within its stated supported pixel/context scope. Parent MP-078 remains In Progress: context display/capabilities, broader graphics and network evidence are incomplete, and the historical worktree queue diagnosis still needs an ordered-check audit. Commit intent: implementation/validation Progress, not parent closeout or completed delivery. Browser Carriers implementation scheme, Bridge design and acceptance owner documentation are synchronized. Native checkout/build/package artifacts and private proxy configuration remain local; only the owned repository patch/config/probe/test/docs are committed.

- MP-078/I12: Planner by current agent: continue A3 with new A8 verification acceptance after I11 commit 9b3168d. Workspace checked: only unrelated .idea-to-code files remain. File changes yes, semantic impact yes, tracking required because verification behavior and acceptance evidence may change. Read verify-patches.ps1, queue/tests and governance; current Worktree mode checks each patch independently against unchanged files, unlike clean-index mode's sequential simulation. Overlap could therefore produce false forward/reverse failures; reproduce with an actual temporary Git repository before changing the script or labeling checkout drift. If confirmed, simulate the requested ordered direction in a private index populated only from affected worktree files, preserve user index/files and environment, and test positive overlap, conflict, addition/deletion and cleanup. Then run the real configured queue in clean-index and worktree modes and correct only evidence justified by results. Validation types: fixture-only CLI regression, source-only review, actual configured Chromium verification CLI; no new product behavior or formal UI acceptance is claimed. Current agent must perform and record subsequent Implementer, Validator, Reviewer and Closer gates sequentially.

- MP-078/D13: I12 reproduction confirmed a test gap: two valid dependent patches modifying the same line fail old Worktree mode at the second patch because the first is checked but never simulated. The earlier reverse-check failure at patch 0009 therefore does not establish actual checkout drift. No product-runtime defect follows from this CLI flaw. Governance update needed: yes, clarify sequential disposable-state patch acceptance in the existing acceptance owner; product feature work is not being resumed from this narrower verification claim.

- MP-078/I12: Implementer by current agent: unified Worktree verification with the existing private-index queue simulation. HEAD supplies baseline modes; only paths reported by Git's NUL-delimited patch metadata are refreshed from worktree content, including ignored additions and removed files. Forward and reverse modes apply sequentially to the private snapshot; clean-index forward/roundtrip behavior remains intact. Source-root path checks, literal pathspecs and temporary index/lock cleanup protect checkout state. Added executable Windows CLI regression using a disposable Git repository, overlapping patches, add/delete, spaces, ignored files, staged/untracked user data, conflict and missing/malformed patch cases, caller-index preservation and cleanup assertions. The initial fixture fails on the original script and passes after the implementation; expanded final fixture and actual configured queue validation follow. Updated the acceptance owner rule to prevent future independent-check drift claims. No product code, schema or browser binary changed.

- MP-078/I12: Reviewer boundary check returned work to Implementer before acceptance: an added rename fixture proved Git apply numstat reports destination paths, leaving a deleted source path stale in the initial snapshot implementation. Implementer now collects Git's forward and reverse metadata, replacing the unnecessary assumed rename-record parser; both paths are refreshed without implementing a custom diff parser. Regression coverage now includes the rename transition alongside existing additions/deletions. Repeat final fixture, configured reverse queue and repository tests before recording Validator acceptance.

- MP-078/I12: Validator by current agent: A8 passes executable fixture-only CLI regression, including sequential forward/reverse overlap, clean-index roundtrip, add/delete/rename, ignored paths, names with spaces, unchanged staged/untracked files and caller index, conflicting/missing/malformed input and private index/lock cleanup. Final `npm test` passed 232 checks with zero skips (runtime/mp-078-i12-final-tests.log). Actual configured Chromium verification CLI: clean-index forward/reverse passed all 11 patches (runtime/mp-078-i12-clean-roundtrip.log); worktree snapshot reverse passed all 11 before and after the rename refinement (runtime/mp-078-i12-worktree-reverse.log and runtime/mp-078-i12-final-worktree.log). Initial actual run compared all 26 affected file hashes and real index unchanged (runtime/mp-078-i12-worktree-integrity.json); final run additionally confirms real index unchanged. No actual checkout drift is established by these results, superseding the old independent reverse-check inference. Validation type is source/CLI verification plus fixture-only regression, not new browser or Desktop UI behavior. No unverified item remains within local I12.

- MP-078/I12: Reviewer by current agent after final Validator: reviewed queue ordering, path metadata in both directions, literal pathspecs, inherited-index isolation and finally cleanup. Existing clean-index semantics remain unchanged, while worktree simulation no longer mistakes overlapping patches for drift. The rename counterexample was fixed and rerun before acceptance. Checked A8 against functional CLI tests and actual configured source evidence, not source string matching alone. No runtime/native source or module ownership changed, and no browser/UI completion claim is justified. Whitespace check passes; residual operational constraint: the source checkout must stay quiescent during snapshot collection, as this is verification rather than a cross-process checkout lock.

- MP-078/I12: Closer by current agent: reconciled five sequential gates and A8/V8 evidence; local I12 accepted. Withdrawn the unsupported D5/U4 checkout-drift claim and refreshed U5 from accepted I11 observations. Parent remains In Progress because broader display/capability, graphics and network evidence is incomplete. Commit intent implementation/validation Progress, not closeout of MP-078. No unverified item remains within this bounded CLI correction; active checkout mutation remains a documented verification limitation. Acceptance owner and ledger stay synchronized, with no new engineering document or module.

- MP-078/I13: Planner by current agent: continue A3 after I12 commit 59e94e0. Latest goal remains independently advancing truthful native build/runtime acceptance, not claiming the user's formal network window passed. Workspace checked with no tracked changes and unrelated .idea-to-code preserved. File changes yes, semantic impact yes, tracking required for build validation behavior. Read build-chromium.ps1 and its shell counterpart: PowerShell invokes GN/autoninja without inspecting native exit codes, while the shell uses errexit. Reproduce the suspected false-success case with isolated fake native commands before editing. Scope: make generation/build failures explicit through the existing Windows CLI, stop before build after generation failure, preserve successful argument forwarding and the caller's directory/environment. Validate missing dependencies and existing build-directory behavior. Required gates: Implementer, fixture-only process Validator, actual configured native build CLI when runnable, boundary/regression Reviewer and local Closer. No source carrier, fingerprint schema, UI or product requirement expansion is planned; acceptance remains A3 with local execution criteria below.
- MP-078/I13/A1: A failed GN or autoninja command produces a nonzero outer build-script result naming the failed stage; GN failure prevents build invocation, successful commands retain configured arguments, and missing paths remain explicit errors. Validation matrix: expected path: configured GN/build commands succeed; negative input: native exit failure and absent source/depot tools; boundaries: new versus existing build directory and paths with spaces; unavailable dependencies: report missing tools instead of success; state transitions: generation precedes build only when needed; rollback: restore caller location and modified environment in finally; observability: process exit and command trace; real product-path effect: existing Windows Chromium build CLI only, with actual configured build evidence when runnable. Native tool fixtures prove propagation, not browser behavior.
- MP-078/I13: Planner refinement after reproduction: build CLI returned success for fixture autoninja exit 23 (runtime/mp-078-i13-red.log), confirming the validation defect. Add explicit native exit checks and restore script-owned environment in finally. Expose the existing underlying autoninja --offline option as an optional -Offline switch so the same official CLI can reproduce the successful local builds used in I11 without requiring remote execution access; preserve default invocation unchanged. Extend A1's boundary matrix with default versus offline argument forwarding and caller-state restoration. Governance update needed: yes, add native-command failure propagation to standing development rules and its failure-injection acceptance to the testing owner. No GN settings or native source changes are required.
- MP-078/I13: Implementer by current agent: added explicit GN/autoninja exit checks with stage and exit code in errors; generation failure now stops before build. Added early missing-depot feedback, default-preserving -Offline argument forwarding, and finally restoration of location/PATH/toolchain environment on success and failure. Added a real child-process Windows CLI fixture with failure codes 17/23, successful generation/build, existing output, paths containing spaces, absent source/depot, offline/default modes and same-process caller-state probes. The fixture passes after correcting a test regex that had mistaken the build directory name for a build invocation; no product behavior was changed to satisfy that faulty assertion. Development/acceptance owners and existing local-config instructions document failure propagation and offline use. Actual configured build CLI and repository regression are next; no new browser behavior or task closeout is claimed.
- MP-078/I13: Validator by current agent: local A1 maps to executable fixture-only native failure/ordering/argument/missing-path/caller-state assertions in tests/chromium-build-cli.test.mjs (runtime/mp-078-i13-fixture-final.log). Full source-only/fixture-only/typecheck `npm test` passed 233 checks, zero skips (runtime/mp-078-i13-all-tests.log). Actual configured build CLI `npm run chromium:build -- -Offline` exited 0 after loading the native build graph in about 66 seconds and reported Everything is up-to-date Nothing to do (runtime/mp-078-i13-native-build.log). This proves the changed CLI reaches the actual toolchain; it is an incremental no-op check, not a fresh native compilation. I11 retains the changed-source compilation/package/runtime evidence for A3. No browser behavior changed or new native/runtime acceptance is inferred. No local I13 acceptance item remains unverified.
- MP-078/I13: Reviewer by current agent after Validator: reviewed stage checks, default/offline arguments, configuration/path validation and finally restoration against executable negative and success cases. No change to GN settings, source patches, product executable selection, Bridge/carrier ownership or browser fingerprint schema. Confirmed the actual build check is described as a no-op, while full compilation evidence belongs to I11. Reviewed the failure-injection owner rules for consistency with existing authority/validation anchors. No bounded I13 blocker remains; other fetch/sync/apply/export wrappers show similar source patterns but need their own reproduction before being classified as defects or fixed.
- MP-078/I13: Closer by current agent: reconciled sequential role records and local A1 acceptance with V9. I13 accepted with no unverified local item; 44 additional ledger/source governance checks and whitespace checks pass. Commit intent implementation/validation Progress. Parent remains In Progress for broader surface/context/network evidence, so this build-control correction is not completed parent delivery. Other native wrapper candidates remain audit work, not proven new requirements. Development rules, acceptance owner and local build instructions are synchronized; no source checkout or packaged product changes occurred in this item.

- MP-078/I14: Planner by current agent: continue A3 native-wrapper audit after I13 commit e3ced69. Workspace status checked, unrelated .idea-to-code untouched. File changes yes, semantic impact yes, track required for existing fetch/sync/apply/export CLI correctness and evidence. Read each wrapper: all invoke native commands without explicit exit checks; export also passes patch text through Windows PowerShell redirection. These are candidates until reproduced. Scope: executable failure injection for fetch/sync, isolated actual Git apply/export roundtrips and errors; fix only confirmed propagation, stage continuation or patch-byte corruption; preserve user checkout/index by testing mutations only in guarded disposable repositories. No network fetch/sync, external checkout patch application or browser fingerprint behavior is authorized by these tests. Required gates remain sequential Implementer, Validator, Reviewer, Closer; real browser/UI claims stay outside scope.
- MP-078/I14/A1: Existing Windows fetch/sync/apply/export commands report native failures as failing process results, stop dependent patch work and restore script-owned caller state. Matrix: expected native success; failure exits and missing dependencies; directory and environment boundaries; caller-state transitions; explicit stage/patch error feedback; actual isolated Git CLI effects and fixture-only network-command propagation; no external source mutations or remote synchronization needed to prove wrapper control flow.
- MP-078/I14/A2: An exported binary/text patch is valid Git patch data and reproduces the unstaged source diff when applied to a fresh disposable baseline, including non-ASCII text and binary bytes. Matrix: expected roundtrip; invalid repository/native failure; empty diff and output paths containing spaces; partial-output cleanup on failure; exact byte/state comparison after apply; existing export CLI only, no product-runtime or complete Chromium queue export claim.
- MP-078/I14: Reproduction and implementation by current agent: all six initial CLI cases failed against the original wrappers (runtime/mp-078-i14-red.log): fetch/sync/apply/export returned success after failure, and exported patch bytes began with UTF-16 BOM FFFE. Added explicit native exit checks, stopped patch iteration at the failed file with partial-application feedback, and restored fetch/sync caller environment/location using the same pattern as the accepted build script. Export now delegates binary output directly to Git, resolves the output directory before changing location, uses a unique artifact name so failure cleanup cannot overwrite/delete a prior export, and removes only its own failed output. Extend final A2 coverage with partial-output preservation and repeated/empty export checks; no external source checkout is mutated and no remote synchronization is performed. Existing standing native-wrapper rules already cover these defects; no additional governance rule is needed.
- MP-078/I14: Implementer acceptance refinement: final functional checks now cover fetch/sync success/failure and same-process caller state, actual Git apply success after negative isolation, Unicode/binary export roundtrip, absolute/relative output paths, repeat exports without overwriting, empty diff, and a failing native export that writes a partial artifact while an earlier file exists. The six-case focused suite passed before the added positive apply assertion; full regression follows. Existing local-path instructions now explain failure behavior and partial patch application. No new helper layer or engineering document is introduced; wrappers retain the established build-script style.
- MP-078/I14: Validator by current agent: local A1 maps to executable native-command failure/success and caller-state fixtures for fetch/sync, plus actual Git apply rejection/success inside a guarded disposable repository. Local A2 maps to actual export CLI and Git binary/Unicode roundtrip with exact restored bytes, repeat/empty export and relative/absolute output paths, and injected partial-output failure preserving earlier artifacts. Validation types: fixture-only native network commands; real Git CLI in isolated source repositories; source-only/typecheck regression, not product-browser behavior. `npm test` passed 239 tests, zero failures/skips (runtime/mp-078-i14-all-tests.log). Earlier focused expanded suite passed six cases (runtime/mp-078-i14-fixture-final.log); final positive apply assertion passes in the full suite. No local acceptance item remains unverified; remote download/sync and external checkout mutation are outside this wrapper-control task and were not performed or claimed.
- MP-078/I14: Reviewer by current agent after Validator: reviewed all four wrapper diffs, exact Git byte output, artifact uniqueness/failure cleanup, immediate failed-patch stop, and caller-state restoration. Tests execute the actual Windows CLI and actual Git where artifact correctness matters; fake fetch/sync prove control flow only and are not presented as successful downloads. Source directories and real user indexes are never reset by the tests. No module/API/schema/browser behavior changed. Preserve the existing explicit partial-application limitation: earlier successful patches are not automatically rolled back on a later failure. No additional blocker remains for this bounded wrapper scope; default success behavior and local operating instructions are consistent.
- MP-078/I14: Closer by current agent: reconciled sequential role records and both local acceptance IDs with V10. I14 accepted with no unverified item in scope; final ledger/source checks pass 44 tests and whitespace check passes. Commit intent implementation/validation Progress, not parent Done. Parent fingerprint/context/network evidence remains incomplete and formal UI remains independently unverified under MP-081. Remote checkout download/sync is not claimed; external source files and product artifacts were not modified. Local instructions explain binary exports, failing commands and nontransactional patch application.

- MP-078/D6: Read-only native display investigation after MP-082: two existing Profile display configurations (1280x720 DPR 1 and 1600x900 DPR 2) produced identical screen 1200x1920, viewport 1034x1758 and DPR 1 through actual Local API launch/read/stop (runtime/mp-078-display-observation.log). Source review confirms the Bridge emits display.viewport but the native serializer/launch mapper omits it. A separate disposable-profile flag experiment (runtime/mp-078-display-flags-observation.log) showed --window-size and --force-device-scale-factor alter native metrics inconsistently across headless/headful; this is not a complete screen/viewport implementation and is not accepted as a fix. No product code or surface acceptance state changed. Continue native display design and context evidence under this parent after the immediate visible-network feedback; do not infer screen correctness from launch arguments.

- MP-078/I15: Planner by current agent: continue parent A1/A2 runtime diagnostics integrity after the read-only display investigation. File changes yes, semantic impact yes, track required yes. Workspace checked after 562be44; only unrelated .idea-to-code is present. Read existing snapshot collector/comparison/transport, bounded Browser Control isolated-world helper, real API fixture and governance. Actual counterexample runtime/mp-078-diagnostic-world-observation.log launches the owned browser, loads a controlled page defining a fake navigator.userAgent getter, edits current expected UA to the fake value, then observes the original native UA through Browser Control but a false passed diagnostic row from the page's fake getter. Gap: implementation and validation gap in provenance plus a standing-rule clarification needed. Scope: reuse the existing Runtime Adapter native reader world for diagnostic collection, retain the same nine fields and API/UI projections, make new provenance explicit, and add actual malicious-page and ordinary/missing/stop/restart regression. No native carrier/schema change, new architecture or display enforcement is included. Validator and Reviewer must independently check actual API evidence and negative boundaries before local Closer; parent remains In Progress.
- MP-078/I15/A1: Native diagnostic identity/locale/hardware values are collected in the owned page's isolated reader world, excluding page-defined globals/getters, without navigation or page edits. Matrix: ordinary and poisoned pages; native versus edited expected UA; missing frame/context/capability and transport failure; same owned session/launch provenance; bounded request/connection cleanup; explicit unavailable feedback rather than fallback to main-world values; unchanged report persistence and stopped status. Real product-path evidence must reproduce the false pass before the fix and record the unchanged native UA as a mismatch afterward.
- MP-078/I15/A2: Shared reader-world setup retains Browser Control behavior and documents collection-world provenance. Matrix: reader creation uses the current root frame and no universal access; native ordinary and malicious query/input regressions; context-change/closure errors; safe utility errors and no raw endpoints; complete repository/API/Cookie/graphics/approved-network regression; no broader fingerprint or formal Desktop acceptance promotion.

- MP-078/I15: Implementer by current agent: extracted the existing isolated root-frame world setup into the shared Runtime Adapter connection helper; Browser Control keeps its reader behavior and retry path, while native snapshot collection evaluates its fixed nine-field probe in that same isolated world. Added optional world provenance so new native snapshots identify their context without relabeling historical/custom snapshots. No main-world fallback or universal-access grant is introduced. Actual API regression now serves a misleading UA getter plus throwing language/Intl overrides, verifies independent page/native values and getter invocation count, and preserves the page and report restart path. Supporting transport cases include missing frame, invalid world and evaluation exceptions. Updated the owning development/acceptance rules and fingerprint/Bridge schemes; source validation and actual API regression are pending.

- MP-078/I15: Validator by current agent after implementation: local A1 passes real product-path Local API/Profile launch/Diagnose/Stop with the configured MaskPilot-owned build (runtime/mp-078-i15-product.log). The controlled page's main-world UA is the fake current expected UA, while the native diagnostic remains the original launched UA and reports mismatch; language/timezone remain native despite throwing page overrides, getter count stays one after the independent main-world read, and current URL is preserved. Five reports including isolated provenance reload identically after sidecar restart. Local A2 passes the complete six-case actual product suite with zero skips, including all nine control actions, poisoned query globals, stop/ownership/cancellation, graphics/worker, live Cookies and approved-proxy HTTPS 200. Supporting source/typecheck/fixture regression passes 241 cases (runtime/mp-078-i15-repository.log); 43 final targeted cases pass (runtime/mp-078-i15-focused.log), including missing root frame, invalid context, protocol/evaluation errors, timeouts, socket cleanup and historical provenance remaining generic. No local A1/A2 acceptance item remains unverified. No native source rebuild or formal Desktop interaction is claimed.

- MP-078/I15: Reviewer by current agent after Validator: reviewed the shared internal helper, the fixed collector expression and explicit isolated context, absent universal-access/CSP bypass, safe missing-frame/world errors and connection cleanup. Runtime Adapter still owns collection and endpoint/session validation; Diagnostics Center owns comparison/provenance, and no expected value enters the collector. New world metadata is explicit; marker-less historic/custom snapshots keep generic provenance. Actual native getter-count/Intl/language/UA observations and persisted report equality support A1, while the six-case API suite supports A2. The standing implementation/acceptance clarification is limited to Profile Diagnose current-page native collection, avoiding an unsupported requirement for worker/worklet contexts. No fingerprint schema, carrier payload, browser binary or interactive control changed in this scoped evidence fix. Residual risk: this collector establishes isolated native platform values, not application globals or full cross-context identity. No local I15 blocker remains.
- MP-078/I15: Closer by current agent: reconciled Planner, Implementer, Validator and Reviewer evidence for both local acceptance IDs and actual counterexample/refinement. I15 is accepted from native API evidence and supporting failure/provenance regression, not implementation confidence. Commit intent implementation/validation Progress; MP-078 remains In Progress for confirmed missing display enforcement, wider graphics/capability/context coverage and network endpoint dependencies. MP-081 formal Desktop acceptance remains separate; the retained approved-proxy headful window remains open and untouched by temporary test cleanup.

- MP-078/I16: Planner by current agent: continue parent A1/A2/A3/A4 from the confirmed missing display mapping in D6. File changes yes, semantic impact yes, track required yes. Workspace after 736c69a has only unrelated .idea-to-code; required owner/scheme documents, existing display schema/templates, Bridge requirement, native serializer and launch argument mapper were reviewed. The existing 1512x982 DPR-2 template identifies logical screen dimensions, not an arbitrary fixed content viewport. Scope: map existing width/height/DPR through the Bridge plan into native screen data and launch configuration, keep actual content viewport/layout/window behavior rather than fake innerWidth/innerHeight getters, and collect independent screen/media-query/native-frame evidence. Do not add schema fields, new modules or UI controls. Use a new ordered Chromium-source carrier patch and guarded source snapshots/private disposable Git export; preserve real source/index and prior queue changes. Build and package to a separate ignored destination so the retained successful network browser is not disrupted. Sequential Validator/Reviewer/Closer required; parent and full display surface remain open unless all broader acceptance is actually covered.
- MP-078/I16/A1: Existing display dimensions describe the Profile's logical screen, and native screen width/height, available bounds and device-width/device-height media queries agree across page, iframe and new page contexts. Matrix: two differently configured owned Profiles and restart; no display configuration preserves native behavior; invalid/partial native input is rejected or remains explicitly unavailable; context topology/permissions/native color properties are preserved; JS-only getter overrides cannot establish acceptance. Actual viewport/layout remain native and need not equal screen dimensions.
- MP-078/I16/A2: Native device scale and initial window configuration consume the same plan as screen configuration. Matrix: DPR 1 and 2, headless and headful observations, resolution media queries and measured window/content bounds; explicit conflicting scale arguments reject instead of silently replacing Profile identity; current input/Canvas/font/screenshot/Cookie/network behavior remains intact. Browser-window resize continues native behavior; formal Desktop manager clicks remain separately outside this carrier item.
- MP-078/I16/A3: Carrier serialization, native source queue, build, packaging and diagnostics stay synchronized. Matrix: strict native numeric shape/ranges and absent configuration; ordered private-index queue check without external reset/index mutation; actual offline compilation and independently hashed package; configured owned product executable acceptance and complete repository/product regression; native screen mismatches are visible as diagnostic failures rather than accepted from prepared configuration. No private machine paths or approved proxy endpoint enter commits.

- MP-078/I16: Planner design refinement before implementation: separate the existing args-owned display.viewport launch hint from a new patch-owned display.screen requirement, both derived from the same existing Fingerprint Core display fields. The native screen requirement must pass carrier policy independently; configuring args alone must not bypass a disallowed native carrier. Serialize the screen object into native config/renderer propagation, reuse native display metadata for screen JS and CSS device media values, and use native launch scale/window arguments for rendering/layout. Preserve real viewport sizes, display topology, permissions and color properties. Available-area insets are clamped within the configured logical bounds. No fixed inner/outer getter replacement or schema expansion is planned. Source baselines for four exact files plus the real index hash are saved under an ignored runtime artifact before external editing; no destructive reset/stage operation is permitted.

- MP-078/I16: Implementation exploration: first offline native compilation exited 0 after 35 steps; a separate package has matching chrome.exe/chrome.dll hashes and leaves the retained network browser untouched. Twelve-patch worktree reverse verification exits 0. Basic actual screen/CSS/Profile/resize/relaunch observations pass, but acceptance is withheld for expanded boundaries. First test reported unavailable early cross-frame geometry; the fixture now records screen identity at document start and independently waits for actual nonzero viewport/window geometry, without replacing observations or treating retry alone as proof. The expanded orientation check then reproduces a native inconsistency: configured landscape dimensions retain the host's portrait-primary orientation (angle 90). Refine the native metadata to request Chromium's existing orientation deduction from the configured rectangle and original angle, rather than hardcode another JS getter or duplicate the orientation algorithm. Rebuild/repackage and repeat portrait/fractional-DPR, native parser, Profile and regression matrices before Validator. The first repository run's only failure was a newly pending carrier record without the required concrete missing-artifact wording; the pending record now explicitly names the not-yet-present screen acceptance artifact, not a completed result.

- MP-078/I16: Implementer by current agent: added separate native screen and initial-window requirements without changing Fingerprint schema fields; validated signed-integer/finite representable native values and retained native-prepared versus observed evidence separation. Runtime Adapter generates native window/device-scale flags and rejects competing scale arguments. The native component parses/forwards display config; ChromeClientImpl supplies adjusted current ScreenInfo for screen JS/CSS, clamped available bounds and native orientation deduction while preserving other metadata and real viewport/layout. Ordered patch 0012, component overlay and pending carrier record are synchronized. Diagnose now reads/computes screen/DPR from its isolated native collector. Actual controlled probes record early and settled page/frame metrics, two Profiles/modes, popups/resize, portrait and fractional DPR, PNG backing dimensions, immutable running configuration, restart, invalid native parser inputs and failed launch cleanup. Existing graphics regression now exercises stable Canvas/GPU at DPR 2 and off mode at DPR 1. The orientation refinement rebuilt successfully in 12 steps and the separate package hashes match. Full repository/native/API regression and final review remain required; no item is closed from these implementation notes.

- MP-078/I16: Implementation style refinement: the private export tree initially lacked Chromium's .clang-format, so its formatter fell back to LLVM pointer/brace style. Copied the actual source formatting configuration into the ignored private tree and reformatted only changed ranges; regenerated patch/overlay, retained original index hash, made float conversion explicit and clarified the native comment to monitor IDs/origins rather than claiming complete multi-monitor geometry. No new behavior is intended. Rebuild/repackage the final formatted source and repeat final artifact checks before acceptance. Expanded actual tests also confirmed the orientation/fractional-DPR/PNG paths; one negative test initially retried an already-failed Profile and was correctly rejected by the existing lifecycle precondition. The bounds case now uses a stopped independent Profile to exercise the native numeric guard, without changing lifecycle policy.

- MP-078/I16: Planner validation-governance refinement: continue A3 and the existing MP-081 feedback audit, expanding only diagnostic transport rules rather than product behavior. Two ad-hoc Python loopback probes inherited the development proxy and returned HTTP 503 without Local API metadata; an unauthenticated controlled comparison returns proxy 503/no request ID versus direct 401/Local API request ID. The existing project Node client independently returned authenticated 200 with the stopped task Profile. No product-code failure was inferred from the proxy responses. The idle task-owned helper was stopped, invalidating its old temporary token. Add an owning development rule for confirmed direct authenticated loopback probes and an acceptance rule distinguishing intermediary from service failures, with source-only governance enforcement. No HTTP framework, product transport refactor, user credential change or broader network acceptance is justified by this tooling mistake.

- MP-078/I16: Planner acceptance reconciliation: A9 promotes the already-recorded pre-implementation I16/A1-A3 scope and matrices into the canonical parent acceptance section. This adds no new behavior or retrospective acceptance standard; local I16 evidence maps to A9 and supports parent A1/A2/A3/A4. Implementer governance return: added direct authenticated-loopback development guidance, service-versus-intermediary acceptance rules and source-only policy enforcement, following the reproduced tooling mistake. Native code, API behavior and compiled logic are unchanged by that guidance.

- MP-078/I16: Current-task preflight after maintainer feedback: continue this tracked implementation and MP-081's feedback reconciliation; do not switch away from the broader authorized development goal. Maintainer confirms proxy restores connectivity. File changes yes, semantic impact yes (acceptance/role records), track required yes under existing tasks. Workspace/diffs checked; scope, module boundaries, no private endpoint commits and pre-recorded A9/local criteria are unchanged. Actual product/native, supporting source/fixture and manual user-confirmation evidence remain distinct. Validator and Reviewer gates precede a Progress Closer; no parent Done claim follows from the connectivity confirmation.
- MP-078/I16: Validator by current agent after final implementation: I16/A1-A3 map to parent A9, supporting A1/A2/A3/A4. Real product-path default canonical distribution passes all eight cases without failures or skips (runtime/mp-078-i16-acceptance-product.log): seven actual Local API cases plus one explicitly scoped native Runtime Adapter parser case, not a Local API/UI substitute. Native early and settled page/same-origin/cross-origin/popup observations match logical dimensions, available bounds, device/aspect/resolution media queries, orientation and DPR 1/2/1.25; measured PNG backing sizes match native viewport/DPR, popup resizing remains effective, Profile isolation/relaunch hold, and editing current expectations produces a mismatch against unchanged running values. Raw native absence, partial/type/zero/float overflow/underflow/scaled-integer overflow inputs preserve the native screen; valid raw input applies native screen values. Conflicting scale and oversized native dimensions fail launch with no leaked config. Native source final offline build exits 0 after 35 steps; canonical chrome.exe/chrome.dll match the final build hashes, and default local distribution is restored to the standard path. Actual canonical CanvasNative/CanvasFloat/WebGlNative/FontsNative/WorkerNative verification exits 0 with status ok (runtime/mp-078-i16-canonical-native.log). Both final 12-patch checks exit 0 with identical hashes for 28 source files and the original real index before/after verification (runtime/mp-078-i16-formatted-integrity-before.json and runtime/mp-078-i16-formatted-integrity-after.json); only four explicitly snapshotted source files were intentionally edited during implementation. Source/typecheck/fixture regression passes 244 cases, no skips (runtime/mp-078-i16-closeout-repository.log). Official Desktop startup emits MASKPILOT_DESKTOP_SMOKE_OK, validation type product-entry startup/DOM readiness only. Formal UI and broader physical display/network acceptance remain separate.

- MP-078/I16: Reviewer return to Planner/Implementer: boundary review found the competing-scale guard recognized only the lowercase double-dash spelling, while the configured Chromium Windows parser also recognizes case-insensitive names, single-dash/slash prefixes and surrounding native whitespace. An actual canonical Local API counterexample launches HTTP 202 with --FORCE-DEVICE-SCALE-FACTOR=3 and observes native DPR 3 against configured DPR 1 (runtime/mp-078-i16-scale-alias-red.log). Reopen local A2 and parent A9 acceptance; earlier passing matrices did not cover that native spelling. This is a reproduced guard gap, not a new feature. Extend the existing guard to platform-native spellings, add functional whitespace/prefix cases and actual API rejection/cleanup on separate ready Profiles, then repeat validation/review. No native code/build or general argument-policy refactor is needed.

- MP-078/I16: Implementer return from review: reserved scale-switch detection now follows native platform prefixes/case rules and Chromium whitespace categories. Added functional prefix/case/whitespace guards and actual Local API rejection/cleanup over independent ready Profiles, including Windows slash, uppercase and Unicode NEL variants. Native parser supporting evidence now explicitly keeps rendering scale at its baseline when no paired launch requirement is present; only the full API plan claims paired screen/render scale. No native source or binary changed. Final revalidation and review are required before local acceptance resumes.

- MP-078/I16: Validator return after scale-alias refinement: final repository/typecheck/source/fixture suite passes all 244 cases (runtime/mp-078-i16-review-repository.log). Final canonical product suite passes all nine cases without skips (runtime/mp-078-i16-review-product.log): eight actual Local API cases and one native Runtime Adapter parser target, with the latter explicitly not proving a Local API workflow. Five Windows prefix/case/whitespace variants now return HTTP 503 with failed Profile state and released generated configurations. Functional native-spelling checks also pass. The prior DPR-3 counterexample is no longer accepted. All pre-recorded I16/A1-A3 and parent A9 items are now validated within scope; the previously recorded final native build/package/hash/queue and native-flags evidence remains current because this refinement changes only the Node launch guard/tests and design description.
- MP-078/I16: Reviewer by current agent after the Validator return: reviewed native DTO parsing/renderer propagation, per-client current-screen metadata lifetime, unchanged absent-config path, available-area clamping, shared screen/CSS data and native orientation deduction. Confirmed real viewport/layout/popup resizing and PNG backing observations rather than fixed JS getters. Numeric execution constraints remain in Browser Carriers/Runtime Adapter without reverse-shaping Fingerprint Core schema. Reviewed separate patch/args policy mapping, platform-native scale aliases against the actual Chromium command-line parser and direct public API negative effects, launch cleanup and source/private-index export boundaries. The four-file native change uses Chromium's actual formatter; overlay/queue/metadata and fingerprint/Bridge schemes agree. New direct-loopback rules belong to development/acceptance owners with supporting source-only enforcement. Native parser evidence, Local API behavior, manual user confirmation, DOM readiness and unavailable formal controls are correctly distinguished. No blocker remains for A9/local I16 scope. Broader display/window-manager, graphics/media/capability and endpoint acceptance is not promoted by this item.

- MP-078/I16: Closer by current agent: reconciled the pre-implementation Planner/local matrices, implementation and native source artifacts, final Validator return and Reviewer remediation for I16/A1-A3 and parent A9. The actual scale-alias counterexample is covered by five rejected native spellings; final nine-case product and 244-case repository runs pass without skips, with native/queue/package evidence retained. Local I16 is accepted with no unverified item in its bounded scope. Commit intent: implementation Progress with validation/governance/ledger evidence, not parent closeout. MP-078 remains In Progress because broader fingerprint/window/context surfaces and endpoint requirements are incomplete; MP-081 still lacks formal Desktop interaction evidence despite the maintainer-confirmed resolution of No Internet with the proxy. No whole-project completion is claimed.

- MP-078/I16: Pre-commit Validator/Planner return for A3: staged diff checking flags the new unified patch's required single-space empty context lines as trailing whitespace. No added source line in any of the 12 patches has trailing whitespace; a strict Git apply.whitespace=error-all probe already accepts the complete queue. Reopen only the artifact-format gate, retaining runtime evidence. Classify native patch containers with a narrowly scoped Git whitespace attribute and make source whitespace errors fatal in the existing private-index verifier; add a real-Git negative fixture proving bad added source is rejected. Do not strip valid patch context or disable source-quality validation. No native/runtime behavior or binary changes are required.

- MP-078/I16: Implementer artifact-format return: added a narrow native-patch Git attribute preserving required empty context prefixes, while the verifier now explicitly uses --whitespace=error-all for source application/reverse checks. Added an actual-Git bad-source fixture that must fail and preserve the real/caller indexes and worktree, and documented this distinction in the acceptance owner. No patch bytes, native binary or runtime behavior changed. Staged container checking is now clean; final source/fixture and strict real-queue validation remain required before the artifact gate closes.

- MP-078/I16: Validator artifact-format return by current agent: final full repository/typecheck suite passes 244 cases without skips (runtime/mp-078-i16-final-all-checks.log). The actual-Git negative fixture rejects trailing added-source whitespace and preserves indexes/worktree (runtime/mp-078-i16-strict-source-fixture.log). Both actual 12-patch strict-source clean-index and worktree-reverse checks pass (runtime/mp-078-i16-strict-clean.log and runtime/mp-078-i16-strict-reverse.log); the post-check integrity artifact matches all 28 recorded source hashes and the original index (runtime/mp-078-i16-strict-integrity-after.json). Staged git diff --check passes with the narrow patch-container attribute. Runtime/binary evidence remains unchanged and current.
- MP-078/I16: Reviewer artifact-format return by current agent: inspected the attribute scope and verifier/negative-fixture diff. Only native patch containers permit required blank context prefixes; explicit Git source whitespace enforcement is stronger and the failure fixture uses actual Git application rather than matching implementation text. No source bytes, native binary, product behavior or acceptance scope changed in this return. A3 artifact gate has no remaining blocker.
- MP-078/I16: Closer artifact-format return by current agent: reconciled the reopened A3 Planner/Implementer/Validator/Reviewer evidence. Local I16/A1-A3 and parent A9 are accepted within their recorded scope. Commit intent remains implementation Progress, not closeout; MP-078 remains In Progress for the recorded broader surfaces and network evidence. Formal Desktop controls remain unverified because the native control host is unavailable. The approved proxy endpoint and local source/build/package configuration are excluded from the commit.


- MP-078/I17: Planner by current agent: continue existing A1/A2/A3/A5 after MP-085 closeout. Latest user goal remains accurate implementation and rigorous native acceptance, with approved proxy only in local configuration. Workspace checked; only unrelated .idea-to-code is untracked. File changes yes, semantic impact yes, track required yes for the reproduced existing WebRTC block policy failure. Actual Local API/owned-Chromium probe runtime/mp-078-capability-probe.log shows both default and block permit RTCPeerConnection and host UDP candidates; WebGPU has an exposed object but no adapter, so that separate observation is not yet classified as a defect. Read current Core policy/defaults, Bridge mapping, carrier serialization, native component/parser, constructor, tests and engineering scheme/design owners. Public implementation research distinguishes complete WebRTC disablement from Chromium's non-proxied-UDP restriction; implementation will use the existing Chromium-source carrier path rather than promise total blocking from a partial argument. Add a native block setting derived only from the Bridge requirement and reject creation before PeerConnection backend allocation. Keep default native behavior and relay-only implementation status unchanged, with no DNS/TLS/QUIC completion. No page shim, new top-level module or standalone engineering document. Preserve native checkout/index and add a versioned queue patch plus synchronized existing overlay/design records. Validate actual native source build/package, queue apply/reverse integrity, public API default/block/return-to-default/restart/isolation across page/frame/popup and a controlled local STUN observation endpoint, with prefixed alias and native validation/error coverage where exposed. Source/functional/fixture checks support but do not replace actual native product evidence. Sequential Implementer, Validator, Reviewer and local Progress Closer gates required.
- MP-078/I17/A1: The existing block policy reaches native runtime configuration through Fingerprint Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter and prevents new standard/prefixed PeerConnections before network/backend activity. Matrix: expected block fails explicitly before allocation, default remains native; invalid policy still rejects in Core, native absent/unknown/malformed optional policy cannot accidentally enable blocking; independent Profiles and page/frame/popup boundaries; missing native dependency is explicit; stopped -> launched immutable configuration -> stopped/relaunched state; no input shims; static non-sensitive failure reporting; actual constructor and endpoint counts; network surface remains unverified beyond this bounded policy.
- MP-078/I17/A2: Default Profile can send STUN binding requests to an isolated controlled local UDP endpoint, while blocked Profile attempts produce no endpoint traffic; switching and restarting preserves policy isolation. Matrix: actual HTTP launch path and owned native runtime, distinct Profile process/configuration, empty ICE/default and malformed RTCConfiguration retain native outcomes where not blocked; allowlist/extra arguments cannot replace the native config binding; controlled endpoint dependency is local and disposable; cleanup uses Profile Stop and guarded temp data; no external WebRTC egress or relay-only claims.
- MP-078/I17/A3: Native queue, overlay, scheme/design and tests remain synchronized and previous accepted fingerprint/native Cookie paths retain regression evidence. Matrix: clean/reverse private-index checks without modifying caller index/source, native compilation/package hash identity, source/typecheck regression and actual product suite; missing build/tool artifacts prevent local acceptance; exact patch-source state preserved, no remote synchronization; errors propagate; no formal Desktop claim while control host is unavailable.

- MP-078/I17: Implementer by current agent: native component parses only the exact block value, propagates it through renderer config and exposes one helper used before PeerConnection backend allocation. Existing standard/prefixed constructors remain native and share the guard. Bridge selects the patch carrier, recognized native preparation serializes only its requirement, and default/relay behavior is unchanged. Added patch 0013, matching overlay/metadata, scheme/design documentation, plan mapping test and actual API/controlled-STUN/context/restart plus native parser tests. The 13-patch clean-index queue check passes without changing the actual source index. Native compilation is linking; final package/runtime/full regression and review remain required.

- MP-078/I17: Validation return and Planner refinement by current agent: initial full repository checks exposed incorrect new test setup (relay-only lacked an active proxy input), temporary metadata fact shape and prohibited documentation terminology; corrected those fixture/record issues, then 255 repository cases passed. Old-package actual WebRTC test fails as expected because block still creates connections; rebuilt/package focused cases pass with 27 default STUN requests, zero blocked requests and nine native parser inputs. Full 16-case native regression reports 15 pass/one headful cross-frame display observation missing; isolated display rerun reproduces the same missing load-time cross observation. Do not accept the slice or attribute failure to scheduling without evidence. Continue A3 validation audit before further feature work: preserve controlled display observations on failure and inspect the actual frame state, then correct only a proven product or probe issue. No governance change is indicated yet because current rules already require this regression return. Parent and local closeout remain open.

- MP-078/I17: Planner validation refinement by current agent: preserved display failure artifact shows correct logical screen values but the headful cross-origin early viewport/outer dimensions are zero. A separate controlled native probe reports hidden visibility before and after Page.bringToFront, cross viewport later becomes 300x150 while outerWidth stays zero, and captureScreenshot times out. Do not weaken positive-size assertions or classify an environment cause from the new build alone. Run a same-environment source-baseline A/B build using exact saved pre-I17 bytes of the three native files, with the default packaged candidate left intact; test the actual baseline build through the same Local API/display entry. Then restore exact candidate source, rebuild and verify final source/package identity. No user data, real index or display implementation changes are planned. A slow whole-checkout private-index diff was stopped without an integrity claim; replace it with indexed blob/hash comparison, retaining current real-index hash verification. Native verifier flags succeeded, but the interrupted source comparison is not counted as passed evidence.

- MP-078/I17: Validation audit and Implementer refinement by current agent: exact pre-I17 three-file source baseline compiled in 34 steps and the same Local API display case fails with the same missing headful cross observation (runtime/mp-078-i17-display-baseline.log), so no I17-introduced display regression is established. Candidate and baseline both retain correct early logical screen values. Controlled hidden-frame probe shows that timers are throttled and outerWidth stays zero. Existing probe intends two seconds via 40 * 50ms but background throttling stretches it beyond the ten-second observer deadline. Replace its wait condition with an explicit performance.now deadline while retaining the iteration cap, all positive-size assertions and existing finally artifact recording; remove the redundant intermediate artifact write added during inspection. This is a test-observability correction under A3, not a display behavior fix or a claim that hidden geometry passes. Validate the improved failure against baseline, then restore/rebuild candidate source. Formal visible headful environment remains a concrete missing dependency until current geometry can pass.

- MP-078/I17: Reviewer return and Planner refinement by current agent: the restored candidate matches the originally tested package hashes and bounded display check produces the same unavailable headful/cross bounds as exact pre-I17 source. Do not represent full regression as passed; current visible headful geometry remains unavailable. Substantive native dependency review then ran actual GN header checks for the changed PeerConnection target: compilation/link succeeded but GN rejects the new helper include because the only existing route to components/maskpilot is private through Blink Core (runtime/mp-078-i17-gn-peerconnection-red.log). This is a confirmed implementation gap, not hypothetical cleanup. Return to implementation: declare the direct GN dependency, regenerate patch 0013 from exact baseline plus that BUILD.gn change, rerun affected GN check, build/package, integrity and actual policy evidence. Expand local A3 validation to explicit target dependency checks and record the standing requirement in development/acceptance owners, without changing policy ownership or document structure. Current task classification remains tracked semantic work. Broader headful acceptance stays open and headless product work may resume after this bounded dependency correction; baseline comparison establishes no I17-introduced display difference.

- MP-078/I17: Implementer dependency correction by current agent: declared the direct components/maskpilot dependency in the PeerConnection GN target and regenerated patch 0013 from exact pre-item bytes across four native files. Actual target checks now both report Header dependency check OK for PeerConnection and the MaskPilot component (runtime/mp-078-i17-gn-peerconnection.log and runtime/mp-078-i17-gn-component.log). Added their required checks to existing carrier metadata and complementary implementation/acceptance requirements to existing development/testing owner sections; policy anchors, ownership and document structure are unchanged. Final native regeneration/build and source/queue integrity checks are running. The improved display probe has already exposed the same unavailable native bounds on both baseline and candidate while preserving every assertion.

- MP-078/I17: Validator by current agent: bounded A1/A2 pass real product-path Local API/native constructor and controlled endpoint observations with 27 default STUN datagrams and zero blocked datagrams across page/same-origin iframe/popup, native standard/prefixed constructors, invalid IDL arguments, malformed RTCConfiguration, independent Profiles, immutable running configuration, return to default and persistent block relaunch. Nine separately labeled Runtime Adapter native-parser inputs pass; this lower-level case is not formal API/Desktop equivalence. Logs runtime/mp-078-i17-product-focused.log and runtime/mp-078-i17-product-all.log contain the actual observations. Repository/typecheck final run passes 255 source/functional/fixture and actual metadata API cases (runtime/mp-078-i17-repository-commit.log); current focused governance/carrier checks pass 52 cases. Actual native GN checks pass both changed targets, clean and reverse CLI checks pass all 13 patches, and final indexed-blob comparison proves all 30 queue file bytes match the source with the original actual index unchanged (runtime/mp-078-i17-source-integrity-final.json). Candidate compilation/package succeeds, restored-candidate compilation succeeds, and the final dependency-regenerating build succeeds; executable/DLL hashes still equal the originally tested package (runtime/mp-078-i17-final-package-hashes.json). Native Canvas/Float/WebGL/Fonts/Worker verifier exits zero with status ok (runtime/mp-078-i17-native-verifier.log). A3 is only partially validated: the full native suite reports 15 pass/one headful/cross display failure, with no skips. Exact pre-I17-source and candidate bounded reruns both fail on unavailable native window bounds; controlled native page visibility remains hidden and screenshot capture times out. Do not call this full suite green. A3 headful revalidation and current A9 visible-session evidence remain unverified because the current session cannot provide visible cross-frame root-window geometry. Parent/network surface remain open; no formal Desktop, public WebRTC egress, relay, DNS, TLS or QUIC acceptance is inferred.

- MP-078/I17: Reviewer by current agent after final Validator: reviewed all source/patch/metadata/test/governance diffs and actual logs. Core owns the existing policy data; Bridge selects the native patch; Carriers translate only its requirement; Runtime Adapter keeps per-session config/process ownership. The native helper is declared in both renderer/file parsers, forwarding and constructor pre-allocation guard, with a direct permitted GN dependency and passing checks for both affected targets. Default behavior, native constructor exposure, IDL errors and relay-only status remain unchanged. No page getter, live diagnostic network mutation or new module was introduced. Controlled endpoint positives prevent a vacuous no-network pass, and initial old-package failure demonstrates that the new case detects the original bug. Exact restored candidate/package hashes retain prior native observations without inventing a fresh full pass; queue/index checks cover 30 file bytes. The elapsed-time probe change retains all size assertions and exposes the same baseline/candidate unavailable headful geometry. Metadata acceptance is scoped to headless WebRTC evidence, not broader network or full regression. A1/A2 have no identified bounded blocker; A3 remains incomplete because visible headful root-window geometry is unavailable. Required owner documents contain the GN dependency/validation correction without anchor or ownership drift. Recommend implementation Progress only, not local/parent Done.

- MP-078/I17: Closer Progress audit by current agent: reconciled the current Planner/refinements, native implementation/dependency correction, actual Validator artifacts and final Reviewer findings. A1/A2 are accepted within the stated headless API/native-parser/controlled-endpoint scope; A3 remains partially validated with failed current headful revalidation and a concrete visible-session dependency. All 255 repository cases and final 52 focused owner/carrier checks pass; 15/16 full native cases passed and the one failure is retained, with matching pre-item/candidate bounds failures. Final native GN/build/patch/index/package identity checks pass. Do not mark local I17 or parent Done. Commit intent implementation Progress, with native policy/queue/doc/test changes and explicit incomplete acceptance; no whole-network, formal Desktop or complete regression claim. Current A9 headful revalidation remains open separately from historical I16 results. Headless existing-requirement work can continue because the A/B audit found no introduced display difference; visible headful closure requires restored rendering access and the same unchanged assertions.

- MP-078/I18: Planner by current agent: continue existing graphics A1/A2/A3/A4 requirements after native WebRTC Progress commit a7d82eb. Latest user goal is still evidence-based existing-feature completion, high quality, clear ownership and autonomous verified commits; approved proxy remains local-only. Workspace checked: tracked tree clean, unrelated .idea-to-code untouched. File changes yes, semantic impact yes, track required yes for the existing WebGPU disabled-policy implementation. Initial ordinary headless and simple software-flag probes returned null in both policies and did not prove enforcement. Actual backend inspection confirms requested diagnostic flags reach Chromium and demonstrates why summary feature status is insufficient: explicit software Vulkan flags produce a real adapter and GPU buffer roundtrip value 42 while SystemInfo still labels WebGPU unavailable_software. Actual identical-backend API probe runtime/mp-078-webgpu-policy-red.log now shows both report-only and disabled return an adapter and read back 42. This is a confirmed missing existing policy, not a new GPU spoofing requirement. Read Core policy/descriptor, Bridge selection, native serialization/registry, GPU requestAdapter/target dependency and current design/scheme/acceptance owners. Scope: native disabled rejects adapter allocation by resolving the standard requestAdapter Promise to null before Dawn requests, while preserving native navigator.gpu/methods, IDL input validation, preferred canvas format and report-only behavior. Do not disable the global GPU process or modify WebGL/Canvas. Add optional native data derived only from the Bridge requirement, source patch 0014, direct WebGPU target GN dependency, matching overlay/metadata and explicit native-policy semantics in existing design owners. No schema/default key migration, new top-level module or engineering document is planned. Controlled software backend flags are fixture-local and never production defaults. Required real API evidence covers usable positive backend, blocked normal/fallback/preference requests, page/frame/popup/dedicated worker where exposed, invalid inputs, independent Profiles, immutable running state and persisted relaunch; native parser inputs remain separately labeled lower-level evidence. Required source/target GN/ordered queue/build/package and regression checks remain explicit. Existing current headful display limitation U7 is carried as incomplete evidence, never silently skipped or called passed. Sequential current-agent Implementer, Validator, Reviewer and Progress Closer gates required.
- MP-078/I18/A1: The existing disabled policy reaches the native GPU adapter request path through the approved Core/Bridge/Carriers/Runtime Adapter chain and resolves adapter requests to null before backend allocation. Matrix: disabled versus usable report-only backend; normal/fallback and valid power-preference options; native IDL TypeError for invalid option values; native object/method/Promise/format behavior preserved; absent or malformed optional native values preserve the native baseline while invalid product policy is rejected by Core; no page wrapper or global GPU disable; static non-sensitive observations and controlled GPU buffer roundtrip; no full rendering identity claim.
- MP-078/I18/A2: Actual API-launched independent Profiles retain policy isolation, unchanged running configuration and correct relaunch/restart behavior across exposed page, iframe, popup and dedicated-worker contexts. Matrix: positive software Vulkan adapter/device/buffer versus enforced null; unavailable contexts are marked not applicable only from native exposure; running edit does not replace the launch plan; stopped and reloaded policy applies; temporary endpoints/data are owned and cleaned through Stop; no formal Desktop equivalence or physical GPU identity acceptance.
- MP-078/I18/A3: Native source/overlay/queue/build dependencies and engineering schemes remain consistent and actual regression results remain truthful. Matrix: 14-patch clean/reverse integrity and unchanged original index, GN checks for the WebGPU and helper targets, actual configured compilation/package hashes, source/typecheck and native API regression; missing usable positive backend would prevent policy acceptance but one is now locally available; existing U7 visible headful limitation stays explicit; rollback/caller state and failure propagation retained; no claim that a failing or unavailable native case passed.

- MP-078/I18: Implementer by current agent: the shared native requestAdapter path now resolves a native null adapter from the standard Promise before Dawn adapter requests when the exact optional disabled policy is present. Bridge selects the patch, native preparation recognizes the requirement, serialization derives only its disabled setting, and renderer forwarding retains the value even in minimal configurations. Added patch 0014 across the helper component and WebGPU call site/declared GN dependency. Both affected native GN checks already pass; native compilation is running. Added a plan/policy preparation/permission case and real API page/frame/popup/worker software-backend device/buffer matrix plus separately labeled eight-case native parser test. Tests preserve native API/Promise/options, WebGL, state transitions and isolation; controlled backend flags remain fixture-local. Updated existing scheme/design/overlay metadata and product test command. No Core schema migration, global GPU disable, native getter replacement or formal Desktop claim. Final queue, build/package, positive/negative product and regression validation remain required.

- MP-078/I18: Implementer evidence refinement by current agent: actual controlled software-backend API/native policy and eight native-parser cases pass (runtime/mp-078-i18-product-focused.log). Report-only produces real devices with buffer value 42 in page/frame/popup/dedicated worker for all five request forms; disabled returns null, native Promise/IDL/format remain, WebGL stays available, and isolation/running-edit/relaunch/API-restart assertions pass. The same committed test failed against the old package because disabled still returned an adapter (runtime/mp-078-i18-product-red.log). Native compilation succeeded in 37 steps and canonical package was updated after active-process/path guards. Full repository/typecheck passes 256 cases (runtime/mp-078-i18-repository.log). Updated Core/matrix graphics reopen explanation together to acknowledge bounded adapter-policy evidence while keeping the surface unverified for remaining audio/coherence observations. Full native regression, final queue/index/package identity and review are still required; U7 is not relabeled passed.

- MP-078/I18: Validator by current agent: local A1/A2 pass actual Local API/owned-Chromium positive and negative matrices (runtime/mp-078-i18-product-focused.log): native page/frame/popup/dedicated-worker APIs, five normal/fallback/preference request forms, usable software-device buffer value 42 under report-only, null adapters under disabled, preserved native Promise/IDL/format/WebGL, invalid product input rejection, per-Profile isolation, immutable running configuration, return to report-only and API-restart persistence. Eight separately labeled Runtime Adapter native-parser cases prove exact optional-policy activation against an available backend without a formal API equivalence claim. The old-package test fails on the original ignored disabled policy. Current full npm/typecheck regression passes all 256 cases with no failures/skips (runtime/mp-078-i18-repository-final.log), including source/functional/fixture and actual metadata API evidence. Both native GN targets pass; configured native compilation succeeds in 37 steps; canonical package executable/DLL hashes equal the build. All 14 queue patches pass clean/reverse checks, and indexed-blob comparison proves all 32 file bytes match the queue with original real index unchanged (runtime/mp-078-i18-source-integrity.json and runtime/mp-078-i18-package-hashes.json). Native Canvas/Float/WebGL/Fonts/Worker flags return status ok (runtime/mp-078-i18-native-verifier.log). Full native suite reports 18 cases, 17 pass/one fail/zero skips in runtime/mp-078-i18-product-all.log; the sole failure remains U7 headful/cross unavailable window bounds, matching the previously recorded exact pre-I17/candidate baseline failure. A3's source/build/regression-recording criteria are satisfied within its stated scope, but this is not a complete native regression pass and U7/I17-A3/A9 headful acceptance remain incomplete. Graphics surface stays unverified; no physical GPU identity/coherence or formal Desktop acceptance is inferred.

- MP-078/I18: Reviewer by current agent: reviewed native component/parser/forwarding/nullable Promise guard and direct GN dependency, Bridge selection/native translation, Core/matrix scope, metadata, all new functional/API/parser tests and actual final logs. The guard runs before RequestAdapterImpl rather than altering global GPU flags, preserving native WebGL/Canvas and standard object/IDL semantics. Both parsers activate only the exact optional value; the minimal native-parser disabled case also exercises forwarding without unrelated fingerprint fields. Positive device/buffer roundtrips and the old-package failing test establish a real policy gap and correction, while null/null or feature-status labels are explicitly insufficient. Tests cover five options and all four exposed contexts, invalid input, state and isolation; software flags are confined to temporary fixture settings. Actual GN checks and matching 14-patch/32-file source/index/build/package evidence support maintenance boundaries. Core and matrix remain unverified for the wider graphics/audio/coherence scope; no schema migration or new module was added. Read-only live Diagnose remains free of adapter/device side effects. Existing U7 headful failure is preserved rather than skipped or fixed by synthetic geometry. Current configured Windows runtime is the tested platform; no physical GPU or other-platform acceptance is claimed. No local A1/A2 policy blocker found; A3 records truthful partial broader regression and parent must remain In Progress. Recommend a bounded implementation Progress commit, not whole-task completion.

- MP-078/I18: Closer Progress audit by current agent: reconciled current Planner, Implementer, actual Validator and Reviewer records for local A1-A3. The existing disabled adapter-policy gap is corrected with real usable-backend controls, native API/context/options/state evidence and required source/GN/build/package integrity; 256 repository cases and 58 focused owner/carrier checks pass. All 18 native cases ran with 17 pass/one retained U7 headful failure and no skips. Local A3 explicitly records that wider incomplete evidence rather than converting it into a pass. Commit intent implementation Progress for the bounded policy, native patch and synchronized Core/scheme/validation records; parent remains In Progress for U7/I17-A3/A9, audio and remaining surface/context/network evidence. No completed parent handoff, general GPU identity, physical GPU, other-platform or formal Desktop acceptance is represented. Source, package and original native index are reconciled; unrelated .idea-to-code remains untouched.

- MP-078/I19: Planner by current agent: continue existing A1/A2/A3/A4 native data correctness after WebGPU Progress commit 38e690e. Latest user goal remains autonomous evidence-based fixes and real acceptance with unchanged module boundaries; workspace checked, only unrelated .idea-to-code untracked. File changes yes, semantic impact yes, track required yes for reproduced numeric mapping/diagnostic failures. Scope classification: continue the parent with a new local numeric execution item and link MP-076's test-evidence correction, before returning to existing audio work. Audio off/stable currently render the same nonzero PCM hash with matching getChannelData/copyFromChannel; its implementation remains unfinished. The first hardware side observation used UI/native names cpuCores/memoryGb rather than Core concurrency/deviceMemory and is not product failure evidence. Correct canonical public API probe then proves CPU 6 applies while configured deviceMemory 0.5 is observed as 8, with failed native Diagnose (runtime/mp-078-hardware-canonical-probe.log). A second canonical probe proves deviceScaleFactor 1.1 is observed as native float32 1.100000023841858 while the plan expects 1.1, causing a false mismatch (runtime/mp-078-native-precision-probe.log). Read Core schemas, UI-to-schema mapping, Bridge requirements, native serializer/hardware parser/struct, strict diagnostic comparison and current tests/docs. Plan: retain original Core data; Browser Bridge projects known float32 browser observables to native precision and validates numeric range, without weakening general diagnostic equality. Native hardware stores fractional positive finite float memory, accepts proper unsigned concurrency values, and ignores malformed optional native inputs instead of clamping them into invented positive values. Native serialization validates the artifact boundary before writes. Add patch 0015 with matching overlay and source checks; correct MP-076 metadata test to canonical concurrency. Validate real API fractional/decimal/default/boundary hardware and DPR with native isolated Diagnose, worker/page/frame propagation, state/isolation/restart, rejected numeric limits before side effects and separately labeled native parser inputs. Required GN/build/package/ordered queue/index and current source/native regression remain explicit. U7 stays incomplete; no full Desktop, hardware diversity or broader fingerprint claim. Sequential current-agent role gates required.
- MP-078/I19/A1: Canonical valid fractional memory and decimal DPR survive the approved launch chain with expected values projected to the browser's numeric representation; Core persisted values remain unchanged and strict native Diagnose reports the actual projected match. Matrix: 0.25/0.5 and decimal memory, 1.1 DPR and existing integral values; unsigned concurrency boundaries; negative/non-finite/overflow/underflow inputs rejected before launch writes or ignored only at the explicitly tested optional native parser boundary; no global tolerance relaxation or fabricated getters.
- MP-078/I19/A2: Actual API/Profile/native observations and applicable page/frame/worker contexts retain isolation, immutable running configuration and correct relaunch/persistence. Matrix: ordinary values and largest native concurrency representation; schema invalid inputs and unavailable launch cases; stopped/running/failed transitions, config cleanup and static error reporting; canonical field names and exact persisted data; lower-entry parser evidence stays separately labeled; no formal Desktop equivalence.
- MP-078/I19/A3: Native source/overlay/queue/declared dependencies and Core/Bridge design evidence remain consistent; source/typecheck and available native regressions are recorded truthfully. Matrix: actual scoped GN checks, compilation/package hash identity, 15-patch clean/reverse and original-index integrity, new product tests plus previous graphics/locale/storage/control observations; U7 remains a concrete incomplete visible-session dependency and cannot be skipped or called passed.

- MP-078/I19: Implementer by current agent: added shared native numeric contracts inside Browser Bridge, projected device memory and all screen/viewport/context scale expectations to float32 without changing Core resources, and retained strict diagnostics. Native serialization rejects unsafe/noncanonical artifacts before writes. Native helper hardware now supports uint32 concurrency and fractional float memory, validates finite/range inputs and ignores invalid optional values rather than inventing one. Added patch 0015 with matching overlay/metadata/queue records, a functional projection/ownership/boundary case, actual API numeric/context/diagnostic/state/isolation/error matrix and separately labeled secure-origin native parser cases. Typecheck and seven focused source/functional checks pass; native component GN check passes and configured compilation succeeds in 36 steps. Corrected MP-076 metadata input to canonical concurrency, with no persistence implementation or unknown-field policy change. Updated existing design/scheme/acceptance owners. Real native tests, package/queue/index checks and review remain required.

- MP-078/I19: Validator return and Planner test refinement by current agent: full repository/typecheck passes 257 cases and 15-patch clean/reverse checks pass. Actual native parser passes all 14 cases, including float32 extrema and unsigned concurrency. The real API case passes fractional/decimal/unsigned/context/strict-Diagnose paths but its repeated-negative loop fails after the first expected failed launch: current Profile Core and Desktop gating intentionally allow launch only from ready/stopped, so the next failed-state attempt returns 400 before runtime. This test assumed a recovery path that is not currently exposed. Do not alter lifecycle policy inside a numeric patch merely to satisfy the assertion. Isolate each numeric invalid case in its own real API-created Profile, preserve the failed status and unchanged configuration evidence, and keep stopped/relaunch persistence on the valid Profile. Audit the missing public recovery workflow separately under Profile Core before deciding its own implementation; no I19 recovery claim is made. U7 remains unchanged.

- MP-078/I19: Validator by current agent: local A1/A2 pass actual API/native page/frame/popup/dedicated-worker fractional memory 0.25/0.5/0.1, decimal DPR 1.1/1.3, uint32 maximum concurrency, original Core precision, strict isolated-reader Diagnose and deliberately retained running-change mismatches. Stop/relaunch, independent Profile isolation, failed limit launches with unchanged config files and API restart persistence pass in runtime/mp-078-i19-product-api-final.log and current runtime/mp-078-i19-product-all.log. Fourteen separately labeled Runtime Adapter secure-origin parser cases pass, including missing/invalid values, fractional/decimal memory, uint32 maximum and positive float32 extrema; these do not claim formal API equivalence. The old package fails the same test at observed memory 8 versus requested 0.5. Current full repository/typecheck passes all 257 cases, including the corrected canonical MP-076 resource test (runtime/mp-078-i19-repository.log). GN helper target check passes; configured native compilation succeeds in 36 steps and canonical executable/DLL match build hashes. All 15 queue patches pass strict clean/reverse checks; all 32 source file bytes match the queued blobs with the real original index unchanged (runtime/mp-078-i19-source-integrity.json and runtime/mp-078-i19-package-hashes.json). Native Canvas/Float/WebGL/Fonts/Worker flags exit zero with status ok (runtime/mp-078-i19-native-verifier.log). Full native result is 20 cases, 19 pass/one U7 headful/cross failure/zero skips, not a full pass. A3 records available evidence and this unchanged limitation truthfully. The earlier repeated-negative test assumption is corrected with independent API-created failed Profiles; actual missing recovery after configuration correction is separately reproduced and tracked as MP-086, with no lifecycle bypass added here. Numeric behavior is accepted within local scope, while U7/I17-A3/A9 and broader fingerprint evidence remain incomplete.

- MP-078/I19: Reviewer by current agent: reviewed the complete Bridge, carrier, native source/patch, parser/API tests and validation artifacts independently from the implementation summary. Core retains original resource precision; a shared Bridge contract projects only known float32 observables across screen, viewport, context and memory. Strict Diagnostics equality is unchanged and the real running-configuration mismatch test still fails correctly. Native unsigned concurrency and fractional memory match the Blink return types, invalid optional native inputs preserve baseline values, and malformed plan artifacts are rejected before writes. Queue/overlay/source bytes and packaged binary hashes agree; the real native index is unchanged. Rejected launches use independent Profiles rather than bypassing lifecycle checks; corrected retry remains a separately reproduced MP-086 task. API restart input is canonical concurrency, not an arbitrary internal JSON key. No global proxy/defaults, user data, schema policy, formal UI claims or unrelated files changed. Current native regression is 19/20 with the existing U7 failure, not a complete pass. No additional blocker found for an explicitly bounded implementation Progress commit.

- MP-078/I19: Closer by current agent: reconciled the recorded Planner, Implementer, independent Validator artifacts and Reviewer findings for local A1-A3. A1/A2 numeric behavior is validated by actual API/native observations and separately labeled parser inputs; A3 source/build/package/integrity checks pass, but its full-regression/visible-session portion remains incomplete due U7. Commit intent is implementation Progress, not closeout or task Done. Parent remains In Progress for U7 and broader fingerprint/network acceptance; no completed delivery is claimed. MP-086 is only planned here, and MP-076 retains incomplete formal UI acceptance. Final focused ledger/source/numeric checks pass 56 cases without skips.

- MP-078/I20: Planner by current agent before product edits: continue existing audio completeness under A1/A2/A3/A4 after MP-086 Progress eb1984e; workspace is clean except unrelated .idea-to-code. File changes yes; semantic impact yes; tracked yes for the existing ignored audioNoise=stable option. Actual controlled nonzero OfflineAudioContext output is identical under off/stable in runtime/mp-078-audio-policy-probe.log, while source confirms no audio native configuration/implementation; that probe's internal hardware field names are not accepted hardware evidence. Read current graphics schema, Bridge/noise requirements, native config/renderer forwarding, OfflineAudioContext completion, AudioBuffer copy/get/write behavior, RealtimeAnalyser time/FFT paths and direct GN dependencies. Current Web Audio normative buffer mutability, bounds/copy semantics and byte quantization govern compatibility. Open-source research is evaluated for compatible implementation practices, not copied as a product requirement. Keep default off and the existing schema; use the persisted Fingerprint resource ID as a stable audio seed input in the Bridge artifact, hashed by native configuration mapping independently from Canvas. Stable native behavior applies a deterministic one-float32-step perturbation to finite nonzero generated samples, never inventing silence or replacing JS accessors. Apply once before OfflineAudioContext completion exposes its mutable rendered buffer, preserving event/Promise identity and subsequent native get/copy/write operations. Analyser time and FFT read paths use the same deterministic input-sample transform on analysis copies; float/byte conversions, ranges and live graph processing remain native. No per-getter buffer mutation or accumulating noise. Worker constructors absent by specification remain inapplicable; applicable page/frame/popup contexts need actual native observations. No detection-resistance, real-hardware identity or broader graphics-coherence claim follows from a changed hash. Required types: old-package actual API red, actual new native positive/negative/repeat/isolation/relaunch/persistence and error/mutability/silence/analyser matrices; separately labeled native parser cases; scoped GN checks, source build/package hashes, 16-patch clean/reverse/source-index integrity and repository/native regressions. U7 stays incomplete. Sequential current-agent gates are required; no parent Done from this bounded item.
- MP-078/I20/A1: Existing off/stable policy is implemented through Core -> Bridge -> owned native runtime; off matches absent policy, stable alters a positive generated sample and remains stable for one Fingerprint across repeat reads/contexts/relaunch, with different resources and running configuration isolated. Matrix includes absent/invalid native input, explicit default restoration, persisted API/browser restarts, native config cleanup and no default-policy change.
- MP-078/I20/A2: Native audio compatibility is retained: same completion event/Promise buffer, getChannelData/copyFromChannel identity and partial bounds, mutable writes/copyToChannel, silence/zero/nonfinite treatment, native invalid-channel/invalid-FFT errors, finite output/sample metadata and unchanged Analyser byte quantization from matching float samples. Applicable page/frame/popup contexts and absent worker constructors are classified honestly; live playback processing is not modified by analyser reads.
- MP-078/I20/A3: Native helper, overlay, direct GN dependencies, queue and package agree; source/type/repository/current native regression evidence is recorded. A full pass is forbidden while U7 headful bounds remain failed; formal Desktop clicks, hardware diversity and broad identity coherence remain outside this item's accepted claims.

- MP-078/I20: Implementer by current agent: actual old-package API red in runtime/mp-078-i20-old-package-red.log first passes native off/stable compatibility probes across page/frame/popup, then fails the required nonzero PCM difference with identical hashes, proving the ignored option. Bridge now emits a native patch requirement with persisted Fingerprint ID as stable seed input; native mapping consumes full UTF-16 input with an audio prefix, keeps Canvas mapping unchanged and rejects missing/invalid stable seed artifacts. Native optional policy/seed parsing is forwarded through browser and renderer paths, including audio-only configuration. The helper performs deterministic one-step finite sample perturbation, preserves zero/nonfinite values and refuses finite overflow; off skips offline and FFT loops. Offline completion transforms the generated buffer once before exposing it, with no AudioBuffer getter/copy/write changes. Analyser uses the same transform on time/FFT read copies, preserving the live input buffer and native conversion/cache code. Added the direct webaudio GN dependency, patch 0016, matching overlay/metadata, focused policy/Unicode/default/artifact validation and real API/native audio matrices plus 13 lower-entry parser inputs. Owning Bridge/matrix/component documentation is updated. Scoped webaudio GN check passes; compilation is in progress and no current native acceptance is claimed. Fifteen focused functional/source cases pass after correcting the new pending-metadata fact entry to its existing typed object contract; validation status is still unverified. No default policy, schema migration, private proxy or formal UI behavior was changed.

- MP-078/I20: Validator return and Implementer refinement by current agent: new-package focused native acceptance initially failed the exact analyser time float/byte relation. Before changing product code or weakening comparison, actual public API fixed-input observations in runtime/mp-078-i20-byte-rounding-probe.log prove the existing off path with input 0.2499999850988388 returns float 0.2499999850988388 and byte 160: JavaScript double arithmetic predicts 159, while the unchanged C++ expression rounds its float addition/multiplication before conversion and predicts 160. All 512 off samples and all stable samples match the exact float32 expression; double arithmetic mismatches 512 off samples and 247 stable samples. Source diff confirms native byte scaling/conversion was not changed. Gap classification: test arithmetic model, not a demonstrated implementation mismatch. Updated the byte-time assertion to the native float32 operation sequence with exact equality; no tolerance, native converter or Diagnostics relaxation was introduced. Keep the failed focused log and independent control evidence; actual final API/parser acceptance still awaits rerun.

- MP-078/I20: Implementer evidence update by current agent: corrected byte-time test uses exact native float32 operations after the independent default-off control; no product converter or diagnostic comparison changed. Added native generated nonfinite/signed-zero preservation, short-prefix/copy-tail compatibility and rejected-policy persistence checks. Focused actual API/native audio case and all 13 native parser inputs now pass (runtime/mp-078-i20-product-final.log); the subsequently added rejected-policy stored/running identity assertion is included in the current full regression. Fingerprint Core and matrix keep graphics.rendering unverified while replacing the obsolete missing-audio-evidence explanation with current bounded audio/native observations and the pre-existing GPU/rendering coherence limitation. Live read-only Diagnose remains unchanged and does not create audio graphs. Both affected GN checks pass, fresh source compilation succeeds in 40 steps, canonical package hashes match, 16-patch clean/reverse checks pass and all 35 native file blobs exactly match the queue with the original index unchanged. Patch record now reflects those bounded source/build/runtime verification facts. Full current repository/native regression and sequential Validator/Reviewer/Closer evidence remain pending; U7 and broad parent criteria are not closed.

- MP-078/I20: Implementer style refinement by current agent after source review: moved the two new native helper includes into each file's existing standard/project include groups. No function, expression, dependency or audio behavior changed. Regenerated patch 0016 against the recorded five original preimages; queue/source/build/package identity must be re-established for this exact final source before committing. Prior semantic native results remain recorded, not silently relabeled as validation of the final binary. Incremental rebuild and final-source checks are required; no new feature scope or acceptance rule is introduced.

- MP-078/I20: Validator by current agent: final source package passes the actual audio API matrix and all 13 optional native parser inputs within runtime/mp-078-i20-product-all-final.log. Local A1 observes a nonzero generated PCM positive control changed only by stable policy, different stable Fingerprint resources, immutable running config, unchanged second Profile, restoration to off, rejected invalid policy retaining stored/running identity, and exact stable values after independent API/browser restart. Local A2 observes page/frame/popup output agreement, shared event/Promise buffer, repeated reads without accumulation, mutable get/copy/write behavior, partial-copy tails and short prefixes, silence and generated nonfinite/signed-zero handling, native channel/FFT exceptions and analyser float/byte behavior. Byte-time comparison is exact native float32 arithmetic; frequency conversion allows only the single byte boundary induced by exposed float32 dB versus native double conversion, with original conversion code unchanged. Source-only configured IDL inspection confirms AudioBuffer, AudioContext and OfflineAudioContext are Exposed=Window; no worker constructor or worklet navigator is manufactured or claimed as actual worker audio coverage. Native parser results are lower-entry evidence, explicitly not Local API or formal Desktop equivalence. Final-source full native regression: 23 cases, 22 passed, one existing MP-078/U7 headful/cross bounds failure, zero skips (208800 ms). Earlier pre-style full regression had the same 22/23 disposition and is not substituted for this final result. Public HTTPS/valid exit-IP through the approved proxy, Cookie, control, graphics, hardware, recovery and native network-policy cases pass independently; no public-Internet claim comes from the parser fixtures. npm/typecheck passes 259 cases in runtime/mp-078-i20-repository-final.log, including actual metadata HTTP cases and supporting functional/source/fixture checks. Focused policy/source validation passes 15, ledger/source checks pass 54. Both native helper and webaudio GN checks pass. Source build succeeds in 40 steps and final include-order-only rebuild succeeds in 12 (runtime/mp-078-i20-native-build-final.log). Guarded final package completes with zero active target processes; chrome.exe and chrome.dll build/package SHA256 values agree in runtime/mp-078-i20-package-hashes-final.json. Final 16-patch clean/reverse checks pass, and private-index staged blob verification confirms exact bytes for all 35 native files with original actual index unchanged (runtime/mp-078-i20-source-integrity-final.json). Final native five-flag verifier exits 0/status ok in runtime/mp-078-i20-native-verifier-final.log, and post-test canonical product process count is zero. Local A1/A2 pass their bounded policy/compatibility scope; A3 remains incomplete for U7/full-regression and broad parent criteria. No complete native-regression, formal Desktop, hardware-identity or detection-resistance claim is made.

- MP-078/I20: Reviewer by current agent: reviewed the final complete patch, Bridge/config changes, native implementation, public API and parser tests, final validation artifacts and owning docs independently from implementation confidence. The seed is resource-owned input, mapping consumes full UTF-16 with a purpose prefix and does not change existing Canvas mapping. No new schema knob, random per-read state, default-policy change or JavaScript accessor replacement appears. Generated offline buffers are transformed once before either completion API exposes them; mutable buffer methods remain untouched. Analyser reads transform copied samples and leave the live input/ring buffer, byte converters, smoothing/cache state and playback graph unchanged. Off avoids the added processing loops; zero/nonfinite handling and finite overflow are explicit. Native optional parsing accepts only exact stable policy/nonnegative integer seeds, including zero, and audio-only forwarding is covered. Checked the final direct GN dependency, include-order refinement, source/overlay/queue byte identity and actual package hashes; original native index remains unchanged. The initial quantization failure was resolved only after independent native default-off proof, with exact float32 byte-time expectations and no global tolerance change. Tests meaningfully exercise generated positive signals, compatibility, state/isolation/restart and invalid inputs, while fixture parser evidence and Window-only IDL applicability stay separately classified. Final native 22/23 and missing visible-session/formal UI coverage remain explicit; controlled policy success does not establish broad GPU/rendering identity coherence or detection resistance. New MP-087 is planning of a separate reproduced API bug only, with no hidden Proxy product changes in this diff. No remaining blocker for an implementation Progress commit; I20/A3 and the parent cannot be Done.

- MP-078/I20: Closer by current agent: reconciled Planner, Implementer refinements, independently observed Validator results and substantive Reviewer evidence for local A1-A3. Bounded A1/A2 audio policy and compatibility criteria pass; A3 current native regression is still 22/23 with the concrete U7 visible-session failure, and broad parent criteria remain incomplete. Commit intent is implementation Progress, not closeout or finished delivery. Keep MP-078 In Progress and graphics.rendering unverified for its pre-existing broader coherence requirement; replace only its stale missing-audio explanation. The final native source has two passing GN checks, final 12-step rebuild/package hash identity, 16-patch/35-file exact correspondence and unchanged original index; 259 repository cases and 59 final source/ledger/functional checks pass. The failed old-package and first new-package runs remain recorded with their exact causes. No missing Desktop/hardware/endpoint fact is fabricated. MP-087 is separately classified Ready with Planner/D1 evidence and no implementation. User-authorized independent work continues after this Progress commit rather than representing the parent as complete.

Role Gates:

- Planner: Current agent recorded goal, scope, acceptance, classification, product path, planned item order, and validation types for MP-078/A1 through MP-078/A5 before item implementation. MP-078/I11 additionally records reproduced A6/A7 defects; I12-I15 record bounded tooling/evidence plans. I16 records A9 planning; I17 records native WebRTC block and baseline/dependency checks; I18 records the existing ignored WebGPU disabled policy, available positive software backend, local acceptance and unchanged headful limitation. I19 records reproduced canonical fractional-memory and DPR precision failures with acceptance-linked numeric matrices before edits. I20 records the existing ignored audio option, bounded native design, A1-A3 and validation matrix before edits.
- Implementer: MP-078/I2 records validation-only progress for MP-078/A1; MP-078/I3 records Fingerprint Core, matrix, and test changes for MP-078/A2; MP-078/I5 records validation-only progress for MP-078/A3; MP-078/I6 records runtime verifier, test, Fingerprint Core, and matrix changes for MP-078/A4; MP-078/I8 records no product-code change for MP-078/A5 because required external endpoints are not configured. MP-078/I10 corrects scope applicability and adds independent exposed Worklet observations for MP-078/A2 and MP-078/A4 without changing runtime spoofing or Bridge contracts. I15 implements native collector isolation; I16 implements the policy-checked native screen/window mapping; I17 implements native WebRTC block, direct target dependencies, GN checks and the elapsed-time probe bound. I18 implements native adapter denial, Bridge/native config propagation and dependency declarations, with matching Core/matrix evidence and positive-control acceptance rules. I19 implements shared Bridge numeric projection, unsigned/fractional native hardware and patch 0015 without mutating Core resources. I20 implements native generated-buffer/analyser policy, stable resource mapping, patch 0016 and documented compatibility, with no default/schema change.
- Validator: MP-078/I2 and MP-078/V1 record validation type real product-path for MP-078/A1 using the configured MaskPilot Chromium executable and observed browser evidence; MP-078/I4 and MP-078/V2 record source-only and full repository validation for MP-078/A2; MP-078/I5 and MP-078/V3 record patch verification, build, package, and real product-path runtime validation for MP-078/A3; MP-078/I7 and MP-078/V4 record source-only, typecheck, and real product-path runtime validation for MP-078/A4; MP-078/I8 and MP-078/V5 record source-only and environment inspection for MP-078/A5, with endpoint-backed network identity left unverified. I15 and I16 record current real product-path and supporting evidence; I16 retains its historical A9 evidence. Current I17 Validator maps local A1/A2 to actual constructor/endpoint/native-parser results, 255 repository checks, two native GN checks, final build/flags, matching package hashes and 13-patch/30-file integrity. Local I17 A3 and A9 visible headful revalidation remain unverified after the same baseline/candidate window-bounds failure. Current I18 Validator records 256 repository cases, native GPU positive/negative matrices, eight parser inputs, two GN checks, 14-patch/32-file integrity and native flags; full native result is 17/18, with the existing U7 failure retained. I19 records 257 repository tests, canonical API numeric/persistence matrices, 14 native parser inputs, 15-patch/32-file integrity and matching package hashes; 19/20 native regression retains U7. I20 final source has 259 repository cases, actual audio API plus 13 parser inputs, 16-patch/35-file integrity, GN/build/package/flags evidence and a 22/23 native result retaining U7.
- Reviewer: Current agent's sequential I10-I16 review records cover context applicability, native graphics/decoded pixels, Core/matrix consistency, tooling failures, native diagnostic isolation and current screen metadata/scale/argument boundaries. I16's first review reopened a reproduced native spelling gap and accepted it only after actual rejection/cleanup validation. Exposed Worklet fields and applicable worker graphics pass; context display/capabilities and broader graphics/network requirements remain unverified. No schema migration, Bridge bypass or formal UI acceptance is introduced. Current I17 Reviewer also returns and resolves the real GN private-dependency failure, reviews the baseline/candidate headful limitation and recommends Progress only while local I17 A3 is incomplete. Current I18 review covers native nullable adapter enforcement, direct dependencies, positive device controls, source/index/package identity, unchanged API/graphics contracts and explicit U7 limitation. I19 reviews numeric contracts, unchanged strict diagnostics, native ranges, actual test evidence, lifecycle scope separation and missing visible-session coverage. I20 reviews native sample/data lifetime, unchanged mutable/quantization semantics, resource seed mapping, final source/package identity and remaining U7 limitation.
- Closer: Current agent accepted bounded I10-I16 only after reconciling each item's five gates; I16/A9 closes its local native screen criteria, not the parent task. Parent remains In Progress because broader surface/context and endpoint-backed network evidence remain incomplete. I12 resolves the unsupported patch-queue drift inference; progress commits do not establish parent Done. Current I17 Closer records implementation Progress only: local A1/A2 are accepted, A3/current A9 visible-session validation remains incomplete, and the parent remains In Progress. Current I18 Closer accepts its bounded policy/evidence criteria for implementation Progress while retaining the 17/18 native result and all unrelated incomplete acceptance. I19 permits implementation Progress only; its A3 full-regression portion and parent acceptance remain incomplete. I20 reconciles its five sequential gates for implementation Progress only, retaining local A3/U7 and broader incomplete parent acceptance.

Risks:

- MP-078/R1: Product fingerprint acceptance must not rely on system Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browsers.
- MP-078/R2: Local Chromium source/build/output paths are developer-local dependencies and must not be hardcoded into committed code or docs.
- MP-078/R3: Network and WebRTC acceptance may require external endpoints, proxy credentials, or network permissions that are unavailable in the current environment.

Residual Risks:

- MP-078/RR1: Complete network identity acceptance still depends on endpoint-backed WebRTC ICE, proxy egress, DNS resolver, TLS/ALPN, QUIC, and HTTP evidence collected through the product browser path.
- MP-078/RR2: Generic `http_proxy` and `https_proxy` environment variables may affect development tooling, but they are not MaskPilot product evidence and must not be treated as configured browser proxy or WebRTC diagnostics.
- MP-078/RR3: Worktree queue verification snapshots affected files without taking a checkout-wide lock; avoid concurrent source mutation during the check. The current configured snapshot passes, and no source drift is established.
- MP-078/RR4: Applying a queue stops on the rejected patch but preserves earlier successful applications. Inspect checkout state before retrying; no transactional rollback or remote fetch/sync acceptance is claimed by wrapper control-flow tests.

- MP-078/RR5: Logical screen metadata preserves native monitor IDs/list/origins and color/permission data. Physical multi-monitor movement/hotplug, permission-gated screen management and the wider window-manager behavior are outside the bounded A9 evidence; full display/context surfaces remain unverified.

Validation:

- MP-078/V16: Local I20/A1/A2 policy and compatibility pass actual API/owned-native and supporting parser/source matrices; I20/A3 retains U7 with the final 22/23 native result. Current compile/package, 16-patch/35-file identity, 259 repository cases and exact float32 control evidence are in the I20 Validator record. Broader graphics coherence and formal Desktop acceptance remain unverified.

- MP-078/V1: Passed for MP-078/A1. Real product-path validation: `npm run chromium:verify-runtime -- -CanvasNative -CanvasFloat -WebGlNative -FontsNative -WorkerNative` launched the configured MaskPilot Chromium product executable and returned `status: ok`, with observed values including userAgent `MaskPilotVerify/1.0`, Accept-Language `fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7`, Sec-CH-UA containing `MaskPilotBrand`, timezone `America/New_York`, winterOffset `300`, summerOffset `240`, contexts `iframe` and `worker`, service worker UA/platform/language/timezone/hardware evidence, canvas RGBA `[1,0,0,255]`, canvas float samples, WebGL vendor `MaskPilot WebGL Vendor`, and font fallback metrics.
- MP-078/V2: Passed for MP-078/A2. Source-only and full repository validation: `npm test` completed with 209 passing tests after Fingerprint Core and `fingerprint-implementation-matrix.md` recorded `identity.ua-client-hints` and `locale.time` as `passed`, and `display.hardware`, `graphics.rendering`, `font-text.metrics`, `media.capabilities`, `network.identity`, `context.propagation`, and `automation.indicators` as `unverified` with concrete missing evidence. Whitespace validation passed with `git diff --check`.
- MP-078/V3: Passed for MP-078/A3 with caveat. Source-only patchset validation: `npm run chromium:verify-patches` passed clean-index apply checks for all 11 Chromium 122 patch files. Worktree validation recorded a concrete non-clean checkout caveat: forward `-Worktree` failed because component files already exist, and reverse `-Worktree -Reverse` failed on `0009-maskpilot-worker-service-navigator-override.patch`. Build validation: `npm run chromium:build` completed with `Everything is up-to-date Nothing to do`. Package validation: `npm run chromium:package` produced `browser\chromium\dist\win64-dev`. Real product-path validation: `npm run chromium:verify-runtime -- -CanvasNative -CanvasFloat -WebGlNative -FontsNative -WorkerNative` returned `status: ok` from the configured MaskPilot Chromium product executable.
- MP-078/V4: Passed for MP-078/A4 with one explicit unavailable context. Source-only validation: `node --test tests\chromium-source-assets.test.mjs tests\fingerprint-surface-closure.test.mjs` passed with 11 tests and confirmed the runtime verifier contains worker, shared worker, service worker, and AudioWorklet probes. Typecheck validation: `npm run typecheck` passed. Real product-path validation: `npm run chromium:verify-runtime -- -WorkerNative` returned `status: ok`, contexts `iframe`, `worker`, and `sharedWorker`, service worker evidence matching UA/platform/language/timezone/Client Hints/hardware, and AudioWorklet output `AudioWorklet navigator unavailable`.
- MP-078/V5: Recorded unavailable endpoint-backed evidence for MP-078/A5. Source-only and environment inspection found no MaskPilot-specific STUN, TURN, WebRTC, DNS, TLS, QUIC, diagnostic endpoint, or network-exit configuration; only generic `http_proxy` and `https_proxy` environment variables were present. Relevant source inspection found existing HTTP exit-IP proxy check support in Local API and Proxy Core, but no complete locally configured endpoint suite for WebRTC ICE, DNS resolver, TLS/ALPN, QUIC, or product-browser exit evidence. `network.identity` remains `unverified`.
- MP-078/V6: Passed for local MP-078/I10 under MP-078/A2 and MP-078/A4. Real product-path browser observation artifacts runtime/mp-078-i10-native.log and runtime/mp-078-i10-product.log contain native New York and actual Profile Paris Worklet Intl/Date values with expected seasonal offsets, valid native audio timing, empty unavailable reads and navigator explicitly not applicable. Fixture-only/source-only npm test passed 229 checks; governance acceptance tests passed 38 checks. Four product-runtime cases passed with zero skips, including a public HTTPS HTTP 200 through the approved proxy. This supersedes the historical Worklet navigator gap in MP-078/V4 and proxy-access dependency in MP-078/V5 without closing broader worker-graphics or network evidence.
- MP-078/V7: Passed for local MP-078/I11, directly validating A6/A7 and advancing A2/A3/A4. Real product-path: five product-runtime cases passed without skips; native verifier returned status ok with CanvasNative, CanvasFloat, WebGlNative, FontsNative and WorkerNative. Build/package: offline compilation succeeded and packaged native DLL hash equals the rebuilt DLL. Source-only: all 11 patches apply in clean-index order; Core/matrix context status agrees. Fixture-only/source-only/typecheck: 231 repository tests passed. Detailed context/pixel/error/isolation/persistence mapping and ignored log paths are in the I11 Validator record. Formal Desktop UI and the parent's remaining surface/network requirements are not covered by this evidence.
- MP-078/V8: Passed for local I12/A8; advances A3. Fixture-only executable Windows CLI cases and source-only/typecheck repository suite passed 232 checks without skips. Actual configured queue clean-index roundtrip and worktree snapshot reverse passed all 11 patches. Source/index integrity evidence and final log paths are in I12 Validator. This supersedes V3's independent reverse-check caveat; no current drift is proven. The script change does not alter native product code, so existing I11 browser evidence remains unchanged rather than being relabeled as new CLI acceptance.
- MP-078/V9: Passed for I13/A1 under parent A3. Actual configured offline build CLI exited 0 with a no-op up-to-date result; fixture native generation/build failures return nonzero, stop dependent stages, and preserve caller state. Default/offline argument forwarding and absent paths are covered. Full suite passed 233 tests without skips, plus 44 ledger/source checks after final evidence updates. This validates the Windows build wrapper and does not claim a fresh compilation or formal browser/UI behavior.
- MP-078/V10: Passed for I14/A1 and I14/A2 under A3. Full suite passed 239 tests without skips; final ledger/source checks passed 44. Actual isolated Git CLI verifies apply failure stops before later changes, successful apply updates the index, and exported Unicode/binary patch data restores exact bytes. Fixture-only fetch/sync/native export failures verify return propagation, caller-state restoration and partial-artifact cleanup. Detailed evidence and scope exclusions are in I14 Validator. No actual remote download, synchronization or additional browser acceptance is inferred.

- MP-078/V11: Passed for I15/A1 and I15/A2 under parent A1/A2. Real product-path Local API native diagnostic collection reports the original UA as a mismatch despite a page getter providing the current expected fake UA, preserves native language/timezone and leaves getter count/current URL unchanged. Five report records survive restart. Full actual product regression passes six cases without skips (runtime/mp-078-i15-product.log); repository/typecheck regression passes 241 cases and final focused failure/provenance/governance checks pass 43. These results establish native current-page evidence integrity without promoting broader fingerprint acceptance.

- MP-078/V12: Passed for MP-078/A9 via I16/A1-A3, supporting A1/A2/A3/A4. Actual default canonical Local API/owned-Chromium screen, device media, orientation, DPR, PNG, popup, immutable-running/relaunch and conflict/cleanup matrices pass; separate native parser input targets pass without a Local API equivalence claim. Final product suite passes nine cases with zero skips, repository/typecheck regression passes 244 cases, final native flags return status ok, and the 12-patch clean/reverse checks preserve 28 source files plus the original index. Exact log/hash artifacts are named in the I16 Validator records.

- MP-078/V13: Bounded I17/A1 and I17/A2 pass real native/API controlled-STUN and parser observations; I17/A3 is partial with the current headful display check failed on both pre-item and candidate source. The 15/16 native result is not a complete regression pass. Historical V12 remains historical evidence and cannot establish current visible-session A9 coverage. Current source/build/queue/GN/package evidence and concrete headful dependency are detailed in the I17 Validator record.

- MP-078/V14: Local I18/A1-A3 have current actual API/native GPU policy, parser, source/build/GN/queue/package and truthful regression-record evidence. The full native run passes 17/18 and retains U7 headful/cross failure with no skipped case; this does not complete I17/A3, current A9 or the parent. Native policy controls are observed against an actual software device/buffer positive control, not inferred from null adapters or feature-status labels. Detailed artifacts and limits are in the I18 Validator record.

- MP-078/V15: Local I19/A1-A3 have actual API/native fractional/precision/unsigned/context/diagnostic/state evidence and 14 parser inputs, 257 repository cases, GN/build/hash and 15-patch/32-file integrity. Full native result remains 19/20 due to U7; the unchanged failed headful check is retained, not skipped. MP-076 canonical test correction is verified independently and the newly reproduced missing Profile recovery is tracked as MP-086. Parent and incomplete headful/broader fingerprint criteria remain open.

Unverified Items:

- MP-078/U1: Items MP-078/A3 and MP-078/A5 may require long-running Chromium build steps or endpoint/proxy dependencies; they will be recorded with concrete unavailable artifacts if the local environment cannot run them.
- MP-078/U3: MP-078/A2 intentionally keeps seven surfaces unverified until their missing browser-observable evidence is collected; this is the accepted item 2 output, not a claim that those surfaces passed.
- MP-078/U5: MP-078/A4 retains broader display/window-manager and capability expectations from the current Bridge scheme. I16 provides logical screen, device media, orientation and DPR observations in page/iframe/popup contexts; physical multi-monitor movement/hotplug/permission behavior is outside these samples. I11 validates applicable page/frame/dedicated/shared/service-worker WebGL and Canvas; exposed AudioWorklet time fields pass and navigator is not applicable. Broader propagation is not accepted from these samples alone.
- MP-078/U6: MP-078/A5 still lacks public WebRTC egress/relay, DNS resolver, TLS/ALPN and QUIC observations. I17 provides a controlled local STUN observation endpoint and native block evidence; it does not supply public ICE/TURN or resolver/transport identity evidence. MP-081 now proves actual product-browser HTTPS/public exit through the maintainer-approved session-configured proxy, so proxy access itself is no longer a missing dependency. Broader evidence still requires public STUN/TURN or WebRTC diagnostics and DNS/TLS/QUIC observation endpoints.

- MP-078/U7: Current visible headful A9 revalidation and I17/A3 cannot pass because the current native session reports hidden pages, zero cross-frame outer bounds and screenshot timeout. Both exact pre-I17 source and candidate fail the same check; the probe now reports actual unavailable bounds within an elapsed-time deadline. Restore a visible rendering native Desktop session and rerun the unchanged size assertions before accepting these items.

Follow-up Tasks:

- MP-078/F1: When maintainer-approved network diagnostics endpoints or proxy credentials are available, add a product-runtime network diagnostic run that records WebRTC ICE candidates, proxy egress, DNS resolver behavior, TLS/ALPN, QUIC, HTTP headers, and browser-observed exit IP before moving `network.identity` beyond `unverified`.

Related Architecture Docs:

- `docs/engineering/00-project-charter.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/fingerprint-implementation-matrix.md`
- `docs/engineering/chromium-bridge-architecture.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `feat(carriers): apply stable native audio policy MP-078 (Progress)` (type: implementation; Progress only, local I20/A3 and parent remain In Progress with U7 and broader coherence/endpoint criteria).

- `fix(bridge): preserve native hardware numeric precision MP-078 (Progress)` (type: implementation; Progress, local I19/A3 and parent remain In Progress for U7 and broader fingerprint acceptance).

- `test(fingerprint): record product runtime diagnostics MP-078` (type: validation)
- `feat(fingerprint): reconcile surface evidence states MP-078` (type: implementation)
- `test(chromium): record patch build runtime evidence MP-078` (type: validation)
- `test(chromium): add shared worker propagation evidence MP-078` (type: implementation)
- `docs(fingerprint): record network endpoint evidence gap MP-078` (type: ledger-only)
- `fix(diagnostics): classify Worklet observables by scope MP-078` (type: implementation/validation progress; local MP-078/I10 accepted, parent remains In Progress)
- `fix(carriers): preserve native graphics semantics across contexts MP-078` (type: implementation/validation progress; local MP-078/I11 accepted, parent remains In Progress)
- `fix(chromium): verify worktree patch queues sequentially MP-078` (type: implementation/validation progress; local MP-078/I12 accepted, parent remains In Progress)
- `fix(chromium): propagate native build failures MP-078` (type: implementation/validation progress; local MP-078/I13 accepted, parent remains In Progress)
- `fix(chromium): preserve patch bytes and toolchain failures MP-078` (type: implementation/validation progress; local MP-078/I14 accepted, parent remains In Progress)
- `fix(diagnostics): isolate native profile observations MP-078` (type: implementation/validation progress; local MP-078/I15 accepted, parent remains In Progress)
- `feat(carriers): apply native profile screen metrics MP-078` (type: implementation; Progress, local MP-078/I16 accepted, parent remains In Progress)
- `feat(carriers): enforce native WebRTC block MP-078 (Progress)` (type: implementation; Progress, local I17/A3 and parent remain In Progress for current headful and broader fingerprint/network acceptance).
- `feat(carriers): enforce native WebGPU policy MP-078 (Progress)` (type: implementation; Progress, parent remains In Progress with U7 and broader fingerprint acceptance incomplete).


### MP-077 Persist mutable storage and runtime settings UI state

Status: In Progress

Primary Module: Automation API

Affected Modules:

- Automation API
- Browser Storage
- Runtime Settings
- Persistence Infrastructure
- Desktop UI
- Governance

Source:

- Maintainer asked to inspect every setting that should be saved but is not saved, then fix the missing persistence paths using Chrome-style profile data placement as the reference.

Goal:

Persist user-editable Browser Storage cookie snapshots and Runtime Settings records through the Local API and existing Persistence Infrastructure, while keeping actual Chromium profile data under the per-profile user data directory.

Acceptance:

- MP-077/A1: Audit identifies UI/API settings and storage paths that appeared saveable but were still static, in-memory, planned, or blocked by method-insensitive projections.
- MP-077/A2: Browser Storage cookie snapshot create, update, delete, and list operations persist through the composed application and reload from the same persistence root.
- MP-077/A3: Runtime Settings list and update operations persist through the composed application and reload from the same persistence root.
- MP-077/A4: Local API projections for Browser Storage and Runtime Settings are backed by persisted product records instead of static rows, and PATCH/POST/DELETE requests are not intercepted by GET projection handling.
- MP-077/A5: Desktop UI cookie snapshot save/delete and Settings Save actions call Automation API write routes, while live import/export/clear remains unavailable unless a Browser Storage runtime port exists.
- MP-077/A6: Persistence Infrastructure remains a storage adapter and does not own Browser Storage, Runtime Settings, Chrome user data, or validation semantics.
- MP-077/A7: Desktop UI Proxy create and Profile wizard quick-proxy fields accept realistic user typing and can dispatch the bounded Proxy create route.
- MP-077/A8: Desktop UI places Settings last in the left navigation and keeps view order aligned with navigation order.
- MP-077/A9: Desktop UI Profiles and Proxies lists remain readable in a non-maximized window by exposing bounded scroll containers instead of clipping table content behind hidden overflow.
- MP-077/A10: Desktop UI Profile Diagnose generates a Diagnostics Center report through the Automation API product path and makes the result visible instead of behaving like a no-op.
- MP-077/A11: Desktop UI automatic refresh must not re-render focused form controls, selects, text inputs, textareas, or editable fields while the user is interacting with them.
- MP-077/A12: Desktop UI user-visible text touched by the current Browser Storage, Fingerprint, and Profile wizard cleanup uses localization keys for both English and Simplified Chinese instead of hardcoded English strings.
- MP-077/A13: Desktop UI Browser Storage snapshot controls remain readable at the desktop visual-smoke viewport without clipping action labels or mixing live-runtime actions with local snapshot editing actions.
- MP-077/A14: Desktop UI Profile workspace exposes Profile identity, runtime state, bound Fingerprint, Proxy, Browser Storage, Runtime Settings, diagnostics state, updated time, and one primary runtime action in each row without relying on the side panel.
- MP-077/A15: Desktop UI primary Profile workflow remains readable in the non-maximized smoke viewport without requiring horizontal scrolling for Profile rows.
- MP-077/A16: Desktop UI Browser Storage separates profile context, local snapshot management, cookie row editing, and live runtime actions into distinct visual groups with clear action hierarchy.
- MP-077/A17: Desktop UI Fingerprint editing uses progressive disclosure and field semantics so common identity fields, diagnostics context, and advanced JSON fields are visually separated.
- MP-077/A18: Desktop UI user actions provide visible feedback near the affected object or workflow, not only in the global status strip.
- MP-077/A19: Desktop UI renderer organization reduces duplicated action/status rendering helpers while preserving Automation API projection boundaries and localization.
- MP-077/A20: Desktop UI silent Profile polling preserves the user's vertical scroll position inside the active Profiles view instead of jumping back to the top.
- MP-077/A21: Desktop UI Profile card primary actions align on the same row as the Profile identity at normal widths and wrap cleanly when the available card width is compressed.
- MP-077/A22: Desktop UI Browser Storage presents a clear task flow for selecting a Profile, choosing a local snapshot, editing Cookie rows, and keeping advanced live runtime actions out of the primary path.
- MP-077/A23: Desktop UI first screen uses compact operations-oriented chrome and status context while keeping Profiles as the actual product workspace instead of a landing page.
- MP-077/A24: Desktop UI Profile workspace improves repeated operation scanning by exposing runtime, diagnostics, updated time, selection, bound resources, and exactly one state-driven primary runtime action without adding horizontal overflow.
- MP-077/A25: Desktop UI Diagnostics, Launch Logs, Audit, and supporting status panels make operational evidence easier to scan without treating logs or UI-only output as Diagnostics Center acceptance proof.
- MP-077/A26: Desktop UI polish preserves existing actions, localization, responsive behavior, Automation API projection boundaries, and records any explicit maintainer-requested commit as progress rather than final MP-077 Done closeout.

- MP-077/A27: An existing Cookie snapshot remains bound to its original Browser Storage reference and Profile. Cross-owner saves and wrong-parent deletions reject without changing the original data, including concurrent operations through independent Local API processes. Parent-specific reads expose only their own snapshots.
- MP-077/A28: Updating an existing snapshot preserves its creation timestamp. Generic record mutation validates and changes one record atomically, rejects mismatched record identity and rolls back callback failures without moving Browser Storage business policy into Persistence Infrastructure.

Validation Matrix:

- MP-077/A1: expected path: inspect Desktop UI actions, Local API route/projection handling, Browser Storage service, Runtime Settings repository, and MP-076 persistence adapters; negative and invalid inputs: do not treat planned or static UI rows as saved behavior; boundary cases: distinguish UI cookie snapshots from Chromium runtime cookies; unavailable dependencies: packaged Chromium is not required for metadata persistence audit; state transitions: audit converts discovered save gaps into tracked execution items; rollback or cancellation: no product edits before Planner evidence; error reporting: task records method interception and static projection failure modes; observability: source inspection of `src/desktop-ui/artifact/app.js`, `src/desktop-ui/artifact/model.js`, `scripts/local-api/start-local-api.ts`, `src/browser-storage/index.ts`, and `src/runtime-settings/index.ts`; real product-path effects: Desktop UI -> Local API -> Browser Storage/Runtime Settings persistence path; module-specific requirements: Browser Storage import, export, clear, persistence, isolation, invalid input handling, unavailable dependency feedback, sensitive-value handling; Runtime Settings policy validation, argument filtering, default behavior, settings persistence, runtime integration limits.
- MP-077/A2: expected path: save cookie snapshots for a profile, reload the composed app with the same persistence root, list snapshots, update one snapshot, delete one snapshot, and reload again; negative and invalid inputs: missing Browser Storage references or invalid cookie payloads should fail through module-owned validation; boundary cases: existing snapshot IDs retain their exact Profile and Browser Storage owner and cookies are redacted by default in read projections; unavailable dependencies: live runtime cookie import/export/clear remains unavailable without a runtime port; state transitions: absent -> saved -> updated -> deleted -> reloaded; rollback or cancellation: isolated temp persistence root; error reporting: Local API returns structured errors for unavailable live runtime actions; observability: fixture-backed restart assertions and source tests; real product-path effects: Desktop UI Cookie Manager snapshot save calls Local API metadata write routes; module-specific requirements: Browser Storage persistence, isolation, invalid input handling, unavailable dependency feedback, sensitive-value handling.
- MP-077/A3: expected path: update Runtime Settings fields, reload the composed app with the same persistence root, list records, and verify the updated settings are still present; negative and invalid inputs: invalid Runtime Settings values are rejected by Runtime Settings validation; boundary cases: default runtime paths and profile bindings survive reload; unavailable dependencies: packaged Chromium executable is optional for settings metadata persistence; state transitions: seeded -> updated -> persisted -> reloaded; rollback or cancellation: isolated temp persistence root; error reporting: Local API surfaces validation errors; observability: fixture-backed restart assertions and typecheck; real product-path effects: Desktop UI Settings Save calls Local API Runtime Settings write route; module-specific requirements: Runtime Settings policy validation, argument filtering, default behavior, settings persistence, runtime integration limits.
- MP-077/A4: expected path: GET projections list persisted Browser Storage and Runtime Settings rows, while write methods reach Automation API handlers; negative and invalid inputs: unauthenticated requests remain rejected by Local API; boundary cases: empty persisted stores return empty projections instead of static fake rows unless startup seed created records; unavailable dependencies: none for projections; state transitions: persisted row changes are visible after reload; rollback or cancellation: no destructive reset; error reporting: method mismatch no longer returns misleading static success; observability: source-only Local API tests; real product-path effects: Desktop UI refresh sees saved records; module-specific requirements: Automation API route coverage and Desktop UI projection behavior.
- MP-077/A5: expected path: UI Cookie Manager Save/Delete and Settings Save use API writes, refresh affected projections, and keep live import/export/clear disabled without a runtime port; negative and invalid inputs: invalid JSON cookie buffer shows failure state; boundary cases: offline/sample UI still renders but cannot claim persisted API save; unavailable dependencies: live operations require a running owned Profile; formal Desktop control host is unavailable; state transitions: dirty -> saved or failed; rollback or cancellation: no local-only success on failed API save; error reporting: action state shows failure; observability: source inspection and targeted tests; real product-path effects: Desktop UI controls route through Local API, not browser local state only; module-specific requirements: Desktop UI click-level behavior requirement remains unverified until formal UI automation is run.
- MP-077/A6: expected path: product modules create and validate records before Persistence Infrastructure serializes them; negative and invalid inputs: invalid records are rejected before persistence writes; boundary cases: Date fields revive from persisted records; unavailable dependencies: none for metadata persistence; state transitions: module-owned record -> serialized -> deserialized module-owned record; rollback or cancellation: temp persistence root; error reporting: storage errors bubble to Local API; observability: typecheck and tests; real product-path effects: durable metadata supports Desktop UI without changing Chromium profile storage ownership; module-specific requirements: Persistence Infrastructure read/write/data integrity and no product-semantic ownership.
- MP-077/A7: expected path: click Proxy Create, type into Proxy Name using realistic key-by-key input, save, and observe POST `/v1/proxies`; negative and invalid inputs: direct proxy rows still cannot run Check; boundary cases: Profile create wizard quick-proxy fields also accept typed name and URL; unavailable dependencies: no live proxy network is required for UI create route validation; state transitions: drawer opened -> typed values retained -> create dispatched -> list refreshed; rollback or cancellation: no product data is written outside smoke harness; error reporting: failed field focus or input retention fails the smoke result; observability: Electron click-level interaction smoke; real product-path effects: Desktop UI renderer through Automation API projection routes in the harness.
- MP-077/A8: expected path: Settings appears as the final navigation item and final view entry; negative and invalid inputs: view order must not diverge from sidebar order; boundary cases: logs and audit stay before settings; unavailable dependencies: none; state transitions: navigation model order changes only; rollback or cancellation: no runtime data mutation; error reporting: source test fails if Settings is not last; observability: Desktop UI artifact source test; real product-path effects: Desktop UI navigation order.
- MP-077/A9: expected path: run Desktop UI interaction smoke in a non-maximized 900x640 Electron window and verify Profiles and Proxies table scroll containers have usable horizontal scrolling; negative and invalid inputs: panel or body hidden overflow must not be the only clipping behavior; boundary cases: dedicated Proxies renderer must have its own scroll container, not only the generic resource table; unavailable dependencies: no packaged Chromium is required; state transitions: window size constrained -> list content remains reachable by scroll; rollback or cancellation: no product data mutation outside smoke harness; error reporting: missing or non-scrollable container fails the smoke result; observability: source test plus Electron click-level smoke; real product-path effects: Desktop UI list readability in a non-maximized app window.
- MP-077/A10: expected path: click a Profile row Diagnose button, Automation API POST `/v1/profiles/{profileId}/diagnostics` builds a Browser Bridge execution plan from the profile's bound resources, Diagnostics Center saves a report, and Desktop UI navigates to Diagnostics with the new report visible; negative and invalid inputs: missing bound resources fail through module-owned reads instead of fabricating a report; boundary cases: no live browser observation is available, so the generated report may be unverified or partial; unavailable dependencies: packaged Chromium is not required for source-level planned-configuration diagnostics; state transitions: profile row -> diagnostics run -> report saved -> Diagnostics view refreshed; rollback or cancellation: smoke harness data only; error reporting: failed diagnostics action shows failed status; observability: source tests and Electron click-level smoke; real product-path effects: Desktop UI -> Automation API -> Browser Bridge plan -> Diagnostics Center.
- MP-077/A11: expected path: focus the Diagnostics filter select, wait longer than the active polling interval, and verify the same control remains mounted and focused; negative and invalid inputs: automatic refresh must still run when no form control is focused; boundary cases: select, input, textarea, and contenteditable controls should all be protected; unavailable dependencies: no packaged Chromium is required; state transitions: focused control -> silent refresh tick -> control remains stable; rollback or cancellation: smoke harness data only; error reporting: focused control replacement fails the smoke result; observability: Electron click-level smoke; real product-path effects: Desktop UI dropdowns and field editing are not interrupted by polling.
- MP-077/A12: expected path: inspect Desktop UI artifact renderers and locale tables for the Browser Storage, Fingerprint, and Profile wizard strings changed in this slice; negative and invalid inputs: do not replace hardcoded text with missing locale keys or English-only Chinese entries; boundary cases: placeholder values and protocol labels may remain literal when they are data formats or user-entered examples; unavailable dependencies: none for locale source checks; state transitions: hardcoded renderer text -> locale key lookup -> localized rendered text; rollback or cancellation: no product data mutation; error reporting: source test fails on missing locale keys; observability: Desktop UI artifact source test and Electron smoke text rendering; real product-path effects: Desktop UI artifact renders localized text from `locales.js`; module-specific requirements: Desktop UI i18n, rendering, component consistency, and no business logic ownership.
- MP-077/A13: expected path: render Browser Storage in the visual smoke desktop viewport and verify snapshot controls wrap into readable groups without clipped button labels; negative and invalid inputs: live runtime Import, Export, and Clear controls must show their running-Profile prerequisites and failure states and not be mixed into local snapshot save controls as if they were equivalent; boundary cases: long snapshot labels must not force toolbar overflow; unavailable dependencies: live Cookie API/runtime exists under MP-081; formal Desktop control host is unavailable; state transitions: Browser Storage view renders local snapshot controls and state-dependent runtime controls; rollback or cancellation: smoke harness data only; error reporting: visual smoke fails or manual screenshot inspection records clipping; observability: CSS source inspection, Desktop UI artifact source test, and Electron visual smoke screenshot; real product-path effects: Desktop UI Browser Storage view readability; module-specific requirements: Desktop UI visual consistency and Browser Storage unavailable dependency feedback.
- MP-077/A14: expected path: inspect and render Profile rows with all bound resources and state visible inside the row; negative and invalid inputs: missing resource IDs render honest no-selection values instead of hiding the field; boundary cases: running rows expose Stop and non-running rows expose Start, never both as equal primary actions; unavailable dependencies: no packaged Chromium is required for renderer layout; state transitions: selected row and batch selection remain separate; rollback or cancellation: no product data mutation beyond UI interactions; error reporting: source test fails if required row sections are absent; observability: Desktop UI artifact source test and Electron visual smoke; real product-path effects: Desktop UI Profile workspace renders complete API projections; module-specific requirements: Desktop UI user task model, state-driven action availability, and component consistency.
- MP-077/A15: expected path: run Desktop UI interaction smoke at 900x640 and verify Profile rows fit the visible panel without a required horizontal scrollbar; negative and invalid inputs: hiding overflow or clipping columns does not count as readable; boundary cases: long Profile, Fingerprint, Proxy, Browser Storage, or Runtime Settings names wrap inside bounded row sections; unavailable dependencies: no packaged Chromium is required; state transitions: window size constrained -> Profile row content remains reachable without horizontal scroll; rollback or cancellation: smoke harness data only; error reporting: smoke fails if Profile list requires horizontal scrolling; observability: Electron click-level smoke and source CSS inspection; real product-path effects: Desktop UI primary Profile workflow in a non-maximized app window; module-specific requirements: Desktop UI responsive layout and visual consistency.
- MP-077/A16: expected path: render Browser Storage with separate context, snapshot, editor, and runtime groups; negative and invalid inputs: live import, export, and clear controls expose the running-Profile prerequisite and unavailable/error reasons instead of appearing equivalent to local snapshot editing; boundary cases: long snapshot labels and translated strings wrap without clipping; unavailable dependencies: live Cookie API/runtime exists under MP-081; formal Desktop control host is unavailable; state transitions: local snapshot dirty -> saved or reverted while runtime controls reflect actual Profile availability; rollback or cancellation: Revert remains local snapshot rollback; error reporting: action feedback appears near the Cookie Manager; observability: source test, visual smoke screenshot, and interaction smoke; real product-path effects: Desktop UI Browser Storage view hierarchy; module-specific requirements: Desktop UI component consistency and Browser Storage unavailable dependency feedback.
- MP-077/A17: expected path: render Fingerprint editor with grouped common fields, diagnostics context, and collapsible advanced JSON sections; negative and invalid inputs: advanced fields remain editable and are not hidden without access; boundary cases: long JSON field labels and translated section text wrap; unavailable dependencies: no browser fingerprint runtime is required because this is editor presentation only; state transitions: advanced sections can open without losing form values; rollback or cancellation: Cancel closes without save through existing drawer behavior; error reporting: source test fails if progressive disclosure markers are missing; observability: Desktop UI artifact source test and visual smoke screenshot; real product-path effects: Desktop UI Fingerprint editor usability; module-specific requirements: Desktop UI rendering, input/focus behavior, no Fingerprint Core schema ownership change.
- MP-077/A18: expected path: Profile, Browser Storage, Settings, and Diagnostics actions render object-local or workflow-local feedback after success, failure, or disabled-state interactions; negative and invalid inputs: global status strip alone cannot be the only visible result for critical actions; boundary cases: feedback clears or updates when the affected view refreshes; unavailable dependencies: live Browser Storage runtime feedback remains unavailable with a concrete reason; state transitions: action idle -> ready or failed with local message; rollback or cancellation: no data rollback beyond existing controls; error reporting: local failed feedback appears when an API request fails; observability: source tests and Electron interaction smoke; real product-path effects: Desktop UI user-observable action feedback; module-specific requirements: Desktop UI click-level interaction and error reporting.
- MP-077/A19: expected path: renderer helper functions centralize field metadata, action feedback, and row section rendering without importing product modules; negative and invalid inputs: helpers must not create Fingerprint Core validation, Browser Bridge planning, or Runtime Adapter logic inside Desktop UI; boundary cases: localization keys remain required for new user-facing strings; unavailable dependencies: none; state transitions: render helpers preserve existing state behavior; rollback or cancellation: no persistence changes; error reporting: boundary tests and source tests fail if forbidden imports or hardcoded strings are introduced; observability: source-only tests and diff review; real product-path effects: Desktop UI remains an Automation API projection renderer; module-specific requirements: Desktop UI no business logic ownership and i18n.
- MP-077/A20: expected path: scroll the active Profiles view to the bottom, wait through silent runtime polling, and verify the same active view keeps a nonzero vertical scroll position; negative and invalid inputs: preserving `document.scrollingElement` alone does not count because `.view.active` owns the Desktop UI scroll; boundary cases: explicit navigation may reset scroll but silent polling must not; unavailable dependencies: packaged Chromium is not required for renderer polling; state transitions: bottom scroll -> silent poll refresh -> scroll retained; rollback or cancellation: no data mutation; error reporting: interaction smoke fails if scroll returns to top; observability: Electron click-level smoke and source test; real product-path effects: Desktop UI Profiles browsing remains stable during background refresh; module-specific requirements: Desktop UI interaction validation during refresh.
- MP-077/A21: expected path: render Profiles at the visual-smoke viewport and verify Profile actions share the Profile identity row with right alignment; negative and invalid inputs: buttons must not overlap, truncate required labels, or force hidden overflow; boundary cases: compressed card widths may wrap the Profile name or move actions to the next row through responsive CSS; unavailable dependencies: no packaged Chromium is required; state transitions: layout-only; rollback or cancellation: no product data mutation; error reporting: source test fails if the responsive grid/alignment rules are removed; observability: source CSS assertions and Electron visual smoke screenshot; real product-path effects: Desktop UI Profile row scanability; module-specific requirements: Desktop UI visual consistency and responsive layout.
- MP-077/A22: expected path: Browser Storage first shows the current editing context and a three-step flow, then local snapshot management, then Cookie row editing; negative and invalid inputs: live runtime Import, Export, and Clear must not appear as primary header actions or look equivalent to local snapshot editing; boundary cases: compressed desktop widths wrap snapshot and editor controls without page-level clipping while Cookie table overflow stays inside the table scroller; unavailable dependencies: live Cookie API/runtime exists under MP-081; formal Desktop control host is unavailable; state transitions: select Profile -> choose snapshot -> edit rows -> save snapshot; rollback or cancellation: Revert keeps existing local snapshot rollback; error reporting: local action feedback remains near snapshot workflow; observability: source tests, Electron visual smoke screenshot, Electron interaction smoke, full repository tests, and whitespace validation; real product-path effects: Desktop UI Browser Storage workflow is understandable and operable from Automation API projections; module-specific requirements: Desktop UI component consistency and Browser Storage unavailable dependency feedback.
- MP-077/A23: expected path: Desktop UI opens to Profiles with compact operations chrome, API connection context, active view state, and profile status summary; negative and invalid inputs: no marketing hero, decorative landing page, or hidden primary Profile workspace; boundary cases: 900x640 and narrower layouts keep header, nav, actions, and status text readable without overlap; unavailable dependencies: packaged Chromium runtime is not required for renderer chrome; state transitions: navigation and refresh preserve existing active-view behavior; rollback or cancellation: no data mutation; error reporting: status strip remains visible for action failures; observability: source markers, Electron visual smoke screenshots, Electron interaction smoke, and typecheck; real product-path effects: Desktop UI artifact renders the real product workspace from Automation API projections; module-specific requirements: Desktop UI rendering, i18n, component consistency, formal entry-point smoke.
- MP-077/A24: expected path: Profile cards expose runtime state, diagnostics state, updated time, explicit selection, bound resources, and exactly one state-driven primary runtime action; negative and invalid inputs: Start and Stop must not appear together as equivalent primary actions and missing resources must not be hidden; boundary cases: long names wrap inside bounded profile cards without horizontal overflow; unavailable dependencies: packaged Chromium launch evidence is not required because this acceptance is renderer/action availability; state transitions: selected IDs and row action state remain separate; rollback or cancellation: batch selection can be cleared through existing controls; error reporting: local action feedback and status strip continue to report disabled or failed actions; observability: source tests and Electron click-level interaction smoke; real product-path effects: Desktop UI -> Automation API projection/action harness; module-specific requirements: Desktop UI user task model, state-driven action availability, click-level control validation.
- MP-077/A25: expected path: Diagnostics, Launch Logs, Audit, and supporting panels present evidence category, status, source, and detail in compact scan-friendly layouts; negative and invalid inputs: Launch logs must not be described as acceptance proof and UI-only diagnostics export must not be claimed as Diagnostics Center evidence; boundary cases: empty/offline diagnostics remain honest and compare/export controls preserve valid selection rules; unavailable dependencies: live browser observation is not required for presentation-only evidence layout; state transitions: filter, compare, export, and navigation behavior remains unchanged; rollback or cancellation: selection changes remain local UI state; error reporting: diagnostics feedback remains visible after export/compare; observability: source tests, visual smoke, and interaction smoke; real product-path effects: Electron harness over Desktop UI artifact projections; module-specific requirements: Desktop UI rendering, click-level interaction validation, Diagnostics Center evidence separation.
- MP-077/A26: expected path: Existing Desktop UI actions, localization keys, responsive breakpoints, smoke assertions, and Automation API projection boundaries continue to pass after the polish; negative and invalid inputs: no hardcoded user-facing text, removed workflow, product-module import, raw secret, hardcoded product executable path, final-Done commit claim, or live Browser Storage runtime claim; boundary cases: disabled live Browser Storage actions keep unavailable-runtime explanations; unavailable dependencies: packaged Chromium fingerprint acceptance and live Browser Storage runtime remain outside this slice; state transitions: no product persistence migration; rollback or cancellation: maintainer-requested progress commit can be reverted without claiming MP-077 Done; error reporting: validation failures name the failing command; observability: `node --test tests\desktop-ui-artifact.test.mjs`, `npm run typecheck`, Electron smokes, `npm test`, and `git diff --check`; real product-path effects: Desktop UI artifact path only, not packaged Chromium fingerprint behavior; module-specific requirements: Desktop UI no business logic ownership, i18n, responsive layout, and component consistency.

- MP-077/A27: expected path: own-parent snapshot create/update/read/delete through authenticated API; negative and invalid inputs: foreign-owner saves and wrong-parent deletes reject with unchanged data; boundary cases: same snapshot ID and independent Local API processes sharing a dataset; unavailable dependencies: unavailable or corrupt persistence reports failure without silent replacement; state transitions: absent -> owned -> updated -> deleted with immutable owner; rollback or cancellation: rejected changes leave the prior record intact; error reporting: bounded ownership error without Cookie values; observability: exact API results, owner-specific reads and persistence restart; real product-path effects: actual Local API metadata CRUD and native archive regression; module-specific requirements: Browser Storage import, export, clear, persistence, isolation, invalid input handling, unavailable dependency feedback and sensitive-value handling, Automation API route coverage and Persistence Infrastructure atomic read/write.
- MP-077/A28: expected path: atomic record transform with preserved snapshot identity metadata; negative and invalid inputs: callback failure or mismatched record ID/dataset cannot commit; boundary cases: concurrent transforms and mutable callback inputs in memory/file-store backends; unavailable dependencies: failed file writes preserve the previous record; state transitions: atomic create/update/delete and same-owner snapshot edit; rollback or cancellation: callback rejection rolls back without partial data changes; error reporting: static validation errors and safe API feedback; observability: timestamp comparisons, concurrent API results and generic repository checks; real product-path effects: snapshot updates through actual Local API plus separately classified repository validation; module-specific requirements: Browser Storage snapshot lifecycle, Persistence Infrastructure read/write, migration impact none, corruption handling, concurrent writes, rollback and data integrity.

Discoveries:

- MP-077/D1: Planner gate by current agent. Current request is to audit and fix save gaps for settings, cookies, and related mutable state. Task classification: file changes yes; semantic impact yes; track required yes; reason is Automation API, Browser Storage, Runtime Settings, Persistence Infrastructure, and Desktop UI behavior change. Existing MP-076 changes are uncommitted and must be preserved. Product path is Desktop UI Cookie Manager and Settings view through Local API to Browser Storage and Runtime Settings persistence. Planned validation types are source-only tests, fixture-backed file-store restart tests, typecheck, and full repository validation; formal Electron click validation is unverified unless local UI automation is added in this task.
- MP-077/D2: Audit finding: `/v1/browser-storage` and `/v1/runtime-settings` projections in `scripts/local-api/start-local-api.ts` returned static rows instead of persisted records, so refresh could show fake ready data rather than saved state.
- MP-077/D3: Audit finding: Local API projection handling used only pathname and could intercept non-GET writes to `/v1/runtime-settings`, making Settings Save appear structurally present while no Runtime Settings write route existed.
- MP-077/D4: Audit finding: Desktop UI Cookie Manager stored snapshots only in renderer memory through `state.cookieSnapshotsByProfile`; Save Name, Save Changes, New Snapshot, and Delete Snapshot did not persist through Browser Storage.
- MP-077/D5: Audit finding: Browser Storage live import/export/clear correctly requires a runtime port and should remain unavailable without a Browser Storage runtime adapter; metadata snapshot persistence is a separate non-live path and should not pretend to import cookies into a running browser.
- MP-077/D6: Audit finding: Chrome-style runtime cookie persistence belongs under each profile's Chromium user data directory configured from Runtime Settings paths; Browser Storage snapshot records are MaskPilot metadata under Persistence Infrastructure, not a replacement for Chromium cookies.
- MP-077/D7: Feedback audit record: claimed validation was `npm run desktop:interaction-smoke` click-level Desktop UI validation for the updated persistence controls, plus full repository tests. User-reported failure is that adding a Proxy cannot accept input or cannot be added. Actual reproduction path is pending targeted Desktop UI proxy-create typing validation; source inspection found proxy editor inputs are not marked `readonly` by `isEditorReadOnly`, but the existing interaction smoke only assigned proxy create values programmatically and did not verify user-like typing into the Proxy create drawer. Gap classification: test gap until targeted reproduction proves whether there is also an implementation gap. Governance update needed: no, existing rules already require realistic field-level input validation; the current smoke coverage was too narrow for this reported path. Product work resume condition: record this audit, then reproduce the proxy create input path with click-level typing before changing product code.
- MP-077/D8: Scope-change classification by current agent: expand current MP-077 rather than create a new task, because the maintainer asked whether the Settings navigation item should be placed last while MP-077 is already changing Desktop UI Settings persistence and interaction behavior. File changes yes; semantic impact yes; track required yes; affected module Desktop UI. Acceptance impact is limited to left-sidebar navigation order and does not change persistence semantics.
- MP-077/D9: Feedback audit record: claimed validation was prior Desktop UI interaction smoke for persistence controls, Proxy typing, and sidebar order. User-reported failure is that Profiles and Proxies lists cannot be fully seen in a non-maximized window and no scrollbar is visible. Actual reproduction path by source inspection and smoke iteration found the Desktop UI shell and panels use hidden overflow, list rows have fixed minimum widths, Profiles had no dedicated table scroll container before this work, and the dedicated Proxies renderer was initially still missing its own scroll wrapper. Gap classification: implementation gap and test gap. Governance update needed: no, existing Desktop UI rules already require responsive list validation and click-level interaction checks. Product work resume condition: record this audit, add bounded list scroll containers, and validate with a non-maximized Electron smoke path.
- MP-077/D10: Feedback audit record: claimed validation was prior Desktop UI interaction smoke asserting a `POST /v1/profiles/profile-2/diagnostics` request was sent. User-reported failure is that Profile Diagnose appears to do nothing. Actual reproduction path by source inspection found `scripts/local-api/start-local-api.ts` diagnostics POST only reconciles status and returns existing `app.diagnosticsForProfile(profileId)` reports, while the Desktop UI reloads the Profiles view and does not navigate to Diagnostics or show the returned report. Gap classification: implementation gap and test gap. Governance update needed: no, existing rules already require user-observable click-level validation. Product work resume condition: record this audit, wire a real Diagnostics Center run for the bounded product path, and validate visible UI feedback.
- MP-077/D11: Feedback audit record: claimed validation was prior Desktop UI interaction smoke using programmatic `change` events for the Diagnostics filter select. User-reported failure is that clicking the Diagnostics dropdown closes immediately. Actual reproduction path by source inspection found `syncStatusPolling` calls `loadActiveView({ force: true, silent: true })` on a timer for active views, and `loadActiveView` re-renders the active view even when a form control is focused; replacing a native select while it is open closes the dropdown. Gap classification: implementation gap and test gap. Governance update needed: no, existing Desktop UI validation rules already require realistic interaction validation during refresh. Product work resume condition: record this audit, protect focused controls from silent polling renders, and add smoke coverage that waits through a polling tick while the Diagnostics select is focused.
- MP-077/D12: Scope-change classification by current agent: expand current MP-077 because the maintainer accepted the first UI cleanup slice from the Desktop UI review. File changes yes; semantic impact yes; track required yes; affected module Desktop UI with Browser Storage UI presentation impact. Planned validation types are source-only Desktop UI artifact tests, Electron visual smoke, Electron interaction smoke, and whitespace validation; packaged Chromium product runtime is not required because this slice changes renderer text and layout only.
- MP-077/D13: Planner gate by current agent for Desktop UI design rework items 1-6. Scope-change classification: continue and expand MP-077 because the maintainer asked to implement the six UI design-review findings using design-to-code and idea-to-code exploration. Current goal is to improve Profile workspace information architecture, reduce primary Profile horizontal scrolling, clarify Browser Storage action hierarchy, add Fingerprint editor progressive disclosure, add object-local action feedback, and reduce renderer helper duplication while preserving existing uncommitted MP-077 cleanup. Existing uncommitted changes are compatible because they already localize touched strings, separate Browser Storage runtime actions, add Profile readiness, and add source tests. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI user-observable behavior and validation changes. Planned validation types are source-only Desktop UI artifact tests, Electron visual smoke, Electron interaction smoke, full repository tests, and whitespace validation; packaged Chromium product runtime remains unverified because this slice changes renderer/API projection presentation only.
- MP-077/D14: Feedback audit record for Profiles scroll jump. Claimed validation was prior Desktop UI visual and interaction smoke for Profile card readability and non-horizontal scrolling. User-reported failure is that scrolling Profiles to the bottom jumps back to the start position. Actual reproduction path used an Electron probe against the Desktop UI artifact at 900x640: `.view.active.scrollTop` was set to 963, then after silent runtime polling it returned to 0 while the active view remained `profiles`. Gap classification: implementation gap and test gap because silent polling re-rendered the active view without preserving the real scroll container. Governance update needed: no, existing refresh-interaction validation rules already require realistic control stability during refresh. Product work resume condition: record this audit, preserve active view scroll during silent polling renders, and add click-level smoke coverage for Profiles vertical scroll retention.
- MP-077/D15: Planner gate by current agent for Profile card action alignment. Scope-change classification: continue MP-077 because the maintainer requested a Desktop UI layout refinement in the same Profile card surface. Task classification: file changes yes; semantic impact yes; track required yes; affected module Desktop UI. Acceptance requires Start, Diagnose, and Edit to share the Profile identity row and right-align at normal card widths while wrapping cleanly at compressed widths. Planned validation types are source-only CSS assertions, Electron visual smoke, Electron interaction smoke, full repository tests, and whitespace validation.
- MP-077/D16: Planner gate by current agent for Browser Storage usability redesign. Scope-change classification: continue MP-077 because the maintainer reported the Browser Storage page feels visually messy and gives no clear next action. Task classification: file changes yes; semantic impact yes; track required yes; affected module Desktop UI with Browser Storage presentation impact. Acceptance requires a clear local snapshot workflow, removal of live runtime actions from the page-level primary header, responsive controls without clipping, preservation of Browser Storage unavailable-runtime semantics, and validation through source-only UI tests, Electron visual smoke, Electron interaction smoke, full repository tests, and whitespace validation. Product Design audit helpers were partially unavailable because cached `scripts/user_context_preflight.py` and `references/design-audit-framework.md` were missing; the current Electron screenshot and Desktop UI source were used as local audit evidence instead.

- MP-077/D12: Actual Local API metadata reproduction: saving the same snapshot ID from a different Browser Storage returns HTTP 200, removes it from the first owner's list and stores it under the second; deleting through the second parent also deletes the first parent's other snapshot (runtime/mp-077-snapshot-ownership-red.log). No native Cookie mutation was involved. This is a reproduced implementation/data-ownership gap, not a proposed feature.
- MP-077/D13: Actual Local API metadata reproduction: editing an existing snapshot ID resets createdAt (runtime/mp-077-snapshot-time-red.log), contradicting the creation/update distinction already present in the snapshot model.

Iterations:

- MP-077/I1: Planner gate by current agent recorded before product edits.
- MP-077/I2: Implementer gate by current agent. Added Browser Storage repository/service support for listing references, reading references, saving snapshots, deleting snapshots, and listing persisted snapshots; added Runtime Settings repository list support and a composed Runtime Settings update path that reuses Runtime Settings validation before saving.
- MP-077/I3: Implementer gate by current agent. Added Local API Browser Storage snapshot routes, Runtime Settings list/update routes, persisted Browser Storage and Runtime Settings projections, GET-only projection handling, and unavailable live import/export/clear feedback when no Browser Storage runtime port is configured.
- MP-077/I4: Implementer gate by current agent. Updated Desktop UI Cookie Manager to load snapshot details through authenticated Browser Storage reads, save and delete snapshots through Automation API, keep live Browser Storage runtime actions disabled, and save Runtime Settings through a real settings form and PATCH route. The settings form bug found by click validation was fixed by making the settings editor container a real form before using `FormData`.
- MP-077/I5: Validator gate by current agent. Added fixture-backed restart coverage for Browser Storage snapshot and Runtime Settings persistence, source tests for Local API persisted projections and write routes, Desktop UI artifact tests for persistent Cookie Manager controls and Runtime Settings Save, and updated Electron interaction smoke to click Cookie snapshot save/delete and Settings Save paths.
- MP-077/I6: Reviewer gate by current agent. Reviewed diff scope across Browser Storage, Runtime Settings, Automation API, Local API startup, Desktop UI artifact, smoke harness, tests, and task evidence. Confirmed Persistence Infrastructure remains a storage adapter, live cookie import/export/clear remains unavailable without runtime support, Desktop UI still consumes Automation API projections only, and actual Chromium cookies remain under profile user data roots rather than Browser Storage metadata.
- MP-077/I7: Validator gate by current agent for user-reported Proxy input path. Updated Desktop UI interaction smoke to type into Proxies page Create fields and Profile wizard Quick Add Proxy fields using user-like typing instead of programmatic value assignment; `npm run desktop:interaction-smoke` passed and did not reproduce the reported input failure.
- MP-077/I8: Implementer gate by current agent for sidebar order. Moved Settings to the final item in both Desktop UI navigation and view order so operational workflows, logs, and audit evidence stay before system settings.
- MP-077/I9: Validator gate by current agent for sidebar order. Added a Desktop UI artifact source test asserting Settings is last in `model.navigation` and `model.views`; `node --test tests\desktop-ui-artifact.test.mjs` passed with 20 tests, `npm run desktop:interaction-smoke` passed, and `git diff --check` passed.
- MP-077/I10: Implementer gate by current agent for non-maximized list readability. Added `.table-scroll` wrappers around Profiles, dedicated Proxies, and generic resource tables, and added bounded overflow styling so wide rows scroll inside the panel instead of being clipped by parent hidden overflow.
- MP-077/I11: Validator gate by current agent for non-maximized list readability. Added a Desktop UI artifact source test for bounded table scroll containers, changed the Electron smoke harness to run at 900x640, and asserted Profiles and Proxies expose usable horizontal scroll in that non-maximized window. `node --test tests\desktop-ui-artifact.test.mjs` passed with 21 tests and `npm run desktop:interaction-smoke` passed.
- MP-077/I12: Reviewer gate by current agent for the Desktop UI follow-up scope. Reviewed the new scroll changes against Desktop UI boundaries and confirmed they are renderer-only layout fixes, do not alter Automation API routes or product persistence semantics, and keep Settings order plus Proxy input validation covered by source and click-level tests.
- MP-077/I13: Planner gate by current agent for Profile Diagnose feedback. Classified the latest request as an MP-077 scope expansion because the maintainer reported a Desktop UI control added to the Profiles workflow has no visible effect. Planned implementation is to add a composed diagnostics run path that builds an ExecutionPlan from profile-owned bindings, update Local API diagnostics POST to call it, and update Desktop UI to navigate to Diagnostics after Profile Diagnose so the generated report is visible.
- MP-077/I14: Implementer gate by current agent for Profile Diagnose feedback. Added `runDiagnosticsForProfile` to the composed application, built diagnostics ExecutionPlans from Profile bindings through Browser Bridge, changed Local API diagnostics POST to call the real Diagnostics Center run path, and updated Desktop UI action handling so Profile Diagnose and batch Diagnose surface returned reports in the Diagnostics view.
- MP-077/I15: Validator gate by current agent for Profile Diagnose feedback. Added composition coverage proving `runDiagnosticsForProfile` saves a report for the requested Profile, Desktop UI artifact coverage proving returned diagnostics reports are shown with `reportId` precedence, and Electron smoke coverage proving a Profile Diagnose click navigates to Diagnostics and displays the generated report. `node --test tests\automation-api-composition.test.mjs tests\desktop-ui-artifact.test.mjs`, `npm run desktop:interaction-smoke`, `npm test`, and `git diff --check` passed.
- MP-077/I16: Reviewer gate by current agent for Profile Diagnose feedback. Reviewed the Diagnose fix against module boundaries and confirmed Desktop UI still calls Automation API, Local API uses the composed app port, Browser Bridge owns ExecutionPlan creation, Diagnostics Center owns report generation, and no live browser observation is fabricated when only planned configuration evidence is available.
- MP-077/I17: Planner gate by current agent for Dropdown interruption feedback. Classified the latest request as an MP-077 scope expansion because the maintainer reported Diagnostics dropdown interaction is interrupted by UI refresh. Planned implementation is a renderer-level guard that skips silent active-view refresh while a form control is focused, plus smoke coverage for Diagnostics select stability across the polling interval and a broader UI control audit through the existing interaction smoke.
- MP-077/I18: Implementer gate by current agent for Dropdown interruption feedback. Updated Desktop UI silent refresh rendering so background polling updates view state but does not re-render while an input, select, textarea, or contenteditable field is focused; manual refreshes and explicit user changes still render normally.
- MP-077/I19: Validator gate by current agent for Dropdown interruption feedback and broad UI smoke. Added Desktop UI source coverage for the focused-control refresh guard and Electron interaction smoke coverage that focuses the Diagnostics filter select, waits through a polling interval, and verifies the same control remains mounted and focused. Re-ran the full UI smoke covering Profiles, Proxies, Browser Storage, Settings, Diagnostics, Launch Logs, Audit, form typing, batch selection, snapshot saves, Runtime Settings save, Diagnose report visibility, and non-maximized list scroll.
- MP-077/I20: Reviewer gate by current agent for Dropdown interruption feedback. Reviewed the change as Desktop UI renderer-only behavior that preserves Automation API boundaries, does not suppress explicit user refresh or save actions, and prevents silent polling from replacing focused controls across implemented UI surfaces.
- MP-077/I21: Planner gate by current agent for Desktop UI first cleanup slice. Current goal is to localize hardcoded user-visible text touched in Browser Storage, Fingerprints, and Profile wizard surfaces and fix Browser Storage toolbar clipping while preserving existing uncommitted Profile readiness changes. Acceptance MP-077/A12 and MP-077/A13 plus validation matrix were recorded before product edits.
- MP-077/I22: Implementer gate by current agent for Desktop UI first cleanup slice. Moved Browser Storage, Fingerprints, and Profile wizard user-visible strings touched by the cleanup into `locales.js` for English and Simplified Chinese; separated Browser Storage local snapshot actions from live runtime actions; changed the cookie toolbar grid to avoid fixed-width desktop overflow; and added Desktop UI artifact source tests for the new localization and toolbar grouping.
- MP-077/I23: Validator gate by current agent for Desktop UI first cleanup slice. `node --test tests\desktop-ui-artifact.test.mjs` passed with 24 tests, `git diff --check` passed, `npm run desktop:visual-smoke` passed and produced `runtime\desktop-ui-visual-smoke\screenshots\browser-storage.png` showing readable Browser Storage controls, `npm run desktop:interaction-smoke` passed, and `npm test` passed with 211 tests.
- MP-077/I24: Reviewer gate by current agent for Desktop UI first cleanup slice. Reviewed diff scope and confirmed changes are limited to Desktop UI artifact rendering, localization, styles, source tests, and ledger evidence; Desktop UI still consumes Automation API projections only, Browser Storage live import/export/clear stays disabled without a runtime path, and no product module business logic or persistence semantics changed.
- MP-077/I25: Implementer gate by current agent for Desktop UI design rework items 1-6. Replaced Profile table rows with responsive Profile cards that expose identity, runtime state, bound resources, diagnostics, updated time, and a state-driven primary runtime action; regrouped Browser Storage into context, snapshot, runtime, and cookie-editor sections; added Fingerprint common-field guidance and collapsible advanced sections; added workflow-local action feedback helpers; and updated renderer helpers, localization, styles, source tests, and interaction smoke assertions without changing Automation API projection ownership.
- MP-077/I26: Validator gate by current agent for Desktop UI design rework items 1-6. Source-only Desktop UI artifact validation passed with `node --test tests\desktop-ui-artifact.test.mjs` at 25 passing tests, Electron visual smoke passed with `npm run desktop:visual-smoke`, Electron click-level interaction smoke passed with `npm run desktop:interaction-smoke`, whitespace validation passed with `git diff --check`, and full repository validation passed with `npm test` at 212 passing tests.
- MP-077/I27: Reviewer gate by current agent for Desktop UI design rework items 1-6. Reviewed the diff scope and confirmed the change is limited to Desktop UI artifact rendering, localization, styles, smoke assertions, tests, and ledger evidence; Desktop UI still consumes Automation API projections only, Profile primary actions remain state-driven, Browser Storage live import/export/clear remains unavailable without a runtime port, Fingerprint editor presentation does not change Fingerprint Core schema semantics, and packaged Chromium runtime acceptance is not claimed for this renderer presentation slice.
- MP-077/I28: Implementer gate by current agent for Profiles scroll retention. Preserved the active Desktop UI view scroll position around silent `loadActiveView` renders by capturing `.view.active[data-view]` scroll offsets before renderer replacement and restoring them on the newly rendered active view; explicit navigation and user-triggered view changes still use existing render behavior.
- MP-077/I29: Validator gate by current agent for Profiles scroll retention. Reproduced the reported issue before the fix with an Electron probe where Profiles `.view.active.scrollTop` changed from 963 to 0 after silent polling; after the fix the same probe preserved 963 to 963, `node --check src\desktop-ui\artifact\app.js` passed, `node --test tests\desktop-ui-artifact.test.mjs` passed with 25 tests, and `npm run desktop:interaction-smoke` passed with `profileVerticalScrollPreservedDuringRefresh` true.
- MP-077/I30: Reviewer gate by current agent for Profiles scroll retention. Reviewed the fix as Desktop UI renderer-only state preservation that does not alter Automation API projections, product persistence, Profile Core lifecycle, or runtime polling cadence; the smoke now targets the real scroll container `.view.active` instead of `document.scrollingElement`.
- MP-077/I31: Implementer gate by current agent for Profile card action alignment. Updated Profile card CSS so the identity block and Start/Diagnose/Edit actions share the first grid row, actions right-align at normal widths, Profile state spans the next row, and the existing responsive breakpoint collapses the card to one column with actions wrapping below the identity.
- MP-077/I32: Validator gate by current agent for Profile card action alignment. Source-only validation passed with `node --test tests\desktop-ui-artifact.test.mjs` at 25 tests, Electron visual smoke passed with `npm run desktop:visual-smoke`, and Electron click-level interaction smoke passed with `npm run desktop:interaction-smoke`; manual screenshot review of `runtime\desktop-ui-visual-smoke\screenshots\profiles.png` showed actions aligned with the Profile name row and the Profile name wrapping instead of overlapping when width is compressed.
- MP-077/I33: Reviewer gate by current agent for Profile card action alignment. Reviewed the change as CSS-only Desktop UI presentation that preserves row-bound action semantics, Automation API projection boundaries, and responsive behavior for compressed widths.
- MP-077/I34: Implementer gate by current agent for Browser Storage usability redesign. Removed Browser Storage live runtime actions from the page-level header, added a Cookie Manager header with current Profile/snapshot context, added a three-step workflow strip, moved Add Cookie and Save Changes into the editor command area, made snapshot/editor controls responsive, moved live runtime Import/Export/Clear into a collapsed advanced section, updated localization, removed conflicting old Browser Storage CSS, and kept the Cookie table's horizontal overflow inside its own scroller.
- MP-077/I35: Validator gate by current agent for Browser Storage usability redesign. Source-only validation passed with `node --test tests\desktop-ui-artifact.test.mjs` at 25 tests, Electron visual smoke passed with `npm run desktop:visual-smoke`, manual screenshot review of `runtime\desktop-ui-visual-smoke\screenshots\browser-storage.png` showed the three-step flow and no clipped snapshot/editor action buttons, Electron interaction smoke passed with `npm run desktop:interaction-smoke`, full repository validation passed with `npm test` at 212 tests, and whitespace validation passed with `git diff --check`.
- MP-077/I36: Reviewer gate by current agent for Browser Storage usability redesign. Reviewed the change as Desktop UI presentation and interaction hierarchy only; Browser Storage live runtime actions remain planned/unavailable without a runtime port, local snapshot persistence semantics are unchanged, Desktop UI still consumes Automation API projections only, and no Browser Storage module logic or Persistence Infrastructure behavior changed.
- MP-077/I37: Planner gate by current agent for Desktop UI operations polish. Current goal is to optimize MaskPilot Desktop UI layout hierarchy, scanability, status visibility, navigation clarity, and workflow completeness within current product scope. Task classification: file changes yes; semantic impact yes; track required yes; reason is Desktop UI presentation and interaction validation changes. Affected module is Desktop UI, with Automation API projection path as the user-observable product path. Acceptance MP-077/A23 through MP-077/A26 and validation matrix were recorded before product edits. Required validation types are source-only tests/typecheck/whitespace checks and real-product-path Electron visual and interaction smoke for the Desktop UI artifact; packaged Chromium runtime and live Browser Storage import/export/clear remain out of scope.
- MP-077/I38: Implementer gate by current agent for Desktop UI operations polish. Updated Desktop UI renderer operations chrome with compact view metadata, labeled Profile runtime/diagnostics/updated fields, localized diagnostics evidence summary/detail cards, denser visual treatment, and responsive operational spacing; updated English and Simplified Chinese localization keys plus source, interaction-smoke, and visual-smoke assertions for MP-077/A23 through MP-077/A26. PRE_EDIT_OK_ID: `20260712-0731-20260712-maskpilot-desktop-ui-ops-polish-preedit-r3-20260712144111`.
- MP-077/I39: Validator gate by current agent for Desktop UI operations polish. `node --test tests\desktop-ui-artifact.test.mjs` passed with 25 tests; `npm run typecheck` passed; `npm run desktop:interaction-smoke` passed with operations header, Profile state item, and diagnostics evidence summary assertions; `npm run desktop:visual-smoke` passed and produced screenshots under `runtime\desktop-ui-visual-smoke\screenshots`; manual screenshot inspection of Profiles and Diagnostics confirmed scan-friendly operations layout; `npm test` passed with 212 tests; `git diff --check` passed.
- MP-077/I40: Reviewer gate by current agent for Desktop UI operations polish. Reviewed diff scope as Desktop UI artifact, localization, tests/smoke assertions, and ledger evidence only; no product core module imports or business logic ownership were added; existing Profile, Browser Storage, Diagnostics, Logs, Audit, Settings, and Proxy workflows remain covered; Browser Storage live runtime actions remain unavailable instead of being claimed; no smaller lower-risk alternative was found beyond this focused renderer polish within the user's scope.
- MP-077/I41: Closer gate by current agent for Desktop UI operations polish slice. Reconciled MP-077/A23 through MP-077/A26 against Implementer, Validator, and Reviewer evidence and recorded validation results. This slice is complete, but MP-077 overall remains In Progress because the pre-existing Browser Storage module-specific Done closeout formatting follow-up MP-077/F2 still exists; subsequent explicit maintainer commit request is recorded as progress/implementation, not final Done closeout.

- MP-077/I42: Planner refresh by current agent: continue metadata/settings/UI acceptance reconciliation with no product code change. File changes yes, semantic impact yes, track required yes because task validation/status meaning changes. Workspace and relevant original/current UI/model/localization/API code reviewed. Scope classification: continuing MP-077 and synchronizing its current evidence with implemented MP-081 API/runtime functionality. Historical UI tests use renderer/DOM/Electron smoke paths and do not establish formal native Desktop interactions under current rules. Fresh native inventory still reports no desktop pipe or browser host. Plan: retain historical notes as dated evidence, correct current claims that the Cookie runtime port is missing, record source-only current control wiring and real API persistence separately, and keep formal click/restart acceptance unverified with its concrete dependency. No lower-level check will close this parent task. Required Validator/Reviewer/Closer gates remain sequential current-agent work.

- MP-077/I44: Planner expansion by current agent after D12/D13: expand the current snapshot CRUD task from record reconciliation to correcting reproduced owner/identity failures. File changes yes, semantic impact yes, track required yes. Affected modules Browser Storage, Persistence Infrastructure and Automation API already belong to this task; formal Desktop evidence remains unavailable and no UI change is planned. Add a generic synchronous single-record mutation port using existing memory/file-store atomic boundaries, detached callback values and identity validation. Browser Storage owns shared snapshot owner/creation-metadata policy, reused by memory and persistent adapters inside atomic writes/deletes. The API passes the parent reference and parent-scoped query context, without owning Cookie policy. Keep existing dataset/schema/key layout and avoid data migration. Validate public cross-owner save/delete, same-owner CRUD/timestamps, independent-process races, generic transform rollback and native Cookie archive regressions. No ad hoc read-then-write ownership guard or product completion from mocks is acceptable. A27/A28 and their matrices are recorded before product edits; final parent status stays In Progress for formal UI criteria. Required Validator/Reviewer/Closer gates remain sequential current-agent work.

- MP-077/I45: Implementer by current agent: added generic synchronous PersistenceRepository.mutate using detached input/results, fixed record identity, existing file locking/atomic replacement and callback-failure rollback. Browser Storage owns shared snapshot owner/creation-metadata checks, reused by memory and persistent adapters inside mutation; deletes now carry the parent reference and reads/projections filter its ID. Existing schema/key layout is preserved. Added generic memory/file/multi-process tests, domain same-Profile/different-reference tests and real API two-sidecar collision/deletion/recreation/restart coverage, plus full bound-resource/edited-seed/snapshot CRUD restart coverage. Extra same-Profile reference preparation is explicitly a service fixture; subsequent parent-specific API reads are actual HTTP observations. Initial focused checks pass three functional cases, four actual API cases and typecheck after updating the repository contract stub. Added an explicit synchronous-callback type constraint and current module-boundary design text. No UI source, native binary or fingerprint scheme changed. Final full source/native archive validation and review remain required.

- MP-077/I46: Implementer refinement by current agent: actual metadata checks pass all four API cases, including two process restarts with exact resource contents, edited seed retention, eight independent-sidecar owner races, wrong-parent rejection and late former-owner rejection. Parent-specific reads and collection projections now also filter same-Profile references; extra-reference preparation is explicitly a service fixture. Added byte-identical dataset assertions on rejected owner changes, unavailable-lock callback suppression and unchanged-file checks, retaining corrupt-input preservation and the synchronous mutation type constraint. Final source/native regression and current evidence reconciliation remain required before the Progress commit.

- MP-077/I47: Validator by current agent: final repository/typecheck run passes 253 cases without skips/failures (runtime/mp-077-snapshot-repository.log), including generic mutation rollback/identity/detachment, unavailable-lock callback suppression, corrupt-input preservation, 36 serialized cross-process increments, domain reference scoping, and four actual Local API metadata cases. The API cases prove exact resource/seed/snapshot persistence across process restarts, immutable createdAt on update, static safe foreign-owner errors, unchanged dataset bytes on rejected save/delete, eight independent-sidecar owner races, late former-owner refusal, same-Profile parent-specific reads/projections and archive persistence. Extra-reference creation is explicitly service-fixture setup, not a formal Desktop action. All 14 actual owned-Chromium product cases pass without skips/failures (runtime/mp-077-snapshot-native-product.log), including live Cookie import/export/clear, archive retention, native jar isolation/restart, browser control, diagnostics, screen/graphics and approved-proxy public HTTPS. Thus A2-A4 metadata, A6 static ownership and bounded A27/A28 are verified within their stated types; formal UI criteria A5/A7-A26 remain unverified on the missing native control host. No metadata-only case is used to prove native Cookie mutation or formal UI input. Reviewer/Closer gates remain required before the Progress commit.

- Historical validation summary retained for provenance; all formal Desktop classifications below are superseded by I42/I47 and current Validation. Renderer-driven DOM callbacks and screenshots are supporting DOM/source/manual evidence, not native input acceptance. Historical runtime-port absence describes the earlier implementation only:

- MP-077/A1: Passed. The real product-path Desktop UI and Local API audit recorded UI artifact load results for static projections, method-insensitive projection interception, renderer-only cookie snapshots, missing Runtime Settings writes, live Browser Storage runtime limits, Proxy typing, Settings order, non-maximized clipping, Diagnose no-op behavior, and focused-control refresh interruption in MP-077/D1 through MP-077/D11.
- MP-077/A2: Passed. The real product-path Local API Browser Storage route produced real ready marker values for cookie snapshot create, update, delete, list, and reload behavior through the composed application and the same persistence root.
- MP-077/A3: Passed. The real product-path Local API Runtime Settings route produced real ready marker values for list, update, and reload behavior from the same persistence root.
- MP-077/A4: Passed. The real product-path Local API routing path produced real ready marker values where persisted Browser Storage and Runtime Settings projections loaded from records and PATCH, POST, and DELETE requests reached write handlers instead of GET projections.
- MP-077/A5: Passed. The real product-path Desktop UI to Local API route produced user click results where Cookie Manager save/delete and Settings Save dispatched write requests, while live import/export/clear controls returned the unavailable-runtime UI result rather than pretending to mutate browser cookies.
- MP-077/A6: Passed. The real product-path Local API persistence route produced real ready marker values from Browser Storage and Runtime Settings records while Persistence Infrastructure only serialized product-owned data and did not own Browser Storage, Runtime Settings, Chrome user data, or validation semantics.
- MP-077/A7: Passed. The real product-path Desktop UI to Local API Proxy route produced user click results where typed Proxy create fields and Profile wizard quick-proxy fields retained realistic input and dispatched bounded Proxy create requests.
- MP-077/A8: Passed. The real product-path Desktop UI model produced a UI artifact load result where Settings is the final item in both navigation and view order.
- MP-077/A9: Passed. The real product-path Desktop UI list layout produced a UI artifact load result in a 900x640 non-maximized window where Profiles and Proxies exposed usable horizontal scroll containers.
- MP-077/A10: Passed. The real product-path Desktop UI to Local API to Browser Bridge to Diagnostics Center route produced a user click result where Profile Diagnose generated a report and displayed it in the Diagnostics view.
- MP-077/A11: Passed. The real product-path Desktop UI polling route produced a user click result where focused input, select, textarea, and editable controls remained mounted and focused through silent refresh.
- MP-077/A12: Passed. Source-only and Electron renderer validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with 24 tests and verified cleanup localization keys exist for English and Simplified Chinese and that the touched renderer strings are no longer hardcoded; `npm run desktop:visual-smoke`, `npm run desktop:interaction-smoke`, and `npm test` passed with the localized renderer path.
- MP-077/A13: Passed. DOM and manual screenshot validation through the Electron visual smoke: `npm run desktop:visual-smoke` passed and `runtime\desktop-ui-visual-smoke\screenshots\browser-storage.png` showed Browser Storage snapshot controls wrapping without clipped labels; `npm run desktop:interaction-smoke` passed and preserved disabled live import/export/clear behavior; `npm test` passed with 211 tests.
- MP-077/A14: Passed. Source-only and Electron renderer validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with 25 tests and verified Profile card render markers for row identity, bound resource cards, diagnostics, and state-driven actions; `npm run desktop:visual-smoke` passed for rendered screenshots; `npm run desktop:interaction-smoke` passed with `profileCardsExposeBoundResources` true.
- MP-077/A15: Passed. Electron click-level validation: `npm run desktop:interaction-smoke` passed at the 900x640 non-maximized viewport with `profileCardsAvoidHorizontalScroll` true; source CSS validation verified responsive Profile card layout and bounded resource cards.
- MP-077/A16: Passed. Source-only, visual, and click-level renderer validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with Browser Storage context, snapshot, runtime, and editor markers present; `npm run desktop:visual-smoke` passed; `npm run desktop:interaction-smoke` passed with `cookieWorkflowGrouped` true and live runtime actions still unavailable without a runtime port.
- MP-077/A17: Passed. Source-only and Electron renderer validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with Fingerprint common-field, advanced-disclosure, template-section, and localization markers present; `npm run desktop:interaction-smoke` passed with `fingerprintAdvancedDisclosureExists` true.
- MP-077/A18: Passed. Source-only and click-level renderer validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with `renderActionFeedback`, `setActionFeedback`, and `data-action-feedback` markers present; `npm run desktop:interaction-smoke` passed with `localActionFeedbackVisible` true after Profile row action interaction.
- MP-077/A19: Passed. Source-only validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with shared action feedback and Profile action helper markers present, and `npm test` passed with 212 tests confirming Desktop UI artifact boundaries still avoid product-module imports and consume Automation API projections only.
- MP-077/A20: Passed. Electron click-level and targeted reproduction validation: before the fix, a 900x640 Electron probe scrolled Profiles `.view.active` to `scrollTop` 963 and silent polling reset it to 0; after the fix, the same probe preserved 963 to 963. `npm run desktop:interaction-smoke` passed with `profileVerticalScrollPreservedDuringRefresh` true, `node --test tests\desktop-ui-artifact.test.mjs` passed with 25 tests, and `node --check src\desktop-ui\artifact\app.js` passed.
- MP-077/A21: Passed. Source-only and visual validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with Profile card grid, right-aligned action, and responsive wrap CSS assertions; `npm run desktop:visual-smoke` passed and the Profile screenshot showed actions on the identity row with compressed-width text wrapping; `npm run desktop:interaction-smoke` passed with row-bound Profile actions still clickable.
- MP-077/A22: Passed. Source-only, visual, and click-level validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with Cookie workflow step, header-action filtering, collapsed runtime-action, and responsive snapshot-control assertions; `npm run desktop:visual-smoke` passed and the Browser Storage screenshot showed the three-step workflow, current editing context, readable snapshot controls, editor commands, and no clipped action buttons; `npm run desktop:interaction-smoke` passed with Cookie snapshot editing and runtime-unavailable controls preserved; `npm test` passed with 212 tests and `git diff --check` passed.
- MP-077/A23: Passed. Source-only and real-product-path Desktop UI artifact validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with operations-header markers and localization keys; `npm run desktop:visual-smoke` passed and `runtime\desktop-ui-visual-smoke\screenshots\profiles.png` showed Profiles as the first product workspace with compact operations metadata and visible actions; `npm run desktop:interaction-smoke` passed with `operationsHeaderVisible` true; `npm run typecheck` passed.
- MP-077/A24: Passed. Source-only and Electron click-level validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with Profile state item assertions; `npm run desktop:interaction-smoke` passed with `profileStateItemsVisible`, state-driven Start/Stop checks, bound resources, row actions, and non-horizontal Profile card checks; manual screenshot inspection confirmed runtime, diagnostics, and updated fields are labeled and readable.
- MP-077/A25: Passed. Source-only, visual, and click-level validation: `node --test tests\desktop-ui-artifact.test.mjs` passed with diagnostics evidence summary/detail markers and localized labels; `npm run desktop:visual-smoke` passed and `runtime\desktop-ui-visual-smoke\screenshots\diagnostics.png` showed evidence summary and detail cards; `npm run desktop:interaction-smoke` passed with `diagnosticsEvidenceSummaryVisible`, compare/export/filter, and Launch Logs/Audit separation assertions.
- MP-077/A26: Passed. Architecture and regression validation: `npm test` passed with 212 tests including Desktop UI boundary tests that forbid product-module imports and business logic ownership; `git diff --check` passed; Browser Storage live import/export/clear controls remain disabled and unavailable-runtime behavior stayed covered by interaction smoke; explicit maintainer-requested progress commit is recorded below without marking MP-077 Done.

- MP-077/I48: Reviewer by current agent: reviewed all product/test diffs, public rejection reproductions and full passing logs. Shared Browser Storage policy checks both exact Profile and storage-reference ownership; persistent save/delete perform checks inside the existing cross-process write lock, avoiding read-then-write races. Generic mutation clones callback inputs/results, rejects identity changes and propagates callback errors before replacement. API routes carry parent context and do not own Cookie rules. Same-owner update preserves createdAt; delete/recreate deliberately permits a fresh entity, with late former-owner requests rejected. Tests cover independent-sidecar races, unchanged rejected datasets, same-Profile reference scoping, unavailable locks, invalid/corrupt inputs and actual native archive regressions. No dataset migration, native patch, fingerprint scheme or UI source changed. Existing lock crash recovery is not asserted by these tests. Formal UI criteria remain unverified; historical renderer results must not close them. No remaining blocker was found for this bounded snapshot Progress commit.

- MP-077/I49: Closer by current agent: Reconciled Planner I42/I44, Implementer I45/I46, independent test observations in Validator I47 and substantive Reviewer I48. Bounded A27/A28 pass their owner/creation-metadata/rollback/race criteria with real API and supporting functional evidence; 253 repository cases and 14 native regression cases pass. Formal UI A5/A7-A26 remain unverified with a concrete missing control host. Keep parent In Progress and record an implementation Progress commit, not completed delivery. Historical overclaims are retained with an explicit superseding classification; the current runtime port is available and separately tested. No fingerprint scheme or Browser Bridge design changed.

Role Gates:

- Planner: Current agent I42/I44 records evidence reconciliation and reproduced snapshot failures with A27/A28 matrices before edits.
- Implementer: Current agent I45/I46 implements shared ownership/creation policy, generic atomic mutation and parent-scoped routes, with tests and module design documentation.
- Validator: Current agent I47 records 253 repository tests and 14 actual owned-Chromium regression cases; current Validation maps each acceptance disposition and missing formal UI dependency.
- Reviewer: Current agent I48 checks diff, atomicity, module ownership, races, data preservation, scope and uncovered formal Desktop criteria.
- Closer: Current agent I49 reconciles the evidence for Progress only; missing formal Desktop acceptance prevents Done.

Risks:

- MP-077/R1: Metadata API persistence and renderer tests cannot prove native Cookie mutation or formal Desktop workflows. Current native API evidence is recorded separately in I47 and MP-081.
- MP-077/R2: Historical renderer smoke and screenshot observations cannot establish native click/typing/focus acceptance under current rules.

Residual Risks:

- MP-077/RR1: Formal Desktop controls remain unverified while native control access is unavailable. Live Cookie API/runtime behavior is implemented and has current owned-Chromium evidence; the former missing-port claim is obsolete.
- MP-077/RR2: Records that existed only in a terminated historical in-memory process cannot be reconstructed from absent durable data.
- MP-077/RR3: Atomic mutation uses the existing lock/replacement mechanism; process-crash lock recovery is outside the evidence asserted in this slice.

Validation:

- MP-077/A1: Passed, source-only provenance audit and real API reproductions D12/D13 identify the original limitations and current snapshot failures.
- MP-077/A2: Passed, real product-path Local API metadata HTTP tests in runtime/mp-077-snapshot-repository.log cover snapshot/settings writes, projection routing and independent process reloads.
- MP-077/A3: Passed, real product-path Local API metadata HTTP tests in runtime/mp-077-snapshot-repository.log cover snapshot/settings writes, projection routing and independent process reloads.
- MP-077/A4: Passed, real product-path Local API metadata HTTP tests in runtime/mp-077-snapshot-repository.log cover snapshot/settings writes, projection routing and independent process reloads.
- MP-077/A6: Passed, source-only module review and repository/type checks retain Cookie ownership policy in Browser Storage and only generic atomic record mutation in Persistence Infrastructure.
- MP-077/A5: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A7: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A8: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A9: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A10: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A11: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A12: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A13: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A14: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A15: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A16: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A17: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A18: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A19: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A20: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A21: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A22: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A23: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A24: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A25: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A26: Unverified for formal Desktop acceptance because native Desktop control pipe and browser host are unavailable. Historical source/DOM/rendered screenshot evidence supports implementation review but does not prove formal click, typing, focus, layout or workflow behavior.
- MP-077/A27: Passed, real product-path independent HTTP sidecars reject foreign save/delete without dataset changes, race eight IDs with exactly one owner, scope same-Profile references and preserve ownership across restart/deletion/recreation. Same-Profile extra-reference preparation is fixture-only setup.
- MP-077/A28: Passed, real product-path HTTP update retains createdAt; supporting functional/fixture tests prove memory/file transform detachment, identity checks, callback rollback, corrupt-file preservation, unavailable-lock refusal and 36 serialized independent-process increments. Full repository run passes 253 tests and owned-Chromium regression passes all 14 cases without skips or failures.

Unverified Items:

- MP-077/A5 and MP-077/A7 through MP-077/A26: Formal Desktop click, realistic typing, focus, layout and workflow acceptance require the unavailable native control pipe/browser host. Historical DOM/source/manual artifacts are supporting evidence only.

Follow-up Tasks:

- MP-077/F1: Run formal Desktop interaction matrices when native control access returns; include running/stopped/error states for the implemented live Cookie controls.
- MP-077/F2: Reconcile remaining formal UI acceptance before Done; matrix formatting alone cannot satisfy missing product-path evidence.

Related Architecture Docs:

- `AGENTS.md`
- `docs/engineering/01-architecture-overview.md`
- `docs/engineering/02-module-boundaries.md`
- `docs/engineering/03-development-rules.md`
- `docs/engineering/04-testing-and-acceptance.md`
- `docs/engineering/roadmap-and-backlog.md`

Related Commits:

- `fix(local-api): persist state and desktop UI flows MP-076 MP-077` (type: implementation)
- `Polish desktop UI operations workspace` (type: implementation/progress; MP-077/A23 through MP-077/A26 only; not MP-077 Done closeout)
- `fix(storage): guard snapshot ownership MP-077 (Progress)` (type: implementation; Progress, parent remains In Progress for formal Desktop acceptance).
