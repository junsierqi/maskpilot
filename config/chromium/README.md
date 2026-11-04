# Chromium Local Path Configuration

Chromium source and build paths are local developer configuration.

Copy one example file to `chromium-paths.local.json` and edit it for the current machine. The local file is ignored by Git and must not be committed.

```powershell
Copy-Item config/chromium/chromium-paths.windows.example.json config/chromium/chromium-paths.local.json
```

```bash
cp config/chromium/chromium-paths.linux.example.json config/chromium/chromium-paths.local.json
```

MaskPilot keeps patchsets, overlay files, scripts, and package metadata in this repository. The Chromium source checkout should normally live outside this repository.

On Windows, `npm run chromium:build -- -Offline` forwards autoninja's offline option for a local build without remote execution. Omitting `-Offline` retains the configured default execution mode. GN generation and build failures return a failing command result; they must not be recorded as successful build evidence.

Fetch and sync failures also return a failing result. Patch application stops at the rejected patch; earlier patches may already be applied, so inspect the checkout before retrying. Patch export writes Git's binary patch format directly, preserving Unicode and binary content, and uses a unique output filename. A failed export removes its own partial artifact and preserves earlier exports.

