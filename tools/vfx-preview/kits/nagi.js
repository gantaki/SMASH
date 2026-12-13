// Zari · Needlework. The same keyed timeline drives scrubbing, the kit loop and film capture.
// Metres along +X, with the whole setup turned for the other two directions.
(() => {
if (!K.Silk) return;
const { THREE:T, V, TAU, clamp01:sat } = K;
const cast = .3, speed = 32, start = -4.9, victim = 2.9, pin = victim+2;
const hit = cast+(victim-start)/speed;
const smooth = (a,b,t) => { const x=sat((t-a)/(b-a)); return x*x*(3-2*x); };
const gold = 0xffb935, black = 0x23162c, rose = 0xde0b50, ivory = 0xfff1dc;
function group(parent,x=0,y=0,z=0) {
  const o = new T.Group(); parent.add(o); o.position.set(x,y,z); return o;
}
function mesh(parent,geo,mat,x=0,y=0,z=0) {
  const o = new T.Mesh(geo,mat); parent.add(o); o.position.set(x,y,z); return o;
}
const enamel = color => new T.MeshStandardMaterial({color,roughness:.38,metalness:color===gold?.34:.06});
function oval(p,c,x,y,z,a,b,d=a) {
  const m=mesh(p,new T.SphereGeometry(1,20,14),enamel(c),x,y,z); m.scale.set(a,b,d); return m;
}
function cone(p,c,y,a,b,h) { return mesh(p,new T.CylinderGeometry(a,b,h,32),enamel(c),0,y); }
function floorRing(p,r,w,c,y=.024) {
  return mesh(p,new T.RingGeometry(r-w,r,80).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:c}),0,y);
}
function base(p,c) {
  floorRing(p,.75,.042,c);
  const shadow = mesh(p,new T.PlaneGeometry(2.7,2).rotateX(-Math.PI/2),K.mat(K.GLSL.LOCAL_VERT,`
  varying vec2 vUv;
  void main(){float r=length(vUv-.5)*2.; gl_FragColor=vec4(.13,.045,.08,.56*pow(max(0.,1.-r*r),3.));}`,{},{additive:false}),.14,.013,-.09);
  shadow.renderOrder=-2;
}
// Small articulated dress form for the preview. Only the cast hand leads the needle.
function figures(root) {
  const doll=group(root,start), body=group(doll,0,.8), head=group(body,0,.89), arm=group(body,.015,.42,.235);
  base(doll,0x54ddff);
  for(const side of [-1,1]) {
    const leg=group(doll,side*.13,0,side*.145);
    cone(leg,black,.33,.085,.07,.54);
    oval(leg,black,.05,.08,0,.16,.08,.085);
    cone(leg,gold,.285,.089,.089,.037);
  }
  cone(doll,black,.6,.23,.57,.48); cone(doll,gold,.39,.555,.568,.025);
  cone(doll,rose,.705,.155,.54,.44);
  for(let i=0;i<12;i++) {
    const pleat=group(doll); pleat.rotation.y=TAU*i/12;
    oval(pleat,i%2?0x99113f:rose,.364,.694,0,.055,.29,.12).rotation.z=.71;
    oval(pleat,gold,.557,.51,0,.024,.037,.024);
  }
  cone(body,black,.24,.265,.145,.44); cone(body,gold,.095,.193,.186,.04);
  oval(body,rose,.154,.255,0,.118,.206,.15);
  cone(body,gold,.478,.34,.184,.13); cone(body,black,.52,.39,.204,.16);
  const bow=group(body,-.23,.11);
  for(const side of [-1,1]) {
    oval(bow,rose,-.11,.08,.16*side,.125,.135,.217).rotation.x=side*-.35;
    oval(bow,0xc10843,-.28,-.065,side*.14,.37,.076,.114).rotation.z=.42;
  }
  oval(bow,gold,-.18,.04,0,.084,.09);
  oval(head,black,-.048,.025,0,.388,.404,.39);
  oval(head,ivory,.136,-.012,0,.284,.311,.297);
  for(const side of [-1,1]){
    oval(head,black,.38,.003,.116*side,.031,.053,.087).rotation.x=-side*.32;
    oval(head,gold,.407,.002,.116*side,.018,.037,.024);
    oval(head,gold,.112,-.145,.328*side,.04,.056);
    oval(head,ivory,.112,-.226,.328*side,.052,.069);
    oval(head,black,.068,.21,side*.217,.291,.14,.169).rotation.z=.46;
    oval(head,black,-.22,.259,.253*side,.236,.185,.182);
    oval(head,gold,-.23,.36,.304*side,.159,.047,.128).rotation.z=-.65;
  }
  oval(head,ivory,.105,.325,.074,.294,.105,.085).rotation.z=-.32;
  for(const sign of [-1,1]) oval(head,gold,.395,-.129,0,.015,.011,.068).rotation.x=sign*.54;
  for (const hand of [arm,group(body,.01,.42,-.23)]) {
    oval(hand,ivory,.097,0,0,.186,.155,.15);
    oval(hand,black,.297,0,0,.153,.08,.082);
    oval(hand,gold,.404,0,0,.031,.088);
    oval(hand,ivory,.511,0,0,.118,.064);
    if(hand!==arm)hand.rotation.z=-1.1;
  }
  const target=group(root,victim), rack=group(target);
  base(target,0xff5c51);
  cone(target,0x483344,.11,.45,.55,.21); cone(target,gold,.18,.46,.47,.04);
  cone(rack,0x54303a,.75,.092,.147,1.29);
  const disc=group(rack,0,1.24); disc.rotation.z=.83; disc.rotation.x=.79;
  const plate=(c,r,h,d)=>{ const o=cone(disc,c,h,r,r,d); return o; };
  plate(0x382435,.661,0,.267); plate(gold,.666,.115,.04);
  plate(0x62233a,.618,.14,.04); plate(0xffdca0,.49,.165,.022);
  plate(0xb72c41,.407,.18,.023); plate(0x381a32,.29,.196,.021); plate(gold,.159,.21,.03);
  for(let i=0;i<12;i++) oval(disc,gold,.565*Math.sin(i*TAU/12),.166,.565*Math.cos(i*TAU/12),.022,.016);
  return {doll,target,pose(t,angle,impact){
    const draw=smooth(0,.26,t), release=smooth(.25,.318,t), rest=smooth(.33,.76,t);
    body.rotation.z=.21*draw-.366*release+.156*rest;
    head.rotation.y=-.29+.18*draw-.18*rest;
    arm.rotation.z=-.72+1.84*draw-1.01*release-.83*rest;
    bow.rotation.z=.25*Math.sin(8*t)-.55*(release-rest);
    rack.rotation.z=-.23*Math.sin(Math.max(0,t-impact)*29)*Math.exp(-10*Math.max(0,t-impact));
    disc.rotation.z=.83-angle*.55;
  }};
}

// Each loop shows one cast. Scrubbing is deterministic, including hits and the split.
const point=(x,z=0)=>({x,z});
const mix=(a,b,k)=>point(a.x+(b.x-a.x)*k,a.z+(b.z-a.z)*k);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const at=(o,p,y=0)=>o.position.set(p.x,y,p.z);
const presets=[
  ["needle","ЛКМ","Needlework",1.2,"За иглой короткий блик. После попадания она разворачивается остриём вниз и входит в пол вертикально.","Замах 0,3 с · 32 м/с · игла в 2 м за целью."],
  ["baste","ПКМ","Unravel",1.55,"Три иглы взлетают по очереди и стягивают узор к одной точке. Второе попадание ослабляет цель.","0,3 с подготовки · 0,25 с ожидания · между иглами 0,1 с · полёт 0,2 с."],
  ["cross","EX","Cross Stitch",1.65,"Две временные иглы прошивают цель с противоположных сторон вслед за обычной иглой.","Shift + ПКМ · две дополнительные иглы в 4 м от точки прицела."],
  ["step","Space","Slip Stitch",1.95,"Zari уходит в петлю и появляется у поставленной иглы. Нить ловит пересекающую её цель и рвётся.","Скачок до 7 м за 0,2 с · нить живёт до 1,5 с."],
  ["knot","Q","Tight Knot",2.25,"При блоке две петли связывают Zari с нападающим. Она отходит, узел затягивается и обрывается.","Стойка до 0,8 с · связь до 2 с · разрыв при растяжении на 2 м."],
  ["seam","E","Sealed Lips",2.55,"Нить огибает две иглы. При стягивании шов накладывает немоту и тянет ослабленную цель к первой точке.","Замах 0,2 с · стягивание через 1,5 с · притяжение до 3 м."],
  ["spool","R","Shuttle",2.85,"Челнок разделяет выстрел на две иглы. Затем показан возврат игл после ПКМ по тем же путям.","Дальность до 9 м · челнок стоит 6 с · обратный ход через 0,5 с."],
  ["cut","X","Embroidery",2.91,"Четыре прокола складываются в бант. Ленты натягиваются по контуру, затем сходятся в двойном стежке. Урон проходит только по линиям.","Точка каждые 0,4 с · замыкание за 1,6 с · удар ещё через 0,5 с."]
];

function stage(root,id){
  const {doll,target,pose}=figures(root);
  const silk=new K.Silk(root);
  const shuttle=group(root);
  cone(shuttle,gold,.78,.149,.035,1.57);
  const eye=mesh(shuttle,new T.TorusGeometry(.24,.078,12,32),enamel(gold),0,K.Silk.shuttle);
  eye.scale.y=1.75; eye.rotation.x=-.42;
  mesh(shuttle,new T.TorusGeometry(.28,.047,12,32),enamel(rose),.25,1.92).rotation.x=1.1;
  const rings=Array.from({length:8},()=>floorRing(root,.39,.034,0x68e0ff));
  let used;
  const socket=p=>at(rings[used++],p,.026);
  const pinAt=(p,age=Infinity)=>{socket(p);silk.pin(p,age)};
  function shot(a,b,k,y=1.32,accent=0){
    const L=dist(a,b);
    silk.needle(mix(a,b,k),y,(b.x-a.x)/L,(b.z-a.z)/L,k*L,0,1,accent);
  }
  return (t,angle=0,viaShuttle=false)=>{
    let home=point(start), foe=point(victim), damage=hit;
    root.rotation.y=angle;
    silk.begin(t);
    used=0; shuttle.visible=false; doll.scale.setScalar(1);
    const pulse=(p,time,size=2)=>{
      const u=(t-time)/.32, center=point(p.x,p.z+.48);
      silk.burst(center,1.42,t-time,.55*size);
      if(u>=0&&u<1)silk.mark("hit",center,1.42,size,u,1-smooth(.46,1,u));
    };
    const wind=(p,k,diameter=2)=>silk.mark("wind",p,1.34,diameter,k,.55+.45*k);
    const windup=(end=.3)=>{
      const hand=point(home.x+.56,home.z);
      if(t<end)wind(hand,t/end);
      silk.burst(hand,1.34,t-end,.72);
    };
    const seam=(a,b,k,w=.9,alpha=1)=>silk.thread(a,b,w,k,alpha);
    const recall=(p,q,fire,back=false)=>{
      const age=t-fire, k=sat(age/.2), L=dist(p,q);
      if(age>=.2){if(back){pinAt(q);silk.burst(q,.09,age-.2,.77)}return}
      const rise=back?smooth(-.35,0,age):smooth(-.25,0,age);
      const settle=back?1-smooth(-.5,-.35,age):0;
      const dive=back?smooth(.6,1,k):0;
      const turn=back?smooth(.33,.77,k):0;
      const y=K.Silk.base+1.03*(rise+settle)*(1-dive)+.24*Math.sin(k*Math.PI);
      if(age<0)socket(p);
      silk.burst(p,1.53,age,.66);
      silk.needle(mix(p,q,k),y,(q.x-p.x)/L,(q.z-p.z)/L,L*k,
        Math.PI*.5*(1-(rise+settle)*(1-turn)),1,back?0:1);
    };
    if(id==="needle"){
      windup();
      if(t>=cast&&t<hit)shot(home,foe,(t-cast)/(hit-cast));
      if(t>=hit){
        const age=t-hit;
        if(age<.075){
          const k=smooth(0,.075,age);
          silk.needle(point(victim+2*k),1.32-.05*k,1,0,0,Math.PI*.5*k);
        }else pinAt(point(pin),age-.075);
        pulse(foe,hit);
      }
    }else if(id==="baste"||id==="cross"){
      const ex=id==="cross";
      foe=point(.9);damage=.75;windup();
      const points=ex?[point(-2.6,1.2),point(.9,-4),point(.9,4)]:[point(4.65,-2.2),point(-2.4,-2.6),point(-1.86,2.5)];
      points.forEach((p,i)=>{
        if(t<.3){if(!ex||!i)pinAt(p);return}
        recall(p,foe,.55+i*.1);
        pulse(foe,.75+i*.1,1.47+i*.36);
      });
    }else if(id==="step"){
      const a=point(-3.45),b=point(3.45);
      home=t<.2?a:b;
      foe=point(0,-2.33+smooth(.49,1.56,t)*3.96);
      damage=1.02;
      doll.scale.setScalar(1-smooth(.05,.2,t)+smooth(.2,.34,t));
      pinAt(b);
      if(t>=.2)pinAt(a,t-.2);
      silk.burst(b,1.27,t-.2,1.1);
      if(t<.42)wind(home,t/.42,3.6);
      if(t>=.2&&t<damage)seam(a,b,1-(t-.2)/1.5,.8);
      pulse(foe,damage);
    }else if(id==="knot"){
      damage=1.52;foe=point(2.37);
      const k=smooth(.64,damage,t);
      home=point(-2.05-2*k);
      if(t<.55)silk.mark("knot",home,1.15,3.52,t/.55);
      if(t>.15&&t<.55)shot(foe,home,(t-.15)/.4);
      if(t>=.55&&t<damage){
        silk.thread(home,foe,.74,.69+.31*k);
        silk.mark("knot",foe,1.36,2.6-.64*k,k);
      }
      if(t>=damage)pinAt(foe,t-damage);
      silk.burst(home,1.25,t-.55,1.05);
      pulse(foe,damage,2.35);
    }else if(id==="seam"){
      windup(.2);damage=1.7;
      const a=point(3.8,-1.88),b=point(.62,-.2),c=point(-1.85,-1.24);
      home=point(-4.19,2.33-4.64*smooth(.2,1.39,t));
      foe=mix(point(1.45,-.44),a,smooth(damage,damage+.25,t));
      pinAt(b);pinAt(c);
      const post=point(-.64,-.44);
      if(viaShuttle){
        shuttle.visible=true;
        at(shuttle,post);
        silk.mark("spool",post,.09,2.53,t);
      }
      if(t>=.2&&t<damage){
        pinAt(a,t-.2);
        const path=[a,...(t>.48?[b]:[]),...(viaShuttle&&t>.82?[post]:[]),...(t>1.09?[c]:[]),home];
        for(let j=1;j<path.length;j++){
          const from=path[j-1],to=path[j];
          silk.thread(from,to,.9,(t-.2)/1.5,1,0,
            from===post?K.Silk.shuttle:undefined,to===post?K.Silk.shuttle:undefined);
        }
      }
      pulse(foe,damage,2.3);
    }else if(id==="spool"){
      const post=point(-1.43), drop=dist(home,post)/22;
      const k=sat(t/drop);
      shuttle.visible=true;at(shuttle,mix(home,post,k),.72*Math.sin(k*Math.PI));
      silk.burst(post,.18,t-drop,1.13);
      if(t>=drop)silk.mark("spool",post,.09,2.53,t);
      damage=.9;foe=point(3.03,-2.1);
      if(t>.34&&t<.64)wind(point(start+.6),(t-.34)/.3);
      const split=.64+dist(home,post)/speed;
      silk.burst(post,1.54,t-split,.85);
      if(t>=.64&&t<split)shot(home,post,(t-.64)/(split-.64));
      for(const side of [-1,1]){
        const p=point(4.86,side*.77),strike=split+dist(post,p)/speed;
        if(t>=split&&t<strike)shot(post,p,(t-split)/(strike-split));
        else if(t>=strike&&t<1.26)pinAt(p,t-strike);
        if(t>=1.26){
          const fire=1.51+(side+1)*.05;
          if(t<fire+.2)recall(p,foe,fire);
          else recall(foe,p,fire+.7,true);
          pulse(foe,fire+.2,1.76);
        }
      }
    }else{
      home=point(-4.95);damage=2.1;
      foe=point(.67,.29*(1-smooth(2.1,2.3,t)));
      const pts=[point(-2.86,-2.4),point(4.2,2.4),point(4.2,-2.4),point(-2.86,2.4)];
      if(t<1.6)wind(point(home.x+.55),t/1.6,2.6);
      const count=Math.min(4,Math.floor(t/.4));
      for(let i=0;i<count;i++){
        const p=pts[i]; pinAt(p,t-.4*(i+1));
        silk.burst(p,K.Silk.eye,t-damage,.92);
        if(t<.4*(i+1)+.31)silk.mark("spool",p,.15,1.83,t);
        if(t<damage&&(i<count-1||count===4))seam(p,pts[(i+1)%4],(t-1.6)/.5,1.1);
      }
      if(count&&count<4){
        const next=mix(pts[count-1],pts[count],t/.4-count);
        pinAt(next);
        seam(pts[count-1],next,0,1.1,.76);
      }
      pulse(foe,damage,3.12);
    }
    pose(t,angle,damage);at(doll,home);at(target,foe);
    for(let j=0;j<rings.length;j++)rings[j].visible=j<used;
    silk.end();
  };
}
const takes={};
for(const [id,slot,name,loop,neu,time] of presets){
  let draw;
  takes[id]={name,short:name,slot,loop,neu,time,summary:neu,key:slot+" · "+name,how:"code",
    cam:{pos:id==="cross"?[0,13.9,7.5]:[0,6.8,9],look:[0,.8,0]},now:"Двойной стежок",parts:"Общий с игрой шейдер шёлка.",cost:"Повторное использование материалов.",
    init(){draw=stage(K.hold(new T.Group()),id)},
    frame(t,dt,ev,angle=0,viaShuttle=false){K.hero.visible=K.foe.visible=false;draw(t,angle,viaShuttle)}
  };
}
K.kit("nagi",{name:"Zari",body:"#f23877",pal:{hot:"#fff4dc",yel:"#ffdb75",main:"#f23877",deep:"#a6104d",dark:"#300e26"},
  note:"Двойной стежок · золотая нить и малиновый шёлк. В каждой сцене показано одно применение способности на тренировочной мишени.",takes});
})();
