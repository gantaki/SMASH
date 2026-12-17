import * as THREE from "three";
import { rgb, type RGB } from "../gfx.ts";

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
    geo.computeVertexNormals();
    return geo;
  }
}

// Rooted in both faces of the ring, angled up so even the far teeth read from above.
export function jadeTeeth(halfWidth: number, depth: number, height: number): THREE.BufferGeometry {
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

// Inset each face of the rolling shell, exposing the jade core along the seams.
export function geodeShell(): THREE.BufferGeometry {
  const seed = new THREE.IcosahedronGeometry(1, 0);
  const pos = seed.getAttribute("position");
  const facets = new Facets();
  for (let i = 0; i < pos.count; i += 3) {
    const corners = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(pos, i + j));
    const center = new THREE.Vector3().add(corners[0]!).add(corners[1]!).add(corners[2]!).normalize();
    const ring = (t: number, r: number) => corners.map(p => p.clone().lerp(center, t).normalize().multiplyScalar(r));
    const rim = ring(0.09, 0.715), cap = ring(0.33, 0.735);
    const crown = center.multiplyScalar(0.75);
    const stone = [0x927758, 0x655444, 0x766550, 0xa98b62, 0x655b4f][i % 5]!;
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3;
      facets.point(rim[j]!, 0x172e23); facets.point(rim[k]!, 0x172e23); facets.point(cap[j]!, stone);
      facets.point(cap[j]!, stone); facets.point(rim[k]!, 0x172e23); facets.point(cap[k]!, stone);
      facets.point(cap[j]!, stone); facets.point(cap[k]!, stone); facets.point(crown, 0xbfa37b);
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
export const FANG = jadeFang();
export const JADE_MAT = new THREE.MeshBasicMaterial({ vertexColors: true });

// One flat inlay per block. The blocks have different heights, so keep the ends separate.
export function wallInlay(width: number, heights: number[]): THREE.BufferGeometry {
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
