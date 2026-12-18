import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {matrix,matchup} from "./matchups.mjs";
const read=name=>readFileSync(new URL("../docs/"+name,import.meta.url),"utf8");
const html=read("hero-power.html");
const heroes=JSON.parse(html.match(/const original=(.*);/)[1]);
const opt=JSON.parse(html.match(/const config=(.*);/)[1]);
const {grid,pairs,ranking}=matrix(heroes,opt);
test("all 190 matchups agree with reports and reverse side",()=>{
  assert.equal(pairs.length,190);
  assert.equal(opt.maps.length,6);
  const rows=read("duel-pairs.csv").trim().split("\n").slice(1);
  assert.equal(rows.length,pairs.length);
  pairs.forEach(([a,b,v,l,h],i)=>{
    const [x,y,score,...extra]=rows[i].split(",");
    assert.deepEqual([x,y,score],[a,b,v.toFixed(3)]);
    assert.ok(0<=l && l<=v+1e-8 && v<=h+1e-8 && h<=100);
    assert.ok(Math.abs(extra.slice(2).reduce((s,n)=>s+Number(n),0)/6-v)<.001);
    const rev=matchup(heroes.find(c=>c.name===b),heroes.find(c=>c.name===a),opt);
    assert.ok(Math.abs(rev.score+v-100)<1e-8);
    assert.deepEqual(rev.left,grid[a][b].right);
  });
});
test("rank by all opponents excluding self",()=>{
  assert.ok(Math.abs(ranking.reduce((s,x)=>s+x.score,0)-1000)<1e-7);
  const rows=read("duel-matrix.csv").trim().split("\n").slice(1);
  for(const [i,{name,score}] of ranking.entries()){
    assert.equal(Object.keys(grid[name]).length,19);
    assert.equal(grid[name][name],undefined);
    const values=rows[i].split(",");
    assert.equal(values[0],name);
    assert.equal(values[1],score.toFixed(3));
    assert.equal(values[i+2],"");
    assert.ok(Math.abs(values.slice(2).reduce((s,x)=>s+Number(x),0)/19-score)<.001);
  }
});
test("energy disabled and mirror match",()=>{
 for(const h of heroes){
   const m=matchup(h,h,{...opt,plans:["off"]});
   assert.equal(m.score,50);
   assert.deepEqual(m.left.slice(10,13),[0,0,0]);
 }
});
