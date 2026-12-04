import type { ArenaConfig, Impact, MatchRules, ObstacleKind, Tuning } from "./types.ts";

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
  // Point-symmetric for fairness. Six concrete walls shape the arena and cut sight (fog of war): two beside the
  // middle, four slanted across the diagonals; 0.7 m thick, as thin as a wall that still reads as one from above
  // (1.2 m looked like a block). Wood is only a low barrier in front of each spawn, and it breaks.
  obstacles: [
    { kind: "concrete", x: 8, z: 0, halfWidth: 3, halfDepth: 0.35, rotDeg: 90 },
    { kind: "concrete", x: -8, z: 0, halfWidth: 3, halfDepth: 0.35, rotDeg: 90 },
    { kind: "concrete", x: 9.5, z: 9.5, halfWidth: 3, halfDepth: 0.35, rotDeg: -45 },
    { kind: "concrete", x: -9.5, z: -9.5, halfWidth: 3, halfDepth: 0.35, rotDeg: -45 },
    { kind: "concrete", x: -9.5, z: 9.5, halfWidth: 3, halfDepth: 0.35, rotDeg: 45 },
    { kind: "concrete", x: 9.5, z: -9.5, halfWidth: 3, halfDepth: 0.35, rotDeg: 45 },
    { kind: "wood", x: 0, z: 6.5, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "wood", x: 0, z: -6.5, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "crate", x: -4, z: 0, radius: 0.75, hp: 40 },
    { kind: "crate", x: 4, z: 0, radius: 0.75, hp: 40 },
    { kind: "crate", x: -12.5, z: 4, radius: 0.75, hp: 40 },
    { kind: "crate", x: 12.5, z: -4, radius: 0.75, hp: 40 },
  ],
  orb: {
    spawnAt: 15,
    hp: 40,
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


export const rules: MatchRules = {
  tickRate: 60,
  roundsToWin: 3,
  countdown: 3,
  // The round card (the round's MVP) stands for most of it, after the death slow motion.
  roundEndDelay: 3,
  // The countdown's spawn zone: a half disc against the team's own wall, reaching this far past its spawn.
  spawnZone: { ahead: 3 },
  cancelCast: { cooldown: 1 },
  pressGrace: 0.1,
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
  energy: { max: 100, start: 25, commandCost: 25, exCost: 25, perDamage: 0.55, perCompanionDamage: 0.3, perHeal: 0.55, center: { perSecond: 3 } },
  healCap: { margin: 40 },
  shards: { radius: 0.55, firstAt: 10, respawn: 20, health: 10, energy: 10 },
  slam: { stun: 0.6, damage: 10 },
  // Wood gives: a body thrown into a barrier or a crate stumbles off it instead of being stunned. Half a slam's damage,
  // and a slow that is gone by the time a slam's stun would be: enough to land the next shot, not to chain a combo.
  bump: { damage: 5, status: [{ id: "slow", amount: 0.6, duration: 0.6, fading: true }] },
  impact: { structureDamage: 20, crateImpulse: 4 },
  // Lune's light (+15% of a shove's distance a stack) and adrift (+50%): together never more than half as far again.
  // 10% a stack since Lune's light went up to 5 stacks (15% at 3): five reach the cap, none is wasted.
  displacement: { lightPerStack: 0.1, cap: 1.5 },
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
    crateFriction: 12,
    crateHitSpeed: 3.5,
    crateHit: { damage: 12, knockback: { distance: 2.5, duration: 0.18 } },
  },
  bumper: { kick: 2.2, bounce: 4.5, duration: 0.22 },
  // A shove pops and settles (Battlerite's knockback curve: slope 2.5 at the start, 0 at the end) rather than sliding
  // at one speed.
  shove: { launch: 2.5 },
  spikes: { slamDamage: 15 },
  barrel: {
    fuse: 0.9,
    radius: 2.6,
    onHit: { damage: 15, knockback: { distance: 3.5, duration: 0.2 } },
    structureDamage: 40,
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
 * What a body shoved into each kind of obstacle gets (Impact, GAME_DESIGN §2.3): stone and concrete are hard and
 * slam, wood is light and bumps, a bumper bounces. A new obstacle is one more row: a bench would bump, a statue slam.
 * The arena wall and a companion lying as cover slam; they are not obstacles.
 */
export const OBSTACLE_IMPACT: Readonly<Record<ObstacleKind, Impact>> = {
  stone: "slam",
  concrete: "slam",
  spikes: "slam",
  wall: "slam",
  furrow: "slam",
  wood: "bump",
  crate: "bump",
  bumper: "bounce",
};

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
