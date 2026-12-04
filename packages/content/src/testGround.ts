// The tests' ground: the Stone Arena as it stood until December 2026, frozen. A kit's sim tests stand champions,
// walls and crates where this layout has them (a wall 8 m east of the middle, a crate 4 m out); played on the arena
// that changes with level design, every redraw of it would break tests that are about a kit, not about the arena.
// Never in the menu, never drawn: a match is on it only when its config asks (MatchConfig.testGround). ADR 0043.

import type { ArenaLayout } from "./types.ts";

export const testGround: ArenaLayout = {
  name: "Test Ground",
  description: "The Stone Arena of the first months, kept for the sim's tests.",
  orbDais: 5.6,
  surfaces: [],
  // The circle of arena.radius and the spawns of `arena`: no shape and no spawns of its own.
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
  portals: [],
  pads: [],
  rifts: [],
  shards: [
    { kind: "health", x: 10.5, z: 10.5 },
    { kind: "health", x: -10.5, z: -10.5 },
    { kind: "energy", x: -10.5, z: 10.5 },
    { kind: "energy", x: 10.5, z: -10.5 },
  ],
};
