/* Varga: three complete alternative languages. Review only; no game events or VFX bindings are changed. */
(() => {
const {THREE:T,V,TAU,clamp01:clamp,easeOut:out}=K;
const smooth=(a,b,t)=>{const x=clamp((t-a)/(b-a));return x*x*(3-2*x)};
const lerp=(a,b,t)=>a+(b-a)*t;
const point=(a,y=1.2)=>V(a.position.x,y,a.position.z);
const pos=(x,y,z)=>V(x,y,z);
const colors=[
 {id:"varga-a",name:"A · Живая кровь / v5",body:"#8f1737",pal:{hot:"#ffe4dc",main:"#ca143c",yel:"#ff8492",deep:"#590821",dark:"#200b1c"},heal:"#ffbdb3",note:"Жидкие, тяжёлые капли, тёмно-бордовая масса и короткие яркие блики. Важнее ощущение живой субстанции, а не огня."},
 {id:"varga-b",name:"B · Кровавая литургия",body:"#8c173e",pal:{hot:"#fff0e3",main:"#d92c52",yel:"#ffb072",deep:"#76152e",dark:"#250714"},heal:"#ffe5d5",note:"Тонкие линии ритуальной печати, ровные алые кристаллы и ромбы. Меньше массы, больше точности и мистического орнамента."},
 {id:"varga-c",name:"C · Багровые крылья",body:"#741d48",pal:{hot:"#ffdbe7",main:"#d02a76",yel:"#f99acd",deep:"#531345",dark:"#19091f"},heal:"#ffd6df",note:"Дымчатые ленты и клиновидные метки в форме крыла нетопыря. Тёмная фиолетово-бордовая сердцевина, малиновые края."}
];
const white=new T.Color("#fff2e7"), ringGeo=new T.RingGeometry(.94,1,96).rotateX(-Math.PI/2);
const geoDrop=new T.LatheGeometry([
 new T.Vector2(0,-.65),new T.Vector2(.34,-.57),new T.Vector2(.62,-.35),new T.Vector2(.70,-.03),new T.Vector2(.62,.27),new T.Vector2(.39,.58),new T.Vector2(.10,.88),new T.Vector2(0,1.10)
],20);
const geoCrystal=new T.OctahedronGeometry(.73,0);
const geoPearl=new T.SphereGeometry(.63,16,12);
for(const g of [geoDrop,geoCrystal,geoPearl,ringGeo])g.shared=true;
const mkMat=(color,op=1,add=false)=>new T.MeshBasicMaterial({color,opacity:op,transparent:true,depthWrite:false,blending:add?T.AdditiveBlending:T.NormalBlending,side:T.DoubleSide});
function add(parent,geometry,material){const m=new T.Mesh(geometry,material);parent.add(m);return m}
function group(){return K.hold(new T.Group())}
function plot(g,p){g.position.copy(p)}
function ring(g,r,c,opacity=.9,y=.065){
 const m=add(g,ringGeo,mkMat(c,opacity));m.scale.setScalar(r);m.position.y=y;return m;
}
function flash(p,s,size=.8,dur=.25){K.flare(p.x,p.y,p.z,size,dur,s.pal.hot)}
function spray(p,s,n=20,size=.18,opts={}){
 K.P.emit(p.x,p.y,p.z,{n:Math.ceil(n*1.4),spd:3.1,up:1.45,vy:.3,jit:.3,size:size*.54,life:.43,drag:2.4,col:K.P0,col2:K.WHITE,...opts});
}
function drop(s,healing=false){
 const g=new T.Group(),p=s.pal,style=colors.indexOf(s);
 let mat=new T.MeshStandardMaterial({color:healing?s.heal:p.deep,emissive:new T.Color(healing?s.heal:p.main),emissiveIntensity:healing?.12:.07,roughness:style===0?.23:.43,metalness:style===1?.18:.02});
 let mesh=add(g,style===0?geoDrop:style===1?geoCrystal:geoPearl,mat);
 mesh.scale.set(.78,1.03,.78);
 if(style!==0){
  const halo=K.sprite(healing?s.heal:p.main);halo.scale.setScalar(style===1?1.5:2.1);halo.material.opacity=.54;g.add(halo);
 }
 const glow=K.sprite(healing?s.heal:p.hot);glow.material.opacity=.43;glow.scale.setScalar(.32);glow.position.set(-.15,.27,.22);g.add(glow);
 if(style===1){const orbit=ring(g,1.01,p.main,.9,0);orbit.rotation.x=.98;orbit.rotation.z=.38}
 if(style===2){
  for(const sign of [-1,1]){
   let q=add(g,new T.CircleGeometry(1,36),mkMat(p.main,.44,true));q.scale.set(.56,.18,1);q.position.set(sign*.49,-.08,0);q.rotation.z=sign*.6;
   let d=add(g,new T.CircleGeometry(1,36),mkMat(p.dark,.85));d.scale.set(.46,.13,1);d.position.set(sign*.45,-.12,.015);d.rotation.z=sign*.6;
  }
 }
 return g;
}
function halo(s,healing=false){
 const g=new T.Group(); const style=colors.indexOf(s);
 const floor=ring(g,1.0,healing?s.heal:s.pal.main,.75,.045);
 const inner=ring(g,.82,s.pal.deep,.56,.045);
 if(style===1){
  for(let i=0;i<4;i++){let q=add(g,new T.RingGeometry(.1,.15,4).rotateX(-Math.PI/2),mkMat(s.pal.hot,.75,true));let a=i*TAU/4;q.position.set(Math.sin(a)*.99,.052,Math.cos(a)*.99);q.rotation.y=a;}
 } else if(style===2){
  for(let i=0;i<2;i++){const q=add(g,new T.RingGeometry(.88,.99,36,1,Math.PI*.13,Math.PI*.80).rotateX(-Math.PI/2),mkMat(s.pal.main,.60,true));q.position.y=.061;q.rotation.y=i*Math.PI;}
 }
 g.userData.floor=floor;return g;
}
function sigil(s,r){
 const st=colors.indexOf(s);
 const frag=`
 uniform float uA,uProgress,uPulse,uStyle,uTime; ${K.GLSL.PALU} varying vec3 vL; ${K.GLSL.NOISE}
 float seg(vec2 p,vec2 a,vec2 b){vec2 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
 float ring(float d,float w){return exp(-pow(d/w,2.0));}
 void main(){
  vec2 p=vL.xz;float r=length(p);float a=atan(p.y,p.x);
  float theta=6.2831853/7.;float u=fract(a/theta+.5)-.5;
  float f=0.;float g=0.;float fill=0.;
  float edge=ring(r-.96,.013);float trace=smoothstep(0.,.055,uProgress-(fract((a+3.14159)/6.28318)));
  float points=ring(r-.85,.035)*exp(-pow(u/.095,2.0));
  if(uStyle<.5){
   float n=fbm(vec3(p*3.6,uTime*.24));float ridge=1.-abs(n*2.-1.);
   float rip=ring(r-(.14+uProgress*.77)+.035*sin(a*7.+uTime*.8),.019);
   fill=smoothstep(.98,.76,r)*(.06+.19*pow(ridge,7.));
   f=(edge*.52+rip*.60+points*.8+ring(r-.56+.024*sin(a*7.+uTime),.022)*.30);
   g=smoothstep(.0,.67,ridge)*fill;
  } else if(uStyle<1.5){
   float d=9.;
   for(int i=0;i<7;i++){
    float ai=float(i)*theta;float aj=(float(i)+3.)*theta;
    d=min(d,seg(p,.82*vec2(cos(ai),sin(ai)),.82*vec2(cos(aj),sin(aj))));
   }
   float glyph=ring(abs(u)*.9+abs(r-.922)-.029,.009);
   f=(edge*.9+ring(r-.87,.012)*.6+ring(d,.009)*.9+points+glyph*.55)*(.15+.85*trace);
   g=ring(d,.032)*.22; fill=smoothstep(.98,.85,r)*.045;
  } else{
   float wave=.62+.15*sin(a*7.+.6);
   float fang=ring(r-wave,.025)*smoothstep(.04,.10,abs(u))*(1.-smoothstep(.25,.48,abs(u)));
   float talon=ring(u-.18*sin(r*9.),.06)*smoothstep(.96,.61,r)*smoothstep(.28,.59,r);
   f=edge*.55+fang*.85+talon*.62+points*.8;
   g=ring(r-wave,.075)*.35;fill=smoothstep(.98,.78,r)*(.06+.06*fbm(vec3(p*4.,uTime*.5)));
  }
  float burst=ring(r-(.20+.8*uPulse),.05)*smoothstep(1.,.15,uPulse)*step(.001,uPulse);
  float mask=smoothstep(1.015,.99,r);
  vec3 deep=mix(uDark,uEdge,.63);vec3 bright=mix(uMid,uYel,.42);
  float body=fill*uA;float line=(f+g)*uA;
  vec3 c=mix(deep,bright,smoothstep(.1,.8,line+burst));
  float opacity=mask*min(.78,body+line*.63+burst*.75);
  gl_FragColor=vec4(c,opacity);
  ${K.GLSL.END}
  `;
 const m=K.floorMesh(frag,1,{uA:{value:0},uProgress:{value:0},uPulse:{value:0},uStyle:{value:st}},{additive:false,pal:s.pal,order:2});
 m.scale.setScalar(r);m.position.y=.045;return m;
}
function tether(s){
 const style=colors.indexOf(s),g=new T.Group();
 const vert=`uniform vec3 uFrom,uTo;uniform float uTime,uWidth,uStyle,uWave; varying vec2 vUv;
 void main(){vUv=uv;float t=uv.x;vec3 d=uTo-uFrom;vec3 side=normalize(cross(d,vec3(0.,1.,0.)));vec3 n=normalize(cross(side,d));vec3 c=mix(uFrom,uTo,t)+side*sin(t*12.566-uTime*2.2)*sin(t*3.14159)*uWave; c+=n*sin(t*3.14159)*.20;gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.y-.5)*uWidth,1.);}`;
 const frag=`uniform float uA,uProgress,uPulse,uStyle,uTime; ${K.GLSL.PALU} varying vec2 vUv;
 void main(){float t=vUv.x;float y=abs(vUv.y-.5)*2.;float vis=smoothstep(uProgress+.01,uProgress-.08,t);float wave=exp(-pow((t-uPulse)*12.,2.0))*step(0.,uPulse)*step(uPulse,1.);
 float core=exp(-y*y*20.);float edge=exp(-pow((y-.54)*7.,2.));float line=0.;
 if(uStyle<.5)line=core*.8+edge*.26;
 else if(uStyle<1.5)line=exp(-pow((y-.34)*17.,2.))*.72+exp(-pow((t*7.-floor(t*7.)-.5)*10.,2.)-y*y*6.)*.55;
 else line=core*.56+edge*.75*(.6+.4*sin(t*10.));
 vec3 col=mix(uEdge,uMid,smoothstep(.0,.55,line));col=mix(col,uCore,wave*core*.78);
 gl_FragColor=vec4(col,(line+wave*.66)*vis*uA);
  ${K.GLSL.END}`;
 const m=add(g,new T.PlaneGeometry(1,1,64,4),K.mat(vert,frag,{uFrom:{value:V()},uTo:{value:V()},uA:{value:0},uProgress:{value:1},uPulse:{value:-1},uStyle:{value:style},uWave:{value:style===0?.26:style===1?.04:.43},uWidth:{value:style===0?.27:style===1?.28:.38}},{additive:false,side:T.DoubleSide,pal:s.pal}));
 K.timed(m.material);m.frustumCulled=false;m.renderOrder=6;
 g.userData.set=(a,b,alpha,progress=1,pulse=-1)=>{const u=m.material.uniforms;u.uFrom.value.copy(a);u.uTo.value.copy(b);u.uA.value=alpha;u.uProgress.value=progress;u.uPulse.value=pulse};
 return g;
}
function flight(s){
 const obj=group(); const bead=drop(s);obj.add(bead);
 const tail=K.ribbon(.32,.65,.60,{rough:colors.indexOf(s)===1?.10:.7,pal:s.pal});
 obj.add(tail);const flare=K.sprite(s.pal.main);flare.material.opacity=.22;flare.scale.setScalar(1.15);bead.add(flare);
 obj.userData.set=(p,d,scale,trail=.75)=>{bead.position.copy(p);bead.scale.setScalar(scale);bead.rotation.z=-Math.PI/2;bead.rotation.y=Math.atan2(d.x,d.z);K.aim(tail,p,d,trail,0);tail.material.uniforms.uFade.value=1;};
 return obj;
}
function orbTransfer(s,g,p0,p1,progress,heal=true){
 if(progress<0||progress>1){g.visible=false;return}
 g.visible=true; const p=p0.clone().lerp(p1,progress);
 p.y+=Math.sin(progress*Math.PI)*.65;g.position.copy(p);g.scale.setScalar(.17+.05*Math.sin(progress*Math.PI));
 g.rotation.y=progress*TAU;g.rotation.z=.3*Math.sin(progress*TAU);
}

// X uses discrete spheres of healing light, not the physical blood droplets or a ribbon.
// Doom's hot core/soft halo language, in Varga's crimson palette. 12 m/s remains the current game speed;
// 10 m/s is the owner-requested visual/timing proposal for approval.
const RITE_SPHERE_SPEED=10;
const RITE_SPHERE_V=`varying vec2 vUv;uniform float uSize;
void main(){vUv=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);gl_Position=projectionMatrix*(c+vec4(position.xy*uSize,0.,0.));}`;
const RITE_SPHERE_F=`uniform float uAlpha,uTime; ${K.GLSL.PALU} varying vec2 vUv;
void main(){
 vec2 q=(vUv-.5)*2.;float r=length(q);
 vec2 p=q/.58;float d=length(p);
 float body=1.-smoothstep(.88,1.02,d);
 float z=sqrt(max(0.,1.-dot(p,p)));
 vec3 normal=normalize(vec3(p,z+.0001));
 float l=max(0.,dot(normal,normalize(vec3(-.44,.50,.84))));
 float lit=.24+.76*l;
 float edge=smoothstep(.64,.99,d);
 vec3 c=mix(uEdge,uMid,.46+.48*lit);
 c=mix(c,uYel,.10+.48*lit*pow(z,.7));
 vec2 h=p-vec2(-.26,.26);
 float spark=exp(-dot(h,h)*15.);
 c=mix(c,uCore,spark*.68+pow(z,3.)*.18);
 float halo=exp(-r*r*5.2)*smoothstep(1.,.72,r)*.57;
 vec3 tint=mix(uMid,uYel,.30);
 float a=body+(1.-body)*halo;
 vec3 color=mix(tint,c,body/max(a,.0001));
 gl_FragColor=vec4(color,a*uAlpha);
 ${K.GLSL.END}`;
function riteSphere(s){
 const m=K.timed(K.mat(RITE_SPHERE_V,RITE_SPHERE_F,{uSize:{value:.25},uAlpha:{value:0}},{additive:false,pal:s.pal,side:T.DoubleSide}));
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2),m);mesh.frustumCulled=false;mesh.renderOrder=9;
 mesh.visible=false;mesh.userData.riteSphere=true;
 return mesh;
}
function riteTransfer(mesh,from,to,k,index){
 mesh.visible=k>=0&&k<=1;
 if(!mesh.visible)return;
 const q=clamp(k),arc=Math.sin(q*Math.PI),dir=to.clone().sub(from).cross(V(0,1,0)).normalize();
 mesh.position.copy(from.clone().lerp(to,q)).addScaledVector(dir,(index-1)*.52*arc);
 mesh.position.y+=arc*.62;
 mesh.material.uniforms.uAlpha.value=smooth(0,.045,q)*(1-smooth(.94,1,q));
 mesh.material.uniforms.uSize.value=(.245+.025*arc)*(index===0?.97:index===1?1.06:1);
}

const heroBase=V(0,0,4), foeBase=V(0,0,-3.3), allyBase=V(-3.3,0,2);
const meta=(name,slot,seconds,now,neu,parts)=>({name,short:name,slot,key:slot,how:"code",loop:seconds,wide:true,now,neu,time:"",parts,cost:"Предпросмотр · пакетируемые шейдеры и небольшие меши",summary:neu,cam:{wide:[0,15,10.5],wideLook:[0,.4,0]}});
function initActors(){
 K.hero.position.copy(heroBase);K.foe.position.copy(foeBase);K.face(K.hero,K.foe.position);K.face(K.foe,K.hero.position);
 K.ally.visible=false;
}
function pose(name,t,cast,strike,clipLength){
 if(window.VargaActor)window.VargaActor.pose(name,t,cast,strike,clipLength);
}
function idle(t){if(window.VargaActor)window.VargaActor.sample("idle",t,true)}
function heroHand(left=false){if(window.VargaActor?.hand){return window.VargaActor.hand(left);}return K.hand(K.hero)}
function ability(s,id,kind){
 let objects,hitAt;
 const style=colors.indexOf(s),p=s.pal;
 if(kind==="orb"||kind==="wound"){
  const heavy=kind==="wound",cast=heavy?.40:.35,release=heavy?10/23:8/18,clipLength=heavy?23/24:18/24,speed=heavy?34:30;
  let q=meta(heavy?"Open Wound":"Blood Orb",heavy?"E":"ЛКМ",heavy?4.25:1.5,"Базовый снаряд красного цвета.",heavy?"Удар открывает рану. Цельный кровавый обод волнами огибает ноги врага, держится 3 секунды и плавно исчезает.":"Заряд в правой ладони, короткий плотный снаряд и небольшой всплеск на цели. Отдельной анимации возврата HP нет.",style===0?"Капля с объёмом и мокрым бликом.":style===1?"Ромб-кровяная печать и тонкий след.":"Сжатый клубок тени с разрезанным хвостом.");
  q.time=`${cast.toFixed(2)} с каст · ${speed} м/с · ${heavy?"отталкивание по дистанции · метка 3 с":"радиус 0,42 м"}`;
  q.init=()=>{initActors();K.foe.position.copy(foeBase);objects={flight:flight(s),charge:group(),mark:group()};objects.charge.add(drop(s));if(heavy){objects.aura=bloodAura(s);objects.mark.add(objects.aura);}hitAt=cast+7.0/speed;};
  q.frame=(t,dt,ev)=>{
   initActors();pose(heavy?"wound":"orb",t,cast,release,clipLength);
   const from=heroHand(),to=point(K.foe,1.3),dir=to.clone().sub(from).normalize();
   objects.charge.visible=t<cast;plot(objects.charge,from);objects.charge.scale.setScalar((heavy?.48:.35)*smooth(0,cast,t));objects.charge.rotation.y=t*6;
   let f=clamp((t-cast)/(hitAt-cast));
   objects.flight.visible=t>=cast&&t<hitAt;
   // Fixed shot line from its release position; pose-driven socket used only for the anticipation.
   let launch=V(0,1.45,3.45),p0=launch.clone().lerp(to,f);
   objects.flight.userData.set(p0,to.clone().sub(launch).normalize(),heavy?.42:.30,Math.min(.95,f*7));
   if(ev(hitAt)){flash(to,s,heavy?1.2:.78,.18);spray(to,s,heavy?36:16,heavy?.20:.13,{dx:0,dz:-1,cone:.6});K.wave(K.foe.position.x,K.foe.position.z,.25,heavy?.88:.51,.24,.16,.8,{pal:p});}
   if(heavy){K.foe.position.z=foeBase.z-lerp(0,2.4,smooth(hitAt,hitAt+.30,t));objects.mark.position.copy(K.foe.position);objects.mark.visible=t>=hitAt&&t<hitAt+3;objects.aura.set(t-hitAt);}
   else {objects.mark.visible=false;}
  };
  return q;
 }
 if(kind==="vein"){
  let q=meta("Vein","ПКМ",4.15,"Тонкая связь капель.","Кровяная связь с союзником. По попаданиям вдоль неё бегут светлые импульсы; союзник получает краткий свет.",style===0?"Непрерывная жила с перетеканием.":style===1?"Двойной сакральный шов и ромбы.":"Раздвоенная лента теневого следа.");
  q.time="0,30 с каст · 3 с связь · 9 м дальность, обрыв после 11 м";
  q.init=()=>{initActors();objects={link:tether(s),charge:group(),mark:group(),energy:group()};objects.charge.add(drop(s));objects.mark.add(halo(s,true));objects.energy.add(drop(s,true));};
  q.frame=(t,dt,ev)=>{
   initActors();K.ally.visible=true;K.ally.position.set(-2.9,0,-.6);K.foe.position.set(3.8,0,-2.2);K.face(K.hero,K.ally.position);
   if(t<.86)pose("vein",t,.3,7/18,18/24);else idle(t);
   K.ally.position.x=-2.9-Math.sin(t*.85)*.9;K.hero.position.x=.4*smooth(.9,1.9,t);
   const f=heroHand(true),to=point(K.ally,1.16);
   objects.charge.visible=t<.3;plot(objects.charge,f);objects.charge.scale.setScalar(.37*smooth(0,.3,t));
   const active=t>=.30&&t<3.30;objects.link.visible=active;
   const pulse=t>.9?((t-.9)%.8)/.34:-1;
   objects.link.userData.set(point(K.hero,1.25),to,active?(1-smooth(3.18,3.3,t))*.85:0,smooth(.3,.43,t),pulse);
   objects.mark.visible=active;objects.mark.position.copy(K.ally.position);objects.mark.scale.setScalar(.83+.09*Math.sin(t*5));
   for(const h of [.43,1.23,2.03,2.83])if(ev(h)){flash(to,s,.8,.22);spray(to,s,10,.13,{col:K.WHITE,col2:K.YEL,spd:1.2})}
   orbTransfer(s,objects.energy,point(K.hero,1.1),to,(t-.89)% .8/.34);
   if(!active||t<.89)objects.energy.visible=false;
  };return q;
 }
 if(kind==="pact"){
  let q=meta("Blood Pact","Q",3.25,"Существующий статус пакта.","На союзнике видна метка договора. Один входящий удар отражается источнику; Варга получает отдельный светлый импульс.",style===0?"Две текучие капли вокруг защищённого.":style===1?"Чистая геральдическая печать.":"Парные тонкие полукрылья.");
  q.time="Мгновенно · 2,5 с · 33% возврата удара";
  q.init=()=>{objects={sign:group(),echo:group(),heal:group(),shield:group()};objects.sign.add(halo(s));objects.echo.add(drop(s));objects.heal.add(drop(s,true));let shield=K.shell(.85,{lick:style===0?.35:.08,cells:style===1?.5:0,rise:1.1,pal:p});objects.shield.add(shield);objects.shield.userData.m=shield};
  q.frame=(t,dt,ev)=>{
   initActors();K.ally.visible=true;K.ally.position.set(-2.7,0,.2);K.foe.position.set(.8,0,-3.1);K.face(K.hero,K.ally.position);
   if(t<.6)pose("pact",t,0,0,14/24);else idle(t);
   let target=point(K.ally,1.20),source=point(K.foe,1.2);
   const active=t<2.5;objects.sign.visible=objects.shield.visible=active;objects.sign.position.copy(K.ally.position);
   objects.sign.scale.setScalar(1.0);objects.sign.rotation.y=style===1?t*.55:t*.23;
   plot(objects.shield,target);objects.shield.userData.m.material.uniforms.uA.value=active?(.22+.64*(1-smooth(.78,1.12,t))*smooth(.64,.78,t)):0;
   if(ev(.76)){flash(target,s,1.15,.21);spray(target,s,24,.16)}
   orbTransfer(s,objects.echo,target,source,(t-.76)/.35,false);orbTransfer(s,objects.heal,target,point(K.hero,1.1),(t-.76)/.48);
  };return q;
 }
 if(kind==="possess"||kind==="ex"){
  const ex=kind==="ex",hold=ex?1.5:.6,entry=.6,exit=entry+hold;
  let q=meta(ex?"Puppeteer":"Possession",ex?"Shift+Space":"Space",exit+1.0,"Вселение и выход с красной вспышкой.",ex?"Пульсирующая печать на цели, её перемещение в течение захвата и быстрый выход.":"Тело сжимается в поток, входит в противника. Отдельный заметный выход.",style===0?"Кровь собирается в струю, затем распадается.":style===1?"Замыкающиеся печати и ромбическая метка.":"Короткие теневые крылья, распахивающиеся на входе и выходе.");
  q.time=`0,30 с подготовка · 0,30 с рывок до 7 м · ${hold} с внутри цели · 0,20 с выход`;
  q.init=()=>{objects={entry:group(),trail:flight(s),host:group(),sign:group()};objects.entry.add(drop(s));objects.host.add(halo(s));objects.sign.add(richSigil(s,1.05));};
  q.frame=(t,dt,ev)=>{
   initActors();K.foe.position.set(0,0,-2.6);
   if(ex&&t>=entry&&t<exit)K.foe.position.x=lerp(0,-3.0,smooth(entry,exit,t));
   if(t<.30)pose("possess",t,.3,7/10,10/24);
   else if(t<entry){K.hero.position.lerp(K.foe.position,clamp((t-.30)/.30));window.VargaActor?.sample("lunge",(t-.30)/.30*8/24,false);}
   else if(t<exit)K.hero.visible=false;
   else {K.hero.visible=true;K.hero.position.copy(K.foe.position).add(V(2.0*smooth(exit,exit+.20,t),0,3.4*smooth(exit,exit+.20,t)));if(t<exit+.32)window.VargaActor?.sample("emerge",clamp((t-exit)/.25)*8/24,false);else idle(t);}
   const at=point(K.foe,1.1);
   objects.entry.visible=t<.30;plot(objects.entry,heroHand());objects.entry.scale.setScalar(.37*smooth(0,.3,t));
   objects.trail.visible=t>=.30&&t<entry;objects.trail.userData.set(point(K.hero,1.28),V(0,0,-1),.35,1.35);
   objects.host.visible=objects.sign.visible=t>=entry&&t<exit;
   plot(objects.host,K.foe.position);plot(objects.sign,K.foe.position.clone().add(V(0,.045,0)));
   objects.host.scale.setScalar(1.05);objects.host.rotation.y=t*(ex?2.1:.7);
   const u=objects.sign.children[0].material.uniforms;u.uA.value=.8;u.uProgress.value=1;u.uPulse.value=0;
   for(const h of [entry,exit])if(ev(h)){flash(at,s,1.3,.23);spray(at,s,30,.19);K.wave(at.x,at.z,.38,1.25,.3,.16,.9,{pal:p});}
   if(ex&&t>=entry&&t<exit){objects.host.children[0].userData.floor.material.color.set("#ffd68c");}
  };return q;
 }
 if(kind==="bat"){
  let q=meta("Bat","R",4.35,"Призыв и полёт нетопыря, укусы.","Нетопырь летит к жертве, три укуса, затем несёт накопленное здоровье союзнику. Объект и удар остаются читаемыми.",style===0?"Капли под крыльями и короткий брызг.":style===1?"Кровяные печати под целью.":"Разрезы крыльев и шлейф дыма.");
  q.time="Мгновенно · полёт · 3 укуса каждые 0,7 с · 6 здоровья за укус";
  q.init=()=>{objects={pet:group(),mark:group(),return:group(),trail:flight(s)};objects.mark.add(halo(s));objects.return.add(drop(s,true));objects.pet.add(drop(s));};
  q.frame=(t,dt,ev)=>{
   initActors();K.ally.visible=true;K.ally.position.set(-3.0,0,1.8);K.foe.position.set(0,0,-3.2);
   if(t<.66)pose("summon",t,0,0,16/24);else idle(t);
   const home=point(K.hero,1.7),prey=point(K.foe,1.7),ally=point(K.ally,1.7);
   let loc=home.clone().lerp(prey,smooth(0,.74,t));
   if(t>=.74&&t<2.53){loc=prey.clone().add(V(.63*Math.sin((t-.74)*TAU/.7),.08*Math.sin(t*14),.3*Math.cos((t-.74)*TAU/.7)));}
   else if(t>=2.53)loc=prey.clone().lerp(ally,smooth(2.53,3.26,t));
   let actualBat=window.VargaBat;
   if(actualBat){actualBat.root.visible=t<3.30;actualBat.root.position.copy(loc);actualBat.root.rotation.y=t<2.53?Math.PI:Math.atan2(ally.x-prey.x,ally.z-prey.z);actualBat.root.scale.setScalar(.87);
    const bite=[.82,1.52,2.22].find(h=>t>=h&&t<h+.24);actualBat.sample(bite!==undefined?"bite":t<.74||t>2.53?"run":"idle",bite!==undefined?t-bite:t,true);objects.pet.visible=false;}
   else {objects.pet.visible=t<3.30;plot(objects.pet,loc);objects.pet.scale.setScalar(.75);}
   objects.mark.visible=t>=.74&&t<2.53;plot(objects.mark,K.foe.position);objects.mark.scale.setScalar(.85);
   for(const h of [.82,1.52,2.22])if(ev(h)){flash(prey,s,.9,.19);spray(prey,s,22,.17,{spd:2.6});if(style===2)K.slash(prey.x,prey.z,Math.PI*.3,{r:1.1,arc:1.2,dur:.18,a:.9,pal:p})}
   objects.trail.visible=t<.74||t>=2.53&&t<3.26;objects.trail.userData.set(loc,V(0,0,t<.74?-1:1),.13,.65);
   orbTransfer(s,objects.return,ally,point(K.ally,1.10),(t-3.27)/.15);
   if(ev(3.26)){flash(ally,s,.86,.27);spray(ally,s,20,.13,{col:K.WHITE,col2:K.YEL})}
  };return q;
 }
 // X: fixed center and true timing, not a caster-to-ally beam. Three spheres originate at the hit enemy.
 let q=meta("Blood Rite","X",3.45,"Рисуется знак, вспышка позже, затем сферы.","Фиксированная зона раскрывается в момент установки. Варга может уйти. Через секунду повреждение и три сферы от жертвы к союзникам.",style===0?"Жидкий узор, кольцевые волны, три светящихся красных шарика без хвоста.":style===1?"Семиконечная печать, тонкие руны, кристаллы.":"Теневые клинья семи крыльев, в центре чистая область.");
 q.time="0,30 с каст · 1 с задержка · радиус 6 м · 3 сферы / враг, полёт 10 м/с в макете (в игре 12)";
 const center=V(0,0,1.8),pulseAt=1.30;
 q.init=()=>{
  objects={floor:group(),charge:group(),spheres:group(),target:group(),darkHalo:group()};
  objects.floor.add(richSigil(s,6));objects.charge.add(drop(s));objects.target.add(halo(s));objects.sphereList=[];
  for(let i=0;i<3;i++){let bead=riteSphere(s);objects.spheres.add(bead);objects.sphereList.push(bead);}
  let c=K.telegraph(center.x,center.z,6);objects.darkHalo.add(c);objects.darkHalo.userData.tele=c;
 };
 q.frame=(t,dt,ev)=>{
  initActors();K.hero.position.copy(center);K.foe.position.set(0,0,-1.8);K.ally.visible=true;K.ally.position.set(-4.0,0,2.5);K.face(K.hero,K.foe.position);
  if(t<.70)pose("rite",t,.3,7/16,16/24);else idle(t);
  K.hero.position.set(1.7*smooth(.32,.86,t),0,1.8+3.1*smooth(.32,.86,t));
  if(t>.65&&t<1.1)window.VargaActor?.sample("run",(t-.65)*1.6,true);
  const active=t>=.30&&t<1.88,wind=t<.30;
  plot(objects.charge,heroHand());objects.charge.visible=wind;objects.charge.scale.setScalar(.46*smooth(0,.30,t));
  objects.floor.visible=active;plot(objects.floor,center.clone().add(V(0,.046,0)));
  let u=objects.floor.children[0].material.uniforms;
  u.uA.value=active?(t<=pulseAt?lerp(.44,.95,smooth(.3,pulseAt,t)):(1-smooth(pulseAt+.13,1.88,t))*.95):0;
  u.uProgress.value=smooth(.3,pulseAt,t);u.uPulse.value=t>=pulseAt?clamp((t-pulseAt)/.44):0;
  objects.darkHalo.visible=t>=.30&&t<pulseAt;objects.darkHalo.userData.tele.setFill(.90*clamp((t-.30)/1.0));
  objects.target.visible=t>pulseAt&&t<1.68;plot(objects.target,K.foe.position);objects.target.scale.setScalar(.85);
  if(ev(pulseAt)){
   const at=point(K.foe,1.15);flash(at,s,1.65,.25);spray(at,s,45,.20,{spd:3.2});
   K.wave(center.x,center.z,.8,6,.34,.22,.8,{pal:p});
   if(style===0){let pool=K.pool(2.25,{pal:p});pool.position.copy(center).add(V(0,.047,0));pool.material.uniforms.uA.value=.23;K.fade(pool,.42,k=>{pool.material.uniforms.uA.value=.28*(1-k);});}
   else if(style===1){for(let i=0;i<7;i++){let a=i*TAU/7;flash(V(center.x+Math.sin(a)*5.15,.23,center.z+Math.cos(a)*5.15),s,.65,.25)}}
   else {for(let i=0;i<7;i++)K.slash(center.x,center.z,i*TAU/7,{r:4.0,inner:.55,arc:.45,dur:.28,a:.68,pal:p});}
  }
  for(let i=0;i<3;i++){
   let dest=i===1?point(K.hero,1.3):point(K.ally,1.3);
   const a=point(K.foe,1.3),delay=i*.055,flight=a.distanceTo(dest)/RITE_SPHERE_SPEED,pr=(t-pulseAt-delay)/flight;
   riteTransfer(objects.sphereList[i],a,dest,pr,i);
   if(ev(pulseAt+delay+flight)){flash(dest,s,.84,.21);spray(dest,s,12,.14,{col:K.WHITE,col2:K.YEL,spd:1.2})}
  }
 };return q;
}

// Contrast-first saturated, moving ribbon and blood marks, with visible silhouettes on the pale map.
const activeStyle=(s)=>colors.indexOf(s);

// Fixed 256x256 tileable turbulence atlas: billows, ridges, streaked flow and fine cells.
// All material animation is coherent UV motion. No frame-to-frame random grain.
const BLOOD_N=256;
function hash2(x,y,seed){let n=Math.imul(x+seed*19,0x9e3779b1)^Math.imul(y+seed*31,0x85ebca77);n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967295;}
function tileNoise(x,y,nx,ny,seed){x=x*nx;y=y*ny;let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
 const mod=(a,b)=>((a%b)+b)%b;const v=(a,b)=>hash2(mod(a,nx),mod(b,ny),seed);
 return lerp(lerp(v(ix,iy),v(ix+1,iy),fx),lerp(v(ix,iy+1),v(ix+1,iy+1),fx),fy);}
function fb(x,y,seed,ax=1,ay=1){let f=0,amp=.56,total=0;for(let i=0;i<5;i++){let k=4<<i;f+=tileNoise(x,y,k*ax,k*ay,seed+7*i)*amp;total+=amp;amp*=.54;}return f/total;}
const bloodTex=(()=>{
 let buf=new Uint8Array(BLOOD_N*BLOOD_N*4);
 for(let y=0;y<BLOOD_N;y++)for(let x=0;x<BLOOD_N;x++){
  const u=x/BLOOD_N,v=y/BLOOD_N,dx=fb(u,v,17),dy=fb(u,v,84);
  const a=fb(u+.16*(dx-.5),v+.16*(dy-.5),9),b=1-Math.abs(2*fb(u,v,43)-1),c=fb(u+.16*(dy-.5),v,61,1,3),d=fb(u,v,137,3,2);
  const i=(y*BLOOD_N+x)*4;buf[i]=Math.round(255*a);buf[i+1]=Math.round(255*b);buf[i+2]=Math.round(255*c);buf[i+3]=Math.round(255*d);
 }
 let t=new T.DataTexture(buf,BLOOD_N,BLOOD_N,T.RGBAFormat);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
})();
const bloodNoiseGLSL=`
uniform sampler2D uNoise;
vec4 texN(vec2 p){return texture2D(uNoise,p);}
vec2 warpN(vec2 p,float t){return texN(p+vec2(.042*t,-.027*t)).rb-.5;}
float flowN(vec2 p,float t){vec2 q=p+warpN(p*.73,t)*.36;vec4 n=texN(q+vec2(-.059*t,.026*t));return .59*n.r+.25*n.b+.16*n.a;}
float raggedN(vec2 p,float t){vec4 n=texN(p+vec2(.023*t,-.047*t));return .57*n.r+.43*n.a;}
float lineB(float d,float w){return exp(-pow(d/max(w,.0001),2.));}
`;
const noiseU={uNoise:{value:bloodTex}};

const STRIPV=`uniform vec3 uFrom,uTo;uniform float uWidth,uBend,uT,uPhase,uStyle;varying vec2 vUv;
void main(){vUv=uv;float t=uv.x;vec3 d=uTo-uFrom+vec3(.00001,0.,0.);vec3 c=mix(uFrom,uTo,t);vec3 lateral=normalize(cross(normalize(d),vec3(0.,1.,.0001)));
c+=lateral*sin(t*3.14159)*uBend;c.y+=sin(t*3.14159)*abs(uBend)*.4;
vec3 side=normalize(cross(normalize(d),normalize(cameraPosition-c)));
float w=uWidth*(uStyle<.5?(.11+.89*pow(max(0.,sin(3.14159*t)),.74)):uStyle<1.5?(.42+.58*pow(max(0.,sin(3.14159*t)),.32)):(.08+.92*pow(max(0.,sin(3.14159*t)),.98)));
c+=side*((uv.y-.5)*w+sin(t*12.566-uT*6.+uPhase)*uWidth*(uStyle<.5?.13:uStyle<1.5?.035:.23)*sin(t*3.14159));gl_Position=projectionMatrix*viewMatrix*vec4(c,1.);}`;
const STRIPF=`uniform float uT,uAlpha,uStyle,uHeal,uPhase; ${K.GLSL.PALU} varying vec2 vUv;
${bloodNoiseGLSL}
void main(){
 float x=vUv.x,y=(vUv.y-.5)*2.,t=uT+uPhase*.41;
 vec2 p=vec2(x*2.35,y*.46);
 vec4 d=texN(p*.57+vec2(-t*.21,t*.03));
 float cShift=(d.r-.5)*.81+sin(x*14.-t*9.)*.14;
 float warped=y-cShift*sin(x*3.14159);
 float f=flowN(vec2(x*1.72-t*.36,warped*.43),t);
 float adv=raggedN(vec2(x*2.8-t*.48,warped*.9+uPhase*.13),t);
 float spine=lineB(warped,.21+.16*d.b);
 float rim=lineB(abs(warped)-(.37+.17*d.r),.23);
 float wobble=sin(x*26.-t*11.+d.b*6.28);
 float tendril=lineB(warped-(d.b-.50)*.5-.24*wobble,.078+.045*d.r);
 float fade=smoothstep(0.,.20,x)*smoothstep(1.,.945,x);
 float grain=smoothstep(.22,.74,f)*(.5+.5*adv);
 float mass=exp(-pow(warped/(.66+.26*d.r),2.))*smoothstep(.15,.55,f);
 float alpha=(.83*mass+.36*rim*grain+.49*tendril)*fade*uAlpha;
 vec3 c=mix(uDark,uEdge,.36+.45*grain);
 c=mix(c,uMid,clamp(.65*spine+.64*tendril+.46*rim*adv,0.,1.));
 c=mix(c,uYel,clamp((spine*.33+tendril*.65)*smoothstep(.25,.68,adv),0.,1.));
 c=mix(c,uCore,spine*pow(adv,3.)*uHeal*.60);
 gl_FragColor=vec4(c,clamp(alpha,0.,.94));
 ${K.GLSL.END}`;
function richRibbon(s){
 let mat=K.mat(STRIPV,STRIPF,{uFrom:{value:V()},uTo:{value:V()},uWidth:{value:.5},uBend:{value:0},uAlpha:{value:0},uT:{value:0},uStyle:{value:activeStyle(s)},uHeal:{value:0},uPhase:{value:0},...noiseU},{additive:false,pal:s.pal,side:T.DoubleSide});
 let m=new T.Mesh(new T.PlaneGeometry(1,1,40,2),mat);m.frustumCulled=false;m.renderOrder=8;
 m.set=(a,b,w,bend,alpha,t,heal=false,phase=0)=>{let u=mat.uniforms;u.uFrom.value.copy(a);u.uTo.value.copy(b);u.uWidth.value=w;u.uBend.value=bend;u.uAlpha.value=alpha;u.uT.value=t;u.uHeal.value=heal?1:0;u.uPhase.value=phase;m.visible=alpha>.01&&a.distanceTo(b)>.04;};return m;
}
const RICHF=`uniform float uA,uProgress,uPulse,uStyle,uTime; ${K.GLSL.PALU} varying vec3 vL;
${bloodNoiseGLSL}
void main(){
 vec2 p=vL.xz;float r=length(p),a=atan(p.y,p.x),t=uTime;
 float reveal=smoothstep(.0,.13,uProgress*1.13-r);
 float radiusMask=smoothstep(1.015,.975,r);
 vec2 warped=p+warpN(p*.86+vec2(.5),t)*.14;
 float body=flowN(warped*.92+vec2(.32),t);
 float fine=raggedN(warped*2.3+vec2(.5),t);
 float turb=(body-.50)*.20+(fine-.5)*.075;
 float rimR=.89+turb+.025*sin(a*7.+t*.6);
 float rim1=lineB(r-rimR,.060+.032*body);
 float rim2=lineB(r-rimR+.052+.024*sin(a*11.-t*.8),.025+.015*fine);
 float edge=lineB(r-.967,.009);
 float angle=a+2.25*log(max(.055,r))+t*.46+(body-.5)*1.5;
 float curled=abs(sin(angle*4.0));
 float veins=lineB(curled,.15+.17*fine)*smoothstep(.13,.33,r)*smoothstep(.98,.77,r);
 float veinGlow=lineB(curled,.31+.19*fine)*smoothstep(.19,.32,r)*smoothstep(.97,.72,r)*smoothstep(.27,.63,body);
 float branch=lineB(abs(sin(angle*8.+r*16.+t*.32)),.075+.09*fine)*smoothstep(.40,.64,r)*smoothstep(.95,.83,r)*smoothstep(.36,.65,fine);
 float crest=smoothstep(.41,.70,body)*rim1;
 float wash=smoothstep(.94,.59,r)*smoothstep(.32,.68,body)*.22;
 float stroke=(rim1*.68+rim2*.80+veins*.87+branch*.51+edge*.44)*(.55+.45*fine);
 float core=rim2*crest*.92+veins*pow(fine,2.)*.67+branch*.35;
 float burst=lineB(r-(.06+.93*uPulse)+(body-.50)*.12,.06+.045*fine)
   *step(.001,uPulse)*(1.-smoothstep(.57,1.,uPulse));
 float trail=lineB(r-(.03+.93*uPulse),.14)*(1.-uPulse)*step(.001,uPulse)*.28;
 float dark=rim1*.66+stroke*.28+wash+trail+veinGlow*.28;
 vec3 c=mix(uDark,uEdge,.22+.38*body);
 c=mix(c,uMid,clamp(stroke*.95+burst*.9+veinGlow*.33,0.,1.));
 c=mix(c,uYel,clamp(core*.56+burst*.52,0.,1.));
 c=mix(c,uCore,burst*crest*.35);
 float alpha=radiusMask*reveal*clamp((dark+stroke*.68+burst*.88)*uA,0.,.9);
 gl_FragColor=vec4(c,alpha);
 ${K.GLSL.END}`;
function richSigil(s,r){let m=K.floorMesh(RICHF,1,{uA:{value:0},uProgress:{value:0},uPulse:{value:0},uStyle:{value:activeStyle(s)},...noiseU},{additive:false,pal:s.pal,order:3});m.scale.setScalar(r);m.position.y=.05;return m;}
const PULSEF=`uniform float uAge,uMode,uTime; ${K.GLSL.PALU} varying vec3 vL;
${bloodNoiseGLSL}
void main(){
 vec2 p=vL.xz;float r=length(p),a=atan(p.y,p.x),k=uAge,t=uTime;
 float f=flowN(p*1.4+vec2(.18),t+k*.7),n=raggedN(p*3.3+vec2(.8),t);
 float wave=.09+.84*(1.-pow(1.-k,2.4));
 float jag=(f-.5)*(.14+.07*k)+.04*sin(a*9.+f*6.28);
 float edge=lineB(r-wave+jag,.035+.027*n);
 float follow=lineB(r-wave*.83+jag,.095+.04*f);
 float angle=a+(f-.5)*1.62;
 float fragments=pow(abs(sin(angle*6.+n*5.)),2.8)*smoothstep(.30,.70,n);
 float filaments=fragments*smoothstep(.05,.20,r)*smoothstep(wave+.10,wave-.15,r);
 float splash=filaments*.43+edge*.85+follow*.46;
 float dark=follow*.75+filaments*.36+exp(-r*r*5.)*(1.-k)*.26;
 vec3 c=mix(uDark,uEdge,.50+.24*f);
 c=mix(c,uMid,smoothstep(.06,.73,splash));c=mix(c,uYel,edge*pow(f,.8)*.72);
 c=mix(c,uCore,edge*pow(n,5.)*.50);
 float fall=1.-smoothstep(.30,1.,k);
 gl_FragColor=vec4(c,clamp((dark+splash*.70)*fall*smoothstep(1.03,.96,r),0.,.96));
 ${K.GLSL.END}`;
function richPulse(s){let m=K.floorMesh(PULSEF,1,{uAge:{value:1},uMode:{value:activeStyle(s)},...noiseU},{additive:false,pal:s.pal,order:5});
m.set=(p,age,r)=>{m.visible=age>=0&&age<1;m.position.set(p.x,.10,p.z);m.scale.setScalar(r);m.material.uniforms.uAge.value=clamp(age);};return m;}
const richShard=new T.OctahedronGeometry(1,0);richShard.shared=true;
const richBead=new T.LatheGeometry([new T.Vector2(0,-.84),new T.Vector2(.45,-.66),new T.Vector2(.67,-.28),new T.Vector2(.66,.04),new T.Vector2(.42,.43),new T.Vector2(.16,.78),new T.Vector2(0,1.08)],16);richBead.shared=true;
function richParticles(s,count){
 let st=activeStyle(s),m=st===0?new T.MeshStandardMaterial({color:'#ffffff',roughness:.18,metalness:.035,emissive:new T.Color('#6b0721'),emissiveIntensity:.09}):new T.MeshBasicMaterial({color:'#ffffff',toneMapped:false});
 let inst=new T.InstancedMesh(st===0?richBead:richShard,m,count);inst.frustumCulled=false;inst.renderOrder=8;
 let d=new T.Object3D(),shades=[s.pal.deep,s.pal.main,s.pal.yel||s.pal.hot,s.pal.hot].map(c=>new T.Color(c));
 for(let i=0;i<count;i++)inst.setColorAt(i,shades[i%23===0?3:i%11===0?2:i%2]);inst.count=0;
 function set(i,p,k,stretch,rot){d.position.copy(p);d.scale.set(k*.62,k*stretch*.58,k*.62);d.rotation.set(rot*.7,rot,rot*.36);d.updateMatrix();inst.setMatrixAt(i,d.matrix);}
 inst.orbit=(p,t,r,h,f,n=count)=>{inst.count=n;inst.visible=f>.01;for(let i=0;i<n;i++){let a=i*2.399963+t*(i%2?1.9:-1.4),k=(i*.61803398875+t*.45)%1,rr=r*(.84+.16*Math.sin(i*4.+t*2.));let q=p.clone().add(V(Math.cos(a)*rr,h*(.12+k*.88),Math.sin(a)*rr));set(i,q,(.036+.06*(i%4)/3)*f*(.48+.52*Math.sin(Math.PI*k)),st===0?1.7:2.6,a+t*3);}inst.instanceMatrix.needsUpdate=true;};
 inst.burst=(p,age,r,f=1)=>{inst.count=count;inst.visible=age>=0&&age<1;let k=clamp(age);for(let i=0;i<count;i++){let a=i*2.399963,v=.35+.65*(i*.61803398875%1),d=r*v*(1-(1-k)**2);let q=p.clone().add(V(d*Math.cos(a),.18+Math.sin(k*Math.PI)*(i%3===0?1.45:.58)*v,d*Math.sin(a)));set(i,q,(.030+.061*(i%5)/4)*(1-k)**.6*f,st===0?1.8:3,a+k*6);}inst.instanceMatrix.needsUpdate=true;};return inst;
}

const MISTV=`varying vec2 vUv;uniform float uSize;
void main(){vUv=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);gl_Position=projectionMatrix*(c+vec4(position.xy*uSize,0.,0.));}`;
const MISTF=`uniform float uTime,uAge,uAlpha,uSpin,uSeed; ${K.GLSL.PALU} varying vec2 vUv;
${bloodNoiseGLSL}
void main(){vec2 p=(vUv-.5)*2.;float r=length(p),a=atan(p.y,p.x),t=uTime;
 float spin=a+uSpin+log(max(.06,r))*1.65;vec2 q=vec2(cos(spin),sin(spin))*r*1.5;
 float f=flowN(q+vec2(uSeed*.15,-t*.073),t),n=raggedN(q*1.4+vec2(.5,t*.05),t);
 float outer=smoothstep(1.0,.48,r),inner=smoothstep(.10,.38,r);
 float wisps=outer*inner*pow(abs(sin(spin*2.+f*4.5)),2.3)*smoothstep(.23,.66,f);
 float tendrils=lineB(abs(sin(spin*3.+f*2.3)),.19)*outer*inner*smoothstep(.30,.68,n);
 float ring=lineB(r-.52+(f-.5)*.28,.13+.06*f)*smoothstep(.28,.62,n);
 float core=exp(-r*r*12.)*.68;
 float v=wisps*.85+tendrils*.89+ring*.5+core*.58;
 vec3 c=mix(uDark,uEdge,.40+.40*f);c=mix(c,uMid,smoothstep(.10,.66,v));
 c=mix(c,uYel,clamp(tendrils*.64+ring*.38+core*.7,0.,1.));
 c=mix(c,uCore,core*pow(n,2.)*.43);
 gl_FragColor=vec4(c,clamp((v*.85+wisps*.30)*uAlpha,0.,.96));
 ${K.GLSL.END}`;
function richHalo(s){
 let g=new T.Group();
 const m=K.timed(K.mat(MISTV,MISTF,{...noiseU,uSize:{value:1},uAge:{value:0},uAlpha:{value:0},uSpin:{value:0}},{additive:false,pal:s.pal,side:T.DoubleSide}));
 const w=new T.Mesh(new T.PlaneGeometry(2,2),m);w.frustumCulled=false;w.renderOrder=7;g.add(w);
 const glow=K.sprite(s.pal.main);glow.material.opacity=.30;g.add(glow);
 g.set=(p,r,t,a)=>{g.visible=a>.01;g.position.copy(p);m.uniforms.uSize.value=r*.83*(.78+.22*a);m.uniforms.uSpin.value=t*2.1;m.uniforms.uAlpha.value=a;m.uniforms.uAge.value=t;
  glow.scale.setScalar(r*.80);glow.material.opacity=a*.32;};
 return g;
}

const AURAV=`uniform float uTime,uAlpha;uniform sampler2D uNoise;varying vec2 vP;varying float vBand;varying float vHeight;
void main(){
 vec3 p=position;float r=length(p.xz),a=atan(p.z,p.x);
 float k=clamp((r-.77)/.57,0.,1.);float envelope=sin(k*3.14159265);
 float phase=a-uTime*1.12;
 vec2 q=vec2(cos(phase),sin(phase))*.54+vec2(.5)+vec2(k*.28,-k*.14);
 float n=texture2D(uNoise,q).r;
 float wave=.5+.5*sin(a*3.-uTime*4.3+(n-.5)*2.1);
 float swell=.5+.5*sin(a*6.-uTime*6.4+n*2.7);
 float crest=.065+.40*pow(wave,1.55)+.095*swell+.085*(n-.5);
 p.y+=pow(max(envelope,0.),1.8)*crest*uAlpha;
 p.xz*=1.+.060*envelope*sin(a*5.-uTime*3.9)+.044*envelope*(n-.5);
 vP=position.xz;vBand=k;vHeight=p.y;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const AURAF=`uniform float uTime,uAlpha,uAge; ${K.GLSL.PALU} varying vec2 vP;varying float vBand;varying float vHeight;
${bloodNoiseGLSL}
void main(){
 float a=atan(vP.y,vP.x),k=vBand,t=uTime;
 float phase=a-t*1.12;
 vec2 turn=vec2(cos(phase),sin(phase));
 vec2 uv=turn*1.16+vec2(.52)+vec2(k*.71,-k*.45);
 float flow=flowN(uv,t),n=raggedN(uv*1.7,t);
 float water=.5+.5*sin(a*3.-t*4.3+(flow-.5)*2.1);
 float foam=.5+.5*sin(a*8.-t*7.+flow*7.);
 float inside=smoothstep(.02,.20,k)*(1.-smoothstep(.76,.985,k));
 float waveCenter=.50+(flow-.5)*.24+.055*sin(a*5.-t*3.7);
 float ridge=lineB(k-waveCenter,.115+.025*n);
 float curl=lineB(k-waveCenter-.10-.06*sin(a*6.-t*5.+n*5.),.047+.03*flow);
 float vein=lineB(k-.29-(flow-.5)*.33,.034+.025*n)*(.60+.40*foam);
 float plasma=smoothstep(.34,.66,flow)*(.48+.52*n);
 float bright=clamp(ridge*.65+curl*.55+vein*.51,0.,1.);
 vec3 c=mix(uDark,uEdge,.38+.39*plasma);
 c=mix(c,uMid,clamp(.12+.62*bright+.13*water+.12*plasma,0.,1.));
 c=mix(c,uYel,clamp(curl*.28+ridge*.11*plasma+vein*.16,0.,1.));
 c=mix(c,uCore,pow(foam*n,4.)*curl*.36);
 float opacity=inside*(.68+.21*plasma+bright*.15)*uAlpha;
 gl_FragColor=vec4(c,clamp(opacity,0.,.96));
 ${K.GLSL.END}`;
function bloodAura(s){
 const geo=new T.RingGeometry(.77,1.34,112,11).rotateX(-Math.PI/2);
 const mat=K.timed(K.mat(AURAV,AURAF,{...noiseU,uAlpha:{value:0},uAge:{value:0}},{additive:false,pal:s.pal,side:T.DoubleSide}));
 const m=new T.Mesh(geo,mat);m.renderOrder=4;m.position.y=.075;m.frustumCulled=false;
 m.set=(age)=>{const a=age<0||age>=3?0:smooth(0,.15,age)*(1-smooth(2.73,3.,age));m.visible=a>.005;mat.uniforms.uAlpha.value=a;mat.uniforms.uAge.value=clamp(age/3);};
 return m;
}

function makeRich(s,kind){
 const layer=K.hold(new T.Group()),st=activeStyle(s);
 const ribbons=Array.from({length:6},()=>richRibbon(s)),pulses=Array.from({length:4},()=>richPulse(s)),dust=Array.from({length:3},()=>richParticles(s,32)),halos=Array.from({length:3},()=>richHalo(s));
 const runes=K.runes(1,{n:st===1?14:9,pal:s.pal});K.under(runes,.55);layer.add(...ribbons,...pulses,...dust,...halos,runes);
 function ray(i,a,b,w,bend,alpha,t,heal=false,phase=0){ribbons[i].set(a,b,w,bend,alpha,t,heal,phase);}
 function hit(i,p,age,r){pulses[i].set(p,age,r);dust[i%3].burst(p.clone().setY(.17),age,r*1.07,1.18);}
 function charge(p,t,end,r){if(t>=end)return;let a=smooth(0,end,t);halos[0].set(p,r,t,a);dust[0].orbit(p.clone().add(V(0,-.24,0)),t,.60*r,.58*r,a,15);}
 function follow(i,a,b,k,w,t,heal=false){if(k<0||k>1)return;let q=Math.max(0,k-.30),start=a.clone().lerp(b,q),head=a.clone().lerp(b,k);start.y+=Math.sin(q*Math.PI)*.45;head.y+=Math.sin(k*Math.PI)*.45;
 ray(i,start,head,w,st===2?.18:st===0?.12:0,1,t,heal,i*1.9);halos[(i+1)%3].set(head,.34,t,1);}
 function rune(p,r,a,t){runes.visible=a>.01;runes.position.set(p.x,.105,p.z);runes.scale.setScalar(r);runes.material.uniforms.uA.value=.83*a;runes.material.uniforms.uOn.value=1;runes.material.uniforms.uRot.value=t*(st===1?.40:1.05);}
 return (t,dt,ev)=>{
 for(const o of layer.children)o.visible=false;
 if(kind==='rite'){
   let center=V(0,0,1.8),damage=1.30,at=point(K.foe,1.30);charge(heroHand(),t,.30,1.1);
   if(t>=.30&&t<1.88){let build=smooth(.30,1.16,t),a=(.12+.88*build)*(1-smooth(1.50,1.88,t));dust[0].orbit(center,t,5.08,1.28,a,32);dust[1].orbit(center,t,st===1?3.35:4.17,.60,a*.84,24);rune(center,5.82,a*.35,t);
    for(let j=0;j<6;j++){let q=j*TAU/6+(st===1?0:.18*Math.sin(t*2));let p=center.clone().add(V(Math.cos(q)*5.31,.15,Math.sin(q)*5.31)),b=center.clone().add(V(Math.cos(q+.19)*4.6,.36+build*1.23,Math.sin(q+.19)*4.6));ray(j,p,b,st===1?.17+.12*build:.38+.14*build,st===2?.61:st===1?.04:.26,a*.86,t,false,j);}
   }
   if(t>=damage&&t<damage+.56){hit(0,center,(t-damage)/.56,5.83);hit(1,at,(t-damage)/.42,1.58);}
   for(let i=0;i<3;i++){let b=i===1?point(K.hero,1.3):point(K.ally,1.3),delay=i*.055,L=at.distanceTo(b)/RITE_SPHERE_SPEED;let age=(t-damage-delay-L)/.35;if(age>=0&&age<1)pulses[i+1].set(b,age,.85);}
   return;
 }
 if(kind==='orb'||kind==='wound'){
   let heavy=kind==='wound',cast=heavy?.4:.35,h=cast+7/(heavy?34:30),a=V(0,1.45,3.45),b=point(K.foe,1.3);
   charge(heroHand(),t,cast,heavy?1.0:.80);
   if(t>=cast&&t<h){let k=clamp((t-cast)/(h-cast)),head=a.clone().lerp(b,k),back=a.clone().lerp(b,Math.max(0,k-.24));ray(0,back,head,heavy?.69:.52,st===2?.40:st===1?0:.12,1,t);ray(1,back,head,st===1?.13:.20,st===1?-.18:st===2?-.67:-.24,.93,t,false,1.5);ray(2,back,head,st===1?.13:.20,st===1?.18:st===2?.67:.31,.83,t,false,3);dust[0].orbit(head,t,.34,.4,.85,11);halos[0].set(head,heavy?.68:.52,t,1);}
   if(t>=h&&t<h+.44)hit(0,b,(t-h)/.44,heavy?1.85:1.22);
   if(heavy&&t>=h&&t<h+.25)halos[1].set(b,.62,t,1-smooth(h+.08,h+.25,t));
   return;
 }
 if(kind==='vein'){
   let a=point(K.hero,1.25),b=point(K.ally,1.16);charge(heroHand(true),t,.30,.77);
   if(t>=.30&&t<3.30){let f=smooth(.30,.43,t)*(1-smooth(3.18,3.30,t)),e=a.clone().lerp(b,smooth(.30,.43,t));ray(0,a,e,st===1?.28:.48,st===1?.05:.35,f,t);ray(1,a,e,st===1?.16:.26,st===1?-.24:-.56,f*.9,t,true,2);ray(2,a,e,st===1?.16:.22,st===1?.24:st===2?.73:.48,f*.86,t,true,4);halos[1].set(b,.98,t,f);dust[1].orbit(b.clone().setY(.2),t,.79,1.2,f,15);if(t>=.89)follow(3,a,b,(t-.89)%.8/.34,.43,t,true);}
   for(let h of [.43,1.23,2.03,2.83])if(t>=h&&t<h+.32)hit(0,b,(t-h)/.32,1.02);return;
 }
 if(kind==='possess'||kind==='ex'){
   let entry=.60,exit=entry+(kind==='ex'?1.5:.6),at=point(K.foe,1.10);charge(heroHand(),t,.30,.9);
   if(t>=.30&&t<entry){let k=(t-.3)/.3,head=point(K.hero,1.2),tail=V(0,1.1,4).lerp(head,Math.max(0,k-.28));ray(0,tail,head,1.08,st===2?.62:.34,1,t);ray(1,tail,head,.51,-.64,.95,t,false,2);dust[0].orbit(head,t,.62,.65,.98,18);}
   if(t>=entry&&t<exit){let a=smooth(entry,entry+.10,t);halos[1].set(at,1.16,t,a);dust[1].orbit(K.foe.position,t,1.04,1.59,a,22);rune(at,1.29,a,t*2);
     for(let i=0;i<3;i++){let q=t*4+i*TAU/3,p=at.clone().add(V(Math.cos(q)*.9,-.62,Math.sin(q)*.9)),b=at.clone().add(V(Math.cos(q+1.7)*.66,.60,Math.sin(q+1.7)*.66));ray(i,p,b,.48,st===2?.46:.24,a,t,false,i*2);}
   }
   if(t>=entry&&t<entry+.42)hit(0,at,(t-entry)/.42,1.75);if(t>=exit&&t<exit+.42){hit(1,at,(t-exit)/.42,1.85);ray(3,at,point(K.hero,1.25),.88,.26,1-smooth(exit+.12,exit+.42,t),t);}return;
 }
 if(kind==='pact'){
   let a=point(K.ally,1.2),b=point(K.foe,1.2);charge(heroHand(),t,.22,.8);
   if(t<2.5){let f=smooth(0,.16,t)*(1-smooth(2.18,2.5,t));halos[1].set(a,1.25,t,f);dust[1].orbit(K.ally.position,t,.97,1.45,f,19);rune(a,1.15,f,t);}
   if(t>=.76&&t<1.2)hit(0,a,(t-.76)/.44,1.42);follow(0,a,b,(t-.76)/.35,.51,t);follow(1,a,point(K.hero,1.1),(t-.76)/.48,.46,t,true);return;
 }
 if(kind==='bat'){
   let prey=point(K.foe,1.7),ally=point(K.ally,1.7),p=window.VargaBat?.root.position.clone()??point(K.hero,1.7);charge(heroHand(),t,.22,.78);
   if(t<.74||t>=2.53&&t<3.26){let d=t<.74?prey.clone().sub(point(K.hero,1.7)).normalize():ally.clone().sub(prey).normalize(),tail=p.clone().addScaledVector(d,-.98);ray(0,tail,p,.55,.21,.83,t,t>=2.53);ray(1,tail,p,.26,-.38,.88,t,t>=2.53,2.2);}
   if(t>=.74&&t<2.53){halos[1].set(point(K.foe,1.15),.88,t,1);dust[1].orbit(K.foe.position,t,.88,1.12,.8,15);}
   for(let h of [.82,1.52,2.22])if(t>=h&&t<h+.35)hit(0,prey,(t-h)/.35,1.32);if(t>=3.26&&t<3.60)hit(1,ally,(t-3.26)/.34,1.08);
 }
 };
}

for(const s of colors.slice(0,1)){
 let takes={};
 for(const kind of ["rite","orb","vein","possess","ex","pact","wound","bat"]) {
  const t=ability(s,s.id,kind); const frame=t.frame,init=t.init; let rich;
  t.init=()=>{if(window.VargaBat)window.VargaBat.root.visible=false;init();rich=makeRich(s,kind);};
  t.frame=(time,dt,ev)=>{if(kind!=="bat"&&window.VargaBat)window.VargaBat.root.visible=false;frame(time,dt,ev);rich(time,dt,ev);};
  takes[kind]=t;
 }
 K.kit(s.id,{name:"Varga · A / v5",body:s.body,pal:s.pal,note:"Живая кровь: четыре канала бесшовного шума, потоки и прожилки на деформированных UV, мелкие объёмные капли, цельный обод раны на E с волновой деформацией, без отдельного возврата HP на ЛКМ. Масштаб, события и тайминги игры сохранены. Схема телеграфа отделена от магии.",takes});
}
})();
