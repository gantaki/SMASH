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
  blurb: "Trades places with her Double, which copies her throws.",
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
      description: "Throws a feather ({9 m}, {10 damage}). Her *Double* repeats the throw for {50%} damage.",
      details: [
        "The *Double* throws at the same cursor from where it stands: with the cursor on an enemy, both feathers fly at them.",
        "Copies from *Hall of Mirrors* repeat the throw for {25%} damage.",
        "Hits by the *Double* and the copies fill her energy.",
      ],
      icon: "quickFeather",
      // A shot every 0.55 s. 10 (was 12): on a dummy it dealt 20.4 a second where the other ranged basic attacks deal
      // 13 to 17 and the melee ones 14 to 19, before the Double throws its half on top.
      cooldown: 0.2,
      castTime: 0.35,
      // A tenth of the run from 10 damage (the wind-up rule, content.test.ts); a fifth while it was 9.
      castMoveMultiplier: 0.1,
      speed: 32,
      range: 9,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.35,
      onHit: { damage: 10 },
      visual: { core: WHITE, glow: INK, size: 0.12, shape: "quill", length: 0.7 },
      cratePush: 2,
      color: WHITE,
      // The feather (a drawing) leading a white-hot streak in a violet ribbon (render/vfx/feint/Feathers.ts); a quill
      // cut over its hit (Spine, assets/vfx/feint_hits_fx).
      vfx: { code: "feint_quick_feather", hit: "feint_quick_hit" },
      sfx: { fire: "feather_flick", hit: "feather_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "feint.pincer",
      name: "Pincer",
      description: "A weighted feather ({12 m}): {16 damage} and *Knockback* {3 m} along its flight. Her *Double* throws one too, shoving along its own flight; a target is shoved only once.",
      details: [
        "The *Double*'s feather deals {50%} damage but shoves at full strength.",
        "The first feather to arrive shoves, the other only hits. A *Double* behind the enemy throws them toward her.",
        "Copies from *Hall of Mirrors* throw it too, for {25%} damage.",
      ],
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
      sfx: { cast: "feather_draw", fire: "feather_pincer", hit: "feather_hit" },
    },
    mobility: {
      kind: "switch",
      id: "feint.switch",
      sfx: { fire: "switch" },
      // Immaterial frames (ADR 0047): she fades out over the wind-up, gone after its first moment (0.2 s).
      // Nothing after the swap: seen fading back in, she would show which of the two is real.
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      name: "Switch",
      description: "Fades out for {0.25 s}, *Immaterial*, then trades places with her *Double*. With none out: blinks {6 m}, leaving an image for {1 s} a hit breaks.",
      details: [
        "The *Double* can be at any distance and behind a wall. It stays out for the time it had left.",
        "While *Hall of Mirrors* stands, the button is back in {1 s} and trades with the copy nearest the cursor.",
        "An enemy under [lure] turns to the *Double*'s new place.",
        "The image left by the blink does not repeat her throws, and *Lure* does not lead to it.",
      ],
      icon: "switch",
      cooldown: 6.5,
      castTime: 0.25,
      castMoveMultiplier: 0.8,
      maxRange: 6,
      image: 1,
      // No shield of its own (wave C of the Space pass): the swap with her Double is the answer to a diver.
      color: WHITE,
      // Panes of mirror light at both ends and a streak between them, for her own team (render/vfx/feint/Tricks.ts);
      // a slit of mirror light over each end (Spine, assets/vfx/feint_skills_fx, played by her module).
      vfx: { code: "feint_switch", fire: "feint_switch_flash" },
    },
    q: withEx<FakeOutAbility>(
      {
        kind: "fakeOut",
        id: "feint.fakeOut",
        name: "Fake Out",
        description: "For {1.2 s}, the next direct hit ends her *Double* instead of her: no damage, and she stands where it stood. With none out, it misses: she blinks {3 m} under [veil] for {2 s}.",
        details: [
          "Enemies are not shown the stance. In it she cannot walk, attack or use her other buttons, R included.",
          "A shot or a strike that shoves breaks the stance and lands in full.",
          "Ground strikes, zones and burns hurt her as usual, and the stance stays up.",
          "With no *Double* but copies from *Hall of Mirrors* out, she takes the place of the copy nearest the cursor.",
          "The blink goes toward the cursor. [veil] hides her even up close, until she uses a button or takes a direct hit.",
        ],
        icon: "fakeOut",
        cooldown: 10,
        // Every counter: a tenth of a second to raise, rooted through it and the stance (rules.counter).
        castTime: 0.1,
        castMoveMultiplier: 0,
        duration: 1.2,
        moveMultiplier: 0,
        step: 3,
        // Hidden as Gochu's steam hides: unseen by enemies however close.
        veil: { duration: 2, moveMultiplier: 1 },
        color: WHITE,
        // Shards round the chest through the stance, the shared pop, Double Bluff's cloud (render/vfx/feint/Tricks.ts).
        vfx: { code: "feint_fake_out" },
        sfx: { fire: "counter_stance", hit: "counter_trigger" },
      },
      {
        id: "feint.fakeOut.ex",
        name: "Double Bluff",
        description: "As *Fake Out*, and the hit also leaves a cloud of feathers within {3 m} where it landed: enemies in it are [blind] for {2 s}, seeing only {4 m}.",
        details: [
          "The cloud goes off once, at the moment of the hit: whoever walks in later is not blinded.",
          "If nothing hits her in that time, there is no cloud, and the energy is spent.",
        ],
        cloud: { radius: 3, status: [{ id: "blind", amount: 4, duration: 2 }] },
      },
    ),
    e: {
      kind: "projectile",
      id: "feint.lure",
      name: "Lure",
      description: "A glinting feather ({9 m}): {10 damage} and [lure] for {1.2 s}: the enemy walks toward her *Double* (toward her with none out) and can do nothing else.",
      details: [
        "If the *Double* breaks or runs out on the way, the enemy turns to her.",
        "Having reached it, the enemy stands there until [lure] ends.",
        "Copies from *Hall of Mirrors* do not lead the enemy: with no *Double* they walk to her.",
        "The *Double* does not repeat this throw.",
      ],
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
      sfx: { cast: "feather_draw", fire: "feather_lure", hit: "feather_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "feint.double",
      name: "Double",
      // Immaterial frames (ADR 0047) through the split's step, its first and last moment aside; the copy has the same.
      immaterial: { phase: "travel", skipStart: 0.02, skipEnd: 0.02 },
      description: "Splits for {0.2 s}, *Immaterial*: she and a copy each step {4 m} aside, sides at random. It stands {4 s}, repeating *Quick Feather* and *Pincer* at {50%} damage. Any hit breaks it.",
      details: [
        "Enemies see it as her: her model, name and health bar. Breaking it gives them no energy.",
        "The steps go left and right of the line to the cursor. A wall on one side shortens both.",
        "It stops enemy shots with its body. A zone or a ground strike breaks it as well.",
        "It does not hold the centre and cannot be healed. Under [root] she cannot split.",
      ],
      icon: "double",
      cooldown: 12,
      energyCost: 25,
      color: WHITE,
      // A pane where the Double steps out; the shared pop for every double of hers (render/vfx/feint/Tricks.ts);
      // over them the pane splitting in two (`fire`) and glass cracking (`end`): Spine, played by her module.
      vfx: { code: "feint_double", fire: "feint_double_summon", end: "feint_double_pop" },
      sfx: { fire: "mirror_split" },
    },
    ultimate: {
      kind: "mirrors",
      id: "feint.hallOfMirrors",
      // Immaterial frames (ADR 0047) for the last 0.2 s of the wind-up: before that it can be interrupted, as an ultimate
      // should be. None after it: they would show which mirror is her.
      immaterial: { phase: "windup", skipStart: 0.3, skipEnd: 0 },
      name: "Hall of Mirrors",
      description: "Splits, *Immaterial*, into {5} on a circle ({5 m}) round a point within {9 m}, for {4 s}: she is nearest the cursor, the rest are copies repeating her shots at {25%} damage.",
      details: [
        "The point is set at the press, her place by the cursor when the wind-up ends. She is *Immaterial* for its last {0.2 s}.",
        "*Switch* is back in {1 s} while the circle stands and takes her to the copy nearest the cursor.",
        "Copies repeat *Quick Feather* and *Pincer*, not *Lure*. Any hit breaks a copy.",
        "A place inside a wall or an obstacle stays empty, so there are fewer copies.",
      ],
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
      sfx: { cast: "ult_cast", fire: "mirror_hall" },
    },
  },
};
