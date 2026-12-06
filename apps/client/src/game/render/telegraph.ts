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

/**
 * A wind-up cut short (stunned, shoved, silenced) says so: its telegraph and its cast bar turn this red and fade out
 * over `time` (Battlerite's aim preview: InterruptColorIntense, PostInterruptDuration 0.2 s). A cancel (C) does not.
 */
export const INTERRUPT = { color: 0xff2a1a, css: "#ff2a1a", time: 0.2 };

/** The ring and the facing arrow under every champion: team colour, but under the body, not over the fight. */
export const HERO_MARK = { ring: 0.5, arrow: 0.45 };

/**
 * Whether a press is the champion's basic attack: its own LMB, not what the button is while something else holds it
 * (an EX version, heavier and paid with energy, or what a full mouth spits).
 */
export function isBasicAttack(champion: Pick<Champion, "abilities">, slot: AbilitySlot, ability: Ability): boolean {
  return slot === "primary" && ability === champion.abilities.primary;
}

/**
 * Whether a wind-up is drawn on the ground. A basic attack is not (Battlerite draws none: it is read off the champion,
 * its cast bar and its sound), so the floor shows what is worth stepping out of; nor is the flash of its reach when it
 * lands (GameView, abilityFire). `basic`: the training range's switch that draws them all the same, to see a basic
 * attack's reach (GameView.setBasicTelegraphs); no other match turns it on.
 */
export function drawsWindUp(champion: Pick<Champion, "abilities">, slot: AbilitySlot, ability: Ability, basic = false): boolean {
  return basic || !isBasicAttack(champion, slot, ability);
}

/**
 * Whether the other team sees a wind-up's telegraph. A shot's line (a skill-shot, a fan, a tongue, a spit) is its
 * caster's aim, shown to the caster's side only, as Battlerite's aim preview is: the other side reads the champion, its
 * cast bar and its sound, and dodges the shot. What lands on a place (a circle, a cone, a wall, a charge's path) is
 * shown to everyone: that is where not to stand.
 */
export function seenByEnemies(ability: Ability): boolean {
  return ability.kind !== "projectile" && ability.kind !== "encore" && ability.kind !== "spit";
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
