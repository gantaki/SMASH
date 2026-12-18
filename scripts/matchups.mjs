// Duel assumptions in HP or seconds per use. Conditional hits are discounted.
// RMB damage, E damage, Space damage, Q mitigation, Q duration, heal per RMB,
// hard CC equivalent per E cycle, shoves/10s, chase bonus, R / EX / X value.
// Last three are incremental damage or protection (negative), never skill prices.
export const kits = {
  Pyra:    [30,8,0,25,2.5,0,0,1,0,18,5,40],
  Grakk:   [22,12,12,23,1.2,0,.4,1,1,-17,7,32],
  Krom:    [16,0,10,30,1,0,.85,1.2,1,15,7,25],
  Lune:    [16,12,0,8,.5,0,.25,2.6,0,12,9,38],
  Gochu:   [26,14,6,14,1,0,.45,1,2,-17,8,46],
  Hystrix: [20,14,12,23,1.5,0,.5,2,0,12,12,28],
  Tala:    [28,4,8,8,.6,0,.25,1,0,16,6,46],
  Phalena: [0,0,0,20,2.5,18,1.4,1,0,-21,8,-22],
  Jana:    [16,10,0,16,1.2,0,1.2,1,0,18,-6,32],
  Chanchu: [16,0,10,20,1,16,.6,1,1,-30,-20,32],
  Tenebra: [28,10,10,21,1,10,.85,0,0,14,7,35],
  Atrax:   [20,8,10,17,.8,8,.2,0,3,-9,12,35],
  Senba:   [18,0,0,22,2,0,1.3,1.5,0,9,10,40],
  Trill:   [14,8,0,20,2,12,.3,.4,0,11,9,27],
  Rosmar:  [16,10,0,18,2,0,.6,.7,3,17,9,36],
  Borza:   [22,15,5,7,.6,0,.6,.7,0,24,8,36],
  Ferro:   [20,0,0,18,3,0,.18,1.5,0,13,9,36],
  Solara:  [0,10,8,18,2,11,.3,0,0,0,-14,17],
  Zari:    [20,8,4,16,2,0,.8,1,0,16,12,32],
  Efua:    [16,16,0,25,2.5,0,.8,.8,0,16,-8,24]
};
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const avg=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
export function context(h,b,map,opt){
  const [burst,cc,, ,def,mob,,,difficulty]=h.grades;
  const k=kits[h.name];
  const melee=h.far===0, enemyMelee=b.far===0;
  const gap=mob-b.grades[5], access=k[8]-kits[b.name][8];
  const cover=map.cover;
  // Fraction of the exchange with a clear line and the target in reach.
  const close=clamp(.43+.22*cover+.05*gap+.055*access+.025*(cc-b.grades[1]),.2,.9);
  const reach=melee?(enemyMelee?.91:close):clamp(.92-.22*cover+.024*(h.range-9)+.02*gap,.55,.98);
  const distance=melee?2:enemyMelee?4:7;
  const evasion=.027*(b.grades[5]-3);
  const mastery=1-opt.penalty*.014*(difficulty-1);
  const aim=(slot,speed)=>clamp((opt.accuracy+(melee&&!slot?.2:0)-evasion
    -.23*Math.max(0,h.skills[slot][1]+(speed?distance/speed:0)-.35))*mastery,.16,.97);
  const hit=aim(0,h.speed);
  const sec=aim(1,h.bolt);
  const block=b.name==="Krom"&&!melee?clamp((3+3*30/b.skills[4][2])/30*opt.wall):0;
  const slamChance=clamp(.12+.32*cover+(h.name==="Krom"?.36:0)+(map.spiked?.09:0));
  const slams=k[7]*slamChance*sec/10;
  const control=k[6]*aim(4,0)/h.skills[4][2]+slams*opt.rules.slam.stun;
  const interrupt=clamp(control*1.6+.013*cc,0,.42);
  const basic=melee?h.near:h.near+(h.far-h.near)*(enemyMelee?.45:.85);
  // Fraction of attacks that can finish while the victim is disabled.
  const lock= Math.max(k[6],slams>0?opt.rules.slam.stun:0);
  const fits=h.skills[0][1]+(h.speed?distance/h.speed:0)<=lock;
  const follow=clamp(control*(fits?1.5:.45)*(.8+.06*burst),0,.28);
  const effectiveHit=hit+(1-hit)*follow;
  const castShare=[1,2,3,4].reduce((s,i)=>s+(h.skills[i][1]+.18)/(h.skills[i][2]+h.skills[i][1]),0);
  const primary=basic*reach*effectiveHit*(1-castShare)*(1-block);
  const qCycle=h.skills[3][2]+h.skills[3][1];
  const qValue=k[3]*mastery*(.55+.1*def)*(h.name==="Senba"&&enemyMelee?.35:1);
  return {h,k,melee,enemyMelee,reach,hit,effectiveHit,sec,control,interrupt,primary,qCycle,qValue,
    slam:slams*(opt.rules.slam.damage+(map.spiked?.35*opt.rules.spikes.slamDamage:0)),
    eHit:aim(4,0),block,mastery};
}

// Expected exchange, two simultaneous half-second updates. Health, recovery cap,
// protection, energy and cooldowns persist, with no bot movement or aiming policy.
function exchange(a,b,opt,plan){
  const dt=.5, r=opt.rules, en=r.energy;
  const init=({h})=>({hp:h.hp,cap:h.hp,energy:en.start,earned:0,damage:0,heal:0,prevent:0,
    disc:0,q:1,until:0,shield:0,next:[0,1,3,0,2],r:0,ex:0,uses:[0,0,0],lost:0});
  const x=init(a),y=init(b);
  function act(p,o,s,t){
    const {h,k}=p;
    if(t>=s.until)s.shield=0;
    let dmg=(p.primary+p.slam)*dt, heal=0;
    const free=1-clamp(o.control,0,.35);
    if(t>=s.q){
      s.shield=p.qValue;
      s.until=t+k[4];
      s.q=t+p.qCycle;
    }
    for(const i of [1,2,4]){
      if(t<s.next[i])continue;
      const charged=h.name==="Solara" && i===1 && t<s.disc;
      const cast=h.skills[i][1]+(charged?.8:0),cd=h.skills[i][2];
      s.next[i]=t+cd+cast;
      const land=i===1?p.sec:i===2?.72*p.mastery:p.eHit;
      const interrupt=clamp(o.interrupt*(.6+cast),0,.6);
      const factor=land*(1-interrupt)*(i===1?1-p.block:1);
      dmg+=k[i===1?0:i===2?2:1]*factor;
      const base=i===1?(charged?22:k[5])*(["Phalena","Solara"].includes(h.name)?1:land)
        :i===2&&h.name==="Solara"?5*land:0;
      s.lost+=base*interrupt;
      heal+=base*(1-interrupt);
    }
    if(h.name==="Rosmar")heal+=dt*12/p.qCycle;
    if(h.name==="Atrax")heal+=dt*8*p.reach/h.skills[2][2];
    const spend=(index,cost)=>{
      const value=k[9+index]*p.mastery;
      s.energy-=cost;
      s.uses[index]++;
      if(h.name==="Solara" && index===0)s.disc=t+7;
      else if(value>0)dmg+=value*(index===2?p.sec:.76);
      else {s.shield-=value;s.until=Math.max(s.until,t+2)}
    };
    if(plan==="ult" && s.energy>=en.max)spend(2,en.max);
    if(plan==="cycle"){
      if(s.energy>=en.commandCost && t>=s.r){
        spend(0,en.commandCost);
        s.r=t+h.skills[5][2];
      } else if(s.energy>=en.exCost && t>=s.ex){
        spend(1,en.exCost);
        s.ex=t+h.exCd;
      }
    }
    return {dmg:dmg*free,heal};
  }
  function resolve(s,own,incoming,t){
    const stopped=t<s.until?Math.min(s.shield,incoming.dmg):0;
    s.shield-=stopped;
    s.prevent+=stopped;
    const taken=incoming.dmg-stopped;
    s.hp-=taken;
    s.cap=Math.min(s.cap,s.hp+r.healCap.margin);
    const healed=s.hp>0?Math.min(own.heal,s.cap-s.hp):0;
    s.hp+=healed;
    s.heal+=healed;
    return taken;
  }
  function gain(s,dealt,prior){
    const amount=dealt*en.perDamage+(s.heal-prior)*en.perHeal;
    s.damage+=dealt;
    s.earned+=amount;
    s.energy=Math.min(en.max,s.energy+amount);
  }
  let t=0;
  for(;t<30 && x.hp>0 && y.hp>0;t+=dt){
    const u=act(a,b,x,t),v=act(b,a,y,t),hx=x.heal,hy=y.heal;
    const takenX=resolve(x,u,v,t),takenY=resolve(y,v,u,t);
    gain(x,takenY,hx);gain(y,takenX,hy);
  }
  const summary=(p,s)=>[p.reach*100,p.hit*100,p.effectiveHit*100,p.control*100,
    p.qCycle-p.k[4],s.damage/t,s.heal,s.lost,s.prevent,s.earned,...s.uses,Math.max(0,s.hp)];
  const margin=clamp(x.hp/a.h.hp)-clamp(y.hp/b.h.hp);
  return {score:50+50*margin,left:summary(a,x),right:summary(b,y),time:t};
}
export function matchup(a,b,opt){
  const runs=[];
  for(const map of opt.maps){
    const p=context(a,b,map,opt),q=context(b,a,map,opt);
    for(const plan of opt.plans)runs.push(exchange(p,q,opt,plan));
  }
  const side=key=>runs[0][key].map((_,i)=>avg(runs.map(v=>v[key][i])));
  return {score:avg(runs.map(v=>v.score)),left:side("left"),right:side("right"),
    time:avg(runs.map(v=>v.time)),low:Math.min(...runs.map(v=>v.score)),high:Math.max(...runs.map(v=>v.score))};
}
export function matrix(heroes,opt){
  const grid=Object.fromEntries(heroes.map(h=>[h.name,{}]));
  const pairs=[];
  for(const [i,a] of heroes.entries())for(const b of heroes.slice(i+1)){
    const m=matchup(a,b,opt);
    grid[a.name][b.name]=m;
    grid[b.name][a.name]={...m,score:100-m.score,left:m.right,right:m.left,low:100-m.high,high:100-m.low};
    pairs.push([a.name,b.name,m.score,m.low,m.high]);
  }
  const ranking=heroes.map(({name})=>({name,score:avg(Object.values(grid[name]).map(m=>m.score))}))
    .sort((a,b)=>b.score-a.score);
  return {grid,pairs,ranking};
}
