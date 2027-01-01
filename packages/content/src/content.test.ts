import { describe, expect, it } from "vitest";
import { flightTime, ABILITY_SLOTS, ARENA_WALL, IMMATERIAL_PHASES, immaterialOf, immaterialTime, BODY_IMPACT, BLURB_MAX_LENGTH, KNOCKBACK_WEAK, NARRATIVE_WORDS, SHOVE_WORDS, BLURB_MIN_LENGTH, DESCRIPTION_MAX_LENGTH, DETAIL_MAX_LENGTH, DETAILS_MAX_LINES, HEALTH_BLOCK, LABEL_MAX_LETTERS, LABEL_MAX_LETTERS_HARD, OBSTACLES, STATUSES, STATUS_DESCRIPTION_MAX_LENGTH, STATUS_IDS, abilityById, abilityLinksCompanion, arena, arenas, championList, companionLinks, worksWith, exBaseOf, healthBlocks, lab, parseRich, playableChampions, richToPlain, rules, saysDistance, score, surfaces, type Ability, type Champion, type OnHit, type ProjectileAbility, type StatusId, type StatusSpec } from "./index.ts";

/** A status as data makes sense for that status: a positive duration, and an amount where (and only where) it has one. */
const validStatus = (s: StatusSpec, where: string) => {
  const def = STATUSES[s.id];
  expect(def, `${where}: unknown status ${s.id}`).toBeDefined();
  expect(s.duration, `${where}: ${s.id} duration`).toBeGreaterThan(0);
  // A stance comes only with its own ability kind (counter, veil, hover), which reads that ability's numbers.
  expect(def.category, `${where}: ${s.id} is a stance`).not.toBe("stance");
  if (def.amount) expect(s.amount ?? 0, `${where}: ${s.id} needs an amount`).toBeGreaterThan(0);
  else expect(s.amount, `${where}: ${s.id} takes no amount`).toBeUndefined();
  if (def.amount === "fraction" && s.id === "slow") expect(s.amount!, `${where}: a slow below 100%`).toBeLessThan(1);
  // Damage reduction is never immunity: that is what `invulnerable` is for.
  if (s.id === "guard") expect(s.amount!, `${where}: a guard below 100%`).toBeLessThan(1);
  if (s.fading) expect(def.stacking, `${where}: only a "strongest" status can fade`).toBe("strongest");
  // What a spec may add belongs to one status each: a doom that heals its owner when it goes off, a jinx's price.
  if (s.drain !== undefined) {
    expect(s.id, `${where}: only a doom drains`).toBe("doom");
    expect(s.drain, where).toBeGreaterThan(0);
    expect(s.drain, `${where}: a drain heals less than it deals`).toBeLessThan(1);
  }
  expect(!!s.fizzle, `${where}: a jinx, and only a jinx, names what it costs`).toBe(s.id === "jinx");
};

const validOnHit = (h: OnHit, where = "onHit") => {
  expect(h.damage).toBeGreaterThanOrEqual(0);
  for (const s of h.status ?? []) validStatus(s, where);
  if (h.knockback) expect(h.knockback.duration).toBeGreaterThan(0);
  // A shove that fades with distance fades from its full strength down, between two distances that are apart.
  const f = h.knockback?.falloff;
  if (f) {
    expect(f.to, where).toBeGreaterThan(f.from);
    expect(f.min, where).toBeGreaterThan(0);
    expect(f.min, where).toBeLessThan(h.knockback!.distance);
  }
};

const onHits = (a: Ability): OnHit[] => {
  switch (a.kind) {
    case "projectile":
      // A drawn shot lands its full draw's onHit too (Borza's Windlass).
      return [a.onHit, ...(a.magneticReturn ? [a.magneticReturn.onHit] : []), ...(a.burst?.last ? [a.burst.last] : []), ...(a.charge ? [a.charge.full] : [])];
    case "nova":
    case "brace":
    case "smash":
      return [a.onHit];
    case "recoil":
      return [a.cone.onHit];
    case "groundAoe":
      return a.leaveZone ? [a.onHit, a.leaveZone.onTick] : [a.onHit];
    case "scurry":
      return a.trail ? [a.trail.zone.onTick] : [];
    case "dash":
      // Carrying the target along is a knockback in everything but name; a charge that throws has its own.
      return a.carry ? [{ ...a.onHit, knockback: { distance: a.carry.beyond, duration: a.duration } }] : [a.onHit];
    case "cone":
      return [a.onHit, ...(a.empoweredOnHit ? [a.empoweredOnHit] : []), ...(a.combo ? [a.combo.onHit] : [])];
    case "leap":
      return [a.landing.onHit];
    case "counter":
      return [a.punish];
    case "block":
      return a.punish ? [a.punish] : [];
    case "channel":
      return [a.onTick];
    case "roll":
      return [a.onHit];
    case "bristle":
      return [a.retaliate.projectile.onHit];
    case "blink":
      return [...(a.arrival ? [a.arrival.onHit] : []), ...(a.needleStep ? [a.needleStep.onHit] : [])];
    case "veil":
      return a.ambush ? [a.ambush] : [];
    case "firewall":
      return [a.onTick];
    case "faultLine":
      return [a.onHit];
    case "gulp":
      // What those it held take when they are let out, thrown along the aim.
      return [a.release];
    case "melt":
      return [a.onRise];
    // A fold that mirrors: what it lands on whoever it moves.
    case "foldOver":
      return [a.onHit];
    case "slowDome":
      // What the dome leaves on the enemies inside it: a touch, no damage.
      return [{ damage: 0, status: a.status }];
    case "heave":
      // What the throw lands when the catch leaves his hands.
      return [a.onHit];
    case "trap":
      // What it springs on the first enemy to step on it.
      return [a.onHit];
    case "buff":
      // A buff that goes on with a blow round the caster (Ferro's Plating).
      return a.blast ? [a.blast.onHit] : [];
    case "gust":
      // What the wind leaves on each enemy it first catches: a touch, no damage.
      return a.status ? [{ damage: 0, status: a.status }] : [];
    case "possess":
      // What its host takes: held while she is inside, struck as she bursts out.
      return [{ ...a.enemy.onHit, status: [{ id: "stun", duration: a.enemy.hold }] }];
    case "tide":
      return [a.onHit, a.ebb.onHit];
    default:
      return [];
  }
};

/** A slot's ability and, when it has one, its EX version: every rule about an ability holds for both. */
/** A companion command's cooldown, in seconds (GAME_DESIGN §5 "Character design guide"): the summon is a quarter of the bar and stays out. */
const COMMAND_COOLDOWN = { min: 10, max: 15 };

const versions = (a: Ability): Ability[] => (a.ex ? [a, a.ex] : [a]);
/** Every ability of a kit that has a text: the buttons, their EX versions, what a full mouth turns the basic attack into. */
const abilitiesWithText = (c: Champion): Ability[] => [...Object.values(c.abilities).flatMap((a) => (a ? versions(a) : [])), ...(c.mouth ? [c.mouth.spit] : [])];

describe("champion content", () => {
  it("has unique champion and ability ids", () => {
    const ids = championList.flatMap((c) => [c.id, ...Object.values(c.abilities).flatMap((a) => versions(a!).map((v) => v.id))]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids.filter((i) => i.includes("."))) expect(abilityById(id)?.id).toBe(id);
  });

  it("has at least two playable champions", () => {
    expect(playableChampions.length).toBeGreaterThanOrEqual(2);
  });

  for (const c of playableChampions) {
    describe(c.name, () => {
      it("fills every slot", () => {
        for (const slot of ABILITY_SLOTS) expect(c.abilities[slot], slot).toBeDefined();
        expect(c.abilities.companion!.kind).toBe("companionCommand");
        expect(c.companion).toBeDefined();
      });

      it("follows the slot roles: LMB attacks, RMB is the signature skill, Space moves, Q protects the caster (GAME_DESIGN §5, Character design guide)", () => {
        const { primary, secondary, mobility, q } = c.abilities;
        // New ability kinds get added to these lists together with the kind.
        expect(["projectile", "cone", "smash"], primary!.id).toContain(primary!.kind);
        // A delayed circle is a signature too when it is control, not a second blast (Phalena's Lullaby).
        // A shot only allies catch, which gives one of their buttons back, is a support's signature (Trill's Encore).
        expect(["projectile", "cone", "faultLine", "groundAoe", "encore"], secondary!.id).toContain(secondary!.kind);
        // (A switch trades places with the champion's double, or blinks and leaves a still image: Jana's. A melt that
        // carries its champion faster than a walk, under the floor or as smoke, is Battlerite's Burrow: Tenebra's.)
        expect(["blink", "leap", "dash", "scurry", "roll", "hover", "recoil", "switch", "melt", "possess"], mobility!.id).toContain(mobility!.kind);
        if (mobility!.kind === "melt") expect(mobility!.moveMultiplier, mobility!.id).toBeGreaterThan(1);
        // A buff that throws off what holds the caster (a cleanse) defends too: it is the answer to a snare or a pin.
        const purge = q!.kind === "buff" && (!!q!.cleanse || !!q!.frees);
        // A wind round her that blows the attacker off for a while defends too (Wingbeat).
        const gust = q!.kind === "gust";
        // A blast that also turns shots away defends against both a dive and a volley (a shelved Repulse, testKinds.ts).
        const repulse = q!.kind === "nova" && !!q!.deflect;
        // A quick burst at a point that throws enemies out of it is a peel (Battlerite's Clarity Potion, Lune's Repulse):
        // it answers a dive on her or on an ally, a breath after the press.
        const peel = q!.kind === "groundAoe" && !!q!.onHit.knockback && q!.delay <= 0.5;
        // A stance that turns the next direct hit into a popped double defends as a counter does (Jana's Fake Out).
        // A mouth held open swallows the shot or the blow that comes at it from in front (Chanchu's Open Wide).
        const maw = q!.kind === "maw";
        // Sinking out of reach for a moment, untouchable, defends as a brace does (Tenebra's Melt).
        const melt = q!.kind === "melt";
        // A buff that guards (a share off every hit for a moment) defends too, as long as it is only that: it stops no
        // shove and no control, so the answer to it is to move him (Rosmar's Blubber).
        const guards = q!.kind === "buff" && q!.status.some((s) => s.id === "guard" || s.id === "shield" || s.id === "pact");
        // A burst round her that sends whoever is on her running from her defends as a shove does, without the slam
        // (Efua's Dread).
        const dread = q!.kind === "nova" && !!q!.onHit.status?.some((s) => s.id === "fear");
        expect(q!.kind === "fakeOut" || guards || repulse || dread || q!.kind === "counter" || (q!.kind === "nova" && !!q!.self?.some((s) => s.id === "shield")) || q!.kind === "brace" || q!.kind === "gravityWell" || q!.kind === "veil" || q!.kind === "bristle" || q!.kind === "block" || peel || purge || gust || maw || melt, q!.id).toBe(true);
        expect(c.abilities.companion!.kind).toBe("companionCommand");
      });

      it("puts control on E: it holds, moves or shuts down the enemy, announced (ADR 0021, GAME_DESIGN §5)", () => {
        const e = c.abilities.e!;
        // (A jinx shuts down the enemy's next button and ends in a silence: control earned by their own press.)
        // (A rope holds the enemy within its reach and snaps into a root past it: control of where it can go, Tala's Lasso.)
        const CONTROL = new Set(["stun", "root", "adrift", "silence", "disarm", "slow", "ground", "sleep", "fear", "blind", "weaken", "jinx", "lure", "frog", "tied"]);
        const controls = (h: OnHit) => !!h.knockback || !!h.pull || !!h.status?.some((x) => CONTROL.has(x.id));
        // (A stripe that burns and slows whoever crosses it is control of where the enemy can go: Pyra's Firewall.)
        // A dome that slows the enemy's shots is control of a ranged kit (the control budget's rule 6: Trill's Fermata).
        const shots = e.kind === "slowDome" && e.shotSpeed < 1;
        // An E that is not control goes here, with the reason (the owner's call each time).
        const NOT_CONTROL: Record<string, string> = {
          // A pool that leaves light: no hold of its own, it makes the shoves of the rest of her kit carry further.
          "lune.moonring": "a setup for her shoves: it leaves light",
        };
        expect(e.kind === "wall" || shots || onHits(e).some(controls), e.id).toBe(!(e.id in NOT_CONTROL));
        // An EX on E is control too, as its button is.
        if (e.ex && !(e.id in NOT_CONTROL)) expect(onHits(e.ex).some(controls), e.ex.id).toBe(true);
        // On a cooldown, never on energy, and announced: a wind-up the enemy can see.
        expect(e.energyCost, e.id).toBeUndefined();
        expect(e.cooldown, e.id).toBeGreaterThanOrEqual(7);
        expect(e.castTime ?? 0, e.id).toBeGreaterThan(0);
        // Free hard control is short (the control budget's rule 1): what holds outright lasts at most 1.2 s.
        for (const h of onHits(e)) for (const st of h.status ?? []) if (["stun", "root", "adrift", "silence", "fear", "lure"].includes(st.id)) expect(st.duration, e.id).toBeLessThanOrEqual(1.2);
        for (const h of onHits(e)) for (const st of h.status ?? []) if (st.snap) expect(st.snap.duration, e.id).toBeLessThanOrEqual(1.2);
        // The silence a jinx ends in is the enemy's own press (rule 4), so it may hold longer: 2 s at most (the owner's
        // call, on Tenebra's Jinx).
        for (const h of onHits(e)) for (const st of h.status ?? []) if (st.fizzle) expect(st.fizzle.silence, e.id).toBeLessThanOrEqual(2);
      });

      it("can move an enemy: an ability or the companion knocks back or pulls (MECHANICS.md)", () => {
        // A champion that cannot shove at all goes here, with the reason. It can still be slammed, and its kit should
        // then hold an enemy in place for someone else's wall (GAME_DESIGN §5 "Character design guide").
        const NO_SHOVE: Record<string, string> = {
          // He throws himself at the enemy, not the enemy away: his Grapple Stake is a wall for an ally's shove, his Silk
          // Spray slows, and his Pounce off a wall stuns.
          latch: "throws himself, not the enemy",
        };
        const shoves = (h: OnHit) => h.knockback !== undefined || h.pull !== undefined;
        const cmd = c.companion!.command;
        // (A fork shoves when its owner's shot rings it.)
        const companion =
          cmd.kind === "roll" || cmd.kind === "pounce" || cmd.kind === "chase" ? shoves(cmd.onHit) : cmd.kind === "fork" ? shoves(cmd.pulse.onHit) : cmd.kind === "post" && !!cmd.launch && shoves(cmd.launch.onHit);
        // An EX version counts.
        const moves = companion || ABILITY_SLOTS.some((slot) => versions(c.abilities[slot]!).some((a) => onHits(a).some(shoves)));
        expect(moves, c.id).toBe(!(c.id in NO_SHOVE));
      });

      it("uses energy for the ultimate, energy and a cooldown for the command, cooldowns for the rest", () => {
        for (const slot of ABILITY_SLOTS) {
          const a = c.abilities[slot]!;
          if (slot === "ultimate") {
            expect(a.energyCost).toBe(rules.energy.max);
            expect(a.cooldown).toBe(0);
          } else if (slot === "companion") {
            // A command costs a quarter of the bar, and its companion stays out for seconds after it: a cooldown of
            // 10 to 15 s (GAME_DESIGN §5 "Character design guide").
            expect(a.energyCost).toBe(rules.energy.commandCost);
            expect(a.cooldown, a.id).toBeGreaterThanOrEqual(COMMAND_COOLDOWN.min);
            expect(a.cooldown, a.id).toBeLessThanOrEqual(COMMAND_COOLDOWN.max);
          } else {
            expect(a.energyCost).toBeUndefined();
            expect(a.cooldown).toBeGreaterThan(0);
          }
        }
      });

      it("has the expected EX abilities: one or two versions of its buttons for a quarter of the bar (one of two may cost half), on the button's cooldown (docs/GAME_DESIGN.md §4, EX abilities)", () => {
        const withEx = ABILITY_SLOTS.filter((slot) => c.abilities[slot]!.ex);
        // An EX's own timer belongs to the EX.
        for (const slot of ABILITY_SLOTS) expect(c.abilities[slot]!.exCooldown, c.abilities[slot]!.id).toBeUndefined();
        expect(withEx, c.id).toHaveLength(["ferro", "solara", "trill"].includes(c.id) ? 2 : 1);
        const { exCost, dearExCost } = rules.energy;
        const dear = withEx.filter((slot) => c.abilities[slot]!.ex!.energyCost === dearExCost);
        expect(dear.length, c.id).toBeLessThanOrEqual(withEx.length - 1);
        expect(withEx.filter(slot => !c.abilities[slot]!.ex!.shiftOnly)).toHaveLength(1);
        for (const slot of withEx) {
          const base = c.abilities[slot]!;
          const ex = base.ex!;
          // The command and the ultimate are already paid for with energy.
          expect(["primary", "secondary", "mobility", "q", "e"], ex.id).toContain(slot);
          expect([exCost, dearExCost], ex.id).toContain(ex.energyCost);
          // Whichever version is played, the button is on the same cooldown.
          expect(ex.cooldown, ex.id).toBe(base.cooldown);
          // A timer of its own only where the button's cannot hold the EX back (Fanfire, on a basic attack).
          if (ex.exCooldown !== undefined) expect(ex.exCooldown, ex.id).toBeGreaterThan(Math.max(1, base.cooldown));
          expect(ex.ex, ex.id).toBeUndefined();
          expect(ex.id, ex.id).not.toBe(base.id);
          expect(ex.name, ex.id).not.toBe(base.name);
          expect(exBaseOf(ex.id), ex.id).toBe(base);
          expect(exBaseOf(base.id), base.id).toBeUndefined();
        }
        expect(rules.energy.max % exCost).toBe(0);
        expect(dearExCost).toBe(2 * exCost);
      });

      it("raises every counter alike: a tenth of a second, rooted, 0.8 to 1.2 s, and the shared sounds", () => {
        // A counter is a signal both sides read the same way (docs/MECHANICS.md "Counters and stances"): the same short
        // wind-up, no walking while it is raised or held, a stance of the same order of length, the same sounds.
        const { castTime, minDuration, maxDuration } = rules.counter;
        for (const a of ABILITY_SLOTS.flatMap((slot) => versions(c.abilities[slot]!))) {
          if (a.kind !== "counter" && a.kind !== "fakeOut") continue;
          expect(a.castTime, a.id).toBe(castTime);
          expect(a.castMoveMultiplier, a.id).toBe(0);
          expect(a.moveMultiplier, a.id).toBe(0);
          expect(a.duration, a.id).toBeGreaterThanOrEqual(minDuration);
          expect(a.duration, a.id).toBeLessThanOrEqual(maxDuration);
          expect(a.sfx, a.id).toEqual({ fire: "counter_stance", hit: "counter_trigger" });
        }
      });

      it("keeps the counter's held sound to counters", () => {
        // counter_stance is the counter's signal: heard on anything else it says a counter is up when none is.
        for (const a of ABILITY_SLOTS.flatMap((slot) => versions(c.abilities[slot]!))) {
          if (a.kind === "counter" || a.kind === "fakeOut") continue;
          expect(Object.values(a.sfx ?? {}), a.id).not.toContain("counter_stance");
        }
      });

      it("has sane numbers", () => {
        expect(c.stats.hp).toBeGreaterThan(0);
        for (const a of ABILITY_SLOTS.flatMap((slot) => versions(c.abilities[slot]!))) {
          if (a.castTime !== undefined) expect(a.castMoveMultiplier, a.id).toBeDefined();
          onHits(a).forEach((h) => validOnHit(h, a.id));
          for (const st of a.self ?? []) validStatus(st, `${a.id} self`);
          if (a.kind === "buff") for (const st of a.status) validStatus(st, a.id);
          if (a.kind === "counter") for (const st of a.answered ?? []) validStatus(st, a.id);
          // What a kit puts on its own side or leaves behind as it goes: statuses like any other.
          for (const st of a.kind === "projectile" ? (a.throughAlly ?? []) : a.kind === "channel" ? (a.allyTick ?? []) : a.kind === "blink" ? (a.departure?.status ?? []) : []) validStatus(st, a.id);
          // A cloud left where a fake-out pops is for enemies, like a blink's puff.
          if (a.kind === "fakeOut") {
            for (const st of a.cloud?.status ?? []) {
              validStatus(st, a.id);
              expect(STATUSES[st.id].category, a.id).not.toBe("buff");
            }
            expect(a.duration, a.id).toBeGreaterThan(0);
            expect(a.step, a.id).toBeGreaterThan(0);
          }
          // Trading places and a hall of copies need doubles to make: the units for them are the command's spares.
          const doubles = c.companion!.command.kind === "double" ? c.companion!.command : undefined;
          if (a.kind === "switch" || a.kind === "mirrors") expect(doubles, a.id).toBeDefined();
          if (a.kind === "mirrors") {
            expect(a.count, a.id).toBeGreaterThan(1);
            expect(a.damage, a.id).toBeGreaterThan(0);
            expect(a.damage, a.id).toBeLessThanOrEqual(1);
            expect(a.switchCooldown, a.id).toBeGreaterThan(0);
          }
          // Healing over time and the like go to allies; a puff left behind is for enemies.
          for (const st of a.kind === "projectile" ? (a.throughAlly ?? []) : a.kind === "channel" ? (a.allyTick ?? []) : []) expect(STATUSES[st.id].category, a.id).toBe("buff");
          if (a.kind === "blink" && a.departure) for (const st of a.departure.status) expect(STATUSES[st.id].category, a.id).not.toBe("buff");
          // Feeding or blowing a lantern needs a lantern.
          const lantern = c.companion!.command.kind === "lantern";
          if ((a.kind === "projectile" && a.throughCompanion?.kind === "feed") || (a.kind === "channel" && a.feedsCompanion)) expect(lantern, a.id).toBe(true);
          if ((a.kind === "cone" || a.kind === "gust") && a.blowsCompanion !== undefined) {
            expect(lantern, a.id).toBe(true);
            expect(a.blowsCompanion, a.id).toBeGreaterThan(0);
          }
          if (a.kind === "buff" && a.spendsMagazine) {
            // What it spends has to be in the kit, and its statuses are written for a full drum.
            const drum = c.abilities.primary!.kind === "projectile" ? c.abilities.primary!.magazine : undefined;
            expect(drum, a.id).toBeDefined();
            expect(a.spendsMagazine.perRound, a.id).toBeGreaterThan(0);
            for (const st of a.status) expect(st.duration, a.id).toBeCloseTo(a.spendsMagazine.perRound * drum!.rounds);
          }
          if (a.kind === "projectile") {
            expect(a.range).toBeLessThan(arena.radius * 2);
            // A projectile must not skip over a champion between two ticks.
            expect(a.speed / rules.tickRate).toBeLessThan(a.radius + c.stats.radius);
          }
          for (const fan of a.kind === "projectile" && a.fan ? [a.fan] : a.kind === "bristle" && a.retaliate.fan ? [a.retaliate.fan] : []) {
            expect(fan.count, a.id).toBeGreaterThan(1);
            expect(fan.spreadDeg, a.id).toBeGreaterThan(0);
            // At most once round: two projectiles of a fan never fly the same way.
            expect(fan.count * fan.spreadDeg, a.id).toBeLessThanOrEqual(360);
          }
          if (a.kind === "projectile" && a.magazine) {
            expect(a.magazine.rounds, a.id).toBeGreaterThan(1);
            expect(a.magazine.reload, a.id).toBeGreaterThan(0);
            // Topping up by waiting is never quicker than emptying the drum and reloading.
            expect(a.magazine.idle, a.id).toBeGreaterThanOrEqual(a.magazine.reload);
            // A drum that runs hotter: a number for every round, the first the ability's own, never cooler than the one before.
            const heat = a.magazine.damage;
            if (heat && !a.unload) {
              expect(heat, a.id).toHaveLength(a.magazine.rounds);
              expect(heat[0], a.id).toBe(a.onHit.damage);
              for (let k = 1; k < heat.length; k++) expect(heat[k]!, a.id).toBeGreaterThanOrEqual(heat[k - 1]!);
            }
          }
          if (a.kind === "projectile" && a.pierce) {
            expect(a.pierce.count, a.id).toBeGreaterThan(0);
            // The last thing it reaches is still hit for something.
            expect(a.onHit.damage - a.pierce.count * a.pierce.damageLoss, a.id).toBeGreaterThan(0);
          }
          const through = a.kind === "projectile" ? a.throughCompanion : undefined;
          // A shot that knocks a mine on or sets it off needs a mine to do it to.
          if (through?.kind === "nudge" || through?.kind === "detonate") expect(c.companion!.command.kind, a.id).toBe("chase");
          // A shot stamped on whoever a circle holds needs a companion that draws one.
          if (through?.kind === "stamp") expect(c.companion!.command.kind, a.id).toBe("circle");
          if (a.kind === "projectile" && a.unload) {
            // Every round left flies at once: the fan is the full drum.
            expect(a.fan?.count, a.id).toBe(a.magazine?.rounds);
            expect(a.burst, a.id).toBeUndefined();
          }
          if (a.kind === "recoil") {
            expect(a.distance, a.id).toBeGreaterThan(0);
            expect(a.duration, a.id).toBeGreaterThan(0);
            expect(a.cone.halfAngleDeg, a.id).toBeLessThan(90);
            // What it refills or kicks on has to be in the kit.
            if (a.reloads) expect(c.abilities.primary!.kind === "projectile" && !!c.abilities.primary!.magazine, a.id).toBe(true);
            if (a.kicksCompanion) expect(c.companion!.command.kind === "chase" && !!c.companion!.command.kick, a.id).toBe(true);
          }
          if (a.kind === "roll") {
            expect(a.guard, a.id).toBeGreaterThan(0);
            expect(a.guard, a.id).toBeLessThan(1);
            expect(a.minRange, a.id).toBeLessThanOrEqual(a.maxRange);
          }
          if (a.kind === "maw") {
            // A mouth open all round would be a shield: it has a side, and what it does to a swallowed blow's dealer is control.
            expect(c.mouth, a.id).toBeDefined();
            expect(a.halfAngleDeg, a.id).toBeLessThan(180);
            expect(a.reach, a.id).toBeGreaterThan(c.stats.radius);
            for (const st of a.punish) {
              validStatus(st, a.id);
              expect(STATUSES[st.id].category, a.id).toBe("control");
            }
          }
          if (a.kind === "gulp") {
            for (const st of [...a.allyTick, ...a.allyRelease]) {
              validStatus(st, a.id);
              expect(STATUSES[st.id].category, a.id).toBe("buff");
            }
            expect(a.halfAngleDeg, a.id).toBeLessThan(90);
            expect(a.swell, a.id).toBeGreaterThanOrEqual(1);
            // Those inside take at least one tick before they are let out.
            expect(a.tickInterval, a.id).toBeLessThanOrEqual(a.hold);
            expect(a.cough, a.id).toBeGreaterThan(0);
          }
          // A tongue brings things into a mouth: the champion has one.
          if (a.kind === "projectile" && a.tongue) expect(c.mouth, a.id).toBeDefined();
          // A landing can only arm a primary with a heavy strike.
          if ((a.kind === "leap" && (a.landed || a.recast?.landed)) || (a.kind === "projectile" && a.tether?.landed)) {
            expect(c.abilities.primary, a.id).toHaveProperty("empoweredOnHit");
          }
          if (a.kind === "projectile" && a.tether) {
            // A line that reels its caster in is one shot, and the perch it ends on is short.
            expect(a.fan ?? a.burst ?? a.pierce, a.id).toBeUndefined();
            expect(a.tether.perch, a.id).toBeGreaterThan(0);
            expect(a.tether.stopDistance, a.id).toBeGreaterThanOrEqual(0);
          }
          if ((a.kind === "groundAoe" && (a.seam || a.unravel || a.embroidery || a.plantPins)) ||
              (a.kind === "buff" && a.plantPin) ||
              (a.kind === "counter" && a.knot) || (a.kind === "blink" && a.needleStep)) {
            const primary = c.abilities.primary;
            const pins = primary?.kind === "projectile" ? primary.needle : undefined;
            expect(pins?.limit, a.id).toBeGreaterThan(0);
            expect(pins?.duration, a.id).toBeGreaterThan(0);
            if (a.kind === "groundAoe" && a.plantPins) expect(a.plantPins, a.id).toBeLessThanOrEqual(pins!.limit);
            if (a.kind === "groundAoe" && a.unravel) {
              validStatus(a.unravel.status, a.id);
              expect(a.unravel.range, a.id).toBeGreaterThan(0);
              expect(a.unravel.travel, a.id).toBeGreaterThan(0);
              expect(a.unravel.interval, a.id).toBeGreaterThan(0);
              expect(a.unravel.hits, a.id).toBeLessThanOrEqual(pins!.limit);
              if (a.unravel.extras) expect(a.unravel.extras, a.id).toBe(2);
              if (a.unravel.returnCompanion) expect(c.companion?.command.kind, a.id).toBe("post");
            }
            if (a.kind === "groundAoe" && a.seam) {
              expect(a.seam.bends, a.id).toBeLessThanOrEqual(pins!.limit);
              expect(a.onHit.status?.some(s => s.id === "silence" && s.duration < a.seam!.silence), a.id).toBe(true);
            }
            if (a.kind === "groundAoe" && a.embroidery) {
              expect(a.embroidery.count, a.id).toBeLessThanOrEqual(pins!.limit);
              expect(a.embroidery.maxHits, a.id).toBeLessThanOrEqual(a.embroidery.count);
            }
          }
          if (a.kind === "leap" && a.recast) {
            // The second leap is the shorter one, and its window closes before the button is ready again.
            expect(a.recast.maxRange, a.id).toBeLessThanOrEqual(a.maxRange);
            expect(a.recast.window, a.id).toBeGreaterThan(a.duration);
            expect(a.recast.window, a.id).toBeLessThan(a.cooldown);
          }
          if (a.kind === "leap" && a.offWall) {
            expect(a.offWall.within, a.id).toBeGreaterThan(0);
            expect(a.offWall.reach, a.id).toBeGreaterThan(0);
            for (const st of a.offWall.status) validStatus(st, `${a.id} off a wall`);
          }
          if (a.kind === "counter" && a.vault) {
            // A vault lands behind an attacker it can reach, and never needs longer in the air than the stance lasts.
            expect(a.vault.behind, a.id).toBeGreaterThan(0);
            expect(a.vault.reach, a.id).toBeGreaterThan(a.vault.behind);
            expect(a.vault.duration, a.id).toBeGreaterThan(0);
            expect(a.vault.duration, a.id).toBeLessThan(a.duration);
          }
          if (a.kind === "bristle") {
            expect(a.reduction, a.id).toBeGreaterThan(0);
            expect(a.reduction, a.id).toBeLessThan(1);
            // A stance that guards every side at once is a shield: it has to leave a side open.
            expect(a.halfAngleDeg, a.id).toBeLessThan(180);
            expect(a.retaliate.interval, a.id).toBeGreaterThan(0);
          }
          // What a landing beside an ally gives the two of them: buffs, like anything a kit puts on its own side.
          if (a.kind === "leap") {
            for (const st of a.landing.allies ?? []) {
              validStatus(st, a.id);
              expect(STATUSES[st.id].category, a.id).toBe("buff");
            }
          }
          if (a.kind === "projectile" && a.allyCooldown !== undefined) expect(a.allyCooldown, a.id).toBeGreaterThan(0);
          // A shot that rings a fork needs a fork to ring.
          if (a.kind === "projectile" && a.throughCompanion?.kind === "ring") expect(c.companion!.command.kind, a.id).toBe("fork");
          if (a.kind === "encore") {
            expect(a.range, a.id).toBeLessThan(arena.radius * 2);
            // Like any shot, it must not skip over a champion between two ticks.
            expect(a.speed / rules.tickRate, a.id).toBeLessThan(a.radius + c.stats.radius);
            // Thrown at nothing to give back, the button comes back sooner, not later.
            expect(a.emptyCooldown, a.id).toBeGreaterThan(0);
            expect(a.emptyCooldown, a.id).toBeLessThan(a.cooldown);
          }
          if (a.kind === "slowDome") {
            // It slows shots, never stops them (a gravity well swallows) and never speeds them up.
            expect(a.shotSpeed, a.id).toBeGreaterThan(0);
            expect(a.shotSpeed, a.id).toBeLessThan(1);
            expect(a.tickInterval, a.id).toBeGreaterThan(0);
            for (const st of a.status) {
              // For the enemy, and put on again before it runs out, so standing in the dome is one unbroken status.
              expect(STATUSES[st.id].category, a.id).not.toBe("buff");
              expect(st.duration, a.id).toBeGreaterThan(a.tickInterval);
              // A cooldown that ran 100% slower would never end.
              if (STATUSES[st.id].modifies?.cooldownRate === "less") expect(st.amount!, a.id).toBeLessThan(1);
            }
          }
          if (a.kind === "rewind") {
            expect(a.radius, a.id).toBeGreaterThan(0);
            expect(a.seconds, a.id).toBeGreaterThan(0);
            // The history is coarse (it travels in every snapshot), but fine enough that "then" is the time on the button.
            expect(a.sampleInterval, a.id).toBeGreaterThanOrEqual(0.1);
            expect(a.sampleInterval, a.id).toBeLessThanOrEqual(a.seconds / 10);
            // An undo that could not be stopped would have no answer.
            expect(a.castTime ?? 0, a.id).toBeGreaterThan(0);
            expect(c.bot.rewindWorth, a.id).toBeGreaterThan(0);
          }
        }
      });

      it("announces every shove: a wind-up, or a short shove from the defensive slot", () => {
        // A shove that comes with no warning is allowed only on Q, the defensive answer, and only a short one.
        // 3.5: the owner's number, set for Lune's first Repulse (an instant nova).
        const UNANNOUNCED_SHOVE = 3.5;
        /** The shortest wind-up a shove is announced with anywhere else in the game (a charge). */
        const REACTION_TO_SHOVE = 0.2;
        for (const [slot, a] of ABILITY_SLOTS.flatMap((s) => versions(c.abilities[s]!).map((v) => [s, v] as const))) {
          if (a.kind === "dash") expect(a.castTime ?? 0, a.id).toBeGreaterThan(0);
          // A roll spins up on the spot first: that is its warning, no shorter than a charge's.
          if (a.kind === "roll") expect(a.windup, a.id).toBeGreaterThanOrEqual(REACTION_TO_SHOVE);
          const shoves = onHits(a).some((h) => h.knockback !== undefined || h.pull !== undefined);
          // A veil's ambush is landed by the basic attack, which has its own wind-up (checked below).
          const warned = (a.castTime ?? 0) > 0 || a.kind === "brace" || a.kind === "leap" || a.kind === "counter" || a.kind === "roll" || a.kind === "veil";
          if (a.kind === "veil" && a.ambush) expect(c.abilities.primary!.castTime ?? 0, a.id).toBeGreaterThanOrEqual(REACTION_TO_SHOVE);
          if (shoves && !warned) {
            expect(slot, a.id).toBe("q");
            for (const h of onHits(a)) if (h.knockback) expect(h.knockback.distance, a.id).toBeLessThanOrEqual(UNANNOUNCED_SHOVE);
          }
        }
        const cmd = c.companion!.command;
        if (cmd.kind === "roll") expect(cmd.windup, c.companion!.id).toBeGreaterThan(0);
        // A double repeats shots (its kit's own projectile buttons) for a share of their damage, and the kit has a
        // unit for every double it can have out at once: a switch's still image, a hall's copies.
        if (cmd.kind === "double") {
          for (const slot of cmd.repeats) {
            const a = c.abilities[slot]!;
            // A plain shot: one projectile a press (a fan, a volley or a drum is not repeated).
            expect(a.kind === "projectile" && !a.fan && !a.burst && !a.magazine, slot).toBe(true);
          }
          expect(cmd.damage, c.companion!.id).toBeGreaterThan(0);
          expect(cmd.damage, c.companion!.id).toBeLessThanOrEqual(1);
          const kit = ABILITY_SLOTS.map((slot) => c.abilities[slot]!);
          const needed = kit.reduce((n, a) => n + (a.kind === "switch" ? 1 : a.kind === "mirrors" ? a.count - 1 : 0), 0);
          expect(cmd.spares, c.companion!.id).toBeGreaterThanOrEqual(needed);
          // It passes for its owner: the same body. It may run faster than she does (Jana's does,
          // so it is out before it can be read), never slower.
          expect(c.companion!.radius, c.companion!.id).toBe(c.stats.radius);
          expect(c.companion!.commandSpeed, c.companion!.id).toBeGreaterThanOrEqual(rules.movement.speed);
        }
        // A lantern's light is put on again before it runs out, so standing in it heals without a gap; it grows from
        // its base to its most by feeding, and it heals no more than the heal cap would let through anyway.
        if (cmd.kind === "lantern") {
          expect(cmd.linger, c.companion!.id).toBeGreaterThan(cmd.interval);
          expect(cmd.light.max, c.companion!.id).toBeGreaterThan(cmd.light.base);
          expect(cmd.feed.light, c.companion!.id).toBeGreaterThan(0);
          expect(cmd.feed.heal, c.companion!.id).toBeLessThanOrEqual(c.companion!.hp);
          expect(cmd.light.base * cmd.duration, c.companion!.id).toBeLessThanOrEqual(rules.healCap.margin);
        }
        // A stake stands, breaks, and comes down when another goes in; it is a post, not a wall: no wider than a body,
        // so it is cover for little more than one.
        if (cmd.kind === "stake") {
          expect(cmd.duration, c.companion!.id).toBeGreaterThan(0);
          expect(cmd.radius, c.companion!.id).toBeGreaterThan(0);
          expect(cmd.radius, c.companion!.id).toBeLessThanOrEqual(c.stats.radius);
          expect(cmd.hp, c.companion!.id).toBeGreaterThan(0);
          expect(cmd.maxActive, c.companion!.id).toBeGreaterThanOrEqual(1);
        }
        // A mine lies in plain sight before it wakes, for longer than the shortest wind-up of a shove, and its reach
        // is no more than a champion walks in that time: whoever walks away at once is out of it. Its blast
        // is smaller than its reach, so a mine that picked nobody hurts nobody who kept that distance.
        if (cmd.kind === "chase") {
          expect(cmd.armTime, c.companion!.id).toBeGreaterThan(REACTION_TO_SHOVE);
          expect(cmd.acquireRadius, c.companion!.id).toBeLessThanOrEqual(cmd.armTime * rules.movement.speed);
          expect(cmd.radius, c.companion!.id).toBeLessThan(cmd.acquireRadius);
          expect(cmd.fuse, c.companion!.id).toBeGreaterThan(0);
        }
        // A fork's hum is put on again before it runs out. Its pulse is announced by its reach on the ground (inside
        // the hum's) and by the wind-up of the shot that rings it; it is a short shove, and never twice in a row.
        if (cmd.kind === "fork") {
          for (const st of cmd.aura.status) {
            validStatus(st, c.companion!.id);
            expect(STATUSES[st.id].category, c.companion!.id).toBe("buff");
            expect(st.duration, c.companion!.id).toBeGreaterThan(cmd.aura.interval);
          }
          validOnHit(cmd.pulse.onHit, c.companion!.id);
          expect(cmd.pulse.radius, c.companion!.id).toBeLessThanOrEqual(cmd.aura.radius);
          expect(cmd.pulse.cooldown, c.companion!.id).toBeGreaterThan(0);
          expect(cmd.pulse.onHit.knockback?.distance ?? 0, c.companion!.id).toBeLessThanOrEqual(UNANNOUNCED_SHOVE);
          const ringers = ABILITY_SLOTS.flatMap((s) => versions(c.abilities[s]!)).filter((a) => a.kind === "projectile" && a.throughCompanion?.kind === "ring");
          expect(ringers.length, c.companion!.id).toBeGreaterThan(0);
          for (const a of ringers) expect(a.castTime ?? 0, a.id).toBeGreaterThanOrEqual(REACTION_TO_SHOVE);
        }
        // A spirit that hangs or sits: what it gives its host is put on again before it runs out; an enemy gets what
        // holds it back, its own side what helps; it is never out longer than its cap, and the button that feeds it
        // is a shot of the kit. A shot that it flies for, and a burst that goes off round it, need a spirit.
        if (cmd.kind === "spirit") {
          for (const st of cmd.enemy.status) {
            validStatus(st, c.companion!.id);
            expect(STATUSES[st.id].category, c.companion!.id).not.toBe("buff");
            expect(st.duration, c.companion!.id).toBeGreaterThan(cmd.interval);
          }
          for (const st of cmd.ally.status) {
            validStatus(st, c.companion!.id);
            expect(STATUSES[st.id].category, c.companion!.id).toBe("buff");
          }
          for (const st of cmd.ally.status) expect(st.duration, c.companion!.id).toBeGreaterThan(cmd.interval);
          expect(cmd.enemy.fearLonger, c.companion!.id).toBeGreaterThan(0);
          expect(cmd.sit.radius, c.companion!.id).toBeGreaterThan(0);
          expect(cmd.sit.reach, c.companion!.id).toBeGreaterThanOrEqual(cmd.sit.radius);
          expect(cmd.sit.behind, c.companion!.id).toBeLessThanOrEqual(c.stats.radius);
          expect(cmd.sit.duration, c.companion!.id).toBeGreaterThan(cmd.yank.windup);
          expect(cmd.feed.seconds, c.companion!.id).toBeGreaterThan(0);
          // Fed without a miss, it still runs out: a hit adds less than the time to the next one.
          const feed = c.abilities[cmd.feed.slot]!;
          expect(feed.kind, c.companion!.id).toBe("projectile");
          expect(cmd.feed.seconds, c.companion!.id).toBeLessThan((feed.castTime ?? 0) + feed.cooldown);
          if (cmd.feed.cutCooldown) {
            expect(cmd.feed.cutCooldown.seconds, c.companion!.id).toBeGreaterThan(0);
            expect(c.abilities[cmd.feed.cutCooldown.slot], c.companion!.id).toBeDefined();
          }
          validOnHit(cmd.yank.onHit, c.companion!.id);
          // The link holds as far as the spirit is sent, with room to walk, and is seen to strain before it snaps.
          expect(cmd.leash.range, c.companion!.id).toBeGreaterThan(cmd.maxRange);
          expect(cmd.leash.strain, c.companion!.id).toBeLessThan(cmd.leash.range);
          expect(cmd.yank.windup, c.companion!.id).toBeGreaterThanOrEqual(REACTION_TO_SHOVE);
          expect(c.companion!.flying, c.companion!.id).toBe(true);
        }
        for (const a of ABILITY_SLOTS.flatMap((s) => versions(c.abilities[s]!))) {
          if ((a.kind === "projectile" && a.companionCharge) || (a.kind === "nova" && a.companionBurst)) expect(cmd.kind, a.id).toBe("spirit");
          if (a.kind === "nova" && a.companionBurst) expect(a.companionBurst.radius, a.id).toBeGreaterThan(0);
          // The spirit's flight is the shot's own warning: it is wound up, as any shove is.
          if (a.kind === "projectile" && a.companionCharge) expect(a.castTime ?? 0, a.id).toBeGreaterThanOrEqual(REACTION_TO_SHOVE);
        }
        // A resting companion knocked on shoves without curling up first: the blow that sends it is the warning.
        for (const slot of ABILITY_SLOTS) {
          const a = c.abilities[slot]!;
          if ((a.kind !== "smash" && a.kind !== "dash") || a.companionPush === undefined) continue;
          expect(cmd.kind, a.id).toBe("roll");
          expect(a.companionPush, a.id).toBeGreaterThan(0);
          expect(a.castTime ?? 0, a.id).toBeGreaterThan(0);
        }
      });

      it("keeps every dangerous ability dodgeable (pillar: readable and dodgeable)", () => {
        // From the button press to the hit at mid range there must be time to react and step aside.
        const REACTION = 0.3;
        for (const a of (["secondary", "ultimate"] as const).flatMap((slot) => versions(c.abilities[slot]!))) {
          const cast = a.castTime ?? 0;
          if (a.kind === "projectile") expect(cast + a.range / 2 / a.speed, a.id).toBeGreaterThan(REACTION);
          if (a.kind === "groundAoe") {
            // An instant bloom only affects allies. Keep the reaction window for every hostile area.
            if (a.allies?.bloom) {
              expect(a.onHit, a.id).toEqual({ damage: 0 });
              expect(a.delay, a.id).toBe(0);
              continue;
            }
            // Nor is there anything to step out of in a circle that does nothing at all to an enemy (Transfusion).
            if (a.onHit.damage === 0 && Object.keys(a.onHit).length === 1) continue;
            // Unravel's delay ends at launch. The first needle reaches mid-path halfway through its flight.
            const travel = a.unravel?.travel ?? 0;
            expect(cast + a.delay + travel / 2, a.id).toBeGreaterThan(REACTION * 2);
            // Even standing directly on the pins, a target has time to avoid the weakening hit.
            if (a.unravel) expect(cast + a.delay + (a.unravel.hits - 1) * a.unravel.interval, a.id).toBeGreaterThan(REACTION * 2);
          }
          // A fold is walked out of like a delayed circle, and its far side is as deep as a circle is wide.
          if (a.kind === "foldOver") expect(cast + a.delay, a.id).toBeGreaterThan(REACTION * 2);
        }
      });
    });
  }
});

/** Every number anywhere inside a value (an ability, a champion with its companion), however deep. */
const numbersIn = (v: unknown, out = new Set<number>()): Set<number> => {
  if (typeof v === "number") out.add(v);
  else if (v && typeof v === "object") for (const x of Object.values(v)) numbersIn(x, out);
  return out;
};

/**
 * The distances an ability has, in metres, for a {… m} of its description to stand for one of them: its reaches
 * and radii, a wall's length, its shoves and how far a shove's strength falls off, a companion command's companion, a
 * status counted in metres (blind's sight). Not its EX version's: that is described on its own.
 */
const DISTANCE_KEYS = new Set(["range", "maxRange", "minRange", "radius", "empoweredRadius", "distance", "punishRange", "revealRange", "acquireRadius", "searchRange", "drag", "over", "beyond", "from", "to", "min", "step", "reach", "depth", "companionRise", "width", "link", "ringsCompanion"]);
const distancesIn = (v: unknown, out: number[] = []): number[] => {
  if (Array.isArray(v)) {
    for (const x of v) distancesIn(x, out);
    return out;
  }
  if (!v || typeof v !== "object") return out;
  const o = v as Record<string, unknown>;
  if (typeof o.id === "string" && typeof o.amount === "number" && Object.hasOwn(STATUSES, o.id) && STATUSES[o.id as StatusId].amount === "meters") out.push(o.amount);
  for (const [k, x] of Object.entries(o)) {
    if (k === "ex" || k === "visual" || k === "vfx" || k === "bot") continue;
    if (typeof x === "number") {
      if (DISTANCE_KEYS.has(k)) out.push(x);
      if (k === "halfLength") out.push(x * 2);
    } else distancesIn(x, out);
  }
  return out;
};
/** How far each of an ability's shoves throws (its `knockback.distance`es), not its EX version's. */
const knockbacksIn = (v: unknown, out: number[] = []): number[] => {
  if (!v || typeof v !== "object") return out;
  for (const [k, x] of Object.entries(v)) {
    if (k === "ex") continue;
    if (k === "knockback" && x && typeof x === "object" && typeof (x as { distance?: unknown }).distance === "number") out.push((x as { distance: number }).distance);
    knockbacksIn(x, out);
  }
  return out;
};
/**
 * Every shove in `v` at its weakest: its distance, or what a `falloff` leaves of it at the end of its reach. A throw
 * over the thrower (`over`) is not a shove of a distance: it is always strong.
 */
const weakestShovesIn = (v: unknown, out: number[] = []): number[] => {
  if (!v || typeof v !== "object") return out;
  for (const [k, x] of Object.entries(v)) {
    if (k === "ex") continue;
    const kb = x as { distance?: unknown; over?: unknown; falloff?: { min: number } };
    if (k === "knockback" && x && typeof x === "object" && typeof kb.distance === "number" && kb.over === undefined) out.push(kb.falloff ? Math.min(kb.distance, kb.falloff.min) : kb.distance);
    weakestShovesIn(x, out);
  }
  return out;
};
/** What an ability's {… m} may stand for: its own distances, and its companion's for a companion command. */
// (A cone that throws its caster's jar names how far the jar flies: the toss is the jar's.)
const abilityDistances = (c: Champion, a: Ability): number[] =>
  distancesIn(a.kind === "companionCommand" ? [a, c.companion] : a.kind === "cone" && a.tossesCompanion && c.companion?.command.kind === "jar" ? [a, c.companion.command.toss] : a);
/** The words of the old distance scale (short range, a wide circle…): a distance is said in metres now (docs/WRITING.md). */
const OLD_DISTANCE_WORDS = /\b(short|mid|long) range\b|\ba (short|fair) way\b|\b(wide|small) circle\b/i;

describe("immaterial frames (ImmaterialSpec, ADR 0047)", () => {
  const every = championList.flatMap((c) => Object.values(c.abilities).flatMap((b) => (b ? versions(b) : [])).map((a) => ({ c, a })));
  const framed = every.filter(({ a }) => immaterialOf(a));
  /**
   * The owner's calls past the rule (ADR 0047, "Consequences"): frames from the press itself and longer than half a
   * second. Senba's Slip (8 December 2026): through its whole wind-up and 0.3 s after she arrives, 0.6 s in all.
   * Moonbeam hides Lune for 0.6 s and protects the 0.1 s return. She cannot attack throughout.
   * Solara's Sunrise (30 December 2026): the whole dash, both ends of it.
   */
  const OWNER_FRAMES: Record<string, number> = { "fold.slip": 0.6, "lune.moonbeam": 0.7, "solara.rise": 0.35 };

  it("are cut from the phase the kind has: a blink's or a switch's wind-up, a leap's, a dash's or a slide's way", () => {
    for (const { a } of framed) {
      const phase = IMMATERIAL_PHASES[a.kind as keyof typeof IMMATERIAL_PHASES];
      expect(phase, `${a.id}: a ${a.kind} has no frames to cut`).toBeDefined();
      expect(immaterialOf(a)!.phase, a.id).toBe(phase);
    }
  });

  it("leave the take-off and the landing within reach, and some frames between them", () => {
    for (const { c, a } of framed) {
      const spec = immaterialOf(a)!;
      if (OWNER_FRAMES[a.id] === undefined) expect(spec.skipStart, `${a.id}: the first moment can be hit`).toBeGreaterThan(0);
      else expect(spec.skipStart, a.id).toBeGreaterThanOrEqual(0);
      expect(spec.skipEnd, a.id).toBeGreaterThanOrEqual(0);
      // A way that ends on the ground in the open (a leap, a dash) is within reach as it comes down too; a blink's end
      // is its arrival, which is the next frame.
      if (spec.phase === "travel" && OWNER_FRAMES[a.id] === undefined) expect(spec.skipEnd, `${a.id}: the landing can be hit`).toBeGreaterThan(0);
      expect(immaterialTime(a, c.companion), `${a.id}: frames left between both ends`).toBeGreaterThan(0);
    }
  });

  it("are short: a moment, never a stance (Battlerite's are 0.1–0.5 s)", () => {
    for (const { c, a } of framed) expect(immaterialTime(a, c.companion), a.id).toBeLessThanOrEqual((OWNER_FRAMES[a.id] ?? 0.5) + 1e-9);
  });

  it("run on after the way only out of a wind-up (a blink, a switch), for a moment", () => {
    for (const { a } of framed) {
      const after = immaterialOf(a)!.after;
      if (after === undefined) continue;
      expect(immaterialOf(a)!.phase, `${a.id}: frames after the way are a wind-up's`).toBe("windup");
      expect(after, a.id).toBeGreaterThan(0);
    }
  });

  it("go to every teleport of a champion's own: 0.2 to 0.3 s, the owner's calls aside", () => {
    for (const { a } of every) {
      if (a.kind !== "blink" && a.kind !== "switch" && a.kind !== "mirrors") continue;
      expect(immaterialOf(a), `${a.id}: a ${a.kind} without frames`).toBeDefined();
      if (OWNER_FRAMES[a.id] !== undefined) continue;
      expect(immaterialTime(a), a.id).toBeGreaterThanOrEqual(0.2 - 1e-9);
      expect(immaterialTime(a), a.id).toBeLessThanOrEqual(0.3 + 1e-9);
    }
  });

  it("are said in the description, and only where there are some (an EX says them only if they are not its button's)", () => {
    for (const { a } of every) {
      const says = a.description.includes("*Immaterial*");
      const base = exBaseOf(a.id);
      if (base && base !== a && JSON.stringify(immaterialOf(base)) === JSON.stringify(immaterialOf(a))) {
        expect(says, `${a.id}: an EX says only what is different (docs/WRITING.md §2)`).toBe(false);
        continue;
      }
      expect(says, `${a.id}: says *Immaterial* exactly when it has frames`).toBe(!!immaterialOf(a));
    }
  });
});

describe("in the air (flightTime, ADR 0067)", () => {
  it("is said in the description exactly where the ability jumps, and an EX does not repeat it", () => {
    for (const c of championList) {
      for (const base of Object.values(c.abilities)) {
        if (!base) continue;
        expect(base.description.includes("*Airborne*"), base.id).toBe(flightTime(base) > 0);
        if (base.ex) expect(base.ex.description.includes("*Airborne*"), base.ex.id).toBe(flightTime(base.ex) > 0 && flightTime(base) === 0);
      }
    }
  });

  it("is a jump's own: Krom's is his wind-up less the time he is still on the floor", () => {
    const line = abilityById("cairn.faultLine")!;
    expect(flightTime(line)).toBeCloseTo(0.64);
    expect(flightTime(abilityById("cairn.ram")!)).toBe(0);
  });
});

describe("what works with R (links.ts)", () => {
  it("links R to two regular slots and keeps X independent, apart from the known design debt", () => {
    // Remove each exception when its kit is revised (GAME_DESIGN.md, R).
    const legacyUltimates = new Set(["quill", "tally", "hush", "ferro"]);
    for (const c of playableChampions) {
      const links = companionLinks(c);
      const regular = links.filter((s) => s !== "ultimate");
      expect(regular.length, c.name).toBeGreaterThanOrEqual(c.id === "quill" ? 1 : 2);
      if (!legacyUltimates.has(c.id)) expect(links, c.name).not.toContain("ultimate");
    }
  });

  it("a companion's own links name buttons its owner has, not R, and none its data already shows", () => {
    for (const c of playableChampions) {
      for (const s of c.companion?.links ?? []) {
        expect(s, `${c.id}: a link to R itself`).not.toBe("companion");
        expect(c.abilities[s], `${c.id}: a link to an empty slot ${s}`).toBeDefined();
        expect(abilityLinksCompanion(c.abilities[s]!), `${c.id}.${s} works with R by its data already: drop it from links`).toBe(false);
      }
    }
  });

  it("goes both ways: R works with each linked button, and each of them with R", () => {
    for (const c of playableChampions) {
      if (!c.abilities.companion) continue;
      for (const s of companionLinks(c)) expect(worksWith(c, s), `${c.id}.${s}`).toEqual(["companion"]);
      expect(worksWith(c, "companion")).toEqual(companionLinks(c));
    }
  });

  it("Rosmar's Harpoon and Belly Slide work with his Anchor, read off their data", () => {
    const haul = playableChampions.find((c) => c.id === "haul")!;
    expect(companionLinks(haul)).toEqual(["secondary", "mobility"]);
    expect(haul.companion?.links).toBeUndefined();
  });
});

describe("rules a description names", () => {
  it("ties stated wind-ups and direct damage to their own fields, including empowered wind-ups", () => {
    for (const c of playableChampions) {
      const buttons = Object.values(c.abilities).flatMap(a => a ? versions(a) : []);
      if (c.mouth) buttons.push(c.mouth.spit);
      for (const a of buttons) {
        const times = Array.from(a.description.matchAll(/\{([\d.]+) s\} wind-up/g), m => Number(m[1]));
        if (times.length) {
          expect(times[0], a.id).toBe(a.castTime);
          if (times.length > 1) expect(times.slice(1), a.id).toEqual(["empoweredCastTime" in a ? a.empoweredCastTime : undefined]);
        }
        // EX cards only list the changes. On the base button, another value of the same kit cannot
        // stand in for the hit's damage (a duration, a range, another ability's damage).
        if (!exBaseOf(a.id) && "onHit" in a && a.onHit?.damage) {
          expect(a.description, a.id).toContain(`{${a.onHit.damage} damage}`);
          if (a.onHit.wakeDamage) expect(a.description, a.id).toContain(`{${a.onHit.wakeDamage} damage}`);
        }
      }
    }
  });

  it("distinguishes cast from delay, reach from radius and base from conditional hits", () => {
    for (const c of playableChampions) {
      for (const a of Object.values(c.abilities)) {
        if (!a) continue;
        const quoted = (value: number, unit: string) => expect(a.description, a.id).toContain(`{${value} ${unit}}`);
        if (a.kind === "projectile" || a.kind === "cone") quoted(a.range, "m");
        if (a.kind === "projectile" && a.splash) quoted(a.splash.radius, "m");
        if (a.kind === "leap" && a.landing?.radius) quoted(a.landing.radius, "m");
        if (a.kind === "groundAoe" && !a.seam && !a.unravel && !a.embroidery) quoted(a.radius, "m");
        if ((a.kind === "groundAoe" || a.kind === "foldOver") && a.delay) {
          quoted(a.castTime!, "s");
          quoted(a.delay, "s");
        }
        if ("empoweredOnHit" in a && a.empoweredOnHit?.damage) quoted(a.empoweredOnHit.damage, "damage");
        if (a.kind === "projectile" && a.burst?.last?.damage) quoted(a.burst.last.damage, "damage");
      }
    }
  });

  it("Moonshard's description gives light's meters as the rule has it (rules.displacement, not Lune's own numbers)", () => {
    expect(abilityById("lune.moonshard")?.description).toContain(`{${rules.displacement.lightPerStack} m}`);
  });
  it("Ebb and Undertow have strong base knockbacks before light", () => {
    const ebb = abilityById("lune.ebb") as ProjectileAbility;
    const ex = ebb.ex as ProjectileAbility;
    expect(ebb.onHit.knockback!.distance).toBe(2.5);
    expect(ebb.onHit.knockback!.distance).toBeGreaterThanOrEqual(rules.impact.minShove);
    expect(ex.onHit.knockback!.distance).toBe(3.5);
    expect(ex.onHit.light?.stacks).toBe(3);
  });
});

describe("projectiles do not pass through what they should hit", () => {
  // A projectile is moved a tick's flight at a time and tested where it lands, so a step longer than the thinnest thing
  // it can meet (a wall's depth and its own breadth on both sides) could carry it through. Battlerite-fast shots
  // are held to it here.
  const thinnest = Math.min(
    ...Object.values(arenas).flatMap((l) => (l.obstacles ?? []).map((o) => Math.min(("halfWidth" in o ? o.halfWidth : Infinity) ?? Infinity, ("halfDepth" in o ? o.halfDepth : Infinity) ?? Infinity))),
  );
  const specs: { id: string; speed: number; radius: number }[] = [];
  const walk = (o: unknown, id: string): void => {
    if (!o || typeof o !== "object") return;
    const r = o as Record<string, unknown>;
    if (typeof r.speed === "number" && typeof r.radius === "number" && typeof r.range === "number") specs.push({ id, speed: r.speed, radius: r.radius });
    for (const [k, v] of Object.entries(r)) if (k !== "visual") walk(v, `${id}.${k}`);
  };
  for (const c of playableChampions) walk({ abilities: c.abilities, companion: c.companion }, c.id);
  it("steps less than a wall's depth and its own breadth in a tick", () => {
    expect(Number.isFinite(thinnest)).toBe(true);
    expect(specs.length).toBeGreaterThan(20);
    for (const p of specs) expect(p.speed / rules.tickRate, p.id).toBeLessThan(2 * (thinnest + p.radius));
  });
});

describe("a basic attack", () => {
  it("carries no slow of its own, as none of Battlerite's does: a slow on one is a reward (an empowered hit, a chain's last swing)", () => {
    const plain = (a: Ability) => {
      const r = a as { onHit?: OnHit; kindled?: { onHit: OnHit } };
      return [r.onHit, r.kindled?.onHit].filter((h): h is OnHit => !!h);
    };
    // The owner's calls, each with why (docs/GAME_DESIGN.md §3): a slow too short to stick a fight to its target.
    const EXCEPTIONS: Record<string, string> = { "gulp.spitball": "spit sticks for a moment: a fading 40% for 0.3 s, gone before the next one" };
    for (const c of playableChampions) {
      const a = c.abilities.primary!;
      for (const v of [a, ...(a.ex ? [a.ex] : [])]) {
        if (EXCEPTIONS[v.id]) continue;
        for (const h of plain(v)) expect(h.status?.some((s) => s.id === "slow") ?? false, v.id).toBe(false);
      }
    }
  });
});

/**
 * Walking while winding up (`castMoveMultiplier`, docs/GAME_DESIGN.md §5 "Character design guide"): a shot costs a ranged
 * champion ground, more the harder it hits, as in Battlerite (its ranged M1 keeps 0.2 of the run, its E shots ≈0).
 */
describe("walking while winding up", () => {
  /** What one press lands on one target at once: a heavy blow from this on, or any shove, is thrown standing still. */
  const HEAVY = 14;
  /** From this on, a basic shot keeps a tenth of the run at most; below it, a fifth. */
  const SOLID = 10;
  const atOnce = (a: Ability): { damage: number; shove: boolean } => {
    // What a full mouth spits can be a slam, a stolen ultimate or a petrify.
    if (a.kind === "spit") return { damage: Infinity, shove: true };
    const r = a as { onHit?: OnHit; kindled?: { onHit: OnHit }; fan?: { count: number; onePerTarget?: boolean }; magazine?: { damage?: readonly number[] }; burst?: { last?: OnHit } };
    const hits = [r.onHit, r.kindled?.onHit, r.burst?.last].filter((h): h is OnHit => !!h);
    const base = Math.max(0, ...(r.magazine?.damage ?? []), ...hits.map((h) => h.damage));
    // A volley's shots come one after another; a fan's land together, one of them a target with `onePerTarget`.
    const together = r.fan && !r.fan.onePerTarget ? r.fan.count : 1;
    return { damage: base * together, shove: hits.some((h) => !!h.knockback) };
  };
  const ranged = playableChampions.filter((c) => !/melee/.test(c.role));

  /** Basic shots the owner tuned past the rule in the lab, and why. */
  const WALK_EXCEPTIONS: Record<string, string> = {
    "wick.drip": "the owner's lab tuning: a fifth of the walk at 10 damage, for a kit that moves nobody",
  };
  it("a ranged champion's basic shot keeps at most a fifth of the run, a tenth from 10 damage, nothing from 14 or a shove", () => {
    for (const c of ranged) {
      const a = c.abilities.primary!;
      for (const v of [a, ...(a.ex ? [a.ex] : []), ...(c.mouth ? [c.mouth.spit as Ability] : [])]) {
        const { damage, shove } = atOnce(v);
        const most = shove || damage >= HEAVY ? 0 : damage >= SOLID && !WALK_EXCEPTIONS[v.id] ? 0.1 : 0.2;
        expect(v.castMoveMultiplier ?? 1, `${v.id}: ${damage} damage${shove ? ", a shove" : ""}`).toBeLessThanOrEqual(most + 1e-9);
      }
    }
  });

  it("an E shot is thrown nearly standing: a fifth of the run at most", () => {
    for (const c of playableChampions) {
      const e = c.abilities.e;
      if (e?.kind === "projectile") expect(e.castMoveMultiplier ?? 1, e.id).toBeLessThanOrEqual(0.2);
    }
  });

  it("an ultimate with a wind-up is wound up standing still", () => {
    for (const c of playableChampions) {
      const x = c.abilities.ultimate;
      if (x?.castTime) expect(x.castMoveMultiplier ?? 1, x.id).toBe(0);
    }
  });
});

describe("the moment after a cast (rules.afterCast)", () => {
  it("is shorter than a basic attack's cooldown, so it never slows the attack down", () => {
    for (const c of playableChampions) {
      const a = c.abilities.primary!;
      if (a.recovery !== undefined) continue;
      const after = a.kind === "cone" || a.kind === "smash" ? rules.afterCast.basicMelee : rules.afterCast.basicRanged;
      expect(after, c.id).toBeLessThanOrEqual(a.cooldown + 1e-9);
    }
  });
  it("is Battlerite's: a tenth to a quarter of a second", () => {
    for (const v of Object.values(rules.afterCast)) expect(v).toBeGreaterThanOrEqual(0.1), expect(v).toBeLessThanOrEqual(0.25);
  });
});

describe("the pace of a shove (rules.shove)", () => {
  it("leaves at 1 to 3 times its average speed: below 1 it no longer eases out, above 3 it overshoots", () => {
    expect(rules.shove.launch).toBeGreaterThanOrEqual(1);
    expect(rules.shove.launch).toBeLessThanOrEqual(3);
  });
});

describe("the wall slam is one rule (MECHANICS.md)", () => {
  // A slam stuns for rules.slam.stun and hurts for rules.slam.damage, whoever shoves. An ability sets its own only where
  // a stronger slam is the ability's own mechanic, with the reason here. (Hystrix's quills, driven in by any slam he
  // causes, are his champion's `barbs`, not an ability's numbers.)
  const OWN_SLAM: Record<string, string> = {
    "quill.longQuill": "nails the enemy to what is behind them: the longer stun is the button",
    "quill.bristle.ex": "answers a hit in the back with that same Long Quill",
  };
  /** Whether anything inside `v` sets a slam's stun or damage of its own (an EX version is looked at on its own). */
  const setsSlam = (v: unknown): boolean =>
    !!v && typeof v === "object" && ("slamStun" in v || "slamDamage" in v || Object.entries(v).some(([k, x]) => k !== "ex" && setsSlam(x)));

  it("is a 0.7 s stun and 10 damage", () => {
    expect(rules.slam.stun).toBe(0.7);
    expect(rules.slam.repeatDelay).toBe(0.2);
    expect(rules.slam.damage).toBe(10);
  });

  // ADR 0029: what a body hits decides the end of a shove. What an arena is built of and stands is hard and slams;
  // what breaks for the round (wood) is light and bumps: no stun, less damage than a slam.
  it("is for what is hard: what an arena lays out that gives (wood) bumps instead, with no stun and less damage", () => {
    for (const layout of [...Object.values(arenas), lab]) {
      for (const o of layout.obstacles) {
        const impact = BODY_IMPACT[OBSTACLES[o.kind].body];
        if (o.kind === "bumper") expect(impact).toBe("bounce");
        // A hedge stands in a stone planter: a body is slammed against the stone.
        else expect(impact, `${o.kind} at ${o.x},${o.z}`).toBe("hp" in o ? "bump" : "slam");
      }
    }
    // A raised wall breaks too, but it is stone: the walls Krom raises are there to be slammed into.
    expect(OBSTACLES.wall.body).toBe("hard");
    expect(rules.bump.damage).toBeLessThan(rules.slam.damage);
    expect(rules.bump.status.some((x) => x.id === "stun")).toBe(false);
    expect(rules.bump.status.find((x) => x.id === "slow")).toMatchObject({ amount: 0.6, fading: true });
  });

  for (const c of championList) {
    it(`${c.id}: no ability or companion of the kit changes it but the listed ones`, () => {
      for (const a of Object.values(c.abilities).flatMap((b) => (b ? versions(b) : []))) {
        if (setsSlam(a)) expect(OWN_SLAM[a.id], `${a.id} sets its own wall slam`).toBeDefined();
      }
      if (c.companion) expect(setsSlam(c.companion), `${c.companion.id} sets its own wall slam`).toBe(false);
    });
  }
});

describe("what is solid says what it is to a body thrown into it (Body, MECHANICS.md)", () => {
  it("what is hard slams, what is soft bumps, what is springy bounces", () => {
    expect(BODY_IMPACT).toEqual({ hard: "slam", soft: "bump", springy: "bounce" });
    expect(ARENA_WALL.body).toBe("hard");
  });

  it("what a body sends off is soft, and breaks: nothing hard is thrown about the arena", () => {
    for (const [kind, traits] of Object.entries(OBSTACLES)) {
      if (!traits.movable) continue;
      expect(traits.body, kind).toBe("soft");
      expect(traits.breaks, kind).toBe(true);
    }
  });

  it("only a strong shove makes an impact: the line is where a description stops saying {weak}", () => {
    expect(rules.impact.minShove).toBe(KNOCKBACK_WEAK);
    // What throws a body about the arena by rule is strong: the orb, a barrel, a bumper's bounce. (A flying crate
    // throws nobody: it bumps.)
    expect(rules.obstacles.crateHit.knockback).toBeUndefined();
    for (const d of [rules.orbPush.hit.knockback!.distance, rules.barrel.onHit.knockback!.distance, rules.bumper.bounce])
      expect(d).toBeGreaterThanOrEqual(rules.impact.minShove);
    // Touching a bumper is not: its kick into a wall beside it stuns nobody.
    expect(rules.bumper.kick).toBeLessThan(rules.impact.minShove);
  });

  it("a powder barrel catches before it goes off, a blast lights the next one without setting it off, a nudge rams nobody", () => {
    const b = rules.barrel;
    expect(b.lightAt).toBeGreaterThan(0);
    expect(b.lightAt).toBeLessThan(b.hp);
    expect(b.burnRate).toBeGreaterThan(0);
    // Another barrel in a blast catches (a chain is seen coming), and is not set off on the spot.
    expect(b.structureDamage).toBeGreaterThanOrEqual(b.hp - b.lightAt);
    expect(b.structureDamage).toBeLessThan(b.hp);
    // A blow's nudge rolls it, it does not throw it into anyone.
    expect(b.nudge).toBeGreaterThan(0);
    expect(b.nudge).toBeLessThanOrEqual(rules.obstacles.crateHitSpeed);
    expect(b.roll).toBeGreaterThan(0);
    expect(b.roll).toBeLessThanOrEqual(1);
    // Every barrel laid out starts whole.
    for (const [id, a] of [...Object.entries(arenas), ["lab", lab] as const]) for (const o of a.obstacles) if (o.kind === "crate" && o.explosive) expect(o.hp, id).toBe(b.hp);
  });

  it("spikes are for a slam: only something hard is spiked", () => {
    for (const [kind, traits] of Object.entries(OBSTACLES)) if (traits.spiked) expect(traits.body, kind).toBe("hard");
    // A top (LeapAbility.ontoTop) is something to come down on: only what is tall and round has one.
    for (const [kind, traits] of Object.entries(OBSTACLES)) if (traits.top) expect(traits.tall, kind).toBe(true);
    for (const c of championList) if (c.companion?.cover?.spiked) expect(c.companion.cover.body, c.companion.id).toBe("hard");
    // A spike damage of its own is said only by something spiked, and is a hurt.
    for (const [kind, traits] of Object.entries(OBSTACLES)) if (traits.spikeDamage !== undefined) expect(traits.spiked, kind).toBe(true);
    for (const c of championList) {
      const cover = c.companion?.cover;
      if (cover?.spikeDamage === undefined) continue;
      expect(cover.spiked, c.companion!.id).toBe(true);
      expect(cover.spikeDamage, c.companion!.id).toBeGreaterThan(0);
    }
  });

  it("every companion that lies as cover says what it is, and no other does", () => {
    for (const c of championList) {
      const pet = c.companion;
      if (!pet) continue;
      const lies = pet.command.kind === "roll" || pet.command.kind === "post" || pet.command.kind === "jar";
      expect(!!pet.cover, `${pet.id}: ${lies ? "lies as cover, and does not say what it is (CompanionDef.cover)" : "does not lie as cover"}`).toBe(lies);
      // What a kit brings to be thrown into is never a bumper.
      if (pet.cover) expect(pet.cover.body, pet.id).not.toBe("springy");
    }
  });
});

describe("ability descriptions (rich.ts)", () => {
  // A description may also name a rule its ability runs into: the default wall slam, a spiked companion.
  // (The rules a description quotes: the slam's, the spikes', what light adds to a shove; and the meters light adds,
  // which a button that leaves light or is carried by it may say.)
  const shared = numbersIn([rules.slam, rules.spikes, rules.displacement]);
  const sharedMetres = [rules.displacement.lightPerStack];
  for (const c of championList) {
    const own = numbersIn(c, new Set(shared));
    for (const a of Object.values(c.abilities).flatMap((b) => (b ? versions(b) : []))) {
      it(`${a.id}: marks its numbers, which are the champion's own, and fits the menu's four lines`, () => {
        const segments = parseRich(a.description);
        const subject = a.kind === "companionCommand" ? [a, c.companion] : a;
        const has = [...abilityDistances(c, a), ...sharedMetres];
        for (const s of segments) {
          // Every number goes in a {value}: that is what lets this test hold it to the data.
          if (s.kind === "text") expect(s.text, `${a.id}: a bare number in "${s.text}"`).not.toMatch(/\d/);
          if (s.kind !== "value") continue;
          // A distance is said in metres, and is one the ability has (to the half metre): "{9 m}" on a shot that now
          // flies 12 m fails here until the description says "{12 m}".
          if (s.metres !== undefined) expect(has.some((d) => saysDistance(s.metres!, d)), `${a.id}: {${s.text}} is none of its distances (${has.join(", ")} m)`).toBe(true);
          else if (s.number !== null) expect(own.has(s.number), `${a.id}: {${s.text}} is none of ${c.name}'s numbers`).toBe(true);
          else {
            // The one word a value may be: {weak}, of a shove too weak to make an impact.
            expect(s.word, `${a.id}: {${s.text}} is neither a number, metres nor a word of SHOVE_WORDS`).toBeDefined();
            const [min, max] = SHOVE_WORDS[s.word!];
            expect(weakestShovesIn(subject).some((d) => d >= min && d < max), `${a.id}: {${s.text}}, and it has no shove of ${min}–${max} m`).toBe(true);
          }
        }
        const plain = richToPlain(a.description);
        expect(plain, `${a.id}: a distance in a word of the old scale; say it in metres`).not.toMatch(OLD_DISTANCE_WORDS);
        // Two numbers side by side ("up to {13 m} {1 s} later") read as one: a word goes between them (docs/WRITING.md §2).
        expect(a.description, `${a.id}: two values with nothing between them`).not.toMatch(/\{[^}]*\d[^}]*\}\s+\{[^}]*\d[^}]*\}/);
        // Plain words (docs/WRITING.md "Voice"): what the button does, not a story about it.
        for (const w of NARRATIVE_WORDS) expect(plain, `${a.id}: "${w.source}" tells a story; say what happens`).not.toMatch(w);
        const shoves = knockbacksIn(subject);
        if (segments.some((s) => s.kind === "term" && s.text === "Knockback") && shoves.length) {
          // A *Knockback* it names gives its metres, in the next value after it ({weak} aside): how far it throws is
          // what the player plans a wall slam by. An area's radius elsewhere in the text does not count.
          const said = segments.flatMap((s, i) => {
            if (s.kind !== "term" || s.text !== "Knockback") return [];
            const next = segments.slice(i + 1).find((n) => n.kind === "value" && n.word === undefined);
            return next?.kind === "value" && next.metres !== undefined ? [next.metres] : [];
          });
          expect(said.some((m) => [...shoves, ...weakestShovesIn(subject)].some((d) => saysDistance(m, d))), `${a.id}: names its *Knockback* and does not say how far right after it (${shoves.join(", ")} m)`).toBe(true);
          // And a shove too weak to make an impact (rules.impact.minShove) is said {weak}: the button says it cannot slam.
          if (!segments.some((s) => s.kind === "value" && s.word === "weak"))
            expect(Math.min(Infinity, ...weakestShovesIn(subject)), `${a.id}: a weak shove, not said {weak}`).toBeGreaterThanOrEqual(KNOCKBACK_WEAK);
        }
        // The name and the cost go in front of it in the same box (Menu.tsx).
        expect(richToPlain(a.description).length, a.id).toBeLessThanOrEqual(DESCRIPTION_MAX_LENGTH);
        expect(a.description, a.id).toMatch(/^[[A-Z]/);
        expect(a.description, a.id).toMatch(/\.$/);
      });
    }
  }

  // The lines of the kit sheet (AbilityCommon.details): looser than the description, as a line may be about the thing on
  // R, another button or a rule of every fight, but a number is still the champion's own or a rule's.
  const everyone = numbersIn(rules);
  for (const c of playableChampions) {
    const own = numbersIn(c, new Set(everyone));
    for (const a of abilitiesWithText(c)) {
      it(`${a.id}: its details are short lines whose numbers are the champion's own`, () => {
        // Every button has something the four lines could not say; an EX version may not.
        if (Object.values(c.abilities).includes(a)) expect(a.details?.length ?? 0, `${a.id}: no details`).toBeGreaterThan(0);
        expect(a.details?.length ?? 0, a.id).toBeLessThanOrEqual(DETAILS_MAX_LINES);
        for (const line of a.details ?? []) {
          for (const s of parseRich(line)) {
            if (s.kind === "text") expect(s.text, `${a.id}: a bare number in "${s.text}"`).not.toMatch(/\d/);
            if (s.kind !== "value") continue;
            if (s.number === null) expect(s.word, `${a.id}: {${s.text}} is neither a number nor a word of SHOVE_WORDS`).toBeDefined();
            else expect([...own].some((n) => n === s.number || (s.metres !== undefined && saysDistance(s.metres, n))), `${a.id}: {${s.text}} is none of ${c.name}'s numbers`).toBe(true);
          }
          const plain = richToPlain(line);
          expect(plain, a.id).not.toMatch(OLD_DISTANCE_WORDS);
          for (const w of NARRATIVE_WORDS) expect(plain, `${a.id}: "${w.source}" tells a story; say what happens`).not.toMatch(w);
          expect(plain.length, `${a.id}: "${plain}"`).toBeLessThanOrEqual(DETAIL_MAX_LENGTH);
          expect(line, a.id).toMatch(/^[[*{A-Z]/);
          expect(line, a.id).toMatch(/\.$/);
        }
      });
    }
  }

  it("parses values by their unit, statuses into their tags, terms as they are", () => {
    expect(parseRich("A {0.3 s} wind-up: {11 damage}, a {25%} [slow], *Knockback* {2×}.")).toEqual([
      { kind: "text", text: "A " },
      { kind: "value", text: "0.3 s", tone: "time", number: 0.3 },
      { kind: "text", text: " wind-up: " },
      { kind: "value", text: "11 damage", tone: "damage", number: 11 },
      { kind: "text", text: ", a " },
      { kind: "value", text: "25%", tone: "value", number: 0.25 },
      { kind: "text", text: " " },
      { kind: "status", status: "slow", text: STATUSES.slow.label },
      { kind: "text", text: ", " },
      { kind: "term", text: "Knockback" },
      { kind: "text", text: " " },
      { kind: "value", text: "2×", tone: "value", number: 2 },
      { kind: "text", text: "." },
    ]);
    expect(parseRich("{+10 damage} {2×}").filter((s) => s.kind === "value").map((s) => s.kind === "value" && s.number)).toEqual([10, 2]);
    expect(richToPlain("[stun] for {0.8 s}")).toBe(`${STATUSES.stun.label} for 0.8 s`);
    expect(() => parseRich("[stunned]")).toThrow();
  });
});

describe("interface text", () => {
  it("is English: no Cyrillic in any name, role, blurb or description", () => {
    const texts: string[] = [];
    for (const c of championList) {
      texts.push(c.name, c.role, c.blurb);
      if (c.companion) texts.push(c.companion.name);
      for (const a of Object.values(c.abilities)) if (a) for (const v of versions(a)) texts.push(v.name, v.description, ...(v.details ?? []));
    }
    for (const s of Object.values(surfaces)) texts.push(s.name, s.description);
    for (const l of Object.values(arenas)) texts.push(l.name, l.description);
    for (const t of texts) expect(t).not.toMatch(/[\u0400-\u04ff]/);
  });

  it("keeps each champion summary within the menu text budget", () => {
    for (const c of playableChampions) {
      expect(c.blurb.length, c.name).toBeGreaterThanOrEqual(BLURB_MIN_LENGTH);
      expect(c.blurb.length, c.name).toBeLessThanOrEqual(BLURB_MAX_LENGTH);
    }
  });
});

describe("arena", () => {
  const classic = arenas.classic;
  const radius = classic.shape?.kind === "circle" ? classic.shape.radius : arena.radius;
  const spawns = classic.spawns ?? arena.spawns;

  it("is point-symmetric", () => {
    for (const o of classic.obstacles) {
      expect(
        classic.obstacles.some((q) => q.kind === o.kind && Math.abs(q.x + o.x) < 1e-9 && Math.abs(q.z + o.z) < 1e-9),
        `${o.kind} at ${o.x},${o.z}`,
      ).toBe(true);
    }
  });

  it("is shaped by walls that cut sight, with room to walk between structures and clear spawns", () => {
    const { obstacles } = classic;
    const { spawnSpread } = arena;
    const reach = (o: (typeof obstacles)[number]) => ("radius" in o ? o.radius : Math.hypot(o.halfWidth, o.halfDepth));
    const widest = Math.max(...playableChampions.map((c) => c.stats.radius)) * 2;
    const tall = obstacles.filter((o) => o.kind === "concrete");
    expect(tall.length).toBeGreaterThanOrEqual(4);
    for (const o of tall) {
      if (!("halfWidth" in o)) continue;
      // A wall worth hiding behind: longer than a champion is wide several times over, or one piece of a breached
      // wall: another piece in line with it, a gap a champion goes through between them.
      if (o.halfWidth * 2 > widest * 3) continue;
      const along = { x: Math.cos(o.rotDeg * (Math.PI / 180)), z: Math.sin(o.rotDeg * (Math.PI / 180)) };
      const partner = tall.find((q) => q !== o && "halfWidth" in q && q.rotDeg === o.rotDeg && Math.abs((q.x - o.x) * along.z - (q.z - o.z) * along.x) < 1e-6);
      expect(partner, `${o.kind} at ${o.x},${o.z}`).toBeDefined();
      if (!partner || !("halfWidth" in partner)) continue;
      const gap = Math.hypot(partner.x - o.x, partner.z - o.z) - o.halfWidth - partner.halfWidth;
      expect(gap).toBeGreaterThan(widest);
      expect(o.halfWidth * 2 + partner.halfWidth * 2).toBeGreaterThan(widest * 3);
    }
    for (const o of obstacles) {
      expect(Math.hypot(o.x, o.z) + reach(o), `${o.kind} at ${o.x},${o.z}`).toBeLessThan(radius - widest);
      for (const s of spawns) {
        for (const side of [-1, 0, 1]) {
          const d = Math.hypot(o.x - (s.x + (side * spawnSpread) / 2), o.z - s.z);
          expect(d - reach(o), `${o.kind} at ${o.x},${o.z} and a spawn`).toBeGreaterThan(widest);
        }
      }
      // Bounding circles: stricter than the real shapes, so a champion always fits between two structures. A flank's
      // line is one structure: its hedges stand against its column.
      const line = (a: typeof o, b: typeof o) => a.kind === "stone" && b.kind === "hedge" && Math.abs(a.x - b.x) < 1e-9;
      for (const q of obstacles) {
        if (q === o || o.kind === "crate" || q.kind === "crate" || line(o, q) || line(q, o)) continue;
        expect(Math.hypot(o.x - q.x, o.z - q.z) - reach(o) - reach(q), `${o.kind} at ${o.x},${o.z} and ${q.kind} at ${q.x},${q.z}`).toBeGreaterThan(widest);
      }
    }
  });

  it("has every kind of cover, each doing its one thing: the open middle holds none", () => {
    const kinds = new Set(classic.obstacles.map((o) => o.kind));
    for (const k of ["concrete", "stone", "hedge", "wood", "crate"] as const) expect(kinds.has(k), k).toBe(true);
    // A hedge hides like a wall and slams like one (its stone planter), it stands, but shots go through its leaves.
    expect(OBSTACLES.hedge).toMatchObject({ body: "hard", tall: true, breaks: false, movable: false, shotsPass: true });
    expect(BODY_IMPACT[OBSTACLES.hedge.body]).toBe("slam");
    // How far the centre is from the nearest point of each one.
    const near = (o: (typeof classic.obstacles)[number]): number => {
      if ("radius" in o) return Math.hypot(o.x, o.z) - o.radius;
      const a = o.rotDeg * (Math.PI / 180);
      const u = Math.abs(-o.x * Math.cos(a) - o.z * Math.sin(a)) - o.halfWidth;
      const v = Math.abs(o.x * Math.sin(a) - o.z * Math.cos(a)) - o.halfDepth;
      return Math.hypot(Math.max(u, 0), Math.max(v, 0));
    };
    for (const o of classic.obstacles) expect(near(o), `${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(classic.orbDais!);
  });

  it("crosses each flank with a whole line: one column with a hedge against it on either side", () => {
    const narrowest = Math.min(...playableChampions.map((c) => c.stats.radius)) * 2;
    const columns = classic.obstacles.filter((o) => o.kind === "stone");
    expect(columns).toHaveLength(2);
    for (const c of columns) {
      if (!("radius" in c)) continue;
      // The hedges in line with it: running along the line through the column, one either side.
      const line = classic.obstacles.filter((o) => o.kind === "hedge" && Math.abs(o.x - c.x) < 1e-9);
      expect(line.map((h) => Math.sign(h.z - c.z)).sort(), `column at ${c.x},${c.z}`).toEqual([-1, 1]);
      for (const h of line) {
        if (!("halfWidth" in h)) continue;
        expect(Math.abs(Math.cos(h.rotDeg * (Math.PI / 180)))).toBeLessThan(1e-9);
        // Against the column: its end into the column's round, so no champion gets between them.
        expect(Math.abs(h.z - c.z) - h.halfWidth - c.radius).toBeLessThanOrEqual(0);
        const corner = Math.hypot(h.halfDepth, Math.abs(h.z - c.z) - h.halfWidth) - c.radius;
        expect(corner).toBeLessThan(narrowest);
      }
    }
  });

  it("has a jump pad on each flank past its line, throwing over a hedge of it onto the dais, beside the orb", () => {
    const column = classic.obstacles.find((o) => o.kind === "stone");
    expect(column).toBeDefined();
    const lineX = Math.abs(column!.x);
    expect(classic.pads).toHaveLength(2);
    for (const pad of classic.pads) {
      // Its image across the centre is the other pad.
      expect(classic.pads.some((q) => Math.abs(q.x + pad.x) < 1e-9 && Math.abs(q.z + pad.z) < 1e-9 && Math.abs(q.to.x + pad.to.x) < 1e-9 && Math.abs(q.to.z + pad.to.z) < 1e-9)).toBe(true);
      expect(Math.abs(pad.x)).toBeGreaterThan(lineX);
      expect(Math.abs(pad.to.x)).toBeLessThan(lineX);
      expect(Math.hypot(pad.to.x, pad.to.z)).toBeLessThan(Math.hypot(pad.x, pad.z));
      // Where the flight crosses the line, a hedge stands.
      const k = (Math.sign(pad.x) * lineX - pad.x) / (pad.to.x - pad.x);
      const zAt = pad.z + (pad.to.z - pad.z) * k;
      const over = classic.obstacles.find((o) => o.kind === "hedge" && Math.abs(o.x - Math.sign(pad.x) * lineX) < 1e-9 && "halfWidth" in o && Math.abs(zAt - o.z) < o.halfWidth);
      expect(over, `pad at ${pad.x},${pad.z}`).toBeDefined();
      // It lands in the open: its shove reaches nothing that stands, nor the orb on the dais.
      for (const o of classic.obstacles) {
        const reach = "radius" in o ? o.radius : Math.hypot(o.halfWidth, o.halfDepth);
        expect(Math.hypot(o.x - pad.to.x, o.z - pad.to.z) - reach, `${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(rules.jumpPad.radius);
      }
      // On the dais beside the orb, never on it: the landing's blow reaches the orb where it stands.
      const fromOrb = Math.hypot(pad.to.x, pad.to.z);
      const widest = Math.max(...playableChampions.map((c) => c.stats.radius));
      expect(fromOrb).toBeLessThan(classic.orbDais!);
      expect(fromOrb).toBeGreaterThan(arena.orb.radius + widest);
      expect(fromOrb).toBeLessThan(rules.jumpPad.radius + arena.orb.radius * rules.areaBodyFactor);
      // Clear of the pad: whoever steps on it is not put down on anything.
      for (const o of classic.obstacles) {
        const reach = "radius" in o ? o.radius : Math.hypot(o.halfWidth, o.halfDepth);
        expect(Math.hypot(o.x - pad.x, o.z - pad.z) - reach - pad.radius, `${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(0);
      }
    }
    // Strong: a body thrown into something by it is slammed or bumped.
    expect(rules.jumpPad.onHit.knockback!.distance).toBeGreaterThanOrEqual(rules.impact.minShove);
  });

  it("cuts a champion's health bar into a few blocks that can be counted at a glance (HEALTH_BLOCK)", () => {
    for (const c of playableChampions) {
      const blocks = healthBlocks(c.stats.hp);
      expect(Number.isInteger(blocks), c.id).toBe(true);
      expect(blocks, c.id).toBeGreaterThanOrEqual(3);
      expect(blocks, c.id).toBeLessThanOrEqual(5);
      // Equal blocks, each close enough to HEALTH_BLOCK that "a block is about 50" stays true.
      expect(Math.abs(c.stats.hp / blocks - HEALTH_BLOCK) / HEALTH_BLOCK, c.id).toBeLessThan(0.15);
    }
    // The energy bar is cut into whole parts of one command's cost.
    expect(Number.isInteger(rules.energy.max / rules.energy.commandCost)).toBe(true);
  });

  it("only wood has health: crates and wooden barriers break, stone and concrete stand for the whole match", () => {
    for (const layout of [...Object.values(arenas), lab]) {
      for (const o of layout.obstacles) {
        // What a layout gives health is of a kind that breaks (OBSTACLES), and that is wood.
        expect("hp" in o, `${o.kind} at ${o.x},${o.z}`).toBe(OBSTACLES[o.kind].breaks);
        expect(OBSTACLES[o.kind].breaks, o.kind).toBe(o.kind === "crate" || o.kind === "wood");
        // A barrier outlasts a crate: it is cover first, and takes a few blows to open.
        if (o.kind === "wood") expect(o.hp).toBeGreaterThan(Math.max(...layout.obstacles.map((q) => (q.kind === "crate" ? q.hp : 0))));
      }
    }
    expect(rules.impact.structureDamage).toBeGreaterThan(0);
    expect(rules.vision.revealTime).toBeGreaterThan(0);
  });

  it("has a floor laid out point-symmetrically", () => {
    const { floor } = arena;
    expect(floor.tilesPerRing % 2).toBe(0);
    expect(floor.centerRadius).toBeLessThan(arena.radius);
  });

  it("a ground smash leaves nowhere to stand inside its reach", () => {
    for (const c of playableChampions) {
      for (const a of Object.values(c.abilities)) {
        // The blow lands in front of the caster, and from under his feet outward: nobody can stand inside its reach.
        if (a?.kind === "smash") expect(a.radius, a.id).toBeGreaterThanOrEqual(a.distance - c.stats.radius * 2);
      }
    }
  });

  it("closes the safe zone completely, and keeps the orb out of the void at the end", () => {
    const sd = arena.suddenDeath;
    expect(sd.zone.minRadius).toBe(0);
    // The void stops `gap` metres out from where the zone stops: the orb at the centre is never swallowed.
    expect(sd.zone.minRadius + sd.void.gap).toBeGreaterThan(arena.orb.radius + 2);
    // The void hurts more than the ring before it, or it is no edge at all.
    expect(sd.void.damage).toBeGreaterThan(sd.zone.damage);
  });

  it("describes every status consistently (statuses.ts)", () => {
    for (const id of STATUS_IDS) {
      const def = STATUSES[id];
      expect(def.label, id).not.toBe("");
      // What the menu's popup says of it: a line or two, no numbers (the ability gives them), no story words.
      expect(def.description.trim(), id).toBe(def.description);
      expect(def.description.length, id).toBeGreaterThan(10);
      expect(def.description.length, `${id}: its description is too long for the popup`).toBeLessThanOrEqual(STATUS_DESCRIPTION_MAX_LENGTH);
      expect(def.description, id).not.toMatch(/\d/);
      for (const word of NARRATIVE_WORDS) expect(def.description, id).not.toMatch(word);
      // A status that acts on a clock does something with its amount every tick.
      if (def.tickInterval !== undefined) {
        expect(def.tickInterval, id).toBeGreaterThan(0);
        expect(def.amount, id).toBe("perSecond");
      }
      if (def.amount === "perSecond") expect(def.tickInterval, id).toBeDefined();
      // ...and says what: a tick with nothing to do, or something to do and no clock, is a mistake in the row.
      expect(def.periodic !== undefined, id).toBe(def.tickInterval !== undefined);
      // Fading and "strongest at this moment" only make sense for a strength.
      if (def.stacking === "strongest") expect(def.amount, id).toBeDefined();
      // "The one with more left to give" is for what gives over time: a status on a clock.
      if (def.stacking === "most") expect(def.tickInterval, id).toBeDefined();
      // What a status changes on its unit (speed, damage) it changes by a fraction.
      if (def.modifies) expect(def.amount, id).toBe("fraction");
      // What its time running out does, it does with its amount.
      if (def.onExpire === "damage") expect(def.amount, id).toBe("damage");
      // What a set amount of damage ends counts that damage down in its amount; and it is not also ended by any damage.
      if (def.breaksAfterDamage) {
        expect(def.amount, id).toBe("damage");
        expect(def.breaksOnDamage, id).toBeFalsy();
      }
      // A status that walks its unit is for champions: a companion goes where its owner sends it.
      if (def.walks) expect(def.companions, id).toBeFalsy();
      // A friendly status never takes anything away from its own unit, except a stance (floating cannot cast) and a
      // buff that is its own price, put on by an ultimate alone (a frenzy: every strike heavy, no other button).
      const PRICED_BUFFS = new Set<StatusId>(["frenzy"]);
      if (def.category === "buff" && !PRICED_BUFFS.has(id)) expect(Object.values(def.blocks).some(Boolean), id).toBe(false);
      if (PRICED_BUFFS.has(id)) {
        expect(def.blocks.basic, id).toBeFalsy();
        for (const c of championList)
          for (const [slot, a] of Object.entries(c.abilities))
            if (a && JSON.stringify(a).includes(`"id":"${id}"`)) expect(slot, `${a.id} puts on ${id}`).toBe("ultimate");
      }
    }
    for (const s of rules.rifts.status ?? []) validStatus(s, "rifts");
    validOnHit(rules.obstacles.crateHit, "crateHit");
  });

  it("gives every status a short word and a colour of its own for the tag over the health bar (statuses.ts)", () => {
    const defs = STATUS_IDS.map((id) => STATUSES[id]);
    // A status that truly has no word of LABEL_MAX_LETTERS letters goes here, with the reason.
    // counter: the stance that answers the blow it meets is called what it is in every arena brawler; "parry" names a block.
    const longer: readonly string[] = ["counter"];
    for (const id of STATUS_IDS) {
      const def = STATUSES[id];
      // One bare word: letters only, written small (the interface puts it in capitals).
      expect(def.label, id).toMatch(/^[a-z]+$/);
      expect(def.label.length, `${id}: "${def.label}" is too long for a tag`).toBeLessThanOrEqual(longer.includes(id) ? LABEL_MAX_LETTERS_HARD : LABEL_MAX_LETTERS);
      expect(def.color, id).toMatch(/^#[0-9a-f]{6}$/);
      expect([0, 1, 2, 3, 4], id).toContain(def.rank);
    }
    // The word and the colour are how a tag is told apart at a glance.
    expect(new Set(defs.map((d) => d.label)).size).toBe(defs.length);
    expect(new Set(defs.map((d) => d.color)).size).toBe(defs.length);
    for (const id of STATUS_IDS) {
      const def = STATUSES[id];
      // Losing control of the champion always takes the slot from what only lingers.
      if (def.category === "control" && Object.values(def.blocks).some(Boolean)) expect(def.rank, id).toBeGreaterThanOrEqual(3);
      // The top rank is for a unit that can do nothing of its own (it cannot act, and does not walk where it wants):
      // a stun, a sleep, a fear. Nothing else takes the slot from those.
      const helpless = !!def.blocks.abilities && !!def.blocks.basic && def.category === "control" && (!!def.blocks.move || !!def.walks);
      expect(def.rank === STATUSES.stun.rank, id).toBe(helpless);
    }
  });

  it("lets a status hold others off only one level deep, and never itself (StatusDef.suppresses)", () => {
    const holders = STATUS_IDS.filter((id) => STATUSES[id].suppresses?.length);
    for (const id of holders) {
      for (const held of STATUSES[id].suppresses!) {
        expect(held, id).not.toBe(id);
        // status.ts reads a holder raw: one that could be held off itself would need an order between them.
        expect(STATUSES[held].suppresses ?? [], `${held} is held off by ${id} and holds others off`).toEqual([]);
      }
      expect(holders.some((other) => STATUSES[other].suppresses!.includes(id)), `${id} holds others off and is held off`).toBe(false);
    }
    // Haste holds off any slow.
    expect(STATUSES.haste.suppresses).toContain("slow");
  });
});

describe("match score", () => {
  it("weighs every control status, and only control", () => {
    for (const id of STATUS_IDS) {
      const w = score.control[id];
      if (STATUSES[id].category === "control") expect(w, `${id} needs a weight`).toBeGreaterThan(0);
      else expect(w, `${id} is not control`).toBeUndefined();
    }
    for (const w of Object.values(score.control)) expect(w).toBeLessThanOrEqual(1);
  });
});

describe("a mouth (Champion.mouth)", () => {
  for (const c of championList.filter((x) => x.mouth)) {
    const mouth = c.mouth!;
    it(`${c.id}: what it holds it holds for a time, an ally for less, and Spit Out is an ability of the kit`, () => {
      expect(mouth.hold).toBeGreaterThan(0);
      // An ally is out of the fight while it is held: shorter than anything else, and it can leave by itself.
      expect(mouth.allyHold).toBeGreaterThan(0);
      expect(mouth.allyHold).toBeLessThan(mouth.hold);
      const spit = mouth.spit;
      expect(abilityById(spit.id)).toBe(spit);
      expect(Object.values(c.abilities).some((a) => a!.id === spit.id)).toBe(false);
      // It is the basic attack's button while the mouth is full: on a cooldown, announced, never on energy.
      expect(spit.energyCost).toBeUndefined();
      expect(spit.cooldown).toBeGreaterThan(0);
      expect(spit.castTime ?? 0).toBeGreaterThan(0);
      expect(spit.castMoveMultiplier).toBeDefined();
      for (const st of spit.ally.status) {
        validStatus(st, spit.id);
        expect(STATUSES[st.id].category, spit.id).toBe("buff");
      }
      // A shot must not skip over a champion between two ticks.
      expect(spit.companion.speed / rules.tickRate).toBeLessThan(spit.companion.radius + c.stats.radius);
    });

    it(`${c.id}: Spit Out's description marks its numbers, which are the champion's own, and fits the menu's four lines`, () => {
      const own = numbersIn(c);
      for (const s of parseRich(mouth.spit.description)) {
        if (s.kind === "text") expect(s.text).not.toMatch(/\d/);
        if (s.kind === "value" && s.number !== null) expect(own.has(s.number), `{${s.text}}`).toBe(true);
      }
      expect(richToPlain(mouth.spit.description).length).toBeLessThanOrEqual(DESCRIPTION_MAX_LENGTH);
    });

    it(`${c.id}: something of the kit fills it, and its companion is one it can carry`, () => {
      const kit = Object.values(c.abilities).flatMap((a) => versions(a!));
      expect(kit.some((a) => a.kind === "maw" || (a.kind === "projectile" && !!a.tongue))).toBe(true);
      const cmd = c.companion!.command;
      expect(cmd.kind).toBe("ride");
      if (cmd.kind !== "ride") return;
      expect(cmd.duration).toBeGreaterThan(0);
      // The bubble it closes on an enemy is hard control: short, and never worth more than the rider's own health.
      expect(cmd.bubble.duration).toBeLessThanOrEqual(2);
      expect(cmd.bubble.maxShield).toBeGreaterThan(0);
      expect(cmd.bubble.maxShield).toBeLessThanOrEqual(c.companion!.hp);
    });
  }
});
