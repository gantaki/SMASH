// A layout's fixtures: portal rings and jump pads with their landing marks, the mechanics lab's (docs/ARENAS.md "Mechanics lab")
// or an arena's own (the Frost Gates' corner gates, docs/ARENAS.md). Drawn from content, one set per layout the match can show,
// and only the set of the layout that is on is visible; they never move, so only the glow animates.

import * as THREE from "three";
import { arenas, lab, type LayoutConfig } from "@smash/content";
import { layoutIdOf, type LayoutId, type MatchState } from "@smash/sim";
import { FLOOR_MARK_ORDER, G, TAU, basic } from "./gfx.ts";
import { toon } from "./toon.ts";

/**
 * The colours of a portal pair: its rim and glow, its dark pool, its swirl. Pairs on one layout take them in turn, so
 * the two rings of a pair, and only they, share a colour.
 */
const PORTAL_COLOURS = [
  { rim: 0x9b74ef, pool: 0x2a1650, swirl: 0xc8b4ff },
  { rim: 0xff8a2a, pool: 0x4a1d06, swirl: 0xffd2a8 },
] as const;
const PAD = 0x3f9fd8;

/** A toon material with a glow, in the arena's inked look (ART_STYLE §8). */
function glowing(color: THREE.ColorRepresentation, emissive: THREE.ColorRepresentation, intensity: number): THREE.MeshToonMaterial {
  const m = toon(color);
  m.emissive.set(emissive);
  m.emissiveIntensity = intensity;
  return m;
}

interface Spin {
  mesh: THREE.Object3D;
  speed: number;
}

export class LabView {
  readonly group = new THREE.Group();
  private readonly sets = new Map<LayoutId, THREE.Group>();
  private readonly spins: Spin[] = [];
  private readonly pulses: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];

  /** The lab's fixtures, and the match's arena's. */
  constructor(state: MatchState) {
    const arenaId = state.config.arena ?? "classic";
    this.addSet("lab", lab);
    this.addSet(arenaId, arenas[arenaId]);
  }

  private addSet(id: LayoutId, layout: LayoutConfig): void {
    const set = new THREE.Group();
    set.visible = false;
    this.sets.set(id, set);
    this.group.add(set);
    layout.portals.forEach((p, pair) => {
      const col = PORTAL_COLOURS[pair % PORTAL_COLOURS.length]!;
      for (const end of [p.a, p.b]) {
        const g = new THREE.Group();
        g.position.set(end.x, 0, end.z);
        // A stone ring around a swirling violet pool, and a standing arch so it reads from far away.
        const rim = new THREE.Mesh(G.band, basic(col.rim, 0.9));
        rim.scale.setScalar(p.radius);
        rim.position.y = 0.03;
        const pool = new THREE.Mesh(G.circle, basic(col.pool, 0.85));
        pool.scale.setScalar(p.radius * 0.8);
        pool.position.y = 0.025;
        const swirl = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.75, 5, 1, 0, TAU * 0.8).rotateX(-Math.PI / 2), basic(col.swirl, 0.5, true));
        swirl.scale.setScalar(p.radius);
        swirl.position.y = 0.04;
        const arch = new THREE.Mesh(new THREE.TorusGeometry(p.radius * 0.95, 0.09, 8, 32, Math.PI), glowing(col.rim, col.rim, 0.8));
        arch.position.y = 0.02;
        // Markings on the floor: over the fog, under the telegraphs.
        for (const m of [rim, pool, swirl]) m.renderOrder = FLOOR_MARK_ORDER;
        g.add(rim, pool, swirl, arch);
        this.spins.push({ mesh: swirl, speed: 2.2 }, { mesh: arch, speed: 0.6 });
        set.add(g);
      }
    });
    for (const pad of layout.pads) {
      const g = new THREE.Group();
      g.position.set(pad.x, 0, pad.z);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(pad.radius, pad.radius * 1.1, 0.16, 28), glowing(0x9fd6f5, 0x2a7fb8, 0.6));
      plate.position.y = 0.08;
      const glow = new THREE.Mesh(G.band, basic(PAD, 0.9));
      glow.scale.setScalar(pad.radius * 0.85);
      glow.position.y = 0.17;
      // An arrow on the plate toward the landing spot.
      const arrowMat = basic(0x0d3a5c, 0.95);
      arrowMat.side = THREE.DoubleSide;
      const arrow = new THREE.Mesh(G.arrow, arrowMat);
      arrow.scale.setScalar(pad.radius * 0.7);
      arrow.position.y = 0.18;
      arrow.rotation.y = Math.atan2(pad.to.x - pad.x, pad.to.z - pad.z);
      g.add(plate, glow, arrow);
      this.pulses.push(glow);
      set.add(g);
      // The landing spot: a dashed blue ring, so where a champion comes down is never a surprise.
      const mark = new THREE.Mesh(G.ring, basic(PAD, 0.7));
      mark.scale.setScalar(0.9);
      mark.position.set(pad.to.x, 0.03, pad.to.z);
      set.add(mark);
      this.pulses.push(mark);
    }
  }

  update(state: MatchState, time: number): void {
    const on = layoutIdOf(state);
    let any = false;
    for (const [id, set] of this.sets) {
      set.visible = id === on && set.children.length > 0;
      any ||= set.visible;
    }
    if (!any) return;
    for (const s of this.spins) s.mesh.rotation.y = time * s.speed;
    this.pulses.forEach((m, i) => (m.material.opacity = 0.55 + 0.35 * Math.sin(time * 4 + i)));
  }
}
