import {test} from "node:test";
import assert from "node:assert/strict";
import {playableChampions} from "@smash/content";
import {pressure} from "./duel-pressure.mjs";

for (const name of ["Krom","Solara"]) {
  const c = playableChampions.find(hero=>hero.name===name);
  test(name+" defense against sustained fire",()=>{
    const bare=pressure(c,"ranged",false);
    const defended=pressure(c,"ranged");
    assert.deepEqual(bare.uses,{});
    assert.ok(defended.seconds>bare.seconds);
    assert.ok(defended.shield>0);
    if(name==="Krom") assert.ok(defended.uses.e>=2);
    if(name==="Solara") assert.ok(defended.healed>0);
    assert.deepEqual(pressure(c,"ranged"),defended);
  });
}
