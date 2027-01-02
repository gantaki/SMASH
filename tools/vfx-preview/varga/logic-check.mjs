/** Deterministic all-frame smoke check using the actual GLTF animation clips + Three objects, without a WebGL context.
 * Browser check is still required separately, using check.mjs. */
import * as THREE from '../../../apps/client/node_modules/three/build/three.module.js';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {GLTFLoader} from '../../../apps/client/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from '../../../apps/client/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const gradient={addColorStop(){}};
const mockContext=new Proxy({}, {get:(target,key)=>key==="createRadialGradient"||key==="createLinearGradient"?()=>gradient:()=>{},set:()=>true});
globalThis.document={createElement:()=>({getContext:()=>mockContext})};
window.THREE=THREE;
let core=readFileSync(new URL('../kits/core.js',import.meta.url),'utf8');
// Test the stage's lifecycle and disposal in the same order as its real RAF loop.
core=core.replace('const ringGeo = new THREE.RingGeometry(0.62, 0.74, 48)', 'const ringGeo = new THREE.RingGeometry(0.62, 0.74, 48)');
core=core.replace('K.hold = (o) => { scene.add(o); held.push(o); return o; };','K.hold = (o) => { scene.add(o); held.push(o); return o; };\nK.__clear=()=>{for(const o of held){scene.remove(o);disposeObj(o)}held=[];for(const f of fades){if(f.obj){scene.remove(f.obj);disposeObj(f.obj)}}fades=[];P.clear();K.hero.visible=true;};\nK.__step=(dt)=>{K.time+=dt;for(let i=fades.length-1;i>=0;i--){let f=fades[i];f.t+=dt;let k=Math.min(1,f.t/f.dur);f.step(k,dt);if(k>=1){if(f.obj){scene.remove(f.obj);disposeObj(f.obj)}f.done?.();fades.splice(i,1)}}for(const m of timed)m.uniforms.uTime.value=K.time;P.update(dt);scene.updateMatrixWorld(true)};');
new Function(core)();
const K=window.K;
const dir=process.env.VARGA_MODEL_DIR||new URL('../../../assets/characters/',import.meta.url).pathname;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
await MeshoptDecoder.ready;
async function loadAsset(name){let b=readFileSync(dir+'/'+name+'.glb');return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');}
function bind(g){const mixer=new THREE.AnimationMixer(g.scene),actions=new Map();for(const c of g.animations)actions.set(c.name,mixer.clipAction(c));let current;
 const sample=(name,t,loop)=>{const a=actions.get(name);assert(a,'missing clip '+name);if(a!==current){mixer.stopAllAction();current=a;a.reset().play();a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;a.paused=true;}a.enabled=true;let duration=a.getClip().duration;a.time=loop?t%duration:Math.min(duration,Math.max(0,t));mixer.update(0);g.scene.updateWorldMatrix(true,true);};
 return {root:g.scene,actions,sample,pose(name,t,wind,strike,len){let a=actions.get(name);assert(a);len=a.getClip().duration;const tt=wind>0&&t<wind?len*strike*t/wind:len*strike+Math.max(0,t-wind);if(t<wind+len*(1-strike))sample(name,tt,false);else sample("idle",t,true);},hand(left){const bone=g.scene.getObjectByName(left?"LeftHand":"RightHand");return bone?bone.getWorldPosition(new THREE.Vector3()):K.hand(K.hero);}};
}
window.VargaActor=bind(await loadAsset('varga'));window.VargaBat=bind(await loadAsset('bat'));
K.hero.add(VargaActor.root);K.scene.add(VargaBat.root);
assert.equal(VargaActor.actions.size,13);assert.equal(VargaBat.actions.size,5);
new Function(readFileSync(new URL('./styles.js',import.meta.url),'utf8'))();
assert.deepEqual(K.order,['varga-a']);
const kit=K.kits['varga-a'];K.setPal(kit.pal);K.time=0;let count=0,maxMeshes=0;
for(const [id,take] of Object.entries(kit.takes)){
 K.__clear();take.init();let prev=-1;
 for(let f=0;f<=Math.ceil(take.loop*60);f++){
  const t=Math.min(take.loop-.00001,f/60);take.frame(t,1/60,a=>prev<a&&t>=a);K.__step(1/60);prev=t;count++;
  let meshes=0;K.scene.traverse(o=>{assert(o.position.toArray().every(Number.isFinite),id+' position');assert(o.scale.toArray().every(Number.isFinite),id+' scale');if(o.isMesh&&o.visible)meshes++;if(o.material?.uniforms){for(const [n,u] of Object.entries(o.material.uniforms))if(typeof u.value==='number')assert(Number.isFinite(u.value),id+' '+n)}});
  maxMeshes=Math.max(maxMeshes,meshes);
 }
 console.log(id,'PASS',take.loop);
}
console.log('PASS',count,'sampled frames,',Object.keys(kit.takes).length,'takes, max visible meshes',maxMeshes);
