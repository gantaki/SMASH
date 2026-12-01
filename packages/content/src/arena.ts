import type { ArenaConfig, MatchRules, Tuning } from "./types.ts";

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
      minRadius: 7,
      damage: 5,
      tickInterval: 0.5,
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
  roundEndDelay: 2,
  inputBuffer: 0.25,
  cancelCast: { cooldown: 1 },
  movement: {
    accelTime: 0.15,
    decelTime: 0.15,
    turnRate: 14,
    castTurnRate: 30,
  },
  energy: { max: 100, start: 25, commandCost: 25, exCost: 25, perDamage: 0.55, perCompanionDamage: 0.3, center: { perSecond: 3 } },
  healCap: { margin: 40 },
  shards: { radius: 0.55, firstAt: 10, respawn: 20, health: 10, energy: 10 },
  slam: { stun: 0.6, damage: 10, structureDamage: 20, crateImpulse: 4 },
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
  vision: { revealTime: 1, raisedWallsBlock: true },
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
  carom: {
    // Only impacts hurt on the Carom table: an ability is a cue, not a weapon.
    directDamage: 0,
    knockbackGrowth: 1.5,
    pocketGrowth: { startAt: 25, rate: 0.06, max: 1.2 },
    ballEnergy: 15,
    ballRespawn: 4,
    feed: { warn: 1, speed: 17 },
    bumperScale: 2,
    hitstop: { pocket: 0.14, slam: 0.07, ram: { min: 0.03, max: 0.09, from: 8, to: 24 } },
    bodyTransfer: 0.6,
    maxSpeed: 30,
    // Speeds, rams and frictions doubled together on 1 December 2026 (twice as fast, about twice as far), then the
    // speeds taken down by about 15% the same day: a little too much.
    cueSpeed: 14,
    restitution: 0.92,
    bumperBoost: 8.5,
    anchor: 0.6,
    balls: {
      light: {
        radius: 0.55,
        mass: 0.4,
        friction: 5,
        bounce: 0.88,
        hitSpeed: 5,
        hit: { damage: 8, knockback: { distance: 5, duration: 0.2 } },
        refSpeed: 16,
        maxScale: 2,
        keepAfterHit: 0.4,
      },
      heavy: {
        radius: 0.9,
        mass: 1.2,
        friction: 8,
        bounce: 0.75,
        hitSpeed: 4,
        hit: { damage: 14, knockback: { distance: 8, duration: 0.24 } },
        refSpeed: 12,
        maxScale: 2,
        keepAfterHit: 0.6,
      },
      // Cue's own ball: between the two, and always its owner's.
      cue: {
        radius: 0.75,
        mass: 0.9,
        friction: 6,
        bounce: 0.82,
        hitSpeed: 4,
        hit: { damage: 12, knockback: { distance: 7, duration: 0.22 } },
        refSpeed: 14,
        maxScale: 2,
        keepAfterHit: 0.5,
      },
      // The wild ball: no friction, and every bounce makes it faster, until a pocket takes it.
      wild: {
        radius: 0.6,
        mass: 0.5,
        friction: 0,
        bounce: 1.12,
        hitSpeed: 3,
        hit: { damage: 10, knockback: { distance: 5, duration: 0.2 } },
        refSpeed: 14,
        maxScale: 2.5,
        keepAfterHit: 0.9,
        wild: true,
      },
    },
  },
  rifts: {
    halfWidth: 0.7,
    // A longer rest than a blast's cooldown: the fire is a place to be thrown into, not a wall across the arena.
    cycle: { dormant: 4, warn: 1.2, erupt: 0.9 },
    damage: 8,
    tickInterval: 0.3,
    status: [{ id: "slow", duration: 0.6, amount: 0.3 }],
  },
};

export const defaultTuning: Tuning = {
  moveSpeed: 1,
  projectileSpeed: 1,
  castTime: 1,
  cooldown: 1,
  accelTime: rules.movement.accelTime,
  decelTime: rules.movement.decelTime,
};
