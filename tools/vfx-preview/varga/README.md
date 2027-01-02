# Varga — Living Blood / review III

Owner selected A as the closest direction, but asked for less primitive shapes, more noise maps and readable animation silhouettes. The selected style is rebuilt around a single deterministic tiled RGBA turbulence map (billows, ridges, directional flow, detail). The ritual, ribbon, impact and cast/host cloud use smoothly advected UVs with real shape breakup and saturated wine/crimson/rose values. The delayed rite remains fixed to the cast location and heals via individual victim-origin spheres (no caster-to-ally fake beam). Team telegraphs retain their own edges.

## Build and review
Install workspace dependencies, then `node tools/vfx-preview/varga/build.cjs /tmp/Varga-VFX.html`. This inlines the current packed Varga and Bat GLBs, Three.js and all shaders; no network needed. Use **Игра**, **Персонаж**, **Без VFX**, speed/pause and scrub to compare silhouettes vs. effects. The normal preview loop has actual event-triggered particles; manual scrub is intended for key pose/material inspection. For a test with Chromium installed, run `node tools/vfx-preview/varga/check.mjs /tmp/Varga-VFX.html /tmp/varga-frames` or set CHROMIUM to the executable.

`node tools/vfx-preview/varga/logic-check.mjs` loads actual GLB skins and 18 clips via Meshopt and samples every take at 60 Hz with the Three.js scene and VFX lifecycle. This is a logic smoke, not a graphics driver test. The actual four new fragment shaders and matching strip/mist vertex shaders were compiled, linked and rendered separately via GLES2 / llvmpipe for the review. The cloud Chromium binary was unavailable on this run.

Per docs/VFX_GUIDE.md, this is a preview-only design. Runtime VFX bindings remain untouched pending precise visual approval.

## Review IV

The owner asked for much smaller, dimensional drops; a coherent travelling blood-wave aura under a marked enemy; and no LMB HP-return visual. In v4 secondary blood-particle radius is ~0.6× v3, transfer beads are smaller, highlights are tighter. Open Wound's single 112×11 annular mesh has an advected texture and rotating vertical/radial displacement, follows the knocked-back victim, and dies at the actual 3 s wound duration. Blood Orb retains cast, projectile and contact only; the heal rule itself is unchanged. All eight HTML scenes compiled and rendered in Chrome via SwiftShader; 1584 scene-frame logic samples with actual GLBs passed.

## Review V
The X Blood Rite healing orbs now use a simple round spherical-gradient shader with a red body, small pale highlight and soft red halo, inspired by Tenebra's Doom drain. No blood-drop mesh, ribbon, or tail on these three spheres. They fly from the victim to the assigned friends along the same curved paths; visual proposal 10 m/s rather than the current simulated 12 m/s. Approved and integrated: content now uses 10 m/s, and healing remains authoritative on sphere arrival. This standalone preview itself changes no game rules. The v4 wound aura, fine droplets and removed LMB heal-return visual remain intact.
