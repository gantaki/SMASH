import type { ArenaConfig, MatchRules, Tuning } from "./types.ts";

export const arena: ArenaConfig = {
  radius: 18,
  wallMargin: 0.75,
  // 1 + 6 × (1 + … + 12) = 469 tiles, 1.375 m deep and 1.5–2.3 m wide. The outer ring has 72: two under each rim section.
  floor: { centerRadius: 1.5, rings: 12, tilesPerRing: 6, hp: 100, crumbleTime: 1.5 },
  rim: { segments: 36, hp: 30 },
  spawns: [
    { x: 0, z: 10 },
    { x: 0, z: -10 },
  ],
  spawnSpread: 5,
  // Point-symmetric for fairness. Wood is the cover: a court of four walls around the orb (all inside the last
  // sudden-death zone, so there is always something to be slammed into) and four slanted walls on the diagonals
  // that close the court's corners from further out. Stone marks the two flanks.
  obstacles: [
    { kind: "wood", x: 0, z: 5, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "wood", x: 0, z: -5, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "wood", x: 6.5, z: 0, halfWidth: 2, halfDepth: 0.35, rotDeg: 90, hp: 60 },
    { kind: "wood", x: -6.5, z: 0, halfWidth: 2, halfDepth: 0.35, rotDeg: 90, hp: 60 },
    { kind: "wood", x: 7.5, z: 7.5, halfWidth: 2, halfDepth: 0.35, rotDeg: -45, hp: 60 },
    { kind: "wood", x: -7.5, z: -7.5, halfWidth: 2, halfDepth: 0.35, rotDeg: -45, hp: 60 },
    { kind: "wood", x: -7.5, z: 7.5, halfWidth: 2, halfDepth: 0.35, rotDeg: 45, hp: 60 },
    { kind: "wood", x: 7.5, z: -7.5, halfWidth: 2, halfDepth: 0.35, rotDeg: 45, hp: 60 },
    { kind: "stone", x: 12, z: 0, radius: 1.3, hp: 120 },
    { kind: "stone", x: -12, z: 0, radius: 1.3, hp: 120 },
    { kind: "crate", x: -3.5, z: 0, radius: 0.75, hp: 40 },
    { kind: "crate", x: 3.5, z: 0, radius: 0.75, hp: 40 },
    { kind: "crate", x: -9.5, z: 3, radius: 0.75, hp: 40 },
    { kind: "crate", x: 9.5, z: -3, radius: 0.75, hp: 40 },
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
    rifts: {
      firstAfter: 1.5,
      interval: 7,
      maxActivePairs: 2,
      closeTime: 1,
      length: { min: 7, max: 10 },
      segments: 4,
      jitterDeg: 24,
      startRadiusMin: 0.55,
      headingOffsetDeg: { min: 25, max: 75 },
      centerClear: 3.5,
      minSeparation: 2.5,
      halfWidth: 0.7,
      cycle: { dormant: 3.2, warn: 1.1, erupt: 0.9 },
      openWarn: 1.8,
      damage: 8,
      tickInterval: 0.3,
      slow: { amount: 0.3, duration: 0.6 },
    },
  },
};

export const rules: MatchRules = {
  tickRate: 60,
  roundsToWin: 2,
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
  energy: { max: 100, commandCost: 25, perDamage: 0.55, perCompanionDamage: 0.3, passivePerSecond: 1.2 },
  slam: { stun: 0.6, damage: 10, structureDamage: 20, crateImpulse: 4 },
  burn: { tickInterval: 0.5 },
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
    crateRamDamagePerSpeed: 1.5,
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
