// Cross-system Varga release regressions: the delayed X sphere origin/arrival and riding a jumping ally.
import { describe, expect, it } from "vitest";
import { getChampion, rules, varga, type AbilitySlot } from "@smash/content";
import { createMatch, createRng, emptyInput, isImmaterial, step, TICK_DT, type ChampionUnit, type MatchState, type SimEvent } from "./index.ts";
import { hurt } from "./combat.ts";
import type { Ctx } from "./context.ts";

const rite = varga.abilities.ultimate;
const ride = varga.abilities.mobility;
const leap = getChampion("grakk").abilities.mobility;
if (rite?.kind !== "groundAoe" || !rite.spheres || ride?.kind !== "possess" || leap?.kind !== "leap") throw Error("Varga release's ability types changed");
const specs = rite.spheres;
// V5 was approved at 10 m/s; the assertion in the release case protects that accepted timing.
const ctx = (state: MatchState): Ctx => ({ state, events: [], rng: createRng(3), dt: TICK_DT });
const at = (u: {x:number;z:number}, x:number, z:number) => { u.x=x; u.z=z; };
function scene() {
  const state=createMatch({testGround:true,seed:5,mode:"duel",players:["varga","pyra","grakk","cairn"].map(champion=>({champion,controller:"human" as const}))});
  const inputs=state.config.players.map(()=>emptyInput());
  const u=(slot:number)=>state.units.find((x):x is ChampionUnit=>x.kind==="champion"&&x.slot===slot)!;
  const eventLog:SimEvent[]=[];
  const tick=()=>{const events=step(state,inputs);eventLog.push(...events);for(const input of inputs){input.press=[];input.ex=[];}return events;};
  const run=(seconds:number)=>{const out:SimEvent[]=[];for(let i=0;i<Math.round(seconds/TICK_DT);i++)out.push(...tick());return out;};
  const press=(slot:number,key:AbilitySlot,x:number,z:number)=>{inputs[slot]!.press=[key];inputs[slot]!.aim={x,z};};
  run(rules.countdown+.1);eventLog.length=0;
  return {state,inputs,a:u(0),foe:u(1),ally:u(2),other:u(3),tick,run,press,eventLog};
}
describe("Varga release's cross-system behavior",()=>{
 it("Blood Rite stays planted after she leaves, and its spheres originate at the victim and travel at the configured speed before healing",()=>{
   expect(specs.speed).toBe(10);
   const s=scene();
   at(s.a,-7,4.5);at(s.foe,-4,4.5);at(s.ally,-10,4.5);at(s.other,10,-7);
   hurt(ctx(s.state),s.ally,40,s.foe);
   const before=s.ally.hp;
   s.a.energy=rules.energy.max;s.press(0,"ultimate",0,4.5);
   s.run((rite.castTime??0)+.05);
   // Far from the recipient-selection radius, so all spheres take the same eligible ally path.
   at(s.a,-4,-9);
   let origin:Extract<SimEvent,{t:"spheres"}>|undefined;
   for(let i=0;i<Math.ceil(rite.delay/TICK_DT)+4&&!origin;i++)origin=s.tick().find((e):e is Extract<SimEvent,{t:"spheres"}>=>e.t==="spheres");
   expect(origin).toBeDefined();expect(origin!.from).toBe(s.foe.id);
   expect(origin!.x).toBeCloseTo(s.foe.x);expect(origin!.z).toBeCloseTo(s.foe.z);
   expect(s.ally.hp).toBe(before);
   expect(s.state.spheres).toHaveLength(specs.count);
   expect(s.state.spheres.every(p=>p.to===s.ally.id)).toBe(true);
   for(const p of s.state.spheres)expect(Math.hypot(p.x-origin!.x,p.z-origin!.z)).toBeLessThanOrEqual(specs.speed*TICK_DT+.001);
   const p=s.state.spheres[0]!,x=p.x,z=p.z;
   s.tick();expect(Math.hypot(p.x-x,p.z-z)).toBeCloseTo(specs.speed*TICK_DT,4);
   expect(s.ally.hp).toBe(before);
   const out=s.run(1);
   expect(out.filter(e=>e.t==="sphereHome")).toHaveLength(specs.count);
   expect(s.ally.hp-before).toBe(specs.count*specs.heal);
 });
 it("a possessed ally can leap while Varga is inside, and she follows until the ordinary exit",()=>{
   const s=scene();at(s.a,-7,4.5);at(s.ally,-4,4.5);at(s.foe,8,-8);at(s.other,10,-7);
   s.press(0,"mobility",-4,4.5);s.run((ride.castTime??0)+ride.duration+.01);
   expect(s.a.inside).toBe(s.ally.id);
   s.press(2,"mobility",2,4.5);s.run(leap.duration*.42);
   expect(s.ally.leap).not.toBeNull();expect(isImmaterial(s.ally)).toBe(true);
   expect(s.a.inside).toBe(s.ally.id);
   expect(Math.hypot(s.a.x-s.ally.x,s.a.z-s.ally.z)).toBeLessThan(.35);
   s.run(leap.duration+.1);expect(s.ally.leap).toBeNull();expect(s.a.inside).toBe(s.ally.id);
   hurt(ctx(s.state),s.ally,999,s.foe);
   expect(s.a.inside).toBe(-1);expect(s.a.possess).toBeNull();
 });
});
