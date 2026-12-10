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
 * hits both, to ground strikes (they pop a double and pass a Fake Out), and in the seven seconds her Double is away.
 * A first draft: no playtest and no bot batch yet.
 */
export const feint: Champion = {
  id: "feint",
  name: "Jana",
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
      description: "A fast feather ({9 m}): {12 damage}. Her *Double* throws the same one from where it stands, for {50%} of the damage.",
      icon: "quickFeather",
      // A shot every 0.55 s: about 22 damage a second alone, 33 with the Double's copy landing too.
      cooldown: 0.2,
      castTime: 0.35,
      // A tenth of the run from 10 damage (the wind-up rule, content.test.ts); a fifth while it was 9.
      castMoveMultiplier: 0.1,
      speed: 32,
      range: 9,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.35,
      onHit: { damage: 12 },
      visual: { core: WHITE, glow: INK, size: 0.12, shape: "quill", length: 0.7 },
      cratePush: 2,
      color: WHITE,
      // The feather (a drawing) leading a white-hot streak in a violet ribbon (render/vfx/feint/Feathers.ts); a quill
      // cut over its hit (Spine, assets/vfx/feint_hits_fx).
      vfx: { code: "feint_quick_feather", hit: "feint_quick_hit" },
      sfx: { cast: "windup_swing", fire: "wisp_shot", hit: "blade_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "feint.pincer",
      name: "Pincer",
      description: "A weighted feather ({12 m}): {16 damage} and *Knockback* {3 m} along its flight. Her *Double* throws one too, shoving along its own flight; a target is shoved only once.",
      icon: "pincer",
      // The heavy hit (ADR 0062), a shove row of its budget, a little under the row's damage: her Double throws one too
      // (16 each, 32 from both). 16 (was 14), wind-up 0.65 s (was 0.55), 12 m (was 10), 6.5 s (was 7).
      cooldown: 6.5,
      castTime: 0.65,
      castMoveMultiplier: 0.3,
      speed: 38,
      range: 12,
      radius: 0.4,
      // The shove goes the way the feather flies: a Double behind the enemy throws them toward her.
      onHit: { damage: 16, knockback: { distance: 3, duration: 0.2 } },
      visual: { core: WHITE, glow: INK, size: 0.2, heavy: true, shape: "quill", length: 1.1 },
      cratePush: 9,
      // (Not the ink itself: a telegraph and an icon in it would not show on the floor or the dark slots.)
      color: SHEEN,
      // The same feather, heavier; a shock ring and a skid of light where it shoves (render/vfx/feint/Feathers.ts);
      // crossed cuts over its hit and a crescent on the floor as it leaves the hand (Spine, assets/vfx/feint_hits_fx).
      vfx: { code: "feint_pincer", fire: "feint_pincer_fire", hit: "feint_pincer_hit" },
      sfx: { cast: "windup_fire", fire: "hook_throw", hit: "heavy_hit" },
    },
    mobility: {
      kind: "switch",
      id: "feint.switch",
      // Immaterial frames (ADR 0047): she fades out over the wind-up, gone after its first moment.
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      name: "Switch",
      description: "Fades out for {0.15 s}, *Immaterial*, then trades places with her *Double* and gets a [shield] of {20} for {2 s}. With none out: blinks {6 m}, leaving an image for {1 s} a hit breaks.",
      icon: "switch",
      cooldown: 6.5,
      castTime: 0.15,
      castMoveMultiplier: 0.8,
      maxRange: 6,
      image: 1,
      // Whoever dives the one that turns out to be her meets a shield (a support's answer to a diver).
      self: [{ id: "shield", amount: 20, duration: 2 }],
      color: WHITE,
      // Panes of mirror light at both ends and a streak between them, for her own team (render/vfx/feint/Tricks.ts);
      // a slit of mirror light over each end (Spine, assets/vfx/feint_skills_fx, played by her module).
      vfx: { code: "feint_switch", fire: "feint_switch_flash" },
      sfx: { fire: "blink" },
    },
    q: withEx<FakeOutAbility>(
      {
        kind: "fakeOut",
        id: "feint.fakeOut",
        name: "Fake Out",
        description: "For {1.2 s}, the next direct hit ends her *Double* instead of her: no damage, and she stands where it stood. With none out, it misses: she blinks {3 m} under [veil] for {2 s}.",
        icon: "fakeOut",
        cooldown: 10,
        // Every counter: a tenth of a second to raise, rooted through it and the stance (rules.counter).
        castTime: 0.1,
        castMoveMultiplier: 0,
        duration: 1.2,
        moveMultiplier: 0,
        step: 3,
        // Hidden as Gochu's steam hides: unseen unless an enemy eye is within 2 m.
        veil: { duration: 2, revealRange: 2, moveMultiplier: 1 },
        color: WHITE,
        // Shards round the chest through the stance, the shared pop, Double Bluff's cloud (render/vfx/feint/Tricks.ts).
        vfx: { code: "feint_fake_out" },
        sfx: { fire: "counter_stance", hit: "counter_trigger" },
      },
      {
        id: "feint.fakeOut.ex",
        name: "Double Bluff",
        description: "As *Fake Out*, and the hit also leaves a cloud of feathers within {3 m} where it landed: enemies in it are [blind] for {2 s}, seeing only {4 m}.",
        cloud: { radius: 3, status: [{ id: "blind", amount: 4, duration: 2 }] },
      },
    ),
    e: {
      kind: "projectile",
      id: "feint.lure",
      name: "Lure",
      description: "A glinting feather ({9 m}): {10 damage} and [lure] for {1.2 s}: the enemy walks toward her *Double* (toward her with none out) and can do nothing else.",
      icon: "lure",
      cooldown: 10,
      castTime: 0.35,
      castMoveMultiplier: 0.1,
      speed: 34,
      range: 9,
      radius: 0.35,
      // Short hard control from a quick shot (the control budget's rule 1), at the top of it, as Eyespots' fear.
      onHit: { damage: 10, status: [{ id: "lure", duration: 1.2 }] },
      visual: { core: "#ffe3ff", glow: GLINT, size: 0.2 },
      cratePush: 1,
      color: GLINT,
      // The feather in magenta, twinkling; hearts of the charm and a glint leading the enemy (render/vfx/feint/Lure.ts);
      // a hook drawn back toward her over its hit (Spine, assets/vfx/feint_skills_fx).
      vfx: { code: "feint_lure", hit: "feint_lure_hit" },
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "feint.double",
      name: "Double",
      // Immaterial frames (ADR 0047) through the split's step, its first and last moment aside; the copy has the same.
      immaterial: { phase: "travel", skipStart: 0.02, skipEnd: 0.02 },
      description: "Splits for {0.2 s}, *Immaterial*: she and a copy each step {4 m} aside, sides at random. It stands {4 s}, repeating *Quick Feather* and *Pincer* at {50%} damage. Any hit breaks it.",
      icon: "double",
      cooldown: 12,
      energyCost: 25,
      color: WHITE,
      // A pane where the Double steps out; the shared pop for every double of hers (render/vfx/feint/Tricks.ts);
      // over them the pane splitting in two (`fire`) and glass cracking (`end`): Spine, played by her module.
      vfx: { code: "feint_double", fire: "feint_double_summon", end: "feint_double_pop" },
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "mirrors",
      id: "feint.hallOfMirrors",
      name: "Hall of Mirrors",
      description: "Splits into {5} on a circle {5 m} in radius round a point within {9 m}, for {4 s}: she is the one nearest the cursor, the rest are copies repeating her shots at {25%} damage.",
      icon: "mirrors",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.5,
      castMoveMultiplier: 0,
      maxRange: 9,
      radius: 5,
      count: 5,
      duration: 4,
      damage: 0.25,
      // While the hall stands she goes from mirror to mirror.
      switchCooldown: 1,
      color: WHITE,
      // The circle drawn, the floor's pentagon and diamonds, panes at the places (render/vfx/feint/Hall.ts);
      // over them a ring landing on the circle (`fire`) and Switch's slit at every figure (`hit`): Spine, by her module.
      vfx: { code: "feint_hall", fire: "feint_hall_enter", hit: "feint_switch_flash" },
      sfx: { cast: "ult_cast", fire: "blink" },
    },
  },
};
