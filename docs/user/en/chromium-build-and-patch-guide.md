# Chromium Build and Patch Guide

This guide explains how to apply MaskPilot Browser Carriers to a local Chromium source tree, build packaged MaskPilot Chromium, verify runtime evidence, and start the desktop UI.

## Scope

MaskPilot product runtime is a MaskPilot-owned Chromium build produced from source.

System Chrome, third-party Chromium builds, Playwright bundled browsers, Puppeteer bundled browsers, and downloaded browser binaries can help development, but they do not satisfy product fingerprint acceptance.

Browser Bridge selects carrier requirements from profile-owned configuration. Browser Carriers implement carrier mechanisms. Runtime Adapter launches and controls the concrete packaged browser runtime.

Carrier mechanisms are:

- Patch.
- Hook.
- Inject.
- CDP.
- Args.
- Proxy.

When patch, hook, or inject work must run inside Chromium source for native, early, worker, service worker, isolated-world, or cross-context coverage, the implementation must be stored as a version-scoped Chromium patchset.

## Local Configuration

Chromium source and build paths are local machine configuration. Do not commit local absolute paths.

Create the local Chromium path file:

```powershell
Copy-Item config/chromium/chromium-paths.windows.example.json config/chromium/chromium-paths.local.json
```

For Linux or macOS:

```bash
cp config/chromium/chromium-paths.linux.example.json config/chromium/chromium-paths.local.json
```

Edit `config/chromium/chromium-paths.local.json` for the current machine:

```json
{
  "sourceMode": "external",
  "sourceRoot": "<absolute-path-to-chromium-checkout>",
  "sourceDir": "<absolute-path-to-chromium-checkout>/src",
  "buildDir": "<absolute-path-to-chromium-checkout>/src/out/MaskPilot",
  "distDir": "browser/chromium/dist",
  "patchDir": "browser/chromium/patchsets/chromium-122",
  "overlayDir": "browser/chromium/overlay",
  "depotToolsDir": "<absolute-path-to-depot-tools>",
  "targetOs": "win",
  "targetCpu": "x64",
  "gnArgs": "is_debug=false is_component_build=false symbol_level=1"
}
```

Use the target Chromium major version in `patchDir`, for example:

```json
"patchDir": "browser/chromium/patchsets/chromium-130"
```

## Patchset Layout

Each Chromium major version gets its own patchset directory:

```text
browser/chromium/patchsets/chromium-{major}/
```

The patchset may contain patch, hook, or inject implementations when they must be applied to Chromium source.

Current example:

```text
browser/chromium/patchsets/chromium-122/
```

When upgrading Chromium, do not treat the previous patchset as automatically accepted. Create or migrate a patchset for the new Chromium major version, then validate it.

## Apply Workflow

From the repository root:

```powershell
npm run chromium:paths
npm run chromium:verify-patches
npm run chromium:apply-patches
npm run chromium:build
npm run chromium:package
npm run chromium:verify-runtime
npm run desktop:electron
```

Meaning:

- `chromium:paths`: prints the local Chromium paths from `chromium-paths.local.json`.
- `chromium:verify-patches`: checks whether the patchset can apply cleanly to the configured Chromium source.
- `chromium:apply-patches`: applies the configured patchset to Chromium source.
- `chromium:build`: builds Chromium from the configured source and build output paths.
- `chromium:package`: copies the built Chromium runtime and required resources into `browser/chromium/dist`.
- `chromium:verify-runtime`: launches the built MaskPilot Chromium and checks runtime evidence.
- `desktop:electron`: starts the desktop app and Local API with packaged MaskPilot Chromium.

## Desktop Shell Dependency

`npm run desktop:electron` uses Electron as the desktop shell. Electron is an npm development dependency and can download its own desktop shell binary during first setup.

This Electron binary is not the product browser runtime and is not product fingerprint acceptance evidence. Product fingerprint acceptance still requires packaged MaskPilot Chromium from the Chromium build workflow.

If the Electron package exists but the binary is missing, run:

```powershell
npm run desktop:install-electron
npm run desktop:verify-electron
```

Then start the desktop app:

```powershell
npm run desktop:electron
```

To apply a patchset without changing `chromium-paths.local.json`:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/chromium/apply-patches.ps1 -PatchDir browser/chromium/patchsets/chromium-130
```

## Chromium Upgrade Workflow

When changing Chromium major versions:

1. Create `browser/chromium/patchsets/chromium-{major}/`.
2. Restore `maskpilot::` helper boundaries first.
3. Restore Chromium call sites after helper boundaries compile.
4. Keep Chromium native behavior as fallback.
5. Keep each source-level carrier file focused on one purpose.
6. Prefix new Chromium switches and build targets with `maskpilot`.
7. Run patch verification.
8. Apply patches.
9. Build Chromium.
10. Package Chromium.
11. Verify runtime evidence.
12. Start the desktop app.

If `chromium:verify-patches` fails, the new Chromium source layout differs from the patchset. Resolve conflicts in the version-specific patchset before applying it.

## Runtime Acceptance

Runtime acceptance requires evidence from packaged MaskPilot Chromium.

Minimum validation:

```powershell
npm run chromium:verify-runtime
npm test
```

Extended runtime evidence can include:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/chromium/verify-runtime.ps1 -CanvasNative -CanvasFloat -WebGlNative -FontsNative -WorkerNative
```

Passing repository tests alone does not prove browser fingerprint behavior. Browser-observed runtime evidence is required for product fingerprint acceptance.
