// Cairn's Colosseum: any ring of walls with a slam bonus inside. When it rises the earth splits outward from the
// middle, rock and dust burst up all along the ring; while it stands a ring of moss runes turns on the ground and
// motes drift up at the walls, flickering as the time runs out; a slam inside cracks the ground in the champion's
// colour; when it goes, dust rolls off the ring.

import * as THREE from "three";
import { G, TAU, rand, type RGB } from "../gfx.ts";
import { celMat, color, flatMat, inkMat, inked, rockGeometry, tex, type Kit } from "./kit.ts";

/** Seconds of flicker before the walls come down. */
const WARN = 0.8;
const DUST = 0xc4b49a;

interface Hold {
  runes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** 0 to 1 as the runes light up. */
  on: number;
  x: number;
  z: number;
  r: number;
  col: [RGB, RGB];
  hex: THREE.Color;
}

let runeTex: THREE.Texture | null = null;
/** A ring of carved runes between two circles, drawn white (tinted by the material). */
function runes(): THREE.Texture {
  if (runeTex) return runeTex;
  const s = 512;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  const m = s / 2;
  g.strokeStyle = "#fff";
  g.lineCap = "round";
  g.lineWidth = s * 0.012;
  for (const r of [0.47, 0.4]) {
    g.beginPath();
    g.arc(m, m, s * r, 0, TAU);
    g.stroke();
  }
  // Each rune: two or three strokes inside a cell of the band.
  const cells = 20;
  g.lineWidth = s * 0.017;
  for (let i = 0; i < cells; i++) {
    const a = (i / cells) * TAU;
    const at = (r: number, da: number) => [m + Math.cos(a + da) * s * r, m + Math.sin(a + da) * s * r] as const;
    const strokes = 2 + (i % 2);
    for (let k = 0; k < strokes; k++) {
      const [x0, y0] = at(rand(0.41, 0.46), rand(-0.09, 0.09));
      const [x1, y1] = at(rand(0.41, 0.46), rand(-0.09, 0.09));
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
  }
  runeTex = new THREE.CanvasTexture(c);
  runeTex.colorSpace = THREE.SRGBColorSpace;
  return runeTex;
}

export class Colosseum {
  private readonly holds = new Map<number, Hold>();
  private readonly chunkGeos = [0.3, 1.1, 2.4].map((ph) => rockGeometry(0, 0.28, ph));
  private readonly stone = celMat(0x8c8272);
  private readonly ink = inkMat();

  constructor(private readonly kit: Kit) {}

  private rubble(x: number, z: number, v: THREE.Vector3, size: number): void {
    const obj = inked(this.chunkGeos[Math.floor(Math.random() * this.chunkGeos.length)]!, this.stone, this.ink);
    this.kit.chunk(obj, x, 0.4, z, v, size, rand(0.8, 1.2));
  }

  /** The walls come up. */
  raise(x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const main = color(hex);
    kit.flash(x, 2, z, main, 150, 0.4);
    // The earth splits from the middle out to the ring.
    const crackMat = flatMat(main, { additive: true, map: tex().cracks });
    kit.decal(x, z, r * 1.15, crackMat, 1.2, 0.03, 0.3);
    kit.decal(x, z, r * 1.1, flatMat(0x2a2016, { opacity: 0.35 }), 1.2, 0.022, 0.4);
    kit.wave(x, z, r * 0.2, r, 0.3, main, 0.9);
    kit.wave(x, z, r, r * 1.5, 0.45, 0xffffff, 0.5, false);
    // Rock and dust burst up along the ring, both ways.
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.1, 0.1);
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const out = Math.random() < 0.5 ? 1 : -1;
      kit.puff(px, 0.5, pz, { v: new THREE.Vector3(Math.cos(a) * 3 * out, rand(1.5, 3), Math.sin(a) * 3 * out), life: rand(0.7, 1), s0: 0.9, s1: 2, tint: DUST, opacity: 0.8 });
      if (i % 2 === 0) this.rubble(px, pz, new THREE.Vector3(Math.cos(a) * rand(2, 4) * out, rand(6, 10), Math.sin(a) * rand(2, 4) * out), rand(0.15, 0.3));
    }
    kit.particles.emit(x, 0.5, z, { n: 50, spd: 2, up: 1.4, vy: 3, col: col[0], col2: col[1], life: 0.7, size: 0.4, grav: 5, jit: r });
  }

  /** Draws Colosseum `id` this frame; `left` is its time left in seconds. */
  hold(id: number, x: number, z: number, r: number, left: number, dt: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    let h = this.holds.get(id);
    if (!h) {
      const main = color(hex);
      const runesMesh = new THREE.Mesh(G.circle, flatMat(main, { additive: true, map: runes(), opacity: 0 }));
      runesMesh.position.set(x, 0.05, z);
      // Inside the walls (the texture's outer circle is at 0.94 of the mesh).
      runesMesh.scale.setScalar(r * 0.88);
      this.kit.group.add(runesMesh);
      this.holds.set(id, (h = { runes: runesMesh, on: 0, x, z, r, col, hex: main }));
    }
    const time = this.kit.time;
    const flicker = left < WARN ? (Math.sin(time * 30) > 0 ? 1 : 0.25) : 1;
    h.runes.rotation.y = time * 0.25;
    h.on = Math.min(1, h.on + dt * 3);
    h.runes.material.opacity = h.on * flicker * 0.9;
    // Motes drifting up at the walls.
    if (dt > 0 && Math.random() < dt * r * 3) {
      const a = rand(0, TAU);
      const rr = r * rand(0.85, 1);
      this.kit.particles.emit(x + Math.cos(a) * rr, 0.3, z + Math.sin(a) * rr, { spd: 0.2, vy: 1.6, col: h.col[0], col2: h.col[1], life: 0.9, size: 0.3 });
    }
  }

  /** A slam inside a Colosseum, which hits harder there: the ground cracks in the champion's colour. */
  slam(x: number, z: number): void {
    const h = [...this.holds.values()].find((o) => Math.hypot(x - o.x, z - o.z) <= o.r + 0.5);
    if (!h) return;
    const kit = this.kit;
    kit.decal(x, z, 1.6, flatMat(h.hex, { additive: true, map: tex().cracks }), 0.7, 0.04, 0.3);
    kit.wave(x, z, 0.4, 2.4, 0.3, h.hex, 1);
    kit.flash(x, 1.5, z, h.hex, 140, 0.3);
    for (let i = 0; i < 5; i++) {
      const a = rand(0, TAU);
      this.rubble(x, z, new THREE.Vector3(Math.cos(a) * rand(2, 4), rand(5, 8), Math.sin(a) * rand(2, 4)), rand(0.12, 0.22));
    }
    kit.particles.emit(x, 1, z, { n: 24, spd: 5, up: 0.6, col: h.col[0], col2: h.col[1], life: 0.45, size: 0.4, drag: 2 });
  }

  /** Colosseums not in `alive` came down: dust rolls off the ring. */
  retain(alive: Set<number>): void {
    for (const [id, h] of this.holds) {
      if (alive.has(id)) continue;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        this.kit.puff(h.x + Math.cos(a) * h.r, 0.6, h.z + Math.sin(a) * h.r, { v: new THREE.Vector3(Math.cos(a) * 1.5, rand(0.2, 0.8), Math.sin(a) * 1.5), life: rand(0.7, 1), s0: 0.8, s1: 1.8, tint: DUST, opacity: 0.7 });
      }
      this.drop(id, h);
    }
  }

  private drop(id: number, h: Hold): void {
    this.kit.group.remove(h.runes);
    h.runes.material.dispose();
    this.holds.delete(id);
  }

  clear(): void {
    for (const [id, h] of this.holds) this.drop(id, h);
  }
}
