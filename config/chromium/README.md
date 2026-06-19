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

