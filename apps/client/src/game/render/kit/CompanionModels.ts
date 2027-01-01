// Rigid parts of summoned equipment and the Hoglet. One atlas and one material per body,
// one welded mesh per moving pivot. Units.ts owns the poses, flash and gameplay marks.
import * as THREE from "three";
import { arenaTexture } from "../arenaLook.ts";
import { TAU } from "../gfx.ts";
import { toon } from "../toon.ts";
import { StaticSet } from "./StaticSet.ts";

const TILE = {
  iron: 0, gold: 1, oak: 2, rope: 3,
  legion: 4, paper: 5, blossom: 6, enamel: 7,
  clay: 8, pepper: 9, checks: 10, dial: 11,
  fur: 12, cream: 13, bone: 14, venom: 15,
} as const;
type Tile = keyof typeof TILE;
type Point = [number, number, number];
type Paint = THREE.MeshToonMaterial;
const SIDES = [-1, 1] as const;
const UP = new THREE.Vector3(0, 1, 0);
const v = (p: Point) => new THREE.Vector3(...p);
const half = Math.PI / 2;
const dark = 0x685552;

export function companionPaint(mats: Paint[]): Paint {
  const m = toon(0xffffff, arenaTexture("companions"), "body", false);
  m.vertexColors = true;
  mats.push(m);
  return m;
}

class Part {
  private readonly set = new StaticSet();
  constructor(private readonly paint: Paint) {}

  put(tile: Tile, geo: THREE.BufferGeometry, color = 0xffffff, ink = true): void {
    const uv = geo.getAttribute("uv");
    const cell = TILE[tile];
    // A few texels inside the cell prevent seams at the game camera.
    const inset = tile === "legion" ? 0.012 : 0.026;
    const coord = (x: number) => inset + x * (1 - 2 * inset);
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (cell % 4 + coord(uv.getX(i))) / 4, (3 - Math.floor(cell / 4) + coord(uv.getY(i))) / 4);
    }
    this.set.add(this.paint, geo, undefined, { color, ink });
    geo.dispose();
  }

  rod(tile: Tile, a: Point, b: Point, from: number, to = from, color = 0xffffff, sides = 8): void {
    const p = v(a), q = v(b);
    const g = new THREE.CylinderGeometry(to, from, p.distanceTo(q), sides);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, q.sub(p).normalize()));
    this.put(tile, g.translate(...p.lerp(v(b), 0.5).toArray()), color);
  }

  oval(tile: Tile, at: Point, size: Point, color = 0xffffff, segments = 8): void {
    this.put(tile, new THREE.SphereGeometry(1, segments, 6).scale(...size).translate(...at), color);
  }

  // Each card has two real faces. A back-face outline would cover the reverse of the paper.
  card(tile: Tile, a: Point, b: Point, c: Point, color = 0xffffff): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...c, ...b, ...a], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1, 0.5, 1, 1, 0, 0, 0], 2));
    g.computeVertexNormals();
    this.put(tile, g, color, false);
  }

  attach(parent: THREE.Group, name: string, at: Point = [0, 0, 0]): THREE.Group {
    const pivot = this.set.build();
    pivot.name = name;
    pivot.position.set(...at);
    parent.add(pivot);
    return pivot;
  }
}

/** Forged flukes cut from a single outline. Keep the eye at anchorLay's EYE_Y. */
export function buildAnchor(body: THREE.Group, paint: Paint, fallback = true): THREE.Group {
  if (fallback) {
    const p = new Part(paint);
    const crown = new THREE.Shape();
    crown.moveTo(-0.63, 0.7);
    crown.quadraticCurveTo(-0.58, 0.08, 0, 0.046);
    crown.quadraticCurveTo(0.58, 0.08, 0.63, 0.7);
    crown.lineTo(0.48, 0.7);
    crown.quadraticCurveTo(0.34, 0.24, 0, 0.26);
    crown.quadraticCurveTo(-0.34, 0.24, -0.48, 0.7);
    crown.closePath();
    function forge(shape: THREE.Shape, tint: number) {
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelThickness: 0.04, bevelSize: 0.034, bevelSegments: 1, curveSegments: 5 });
      g.translate(0, 0, -0.07);
      const pos = g.getAttribute("position"), uv = g.getAttribute("uv");
      for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + pos.getX(i) * 0.56, 0.08 + pos.getY(i) * 0.75);
      p.put("iron", g, tint);
    }
    forge(crown, 0xdbe7fa);
    p.rod("iron", [0, 0.14, 0], [0, 1.39, 0], 0.14, 0.095);
    p.rod("oak", [0, 1.19, -0.5], [0, 1.19, 0.5], 0.088);
    for (const s of SIDES) {
      const blade = new THREE.Shape();
      blade.moveTo(s * 0.58, 0.99);
      blade.lineTo(s * 0.79, 0.62);
      blade.lineTo(s * 0.55, 0.652);
      blade.lineTo(s * 0.36, 0.62);
      blade.closePath();
      forge(blade, 0xfffffb);
      p.rod("gold", [0, 1.19, s * 0.38], [0, 1.19, s * 0.51], 0.102);
      p.oval("gold", [0, 0.2, s * 0.115], [0.094, 0.094, 0.04]);
    }
    for (const y of [0.34, 1.09, 1.3]) p.rod("gold", [0, y - 0.04, 0], [0, y + 0.04, 0], 0.153);
    p.rod("rope", [0, 0.69, 0], [0, 1.02, 0], 0.124);
    p.put("gold", new THREE.TorusGeometry(0.145, 0.047, 6, 14).translate(0, 1.54, 0));
    p.attach(body, "anchor");
  }
  const chain = new Part(paint);
  for (let i = 0; i < 6; i++) {
    const tilt = i % 2 ? 0.48 : half;
    const link = new THREE.TorusGeometry(0.079, 0.027, 5, 10).scale(1.55, 1, 1);
    chain.put("iron", link.rotateX(tilt).rotateY(0.32).translate(0.08 + i * 0.168, i % 2 ? 0.096 : 0.036, -0.22 - i * 0.057));
  }
  return chain.attach(body, "loose-chain");
}

export function buildStandard(body: THREE.Group, paint: Paint): void {
  const p = new Part(paint);
  p.rod("iron", [0, 0, 0], [0, 0.34, 0], 0, 0.1);
  p.rod("oak", [0, 0.3, 0], [0, 2.8, 0], 0.078, 0.055);
  p.rod("oak", [-0.64, 2.55, 0], [0.64, 2.55, 0], 0.052);
  p.rod("gold", [0, 2.69, 0], [0, 3.03, 0], 0.15, 0, 0xffffff, 5);
  for (const y of [0.35, 0.89, 2.64]) p.rod("gold", [0, y - 0.055, 0], [0, y + 0.055, 0], 0.096);
  for (const s of SIDES) {
    p.oval("gold", [0.63 * s, 2.55, 0], [0.09, 0.085, 0.085]);
    for (const x of [0.14, 0.43]) p.put("gold", new THREE.TorusGeometry(0.075, 0.024, 5, 8).rotateY(half).translate(x * s, 2.53, 0));
    p.card("legion", [s * 0.49, 1.47, 0.24], [s * 0.18, 1.48, 0.24], [s * 0.39, 1.03, 0.31]);
  }
  // Two copies with opposite normals carry the same crest seen from either team.
  for (const s of SIDES) {
    const cloth = new THREE.PlaneGeometry(1.04, 1.09, 12, 5);
    const pos = cloth.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), hang = 0.545 - pos.getY(i);
      pos.setXYZ(i, s * x, 2.5 - hang + 0.12 * Math.abs(x) * hang, 0.09 + s * 0.008 + hang * (0.21 + 0.075 * Math.cos(12 * x)));
    }
    cloth.computeVertexNormals();
    p.put("legion", cloth, 0xffffff, false);
  }
  p.attach(body, "standard");
}

/** Folded triangles share a spine. Each wing pivots along its own root crease. */
export function buildCrane(body: THREE.Group, paint: Paint): THREE.Group[] {
  const p = new Part(paint);
  const prow: Point = [0, 0.025, 0.25], tail: Point = [0, 0.36, -0.75];
  const top: Point = [0, 0.23, -0.04], keel: Point = [0, -0.15, 0.02];
  const neck: Point = [0, 0.48, 0.47], beak: Point = [0, 0.34, 0.72];
  const wings: THREE.Group[] = [];
  for (const s of SIDES) {
    const root: Point = [s * 0.13, 0, -0.22], edge: Point = [s * 0.075, 0.036, 0.16];
    const brow: Point = [s * 0.055, 0.37, 0.46];
    p.card("paper", root, edge, top);
    p.card("blossom", root, edge, keel);
    p.card("paper", root, top, tail, 0xffded8);
    p.card("blossom", root, keel, tail);
    p.card("paper", edge, prow, neck);
    p.card("paper", prow, brow, neck, 0xffb7a3);
    p.card("blossom", neck, brow, beak, 0xf9aa93);
    p.oval("iron", [0.043 * s, 0.412, 0.485], [0.016, 0.017, 0.017], dark, 5);
    const w = new Part(paint);
    const tip: Point = [s * 0.91, 0.07, -0.38], fold: Point = [s * 0.17, 0.083, -0.04];
    const fore: Point = [0, 0, 0.23], aft: Point = [0, 0, -0.26];
    w.card("blossom", tip, fore, fold);
    w.card("paper", tip, fold, aft);
    w.card("blossom", fore, fold, aft, 0xfaa58e);
    wings.push(w.attach(body, s < 0 ? "left-wing" : "right-wing", [s * 0.062, 0.04, 0]));
  }
  p.attach(body, "crane");
  return wings;
}

/** Turned onggi with a fluted fabric cover, printed lid and knotted cord. Local Y=0 is the roll axis. */
export function buildJar(ball: THREE.Group, paint: Paint): void {
  const p = new Part(paint);
  const outline = [[0, -0.44], [0.31, -0.44], [0.32, -0.4], [0.46, -0.26], [0.54, -0.06],
    [0.52, 0.12], [0.44, 0.235], [0.36, 0.28], [0.36, 0.36]];
  const pot = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 24);
  // Lay the painted leaf band once on each half, with a seamless mirrored join.
  const uv = pot.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setX(i, Math.abs(2 * uv.getX(i) - 1));
  p.put("clay", pot);
  const skirt = new THREE.CylinderGeometry(0.41, 0.495, 0.19, 32, 2, true);
  const pos = skirt.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getX(i), pos.getZ(i));
    const drape = 0.5 - pos.getY(i) / 0.19;
    const r = 1 + drape * 0.055 * Math.cos(a * 8);
    pos.setXYZ(i, r * pos.getX(i), pos.getY(i) + 0.355 + 0.038 * drape * Math.cos(a * 4), r * pos.getZ(i));
  }
  skirt.computeVertexNormals();
  p.put("checks", skirt);
  p.put("pepper", new THREE.CircleGeometry(0.414, 32).rotateX(-half).translate(0, 0.451, 0), 0xffffff, false);
  p.put("rope", new THREE.TorusGeometry(0.455, 0.032, 6, 24).rotateX(half).translate(0, 0.37, 0));
  for (const s of SIDES) {
    p.put("rope", new THREE.TorusGeometry(0.073, 0.022, 5, 10).scale(1.32, 0.68, 1).rotateZ(s * 0.45).translate(s * 0.083, 0.376, 0.466));
    p.rod("rope", [0, 0.38, 0.47], [s * 0.08, 0.18, 0.51], 0.022);
  }
  p.attach(ball, "onggi");
}

/** The old pepper mark still identifies the jar from overhead; leave its turning pivot unchanged. */
export function buildJarMark(ball: THREE.Group, paint: Paint): void {
  const p = new Part(paint);
  p.put("pepper", new THREE.CircleGeometry(0.30, 32).rotateX(-half).translate(0, 0.454, 0), 0xffffff, false);
  p.attach(ball, "pepper-mark");
}

const PAWS: Point[] = [[-1, 0, 1], [1, 0, 1], [-1, 0, -1], [1, 0, -1]];

export function buildTicker(body: THREE.Group, paint: Paint) {
  const p = new Part(paint);
  p.rod("iron", [0, 0.14, 0], [0, 0.35, 0], 0.21, 0.39, 0xffffff, 12);
  p.rod("enamel", [0, 0.34, 0], [0, 0.57, 0], 0.39, 0.37, 0xffffff, 16);
  p.rod("gold", [0, 0.55, 0], [0, 0.65, 0], 0.4, 0.32, 0xffffff, 16);
  p.put("dial", new THREE.CircleGeometry(0.322, 20).rotateX(-half).translate(0, 0.654, 0), 0xffffff, false);
  p.rod("iron", [0, 0.65, 0], [0, 0.741, 0], 0.105, 0.072);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * TAU / 8;
    p.oval("gold", [Math.cos(a) * 0.38, 0.445, Math.sin(a) * 0.38], [0.041, 0.05, 0.041], 0xffffff, 5);
  }
  p.attach(body, "ticker");
  const key = new Part(paint);
  key.rod("iron", [0, 0, 0], [0, 0, -0.21], 0.037);
  for (const s of SIDES) key.put("gold", new THREE.TorusGeometry(0.086, 0.032, 5, 10).translate(s * 0.094, 0, -0.21));
  const legs = PAWS.map(([x, , z], i) => {
    const limb = new Part(paint);
    const knee: Point = [x * 0.138, 0.065, z * 0.1];
    limb.rod("gold", [0, 0, 0], knee, 0.055, 0.065, 0xffffff, 5);
    limb.rod("iron", knee, [x * 0.21, -0.25, z * 0.16], 0.078, 0.022, 0xe5dddb, 5);
    return limb.attach(body, "leg-" + i, [0.18 * x, 0.25, 0.19 * z]);
  });
  return { key: key.attach(body, "key", [0, 0.45, -0.34]), legs };
}

export function buildHoglet(body: THREE.Group, paint: Paint) {
  const p = new Part(paint);
  // The back is a spindle, rotating about its own centre in Tumble. Its longest quills sweep backwards.
  p.oval("fur", [0, 0, 0], [0.456, 0.4, 0.51], 0xffffff, 14);
  for (let row = 0; row < 4; row++) {
    const tilt = 0.12 + row * 0.44;
    const count = 3 + row * 3;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + row * 0.8;
      const x = Math.sin(a) * Math.sin(tilt), z = Math.cos(a) * Math.sin(tilt);
      if (row > 1 && z > 0.54) continue;
      const base = new THREE.Vector3(x * 0.409, 0.34 * Math.cos(tilt), z * 0.47);
      const dir = new THREE.Vector3(x, Math.cos(tilt) + 0.16, z - 0.48).normalize();
      const length = 0.48 - 0.04 * row + (i % 2) * 0.042;
      const at = (k: number): Point => base.clone().addScaledVector(dir, k * length).toArray();
      p.rod("bone", at(0), at(0.55), 0.078, 0.05, 0xfff9e6, 5);
      p.rod("iron", at(0.55), at(0.67), 0.05, 0.046, dark, 5);
      p.rod("venom", at(0.67), at(1), 0.046, 0, 0xffffff, 5);
    }
  }
  const back = p.attach(body, "quills", [0, 0.43, 0]);
  const mask = new Part(paint);
  mask.oval("fur", [0, 0, 0], [0.28, 0.235, 0.28]);
  mask.oval("cream", [0, -0.024, 0.114], [0.24, 0.19, 0.21]);
  mask.oval("iron", [0, -0.012, 0.313], [0.073, 0.058, 0.048], dark);
  for (const s of SIDES) {
    mask.oval("fur", [s * 0.214, 0.13, -0.021], [0.079, 0.103, 0.055]);
    mask.oval("iron", [s * 0.125, 0.084, 0.246], [0.041, 0.058, 0.044], 0x49333e);
    mask.oval("paper", [s * 0.127, 0.111, 0.281], [0.014, 0.015, 0.013], 0xffffff, 5);
  }
  const legs = PAWS.map(([x, , z], i) => {
    const foot = new Part(paint);
    foot.oval("fur", [0, -0.092, 0.025], [0.095, 0.12, 0.127], 0xa89b9b);
    return foot.attach(body, "paw-" + i, [0.217 * x, 0.2, 0.26 * z]);
  });
  return { back, head: mask.attach(body, "snout", [0, 0.392, 0.424]), legs };
}
