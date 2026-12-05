import { double } from "../companions.ts";
import type { Champion, FakeOutAbility } from "../types.ts";
import { withEx } from "./ex.ts";

// Placeholder colours (the palette wheel is nearly full; not approved): a magpie's white, its blue-black and the
// sheen on it, and the pink of the lure.
const WHITE = "#e9eef5";
const INK = "#27304a";
const SHEEN = "#9db4e6";
const GLINT = "#f76cff";

/**
 * A harlequin in a cape of magpie feathers, a trickster. There are two of her, and you only learn which is real when one of them hits you. The kit is
 * played on her Double: to the enemy it is her (her model, her name, her health bar), it throws what she throws, and she
 * trades places with it at will. Built on the fog of war (ADR 0006) and on "every fighter is two". Weak to whoever
 * hits both, to ground strikes (they pop a double and pass a Fake Out), and in the eight seconds her Double is away.
 * A first draft: no playtest and no bot batch yet.
 */
export const feint: Champion = {
  id: "feint",
  name: "Feint",
  role: "Magpie harlequin · skirmisher",
  blurb: "There are two of her, and you learn which is real when one hits you. Her Double throws what she throws, and she trades places with it at will.",
  playable: true,
  stats: { hp: 190, radius: 0.7 },
  color: WHITE,
  particles: [WHITE, INK],
  companion: double,
  bot: { style: "ranged", keepRange: { min: 5, max: 8 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "feint.quickFeather",
      name: "Quick Feather",
      description: "A fast feather ({mid range}): {9 damage} and a fading {25%} [slow]. Your *Double* throws the same one from where it stands, for {50%} of the damage.",
      icon: "quickFeather",
      // A shot every 0.55 s: 16.4 damage a second alone, 24.5 with the Double's copy landing too.
      cooldown: 0.25,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      speed: 32,
      range: 9,
      radius: 0.25,
      onHit: { damage: 9, status: [{ id: "slow", amount: 0.25, duration: 0.5, fading: true }] },
      visual: { core: WHITE, glow: INK, size: 0.12, shape: "quill", length: 0.7 },
      cratePush: 1,
      color: WHITE,
      // The feather (a drawing) leading a white-hot streak in a violet ribbon (render/vfx/feint/QuickFeather.ts).
      vfx: { code: "feint_quick_feather" },
      sfx: { cast: "windup_swing", fire: "wisp_shot", hit: "blade_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "feint.pincer",
      name: "Pincer",
      description: "A weighted feather ({long range}): {12 damage} and *Knockback* along its flight. Your *Double* throws one too and shoves along its own flight; one shove a target.",
      icon: "pincer",
      cooldown: 7,
      castTime: 0.55,
      castMoveMultiplier: 0.35,
      speed: 34,
      range: 10,
      radius: 0.4,
      // The shove goes the way the feather flies: a Double behind the enemy throws them toward her.
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.2 } },
      visual: { core: WHITE, glow: INK, size: 0.2, heavy: true, shape: "quill", length: 1.1 },
      cratePush: 9,
      // (Not the ink itself: a telegraph and an icon in it would not show on the floor or the dark slots.)
      color: SHEEN,
      // The same feather, heavier; a shock ring and a skid of light where it shoves (render/vfx/feint/Feathers.ts).
      vfx: { code: "feint_pincer" },
      sfx: { cast: "windup_fire", fire: "hook_throw", hit: "heavy_hit" },
    },
    mobility: {
      kind: "switch",
      id: "feint.switch",
      name: "Switch",
      description: "After {0.15 s}, you and your *Double* trade places, with a [shield] of {20} for {2 s}. Without one: a blink {a short way} leaving an image for {1 s} that pops when hit.",
      icon: "switch",
      cooldown: 6.5,
      castTime: 0.15,
      castMoveMultiplier: 0.8,
      maxRange: 5,
      image: 1,
      // Whoever dives the one that turns out to be her meets a shield (December 2026: the divers came back).
      self: [{ id: "shield", amount: 20, duration: 2 }],
      color: WHITE,
      // Panes of mirror light at both ends and a streak between them, for her own team (render/vfx/feint/Tricks.ts).
      vfx: { code: "feint_switch" },
      sfx: { fire: "blink" },
    },
    q: withEx<FakeOutAbility>(
      {
        kind: "fakeOut",
        id: "feint.fakeOut",
        name: "Fake Out",
        description: "For {0.8 s} the next direct hit pops you: no damage. You were the *Double*, and stand where it stood. With none out: [veil] for {1.5 s} and a step {a short way}.",
        icon: "fakeOut",
        cooldown: 10,
        duration: 0.8,
        moveMultiplier: 0.8,
        step: 3,
        // Hidden as Gochu's steam hides: unseen unless an enemy eye is within 2.5 m.
        veil: { duration: 1.5, revealRange: 2.5, moveMultiplier: 1 },
        color: WHITE,
        // Shards round the chest through the stance, the shared pop, Double Bluff's cloud (render/vfx/feint/Tricks.ts).
        vfx: { code: "feint_fake_out" },
        sfx: { fire: "counter_stance", hit: "blink" },
      },
      {
        id: "feint.fakeOut.ex",
        name: "Double Bluff",
        description: "The same bluff, and the one that pops leaves a cloud of feathers {around} it: enemies in it are [blind] for {2 s}, seeing only {a short way}.",
        cloud: { radius: 3, status: [{ id: "blind", amount: 4, duration: 2 }] },
      },
    ),
    e: {
      kind: "projectile",
      id: "feint.lure",
      name: "Lure",
      description: "A glinting feather ({mid range}): {10 damage} and [lure] for {1.1 s}: the enemy walks toward your *Double* (toward you with none out) and can do nothing else.",
      icon: "lure",
      cooldown: 10,
      castTime: 0.35,
      castMoveMultiplier: 0.4,
      speed: 34,
      range: 9,
      radius: 0.35,
      // Short hard control from a quick shot (the control budget's rule 1), at the top of it, as Eyespots' fear.
      onHit: { damage: 10, status: [{ id: "lure", duration: 1.1 }] },
      visual: { core: "#ffe3ff", glow: GLINT, size: 0.2 },
      cratePush: 1,
      color: GLINT,
      // The feather in magenta, twinkling; hearts of the charm and a glint leading the enemy (render/vfx/feint/Lure.ts).
      vfx: { code: "feint_lure" },
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "feint.double",
      name: "Double",
      description: "Companion. A copy of you runs to a point at {mid range} and stands for {6 s}. It repeats your *Quick Feather* and *Pincer* at {50%} damage. Any hit pops it.",
      icon: "double",
      cooldown: 12,
      energyCost: 25,
      color: WHITE,
      // A pane where the Double steps out; the shared pop for every double of hers (render/vfx/feint/Tricks.ts).
      vfx: { code: "feint_double" },
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "mirrors",
      id: "feint.hallOfMirrors",
      name: "Hall of Mirrors",
      description: "Ultimate. {5} of you on {a wide circle} round a point for {4 s}: you stand nearest your cursor, the rest are copies that repeat your shots at {25%} damage.",
      icon: "mirrors",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.5,
      castMoveMultiplier: 0.5,
      maxRange: 9,
      radius: 5,
      count: 5,
      duration: 4,
      damage: 0.25,
      // While the hall stands she goes from mirror to mirror.
      switchCooldown: 1,
      color: WHITE,
      // The circle drawn, the floor's pentagon and diamonds, panes at the places (render/vfx/feint/Hall.ts).
      vfx: { code: "feint_hall" },
      sfx: { cast: "ult_cast", fire: "blink" },
    },
  },
};
