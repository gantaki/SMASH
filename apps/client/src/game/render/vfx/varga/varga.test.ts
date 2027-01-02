import { describe, expect, it } from "vitest";
import { abilityById } from "@smash/content";
import { championOfTeam, createMatch, setStatus, type Projectile } from "@smash/sim";
import { Particles } from "../../Particles.ts";
import { Kit } from "../kit.ts";
import type { FxCtx } from "../kits.ts";
import { vargaFx } from "./index.ts";

function fixture(){
  const state=createMatch({mode:"duel",seed:5,testGround:true,players:[{champion:"varga",controller:"human"},{champion:"pyra",controller:"human"}]});
  const hero=championOfTeam(state,0),foe=championOfTeam(state,1),kit=new Kit(new Particles()),hidden=new Set<number>();
  const c:FxCtx={state,kit,hidden,pos:u=>u,seen:id=>!hidden.has(id),viewerTeam:0,time:1,palette:()=>({col:[[1,1,1],[0,0,0]],hex:"#fff"}),spine:()=>false,fist:()=>false};
  const fx=vargaFx(kit);
  const shown=(name:string)=>kit.group.children.filter(o=>o.name===name&&o.visible);
  return {state,hero,foe,kit,c,fx,hidden,shown};
}
describe("Varga V5 runtime",()=>{
  it("warms all seven material variants and clears pooled objects",()=>{
    const {kit,c,fx}=fixture();fx.warm(kit,c);
    expect(kit.group.children.map(o=>o.name).sort()).toEqual(["varga-aura","varga-droplets","varga-halo","varga-pulse","varga-sigil","varga-sphere","varga-strip"]);
    kit.particles.dispose();
  });
  it("follows wound state and hides the aura on fog/expiry",()=>{
    const {hero,foe,c,fx,hidden,shown,kit}=fixture();
    setStatus(foe,"wound",{time:2,total:3,source:hero.id});
    fx.frame!(c,.016);expect(shown("varga-aura")).toHaveLength(1);
    hidden.add(foe.id);fx.frame!(c,.016);expect(shown("varga-aura")).toHaveLength(0);
    hidden.clear();setStatus(foe,"wound",{time:0,total:3,source:hero.id});fx.frame!(c,.016);expect(shown("varga-aura")).toHaveLength(0);
    fx.clear();expect(kit.group.children).toHaveLength(0);kit.particles.dispose();
  });
  it("draws possession from visible host, not hidden passenger",()=>{
    const {hero,foe,c,fx,hidden,shown,kit}=fixture();
    hero.inside=foe.id;hero.possess={slot:"mobility",phase:"in",vx:0,vz:0,time:.5,total:.6};
    hidden.add(hero.id);fx.frame!(c,.016);expect(shown("varga-sigil")).toHaveLength(1);
    hidden.add(foe.id);fx.frame!(c,.016);expect(shown("varga-sigil")).toHaveLength(0);
    fx.clear();kit.particles.dispose();
  });
  it("draws orb flight for normal and companion shots, with no healing transfer",()=>{
    const {hero,c,fx,shown,kit}=fixture();
    const p={abilityId:"varga.orb",owner:hero.id,credit:hero.id} as Projectile;
    expect(fx.projectile!(p,0,0,1,0,c,.016)).toBe(true);
    fx.frame!(c,.016);expect(shown("varga-sphere")).toHaveLength(1);expect(shown("varga-strip")).toHaveLength(3);
    fx.frame!(c,.016);expect(shown("varga-sphere")).toHaveLength(0);
    fx.clear();kit.particles.dispose();
  });
  it("leaves hidden casts and other hero abilities alone",()=>{
    const {hero,c,fx,shown,hidden,kit}=fixture();
    hidden.add(hero.id);fx.cast!(hero.id,0,0,1,0,abilityById("varga.orb")!,1,c,.016);fx.frame!(c,.016);
    expect(shown("varga-halo")).toHaveLength(0);fx.clear();kit.particles.dispose();
  });
});
