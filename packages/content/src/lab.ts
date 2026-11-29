// The mechanics lab: a layout of the training range that tries out floor surfaces and interactive objects
// before any arena is built around them (GAME_DESIGN §2.6). Turned on from the training panel.

import type { LabConfig, SurfaceDef, SurfaceKind } from "./types.ts";

export const surfaces: Record<SurfaceKind, SurfaceDef> = {
  stone: {
    nameRu: "Камень",
    descriptionRu: "Обычный пол.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hp: 1,
  },
  ice: {
    nameRu: "Лёд",
    descriptionRu: "Разгон и торможение вчетверо дольше, толчок уносит в полтора раза дальше, ящики скользят.",
    speed: 1,
    traction: 4,
    knockback: 1.5,
    crateFriction: 0.25,
    hp: 1,
  },
  water: {
    nameRu: "Мелкая вода",
    descriptionRu: "Замедляет на 15%, гасит горение, толчок короче.",
    speed: 0.85,
    traction: 1,
    knockback: 0.8,
    crateFriction: 1.5,
    hp: 1,
    douse: true,
  },
  mud: {
    nameRu: "Грязь",
    descriptionRu: "Замедляет на 40%, толчок вдвое короче.",
    speed: 0.6,
    traction: 1.5,
    knockback: 0.5,
    crateFriction: 3,
    hp: 1,
  },
  glass: {
    nameRu: "Стекло",
    descriptionRu: "Хрупкое: 30% прочности, трескается, пока на нём стоят.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hp: 0.3,
    wear: 8,
  },
  tempered: {
    nameRu: "Закалённое стекло",
    descriptionRu: "Пол стеклянной арены: 60% прочности, понемногу трескается под ногами, толчок по нему скользит на 15% дальше.",
    speed: 1,
    traction: 1.3,
    knockback: 1.15,
    crateFriction: 0.6,
    hp: 0.6,
    wear: 2,
  },
  grate: {
    nameRu: "Решётка",
    descriptionRu: "Удары по земле её не ломают.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hp: 1,
    indestructible: true,
  },
  dais: {
    nameRu: "Площадка сферы",
    descriptionRu: "Цельный камень вокруг сферы: удары по земле его не ломают.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hp: 1,
    indestructible: true,
  },
  hot: {
    nameRu: "Раскалённый камень",
    descriptionRu: "Поджигает: 4 урона в секунду, пока стоишь, и ещё секунду после.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hp: 1,
    burn: { dps: 4, duration: 1 },
  },
  conveyor: {
    nameRu: "Лента",
    descriptionRu: "Несёт всё, что на ней, со скоростью 2,5 м/с по стрелкам.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hp: 1,
    flow: 2.5,
  },
  grass: {
    nameRu: "Высокая трава",
    descriptionRu: "Стоящего в траве враг не видит дальше 3 м.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hp: 1,
    hideRange: 3,
  },
  pit: {
    nameRu: "Яма",
    descriptionRu: "Дыра в полу с начала раунда.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hp: 0,
  },
};

/**
 * Stations around the dummy (0, -4); the player stands at (0, 12). Not symmetric: it is a test bench, not an arena.
 * West: ice with a crate on it. North-west: water and a portal. South-west: mud, hot stone. East: glass with a grate
 * bridge through it. North-east: a conveyor running into a pit. South-east: grass, and the portal's other end before a pit.
 * Behind the dummy: a spiked wall between two bumpers. Two jump pads cross the range.
 */
export const lab: LabConfig = {
  surfaces: [
    { surface: "ice", shape: "circle", x: -11, z: 3, radius: 5 },
    { surface: "water", shape: "circle", x: -6, z: 11, radius: 2.6 },
    { surface: "mud", shape: "circle", x: -11, z: -8, radius: 2.8 },
    { surface: "hot", shape: "circle", x: -4, z: -12, radius: 2.4 },
    { surface: "glass", shape: "circle", x: 11, z: 3, radius: 3.8 },
    { surface: "grate", shape: "rect", x: 11, z: 3, halfWidth: 5, halfDepth: 0.8, rotDeg: 0 },
    { surface: "conveyor", shape: "rect", x: 6, z: 9.5, halfWidth: 4.5, halfDepth: 1.2, rotDeg: 0, flowDeg: 90 },
    { surface: "pit", shape: "circle", x: 11.5, z: 9.5, radius: 1.8 },
    { surface: "grass", shape: "circle", x: 6, z: -12, radius: 2.6 },
    { surface: "pit", shape: "circle", x: 13, z: -7.5, radius: 1.8 },
  ],
  obstacles: [
    { kind: "spikes", x: 0, z: -7.3, halfWidth: 2.5, halfDepth: 0.4, rotDeg: 0, hp: 200 },
    { kind: "bumper", x: -4.5, z: -6.5, radius: 0.9 },
    { kind: "bumper", x: 4.5, z: -6.5, radius: 0.9 },
    { kind: "crate", x: -3, z: 2, radius: 0.75, hp: 20, explosive: true },
    { kind: "crate", x: 3, z: 2, radius: 0.75, hp: 20, explosive: true },
    { kind: "crate", x: -7, z: -4, radius: 0.75, hp: 20, explosive: true },
    { kind: "crate", x: -8, z: 6, radius: 0.75, hp: 40 },
    { kind: "crate", x: 7, z: 0, radius: 0.75, hp: 40 },
  ],
  portals: [{ a: { x: -4.5, z: 7 }, b: { x: 9.5, z: -6.5 }, radius: 1.1 }],
  pads: [
    { x: 4, z: 14, radius: 1, to: { x: 13, z: -1.5 }, airTime: 0.8 },
    { x: 1, z: -15, radius: 1, to: { x: -1.5, z: 8.5 }, airTime: 0.8 },
  ],
};
