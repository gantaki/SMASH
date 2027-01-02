// Varga: selected V5/A look, driven by authoritative projectile, status, possession and area snapshots.
import type { Vector3 } from "three";
import { abilityById } from "@smash/content";
import { pointVisibleTo, statusOf, type SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { BloodParts, clamp, smooth, v } from "./parts.ts";

const ours = (id?:string|null) => !!id && id.startsWith("varga.");
const shot = (id?:string|null) => id==="varga.orb"||id==="varga.wound";
const unit = (c:FxCtx,id:number) => c.state.units.find(u=>u.id===id);
const isVarga = (c:FxCtx,id:number) => {const u=unit(c,id);return u?.kind==="champion"&&u.champion==="varga";};
const isBat = (c:FxCtx,id:number) => {const u=unit(c,id);return u?.kind==="companion"&&isVarga(c,u.owner);};
const visible = (c:FxCtx,id:number,x:number,z:number) => !c.hidden.has(id)&&c.seen(id,x,z);
const point = (c:FxCtx,id:number,y=1.2) => {
  if(id===-1){const o=c.state.orb;return o.alive&&c.seen(id,o.x,o.z)?v(o.x,y,o.z):undefined;}
  const u=unit(c,id);if(!u||u.dead||!visible(c,id,u.x,u.z))return;
  const p=c.pos(u);return v(p.x,y,p.z);
};
type Flash = {start:number;dur:number;at:Vector3;r:number;actor?:number;rite?:boolean;from?:Vector3;to?:Vector3;heal?:boolean;target?:number;release?:boolean;source?:number};
type Draw = (parts:BloodParts)=>void;
export const vargaFx:ChampionFxFactory = kit => {
  const parts=new BloodParts(kit),pending:Draw[]=[],flashes:Flash[]=[];
  const spheres=new Map<number,number>(),batPrev=new Map<number,Vector3>();
  const add=(c:FxCtx,p:Vector3,r:number,dur:number,extra:Partial<Flash>={})=>{
    if(flashes.length>=96)flashes.shift();flashes.push({start:c.time,dur,at:p,r,...extra});
  };
  function handled(e:SimEvent,c:FxCtx):boolean {
    switch(e.t){
      case "abilityFire": return ours(e.abilityId);
      case "projectileEnd": return shot(e.abilityId)&&e.reason==="hit";
      case "projectilePierce": return shot(e.abilityId);
      case "groundBurst": case "spheres": return e.abilityId==="varga.rite";
      // sphereHome currently only belongs to Blood Rite (its event has no ability id).
      case "sphereHome": return true;
      case "possessIn": case "possessOut": return isVarga(c,e.unit);
      case "pactTurn": return isVarga(c,e.by);
      case "vein": return e.abilityId==="varga.vein";
      case "veinDrip": return isVarga(c,e.unit);
      case "batHome": return isBat(c,e.unit);
      case "companionAttack": return isBat(c,e.unit);
      default:return false;
    }
  }
  return {
    claims:handled,
    event(e,c){
      if(!handled(e,c))return;
      switch(e.t){
        case "abilityFire": {
          if(visible(c,e.unit,e.x,e.z)){
            const f=c.focus?.(e.unit),d=Math.hypot(e.aimX-e.x,e.aimZ-e.z)||1;
            const at=f?v(f.x,f.y,f.z):v(e.x+(e.aimX-e.x)/d*.65,isBat(c,e.unit)?1.7:1.45,e.z+(e.aimZ-e.z)/d*.65);
            add(c,at,e.abilityId==="varga.rite"?1.1:.72,.17,{actor:e.unit,release:true});
          }break;
        }
        case "projectileEnd": case "projectilePierce":
          if((e.owner!==undefined&&c.seen(e.owner,e.x,e.z))||pointVisibleTo(c.state,c.viewerTeam,e))add(c,v(e.x,0,e.z),e.abilityId==="varga.wound"?1.85:1.22,.44);
          break;
        case "groundBurst":
          add(c,v(e.x,0,e.z),e.radius,.58,{rite:true});break;
        case "spheres":
          if(c.seen(e.from,e.x,e.z))add(c,v(e.x,0,e.z),1.58,.42);break;
        case "sphereHome":
          if(visible(c,e.unit,e.x,e.z))add(c,v(e.x,0,e.z),.85,.35,{actor:e.unit});break;
        case "possessIn": case "possessOut":
          if(c.seen(e.host,e.x,e.z))add(c,v(e.x,0,e.z),e.t==="possessIn"?1.75:1.85,.42);break;
        case "pactTurn": {
          const a=point(c,e.unit),b=point(c,e.to);
          if(a)add(c,a,1.42,.44,{actor:e.unit,...(b?{from:a,to:b,target:e.to,source:e.unit}:{})});
          break;
        }
        case "vein": case "veinDrip": {
          const source=e.t==="veinDrip"&&e.from!==null?e.from:e.unit,a=point(c,source),b=point(c,e.to);
          if(b)add(c,b,1.02,.32,{actor:e.to,...(a?{from:a,to:b,heal:e.t==="veinDrip",target:e.to,source}:{})});break;
        }
        case "batHome":
          if(visible(c,e.to,e.x,e.z))add(c,v(e.x,0,e.z),1.08,.34,{actor:e.to});break;
        case "companionAttack":
          if(visible(c,e.target,e.x,e.z))add(c,v(e.x,0,e.z),1.32,.35);break;
      }
    },
    projectile(p,x,z,dx,dz,c){
      if(!shot(p.abilityId))return false;
      const heavy=p.abilityId==="varga.wound",head=v(x,1.15,z),span=Math.min(1.68,c.trail?.(p)??1.68),back=head.clone().addScaledVector(v(dx,0,dz),-span),t=c.time;
      pending.push(b=>{
        b.strip(back,head,heavy?.69:.52,.12,1,t);b.strip(back,head,.2,-.24,.93,t,false,1.5);b.strip(back,head,.2,.31,.83,t,false,3);
        b.halo(head,heavy?.68:.52,1,t);b.sphere(head,heavy?.40:.29,.95,t,false);b.orbit(head,t,.34,.4,.85,11);
      });
      return true;
    },
    cast(id,x,z,dx,dz,a,k,c){
      if(!ours(a.id)||c.hidden.has(id))return;
      const focus=c.focus?.(id),at=focus?v(focus.x,focus.y,focus.z):v(x+dx*.65,1.45,z+dz*.65),r=a.id==="varga.rite"?1.1:a.id==="varga.wound"?1:.8,t=c.time;
      pending.push(b=>{b.halo(at,r,smooth(0,1,k),t);b.orbit(at.clone().add(v(0,-.24,0)),t,r*.6,r*.58,k,15);});
    },
    frame(c){
      parts.begin();for(const draw of pending)draw(parts);pending.length=0;
      const t=c.time;
      for(const g of c.state.grounds){
        if(g.abilityId!=="varga.rite")continue;
        // Ground telegraphs are visible to both teams by design; draw the magic at that same fixed center.
        const p=v(g.x,0,g.z),k=clamp(g.t/g.delay),build=smooth(0,.86,k),alpha=.12+.88*build;
        parts.sigil(p,g.radius,k,alpha,0,t);parts.orbit(p,t,g.radius*.847,1.28,alpha,32);parts.orbit(p,t,g.radius*.695,.6,alpha*.84,24);
        for(let j=0;j<6;j++){const a=j*Math.PI/3+.18*Math.sin(t*2);parts.strip(p.clone().add(v(Math.cos(a)*g.radius*.885,.15,Math.sin(a)*g.radius*.885)),p.clone().add(v(Math.cos(a+.19)*g.radius*.767,.36+build*1.23,Math.sin(a+.19)*g.radius*.767)),.38+.14*build,.26,alpha*.86,t,false,j);}
      }
      const activeSpheres=new Set<number>();
      for(const f of c.state.spheres){
        if(f.abilityId!=="varga.rite"||(f.team!==c.viewerTeam&&!c.seen(f.owner,f.x,f.z)))continue;
        const target=unit(c,f.to);if(!target)continue;
        const q=c.pos(f),end=c.pos(target),dx=end.x-q.x,dz=end.z-q.z,d=Math.hypot(dx,dz)||.001;
        const initial=spheres.get(f.id)??d;spheres.set(f.id,initial);activeSpheres.add(f.id);
        const k=clamp(1-d/Math.max(.01,initial)),arc=Math.sin(k*Math.PI),side=((f.id%3)-1)*.52*arc;
        parts.sphere(v(q.x-dz/d*side,1.15+arc*.62,q.z+dx/d*side),(.245+.025*arc),1-smooth(.94,1,k),t);
      }
      for(const id of spheres.keys())if(!activeSpheres.has(id))spheres.delete(id);
      const activeBats=new Set<number>();
      for(const u of c.state.units){
        if(u.dead)continue;
        // A possessed Varga is hidden on purpose; its visible host, not the hidden caster, carries the effect.
        if(u.kind==="champion"&&u.champion==="varga"&&u.possess?.phase==="in"){
          const h=point(c,u.inside,1.1);
          if(h){
            parts.halo(h,1.16,1,t);parts.orbit(h.clone().setY(0),t,1.04,1.59,1,22);parts.sigil(h,1.29,1,.7,0,t);
            for(let i=0;i<3;i++){const a=t*4+i*Math.PI*2/3;parts.strip(h.clone().add(v(Math.cos(a)*.9,-.62,Math.sin(a)*.9)),h.clone().add(v(Math.cos(a+1.7)*.66,.6,Math.sin(a+1.7)*.66)),.48,.24,1,t,false,i*2);}
          }
        }
        if(c.hidden.has(u.id))continue;
        const at=point(c,u.id);if(!at)continue;
        const wound=statusOf(u,"wound");
        if(wound&&isVarga(c,wound.source)){
          const age=wound.total-wound.time;parts.aura(at,smooth(0,.15,age)*smooth(0,.27,wound.time),t,clamp(age/wound.total));
        }
        const pact=statusOf(u,"pact");
        if(pact&&isVarga(c,pact.source)){
          const f=smooth(0,.16,pact.total-pact.time)*smooth(0,.32,pact.time);
          parts.halo(at,1.25,f,t);parts.sigil(at,1.15,1,f*.55,0,t);parts.orbit(at.clone().setY(0),t,.97,1.45,f,19);
        }
        if(u.kind==="champion"&&u.champion==="varga"){
          if(u.vein?.abilityId==="varga.vein"){
            const a=abilityById(u.vein.abilityId);
            if(a?.kind==="vein")for(const id of u.vein.from!==undefined?[u.vein.from]:u.vein.to){
              const target=point(c,id,1.16);if(!target)continue;
              const f=smooth(0,.13,a.time-u.vein.time)*smooth(0,.12,u.vein.time);
              const end=at.clone().lerp(target,smooth(0,.13,a.time-u.vein.time));
              const heal=u.vein.from===undefined,from=heal?at:end,to=heal?end:at;
              parts.strip(from,to,.48,.35,f,t);parts.strip(from,to,.26,-.56,f*.9,t,true,2);parts.strip(from,to,.22,.48,f*.86,t,true,4);
              parts.halo(target,.98,f,t);parts.orbit(target.clone().setY(.2),t,.79,1.2,f,15);
            }
          }
          if(u.possess){
            const p=u.possess;
            if(p.phase!=="in"){
              const d=Math.hypot(p.vx,p.vz);if(d>.01){const tail=at.clone().add(v(-p.vx/d*1.35,0,-p.vz/d*1.35));
              parts.strip(tail,at,1.08,.34,1,t);parts.strip(tail,at,.51,-.64,.95,t,false,2);parts.orbit(at,t,.62,.65,.98,18);}
            }
          }
        }else if(u.kind==="companion"&&isVarga(c,u.owner)){
          const p=at.clone().setY(1.7),last=batPrev.get(u.id);activeBats.add(u.id);batPrev.set(u.id,p);
          if(u.mode==="ridden"&&u.attackTimer>1e-9){
            const orb=abilityById("varga.orb"),duration=(orb?.castTime??.3)*c.state.tuning.castTime;
            const k=clamp(1-u.attackTimer/Math.max(.01,duration)),charge=p.clone().add(v(Math.sin(u.face)*.45,0,Math.cos(u.face)*.45));
            parts.halo(charge,.8,smooth(0,1,k),t);parts.orbit(charge,t,.48,.46,k,15);
          }
          const moving=last&&p.distanceToSquared(last)>.00001;
          if(moving&&(u.mode==="hunt"||u.mode==="carry"||u.mode==="ridden")){
            const tail=p.clone().add(p.clone().sub(last).normalize().multiplyScalar(-.98));
            parts.strip(tail,p,.55,.21,.83,t,u.mode==="carry");parts.strip(tail,p,.26,-.38,.88,t,u.mode==="carry",2.2);
          }
          if(u.mode==="hunt"&&u.target>=0){const prey=point(c,u.target,1.15);if(prey){parts.halo(prey,.88,.8,t);parts.orbit(prey.clone().setY(0),t,.88,1.12,.8,15);}}
        }
      }
      for(const id of batPrev.keys())if(!activeBats.has(id))batPrev.delete(id);
      for(let i=flashes.length-1;i>=0;i--){
        const f=flashes[i]!,k=(t-f.start)/f.dur;
        if(k>=1||k<0|| (f.actor!==undefined&&!point(c,f.actor))){flashes.splice(i,1);continue;}
        if(f.release){parts.halo(f.at,f.r,1-smooth(0,1,k),t);parts.orbit(f.at,t,.35,.28,1-k,8);continue;}
        if(f.rite)parts.sigil(f.at,f.r,1,1-smooth(.25,1,k),k,t);
        parts.pulse(f.at,f.r,k,t);parts.burst(f.at,k,f.r*1.07,1.18);
        if(f.from&&f.to&&(f.target===undefined||point(c,f.target))&&(f.source===undefined||point(c,f.source))){
          const q=clamp(k*1.35),start=f.from.clone().lerp(f.to,Math.max(0,q-.3)),head=f.from.clone().lerp(f.to,q);
          head.y+=Math.sin(q*Math.PI)*.45;parts.strip(start,head,.43,.12,1-smooth(.75,1,q),t,f.heal);parts.halo(head,.34,1-smooth(.75,1,q),t);
        }
      }
      parts.finish();
    },
    clear(){parts.clear();pending.length=flashes.length=0;spheres.clear();batPrev.clear();},
    warm(warmKit){new BloodParts(warmKit).warm();},
  };
};
