// The simulation owns the turn, lock and destination. Interpolation only moves the art.
import { ferro } from "@smash/content";
import * as T from "three";
import { companionOf, onField, statusOf } from "@smash/sim";
import type { ChampionFxFactory } from "../kits.ts";
import { flatMat, shader, tex } from "../kit.ts";
import { flourish } from "../Flourish.ts";
import { coreMaterial } from "./field.ts";

const ion = 0x19ffe1, copper = 0xff8835, danger = 0xff4358;
const plane = new T.PlaneGeometry();
const hoop = new T.TorusGeometry(1, .055, 5, 40);
const ball = new T.SphereGeometry(.44, 32, 20);
const shard = new T.OctahedronGeometry(1);
const plate = new T.CylinderGeometry(1, .84, .62, 6, 1, true, 0, 1.14);

// A hard ceramic rim with three cut copper vanes, counter-rotating plasma and an open hub.
const wheel = /* glsl */`
  vec2 p=(vUv-.5)*3.;
  float r=length(p), a=atan(p.y,p.x), t=a+time*9.;
  float vane=fract(t*.477465+r*.28);
  float rim=.88+.12*smoothstep(.12,.24,vane);
  float mask=smoothstep(.24,.29,r)*(1.-smoothstep(rim,rim+.04,r));
  vec3 metal=mix(vec3(.038,.06,.12),vec3(1.,.41,.13),step(.26,vane)*step(.63,r));
  metal+=vec3(.64,.41,.27)*pow(abs(sin(t+1.1)),16.)*.85;
  float hot=exp(-28.*abs(r-.46))+.65*exp(-32.*abs(r-rim))+.7*exp(-65.*abs(vane-.28));
  float tail=pow(.5+.5*cos(3.*a-15.*time+8.*r),4.)*exp(-6.*abs(r-1.08));
  vec3 rgb=metal+hot*(tint+vec3(.6))+.6*tint*step(.28,r)*step(r,.55);
  gl_FragColor=vec4(mix(tint*1.6,rgb,mask),max(mask,.87*tail+.25*exp(-4.*r))*fade);
`;

const streak = /* glsl */`
  float u=vUv.x, v=vUv.y*2.-1.;
  float s=v+.07*sin(27.*u+time*22.)*(1.-u);
  float trail=exp(-10.*abs(s))+.7*exp(-25.*abs(abs(s)-.53*u))+.23*exp(-2.6*abs(s));
  gl_FragColor=vec4(tint+.46*trail,pow(u,1.35)*trail*fade);
`;
const flux = /* glsl */`
  float u=vUv.x, v=vUv.y*2.-1.;
  float bend=sin(u*3.14159);
  float spark=sin(39.*u+time*11.)*.06+sin(72.*u-time*20.)*.034;
  float energy=0.;
  for(int i=0;i<3;i++){
    float path=bend*(sin(u*8.+time*5.+float(i)*2.094)*.58+spark);
    energy+=exp(-32.*abs(path-v))+.18*exp(-6.*abs(path-v));
  }
  float edge=exp(-80.*abs(abs(v)-.89));
  // A deeper field between the two poles keeps the hot strands legible on pale stone.
  vec3 body = mix(tint*.13, tint, min(1.,energy+edge));
  gl_FragColor=vec4(body+vec3(energy*.7),min(1.,.35+energy+.6*edge)*fade);
`;
function sheet(code:string, additive=false) {
  const uniforms={time:{value:0},tint:{value:new T.Color(ion)},fade:{value:1}};
  const mat=shader(`
    varying vec2 vUv;
    uniform float time,fade;
    uniform vec3 tint;
    void main(){
      ${code}
      #include <colorspace_fragment>
    }`,uniforms,{additive,transparent:true,side:T.DoubleSide});
  const mesh=new T.Mesh(plane,mat);
  mesh.rotation.x=-Math.PI/2;
  function set(t:number,col:T.ColorRepresentation,alpha=1){
    uniforms.time.value=t;
    uniforms.tint.value.set(col);
    uniforms.fade.value=alpha;
  }
  return {mesh,set,uniforms};
}

function strip(s:ReturnType<typeof sheet>,x:number,z:number,tx:number,tz:number,y:number,width:number){
  const length=Math.hypot(tx-x,tz-z);
  s.mesh.position.set((tx+x)/2,y,(tz+z)/2);
  s.mesh.rotation.set(-Math.PI/2,-Math.atan2(tz-z,tx-x),0,"YXZ");
  s.mesh.scale.set(length,width,1);
}
function halo(size:number){
  const sprite=new T.Sprite(new T.SpriteMaterial({map:tex().glow,color:ion,blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:.6}));
  sprite.scale.setScalar(size);
  return sprite;
}
function disc(){
  const group=new T.Group(), rim=sheet(wheel), wake=sheet(streak,true), glow=halo(2);
  group.add(rim.mesh,wake.mesh,glow);
  return {group,rim,wake,glow};
}
// Inward ripples follow the slow gradient. The bright edge marks its exact range.
const induction = /* glsl */`
  float r=length(vUv*2.-1.);
  float rim=1.-smoothstep(.978,1.,r);
  float wave=pow(.5+.5*cos(19.*r+time*3.),8.);
  float edge=smoothstep(.968,.989,r);
  gl_FragColor=vec4(tint,(.06+.18*(1.-r)+.11*wave+.75*edge)*rim*fade);
`;
function magnet(){
  const group=new T.Group(), orb=new T.Mesh(ball,coreMaterial());
  const rings=[copper,ion].map(col=>new T.Mesh(hoop,flatMat(col)));
  rings[0]!.scale.setScalar(.65);
  rings[1]!.scale.setScalar(.79);
  const field=sheet(induction);
  const cmd=ferro.companion!.command;
  if(cmd.kind==="magnet") field.mesh.scale.setScalar(2*cmd.radius);
  group.add(orb,...rings,halo(2.65),field.mesh);
  return {group,orb,rings,field};
}
function fence(){
  const group=new T.Group(), field=sheet(flux), arcs=sheet(flux,true);
  group.add(field.mesh,arcs.mesh);
  const poles=[-1,1].map(side=>{
    const pole=new T.Group(), tip=new T.Mesh(shard,flatMat(copper)), loop=new T.Mesh(hoop,flatMat(ion));
    tip.scale.set(.23,.68,.23);
    loop.scale.setScalar(.31);
    loop.rotation.x=1.32;
    pole.add(tip,loop,halo(1.25));
    pole.position.x=side;
    group.add(pole);
    return pole;
  });
  return {group,field,arcs,poles};
}
function shield(){
  const group=new T.Group();
  for(let j=0;j<4;j++){
    const shell=new T.Mesh(plate,flatMat(0x364556,{opacity:.84}));
    shell.rotation.y=j*Math.PI/2;
    for(const sign of [-1,1]){
      const edge=new T.Mesh(plate,flatMat(sign===1?ion:copper));
      edge.scale.set(sign===1?1.08:.93,.14,sign===1?1.08:.93);
      edge.position.y=.31*sign;
      shell.add(edge);
    }
    group.add(shell);
  }
  return {group};
}
type Effect={group:T.Group};
function release(effect:Effect){
  effect.group.removeFromParent();
  effect.group.traverse(o=>{
    if(o instanceof T.Mesh || o instanceof T.Sprite) o.material.dispose();
  });
}

export const ferroFx: ChampionFxFactory = kit=>{
  const live=new Map<string,Effect>(), seen=new Set<string>();
  function keep<A extends Effect>(key:string,create:()=>A):A{
    seen.add(key);
    let obj=live.get(key);
    if(!obj){
      obj=create();
      kit.group.add(obj.group);
      live.set(key,obj);
    }
    return obj as A;
  }
  function burst(x:number,z:number,heavy:boolean,reverse=false){
    flourish(kit, "ferro", x, 1.1, z, heavy ? 1.48 : .98, 0, heavy ? .31 : .22, reverse);
    kit.particles.emit(x,1,z,{n:heavy?11:5,spd:heavy?5:3,col:[.09,1,.85],col2:[1,.44,.12],life:.27,size:.22});
  }
  // A magnetic pulse that acts on bodies still reaches the exact gameplay radius.
  function pulse(x: number, z: number, radius: number, inward: boolean) {
    const field = sheet(induction);
    field.mesh.position.set(x, .09, z);
    kit.fade(field.mesh, [field.mesh.material], .38, k => {
      const spread = inward ? (1 - k * k) : (1 - (1 - k) ** 3);
      field.mesh.scale.setScalar(2 * radius * (.13 + .87 * Math.min(1, spread * 1.06)));
      field.set((inward ? 1 : -1) * k * 4, inward ? copper : ion, .95 * (1 - k ** 3));
    });
  }
  function transit(x:number,z:number,tx:number,tz:number,ex:boolean){
    const beam=sheet(streak,true);
    strip(beam,x,z,tx,tz,1.08,1.65);
    kit.fade(beam.mesh,[beam.mesh.material],.34,k=>beam.set(k,ion,1-k));
    const pieces = new T.InstancedMesh(shard, flatMat(0xffffff), 12);
    pieces.frustumCulled = false;
    const piece = new T.Object3D();
    for (let i = 0; i < pieces.count; i++) pieces.setColorAt(i, new T.Color(i % 3 ? ion : copper));
    kit.fade(pieces, [pieces.material], .37, age => {
      for (let i = 0; i < pieces.count; i++) {
        const k = Math.min(1, age * .37 / (.27 + i * .009));
        const a = i * 2.4 + k * 5, r = .95 * Math.sin(k * Math.PI);
        piece.position.set(x + (tx-x)*k + r*Math.cos(a), 1+Math.sin(a)*r, z + (tz-z)*k + r*Math.sin(a));
        piece.rotation.set(k*5,i+k*9,0);
        piece.scale.set(.12,.3,.09).multiplyScalar(1-k*k);
        piece.updateMatrix();
        pieces.setMatrixAt(i, piece.matrix);
      }
      pieces.instanceMatrix.needsUpdate = true;
    });
    if(ex){
      const mark=sheet(wheel);
      mark.mesh.position.set(x,.09,z);
      mark.mesh.scale.setScalar(3);
      kit.fade(mark.mesh,[mark.mesh.material],2,k=>mark.set(-k*.58,ion,.78*Math.min(1,(1-k)*6)));
    }
  }
  return {
    claims(e, c) {
      if (e.t === "companionLeave") {
        const pet = c.state.units.find(u => u.id === e.unit);
        return pet?.kind === "companion" && pet.def === "lodestone";
      }
      if (!("abilityId" in e) || !e.abilityId?.startsWith("ferro.")) return false;
      if (e.t === "abilityFire") return e.slot === "primary" || e.slot === "secondary" || e.slot === "ultimate";
      return e.t === "projectilePierce" || e.t === "projectileEnd" || e.t === "blink" ||
        e.t === "nova" || e.t === "puff" || e.t === "buff";
    },
    // Deflection removes the automatic return, but it is still a visible disc.
    // (A weapon somebody threw is not one: Solara's hammer.)
    head:p=>(!!p.disc && !p.disc.weapon) || !!p.abilityId?.startsWith("ferro."),
    projectile(p,x,z,dx,dz,c){
      const d=p.disc?.weapon?undefined:p.disc;
      if(!d && !p.abilityId?.startsWith("ferro."))return false;
      const t=c.time, back=d?.phase==="back", locked=d?.phase==="locked", still=locked||d?.phase==="pause";
      const fx=keep("d"+p.id,disc), col=p.abilityId==="ferro.polarity.ex"?p.visual.glow:back||locked?ion:copper;
      const size=p.radius*3.45, y=1.03+(still?.11*Math.sin(t*11):0);
      fx.rim.mesh.position.set(x,y,z);
      fx.rim.mesh.scale.setScalar(size);
      fx.rim.mesh.rotation.x=-1.45+.18*Math.sin(t*9+p.id);
      fx.rim.set(back?-t:t,col);
      fx.glow.position.set(x,y,z);
      fx.glow.material.color.set(col);
      fx.glow.material.opacity=locked?.38:.46;
      fx.glow.scale.setScalar(size*(locked?1.96:1.32));
      const len=Math.min(c.trail?.(p) ?? p.dist,back?2.1:3);
      fx.wake.mesh.visible=!still && len>0.01;
      strip(fx.wake,x-dx*len,z-dz*len,x,z,y,size*(back?1.14:.78));
      fx.wake.set(t,col);
      return true;
    },
    frame(c){
      const t=c.time;
      for(const u of c.state.units){
        if(u.kind!=="champion"||u.champion!=="ferro")continue;
        const pet=companionOf(c.state,u);
        if(pet && onField(pet) && !c.hidden.has(pet.id)){
          const m=keep("r"+pet.id,magnet), p=c.pos(pet);
          m.group.position.set(p.x,1.12+.095*Math.sin(t*5),p.z);
          m.field.mesh.visible=pet.mode==="stand";
          m.field.mesh.position.y=.065-m.group.position.y;
          m.field.set(t,u.team===c.viewerTeam?ion:danger);
          m.orb.material.uniforms.source!.value.copy(m.group.position);
          m.orb.material.uniforms.time!.value=t;
          m.rings[0]!.rotation.set(.76,t*3,0);
          m.rings[1]!.rotation.set(1.16,t*-2.4,.35);
        }
        if(!onField(u)||c.hidden.has(u.id))continue;
        const q=statusOf(u,"shield");
        if(q && q.source===u.id){
          const f=keep("q"+u.id,shield).group, p=c.pos(u);
          f.position.set(p.x,1.12,p.z);
          f.rotation.set(.16*Math.sin(t*6),t*3.7,.16*Math.cos(t*6));
          f.scale.setScalar(1.07+.08*(q.catches??0));
        }
      }
      for(const w of c.state.firewalls){
        if(w.abilityId!=="ferro.flux")continue;
        const fx=keep("e"+w.id,fence), own=w.team===c.viewerTeam;
        const col=own?ion:danger;
        fx.group.position.set(w.x,0,w.z);
        fx.group.rotation.y=-Math.atan2(w.uz,w.ux);
        const alpha=Math.min(1,w.time*4,(w.duration-w.time+.02)*8);
        fx.field.mesh.scale.set(2*w.halfLength,w.halfWidth*2.3,1);
        fx.field.mesh.position.y=.085;
        fx.field.set(t,col,alpha);
        fx.arcs.mesh.rotation.x=0;
        fx.arcs.mesh.scale.set(2*w.halfLength,1.2,1);
        fx.arcs.mesh.position.y=.64;
        fx.arcs.set(-t,col,alpha*.87);
        for(const pole of fx.poles){
          pole.position.set(Math.sign(pole.position.x)*w.halfLength,.64,0);
          pole.rotation.y=t*5;
          pole.scale.setScalar(alpha);
        }
      }
      for(const [key,v] of live) if(!seen.has(key)){release(v); live.delete(key);}
      seen.clear();
    },
    event(e,c){
      if(e.t==="companionLeave"){
        const pet=c.state.units.find(u=>u.id===e.unit);
        if(pet?.kind!=="companion")return;
        const owner=c.state.units.find(u=>u.id===pet.owner);
        if(owner?.kind!=="champion" || owner.champion!=="ferro" || !onField(owner))return;
        if(c.hidden.has(owner.id) || c.hidden.has(pet.id))return;
        transit(e.x,e.z,owner.x,owner.z,false);
        burst(owner.x,owner.z,false,true);
      }
      if(e.t==="blink" && e.abilityId?.startsWith("ferro.")){
        const from=c.seen(e.unit,e.fromX,e.fromZ), to=c.seen(e.unit,e.toX,e.toZ);
        if(from)burst(e.fromX,e.fromZ,true,true);
        if(to)burst(e.toX,e.toZ,true);
        if(from&&to)transit(e.fromX,e.fromZ,e.toX,e.toZ,e.abilityId.endsWith(".ex"));
      }
      if((e.t==="projectilePierce"||e.t==="projectileEnd") && e.abilityId?.startsWith("ferro.")){
        if (e.t === "projectilePierce" || e.reason === "hit" || e.reason === "expired")
          burst(e.x,e.z,e.abilityId!=="ferro.disc",e.t==="projectileEnd");
      }
      if ((e.t === "nova" || e.t === "puff") && e.abilityId.startsWith("ferro.")) {
        pulse(e.x, e.z, e.radius, e.t === "puff");
      }
      if(e.t==="buff" && e.abilityId==="ferro.plating" && c.seen(e.unit,e.x,e.z))burst(e.x,e.z,true,true);
      if (e.t === "abilityFire" && e.abilityId.startsWith("ferro.") && c.seen(e.unit,e.x,e.z)) {
        const face = Math.atan2(e.aimX - e.x, e.aimZ - e.z);
        if (e.slot === "ultimate") {
          flourish(kit, "ferro", e.x, .14, e.z, 3.4, face, .48, true);
        } else if (e.slot === "primary" || e.slot === "secondary") {
          const heavy = e.slot === "secondary";
          flourish(kit, "ferro", e.x + Math.sin(face), 1.03, e.z + Math.cos(face), heavy ? 1 : .68, face, .2, true);
        }
      }
    },
    clear(){ for(const v of live.values())release(v); live.clear(); seen.clear(); },
    warm(k){
      for(const build of [disc,magnet,fence,shield]) k.group.add(build().group);
      burst(0,0,true);
      transit(0,0,1,1,true);
    },
  };
};
