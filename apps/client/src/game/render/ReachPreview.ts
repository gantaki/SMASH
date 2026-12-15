// What a button covers, drawn on the floor while the pointer rests on its slot in the HUD (Hud.onPreview): a ring at
// its reach round the viewer's champion, and the area it strikes (round her, or at the edge of the reach, up the
// screen). The metres of its description, made visible (docs/WRITING.md "Distances"). Presentation only.
//
// Every button's shapes are built once, when the match is set up, and kept hidden: hovering a slot only shows one, so
// nothing is built, uploaded or compiled in a fight (docs/PERFORMANCE.md; warmHidden compiles them with the scene).

import * as THREE from "three";
import { getChampion } from "@smash/content";
import { basic } from "./gfx.ts";
import { previewKey, reachOf, spitReach, type Reach } from "./reach.ts";

/** The look of the preview: a line at the reach, a faint floor inside it, a brighter area. */
const LOOK = {
  /** How wide the line is, metres. */
  line: 0.08,
  lineOpacity: 0.8,
  /** The floor inside the reach. */
  reachFill: 0.06,
  areaFill: 0.2,
  areaLine: 0.9,
  /** Just above the floor and the zone's own paint. */
  lift: 0.04,
  segments: 128,
} as const;

interface Shapes {
  reach: Reach;
  root: THREE.Group;
  /** The area drawn at the edge of the reach, moved along the aim each frame. */
  edge: THREE.Group | null;
}

const flatRing = (r: number, w: number): THREE.BufferGeometry => new THREE.RingGeometry(Math.max(0, r - w), r, LOOK.segments).rotateX(-Math.PI / 2);
const flatDisc = (r: number): THREE.BufferGeometry => new THREE.CircleGeometry(r, LOOK.segments).rotateX(-Math.PI / 2);

function build(reach: Reach, color: THREE.ColorRepresentation): Shapes {
  const root = new THREE.Group();
  root.visible = false;
  root.renderOrder = 2;
  const mesh = (g: THREE.BufferGeometry, opacity: number): THREE.Mesh => {
    const m = new THREE.Mesh(g, basic(color, opacity));
    m.renderOrder = 2;
    return m;
  };
  if (reach.reach) root.add(mesh(flatRing(reach.reach, LOOK.line), LOOK.lineOpacity), mesh(flatDisc(reach.reach), LOOK.reachFill));
  let edge: THREE.Group | null = null;
  if (reach.area) {
    const area = new THREE.Group();
    area.add(mesh(flatRing(reach.area.radius, LOOK.line), LOOK.areaLine), mesh(flatDisc(reach.area.radius), LOOK.areaFill));
    if (reach.outer) area.add(mesh(flatRing(reach.outer, LOOK.line), LOOK.lineOpacity));
    if (reach.departure) root.add(mesh(flatRing(reach.departure, LOOK.line), LOOK.areaLine), mesh(flatDisc(reach.departure), LOOK.areaFill));
    root.add(area);
    if (reach.area.at === "edge") edge = area;
  }
  return { reach, root, edge };
}

export class ReachPreview {
  readonly root = new THREE.Group();
  /** Each button's shapes, by preview key (reach.ts: previewKey): every button, its EX version, a mouth's spit. */
  private readonly shapes = new Map<string, Shapes>();
  private shown: Shapes | null = null;
  /** The way "up the screen" last known: an area cast at a point is drawn that way (see update). */
  private dir = { x: 0, z: -1 };

  constructor(champion: string) {
    const champ = getChampion(champion);
    const all = Object.values(champ.abilities).flatMap((a) => (a ? (a.ex ? [a, a.ex] : [a]) : []));
    const add = (key: string, reach: Reach | null, color: string): void => {
      if (!reach) return;
      const s = build(reach, color);
      this.shapes.set(key, s);
      this.root.add(s.root);
    };
    for (const v of all) add(v.id, reachOf(v, champ), v.color);
    // A full mouth's spit, by what it holds (reach.ts: spitReach).
    const spit = champ.mouth?.spit;
    if (spit) for (const held of ["ally", "companion"] as const) add(previewKey(spit.id, held), spitReach(spit, held), spit.color);
  }

  /** Shows what the button under this preview key covers (the one a press would start), or nothing. */
  show(key: string | null): void {
    const next = key ? (this.shapes.get(key) ?? null) : null;
    if (next === this.shown) return;
    if (this.shown) this.shown.root.visible = false;
    if (next) next.root.visible = true;
    this.shown = next;
  }

  get showing(): boolean {
    return this.shown !== null;
  }

  /** Follows the champion (at x, z) and puts an area cast at a point at the edge of the reach, along (dirX, dirZ). */
  update(x: number, z: number, dirX: number, dirZ: number): void {
    const s = this.shown;
    if (!s) return;
    s.root.position.set(x, LOOK.lift, z);
    // A camera looking straight down has no "up the screen" on the floor: the last one known holds.
    const d = Math.hypot(dirX, dirZ);
    if (d > 1e-3) this.dir = { x: dirX / d, z: dirZ / d };
    if (s.edge && s.reach.reach) s.edge.position.set(this.dir.x * s.reach.reach, 0, this.dir.z * s.reach.reach);
  }

  dispose(): void {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.root.removeFromParent();
  }
}
