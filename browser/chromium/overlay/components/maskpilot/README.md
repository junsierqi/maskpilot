# MaskPilot Chromium Component Overlay

This directory is a Chromium122 helper snapshot. The selected version-scoped `patchsets/chromium-{major}/series` is the canonical source for current native components: the patch workflow installs `//components/maskpilot` as part of that queue. Local `overlayDir` configuration identifies this asset for inventory; the build scripts do not copy it over the selected patched sources.

The helper descriptions below apply to this snapshot. Each kernel queue owns its current native APIs, types and accepted behavior.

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

`HasAudioNoise` and `PerturbAudioSample` expose the optional native stable generated-audio policy to OfflineAudioContext completion and analyser read copies. Off bypasses processing, silence and nonfinite samples are preserved, and no AudioBuffer JavaScript getter or live audio input buffer is replaced. Policy and seed are forwarded to renderers even when audio is the only configured capability.

`ShouldHidePdfViewer()` exposes the exact optional browser-only PDF visibility policy. ChromeCommandLinePrefStore applies the existing external-PDF preference in memory, so native plugin/MIME availability and PDF interception stay consistent without writing user preferences. Independent speech media configuration remains merged; no plugin JavaScript bindings are replaced.

`ShouldHideMediaDevices()` exposes exact optional empty enumeration policy to native successful enumeration completion. Existing backend, permission, request tracking and errors remain native; only the result vector is cleared before its existing record/resolve path. Device and speech controls merge in renderer media configuration, including media-only forwarding. Capture authorization and supported constraints are unchanged.

`HasClientRectsNoise()` and `ClientRectsNoiseScale()` expose the exact optional `fingerprint.fonts.clientRects` stable-noise policy and nonnegative signed-32-bit seed. Positive resource-stable axis factors stay within 0.00015% of one, with no per-read jitter. Renderer forwarding includes this policy even without a font allowlist. Native public geometry call sites transform newly allocated DOMRect results only; internal layout and explicit DOMRect construction stay native.
