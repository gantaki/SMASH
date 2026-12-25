// A layout's fixtures: portal pairs and jump pads (an arrow on the plate, no mark where it lands), the mechanics lab's (docs/ARENAS.md "Mechanics lab")
// or an arena's own (the Frost Gates' corner gates, docs/ARENAS.md). Drawn from content, one set per layout the match can show,
// and only the set of the layout that is on is visible; each plate follows its own timer. A portal is drawn by
// vfx/Portal.ts (an oval standing over the sim's ring, its face to the camera).

import * as THREE from "three";
import { arenas, lab, rules, type LayoutConfig } from "@smash/content";
import { layoutIdOf, type LayoutId, type MatchState } from "@smash/sim";
import { arenaTexture } from "./arenaLook.ts";
import { FixtureGauge } from "./FixtureGauge.ts";
import { G, basic } from "./gfx.ts";
import type { Particles } from "./Particles.ts";
import { STEEL_MEAN, STONE_BLOCK_MEAN, cylinderInMetres, fixtureFace, underDrawing } from "./kit/drawn.ts";
import { toon } from "./toon.ts";
import { PORTAL_PAIRS, PortalGate } from "./vfx/Portal.ts";

/** Where a portal pair's two ends stand, and the pair. */
interface Pair {
  a: { x: number; z: number };
  b: { x: number; z: number };
  ends: [PortalGate, PortalGate];
}

/** A jump pad's tones: sandstone, a riveted brass face, and the faint warm line round its face. */
const PAD = { stone: 0xcbbb9c, rim: 0x9a7440, line: 0xf0d79a } as const;
/** The pad's rim is a band of worn metal (the steel drawing tinted to bronze), laid this many meters to a repeat. */
const PAD_TILE = 1.2;

export class LabView {
  readonly group = new THREE.Group();
  private readonly sets = new Map<LayoutId, THREE.Group>();
  private readonly pairs = new Map<LayoutId, Pair[]>();
  private readonly pads = new Map<LayoutId, ((state: MatchState) => void)[]>();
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
    const pads: ((state: MatchState) => void)[] = [];
    this.pads.set(id, pads);
    layout.pads.forEach((pad, i) => {
      const g = new THREE.Group();
      g.position.set(pad.x, 0, pad.z);
      const r = pad.radius;
      // The fixed collar surrounds a sliding piston and the plate it lifts.
      const bronze = toon(underDrawing(PAD.rim, STEEL_MEAN), arenaTexture("steel", THREE.RepeatWrapping));
      const rim = new THREE.Mesh(cylinderInMetres(new THREE.CylinderGeometry(r, r, 0.1, 48), PAD_TILE), bronze);
      rim.position.y = 0.05;
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(r * .56, r * .62, 1, 24), bronze);
      const deck = new THREE.Group();
      // A dressed stone plate: the drawing of one block laid over its top, round the dark face.
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.16, 32), toon(underDrawing(PAD.stone, STONE_BLOCK_MEAN), arenaTexture("stone-block")));
      plate.position.y = 0.08;
      const face = new THREE.Mesh(fixtureFace("pad"), toon(0xffffff, arenaTexture("fixtures")));
      face.material.emissive.set(0xff530a);
      face.scale.setScalar(r * 0.93);
      face.position.y = 0.165;
      const line = new THREE.Mesh(G.ring, basic(PAD.line, 0.4));
      line.scale.setScalar(r * 0.73);
      line.position.y = 0.168;
      const arrowMat = basic(PAD.line, 1);
      arrowMat.side = THREE.DoubleSide;
      // Two broad chevrons stay legible at match zoom.
      const chevrons = [-.22, .22].map((y) => {
        const shape = new THREE.Shape();
        shape.moveTo(-.46, y + .26);
        shape.lineTo(0, y - .1);
        shape.lineTo(.46, y + .26);
        shape.lineTo(.46, y);
        shape.lineTo(0, y - .36);
        shape.lineTo(-.46, y);
        shape.closePath();
        return shape;
      });
      const arrow = new THREE.Mesh(new THREE.ShapeGeometry(chevrons).rotateX(-Math.PI / 2), arrowMat);
      arrow.scale.setScalar(r);
      arrow.position.y = 0.17;
      arrow.rotation.y = Math.atan2(pad.to.x - pad.x, pad.to.z - pad.z);
      const gauge = new FixtureGauge(.78 * r, .91 * r, 0xff9e24);
      gauge.position.y = .174;
      deck.add(plate, face, line, arrow, gauge);
      g.add(rim, piston, deck);
      pads.push((state) => {
        const timer = state.padTimers[i];
        const age = timer ? state.roundTime - timer.fireAt : Infinity;
        const charging = timer && !timer.fired;
        const charge = charging ? THREE.MathUtils.clamp(1 + age / rules.jumpPad.delay, 0, 1) : 0;
        // Sink into the collar, drive up in 80 ms, then settle over a quarter second.
        const stroke = age < 0 ? 0 : age < .08 ? age / .08 : Math.max(0, 1 - (age - .08) / .25);
        deck.position.y = .1 - .12 * charge + .78 * stroke;
        piston.scale.y = deck.position.y + .08;
        piston.position.y = piston.scale.y / 2;
        gauge.fill(stroke > 0 ? 1 : charge);
        arrowMat.color.setHex(charging || stroke > 0 ? 0xffed80 : PAD.line);
        face.material.emissiveIntensity = 0.38 * (stroke > 0 ? 1 : charge);
        line.material.opacity = charging ? .9 : .4;
      });
      set.add(g);
    });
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
    for (const update of this.pads.get(on) ?? []) update(state);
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
