import type { Champion, WallAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const VIOLET = "#7b61ff";

/**
 * A mannequin for the Carom table (ADR 0019, GAME_DESIGN §3): the builder. A short cue that strikes a fan, walls to
 * bank off or to seal a pocket, a leap over the holes, and the whole table tilted. Made to try the table's mechanics,
 * not a hero yet: no art, no voice, no model. His blows deal nothing themselves (only impacts hurt). Four buttons.
 */
export const rail: Champion = {
  id: "rail",
  name: "Rail",
  role: "Builder · Carom table",
  blurb: "A short cue that strikes a fan, walls to bank off or to seal a pocket, and the whole table tilted. A prototype.",
  playable: true,
  ruleset: "carom",
  // Heavier than any champion of the ordinary roster (0.8–1.3): on the table everything shoves twice as hard.
  stats: { hp: 200, moveSpeed: 7.2, radius: 0.75, weight: 1.6 },
  color: VIOLET,
  particles: ["#c9bcff", "#3d2a9e"],
  bot: { style: "melee", keepRange: { min: 2, max: 4 } },
  abilities: {
    primary: {
      kind: "cueStrike",
      id: "rail.fanStrike",
      name: "Fan Strike",
      description: "Hold to charge, let go to strike {3} lines {18°} apart, {3 m} to {5 m} long: what each hits first is shoved {1.5 m} to {5 m}, a ball sent at {9 m/s} to {20 m/s}.",
      icon: "palm",
      cooldown: 0.45,
      charge: { min: 0.1, full: 0.9 },
      reach: { min: 3, max: 5 },
      width: 0.45,
      knockback: { min: 1.5, max: 5, duration: 0.22 },
      ballSpeed: { min: 9, max: 20 },
      lines: 3,
      spreadDeg: 18,
      chargeMoveMultiplier: 0.5,
      color: VIOLET,
      sfx: { fire: "shield_block", hit: "stone_hit" },
    },
    secondary: withEx<WallAbility>(
      {
        kind: "wall",
        id: "rail.railWall",
        name: "Rail Wall",
        description: "Raises a rail across the aim for {4 s}: balls bounce off it, a body thrown into it is slammed, shots bounce off. Seals a pocket.",
        icon: "rail",
        cooldown: 7,
        castTime: 0.15,
        maxRange: 10,
        halfWidth: 3,
        halfDepth: 0.3,
        hp: 80,
        duration: 4,
        maxActive: 2,
        color: VIOLET,
        sfx: { fire: "wall_raise" },
      },
      {
        id: "rail.railWall.ex",
        name: "Spring Rail",
        description: "The rail is springy for its {4 s}: a body bounces off it instead of a slam, a ball comes off faster, and a shot is turned back as his.",
        springy: true,
      },
    ),
    mobility: {
      kind: "leap",
      id: "rail.vault",
      name: "Vault",
      description: "Leaps up to {10 m}, over pockets. Landing pushes everyone within {2.5 m} away by {2 m}. Landing in a pocket is a fall.",
      icon: "vault",
      cooldown: 8,
      maxRange: 10,
      duration: 0.55,
      landing: { radius: 2.5, onHit: { damage: 0, knockback: { distance: 2, duration: 0.15 } }, cratePush: 10 },
      color: VIOLET,
      sfx: { fire: "leap", hit: "ground_slam" },
    },
    ultimate: {
      kind: "tilt",
      id: "rail.tilt",
      name: "Tilt",
      description: "After {0.6 s}, the table tilts the way he aims: for {3 s} everything on the ground slides that way at {4.4 m/s}, him and the balls included.",
      icon: "tilt",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.6,
      castMoveMultiplier: 0.5,
      duration: 3,
      speed: 4.4,
      color: "#c9973f",
      sfx: { cast: "ult_cast", fire: "sudden_death" },
    },
  },
};
