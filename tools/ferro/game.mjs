// Portable private training build. Run from the repository root with Node 22+.
// The regular client, with the range selected at startup. No changes to sim or renderer.
import { build } from "../../apps/client/node_modules/vite/dist/node/index.js";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { extname } from "node:path";
const root = fileURLToPath(new URL("../../apps/client/", import.meta.url));
const assets = fileURLToPath(new URL("../../assets/", import.meta.url));
const plugin = {
  name: "ferro-training", enforce: "pre",
  transform(code, id) {
    if (id.endsWith("/src/asset.ts")) return "export const asset = path => window.localAsset(path)";
    if (id.endsWith("/src/ui/TrainingPanel.tsx")) return code.replace("useState(loadLayout)", "useState(() => ({...loadLayout(), folded:true}))");
    if (id.endsWith("/src/i18n/locale.ts")) return code.replace("initialLang(stored, search, browser)", "initialLang(null, \"?lang=ru\", browser)");
    if (!id.endsWith("/src/App.tsx")) return;
    const substitutions = [
      ['new URLSearchParams(location.search).get("p2p") === "1" ? useOnlineRoom : useServerRoom', 'useOnlineRoom'],
      ['useState<Screen>("menu")', 'useState<Screen>("game")'],
      ['[loading, setLoading] = useState(true)', '[loading, setLoading] = useState(false)'],
      ['const covered = useRef(true)', 'const covered = useRef(false)'],
      ['useState<ChampionId>(defaultChampion)', 'useState<ChampionId>("ferro")'],
      ['useState<MenuPrefs>(loadPrefs)', 'useState<MenuPrefs>(()=>({...loadPrefs(), practiceKind:"training"}))'],
      ['useRef({ freeCooldowns: false, freeEnergy: false', 'useRef({ freeCooldowns: true, freeEnergy: true'],
      ['if (free.freeCooldowns)', 'if (made.state.training.lab) made.command({t:"toggleLab"}); if (free.freeCooldowns)'],
    ];
    for(const [from,to] of substitutions){
      if(!code.includes(from))throw new Error("Training bootstrap changed at " + from);
      code = code.replace(from,to);
    }
    return code;
  }
};
const result = await build({
  configFile: false, root, define:{"process.env.NODE_ENV":JSON.stringify("production")}, publicDir: false, plugins:[plugin],
  build: { lib:{ entry:root+"src/main.tsx",formats:["iife"],name:"SmashRange" }, write:false, minify:true, cssCodeSplit:false },
  oxc: { jsx:{runtime:"automatic"} },
});
const out=result[0].output;
const js=out.find(o=>o.type==="chunk").code;
const css=out.find(o=>o.fileName.endsWith(".css")).source;
const mime={glb:"model/gltf-binary",webp:"image/webp",png:"image/png",ogg:"audio/ogg",mp3:"audio/mpeg",woff2:"font/woff2",json:"application/json",atlas:"text/plain",skel:"application/octet-stream"};
const files={};
for (const path of readdirSync(assets,{recursive:true})) {
  const type=mime[extname(path).slice(1)];
  if(type) files["/"+path.replaceAll("\\","/")]=[type,readFileSync(assets+path).toString("base64")];
}
const initial=readFileSync(root+"index.html","utf8").split("<style>")[1].split("</style>")[0];
const style=(initial+"\n"+css).replace(/url\(["']?(\/[^)"']+)["']?\)/g,(all,url)=>{
  const file=files[url];return file?'url("data:'+file[0]+';base64,'+file[1]+'")':all;
});
const html=`<!DOCTYPE html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,"><title>SMASH · Ferro</title><style>${style}</style><body><div id="root"></div><script>
window.localAsset=(()=>{
  const files=${JSON.stringify(files)};
  return path=>{
    const data=files[path];
    if(!data)return path;
    if(typeof data==="string")return data;
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data[1]):Uint8Array.from(atob(data[1]),c=>c.charCodeAt(0));
    return files[path]=URL.createObjectURL(new Blob([bytes],{type:data[0]}));
  }
})();
</script><script>${js.replace(/<\/script/gi,"<\\/script")}</script></body></html>`;
writeFileSync(process.argv[2]??"Ferro-Training.html",html);
