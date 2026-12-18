import { pressure } from "./duel-pressure.mjs";
import { matrix, matchup } from "./matchups.mjs";
import { arenas, playableChampions, rules } from "@smash/content";
import { createMatch, emptyInput, step, championOfTeam, TICK_DT } from "@smash/sim";
import { readFileSync, writeFileSync } from "node:fs";

function basicDps(champion, distance) {
  const state = createMatch({ testGround: true, seed: 5, mode: "duel",
    players: [champion, "pyra"].map(champion => ({ champion, controller: "human" })) });
  const inputs = [emptyInput(), emptyInput()];
  for (let i = 0; i < (rules.countdown + 0.1) / TICK_DT; i++) step(state, inputs);
  const a = championOfTeam(state, 0), b = championOfTeam(state, 1);
  b.hp = b.maxHp = 10000;
  inputs[0].holdPrimary = true;
  let damage = 0;
  for (let i = 0; i < Math.round(30 / TICK_DT); i++) {
    a.x = -distance / 2;
    b.x = distance / 2;
    a.z = b.z = 5;
    inputs[0].aim = { x: b.x, z: b.z };
    for (const e of step(state, inputs)) {
      if (e.t === "damage" && e.target === b.id && e.source === a.id) damage += e.amount;
    }
  }
  return Math.round(damage / 3) / 10;
}

// Opening estimates, independent of the bot batch. See the rubric in the report.
// Burst, control, self-heal, ally heal, defense, mobility, ally utility, area, difficulty.
const profiles = {
  Pyra:    [[5,2,0,0,3,4,1,5,2], "Огонь и Wisp дают урон сверх ЛКМ. Проверить, как долго соперник остаётся в огне и даёт продлевать горение."],
  Grakk:   [[4,4,0,0,4,4,4,3,2], "Знамя даёт группе 25% защиты и стену для удара. Проверить, удаётся ли удержать бой у знамени."],
  Krom:    [[3,5,0,0,4,3,4,5,5], "Две стены и таран позволяют запереть цель. Считать и случаи, когда стена мешает своим."],
  Lune:    [[4,5,0,0,2,4,3,5,4], "Свет усиливает толчки всей команды. Сравнить число оглушений у стены и в открытом центре."],
  Gochu:   [[5,3,2,0,3,5,1,4,4], "Лечение в банке требует потратить рывок и прекратить атаки. Проверить реальный отхил до разрушения банки."],
  Hystrix: [[5,4,0,0,4,3,2,3,4], "Вблизи попадают пять игл, на дистанции три. Проверить долю выстрелов с прибиванием к стене."],
  Tala:    [[5,2,0,0,3,4,1,2,4], "Прыжок перезаряжает барабан. Проверить, сколько последних пуль попадает и как часто прыжок нужен для отхода."],
  Phalena: [[2,4,5,5,4,4,3,5,3], "Облако даёт до 18 здоровья на цель, мотылёк добавляет регенерацию. Считать лишнее лечение и сон, прерванный союзником."],
  Jana:    [[5,4,0,0,4,5,1,2,5], "Копия повторяет выстрелы с половинным уроном, но исчезает от попадания. Проверить время её жизни под фокусом."],
  Chanchu: [[2,5,4,3,5,3,5,4,4], "Язык либо лечит себя на 16 при попадании по врагу, либо спасает союзника с лечением на 15. Проверить частоту каждого выбора и остаток пузыря."],
  Tenebra: [[4,5,2,0,4,3,3,4,4], "Порча наказывает за нажатие способности. Проверить, как часто игрок пережидает её и сколько урона команда переносит через куклу."],
  Atrax:   [[4,3,4,0,4,5,1,2,4], "Усиленный укус лечит на 8. Проверить, сколько приземлений заканчиваются укусом и остаётся ли второй прыжок для выхода."],
  Senba:   [[3,5,0,0,4,5,4,4,5], "Ворота меняют траектории бойцов и снарядов с обеих сторон. Считать выгодные и вредные проходы отдельно."],
  Trill:   [[2,3,2,3,3,4,5,4,3], "Очищение и щит на 20 спасают от фокуса. Проверить, сколько дополнительных применений реально даёт ускорение откатов."],
  Rosmar:  [[4,5,2,0,4,3,3,3,3], "Гарпун подтягивает, а E блокирует уход на 2,5 с. Проверить, успевают ли союзники атаковать пойманную цель."],
  Borza:   [[4,4,0,0,2,5,1,4,4], "Нужны три попадания по одной цели. Проверить частоту метки и как часто противник обходит ловушки."],
  Ferro:   [[4,3,0,0,3,4,1,5,5], "В ДПС манекена входит обратный удар диска на 6. Измерить долю возвратов по движущейся цели."],
  Solara:  [[2,2,4,5,4,3,5,4,4], "Заряженное лечение на 22 стоит 10 здоровья, если не платит диск. Проверить чистый выигрыш здоровья группы после затрат и переноса урона."],
  Zari:    [[5,4,0,0,3,4,3,4,5], "Четыре иглы дают до 28 урона до возврата. Проверить частоту двух попаданий для ослабления и цену подготовки."],
  Efua:    [[3,4,0,0,4,5,5,4,4], "Дух даёт союзнику защиту от контроля либо ослабляет врага. Проверить, удаётся ли предугадать начало фокуса."],
};
const heroes = playableChampions.map(c => {
  const [grades, note] = profiles[c.name];
  const near = basicDps(c.id, 2), far = basicDps(c.id, 7);
  if (!(near > 0) || grades.length !== 9 || grades.some(x => x < 0 || x > 5)) throw Error(c.name);
  const skills = ["primary","secondary","mobility","q","e","companion","ultimate"].map(slot => {
    const a = c.abilities[slot];
    return [a.name, a.castTime ?? 0, a.cooldown, a.energyCost ?? 0];
  });
  const trials = ["melee","ranged","slow"].map(s => ({
    ...pressure(c,s), bare:pressure(c,s,false).seconds,
  }));
  const {primary,secondary}=c.abilities;
  const ex=Object.values(c.abilities).find(a=>a.ex);
  return {name:c.name, range:primary.range??3.8,speed:primary.speed??0,bolt:secondary.speed??0,
    exCd:Math.max(ex.cooldown,ex.ex.cooldown??0),hp:c.stats.hp, near, far, grades, note, skills, trials};
});
const maps=Object.entries(arenas).map(([id,a])=>{
  const solid=a.obstacles.filter(o=>["concrete","stone","wood","bumper"].includes(o.kind)).length;
  const size=a.shape.radius??a.shape.apothem??Math.sqrt(a.shape.halfWidth*a.shape.halfDepth);
  return {id,name:a.name,cover:Math.min(1,solid/12*(20/size)**2),spiked:!!a.spikedWall};
});
const options={maps,plans:["cycle","ult"],wall:.53,accuracy:.69,penalty:2,
  rules:{energy:rules.energy,slam:rules.slam,spikes:rules.spikes,healCap:rules.healCap}};
const result=matrix(heroes,options);
console.table(result.ranking.map(({name,score})=>({name,score:score.toFixed(2)})));
if(result.pairs.some(p=>!Number.isFinite(p[2])))throw Error("Invalid duel score");
const save=(name,rows)=>writeFileSync(new URL("../docs/"+name,import.meta.url),
  "\ufeff"+rows.map(r=>r.join(",")).join("\n")+"\n");
save("duel-pairs.csv",[["Герой","Соперник","Индекс героя","Мин","Макс",...maps.map(m=>m.name)],
  ...result.pairs.map(([a,b,...v])=>[a,b,...v.map(n=>n.toFixed(3)),...maps.map(m=>matchup(heroes.find(h=>h.name===a),heroes.find(h=>h.name===b),{...options,maps:[m]}).score.toFixed(3))])]);
const names=result.ranking.map(h=>h.name);
save("duel-matrix.csv",[["Герой","Рейтинг",...names],...result.ranking.map(h=>[h.name,h.score.toFixed(3),
  ...names.map(b=>b===h.name?"":result.grid[h.name][b].score.toFixed(3))])]);
const html = readFileSync(new URL("hero-power.html", import.meta.url),"utf8")
  .replace("/*MODEL*/",()=>readFileSync(new URL("matchups.mjs",import.meta.url),"utf8").replaceAll("export ",""))
  .replace("/*OPTIONS*/{}",()=>JSON.stringify(options))
  .replace("/*ROSTER*/[]", () => JSON.stringify(heroes).replaceAll("<","\\u003c"));
writeFileSync(new URL("../docs/hero-power.html", import.meta.url), html);
