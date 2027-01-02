// Match state: plain serializable data (no classes, functions or object references between entities).
// Entities refer to each other by id, so the whole state can be cloned for rollback (M2) or sent as a snapshot.

import {
  ABILITY_SLOTS,
  OBSTACLES,
  arena,
  orbHp,
  defaultTuning,
  getChampion,
  rules,
  training,
  type Ability,
  type AbilitySlot,
  arenas,
  type ArenaId,
  type BotDifficulty,
  type CompanionDef,
  type CompanionInteraction,
  type GroundAoeAbility,
  type MagazineSpec,
  type MagneticReturn,
  type ShotBoost,
  type ObstacleDef,
  type ObstacleKind,
  type OnHit,
  type ProjectileVisual,
  type ShardKind,
  type StatusId,
  type StatusSpec,
  type TetherSpec,
  type Tuning,
  type ChainSpec,
  type ZoneSpec,
} from "@smash/content";
import { layoutIdOf, layoutObstacles, layoutRifts, layoutShards, type LayoutId } from "./surfaces.ts";
import { arenaOf, arenaOutline, groundIdOf, groundOf, labFits, restingPress, spawnsOf, wallReach } from "./floor.ts";
import type { Vec2 } from "./math.ts";
import { createStats, type MatchStats } from "./stats.ts";

export type Phase = "countdown" | "fight" | "roundEnd" | "matchEnd";
export type MatchMode = "duel" | "training";
export type Controller = "human" | "bot" | "dummy";
export type Team = 0 | 1;

export interface PlayerSetup {
  champion: string;
  controller: Controller;
  difficulty?: BotDifficulty;
}

export interface MatchConfig {
  seed: number;
  mode: MatchMode;
  /**
   * Two players are a duel, four are 2v2 and six are 3v3. Even indices are team 0, odd ones team 1,
   * so in a duel the index is the team. A player's index is its `slot`: inputs and bot state are indexed by it.
   */
  players: readonly PlayerSetup[];
  tuning?: Partial<Tuning>;
  /** Training only: start on the mechanics lab layout (docs/ARENAS.md "Mechanics lab") instead of the arena's own. */
  lab?: boolean;
  /** Which arena (docs/ARENAS.md "Arenas"); the original stone one when left out. */
  arena?: ArenaId;
  /**
   * Tests only: fight on the frozen test ground (content `testGround`) instead of `arena`, so that a kit's tests do not
   * move with the arenas' level design (ADR 0043). No client or server sets it.
   */
  testGround?: boolean;
  /** Online: the bots' walk is made known ahead (botWalk.ts), for the players who predict it. */
  botsWalkAhead?: boolean;
}

/** The team a player slot belongs to. */
export const teamOfSlot = (slot: number): Team => (slot % 2) as Team;

/** One tick of input for a human-controlled champion. Bots produce the same structure. */
export interface PlayerInput {
  /** Desired direction, length 0..1. */
  move: Vec2;
  /** Ground point under the cursor. */
  aim: Vec2;
  /** Slots pressed this tick (key-down edges). */
  press: readonly AbilitySlot[];
  /** Basic attack button held: repeats the attack. */
  holdPrimary: boolean;
  /** Cancel key pressed this tick: aborts the current wind-up or channel. */
  cancel: boolean;
  /**
   * Those of this tick's presses that were made with the EX modifier held (Shift): they ask for the EX version of
   * their ability, where it has one. Per press, not per tick: inputs are merged and replayed (online), and a press
   * has to keep its own modifier through that.
   */
  ex: readonly AbilitySlot[];
  /** Slots whose key is down this tick: how long a key is held sets how far a charge goes (ChargeSpec). */
  held: readonly AbilitySlot[];
}

export const emptyInput = (): PlayerInput => ({ move: { x: 0, z: 0 }, aim: { x: 0, z: 0 }, press: [], holdPrimary: false, cancel: false, ex: [], held: [] });

/** A key held to charge (ChargeSpec): the seconds it has been held since the press, and whether it has been let go. */
export interface ChargeHold {
  held: number;
  released: boolean;
}

/**
 * Knockback or pull in progress. `carry`: held overhead by a champion (HeaveAbility): it does not move by itself, its
 * carrier sets it where he is every tick (`through`: the carrier, so the two do not push each other apart), and
 * nothing shoves or pulls it out of his hands.
 */
export interface Forced {
  /** Average velocity: the distance over the duration. A knock is not moved at it but along rules.shove's curve. */
  vx: number;
  vz: number;
  /** Seconds left, and the seconds it lasts (where a knock is along its curve). */
  time: number;
  total: number;
  kind: "knock" | "pull" | "carry";
  /** Champion credited if the knockback ends in a slam; -1 = nobody. */
  source: number;
  slamStun: number;
  slamDamage: number;
  /** A knock that is a charge's carry: it keeps the charge's pace, not rules.shove's curve. */
  steady?: true;
  /** A weak shove (rules.impact.minShove): what it runs into only stops it. No slam, no bump, no bounce. */
  weak?: true;
  /** A throw over a body (OnHit.knockback.over): the unit it is thrown over, which neither stops it nor is pushed by it. */
  through?: number;
  /**
   * A pull that slams into its puller's companion (OnHit.pull.slamsIntoCompanion): that companion's unit id. Dragged
   * into it while it lies as cover, the body is slammed there.
   */
  anchor?: number;
  /**
   * A pull through a gate pair (a hook or a line that went through one: `pull`'s `via`): drawn first into the ring
   * it has to enter, then, once a portal has taken it, on to (x, z), stopping `stop` short, at `speed` (surfaces.ts).
   * If no portal takes it (the pair closed), it ends at that ring.
   */
  fold?: { x: number; z: number; stop: number; speed: number };
}

/** One status effect on a unit (see packages/content/src/statuses.ts and status.ts). */
export interface StatusState {
  /** Run to Ground. Each quarry has its own pursuer, independent of the companion slot. */
  hound?: Vec2 & { bites: number };
  catches?: number;
  /** Seconds left, and the full length it was put on for (fading strength, progress in the interface). */
  time: number;
  total: number;
  /** Strength; what it means depends on the status (StatusDef.amount). 0 when it has none. */
  amount: number;
  fading: boolean;
  /** Champion credited for what it does (a burn's damage), or -1. */
  source: number;
  /**
   * A status that walks its bearer (StatusDef.walks): the unit it walks from or toward, when that is not the champion
   * credited (a fear from Efua's hanging Spirit). That unit gone from the field, the champion is the one again.
   */
  from?: number;
  /** For a stance: the ability slot that put it on. */
  slot: AbilitySlot | null;
  /** Seconds to the next tick, for a status that acts on a clock (burn, regen). */
  tick: number;
  /** A doom that heals its owner when it goes off (StatusSpec.drain), and how many times it has been fed (OnHit.feedsDoom). */
  drain?: number;
  fed?: number;
  /** A jinx: what the ability it fizzles costs its bearer (StatusSpec.fizzle). */
  fizzle?: { cooldown: number; silence: number };
  /** A rope (StatusDef.tether): what its bearer gets when it snaps (StatusSpec.snap). */
  snap?: StatusSpec;
  /** A frog: how much slower its bearer walks (StatusSpec.slow), steady. */
  slow?: number;
  damageTakenBonus?: number;
  /** A raised shield that stores what it stops (BlockAbility.stores): the damage stopped so far. */
  stopped?: number;
  /** A lento that leaves the basic attack's cooldown alone (StatusSpec.sparesBasic). */
  sparesBasic?: boolean;
}

/** Statuses a unit is under, by id; one of each at most. Read and change them only through status.ts. */
export type Statuses = Partial<Record<StatusId, StatusState>>;

interface UnitBase {
  id: number;
  team: Team;
  x: number;
  z: number;
  /** Measured velocity over the last tick (includes forced movement). */
  vx: number;
  vz: number;
  /** Facing angle in radians: 0 = +z, PI/2 = +x. */
  face: number;
  hp: number;
  maxHp: number;
  radius: number;
  dead: boolean;
  status: Statuses;
  forced: Forced | null;
  /** First simulation tick when this body can take another hard impact. */
  nextSlamTick?: number;
  /** Seconds until this unit can take another HazardZone tick (prevents overlapping zone damage stacking). */
  hazardTick: number;
  /** Seconds until this unit can take another firewall tick: a firewall burns on its own clock, beside any zone. */
  fireTick: number;
  /** Fog of war: the enemy sees this unit wherever it is until the round clock passes this (it dealt or took damage). */
  revealUntil: number;
  /** Inside a portal ring: it has to step out before a portal takes it again (surfaces.ts). */
  inPortal: boolean;
  /**
   * Inside another unit, whose id this is (-1: on the field as ever): a champion swallowed by a mouth (Champion.mouth:
   * an ally held by a tongue, anybody in a Big Gulp), or a companion riding on its host (the `ride` command). It is
   * off the field and tied to that unit: carried with it, not hit, not targeted, not standing on anything, doing
   * nothing of its own, until it is let out (mouth.ts, companions.ts). `onField` is the question the systems ask.
   */
  inside: number;
}

/** On the field: alive (a companion: summoned) and not inside another unit (UnitBase.inside). */
export const onField = (u: { dead: boolean; inside: number }): boolean => !u.dead && u.inside < 0;

/**
 * What a mouth holds (MouthSpec): shots caught by an open maw (plain copies, off the field); a crate (its obstacle,
 * not `alive` meanwhile); the orb (not `alive` meanwhile either: orbHeld); an allied champion (`inside` the holder); the holder's own companion (off the field: the
 * health it had and the seconds it had left to ride); or everything a Big Gulp took (GulpAbility: `slot` it came
 * from, the champions inside, the crates and barrels (their obstacles, not `alive` meanwhile), whether it holds the orb
 * (as above), the seconds to the next tick and the damage the holder has taken since).
 */
export type MouthContent =
  | { kind: "shots"; shots: Projectile[] }
  | { kind: "crate"; obstacle: number }
  | { kind: "orb" }
  | { kind: "ally"; unit: number }
  | { kind: "companion"; hp: number; left: number }
  | { kind: "gulp"; slot: AbilitySlot; units: number[]; obstacles: number[]; orb: boolean; tick: number; hurt: number };

/** A full mouth: what is in it, and the seconds before it is let go by itself (of `total`). */
export interface Mouth {
  content: MouthContent;
  time: number;
  total: number;
}

export interface CastState {
  /** A Frenzy swing stays heavy through its release, even if Frenzy ends. */
  heavy?: boolean;
  slot: AbilitySlot;
  /** Seconds left. */
  time: number;
  total: number;
  /** A wind-up whose ability is charged by holding its key (ChargeSpec): the hold so far. */
  charge?: ChargeHold;
}

export interface ChampionUnit extends UnitBase {
  cover?: { owner: number; end: number; range: number; share: number };
  dawn?: { x: number; z: number; elapsed: number; touched: number[] };
  sewing?: import("./stitch.ts").Sewing;
  kind: "champion";
  champion: string;
  controller: Controller;
  /** Index of this champion's player in config.players. */
  slot: number;
  /** Id of this champion's companion unit, or -1. */
  companion: number;
  energy: number;
  /**
   * The most health a heal can bring this champion back to (rules.healCap): max health at the start of a round,
   * taken down by damage, raised again only by what the arena gives (the orb, a health shard).
   */
  healCap: number;
  cooldowns: Record<AbilitySlot, number>;
  /** What is left of each slot's EX timer (AbilityCommon.exCooldown), beside the button's own cooldown. */
  exCooldowns: Record<AbilitySlot, number>;
  /**
   * Charges spent and not yet back, for a button with charges (AbilityCommon.uses); its cooldown is then the time
   * until the next one comes back. 0 on every other button.
   */
  spent: Record<AbilitySlot, number>;
  /** A Jinx can lock a charged slot independently of the next charge returning. */
  chargeLocks?: Partial<Record<AbilitySlot, number>>;
  /**
   * The slots whose EX version (AbilityCommon.ex) is the one in play: set when an EX is started, cleared when the
   * slot's base version is started next. Everything a started ability goes on to do reads its numbers through
   * `abilityOf`, which looks here.
   */
  ex: AbilitySlot[];
  /** Latest input. */
  move: Vec2;
  aim: Vec2;
  held: AbilitySlot[];
  /** The share of its full charge (0..1) the last charged wind-up reached: what the ability it fired reads (ChargeSpec). */
  chargeShare: number;
  /** Movement velocity (what acceleration works on); excludes forced movement. */
  mvx: number;
  mvz: number;
  /** Pending edges, with inclusive simulation tick deadlines. Only new presses can replace a running action.
   * A changed slot (e.g. LMB becoming Spit Out) invalidates its old edge. See ADR 0066. */
  buffer: { slot: AbilitySlot; ex: boolean; until: number; ability: string }[];
  cast: CastState | null;
  /** Seconds before another ability can start. */
  recovery: number;
  /** Seconds before the champion can cancel a wind-up again. */
  cancelLock: number;
  channel: { slot: AbilitySlot; time: number; tick: number } | null;
  /**
   * In the air: a leap ability, or (`pad`) thrown by a jump pad, which lands without a blow. `second`: the second leap
   * of a recast (LeapAbility.recast); `offWall`: a leap off a wall (LeapAbility.offWall); `riders`: the allied
   * champions it carries inside its mouth (LeapAbility.hitch), set down where it lands.
   */
  leap: { slot: AbilitySlot; x0: number; z0: number; x1: number; z1: number; t: number; duration: number; pad?: boolean; jumpPad?: boolean; second?: boolean; offWall?: boolean; onto?: number; riders?: number[] } | null;
  /**
   * A charge along the ground in progress: its velocity, the seconds it has left of `total`. `hit`: it has already
   * caught someone; `orb`: it has shoved the orb (once a charge, and that is no catch).
   */
  dash: { slot: AbilitySlot; vx: number; vz: number; time: number; total: number; hit: boolean; orb?: boolean } | null;
  /**
   * Agile ground dash that slips past champions and leaves a trail of hazard zones (and a recoil's slide back): its
   * velocity, the seconds it has left of `total`. `carried`: it has been carried on through its caster's companion's
   * well already (ScurryAbility.companionCarry). `least`: a slide held to go on (ScurryAbility.held), the seconds it
   * lasts however soon its key is let go of.
   */
  scurry: { slot: AbilitySlot; vx: number; vz: number; time: number; total: number; dropped: number; carried?: boolean; shoved?: number[]; passed?: number[]; least?: number } | null;
  /** Who gave its dash back lately (ScurryAbility.through.again): each does it again only once its time is out. */
  gaveBack?: { id: number; time: number }[];
  /** Its weapon is out of its hand (ProjectileSpec.thrown): no basic attack and no second throw until it is back. */
  unarmed?: boolean;
  /** Braced: takes no damage and no crowd control, cannot move; bursts when the time runs out. */
  brace: { slot: AbilitySlot; time: number } | null;
  /**
   * A roll (RollAbility): spinning up on the spot (`spin`, seconds left in `time`), then rolling (`go`) at (vx, vz)
   * for the seconds left. The direction and the distance are taken from the aim when the spin ends.
   */
  roll: { slot: AbilitySlot; phase: "spin" | "go"; time: number; vx: number; vz: number } | null;
  /**
   * Bristling (BristleAbility): a hit in the guarded arc is waiting to be answered with a volley, and the seconds
   * before the next volley may fly.
   */
  retaliate: { pending: boolean; timer: number };
  /** A volley in progress (ProjectileAbility.burst): shots still to fire and the seconds until the next one. An action, not a status (ADR 0009). */
  burst: { slot: AbilitySlot; release?: number; left: number; timer: number } | null;
  /**
   * Its line on its own companion (CompanionInteraction `fling`): the slot of the shot that hooked it (`ex`: its EX
   * version), the companion, and the seconds left of `total`: holding it before the swing, then (`spin`) swinging it
   * round. Control on it, or the companion leaving the field, lets go.
   */
  yank: { slot: AbilitySlot; ex: boolean; pet: number; time: number; total: number; spin: boolean } | null;
  /** Holding a catch overhead (HeaveAbility): the unit carried (its `forced` is a `carry`) and the seconds until it is thrown. */
  heave: { slot: AbilitySlot; target: number; time: number } | null;
  /**
   * Rounds left in the drum of the basic attack (ProjectileAbility.magazine; 0 for a champion without one), and the
   * seconds since the last shot (the drum is topped up after the magazine's `idle`). Empty, the champion is under
   * `reload` until the drum is full again.
   */
  ammo: number;
  ammoIdle: number;
  /**
   * The basic attack's own rhythm beside its cooldown: `chain`, the swings in a row of a combo (ConeAbility.combo) and
   * `idle`, the seconds since the last; `charge`, the seconds toward the next charge of a strike that charges by
   * itself (SmashAbility.charges). `power` stores the source slot until release, including a veil with an EX ambush.
   */
  weapon: { chain: number; idle: number; charge: number; power: AbilitySlot | null };
  zoneTick: number;
  riftTick: number;
  /**
   * A fake-out stance (FakeOutAbility) and the seconds it has left: the next direct hit pops a double in the
   * champion's place. An action, not a status: nothing over its head says so, to either side.
   */
  fakeOut: { slot: AbilitySlot; time: number } | null;
  /** Seconds a hall of mirrors (MirrorsAbility) of this champion has left: meanwhile its `switch` comes back sooner. */
  mirrors: number;
  /**
   * Coming back from a way out with frames after it (ImmaterialSpec.after, ADR 0047): the slot of that way and the
   * seconds left. Not there to be hit meanwhile (immaterial.ts). Starting another ability ends it, as does anything
   * that takes the champion out of what it was doing (endMovement).
   */
  reappear: { slot: AbilitySlot; time: number } | null;
  /** Where the cursor was when the last ability was started (the press): what fixes its place then reads (MirrorsAbility). */
  castAt: Vec2;
  /** Round time of the last damage taken (training dummy regeneration). */
  lastHurtAt: number;
  /** Seconds since death (training respawn, death animation). */
  deadTime: number;
  /** What its mouth holds (Champion.mouth), or null: empty, or a champion without one. Shown to everyone. */
  mouth: Mouth | null;
  /** Holding its mouth open (MawAbility): the slot it came from and the seconds left. An action, like a brace. */
  maw: { slot: AbilitySlot; time: number } | null;
  /** Melted into a puddle (MeltAbility): the seconds left before it rises. It crawls, slips past champions and can do nothing else. */
  melt: { slot: AbilitySlot; time: number } | null;
  /**
   * Hidden in its own jar (the `jar` command's `hide`, ADR 0059; `inside` the jar): the key that let it in and lets it
   * out, the seconds it has been in, the seconds to its next heal, and the jar's cover time left of `total`.
   */
  hide: { slot: AbilitySlot; time: number; tick: number; left: number; total: number } | null;
  /** A vein it has out (VeinAbility, vein.ts): whom it feeds (ids, its own among them), the enemy it is tied to if it is (an id, -1 the orb), and the seconds left. */
  vein: { abilityId: string; slot: AbilitySlot; to: number[]; from?: number; time: number } | null;
  /** A lunge into a body (PossessAbility, possess.ts): flying at it, inside it (`inside` is the host), or sliding out; `time` left of `total`. */
  possess: { slot: AbilitySlot; phase: "lunge" | "in" | "out"; vx: number; vz: number; time: number; total: number } | null;
  /** The charges of blood it holds (Champion.blood, blood.ts) and the seconds before they are gone. */
  blood: { charges: number; time: number };
  /**
   * What the champion is perched on (status `perch`), the slot of what took it there (a line: ProjectileAbility.tether;
   * a leap onto a top), and the spot on the floor beside it that it came up from and comes down to; or null. On an
   * obstacle the champion itself is up on its top (perch.ts `topOf`); on the arena wall it is on that spot.
   */
  perch: (PerchOn & { slot: AbilitySlot; x: number; z: number }) | null;
  /**
   * Being reeled in by its own line (TetherSpec): the slot of the line, what it will perch on when it arrives (null:
   * it lands), and the spot the line pulls it to.
   */
  reel: { slot: AbilitySlot; on: PerchOn | null; x: number; z: number } | null;
  /** A leap's second press is open (LeapAbility.recast): the slot, and the seconds left of its window. */
  recast: { slot: AbilitySlot; time: number } | null;
  /**
   * The run of hits its basic attack has on one enemy (ProjectileAbility.streak): whose (a unit id, -1 for none), how
   * many in a row, and the tick of the last.
   */
  streak: { target: number; count: number; tick: number };
  /**
   * The tune its basic attack's hits in a row have made (ProjectileAbility.melody, melody.ts): how many hits (more than
   * the tones that count, so the tune can go on), and the seconds left to land the next one.
   */
  melody: { hits: number; time: number };
  /**
   * Its hunter's whistle is open (the `pounce` command's `whistle`): the command key again sends it to a new point.
   * The seconds left of the window.
   */
  whistle: { time: number } | null;
  /**
   * The cooldown buttons (COOLDOWN_SLOTS) in the order they were last used, the latest first: what an Encore gives
   * back is the first of them still on cooldown (EncoreAbility).
   */
  recent: AbilitySlot[];
  /**
   * Where the champion stood and what it had a little while ago, the oldest first: kept only on a team with a rewind
   * (RewindAbility), sampled every `sampleInterval` of it and no further back than its `seconds`.
   */
  past: PastSample[];
}

/** What a champion perches on: the arena wall or an obstacle (a stake among them), by id (-1 for the wall). */
export interface PerchOn {
  kind: "wall" | "obstacle";
  id: number;
}

/** One sample of a champion's history (ChampionUnit.past): its place (to the centimetre), its health and its heal cap. */
export interface PastSample {
  x: number;
  z: number;
  hp: number;
  healCap: number;
}

/**
 * The kit's ability in a slot as a press would start it: its EX version when `ex` is asked for and the slot has one,
 * the base version otherwise.
 */
export function kitAbility(u: ChampionUnit, slot: AbilitySlot, ex = false): Ability | undefined {
  const c = getChampion(u.champion);
  // A full mouth (not a Big Gulp, which cannot cast at all): the basic attack's button spits out what is held.
  if (slot === "primary" && c.mouth && u.mouth && u.mouth.content.kind !== "gulp") return c.mouth.spit;
  const a = c.abilities[slot];
  return ex && a?.ex ? a.ex : a;
}

/** The drum the champion's basic attack is fired from (ProjectileAbility.magazine), if its kit has one. */
export function magazineOf(champion: string): MagazineSpec | undefined {
  const a = getChampion(champion).abilities.primary;
  return a?.kind === "projectile" ? a.magazine : undefined;
}

/** The ability of a champion's kit that raises an effigy (EffigyAbility), if it has one. */
export function effigyAbilityOf(champion: string): Extract<Ability, { kind: "effigy" }> | undefined {
  for (const a of Object.values(getChampion(champion).abilities)) if (a?.kind === "effigy") return a;
  return undefined;
}

/** The ability in play in a slot: the version that was started there last (ChampionUnit.ex). */
export const abilityOf = (u: ChampionUnit, slot: AbilitySlot): Ability | undefined => kitAbility(u, slot, u.ex.includes(slot));

/** What a summoned companion is doing. (One that is not on the field has `dead` set.) */
/**
 * `arm`, `chase`, `kicked`: a mine (the `chase` command). Lying where it landed until it is armed; armed and
 * waiting for, or running at, its prey (`target`), `modeTime` its fuse; kicked on by its owner, flying straight
 * (`rollX`, `rollZ`, `travel`), the fuse still running.
 * `lantern`: a lantern hanging at (`tx`, `tz`), `modeTime` the seconds it has left there, `attackTimer` the seconds to
 * the next time its light is put on; blown on, it flies to the new point and the clock runs on.
 * `double`: a double (the `double` command) standing where it is, turned to its owner's aim, `modeTime` the seconds it
 * has left.
 * `gate`: hanging at (`tx`, `tz`) over its gate (the `gate` command), `modeTime` the seconds it has left there.
 * `stand`: a fork (the `fork` command) standing where it landed, `modeTime` the seconds it has left, `attackTimer` the
 * seconds to the next time its hum is put on.
 */
/** `ride`: a rider (the `ride` command) on its host, `inside` it; `modeTime` the seconds it has left there. On its way (`go`), `target` is the host. */
/**
 * `circle`: a circle drawn on the floor round (`tx`, `tz`) (the `circle` command), `modeTime` the seconds it has left:
 * closing first, then standing; `ringed` the enemy champions inside it when it last looked.
 */
/**
 * `hang`, `sit`, `rush`, `yank`: a spirit (the `spirit` command, spirit.ts). Hanging at (`tx`, `tz`); sitting on the
 * champion `target`, going where it goes (on the field, not inside it); flying straight for its owner's shot
 * (ProjectileAbility.companionCharge: `rollX`, `rollZ`, `travel`, `kickSpeed`); or winding up a yank on its enemy host
 * (`travel` wind-up left, `rollX`/`rollZ` direction). `modeTime` is the seconds it has left there.
 */
/**
 * `hunt`, `carry`, `ridden`: a bat (the `bat` command, bat.ts). Patrolling round (`tx`, `tz`), or at its prey `target`,
 * `attackTimer` the seconds to its next bite, `sips` how many it has had; then flying home to the champion `target`.
 * `ridden`: its owner is inside and plays it (PossessAbility.intoCompanion).
 */
export type CompanionMode = "go" | "sentry" | "engage" | "roll" | "cover" | "well" | "arm" | "chase" | "kicked" | "lantern" | "ride" | "double" | "split" | "circle" | "gate" | "stand" | "fling" | "toss" | "hang" | "sit" | "rush" | "yank" | "hunt" | "carry" | "ridden";

export interface PadFlight {
  x: number;
  z: number;
  pad: number;
  progress: number;
}

/**
 * A companion is on the field only while it carries out a command. `dead` means "not on the field": not summoned
 * yet, sent away when the command was over, or killed, in which case `respawn` counts down until it can be summoned again.
 */
export interface CompanionUnit extends UnitBase {
  padFlight?: PadFlight;
  kind: "companion";
  def: string;
  owner: number;
  respawn: number;
  mode: CompanionMode;
  modeTime: number;
  tx: number;
  tz: number;
  attackTimer: number;
  /** Unit id of the engage target, or -1. */
  target: number;
  slideTime: number;
  slideDir: number;
  riftTick: number;
  /** Rolling: direction, meters left, bounces made, and the units already run over. A jar's toss: its direction, meters left and trail zones laid (`bounces`). */
  rollX: number;
  rollZ: number;
  travel: number;
  bounces: number;
  rolledOver: number[];
  /**
   * Rolling because its owner knocked it on while it lay as cover: the seconds of cover it has left, still running
   * down. -1 for a roll it was commanded to make (it lies for the full cover time afterwards).
   */
  coverLeft: number;
  /**
   * A mine knocked on (`kicked`): how fast it flies, and the seconds it still has to lie before it is awake when it
   * was knocked on asleep by something that does not wake it (0: awake, its fuse running).
   */
  kickSpeed: number;
  armLeft: number;
  /** A lantern (the `lantern` command): the light's strength, health a second it heals with (0 for any other companion). */
  light: number;
  /** Discs caught during the current Core deployment. */
  /** Bites a bat has had (the `bat` command). */
  sips?: number;
  caughtDiscs?: number;
  /** Charged by its owner's firewall for the rest of its time out (CompanionDef.charged). */
  charged: boolean;
  /** A hunter (the `pounce` command) has pinned somebody this command: sent at a target again, it bites without holding. */
  pinned: boolean;
  /** Meters it has run toward its point on this command (the `pounce` command's `runUp`). */
  run: number;
  /** Curling up for a roll its owner charges by holding the command key (the roll command's `charge`): the hold so far. */
  chargeHold: ChargeHold | null;
  /**
   * A double (the `double` command): the share of their damage it lands with the shots it repeats after its owner.
   * 0: it does not shoot (a `switch`'s still image; any other companion).
   */
  echo: number;
  /** A circle (the `circle` command): the ids of the enemy champions that were inside it at the last tick. */
  ringed: number[];
  /**
   * A gravity well (the `well` command): the crates it has let go this time, one each that reached an enemy (or the
   * orb) in its pull. It pulls them no more, so a crate strikes once and does not hammer whoever stands at the middle.
   */
  letGo: number[];
  /** A fork (the `fork` command): the seconds before it can be rung again (its pulse's `cooldown`). */
  ringLock: number;
  /** Swung round its owner on his line (mode `fling`, CompanionInteraction `fling`, `modeTime` the cover time it has left), or null. */
  flight: Flight | null;
}

/**
 * A companion's swing round its owner on his line (fling.ts): laid out at the end of the latch. `px, pz` its middle
 * (its owner, followed while he swings it); its angle (facing convention) runs from `a0` to `a1`, its radius from `r0`
 * where it lay to `r1` by `bendAt` of the way (the cursor's direction), then holds. `t` runs from 0 to 1 over
 * `duration` seconds. `slot` and `ex`: the owner's shot it swings for (its numbers). `hit`: the units (and the orb, -1)
 * it has struck.
 */
export interface Flight {
  slot: AbilitySlot;
  ex: boolean;
  px: number;
  pz: number;
  a0: number;
  a1: number;
  r0: number;
  r1: number;
  bendAt: number;
  t: number;
  duration: number;
  hit: number[];
}

/**
 * The `def` of an effigy (EffigyAbility, ADR 0033): a unit of the companion kind that is not its owner's companion.
 * A champion whose kit raises one owns such a unit beside its companion, off the field (`dead`) until it is raised.
 * While it stands it is `cover` (solid, something to be slammed into), `modeTime` the seconds it has left and `target`
 * the champion it stands for. Nothing moves it, and what a hit on it does depends on whose side struck (combat.ts).
 */
export const EFFIGY = "effigy";

export const isEffigy = (u: Unit): boolean => u.kind === "companion" && u.def === EFFIGY;

export type Unit = ChampionUnit | CompanionUnit;

/**
 * A companion (or an effigy) lying or standing as cover: the one state in which what a kit puts on the field is solid,
 * to bodies and to shots. What it is to a body thrown into it is its own to say (solids.ts: coverTraits). The one
 * place that says when a unit is solid: nothing else reads `mode` to ask it.
 */
export const liesAsCover = (u: Unit): boolean => u.kind === "companion" && !u.dead && !u.padFlight && u.mode === "cover";

/** A trap set by an ability (TrapAbility): armed after `armTime`, then hidden from the enemy until stepped on. */
export interface Trap {
  id: number;
  owner: number;
  team: Team;
  x: number;
  z: number;
  radius: number;
  /** Seconds since it was set. */
  age: number;
  armTime: number;
  /** Seconds it lies once armed. */
  duration: number;
  revealRange: number;
  onHit: OnHit;
  abilityId: string;
}

/** A sphere of blood on its way to the champion `to` (GroundAoeAbility.spheres). */
export interface Sphere {
  id: number;
  owner: number;
  team: Team;
  to: number;
  x: number;
  z: number;
  abilityId: string;
}

export interface Projectile {
  /** Tick of the original release, shared by every shot of a fan or burst. */
  release?: number;
  /** The address is fixed once, before the return warning starts. */
  disc?: {
    spec: MagneticReturn;
    arcSide?: number;
    phase: "out" | "pause" | "locked" | "back";
    time: number;
    address?: Vec2;
    personal?: boolean;
    /** It turned back toward an enemy under `magnet` (STATUSES.magnet): nobody catches it at its address. */
    magnet?: boolean;
    /** Its caster's own weapon (ProjectileSpec.thrown): it goes back to them alone, at this speed. */
    weapon?: { speed: number };
  };
  id: number;
  /** Unit that fired it (champion or companion). */
  owner: number;
  /** Champion credited with damage and energy. */
  credit: number;
  team: Team;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  range: number;
  dist: number;
  age: number;
  radius: number;
  onHit: OnHit;
  visual: ProjectileVisual;
  cratePush: number;
  hook: boolean;
  throughCompanion: CompanionInteraction | null;
  abilityId: string | null;
  inPortal: boolean;
  /**
   * Projectiles of one volley that share its targets (FanSpec.onePerTarget) carry the same number, -1 otherwise:
   * a unit one of them has hit is in the `hits` of all of them, and they fly through it.
   */
  volley: number;
  hits: number[];
  /**
   * Projectiles of one fan carry the same number (-1 for a single shot), and the units the fan has already left its
   * quills in (OnHit.barbs) are listed in each of them: a whole spray leaves one quill a target.
   */
  salvo: number;
  barbed: number[];
  /**
   * Where the shot was fired from (the shooter's centre). A volley that shares its targets throws them away from here.
   * Moved with the shot by a portal: the line it was fired along, seen through the gates it went through.
   */
  ox: number;
  oz: number;
  /**
   * The middles of the first ring it went into and the last ring it came out of (a gate pair), or null: it went
   * through none. What it pulls back to its shooter goes into `out`; its shooter, reeled to it, into `in` (`pull`'s
   * `via`, Forced.fold).
   */
  gate: { in: Vec2; out: Vec2 } | null;
  /**
   * A shot that goes through what it hits (ProjectileSpec.pierce): its numbers, how many things it has gone through,
   * and which (unit and obstacle ids; -1 the orb), so that each is hit once.
   */
  pierce: { count: number; damageLoss: number } | null;
  pierced: number;
  passed: number[];
  /** What crossing its owner's firewall makes of it (ProjectileSpec.kindled), or null; `kindled`: it has crossed one. */
  kindle: { radius?: number; onHit: OnHit } | null;
  kindled: boolean;
  /** Boosted by its owner's firewall it crossed (FirewallAbility.shotBoost), or null: added to every hit it lands. */
  boost?: ShotBoost | null;
  /** The radius it bursts in where it stops on something it hits (ProjectileSpec.splash); 0: it does not. */
  splash: number;
  /**
   * What the shot puts on an allied champion it passes through (ProjectileSpec.throughAlly), or null: it ignores
   * allies. `helped`: the allies it (or, for a volley that shares its targets, any shot of the volley) has already
   * passed through.
   */
  throughAlly: readonly StatusSpec[] | null;
  helped: number[];
  /**
   * The shots of one press, a champion's and the ones its doubles repeat (the `double` command), carry the same number,
   * -1 otherwise: of them, only the first to reach a target shoves it; `shoved` lists the targets one of them has.
   */
  shove: number;
  shoved: number[];
  /** A tongue (ProjectileAbility.tongue): what it swallows on its way and at its tip (mouth.ts). */
  tongue?: { allyRadius: number; allyHeal?: number };
  /**
   * A rider spat out by its owner (SpitAbility.companion): the health it has and the seconds it has left to ride.
   * Passing an allied champion, it settles on it; anything else that ends the shot spends it.
   */
  rider?: { hp: number; left: number };
  /** The shot is a line that reels its owner in to what it sticks to (ProjectileAbility.tether), or null. */
  tether: TetherSpec | null;
  /** Seconds an allied champion's running cooldowns jump forward when the shot passes through it (ProjectileAbility.allyCooldown); 0: none. */
  allyCooldown: number;
  /** Health an allied champion gets at once when the shot passes through it (ProjectileAbility.allyHeal); 0: none. */
  allyHeal: number;
  /** It ends on the first allied champion it gives something to, instead of flying on (ProjectileAbility.stopsOnAlly). */
  stopsOnAlly: boolean;
  /** Meters it jumps to a champion of the other side where it lands (ProjectileAbility.jump); 0: none. */
  jump: number;
  /** It goes on jumping where it lands (ProjectileAbility.jump.chain). */
  chain?: ChainSpec;
  /**
   * In the middle of such a jump: on its way to `to` (a unit's id, -1 the orb), there in `left` seconds, over everything
   * on the floor. It will be landing number `hit`; `struck` are the ones it has struck so far, the last one last.
   */
  hop?: { to: number; left: number; hit: number; struck: number[] };
  /** It has landed on somebody, or rung its owner's fork: for a shot of a tune (ProjectileAbility.melody), no miss. */
  sounded?: boolean;
  /**
   * A shot only allies catch (EncoreAbility), or null: the slot it was thrown from (never given back, and the one
   * whose cooldown is cut when there was nothing to give back) and that shorter cooldown. `enemyCooldown`: it hits
   * enemies too (EncoreAbility.onEnemy), and one that lands puts the slot on this cooldown.
   */
  encore: { slot: AbilitySlot; emptyCooldown: number; enemyCooldown?: number } | null;
  /**
   * Caught in orbit round a companion's well (the `well` command's orbit): the companion's id and the way
   * round it goes (1: the way its angle grows, -1 the other). Absent: it flies straight.
   */
  orbit?: { around: number; dir: 1 | -1 };
}

export interface GroundEffect {
  release?: number;
  id: number;
  owner: number;
  team: Team;
  x: number;
  z: number;
  radius: number;
  delay: number;
  t: number;
  onHit: OnHit;
  /** Speed at which enemies inside are dragged to the centre while the marker is on the ground. */
  drag: number;
  cratePush: number;
  falling: boolean;
  leaveZone: ZoneSpec | null;
  /** What it gives its own side's champions inside when it goes off, the caster included (GroundAoeAbility.allies), or null. */
  allies: GroundAoeAbility["allies"] | null;
  /** Seconds it hangs as a cloud once it has gone off (GroundAoeAbility.cloud), or 0. */
  cloud: number;
  abilityId: string;
}

/** Lingering hazard zone on the ground (boiling broth, chili sauce trail). */
export interface HazardZone {
  /** Remaining zone lifetime at which each enemy can next be affected. */
  nextContact?: Record<number, number>;
  id: number;
  owner: number;
  team: Team;
  x: number;
  z: number;
  radius: number;
  time: number;
  duration: number;
  tickInterval: number;
  onTick: OnHit;
  color: string;
  abilityId: string;
  /** What standing in it long enough does (ZoneSpec.sink), or null. */
  sink: { after: number; status: readonly StatusSpec[] } | null;
  /** For a zone that sinks: the units of the other side in it now, and for how long on end. */
  inside: { unit: number; time: number }[];
  /** For a zone that sinks: the units it has sunk already (once a zone). */
  sunk: number[];
}

export interface Obstacle {
  padFlight?: PadFlight;
  id: number;
  /** "wall": raised by an ability, stands for `temp` seconds; "furrow": cut by a fault line, the same. "bumper" and "spikes": the mechanics lab. */
  kind: ObstacleKind;
  shape: "circle" | "box";
  x: number;
  z: number;
  radius: number;
  halfWidth: number;
  halfDepth: number;
  /** Radians. */
  rot: number;
  alive: boolean;
  /** Health of what can be broken (crates, barrels, raised walls); 0 for what an arena is built of, which cannot. */
  hp: number;
  maxHp: number;
  homeX: number;
  homeZ: number;
  vx: number;
  vz: number;
  /** Champion that set the crate in motion (-1 = nobody) and its team. */
  pusher: number;
  pusherTeam: Team | -1;
  spin: number;
  /** Raised walls: seconds left to stand, the champion who raised it and the ability it came from. -1 / "" for the arena's own obstacles. */
  temp: number;
  owner: number;
  source: string;
  /**
   * A powder barrel (rules.barrel): `lit` once its health is down to `lightAt`; then its health burns away, and at 0
   * it blows up.
   */
  explosive: boolean;
  lit: boolean;
  inPortal: boolean;
  /** A hooked crate crossing the same rings as the shot continues rolling to its destination. */
  hookFold?: { enter: Vec2; exit: Vec2; target: Vec2; stop: number };
  /**
   * A furrow (FaultLineAbility) not open yet: seconds until it is (it is not `alive` meanwhile). It opens once the
   * shove of its shock has carried the bodies out of its line.
   */
  opens?: number;
  /** Put out by sudden death's void (hazards.ts), not broken: what turning sudden death off brings back. */
  voided?: boolean;
}

/**
 * A furrow cut by a fault line (FaultLineAbility): solid to bodies (walking, dashing, rolling, a slam), not to shots or
 * sight, and passed over by what flies or leaps. It cannot be broken.
 */
/** What an ability put on the field (a raised wall, a furrow, a stake): it stands for its time, and goes for good. */
export const raised = (o: Obstacle): boolean => o.source !== "";

/** Solid to what is on the ground only (OBSTACLES: `groundOnly`, a furrow): shots, lines and flights pass over it. */
export const groundOnly = (o: Obstacle): boolean => !!OBSTACLES[o.kind].groundOnly;
/**
 * What a shot goes over or through: a furrow (`groundOnly`), a hedge's leaves (`shotsPass`). A `line` that reels its
 * owner in (ProjectileAbility.tether) catches in the leaves: a hedge is tall, something to perch on.
 */
export const passesShots = (o: Obstacle, line = false): boolean => !!(OBSTACLES[o.kind].groundOnly || (OBSTACLES[o.kind].shotsPass && !line));


/** A push for shots (NovaAbility.deflect): around its owner, for `time`, enemy shots that come within `radius` are turned away. */
export interface Deflector {
  id: number;
  owner: number;
  team: Team;
  radius: number;
  time: number;
}

/**
 * A cloud left where a ground effect went off (GroundAoeAbility.cloud): it hangs `time` seconds more (of `duration`),
 * and whoever comes into it gets what the effect gave those inside as it went off, once each: an allied champion
 * `allies`, an enemy `onHit` (the orb too). `touched`: the ids of those it has given it to (those inside as it went off
 * too), -1 for the orb.
 */
export interface Cloud {
  release?: number;
  id: number;
  owner: number;
  team: Team;
  x: number;
  z: number;
  radius: number;
  time: number;
  duration: number;
  onHit: OnHit;
  allies: GroundAoeAbility["allies"] | null;
  touched: number[];
  abilityId: string;
}

/**
 * A wind round its owner (GustAbility): for `time` seconds more, enemies within `radius` of it are blown away from it
 * at `speed` m/s; `touched`: the ids of those it has put its `status` on already (once a gust).
 */
export interface Gust {
  id: number;
  owner: number;
  team: Team;
  radius: number;
  speed: number;
  time: number;
  duration: number;
  touched: number[];
  abilityId: string;
}

/**
 * A dome that slows what flies through it (SlowDomeAbility): enemy projectiles inside fly at `shotSpeed` of their
 * speed, and every `tickInterval` (`tick`: seconds to the next) it puts `status` on the enemy champions inside.
 */
export interface SlowDome {
  id: number;
  owner: number;
  team: Team;
  x: number;
  z: number;
  radius: number;
  time: number;
  duration: number;
  shotSpeed: number;
  tickInterval: number;
  tick: number;
  status: readonly StatusSpec[];
  abilityId: string;
}

/** A stripe of fire (FirewallAbility): (x, z) its middle, (ux, uz) along it. */
export interface Firewall {
  touched?: number[];
  /** What it puts on an allied champion the first time it touches it (FirewallAbility.allies). */
  allies?: readonly StatusSpec[];
  /** What its owner's shots that cross it add to every hit from then on (FirewallAbility.shotBoost). */
  shotBoost?: ShotBoost;
  id: number;
  owner: number;
  team: Team;
  x: number;
  z: number;
  ux: number;
  uz: number;
  halfLength: number;
  halfWidth: number;
  time: number;
  duration: number;
  tickInterval: number;
  onTick: OnHit;
  abilityId: string;
}

/** A Colosseum: while it stands, slams inside its radius hit harder. */
export interface ArenaZone {
  id: number;
  owner: number;
  x: number;
  z: number;
  radius: number;
  time: number;
  slamMultiplier: number;
}

/** A gravity well opened by an ability: swallows the other team's projectiles. */
export interface GravityWell {
  id: number;
  owner: number;
  team: Team;
  x: number;
  z: number;
  radius: number;
  time: number;
  abilityId: string;
  /** It gives back what it swallowed when it closes (GravityWellAbility.returns): the shots it holds, as they went in. */
  returns: boolean;
  kept: Projectile[];
  /** What it swallows goes on out of its owner's gate pair, when one is open (GravityWellAbility.throughGate). */
  throughGate: boolean;
}

/**
 * A gate pair a champion's companion holds (the `gate` command): a two-way portal like a layout's own (PortalDef; the
 * rules are surfaces.ts's). `a`: the ring under the companion; `b`: the ring where its owner stood when it was sent.
 * `open`: the companion hangs over `a` and the pair takes what enters it; until then (the companion is on its way)
 * the rings are only marked on the floor.
 */
export interface Gate {
  id: number;
  /** The champion whose companion holds it. */
  owner: number;
  team: Team;
  a: Vec2;
  b: Vec2;
  radius: number;
  open: boolean;
}

/**
 * A crease waiting out its delay (FoldOverAbility): through (x, z), along the unit vector (ux, uz), its far side (the
 * one that folds over) toward the unit vector (nx, nz).
 */
export interface FoldLine {
  id: number;
  owner: number;
  team: Team;
  x: number;
  z: number;
  ux: number;
  uz: number;
  nx: number;
  nz: number;
  halfLength: number;
  depth: number;
  delay: number;
  t: number;
  onHit: OnHit;
  abilityId: string;
}

export interface Orb {
  padFlight?: PadFlight;
  alive: boolean;
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  nextAt: number;
  lastHitter: number;
  /** Sliding after a shove or a pull (rules.orbPush), m/s. */
  vx: number;
  vz: number;
  /** Champion credited for what the sliding orb rams, and its team (-1: nobody). */
  pusher: number;
  pusherTeam: number;
  /** Thrown over this champion (OnHit.knockback.over): it slides through them as a thrown body does, until it stops; -1 none. */
  through: number;
  /**
   * Seconds until a firewall's stripe and a burning zone tick on it again, as on a unit (Unit.fireTick, hazardTick):
   * the orb takes what an enemy would, from either side's zones.
   */
  fireTick: number;
  hazardTick: number;
  /**
   * A damage-over-time status (burn) it carries, as a unit would (StatusDef.periodic "damage"): `amount` a second for
   * `time` more seconds, a tick every `tick` seconds, credited to `source`. The orb has no other status.
   */
  burn: OrbBurn | null;
}

export interface OrbBurn {
  id: StatusId;
  amount: number;
  time: number;
  tick: number;
  source: number;
}

/** The orb is in somebody's mouth (a tongue's catch, or a Big Gulp): not `alive`, and not due back either until it is let out. */
export const orbHeld = (state: MatchState): boolean =>
  champions(state).some((u) => u.mouth?.content.kind === "orb" || (u.mouth?.content.kind === "gulp" && u.mouth.content.orb));

/** The orb back at the centre, at rest. */
export function resetOrbMotion(orb: Orb): void {
  delete orb.padFlight;
  orb.x = orb.z = 0;
  orb.vx = orb.vz = 0;
  orb.pusher = orb.pusherTeam = orb.through = -1;
  orb.fireTick = orb.hazardTick = 0;
  orb.burn = null;
}

/** A shard of the layout (ShardDef, rules.shards): lying there to be taken, or due back when the round clock passes `nextAt`. */
export interface Shard {
  id: number;
  kind: ShardKind;
  x: number;
  z: number;
  alive: boolean;
  nextAt: number;
}

/**
 * A fallen champion's essence (rules.essence): it lies where `from` died, for its team-mates of `team` to take, with
 * `energy` in it (the fallen's, rounded up to a step) and the rule's health.
 */
export interface Essence {
  id: number;
  team: Team;
  from: number;
  energy: number;
  x: number;
  z: number;
}

export type RiftPhase = "dormant" | "warn" | "erupt";

/** A rift of the layout (RiftDef) and where it is in its cycle: dormant → warn → erupt → dormant, for the whole round. */
export interface Rift {
  id: number;
  /** Polyline of the crack. */
  points: Vec2[];
  phase: RiftPhase;
  /** Seconds left in the phase, and the phase's full length (for telegraph progress). */
  time: number;
  total: number;
}

/** A move a bot will make from this tick on, until the next one (botWalk.ts). */
export interface PlannedMove extends Vec2 {
  from: number;
}

export interface BotState {
  think: number;
  strafe: 1 | -1;
  strafeTime: number;
  /** The turn it is walking to round what hides the enemy, and the seconds until it looks for the way again (bot.ts `wayTo`). */
  way?: { x: number; z: number; time: number };
  dodgeX: number;
  dodgeZ: number;
  dodgeTime: number;
  aimError: number;
  /** The enemy whose walk the bot follows (-1: none yet), and its velocity as the bot has made it out (bot.ts `trackEnemy`). */
  trackId: number;
  trackVx: number;
  trackVz: number;
  /** Projectile ids already evaluated for dodging. */
  seen: number[];
  castSeen: boolean;
  /** Where the enemy was last seen, and for how long it has been out of sight (fog of war). */
  lastX: number;
  lastZ: number;
  lost: number;
  /**
   * Facing an enemy with doubles out (the `double` command), a bot cannot tell which is real: the unit it takes for
   * the enemy (-1: nothing picked), and the doubles it saw when it picked (it picks again when they change).
   */
  doublePick: number;
  doubleKey: string;
  /** The ring place a bot's hall of mirrors is aimed at while it winds up (MirrorsAbility). */
  mirrorPlace: number;
  /** Jinxed: the bot has noticed it, and whether it holds its abilities until the jinx is off (rolled once a jinx). */
  jinxSeen: boolean;
  jinxHold: boolean;
  /**
   * The enemy holds a stance that turns a direct blow (a parry, an open maw): the bot has noticed it, and whether it
   * holds its blows until the stance is over (rolled once a stance).
   */
  parrySeen: boolean;
  parryHold: boolean;
  /** The enemy it goes for (a unit id, -1: none yet): in a team fight it does not change its mind over half a metre (botMind.ts `pickFoe`). */
  foe: number;
  /** Trading, going for the kill, or backing off for a moment (botMind.ts `takeStance`): for how long still, and how long before it may back off again. */
  stance: "trade" | "finish" | "backOff";
  stanceTime: number;
  stanceRest: number;
  /** The way it runs from an enemy on top of it, and the seconds before it looks for another (botMind.ts `kiteWay`). */
  kiteX: number;
  kiteZ: number;
  kiteTime: number;
  /** Seconds it has watched the enemy's wind-up: it answers one only after its reaction time. */
  castFor: number;
  /** This wind-up of its own is a feint (called off to draw the enemy's answer); seconds before it feints again. */
  feint: boolean;
  feintRest: number;
  /** Something on the arena is worth a shot (botMind.ts `trickShot`): the bot has noticed, and whether it takes it (rolled once a chance). */
  trickSeen: boolean;
  trick: boolean;
}

/**
 * The Press's two moving walls (ArenaLayout.press, press.ts): where they stand, where the step under way takes them,
 * and what they have struck in it.
 */
export interface PressState {
  /** The layout's next step to begin (an index into its steps). */
  step: number;
  /** How far from the centre each of the two moving walls stands now, and where the step under way takes it. */
  half: number;
  target: number;
  /** Seconds of the step's warning left before the walls move toward `target`; 0 while they move or stand. */
  warn: number;
  /** Units the walls have struck in the step under way: each once a step. */
  struck: number[];
}

export interface MatchState {
  config: MatchConfig;
  tuning: Tuning;
  tick: number;
  phase: Phase;
  /** Seconds left in countdown / roundEnd. */
  phaseTime: number;
  lastCount: number;
  round: number;
  score: [number, number];
  /** Seconds of fighting in this round. */
  roundTime: number;
  winner: Team | -1;
  units: Unit[];
  projectiles: Projectile[];
  grounds: GroundEffect[];
  /** Traps on the floor (TrapAbility). */
  traps: Trap[];
  zones: HazardZone[];
  obstacles: Obstacle[];
  orb: Orb;
  /** Round-clock deadline per pad. Keep the last firing time for the piston stroke. */
  padTimers: Record<number, { fireAt: number; fired: boolean }>;
  /**
   * Sudden death: the safe zone's radius, and the void's (`zoneRadius` + the content's gap: beyond it the arena is gone).
   * Both are the wall's reach while it has not started.
   */
  suddenDeath: { active: boolean; startedAt: number; zoneRadius: number; voidRadius: number };
  /** The Press's moving walls (press.ts, ADR 0044); null on every other arena. */
  press: PressState | null;
  /** Round time of the last drum strike, shared by both drums. Remember contacts across snapshots. */
  echo: { at: number; dir: -1 | 1; source: number; hit: number[]; orb: boolean } | null;
  rifts: Rift[];
  shards: Shard[];
  /** Essences of the fallen, lying to be taken (objectives.ts). */
  essences: Essence[];
  arenas: ArenaZone[];
  wells: GravityWell[];
  firewalls: Firewall[];
  deflectors: Deflector[];
  clouds: Cloud[];
  gusts: Gust[];
  /** Gate pairs held by companions (the `gate` command), and creases waiting to fold over (FoldOverAbility). */
  gates: Gate[];
  folds: FoldLine[];
  domes: SlowDome[];
  /** Spheres of blood on their way to friends (spheres.ts). */
  spheres: Sphere[];
  /** Bot scratch data, by player slot. */
  bots: BotState[];
  /** With `config.botsWalkAhead`: each bot's moves decided and not yet made, after the one it makes, by player slot (none: a player's). */
  botWalks?: PlannedMove[][];
  /** The match score, counted from every tick's events (stats.ts). */
  stats: MatchStats;
  /**
   * `lab`: the mechanics lab layout is on (training only; always false in a match). `freeCooldowns`: every button but the
   * basic attack is ready again at the start of every tick (the basic attack keeps its cooldown and its drum);
   * `freeEnergy`: the energy bar is always full. `dummyMoves`: the dummy strafes; `dummyAttacks`: it shoots at the
   * player within its reach.
   */
  training: { dummyMoves: boolean; dummyAttacks: boolean; dummyDir: 1 | -1; dummyTime: number; lab: boolean; freeCooldowns: boolean; freeEnergy: boolean };
  nextId: number;
  rng: number;
}

const DEG = Math.PI / 180;

export const newBotState = (): BotState => ({
  think: 0,
  strafe: 1,
  strafeTime: 1,
  dodgeX: 0,
  dodgeZ: 0,
  dodgeTime: 0,
  aimError: 0,
  trackId: -1,
  trackVx: 0,
  trackVz: 0,
  seen: [],
  castSeen: false,
  lastX: 0,
  lastZ: 0,
  lost: 0,
  doublePick: -1,
  doubleKey: "",
  mirrorPlace: 0,
  jinxSeen: false,
  jinxHold: false,
  parrySeen: false,
  parryHold: false,
  foe: -1,
  stance: "trade",
  stanceTime: 0,
  stanceRest: 0,
  kiteX: 0,
  kiteZ: 0,
  kiteTime: 0,
  castFor: 0,
  feint: false,
  feintRest: 0,
  trickSeen: false,
  trick: false,
});

const zeroCooldowns = (): Record<AbilitySlot, number> =>
  Object.fromEntries(ABILITY_SLOTS.map((s) => [s, 0])) as Record<AbilitySlot, number>;

/** Where a companion idles: beside and slightly behind its owner. */
export function followPoint(owner: ChampionUnit): Vec2 {
  const def = getChampion(owner.champion).companion;
  const a = owner.face + (def ? def.follow.angleDeg * DEG : 0);
  const d = def ? def.follow.distance : 0;
  return { x: owner.x + Math.sin(a) * d, z: owner.z + Math.cos(a) * d };
}

export function resetChampion(u: ChampionUnit, x: number, z: number, face: number): void {
  const { stats, abilities } = getChampion(u.champion);
  if (abilities.primary?.kind === "projectile" && abilities.primary.needle) u.sewing = { pins: [] };
  else delete u.sewing;
  delete u.cover;
  delete u.dawn;
  delete u.gaveBack;
  delete u.unarmed;
  Object.assign(u, {
    x,
    z,
    vx: 0,
    vz: 0,
    mvx: 0,
    mvz: 0,
    face,
    hp: stats.hp,
    maxHp: stats.hp,
    radius: stats.radius,
    dead: false,
    status: {},
    forced: null,
    hazardTick: 0,
    fireTick: 0,
    revealUntil: 0,
    inPortal: false,
    inside: -1,
    energy: rules.energy.start,
    healCap: stats.hp,
    cooldowns: zeroCooldowns(),
    exCooldowns: zeroCooldowns(),
    spent: zeroCooldowns(),
    chargeLocks: undefined,
    ex: [],
    move: { x: 0, z: 0 },
    aim: { x: x + Math.sin(face), z: z + Math.cos(face) },
    held: [],
    chargeShare: 1,
    buffer: [],
    cast: null,
    recovery: 0,
    cancelLock: 0,
    channel: null,
    leap: null,
    dash: null,
    scurry: null,
    brace: null,
    roll: null,
    retaliate: { pending: false, timer: 0 },
    burst: null,
    yank: null,
    heave: null,
    ammo: magazineOf(u.champion)?.rounds ?? 0,
    ammoIdle: 0,
    weapon: { chain: 0, idle: 0, charge: 0, power: null },
    zoneTick: 0,
    riftTick: 0,
    fakeOut: null,
    mirrors: 0,
    reappear: null,
    castAt: { x, z },
    lastHurtAt: -1e9,
    deadTime: 0,
    mouth: null,
    maw: null,
    melt: null,
    hide: null,
    possess: null,
    vein: null,
    blood: { charges: 0, time: 0 },
    perch: null,
    reel: null,
    recast: null,
    streak: { target: -1, count: 0, tick: 0 },
    melody: { hits: 0, time: 0 },
    whistle: null,
    recent: [],
    past: [],
  } satisfies Partial<ChampionUnit>);
}

/** Puts a companion beside its owner with full health, ready for a command. `away`: not on the field (see CompanionUnit). */
export function resetCompanion(c: CompanionUnit, owner: ChampionUnit, away = false): void {
  delete c.padFlight;
  const def = getChampion(owner.champion).companion!;
  const p = followPoint(owner);
  Object.assign(c, {
    x: p.x,
    z: p.z,
    vx: 0,
    vz: 0,
    face: owner.face,
    hp: def.hp,
    maxHp: def.hp,
    radius: def.radius,
    dead: away,
    status: {},
    forced: null,
    hazardTick: 0,
    fireTick: 0,
    revealUntil: 0,
    inPortal: false,
    inside: -1,
    respawn: 0,
    mode: "go",
    modeTime: 0,
    tx: p.x,
    tz: p.z,
    attackTimer: 0,
    target: -1,
    slideTime: 0,
    slideDir: 1,
    riftTick: 0,
    rollX: 0,
    rollZ: 0,
    travel: 0,
    bounces: 0,
    rolledOver: [],
    coverLeft: -1,
    kickSpeed: 0,
    armLeft: 0,
    light: 0,
    caughtDiscs: undefined,
    sips: undefined,
    charged: false,
    pinned: false,
    run: 0,
    chargeHold: null,
    echo: 0,
    ringed: [],
    letGo: [],
    ringLock: 0,
    flight: null,
  } satisfies Partial<CompanionUnit>);
}

/** The obstacles of a layout as they stand at the start of a round. */
export function buildObstacles(defs: readonly ObstacleDef[], nextId: () => number): Obstacle[] {
  return defs.map((o) => {
    // A def laid out as a box says its half sizes; one with health says its health (a kind that breaks: OBSTACLES).
    const box = "halfWidth" in o;
    const base: Obstacle = {
      id: nextId(),
      kind: o.kind,
      shape: box ? "box" : "circle",
      x: o.x,
      z: o.z,
      radius: 0,
      halfWidth: 0,
      halfDepth: 0,
      rot: 0,
      alive: true,
      hp: 0,
      maxHp: 0,
      homeX: o.x,
      homeZ: o.z,
      vx: 0,
      vz: 0,
      pusher: -1,
      pusherTeam: -1,
      spin: 0,
      temp: -1,
      owner: -1,
      source: "",
      explosive: o.kind === "crate" && !!o.explosive,
      lit: false,
      inPortal: false,
    };
    if (box) {
      base.halfWidth = o.halfWidth;
      base.halfDepth = o.halfDepth;
      base.rot = o.rotDeg * DEG;
      base.radius = Math.hypot(o.halfWidth, o.halfDepth);
    } else base.radius = o.radius;
    // Wood has health (crates, barrels, wooden barriers); stone and concrete stand for the whole match (combat.ts).
    if ("hp" in o) base.hp = base.maxHp = o.hp;
    return base;
  });
}

export function createMatch(config: MatchConfig): MatchState {
  let id = 0;
  const nextId = () => ++id;
  if (config.mode === "training") {
    // The player and an opponent, and the range's ally dummy if it is asked for (slot 2: the player's team).
    const ally = config.players[2];
    if (config.players.length > 3 || config.players.length < 2 || (ally && ally.controller !== "dummy")) throw new Error("The training range is for two, and an ally dummy");
  } else if (![2, 4, 6].includes(config.players.length)) throw new Error("A match needs two, four or six players");
  const units: Unit[] = [];
  const champs: ChampionUnit[] = [];
  config.players.forEach((setup, slot) => {
    getChampion(setup.champion); // throws on an unknown id
    const u = { id: nextId(), kind: "champion", team: teamOfSlot(slot), slot, champion: setup.champion, controller: setup.controller, companion: -1 } as ChampionUnit;
    resetChampion(u, 0, 0, 0);
    champs.push(u);
    units.push(u);
  });
  for (const owner of champs) {
    const def = getChampion(owner.champion).companion;
    if (!def) continue;
    const c = { id: nextId(), kind: "companion", team: owner.team, def: def.id, owner: owner.id } as CompanionUnit;
    resetCompanion(c, owner, true);
    owner.companion = c.id;
    units.push(c);
    // A kit of doubles keeps units ready for the ones its other buttons make (the `double` command's `spares`).
    for (let k = 0; def.command.kind === "double" && k < def.command.spares; k++) {
      const spare = { id: nextId(), kind: "companion", team: owner.team, def: def.id, owner: owner.id } as CompanionUnit;
      resetCompanion(spare, owner, true);
      units.push(spare);
    }
  }
  // A champion whose kit raises an effigy owns a unit for it too, off the field until it is raised (ADR 0033).
  for (const owner of champs) {
    if (!effigyAbilityOf(owner.champion)) continue;
    const c = { id: nextId(), kind: "companion", team: owner.team, def: EFFIGY, owner: owner.id } as CompanionUnit;
    resetCompanion(c, owner, true);
    units.push(c);
  }
  // The lab stands only where it fits: on a narrower arena the range opens on the arena itself.
  const lab = config.mode === "training" && !!config.lab && labFits(groundOf(config).shape ?? { kind: "circle", radius: arena.radius });
  const layout: LayoutId = lab ? "lab" : groundIdOf(config);
  const obstacles = buildObstacles(layoutObstacles(layout), nextId);
  const state: MatchState = {
    config,
    tuning: { ...defaultTuning, ...config.tuning },
    tick: 0,
    phase: "countdown",
    phaseTime: 0,
    lastCount: 0,
    round: 1,
    score: [0, 0],
    roundTime: 0,
    winner: -1,
    units,
    projectiles: [],
    grounds: [],
    traps: [],
    zones: [],
    obstacles,
    orb: { alive: false, x: 0, z: 0, radius: arena.orb.radius, hp: 0, maxHp: orbHp(config.players.length), nextAt: arena.orb.spawnAt, lastHitter: -1, vx: 0, vz: 0, pusher: -1, pusherTeam: -1, through: -1, fireTick: 0, hazardTick: 0, burn: null },
    suddenDeath: { active: false, startedAt: 0, zoneRadius: arena.radius, voidRadius: arena.radius },
    press: null,
    padTimers: {},
    echo: null,
    rifts: [],
    shards: [],
    essences: [],
    arenas: [],
    wells: [],
    firewalls: [],
    deflectors: [],
    clouds: [],
    gusts: [],
    gates: [],
    folds: [],
    domes: [],
    spheres: [],
    bots: config.players.map(() => newBotState()),
    ...(config.botsWalkAhead ? { botWalks: config.players.map(() => []) } : {}),
    stats: createStats({ units }),
    training: { dummyMoves: false, dummyAttacks: false, dummyDir: 1, dummyTime: training.dummy.strafeInterval, lab, freeCooldowns: false, freeEnergy: false },
    nextId: id + 1,
    rng: config.seed >>> 0,
  };
  startRound(state);
  return state;
}

/** Where a dummy of the training range stands: the one across at its post, an ally dummy at its own. */
export const dummyPost = (u: { team: Team }): { x: number; z: number } => (u.team === 1 ? training.dummy.spawn : training.dummy.allySpawn);

/** Resets everything that does not carry over between rounds. */
export function startRound(state: MatchState): void {
  const isTraining = state.config.mode === "training";
  state.projectiles = [];
  state.grounds = [];
  state.traps = [];
  state.zones = [];
  // The layout's rifts, quiet until their first warning is due.
  state.rifts = layoutRifts(layoutIdOf(state)).map((def) => ({
    id: state.nextId++,
    points: def.points.map((p) => ({ x: p.x, z: p.z })),
    phase: "dormant",
    time: def.delay,
    total: def.delay,
  }));
  state.essences = [];
  // The layout's shards, none of them out yet.
  state.shards = layoutShards(layoutIdOf(state)).map((def) => ({ id: state.nextId++, kind: def.kind, x: def.x, z: def.z, alive: false, nextAt: rules.shards.firstAt }));
  const all = champions(state);
  for (const u of all) {
    const spawn = isTraining && u.controller === "dummy" ? dummyPost(u) : spawnsOf(state)[u.team];
    // Team-mates stand side by side, across the way to the middle: along x where the teams start at +z and -z, along
    // z where they start at the two ends of a street.
    // (A dummy of the range stands at its post, out of the line.)
    const atPost = isTraining && u.controller === "dummy";
    const mates = all.filter((m) => m.team === u.team && !(isTraining && m.controller === "dummy"));
    const offset = atPost ? 0 : (mates.indexOf(u) - (mates.length - 1) / 2) * arena.spawnSpread;
    const along = Math.abs(spawn.x) > Math.abs(spawn.z);
    // Everyone looks at the middle (team 0 from +z toward -z on the arenas whose teams start across it; `|| 0`
    // keeps that facing exactly π, not the -π a negative zero would give).
    const facing = spawn.x === 0 && spawn.z === 0 ? (u.team === 0 ? Math.PI : 0) : Math.atan2(-spawn.x || 0, -spawn.z);
    resetChampion(u, spawn.x + (along ? 0 : offset), spawn.z + (along ? offset : 0), atPost ? 0 : facing);
  }
  for (const u of state.units) {
    if (u.kind !== "companion") continue;
    const owner = state.units.find((o) => o.id === u.owner) as ChampionUnit;
    resetCompanion(u, owner, true);
  }
  // Walls raised during the round are gone.
  state.obstacles = state.obstacles.filter((o) => !raised(o));
  state.arenas = [];
  state.wells = [];
  state.firewalls = [];
  state.deflectors = [];
  state.clouds = [];
  state.gusts = [];
  state.gates = [];
  state.folds = [];
  state.domes = [];
  state.spheres = [];
  for (const o of state.obstacles) {
    delete o.padFlight;
    o.alive = true;
    o.voided = false;
    o.hp = o.maxHp;
    o.x = o.homeX;
    o.z = o.homeZ;
    o.vx = o.vz = 0;
    o.pusher = -1;
    o.pusherTeam = -1;
    o.lit = false;
    o.inPortal = false;
    o.hookFold = undefined;
    o.spin = (o.homeX * 7 + o.homeZ * 3) % (Math.PI * 2);
  }
  state.orb.alive = false;
  state.orb.hp = 0;
  state.orb.nextAt = arena.orb.spawnAt;
  state.orb.lastHitter = -1;
  resetOrbMotion(state.orb);
  state.padTimers = {};
  state.echo = null;
  state.press = restingPress(arenaOf(state));
  const reach = wallReach(arenaOutline(state));
  state.suddenDeath = { active: false, startedAt: 0, zoneRadius: reach, voidRadius: reach };
  state.bots = state.config.players.map(() => newBotState());
  state.roundTime = 0;
  state.lastCount = 0;
  if (isTraining) {
    state.phase = "fight";
    state.phaseTime = 0;
  } else {
    state.phase = "countdown";
    state.phaseTime = rules.countdown;
  }
}

// ---------- lookups ----------

export const unitById = (state: MatchState, id: number): Unit | undefined => state.units.find((u) => u.id === id);

export const championById = (state: MatchState, id: number): ChampionUnit | undefined => {
  const u = unitById(state, id);
  return u && u.kind === "champion" ? u : undefined;
};

export const champions = (state: MatchState): ChampionUnit[] => state.units.filter((u): u is ChampionUnit => u.kind === "champion");

/**
 * Whom a button aimed at a friend picks (Battlerite's smart targeting): of the champions of the caster's side on the
 * field within `range` of it, the caster included (it is an ally of its own), the one nearest `aim`. The caster when
 * nobody else is nearer, so alone it is always the caster.
 */
export function allyNearCursor(state: MatchState, caster: ChampionUnit, aim: Vec2, range: number): ChampionUnit {
  let best = caster;
  let bestD = Math.hypot(caster.x - aim.x, caster.z - aim.z);
  for (const t of champions(state)) {
    if (t === caster || t.team !== caster.team || !onField(t) || Math.hypot(t.x - caster.x, t.z - caster.z) > range) continue;
    const d = Math.hypot(t.x - aim.x, t.z - aim.z);
    if (d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/** The first champion of a team: in a duel, the only one. */
export const championOfTeam = (state: MatchState, team: Team): ChampionUnit =>
  state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.team === team)!;

/** A stationary jump during a cast. Interrupting the cast immediately returns the caster to the floor. */
export function airborneCast(u: Unit): boolean {
  if (u.kind !== "champion" || !u.cast || u.cast.total <= 0 || u.cast.time <= 0) return false;
  const a = abilityOf(u, u.cast.slot);
  return a?.kind === "faultLine" && u.cast.time <= u.cast.total * (1 - a.takeoffShare);
}

/**
 * In the air of a jump, from the take-off to the landing: a leap of its own, a jump back, a counter's vault, a throw by an
 * ally, a jump pad's (all of them `leap`), or a jump during a cast. Nothing reaches it there (ADR 0067, immaterial.ts).
 * Not a champion an enemy throws or lifts (`forced`), nor one up on a perch or floating, which can still be shot.
 */
export const isJumping = (u: Unit): boolean => u.kind === "champion" && (!!u.leap || airborneCast(u));

export function spotlightBlink(u: ChampionUnit) {
  const slot = u.cast?.slot ?? u.reappear?.slot;
  const a = slot && abilityOf(u, slot);
  return a?.kind === "blink" && a.spotlight ? a : undefined;
}

/** Opacity during a spotlight blink. Zero means the body and its overhead UI are absent. */
export function spotlightOpacity(u: ChampionUnit): number {
  const a = spotlightBlink(u);
  if (!a || u.dead) return 1;
  if (u.cast) {
    const fade = u.cast.total - a.spotlight!.hidden;
    return u.cast.total - u.cast.time >= fade - 1e-9 ? 0 : 1 - (u.cast.total - u.cast.time) / fade;
  }
  return Math.max(0, 1 - u.reappear!.time / a.immaterial!.after!);
}

function absentInSpotlight(u: ChampionUnit): boolean {
  const beam = spotlightBlink(u)?.spotlight;
  return !!beam && (!u.cast || u.cast.time <= beam.hidden + 1e-9);
}

/**
 * Off the ground: in the arc of a leap, floating, or up on a perch; or inside another unit (UnitBase.inside), which
 * stands on nothing. Rifts and sliding crates pass under such a unit, and it takes no shard.
 */
export const offGround = (u: Unit): boolean =>
  u.inside >= 0 || (u.kind === "champion" && (isJumping(u) || absentInSpotlight(u) || (u.status.hover?.time ?? 0) > 0 || (u.status.perch?.time ?? 0) > 0));

/** Units that ground hazards and rifts ignore right now: leaping/floating champions or flying companions. */
export function isAirborne(state: MatchState, u: Unit): boolean {
  if (u.kind === "champion" || u.inside >= 0) return offGround(u);
  if (u.padFlight) return true;
  const owner = championById(state, u.owner);
  return !!owner && !!getChampion(owner.champion).companion?.flying;
}

export const championOfSlot = (state: MatchState, slot: number): ChampionUnit =>
  state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.slot === slot)!;

export const companionOf = (state: MatchState, owner: ChampionUnit): CompanionUnit | undefined => {
  const u = owner.companion >= 0 ? unitById(state, owner.companion) : undefined;
  return u && u.kind === "companion" ? u : undefined;
};

/** Spendable levels, shared by ground hits, bot aim and the orbiting moths. */
export function lanternCharges(pet: CompanionUnit, cmd: Extract<CompanionDef["command"], { kind: "lantern" }>, area?: { x: number; z: number; radius: number }): number {
  if (!onField(pet) || pet.mode !== "lantern" || cmd.feed.light <= 0) return 0;
  if (area && Math.hypot(pet.x - area.x, pet.z - area.z) >= area.radius + pet.radius) return 0;
  return Math.max(0, Math.round((pet.light - cmd.light.base) / cmd.feed.light));
}

/** A double of its owner's (the `double` companion command): the Double itself, a still image, a copy of a hall of mirrors. */
export function isDouble(state: MatchState, u: Unit | undefined): boolean {
  if (u?.kind !== "companion") return false;
  const owner = championById(state, u.owner);
  return !!owner && getChampion(owner.champion).companion?.command.kind === "double";
}

/** The champion's doubles that are on the field. */
export const doublesOf = (state: MatchState, owner: ChampionUnit): CompanionUnit[] =>
  state.units.filter((u): u is CompanionUnit => u.kind === "companion" && u.owner === owner.id && !u.dead && isDouble(state, u));

/** A champion, or what passes for one: a double. What hunts champions by itself (a hound, a mine) is fooled by it. */
export const seemsChampion = (state: MatchState, u: Unit): boolean => u.kind === "champion" || isDouble(state, u);

/** The unit a champion's effigy is (on the field or not), if its kit raises one. */
export const effigyOf = (state: MatchState, owner: ChampionUnit): CompanionUnit | undefined =>
  state.units.find((u): u is CompanionUnit => u.kind === "companion" && u.def === EFFIGY && u.owner === owner.id);

/** Living enemy champions and companions of `team` that are on the field (not inside another unit). */
export const enemiesOf = (state: MatchState, team: Team): Unit[] => state.units.filter((u) => u.team !== team && onField(u));

/** The champion that gets credit for what a unit does (a companion's owner, or the champion itself). */
export const creditOf = (state: MatchState, u: Unit | undefined): ChampionUnit | undefined =>
  !u ? undefined : u.kind === "champion" ? u : championById(state, u.owner);

/** Share of a full charge (0..1) a hold has reached: `time` is the charge's seconds to full (already scaled by tuning). */
export const chargeShareOf = (hold: ChargeHold, time: number): number => (time > 0 ? Math.min(1, hold.held / time) : 1);

/**
 * One tick of a key held to charge: the hold grows while the key is down, until its full `time`; once let go it stops
 * for good (pressing again is another press). Returns whether it is still charging.
 */
export function holdCharge(hold: ChargeHold, keyDown: boolean, time: number, dt: number): boolean {
  if (!hold.released) {
    if (keyDown) {
      // Avoid an extra tick when a whole number of steps adds up just below the duration.
      hold.held += dt;
      if (hold.held >= time - 1e-9) hold.held = time;
    } else hold.released = true;
  }
  return !hold.released && hold.held < time;
}
