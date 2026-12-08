import type { Champion } from "../types.ts";

const STRAW = "#e6d5b8";

/**
 * Training target. The sim heals it back up (see training config). Its one button is the range's: with "Shoots" on
 * (key 8) it fires it at the player whenever the player stands within its reach, straight at where the player is,
 * with no lead, so a dodge can be learned on it.
 */
export const dummy: Champion = {
  id: "dummy",
  // Not a hero: a plain label, like everything else in the interface that is not a hero's name.
  name: "Dummy",
  role: "Training target",
  blurb: "Stands still, walks from side to side or shoots at you. Heals back up.",
  playable: false,
  stats: { hp: 300, radius: 0.7 },
  color: "#c9b28f",
  particles: [STRAW, "#7a5a3a"],
  bot: { style: "melee", keepRange: { min: 0, max: 0 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "dummy.strawShot",
      name: "Straw Shot",
      description: "After a {0.5 s} wind-up, a slow shot ({12 m}): {8 damage}.",
      icon: "bolt",
      // Slower than any champion's basic shot (Pyra's bolt flies at 30 m/s) and with a long wind-up: a shot to
      // learn to step out of, not a threat.
      cooldown: 1.2,
      castTime: 0.5,
      castMoveMultiplier: 0.5,
      speed: 16,
      range: 12,
      radius: 0.4,
      onHit: { damage: 8 },
      visual: { core: "#fff6dc", glow: "#c9b28f", size: 0.26 },
      cratePush: 2,
      color: "#c9b28f",
      sfx: { cast: "windup_swing", hit: "wood_hit" },
    },
  },
};
