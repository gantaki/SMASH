// Status effects: every timed condition a unit can be under, in one table.
// The sim reads only this table to decide who can receive a status, how a second application combines with the
// first, and what it stops the unit from doing (packages/sim/src/status.ts). The client reads only this table to
// decide how it reads over the unit (`label`, `color`, `rank`, `mote`). A new status is a row here; only one that does
// something the fields below cannot say (hiding from sight, spending stacks) needs a line of sim code. What the fields
// can say: what it stops (`blocks`, `interrupts`), what its strength changes (`modifies`), what it does on a clock
// (`periodic`) or when its time is up (`onExpire`), what ends it early (`breaksOnDamage`) and where it walks its unit
// (`walks`). See docs/adr/0014-status-modifiers-and-hooks.md.
//
// Forced movement (knockback, pull) is not a status: it is a movement with a direction, see OnHit.

/** Every status there is. Some have no champion using them yet: they are here for kits to come. */
export type StatusId =
  // control: an enemy does it to you; unstoppable (and a brace) ignores all of it
  | "stun"
  | "root"
  | "adrift"
  | "silence"
  | "disarm"
  | "slow"
  | "ground"
  | "sleep"
  | "fear"
  | "lure"
  // somebody inside it steers it (Varga's Puppeteer)
  | "puppet"
  | "tied"
  // debuffs: an enemy does it to you; only invulnerable keeps them off
  | "burn"
  | "revealed"
  | "quills"
  | "light"
  | "blind"
  | "weaken"
  | "doom"
  // buffs: you (or an ally) do it to yourself
  | "haste"
  | "regen"
  | "surge"
  | "shield"
  | "empowered"
  | "unstoppable"
  | "invulnerable"
  | "guard"
  // stances: put on by an ability kind of the same name, which also reads the ability's own numbers
  | "counter"
  | "veil"
  | "hover"
  | "bristle"
  | "block"
  // ...and one that comes with a magazine (ProjectileAbility.magazine) instead of an ability kind
  | "reload"
  // control, again: a bubble closed on the unit (the `ride` command's `bubble`)
  | "bubble"
  // a debuff that is a trap for its bearer's own press: the next ability it starts is lost (Tenebra's Jinx)
  | "jinx"
  // ...and one that comes with a line (ProjectileAbility.tether)
  | "perch"
  // control added with Senba (a first draft)
  | "frog"
  // cooldowns: a buff that runs them faster, a debuff that runs them slower
  | "tempo"
  | "lento"
  // a buff that is also a price: every strike heavy, every other button shut (Atrax's Frenzy)
  | "frenzy"
  // added with Borza: a quarry marked for everyone's blows, and a net that holds until it is cut (unused now)
  | "prey"
  | "net"
  // a pursuing hound (Borza's Run to Ground)
  | "maul"
  // a wound that bleeds faster the more it walks (Borza's Barbed Bolt and Snare)
  | "bleed"
  // a pull on its bearer for its enemy's returning discs (Ferro's Disassemble, Remanence and Flux)
  | "magnet"
  // added with Varga: a wound whoever strikes it drinks from, and a pact that turns a share of every hit back
  | "wound"
  | "pact";

/**
 * - control: crowd control. Ignored by an unstoppable unit (status `unstoppable`, a brace, an unstoppable channel).
 * - debuff: harmful but not control. Ignored only by an invulnerable unit.
 *   (Both miss a champion in the air or gone in a teleport, which is not a status: ADR 0067.)
 * - buff, stance: helpful. Always taken. A stance belongs to the ability slot that put it on.
 * A cleanse removes control and debuffs.
 */
export type StatusCategory = "control" | "debuff" | "buff" | "stance";

/**
 * What a second application does when the status is already on:
 * - longest: the duration becomes the longer of the two (stun, root). `amount` is not used.
 * - strongest: the stronger one *at this moment* wins (a fading status counts at its current strength). An equal flat
 *   one keeps whichever lasts longer. So a light snare never replaces a heavy slow,
 *   and a small shield never what is left of a big one.
 * - most: the one with more left to give stays (`amount` × seconds left), and the clock of its ticks is not reset. For
 *   what acts over time (burn, regen): a small burn never puts a big one out, a big one always takes over, and putting
 *   it on again and again (a puddle) never holds a tick back.
 * - replace: the new one replaces the old one entirely (a count of stacks).
 */
export type StatusStacking = "longest" | "strongest" | "most" | "replace";

/**
 * What a status's strength can change on its unit. `amount` is then a fraction: "less" multiplies by (1 − amount),
 * "more" by (1 + amount). Statuses that change the same thing multiply (packages/sim/src/status.ts statFactor).
 * - moveSpeed: how fast it walks (slow, haste).
 * - damageTaken: what every hit takes off it (guard).
 * - damageDealt: what its own direct hits take off others (weaken). What already burns, burns as it did.
 * - healingDealt: how much health the unit restores, including each tick of regeneration.
 * - displacement: how far a shove, a tug or a drag carries it (adrift), under rules.displacement.cap.
 * - cooldownRate: how fast its cooldowns run down, every one of them (tempo, lento): "more" by 30% takes 1.3 s off a
 *   cooldown every second, "less" by 50% half a second.
 */
export type StatusStat = "moveSpeed" | "damageTaken" | "damageDealt" | "healingDealt" | "displacement" | "cooldownRate";

/**
 * How much a status matters to whoever is looking at the unit. There is one slot for a status over a health bar
 * (apps/client/src/game/render/statusTags.ts): it shows the status of the highest rank, and among equals the one that
 * ends soonest, so a short status cuts in ahead of a long one and gives the slot back when it is over.
 * - 4: the unit can do nothing of its own (stun, sleep, fear, lure, puppet, bubble).
 * - 3: what the unit can do, or what hitting it does, is different right now (silence, root, disarm, ground, blind,
 *   weaken; invulnerable, unstoppable, a guard, a counter, a bristle).
 * - 2: worth knowing while nothing of rank 3 is going on (a mark and its stacks, an empowered strike, a veil, a float,
 *   a doom counting down).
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

/** A status's description is a line or two of the menu's popup: plain text, at most this long. */
export const STATUS_DESCRIPTION_MAX_LENGTH = 120;

/** What a status stops its unit from doing. */
export interface StatusBlocks {
  /** Walking. Forced movement (knockback, pull, a charge carrying it) still moves it. */
  move?: boolean;
  /** Mobility abilities (blink, leap, dash, scurry, roll, flight). */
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
  amount?: "fraction" | "perSecond" | "absorb" | "stacks" | "meters" | "damage";
  blocks: StatusBlocks;
  /** What its strength changes on the unit, and which way; see StatusStat. Needs `amount: "fraction"`. */
  modifies?: Partial<Record<StatusStat, "less" | "more">>;
  /**
   * Putting it on stops what it blocks that is already under way: a wind-up in a blocked slot, a ground dash (if it
   * blocks moving), a channel that can be stopped (if it blocks abilities). Without it (a root) what has started finishes.
   */
  interrupts?: boolean;
  /** Companions can be under it. Otherwise only champions. */
  companions?: boolean;
  /** Seconds between ticks, for a status that acts periodically (burn deals `amount` per second, regen heals it, surge fills the bar by it). */
  tickInterval?: number;
  /** What a tick does with `amount`: damage credited to the status's source (it does not give a veil away), healing, or energy. */
  periodic?: "damage" | "heal" | "energy";
  /**
   * Its ticks come this many times as often while its champion walks (a bleed): its own walking only, under its own
   * legs or driven (a fear); not a leap, a dash, a blink or a shove. Each tick is the same; it does not last longer.
   */
  walking?: number;
  /** Any damage the unit takes ends it (a sleep). The hit that put it on has already landed, and does not. */
  breaksOnDamage?: boolean;
  /**
   * A stance that holds only while its champion keeps it up (a bristle, a veil): control that shuts its abilities
   * (a stun, a silence, a sleep, a fear) ends it. A shove does not. A counter is not one of these: it ends on the blow
   * it answers, or on a directed shove that breaks through it (docs/MECHANICS.md "Counters and stances").
   */
  breaksOnControl?: boolean;
  /**
   * It ends once the unit has taken `amount` damage since it was put on (a polymorph): `amount` is what is left of
   * that. A touch that deals nothing does not count, and the hit that put it on has already landed. Needs `amount: "damage"`.
   */
  breaksAfterDamage?: boolean;
  /** What happens when its time runs out, and only then (not when it is cleansed): `amount` damage, credited to its source. */
  onExpire?: "damage";
  /**
   * A rope to the champion that put it on, `amount` meters long (needs `amount: "meters"`): it holds nothing while its
   * unit stays within reach, and once its unit is further off than that, however it got there (walked, thrown, leapt,
   * or left behind by a jump of its holder's), the rope snaps: it ends and its unit gets the spec's `snap`. It ends with
   * nothing when its holder leaves the field. Only for champions.
   */
  tether?: boolean;
  /**
   * While its unit is on the field with it, that unit (itself, not its side: `seenBy`) sees every enemy champion (and what passes for one, a
   * double), wherever it is: through the fog, in tall grass, under a veil. Atrax's Frenzy: the hunter smells his prey.
   */
  seesEnemies?: boolean;
  /**
   * While it is on, its unit is up above the walls: nothing on the floor cuts a line of sight from it or to it, only
   * an eye's reach (rules.vision.range) ends one. It sees over every wall (and its side with it, as with any eye), and
   * every enemy eye within reach sees it. Atrax up on a perch.
   */
  overWalls?: boolean;
  /**
   * The unit walks by itself while under it, at its own speed, whatever its player wants: away from the champion that
   * put it on, or toward it ("toward": to that champion's double, if one is out; it stops when it gets there), or where
   * that champion's own movement keys say ("led": while that champion is inside it; else it stands).
   * Only for champions (a companion goes where its owner sends it).
   */
  walks?: "away" | "toward" | "led";
  /**
   * While this status is on, the ones listed here do nothing (haste holds off any slow): they can still be put on,
   * their clocks run, and whatever time one has left when this one ends, it takes effect for (a fading one at the
   * strength its clock has reached). Until then nothing reads them: not the speed, not the tag, not the model, not a
   * bot. Not a cleanse: nothing is taken off. A status that holds others off is never held off itself (content.test.ts).
   */
  suppresses?: readonly StatusId[];
  /**
   * Where it shows round the unit: at the feet (a mark on the floor), on the body (embers rising off it) or at the head.
   * A champion shows one status in each place (the one of highest rank), drawn as that status's look there
   * (apps/client/src/game/render/statusLooks.ts); at the head only a stun (stars) and a sleep (Zs) have one, every
   * other is the tag's alone (TAG_ONLY there). A companion shows motes in the status's colour there. A
   * status drawn in its own way (a shell, quills, a candle) can go without one. A status that another can take the tag
   * from needs one or the other.
   */
  mote?: "feet" | "body" | "head";
  /**
   * The tag over the unit's health bar, shown in capitals: one short word, the bare name of the thing ("stun", not
   * "stunned"), at most LABEL_MAX_LETTERS letters. Ability descriptions name a status by its id, `[stun]`, and show this word (rich.ts).
   */
  label: string;
  /**
   * What it does to whoever is under it, in a line: what the menu's popup over a `[status]` in a description says
   * (apps/client/src/ui/RichText.tsx). Plain text, at most STATUS_DESCRIPTION_MAX_LENGTH characters, no numbers: how
   * strong and how long is the ability's own to say. Written as docs/WRITING.md has it; its translations are
   * `i18n/<lang>/statuses.ts`.
   */
  description: string;
  /** The tag's colour (#rrggbb), its own for every status: the word is recognised by its colour before it is read. */
  color: string;
  /** Which status takes the one slot over the health bar; see StatusRank. */
  rank: StatusRank;
}

export const STATUSES: Record<StatusId, StatusDef> = {
  stun: { category: "control", stacking: "longest", blocks: { move: true, mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, companions: true, mote: "head", description: "Can't walk, turn, attack or use abilities. Stops what was being cast.", label: "stun", color: "#ffd23f", rank: 4 },
  /** Cannot walk or use mobility, can still cast. */
  root: { category: "control", stacking: "longest", blocks: { move: true, mobility: true }, companions: true, mote: "feet", description: "Can't walk or use mobility. Still turns, attacks and casts.", label: "root", color: "#9be564", rank: 3 },
  /** Cannot use abilities; can walk and use the basic attack. Not for companions: what they do is their owner's command. */
  silence: { category: "control", stacking: "longest", blocks: { abilities: true }, interrupts: true, mote: "head", description: "Can't use abilities. Still walks and uses the basic attack.", label: "mute", color: "#d98cff", rank: 3 },
  /** Cannot use the basic attack. A companion cannot bite or shoot. */
  disarm: { category: "control", stacking: "longest", blocks: { basic: true }, interrupts: true, companions: true, mote: "head", description: "Can't use the basic attack. Everything else works.", label: "disarm", color: "#b9c8dc", rank: 3 },
  /** Move speed × (1 − amount). `fading`: wears off linearly. */
  slow: { category: "control", stacking: "strongest", amount: "fraction", modifies: { moveSpeed: "less" }, blocks: {}, companions: true, mote: "feet", description: "Walks slower. A fading one wears off evenly over its time.", label: "slow", color: "#80ccff", rank: 1 },
  /**
   * Adrift: cannot walk or use mobility (it casts and attacks), and whatever moves it moves it further (`amount`, a
   * fraction more; under rules.displacement.cap). Lune's Adrift.
   */
  adrift: { category: "control", stacking: "longest", amount: "fraction", modifies: { displacement: "more" }, blocks: { move: true, mobility: true }, companions: true, mote: "feet", description: "Can't walk or use mobility, and every shove, pull or drag carries it further.", label: "adrift", color: "#7f6bff", rank: 3 },
  /** Cannot use mobility (blink, leap, dash, scurry, roll, flight); walks, attacks and casts as ever. What has started finishes. */
  ground: { category: "control", stacking: "longest", blocks: { mobility: true }, mote: "feet", description: "Can't use mobility. Still walks, attacks and casts.", label: "ground", color: "#d2a679", rank: 3 },
  /** A stun that any damage ends: nothing can be done under it, and the first hit (or a burn's tick) wakes the unit. */
  sleep: { category: "control", stacking: "longest", blocks: { move: true, mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, breaksOnDamage: true, companions: true, mote: "head", description: "Can't do anything, as under a stun. Any damage ends it.", label: "sleep", color: "#5f6fd9", rank: 4 },
  /** Walks away from the champion that put it on, and can do nothing else: no abilities, no basic attack, no aiming. */
  fear: { category: "control", stacking: "longest", blocks: { mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, walks: "away", mote: "head", description: "Walks away from whoever put it on. Can't attack, cast or aim.", label: "fear", color: "#39c6d6", rank: 4 },

  /** Takes `amount` damage per second, in ticks. Does not give a veiled champion away. */
  burn: { category: "debuff", stacking: "most", amount: "perSecond", blocks: {}, tickInterval: 0.5, periodic: "damage", mote: "body", description: "Takes damage every half second while it lasts.", label: "burn", color: "#ff8a3d", rank: 1 },
  /** Seen by the enemy through the fog of war and through a veil. */
  revealed: { category: "debuff", stacking: "longest", blocks: {}, companions: true, mote: "head", description: "Seen by the enemy through the fog of war and through a veil.", label: "reveal", color: "#f4f0dc", rank: 2 },
  /**
   * OnHit.barbs: `amount` of `source`'s quills stuck in the unit (Champion.barbs). The next slam or bump that champion
   * causes drives them in and spends them (packages/sim/src/status.ts addBarbs, combat.ts slam, bump). Not for companions.
   */
  quills: { category: "debuff", stacking: "replace", amount: "stacks", blocks: {}, description: "Stacks. The next slam or bump from the same champion drives them in: more damage and a longer stun for each.", label: "quill", color: "#e455c8", rank: 2 },
  /**
   * OnHit.light: `amount` stacks of moonlight from `source`'s hits. Every stack carries anybody's shove or tug
   * rules.displacement.lightPerStack meters further, which counts toward a strong shove, and a drag dragPerStack faster
   * (packages/sim/src/status.ts lightReach, dragFactor). Not for
   * companions. Its stacks are drawn by Lune's shards, an orb circling the target for each (render/vfx/lune/Moonshard.ts).
   */
  light: { category: "debuff", stacking: "replace", amount: "stacks", blocks: {}, mote: "head", description: "Stacks. Each one makes every shove, pull or drag carry it further.", label: "light", color: "#e9e4ff", rank: 2 },
  /**
   * Sees no further than `amount` meters: beyond that the fog of war hides everything from this unit's eyes, line of
   * sight or not (packages/sim/src/vision.ts). Its team's other eyes (a companion, an ally) see as ever.
   */
  blind: { category: "debuff", stacking: "replace", amount: "meters", blocks: {}, companions: true, mote: "head", description: "Its own eyes see only a short way. Its team's other eyes see as ever.", label: "blind", color: "#8a93a6", rank: 3 },
  /** Direct damage and healing fall by the same fraction. Burns, zones and slams it has already caused are not changed. */
  weaken: { category: "debuff", stacking: "strongest", amount: "fraction", modifies: { damageDealt: "less", healingDealt: "less" }, blocks: {}, companions: true, mote: "head", description: "Deals less direct damage and restores less health to itself and allies.", label: "weak", color: "#a8b56a", rank: 3 },
  /**
   * When its time runs out: `amount` damage, credited to whoever put it on. Cleansed in time, it does nothing. A
   * heavier one takes over with its own time; a lighter one changes nothing.
   */
  doom: { category: "debuff", stacking: "strongest", amount: "damage", blocks: {}, onExpire: "damage", mote: "head", description: "Takes damage when its time runs out. Removed before that, it does nothing.", label: "doom", color: "#e0424a", rank: 2 },

  /**
   * Move speed × (1 + amount). `fading`: wears off linearly. While it lasts it holds off every slow, whatever its
   * strength (`suppresses`): a slow put on meanwhile runs its clock and takes hold only if time is left when the haste ends.
   */
  haste: { category: "buff", stacking: "strongest", amount: "fraction", modifies: { moveSpeed: "more" }, blocks: {}, suppresses: ["slow"], companions: true, mote: "feet", description: "Walks faster. Holds off every slow while it lasts.", label: "haste", color: "#c6f36b", rank: 1 },
  /** Heals `amount` per second, in ticks. */
  regen: { category: "buff", stacking: "most", amount: "perSecond", blocks: {}, tickInterval: 0.5, periodic: "heal", mote: "head", description: "Restores health every half second while it lasts.", label: "regen", color: "#7dffa0", rank: 1 },
  /** Fills the energy bar by `amount` per second, as the dais does (rules.energy.center), on top of it. */
  surge: { category: "buff", stacking: "most", amount: "perSecond", blocks: {}, tickInterval: 0.2, periodic: "energy", mote: "head", description: "Restores energy while it lasts.", label: "surge", color: "#ffe14d", rank: 2 },
  /** Absorbs up to `amount` damage; gone when used up or when the time runs out. A smaller one never takes the place of what is left of a bigger one. */
  shield: { category: "buff", stacking: "strongest", amount: "absorb", blocks: {}, description: "Takes damage in place of health until it is used up or its time runs out.", label: "shield", color: "#ffffff", rank: 0 },
  /** The next empowered strike (a cone's `empoweredOnHit`) is ready. */
  empowered: { category: "buff", stacking: "replace", blocks: {}, description: "The next strike that can use it is its heavy version.", label: "power", color: "#ffe066", rank: 2 },
  /** Ignores control: stun, root, silence, disarm, slow, knockback, pull. */
  unstoppable: { category: "buff", stacking: "longest", blocks: {}, companions: true, mote: "feet", description: "Ignores all control, knockback and pulls.", label: "steady", color: "#ff9457", rank: 3 },
  /**
   * Stands there and takes nothing: a shot hits it and is spent, with no damage, no control and no debuff. Not what a
   * champion in a jump or a teleport has: that one is not there to be hit, and it is no status (ADR 0067, `isImmaterial`
   * in the sim).
   */
  invulnerable: { category: "buff", stacking: "longest", blocks: {}, companions: true, description: "Hits land but do nothing: no damage, no control, no debuffs.", label: "immune", color: "#e6f0ff", rank: 3 },
  /**
   * Damage reduction: every hit takes `amount` (a fraction) less off, whatever it is and wherever it comes from
   * (packages/sim/src/status.ts damageTaken). Control and forced movement are not damage: a shove still shoves.
   */
  guard: { category: "buff", stacking: "strongest", amount: "fraction", modifies: { damageTaken: "less" }, blocks: {}, companions: true, description: "Every hit deals less damage to it. A shove still shoves, a slam still stuns.", label: "guard", color: "#7fa8ff", rank: 3 },

  /** CounterAbility: the next direct hit is negated and punished. Moves at the ability's moveMultiplier. */
  counter: { category: "stance", stacking: "replace", blocks: {}, description: "The next direct hit is negated and punished. A directed shove breaks it.", label: "counter", color: "#4fe3c1", rank: 3 },
  /** VeilAbility: unseen by enemies at any distance (vision.ts `veiledFrom`). Moves at its moveMultiplier. */
  veil: { category: "stance", stacking: "replace", blocks: {}, breaksOnControl: true, description: "Enemies cannot see it at any distance. A direct hit or control that shuts abilities ends it.", label: "hidden", color: "#ffd0de", rank: 2 },
  /** HoverAbility: off the ground (no knockback, pull or fall); attacks and casts as ever (the owner's call). Moves at its moveMultiplier. */
  hover: { category: "stance", stacking: "replace", blocks: {}, description: "Off the ground: no knockback or pull takes hold. Still attacks and casts.", label: "float", color: "#b9a4ff", rank: 2 },
  /**
   * BristleAbility: direct hits that come from inside the ability's arc (around the facing) take its `reduction` less
   * off and are answered with a volley. Cannot attack or cast; walks at the ability's moveMultiplier, turns slowly.
   */
  bristle: { category: "stance", stacking: "replace", blocks: { abilities: true, basic: true }, breaksOnControl: true, description: "Direct hits into the spines deal less damage and are answered. Can't attack or cast.", label: "spines", color: "#ff6b8b", rank: 3 },
  /**
   * BlockAbility: a shield raised to the aim. Direct hits from inside the ability's arc are stopped whole (no damage,
   * no status, no shove); a blow that is not a shot is punished. Cannot attack or cast; walks at the ability's
   * moveMultiplier, turns slowly, so it is walked round.
   */
  block: { category: "stance", stacking: "replace", blocks: { abilities: true, basic: true }, breaksOnControl: true, description: "Hits from in front are stopped whole: no damage, no control, no shove. Can't attack or cast.", label: "block", color: "#e0a030", rank: 3 },
  /**
   * ProjectileAbility.magazine: the drum is empty and being filled. No basic attack until it is; everything else works.
   * Put on by the sim when the last round is fired, for the magazine's `reload`; a recoil that `reloads` takes it off.
   * A stance in the sense that it belongs to a slot (the basic attack) and nothing but its own rule ends it early: no
   * cleanse, no immunity.
   */
  reload: { category: "stance", stacking: "replace", blocks: { basic: true }, mote: "head", description: "The drum is empty and filling: no basic attack until it is full.", label: "reload", color: "#c9a53c", rank: 3 },
  /**
   * The mirror of a fear (control; listed last so that rows added side by side merge): walks toward the champion that
   * put it on (toward that champion's double, if one is out), and can do nothing else: no abilities, no basic attack,
   * no aiming. Jana's Lure.
   */
  /** Tala's Lasso: a rope to her; past its end it snaps into a root. */
  tied: { category: "control", stacking: "replace", amount: "meters", blocks: {}, tether: true, mote: "feet", description: "Tied to whoever put it on. Going further from them than the rope reaches snaps it into a root.", label: "tied", color: "#c98a4b", rank: 3 },
  lure: { category: "control", stacking: "longest", blocks: { mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, walks: "toward", mote: "head", description: "Walks toward whoever put it on. Can't attack, cast or aim.", label: "lure", color: "#f76cff", rank: 4 },
  /** Somebody is inside and walks it (PossessAbility.enemy.puppet): `amount` slower than it would walk. Varga's Puppeteer. */
  puppet: { category: "control", stacking: "longest", amount: "fraction", modifies: { moveSpeed: "less" }, blocks: { mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, walks: "led", mote: "head", description: "Walked by whoever is inside it, slower than its own pace. Can't attack, cast or aim.", label: "puppet", color: "#b3478a", rank: 4 },
  /**
   * A bubble closed on the unit (a rider spat at an enemy, the `ride` command's `bubble`): it can do nothing, as under
   * a stun, and the bubble takes the next `amount` damage in its place. Beaten off, or its time up, the unit is free:
   * a hold that hitting the victim ends early (packages/sim/src/combat.ts hurt). Not for companions.
   */
  bubble: { category: "control", stacking: "longest", amount: "absorb", blocks: { move: true, mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, mote: "body", description: "Can't do anything, as under a stun, inside a bubble that takes the hits. Ends when the bubble is beaten off.", label: "bubble", color: "#aeeaff", rank: 4 },
  /**
   * The next ability its bearer starts while it lasts (any button but the basic attack) does not happen: the button
   * goes on the spec's `fizzle.cooldown` instead, the bearer is silenced for `fizzle.silence`, and the jinx is spent
   * (packages/sim/src/abilities.ts tryCast). A wind-up already running is not touched; pressing nothing, it runs out
   * and nothing happens. It blocks nothing by itself: the trap is the bearer's own press. Champions only.
   */
  jinx: { category: "debuff", stacking: "replace", blocks: {}, mote: "head", description: "The next ability it starts fails: the button goes on cooldown and its abilities are shut for a while.", label: "jinx", color: "#9dff00", rank: 3 },
  /**
   * ProjectileAbility.tether (or a leap onto a top): up on what it stuck to, on its top (on the arena wall, beside it).
   * Off the ground: it cannot walk, no shove, pull or drag takes hold, and zones and ground strikes do not reach it;
   * shots and melee blows do, and a shot that reaches the wall where it sits hits it. Up there it is above the walls
   * (`overWalls`): it sees over them and is seen over them. The basic attack's button, a leap or the time running out
   * brings it down, to the spot beside it it came up from (packages/sim/src/perch.ts).
   */
  perch: { category: "stance", stacking: "replace", blocks: { move: true }, overWalls: true, mote: "feet", description: "Up on a wall: can't walk or be shoved. Ground effects don't reach it, shots and blows do.", label: "perch", color: "#a98b5d", rank: 2 },
  /**
   * A polymorph (Senba's Paper Frog): no abilities and no basic attack; it still walks, slower by its StatusSpec.slow. It ends once its bearer has
   * taken `amount` damage since it was put on, or when its time is up. Champions only.
   */
  frog: { category: "control", stacking: "replace", amount: "damage", blocks: { abilities: true, basic: true }, interrupts: true, breaksAfterDamage: true, mote: "head", description: "Walks slower, can't attack or cast. Takes extra damage until the spell breaks.", label: "frog", color: "#3fae5a", rank: 3 },

  /** Every cooldown of the champion runs `amount` (a fraction) faster. Champions only: a companion has no cooldowns. */
  tempo: { category: "buff", stacking: "strongest", amount: "fraction", modifies: { cooldownRate: "more" }, blocks: {}, mote: "head", description: "Every cooldown runs faster.", label: "tempo", color: "#b06bff", rank: 1 },
  /** Every cooldown of the champion runs `amount` (a fraction) slower. It holds nobody; a cleanse takes it off. */
  lento: { category: "debuff", stacking: "strongest", amount: "fraction", modifies: { cooldownRate: "less" }, blocks: {}, mote: "head", description: "Every cooldown runs slower.", label: "lento", color: "#5c7a99", rank: 2 },
  /**
   * A frenzy (Atrax's ultimate): it walks `amount` (a fraction) faster and every strike of its basic attack is the
   * heavy one, but no other button of its works, the companion command included: a buff that
   * is also a price. Not control, so an unstoppable does not shed it and a cleanse does not take it off. It sees, by
   * itself, every enemy champion wherever it is (`seesEnemies`); its own player sees little else (render/FrenzySight.ts).
   * Champions only.
   */
  frenzy: { category: "buff", stacking: "longest", amount: "fraction", modifies: { moveSpeed: "more" }, blocks: { abilities: true }, seesEnemies: true, mote: "head", description: "Walks faster, every strike is heavy, sees every enemy champion. No button but the basic attack.", label: "frenzy", color: "#c8322f", rank: 3 },
  /**
   * Marked as the hunt's quarry (Borza): every hit on it, from anybody, takes `amount` (a fraction) more off. Put on by a
   * run of her shots and by Run to Ground.
   */
  prey: { category: "debuff", stacking: "longest", amount: "fraction", modifies: { damageTaken: "more" }, blocks: {}, companions: true, mote: "feet", description: "Every hit on it, from anybody, deals more damage.", label: "prey", color: "#e0522b", rank: 2 },
  /**
   * Caught in a net (Borza's first Net Bolt; no ability puts it on now): it can do nothing, as under a stun, until its time is up or it has taken
   * `amount` damage since the net closed (cut out of it). Champions only.
   */
  net: { category: "control", stacking: "replace", amount: "damage", blocks: { move: true, mobility: true, abilities: true, basic: true, turn: true }, interrupts: true, breaksAfterDamage: true, mote: "body", description: "Caught in a net: can't do anything, as under a stun. Ends after enough damage cuts it.", label: "net", color: "#c7b98a", rank: 4 },
  /** Run to Ground: `amount` damage a second while the hound is in reach. */
  maul: { category: "debuff", stacking: "longest", amount: "perSecond", blocks: {}, tickInterval: 0.5, periodic: "damage", companions: true, description: "A hound chases it and bites every half second while close. Run away or get behind cover to avoid bites.", label: "maul", color: "#9a6a3c", rank: 1 },
  /**
   * A bleeding wound (Borza's Barbed Bolt and Snare): `amount` damage a second in 0.5 s ticks standing still, and ticks
   * twice as often while it walks (`walking`): running from it costs blood. Does not give a veiled champion away.
   * Champions only.
   */
  bleed: { category: "debuff", stacking: "most", amount: "perSecond", blocks: {}, tickInterval: 0.5, periodic: "damage", walking: 2, mote: "body", description: "Takes damage every half second while it lasts, twice as often while it walks.", label: "bleed", color: "#b0142c", rank: 1 },
  /**
   * Magnetised (Ferro's Disassemble, Remanence and Flux): his discs that turn back while it is on fly at it instead
   * of at him or his Core, the nearest such enemy to each disc (packages/sim/src/projectiles.ts). It stops nothing the
   * bearer does. Champions only.
   */
  magnet: { category: "debuff", stacking: "longest", blocks: {}, mote: "feet", description: "Discs of the champion who put it on fly at it when they turn back, not at him or his Core.", label: "magnet", color: "#ff2e9a", rank: 2 },
  /**
   * An open wound (Varga): every direct hit on it heals the champion who dealt it by `amount` (a fraction) of the health
   * it took (packages/sim/src/combat.ts hurt). It blocks nothing. Champions only.
   */
  wound: { category: "debuff", stacking: "strongest", amount: "fraction", blocks: {}, mote: "body", description: "Whoever strikes it heals for a share of the damage.", label: "wound", color: "#f0788c", rank: 2 },
  /**
   * A blood pact (Varga): every hit takes `amount` (a fraction) less off, and a direct one is dealt back to whoever
   * struck for that much, which heals the champion who put the pact on. What ticks (a burn, a zone) is only lessened.
   * Champions only.
   */
  pact: { category: "buff", stacking: "strongest", amount: "fraction", modifies: { damageTaken: "less" }, blocks: {}, description: "A share of every hit goes back to whoever struck it. On an ally, it heals the one who made the pact.", label: "pact", color: "#c23a78", rank: 3 },
};

/** Fixed order the sim walks statuses in, so ticking is deterministic whatever order they were put on in. */
export const STATUS_IDS = Object.keys(STATUSES) as readonly StatusId[];

/** A status as data on a hit, a zone tick or an ability: which one, for how long, and how strong. */
export interface StatusSpec {
  id: StatusId;
  /** Seconds. */
  duration: number;
  /**
   * See StatusDef.amount: a fraction for slow, haste, guard and weaken, per second for burn and regen, health for a
   * shield, a count for a mark, meters for a blind (how far it still sees), damage for a doom (what it deals) and for
   * a frog (what breaks it).
   */
  amount?: number;
  /** Wears off linearly from `amount` to nothing over the duration (slow, haste, guard). */
  fading?: boolean;
  /**
   * A `doom` only: when it goes off (its time runs out, or it is snuffed: OnHit.snuffsDoom) and its damage lands, the
   * champion that put it on heals this share of that damage (what it was fed included). Not if that champion is dead,
   * nor when the bearer outlives it (invulnerable, immaterial) or is cleansed of it.
   */
  drain?: number;
  /** A `jinx` only: what the ability it fizzles costs its bearer: that button's cooldown, and a silence, in seconds. */
  fizzle?: { cooldown: number; silence: number };
  /** A rope (`StatusDef.tether`, a `tied`) only: what its bearer gets when it snaps. */
  snap?: StatusSpec;
  /**
   * Put on only a target that already bears this status when the hit lands: control earned by a condition (the E
   * button's rule 4; Grakk's Shield Bash stuns only one his Hound has `revealed`). Without it, nothing of this spec.
   */
  ifOn?: StatusId;
  /**
   * A `frog` only: how much slower its bearer walks while it lasts (the fraction of its speed taken off). Steady, it
   * does not wear off, and it goes with the frog: broken or run out, he walks at his own speed again. (A frog's
   * `amount` is already what breaks it, so the slow is a number of its own.) Haste does not hold it off: it is the
   * frog's body, not a `slow` status, and only cleansing the frog ends it.
   */
  slow?: number;
  /** A `lento` only: the basic attack's cooldown runs on as if it were not there (Ritardando, which stops all the others). */
  sparesBasic?: boolean;
  /** Extra damage taken as a fraction, independent of the remaining break threshold. */
  damageTakenBonus?: number;
}
