import * as THREE from "three";
import { share, rgb, type RGB } from "../gfx.ts";

export const JADE_LIGHT: [RGB, RGB] = [rgb("#adffcf"), rgb("#267456")];
export const JADE_GLOW = 0x56e59a;

export const JADE = ["#369d61", "#7be690", "#428d50", "#a6ee77", "#26694e"];

// Bake the individual facets together so a whole segment's teeth need one draw.
class Facets {
  private positions: number[] = [];
  private colors: number[] = [];
  private tint = new THREE.Color();

  point(p: THREE.Vector3, color: THREE.ColorRepresentation): void {
    this.positions.push(p.x, p.y, p.z);
    this.tint.set(color);
    this.colors.push(this.tint.r, this.tint.g, this.tint.b);
  }

  geometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    // Unlit vertex colours, no ink. No normal buffer needed.
    return geo;
  }
}

// Rooted in both faces of the ring, angled up so even the far teeth read from above.
function jadeTeeth(halfWidth: number, depth: number, height: number): THREE.BufferGeometry {
  const facets = new Facets();
  for (const side of [-1, 1]) {
    for (const lane of [-1, 0, 1]) {
      const x = lane * halfWidth * 0.66;
      const y = height * (lane ? 0.64 : 0.76);
      const reach = lane ? 0.58 : 0.73;
      const at = (i: number, t: number, r: number) => {
        const a = i * 2 * Math.PI / 5;
        return new THREE.Vector3(x + r * Math.cos(a), y + t * reach + r * Math.sin(a), side * (depth - 0.08 + t * reach - r * Math.sin(a) * 0.55));
      };
      const tip = at(0, 1, 0);
      for (let i = 0; i < 5; i++) {
        const a = at(i, 0, 0.19), b = at(i + 1, 0, 0.19);
        const c = at(i, 0.35, 0.22), d = at(i + 1, 0.35, 0.22);
        const mid = JADE[i]!;
        facets.point(a, "#133328"); facets.point(b, "#133328"); facets.point(c, mid);
        facets.point(b, "#133328"); facets.point(d, mid); facets.point(c, mid);
        facets.point(c, mid); facets.point(d, mid); facets.point(tip, i % 2 ? "#edffba" : "#92ffbf");
      }
    }
  }
  return facets.geometry();
}

// Each pentagonal face of the rolling stone carries one short jade tooth.
function spikedBoulder(): THREE.BufferGeometry {
  const seed = new THREE.DodecahedronGeometry(1, 0);
  const normals = seed.getAttribute("normal");
  const facets = new Facets();
  // Three triangles per pentagon. Use one normal for each face.
  for (let i = 0; i < normals.count; i += 9) {
    const axis = new THREE.Vector3().fromBufferAttribute(normals, i).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    const at = (j: number, y: number, r: number) =>
      new THREE.Vector3(Math.cos(j * Math.PI * 0.4) * r, y, Math.sin(j * Math.PI * 0.4) * r).applyQuaternion(turn);
    const tip = at(0, 0.79, 0);
    for (let j = 0; j < 5; j++) {
      const a = at(j, 0.53, 0.16), b = at(j + 1, 0.53, 0.16);
      const c = at(j, 0.62, 0.15), d = at(j + 1, 0.62, 0.15);
      const mid = JADE[j]!;
      facets.point(a, "#133328"); facets.point(b, "#133328"); facets.point(c, mid);
      facets.point(b, "#133328"); facets.point(d, mid); facets.point(c, mid);
      facets.point(c, mid); facets.point(d, mid); facets.point(tip, "#d7ffbb");
    }
  }
  seed.dispose();
  return facets.geometry();
}

// Short upright crystals for Maul's existing heave animation (unit height and radius).
function jadeFang(): THREE.BufferGeometry {
  const facets = new Facets();
  const top = new THREE.Vector3(0, 1.18, 0);
  for (let i = 0; i < 5; i++) {
    const at = (j: number, y: number) => new THREE.Vector3(Math.cos(j * Math.PI * 0.4), y, Math.sin(j * Math.PI * 0.4));
    const a = at(i, -0.5), b = at(i + 1, -0.5), c = at(i, 0.46), d = at(i + 1, 0.46);
    const mid = JADE[i]!;
    facets.point(a, "#133328"); facets.point(c, mid); facets.point(d, mid);
    facets.point(a, "#133328"); facets.point(d, mid); facets.point(b, "#133328");
    facets.point(c, mid); facets.point(top, "#daffac"); facets.point(d, mid);
  }
  return facets.geometry();
}

// Shared by the charged strike and the two rows along Landslide.
export const FANG = share(jadeFang());
export const JADE_MAT = new THREE.MeshBasicMaterial({ vertexColors: true });

// One flat inlay per block. The blocks have different heights, so keep the ends separate.
function wallInlay(width: number, heights: number[]): THREE.BufferGeometry {
  const facets = new Facets();
  heights.forEach((height, i) => {
    const x = (i - (heights.length - 1) / 2) * width;
    const point = (dx: number, z: number) => new THREE.Vector3(x + dx, height + 0.016, z);
    const end = width * 0.46;
    for (const side of [-1, 1]) {
      const a = point(side * end, -0.035), b = point(side * end, 0.035);
      const c = point(side * 0.12, -0.035), d = point(side * 0.12, 0.035);
      facets.point(a, 0x62e7a5); facets.point(b, 0x62e7a5); facets.point(c, 0xbaffcc);
      facets.point(b, 0x62e7a5); facets.point(d, 0xbaffcc); facets.point(c, 0xbaffcc);
      facets.point(point(0, -0.17), 0x79ffad); facets.point(point(0, 0.17), 0x79ffad);
      facets.point(point(side * 0.18, 0), 0xe9ffbd);
    }
  });
  return facets.geometry();
}

// One set per session. Scale the reference meshes for custom dimensions instead
// of creating a cache entry for every possible width in the tuning panel.
export const WALL_HEIGHT = 1.7;
export const WALL_HEIGHTS = [WALL_HEIGHT * 0.86, WALL_HEIGHT, WALL_HEIGHT * 0.86];
export const SEGMENT = { halfWidth: 1.86, depth: 0.4 };
export const BLOCK_WIDTH = 4 / 3;
export const TEETH = share(jadeTeeth(SEGMENT.halfWidth, SEGMENT.depth, WALL_HEIGHT));
export const INLAY = share(wallInlay(BLOCK_WIDTH, WALL_HEIGHTS));
export const BOULDER_SPIKES = share(spikedBoulder());
export const jadeSurface = () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
