// Fixed input experiments. No movement policy, matchmaking or bot AI.
import {rules} from "@smash/content";
import {canAct, championOfTeam, createMatch, emptyInput, isReady, powerReady, step, TICK_DT} from "@smash/sim";

export function pressure(c, scenario, active = true) {
  const melee = scenario === "melee";
  const distance = melee ? 2 : 7;
  const state = createMatch({testGround:true, seed:5, mode:"duel",
    players:[c.id, melee ? "grakk" : "pyra"].map(champion=>({champion,controller:"human"}))});
  const inputs = [emptyInput(), emptyInput()];
  const [def, atk] = inputs;
  for (let i=0; i<(rules.countdown+0.1)/TICK_DT; i++) step(state, inputs);
  const a=championOfTeam(state,0), b=championOfTeam(state,1);
  b.hp=b.maxHp=10000;
  const self = {x:-distance/2,z:5}, foe={x:distance/2,z:5};
  atk.aim=self;
  atk.holdPrimary=scenario!=="slow";
  const uses={};
  let healed=0, shield=0, nextWall=0, ticks=0;
  const limit=Math.round(45/TICK_DT);
  while(ticks<limit && !a.dead && state.phase==="fight"){
    Object.assign(a,self);
    Object.assign(b,foe);
    const t=ticks*TICK_DT;
    atk.press=!atk.holdPrimary && ticks%Math.round(1.5/TICK_DT)===0 ? ["primary"] : [];
    def.press=[];
    if(active && canAct({state},a)){
      const cast=(slot,aim)=>{
        def.aim=aim;
        def.press=[slot];
      };
      const missing=a.maxHp-a.hp;
      if(c.name==="Krom" && !melee && t>=nextWall && isReady(a,"e")){
        cast("e",{x:0,z:5});
        nextWall=t+3.1;
      } else if(isReady(a,"q") && (c.name!=="Krom" || melee || t>=nextWall)){
        cast("q",foe);
      } else if(missing>=12 && isReady(a,"secondary")){
        if(["Phalena","Solara"].includes(c.name)) cast("secondary",self);
        if(["Chanchu","Trill","Tenebra","Atrax"].includes(c.name)) cast("secondary",foe);
      }
      if(!def.press.length && missing>=6 && isReady(a,"mobility") && c.name==="Solara" && melee)
        cast("mobility",self);
      if(!def.press.length && c.name==="Atrax" && melee && powerReady(a) && missing>=8) cast("primary",foe);
    }
    for(const e of step(state,inputs)){
      if(e.t==="heal" && e.unit===a.id) healed+=e.amount;
      if(e.t==="damage" && e.target===a.id) shield+=e.absorbed;
      if(e.t==="abilityFire" && e.unit===a.id) uses[e.slot]=(uses[e.slot]??0)+1;
    }
    ticks++;
  }
  if(!a.dead && ticks<limit) throw Error(c.name+" unexpected fight end");
  return {seconds:+(ticks*TICK_DT).toFixed(1),capped:!a.dead,hp:Math.max(0,Math.round(a.hp)),healed,shield,uses};
}
