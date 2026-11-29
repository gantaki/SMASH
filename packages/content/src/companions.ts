import type { CompanionDef } from "./types.ts";

export const wisp: CompanionDef = {
  id: "wisp",
  name: "Wisp",
  nameRu: "Огонёк",
  hp: 40,
  radius: 0.45,
  moveSpeed: 7,
  commandSpeed: 13,
  flying: true,
  follow: { angleDeg: 137, distance: 1.7 },
  attack: {
    kind: "ranged",
    projectile: {
      speed: 11.6,
      range: 10,
      radius: 0.24,
      onHit: { damage: 4 },
      visual: { core: "#ffe8b0", glow: "#ff7a2b", size: 0.15 },
      cratePush: 1,
    },
  },
  command: { kind: "sentry", maxRange: 11, duration: 6, interval: 0.8, range: 9 },
  color: "#ff8a3a",
  // Its sparks are small Fire Bolts.
  vfx: { shot: "pyra_bolt_loop", shotHit: "pyra_bolt_hit" },
};

export const hound: CompanionDef = {
  id: "hound",
  name: "Hound",
  nameRu: "Гончая",
  hp: 55,
  radius: 0.5,
  moveSpeed: 7.2,
  commandSpeed: 11,
  flying: false,
  follow: { angleDeg: 137, distance: 1.7 },
  attack: { kind: "melee", interval: 1, damage: 5, leash: 14 },
  command: {
    kind: "pounce",
    maxRange: 11,
    onHit: { damage: 8, status: [{ id: "root", duration: 0.8 }] },
    engageTime: 3,
    searchRange: 5,
    searchEngageTime: 2,
  },
  color: "#c9a04a",
  vfx: { attack: "grakk_hound_bite", command: "grakk_hound_pin" },
};

export const boulder: CompanionDef = {
  id: "boulder",
  name: "Boulder",
  nameRu: "Валун",
  hp: 80,
  radius: 0.75,
  moveSpeed: 6,
  commandSpeed: 14,
  flying: false,
  follow: { angleDeg: 20, distance: 1.6 },
  attack: { kind: "none" },
  command: {
    kind: "roll",
    windup: 0.3,
    minRange: 4,
    maxRange: 12,
    bounces: 2,
    bounceExtra: 4,
    onHit: { damage: 14, knockback: { distance: 3, duration: 0.18 } },
    coverTime: 4,
  },
  color: "#8fb86a",
};

export const moon: CompanionDef = {
  id: "moon",
  name: "Moon",
  nameRu: "Луна",
  hp: 45,
  radius: 0.5,
  moveSpeed: 7,
  commandSpeed: 14,
  flying: true,
  follow: { angleDeg: 137, distance: 1.7 },
  attack: { kind: "none" },
  command: { kind: "well", maxRange: 11, duration: 3, radius: 5, unitPull: 2.6, cratePull: 10 },
  color: "#b9a4ff",
};

export const kimchiJar: CompanionDef = {
  id: "kimchiJar",
  name: "Kimchi Jar",
  nameRu: "Горшочек кимчи",
  hp: 65,
  radius: 0.65,
  moveSpeed: 6.5,
  commandSpeed: 14.5,
  flying: false,
  follow: { angleDeg: 25, distance: 1.5 },
  attack: { kind: "none" },
  command: {
    kind: "roll",
    windup: 0.3,
    minRange: 4,
    maxRange: 12,
    bounces: 2,
    bounceExtra: 4,
    onHit: { damage: 14, knockback: { distance: 3, duration: 0.18 } },
    coverTime: 4,
  },
  color: "#ff5c8a",
};

/** No champion right now (it was Quill's): the sentry that sees through veils and finds traps is kept, and tested. */
export const owl: CompanionDef = {
  id: "owl",
  name: "Owl",
  nameRu: "Сова",
  hp: 40,
  radius: 0.45,
  moveSpeed: 7,
  commandSpeed: 13,
  flying: true,
  follow: { angleDeg: 137, distance: 1.7 },
  attack: {
    kind: "ranged",
    projectile: {
      speed: 12,
      range: 9,
      radius: 0.22,
      onHit: { damage: 3, status: [{ id: "slow", amount: 0.2, duration: 0.5, fading: true }] },
      visual: { core: "#f4f0dc", glow: "#e455c8", size: 0.13 },
      cratePush: 1,
    },
  },
  command: { kind: "sentry", maxRange: 11, duration: 7, interval: 1, range: 8 },
  revealRange: 6,
  color: "#c9b48a",
};

export const hoglet: CompanionDef = {
  id: "hoglet",
  name: "Hoglet",
  nameRu: "Ежонок",
  hp: 60,
  radius: 0.65,
  moveSpeed: 6.5,
  commandSpeed: 14,
  flying: false,
  follow: { angleDeg: 25, distance: 1.5 },
  attack: { kind: "none" },
  // Tumbled into, it goes off ahead of the roll as a spiked ball, faster than the roll that sent it.
  command: {
    kind: "post",
    maxRange: 9,
    coverTime: 5,
    launch: { distance: 8, speed: 24, onHit: { damage: 14, knockback: { distance: 3.5, duration: 0.25, slamStun: 1 }, barbs: 1 } },
  },
  spiked: true,
  color: "#c9b48a",
};
