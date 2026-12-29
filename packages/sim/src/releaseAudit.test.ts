// Play each normal press once on the existing frozen test ground. Use real clocks, costs and slot resolution.
import { describe, expect, it } from "vitest";
import { ABILITY_SLOTS, playableChampions, rules, type Ability, type AbilitySlot } from "@smash/content";
import { championOfSlot, createMatch, emptyInput, setStatus, step, TICK_DT, type SimEvent } from "./index.ts";

const cases: { hero: string; slot: AbilitySlot; ability: Ability; ex: boolean }[] = [];
for (const hero of playableChampions) {
  for (const slot of ABILITY_SLOTS) {
    const ability = hero.abilities[slot];
    if (!ability) continue;
    cases.push({ hero: hero.id, slot, ability, ex: false });
    if (ability.ex) cases.push({ hero: hero.id, slot, ability: ability.ex, ex: true });
  }
  if (hero.mouth) cases.push({ hero: hero.id, slot: "primary", ability: hero.mouth.spit, ex: false });
}

describe("kit release audit", () => {
  it.each(cases)("releases $ability.id at the advertised speed", ({ hero, slot, ability: a, ex }) => {
    const state = createMatch({ seed: 21, testGround: true, mode: "duel",
      players: [hero, "grakk"].map(champion => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const u = championOfSlot(state, 0);
    Object.assign(u, { x: -4, z: 4.5, energy: rules.energy.max });
    Object.assign(championOfSlot(state, 1), { x: 1, z: 4.5 });
    if (u.sewing && slot === "secondary") u.sewing.pins.push({ id: state.nextId++, x: -2, z: 4.5, left: 4 });
    if (a.kind === "spit") u.mouth = { time: 1, total: 1, content: { kind: "companion", hp: 10, left: 1 } };
    const input = { ...emptyInput(), aim: { x: 1, z: 4.5 }, press: [slot], ex: ex ? [slot] : [] };
    const events: SimEvent[] = [];
    const cast = a.castTime ?? 0;
    const delay = a.kind === "groundAoe" || a.kind === "foldOver" ? a.delay : 0;
    for (let i = 0; i < Math.ceil((cast + delay) / TICK_DT) + 4; i++) {
      const tick = step(state, [i === 0 ? input : { ...emptyInput(), aim: input.aim }]);
      events.push(...tick);
      if (tick.some(e => e.t === "abilityFire" && e.unit === u.id)) {
        expect(Math.abs(i * TICK_DT - cast)).toBeLessThanOrEqual(TICK_DT + 1e-8);
        if (a.kind === "projectile" && !a.tongue && !a.charge && !a.magneticReturn) {
          const shot = state.projectiles.find(p => p.owner === u.id && p.abilityId === a.id);
          expect(shot?.speed).toBe(a.speed);
          expect(shot?.dist).toBeCloseTo(a.speed * TICK_DT);
          // (Its caster's own weapon goes to the cursor, 5 m away here.)
          expect(shot?.range).toBe(a.thrown ? 5 : a.range);
          expect(shot?.radius).toBe(a.radius);
        }
      }
      for (const event of tick) {
        if (event.t === "foldBurst" && event.abilityId === a.id) {
          expect(Math.abs(i * TICK_DT - cast - delay)).toBeLessThanOrEqual(2 * TICK_DT + 1e-8);
        }
        if (event.t === "groundBurst" && event.abilityId === a.id && a.kind === "groundAoe") {
          expect(event.radius).toBe(a.radius);
          expect(Math.abs(i * TICK_DT - cast - delay)).toBeLessThanOrEqual(2 * TICK_DT + 1e-8);
        }
      }
    }
    expect(events.filter(e => e.t === "abilityFire" && e.unit === u.id)).toMatchObject([{ abilityId: a.id, slot }]);
    if (a.kind === "foldOver") expect(events.filter(e => e.t === "foldBurst" && e.abilityId === a.id)).toHaveLength(1);
    if (a.kind === "groundAoe" && !a.seam && !a.unravel && !a.embroidery) {
      expect(events.filter(e => e.t === "groundBurst" && e.abilityId === a.id)).toHaveLength(1);
    }
  });
});

function lane(hero: string, distance: number) {
  const state = createMatch({ seed: 21, testGround: true, mode: "duel",
    players: [hero, "grakk"].map(champion => ({ champion, controller: "human" })) });
  state.phase = "fight";
  const u = championOfSlot(state, 0);
  const foe = championOfSlot(state, 1);
  Object.assign(u, { x: -4, z: 4.5, energy: rules.energy.max });
  const aim = { x: u.x + distance, z: u.z };
  Object.assign(foe, aim);
  const advance = (press: AbilitySlot[] = [], ex = false) => step(state, [{ ...emptyInput(), aim, press, ex: ex ? press : [] }]);
  return { u, foe, advance };
}

const straight = cases.filter(({ ability: a }) => a.kind === "projectile" && !a.tongue && !a.fan && !a.burst && !a.charge && !a.magneticReturn && !a.thrown);
it.each(straight)("checks flight time to first contact for $ability.id", ({ hero, slot, ability: a, ex }) => {
  if (a.kind !== "projectile") throw new Error(a.id);
  const { u, foe, advance } = lane(hero, 6);
  const travel = (6 - rules.projectile.muzzleOffset - a.radius - foe.radius) / a.speed;
  let released = -1;
  for (let i = 0; i <= Math.ceil(((a.castTime ?? 0) + travel) / TICK_DT) + 3; i++) {
    const events = advance(i ? [] : [slot], ex);
    if (events.some(e => e.t === "abilityFire" && e.unit === u.id && e.abilityId === a.id)) released = i;
    if (events.some(e => e.t === "damage" && e.target === foe.id && e.source === u.id)) {
      expect(released).toBeGreaterThanOrEqual(0);
      // Projectiles move on the release tick itself.
      expect(Math.abs((i - released + 1) * TICK_DT - travel)).toBeLessThanOrEqual(TICK_DT + 1e-8);
      return;
    }
  }
  throw new Error(`${a.id} missed a stationary target at 6 m`);
});

const empowered = cases.filter(({ ability: a }) => "empoweredOnHit" in a && a.empoweredOnHit);
it.each(empowered)("checks empowered timing, damage and control for $ability.id", ({ hero, slot, ability: a }) => {
  if (!("empoweredOnHit" in a) || !a.empoweredOnHit) throw new Error(a.id);
  const { u, foe, advance } = lane(hero, a.kind === "smash" ? a.distance : 1.7);
  u.weapon.power = "primary";
  const cast = ("empoweredCastTime" in a && a.empoweredCastTime) || a.castTime || 0;
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.ceil(cast / TICK_DT) + 3; i++) {
    const tick = advance(i ? [] : [slot]);
    if (tick.some(e => e.t === "abilityFire" && e.unit === u.id)) expect(Math.abs(i * TICK_DT - cast)).toBeLessThanOrEqual(TICK_DT + 1e-8);
    events.push(...tick);
  }
  expect(events).toContainEqual(expect.objectContaining({ t: "damage", target: foe.id, amount: a.empoweredOnHit.damage }));
  for (const effect of a.empoweredOnHit.status ?? []) {
    expect(events).toContainEqual(expect.objectContaining({ t: "status", unit: foe.id, status: effect.id, duration: effect.duration }));
  }
});

describe("duel ranges and recovery", () => {
  it.each([
    ["gochu", 3, 7, "mobility", 6],
    ["latch", 2.9, 8, "secondary", 5],
  ] as const)("%s can connect at the new edge and regains its approach on time", (id, reach, damage, slot, cooldown) => {
    for (const margin of [-0.05, 0.05]) {
      const { advance, foe } = lane(id, reach + 0.7 + margin);
      advance(["primary"]);
      for (let i = 0; i < 24; i++) advance();
      expect(foe.maxHp - foe.hp).toBe(margin < 0 ? damage : 0);
    }
    const { advance, u } = lane(id, 5);
    advance([slot]);
    for (let i = 0; i < 45 && !u.cooldowns[slot]; i++) advance();
    expect(Math.abs(u.cooldowns[slot] - cooldown)).toBeLessThanOrEqual(TICK_DT + 1e-8);
    for (let i = 0; i <= cooldown / TICK_DT; i++) advance();
    expect(u.cooldowns[slot]).toBe(0);
  });

  it("Borza's opening bolt hits for 12 before the streak bonus", () => {
    const { advance, foe } = lane("borza", 6);
    advance(["primary"]);
    for (let i = 0; i < 45; i++) advance();
    expect(foe.maxHp - foe.hp).toBe(12);
  });
});
