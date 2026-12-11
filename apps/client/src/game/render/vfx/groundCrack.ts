// Cracks left in the floor (assets/vfx/ground_cracks/): where a jump pad sets a body down (rings of cracks) and where a
// powder barrel blows up (cracks thrown out from the middle). A mask tinted the floor's dark with normal blending: the
// cracks are cut into the paving, never a light on it (VFX_GUIDE §0); a blast's glow in them a moment first, as it
// cools. They hold, then fade.

import * as THREE from "three";
import { loadImage } from "./imageLoads.ts";
import { shareTexture } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { asset } from "../../../asset.ts";

export type CrackKind = "ring" | "burst";

const URLS: Record<CrackKind, string> = {
  ring: asset("/vfx/ground_cracks/crack_ring.webp"),
  burst: asset("/vfx/ground_cracks/crack_burst.webp"),
};

/** Held whole this long, then gone over as long again (seconds). */
export const CRACK = { hold: 1.5, fade: 1.5, color: 0x160e08, opacity: 0.95, y: 0.024 } as const;
/**
 * A blast's cracks are hot at first: the same mask in the fire's colour, added over the dark ones, held a moment and
 * cooled away, so the cracks read on a floor in shadow and under the blast's scorch. A fade, never a flicker.
 */
const HOT = { color: 0xff8a3a, opacity: 0.9, dur: 0.75, hold: 0.2, y: 0.026 } as const;

const masks = new Map<CrackKind, THREE.Texture>();

/** The mask, loaded once (the warm-up waits for it and uploads it: imageLoads.ts). */
function mask(kind: CrackKind): THREE.Texture {
  let t = masks.get(kind);
  if (!t) {
    t = shareTexture(loadImage(URLS[kind]));
    t.anisotropy = 4;
    masks.set(kind, t);
  }
  return t;
}

/** Cracks `r` metres round at (x, z), turned at random, held and then faded (CRACK). */
export function groundCrack(kit: Kit, x: number, z: number, r: number, kind: CrackKind): void {
  const mat = new THREE.MeshBasicMaterial({
    color: CRACK.color,
    alphaMap: mask(kind),
    transparent: true,
    opacity: CRACK.opacity,
    depthWrite: false,
    toneMapped: false,
  });
  const dur = CRACK.hold + CRACK.fade;
  const dark = kit.decal(x, z, r, mat, dur, CRACK.y, CRACK.hold / dur);
  if (kind !== "burst") return;
  const hot = new THREE.MeshBasicMaterial({
    color: HOT.color,
    alphaMap: mask(kind),
    transparent: true,
    opacity: HOT.opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  kit.decal(x, z, r, hot, HOT.dur, HOT.y, HOT.hold).rotation.y = dark.rotation.y;
}
