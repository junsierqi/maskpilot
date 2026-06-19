# Chromium 122 Patchset Baseline

This directory is the current verified baseline for Chromium-source carrier migration from the previous MaskPilot implementation.

Chromium 122 is not a permanent product lock. New Chromium major versions must use their own version-scoped directories under `browser/chromium/patchsets/chromium-{chromiumMajor}/` and must provide separate apply, build, runtime, diagnostics, conflict, and remaining-issue evidence.

The metadata in `patch-carriers.json` records carrier intent, ownership, verification commands, unverified facts, and reopen conditions. It does not claim that every source patch has already been migrated into this clean repository.
