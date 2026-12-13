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
let height=2.7, character;
// A soft contact shadow gives the levitating leg tips a surface reference.
const floor = new T.Mesh(new T.PlaneGeometry(2.3,2.3),new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`varying vec2 v;void main(){
    v=2.*uv-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`,
  fragmentShader:`varying vec2 v;void main(){
    float r=length(v);
    float ring=1.-smoothstep(.001,.006,abs(r-.73));
    float arc=(1.-smoothstep(.001,.004,abs(r-.77)))*smoothstep(.94,.97,cos(atan(v.y,v.x)*6.));
    float shadow=exp(-7.5*r*r);
    gl_FragColor=vec4(mix(vec3(.01,.015,.04),vec3(.4,.84,.87),ring+arc),.82*shadow+.19*ring+.38*arc);
  }`
}));
floor.rotation.x=-Math.PI/2;
scene.add(floor);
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
  const [yaw,elevation,target,size]=({front:[.23,.136,1.11,3.06],portrait:[-.24,.17,1.38,1.44],arena:[.38,1.09,1.14,2.94]})[which];
  if(character)character.rotation.y=0;
  document.querySelector('#stage').classList.toggle('close',which==='portrait');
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
  attack:['Диск справа','ЛКМ'],backhand:['Диск слева','ЛКМ'],polarity:['Полярность','ПКМ'],disassemble:['Разборка','Space'],
  plating:['Броня','Q'],flux:['Поток','E'],fluxGate:['Врата потока','⇧ E'],deploy:['Вынос ядра','R'],suspend:['Ядро снаружи','R'],recall:['Возврат ядра','R'],singularity:['Сингулярность','X']
};
async function main(){
  const bytes=Uint8Array.from(atob('__FERRO__'),x=>x.charCodeAt(0));
  const {scene:root,animations}=await new GLTFLoader().parseAsync(bytes.buffer,'');
  scene.add(root);
  character=root;
  const skeleton=new T.SkeletonHelper(root);
  skeleton.visible=false;
  skeleton.renderOrder=8;
  skeleton.material.depthTest=false;
  scene.add(skeleton);
  $('#bones').onchange=e=>{skeleton.visible=e.target.checked};
  $('#save').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
    a.download='Ferro.glb';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  };
  $('#total').textContent=animations.length+' / 30 FPS';
  const marks={attack:9,backhand:9,polarity:21,flinch:3,flux:15,disassemble:10,fluxGate:15,
    plating:4,deploy:8,recall:7,singularity:17};
  const impact=$('#impact'), readout=$('#frame');
  const seek=f=>{
    pause(true);
    action.time=Math.min(action.getClip().duration-1e-6,Math.max(0,f/30));
    mixer.update(0);
  };
  impact.onclick=()=>seek(marks[id]);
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
    $('#caption').textContent=names[id][0].toUpperCase();
    impact.disabled=!(id in marks);
    for(const b of document.querySelectorAll('[data-clip]')) b.setAttribute('aria-pressed',b.dataset.clip===id);
    pause(false);
  }
  for (const [name,[label,key]] of Object.entries(names)){
    const el=document.createElement('button');
    el.dataset.clip=name;el.innerHTML=label+'<kbd>'+key+'</kbd>';el.onclick=()=>play(name);
    $('#clips').append(el);
  }
  play(id);
  phase.oninput=()=>seek(action.getClip().duration*30*phase.value/1000);
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.target.tagName==='SELECT')return;
    if(e.code==='ArrowRight'||e.code==='ArrowLeft'){
      if(e.target.tagName==='INPUT')return;
      e.preventDefault();
      seek(Math.round(action.time*30)+(e.code==='ArrowRight'?1:-1));
    }
    const next={Space:'disassemble',KeyQ:'plating',KeyE:e.shiftKey?'fluxGate':'flux',
      KeyX:'singularity',KeyR:id==='deploy'?'suspend':id==='suspend'?'recall':'deploy',KeyH:'flinch'}[e.code];
    if(next){e.preventDefault();play(next)}
  });
  let start;
  canvas.addEventListener('pointerdown',e=>{start=[e.clientX,e.clientY]});
  canvas.addEventListener('pointerup',e=>{
    if(!start || e.pointerType!=='mouse' || Math.hypot(e.clientX-start[0],e.clientY-start[1])>4)return;
    if(e.button===0)play(id==='attack'?'backhand':'attack');
    if(e.button===2)play('polarity');
  });
  $('#pause').onclick=()=>pause(!paused);
  function draw(){
    const f=action.time/action.getClip().duration;
    phase.value=1000*f;
    readout.textContent=Math.round(action.time*30)+' / '+Math.round(action.getClip().duration*30);
    if(turn.checked && !paused) for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed','false');
    const surge=({singularity:.97,deploy:.65,polarity:.58,disassemble:.6,fluxGate:.74,plating:.4,attack:.37,backhand:.37,recall:.75,flux:.52})[id]||0;
    const contact=marks[id]/(30*action.getClip().duration);
    const envelope=surge?Math.exp(-22*(f-contact+.06)**2)*Math.min(1,f*9,(1-f)*9):0;
    field.update(time,+$('#power').value*(1+surge*envelope),
      id==='flinch'?.68*Math.exp(-160*(f-.16)**2):0);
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
