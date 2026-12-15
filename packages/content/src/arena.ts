import type { ArenaConfig, Body, Impact, MatchRules, ObstacleKind, ObstacleTraits, OnHit, SolidTraits, Tuning } from "./types.ts";

export const arena: ArenaConfig = {
  radius: 18,
  wallMargin: 0.75,
  // 1 + 6 × (1 + … + 12) = 469 tiles, 1.375 m deep and 1.5–2.3 m wide: the grid surfaces are painted on.
  floor: { centerRadius: 1.5, rings: 12, tilesPerRing: 6 },
  spawns: [
    { x: 0, z: 12 },
    { x: 0, z: -12 },
  ],
  spawnSpread: 5,
  orb: {
    spawnAt: 15,
    // A duel's orb; each champion a team has beyond the first adds `hpPerTeammate` (2v2 50, 3v3 60): more hands break
    // it faster, so it would be over before a fight round it began.
    hp: 40,
    hpPerTeammate: 10,
    radius: 0.9,
    respawnDelay: 20,
    reward: { heal: 20, energy: 25 },
  },
  suddenDeath: {
    startAt: 30,
    zone: {
      shrinkSpeed: 0.3,
      minRadius: 0,
      damage: 5,
      tickInterval: 0.5,
    },
    void: {
      gap: 6,
      damage: 25,
    },
  },
};

/** The orb's health in a match of `players` champions (2, 4 or 6). */
export const orbHp = (players: number): number => arena.orb.hp + arena.orb.hpPerTeammate * (Math.max(1, players / 2) - 1);

/**
 * A health bar is cut into equal blocks of about this much health each, so an amount is read off it by counting: a
 * champion is three to five blocks, a hit of 25 is about half a block. Not a rule of the fight; it is here because it
 * has to suit the champions' health (content.test.ts checks that it does).
 */
export const HEALTH_BLOCK = 50;

/**
 * How many blocks a health bar of `maxHp` is cut into: as many as make a block closest to HEALTH_BLOCK, all of them
 * the same width. Equal blocks, so no bar ends in a sliver (212 health was four blocks and a twelve); the count still
 * follows the health, so a tougher champion has more blocks and a block is never far from HEALTH_BLOCK.
 */
export const healthBlocks = (maxHp: number): number => Math.max(1, Math.round(maxHp / HEALTH_BLOCK));


/**
 * Wood gives: a body thrown into a barrier or a crate stumbles off it instead of being stunned, and a crate flying into
 * a body does the same. Half a slam's damage, and a slow that is gone by the time a slam's stun would be: enough to
 * land the next shot, not to chain a combo.
 */
const BUMP = { damage: 5, status: [{ id: "slow", amount: 0.6, duration: 0.6, fading: true }] } satisfies OnHit;

export const rules: MatchRules = {
  tickRate: 60,
  roundsToWin: 3,
  countdown: 3,
  // The round card (the round's MVP) stands for most of it, after the death slow motion.
  roundEndDelay: 3,
  // The countdown's spawn zone: a half disc against the team's own wall, reaching this far past its spawn.
  spawnZone: { ahead: 3 },
  cancelCast: { cooldown: 1 },
  // Every counter (docs/MECHANICS.md "Counters and stances"): one tenth of a second to raise, up 0.8 to 1.2 s, rooted.
  counter: { castTime: 0.1, minDuration: 0.8, maxDuration: 1.2 },
  pressGrace: 0.25,
  ultimateCommit: 0.25,
  castPriority: { companion: 0, primary: 1, secondary: 2, e: 3, ultimate: 3, q: 4, mobility: 4 },
  // Battlerite's PostCastTime medians (ranged M1 0.1, melee M1 0.25, other buttons 0.2) and its 0.2 s global cooldown.
  afterCast: { basicRanged: 0.1, basicMelee: 0.25, other: 0.2 },
  movement: {
    speed: 6.6,
    // Battlerite's own (game data): 150 units/s² to a 3.75 units/s run is full speed in 0.025 s, a friction of 30 stops
    // it in 0.125 s. Speed is reached in two ticks: a dodge answers the key at once.
    accelTime: 0.025,
    decelTime: 0.125,
    turnRate: 16,
    castTurnRate: 30,
  },
  energy: { max: 100, start: 0, commandCost: 25, exCost: 25, perDamage: 0.55, perCompanionDamage: 0.3, perHeal: 0.55, center: { perSecond: 2 } },
  healCap: { margin: 40 },
  shards: { radius: 0.55, firstAt: 10, respawn: 20, health: 10, energy: 10 },
  // Battlerite's death orb: the fallen's energy rounded up to 25s, and 24 health of its 12 + 12 true healing, here 20, as
  // the orb's: what the arena gives is never held back by the heal cap. 0.5 m round empty, 1.1 m with a full bar.
  essence: { step: 25, health: 20, radius: 0.5, radiusPerStep: 0.15 },
  slam: { stun: 0.7, damage: 10, repeatDelay: 0.2 },
  bump: BUMP,
  // minShove: the top of `weak` in a description (rich.ts). Every shove a kit has today is 2.5 m or more but Rosmar's
  // Belly Slide (2 m), Cairn's Fault Line (2 m), Lune's Ebb (1 m); what is weak is those, a bumper's kick and the far
  // end of Tally's volley. Lune's light counts toward it (rules.displacement): three stacks make a 1 m shove strong.
  impact: { structureDamage: 20, crateImpulse: 4, minShove: 2.25 },
  // Lune's light, on the owner's call: every stack (up to 5) adds 0.5 m to a shove or a tug, anybody's, and counts toward
  // whether it is strong (minShove), so her short shoves are what it is for: a 1 m Ebb on three stacks is 2.5 m and
  // slams. A drag has no distance to add to: each stack makes it 10% faster. Adrift multiplies either, never past `cap`.
  displacement: { lightPerStack: 0.5, dragPerStack: 0.1, cap: 1.5 },
  areaBodyFactor: 0.5,
  projectile: {
    muzzleOffset: 0.7,
    companionMuzzleOffset: 0.2,
    companionArmDistance: 1.2,
    companionTouchPad: 0.25,
    wallMargin: 0.2,
    pullCasterDuration: 0.24,
    hookCrateStop: 0.4,
  },
  companion: { respawn: 15, killEnergy: 20, arriveDistance: 0.5, pounceTouchPad: 0.4, bitePad: 0.35, engageSpeedFactor: 1.1, championPriority: 3 },
  // 19 m: the arena across from a spawn is out of sight until someone walks toward it, and a long shot from the
  // dark is seen coming (projectiles are never hidden) but not who made it.
  vision: { range: 19, revealTime: 1, raisedWallsBlock: true },
  obstacles: {
    crateTransfer: 0.7,
    crateKeepAfterCrate: 0.25,
    crateBounce: 1.5,
    crateKeepAfterBounce: 0.4,
    crateKeepAfterHit: 0.25,
    crateWallMargin: 0.9,
    crateWallBounce: 0.3,
    crateFriction: 10,
    crateHitSpeed: 3.5,
    // A flying crate is wood that comes to you: a bump, not a blow that throws (the owner's call; it was 12 damage
    // and a 2.5 m knockback that chained into slams).
    crateHit: BUMP,
  },
  bumper: { kick: 2.2, bounce: 4.5, duration: 0.22 },
  // A jump pad's landing is a blow: 2.5 m round, 10 damage and a strong shove, so a body knocked into something hard
  // is slammed. The Stone Arena's pads come down beside the orb: the blow hurts it and sends it off.
  jumpPad: { radius: 2.5, onHit: { damage: 10, knockback: { distance: 3, duration: 0.22 } }, cratePush: 7 },
  // A shove pops and settles (Battlerite's knockback curve: slope 2.5 at the start, 0 at the end) rather than sliding
  // at one speed.
  shove: { launch: 2.5 },
  spikes: { slamDamage: 15 },
  // The Press's walls (ArenaLayout.press): a warning as long as a rift's, then 5 m/s, slower than a run: a step of
  // 2.5 m takes half a second, and only whoever cannot walk (stunned, rooted, in a wind-up) is caught.
  press: { warn: 1.5, speed: 5 },
  echo: { warn: 0.8, travel: 0.7, halfWidth: 2.5, distance: 3.6, duration: 0.3, cooldown: 12 },
  // A powder barrel has no health bar: whole, battered (darker), burning (a ring of its blast on the floor). Down to
  // `lightAt` it catches and burns `burnRate` a second, so the last 20 go in 2 s; what it takes meanwhile burns the
  // rest off sooner, and at 0 it goes off, at once if all of it is taken in one go. Its blast lights another barrel
  // (`structureDamage` = `lightAt`) rather than setting it off on the spot: a chain is seen coming.
  barrel: {
    hp: 40,
    lightAt: 20,
    burnRate: 10,
    radius: 3.5,
    onHit: { damage: 15, knockback: { distance: 4, duration: 0.23 } },
    structureDamage: 20,
    // Lighter than a crate: it rolls. A blow that hurts it sends it at least `nudge` m/s away from the blow (half a
    // metre on a stone floor; under crateHitSpeed, so a nudge hits nobody), and it rolls on `roll` of a crate's friction.
    nudge: 3.4,
    roll: 0.9,
  },
  orbPush: {
    distanceFactor: 1.5,
    friction: 7,
    bounce: 0.5,
    hitSpeed: 4,
    hit: { damage: 10, knockback: { distance: 3, duration: 0.2 } },
    keepAfterHit: 0.3,
  },
  rifts: {
    // A metre of fire: narrow enough to step over in a stride, wide enough that a body stunned against the wall beside
    // it burns.
    halfWidth: 0.5,
    // A longer rest than a blast's cooldown: the fire is a place to be thrown into, not a wall across the arena. The
    // warning is sparks out of the crack and nothing drawn on the floor, so it is long enough to be noticed.
    cycle: { dormant: 4, warn: 1.5, erupt: 0.9 },
    damage: 8,
    tickInterval: 0.3,
    status: [{ id: "slow", duration: 0.6, amount: 0.3 }],
  },
};

/**
 * What a shove that runs into each kind of body ends in (docs/MECHANICS.md "Knockback and the slam"): what is hard slams (rules.slam), what is
 * soft bumps (rules.bump), what is springy bounces (rules.bumper). The one place that says so.
 */
export const BODY_IMPACT: Readonly<Record<Body, Impact>> = { hard: "slam", soft: "bump", springy: "bounce" };

/**
 * What every kind of obstacle is, one row each (ObstacleTraits): what a body thrown into it meets (its Body: stone and
 * concrete and a hedge's planter are hard, wood is soft, a bumper is springy), whether it breaks, whether it is too tall to see or fly over,
 * whether a body sends it off, whether its slam is a spiked one. A new obstacle is one more row: a bench would be soft,
 * low and break; a statue hard and tall. Nothing in the sim names a kind to answer any of these.
 */
export const OBSTACLES: Readonly<Record<ObstacleKind, ObstacleTraits>> = {
  stone: { body: "hard", breaks: false, tall: true, movable: false },
  concrete: { body: "hard", breaks: false, tall: true, movable: false },
  spikes: { body: "hard", breaks: false, tall: false, movable: false, spiked: true },
  // Raised by an ability (Krom's walls): stone, there to be slammed into, though it breaks and comes down.
  wall: { body: "hard", breaks: true, tall: true, movable: false },
  // A crack in the floor (FaultLineAbility): solid to bodies on the ground, passed over by everything else.
  furrow: { body: "hard", breaks: false, tall: false, movable: false, groundOnly: true },
  wood: { body: "soft", breaks: true, tall: false, movable: false },
  // A clipped hedge in a waist-high stone planter: it hides like a wall and a body is slammed against its stone, but
  // shots go through its leaves. It is cut back, never down: it stands.
  hedge: { body: "hard", breaks: false, tall: true, movable: false, shotsPass: true },
  crate: { body: "soft", breaks: true, tall: false, movable: true },
  bumper: { body: "springy", breaks: false, tall: false, movable: false },
  // Driven in by an ability (Atrax's Grapple Stake): an iron post, slammed into like stone, tall enough to stop shots
  // and to perch on and leap off; it breaks, as everything an ability puts up does.
  stake: { body: "hard", breaks: true, tall: true, movable: false, top: true },
};

/** The arena wall, to a body thrown into it. Whether it is spiked is the layout's to say (LayoutConfig.spikedWall). */
export const ARENA_WALL: SolidTraits = { body: "hard" };

export const defaultTuning: Tuning = {
  moveSpeed: 1,
  projectileSpeed: 1,
  castTime: 1,
  cooldown: 1,
  accelTime: rules.movement.accelTime,
  decelTime: rules.movement.decelTime,
  turnRate: rules.movement.turnRate,
  castTurnRate: rules.movement.castTurnRate,
  damage: 1,
  knockback: 1,
  slamStun: 1,
};
