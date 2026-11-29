// Status effects: every timed condition a unit can be under, in one table.
// The sim reads only this table to decide who can receive a status, how a second application combines with the
// first, and what it stops the unit from doing (packages/sim/src/status.ts). A new status is a row here; only one
// that does something the flags below cannot say (a damage tick, hiding from sight) needs a line of sim code.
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
  /** Tag over the unit's health bar. Status tags are in English (the rest of the interface is Russian). */
  label: string;
}

export const STATUSES: Record<StatusId, StatusDef> = {
  stun: { category: "control", stacking: "longest", blocks: { move: true, mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, companions: true, label: "stunned" },
  /** "Pinned": cannot walk or use mobility, can still cast. */
  root: { category: "control", stacking: "longest", blocks: { move: true, mobility: true }, companions: true, label: "pinned" },
  /** Cannot use abilities; can walk and use the basic attack. Not for companions: what they do is their owner's command. */
  silence: { category: "control", stacking: "longest", blocks: { abilities: true }, interrupts: true, label: "silenced" },
  /** Cannot use the basic attack. A companion cannot bite or shoot. */
  disarm: { category: "control", stacking: "longest", blocks: { basic: true }, interrupts: true, companions: true, label: "disarmed" },
  /** Move speed × (1 − amount). `fading`: wears off linearly. */
  slow: { category: "control", stacking: "strongest", amount: "fraction", blocks: {}, companions: true, label: "slowed" },

  /** Takes `amount` damage per second, in ticks. Does not give a veiled champion away. */
  burn: { category: "debuff", stacking: "replace", amount: "perSecond", blocks: {}, tickInterval: 0.5, label: "burning" },
  /** Seen by the enemy through the fog of war and through a veil. */
  revealed: { category: "debuff", stacking: "longest", blocks: {}, companions: true, label: "revealed" },
  /**
   * OnHit.mark: `amount` stacks left by `source`'s hits. That champion's next blow without a mark of its own spends
   * them for the mark's burstDamage each (packages/sim/src/status.ts addMark / spendMarks). Not for companions.
   */
  mark: { category: "debuff", stacking: "replace", amount: "stacks", blocks: {}, label: "moon-marked" },

  /** Move speed × (1 + amount). `fading`: wears off linearly. */
  haste: { category: "buff", stacking: "strongest", amount: "fraction", blocks: {}, companions: true, label: "hasted" },
  /** Heals `amount` per second, in ticks. */
  regen: { category: "buff", stacking: "replace", amount: "perSecond", blocks: {}, tickInterval: 0.5, label: "regenerating" },
  /** Absorbs up to `amount` damage; gone when used up or when the time runs out. */
  shield: { category: "buff", stacking: "replace", amount: "absorb", blocks: {}, label: "shield" },
  /** The next empowered strike (a cone's `empoweredOnHit`) is ready. */
  empowered: { category: "buff", stacking: "replace", blocks: {}, label: "empowered" },
  /** Ignores control: stun, root, silence, disarm, slow, knockback, pull. */
  unstoppable: { category: "buff", stacking: "longest", blocks: {}, companions: true, label: "unstoppable" },
  /** Takes no damage, no control and no debuffs. */
  invulnerable: { category: "buff", stacking: "longest", blocks: {}, companions: true, label: "invulnerable" },
  /**
   * Damage reduction: every hit takes `amount` (a fraction) less off, whatever it is and wherever it comes from
   * (packages/sim/src/status.ts damageTaken). Control and forced movement are not damage: a shove still shoves.
   */
  guard: { category: "buff", stacking: "strongest", amount: "fraction", blocks: {}, companions: true, label: "guarded" },

  /** CounterAbility: the next direct hit is negated and punished. Moves at the ability's moveMultiplier. */
  counter: { category: "stance", stacking: "replace", blocks: {}, label: "countering" },
  /** VeilAbility: unseen by enemies beyond the ability's revealRange. Moves at its moveMultiplier. */
  veil: { category: "stance", stacking: "replace", blocks: {}, label: "veiled" },
  /** HoverAbility: off the ground (no knockback, pull or fall) and cannot cast. Moves at its moveMultiplier. */
  hover: { category: "stance", stacking: "replace", blocks: { abilities: true, basic: true }, label: "floating" },
  /** ReflectAbility: enemy projectiles that touch the unit go back at the shooter. Moves at the ability's moveMultiplier. */
  reflect: { category: "stance", stacking: "replace", blocks: {}, label: "reflecting" },
  /**
   * BristleAbility: direct hits that come from inside the ability's arc (around the facing) take its `reduction` less
   * off and are answered with a volley. Cannot attack or cast; walks at the ability's moveMultiplier, turns slowly.
   */
  bristle: { category: "stance", stacking: "replace", blocks: { abilities: true, basic: true }, label: "bristling" },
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
