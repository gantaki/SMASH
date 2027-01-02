# Varga — Living Blood / review III

Owner selected A as the closest direction, but asked for less primitive shapes, more noise maps and readable animation silhouettes. The selected style is rebuilt around a single deterministic tiled RGBA turbulence map (billows, ridges, directional flow, detail). The ritual, ribbon, impact and cast/host cloud use smoothly advected UVs with real shape breakup and saturated wine/crimson/rose values. The delayed rite remains fixed to the cast location and heals via individual victim-origin spheres (no caster-to-ally fake beam). Team telegraphs retain their own edges.

## Build and review
Install workspace dependencies, then `node tools/vfx-preview/varga/build.cjs /tmp/Varga-VFX.html`. This inlines the current packed Varga and Bat GLBs, Three.js and all shaders; no network needed. Use **Игра**, **Персонаж**, **Без VFX**, speed/pause and scrub to compare silhouettes vs. effects. The normal preview loop has actual event-triggered particles; manual scrub is intended for key pose/material inspection. For a test with Chromium installed, run `node tools/vfx-preview/varga/check.mjs /tmp/Varga-VFX.html /tmp/varga-frames` or set CHROMIUM to the executable.

`node tools/vfx-preview/varga/logic-check.mjs` loads actual GLB skins and 18 clips via Meshopt and samples every take at 60 Hz with the Three.js scene and VFX lifecycle. This is a logic smoke, not a graphics driver test. The actual four new fragment shaders and matching strip/mist vertex shaders were compiled, linked and rendered separately via GLES2 / llvmpipe for the review. The cloud Chromium binary was unavailable on this run.

Per docs/VFX_GUIDE.md, this is a preview-only design. Runtime VFX bindings remain untouched pending precise visual approval.
