// Inlines core.js, the kit files and page.js into one HTML page for publishing:
//   node tools/vfx-preview/kits/build.cjs [out.html] [championId]   (default: kits/dist/champions_vfx.html, git-ignored;
//   a champion's id keeps only its own files: <id>.js, <id>_*.js, beside core.js and page.js)
const fs = require("node:fs");
const path = require("node:path");
const dir = __dirname;
const out = process.argv[2] ?? path.join(dir, "dist", "champions_vfx.html");
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const [head, rest] = html.split("<!--INLINE-START-->");
const [block, tail] = rest.split("<!--INLINE-END-->");
const only = process.argv[3];
// Zari shares the actual client shader and pool with the standalone preview.
if (!only || only === "nagi") {
  const { stripTypeScriptTypes } = require("node:module");
  const src = fs.readFileSync(path.join(dir, "../../../apps/client/src/game/render/vfx/nagi/silk.ts"), "utf8");
  const js = stripTypeScriptTypes(src
    .replace('import * as THREE from "three";', 'const THREE = K.THREE;')
    .replace('import { G } from "../../gfx.ts";', 'const G = {line: Object.assign(new THREE.PlaneGeometry(), {shared: true})};')
    .replace("export class Silk", "class Silk"));
  fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
  fs.writeFileSync(path.join(dir, "dist/nagi_silk.js"), `(() => {
${js}
K.Silk = Silk;
})();
`);
}
const mine = (f) => { const b = path.basename(f); return !only || b === "core.js" || b === "page.js" || b === `${only}.js` || b.startsWith(`${only}_`); };
const files = [...block.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]).filter((f) => fs.existsSync(path.join(dir, f)) && mine(f));
const inlined = files.map((f) => `<script>/* ${f} */\n${fs.readFileSync(path.join(dir, f), "utf8").replace(/<\/script/g, "<\\/script")}\n</script>`).join("\n");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, head + inlined + tail);
console.log(out, (fs.statSync(out).size / 1024).toFixed(0) + " KB", files.join(", "));
