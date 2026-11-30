# Chromium Local Path Configuration

Chromium source and build paths are local developer configuration.

Source/toolchain inputs may be external, but compiler outputs and packaged products must stay under the repository's managed `artifacts/` root. Relative output paths resolve from the repository root even when a command starts elsewhere. The example configurations use `artifacts/builds/chromium-122-ninja` and `artifacts/packages/chromium-122`; choose a version-scoped managed path for another approved kernel. Outside outputs and linked ancestors are refused before writing. Engineering temporary files use `artifacts/scratch`.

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


Older Windows GN versions may fail to rebase a source checkout on another drive. Configure a same-drive source-input junction under ignored `config/chromium/inputs/` and select that input in the local configuration; keep output under physical `artifacts/builds/`. Input aliases are not output destinations. Re-run GN after relocating an existing build tree before invoking Ninja. Patch exports default to `artifacts/evidence/patch-exports/`; an explicit export destination must also be managed.

Siso versions that require an output below their checkout cannot use an external managed build root. The examples explicitly select `use_siso=false` for Ninja. Keep an existing Siso tree as historical output and generate a fresh managed Ninja directory rather than deleting its backend marker or mixing build state. A fresh tree needs compiled runtime inputs before packaging. Existing owned compiled runtime files may be restored with verified hashes and no backend state; record that provenance without claiming a new compilation. Existing verified runtime packages remain separate inputs.
