// What an arena is drawn as: the same rules in every arena, a look of its own in each (docs/ART_STYLE.md §8). The
// layout in packages/content says what stands where and what it does; this says how the renderer dresses it. Nothing
// here changes a fight.

import * as THREE from "three";
import type { ArenaId } from "@smash/content";
import type { MatchState } from "@smash/sim";

/** The drawings in assets/art/arena/ (recipe: assets/art/README.md, "Arena"); arenaLook.test.ts checks each is there. */
export const ARENA_ART = ["floor-garden", "ivy-curtain", "ivy-drape", "ivy-clump", "fence-iron", "masonry"] as const;
export type ArenaArtId = (typeof ARENA_ART)[number];

export interface ArenaLook {
  /** A painting of the whole floor seen from above, laid under the layout's surfaces; without one, the plain slabs. */
  paving?: ArenaArtId;
  /** What stands on the arena wall: a ring of stone blocks, or an iron fence between stone piers on a low plinth. */
  rim: "blocks" | "fence";
  /** Walls that cut sight are old masonry grown over with ivy rather than cast slabs, and ivy hangs on the fence. */
  ivy: boolean;
}

export const ARENA_LOOKS: Record<ArenaId, ArenaLook> = {
  classic: { paving: "floor-garden", rim: "fence", ivy: true },
  forge: { rim: "blocks", ivy: false },
  frost: { rim: "blocks", ivy: false },
};

/** The look of the arena a match is fought in (the training range's lab stands inside it and shares it). */
export const lookOf = (state: MatchState): ArenaLook => ARENA_LOOKS[state.config.arena ?? "classic"];

export const arenaArtUrl = (id: ArenaArtId): string => `/art/arena/${id}.webp`;

const textures = new Map<ArenaArtId, THREE.Texture>();

/**
 * A drawing as a texture, shared by every match (never disposed). It is usable at once and fills in when the file has
 * loaded. `wrap` is how it repeats along u: a pattern drawn to repeat, or one mirrored at each seam.
 */
export function arenaTexture(id: ArenaArtId, wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping): THREE.Texture {
  let t = textures.get(id);
  if (!t) {
    t = new THREE.TextureLoader().load(arenaArtUrl(id));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = wrap;
    t.wrapT = wrap === THREE.ClampToEdgeWrapping ? wrap : THREE.RepeatWrapping;
    textures.set(id, t);
  }
  return t;
}

/** Small deterministic hash: the same wall gets the same ivy every time it is built. */
export const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
