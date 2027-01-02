/* Self-contained Varga review, using the K stage and actual packed rigs.
   pnpm install; node tools/vfx-preview/varga/build.cjs /path/Varga-VFX.html
   No game ability binding or runtime VFX is modified. */
const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process'), os=require('node:os');
const root=path.join(__dirname,'../../..'),out=process.argv[2]||path.join(__dirname,'dist','Varga-VFX.html');
const kits=path.join(__dirname,'../kits'),read=(p)=>fs.readFileSync(p,'utf8');
const modelDir=process.env.VARGA_MODEL_DIR||path.join(root,'assets/characters');
let esbuild=path.join(root,'node_modules/.bin',process.platform==='win32'?'esbuild.cmd':'esbuild');
if(!fs.existsSync(esbuild)){
 const dir=fs.readdirSync(path.join(root,'node_modules/.pnpm')).find(e=>e.startsWith('esbuild@'));
 if(!dir)throw Error('esbuild dependency not installed');
 esbuild=path.join(root,'node_modules/.pnpm',dir,'node_modules/esbuild/bin/esbuild');
}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'varga-preview-'));
const target=path.join(tmp,'three.js');
cp.execFileSync(esbuild,[path.join(__dirname,'models-entry.js'),'--bundle','--format=iife','--minify','--outfile='+target],{env:{...process.env,NODE_PATH:path.join(root,'apps/client/node_modules')},stdio:'inherit'});
let html=read(path.join(kits,'index.html'));
let head=html.split('<script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js">')[0];
head=head.replace(/<link[^>]+fonts\.googleapis[^>]+>/g,'').replace('<title>Champion VFX Review</title>','<title>Varga · VFX review</title>')
 .replace('Эффекты чемпионов ·','Varga · живая кровь').replace('Grakk</span>','VFX</span>')
 .replace(/<p class="lead">Макет перед внедрением[^<]+<\/p>/,'<p class="lead">Живая кровь, v5: более светлые круглые сферы X, полёт чуть медленнее; мелкие капли и обод E сохранены. Выбери умение и проверь игровой масштаб. Кнопка «Персонаж» приближает модель, «Без VFX» показывает силуэт. Это макет до внедрения.</p>')
 .replace('Персонажи и компаньоны здесь заглушки.','Варга и её нетопырь используют исправленные игровые модели.')
 .replace('Все эффекты</h2>','Все способности</h2>')
 .replace('<button data-v="game">Игра</button>','<button data-v="game">Игра</button><button data-v="actor">Персонаж</button>')
 .replace('<button data-v="0.25">¼×</button>','<button data-v="0.25">¼×</button><button data-v="0">Пауза</button>')
 .replace('<div class="stage" id="stage">','<div class="bar"><label style="cursor:pointer;color:var(--ink)"><input type="checkbox" id="noVfx"> Без VFX / проверка силуэта</label><label style="flex:1;display:flex;align-items:center;gap:12px"><span class="lbl">Время</span><input id="scrub" type="range" min="0" max="1000" value="0" style="flex:1;accent-color:var(--acc)"></label></div><div class="stage" id="stage">');
let core=read(path.join(kits,'core.js')).replace('cam: "close", speed: 1','cam: "game", speed: 1')
 .replace('else if (cur.wide) {','else if (ui.cam === "actor") { const at=K.hero.visible?K.hero.position:K.foe.position;cam.fov=35;cam.position.set(at.x+3.8,at.y+4.3,at.z-5.3);look.copy(at).add(V(0,1.05,0)); } else if (cur.wide) {')
 .replace('clock = c; prev = c - 0.0001;', 'clock = c; K.time = c; prev = c - 0.0001;')
 .replace('renderer.render(scene, cam);','const disabled=[]; if(document.getElementById("noVfx")?.checked){for(const o of [...held,...fades.map(f=>f.obj).filter(Boolean),P.points])if(o.visible){o.visible=false;disabled.push(o);}} renderer.render(scene,cam);for(const o of disabled)o.visible=true;');
const inline=(s)=>'<script>'+s.replace(/<\/script/g,'<\\/script')+'</script>';
let body=fs.readFileSync(path.join(modelDir,'varga.glb')).toString('base64'),bat=fs.readFileSync(path.join(modelDir,'bat.glb')).toString('base64');
const setup=`
function data(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer}
function bindActor(g){
 let mixer=new THREE.AnimationMixer(g.scene), actions=new Map(),current=null;
 for(let c of g.animations)actions.set(c.name,mixer.clipAction(c));
 function sample(name,seconds,loop=false){
  let a=actions.get(name); if(!a)return;
  if(a!==current){mixer.stopAllAction();current=a;a.reset();a.play();a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;a.paused=true;}
  a.enabled=true;a.time=loop?(seconds%a.getClip().duration):Math.min(a.getClip().duration,Math.max(0,seconds));mixer.update(0);
 }
 return {root:g.scene,actions,sample,
  pose(name,t,wind,strike,length){
   let a=actions.get(name);if(!a)return;length=a.getClip().duration;
   let time=wind>0&&t<wind?length*strike*t/wind:length*strike+Math.max(0,t-wind);
   if(t<wind+length*(1-strike))sample(name,time);else sample("idle",t,true);
  },
  hand(left){let bone=g.scene.getObjectByName(left?"LeftHand":"RightHand");return bone?bone.getWorldPosition(new THREE.Vector3()):K.hand(K.hero)}
 };
}
window.__vargaReady=(async()=>{
 await VargaMeshoptDecoder.ready;
 const loader=new VargaGLTFLoader().setMeshoptDecoder(VargaMeshoptDecoder);
 const [human,bat]=await Promise.all([loader.parseAsync(data("${body}"),""),loader.parseAsync(data("${bat}"),"")]);
 window.VargaActor=bindActor(human);window.VargaBat=bindActor(bat);
 for(const c of K.hero.children.slice(0,3))c.visible=false;
 human.scene.scale.setScalar(1.22);K.hero.add(human.scene);VargaActor.sample("idle",0,true);
 K.scene.add(bat.scene);bat.scene.visible=false;
 document.querySelector('.lead').classList.add('loaded');
})();
`;
const page=read(path.join(kits,'page.js')).replace('function onFrame(t, cur) { if (!cur) return;', 'function onFrame(t, cur) { if (!cur) return; document.getElementById("scrub").value=Math.round(t/cur.loop*1000);')
.replace('buildChamps(); buildSkills();', 'document.getElementById("scrub").addEventListener("input",e=>{const key=ui.skill;const [k,v]=key.split(".");const t=K.kits[k].takes[v];const value=Number(e.target.value);api.ui.speed=0;api.start(key);api.setClock(Math.min(t.loop-.001,t.loop*value/1000));sync();});buildChamps(); buildSkills();');
html=head+inline(read(target))+inline(core)+inline(setup)+inline(read(path.join(__dirname,'styles.js')))+inline(`
window.__vargaReady.then(()=>{ ${page} }).catch(e=>{document.querySelector('.lead').textContent="Модель не загрузилась: "+e.message;console.error(e); ${page} });
`)+'</body></html>';
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,html);
console.log(out, Math.round(fs.statSync(out).size/1024)+' KB');
