# MaskPilot Chromium Workspace

This directory contains MaskPilot-owned Chromium source carrier assets.

Tracked content:

- `patchsets/`: version-scoped Chromium source carrier patch queues.
- `overlay/`: small `maskpilot::` helper files copied into Chromium source.
- `metadata/`: example build metadata and future generated build records.

Local or generated content:

- `build/`: local build workspace, ignored by Git.
- `dist/`: packaged product browser output, ignored by Git.
- `patches/`: temporary exported patch queue output, ignored by Git unless a task promotes files into `patchsets/`.
- `upstream/`: optional local Chromium checkout placeholder, ignored by Git.

Chromium source checkouts normally live outside this repository and are referenced through `config/chromium/chromium-paths.local.json`.

Chromium source patch files should call `maskpilot::` helpers instead of embedding MaskPilot product policy directly in Chromium-owned files.
