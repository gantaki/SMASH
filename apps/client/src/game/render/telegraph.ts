// How wind-ups and areas are drawn on the ground: how strong, how thin, and which wind-ups are drawn at all.
// Presentation only: what the sim does with a wind-up is not touched by any of it.
import type * as THREE from "three";
import type { Ability, AbilitySlot, Champion } from "@smash/content";
import { G } from "./gfx.ts";

/**
 * A telegraph says where a blow is going; it should not be the loudest thing on the floor (Battlerite draws little or
 * nothing of the kind). Every material of a wind-up, a delayed area or a marked area is drawn at `alpha` of the
 * opacity it is made with, and the edge of a circle is about `edge` metres wide, whatever its radius.
 */
export const TELEGRAPH = {
  alpha: 0.6,
  /** The width aimed at for a circle's edge, in metres. */
  edge: 0.08,
  /** The two side lines of a shot's lane, in metres. */
  side: 0.035,
};

/** The ring and the facing arrow under every champion: team colour, but under the body, not over the fight. */
export const HERO_MARK = { ring: 0.5, arrow: 0.45 };

/**
 * Whether a wind-up is drawn on the ground. A basic attack is not (Battlerite draws none: it is read off the champion,
 * its cast bar and its sound), so the floor shows what is worth stepping out of. What the button is while something
 * else holds it is drawn: an EX version (heavier, paid with energy) and what a full mouth spits.
 */
export function drawsWindUp(champion: Pick<Champion, "abilities">, slot: AbilitySlot, ability: Ability): boolean {
  return !(slot === "primary" && ability === champion.abilities.primary);
}

/** The ring geometries an edge is drawn with, by the share of the radius their band takes: all shared, none made in a fight. */
const EDGES: { share: number; geometry: THREE.BufferGeometry }[] = [
  { share: 0.1, geometry: G.ring },
  { share: 0.06, geometry: G.fineRing },
  { share: 0.03, geometry: G.hairline },
];

/** The shared ring whose band, scaled to `radius`, comes nearest to `TELEGRAPH.edge` wide. */
export function edgeRing(radius: number): THREE.BufferGeometry {
  const want = TELEGRAPH.edge / Math.max(radius, 0.01);
  let best = EDGES[0]!;
  for (const e of EDGES) if (Math.abs(e.share - want) < Math.abs(best.share - want)) best = e;
  return best.geometry;
}

/** Draws everything under `root` at `TELEGRAPH.alpha` of its opacity; a mesh already softened is left as it is. */
export function soften(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData.softened) return;
    o.userData.softened = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      m.opacity *= TELEGRAPH.alpha;
      m.transparent = true;
      m.depthWrite = false;
    }
  });
}
