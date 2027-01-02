// Pooled V5/A blood materials and volumetric droplets: all GPU programs are warmed together.
import * as T from "three";
import { share } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import * as S from "./shaders.ts";

export const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const clamp = (a: number) => Math.max(0, Math.min(1, a));
export const smooth = (a:number,b:number,x:number) => {const k=clamp((x-a)/(b-a));return k*k*(3-2*k);};
const geometries = {
  strip: share(new T.PlaneGeometry(1,1,40,2)),
  floor: share(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2)),
  plane: share(new T.PlaneGeometry(2,2)),
  aura: share(new T.RingGeometry(.77,1.34,112,11).rotateX(-Math.PI/2)),
  bead: share(new T.LatheGeometry([new T.Vector2(0,-.84),new T.Vector2(.45,-.66),new T.Vector2(.67,-.28),new T.Vector2(.66,.04),new T.Vector2(.42,.43),new T.Vector2(.16,.78),new T.Vector2(0,1.08)],16)),
};
const pal = {uCore:"#ffe4dc",uYel:"#ff8492",uMid:"#ca143c",uEdge:"#590821",uDark:"#200b1c"};
const shades=[pal.uCore,pal.uYel,pal.uMid,pal.uEdge].map(c=>new T.Color(c));
const mat = (vert:string,frag:string,uniforms:Record<string,unknown>) => new T.ShaderMaterial({
  vertexShader:vert, fragmentShader:frag, transparent:true, side:T.DoubleSide, depthWrite:false, toneMapped:false,
  uniforms: {...Object.fromEntries(Object.entries(pal).map(([k,c])=>[k,{value:new T.Color(c)}])),uNoise:{value:S.bloodTexture()}, ...Object.fromEntries(Object.entries(uniforms).map(([k,value])=>[k,{value}]))},
});
type Kind = "strip"|"sigil"|"pulse"|"halo"|"aura"|"sphere";
type BloodMesh = T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
const make = (kind:Kind):BloodMesh => {
  let m:BloodMesh;
  switch(kind) {
    case "strip": m=new T.Mesh(geometries.strip,mat(S.STRIPV,S.STRIPF,{uFrom:v(),uTo:v(),uWidth:0,uBend:0,uT:0,uPhase:0,uStyle:0,uAlpha:0,uHeal:0}));m.renderOrder=8;break;
    case "sigil": m=new T.Mesh(geometries.floor,mat(S.FLOORV,S.RICHF,{uA:0,uProgress:0,uPulse:0,uStyle:0,uTime:0}));m.renderOrder=3;break;
    case "pulse": m=new T.Mesh(geometries.floor,mat(S.FLOORV,S.PULSEF,{uAge:0,uMode:0,uTime:0}));m.renderOrder=5;break;
    case "halo": m=new T.Mesh(geometries.plane,mat(S.MISTV,S.MISTF,{uTime:0,uAge:0,uAlpha:0,uSize:1,uSpin:0,uSeed:0}));m.renderOrder=7;break;
    case "aura": m=new T.Mesh(geometries.aura,mat(S.AURAV,S.AURAF,{uTime:0,uAlpha:0,uAge:0}));m.renderOrder=4;break;
    case "sphere": m=new T.Mesh(geometries.plane,mat(S.RITE_SPHERE_V,S.RITE_SPHERE_F,{uTime:0,uAlpha:0,uSize:.25,uHeal:1}));m.renderOrder=9;break;
  }
  m.frustumCulled=false;m.name="varga-"+kind;
  return m;
};
const caps:Record<Kind,number>={strip:96,sigil:12,pulse:48,halo:64,aura:24,sphere:96};
const dustCap=768;
export class BloodParts {
  private readonly pools:Partial<Record<Kind,BloodMesh[]>> = {};
  private readonly used:Partial<Record<Kind,number>>={};
  private dust?:T.InstancedMesh;
  private dustN=0;
  private readonly obj=new T.Object3D();
  constructor(private readonly kit:Kit){}
  begin(){
    for(const k of Object.keys(this.pools) as Kind[]) {for(const m of this.pools[k]!)m.visible=false;this.used[k]=0;}
    this.dustN=0;if(this.dust)this.dust.count=0;
  }
  private take(k:Kind){
    const n=this.used[k]??0;if(n>=caps[k])return;
    const pool=this.pools[k]??(this.pools[k]=[]);
    let m=pool[n];if(!m){m=make(k);pool.push(m);this.kit.group.add(m);}
    this.used[k]=n+1;m.visible=true;return m;
  }
  private set(m:BloodMesh, values:Record<string,unknown>){for(const [k,v] of Object.entries(values))m.material.uniforms[k]!.value=v;}
  strip(a:T.Vector3,b:T.Vector3,w:number,bend:number,alpha:number,t:number,heal=false,phase=0){
    if(alpha<.01||a.distanceToSquared(b)<.0016)return;
    const m=this.take("strip");if(!m)return;
    m.material.uniforms.uFrom!.value.copy(a);m.material.uniforms.uTo!.value.copy(b);
    this.set(m,{uWidth:w,uBend:bend,uT:t,uAlpha:alpha,uHeal:heal?1:0,uPhase:phase});
  }
  sigil(p:T.Vector3,r:number,progress:number,alpha:number,pulse:number,t:number){
    const m=this.take("sigil");if(!m)return;
    m.position.set(p.x,.05,p.z);m.scale.setScalar(r);
    this.set(m,{uA:alpha,uProgress:clamp(progress),uPulse:clamp(pulse),uTime:t});
  }
  pulse(p:T.Vector3,r:number,k:number,t:number){
    if(k<0||k>=1)return;const m=this.take("pulse");if(!m)return;
    m.position.set(p.x,.1,p.z);m.scale.setScalar(r);this.set(m,{uAge:k,uTime:t});
  }
  halo(p:T.Vector3,r:number,alpha:number,t:number){
    if(alpha<.01)return;const m=this.take("halo");if(!m)return;
    m.position.copy(p);this.set(m,{uSize:r*.83*(.78+.22*alpha),uAlpha:alpha,uSpin:t*2.1,uAge:t,uTime:t});
  }
  aura(p:T.Vector3,alpha:number,t:number,age:number){
    if(alpha<.005)return;const m=this.take("aura");if(!m)return;
    m.position.set(p.x,.075,p.z);this.set(m,{uTime:t,uAlpha:alpha,uAge:age});
  }
  sphere(p:T.Vector3,r:number,alpha:number,t:number,heal=true){
    if(alpha<.01)return;const m=this.take("sphere");if(!m)return;
    m.position.copy(p);this.set(m,{uTime:t,uSize:r,uAlpha:alpha,uHeal:heal?1:0});
  }
  private drop(p:T.Vector3,k:number,stretch:number,rot:number,i:number){
    if(k<.002||this.dustN>=dustCap)return;
    if(!this.dust){
      this.dust=new T.InstancedMesh(geometries.bead,new T.MeshStandardMaterial({color:"#ffffff",roughness:.18,metalness:.035,emissive:"#6b0721",emissiveIntensity:.09}),dustCap);
      this.dust.count=0;this.dust.frustumCulled=false;this.dust.renderOrder=8;this.dust.name="varga-droplets";this.kit.group.add(this.dust);
    }
    const d=this.obj;d.position.copy(p);d.scale.set(k*.62,k*stretch*.58,k*.62);d.rotation.set(rot*.7,rot,rot*.36);d.updateMatrix();
    this.dust.setMatrixAt(this.dustN,d.matrix);this.dust.setColorAt(this.dustN,shades[i%23===0?0:i%11===0?1:i%2?2:3]!);this.dustN++;
  }
  orbit(p:T.Vector3,t:number,r:number,h:number,f:number,n:number){
    for(let i=0;i<n;i++){const a=i*2.399963+t*(i%2?1.9:-1.4),k=(i*.61803398875+t*.45)%1,rr=r*(.84+.16*Math.sin(i*4+t*2));
      this.drop(p.clone().add(v(Math.cos(a)*rr,h*(.12+k*.88),Math.sin(a)*rr)),(.036+.06*(i%4)/3)*f*(.48+.52*Math.sin(Math.PI*k)),1.7,a+t*3,i);}
  }
  burst(p:T.Vector3,k:number,r:number,f=1,n=32){
    if(k<0||k>=1)return;
    for(let i=0;i<n;i++){const a=i*2.399963,b=.35+.65*(i*.61803398875%1),d=r*b*(1-(1-k)**2);
      this.drop(v(p.x+d*Math.cos(a),.35+Math.sin(k*Math.PI)*(i%3===0?1.45:.58)*b,p.z+d*Math.sin(a)),(.030+.061*(i%5)/4)*(1-k)**.6*f,1.8,a+k*6,i);}
  }
  finish(){if(this.dust){this.dust.count=this.dustN;this.dust.instanceMatrix.needsUpdate=true;if(this.dust.instanceColor)this.dust.instanceColor.needsUpdate=true;}}
  clear(){
    for(const pool of Object.values(this.pools))for(const m of pool){this.kit.group.remove(m);m.material.dispose();}
    for(const k of Object.keys(this.pools) as Kind[]){delete this.pools[k];delete this.used[k];}
    if(this.dust){this.kit.group.remove(this.dust);this.dust.dispose();(this.dust.material as T.Material).dispose();this.dust=undefined;}
    this.dustN=0;
  }
  warm(){
    const a=v(0,1,0),b=v(1,1,1);this.strip(a,b,.5,.2,1,1);this.sigil(a,3,1,1,.4,1);this.pulse(a,1,.5,1);
    this.halo(a,1,1,1);this.aura(a,1,1,.5);this.sphere(a,.25,1,1);this.orbit(a,1,.5,1,1,4);this.finish();
  }
}
