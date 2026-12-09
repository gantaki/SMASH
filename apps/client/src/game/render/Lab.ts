// A layout's fixtures: portal pairs and jump pads with their landing marks, the mechanics lab's (docs/ARENAS.md "Mechanics lab")
// or an arena's own (the Frost Gates' corner gates, docs/ARENAS.md). Drawn from content, one set per layout the match can show,
// and only the set of the layout that is on is visible; they never move, so only the glow animates. A portal is drawn by
// vfx/Portal.ts (an oval standing over the sim's ring, its face to the camera).

import * as THREE from "three";
import { arenas, lab, type LayoutConfig } from "@smash/content";
import { layoutIdOf, type LayoutId, type MatchState } from "@smash/sim";
import { G, basic } from "./gfx.ts";
import type { Particles } from "./Particles.ts";
import { toon } from "./toon.ts";
import { PORTAL_PAIRS, PortalGate } from "./vfx/Portal.ts";

/** Where a portal pair's two ends stand, and the pair. */
interface Pair {
  a: { x: number; z: number };
  b: { x: number; z: number };
  ends: [PortalGate, PortalGate];
}

const PAD = 0x3f9fd8;

/** A toon material with a glow, in the arena's inked look (ART_STYLE §8). */
function glowing(color: THREE.ColorRepresentation, emissive: THREE.ColorRepresentation, intensity: number): THREE.MeshToonMaterial {
  const m = toon(color);
  m.emissive.set(emissive);
  m.emissiveIntensity = intensity;
  return m;
}

export class LabView {
  readonly group = new THREE.Group();
  private readonly sets = new Map<LayoutId, THREE.Group>();
  private readonly pairs = new Map<LayoutId, Pair[]>();
  private readonly pulses: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  /** The portals' faces turn to where the camera stands: +z, or −z for a view turned for team 1 (turnedView.ts). */
  private readonly yaw: number;

  /** The lab's fixtures, and the match's arena's. */
  constructor(
    state: MatchState,
    private readonly particles: Particles,
    turned: boolean,
  ) {
    this.yaw = turned ? Math.PI : 0;
    const arenaId = state.config.arena ?? "classic";
    this.addSet("lab", lab);
    this.addSet(arenaId, arenas[arenaId]);
  }

  private addSet(id: LayoutId, layout: LayoutConfig): void {
    const set = new THREE.Group();
    set.visible = false;
    this.sets.set(id, set);
    this.group.add(set);
    const pairs: Pair[] = [];
    this.pairs.set(id, pairs);
    // Pairs on one layout take the colours in turn, so the two ends of a pair, and only they, share one.
    layout.portals.forEach((p, i) => {
      const pal = PORTAL_PAIRS[i % PORTAL_PAIRS.length]!;
      const ends: [PortalGate, PortalGate] = [new PortalGate(p.a.x, p.a.z, p.radius, pal, this.yaw), new PortalGate(p.b.x, p.b.z, p.radius, pal, this.yaw)];
      for (const e of ends) set.add(e.group);
      pairs.push({ a: p.a, b: p.b, ends });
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

  update(state: MatchState, time: number, dt: number): void {
    const on = layoutIdOf(state);
    let any = false;
    for (const [id, set] of this.sets) {
      set.visible = id === on && set.children.length > 0;
      any ||= set.visible;
    }
    if (!any) return;
    for (const pair of this.pairs.get(on) ?? []) for (const e of pair.ends) e.update(time, dt, this.particles);
    this.pulses.forEach((m, i) => (m.material.opacity = 0.55 + 0.35 * Math.sin(time * 4 + i)));
  }

  /**
   * The sim took something through a portal, from the end at `from` to the end at `to` (the rings' middles), where it
   * now is at offset (ox, oz) from `to`'s middle, moving along (dx, dz). False when no pair of the layout on stands
   * there (a gate pair an ability opened, drawn by its champion's view): the caller draws it its own way.
   */
  passage(state: MatchState, from: { x: number; z: number }, to: { x: number; z: number }, ox: number, oz: number, dx: number, dz: number, small: boolean): boolean {
    const near = (p: { x: number; z: number }, q: { x: number; z: number }): boolean => Math.abs(p.x - q.x) < 0.01 && Math.abs(p.z - q.z) < 0.01;
    for (const pair of this.pairs.get(layoutIdOf(state)) ?? []) {
      const ab = near(pair.a, from) && near(pair.b, to);
      if (!ab && !(near(pair.b, from) && near(pair.a, to))) continue;
      const [inEnd, outEnd] = ab ? pair.ends : [pair.ends[1], pair.ends[0]];
      inEnd.passage(ox, oz, dx, dz, small, false, this.particles);
      outEnd.passage(ox, oz, dx, dz, small, true, this.particles);
      return true;
    }
    return false;
  }
}
