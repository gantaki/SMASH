// Rebuild a GLB with its meshopt buffer views decoded for Blender's importer.
// node tools/characters/unpack.mjs <packed.glb> <unpacked.glb>
// Quantization and original transforms are preserved; the file's geometry and animations are unchanged.
import fs from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [src, dst] = process.argv.slice(2);
if (!src || !dst || src === dst) throw new Error("Usage: unpack.mjs <packed.glb> <new unpacked.glb>");
const require = createRequire(join(import.meta.dirname, "../../apps/client/package.json"));
const { MeshoptDecoder } = await import(pathToFileURL(require.resolve("three/addons/libs/meshopt_decoder.module.js")).href);
const file = fs.readFileSync(src);
if (file.readUInt32LE(0) !== 0x46546c67 || file.readUInt32LE(4) !== 2) throw new Error("Expected GLB v2");
const jl = file.readUInt32LE(12);
const g = JSON.parse(file.subarray(20, 20 + jl));
const bin = file.subarray(28 + jl);
if (!g.extensionsUsed?.includes("EXT_meshopt_compression")) throw new Error("Expected meshopt compression");
if (g.buffers[0].uri || g.buffers.slice(1).some(b => !b.extensions?.EXT_meshopt_compression?.fallback))
  throw new Error("Expected one embedded data buffer and only meshopt fallback buffers");
const chunks = [bin];
let offset = bin.length;
await MeshoptDecoder.ready;
for (const v of g.bufferViews) {
  const e = v.extensions?.EXT_meshopt_compression;
  if (!e) {
    if (v.buffer !== 0) throw new Error("Unexpected buffer view");
    continue;
  }
  if (e.buffer !== 0 || e.count * e.byteStride !== v.byteLength) throw new Error("Invalid compressed view");
  const data = new Uint8Array(e.count * e.byteStride);
  MeshoptDecoder.decodeGltfBuffer(data, e.count, e.byteStride, bin.subarray(e.byteOffset, e.byteOffset + e.byteLength), e.mode, e.filter || "NONE");
  const pad = (4 - offset % 4) % 4;
  chunks.push(Buffer.alloc(pad));
  offset += pad;
  v.buffer = 0;
  v.byteOffset = offset;
  chunks.push(Buffer.from(data));
  offset += data.byteLength;
  delete v.extensions.EXT_meshopt_compression;
  if (!Object.keys(v.extensions).length) delete v.extensions;
}
const pad = (4 - offset % 4) % 4;
chunks.push(Buffer.alloc(pad));
offset += pad;
g.buffers = [{ byteLength: offset }];
for (const key of ["extensionsUsed", "extensionsRequired"]) {
  if (g[key]) g[key] = g[key].filter(x => x !== "EXT_meshopt_compression");
}
const json = Buffer.from(JSON.stringify(g)), jpad = (4 - json.length % 4) % 4;
const header = Buffer.alloc(20);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(20 + json.length + jpad + 8 + offset, 8);
header.writeUInt32LE(json.length + jpad, 12);
header.writeUInt32LE(0x4e4f534a, 16);
const bh = Buffer.alloc(8);
bh.writeUInt32LE(offset, 0);
bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(dst, Buffer.concat([header, json, Buffer.alloc(jpad, 32), bh, ...chunks]));
