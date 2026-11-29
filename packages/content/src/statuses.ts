// Status effects: every timed condition a unit can be under, in one table.
// The sim reads only this table to decide who can receive a status, how a second application combines with the
// first, and what it stops the unit from doing (packages/sim/src/status.ts). The client reads only this table to
// decide how it reads over the unit (`label`, `color`, `rank`). A new status is a row here; only one that does
// something the flags below cannot say (a speed change, hiding from sight) needs a line of sim code.
//
// Forced movement (knockback, pull) is not a status: it is a movement with a direction, see OnHit.

/** Every status there is. Some have no champion using them yet: they are here for kits to come. */
export type StatusId =
  // control: an enemy does it to you; unstoppable (and a brace) ignores all of it
  | "stun"
  | "root"
  | "silence"
  | "disarm"
  | "slow"
  // debuffs: an enemy does it to you; only invulnerable keeps them off
  | "burn"
  | "revealed"
  | "mark"
  | "quills"
  // buffs: you (or an ally) do it to yourself
  | "haste"
  | "regen"
  | "shield"
  | "empowered"
  | "unstoppable"
  | "invulnerable"
  | "guard"
  // stances: put on by an ability kind of the same name, which also reads the ability's own numbers
  | "counter"
  | "veil"
  | "hover"
  | "reflect"
  | "bristle";

/**
 * - control: crowd control. Ignored by an unstoppable unit (status `unstoppable`, a brace, an unstoppable channel).
 * - debuff: harmful but not control. Ignored only by an invulnerable unit.
 * - buff, stance: helpful. Always taken. A stance belongs to the ability slot that put it on.
 * A cleanse removes control and debuffs.
 */
export type StatusCategory = "control" | "debuff" | "buff" | "stance";

/**
 * What a second application does when the status is already on:
 * - longest: the duration becomes the longer of the two (stun, root). `amount` is not used.
 * - strongest: the stronger one *at this moment* wins (a fading status counts at its current strength). An equal flat
 *   one keeps whichever lasts longer. So a light snare never replaces a heavy slow.
 * - replace: the new one replaces the old one entirely (burn, shield).
 */
export type StatusStacking = "longest" | "strongest" | "replace";

/**
 * How much a status matters to whoever is looking at the unit. There is one slot for a status over a health bar
 * (apps/client/src/game/render/statusTags.ts): it shows the status of the highest rank, and among equals the one that
 * ends soonest, so a short status cuts in ahead of a long one and gives the slot back when it is over.
 * - 4: the unit can do nothing (stun).
 * - 3: what the unit can do, or what hitting it does, is different right now (silence, root, disarm; invulnerable,
 *   unstoppable, a guard, a counter, a reflect, a bristle).
 * - 2: worth knowing while nothing of rank 3 is going on (a mark and its stacks, an empowered strike, a veil, a float).
 * - 1: what lingers in the background (slow, burn, haste, regen).
 * - 0: no tag; it is drawn elsewhere (a shield, on the health bar itself).
 */
export type StatusRank = 0 | 1 | 2 | 3 | 4;

/**
 * A tag is one short word: at most this many letters, so that it is read at a glance and fits over a health bar.
 * LABEL_MAX_LETTERS_HARD is for a status that truly has no shorter word; content.test.ts lists the ones that use it.
 */
export const LABEL_MAX_LETTERS = 6;
export const LABEL_MAX_LETTERS_HARD = 7;

/** What a status stops its unit from doing. */
export interface StatusBlocks {
  /** Walking. Forced movement (knockback, pull, a charge carrying it) still moves it. */
  move?: boolean;
  /** Mobility abilities (blink, leap, dash, scurry, swap). */
  mobility?: boolean;
  /** Every ability except the basic attack, the companion command included. */
  abilities?: boolean;
  /** The basic attack (the primary slot). */
  basic?: boolean;
  /** Turning toward the aim point. */
  turn?: boolean;
}

export interface StatusDef {
  category: StatusCategory;
  stacking: StatusStacking;
  /** What `amount` means, when the status uses it. */
  amount?: "fraction" | "perSecond" | "absorb" | "stacks";
  blocks: StatusBlocks;
  /**
   * Putting it on stops what it blocks that is already under way: a wind-up in a blocked slot, a ground dash (if it
   * blocks moving), a channel that can be stopped (if it blocks abilities). Without it (a root) what has started finishes.
   */
  interrupts?: boolean;
  /** Companions can be under it. Otherwise only champions. */
  companions?: boolean;
  /** Seconds between ticks, for a status that acts periodically (burn deals `amount` per second, regen heals it). */
  tickInterval?: number;
  /** What a tick does with `amount`: damage credited to the status's source (it does not give a veil away), or healing. */
  periodic?: "damage" | "heal";
  /**
   * The tag over the unit's health bar, shown in capitals: one short word, the bare name of the thing ("stun", not
   * "stunned"), at most LABEL_MAX_LETTERS letters. Ability descriptions name a status by its id, `[stun]`, and show this word (rich.ts).
   */
  label: string;
  /** The tag's colour (#rrggbb), its own for every status: the word is recognised by its colour before it is read. */
  color: string;
  /** Which status takes the one slot over the health bar; see StatusRank. */
  rank: StatusRank;
}

export const STATUSES: Record<StatusId, StatusDef> = {
  stun: { category: "control", stacking: "longest", blocks: { move: true, mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, companions: true, label: "stun", color: "#ffd23f", rank: 4 },
  /** Cannot walk or use mobility, can still cast. */
  root: { category: "control", stacking: "longest", blocks: { move: true, mobility: true }, companions: true, label: "root", color: "#9be564", rank: 3 },
  /** Cannot use abilities; can walk and use the basic attack. Not for companions: what they do is their owner's command. */
  silence: { category: "control", stacking: "longest", blocks: { abilities: true }, interrupts: true, label: "mute", color: "#d98cff", rank: 3 },
  /** Cannot use the basic attack. A companion cannot bite or shoot. */
  disarm: { category: "control", stacking: "longest", blocks: { basic: true }, interrupts: true, companions: true, label: "disarm", color: "#b9c8dc", rank: 3 },
  /** Move speed × (1 − amount). `fading`: wears off linearly. */
  slow: { category: "control", stacking: "strongest", amount: "fraction", blocks: {}, companions: true, label: "slow", color: "#80ccff", rank: 1 },

  /** Takes `amount` damage per second, in ticks. Does not give a veiled champion away. */
  burn: { category: "debuff", stacking: "replace", amount: "perSecond", blocks: {}, tickInterval: 0.5, periodic: "damage", label: "burn", color: "#ff8a3d", rank: 1 },
  /** Seen by the enemy through the fog of war and through a veil. */
  revealed: { category: "debuff", stacking: "longest", blocks: {}, companions: true, label: "reveal", color: "#f4f0dc", rank: 2 },
  /**
   * OnHit.mark: `amount` stacks left by `source`'s hits. That champion's next blow without a mark of its own spends
   * them for the mark's burstDamage each (packages/sim/src/status.ts addMark / spendMarks). Not for companions.
   * Its tag is LUNE, after the one champion who leaves marks: "mark" said nothing about whose or what for. A second
   * champion with marks of its own needs a status (and a word) of its own.
   */
  mark: { category: "debuff", stacking: "replace", amount: "stacks", blocks: {}, label: "lune", color: "#c9b8ff", rank: 2 },
  /**
   * OnHit.barbs: `amount` of `source`'s quills stuck in the unit (Champion.barbs). The next slam that champion causes
   * drives them in and spends them (packages/sim/src/status.ts addBarbs, combat.ts slam). Not for companions.
   */
  quills: { category: "debuff", stacking: "replace", amount: "stacks", blocks: {}, label: "quill", color: "#e455c8", rank: 2 },

  /** Move speed × (1 + amount). `fading`: wears off linearly. */
  haste: { category: "buff", stacking: "strongest", amount: "fraction", blocks: {}, companions: true, label: "haste", color: "#c6f36b", rank: 1 },
  /** Heals `amount` per second, in ticks. */
  regen: { category: "buff", stacking: "replace", amount: "perSecond", blocks: {}, tickInterval: 0.5, periodic: "heal", label: "regen", color: "#7dffa0", rank: 1 },
  /** Absorbs up to `amount` damage; gone when used up or when the time runs out. */
  shield: { category: "buff", stacking: "replace", amount: "absorb", blocks: {}, label: "shield", color: "#ffffff", rank: 0 },
  /** The next empowered strike (a cone's `empoweredOnHit`) is ready. */
  empowered: { category: "buff", stacking: "replace", blocks: {}, label: "power", color: "#ffe066", rank: 2 },
  /** Ignores control: stun, root, silence, disarm, slow, knockback, pull. */
  unstoppable: { category: "buff", stacking: "longest", blocks: {}, companions: true, label: "steady", color: "#ff9457", rank: 3 },
  /** Takes no damage, no control and no debuffs. */
  invulnerable: { category: "buff", stacking: "longest", blocks: {}, companions: true, label: "immune", color: "#e6f0ff", rank: 3 },
  /**
   * Damage reduction: every hit takes `amount` (a fraction) less off, whatever it is and wherever it comes from
   * (packages/sim/src/status.ts damageTaken). Control and forced movement are not damage: a shove still shoves.
   */
  guard: { category: "buff", stacking: "strongest", amount: "fraction", blocks: {}, companions: true, label: "guard", color: "#7fa8ff", rank: 3 },

  /** CounterAbility: the next direct hit is negated and punished. Moves at the ability's moveMultiplier. */
  counter: { category: "stance", stacking: "replace", blocks: {}, label: "parry", color: "#4fe3c1", rank: 3 },
  /** VeilAbility: unseen by enemies beyond the ability's revealRange. Moves at its moveMultiplier. */
  veil: { category: "stance", stacking: "replace", blocks: {}, label: "hidden", color: "#ffd0de", rank: 2 },
  /** HoverAbility: off the ground (no knockback, pull or fall) and cannot cast. Moves at its moveMultiplier. */
  hover: { category: "stance", stacking: "replace", blocks: { abilities: true, basic: true }, label: "float", color: "#b9a4ff", rank: 2 },
  /** ReflectAbility: enemy projectiles that touch the unit go back at the shooter. Moves at the ability's moveMultiplier. */
  reflect: { category: "stance", stacking: "replace", blocks: {}, label: "mirror", color: "#ff7ad9", rank: 3 },
  /**
   * BristleAbility: direct hits that come from inside the ability's arc (around the facing) take its `reduction` less
   * off and are answered with a volley. Cannot attack or cast; walks at the ability's moveMultiplier, turns slowly.
   */
  bristle: { category: "stance", stacking: "replace", blocks: { abilities: true, basic: true }, label: "spines", color: "#ff6b8b", rank: 3 },
};

/** Fixed order the sim walks statuses in, so ticking is deterministic whatever order they were put on in. */
export const STATUS_IDS = Object.keys(STATUSES) as readonly StatusId[];

/** A status as data on a hit, a zone tick or an ability: which one, for how long, and how strong. */
export interface StatusSpec {
  id: StatusId;
  /** Seconds. */
  duration: number;
  /** See StatusDef.amount: a fraction for slow, haste and guard, per second for burn and regen, health for a shield, a count for a mark. */
  amount?: number;
  /** Wears off linearly from `amount` to nothing over the duration (slow, haste, guard). */
  fading?: boolean;
}
