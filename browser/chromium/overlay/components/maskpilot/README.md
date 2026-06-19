# MaskPilot Chromium Component Overlay

This overlay is copied into Chromium as `//components/maskpilot`.

The component is intentionally small and dependency-light. It owns:

- MaskPilot command-line switches.
- Runtime config loading from `--maskpilot-runtime-config`.
- Stable helper functions used by Chromium patch call sites.

Chromium patch files should call `maskpilot::` helpers instead of duplicating
business logic in Chromium-owned files. This keeps upgrade work focused on
relocating call sites when upstream files move.
