// How wind-ups and areas are drawn on the ground: how strong, how thin, and which wind-ups are drawn at all.
// Presentation only: what the sim does with a wind-up is not touched by any of it.
import type * as THREE from "three";
import { rules, type Ability, type AbilitySlot, type Champion } from "@smash/content";
import type { Team } from "@smash/sim";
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
  /**
   * An ally's telegraph (the viewer's team, not the viewer's own) is drawn at this share of what the viewer's own and
   * the other team's are: nobody steps out of an ally's blow, and in a 3v3 two of the five other champions are allies.
   */
  ally: 0.5,
  /**
   * A double's copy of its champion's wind-up (Jana's doubles throw what she throws) is drawn at this share of hers:
   * the shot is the same, and the champion's own lane, the one that says who is throwing, stays the loudest.
   */
  double: 0.3,
};

/**
 * An area that lies on the ground for a while once it has landed (HazardZone: a burning trail, a puddle): it says
 * "here" at full strength as it lands, then settles to a faint mark, so what is still to come stays the loudest thing on
 * the floor. Its edge is `edge` metres wide; for `intro` seconds it is at `loud`, then over `settle` seconds it goes
 * down to `quiet` (edge and fill each). Nothing on it pulses.
 */
export const LINGER = {
  edge: 0.04,
  intro: 0.4,
  settle: 0.3,
  loud: { edge: 0.9, fill: 0.36 },
  quiet: { edge: 0.3, fill: 0.2 },
};

/** How strongly a lasting area is drawn `time` seconds after it landed (fading in over its first tenth of a second). */
export function lingerLook(time: number): { edge: number; fill: number } {
  const up = Math.min(1, Math.max(0, time) / 0.1);
  const k = Math.min(1, Math.max(0, time - LINGER.intro) / LINGER.settle);
  const ease = k * k * (3 - 2 * k);
  return {
    edge: up * (LINGER.loud.edge + (LINGER.quiet.edge - LINGER.loud.edge) * ease),
    fill: up * (LINGER.loud.fill + (LINGER.quiet.fill - LINGER.loud.fill) * ease),
  };
}

/**
 * How loud a telegraph is for the viewer: 1 for the viewer's own and for the other team's, `TELEGRAPH.ally` for an
 * ally's. `owner`: the champion it is of (a companion's thing is its owner's); `viewer`: the viewer's champion, or null
 * when the viewer has none (then the whole team counts as the viewer's own).
 */
export function telegraphVoice(team: Team, owner: number, viewerTeam: Team, viewer: number | null): number {
  return team === viewerTeam && viewer !== null && owner !== viewer ? TELEGRAPH.ally : 1;
}

/**
 * Whether a projectile in flight has a mark on the floor under it, and which. Its hitbox's circle was under every shot;
 * in a 3v3 that was dozens of circles a second, and Battlerite draws none. Kept as a thin rim under the other team's
 * ability shots only (what is worth stepping aside from); a basic attack, a companion's shot and the viewer's team's
 * own shots have none: the shot itself is read.
 */
export function projectileMark(
  shot: { team: Team; abilityId: string | null },
  shooter: Pick<Champion, "abilities"> | undefined,
  viewerTeam: Team,
): "none" | "rim" {
  if (shot.team === viewerTeam || !shot.abilityId || !shooter) return "none";
  return shot.abilityId === shooter.abilities.primary?.id ? "none" : "rim";
}

/**
 * A wind-up cut short (stunned, shoved, silenced) says so: its telegraph and its cast bar turn this red and fade out
 * over `time` (Battlerite's aim preview: InterruptColorIntense, PostInterruptDuration 0.2 s). A cancel (C) does not.
 */
export const INTERRUPT = { color: 0xff2a1a, css: "#ff2a1a", time: 0.2 };

/**
 * Whether a hold (a charged dash or shot, a roll curled up by holding) is drawn as full: `share` of its full charge
 * reached, `time` its seconds to full. The sim lets a full hold go on the very tick it fills, so no frame ever shows
 * share 1: a hold one tick short of full is drawn as full, or its head would never light.
 */
export function holdFull(share: number, time: number): boolean {
  return share >= 1 - 1 / (rules.tickRate * Math.max(time, 1e-6)) - 1e-6;
}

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
 * Whether a wind-up's telegraph is shown to others than its caster. A shot's line (a skill-shot, a fan, a tongue, a
 * spit) is its caster's aim, shown to the caster alone, as Battlerite's aim preview is: the other side reads the
 * champion, its cast bar and its sound, and dodges the shot; an ally has nothing to step out of, and in a 3v3 two more
 * lines across the floor were noise. What lands on a place (a circle, a cone, a wall, a charge's path) is shown to
 * everyone: that is where not to stand.
 */
export function seenByOthers(ability: Ability): boolean {
  return ability.kind !== "projectile" && ability.kind !== "encore" && ability.kind !== "spit";
}

/**
 * Whether the viewer sees a wind-up's telegraph: what lands on a place always, a shot's line only when it is the
 * viewer's own (seenByOthers). With no viewer's champion (`viewer` null) the viewer's whole team counts as its own.
 */
export function seesWindUp(ability: Ability, team: Team, caster: number, viewerTeam: Team, viewer: number | null): boolean {
  if (seenByOthers(ability)) return true;
  return viewer === null ? team === viewerTeam : caster === viewer;
}

/** The ring geometries an edge is drawn with, by the share of the radius their band takes: all shared, none made in a fight. */
const EDGES: { share: number; geometry: THREE.BufferGeometry }[] = [
  { share: 0.1, geometry: G.ring },
  { share: 0.06, geometry: G.fineRing },
  { share: 0.03, geometry: G.hairline },
];

/** The shared ring whose band, scaled to `radius`, comes nearest to `width` metres wide (`TELEGRAPH.edge` by default). */
export function edgeRing(radius: number, width = TELEGRAPH.edge): THREE.BufferGeometry {
  const want = width / Math.max(radius, 0.01);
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

/**
 * Draws everything under `root` at `voice` of its opacity (telegraphVoice), once: a mesh already hushed is left as it
 * is. A part whose opacity is set every frame is multiplied by the voice there instead.
 */
export function hush(root: THREE.Object3D, voice: number): void {
  if (voice === 1) return;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData.hushed) return;
    o.userData.hushed = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      m.opacity *= voice;
      m.transparent = true;
      m.depthWrite = false;
    }
  });
}
