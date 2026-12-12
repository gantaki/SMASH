import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { attachField } from './field.js';

const $=q=>document.querySelector(q);
const canvas=$('canvas'), renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:location.hash==="#capture"});
const scene=new T.Scene();
const camera=new T.OrthographicCamera(-1,1,1,-1,.05,35);
const c=new OrbitControls(camera,canvas);
c.enablePan=false;c.minZoom=.48;c.maxZoom=4;
let height=2.7;
function resize(){
  const {clientWidth:w,clientHeight:h}=canvas;
  if(!w||!h)return;
  const aspect=w/h;
  const v=height*Math.max(1,.735/aspect)/2;
  Object.assign(camera,{left:-v*aspect,right:v*aspect,top:v,bottom:-v});
  camera.updateProjectionMatrix();
  const ratio=Math.min(2,devicePixelRatio);
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio))renderer.setSize(w,h,false);
}
function view(which){
  const [yaw,elevation,target,size]=({front:[.24,.08,1.2,2.68],portrait:[-.32,.14,1.55,1.55],arena:[.38,1.045,1.18,2.56]})[which];
  height=size;
  camera.zoom=1;c.target.set(0,target,0);
  camera.position.setFromSphericalCoords(6,Math.PI/2-elevation,yaw).add(c.target);
  c.update();resize();
  for(const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',b.dataset.view===which);
}
for(const b of document.querySelectorAll('[data-view]')) b.onclick=()=>view(b.dataset.view);
new ResizeObserver(resize).observe(canvas);
view('front');
const names={
  idle:['Парение',''],walk:['Движение',''],run:['Разгон',''],flinch:['Попадание',''],
  attack:['Диск','ЛКМ'],polarity:['Полярность','ПКМ'],disassemble:['Разборка','Space'],
  plating:['Броня','Q'],flux:['Поток','E'],deploy:['Вынос ядра','R'],suspend:['Ядро снаружи','R'],singularity:['Сингулярность','X']
};
async function main(){
  const bytes=Uint8Array.from(atob('__FERRO__'),x=>x.charCodeAt(0));
  const {scene:root,animations}=await new GLTFLoader().parseAsync(bytes.buffer,'');
  scene.add(root);
  const field=attachField(root), mixer=new T.AnimationMixer(root);
  let paused=false,action,time=0,id='idle',last=performance.now();
  const phase=$('#phase'),turn=$('#turn');
  function pause(enabled){
    paused=enabled;$('#pause').textContent=paused?'Пуск':'Пауза';
  }
  function play(name){
    if(action)action.stop();
    action=mixer.clipAction(T.AnimationClip.findByName(animations,name)).reset().play();
    id=name;
    for(const b of document.querySelectorAll('[data-clip]')) b.setAttribute('aria-pressed',b.dataset.clip===id);
    pause(false);
  }
  for (const [name,[label,key]] of Object.entries(names)){
    const el=document.createElement('button');
    el.dataset.clip=name;el.innerHTML=label+'<kbd>'+key+'</kbd>';el.onclick=()=>play(name);
    $('#clips').append(el);
  }
  play(id);
  phase.oninput=()=>{pause(true);action.time=action.getClip().duration*phase.value/1000;mixer.update(0)};
  $('#pause').onclick=()=>pause(!paused);
  function draw(){
    const f=action.time/action.getClip().duration;
    phase.value=1000*f;
    const surge=({singularity:.97,deploy:.65,polarity:.58,disassemble:.6,plating:.4})[id]||0;
    field.update(time,+$('#power').value*(1+surge*Math.sin(f*Math.PI)**2));
    renderer.render(scene,camera);
  }
  function frame(now){
    const dt=Math.min(.12,(now-last)/1000)*$('#speed').value;
    last=now;
    if(!paused){mixer.update(dt);time+=dt;if(turn.checked)root.rotation.y+=dt*.73;}
    draw();requestAnimationFrame(frame);
  }
  mixer.update(0);
  if(location.hash==='#capture'){
    window.renderFrame=(name,f,t,yaw,el,target,size)=>{
      if(id!==name)play(name);
      time=t;action.time=f*action.getClip().duration;mixer.update(0);
      root.rotation.y=yaw;camera.position.set(0,target+6*Math.sin(el),6*Math.cos(el));
      camera.lookAt(0,target,0);
      height=size;resize();draw();
    };
  }else requestAnimationFrame(frame);
}
main().catch(err=>{$('footer').textContent=String(err);console.error(err)});
