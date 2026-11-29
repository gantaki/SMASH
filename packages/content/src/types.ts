// Units: meters, seconds, meters/second. Angles in degrees. Colors are "#rrggbb".
// Everything here is plain data: adding a champion, ability or companion is a data change.
// New *mechanics* need a new `kind` here plus one behaviour in packages/sim/src/abilities.ts.
// Status effects (stun, slow, burn, shield, ...) are described in ./statuses.ts.

import type { StatusSpec } from "./statuses.ts";

export type AbilitySlot = "primary" | "secondary" | "mobility" | "q" | "e" | "companion" | "ultimate";

export const ABILITY_SLOTS: readonly AbilitySlot[] = ["primary", "secondary", "mobility", "q", "e", "companion", "ultimate"];

/**
 * Kit template every champion follows (keeps champions comparable and readable for opponents):
 * primary = spammable basic attack · secondary = heavier skill-shot on a cooldown · mobility = escape / gap closer
 * q = defence · e = strike or control · companion = summons the companion for one command · ultimate = costs full energy.
 */
export const SLOT_ROLES: Record<AbilitySlot, string> = {
  primary: "basic attack",
  secondary: "skill-shot",
  mobility: "mobility",
  q: "defence",
  e: "strike",
  companion: "companion command",
  ultimate: "ultimate",
};

/** What happens to a target that gets hit. All fields are optional except damage. */
export interface OnHit {
  damage: number;
  /** Status effects put on the target (statuses.ts), e.g. `[{ id: "stun", duration: 0.5 }]`. Only if the hit lands. */
  status?: readonly StatusSpec[];
  /** Drags the target toward the source, stopping `stopDistance` away. */
  pull?: { stopDistance: number; duration: number };
  /**
   * Pushes the target away. Hitting an obstacle or the arena wall on the way is a slam (see rules.slam);
   * sliding over a hole in the floor or out through a broken wall is a fall into the abyss.
   */
  knockback?: { distance: number; duration: number; slamStun?: number; slamDamage?: number };
  /**
   * A mark that stacks on the target (one per hit, up to `maxStacks`, refreshed to `duration` by each hit). The next
   * blow from the same champion that carries no mark of its own (another ability, a crate they sent) spends every
   * stack for `burstDamage` each, on top of that blow's damage. Burns, zones and slams do not spend them.
   */
  mark?: { maxStacks: number; duration: number; burstDamage: number };
  /**
   * Quills left stuck in the target: this many stacks of the source champion's `barbs` (Champion.barbs) are added
   * (status `quills`). The next slam the same champion causes drives them in and spends them all.
   */
  barbs?: number;
}

/** How a projectile looks; the client turns this into meshes and particles. */
export interface ProjectileVisual {
  core: string;
  glow: string;
  /** Core radius in meters (the glow is drawn larger). */
  size: number;
  heavy?: boolean;
  /**
   * "quill": drawn as a quill flying point first instead of a glowing ball, with no halo: a long tip in `glow` on a short
   * root in `core`, `size` its thickest radius and `length` its length in meters.
   * "prop": drawn as a model cut from the champion's own (`prop`: assets/characters/<prop>.glb, made by
   * tools/characters/extract_prop.py), spinning flat as it flies, `size` its length in meters; no halo, no trail.
   */
  shape?: "quill" | "prop";
  length?: number;
  /** The model a "prop" shape is drawn as. */
  prop?: string;
}

export interface ProjectileSpec {
  speed: number;
  range: number;
  radius: number;
  onHit: OnHit;
  visual: ProjectileVisual;
  /** Speed added to a crate it hits. */
  cratePush?: number;
  /**
   * Times it bounces off walls, pillars, barriers and the arena wall instead of stopping there (a bounce does not
   * damage what it bounces off; crates, the orb and units are hit as usual). Its range keeps counting.
   */
  ricochet?: number;
  /** Flies on through the units it hits (each is hit once); obstacles still stop it. */
  pierce?: boolean;
  /**
   * Damage to the wall, obstacle or section of the arena wall that stops it, when that is not the damage of its hit
   * (a volley of many shots would otherwise open the wall behind the very enemy it is about to throw into it).
   */
  structureDamage?: number;
}

/**
 * Several projectiles from one shot, `spreadDeg` apart, laid out around the direction of the aim (one of them flies
 * along it; with an even count the extra one is on one side). `count` × `spreadDeg` = 360 is a ring all round.
 */
export interface FanSpec {
  count: number;
  spreadDeg: number;
  /** A unit is hit by one projectile of the volley at most; the rest fly through it. Without it every one that touches hits. */
  onePerTarget?: boolean;
}

/** Sound ids resolved by the client (apps/client/src/audio). */
export interface AbilitySfx {
  cast?: string;
  fire?: string;
  hit?: string;
}

/**
 * Spine effect ids resolved by the client (apps/client/src/game/render/vfx/spineManifest.ts). Without one the client
 * draws plain particles.
 * - `fire`: when the ability goes off, at the caster (a blink: where it leaves from);
 * - `hit`: where it lands (a target struck, a projectile's end, a leap's landing, a blink's arrival, a delayed area
 *   going off, a stance that was struck);
 * - `mark`: on the ground where a delayed area will go off, stretched to the length of its delay;
 * - `loop`: held for as long as the ability lasts: around a channelling caster, or on a projectile in flight;
 * - `tick`, `end`: a channel: on every tick, and when it stops.
 */
export interface AbilityVfx {
  fire?: string;
  hit?: string;
  mark?: string;
  loop?: string;
  tick?: string;
  end?: string;
}

/**
 * Spine effect ids for a companion's own blows: its ordinary melee attack and the hit of its command; for one that
 * shoots, the loop held on its shot and where the shot lands.
 */
export interface CompanionVfx {
  attack?: string;
  command?: string;
  shot?: string;
  shotHit?: string;
}

interface AbilityCommon {
  id: string;
  /** The ability's name as the interface shows it. */
  name: string;
  /**
   * What it does, in the rich-text markup of rich.ts: `{0.8 s}` a value (every number goes in one, and must be one of
   * the champion's own numbers: content.test.ts checks), `[stun]` a status (drawn as its tag), `*Knockback*` a term.
   * It fits in four lines of the menu's ability panel (DESCRIPTION_MAX_LENGTH).
   */
  description: string;
  /** Icon id resolved by the client. */
  icon: string;
  /** Seconds. 0 for ultimates, which cost energy instead. */
  cooldown: number;
  /** Energy paid when the ability fires: the whole bar for an ultimate, a quarter for a companion command (which also has a cooldown). */
  energyCost?: number;
  /** Wind-up before the effect fires; shows a telegraph. Interrupted by stun and forced movement. */
  castTime?: number;
  /** Move speed multiplier while casting. */
  castMoveMultiplier?: number;
  /** After the effect fires: seconds before another ability can start. Movement is not restricted. */
  recovery?: number;
  /** Status effects the caster puts on itself when the ability fires (a shield with a nova, haste after a dash). */
  self?: readonly StatusSpec[];
  /** Ability color for telegraph fills, particles and UI. */
  color: string;
  sfx?: AbilitySfx;
  vfx?: AbilityVfx;
}

/** What a projectile does when it touches the caster's own companion. */
export type CompanionInteraction =
  | { kind: "split"; count: number; spreadDeg: number; projectile: ProjectileSpec }
  | { kind: "pullCaster"; stopDistance: number };

export interface ProjectileAbility extends AbilityCommon, ProjectileSpec {
  kind: "projectile";
  /**
   * The caster's own companion, if it lies as cover when this goes off, fires this volley from where it lies at the
   * same moment, aimed the same way: a second centre for a ring.
   */
  companionEcho?: { fan: FanSpec; projectile: ProjectileSpec };
  /** Hook: draws a chain, pulls crates to the caster. */
  hook?: boolean;
  /**
   * A volley: `count` projectiles, the first when the wind-up ends and the rest `interval` seconds apart, each aimed
   * at the cursor as it is then. Nothing else can be started until the volley is out; a stun or a shove cuts it short.
   */
  burst?: { count: number; interval: number };
  /** Every shot is a fan (or a ring) of projectiles instead of one. */
  fan?: FanSpec;
  throughCompanion?: CompanionInteraction;
}

/** Ground hazard zone (boiling ramen broth, spilled chili sauce) that ticks periodically on enemies inside. */
export interface ZoneSpec {
  radius: number;
  duration: number;
  tickInterval: number;
  onTick: OnHit;
  color: string;
}

export interface GroundAoeAbility extends AbilityCommon {
  kind: "groundAoe";
  maxRange: number;
  radius: number;
  /** Seconds between the marker appearing and the explosion (after the cast time, if any). */
  delay: number;
  onHit: OnHit;
  /** It strikes the ground: damage to every floor tile inside the blast (a tile has arena.floor.hp). */
  floorDamage: number;
  /** Only tiles within this radius take the floor damage (default: the whole blast). */
  floorRadius?: number;
  /** While the marker is on the ground, enemies inside it are dragged toward its centre at this speed (m/s). */
  drag?: number;
  /** Speed given to crates inside the blast. */
  cratePush?: number;
  /** Purely visual: draw something falling from the sky during the delay. */
  falling?: boolean;
  /** Optional lingering ground zone left behind after detonation. */
  leaveZone?: ZoneSpec;
}

export interface ConeAbility extends AbilityCommon {
  kind: "cone";
  range: number;
  halfAngleDeg: number;
  onHit: OnHit;
  /** Used instead of onHit while the caster is empowered (consumes the buff). */
  empoweredOnHit?: OnHit;
  cratePush?: number;
}

export interface BlinkAbility extends AbilityCommon {
  kind: "blink";
  maxRange: number;
}

export interface LeapAbility extends AbilityCommon {
  kind: "leap";
  maxRange: number;
  /** Air time in seconds. The caster cannot be hit by ground effects' collision while airborne, but can be damaged. */
  duration: number;
  /** The landing strikes the ground: `floorDamage` goes to every floor tile inside it (a tile has arena.floor.hp). */
  landing: { radius: number; onHit: OnHit; floorDamage: number; cratePush?: number };
}

export interface NovaAbility extends AbilityCommon {
  kind: "nova";
  radius: number;
  onHit: OnHit;
  cratePush?: number;
}

export interface CounterAbility extends AbilityCommon {
  kind: "counter";
  duration: number;
  moveMultiplier: number;
  punishRange: number;
  punish: OnHit;
  empowerDuration: number;
}

export interface ChannelAbility extends AbilityCommon {
  kind: "channel";
  duration: number;
  moveMultiplier: number;
  tickInterval: number;
  radius: number;
  unstoppable: boolean;
  onTick: OnHit;
}

/** Raises a wall across the line of aim. It blocks both sides, can be broken and slammed into, and crumbles when its time is up. */
export interface WallAbility extends AbilityCommon {
  kind: "wall";
  maxRange: number;
  halfWidth: number;
  halfDepth: number;
  hp: number;
  /** Seconds the wall stands. */
  duration: number;
  /** One more than this many makes the caster's oldest wall crumble. */
  maxActive: number;
}

/**
 * A charge along the ground toward the aim point. The first enemy touched takes onHit and is carried in front of the
 * caster to the end of the charge and `carry.beyond` meters further: into an obstacle it is a slam, over a hole a fall.
 */
export interface DashAbility extends AbilityCommon {
  kind: "dash";
  /** The charge goes to the aim point: at least `minRange` (however close the cursor is), at most `maxRange`. */
  minRange: number;
  maxRange: number;
  /** Seconds the full distance takes. */
  duration: number;
  onHit: OnHit;
  carry: { beyond: number; slamStun?: number; slamDamage?: number };
  cratePush?: number;
  /** Running into the caster's own resting companion sends it rolling along the charge (see SmashAbility); the charge ends there. */
  companionPush?: number;
}

/**
 * A blow into the ground in front of the caster: a circle of `radius` whose middle is `distance` meters ahead, toward
 * the aim. It strikes the ground: every floor tile inside takes `floorDamage` (never the one the caster stands on).
 * `companionPush`: the caster's own companion, if it lies as cover inside the circle (a `roll` command), is sent
 * rolling again, away from the caster, this many meters. It runs over enemies as on its first roll, and the cover
 * time it had left keeps running.
 */
export interface SmashAbility extends AbilityCommon {
  kind: "smash";
  distance: number;
  radius: number;
  onHit: OnHit;
  floorDamage: number;
  cratePush?: number;
  companionPush?: number;
}

/** Stands still and takes no damage and no crowd control for `duration`; then everything around is hit with onHit. */
export interface BraceAbility extends AbilityCommon {
  kind: "brace";
  duration: number;
  radius: number;
  onHit: OnHit;
  cratePush?: number;
}

/**
 * A shock along the ground in a straight line from the caster. It strikes the ground: every floor tile it crosses
 * takes `floorDamage`. One of the caster's own walls on the line bursts: everything within `shatter.radius` of it
 * takes `shatter.onHit` (knockback is away from the wall).
 */
export interface LineAbility extends AbilityCommon {
  kind: "line";
  range: number;
  halfWidth: number;
  onHit: OnHit;
  floorDamage: number;
  shatter?: { radius: number; onHit: OnHit };
  cratePush?: number;
}

/** A ring of walls around the aim point. Inside it, slam damage is multiplied (for everyone, the caster included). */
export interface RingAbility extends AbilityCommon {
  kind: "ring";
  maxRange: number;
  radius: number;
  /** Number of wall pieces the ring is made of. */
  segments: number;
  halfDepth: number;
  hp: number;
  duration: number;
  slamMultiplier: number;
}

/**
 * Picks up the movable object nearest the cursor (a crate), then throws it at the aim point with a second press.
 * Does not fire when there is nothing to pick up. A crate that is not thrown is put down after `holdTime`.
 */
export interface LiftAbility extends AbilityCommon {
  kind: "lift";
  /** How far from the caster an object can be. */
  range: number;
  /** How far from the cursor the object can be. */
  pickRadius: number;
  holdTime: number;
  /** Speed the object leaves at; what it does to who it hits is rules.obstacles.crateHit. */
  throwSpeed: number;
}

/**
 * Trades places with the unit or movable object nearest the cursor. Does not fire without a target in sight, nor
 * while the caster stands on a tile that is crumbling: a floor about to drop cannot be handed to someone else.
 */
export interface SwapAbility extends AbilityCommon {
  kind: "swap";
  maxRange: number;
  pickRadius: number;
}

/**
 * Flies above the ground for `duration`: knockbacks and pulls do nothing, and holes, crates and low barriers (wood)
 * are passed over. Tall walls (whatever blocks sight: concrete, pillars, raised walls), the orb and the arena wall
 * still stop it. Nothing can be cast meanwhile, and where it ends is where the champion comes down.
 */
export interface HoverAbility extends AbilityCommon {
  kind: "hover";
  duration: number;
  moveMultiplier: number;
}

/**
 * Opens a gravity well `distance` meters in front of the caster (toward the aim) for `duration`. Enemy projectiles
 * that fly into it are swallowed, and every `floorTick` seconds the floor tiles within `floorRadius` of its middle
 * take `floorDamage`: the floor under it is pulled apart while it lasts. It does not move units.
 */
export interface GravityWellAbility extends AbilityCommon {
  kind: "gravityWell";
  distance: number;
  radius: number;
  duration: number;
  floorRadius: number;
  floorDamage: number;
  floorTick: number;
}

/**
 * Fast ground dash toward the aim point that slips past other champions and can leave a trail of hazard zones.
 */
export interface ScurryAbility extends AbilityCommon {
  kind: "scurry";
  minRange: number;
  maxRange: number;
  duration: number;
  trail?: { count: number; zone: ZoneSpec };
}

/**
 * Vanishes in a cloud: unseen by enemies for `duration` unless one of them is within `revealRange` (then they see a
 * shimmer). Moves faster meanwhile, and the next empowered strike is ready for `empowerDuration`. Starting any other
 * ability or taking a direct hit ends it. The cloud where it began stays visible: the enemy knows where it started.
 */
export interface VeilAbility extends AbilityCommon {
  kind: "veil";
  duration: number;
  moveMultiplier: number;
  revealRange: number;
  empowerDuration: number;
}

/**
 * A shot that charges while the button is held: the wind-up (`castTime`) is the full charge. Letting go (a second
 * press) fires it early, not before `minCharge`; range and damage grow with the charge. A full charge fires
 * `fullOnHit` instead and goes through whoever it hits.
 */
export interface ChargeShotAbility extends AbilityCommon {
  kind: "chargeShot";
  minCharge: number;
  speed: number;
  radius: number;
  range: { min: number; max: number };
  /** Damage of a partial charge, from `minCharge` to just short of full; the rest of `onHit` applies as it is. */
  damage: { min: number; max: number };
  onHit: OnHit;
  fullOnHit: OnHit;
  visual: ProjectileVisual;
  cratePush?: number;
}

/**
 * Fires a short spray in front (`cone`) and is thrown back the other way, `distance` meters in `duration` seconds,
 * along the ground, as a scurry does: it stops at anything solid, skims over holes on the way, and ending on one is a
 * fall. Champions are slipped past.
 */
export interface RecoilAbility extends AbilityCommon {
  kind: "recoil";
  distance: number;
  duration: number;
  cone: { range: number; halfAngleDeg: number; onHit: OnHit };
}

/**
 * For `duration`, enemy projectiles that touch the caster are turned back at whoever fired them and become the
 * caster's own (a reflected hook pulls toward the caster). Melee and ground strikes go through as usual.
 */
export interface ReflectAbility extends AbilityCommon {
  kind: "reflect";
  duration: number;
  moveMultiplier: number;
}

/**
 * Sets a trap on the floor at the aim point. It is seen by everyone while it arms (`armTime`), then only by its own
 * team and by enemies within `revealRange` of it. The first enemy that walks onto it after that takes onHit.
 * Flying and leaping units pass over it; it goes with the tile under it. A trap past `maxActive` removes the oldest.
 */
export interface TrapAbility extends AbilityCommon {
  kind: "trap";
  maxRange: number;
  radius: number;
  armTime: number;
  /** Seconds it lies armed before it falls apart. */
  duration: number;
  revealRange: number;
  maxActive: number;
  onHit: OnHit;
}

/**
 * Curls up and spins on the spot for `windup` seconds, then rolls along the ground toward the aim point as it is at
 * that moment (`minRange`..`maxRange`). The spin is the telegraph, and part of the ability: the cooldown is paid when
 * the button is pressed, so it cannot be started and dropped for free. The first enemy in the way takes onHit, thrown
 * the way the roll goes, and the roll ends there. It stops at anything solid, passes over holes like any ground dash,
 * and ending on one is a fall. From the start of the spin to the end of the roll the caster is under `guard`.
 */
export interface RollAbility extends AbilityCommon {
  kind: "roll";
  windup: number;
  minRange: number;
  maxRange: number;
  /** Seconds the full distance takes. */
  duration: number;
  /** Fraction of damage not taken from the start of the spin to the end of the roll (status `guard`). */
  guard: number;
  onHit: OnHit;
  cratePush?: number;
  /**
   * Rolling into the caster's own companion while it lies as cover sends it off the way the roll goes (its command's
   * `launch`), and the roll carries on behind it.
   */
  launchCompanion?: boolean;
}

/**
 * A stance: for `duration` the caster turns its guarded side to the aim (`halfAngleDeg` either side of its facing).
 * A direct hit that comes from inside that arc takes `reduction` less off, and is answered with the `retaliate` volley
 * along the facing, at most once per `interval`. Ground strikes come from below and are not turned; burns, zones and
 * slams have no direction. The caster cannot attack or cast meanwhile, walks at `moveMultiplier` and turns at
 * `turnRateDeg`, so the stance can be walked round. Cancelling (C) drops it.
 */
export interface BristleAbility extends AbilityCommon {
  kind: "bristle";
  duration: number;
  moveMultiplier: number;
  halfAngleDeg: number;
  /** Fraction of a hit's damage not taken. */
  reduction: number;
  /** Degrees per second. */
  turnRateDeg: number;
  retaliate: { interval: number; fan: FanSpec; projectile: ProjectileSpec };
}

/**
 * Puts status effects on the caster, and on every ally within `radius` (0: the caster alone). `cleanse` first removes
 * control and debuffs from all of them. A haste sprint, a team shield, a purge: all data, no new sim code.
 */
export interface BuffAbility extends AbilityCommon {
  kind: "buff";
  radius: number;
  status: readonly StatusSpec[];
  cleanse?: boolean;
}

/** Summons the champion's companion and sends it to the aim point. What it does there is in CompanionDef.command. */
export interface CompanionCommandAbility extends AbilityCommon {
  kind: "companionCommand";
}

export type Ability =
  | ProjectileAbility
  | GroundAoeAbility
  | ConeAbility
  | SmashAbility
  | BlinkAbility
  | LeapAbility
  | NovaAbility
  | CounterAbility
  | ChannelAbility
  | WallAbility
  | DashAbility
  | BraceAbility
  | LineAbility
  | RingAbility
  | LiftAbility
  | SwapAbility
  | HoverAbility
  | GravityWellAbility
  | VeilAbility
  | ScurryAbility
  | ChargeShotAbility
  | RecoilAbility
  | ReflectAbility
  | TrapAbility
  | RollAbility
  | BristleAbility
  | BuffAbility
  | CompanionCommandAbility;

export type AbilityKind = Ability["kind"];

/** How a companion fights while it is out, if it does. */
export type CompanionAttack =
  | { kind: "none" }
  | { kind: "ranged"; projectile: ProjectileSpec }
  /** Bites the target it is engaged with. It gives up further than `leash` from its owner. */
  | { kind: "melee"; interval: number; damage: number; leash: number };

/** A companion is not on the field until it is commanded: it appears beside its owner, does this, and leaves. */
export type CompanionCommand =
  /** Flies to the point and holds it for `duration`, shooting at enemies in range. */
  | { kind: "sentry"; maxRange: number; duration: number; interval: number; range: number }
  /** Sprints to the point; the first enemy champion touched takes onHit, then the companion fights for engageTime. */
  | { kind: "pounce"; maxRange: number; onHit: OnHit; engageTime: number; searchRange: number; searchEngageTime: number }
  /**
   * Curls up for `windup` seconds where it appeared (the telegraph: its path is drawn on the ground), then rolls in a
   * straight line toward the point (at least `minRange`), bouncing off obstacles and the arena wall up to `bounces` times
   * (each bounce adds `bounceExtra` meters to the roll). Enemies it runs into take onHit, knocked the way it rolls.
   * Where it stops it lies as cover for `coverTime`. While it lies there its owner can knock it on with an ability
   * that has `companionPush` (SmashAbility, DashAbility).
   */
  | { kind: "roll"; windup: number; minRange: number; maxRange: number; bounces: number; bounceExtra: number; onHit: OnHit; coverTime: number }
  /**
   * Flies to the point and becomes a gravity well for `duration`: enemies within `radius` drift toward it at
   * `unitPull` m/s, crates are flung toward it at `cratePull` m/s (and hit enemies on the way, like any flying crate).
   */
  | { kind: "well"; maxRange: number; duration: number; radius: number; unitPull: number; cratePull: number }
  /**
   * Runs to the point and curls up there as solid cover for `coverTime` (it blocks movement and enemy shots, and a body
   * thrown into it is a slam). `launch`: its owner can send it off while it lies there (RollAbility.launchCompanion): it
   * rolls `distance` meters straight at `speed` m/s, enemies it runs into take `onHit` thrown the way it rolls, and it
   * lies again for the cover time it had left.
   */
  | { kind: "post"; maxRange: number; coverTime: number; launch?: { distance: number; speed: number; onHit: OnHit } };

export interface CompanionDef {
  id: string;
  name: string;
  hp: number;
  radius: number;
  moveSpeed: number;
  /** Speed while executing a command. */
  commandSpeed: number;
  /** Flying companions ignore obstacles. */
  flying: boolean;
  /** Where it appears relative to the owner when summoned: angle from the owner's facing, and distance. */
  follow: { angleDeg: number; distance: number };
  attack: CompanionAttack;
  command: CompanionCommand;
  /** A body slammed into it while it lies as cover takes rules.spikes.slamDamage on top, like a spiked wall. */
  spiked?: boolean;
  /** While it is on the field it sees veiled champions and hidden traps within this many meters (an eye that misses nothing). */
  revealRange?: number;
  color: string;
  vfx?: CompanionVfx;
}

/**
 * The core numbers that define a champion's body. Everything else about a champion is its abilities.
 * Keep this list short: a new stat must be read by the sim and be visible to players.
 */
/**
 * Quills a champion leaves stuck in its enemies (OnHit.barbs, status `quills`): up to `maxStacks`, each hit refreshing
 * them to `duration`. A slam that champion causes (its shove, its companion's, its crate's) drives them all in: per stack
 * `slamDamage` more damage, `slamStun` more seconds of stun, and `structureFactor` more of the slam's damage to what the
 * body is thrown into.
 */
export interface BarbsSpec {
  maxStacks: number;
  duration: number;
  slamDamage: number;
  slamStun: number;
  structureFactor: number;
}

export interface ChampionStats {
  /** Health pool. Reference: squishy 170, average 195, tank 220. */
  hp: number;
  /** Top speed in m/s. Playtested: about 6 feels right; 5.5 for the slowest champions, 6.5 for the fastest. The arena is 36 m across. */
  moveSpeed: number;
  /** Collision and hit radius in meters. */
  radius: number;
  /** Knockback distances are divided by this. 1 = normal, above 1 = heavy. Reference: light 0.9, heavy 1.2. */
  weight: number;
}

/** How a bot plays the champion. Ability usage is decided per ability kind in packages/sim/src/bot.ts. */
export interface BotProfile {
  style: "ranged" | "melee";
  /** Distance to the enemy the bot tries to keep: approaches above max, retreats below min. */
  keepRange: { min: number; max: number };
}

export interface Champion {
  id: string;
  /** The champion's name: a proper noun, shown in the interface as it is (heroes are named in English and not translated). */
  name: string;
  role: string;
  blurb: string;
  /** Shown in the champion picker. Training targets are not. */
  playable: boolean;
  stats: ChampionStats;
  /** Signature color for UI and VFX. */
  color: string;
  /** Particle gradient: start and end color. */
  particles: readonly [string, string];
  abilities: Partial<Record<AbilitySlot, Ability>>;
  companion?: CompanionDef;
  /** Quills this champion leaves stuck in its enemies, if its hits carry OnHit.barbs. */
  barbs?: BarbsSpec;
  bot: BotProfile;
}

export interface Vec2Data {
  x: number;
  z: number;
}

export type ObstacleDef =
  /** Pillar. Blocks movement, projectiles and sight. Takes a lot of punishment, then breaks for the rest of the round. */
  | {
      kind: "stone";
      x: number;
      z: number;
      radius: number;
      hp: number;
      /** A crystal resonator (an arena objective): when it breaks it rings out, shoving everyone near it and shattering the floor around it (rules.resonator). */
      resonator?: boolean;
    }
  /** Low wooden barrier (oriented box): blocks movement and projectiles, not sight. Once broken it is gone for the round. rotDeg 0 = long side along x. */
  | {
      kind: "wood";
      x: number;
      z: number;
      halfWidth: number;
      halfDepth: number;
      rotDeg: number;
      hp: number;
      /** Drawn as a glass pane instead of planks. Same rules as wood: presentation only. */
      glass?: boolean;
    }
  /**
   * Concrete wall (oriented box, taller than a champion). Blocks movement, projectiles and **sight**: an enemy behind
   * it is in the fog of war (rules.vision). Very tough; goes for the rest of the round when broken or when its floor drops.
   */
  | { kind: "concrete"; x: number; z: number; halfWidth: number; halfDepth: number; rotDeg: number; hp: number }
  /**
   * Movable. Pushed by knockbacks, pulled by hooks; hurts enemies when it flies into them. Breaks for good when its health runs out.
   * `explosive`: a powder barrel. When its health runs out it burns for rules.barrel.fuse seconds (still movable), then blows up.
   */
  | { kind: "crate"; x: number; z: number; radius: number; hp: number; explosive?: boolean }
  /** Bumper (round, cannot be broken): touching it kicks you away; a body shoved into it bounces off further instead of slamming (rules.bumper). */
  | { kind: "bumper"; x: number; z: number; radius: number }
  /** Low spiked wall (oriented box): like wood, but a slam into it hurts more (rules.spikes). Does not block sight. */
  | { kind: "spikes"; x: number; z: number; halfWidth: number; halfDepth: number; rotDeg: number; hp: number };

/**
 * What a floor tile is made of. Stone is the default everywhere; the others are laid out by patches (the training
 * range's mechanics lab for now, GAME_DESIGN §2.6). Effects apply to whatever has its centre over the tile and is on the ground.
 */
export type SurfaceKind = "stone" | "ice" | "water" | "mud" | "glass" | "tempered" | "grate" | "dais" | "hot" | "conveyor" | "grass" | "pit";

export interface SurfaceDef {
  name: string;
  description: string;
  /** Multiplies move speed. */
  speed: number;
  /** Multiplies acceleration and deceleration time: more is slipperier. */
  traction: number;
  /** Multiplies the distance of a knockback that starts here. */
  knockback: number;
  /** Multiplies the friction of a crate sliding here. */
  crateFriction: number;
  /** Tile health at round start, as a share of arena.floor.hp. 0: a hole from the start. */
  hp: number;
  /** Ground strikes do not damage it. */
  indestructible?: boolean;
  /** Health the tile loses per second for every champion standing on it. */
  wear?: number;
  /** Champions standing on it burn. */
  burn?: { dps: number; duration: number };
  /** Puts out a burn. */
  douse?: boolean;
  /** Carries units and crates along the patch's direction at this speed, m/s. */
  flow?: number;
  /** A unit standing in it is unseen by enemies further than this (fog of war, rules like a veil). */
  hideRange?: number;
}

/** A piece of the floor made of one surface. Tiles whose centre is inside get it; later patches cover earlier ones. */
export type SurfacePatch =
  | { surface: SurfaceKind; shape: "circle"; x: number; z: number; radius: number }
  /** `flowDeg`: direction a conveyor carries, 0 = +z, 90 = +x. */
  | { surface: SurfaceKind; shape: "rect"; x: number; z: number; halfWidth: number; halfDepth: number; rotDeg: number; flowDeg?: number };

/** Two-way gate: whatever enters one ring comes out of the other with the same offset and velocity (units, crates, projectiles). */
export interface PortalDef {
  a: Vec2Data;
  b: Vec2Data;
  radius: number;
}

/** Jump pad: a champion that steps on it is thrown to `to` through the air (holes do not matter until it lands). */
export interface JumpPadDef {
  x: number;
  z: number;
  radius: number;
  to: Vec2Data;
  airTime: number;
}

/**
 * What stands on the floor and what the floor is made of: an arena's own layout (`arenas`), or the training range's
 * mechanics lab. The floor's shape (rings of tiles, the wall) is the same for every layout (`arena`).
 */
export interface LayoutConfig {
  surfaces: readonly SurfacePatch[];
  obstacles: readonly ObstacleDef[];
  portals: readonly PortalDef[];
  pads: readonly JumpPadDef[];
}

/** The training range's mechanics lab (GAME_DESIGN §2.6). */
export type LabConfig = LayoutConfig;

/** An arena a match can be played on (GAME_DESIGN §2.7): a name for the menu and a layout. */
export interface ArenaLayout extends LayoutConfig {
  name: string;
  description: string;
}

/**
 * The floor is a round slab in the middle with rings of tiles around it, out to the arena radius. Every tile has
 * health; a broken tile drops into the abyss under the arena, and whatever stands on a hole falls with it.
 * Only what strikes the ground hurts tiles (`floorDamage` on ground blasts and leap landings); attacks that travel
 * above the ground (projectiles, melee arcs, novas, channels) only hurt walls, pillars and the rim.
 */
export interface FloorConfig {
  /** Radius of the round slab in the middle (one tile). */
  centerRadius: number;
  /** Rings of tiles around it. Ring i (1 = innermost) has tilesPerRing × i tiles, so tiles keep about the same size. */
  rings: number;
  /** Must be even: the layout is then point-symmetric, like everything else in the arena. */
  tilesPerRing: number;
  hp: number;
  /** Seconds a broken tile hangs before it drops: the telegraph. It is still solid ground meanwhile. */
  crumbleTime: number;
}

/** The wall around the arena, cut into equal sections that break one by one. A gap is a way out: into the abyss. */
export interface RimConfig {
  segments: number;
  hp: number;
}

export interface ArenaConfig {
  radius: number;
  /** Distance kept between a unit's centre and the arena wall. */
  wallMargin: number;
  floor: FloorConfig;
  rim: RimConfig;
  /** Where each team stands at the start of a round (index = team). */
  spawns: readonly [Vec2Data, Vec2Data];
  /** Distance between team-mates at the spawn, side by side (2v2). */
  spawnSpread: number;
  obstacles: readonly ObstacleDef[];
  orb: {
    spawnAt: number;
    hp: number;
    radius: number;
    respawnDelay: number;
    reward: { heal: number; energy: number };
  };
  suddenDeath: SuddenDeathConfig;
}

/**
 * Sudden death ends rounds that drag on: the safe zone shrinks and rifts crack the floor open.
 * Rifts are spawned in point-symmetric pairs so neither side is favoured.
 */
export interface SuddenDeathConfig {
  /** Round time at which it starts. */
  startAt: number;
  zone: {
    shrinkSpeed: number;
    minRadius: number;
    damage: number;
    tickInterval: number;
  };
  rifts: {
    /** Seconds after sudden death starts when the first pair opens. */
    firstAfter: number;
    /** Seconds between pairs. */
    interval: number;
    /** When a new pair opens beyond this many, the oldest pair closes: the floor never fills up with cracks. */
    maxActivePairs: number;
    /** Seconds a closing rift takes to seal (harmless while it does). */
    closeTime: number;
    /** Also capped by the current zone radius, so late rifts are not longer than the play area. */
    length: { min: number; max: number };
    segments: number;
    /** Max heading change between segments. */
    jitterDeg: number;
    /** A rift starts between this fraction of the zone radius and the zone edge. */
    startRadiusMin: number;
    /** A rift heads toward the centre turned aside by this much, so it cuts across the arena beside the middle. */
    headingOffsetDeg: { min: number; max: number };
    /** No rift comes closer than this to the arena centre: the middle (and the orb) always stays safe ground. */
    centerClear: number;
    /** Minimum gap between a new rift and the ones already open. */
    minSeparation: number;
    /** Half of the crack's width; a unit is "over the rift" within halfWidth + part of its radius. */
    halfWidth: number;
    /** Geyser cycle: dormant → warn (telegraph) → erupt (damage) → dormant. */
    cycle: { dormant: number; warn: number; erupt: number };
    /** The first warning after a rift opens lasts this long instead of cycle.warn. */
    openWarn: number;
    damage: number;
    tickInterval: number;
    /** Status effects each eruption tick puts on who stands over it. */
    status?: readonly StatusSpec[];
  };
}

export interface MovementConfig {
  /** Seconds to reach top speed from standstill. 0 = instant. */
  accelTime: number;
  /** Seconds to stop from top speed. 0 = instant. */
  decelTime: number;
  /** How fast the body turns toward the aim point, rad/s (exponential smoothing rate). */
  turnRate: number;
  /** Same, while casting: the champion snaps to its target. */
  castTurnRate: number;
}

export interface MatchRules {
  tickRate: number;
  roundsToWin: number;
  countdown: number;
  roundEndDelay: number;
  inputBuffer: number;
  /** Cancelling your own wind-up or channel (C). The cooldown is on the cancel itself. */
  cancelCast: { cooldown: number };
  movement: MovementConfig;
  /** `commandCost` is what a companion command costs: one part of the bar (max / commandCost parts are drawn on it). */
  energy: { max: number; commandCost: number; perDamage: number; perCompanionDamage: number; passivePerSecond: number };
  /**
   * Knockback into an obstacle or the arena wall. Abilities can add to stun and damage.
   * `structureDamage` is what the wall, pillar or rim section takes from the body thrown into it.
   */
  slam: { stun: number; damage: number; structureDamage: number; crateImpulse: number };
  /** Area effects reach a target's centre within their radius plus this fraction of the target's radius. */
  areaBodyFactor: number;
  projectile: {
    /** Distance in front of a champion / companion at which its projectiles appear. */
    muzzleOffset: number;
    companionMuzzleOffset: number;
    /** A projectile ignores its owner's companion for this many meters after launch. */
    companionArmDistance: number;
    companionTouchPad: number;
    /** Projectiles die this far inside the arena wall. */
    wallMargin: number;
    /** Seconds a hook takes to pull its caster to the companion. */
    pullCasterDuration: number;
    /** A hooked crate stops this far in front of the caster. */
    hookCrateStop: number;
  };
  companion: {
    /** Seconds a companion that was killed cannot be summoned. */
    respawn: number;
    killEnergy: number;
    /** Distance at which a commanded companion has arrived. */
    arriveDistance: number;
    /** Extra reach when a pouncing companion touches an enemy, and when it bites. */
    pounceTouchPad: number;
    bitePad: number;
    /** Move speed factor while chasing its target. */
    engageSpeedFactor: number;
    /** Enemy champions are preferred over companions by this many meters when picking a target. */
    championPriority: number;
  };
  /**
   * Fog of war. A team sees what any of its living champions or companions on the field has a straight line to;
   * concrete walls and pillars cut that line. Only units are hidden: projectiles and ground telegraphs always show.
   */
  vision: {
    /** Seconds a unit stays visible to the enemy after it deals or takes damage. */
    revealTime: number;
    /** Walls raised by abilities block sight as concrete does. */
    raisedWallsBlock: boolean;
  };
  obstacles: {
    /** Crate collisions: share of velocity passed to another crate / kept after it; bounce off solids. */
    crateTransfer: number;
    crateKeepAfterCrate: number;
    crateBounce: number;
    crateKeepAfterBounce: number;
    crateKeepAfterHit: number;
    crateWallMargin: number;
    crateWallBounce: number;
    /** Deceleration of a sliding crate, m/s². */
    crateFriction: number;
    /** A crate faster than this hurts enemies it touches. */
    crateHitSpeed: number;
    crateHit: OnHit;
    /** Wood damage per m/s when a crate rams a wall. */
    crateRamDamagePerSpeed: number;
  };
  /** Touching a bumper kicks a unit `kick` m away; a body shoved into one bounces back `bounce` m instead of slamming. */
  bumper: { kick: number; bounce: number; duration: number };
  /** Extra damage of a slam into a spiked wall. */
  spikes: { slamDamage: number };
  /** Powder barrel (explosive crate): burns `fuse` s once broken, then blows up. */
  barrel: { fuse: number; radius: number; onHit: OnHit; structureDamage: number; floorRadius: number; floorDamage: number };
  /**
   * The orb is shoved by whatever shoves (an on-hit knockback) and pulled by hooks. It slides `distanceFactor` × the
   * knockback distance (a pull brings it `stopDistance` from the puller), slowing at `friction` m/s², and bounces off
   * walls (`bounce`: share of the speed kept). It hovers: holes do not matter. Faster than `hitSpeed` it rams the first
   * enemy of whoever moved it (`hit`) and keeps `keepAfterHit` of its speed.
   */
  orbPush: { distanceFactor: number; friction: number; bounce: number; hitSpeed: number; hit: OnHit; keepAfterHit: number };
  /**
   * A crystal resonator breaking: everyone within `radius` is hit (both teams: it takes no side), structures take
   * `structureDamage`, and every tile within `floorRadius` takes `floorDamage`.
   */
  resonator: { radius: number; onHit: OnHit; structureDamage: number; floorRadius: number; floorDamage: number };
}

/** Runtime multipliers for feel tuning (training mode panel). 1 everywhere in real matches. */
export interface Tuning {
  moveSpeed: number;
  projectileSpeed: number;
  castTime: number;
  cooldown: number;
  accelTime: number;
  decelTime: number;
}

export type BotDifficulty = "easy" | "normal" | "hard";

export interface BotDifficultyConfig {
  /** Seconds before the bot notices a projectile or a ground marker. */
  reaction: number;
  /** Aim error, as a fraction of the distance (sideways). */
  aimError: number;
  /** Chance to dodge a noticed threat. */
  dodge: number;
  /** Seconds between re-rolling the aim error. */
  think: number;
  /** How much of the target's velocity the bot leads (0..1). */
  lead: number;
  /** Multiplier on how often abilities are used. */
  rate: number;
  /** Extra seconds added to the basic attack cooldown. */
  primaryDelay: number;
}

export interface TrainingConfig {
  /** Seconds before a champion killed on the range stands back up. */
  respawn: number;
  dummy: {
    /** Seconds without taking damage before the dummy heals to full. */
    regenDelay: number;
    /** Strafing dummy: seconds between direction changes. */
    strafeInterval: number;
    spawn: Vec2Data;
  };
}
