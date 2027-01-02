// Units: meters, seconds, meters/second. Angles in degrees. Colors are "#rrggbb".
// Everything here is plain data: adding a champion, ability or companion is a data change.
// New *mechanics* need a new `kind` here plus one behaviour in packages/sim/src/abilities.ts.
// Status effects (stun, slow, burn, shield, ...) are described in ./statuses.ts.

import type { StatusId, StatusSpec } from "./statuses.ts";

export type AbilitySlot = "primary" | "secondary" | "mobility" | "q" | "e" | "companion" | "ultimate";

export const ABILITY_SLOTS: readonly AbilitySlot[] = ["primary", "secondary", "mobility", "q", "e", "companion", "ultimate"];

/**
 * Kit template every champion follows (keeps champions comparable and readable for opponents): seven buttons (ADR 0021).
 * primary = spammable basic attack · secondary = the kit's signature skill on a cooldown · mobility = escape / gap closer
 * q = defence · e = control (holds, moves or shuts down the enemy) · companion = summons the companion for one command
 * · ultimate = costs full energy.
 */
export const SLOT_ROLES: Record<AbilitySlot, string> = {
  primary: "basic attack",
  secondary: "signature skill",
  mobility: "mobility",
  q: "defence",
  e: "control",
  companion: "companion command",
  ultimate: "ultimate",
};

/**
 * The buttons that run on a cooldown and nothing else: what a kit can hurry or give back to an ally (a shot's
 * `allyCooldown`, EncoreAbility). Never the basic attack (it is a rhythm, not a button), the command or the ultimate
 * (both are paid for with energy).
 */
export const COOLDOWN_SLOTS: readonly AbilitySlot[] = ["secondary", "mobility", "q", "e"];

/** What happens to a target that gets hit. All fields are optional except damage. */
export interface OnHit {
  damage: number;
  /** Total damage in place of the base amount when waking an enemy champion the caster put to sleep. */
  wakeDamage?: number;
  /** Status effects put on the target (statuses.ts), e.g. `[{ id: "stun", duration: 0.5 }]`. Only if the hit lands. */
  status?: readonly StatusSpec[];
  /**
   * A status the target already has runs `seconds` longer, never past the length it was put on for (Battlerite's
   * Ashka, whose Fireball keeps Ignite going): Pyra's Fire Bolt keeps a burn burning. Before `status` goes on.
   */
  prolongs?: { id: StatusId; seconds: number };
  /**
   * The champion who dealt it waits `seconds` less for its `slot` (Battlerite's Bakko, Raigon, Rook): a blow that
   * brings another button back sooner. Once a blow, however many it hit, and only if one was an enemy champion (a
   * double is not); read by the cone (`cutCooldown` in abilities.ts).
   */
  cutsCooldown?: {
    slot: AbilitySlot;
    seconds: number;
    /** Dealt within `radius` of its champion's own companion standing as cover: `seconds` instead (Grakk's Standard). */
    byCompanion?: { radius: number; seconds: number };
  };
  /**
   * Drags the target toward the source, stopping `stopDistance` away. Pulls do not slam, with one exception a pull
   * asks for itself. `slamsIntoCompanion`: a body whose drag runs into the puller's own companion lying as cover is
   * slammed into it there (rules.slam), and the drag ends (Rosmar's Harpoon and his Anchor).
   */
  pull?: { stopDistance: number; duration: number; slamsIntoCompanion?: boolean };
  /**
   * Pushes the target away. Hitting something hard on the way is a slam (rules.slam), something soft a bump (rules.bump): BODY_IMPACT.
   * `toward`: the shove is turned round, back the way the blow came (toward its source, and no further than up
   * against it): a tug. What it runs into on the way ends it all the same: a slam or a bump.
   */
  knockback?: {
    distance: number;
    duration: number;
    slamStun?: number;
    slamDamage?: number;
    toward?: boolean;
    /**
     * A shove that is strongest up close: `distance` within `from` meters of where the blow came from, falling evenly
     * to `min` at `to` meters and beyond. For a blow that has a place it comes from (a blast, a volley fired as one).
     */
    falloff?: { from: number; to: number; min: number };
    /**
     * A throw over the source instead of away from it: the target is thrown toward the source, through it (bodies
     * do not stop a shove), to land `over` meters behind it. Something hard on the way is a slam, wood a bump (Pinch Toss).
     */
    over?: number;
  };
  /**
   * Quills left stuck in the target: this many stacks of the source champion's `barbs` (Champion.barbs) are added
   * (status `quills`). The next slam the same champion causes drives them in and spends them all.
   */
  barbs?: number;
  /** Gives its dealer this many charges of blood (BloodSpec) off an enemy champion or the orb. */
  drawsBlood?: number;
  /**
   * Heals the champion the hit is credited to by this much when it lands on an enemy champion (a heal like any:
   * held back by the heal cap, rules.healCap). Nothing for a companion, a crate or the orb hit (Battlerite's Pestilus
   * and Ruh Kaan: a support or a bruiser that lives off its own blows).
   */
  healsCaster?: number;
  heroesOnlyDrain?: boolean;
  /**
   * Stacks of `light` left on the target (status `light`, up to `maxStacks`, each hit refreshing them to `duration`):
   * `stacks` of them (one if not given), before any shove of the same hit, which they then carry (Undertow's three).
   */
  light?: { maxStacks: number; duration: number; stacks?: number };
  /**
   * Nails the target to what is behind it instead of shoving it: with something solid within `reach` meters behind it
   * along the blow, it is driven into it in `duration` seconds, a strong impact whatever the distance (a slam with
   * `stun`, a bump into wood), as a throw is; with nothing there the hit only hurts. Neither light nor the floor
   * changes it (Hystrix's Long Quill).
   */
  pin?: { reach: number; duration: number; stun: number };
  /**
   * Feeds a `doom` the same champion put on the target: its damage grows by `damage`, at most `times` times a doom
   * (a candle that is fed burns down to a bigger burst). Nothing on a target without one.
   */
  feedsDoom?: { damage: number; times: number };
  /**
   * Feeds a `doom` the same champion had on the target before this hit to the full at once: every feed of `damage`
   * left of its `times` (as if that many shots with `feedsDoom` had landed). A doom this same hit puts on is not fed:
   * on a target without one, only the hit's own statuses land (Wax Seal lights a candle, or fills the one burning).
   */
  fillsDoom?: { damage: number; times: number };
  /**
   * Snuffs a `doom` the same champion put on the target: it goes off at once, as if its time had run out (its damage,
   * and what goes with it), instead of when it burns down.
   */
  snuffsDoom?: boolean;
  /**
   * The running cooldowns (COOLDOWN_SLOTS) of an enemy champion it lands on are this many seconds further from their
   * end: what is waited for comes later, what is ready stays ready (Trill's Note).
   */
  delaysCooldowns?: number;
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
   * tools/characters/extract_prop.py), spinning flat as it flies (or point first with `spin: false`: a harpoon), `size`
   * its length in meters; no halo, no trail.
   * "bullet": a small bright point with a short tracer behind it and nothing else: `size` its thickness (radius) and
   * `length` the tracer's length in meters. No ball, no halo, no sparks along the way.
   */
  shape?: "quill" | "prop" | "bullet";
  length?: number;
  /** The model a "prop" shape is drawn as. */
  prop?: string;
  /** A "prop" spins as it flies unless this is false: then it flies point first, turned to its flight. */
  spin?: boolean;
}

export interface MagneticReturn {
  /** Turn at the cursor if it is closer than the maximum range. */
  toCursor?: boolean;
  /** Mirror two outward arcs that meet at the turnaround point. */
  cross?: { width: number; widthRatio: number };
  pause: number;
  warning: number;
  onHit: OnHit;
  repeatDamage?: number;
}

/**
 * The caster's own weapon, thrown (Dawnbreaker's Celestial Hammer; Solara's Comet): it flies to the cursor through
 * whoever is on the way and lies where it stopped (there, or before something solid or a raised shield) for `lies`
 * seconds. Then it flies to its caster at `speed`, wherever they are by then, through walls and whoever stands between,
 * who takes `onHit`. Until it is back in hand they have no basic attack and cannot throw it again.
 */
export interface ThrownWeapon {
  lies: number;
  speed: number;
  onHit: OnHit;
}

export interface ProjectileSpec {
  magneticReturn?: MagneticReturn;
  thrown?: ThrownWeapon;
  speed: number;
  range: number;
  radius: number;
  onHit: OnHit;
  visual: ProjectileVisual;
  /** Speed added to a crate it hits. */
  cratePush?: number;
  /**
   * Goes through what it hits instead of stopping there: units (each hit once), crates and wood barriers, up to
   * `count` of them; whatever comes after that stops it, as does anything else solid. Every one it has gone through
   * takes `damageLoss` off what the next one is hit for.
   */
  pierce?: { count: number; damageLoss: number };
  /**
   * What the shot becomes when it crosses its owner's firewall (FirewallAbility): its hitbox and what it lands, in
   * place of its own. A shot is kindled once. A projectile of a split (CompanionInteraction "split") is kindled when
   * the shot it split from was.
   */
  kindled?: { radius?: number; onHit: OnHit };
  /**
   * Bursts where it stops on something it hits, an enemy or anything solid (an obstacle, the arena wall; not at the end
   * of its range): every other enemy within `radius` of that point takes its `onHit` too, as a blast (no shove, no
   * pull). An area shot, so it carries less than a single one (Gochu's Tteokbokki, ADR 0062).
   */
  splash?: { radius: number };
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
  /** A returning projectile locks its path, reverses, then reaches its receiver. */
  lock?: string;
  /** A thrown weapon comes to rest. */
  lie?: string;
  return?: string;
  catch?: string;
  /** A deployed companion leaves the field. */
  recall?: string;
  /** Confirmed champion damage replaces the projectile end or pierce sound for this shot. */
  championHit?: string;
  /** Direct or chained contact with an ally. */
  allyHit?: string;
  /** One pulse of a continuing channel. */
  tick?: string;
  /** A projectile divides at a companion. */
  split?: string;
  /** Floor contact, independent of how many targets were inside the circle. */
  ground?: string;
  chargedGround?: string;
  cast?: string;
  fire?: string;
  hit?: string;
}

/**
 * Spine effect ids resolved by the client (apps/client/src/game/render/vfx/spineManifest.ts). Without one the client
 * draws plain particles.
 * - `cast`: held on the caster for as long as its wind-up lasts, along the aim, growing as the wind-up fills;
 * - `fire`: when the ability goes off, at the caster (a blink: where it leaves from; a volley: every shot of it);
 * - `hit`: where it lands (a target struck, a projectile's end or, smaller, a target it pierces, a leap's landing,
 *   a blink's arrival, a delayed area going off, a stance that was struck);
 * - `lastHit`: where the last shot of a volley lands, in place of `hit` (the one with a blow of its own);
 * - `mark`: on the ground where a delayed area will go off, stretched to the length of its delay;
 * - `loop`: held for as long as the ability lasts: around a channelling caster, or on a projectile in flight;
 * - `tick`, `end`: a channel: on every tick, and when it stops.
 */
export interface AbilityVfx {
  /**
   * A code effect drawn for this ability (apps/client/src/game/render/vfx/codeEffects.ts), beside its Spine ids or
   * alone: the effect knows which hooks it is drawn on (docs/VFX_GUIDE.md, ADR 0022).
   */
  code?: string;
  cast?: string;
  fire?: string;
  hit?: string;
  lastHit?: string;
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
  /** A code effect drawn for the companion (its body, its shots): apps/client/src/game/render/vfx/codeEffects.ts. */
  code?: string;
  attack?: string;
  command?: string;
  shot?: string;
  shotHit?: string;
}

/**
 * Immaterial frames (ADR 0047): for a moment of a teleport or of a dash that gets away, its champion is gone, not there
 * to be hit. A shot flies through it, a blow, a blast or a ground strike misses it, nothing hurts it (a burn's tick, a
 * zone, a doom going off), and no debuff, control, shove, pull or catch takes hold. Its own side's help still lands.
 * A jump needs none: whoever is in the air is out of reach all the way, by the jump itself (`flightTime`, ADR 0067).
 *
 * `phase`: what the frames are cut from. `travel`: the way itself (a dash, a slide). `windup`: the wind-up, for a way
 * that takes no time (a blink, a switch): the champion fades out over it and is gone until it reappears. The champion is
 * still there for the first `skipStart` and the last `skipEnd` seconds of that phase. A phase shorter than both gives no
 * frames at all.
 *
 * Who gets them (docs/MECHANICS.md "Out of reach"): a blink or a switch (gone) and a dash that only gets away. A move
 * whose body is the blow (a charge that catches, a roll into an enemy, a slide that shoves) keeps its body.
 */
export interface ImmaterialSpec {
  phase: "windup" | "travel";
  skipStart: number;
  skipEnd: number;
  /**
   * Seconds more after a wind-up's way is made (a blink's arrival): the champion is still not there to be hit while
   * it comes back. Only on the `windup` phase; starting another ability (not a command) ends them at once.
   */
  after?: number;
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
  /**
   * What the description has no room for, a rule a line, in the same markup (docs/WRITING.md §9): shown
   * under the description on the card over a slot with Alt held (a fight) and on the kit sheet (the menu). An EX version says only its own.
   */
  details?: readonly string[];
  /** Icon id resolved by the client. */
  icon: string;
  /** Seconds. 0 for ultimates, which cost energy instead. With `uses`: how long one charge takes to come back. */
  cooldown: number;
  /**
   * Charges (Battlerite's heals): the button holds up to this many uses. A press spends one and can be made while one
   * is left; the spent ones come back one at a time, each `cooldown` seconds after the last (and what speeds or slows
   * a cooldown speeds or slows that).
   */
  uses?: number;
  /**
   * Only on an EX version (`ex`): a cooldown of its own, in seconds, beside the button's. Played, the EX puts its
   * button on `cooldown` as ever and cannot be played again for this long, while the base version goes on as its own
   * cooldown allows. For an EX on a button whose cooldown is too short to hold it back (a basic attack's).
   */
  exCooldown?: number;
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
  /**
   * The EX version of this ability: an enhanced or changed version, played from the same button with the EX modifier
   * held (Shift) and paid for with energy (`energyCost`: rules.energy.exCost, a quarter of the bar, or `dearExCost`). It is a whole
   * ability with its own id, name and description, usually the base one with a few fields changed (`...base`), and
   * may be of another kind. It runs on the slot's cooldown: whichever version is played, the button is on cooldown;
   * an EX with an `exCooldown` also waits that out before it can be played again.
   * An EX has no EX of its own (content.test.ts).
   */
  ex?: Ability;
  /** Additional EX without the direct F shortcut. */
  shiftOnly?: boolean;
}

/** What a projectile does when it touches the caster's own companion. */
export type CompanionInteraction =
  | { kind: "split"; count: number; spreadDeg: number; projectile: ProjectileSpec }
  /**
   * The shot ends at the companion and drags its caster to `stopDistance` from it. `passesWhenThere`: a caster who
   * already stands at the companion (within `stopDistance` and a touch of it) has nowhere to be dragged: the shot
   * flies on over it instead, and what it catches beyond is his to drag back into it (OnHit.pull.slamsIntoCompanion).
   */
  | { kind: "pullCaster"; stopDistance: number; passesWhenThere?: boolean }
  /**
   * A mine (the `chase` command) is knocked on along the shot, `distance` meters at `speed` m/s, and the shot flies
   * on. It does not wake the mine: one still lying goes on lying where it stops.
   */
  | { kind: "nudge"; distance: number; speed: number }
  /** A mine goes off at once, wherever it is and whether it is awake or not, and the shot flies on. */
  | { kind: "detonate" }
  /**
   * A lantern (the `lantern` command) is fed: its light grows by the command's `feed.light` (up to `light.max`). The shot flies on. Each shot of a fan feeds it on its own.
   */
  | { kind: "feed" }
  /**
   * A companion standing as cover with a `spill` (the roll command's) is broken by the shot: it leaves the field
   * without the penalty of a death, and spills its zone where it stood. The shot flies on.
   */
  | { kind: "spill" }
  /**
   * A companion that has drawn its circle (the `circle` command) stamps the shot on every enemy champion standing
   * inside it: each takes the shot's onHit, as if hit by it. The shot ends there.
   */
  | { kind: "stamp" }
  /**
   * A fork standing (the `fork` command) is rung by the shot: its pulse goes off around it (the command's `pulse`), at
   * most once per the pulse's `cooldown`, and the shot flies on.
   */
  | { kind: "ring" }
  /**
   * The shot hooks the companion lying as cover (Rosmar's Harpoon into his Anchor): the line holds it for `latch` seconds,
   * while its caster can do nothing else and walks at `latchMoveMultiplier`; then he swings it round himself on the
   * line, at `speed` m/s, and where the swing ends it lies as cover again for what its time has left (gone if that ran
   * out meanwhile: its time runs on while it is held and swung, but cannot end it before the swing does). The swing starts where it lay, at the distance it lay
   * (no nearer than `stopDistance` and its body, no further than `range`), and goes round toward the cursor as it is
   * at the end of the latch: the shorter way to the cursor's direction, `sweep` degrees at most; a `sweep` of 360 goes
   * the full circle, the cursor's side choosing the way round. Its radius bends toward the cursor's distance by the
   * time it reaches the cursor's direction, by `bendIn` meters at most toward him and `bendOut` meters at most away
   * (a small correction of the aim, not a second throw). The middle of the swing is the caster, as he walks
   * (`latchMoveMultiplier`, nothing else started) for as long as it lasts. What it meets takes `onHit` (its shove
   * along the swing): every enemy on its way, once each, without ending it; the orb is struck and a crate is sent on at
   * `cratePush` m/s (faster than it swings, so the crate goes on ahead), and anything else solid ends it. Nothing
   * hurts it while it is on the line (held or swung). Control on the
   * caster (a stun, a silence, a shove, a swallow), or the companion leaving the field, lets go of the line: held, the
   * companion stays where it lay; swung, the swing is broken off where it is and it lies there.
   * A caster already standing at it (within `stopDistance` and a touch) has nothing to hook: the shot flies on over it
   * (rule 3's set-up).
   */
  | {
      kind: "fling";
      latch: number;
      latchMoveMultiplier: number;
      sweep: number;
      range: number;
      speed: number;
      bendIn: number;
      bendOut: number;
      onHit: OnHit;
      cratePush: number;
      stopDistance: number;
    };

/**
 * A drum: the ability fires `rounds` times, then its champion reloads for `reload` seconds (status `reload`: no basic
 * attack meanwhile, and everyone sees it). Left alone for `idle` seconds with rounds missing, the drum is topped up
 * without the pause. The rounds left are shown to everyone (pips over the health bar): counting them is the game.
 */
export interface MagazineSpec {
  rounds: number;
  reload: number;
  idle: number;
  /**
   * What each round of the drum is hit for, from the first out of a full drum to the last, in place of the ability's
   * own damage: a drum that runs hotter as it empties. A reload, a top-up or anything else that fills the drum starts
   * it from the first again, so the pips say how hard the next shots are as well as how many are left.
   */
  damage?: readonly number[];
}

/**
 * A line that sticks to the first thing it meets and reels its caster in (Dragline), beside the hook, which reels the
 * target in. Something tall (a tall obstacle, a stake among them, or the arena wall): the caster is pulled to it (in rules.projectile.pullCasterDuration) and perches there
 * for up to `perch` seconds (status `perch`): off the ground, it cannot walk, and no shove, pull or drag takes hold.
 * The basic attack's button lets go (it drops beside the wall), a leap leaves from it, and so does the time running
 * out. An enemy unit: it takes the shot's onHit and the caster is pulled to it, stopping `stopDistance` short.
 * `landed`: arms the next basic attack when this brings the caster down (out of the pull, or off the perch).
 */
export interface TetherSpec {
  perch: number;
  stopDistance: number;
  landed?: boolean;
}

/**
 * A shot drawn back by holding its key (ChargeSpec): `time` seconds of holding, from the press, take it from its
 * shortest to its full draw. The wind-up (castTime) still runs its full length, so a tap is the shortest shot; held to
 * the end of `time`, it goes on its own. Range and damage grow evenly with the share held, from `range.min` and
 * `damage.min` to the ability's own `range` and `onHit.damage`; a full draw lands `full` in place of `onHit` and goes
 * through what it hits (`fullPierce`). The aim at the moment it goes gives the direction (Borza's Windlass).
 */
export interface ShotCharge extends ChargeSpec {
  range: { min: number };
  damage: { min: number };
  full: OnHit;
  fullPierce?: { count: number; damageLoss: number };
}

/**
 * A run of hits on one enemy (its own shots and, with CompanionDef.streak, its companion's bites): from the `hits`-th
 * in a row on, every hit puts `status` on it (again, so a run kept up keeps it on). A hit is in the run if it comes
 * within `within` seconds of the one before; a hit on anybody else starts it again on that one.
 */
export interface StreakSpec {
  hits: number;
  within: number;
  status: readonly StatusSpec[];
}

/**
 * A tune: every shot of this ability in a row that lands on somebody (an enemy, an enemy's companion, the orb, or an ally
 * it does something for) adds a tone, `tones` of them counting at most. A shot that lands on nobody ends the tune, and so
 * do `within` seconds without a hit. The chord it is saved for spends it (ProjectileAbility.chord). Everyone sees the
 * tones held (pips over the health bar): a full chord is announced (Trill's Note and Aria).
 */
export interface MelodySpec {
  tones: number;
  within: number;
}

/**
 * A shot that goes on jumping (ProjectileAbility.jump): `hits` landings in all, the first included, `time` seconds from
 * one to the next. Each jump takes `damageLoss` off its damage and `healLoss` off its heal. Unlike a single jump it
 * goes on from anything it strikes (the orb and an enemy's companion too).
 */
export interface ChainSpec {
  hits: number;
  damageLoss: number;
  healLoss: number;
  time: number;
}

export interface ProjectileAbility extends AbilityCommon, ProjectileSpec {
  /** Plant a movable pin at the end of the shot, or distance beyond its first victim. */
  needle?: { limit: number; duration: number; distance: number; push: number; radius: number };
  kind: "projectile";
  /** Drawn back by holding its key (ShotCharge). */
  charge?: ShotCharge;
  /** What a run of hits on one enemy puts on it (StreakSpec). */
  streak?: StreakSpec;
  /** Its hits in a row make a tune (MelodySpec). */
  melody?: MelodySpec;
  /**
   * Plays the tune of its champion's basic attack (MelodySpec) and spends it as it is fired: each tone held adds this
   * much to its damage and to its heal, at every landing of a shot that goes on jumping.
   */
  chord?: { damage: number; heal: number };
  /** The ability is fired from a drum of rounds (see MagazineSpec): each shot takes one. */
  magazine?: MagazineSpec;
  /**
   * With a magazine and a fan: one press fires every round left in the drum at once, as a fan of that many (`fan.count`
   * is the full drum), and leaves it empty.
   */
  unload?: boolean;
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
   * `last`: what the last shot of the volley lands, in place of `onHit` (three to pin, the fourth throws).
   */
  burst?: { count: number; interval: number; last?: OnHit };
  /** Every shot is a fan (or a ring) of projectiles instead of one. */
  fan?: FanSpec;
  throughCompanion?: CompanionInteraction;
  /** A hit on the enemy its caster's bat hangs on makes the bat bite at once (the `bat` command). */
  hurriesCompanion?: boolean;
  /**
   * The shot passes through an allied champion (never its own caster) and puts these statuses on it, once a shot (once
   * a volley, for a fan that shares its targets); it flies on to whatever is behind. Without it a shot ignores allies.
   */
  throughAlly?: readonly StatusSpec[];
  /**
   * The shot is a tongue (its champion has a mouth, Champion.mouth): it goes no further than the aim point (`range` is
   * the most it reaches) and comes back. An enemy it touches takes onHit like any shot's. So does the orb, which is then
   * swallowed instead of shoved. A crate it touches, and its
   * champion's own companion, is swallowed; so is the allied champion nearest the point it ends at, within
   * `allyRadius` of it. It cannot be started while the mouth is full.
   */
  tongue?: {
    allyRadius: number;
    /** The ally it swallows is healed this much at once (held back by the heal cap, rules.healCap). */
    allyHeal?: number;
  };
  /** The shot is a line that reels its caster in to what it sticks to (TetherSpec). */
  tether?: TetherSpec;
  /**
   * The shot passes through an allied champion (never its own caster), as with `throughAlly`, and that ally's running
   * cooldowns (COOLDOWN_SLOTS) jump this many seconds forward, once a shot. It flies on, unless `stopsOnAlly`.
   */
  allyCooldown?: number;
  /**
   * The shot passes through an allied champion (never its own caster), as with `throughAlly`, and heals it this much at
   * once (held back by the heal cap, rules.healCap), once a shot; once a volley for a fan with `onePerTarget`.
   */
  allyHeal?: number;
  /**
   * What the shot gives an allied champion (`throughAlly`, `allyCooldown`, `allyHeal`) it gives the first one it reaches and ends
   * there, instead of flying on through: a shot for a friend is a shot not fired at the enemy (Trill's Note).
   */
  stopsOnAlly?: boolean;
  /**
   * Where it lands it jumps once to a champion of the other side within `radius` of the one it reached (Trill's Aria,
   * Battlerite's Blood Kunai): off an enemy champion to the most hurt allied champion, its caster too, who gets what
   * the shot gives allies (`allyHeal`, `throughAlly`); off an ally (with `stopsOnAlly`) to the nearest enemy champion,
   * who takes `onHit`. No one within it: no jump. `chain`: it goes on jumping (ChainSpec): each time to a champion of
   * the other side if one is in reach (one not struck yet first, else one it has struck before), else to whoever is
   * near and not struck yet: the orb or an enemy's companion, a champion of the same side.
   */
  jump?: { radius: number; chain?: ChainSpec };
  /**
   * With its caster's own spirit out and on nobody (the `spirit` command; flying to its point or hanging), the shot
   * does not leave the caster's hand: the spirit itself tears off from where it is and flies toward the cursor,
   * this shot's `range` at its `speed`, over what stands on the floor. The first enemy it touches takes `onHit`,
   * thrown the way it flies, and the spirit sits on it if it is a champion; touching nobody, it hangs where its flight
   * ends for the time it had left. With no spirit out, or one that sits on somebody, it is a plain shot, and the enemy
   * the spirit sits on is hurt by it but not shoved: throwing them is the spirit's own `yank` (Efua's Spirit Rush).
   */
  companionCharge?: boolean;
  /** Wind-up in seconds while the caster's Spirit sits on the caster herself. */
  selfSpiritCastTime?: number;
}

/** Ground hazard zone (boiling ramen broth, spilled chili sauce) that ticks periodically on enemies inside. */
export interface ZoneSpec {
  /** Tick per enemy from first contact, independently of periodic floor damage. */
  independent?: boolean;
  radius: number;
  duration: number;
  tickInterval: number;
  onTick: OnHit;
  color: string;
  /**
   * Whoever of the other side stands in it `after` seconds on end (on the ground, without stepping out) sinks: gets
   * `status`, once a zone (Chanchu's Bog: a slow that grows into a root, after Battlerite's Chill and Freeze).
   */
  sink?: { after: number; status: readonly StatusSpec[] };
}

export interface GroundAoeAbility extends AbilityCommon {
  /** One needle at the centre or several equally spaced around the rim at impact. */
  plantPins?: number;
  /** Line effects use radius as half-width and delay as their warning or second press window. */
  unravel?: { range: number; interval: number; travel: number; hits: number; status: StatusSpec; extras?: number; distance: number; returnCompanion?: { delay: number; damage: number } };
  seam?: { bends: number; viaCompanion?: boolean; silence: number; distance: number; pullDuration: number };
  embroidery?: { count: number; maxHits: number };
  kind: "groundAoe";
  maxRange: number;
  radius: number;
  /** Seconds between the marker appearing and the explosion (after the cast time, if any). */
  delay: number;
  onHit: OnHit;
  /** Damage added per charge consumed from the caster’s hanging lantern inside the blast. */
  spendsLight?: number;
  /** While the marker is on the ground, enemies inside it are dragged toward its centre at this speed (m/s). */
  drag?: number;
  /** Speed given to crates inside the blast. */
  cratePush?: number;
  /** Purely visual: draw something falling from the sky during the delay; "quills": a shower of quills, not a rock. */
  falling?: boolean | "quills";
  /** Optional lingering ground zone left behind after detonation. */
  leaveZone?: ZoneSpec;
  /**
   * When it goes off, every allied champion inside, the caster included, is healed by `heal` (held back by the heal
   * cap, rules.healCap) and gets `status`: a heal that has to be landed (Battlerite's support heals; Trill's Aria).
   */
  allies?: {
    /** Instant ally-only bloom. A full hold heals more, in the larger circle. */
    bloom?: ChargeSpec & { heal: number; radius: number; shield: number; duration: number };
    heal: number;
    status?: readonly StatusSpec[];
    /**
     * It also feeds the caster's lantern if the lantern hangs inside when it goes off: as this many Mothdust through it
     * would (CompanionDef lantern's `feed`, each up to its most).
     */
    feedsCompanion?: number;
    /** The caster's own companion standing in the circle (the `sanctuary` command) is healed as an ally is, up to its full health. */
    companion?: boolean;
  };
  /**
   * It hangs as a cloud for `duration` seconds from when it goes off (Phalena's Moonpollen): whoever comes into it in
   * that time gets what it gave those inside as it went off, once each: an allied champion `allies` (its caster too),
   * an enemy `onHit`. What they got stays with them when they step out.
   */
  cloud?: { duration: number };
  /** Bonus when the blast hits the enemy carrying the caster's Spirit: cuts `slots` cooldowns and grants energy. */
  spiritResonance?: { slots: readonly AbilitySlot[]; cutCooldown: number; energy?: number };
  /**
   * As it goes off, `count` spheres of blood fly out of each enemy champion it struck, each at `speed` to an allied champion
   * drawn by lot among those within `radius` of that enemy, the caster too, who heals `heal` as it arrives. Nobody that near, or the
   * one it flies to fallen: it is lost.
   */
  spheres?: { count: number; heal: number; radius: number; speed: number };
}

export interface ConeAbility extends AbilityCommon {
  kind: "cone";
  range: number;
  halfAngleDeg: number;
  onHit: OnHit;
  /** Used instead of onHit when the weapon is charged (consumes the charge). */
  empoweredOnHit?: OnHit;
  /**
   * The empowered strike's wind-up, in place of `castTime` (longer: a heavy blow is announced longer, and paces a run of
   * them). Fixed at the press, as a smash's (SmashAbility.empoweredCastTime).
   */
  empoweredCastTime?: number;
  /** Wind-up for a heavy strike started during Frenzy only. */
  frenzyCastTime?: number;
  /**
   * A chain (Battlerite's Freya, Thorn): every `every`-th swing in a row, hit or miss, lands `onHit` in place of the
   * cone's own and starts the chain over; more than `window` seconds without a swing started (a wind-up does not count)
   * starts it over too. An empowered
   * strike is not part of it. A basic attack's only (the chain is the champion's: ChampionUnit.weapon). `castTime`: the
   * last swing's own wind-up, in place of the cone's (a heavier blow announced longer: Battlerite's Jamila), fixed at the
   * press.
   */
  combo?: { every: number; window: number; castTime?: number; onHit: OnHit };
  cratePush?: number;
  /**
   * The caster's own companion hanging in the cone (a `lantern`) is blown this many meters on along the aim, and hangs
   * there for the time it had left.
   */
  blowsCompanion?: number;
  /**
   * The caster's own companion standing as cover in the cone (the `jar` command) is thrown over the caster, the way
   * the caster faces turned round: its command's `toss`.
   */
  tossesCompanion?: boolean;
}

export interface BlinkAbility extends AbilityCommon {
  /** A committed blink. Leave a beam when the body disappears and another on arrival. */
  spotlight?: ZoneSpec & { hidden: number };
  needleStep?: { range: number; snap: number; duration: number; radius: number; onHit: OnHit; viaCompanion?: boolean };
  kind: "blink";
  /** Immaterial frames (ADR 0047). */
  immaterial?: ImmaterialSpec;
  maxRange: number;
  /** A blast centred on the caster before the blink. */
  takeoff?: BlinkAbility["arrival"];
  /** A blast where the caster arrives: everyone within `radius` of that point takes onHit, thrown away from it. */
  arrival?: { radius: number; onHit: OnHit; cratePush?: number };
  /**
   * A puff where the caster was: enemies within `radius` of the point it leaves are put under these statuses. Not a
   * hit: no damage, nothing to counter, and it does not give the caster away. `atArrival`: the same puff where the
   * caster lands too.
   */
  departure?: { radius: number; status: readonly StatusSpec[]; atArrival?: boolean };
  /**
   * With the caster's own companion out within `range` meters, the blink goes to it instead of to the aim: the caster
   * lands beside it (beside its gate, for a `gate` command; never on the ring), on the side the cursor is on.
   */
  toCompanion?: { range: number };
  /**
   * Aimed within `snap` meters of the caster's Spirit within `range` meters, the blink goes to it: hanging, the two swap
   * places; sitting on another fighter, the caster lands beside its host, on the side it came from.
   */
  swapCompanion?: { range: number; snap: number };
}

export interface LeapAbility extends AbilityCommon {
  kind: "leap";
  maxRange: number;
  /** Air time in seconds: nothing reaches the caster from the take-off to the landing (ADR 0067). */
  duration: number;
  /**
   * `allies`: what the landing gives its own side: the caster (an ally of its own, however it lands) and every allied
   * champion inside the landing's radius get these statuses.
   */
  landing: {
    radius: number;
    onHit: OnHit;
    cratePush?: number;
    allies?: readonly StatusSpec[];
    /** It heals every allied champion inside by this much (not the caster). */
    heal?: number;
    /**
     * It thins out from the middle: whole within `from` meters of it, then the damage, the shove and the heal fall
     * evenly to these at `radius`.
     */
    edge?: { from: number; onHit: OnHit; heal?: number };
  };
  /**
   * It goes to an ally, however far off (Dota's Dawnbreaker, Solar Guardian; Solara's Second Dawn): the one nearest the
   * cursor as the wind-up ends, and comes down beside them, on the side the caster came from. With the cursor within
   * `self` meters of the caster (and no ally nearer to it), or with no ally on the field, it goes straight up and comes
   * down where it was. `maxRange` is then 0: the cursor gives no point (`allyLanding` in the sim).
   */
  toAlly?: { self: number };
  /**
   * A blow where it takes off, as it leaves the ground: every enemy within `radius` of the place it leaves takes
   * `onHit` (shoved away from that place), so the leap throws off whoever stood on the caster and is gone (Trill's
   * Sforzando).
   */
  takeoff?: { radius: number; onHit: OnHit; cratePush?: number };
  /** A zone left where it takes off, as it leaves the ground (Borza's caltrops: whoever follows her steps into them). */
  takeoffZone?: ZoneSpec;
  /**
   * The caster's mouth (Champion.mouth) takes its allies along: every allied champion within `radius` as it leaves the
   * ground rides the leap inside it (none when the mouth is full), and is set down beside it where it lands. The caster
   * and every one of them get `status` there (Chanchu's Hitchhiker).
   */
  hitch?: { radius: number; status: readonly StatusSpec[] };
  /** Coming down within this many meters of the caster's own standing fork (the `fork` command) rings it, as a shot that rings it does. */
  ringsCompanion?: number;
  /**
   * Arm the next basic attack when the caster lands. The second leap of a `recast` gives
   * `recast.landed` instead (nothing when that is left out); it is a landing all the same (`touchDown`).
   */
  landed?: boolean;
  /**
   * A second press within `window` seconds of the first leap's start: a second leap of up to `maxRange`, on the
   * cooldown the first one started. It lands without a blow (a way out) unless `blow`: then with the landing's own.
   * `landed`: what its landing gives the caster (none when left out: a way out does not arm the next strike). The
   * window is shown over the champion's head and on its button (`secondPressOf` in the sim, docs/ADDING_CONTENT.md).
   */
  recast?: { window: number; maxRange: number; blow?: boolean; landed?: boolean };
  /**
   * Off a wall: a leap started from a perch (status `perch`), or from within `within` meters of something tall (a tall
   * obstacle, a stake included, or the arena wall) and aimed away from it, reaches `reach` meters further, and its landing also puts `status` on whoever it hits. Only the first leap of
   * a recast can be, unless `always`: then both leaps are, wherever they start.
   */
  offWall?: { within: number; reach: number; status: readonly StatusSpec[]; always?: boolean };
  /**
   * A leap (either press of a recast) that would come down within `snap` meters of something with a top (OBSTACLES
   * `top`: a stake) comes down on it instead: no blow, and the caster perches there for `perch` seconds, as on a line
   * (status `perch`). Dropping off it is a landing, and the first leap's `landed` is what it gives.
   */
  ontoTop?: { snap: number; perch: number };
  /**
   * Back to its own companion (Grakk's Leap to his Standard): aimed within `snap` meters of the caster's companion out
   * on the field, whose middle is within `reach` meters of the caster, the leap goes to it, further than `maxRange`, and
   * comes down beside it on the side the caster leapt from (`companionLanding` in the sim).
   */
  toCompanion?: { reach: number; snap: number };
}

export interface NovaAbility extends AbilityCommon {
  /**
   * It does not strike all at once: a front runs out from where it went off to `radius` in `duration` seconds and
   * strikes each enemy as it reaches them, once. `falloff`: whole within `from` meters of the middle, then the damage
   * and how long each status lasts fall evenly to `min` of themselves at `radius` (Efua's Masquerade).
   */
  wave?: { duration: number; falloff?: { from: number; min: number } };
  kind: "nova";
  radius: number;
  onHit: OnHit;
  cratePush?: number;
  /**
   * For `duration` after it goes off, enemy projectiles that come within `radius` of the caster are turned away from
   * it (thrown outward, still theirs): a push for shots.
   */
  deflect?: { radius: number; duration: number };
  /**
   * A second burst round its caster's own spirit while it hangs or sits on anybody but the caster (the `spirit`
   * command; not flying): enemies within `radius` of the spirit take the same `onHit`, from the spirit: a status that
   * walks its bearer (a fear) walks it away from the spirit, not from the caster. An enemy it sits on is always in it,
   * and runs from the caster (the spirit is on its back, and goes where it goes). An enemy in both bursts takes the one whose
   * middle is nearer (Efua's Dread).
   */
  companionBurst?: { radius: number };
}

/**
 * A wind round the caster for `duration`, going where it goes (Battlerite's Gust, without turning shots): enemies on
 * the ground within `radius` of the caster are blown straight away from it at `speed` m/s, as a drag is (not a shove:
 * it stops at what it meets, no slam, no stun, and it breaks no wind-up). A light or adrift body is blown faster
 * (rules.displacement). Each enemy champion it first touches is put under `status`, once a gust (not a hit: no
 * damage, nothing to counter; it wakes no sleeper). The orb is blown off as well. As it rises, the caster's own
 * companion hanging within `radius` (a `lantern`) is blown `blowsCompanion` meters on along the aim, and crates within
 * it are sent off at `cratePush`.
 */
export interface GustAbility extends AbilityCommon {
  kind: "gust";
  radius: number;
  duration: number;
  speed: number;
  status?: readonly StatusSpec[];
  blowsCompanion?: number;
  cratePush?: number;
}

/**
 * A stripe of fire across the aim, `halfLength` each side of the point (up to `maxRange` away), `halfWidth` thick, for
 * `duration`. It blocks nothing. Enemies inside take `onTick` every `tickInterval`. Its owner's shots that cross it
 * are kindled (ProjectileSpec.kindled), and its owner's companion that touches it is charged (CompanionDef.charged).
 */
/** What a shot boosted by a firewall it crossed (FirewallAbility.shotBoost) adds to every hit it lands. */
export interface ShotBoost {
  damage: number;
  status?: readonly StatusSpec[];
}

export interface FirewallAbility extends AbilityCommon {
  once?: boolean;
  /**
   * What it puts on each allied champion, the caster included, the first time they touch it (needs `once`): a gate
   * that shields its own side as they walk through.
   */
  allies?: readonly StatusSpec[];
  /**
   * Its owner's shots that cross it are boosted from then on, on every hit they land (a disc's way back too): `damage`
   * more, and `status` put on as well. Not the `kindled` of a shot, which any of its owner's
   * firewalls lights and which replaces what the shot lands.
   */
  shotBoost?: ShotBoost;
  kind: "firewall";
  maxRange: number;
  halfLength: number;
  halfWidth: number;
  duration: number;
  tickInterval: number;
  onTick: OnHit;
}

/**
 * A shock along the ground from in front of the caster, `range` long along the aim. Everyone within `hitHalfWidth` of
 * its line takes onHit, thrown straight away from the line to the side they stand on. `opensAfter` seconds later (the
 * shove has carried them out) a furrow opens along the line, `furrow.halfWidth` wide, for `furrow.duration`: bodies
 * cannot cross it (it is solid to walking, dashing, rolling, and a slam), shots and sight pass over it, and what flies
 * or leaps passes over it too. It cannot be broken.
 */
export interface FaultLineAbility extends AbilityCommon {
  /** Fraction of the wind-up spent on the floor before leaping until release: in the air nothing reaches him (ADR 0067). */
  takeoffShare: number;
  kind: "faultLine";
  range: number;
  hitHalfWidth: number;
  onHit: OnHit;
  furrow: { halfWidth: number; duration: number; opensAfter: number };
  cratePush?: number;
}

export interface CounterAbility extends AbilityCommon {
  /** Defer punish until the two units move this much further apart. */
  knot?: { duration: number; distance: number };
  kind: "counter";
  duration: number;
  moveMultiplier: number;
  punishRange: number;
  punish: OnHit;
  /** Statuses the caster puts on itself when the stance is struck, whoever struck it from wherever (Zari's haste). */
  answered?: readonly StatusSpec[];
  /**
   * A counter that is struck vaults instead of punishing: the caster leaps (`duration` seconds in the air) over the
   * attacker to land `behind` meters behind it; an attacker further than `reach` away is not vaulted over: the leap
   * goes `fallback` meters toward the aim. The strike is empowered when it lands, not when the
   * hit is blocked, and the attacker takes nothing (`punish` is not dealt).
   */
  vault?: { behind: number; reach: number; fallback: number; duration: number };
}

export interface ChannelAbility extends AbilityCommon {
  kind: "channel";
  duration: number;
  moveMultiplier: number;
  tickInterval: number;
  radius: number;
  unstoppable: boolean;
  onTick: OnHit;
  /** What each tick puts on allied champions inside, the caster included (a heal over time while they stay in). */
  allyTick?: readonly StatusSpec[];
  /** Each tick feeds the caster's lantern if it hangs inside (as a shot with `throughCompanion: feed` does). */
  feedsCompanion?: boolean;
  /**
   * What enemies inside take when the channel runs its whole length; nothing when it is stopped or cut short. The
   * circle and the cast bar are its warning: whoever walks out in time is spared (Phalena's Vigil: a sleep).
   */
  finale?: OnHit;
}

/** Raises a wall across the line of aim. It blocks both sides, can be broken and slammed into, and comes down when its time is up. */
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
 * caster to the end of the charge and `carry.beyond` meters further: into something hard it is a slam (with the carry's
 * own `slamStun` and `slamDamage`), into wood a bump (BODY_IMPACT).
 */
/**
 * Held to go further: how far a charge (DashAbility) or a rolling companion (the `roll` command) goes is set by how
 * long its key is held, not by where the cursor is. From the press, `time` seconds of holding take it from `minRange`
 * to `maxRange` (in between, the share held). The wind-up (castTime, the roll's `windup`) still runs its full length:
 * let go early, it goes shorter once the wind-up is over; held to the end of `time`, it goes on its own. The aim at
 * that moment gives the direction.
 */
export interface ChargeSpec {
  time: number;
}

export interface DashAbility extends AbilityCommon {
  kind: "dash";
  /** Immaterial frames (ADR 0047). */
  immaterial?: ImmaterialSpec;
  /**
   * The charge goes to the aim point: at least `minRange` (however close the cursor is), at most `maxRange`. With a
   * `charge`, the key held sets the distance between them instead (ChargeSpec).
   */
  minRange: number;
  maxRange: number;
  charge?: ChargeSpec;
  /** Seconds the full distance takes. */
  duration: number;
  /**
   * With `knockback.over` (a throw over the caster), the first body caught is not carried: the charge stops there and
   * throws it over the caster (Gochu's Crab Slide). The orb is thrown so too.
   */
  onHit: OnHit;
  /** Whoever the charge catches is carried to its end and `beyond` meters further. Left out for a charge that throws. */
  carry?: { beyond: number; slamStun?: number; slamDamage?: number };
  /** From the start of the wind-up to the end of the charge no control stops the caster (no stun, no shove, no root). */
  unstoppable?: boolean;
  cratePush?: number;
  /** Running into the caster's own resting companion sends it rolling along the charge (see SmashAbility); the charge ends there. */
  companionPush?: number;
}

/**
 * A blow into the ground in front of the caster: a circle of `radius` whose middle is `distance` meters ahead, toward
 * the aim. `companionPush`: the caster's own companion, if it lies as cover inside the circle (a `roll` command), is sent
 * rolling again, away from the caster, this many meters. It runs over enemies as on its first roll, and the cover
 * time it had left keeps running.
 */
export interface SmashAbility extends AbilityCommon {
  kind: "smash";
  distance: number;
  radius: number;
  onHit: OnHit;
  /** Used instead of onHit when the weapon is charged (consumes the charge), on a circle of `empoweredRadius` if given. */
  empoweredOnHit?: OnHit;
  empoweredRadius?: number;
  empoweredMoveMultiplier?: number;
  empoweredEdgeDamage?: number;
  /**
   * The empowered blow's wind-up, in place of `castTime` (longer: a heavier blow is announced longer). The cast is
   * fixed at the press: a blow pressed empowered winds up this long and lands empowered.
   */
  empoweredCastTime?: number;
  /**
   * A strike that charges by itself (Battlerite's Ulric, Ruh Kaan, Sirius): every `every` seconds without the buff, the
   * weapon charges and stays ready until the next strike. The clock is the champion's
   * (ChampionUnit.weapon.charge) and stands while the buff is on.
   */
  charges?: { every: number };
  cratePush?: number;
  companionPush?: number;
}

/** Stands still for `duration`. A shield stance grants POWER on break. Other braces grant immunity and end in a burst. */
export interface BraceAbility extends AbilityCommon {
  kind: "brace";
  /** Shield stance instead of immunity and a burst. A broken shield grants POWER. */
  empowerOnBreak?: boolean;
  duration: number;
  radius: number;
  onHit: OnHit;
  cratePush?: number;
}

/** A ring of walls around the aim point. Inside it, slam damage is multiplied (for everyone, the caster included). */
export interface RingAbility extends AbilityCommon {
  kind: "ring";
  spiked?: boolean;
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
 * Flies above the ground for `duration`: knockbacks and pulls do nothing, and crates and low barriers (wood)
 * are passed over. Tall walls (whatever blocks sight: concrete, pillars, raised walls), the orb and the arena wall
 * still stop it. Casting remains available, and where it ends is where the champion comes down.
 */
export interface HoverAbility extends AbilityCommon {
  kind: "hover";
  duration: number;
  moveMultiplier: number;
}

/**
 * Opens a gravity well `distance` meters in front of the caster (toward the aim) for `duration`. Enemy projectiles
 * that fly into it are swallowed. It does not move units.
 */
export interface GravityWellAbility extends AbilityCommon {
  /** One pulse around the caster when the well opens. */
  blast?: BuffAbility["blast"];
  kind: "gravityWell";
  distance: number;
  radius: number;
  duration: number;
  /**
   * When the well closes, the shots it swallowed fly back out the way they came, from where each went in, as the
   * caster's: they hit the caster's enemies, credited to it, with a fresh range.
   */
  returns?: boolean;
  /**
   * With its caster's companion holding a gate pair open (the `gate` command), a shot it swallows goes on through at
   * once: out of the gate under the companion, flying on the way it flew, as the caster's, with the range it had
   * left (Senba's Pleat and her Crane). `returns` wins: what is kept is not passed.
   */
  throughGate?: boolean;
}

/**
 * Fast ground dash toward the aim point that slips past other champions and can leave a trail of hazard zones.
 */
export interface ScurryAbility extends AbilityCommon {
  kind: "scurry";
  /** Immaterial frames (ADR 0047). */
  immaterial?: ImmaterialSpec;
  minRange: number;
  maxRange: number;
  duration: number;
  trail?: { count: number; zone: ZoneSpec };
  /** Through its caster's own companion's well (the `well` command) the scurry carries on this many meters further, once. */
  companionCarry?: number;
  /**
   * Into its caster's own companion standing as cover (the `jar` command), the scurry ends inside it: its command's
   * `hide` (ADR 0059).
   */
  hidesInCompanion?: boolean;
  /**
   * It no longer slips past what is on its way but shoves it aside: an enemy it reaches takes `onHit` (its knockback
   * away from the slide's line, once a slide), the orb the same, and a crate is sent off sideways at `cratePush` m/s.
   * Neither stops the slide.
   */
  shoves?: { onHit: OnHit; cratePush: number };
  /**
   * What passing through a body does (Battlerite's Intervene; Solara's Sunrise). An enemy it goes through (its
   * companion, the orb) takes `onHit`. An allied champion gets `allies`, and so does its caster, once a dash. With
   * `companion`, the caster's own companion standing on the way gets the heal of `allies` too, and nothing more comes of
   * it: no heal for the caster, no button back, no strike armed. It goes through every body: the orb and what lies as
   * cover do not stop it (a wall and an obstacle do).
   * `again`: passing an ally gives the button back at once, from the same one not sooner than `wait` seconds later.
   * `empowers`: passing through anybody arms the caster's next empowered strike. Each body once a dash.
   * `weapon`: its caster's weapon lying where it was thrown (ProjectileSpec.thrown) is an ally on the way too, and is
   * taken up.
   */
  through?: {
    onHit: OnHit;
    allies: { heal: number; status?: readonly StatusSpec[] };
    companion?: boolean;
    weapon?: boolean;
    again: { wait: number };
    empowers?: boolean;
  };
  /**
   * Held to slide (Rosmar's Belly Slide): the cursor at the press gives only the direction, and the slide goes on for as
   * long as its key is held, at `maxRange / duration` m/s, to `maxRange` at most. Let go sooner, it ends, but never
   * before `minRange`: the key let go of early is read when the shortest slide is over.
   */
  held?: boolean;
  /**
   * To its caster's own companion lying as cover (Rosmar's Anchor): pressed with the cursor within `snap` meters of
   * it and the companion within `reach`, the slide goes to it, at the same speed, and ends against it, held or not.
   */
  toCompanion?: { reach: number; snap: number };
}

/**
 * A blast in front and a slide back the other way: a cone toward the aim (`cone`), and the caster is thrown `distance`
 * meters in `duration` seconds away from where it aimed, along the ground, as a scurry runs: it stops at anything
 * solid and slips past champions. The wind-up draws both the cone and the way back.
 * `arc`: thrown through the air instead, as a leap flies (`ChampionUnit.leap`): over anything on the way, a tall wall
 * included, to `distance` meters back (inside the arena wall, set clear of what it would come down in), with no blow
 * where it lands.
 * `reloads`: the caster's magazine (ProjectileAbility.magazine) is full again, at once.
 * `kicksCompanion`: the caster's own companion inside the cone is kicked on along the aim (its command's `kick`).
 */
export interface RecoilAbility extends AbilityCommon {
  kind: "recoil";
  distance: number;
  duration: number;
  cone: { range: number; halfAngleDeg: number; onHit: OnHit };
  arc?: boolean;
  cratePush?: number;
  reloads?: boolean;
  kicksCompanion?: boolean;
}

/**
 * Vanishes in a cloud: unseen by enemies for `duration`, however close they stand (only an eye that misses nothing,
 * CompanionDef.revealRange, or the `revealed` status sees through it). Moves faster meanwhile, and the next empowered
 * strike is ready until used. Starting any other ability or taking a direct hit ends only the veil. The cloud where it
 * began stays visible: the enemy knows where it started.
 */
export interface VeilAbility extends AbilityCommon {
  kind: "veil";
  duration: number;
  moveMultiplier: number;
  /**
   * What the empowered strike out of this veil lands, in place of the strike's own `empoweredOnHit`: an ambush of
   * another kind (a shove instead of a heavy pinch).
   */
  ambush?: OnHit;
}

/**
 * Curls up and spins on the spot for `windup` seconds, then rolls along the ground toward the aim point as it is at
 * that moment (`minRange`..`maxRange`). The spin is the telegraph, and part of the ability: the cooldown is paid when
 * the button is pressed, so it cannot be started and dropped for free. The first enemy in the way takes onHit, thrown
 * the way the roll goes, and the roll ends there. It stops at anything solid. From the start of the spin to the end
 * of the roll the caster is under `guard`.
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
  /** `fan`: the answer is a fan of these; without it, one projectile. */
  retaliate: { interval: number; fan?: FanSpec; projectile: ProjectileSpec };
}

/**
 * A shield raised to the aim (status `block`): for `duration` the caster holds its guarded side, `halfAngleDeg` either
 * side of its facing, toward the cursor, turning at `turnRateDeg` and walking at `moveMultiplier`. A direct hit from
 * inside that arc is stopped whole: no damage, no status, no shove or pull, a shot ends on it (a piercing one too); a
 * blow that is not a shot gets its dealer `punish` (Battlerite's Bulwark); with `punishShots`, a shot's dealer gets it
 * too, wherever it stood (Tenebra's Wax Seal: whoever strikes it gets her candle). Unlike a counter it is not spent by the
 * first hit and a shove does not break it; it is walked round, struck from below (ground strikes) or waited out.
 * Burns, zones and slams have no side. The caster cannot attack or cast meanwhile. Cancelling (C) drops it.
 * `stores`: when the stance ends, however it ends, the caster gets a shield worth `share` of the damage it stopped, at
 * most `max`, for `duration` seconds (Grakk's Shield Wall).
 */
export interface BlockAbility extends AbilityCommon {
  kind: "block";
  duration: number;
  moveMultiplier: number;
  halfAngleDeg: number;
  /** Degrees per second. */
  turnRateDeg: number;
  punish?: OnHit;
  punishShots?: boolean;
  stores?: { share: number; max: number; duration: number };
}

/**
 * Puts status effects on the caster, and on every ally within `radius` (0: the caster alone). `cleanse` first removes
 * control and debuffs from all of them. A haste sprint, a team shield, a purge: all data, no new sim code.
 */
export interface BuffAbility extends AbilityCommon {
  plantPin?: boolean;
  reinforce?: { amount: number; limit: number };
  /**
   * A blow round the caster as the buff goes on: every enemy within `radius` takes `onHit`, thrown away from the caster
   * (as a leap's take-off throws them), the orb too.
   */
  blast?: { radius: number; onHit: OnHit; cratePush?: number };
  /**
   * On an ally (`target`) it is a link instead of the statuses: for `duration` seconds they take `share` less from every
   * hit, past their shield, until they and the caster are more than `range` meters apart. Nobody pays for it.
   */
  ward?: { share: number; range: number; duration: number };
  kind: "buff";
  radius: number;
  /**
   * On one champion instead of round the caster: the allied champion nearest the cursor within `range` meters of the
   * caster, the caster included (Battlerite's ally shields: no aim to land, the cursor picks). `radius` is then 0.
   */
  target?: { range: number };
  status: readonly StatusSpec[];
  cleanse?: boolean;
  /**
   * First throws off what holds back a walk (a slow, a root, a ground, adrift; not a stun, a fear or a lure), as
   * MeltAbility.frees does: a purge for a sprint.
   */
  frees?: boolean;
  /** Its statuses go on the caster's companion too, wherever it is (Borza's Hound runs the chase with her). */
  companion?: boolean;
  /**
   * The statuses last `duration` seconds instead of their own while an enemy within `range` meters of the caster has
   * the status `on` (Borza's Give Chase is longer with a quarry in [prey] near).
   */
  longerNear?: { on: StatusId; range: number; duration: number };
  /**
   * Paid for with the caster's drum (ProjectileAbility.magazine): every round left in it is spent, and each status
   * lasts `perRound` seconds a round instead of its own duration (which is written for a full drum). The drum is
   * empty after it and reloads. It does not start on an empty drum.
   */
  spendsMagazine?: { perRound: number };
}

/**
 * Trades places with a double (the `double` companion command; a copy of the Hall of Mirrors): the caster and the one
 * of its doubles that shoots and stands nearest the cursor swap where they stand, at once. With none out it is a blink
 * of up to `maxRange` that leaves a still image of the caster where it was for `image` seconds: a double that pops on
 * any hit and does not shoot.
 */
export interface SwitchAbility extends AbilityCommon {
  kind: "switch";
  /** Immaterial frames (ADR 0047). */
  immaterial?: ImmaterialSpec;
  maxRange: number;
  image: number;
}

/**
 * A stance of `duration`, walked at `moveMultiplier`, that no enemy sees: the next direct hit "pops" the caster instead
 * of landing (no damage, no status, no shove). With a double out, the caster was the double: it stands where the double
 * stood, and the double is spent. With none, it steps `step` meters toward its aim under a veil (`veil`: as a
 * VeilAbility hides). Ground strikes, burns, zones and slams are not turned, as with a counter.
 * `cloud`: where the pop happens, enemies within `radius` are put under these statuses (not a hit).
 */
export interface FakeOutAbility extends AbilityCommon {
  kind: "fakeOut";
  duration: number;
  moveMultiplier: number;
  step: number;
  veil: { duration: number; moveMultiplier: number };
  cloud?: { radius: number; status: readonly StatusSpec[] };
}

/**
 * `count` of the caster on a ring of `radius` around a point up to `maxRange` away, for `duration`: the point is where
 * the cursor was when the wind-up started; when it ends the caster is moved to the ring place nearest its cursor and
 * the other places are filled with doubles (they pop on any hit and repeat the shots the `double` command repeats, at
 * `damage` of their damage). A place inside something solid is skipped. While it lasts, a `switch` is ready again
 * after `switchCooldown`.
 */
export interface MirrorsAbility extends AbilityCommon {
  kind: "mirrors";
  /** Immaterial frames (ADR 0047): the end of the wind-up, before she is one of the copies. */
  immaterial?: ImmaterialSpec;
  maxRange: number;
  radius: number;
  count: number;
  duration: number;
  damage: number;
  switchCooldown: number;
}

/**
 * Sinks into a puddle for `duration`: invulnerable (status `invulnerable`, on for that long), crawling at
 * `moveMultiplier`, slipping past champions, and able to do nothing else. Then it rises: enemies within `radius` take
 * `onRise` (a touch when it deals no damage). `companionRise`: if the caster's own companion is on the field within
 * this many meters at that moment, the caster rises where the companion is instead of where it crawled to.
 */
export interface MeltAbility extends AbilityCommon {
  kind: "melt";
  duration: number;
  moveMultiplier: number;
  radius: number;
  onRise: OnHit;
  companionRise?: number;
  /** False: it can be hit on the way (a wisp, not a puddle under the floor). Invulnerable when left out. */
  invulnerable?: boolean;
  /** Going under throws off what holds back its walk (a slow, a root, a ground, adrift): Battlerite's Burrow. */
  frees?: boolean;
  /**
   * Its own button pressed again this many seconds or more after it went under: it rises at once. The time it can
   * still be pressed is shown over the champion's head and on its button (`secondPressOf` in the sim).
   */
  recastAfter?: number;
}

/**
 * Raises an effigy `distance` meters in front of the caster, toward the aim: a solid body of `radius` with `hp`
 * health that nothing moves, standing for `duration`. It stands for one enemy champion, its victim: the nearest one
 * within `link` meters of where it rises that the caster's side sees. It holds that one to its end, in sight or not:
 * meanwhile the victim has the statuses in `holds`, for as long as the effigy stands. A victim on the ground further than
 * `link` from it, however it got there (walked, shoved, carried), takes `onLeave`, and the effigy is gone. What the
 * caster's side does to the effigy is done to the victim where it stands: `share` of the damage, every status, every
 * shove and pull as the same displacement. The victim's side breaks the effigy by hitting it, and the victim feels
 * nothing of that. It ends with its time or its health, and when the caster or the victim dies, and then `onLeave` does
 * not land. With nobody to take where it would rise, it does not start (ADR 0033).
 */
export interface EffigyAbility extends AbilityCommon {
  kind: "effigy";
  /** How near the effigy an enemy champion has to be to be its victim, and how far from it that one may go (meters, from the effigy's middle to theirs). */
  link: number;
  /** The statuses its victim has while it stands (without a strength of their own). */
  holds: readonly StatusId[];
  /** What the victim takes for leaving the link. */
  onLeave: OnHit;
  distance: number;
  duration: number;
  hp: number;
  radius: number;
  share: number;
  /** What the effigy is to a body thrown into it while it stands (as CompanionDef.cover). */
  cover: SolidTraits;
}

/**
 * A crease across the aim through a point up to `maxRange` away, `halfLength` to each side of it. `delay` seconds after
 * it is drawn (the far side shaded, an arrow across the line), the floor beyond it folds over: every enemy champion on
 * the ground within `depth` meters beyond the line (the side away from where the caster stood) takes `onHit` and is
 * put at its mirror image across the line. A mirror place inside something solid: the nearest free place, and on top
 * what a shove into it would end in: a slam for something hard (rules.slam), a bump for wood (rules.bump, ADR 0029).
 * Allies, companions and the orb are not moved; whoever leaps or floats is over it.
 */
export interface FoldOverAbility extends AbilityCommon {
  kind: "foldOver";
  maxRange: number;
  halfLength: number;
  depth: number;
  delay: number;
  onHit: OnHit;
}

/** Summons the champion's companion and sends it to the aim point. What it does there is in CompanionDef.command. */
export interface CompanionCommandAbility extends AbilityCommon {
  kind: "companionCommand";
  /** Immaterial frames (ADR 0047) cut from the step of a split double (the `double` command's `split`). */
  immaterial?: ImmaterialSpec;
}

/**
 * A stance with a mouth (Champion.mouth): for `duration` the caster holds its mouth open toward its facing,
 * `halfAngleDeg` either side. Every enemy shot that comes within `reach` meters of it from inside that arc is
 * swallowed: no damage, and it is held in the mouth. When the stance runs its time, the mouth spits them all back
 * along the aim at once (a fan, `spit.spreadDeg` apart), each as the caster's own with the whole of its own range;
 * shut early (a stun, a silence), it loses them. A direct blow that is not a shot, from inside the arc, is swallowed
 * too: negated, and whoever dealt it gets `punish`. Ground strikes come from below and are not stopped, nor is
 * anything from outside the arc; burns, zones and slams have no side. The caster cannot attack or cast meanwhile and
 * walks at `moveMultiplier`. It cannot be started while the mouth is full.
 */
export interface MawAbility extends AbilityCommon {
  kind: "maw";
  duration: number;
  moveMultiplier: number;
  halfAngleDeg: number;
  reach: number;
  punish: readonly StatusSpec[];
}

/**
 * Swallows everything in a cone in front of the caster (`range`, `halfAngleDeg`) for up to `hold` seconds: every
 * champion, friend and foe (ChampionUnit `inside` in the sim, out of the fight for everything), and every crate, barrel
 * and the orb. Meanwhile the caster's radius is `swell` times its own, no control stops it, and it walks at
 * `moveMultiplier`; of its buttons only those in `usable` can be used. Every `tickInterval`
 * the enemies inside take `enemyTick` damage and the allies get `allyTick`. A lit barrel goes on burning inside: if it
 * goes off there, it blows up where the caster stands and everything comes out with nothing more. The same button
 * again, or the time running out, spits everything out in front, each along its own way at random within the cone:
 * enemies take `release`, thrown that way; allies land at a random point of the cone (`range` times between
 * `allyReach` and 1) with `allyRelease`; crates and barrels fly at `crateSpeed`; the orb is set down in the cone.
 * `cough` damage taken while it is full, or its death, lets everything out where it stands, with nothing more.
 */
export interface GulpAbility extends AbilityCommon {
  kind: "gulp";
  range: number;
  halfAngleDeg: number;
  hold: number;
  swell: number;
  moveMultiplier: number;
  tickInterval: number;
  enemyTick: number;
  allyTick: readonly StatusSpec[];
  release: OnHit;
  allyRelease: readonly StatusSpec[];
  allyReach: number;
  allyFlight: number;
  crateSpeed: number;
  usable: readonly AbilitySlot[];
  cough: number;
}

/**
 * What the basic attack's button is while its champion's mouth is full (MouthSpec.spit): what is held is spat out
 * along the aim. A caught shot flies on as the spitter's own, with what it carried (several: a fan `spreadDeg`
 * apart). A crate is thrown at `crateSpeed` m/s (a flying crate hurts who it hits: rules.obstacles), the orb at
 * `orbSpeed` (it rams who it hits: rules.orbPush). An allied
 * champion is thrown `ally.distance` meters in `ally.duration` seconds, lands on its feet and gets `ally.status`. The
 * champion's own companion flies as `companion` (the `ride` command says what it does where it lands).
 */
export interface SpitAbility extends AbilityCommon {
  kind: "spit";
  spreadDeg: number;
  crateSpeed: number;
  orbSpeed: number;
  ally: { distance: number; duration: number; status: readonly StatusSpec[] };
  companion: { speed: number; range: number; radius: number; visual: ProjectileVisual };
}

/**
 * A mouth (Chanchu): it holds one thing at a time, for up to `hold` seconds (an allied champion: `allyHold`, and that
 * ally gets out early with its own mobility key). What goes in: a shot caught by a MawAbility, and what a tongue
 * (ProjectileAbility.tongue) brings: a crate, the orb, an allied champion, the champion's own companion. While it is full the
 * basic attack's button is `spit`, and what would put a second thing in (a tongue, a maw) cannot be started. A thing
 * whose time runs out is dropped in front of the champion: an ally steps out, a crate or the orb drops, a shot is gone, the
 * companion rides its owner. What is in the mouth is shown to everyone.
 */
export interface MouthSpec {
  hold: number;
  allyHold: number;
  spit: SpitAbility;
}

/**
 * A shot only allies catch. It flies like a projectile (anything solid stops it) and ignores enemies. The first
 * allied champion it reaches gets a button back: of that ally's buttons in COOLDOWN_SLOTS that are on cooldown, the
 * one it used last is ready again. Its caster's own fork on the field (the `fork` command) catches it too, and then
 * the button given back is the caster's own (never this one). Whoever catches it, the shot ends there. Caught by
 * someone with nothing to give back, this ability's cooldown is `emptyCooldown` instead of its own.
 */
export interface EncoreAbility extends AbilityCommon {
  kind: "encore";
  speed: number;
  range: number;
  radius: number;
  emptyCooldown: number;
  /**
   * The shot hits the enemy too: the first enemy it reaches takes `onHit` (a shot's hit, as any), and the button goes
   * on `cooldown` instead of its own. Without it, it flies through enemies (Ulric's heal that turns into a blow).
   */
  onEnemy?: { onHit: OnHit; cooldown: number };
  visual: ProjectileVisual;
}

/**
 * A dome at the aim point (up to `maxRange` away) for `duration`. It blocks nothing and hurts nobody. Enemy
 * projectiles inside it fly at `shotSpeed` of their speed (0.35: at 35%), and every `tickInterval` it puts `status`
 * on the enemy champions inside (not a hit: nothing to counter, and it gives nobody away).
 */
export interface SlowDomeAbility extends AbilityCommon {
  kind: "slowDome";
  maxRange: number;
  radius: number;
  duration: number;
  shotSpeed: number;
  tickInterval: number;
  status: readonly StatusSpec[];
}

/**
 * A lunge into a body (Battlerite's Infest, Bloodline Champions' Possession; ADR 0073). After the wind-up the caster
 * lunges up to `range` in `duration` seconds, no further than the cursor; it stops at what is solid. The first champion in
 * its way, friend or foe, or its own bat (CompanionCommand `bat`), is its host: it goes inside (UnitBase.inside).
 * - An enemy: stunned while the caster is inside, `enemy.hold` at most. As the caster bursts out the host takes
 *   `enemy.onHit`. With `enemy.puppet` it is not stunned but walked: where the caster's movement keys say, at its own
 *   pace (status `puppet`). Freed of the hold by somebody, it is left at once. One that cannot be held (unstoppable) takes that at once and is not entered.
 * - An allied champion: inside for up to `ally.time`, and it has `ally.status` meanwhile.
 * - Its own bat (`intoCompanion`), which hangs still from its patrol while its owner winds up and lunges with the cursor within
 *   `call` meters of it, caught within `touch` meters more than a body: inside for up to `time`, and the bat is
 *   its to play as a fighter. It has `hp` more health, walks where its champion's keys say at `speed`, and the basic attack's
 *   button is its `bite`, a swing ahead every `interval` seconds. Control, slows and shoves take hold of it as of a
 *   champion. Left, it carries home what it drank (the `bat` command).
 * The same key again lets the caster out of either at once. Out, it slides up to `out.distance` toward the cursor in `out.duration`, past bodies, not through walls. Its host gone
 * from the field (dead, swallowed), it is out where the host was.
 * The orb is no host: it takes `enemy.onHit` and ends the lunge.
 */
export interface PossessAbility extends AbilityCommon {
  kind: "possess";
  range: number;
  duration: number;
  enemy: { hold: number; onHit: OnHit; puppet?: boolean };
  ally: { time: number; status: readonly StatusSpec[] };
  out: { distance: number; duration: number };
  intoCompanion?: { time: number; hp: number; speed: number; call: number; touch: number; bite: { range: number; halfAngleDeg: number; interval: number; onHit: OnHit } };
}

/**
 * A vein: a tie of blood. At the end of the wind-up it takes hold of the first champion within `radius` of the line to
 * the cursor, up to `range`, nothing tall in between, friend or foe (or the orb). Meeting nobody, it is
 * thrown for nothing, and nothing is paid for it.
 * - A friend: heals `heal` at once and `drip` for every hit of the caster's (or of its bat's) on an enemy
 *   champion or the orb.
 * - An enemy, or the orb: takes `enemy.onHit` at once (turned, it holds nobody), has `enemy.status` while it is held, and every such hit on them heals the caster `enemy.drip`.
 * It holds for `time` seconds, and breaks when the two are more than `leash` apart, or one of them leaves the field.
 */
export interface VeinAbility extends AbilityCommon {
  kind: "vein";
  range: number;
  radius: number;
  heal: number;
  drip: number;
  time: number;
  leash: number;
  enemy: { onHit: OnHit; drip: number; status?: readonly StatusSpec[] };
  /** As it takes hold the caster pays for it in blood (BloodSpec): every charge it holds, and health for each it is short of the full count. */
  paysBlood?: boolean;
}

/**
 * An undo. The caster and every living allied champion within `radius` go back to where they stood `seconds` ago
 * (the nearest free place, if that spot is taken now) and to the health they had then, if it was more than they have
 * now, with their heal cap (rules.healCap) as it was; control and debuffs fall off them. The dead stay dead; energy
 * and cooldowns are not given back. The sim keeps, for every champion of a team that has such an ability, a short
 * history sampled every `sampleInterval` seconds (ChampionUnit.past).
 */
export interface RewindAbility extends AbilityCommon {
  kind: "rewind";
  radius: number;
  seconds: number;
  sampleInterval: number;
}

/**
 * A grab and a throw. When the wind-up ends, the nearest enemy champion in the cone (`range`, `halfAngleDeg`) that can
 * be moved is caught and held overhead for `hold` seconds: it can do nothing and goes where the caster goes (it cannot
 * be shoved or pulled out of his hands), while the caster ignores control and walks at `moveMultiplier`. Then it is
 * thrown along the caster's aim as it is at that moment: `onHit`, whose knockback is the throw (a slam into anything
 * solid, like any shove). The sweep of the grab bats the orb and the crates in the cone as a blow of `onHit` does
 * (the shove rule), catch or no catch. With nobody to catch, that is all it does: the cost is spent.
 */
export interface HeaveAbility extends AbilityCommon {
  kind: "heave";
  range: number;
  halfAngleDeg: number;
  hold: number;
  moveMultiplier: number;
  onHit: OnHit;
  cratePush?: number;
}

/**
 * Sets a trap on the floor at the aim point (up to `maxRange` away). It is seen by everyone while it arms (`armTime`),
 * then only by its own side and by enemies within `revealRange` of it. The first enemy that walks onto it after that
 * (a champion, a companion; not what flies or leaps) takes `onHit`, and it is gone. It lies `duration` seconds once
 * armed. A trap past `maxActive` of the same ability takes the oldest away (Borza's Snare, Battlerite's Bear Trap).
 */
export interface TrapAbility extends AbilityCommon {
  kind: "trap";
  maxRange: number;
  radius: number;
  armTime: number;
  duration: number;
  revealRange: number;
  maxActive: number;
  onHit: OnHit;
}

export type Ability =
  | ProjectileAbility
  | GroundAoeAbility
  | ConeAbility
  | SmashAbility
  | BlinkAbility
  | LeapAbility
  | NovaAbility
  | GustAbility
  | CounterAbility
  | ChannelAbility
  | WallAbility
  | DashAbility
  | BraceAbility
  | RingAbility
  | HoverAbility
  | GravityWellAbility
  | VeilAbility
  | ScurryAbility
  | TrapAbility
  | RecoilAbility
  | RollAbility
  | BristleAbility
  | BlockAbility
  | BuffAbility
  | FirewallAbility
  | FaultLineAbility
  | CompanionCommandAbility
  | SwitchAbility
  | FakeOutAbility
  | MirrorsAbility
  | MawAbility
  | GulpAbility
  | SpitAbility
  | MeltAbility
  | EffigyAbility
  | FoldOverAbility
  | EncoreAbility
  | SlowDomeAbility
  | PossessAbility
  | VeinAbility
  | RewindAbility
  | HeaveAbility;

export type AbilityKind = Ability["kind"];

/** How a companion fights while it is out, if it does. */
export type CompanionAttack =
  | { kind: "none" }
  | { kind: "ranged"; projectile: ProjectileSpec }
  /** Bites the target it is engaged with. It gives up further than `leash` from its owner. */
  | { kind: "melee"; interval: number; damage: number; leash: number; chaseSpeed: number };

/** A companion is not on the field until it is commanded: it appears beside its owner, does this, and leaves. */
export type CompanionCommand =
  | {
      kind: "magnet"; maxRange: number; duration: number;
      radius: number; innerRadius: number; innerSlow: number; edgeSlow: number; interval: number;
      shieldPerDisc: number; shieldDuration: number;
    }
  /** Flies to the point and holds it for `duration`, shooting at enemies in range. */
  | { kind: "sentry"; maxRange: number; duration: number; interval: number; range: number }
  /** Sprints to the point; the first enemy champion touched takes onHit, then the companion fights for engageTime. */
  | {
      kind: "pounce";
      maxRange: number;
      onHit: OnHit;
      engageTime: number;
      searchRange: number;
      searchEngageTime: number;
      /** The pounce lands `perMeter` damage more for every meter it ran on this command, up to `max` in all (a run-up). */
      runUp?: { perMeter: number; max: number };
      /**
       * Its owner's command key again within `window` seconds of the command, while it is out: it breaks off whatever
       * it is doing and runs to the new point, to pounce there as on the first command (nothing paid, no cooldown).
       * Once a command. The window is shown as a second press (`secondPressOf`).
       */
      whistle?: { window: number };
    }
  /**
   * Curls up for `windup` seconds where it appeared (the telegraph: its path is drawn on the ground), then rolls in a
   * straight line toward the point (at least `minRange`), bouncing off obstacles and the arena wall up to `bounces` times
   * (each bounce adds `bounceExtra` meters to the roll). Enemies it runs into take onHit, knocked the way it rolls.
   * Where it stops it lies as cover for `coverTime`. While it lies there its owner can knock it on with an ability
   * that has `companionPush` (SmashAbility, DashAbility).
   */
  | {
      kind: "roll";
      windup: number;
      minRange: number;
      maxRange: number;
      bounces: number;
      bounceExtra: number;
      onHit: OnHit;
      coverTime: number;
      /** Speed of a crate it rolls into, sent the way it rolls (m/s). */
      cratePush?: number;
      /** The command key held sets how far it rolls (ChargeSpec): `windup` is the shortest curl-up, the cursor gives the direction. */
      charge?: ChargeSpec;
      /** It stops at the first enemy it runs into (a thrown anchor), instead of rolling on over them. */
      stopsOnHit?: boolean;
      /** A crate (or a barrel) on its way is thrown aside, off its line, at `cratePush`, and does not stop it (a thrown anchor). */
      cratesAside?: boolean;
      /**
       * It comes to rest instead of stopping dead: over the last `distance` meters of a roll its speed falls with what
       * is left to go, down to `minShare` of its speed at the very end. Where it goes is the same; it only gets there
       * a little later.
       */
      settle?: { distance: number; minShare: number };
      /**
       * Broken while it stands as cover by its owner's shot (CompanionInteraction "spill") or by a body slammed into it,
       * it leaves this zone where it stood, credited to its owner. Broken by enemy damage, it spills nothing.
       */
      spill?: ZoneSpec;
    }
  /**
   * Flies to the point and becomes a gravity well for `duration`: enemies within `radius` drift toward it at
   * `unitPull` m/s, crates are flung toward it at `cratePull` m/s (and hit enemies on the way, like any flying crate).
   */
  | {
      kind: "well";
      maxRange: number;
      duration: number;
      radius: number;
      unitPull: number;
      cratePull: number;
      /** Its owner's shots inside its radius curve toward its middle at up to this many degrees a second. */
      bendDeg?: number;
      /**
       * The shots of its owner's `slot` button that come inside its radius are caught in orbit instead of bent: they
       * close in to `radius` meters from its middle and go round it at `speed` m/s, the way they were heading, hitting
       * what they meet, their range held while they circle; at most `maxShots` at once (the rest fly on, bent). When
       * the well closes they fly off along their circle with the range they had left.
       */
      orbit?: { slot: AbilitySlot; radius: number; speed: number; maxShots: number; trapEnemies?: boolean };
    }
  /**
   * Runs to the point and curls up there as solid cover for `coverTime` (it blocks movement and enemy shots, and a body
   * thrown into it is a slam). `launch`: its owner can send it off while it lies there (RollAbility.launchCompanion): it
   * rolls `distance` meters straight at `speed` m/s, enemies it runs into take `onHit` thrown the way it rolls, and it
   * lies again for the cover time it had left.
   */
  | {
      kind: "post";
      maxRange: number;
      coverTime: number;
      launch?: { distance: number; speed: number; onHit: OnHit; cratePush?: number };
      /** Thrown to the point over whatever stands between, instead of walking there. */
      thrown?: boolean;
      /**
       * While it stands as cover, every `interval` seconds it puts `status` on allied champions within `radius` (its
       * owner included); each lasts a little longer than the interval, so stepping out ends it soon after.
       */
      aura?: { radius: number; interval: number; status: readonly StatusSpec[] };
    }
  /**
   * A jar (ADR 0059). Thrown to the point over whatever stands between (at the companion's commandSpeed), it stands
   * there as solid cover for `coverTime`. Broken however it breaks (enemy damage, its owner's shot through it, a body
   * thrown into it, its toss ending on something), it leaves `spill` where it broke, credited to its owner; only its
   * time running out or its owner climbing out leaves nothing.
   *
   * `hide`: its owner's scurry that runs into it (ScurryAbility.hidesInCompanion) ends inside it (UnitBase.inside: no
   * damage, no control), healing `heal` every `interval`. The same key again, no sooner than `minTime` after going in,
   * or the jar's time running out, lets the owner out where it stood and the jar is gone, and the owner's ability in
   * `outSlot` starts at once, whatever its cooldown (that cooldown is left as it was). Broken by the enemy with the owner
   * inside, the owner comes out stunned for `brokenStun`.
   *
   * `toss`: thrown by its owner (ConeAbility.tossesCompanion), it flies `distance` meters at `speed` m/s, low over the
   * floor: the first enemy it meets takes `onHit` and the jar breaks there; so it does on anything solid. Flown its
   * whole way, it stands again for the cover time it had left. It leaves `trail` behind it, a zone every `every` meters.
   */
  | {
      kind: "jar";
      maxRange: number;
      coverTime: number;
      spill: ZoneSpec;
      hide: { minTime: number; heal: number; interval: number; brokenStun: number; outSlot: AbilitySlot };
      toss: { distance: number; speed: number; onHit: OnHit; cratePush?: number; trail: { every: number; zone: ZoneSpec } };
    }
  /**
   * A mine on legs. Thrown to the point (it flies there over anything, at the companion's commandSpeed), it lies still
   * for `armTime`: the warning, its reach drawn on the ground. Then it is armed for `fuse` seconds: it runs (at the
   * companion's moveSpeed) at the nearest enemy champion that is, or comes, within `acquireRadius` of it, and does not
   * let go of the one it has picked. It blows up when it touches an enemy, or when the fuse is over, wherever it is
   * then: everyone of the other team within `radius` takes `onHit`, thrown away from it; crates and raised walls take
   * `structureDamage`. Killed before that, it does not blow up. `kick`: its owner can kick it on while it is out
   * (RecoilAbility.kicksCompanion): it flies `distance` meters straight at `speed` m/s, armed, and goes off on the
   * first enemy in its way.
   */
  | {
      kind: "chase";
      maxRange: number;
      armTime: number;
      acquireRadius: number;
      fuse: number;
      radius: number;
      onHit: OnHit;
      structureDamage: number;
      /** Speed of the crates within `radius` when it goes off, away from it (m/s). */
      cratePush?: number;
      kick?: { distance: number; speed: number };
    }
  /**
   * A lantern. Flies to the point and hangs there for `duration`; every `interval` seconds it puts `regen` at its
   * light's strength on allied champions within `radius` (its owner included), for `linger` seconds, so that stepping
   * out of the light ends it soon after. The light starts at `light.base` health a second when it is summoned; each
   * feed (CompanionInteraction `feed`, a channel's `feedsCompanion`) adds `feed.light`, up to `light.max`. Non-projectile feeds give it
   * `feed.heal` health back. Blown on by its owner (ConeAbility.blowsCompanion), it flies to the new point and hangs
   * there for the time it had left.
   */
  | {
      kind: "lantern";
      maxRange: number;
      duration: number;
      radius: number;
      interval: number;
      linger: number;
      light: { base: number; max: number };
      feed: { light: number; heal: number };
    }
  /**
   * A double of its owner: it runs to the point (at the companion's commandSpeed) and stands there for `duration`,
   * turned to its owner's aim. To the other team it is drawn as the champion itself. Any damage pops it (whatever its
   * health), and a popped double is not a kill: no energy for it and no wait before the next. **It repeats its owner**:
   * every shot fired from one of the `repeats` slots, it fires too, from where it stands, at its owner's cursor, at the
   * same moment, for `damage` of the shot's damage (statuses and shoves in full; of the shots of one press, only the
   * first to reach a target shoves it). `spares`: units kept ready for the other doubles the kit makes (a `switch`'s
   * still image, the copies of a `mirrors`).
   * `split`: summoned, the owner splits in two where it stands: it and the double each step `distance` meters to
   * either side of that spot, across its aim, in `time` seconds (the shorter of the two clear steps, so both end
   * together), and which side the owner takes is drawn by lot, so nothing tells which one is real. The aim point only
   * turns the line they split along. The owner's step is a slide (its `scurry`): no other action meanwhile, and a
   * press of the command follows the same queue window as an ordinary ability. Immaterial frames on the command
   * (CompanionCommandAbility.immaterial) are cut from that step, and the double, stepping, has the same.
   */
  | { kind: "double"; maxRange: number; duration: number; repeats: readonly AbilitySlot[]; damage: number; spares: number; split?: { distance: number; time: number } }
  /**
   * A rider. Goes to the allied champion nearest the point, among those within `maxRange` of its owner (the owner
   * itself when there is none), and rides on it for `duration`, inside it as far as the field goes (it is not a
   * target of its own): what would hurt its host hurts the rider in its place, until it is killed or its time is up.
   * `bubble`: spat at an enemy champion by its owner (SpitAbility.companion), it closes on them as a status `bubble`
   * for `bubble.duration`, with a shield of the health it had left, at most `bubble.maxShield`, and is spent (it
   * leaves the field without the penalty of a death). Spat at an ally, it rides that ally for the time it had left.
   */
  | {
      kind: "ride";
      maxRange: number;
      duration: number;
      bubble: { duration: number; maxShield: number };
      /**
       * When its time on a host is up (not when it is burst or taken off), this share of what is left of its health
       * heals the host: a guard nobody broke is health back (Chanchu's Tadpole).
       */
      leftoverHeal?: number;
    }
  /**
   * Flies to the point and draws a circle of `radius` on the floor under it: `closeTime` seconds to close (drawn
   * filling: whoever walks out meanwhile is free), then it stands for `duration`. The first enemy champion that crosses
   * its line on the ground after that, either way (walking, dashing, thrown; not leaping, flying or blinking over it),
   * takes `onCross`, and the circle breaks: the companion leaves. It blocks nothing and hides nothing. Its owner's
   * shot with `throughCompanion: stamp` that hits the companion lands on every enemy champion inside the circle.
   */
  | { kind: "circle"; maxRange: number; radius: number; closeTime: number; duration: number; onCross: OnHit }
  /**
   * A stake. Thrown to the point (it flies there over anything, in an arc, at the companion's commandSpeed) and driven
   * into the floor there: an obstacle of kind "stake" (OBSTACLES), a round post of `radius`, that stands for `duration`
   * seconds with `hp`. The thrown companion is gone as it goes in: what stays on the field is the stake. It is iron:
   * hard (a body thrown into it is slammed), tall (it stops shots and sight, and its owner perches on it and leaps off it
   * as off a wall), and it breaks. One more than `maxActive` stakes of the same champion makes its oldest come down.
   */
  | { kind: "stake"; maxRange: number; duration: number; radius: number; hp: number; maxActive: number }
  /**
   * A gate pair. Arrives with the owner instantly and hangs there for `duration`: a gate (a ring of `radius`) opens under it and a
   * second where its owner stood when it was sent. The pair is a two-way portal for as long as it hangs (the rules of
   * PortalDef, packages/sim/src/surfaces.ts): whatever is on the ground or flies as a shot and enters one ring comes
   * out of the other with the same offset and velocity; what leaps or floats passes over. A ring is never laid inside
   * something solid (the nearest free place). Killed or gone, both gates close. Commanded again while out, it moves with the owner
   * to the new point and its own gate opens there; its owner's gate stays where it is.
   */
  | { kind: "gate"; maxRange: number; duration: number; radius: number }
  /**
   * It stands for `duration` seconds and links every champion of its side within `radius` meters, its owner too: of each
   * hit on one of them it takes `share` on its own health, past their shield, for as long as it has any. Its owner's
   * heals reach it (GroundAoeAbility.allies.companion, ScurryAbility.through.companion); a shield does not.
   */
  | { kind: "sanctuary"; maxRange: number; duration: number; radius: number; share: number }
  /**
   * A bat. It flies to the point and patrols it: round and round at `patrol.speed`, `patrol.orbit` meters from the
   * point, for `patrol.time` seconds. The first enemy champion within `patrol.radius` of the point whom its side sees is its
   * prey: it keeps to them at `chaseSpeed`, `hunt` seconds at most, and bites them every `interval` seconds (`bite`),
   * `bites` times in all. Then it carries the blood to the allied champion nearest its owner's cursor at that moment (the owner
   * among them), who heals `heal` for each bite, and is gone. Killed on the way, the blood is lost. Nothing shoves it and
   * nothing holds it, but it can be struck. Its owner can go into it and play it (PossessAbility.intoCompanion).
   */
  | { kind: "bat"; maxRange: number; patrol: { radius: number; orbit: number; speed: number; time: number }; hunt: number; chaseSpeed: number; interval: number; bites: number; bite: OnHit; heal: number }
  /**
   * A spirit that hangs or sits (Efua's Spirit). It flies to the point. Where it arrives it sits on the champion
   * nearest that point within `sit.radius` of it (friend, foe or its owner), and otherwise hangs there; hanging, it
   * sits on the first champion that touches it. It is out for `duration` seconds from when it first hangs or sits,
   * whatever it does meanwhile. Sitting, it goes where its host goes and can still be struck (it is not inside its
   * host): killed, the ride is over. Its host gone from the field (dead, swallowed), it hangs where the host was.
   * - On an enemy: every `interval` seconds it puts `enemy.status` on it (each lasting a little longer than the
   *   interval), and a status that walks its bearer (a fear) put on that enemy by its owner's burst lasts
   *   `enemy.fearLonger` longer (0.5: half as long again).
   * - On an ally or its owner: control is thrown off at once, and `ally.status` goes on every `interval` seconds while
   *   it sits.
   * - `feed`: a hit of its owner's `slot` on the enemy it sits on keeps it there `seconds` longer; on its own side, a
   *   hit on anything does. Optional `cutCooldown` reduces a button's cooldown on a hit on the enemy it sits on.
   * - `yank`: pressing R again while the spirit sits on an enemy winds up `windup` seconds and throws that host along
   *   the cursor (`onHit`), leaving the spirit hanging where they stood.
   * `leash`: the link to its owner. Once it hangs, sits or flies for a shot and is further than `range` meters from
   *   them, the link snaps and the spirit leaves; a shot it flies for ends where the link does. From `strain` meters
   *   on the link is seen to strain (presentation).
   * Its owner's buttons work with it by their own fields (ProjectileAbility.companionCharge, NovaAbility.companionBurst).
   */
  | {
      kind: "spirit";
      maxRange: number;
      duration: number;
      /**
       * It sits on a champion of its own side whose middle is within `radius` of where it is sent, or that touches it as
       * it hangs; on an enemy within `reach` meters of it either way. `behind`: sitting, it is on its host's back, this far
       * behind the host's middle (a shot from in front meets the host first). `duration`: how long it sits, from the
       * moment it does, however long it had waited (`duration` of the command is that wait).
       */
      sit: { radius: number; reach: number; behind: number; duration: number };
      interval: number;
      enemy: { status: readonly StatusSpec[]; fearLonger: number };
      ally: { status: readonly StatusSpec[] };
      feed: { slot: AbilitySlot; seconds: number; cutCooldown?: { slot: AbilitySlot; seconds: number } };
      yank: { windup: number; onHit: OnHit };
      leash: { range: number; strain: number };
    }
  /**
   * A tuning fork. Thrown to the point (it flies there over anything, at the companion's commandSpeed) and stands
   * there for `duration`. `aura`: every `interval` seconds it puts `status` on allied champions within `radius` (its
   * owner included); each status lasts a little longer than the interval, so stepping out ends it soon after.
   * `pulse`: rung by its owner's shot (CompanionInteraction `ring`), everyone of the other team within `radius` of it
   * takes `onHit`, thrown away from it, at most once per `cooldown` seconds. Its reach is drawn on the ground while
   * it stands: that, and the wind-up of the shot that rings it, are the pulse's warning.
   */
  | {
      kind: "fork";
      maxRange: number;
      duration: number;
      aura: { radius: number; interval: number; status: readonly StatusSpec[] };
      pulse: { radius: number; onHit: OnHit; cooldown: number; cratePush?: number };
    };

export interface CompanionDef {
  id: string;
  name: string;
  /**
   * Buttons of its owner's kit that work with it in a way their data does not show (links.ts reads the rest off
   * their fields): a status it leaves that a button reads in code. Shown as "Works with" under both descriptions.
   */
  links?: readonly AbilitySlot[];
  hp: number;
  /** Seconds after it is destroyed before it can be sent again, on top of its button's cooldown (rules.companion.respawn when left out). */
  respawn?: number;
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
  /**
   * What it is to a body thrown into it while it lies as cover (a `roll`, `post` or `jar` command): hard is a slam, soft a
   * bump; `spiked` adds rules.spikes.slamDamage, like a spiked wall (or its own `spikeDamage`). Every companion that lies as cover says so, and
   * no other has one (content.test.ts): what does not lie as cover stops no body.
   */
  cover?: SolidTraits;
  /** While it is on the field it sees veiled champions within this many meters (an eye that misses nothing). */
  revealRange?: number;
  /** Its bites count toward its owner's basic attack's run of hits (ProjectileAbility.streak). */
  streak?: boolean;
  /**
   * Charged by its owner's firewall (it flies through one, or is out where one goes up): for the rest of its time out a
   * sentry shoots every `interval` seconds, with `projectile` in place of its attack's.
   */
  charged?: { interval: number; projectile: ProjectileSpec };
  color: string;
  vfx?: CompanionVfx;
}

/**
 * Quills a champion leaves stuck in its enemies (OnHit.barbs, status `quills`): up to `maxStacks`, each hit refreshing
 * them to `duration`. A slam or a bump that champion causes (its shove, its companion's, its crate's) drives them all
 * in: per stack `slamDamage` more damage and `slamStun` more seconds of stun (on a bump, the only stun there is).
 */
export interface BarbsSpec {
  maxStacks: number;
  duration: number;
  slamDamage: number;
  slamStun: number;
}

/**
 * Blood (Varga; after Bloodline Champions' Blood Priest). A hit that draws it (OnHit.drawsBlood) gives its dealer charges, `max`
 * at most; they are all gone `lasts` seconds after the last one came. What is paid for in blood (VeinAbility.paysBlood)
 * spends them all, and takes `price` health for each one short of `max`: never the last of it. Everyone sees them.
 */
export interface BloodSpec {
  max: number;
  lasts: number;
  price: number;
}

/**
 * The core numbers that define a champion's body. Everything else about a champion is its abilities.
 * Keep this list short: a new stat must be read by the sim and be visible to players. Speed and weight are not stats:
 * every champion runs at rules.movement.speed and is shoved the distance on the ability (ADR 0052).
 */
export interface ChampionStats {
  /** Health pool. Reference: squishy 170, average 195, tank 220. */
  hp: number;
  /** Collision and hit radius in meters. */
  radius: number;
}

/** How a bot plays the champion. Ability usage is decided per ability kind in packages/sim/src/bot.ts. */
export interface BotProfile {
  style: "ranged" | "melee";
  /** Distance to the enemy the bot tries to keep: approaches above max, retreats below min. */
  keepRange: { min: number; max: number };
  /** A bot presses its rewind (RewindAbility) when it would give its side back at least this much health in all. */
  rewindWorth?: number;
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
  /** The blood this champion takes off enemies and heals with (BloodSpec). */
  blood?: BloodSpec;
  /** This champion's mouth, if its kit swallows things (MouthSpec). */
  mouth?: MouthSpec;
  bot: BotProfile;
}

export interface Vec2Data {
  x: number;
  z: number;
}

/**
 * Stone and concrete do not break: pillars, concrete walls, spiked walls and bumpers stand for the whole match, so the
 * geometry a slam or an ambush is planned around is always there. **Wood breaks** (ADR 0016): crates, barrels and
 * wooden barriers have health and are gone for the rest of the round when it runs out. So does a wall raised by an
 * ability.
 */
/**
 * Every kind of obstacle on the field: those a layout places (ObstacleDef), plus "wall" (raised by an ability) and
 * "furrow" (cut by a fault line).
 */
export type ObstacleKind = ObstacleDef["kind"] | "wall" | "furrow" | "stake";

/**
 * What something solid is to a body thrown into it (docs/MECHANICS.md "Knockback and the slam"), the one question every solid thing on the
 * field answers: `hard` (stone, concrete, iron: it stands, and the body is slammed), `soft` (wood and what else gives:
 * the body is bumped) or `springy` (a bumper: the body is thrown back out). Declared once per thing: an obstacle kind
 * in OBSTACLES, the arena wall in ARENA_WALL, what an R puts on the field in `CompanionDef.cover`, an effigy in
 * `EffigyAbility.cover`. What each body does to a shove is BODY_IMPACT.
 */
export type Body = "hard" | "soft" | "springy";

/**
 * How a shove that runs into something ends (docs/MECHANICS.md "Knockback and the slam"): a `slam` (rules.slam: a stun), a `bump` (rules.bump: a
 * slow, no stun) or a `bounce` (rules.bumper). Which one is what the thing is (its Body): BODY_IMPACT.
 */
export type Impact = "slam" | "bump" | "bounce";

/** What a solid thing is to a body thrown into it. */
export interface SolidTraits {
  body: Body;
  /** A slam into it deals rules.spikes.slamDamage on top, or its own `spikeDamage` (a spiked wall, a curled-up hoglet). */
  spiked?: boolean;
  /** What a slam into it deals on top when it is spiked, in place of rules.spikes.slamDamage (the Hoglet's 10). */
  spikeDamage?: number;
}

/**
 * Everything the rules ask of an obstacle by its kind, in one row (OBSTACLES): a new kind of obstacle is a member of
 * ObstacleDef and a row here, and no rule of the fight names it.
 */
export interface ObstacleTraits extends SolidTraits {
  /** It has health and is gone when it runs out (wood, a raised wall); what does not break stands for the match (ADR 0016). */
  breaks: boolean;
  /** Too tall to see over or to fly over (concrete, a pillar, a raised wall); what is low is passed by a flight. */
  tall: boolean;
  /** A body thrown into it sends it off (a crate): rules.impact.crateImpulse. */
  movable: boolean;
  /** Solid to what is on the ground only: shots, sight and whatever flies or leaps pass over it (a furrow). */
  groundOnly?: boolean;
  /**
   * Shots go through it (a hedge's leaves, above its stone planter): it still stops a body, a slam into it included,
   * and it still cuts sight if it is `tall`. A line that reels its owner in (ProjectileAbility.tether) catches in it.
   */
  shotsPass?: boolean;
  /** A flat top a leaper can come down on and crouch (a stake): LeapAbility.ontoTop. Only what is tall has one. */
  top?: boolean;
}

export type ObstacleDef =
  /** Pillar. Blocks movement, projectiles and sight. */
  | { kind: "stone"; x: number; z: number; radius: number }
  /**
   * Low wooden barrier (oriented box): blocks movement and projectiles, not sight. rotDeg 0 = long side along x.
   * It takes damage from whatever hits it and from a body slammed into it, and is gone for the round at 0 health.
   */
  | { kind: "wood"; x: number; z: number; halfWidth: number; halfDepth: number; rotDeg: number; hp: number }
  /**
   * Concrete wall (oriented box, taller than a champion). Blocks movement, projectiles and **sight**: an enemy behind
   * it is in the fog of war (rules.vision).
   */
  | { kind: "concrete"; x: number; z: number; halfWidth: number; halfDepth: number; rotDeg: number }
  /**
   * Movable. Pushed by knockbacks, pulled by hooks; hurts enemies when it flies into them. Breaks for good when its health runs out.
   * `explosive`: a powder barrel (`hp` rules.barrel.hp). Down to rules.barrel.lightAt it burns (still movable), and at 0 it blows up.
   */
  | { kind: "crate"; x: number; z: number; radius: number; hp: number; explosive?: boolean }
  /**
   * Clipped hedge in a stone planter (oriented box, nearly as tall as a wall): blocks movement and **sight** like
   * concrete, and a body shoved into it is slammed against the planter (Body `hard`); but shots fly through its leaves
   * (`shotsPass`). It does not break.
   */
  | { kind: "hedge"; x: number; z: number; halfWidth: number; halfDepth: number; rotDeg: number }
  /** Bumper (round): touching it kicks you away; a body shoved into it bounces off further instead of slamming (rules.bumper). */
  | { kind: "bumper"; x: number; z: number; radius: number }
  /** Low spiked wall (an iron-bound beam, oriented box): low like a barrier, but it does not break, and a slam into it hurts more (rules.spikes). Does not block sight. */
  | { kind: "spikes"; x: number; z: number; halfWidth: number; halfDepth: number; rotDeg: number };

/**
 * What a floor tile is made of. Stone is the default everywhere; the others are laid out by patches (the training
 * range's mechanics lab for now, docs/ARENAS.md "Mechanics lab"). Effects apply to whatever has its centre over the tile and is on the ground.
 */
export type SurfaceKind = "stone" | "ice" | "water" | "mud" | "hot" | "conveyor" | "grass" | "canal";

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
  /** Champions standing on it burn. */
  burn?: { dps: number; duration: number };
  /** Puts out a burn. */
  douse?: boolean;
  /** Carries units and crates along the patch's direction at this speed, m/s. */
  flow?: number;
  /** A unit standing in it is unseen by enemies further than this (fog of war, rules like a veil). */
  hideRange?: number;
  /**
   * A champion whose shove ends here slides on at this speed (m/s) along the shove, and slows as the floor's
   * traction lets it stop, as after a run. Only a shove that ends on its own: a slam or a bump stops the body dead.
   */
  glide?: number;
  /**
   * How deep it is, meters: whoever stands in it is drawn that much lower, wading. The floor is flat to the rules; the
   * depth is what a canal looks like, kept with the surface so the picture and the rule are one row.
   */
  depth?: number;
}

/**
 * A piece of the floor made of one surface; later patches cover earlier ones. On a layout painted in tiles, the tiles
 * whose centre is inside get it; on one with `exactSurfaces`, exactly the points inside do.
 */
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

/** After rules.jumpPad.delay the plate launches its occupants toward `to`. */
export interface JumpPadDef {
  x: number;
  z: number;
  radius: number;
  to: Vec2Data;
  airTime: number;
}

/**
 * A rift: a crack in the floor that erupts like a geyser on a clock, for the whole match (rules.rifts). It burns
 * whoever stands over it while it erupts; a shove onto it, or a slam beside it, is how it is used.
 */
export interface RiftDef {
  /** Polyline of the crack. */
  points: readonly Vec2Data[];
  /** Seconds of fighting before its first warning. Rifts with different delays erupt in turn. */
  delay: number;
}

/**
 * What stands on the floor and what the floor is made of: an arena's own layout (`arenas`), or the training range's
 * mechanics lab. The floor's grid of tiles is the same for every layout (`arena.floor`); the wall's shape is the
 * arena's (`ArenaLayout.shape`).
 */
export interface LayoutConfig {
  /**
   * What the floor is made of where no patch says otherwise: every tile no patch covers, and the floor beyond the
   * grid of tiles (an arena wider than `arena.radius`). Stone when left out.
   */
  floor?: SurfaceKind;
  surfaces: readonly SurfacePatch[];
  /**
   * The patches are their own shapes, to the centimetre, instead of the tiles they cover: for a layout whose surfaces
   * do not follow the rings of tiles (a canal's straight bank). The lab and the arenas painted in tiles leave it out.
   */
  exactSurfaces?: boolean;
  obstacles: readonly ObstacleDef[];
  portals: readonly PortalDef[];
  pads: readonly JumpPadDef[];
  rifts: readonly RiftDef[];
  /** Pickups away from the middle (rules.shards). */
  shards: readonly ShardDef[];
  /**
   * Radius of the dais: the plate of dressed stone in the middle, under the orb, with the orb's clock carved round
   * its edge. It is the ground a team charges its energy on (rules.energy.center). A layout without one (the lab)
   * has no such ground.
   */
  orbDais?: number;
}

/** A shard's place on a layout, and what it gives (rules.shards). */
export interface ShardDef {
  kind: ShardKind;
  x: number;
  z: number;
}

export type ShardKind = "health" | "energy";

/** The training range's mechanics lab (docs/ARENAS.md "Mechanics lab"). */
export type LabConfig = LayoutConfig;

/**
 * The outline of the arena wall (ADR 0018, ADR 0025). A circle; a regular polygon with a flat side facing +z: its
 * sides face 0°, 360°/sides, … (0 = +z, 90 = +x), each `apothem` meters from the centre; or a rectangle about the
 * centre, `halfWidth` along x and `halfDepth` along z.
 */
export type ArenaShape = { kind: "circle"; radius: number } | { kind: "polygon"; sides: number; apothem: number } | { kind: "rect"; halfWidth: number; halfDepth: number };

/** An arena a match can be played on (docs/ARENAS.md "Arenas"): a name for the menu and a layout. */
export interface ArenaLayout extends LayoutConfig {
  name: string;
  description: string;
  /** The wall's outline: a circle of `arena.radius` when left out. The training range's lab stands inside it too. */
  shape?: ArenaShape;
  /** The whole arena wall is spiked: a slam into it deals rules.spikes.slamDamage more, like a spiked wall. */
  spikedWall?: boolean;
  /** Where each team stands at the start of a round (index = team): `arena.spawns` when left out. */
  spawns?: readonly [Vec2Data, Vec2Data];
  /**
   * Two of the walls close in once sudden death starts, in its place of a void (ADR 0044). The arena's `shape` must be
   * a rectangle; the zone still closes, but no void follows it.
   */
  press?: PressConfig;
  /** Twin drums on the x axis. A wave runs between their inner edges. */
  echo?: { reach: number };
}

/**
 * A rectangular arena's two opposite walls, closing in step by step (ADR 0044). Each step is warned on the floor for
 * `rules.press.warn` seconds, then the walls move to where it says at `rules.press.speed`. Whoever the walls reach
 * while they move is struck once a step: a slam into the wall (rules.slam, and rules.spikes on a spiked wall),
 * credited to nobody. What stands where the walls pass is gone from the fight.
 */
export interface PressConfig {
  /** Which two walls move: "x" the two that face along x (east and west), "z" the two that face along z. */
  axis: "x" | "z";
  /**
   * The steps, in order: seconds after sudden death starts that the step's warning begins, and how far from the
   * centre each of the two walls stands once it is done. Each step closes in further than the one before.
   */
  steps: readonly { after: number; half: number }[];
}

/**
 * The floor is a round slab in the middle with rings of tiles around it, out to the arena radius. A tile is the unit
 * a layout paints surfaces in (ice, mud, a conveyor…); the floor itself never changes during a match.
 */
export interface FloorConfig {
  /** Radius of the round slab in the middle (one tile). */
  centerRadius: number;
  /** Rings of tiles around it. Ring i (1 = innermost) has tilesPerRing × i tiles, so tiles keep about the same size. */
  rings: number;
  /** Must be even: the layout is then point-symmetric, like everything else in the arena. */
  tilesPerRing: number;
}

export interface ArenaConfig {
  radius: number;
  /** Distance kept between a unit's centre and the arena wall. */
  wallMargin: number;
  floor: FloorConfig;
  /** Where each team stands at the start of a round (index = team). */
  spawns: readonly [Vec2Data, Vec2Data];
  /** Distance between team-mates at the spawn, side by side (2v2). */
  spawnSpread: number;
  orb: {
    spawnAt: number;
    /** Health in a duel (`orbHp` in arena.ts gives it for a match of any size). */
    hp: number;
    /** Health added for each champion a team has beyond the first. */
    hpPerTeammate: number;
    radius: number;
    respawnDelay: number;
    reward: { heal: number; energy: number };
  };
  suddenDeath: SuddenDeathConfig;
}

/**
 * Sudden death ends rounds that drag on: the safe zone shrinks until none is left, and whoever is outside it takes
 * damage. A second circle follows it `void.gap` metres further out: beyond it the arena is gone (the void). Whoever
 * stands there takes `void.damage` a tick instead, and what the arena had there (crates, barriers, walls) is gone
 * from the fight once the void has passed all of it.
 */
export interface SuddenDeathConfig {
  /** Round time at which it starts. */
  startAt: number;
  zone: {
    /** m/s the safe zone's radius loses, from the arena's wall reach. */
    shrinkSpeed: number;
    /** Where it stops: 0, none left. */
    minRadius: number;
    /** Damage a tick outside the zone. */
    damage: number;
    /** Seconds between ticks, in the zone's ring and in the void alike. */
    tickInterval: number;
  };
  void: {
    /** Metres between the safe zone's edge and the void's: the void follows the zone at this distance and stops with it. */
    gap: number;
    /** Damage a tick beyond the void's edge (in place of the zone's). */
    damage: number;
  };
}

export interface MovementConfig {
  /**
   * Every champion's top speed, m/s: one for the whole roster (ADR 0052), so mobility is a kit's buttons, not a stat.
   * The arena is 36 m across.
   */
  speed: number;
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
  /**
   * Where a team may walk in the countdown (docs/GAME_DESIGN.md §2 "Match flow"): a disc centred where the line from the
   * middle through its spawn meets the wall behind it, so the arena's wall cuts it to a half disc. Its radius reaches
   * `ahead` meters past the spawn. Walking and aiming only: no button starts before the fight.
   */
  spawnZone: { ahead: number };
  /** Cancelling your own wind-up or channel (C). The cooldown is on the cancel itself. */
  cancelCast: { cooldown: number };
  /** Seconds before an action ends or a cooldown clears that a press can be queued (ADR 0066). */
  pressGrace: number;
  /** Initial protected seconds of an ultimate wind-up, channel or volley. */
  ultimateCommit: number;
  /** A fresh press can replace a strictly lower tier. R has its own independent command path. */
  castPriority: Record<AbilitySlot, number>;
  /**
   * The moment after an ability fires before another can start (walking is free), for one with no `recovery` of its
   * own: Battlerite's post-cast time and its global cooldown (docs/BATTLERITE_FEEL.md §3). No two abilities go off in
   * the same instant; a press made meanwhile can wait it out (ADR 0066). A basic attack's is short, and shorter than its
   * cooldown, so it does not slow the attack down: `basicRanged` for a shot, `basicMelee` for a blow (a cone, a smash).
   * Everything else, an EX of the basic attack included: `other`. A companion command has none.
   */
  afterCast: { basicRanged: number; basicMelee: number; other: number };
  movement: MovementConfig;
  /**
   * `commandCost` is what a companion command costs: one part of the bar (max / commandCost parts are drawn on it).
   * `exCost` is what an EX ability costs (AbilityCommon.ex): one part of the bar as well. `dearExCost`: what one of a
   * champion's two may cost instead.
   */
  energy: {
    max: number;
    /** What a champion has when a round starts: enough for one companion command or one EX ability, so both are in play from the first exchange. */
    start: number;
    commandCost: number;
    exCost: number;
    dearExCost: number;
    perDamage: number;
    perCompanionDamage: number;
    /**
     * Energy for health given back to a champion (not to a companion): to the champion the heal is credited to (its
     * own regen, its lantern's light, a blow that heals it, an ally it heals), per point of health that came back. So
     * a support that heals builds its bar as one that hits does (Battlerite paid energy for healing too).
     */
    perHeal: number;
    /**
     * The only energy that comes with time: `perSecond` to the team that alone has champions on the layout's dais
     * (LayoutConfig.orbDais), shared equally between those of them standing on it. With champions of both teams on
     * it, nobody gets any. Everywhere else energy comes from hits and pickups only.
     */
    center: { perSecond: number };
  };
  /**
   * The heal cap (Battlerite's "recovery health"): damage takes the most a champion can be healed back to down with
   * it. A heal restores health up to the lowest health the champion has had this round plus `margin`, never more.
   * What the arena gives (the orb, a health shard) is not held back by it and raises the cap by as much.
   */
  healCap: { margin: number };
  /**
   * Shards (LayoutConfig.shards): small pickups away from the middle. A champion that walks over one takes it:
   * `health` (not held back by the heal cap) or `energy`. A health shard requires room for the whole heal.
   * An energy shard fills any space left in the bar and loses the excess. A shard first appears
   * `firstAt` seconds into the round and comes back `respawn` seconds after it was taken, each on its own clock.
   */
  shards: { radius: number; firstAt: number; respawn: number; health: number; energy: number };
  /**
   * A fallen champion's essence (Battlerite's death orb): a ball left where a champion died while a team-mate of its
   * still stands, holding the energy it had, rounded up to a multiple of `step`, and `health` (not held back by the
   * heal cap). Only a team-mate takes it, by walking over it while it can use any of it; it lies there for the rest of
   * the round. Its pickup circle is `radius` meters and grows `radiusPerStep` with every step of energy in it.
   */
  essence: { step: number; health: number; radius: number; radiusPerStep: number };
  /**
   * A shove into something hard (Body "hard": stone, concrete, spikes, a raised wall, a companion lying as
   * cover, the arena wall): a stun and damage. Abilities can add to both (Knockback.slamStun, slamDamage).
   */
  slam: { stun: number; damage: number; repeatDelay: number };
  /**
   * A shove into something soft (Body "soft": wood, crates, barrels): the body stops against it, takes
   * `damage` and `status` (a fading slow), and no stun. One number for every shove: an ability's own slam numbers are
   * for a slam only. Hystrix's quills are driven in by a bump as by a slam (BarbsSpec).
   */
  bump: { damage: number; status: readonly StatusSpec[] };
  /**
   * What a body thrown into something does to it, slam or bump: `structureDamage` to what can be broken (a crate, a
   * wooden barrier, a raised wall, a companion lying as cover unless its own side did the throwing), and a crate is sent off at `crateImpulse` m/s.
   * `minShove`: only a strong shove makes an impact. A shove of fewer meters than this, as its ability gives it
   * (after a `falloff`), with the metres the target's light adds (rules.displacement; before adrift and the floor), is
   * a weak one: what it runs into only stops it. No slam, no bump, no bounce, and the thing takes nothing; nor does it
   * interrupt a wind-up or a volley. It is where the word `weak` ends in a description
   * (KNOCKBACK_WEAK), so a player reads off the button whether its shove can slam. What carries or throws a body (a
   * charge's carry, a throw over the thrower, a throw to the wall) is always strong.
   */
  impact: { structureDamage: number; crateImpulse: number; minShove: number };
  /**
   * What every counter shares (CounterAbility, FakeOutAbility), so one reads like another: a wind-up of `castTime`
   * (rooted, castMoveMultiplier 0), a stance of `minDuration` to `maxDuration` seconds, and no walking in it
   * (moveMultiplier 0). Held by content.test.ts; docs/MECHANICS.md "Counters and stances".
   */
  counter: { castTime: number; minDuration: number; maxDuration: number };
  /**
   * How much further than its distance forced movement carries a unit. Every stack of `light` (OnHit.light) adds
   * `lightPerStack` meters to a shove or a tug (and counts toward `impact.minShove`), and makes a drag `dragPerStack`
   * faster; what changes `displacement` (`adrift`) multiplies on top, never more than `cap` times. Not a charge that carries.
   */
  displacement: { lightPerStack: number; dragPerStack: number; cap: number };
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
    /** Enemy champions are preferred over companions by this many meters when picking a target. */
    championPriority: number;
  };
  /**
   * Fog of war. A team sees what any of its living champions or companions on the field has a straight line to,
   * within `range` of it; concrete walls and pillars cut that line. Only units are hidden: projectiles and ground
   * telegraphs always show.
   */
  vision: {
    /** How far an eye sees, meters: about what a screen shows round a champion. Beyond it an enemy is in the fog. */
    range: number;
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
  };
  /** Touching a bumper kicks a unit `kick` m away; a body shoved into one bounces back `bounce` m instead of slamming. */
  bumper: { kick: number; bounce: number; duration: number };
  /**
   * A jump pad's landing (LayoutConfig.pads): whoever it throws comes down with a blow. The enemies and the orb within
   * `radius` of where it lands take `onHit`, thrown away from it (a strong shove, so one into something hard is a
   * slam and into something soft a bump), and crates and barrels there are sent off at `cratePush` m/s.
   */
  jumpPad: { delay: number; radius: number; onHit: OnHit; cratePush: number };
  /**
   * The pace of a shove (a knockback; not a pull or a carry). It covers its distance in its duration, but not at one
   * speed: it leaves at `launch` times its average speed and slows to a stop, along a cubic ease-out (a Hermite curve
   * from slope `launch` to slope 0). 1 to 3 (content.test.ts): above 3 it would overshoot and come back. At 2.5, as
   * Battlerite's knockback curve, four fifths of the distance are behind it at half time, so a slam lands sooner.
   */
  shove: { launch: number };
  /** Extra damage of a slam into a spiked wall. */
  spikes: { slamDamage: number };
  /**
   * An arena whose walls close in (ArenaLayout.press): how long the floor warns before each step, and how fast the
   * walls then move (m/s, slower than a run, so whoever is free to walk gets out of the way).
   */
  press: { warn: number; speed: number };
  echo: { warn: number; travel: number; halfWidth: number; distance: number; duration: number; cooldown: number };
  /**
   * Powder barrel (explosive crate) of `hp` health. Down to `lightAt` it is lit and burns `burnRate` health a second;
   * at 0 (burnt down, or hurt down) it blows up: `onHit` on every unit within `radius`, `structureDamage` to what
   * breaks around it. A blow that hurts it sends it at least `nudge` m/s away; it slides on `roll` of a crate's friction.
   */
  barrel: { hp: number; lightAt: number; burnRate: number; radius: number; onHit: OnHit; structureDamage: number; nudge: number; roll: number };
  /**
   * The orb is shoved by whatever shoves (an on-hit knockback) and pulled by hooks. It slides `distanceFactor` × the
   * knockback distance (a pull brings it `stopDistance` from the puller), slowing at `friction` m/s², and bounces off
   * walls (`bounce`: share of the speed kept). Faster than `hitSpeed` it rams the first
   * enemy of whoever moved it (`hit`) and keeps `keepAfterHit` of its speed.
   */
  orbPush: { distanceFactor: number; friction: number; bounce: number; hitSpeed: number; hit: OnHit; keepAfterHit: number };
  /** Rifts (RiftDef), where a layout has them. */
  rifts: {
    /** Half of the crack's width; a unit is "over the rift" within halfWidth + part of its radius. */
    halfWidth: number;
    /** Geyser cycle: dormant → warn (the telegraph) → erupt (damage) → dormant. */
    cycle: { dormant: number; warn: number; erupt: number };
    damage: number;
    tickInterval: number;
    /** Status effects each eruption tick puts on who stands over it. */
    status?: readonly StatusSpec[];
  };
}

/**
 * Live feel tuning on the training range (its panel): multipliers on content data, and a few rules set outright.
 * `defaultTuning` everywhere in real matches.
 */
export interface Tuning {
  /** Multiplies every champion's run speed (and a companion's). */
  moveSpeed: number;
  /** Multiplies every projectile's speed. */
  projectileSpeed: number;
  /** Multiplies every wind-up. */
  castTime: number;
  /** Multiplies every cooldown. */
  cooldown: number;
  /** Seconds to reach full speed, and to stop (rules.movement). */
  accelTime: number;
  decelTime: number;
  /** How fast a champion turns to the cursor, walking and winding up (rules.movement), per second. */
  turnRate: number;
  castTurnRate: number;
  /** Multiplies all damage dealt. */
  damage: number;
  /** Multiplies the distance of every shove (not a charge's carry, which keeps pace with the charge). */
  knockback: number;
  /** Multiplies a slam's stun. */
  slamStun: number;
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
  /**
   * Seconds it takes the bot to make out a change in the enemy's walk: the velocity it leads by follows the real one
   * this far behind, so a strafing enemy who turns is led the old way for a moment.
   */
  tracking: number;
  /** Multiplier on how often abilities are used. */
  rate: number;
  /** How much longer the basic attack's cycle (wind-up and cooldown) is than a player's: 0.15 is 15% slower. */
  primarySlack: number;
  /**
   * How well it reads a fight (0..1): backs off to wait for its buttons, runs round a wall and not into it, goes for the
   * wounded, picks its moment for a dive, feints.
   */
  wit: number;
}

export interface TrainingConfig {
  /** Seconds before a champion killed on the range stands back up. */
  respawn: number;
  dummy: {
    /** Seconds without taking damage before the dummy heals to full. */
    regenDelay: number;
    /** Strafing dummy: seconds between direction changes. */
    strafeInterval: number;
    /** Strafing dummy: its walking speed, m/s (slower than a champion, so it can be learned on). */
    strafeSpeed: number;
    spawn: Vec2Data;
    /** The ally dummy's post (the range's "Ally"): on the player's side, off the line to the other dummy. */
    allySpawn: Vec2Data;
  };
}
