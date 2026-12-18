import { crane } from "../companions.ts";
import type { Champion, GravityWellAbility } from "../types.ts";
import { withEx } from "./ex.ts";

// Her palette: docs/ART_STYLE.md §3.
const PAPER = "#ffb6a3";
const SHEET = "#fff4ec";
const CREASE = "#c9655a";

/**
 * An origami sorceress who controls space: the shortest way is the one she folds. The kit is played on her fold, a
 * pair of gates the Crane opens (one under it, one where she stood): two-way, for everyone and everything on the
 * ground and for every shot. Her dart comes out behind the enemy, the wall they were thrown at is suddenly close, and
 * she is beside the Crane in one Slip. Weak to whoever kills the Crane (30 health), follows her through the gates, or stands on her at arm's length: she has 185 health and a short defensive shove on Pleat.
 * A first draft: no playtest and no bot batch yet.
 */
export const fold: Champion = {
  id: "fold",
  name: "Senba",
  role: "Origami sorceress · control of space",
  blurb: "Folds the arena: her Crane opens a pair of gates that shots, bodies and she herself pass through. Thin as paper: 185 health.",
  playable: true,
  stats: { hp: 185, radius: 0.7 },
  color: PAPER,
  particles: [SHEET, CREASE],
  companion: crane,
  bot: { style: "ranged", keepRange: { min: 6, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "fold.paperDart",
      name: "Paper Dart",
      description: "A paper dart ({11 m}): {10 damage}. Shot into one gate of the *Crane*, it flies on out of the other with the range it has left.",
      icon: "paperDart",
      // A shot every 0.65 s: 15.4 damage a second, low for a ranged kit; her damage is where the gates put it.
      cooldown: 0.4,
      castTime: 0.25,
      castMoveMultiplier: 0.1,
      speed: 30,
      range: 11,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.4,
      onHit: { damage: 10 },
      visual: { core: SHEET, glow: PAPER, size: 0.12, shape: "quill", length: 0.7 },
      cratePush: 1,
      color: PAPER,
      // A paper dart folded in her hand, a crease of light behind it, paper torn where it strikes (render/vfx/fold/Dart.ts).
      vfx: { code: "fold_dart" },
      sfx: { fire: "paper_dart", hit: "paper_cut" },
    },
    secondary: {
      kind: "projectile",
      id: "fold.crease",
      name: "Crease",
      description: "A wide wave ({13 m}): {18 damage} and *Knockback* {3.5 m} along its flight; into a wall, a *Wall slam*. The wave and whoever it threw pass through a gate.",
      icon: "crease",
      // The heavy hit (ADR 0062), a shove row of its budget: 18 (was 12), wind-up 0.7 s (was 0.55), 13 m, 6.5 s (was 7).
      // It keeps its shove: the wave and whoever it threw go through her gates.
      cooldown: 6.5,
      castTime: 0.7,
      castMoveMultiplier: 0.3,
      speed: 40,
      range: 13,
      radius: 0.6,
      onHit: { damage: 18, knockback: { distance: 3.5, duration: 0.25 } },
      visual: { core: SHEET, glow: CREASE, size: 0.3, heavy: true },
      // A sheet of paper standing across the flight, its crease lit, the floor creased behind it (render/vfx/fold/Crease.ts).
      vfx: { code: "fold_crease" },
      cratePush: 8,
      color: CREASE,
      sfx: { cast: "paper_fold", fire: "paper_crease", hit: "paper_tear" },
    },
    mobility: {
      kind: "blink",
      id: "fold.slip",
      sfx: { fire: "paper_slip" },
      // Immaterial frames (ADR 0047), the owner's call (8 December 2026): from the press, through the whole wind-up, and
      // 0.3 s after she arrives, while she unfolds again (the paper flight to come is drawn over those); acting again
      // brings her back at once. Longer than the rule's half second: content.test.ts lists it.
      immaterial: { phase: "windup", skipStart: 0, skipEnd: 0, after: 0.3 },
      name: "Slip",
      description: "After a {0.3 s} wind-up, blinks up to {7 m}, *Immaterial* from the press to {0.3 s} after. With the *Crane* out within {14 m}, she lands beside its gate, on the cursor's side.",
      icon: "slip",
      cooldown: 7.5,
      castTime: 0.3,
      castMoveMultiplier: 0.8,
      maxRange: 7,
      toCompanion: { range: 14 },
      color: PAPER,
      // She comes apart into a flock of paper cranes that flies to the spot and folds back into her (render/vfx/fold/Slip.ts).
      vfx: { code: "fold_slip" },
    },
    q: withEx<GravityWellAbility>(
      {
        kind: "gravityWell",
        id: "fold.pleat",
        sfx: { fire: "pleat" },
        name: "Pleat",
        description: "A fold {2 m} ahead swallows enemy shots for {2 s}. Open *Crane* gates send them on as hers. On cast: {weak} *Knockback* {1.5 m} to foes within {2.5 m}.",
        icon: "pleat",
        cooldown: 9.5,
        distance: 2,
        radius: 2,
        duration: 2,
        blast: { radius: 2.5, onHit: { damage: 0, knockback: { distance: 1.5, duration: 0.15 } }, cratePush: 4 },
        // A fold is a gate of her own: with the Crane's pair open, what it swallows goes through it at once (`throughGate`)
        // and comes out of the gate under the Crane, flying on the way it flew, hers. Placed behind the shooter, the
        // Crane gives them their own shot in the back.
        throughGate: true,
        color: PAPER,
        // A pleated paper fan over the fold; the EX gives back what it swallowed as her darts (render/vfx/fold/Pleat.ts).
        vfx: { code: "fold_pleat" },
      },
      {
        id: "fold.pleat.ex",
        name: "Return to Sender",
        description: "As *Pleat*, but it keeps what it swallows, gates or not: when it closes after {2 s}, the shots fly back out the way they came, as her own.",
        returns: true,
      },
    ),
    e: {
      kind: "groundAoe",
      id: "fold.paperFrog",
      name: "Paper Frog",
      description: "Cast {0.3 s}, delay {0.9 s}. Enemies in a {2.2 m} radius up to {9 m} away become a [frog] for {2 s}. No attacks or abilities, {30%} slower, take {25%} more damage. Ends after {20 damage}.",
      icon: "paperFrog",
      cooldown: 10,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      maxRange: 9,
      radius: 2.2,
      // Long control that breaks (the control budget's rule 2), out of a 0.9 s circle to walk out of (rule 3).
      delay: 0.9,
      // A touch: it deals nothing. `amount` is the damage that breaks the frog; `slow` how much slower it hops (the
      // owner's call, 9 December 2026: steady, about 30%).
      onHit: { damage: 0, status: [{ id: "frog", duration: 2, amount: 20, slow: 0.3, damageTakenBonus: 0.25 }] },
      color: "#3fae5a",
      // A paper frog hops to the circle; an enemy it turns is drawn as one, hopping (render/vfx/fold/Frog.ts).
      vfx: { code: "fold_frog" },
      sfx: { cast: "paper_fold", fire: "paper_hop" },
    },
    companion: {
      kind: "companionCommand",
      id: "fold.crane",
      name: "Crane",
      description: "Opens two gates for {5 s}. Senba instantly travels from her gate to the Crane’s gate up to {11 m} away. What walks, is thrown or flies into one comes out of the other.",
      icon: "crane",
      cooldown: 13,
      energyCost: 25,
      color: PAPER,
      sfx: { fire: "crane_wing" },
    },
    ultimate: {
      kind: "foldOver",
      id: "fold.foldOver",
      name: "Fold Over",
      description: "Cast for {0.4 s}. A crease ({14 m}, range {6 m}) flips enemies up to {6 m} beyond it after {0.8 s}: {30 damage} and [stun] for {1 s}. Hit a wall for a *Wall slam*.",
      icon: "foldOver",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.4,
      castMoveMultiplier: 0,
      maxRange: 6,
      halfLength: 7,
      depth: 6,
      delay: 0.8,
      onHit: { damage: 30, status: [{ id: "stun", duration: 1 }] },
      color: CREASE,
      // A pleated page turned over the crease, lit as an ultimate (render/vfx/fold/FoldOver.ts).
      vfx: { code: "fold_over" },
      sfx: { cast: "ult_cast", fire: "fold_mark", hit: "fold_crush" },
    },
  },
};
