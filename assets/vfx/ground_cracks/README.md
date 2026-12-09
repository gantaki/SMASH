# Ground cracks

Cracks left in the floor, drawn by `apps/client/src/game/render/vfx/groundCrack.ts` (a code effect, not Spine).

- `crack_ring.webp`: the jump pad's landing (rings of cracks round where a body came down). From the owner's
  `groundcrack2`.
- `crack_burst.webp`: a powder barrel's blast (cracks thrown out from the middle). From the owner's `groundcrack7`.

Each is a 256 px mask: the drawing's brightness made into coverage (black is nothing), faded to nothing at the
edge of the circle it is laid on. The effect tints it the floor's dark, so the light lines of the drawing are dark
cracks on the paving, with normal blending. A blast's cracks also glow the fire's colour for a moment (additive,
gone in 0.75 s) before only the dark ones are left.
