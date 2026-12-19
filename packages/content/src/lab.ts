// The mechanics lab: a layout of the training range that tries out floor surfaces and interactive objects
// before any arena is built around them (docs/ARENAS.md "Mechanics lab"). Turned on from the training panel.

import { rules } from "./arena.ts";
import type { LabConfig, SurfaceDef, SurfaceKind } from "./types.ts";

export const surfaces: Record<SurfaceKind, SurfaceDef> = {
  stone: {
    name: "Stone",
    description: "Plain floor.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
  },
  ice: {
    name: "Ice",
    description: "Speeding up and stopping take seven times as long, a shove carries 75% further and slides on after it, crates slide.",
    speed: 1,
    // A stop as long as ever on ice (0.9 s: 7.2 times the floor's 0.125 s), whatever the run's own deceleration is.
    traction: 7.2,
    knockback: 1.75,
    crateFriction: 0.15,
    // As fast as a champion runs: a shove ends in the slide of a run let go (0.9 s, 2.7 m at 6 m/s).
    glide: 6,
  },
  water: {
    name: "Shallow water",
    description: "Slows by 15%, puts out burning, a shove is shorter.",
    speed: 0.85,
    traction: 1,
    knockback: 0.8,
    crateFriction: 1.5,
    douse: true,
  },
  mud: {
    name: "Mud",
    description: "Slows by 40%, a shove is half as long.",
    speed: 0.6,
    traction: 1.5,
    knockback: 0.5,
    crateFriction: 3,
  },
  hot: {
    name: "Hot stone",
    description: "Sets you alight: 4 damage a second while you stand on it, and for a second after.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    burn: { dps: 4, duration: 1 },
  },
  conveyor: {
    name: "Conveyor",
    description: "Carries everything on it along the arrows at 2.5 m/s.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    flow: 2.5,
  },
  canal: {
    name: "Canal",
    description: "Knee-deep and running: carries everything in it downstream at 2.5 m/s, slows by 15%, puts out burning, a shove is shorter.",
    speed: 0.85,
    traction: 1,
    knockback: 0.8,
    crateFriction: 1.5,
    douse: true,
    flow: 2.5,
    // Deep enough that the water, knee-high on whoever wades, lies a quarter of a meter under the quay's paving.
    depth: 0.7,
  },
  grass: {
    name: "Tall grass",
    description: "Enemies can't see you in the grass unless they are close.",
    speed: 1,
    traction: 1,
    knockback: 1,
    crateFriction: 1,
    hideRange: 3,
  },
};

/**
 * Stations around the dummy (0, -4); the player stands at (0, 12). Not symmetric: it is a test bench, not an arena.
 * West: ice with a crate on it. North-west: water and a portal. South-west: mud, hot stone. East: a rift.
 * North-east: a conveyor. South-east: grass, and the portal's other end. Behind the dummy: a spiked wall between two
 * bumpers. Two jump pads cross the range. Behind the player: a health shard and an energy shard.
 */
export const lab: LabConfig = {
  surfaces: [
    { surface: "ice", shape: "circle", x: -11, z: 3, radius: 5 },
    { surface: "water", shape: "circle", x: -6, z: 11, radius: 2.6 },
    { surface: "mud", shape: "circle", x: -11, z: -8, radius: 2.8 },
    { surface: "hot", shape: "circle", x: -4, z: -12, radius: 2.4 },
    { surface: "conveyor", shape: "rect", x: 6, z: 9.5, halfWidth: 4.5, halfDepth: 1.2, rotDeg: 0, flowDeg: 90 },
    { surface: "grass", shape: "circle", x: 6, z: -12, radius: 2.6 },
  ],
  obstacles: [
    { kind: "spikes", x: 0, z: -7.3, halfWidth: 2.5, halfDepth: 0.4, rotDeg: 0 },
    { kind: "bumper", x: -4.5, z: -6.5, radius: 0.9 },
    { kind: "bumper", x: 4.5, z: -6.5, radius: 0.9 },
    { kind: "crate", x: -3, z: 2, radius: 0.75, hp: rules.barrel.hp, explosive: true },
    { kind: "crate", x: 3, z: 2, radius: 0.75, hp: rules.barrel.hp, explosive: true },
    { kind: "crate", x: -7, z: -4, radius: 0.75, hp: rules.barrel.hp, explosive: true },
    { kind: "crate", x: -8, z: 6, radius: 0.75, hp: 40 },
    { kind: "crate", x: 7, z: 0, radius: 0.75, hp: 40 },
  ],
  portals: [{ a: { x: -4.5, z: 7 }, b: { x: 9.5, z: -6.5 }, radius: 1.1 }],
  pads: [
    { x: 4, z: 14, radius: 1.55, to: { x: 13, z: -1.5 }, airTime: 0.8 },
    { x: 1, z: -15, radius: 1.55, to: { x: -1.5, z: 8.5 }, airTime: 0.8 },
  ],
  // East: a rift to try (it erupts on its clock from the start).
  rifts: [{ points: [{ x: 9.5, z: 0.5 }, { x: 11, z: 3 }, { x: 12.5, z: 5.5 }], delay: 1 }],
  // Behind the player's spawn: one shard of each kind to walk over.
  shards: [
    { kind: "health", x: -3, z: 14.5 },
    { kind: "energy", x: -0.5, z: 15.5 },
  ],
};
