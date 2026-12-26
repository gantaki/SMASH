// Undoes `pnpm models:pack` far enough for a model to be worked on again, when its unpacked build was never kept
// (Rosmar's and Hystrix's): tools/characters/reweight.py reads the result, and it is packed again as any build.
//   node tools/characters/unpack.ts <packed.glb> <out.glb>
// The meshopt streams are decoded; positions and weights become floats, in metres, the feet at y 0, the hips at x and
// z 0 (a skinned vertex is free to be given in any space, the bones' inverse matrices are changed to match). Clips,
// normals, texture coordinates and the picture stay as packed: nothing is encoded twice but the positions (under 0.2 mm).

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error("unpack.ts <packed.glb> <out.glb>");
const { MeshoptDecoder } = await import(
  pathToFileURL(join(import.meta.dirname, "../../apps/client/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js")).href
);
await MeshoptDecoder.ready;

const raw = readFileSync(src);
const jsonLength = raw.readUInt32LE(12);
const g = JSON.parse(raw.subarray(20, 20 + jsonLength).toString("utf8"));
const bin = raw.subarray(28 + jsonLength);
const views: Uint8Array[] = g.bufferViews.map((v: any) => {
  const e = v.extensions?.EXT_meshopt_compression;
  if (!e) return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  const to = new Uint8Array(e.count * e.byteStride);
  MeshoptDecoder.decodeGltfBuffer(to, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter);
  delete v.extensions;
  v.byteLength = to.length;
  return to;
});

const SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** An accessor's numbers, normalized ones as fractions. */
function read(i: number): Float64Array {
  const a = g.accessors[i];
  const v = g.bufferViews[a.bufferView];
  const bytes = views[a.bufferView]!;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = WIDTH[a.type]!;
  const size = SIZE[a.componentType]!;
  const stride = v.byteStride ?? w * size;
  const to = new Float64Array(a.count * w);
  for (let n = 0; n < a.count; n++)
    for (let k = 0; k < w; k++) {
      const at = (a.byteOffset ?? 0) + n * stride + k * size;
      const t = a.componentType;
      const x = t === 5126 ? data.getFloat32(at, true) : t === 5125 ? data.getUint32(at, true) : t === 5123 ? data.getUint16(at, true) : t === 5122 ? data.getInt16(at, true) : t === 5121 ? data.getUint8(at) : data.getInt8(at);
      to[n * w + k] = a.normalized ? x / (t === 5123 ? 65535 : t === 5122 ? 32767 : t === 5121 ? 255 : 127) : x;
    }
  return to;
}
/** Gives an accessor a view of its own, tightly laid. */
function write(i: number, values: ArrayLike<number>, type: 5121 | 5123 | 5125 | 5126): void {
  const a = g.accessors[i];
  const typed = type === 5126 ? Float32Array.from(values) : type === 5125 ? Uint32Array.from(values) : type === 5123 ? Uint16Array.from(values) : Uint8Array.from(values);
  g.bufferViews.push({ buffer: 0, byteLength: typed.byteLength });
  views.push(new Uint8Array(typed.buffer));
  Object.assign(a, { bufferView: views.length - 1, componentType: type });
  delete a.byteOffset;
  delete a.normalized;
  delete a.min;
  delete a.max;
}

// The packed positions are whole numbers of a grid laid over the model, and each inverse bind matrix brings its bone
// back from that grid. Its step in metres is read off the limbs: a bone's offset from its parent is still in the nodes.
const skin = g.skins[0];
const parent = new Map<number, number>();
g.nodes.forEach((n: any, i: number) => n.children?.forEach((c: number) => parent.set(c, i)));
const inverse = read(skin.inverseBindMatrices);
/** Where a joint stands on the grid: the point its inverse bind matrix takes to the origin. */
function onGrid(k: number): [number, number, number] {
  const m = inverse.subarray(k * 16, k * 16 + 16);
  const s2 = m[0]! ** 2 + m[1]! ** 2 + m[2]! ** 2;
  return [0, 4, 8].map((c) => -(m[c]! * m[12]! + m[c + 1]! * m[13]! + m[c + 2]! * m[14]!) / s2) as [number, number, number];
}
const name = (k: number) => g.nodes[skin.joints[k]].name as string;
const at = new Map<string, [number, number, number]>(skin.joints.map((_: number, k: number) => [name(k), onGrid(k)]));
let above = 1;
for (let i: number | undefined = parent.get(skin.joints.find((j: number) => g.nodes[j].name === "Hips")); i !== undefined; i = parent.get(i)) above *= g.nodes[i].scale?.[0] ?? 1;
const steps: number[] = [];
for (const j of skin.joints as number[]) {
  const n = g.nodes[j];
  const p = parent.get(j);
  if (p === undefined || !/^(Left|Right)(Leg|Foot|ForeArm|Hand)$/.test(n.name)) continue;
  const [a, b] = [at.get(n.name)!, at.get(g.nodes[p].name)!];
  steps.push((above * Math.hypot(...(n.translation as number[]))) / Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
}
steps.sort((a, b) => a - b);
const step = steps[steps.length >> 1]!;

const prims = g.meshes.flatMap((m: any) => m.primitives) as any[];
let floor = Infinity;
const done = new Map<number, Float64Array>();
for (const p of prims) done.set(p.attributes.POSITION, read(p.attributes.POSITION));
for (const pos of done.values()) for (let i = 1; i < pos.length; i += 3) floor = Math.min(floor, pos[i]!);
const zero = [at.get("Hips")![0], floor, at.get("Hips")![2]];
for (const [i, pos] of done) write(i, pos.map((x, n) => (x - zero[n % 3]!) * step), 5126);
const seen = new Set<number>();
for (const p of prims) {
  for (const [key, type] of [["WEIGHTS_0", 5126], ["JOINTS_0", 5121]] as const) {
    const i = p.attributes[key];
    if (!seen.has(i)) write(i, read(i), type);
    seen.add(i);
  }
  if (!seen.has(p.indices)) write(p.indices, read(p.indices), 5125);
  seen.add(p.indices);
}
// inverse ∘ (metres → grid): the columns shrink by the step, the origin moves.
const moved = inverse.slice();
for (let k = 0; k < skin.joints.length; k++) {
  const m = inverse.subarray(k * 16, k * 16 + 16);
  for (let c = 0; c < 12; c++) moved[k * 16 + c] = m[c]! / step;
  for (let r = 0; r < 3; r++) moved[k * 16 + 12 + r] = m[12 + r]! + m[r]! * zero[0]! + m[4 + r]! * zero[1]! + m[8 + r]! * zero[2]!;
}
write(skin.inverseBindMatrices, moved, 5126);

for (const key of ["extensionsUsed", "extensionsRequired"]) if (g[key]) g[key] = g[key].filter((e: string) => e !== "EXT_meshopt_compression");
// Views nothing reads any more are left out.
const used = new Set<number>([...g.accessors.map((a: any) => a.bufferView), ...(g.images ?? []).map((m: any) => m.bufferView)]);
const kept = g.bufferViews.map((_: unknown, i: number) => i).filter((i: number) => used.has(i));
const to = new Map<number, number>(kept.map((i: number, n: number) => [i, n]));
for (const a of g.accessors) a.bufferView = to.get(a.bufferView);
for (const m of g.images ?? []) m.bufferView = to.get(m.bufferView);
const parts: Buffer[] = [];
let length = 0;
const push = (b: Uint8Array) => {
  parts.push(Buffer.from(b), Buffer.alloc(-b.length & 3));
  length += b.length + (-b.length & 3);
};
g.bufferViews = kept.map((i: number) => {
  const v = { ...g.bufferViews[i], buffer: 0, byteOffset: length, byteLength: views[i]!.length };
  push(views[i]!);
  return v;
});
g.buffers = [{ byteLength: length }];
const head = Buffer.from(JSON.stringify(g));
const json = Buffer.concat([head, Buffer.alloc(-head.length & 3, " ")]);
const u32 = (...n: number[]) => Buffer.from(Uint32Array.from(n).buffer);
writeFileSync(out, Buffer.concat([u32(0x46546c67, 2, 28 + json.length + length, json.length, 0x4e4f534a), json, u32(length, 0x004e4942), ...parts]));
console.log(`${out}: grid step ${(step * 1000).toFixed(3)} mm`);
