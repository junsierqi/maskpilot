# MaskPilot Chromium Component Overlay

This overlay is copied into Chromium as `//components/maskpilot`.

The component is intentionally small and dependency-light. It owns:

- MaskPilot command-line switches.
- Runtime config loading from `--maskpilot-runtime-config`.
- Stable helper functions used by Chromium patch call sites.

Chromium patch files should call `maskpilot::` helpers instead of duplicating
business logic in Chromium-owned files. This keeps upgrade work focused on
relocating call sites when upstream files move.

The optional exact `fingerprint.network.webRtc=block` setting is forwarded to renderers and exposed by `IsWebRtcBlocked()`. Native PeerConnection construction enforces it before allocating a backend. Missing or unsupported optional values preserve native behavior.

The optional exact `fingerprint.webgpu.policy=disabled` setting is forwarded to renderers and exposed by `IsWebGpuDisabled()`. The native adapter request resolves null before Dawn allocation, preserving native API/Promise behavior and other graphics capabilities.

Hardware configuration uses positive unsigned 32-bit concurrency and finite positive float32 memory values, including fractional gigabytes. Malformed optional native values retain native behavior instead of being clamped to one.
