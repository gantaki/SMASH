// The impact event throws debris. The simulation obstacle owns the ridge, including its final half-second.
import type { Obstacle } from "@smash/sim";
import * as THREE from "three";
import { JADE, jadeSurface } from "./jade.ts";
import { share, rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { crackLine, dustLine, jadePalette, fling, furrowMesh, mats, motes, type FlingItem } from "./earth.ts";

const FADE = 0.5;
const CHIP = new THREE.DodecahedronGeometry(1);
const STONE = new THREE.MeshStandardMaterial({ color: 0x775744, flatShading: true });
const SHALE = ["#463837", "#5c4539", "#3b342e", "#755f48", "#7b6953"];
const CAP = ["#99795c", "#7b6557", "#b39871", "#816d52", "#baa37e"];

// Batch both banks, splinters and crystals into one mesh, local +Z along the strike.
function ridge(len: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const tint = new THREE.Color();
  function vertex(p: THREE.Vector3, color: THREE.ColorRepresentation) {
    positions.push(p.x, p.y, p.z);
    tint.set(color);
    colors.push(tint.r, tint.g, tint.b);
  }
  function rock(x: number, z: number, w: number, d: number, h: number, jade = false) {
    const side = Math.sign(x);
    const turn = rand(-0.45, 0.45);
    const ring = Array.from({ length: 5 }, (_, i) => {
      const a = turn + i * 2 * Math.PI / 5;
      return new THREE.Vector3(Math.cos(a) * w * rand(0.41, 0.65), 0, Math.sin(a) * d * rand(0.42, 0.64));
    });
    const at = (p: THREE.Vector3, k: number, y: number) =>
      new THREE.Vector3(x + p.x * k + side * y * (jade ? 0.42 : 0.14), y, z + p.z * k + y * 0.13);
    const bottom = ring.map(p => at(p, 1, 0));
    const waist = ring.map(p => at(p, 0.9, h * (jade ? 0.42 : 0.78)));
    const rim = ring.map(p => at(p, 0.7, h * rand(0.82, 1.12)));
    const top = at(new THREE.Vector3(-0.04 * w, 0, 0.06 * d), 1, h * (jade ? 1.5 : 1.03));
    const shade = rand(0.68, 1.14);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const lit = (ring[i]!.x + ring[j]!.x) * side < 0;
      const low = jade ? "#133328" : "#22191c";
      const mid = jade ? JADE[i]! : lit ? "#769343" : SHALE[i]!;
      vertex(bottom[i]!, low); vertex(waist[i]!, mid); vertex(waist[j]!, mid);
      vertex(bottom[i]!, low); vertex(bottom[j]!, low); vertex(waist[j]!, mid);
      if (jade) {
        vertex(waist[i]!, mid); vertex(waist[j]!, mid); vertex(top, i % 2 ? "#e6ffb5" : "#91ffa9");
      } else {
        const cap = new THREE.Color(CAP[i]).multiplyScalar(shade);
        const edge = lit ? "#bce981" : cap.clone().multiplyScalar(1.25);
        vertex(waist[i]!, mid); vertex(waist[j]!, mid); vertex(rim[j]!, edge);
        vertex(waist[i]!, mid); vertex(rim[i]!, edge); vertex(rim[j]!, edge);
        vertex(rim[i]!, cap); vertex(rim[j]!, cap); vertex(top, cap);
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let z = 0.16; z < len - 0.1;) {
      const d = rand(0.32, 0.94);
      rock(side * rand(0.44, 0.58), z + d * 0.26, rand(0.35, 0.68), d * 1.1, rand(0.19, 0.43));
      if (Math.random() < 0.63) rock(side * rand(0.27, 0.43), z, 0.42, 0.47, rand(0.35, 0.93), true);
      z += d * 0.79;
    }
    for (let i = 0; i < len * 3; i++) {
      const s = rand(0.044, 0.23);
      rock(side * rand(0.55, 1.05), rand(0, len), s, s * 1.35, s * 0.7);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

// Bounded set of banks, also used by the warm-up. Clip to the simulation
// length by scaling along the strike, including when it hits the arena rim.
export const BANKS = [1, 3, 6, 11].map(length => ({ length, geometry: share(ridge(length)) }));

export class FaultLine {
  private readonly ridges = new Map<number, { group: THREE.Group; update: (left: number, dt: number) => void; dispose: () => void }>();

  constructor(private readonly kit: Kit) {}

  hold(o: Pick<Obstacle, "id" | "x" | "z" | "rot" | "halfWidth" | "temp">, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    const existing = this.ridges.get(o.id);
    if (existing) return existing.update(o.temp, dt);
    const len = o.halfWidth * 2;
    const x0 = o.x - Math.cos(o.rot) * o.halfWidth;
    const z0 = o.z - Math.sin(o.rot) * o.halfWidth;
    const group = new THREE.Group();
    group.position.set(x0, 0, z0);
    group.rotation.y = Math.PI / 2 - o.rot;
    const pal = jadePalette(col, hex);
    const bed = furrowMesh(pal, len, 0.53);
    const seam = crackLine(pal, len, 2.2);
    const shape = BANKS.reduce((a, b) => Math.abs(a.length - len) < Math.abs(b.length - len) ? a : b);
    const bank = new THREE.Mesh(shape.geometry, jadeSurface());
    bank.scale.z = len / shape.length;
    bank.castShadow = true;
    group.add(bed, seam, bank);
    this.kit.group.add(group);
    const layers = [bed, seam];
    let age = 0;
    const update = (left: number, step: number) => {
      age += step;
      const open = Math.min(1, age / 0.05);
      const fade = THREE.MathUtils.smoothstep(left, 0, FADE);
      const settle = THREE.MathUtils.smoothstep(age, 0.16, 0.4);
      bank.scale.y = Math.max(0.001, open * (1.42 - 0.42 * settle) * fade);
      bank.position.y = -0.15 * (1 - fade);
      for (const layer of layers) {
        const u = layer.material.uniforms;
        u.uK!.value = open;
        u.uA!.value = fade;
        u.uTime!.value = this.kit.time;
      }
      seam.material.uniforms.uCool!.value = 0.55 * settle;
    };
    this.ridges.set(o.id, { group, update, dispose: () => {
      group.removeFromParent();
      for (const m of mats(group)) m.dispose();
    } });
    update(o.temp, dt);
  }

  retain(ids: Set<number>): void {
    for (const [id, ridge] of this.ridges) {
      if (ids.has(id)) continue;
      ridge.dispose();
      this.ridges.delete(id);
    }
  }

  clear(): void {
    this.retain(new Set());
  }

  play(x0: number, z0: number, x1: number, z1: number, col: [RGB, RGB]): void {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const debris: FlingItem[] = [];
    for (let i = 0; i < len * 4; i++) {
      const f = Math.random(), speed = rand(-5, 5);
      const x = x0 + dx * f, z = z0 + dz * f;
      debris.push({
        p: new THREE.Vector3(x, 0.2, z),
        v: new THREE.Vector3(-dz / len * speed, rand(3, 9), dx / len * speed),
        s: rand(0.035, 0.119), life: rand(0.5, 0.95),
      });
      motes(this.kit, x, 0.2, z, 2, col, { spd: 4, up: 1, life: 0.55, jit: 0.4 });
    }
    fling(this.kit, debris, CHIP, STONE);
    dustLine(this.kit, x0, z0, x1, z1, 12, { speed: 1.8, opacity: 0.32, size: [0.6, 1.3] });
  }
}
