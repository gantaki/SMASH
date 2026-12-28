// The shapes a telegraph is drawn with: a lane's head, a circle's rims and teeth, a charge's chevrons. Each is laid
// flat on the floor (y = 0) and made once for a size, then shared (`share`): a size met again draws the same buffers.
import * as THREE from "three";
import { share } from "./gfx.ts";

/**
 * The look of a telegraph's lines, in metres (telegraph.ts says how loud it is). An edge is a bright line with a wide
 * faint glow under it; a circle has a second, finer ring inside its edge and small teeth on the edge pointing in; a
 * lane ends in a head whose sides step out past the lane and meet in a point.
 */
export const OUTLINE = {
  /** The bright line of an edge. */
  core: 0.07,
  /** The faint glow under it, centred on it. */
  glow: 0.26,
  /** A circle's finer inner ring: this far in from the edge, this wide. */
  innerAt: 0.3,
  inner: 0.045,
  /** The teeth on a circle's edge: about one every `toothEvery` metres of it, this wide at the base and this deep. */
  toothEvery: 1.3,
  toothBase: 0.42,
  toothDepth: 0.3,
  /** A circle under this radius has its edge alone (a body-sized spot). */
  plainBelow: 1,
  /** A lane's head: `headWide` metres wider than its lane (at least `headMin` metres), as long as `headLong` of its width. */
  headWide: 0.7,
  headMin: 1.1,
  headLong: 0.85,
  /** How far back its barbs reach, as a share of its length. */
  barb: 0.18,
  /** The chevrons inside a charge's path: one every `chevronEvery` metres, as wide as `chevronWide` of the lane. */
  chevronEvery: 1.25,
  chevronWide: 0.62,
  chevronDeep: 0.32,
} as const;

type P = readonly [number, number];

/** A ribbon `width` wide along the points (x, z), joined with mitres (a sharp turn's mitre is cut at twice the width). */
export function stroke(points: readonly P[], width: number): THREE.BufferGeometry {
  const half = width / 2;
  const pos: number[] = [];
  const idx: number[] = [];
  const n = points.length;
  const dir = (a: P, b: P): P => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const din = i > 0 ? dir(points[i - 1]!, p) : dir(p, points[i + 1]!);
    const dout = i < n - 1 ? dir(p, points[i + 1]!) : din;
    // The left normal of each segment, and the mitre between them.
    let mx = -(din[1] + dout[1]);
    let mz = din[0] + dout[0];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) {
      mx = -din[1];
      mz = din[0];
    } else {
      mx /= ml;
      mz /= ml;
    }
    const cos = mx * -din[1] + mz * din[0];
    const len = Math.min(half / Math.max(cos, 1e-3), width * 2);
    pos.push(p[0] + mx * len, 0, p[1] + mz * len, p[0] - mx * len, 0, p[1] - mz * len);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return upright(g);
}

/**
 * Normals for a flat shape, straight up. Nothing lights a telegraph, but whether a geometry has normals is part of its
 * program's key: a shape without them compiled a program of its own on the first wind-up of every match
 * (docs/PERFORMANCE.md §1).
 */
function upright(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = new Float32Array(g.attributes.position!.count * 3);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  return g.setAttribute("normal", new THREE.BufferAttribute(n, 3));
}

/** A filled polygon on the floor from its points (x, z), in order round it. */
export function polygon(points: readonly P[]): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

const cache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = share(make())));
  return g;
};
const cm = (v: number): number => Math.round(v * 100);

/** The size of a lane's head for a lane `width` wide. */
export function headSize(width: number): { wide: number; long: number } {
  const wide = Math.max(width + OUTLINE.headWide, OUTLINE.headMin);
  return { wide, long: wide * OUTLINE.headLong };
}

/** The outline of a head's sides: from the lane's edge out to a barb, to the point at (0, long), and back. */
function headPoints(width: number): P[] {
  const { wide, long } = headSize(width);
  const barb = -long * OUTLINE.barb;
  return [[-width / 2, 0], [-wide / 2, barb], [0, long], [wide / 2, barb], [width / 2, 0]];
}

/** A lane's head, its base (where the lane's edges stop) at z = 0 and its point at z = `headSize(width).long`. */
export function headLine(width: number, line: number): THREE.BufferGeometry {
  return cached(`head:${cm(width)}:${cm(line)}`, () => stroke(headPoints(width), line));
}

/** The inside of a head (the same outline, closed across the lane's end). */
export function headFill(width: number): THREE.BufferGeometry {
  return cached(`headFill:${cm(width)}`, () => polygon(headPoints(width)));
}

/** A ring from `inner` to `outer` metres. */
export function ringBand(inner: number, outer: number): THREE.BufferGeometry {
  const segments = Math.max(48, Math.min(160, Math.round(outer * 26)));
  return cached(`ring:${cm(inner)}:${cm(outer)}`, () => new THREE.RingGeometry(Math.max(0, inner), outer, segments).rotateX(-Math.PI / 2));
}

/** A support area seen by the opposing team. Leave gaps even when the palette cannot be distinguished. */
export function supportBand(radius: number): THREE.BufferGeometry {
  return cached(`support:${cm(radius)}`, () => {
    const ring = new THREE.RingGeometry(radius - OUTLINE.core, radius, 96);
    const indices = ring.index!.array;
    const dashes: number[] = [];
    for (let i = 0; i < indices.length; i++) if (i % 48 < 30) dashes.push(indices[i]!);
    return ring.setIndex(dashes).rotateX(-Math.PI / 2);
  });
}

/** How many teeth a circle of `radius` has (none under `OUTLINE.plainBelow`). */
export function toothCount(radius: number): number {
  if (radius < OUTLINE.plainBelow) return 0;
  return Math.max(8, Math.min(36, Math.round((2 * Math.PI * radius) / OUTLINE.toothEvery)));
}

/** The teeth of a circle of `radius`: small triangles standing on its edge, pointing in. */
export function teeth(radius: number): THREE.BufferGeometry {
  return cached(`teeth:${cm(radius)}`, () => {
    const count = toothCount(radius);
    const base = radius - OUTLINE.core / 2;
    const tip = base - OUTLINE.toothDepth;
    const halfAngle = OUTLINE.toothBase / 2 / base;
    const pos: number[] = [];
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      for (const [r, da] of [[base, -halfAngle], [tip, 0], [base, halfAngle]] as const) pos.push(Math.sin(a + da) * r, 0, Math.cos(a + da) * r);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return upright(g);
  });
}

/** A chevron inside a lane `width` wide, pointing +z, its point at z = 0. */
export function chevron(width: number, line: number): THREE.BufferGeometry {
  const w = width * OUTLINE.chevronWide;
  const deep = Math.min(w * 0.6, OUTLINE.chevronDeep + width * 0.1);
  return cached(`chevron:${cm(width)}:${cm(line)}`, () => stroke([[-w / 2, -deep], [0, 0], [w / 2, -deep]], line));
}

/** An arc of a ring from `inner` to `outer` metres, `half` radians to each side of +z (as gfx.ts `sector`). */
export function arcBand(inner: number, outer: number, half: number): THREE.BufferGeometry {
  const segments = Math.max(12, Math.min(96, Math.round(outer * half * 16)));
  return cached(`arc:${cm(inner)}:${cm(outer)}:${Math.round(half * 1000)}`, () =>
    new THREE.RingGeometry(Math.max(0, inner), outer, segments, 1, -Math.PI / 2 - half, half * 2).rotateX(-Math.PI / 2),
  );
}
