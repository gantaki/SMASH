// A flat ribbon on the floor along a polyline: a strip of quads whose width and opacity can change point by point.
// The Carom table's trails (Trails.ts) and aim lines (AimLines.ts) are drawn with it.

import * as THREE from "three";

export interface RibbonPoint {
  x: number;
  z: number;
  /** Full width in meters at this point. */
  width: number;
  /** Opacity at this point, 0..1. */
  alpha: number;
}

export class Ribbon {
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly geo: THREE.BufferGeometry;
  private readonly color = new THREE.Color();

  constructor(
    private readonly max: number,
    color: THREE.ColorRepresentation,
    private readonly y = 0.06,
    additive = false,
  ) {
    this.pos = new Float32Array(max * 2 * 3);
    this.col = new Float32Array(max * 2 * 4);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i + 1 < max; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo.setIndex(index);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.setColor(color);
  }

  setColor(color: THREE.ColorRepresentation): void {
    this.color.set(color);
  }

  /** Lays the ribbon along `points` (at most `max` of them); fewer than two hide it. */
  set(points: readonly RibbonPoint[]): void {
    const n = Math.min(points.length, this.max);
    this.mesh.visible = n >= 2;
    if (n < 2) return;
    for (let i = 0; i < n; i++) {
      const p = points[i]!;
      // Across the line: the mean of the directions of the segments either side of the point.
      const a = points[Math.max(0, i - 1)]!;
      const b = points[Math.min(n - 1, i + 1)]!;
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const h = p.width / 2;
      const o = i * 6;
      this.pos[o] = p.x - dz * h;
      this.pos[o + 1] = this.y;
      this.pos[o + 2] = p.z + dx * h;
      this.pos[o + 3] = p.x + dz * h;
      this.pos[o + 4] = this.y;
      this.pos[o + 5] = p.z - dx * h;
      const c = i * 8;
      for (const k of [0, 4]) {
        this.col[c + k] = this.color.r;
        this.col[c + k + 1] = this.color.g;
        this.col[c + k + 2] = this.color.b;
        this.col[c + k + 3] = p.alpha;
      }
    }
    this.geo.setDrawRange(0, (n - 1) * 6);
    this.geo.attributes.position!.needsUpdate = true;
    this.geo.attributes.color!.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
