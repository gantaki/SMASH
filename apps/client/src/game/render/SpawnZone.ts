// Where the viewer's team may walk in the countdown (rules.spawnZone, GAME_DESIGN §2 "Match flow"): the edge of the
// half disc against its own wall, dashed in the team's colour, and a faint wash inside it. It fades in with the
// countdown and out on "Fight!". The other team's zone is not drawn. Presentation only: the zone is the sim's
// `spawnZoneOf`, and the sim holds the champions to it.

import * as THREE from "three";
import { arenaShape, spawnZoneOf, wallDistance, type MatchState } from "@smash/sim";
import { ALLY, basic } from "./gfx.ts";

/** Width of the dashed edge, a dash and a gap along it, meters. */
const EDGE = 0.16;
const DASH = 0.9;
const GAP = 0.55;
/** How high over the floor it lies (under the dais's edge, over the paving). */
const LIFT = 0.03;
/** How bright the edge and the wash are when shown, and how fast they come and go (per second). */
const EDGE_OPACITY = 0.55;
const WASH_OPACITY = 0.07;
const FADE = 5;
/** Steps a meter along the arc, to find where it meets the wall. */
const STEPS_PER_METER = 6;

export class SpawnZoneView {
  readonly group = new THREE.Group();
  private readonly edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly wash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private key = "";
  private level = 0;

  constructor(private readonly viewerTeam: 0 | 1) {
    // The same material as the dais's edge (Objectives.ts): its program is compiled before the fight either way.
    this.edge = new THREE.Mesh(new THREE.BufferGeometry(), basic(ALLY, 0, true));
    this.wash = new THREE.Mesh(new THREE.BufferGeometry(), basic(ALLY, 0, true));
    this.edge.position.y = LIFT;
    this.wash.position.y = LIFT - 0.005;
    this.edge.renderOrder = this.wash.renderOrder = -1;
    this.group.add(this.wash, this.edge);
    this.group.visible = false;
  }

  update(state: MatchState, dt: number): void {
    const on = state.phase === "countdown" && state.config.mode !== "training";
    this.level = Math.max(0, Math.min(1, this.level + (on ? FADE : -FADE) * dt));
    this.group.visible = this.level > 0;
    if (!this.group.visible) return;
    this.build(state);
    this.edge.material.opacity = EDGE_OPACITY * this.level;
    this.wash.material.opacity = WASH_OPACITY * this.level;
  }

  /** The geometry follows the arena (its wall and spawns): built once for it. */
  private build(state: MatchState): void {
    const key = state.config.arena ?? "classic";
    if (key === this.key) return;
    this.key = key;
    const zone = spawnZoneOf(state, this.viewerTeam);
    if (!zone) return;
    const shape = arenaShape(state);
    // The arc of the zone's circle that lies inside the arena, as angles round its centre.
    const steps = Math.ceil(Math.PI * 2 * zone.radius * STEPS_PER_METER);
    const inside = (a: number): boolean => wallDistance(shape, zone.x + Math.sin(a) * zone.radius, zone.z + Math.cos(a) * zone.radius).distance > EDGE;
    // Start from the point straight toward the middle (always inside) and walk each way to the wall.
    const toward = Math.atan2(-zone.x, -zone.z);
    const da = (Math.PI * 2) / steps;
    let lo = toward;
    let hi = toward;
    for (let i = 0; i < steps / 2 && inside(lo - da); i++) lo -= da;
    for (let i = 0; i < steps / 2 && inside(hi + da); i++) hi += da;

    // The dashes, laid from the middle of the arc outward so the pattern is the same on both sides.
    const edge: number[] = [];
    const r0 = zone.radius - EDGE;
    const r1 = zone.radius;
    const quad = (a0: number, a1: number): void => {
      const n = Math.max(2, Math.ceil(((a1 - a0) * r1) / 0.25));
      for (let k = 0; k < n; k++) {
        const b0 = a0 + ((a1 - a0) * k) / n;
        const b1 = a0 + ((a1 - a0) * (k + 1)) / n;
        const p = (a: number, r: number): [number, number, number] => [zone.x + Math.sin(a) * r, 0, zone.z + Math.cos(a) * r];
        edge.push(...p(b0, r0), ...p(b0, r1), ...p(b1, r1), ...p(b0, r0), ...p(b1, r1), ...p(b1, r0));
      }
    };
    const dash = DASH / r1;
    const step = (DASH + GAP) / r1;
    for (let a = toward - dash / 2; a + dash <= hi + 1e-9; a += step) quad(a, a + dash);
    for (let a = toward - dash / 2 - step; a >= lo - 1e-9; a -= step) quad(a, a + dash);

    // The wash: a fan from the zone's centre (on the wall) to the arc: chords of a convex wall, so all inside it.
    const wash: number[] = [];
    const n = Math.max(8, Math.ceil(((hi - lo) * r0) / 0.4));
    for (let k = 0; k < n; k++) {
      const a0 = lo + ((hi - lo) * k) / n;
      const a1 = lo + ((hi - lo) * (k + 1)) / n;
      wash.push(zone.x, 0, zone.z, zone.x + Math.sin(a0) * r0, 0, zone.z + Math.cos(a0) * r0, zone.x + Math.sin(a1) * r0, 0, zone.z + Math.cos(a1) * r0);
    }
    const geometry = (v: number[]): THREE.BufferGeometry => new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    this.edge.geometry.dispose();
    this.wash.geometry.dispose();
    this.edge.geometry = geometry(edge);
    this.wash.geometry = geometry(wash);
  }
}
