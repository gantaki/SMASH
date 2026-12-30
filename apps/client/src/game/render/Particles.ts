// One GPU point cloud for every particle in the game. Purely cosmetic, so Math.random is fine here.

import * as THREE from "three";
import { TAU, freeMaterial, type RGB } from "./gfx.ts";

export interface EmitOptions {
  n?: number;
  /** Gameplay cues (a clean hit, parry or cleanse) stay legible through an overlapping burst. */
  signal?: boolean;
  /** Speed of the random horizontal spread. */
  spd?: number;
  /** Random position jitter. */
  jit?: number;
  /** Constant upward velocity. */
  vy?: number;
  /** Random upward velocity, as a factor of spd. */
  up?: number;
  life?: number;
  /** Initial size with ±30% jitter, or an explicit [min, max] range. */
  size?: number | readonly [number, number];
  /** Size at the end of life (default 0). */
  size1?: number;
  grav?: number;
  drag?: number;
  /** Total turn around the emission point in radians, from +X towards +Z. */
  swirl?: number;
  /** A colour picker runs once for each particle, only at emission. */
  col: RGB | (() => RGB);
  col2?: RGB;
  /** Directional emission: unit vector and how much of the random spread to keep. */
  dx?: number;
  dz?: number;
  cone?: number;
}

interface Particle {
  signal: boolean;
  life: number;
  max: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  s0: number;
  s1: number;
  g: number;
  dr: number;
  swirl: { x: number; z: number; angle: number } | undefined;
  c: RGB;
  c2: RGB;
}

const MAX = 3600;

export class Particles {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 3);
  private readonly size = new Float32Array(MAX);
  private readonly alpha = new Float32Array(MAX);
  private readonly list: Particle[] = [];
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  // Live particles occupy [0, active). Swap the last one into any hole left by a death.
  private active = 0;
  private overwrite = 0;
  private readonly cluster = { x: 0, z: 0, remaining: 0, pressure: 0, local: false };

  /** Bias the response toward the fight the viewer is in. Never dim a lone hit. */
  contact(x: number, z: number, local: boolean): void {
    const c = this.cluster;
    const near = c.remaining > 0 && (x - c.x) ** 2 + (z - c.z) ** 2 < 64;
    if (!near && c.remaining > 0 && c.local && !local) return;
    c.pressure = near ? Math.min(0.74, c.pressure * Math.min(1, c.remaining * 6) + 0.36) : 0;
    if (!near || local || !c.local) {
      c.x = x;
      c.z = z;
    }
    c.local = local || (near && c.local);
    c.remaining = 0.32;
  }
  private readonly buffers: THREE.BufferAttribute[];

  constructor() {
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute("pcolor", new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute("size", new THREE.BufferAttribute(this.size, 1));
    this.geo.setAttribute("alpha", new THREE.BufferAttribute(this.alpha, 1));
    this.geo.setDrawRange(0, 0);
    this.buffers = Object.values(this.geo.attributes) as THREE.BufferAttribute[];
    for (const attribute of this.buffers) attribute.setUsage(THREE.DynamicDrawUsage);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 800 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 pcolor; uniform float scale;
        varying float vA; varying vec3 vC;
        void main(){ vA = alpha; vC = pcolor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC;
        void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = clamp(1.0 - r, 0.0, 1.0); a *= a;
          if (a * vA < 0.003) discard; gl_FragColor = vec4(vC, a * vA);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    const blank: RGB = [0, 0, 0];
    for (let i = 0; i < MAX; i++) {
      this.list.push({ signal: false, life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0, s1: 0, g: 0, dr: 0, swirl: undefined, c: blank, c2: blank });
    }
  }

  /** Leave room for hits, warnings and abilities when many effects overlap. */
  get crowded(): boolean {
    return this.active >= MAX * 0.65;
  }

  /** Keeps particle size constant in world units: call on resize. */
  setViewport(heightPx: number, fovDeg: number): void {
    this.mat.uniforms.scale!.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  emit(x: number, y: number, z: number, o: EmitOptions): void {
    const n = o.n ?? 1;
    const size = o.size ?? 0.4;
    const min = typeof size === "number" ? size * 0.7 : size[0];
    const span = typeof size === "number" ? size * 0.6 : size[1] - min;
    const swirl = o.swirl ? { x, z, angle: o.swirl } : undefined;
    for (let i = 0; i < n; i++) {
      // At capacity keep new hits visible and spread replacements around the pool.
      const index = this.active < MAX ? this.active++ : this.overwrite++ % MAX;
      const p = this.list[index]!;
      const a = Math.random() * TAU;
      const s = (o.spd ?? 0) * (0.35 + Math.random() * 0.65);
      const j = o.jit ?? 0;
      let vx = Math.cos(a) * s;
      let vz = Math.sin(a) * s;
      if (o.dx !== undefined && o.dz !== undefined) {
        const k = o.cone ?? 0.3;
        vx = vx * k + o.dx * s;
        vz = vz * k + o.dz * s;
      }
      p.x = x + (Math.random() - 0.5) * j;
      p.y = y + (Math.random() - 0.5) * j * 0.5;
      p.z = z + (Math.random() - 0.5) * j;
      p.vx = vx;
      p.vz = vz;
      p.vy = (o.vy ?? 0) + (o.up ?? 0) * s * Math.random();
      p.max = p.life = (o.life ?? 0.5) * (0.6 + Math.random() * 0.7);
      p.s0 = min + Math.random() * span;
      p.s1 = o.size1 ?? 0;
      p.signal = !!o.signal;
      p.g = o.grav ?? 0;
      p.dr = o.drag ?? 0;
      p.swirl = swirl;
      p.c = typeof o.col === "function" ? o.col() : o.col;
      p.c2 = o.col2 ?? p.c;
    }
  }

  update(dt: number): void {
    const { pos, col, size, alpha } = this;
    const c = this.cluster;
    c.remaining = Math.max(0, c.remaining - dt);
    const pressure = c.pressure * Math.min(1, c.remaining * 6);
    for (let i = 0; i < this.active; i++) {
      const p = this.list[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.list[i] = this.list[--this.active]!;
        this.list[this.active] = p;
        i--;
        continue;
      }
      const k = Math.max(0, p.life / p.max);
      const t = 1 - k;
      const dr = Math.max(0, 1 - p.dr * dt);
      p.vx *= dr;
      p.vy *= dr;
      p.vz *= dr;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.03) {
        p.y = 0.03;
        p.vy *= -0.3;
      }
      // Rotate only the drawn position. The radius and fall follow the original trajectory.
      let x = p.x, z = p.z;
      if (p.swirl) {
        const angle = p.swirl.angle * (1 - k * k);
        const c = Math.cos(angle), s = Math.sin(angle);
        const dx = x - p.swirl.x, dz = z - p.swirl.z;
        x = p.swirl.x + dx * c - dz * s;
        z = p.swirl.z + dx * s + dz * c;
      }
      pos[i * 3] = x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = z;
      col[i * 3] = p.c[0] + (p.c2[0] - p.c[0]) * t;
      col[i * 3 + 1] = p.c[1] + (p.c2[1] - p.c[1]) * t;
      col[i * 3 + 2] = p.c[2] + (p.c2[2] - p.c[2]) * t;
      size[i] = p.s1 + (p.s0 - p.s1) * k;
      let opacity = Math.min(1, k * 1.8);
      if (pressure && !p.signal) {
        const d2 = (x - c.x) ** 2 + (z - c.z) ** 2;
        // Hold back additive debris at the centre. Leave distant fights untouched.
        opacity *= 1 - pressure * Math.max(0, 1 - d2 / 81);
      }
      alpha[i] = opacity;
    }
    this.geo.setDrawRange(0, this.active);
    if (this.active === 0) return;
    for (const attribute of this.buffers) {
      // Only the latest frame matters when a view is updated without being drawn.
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.active * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  clear(): void {
    this.active = this.overwrite = this.cluster.remaining = this.cluster.pressure = 0;
    this.geo.setDrawRange(0, 0);
  }

  dispose(): void {
    this.geo.dispose();
    freeMaterial(this.mat);
  }
}
