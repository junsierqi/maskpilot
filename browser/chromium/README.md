# MaskPilot Chromium Workspace

This directory contains MaskPilot-owned Chromium source carrier assets.

Tracked content:

- `patchsets/`: version-scoped Chromium source carrier patch queues.
- `overlay/`: Chromium122 `maskpilot::` helper snapshot; the selected patch queue installs current native component sources.
- `metadata/`: example build metadata and future generated build records.

Local or generated content:

- `build/`: local build workspace, ignored by Git.
- `dist/`: packaged product browser output, ignored by Git.
- `patches/`: temporary exported patch queue output, ignored by Git unless a task promotes files into `patchsets/`.
- `upstream/`: optional local Chromium checkout placeholder, ignored by Git.

Chromium source checkouts normally live outside this repository and are referenced through `config/chromium/chromium-paths.local.json`.

Chromium source patch files should call `maskpilot::` helpers instead of embedding MaskPilot product policy directly in Chromium-owned files.

Windows packaging prepares Chromium installation-capability read/execute permissions on the owned output only. Sandbox flags remain enabled. The PowerShell packager stages runtime assets, refuses active target executables and protected or linked targets, and restores the previous package if publication fails. The Bash Windows entry delegates to that implementation. Root build traces/configuration JSON are excluded; required Vulkan metadata and runtime subdirectories are retained. Stop Profiles using a package before replacing it. Packaging outputs must be disjoint from configured Chromium source and build roots, including canonical paths through aliases. Both entry scripts use the shared root preflight before staging or copying; copied runtime subdirectories cannot contain their own package destination.

Product packaging now verifies the staged executable through an isolated native persistent Cookie readiness probe and a normal browser close. Only successful probes generate `maskpilot-runtime.json` with observed engine version, required contract and relative runtime file hashes. Runtime Adapter requires this metadata before native Profile access; copying a bare executable or mixing package versions is unsupported. The PowerShell `-SkipRuntimeProbe` and shell `--fixture-only-skip-runtime-probe` options are for packaging fixtures only and do not produce an accepted product package. Native contract verification does not replace full fingerprint, Profile lifecycle or Desktop acceptance.

Production Windows and Linux packaging reads `//chrome:chrome` runtime dependencies from GN in the configured owned source/build checkout. It preserves declared relative paths (including helper executables and generated resources), validates the full inventory before copying, and excludes PDB symbols and `initialexe/` linker intermediates. Files from unrelated build targets are not selected by extension. Missing GN, malformed or missing dependencies and escaped paths fail before publication. Explicit fixture-only packaging retains synthetic asset support and never emits accepted runtime evidence. macOS packaging retains the complete application bundle; native platform acceptance is still required.
