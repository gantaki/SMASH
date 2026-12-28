import { anchor } from "../companions.ts";
import type { Champion, CompanionInteraction, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

// His palette: docs/ART_STYLE.md §3.
const ICE = "#8fb3c9";
const TUSK = "#f1ead6";
const IRON = "#4d5d6b";

/**
 * The Harpoon into his own Anchor (CompanionInteraction `fling`): held 0.3 s on the line, then swung round him at
 * 30 m/s, as far round as the cursor's direction, half a circle at most; Keelhaul's goes the
 * full circle. It strikes every enemy on its way (the first only, and gone after, until the owner played it). The
 * swing's radius may bend 2.5 m in toward him, 0.6 m out. A crate is sent on faster than it swings.
 */
const FLING = {
  kind: "fling",
  latch: 0.3,
  latchMoveMultiplier: 0.4,
  sweep: 180,
  range: 9,
  speed: 30,
  bendIn: 2.5,
  bendOut: 0.6,
  onHit: { damage: 24, knockback: { distance: 4, duration: 0.25 } },
  cratePush: 34,
  stopDistance: 1.3,
} as const satisfies CompanionInteraction;

/**
 * A walrus harpooner. Lands the harpoon and you are his; misses, and he is a fat man with a gaff. Three rules, and
 * almost all of the kit is kinds that existed: the Harpoon drags the enemy to him; the Harpoon into his own Anchor
 * hooks it, and he swings it round him; and an enemy dragged into the Anchor is slammed into it. The EX throws the catch over him
 * instead, into whatever is behind him, and the ultimate carries it overhead and throws it where he likes. Weak to
 * whoever stays out of the Harpoon's line (cover, a sidestep in its two thirds of a second of wind-up) and keeps him at range for
 * its seven seconds of cooldown: his slide only nudges and his guard stops no shove.
 */
export const haul: Champion = {
  id: "haul",
  name: "Rosmar",
  role: "Walrus harpooner · melee",
  blurb: "Harpoons enemies, then pulls them close, throws them or spins them overhead.",
  playable: true,
  stats: { hp: 220, radius: 0.7 },
  color: ICE,
  particles: [TUSK, IRON],
  companion: anchor,
  bot: { style: "melee", keepRange: { min: 1.6, max: 2.6 } },
  abilities: {
    primary: {
      kind: "cone",
      id: "haul.gaff",
      name: "Gaff",
      description: "Thrusts ahead ({4 m}, {13 damage}). Every {4}th consecutive thrust pulls the foe in for {16 damage} and a fading {50%} [slow] for {1 s}.",
      details: [
        "Misses count too. After {2.5 s} without a new thrust the count starts over.",
        "The hooking thrust pulls everyone it hits. It slams nobody into the *Anchor*: only the *Harpoon* does.",
      ],
      icon: "gaff",
      cooldown: 0.4,
      castTime: 0.35,
      castMoveMultiplier: 0.7,
      range: 4,
      halfAngleDeg: 22,
      onHit: { damage: 13 },
      // A gaff is a hook on a pole (Battlerite's Thorn: every third blow pulls). Without the Harpoon he had nothing
      // that keeps a foe in his reach; this is it, earned by staying there for three thrusts (every 4th, and a window of
      // 2.5 s). The harpoon in his fist glows while the next is it.
      combo: {
        every: 4,
        window: 2.5,
        onHit: { damage: 16, status: [{ id: "slow", amount: 0.5, duration: 1, fading: true }], pull: { stopDistance: 1.5, duration: 0.2 } },
      },
      // A soft straight smear along every thrust, no cone; the hook adds a jet of seawater, a bright hit and a wet drag
      // (vfx/haul/Gaff.ts).
      vfx: { code: "haul_gaff" },
      color: ICE,
      sfx: { fire: "gaff_sweep", hit: "gaff_thud" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "haul.harpoon",
        name: "Harpoon",
        description: "A harpoon ({12 m}): {16 damage}, a fading {60%} [slow], and pulls the enemy to him. Into his *Anchor*: {0.3 s} later he swings it to the cursor: {24 damage}, *Knockback* {4 m} to all hit.",
        details: [
          "An enemy it drags into the *Anchor* takes a *Wall slam*. Standing right at the *Anchor*, he throws over it, and the catch hits it.",
          "The *Anchor* swings the short way round, half a circle at most. With the cursor nearer, the circle shrinks by up to {2.5 m}.",
          "Until the swing ends he can use nothing else. A [stun], [silence] or push makes him let go.",
          "The swing passes through enemies, the orb and crates; a wall ends it. The *Anchor* lies there for what is left of its {6 s}.",
          "On the line the *Anchor* takes no damage. The harpoon pulls the orb and crates to him too.",
        ],
        icon: "harpoon",
        // A pull on ADR 0062's budget: 16 damage, a 0.65 s wind-up, 12 m, 7 s. Slower than the floor on purpose
        // (the owner's pick): 0.4 s to its full length, a heavy iron thing a sidestep beats.
        cooldown: 7,
        castTime: 0.65,
        castMoveMultiplier: 0.3,
        speed: 30,
        range: 12,
        radius: 0.45,
        // Rule 1 and rule 3: dragged to him, and slammed into his Anchor if the drag runs into it.
        // The slow outlasts the 0.3 s drag by about a second: the catch is still in the Gaff's reach when it lands.
        onHit: { damage: 16, status: [{ id: "slow", duration: 1.3, amount: 0.6, fading: true }], pull: { stopDistance: 1.5, duration: 0.3, slamsIntoCompanion: true } },
        hook: true,
        // Rule 2: into his own Anchor, it hooks it, and 0.3 s on he
        // swings it round himself on the line toward the cursor, half a circle at most (the owner's pick of four ways
        // tried on the range), 24 damage and a strong shove to every enemy on the arc; then it lies where it stopped
        // for what its cover time has left (gone if that ran out on the line). The arc's
        // radius bends a little toward the cursor's distance, freely inward, hardly outward: a correction of the aim.
        // Standing at the Anchor already, there is nothing to hook: it flies on over it, and the catch is dragged into
        // the Anchor in front of him (rule 3's plain set-up).
        throughCompanion: FLING,
        // The harpoon in his fist, cut from his model (extract_prop.py), flying point first: 1.83 m as built, drawn ×1.22
        // and at the size it swells to in his fist over the wind-up (×1.3, haul_clips.py), so it does not shrink as it goes.
        visual: { core: TUSK, glow: ICE, size: 2.85, shape: "prop", prop: "haul_harpoon", spin: false },
        // A chain of iron links from his fist to the harpoon in flight, to whoever it drags and to his Anchor while he
        // holds and swings it (vfx/haul/HarpoonChain.ts, heavy links of his Anchor's iron).
        vfx: { code: "haul_harpoon" },
        color: ICE,
        sfx: { cast: "rope_draw", fire: "rope_cast", hit: "rope_taut" },
      },
      {
        id: "haul.harpoon.ex",
        name: "Keelhaul",
        description: "As *Harpoon*, but throws the foe {4 m} behind him and does not slow them. Into anything hard, it is a *Wall slam*. His *Anchor* swings a full circle.",
        details: [
          "The side the cursor is on decides which way round the *Anchor* goes.",
          "His *Anchor* lying behind him is as hard as a wall for the catch.",
          "The orb and crates go past his side and stop {4 m} behind him.",
        ],
        // Thrown over him, as Gochu's Pinch Toss lands: no pull, the throw is the whole of it.
        onHit: { damage: 16, knockback: { distance: 0, duration: 0.4, over: 4 } },
        // Into his Anchor: the whole way round him, the cursor's side choosing the way.
        throughCompanion: { ...FLING, sweep: 360 },
      },
    ),
    mobility: {
      kind: "scurry",
      id: "haul.bellySlide",
      sfx: { fire: "belly_slide" },
      name: "Belly Slide",
      description: "Slides on his belly while the key is held, {3 m} to {8 m}; aimed at his *Anchor* up to {12 m} away, all the way to it. Enemies on the way get a {weak} *Knockback* {2 m} aside.",
      details: [
        "The direction is set at the press: the cursor does not steer the slide.",
        "For the *Anchor* the cursor has to be within {2 m} of it. He slides to it even with the key let go.",
        "He stops against the *Anchor*: the next *Harpoon* flies over it and slams the catch into it.",
        "The orb and crates are pushed aside. Anything else solid stops him.",
      ],
      icon: "bellyslide",
      // A slide with no blow is cheaper than a leap that lands one (Grakk's, 8 s): 7 s.
      cooldown: 7,
      recovery: 0.3,
      // Held: he slides while the key is down, at least
      // 3 m and at most 8 m, at about twice his run (8 m in 0.6 s), so that letting go is a choice and not a twitch.
      minRange: 3,
      maxRange: 8,
      duration: 0.6,
      held: true,
      // Hauls himself along the chain to his Anchor lying within 12 m, the cursor on it (2 m): he ends against it, so
      // a Harpoon then flies on over it and drags its catch into it (rule 3), or the Anchor thrown away is his way out.
      toCompanion: { reach: 12, snap: 2 },
      // Nothing on the way stops him: it is thrown aside (the owner's pick). No damage, and a light
      // shove (under rules.impact.minShove): it clears his path, it slams nobody.
      shoves: { onHit: { damage: 0, knockback: { distance: 2, duration: 0.2 } }, cratePush: 10 },
      // A faint wet streak left by his belly, drying away, and spray off his sides (vfx/haul/BellySlide.ts).
      vfx: { code: "haul_belly_slide" },
      color: ICE,
    },
    q: {
      kind: "buff",
      id: "haul.blubber",
      sfx: { fire: "blubber" },
      name: "Blubber",
      description: "[guard] for {2 s}: every hit deals {50%} less damage to him. [regen] {4} a second for {3 s}. It stops no shove, no pull and no control.",
      details: [
        "[guard] cuts everything: burns, zones and the damage of a *Wall slam* too.",
        "Under a [stun], [silence] or [fear] he cannot press it.",
      ],
      icon: "blubber",
      cooldown: 10,
      radius: 0,
      // The regen: a fat man lives off his fat (Battlerite's Rook eats to heal).
      status: [{ id: "guard", duration: 2, amount: 0.5 }, { id: "regen", duration: 3, amount: 4 }],
      color: TUSK,
      // He shakes the sea off himself; drips run off him while the guard holds (vfx/haul/Blubber.ts).
      vfx: { code: "haul_blubber" },
    },
    e: {
      kind: "projectile",
      id: "haul.tangle",
      name: "Tangle",
      description: "Throws a coil of line ({9 m}): {10 damage}, [ground] for {2.5 s} (no blink, leap, dash or roll) and a fading {70%} [slow].",
      details: [
        "The [slow] is gone after {1.5 s}; the [ground] lasts longer.",
        "It does not interrupt: a blink or a leap already started goes on.",
        "It flies past his own *Anchor*.",
      ],
      icon: "tangle",
      cooldown: 9,
      castTime: 0.35,
      castMoveMultiplier: 0.2,
      speed: 28,
      range: 9,
      radius: 0.35,
      onHit: { damage: 10, status: [{ id: "ground", duration: 2.5 }, { id: "slow", duration: 1.5, amount: 0.7, fading: true }] },
      visual: { core: TUSK, glow: IRON, size: 0.2 },
      cratePush: 1,
      // A bola: two iron weights on a hemp line; coiled round the legs, the weights down beside the body while it is
      // grounded (vfx/haul/Bola.ts). It draws the head in flight: `visual` stays for the view's own needs.
      vfx: { code: "haul_tangle" },
      color: IRON,
      sfx: { cast: "rope_draw", fire: "coil_throw", hit: "coil_bind" },
    },
    companion: {
      kind: "companionCommand",
      id: "haul.anchor",
      name: "Anchor",
      description: "Spins his anchor for {0.3 s} and throws it along the ground ({9 m}): the first enemy hit takes {14 damage}, [stun] {0.8 s}, *Knockback* {3 m}. Then it is cover for {6 s}.",
      details: [
        "It flies {3 m} at least and lies where it stopped: at the first enemy or wall. Crates are thrown out of its way.",
        "It has {60 health}. It blocks everyone's way and the enemy's shots; shots of his side pass.",
        "Anyone thrown into it takes a *Wall slam*, Rosmar too. An enemy's throw costs it {20 health}, his own nothing.",
        "It works during another button's wind-up. Thrown late in that of the *Harpoon*, it lands in time for the catch to hit it.",
      ],
      icon: "anchor",
      cooldown: 12,
      energyCost: 25,
      color: ICE,
      sfx: { fire: "anchor_chain" },
    },
    ultimate: {
      kind: "heave",
      id: "haul.heaveHo",
      name: "Heave-Ho",
      description: "Grabs an enemy in front ({3.5 m}), spins it overhead for {0.9 s}, *Unstoppable*, then throws it where he aims: *Knockback* {8 m}, {24 damage}, *Wall slam* on anything hard.",
      details: [
        "The grab comes after {0.4 s} and takes the nearest enemy champion ahead. A miss still costs all the energy.",
        "It cannot take an enemy in the air or an *Unstoppable* one.",
        "He walks slowly through the spin. The throw goes where the cursor is when the spin ends.",
        "His *Anchor* is as hard as a wall for the throw.",
        "Both can be hurt during the spin. If he dies, the catch is let go.",
      ],
      icon: "heave",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.4,
      castMoveMultiplier: 0,
      range: 3.5,
      halfAngleDeg: 40,
      hold: 0.9,
      moveMultiplier: 0.4,
      onHit: { damage: 24, knockback: { distance: 8, duration: 0.35 } },
      cratePush: 9,
      // A whirlpool opening under him while he spins the catch; foam when he throws, water where it slams
      // (vfx/haul/Whirlpool.ts).
      vfx: { code: "haul_heave" },
      color: TUSK,
      sfx: { cast: "ult_cast", fire: "scoop", hit: "heave_toss" },
    },
  },
};
