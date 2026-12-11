import { votive } from "../companions.ts";
import type { StatusSpec } from "../statuses.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const WAX = "#f3e3b3";
const FLAME = "#ffb347";
const SOOT = "#5b4a3a";
const HEX = "#9dff00";

/**
 * Her candle, whoever lights it (Hex Candle, Wax Seal): three seconds over the head, then it burns out for 14 damage
 * (more if it was fed), and half of what it deals comes back to her as health. It moves nobody (the owner's call, 6
 * a candle that threw its bearer did not fit her).
 */
const CANDLE = { id: "doom", duration: 3, amount: 14, drain: 0.5 } as const satisfies StatusSpec;
/** What one drop of wax adds to her candle, and how many it takes: Drip feeds it a drop at a time, Wax Seal all at once. */
const FEED = { damage: 4, times: 3 } as const;

/**
 * A candle witch, a hexer. She puts a clock on the enemy: a candle over their head that burns their health into hers, a
 * circle round their feet they must not cross, a jinx on their next button; then she waits for the mistake. Her damage
 * is low and comes late: the candle's burst (fed by her drips, filled by her seal, set off early by her rise or her
 * circle crossed). Only her EX shoves. Weak to whoever is on top of her once her melt is spent: her seal holds
 * her in place and only lights a candle, and a cleanse puts the candle out.
 */
export const wick: Champion = {
  id: "wick",
  name: "Tenebra",
  role: "Candle witch · hexer",
  blurb: "Puts a clock on you: a candle that burns your health into hers, a circle you must not cross, a jinx on your next button. Then she waits.",
  playable: true,
  stats: { hp: 175, radius: 0.7 },
  color: WAX,
  particles: [WAX, SOOT],
  companion: votive,
  bot: { style: "ranged", keepRange: { min: 6, max: 9.5 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "wick.drip",
      name: "Drip",
      description: "A drop of hot wax ({10.5 m}): {10 damage}. On an enemy under her *Hex Candle*, adds {4 damage} to the candle's burst, up to {3} times.",
      icon: "drip",
      // A shot every 0.7 s: 14.3 damage a second; what it is for is the candle it feeds.
      cooldown: 0.4,
      castTime: 0.3,
      // The owner's tuning in the lab: she keeps a fifth of her walk, as a lighter shot does.
      castMoveMultiplier: 0.2,
      speed: 30,
      range: 10.5,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.4,
      onHit: { damage: 10, feedsDoom: FEED },
      visual: { core: "#fff6dc", glow: WAX, size: 0.14 },
      // Hot wax, dripping as it flies (render/vfx/wick/Shots.ts).
      vfx: { code: "wick_drip" },
      cratePush: 1,
      color: WAX,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "wick.hexCandle",
        name: "Hex Candle",
        description: "Lights a candle over the enemy it hits ({13 m}): {8 damage} and [doom] for {3 s}. Then it burns out: {14 damage}, and she heals {50%} of it.",
        icon: "hexCandle",
        // The heavy hit (ADR 0062), held back because the candle heals her (the owner's call): the burst stays 14, the
        // hit is 8 (was 6), the wind-up 0.7 s (was 0.6); it comes back a little sooner (7 s, was 7.5) and flies further.
        cooldown: 7,
        castTime: 0.7,
        castMoveMultiplier: 0.2,
        speed: 40,
        range: 13,
        radius: 0.4,
        // The clock: three seconds to feed it, fill it or set it off early, while its bearer looks for a cleanse.
        onHit: { damage: 8, status: [CANDLE] },
        visual: { core: "#fff6dc", glow: FLAME, size: 0.24, heavy: true },
        // A molten drop with a wick burning on it; the candle it lights and its burst (render/vfx/wick/).
        vfx: { code: "wick_hex" },
        cratePush: 2,
        // Shot at her Votives, it is stamped on everyone their circle holds.
        throughCompanion: { kind: "stamp" },
        color: FLAME,
        sfx: { cast: "windup_fire", fire: "fire_bolt", hit: "fire_hit" },
      },
      {
        id: "wick.hexCandle.ex",
        name: "Short Wick",
        description: "As *Hex Candle*, but faster, with *Knockback* {3 m} along its flight; [doom] lasts {1.5 s}.",
        // The owner's call: the EX shoves too, and flies a sixth faster, so a short wick can be put on a runner.
        speed: 46,
        onHit: { damage: 8, status: [{ ...CANDLE, duration: 1.5 }], knockback: { distance: 3, duration: 0.22 } },
        // What shoves a champion sends a crate as far (the shove rule).
        cratePush: 9,
      },
    ),
    mobility: {
      kind: "melt",
      id: "wick.melt",
      name: "Melt",
      description: "Sinks into wax for {1.2 s}: [invulnerable], runs under the floor; slows and roots come off. Rising: {10 damage} and [root] {1 s} within {2.5 m}; her *Hex Candle* on them bursts.",
      icon: "melt",
      // Battlerite's Burrow (Thorn's), the owner's call: a run of 10.3 m under the floor, where nothing reaches her
      // (the owner's tuning in the lab: ×1.3, a root of 1 s and 10 damage on the rise).
      // Invulnerable rather than immaterial: ADR 0047 holds immaterial frames to a moment (0.5 s at most), and this is
      // the whole time under the floor.
      cooldown: 9,
      duration: 1.2,
      moveMultiplier: 1.3,
      radius: 2.5,
      // The wax sets on whoever stands over the puddle, and her candle on them goes off.
      onRise: { damage: 10, status: [{ id: "root", duration: 1 }], snuffsDoom: true },
      companionRise: 10,
      frees: true,
      recastAfter: 0.25,
      color: WAX,
      sfx: { fire: "blink" },
    },
    q: {
      // A seal of wax set hard over her front (a `block`, as Grakk's Shield Wall, paid in her own coin): it was a
      // counter that rooted her for one hit. Now every hit from in front is the enemy's mistake: a shot or a blow, it
      // stops in the wax and lights her candle on whoever dealt it, or fills the one already burning. She can walk
      // behind it, slowly; it is taken from the side, from below, or waited out.
      kind: "block",
      id: "wick.waxSeal",
      name: "Wax Seal",
      description: "Sets a seal of wax to the cursor for {1 s}: hits from in front stop in it. Whoever strikes it, shot or blow, gets her *Hex Candle*; one already burning is fed {3} times.",
      icon: "waxSeal",
      cooldown: 10,
      castTime: 0.1,
      castMoveMultiplier: 0.3,
      duration: 1,
      moveMultiplier: 0.3,
      halfAngleDeg: 60,
      turnRateDeg: 150,
      punish: { damage: 0, status: [CANDLE], fillsDoom: FEED },
      punishShots: true,
      color: WAX,
      sfx: { fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "projectile",
      id: "wick.jinx",
      name: "Jinx",
      description: "A hex ({9 m}): {10 damage} and [jinx] for {1.5 s}: the next ability they start other than the basic attack fails, its cooldown is {3 s}, and they get [silence] {2 s}.",
      icon: "jinx",
      cooldown: 9,
      castTime: 0.3,
      castMoveMultiplier: 0.2,
      speed: 34,
      range: 9,
      radius: 0.35,
      // The enemy's own mistake is what silences (the control budget's rule 4): a jinx nobody presses into does nothing.
      // The owner's call: 1.5 s, 2 s of silence, and it does not set off her candle.
      onHit: { damage: 10, status: [{ id: "jinx", duration: 1.5, fizzle: { cooldown: 3, silence: 2 } }] },
      visual: { core: "#f4ffd0", glow: HEX, size: 0.2 },
      cratePush: 1,
      color: HEX,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "hook_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "wick.votives",
      name: "Votives",
      description: "Her *Votives* fly {10 m} and draw a {3 m} circle, closed in {0.6 s}, for {3 s}. First enemy across: [stun] {1 s}; her *Hex Candle* on them bursts. *Hex Candle* at them hits all inside.",
      icon: "votives",
      cooldown: 12,
      energyCost: 25,
      color: WAX,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "effigy",
      id: "wick.effigy",
      name: "Effigy",
      description: "An effigy in front of her for {4 s}, of the nearest seen enemy within {6 m} of it. What her side does to it, they take: {75%} of damage, statuses, shoves. Enemies break it.",
      icon: "effigy",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.5,
      castMoveMultiplier: 0,
      // The owner's call: the wax holds only who stands near it. Further than this they are free, and back in they
      // are taken again; the nearest enemy in reach is the one it stands for.
      link: 6,
      distance: 2.5,
      duration: 4,
      hp: 50,
      radius: 0.7,
      share: 0.75,
      // Wax, but it stands like a wall: a body thrown into it is slammed (the owner's call).
      cover: { body: "hard" },
      color: WAX,
      sfx: { cast: "ult_cast", fire: "counter_trigger" },
    },
  },
};
