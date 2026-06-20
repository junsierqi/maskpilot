# Architecture Overview

This document is mandatory architecture policy. It defines the approved product path. Work that bypasses this path must stop for an architecture exception before implementation continues.

## Module Tree

```text
MaskPilot
├─ Workspace Core
│  ├─ Workspace
│  ├─ Team
│  ├─ Member
│  ├─ Role / Permission
│  ├─ License / Entitlement
│  └─ Cloud Sync
│
├─ Profile Core
│  ├─ Profile
│  ├─ Profile Lifecycle
│  ├─ Profile Binding
│  └─ Profile Import / Export
│
├─ Fingerprint Core
│  ├─ Fingerprint Schema
│  ├─ Fingerprint Template
│  ├─ Fingerprint Validation
│  ├─ Fingerprint Migration
│  └─ Fingerprint CRUD
│
├─ Browser Storage
│  ├─ Cookies
│  ├─ LocalStorage
│  ├─ IndexedDB
│  ├─ Cache
│  ├─ Service Workers
│  └─ Session Data
│
├─ Proxy Core
│  ├─ Proxy Profile
│  ├─ Proxy Validation
│  ├─ Geo Resolution
│  ├─ WebRTC Policy
│  └─ Network Exit
│
├─ Runtime Settings
│  ├─ Browser Version
│  ├─ Chromium Source Root
│  ├─ Chromium Build Output
│  ├─ Product Executable Path
│  ├─ Runtime Path
│  ├─ Launch Args Policy
│  ├─ Headless / Headful
│  └─ Extension Policy
│
├─ Browser Bridge
│  ├─ Bridge Contract
│  ├─ Execution Plan
│  ├─ Fingerprint Mapping
│  └─ Consistency Rules
│
├─ Browser Carriers
│  ├─ Patch Carrier
│  ├─ Hook Carrier
│  ├─ Inject Carrier
│  ├─ CDP Carrier
│  ├─ Args Carrier
│  └─ Proxy Carrier
│
├─ MaskPilot Chromium Product Runtime Target
│  ├─ Chromium Source Checkout
│  ├─ Version-Scoped Patchsets
│  ├─ Carrier Source Implementations
│  ├─ Build Output
│  └─ Packaged Product Browser
│
├─ Runtime Adapter
│  ├─ Chromium Adapter
│  ├─ Playwright Adapter
│  ├─ Puppeteer Adapter
│  ├─ Desktop Launch Adapter
│  └─ Future Firefox / Mobile Adapter
│
├─ Automation API
│  ├─ Local API
│  ├─ SDK
│  ├─ Agent Tool API
│  ├─ Browser Control API
│  ├─ MCP
│  └─ OpenAPI Contract
│
├─ Diagnostics Center
│  ├─ Profile Health
│  ├─ Fingerprint Evidence
│  ├─ Carrier Evidence
│  ├─ Network Evidence
│  ├─ Automation Evidence
│  ├─ Logs
│  ├─ Audit
│  └─ Reports
│
├─ Desktop UI
│  ├─ ViewModel
│  ├─ i18n
│  ├─ Theme
│  ├─ Layout
│  └─ Interaction
│
├─ Persistence Infrastructure
│  ├─ Database
│  ├─ File Store
│  ├─ Migration
│  ├─ Backup / Restore
│  └─ Secrets
│
└─ Governance
   ├─ Architecture Docs
   ├─ Development Rules
   ├─ Testing Standard
   └─ Acceptance Standard
```

## Core Flow

```text
Workspace Core
  |
  v
Profile Core
  |
  +-- Fingerprint Core
  +-- Browser Storage
  +-- Proxy Core
  +-- Runtime Settings
  |
  v
Browser Bridge
  |
  v
Browser Carriers
  |
  v
MaskPilot Chromium Source / Build / Product Browser
  |
  v
Runtime Adapter
  |
  v
MaskPilot Chromium Process
  |
  v
Diagnostics Center
```

This flow is not optional for product behavior. Mocked tests, source checks, and UI-only checks can support development, but they do not prove this product path executed.

`MaskPilot Chromium` is the top-level product runtime target for the fingerprint browser, not a catch-all implementation ownership bucket. Its implementation responsibilities remain split across Browser Bridge, Browser Carriers, Runtime Adapter, Diagnostics Center, Runtime Settings, and the other official modules defined in `00-project-charter.md`.

## Main Responsibility Chain

```text
Profile Core
  owns the user-managed browser asset

Fingerprint Core
  owns stable fingerprint data, schema, templates, validation and migration

Browser Bridge
  bridges profile-owned configuration into browser execution through mapping, orchestration and carrier selection

Browser Carriers
  implement the Browser Bridge plan through patch, hook, inject, CDP, args or proxy mechanisms; any carrier may require Chromium-source implementation when runtime-only coverage is insufficient

MaskPilot Chromium
  is the top-level product runtime target built from source with MaskPilot carrier implementations; it does not replace Browser Bridge, Browser Carriers, Runtime Adapter or Diagnostics Center ownership

Runtime Adapter
  launches or attaches to the MaskPilot-owned Chromium build and may use automation frameworks as integration aids

Diagnostics Center
  proves expected behavior, reports actual evidence and records gaps
```

This chain is the default path for fingerprint-related behavior. Shortcuts around it require an architecture exception.

## Data Ownership Flow

Profile Core binds the user-owned browser asset. It references fingerprint data, Browser Storage, proxy configuration, and runtime settings.

Fingerprint Core defines what the browser identity should look like.

Browser Bridge decides how profile-owned configuration crosses into the browser.

Browser Carriers are the implementation carriers selected by Browser Bridge. They provide execution mechanisms, but they must not define product data or bypass the Bridge plan.

Runtime Adapter performs concrete launch, attach, injection, and runtime integration.

Diagnostics Center verifies whether the expected identity and runtime state are true in the browser.

System Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries are not product fingerprint acceptance targets. They may be used only for development diagnostics, adapter tests, or comparison runs.

## Profile Composition

```text
Profile Core
├─ fingerprintId       -> Fingerprint Core
├─ browserStorageId      -> Browser Storage
├─ proxyId             -> Proxy Core
├─ runtimeSettingsId   -> Runtime Settings
├─ workspaceId         -> Workspace Core
└─ lifecycleState      -> Profile Core
```

Profile Core owns the binding. The referenced modules own their own data and rules.

Temporary process state such as PID, CDP port, runtime logs, active pages, diagnostic reports, and audit entries must not be stored as durable profile semantics unless a module explicitly owns that data.

## Fingerprint Execution Flow

```text
Fingerprint Schema / Template
  |
  v
Fingerprint Validation and Coherence Rules
  |
  v
Profile Binding
  |
  v
Browser Bridge Mapping and Orchestration
  |
  v
ExecutionPlan
  |
  v
Carrier Selection
  |
  v
Runtime Adapter Application
  |
  v
MaskPilot Chromium Evidence
  |
  v
Diagnostics Report
```

Adding a browser-observable fingerprint behavior must follow this flow unless it is explicitly diagnostic-only or config-only.

## Browser Storage Flow

```text
Profile Core
  |
  v
Browser Storage
  |
  +-- Cookies
  +-- LocalStorage
  +-- IndexedDB
  +-- Cache
  +-- Service Workers
  +-- Session Data
```

Browser Storage is part of the complete browser identity asset, but it is not Fingerprint Core.

## Network Flow

```text
Profile Core
  |
  +-- Proxy Core
  +-- Runtime Settings
  +-- Fingerprint Core
  |
  v
Browser Bridge
  |
  v
Browser Carriers / Runtime Adapter
  |
  v
Diagnostics Center
```

Network-sensitive behavior must distinguish between product-controlled settings, proxy-layer evidence, browser-native behavior, and diagnostic-only observations.

## UI Flow

Desktop UI must render view models or API projections.

```text
Core Modules / Automation API
  |
  v
ViewModel or API Projection
  |
  v
Desktop UI
```

UI can change layout, theme, interaction, and localization without changing core module ownership.

The UI model and core model are different:

```text
Core Model
  optimized for correctness, ownership and persistence

ViewModel / API Projection
  optimized for rendering, localization and interaction
```

Desktop UI may reorganize screens, cards, tabs, forms and workflows without changing the ownership of Profile Core, Fingerprint Core, Browser Bridge, Browser Carriers or Diagnostics Center.

## Automation Flow

Automation API uses the same core path as the UI.

```text
SDK / Local API / Agent Tool / Browser Control
  |
  v
Profile Core
  |
  v
Browser Bridge
  |
  v
Runtime Adapter
  |
  v
Diagnostics Center
```

Automation tools must not bypass Profile Core, Fingerprint Core, or Browser Bridge.

## Dependency Direction

Dependencies should generally follow this direction:

```text
Desktop UI / SDK / Agent
  -> Automation API or ViewModel/API Projection
  -> Product Core modules
  -> Browser Bridge
  -> Browser Carriers
  -> Runtime Adapter
  -> Browser Process
  -> Diagnostics Center
```

Infrastructure modules such as Persistence Infrastructure may be used by product modules, but Persistence Infrastructure must not own product semantics.

## Forbidden Architecture Drift

- Do not turn carrier mechanisms into product data models.
- Do not let UI form shape become the fingerprint schema.
- Do not treat diagnostic-only observations as completed product behavior.
- Do not add a new top-level module for a UI grouping or implementation detail.
- Do not let Automation API launch or control a non-MaskPilot browser path that bypasses MaskPilot Profile behavior.
- Do not accept third-party or system browser evidence as product fingerprint acceptance.
- Do not describe product-path behavior as working unless the relevant path in this document was validated or explicitly marked unverified with a concrete missing dependency.
