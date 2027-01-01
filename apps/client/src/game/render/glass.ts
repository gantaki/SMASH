// Muran's glass on the field (sim glass.ts), a placeholder until he has effects of his own: a low dome with lead ribs, its edge
// in the team's colour, lit where a shot ends on it and clouding over as it is worn down; and a flask.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { G, basic, share } from "./gfx.ts";
import { edgeRing } from "./telegraph.ts";

/** How flat a dome is drawn (its height as a share of its radius): seen from above, who is under it stays clear. */
const SQUASH = 0.62;
const RIBS = 6;
/** How long the glass stays lit after a shot ended on it (s). */
const LIT = 0.28;

/** The shell, unit radius. */
const shell = share(new THREE.SphereGeometry(1, 40, 10, 0, Math.PI * 2, 0, Math.PI / 2));
/** The ribs from the floor to the crown, and a hoop half way up. */
const ribs = share(
  mergeGeometries([
    ...Array.from({ length: RIBS / 2 }, (_, i) => new THREE.TorusGeometry(1, 0.009, 4, 40, Math.PI).rotateY((i * Math.PI * 2) / RIBS)),
    new THREE.TorusGeometry(Math.SQRT1_2, 0.008, 4, 48).rotateX(Math.PI / 2).translate(0, Math.SQRT1_2, 0),
  ]),
);
/** A flask: the bulb, its neck and lip, standing on the floor; unit height about 0.9 m. */
const bulb = share(
  mergeGeometries([
    new THREE.SphereGeometry(0.34, 14, 10).scale(1, 0.85, 1).translate(0, 0.3, 0),
    new THREE.CylinderGeometry(0.09, 0.13, 0.34, 10).translate(0, 0.68, 0),
    new THREE.TorusGeometry(0.11, 0.035, 5, 12).rotateX(Math.PI / 2).translate(0, 0.86, 0),
  ]),
);

type Flat = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

export interface DomeView {
  group: THREE.Group;
  shell: Flat;
  ribs: Flat;
  edge: Flat;
  /** A bright patch of glass where the last shot ended. */
  spark: Flat;
  lit: number;
}

export function makeDome(radius: number, color: THREE.ColorRepresentation, team: THREE.ColorRepresentation): DomeView {
  const group = new THREE.Group();
  const view: DomeView = {
    group,
    shell: new THREE.Mesh(shell, basic(color, 0.1)),
    ribs: new THREE.Mesh(ribs, basic(0xffffff, 0.42)),
    edge: new THREE.Mesh(edgeRing(radius), basic(team, 0.85)),
    spark: new THREE.Mesh(G.sphere, basic(0xffffff, 0, true)),
    lit: 0,
  };
  for (const m of [view.shell, view.ribs]) m.scale.set(radius, radius * SQUASH, radius);
  view.edge.scale.setScalar(radius);
  view.edge.position.y = 0.02;
  view.spark.scale.set(0.75, 0.75, 0.75);
  group.add(view.shell, view.ribs, view.edge, view.spark);
  return view;
}

/** A shot ended on the glass, (dx, dz) from its middle. */
export function strikeDome(v: DomeView, dx: number, dz: number): void {
  v.lit = LIT;
  v.spark.position.set(dx, 1.1, dz);
}

/** `health`: the share it has left, 1 for one that does not break. `open`: 0..1, how far it has gone up. */
export function poseDome(v: DomeView, dt: number, health: number, open: number): void {
  v.lit = Math.max(0, v.lit - dt);
  const k = v.lit / LIT;
  // Worn glass is milky: easy to tell from a whole one at a glance.
  v.shell.material.opacity = 0.09 + 0.2 * (1 - health) + 0.12 * k;
  v.ribs.material.opacity = 0.4 + 0.3 * k;
  v.spark.material.opacity = 0.55 * k;
  v.group.scale.setScalar(Math.max(0.01, 1 - (1 - open) ** 3));
}

export interface FlaskView {
  group: THREE.Group;
  body: THREE.Group;
  edge: Flat;
  reach: Flat;
}

/** A flask, the ring it is touched in, and (for its own side) how far it bursts. */
export function makeFlask(radius: number, burst: number, color: THREE.ColorRepresentation, team: THREE.ColorRepresentation, own: boolean): FlaskView {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const glass = new THREE.Mesh(bulb, basic(0xe8fff6, 0.55));
  const drink = new THREE.Mesh(G.sphere, basic(color, 0.95));
  drink.scale.set(0.26, 0.19, 0.26);
  drink.position.y = 0.26;
  body.add(drink, glass);
  body.scale.setScalar(1.35);
  const edge = new THREE.Mesh(edgeRing(radius), basic(team, 0.8));
  edge.scale.setScalar(radius);
  edge.position.y = 0.02;
  const reach = new THREE.Mesh(G.threadRing, basic(color, own ? 0.45 : 0));
  reach.scale.setScalar(burst);
  reach.position.y = 0.015;
  group.add(body, edge, reach);
  return { group, body, edge, reach };
}
