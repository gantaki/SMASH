// Hystrix's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): quills, real objects drawn instanced, each
// leaving a thin tracer of venom light; venom glints where they strike, bone splinters, magenta motes; on the floor thin
// arcs and streaks with an umber dark pass under them. Flying quills (and those in this module’s effects) use the same
// instanced prop; the view keeps the curled body, its raised quills, status quills and each gameplay telegraph.
// One file per effect beside this one: Spray, LongQuill (and every slam his quills drive in), Tumble, Bristle,
// QuillRain, Hoglet, Quillburst; Flight (the tracers of every quill in flight); parts (palette, shaders, the quill).

import * as THREE from "three";
import { abilityById, getChampion, type Ability, type BristleAbility, type ProjectileAbility, type RollAbility } from "@smash/content";
import type { ChampionUnit, CompanionUnit, SimEvent, Unit } from "@smash/sim";
import { rgb } from "../../gfx.ts";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { isQuillCode, quillCode } from "./codes.ts";
import { Bristle } from "./Bristle.ts";
import { Flight } from "./Flight.ts";
import { Hoglet } from "./Hoglet.ts";
import { LongQuill } from "./LongQuill.ts";
import { QuillRain } from "./QuillRain.ts";
import { Quillburst } from "./Quillburst.ts";
import { Spray } from "./Spray.ts";
import { Tumble } from "./Tumble.ts";
import { QuillSet, boneOf, drawShots, drawStuck, glint, quillPal, ringWave, type Q } from "./parts.ts";

/** Room for all flights, the rain cages and held quills even in a crowded mirror team fight. */
const MAX_QUILLS = 512;
/** A foe slammed this close (m, past its radius) to his curled Hoglet along the throw was thrown into it. */
const HOGLET_REACH = 1.0;

const CHAMPION = "quill";

/** A champion of his: one whose kit names his code effects. */
const quillChamps = new Map<string, boolean>();
function isQuill(u: Unit | undefined): u is ChampionUnit {
  if (!u || u.kind !== "champion") return false;
  let v = quillChamps.get(u.champion);
  if (v === undefined) quillChamps.set(u.champion, (v = Object.values(getChampion(u.champion).abilities).some((a) => isQuillCode(a?.vfx?.code))));
  return v;
}

/** The roll of a champion's kit drawn by this module, if it has one. */
function rollOf(u: ChampionUnit): RollAbility | undefined {
  const a = u.roll ? getChampion(u.champion).abilities[u.roll.slot] : undefined;
  return a?.kind === "roll" && quillCode(a.id) === "quill_tumble" ? a : undefined;
}

const unitOf = (c: FxCtx, id: number): Unit | undefined => c.state.units.find((u) => u.id === id);

/** A companion of his drawn by this module (its owner's companion names his code). */
function isPet(c: FxCtx, h: CompanionUnit): boolean {
  const o = unitOf(c, h.owner);
  return o?.kind === "champion" && isQuillCode(getChampion(o.champion).companion?.vfx?.code);
}

export const quillFx: ChampionFxFactory = (kit) => {
  const champ = getChampion(CHAMPION);
  const pal = quillPal([rgb(champ.particles[0]), rgb(champ.particles[1])], champ.color, boneOf(CHAMPION));
  const short = champ.abilities.primary;
  const long = champ.abilities.secondary;
  const small = { len: (short?.kind === "projectile" && short.visual.length) || 0.75, r: short?.kind === "projectile" ? short.visual.size : 0.065 };
  const nail = { len: (long?.kind === "projectile" && long.visual.length) || 1.5, r: long?.kind === "projectile" ? long.visual.size : 0.11 };
  const q: Q = { kit, pal, qs: new QuillSet(kit, pal, MAX_QUILLS), t: 0, shots: [], stuck: [] };
  const flight = new Flight(q);
  const spray = new Spray(q);
  const longQuill = new LongQuill(q);
  const tumble = new Tumble(q);
  const bristle = new Bristle(q);
  const rain = new QuillRain(q, small);
  const hoglet = new Hoglet(q);
  const burst = new Quillburst(q);
  /** The aim of each champion's last Quillburst (radians): the echo its Hoglet fires goes the same way. */
  const burstAim = new Map<number, number>();

  /** A champion of his whose back (a bristle stance) or roll (its guard) turned part of a blow. */
  const guarded = (c: FxCtx, e: Extract<SimEvent, { t: "damage" }>): ChampionUnit | undefined => {
    if (e.targetKind !== "champion" || e.reduced <= 0 || e.dot) return undefined;
    const u = unitOf(c, e.target);
    return isQuill(u) && (u.roll || u.status.bristle) ? u : undefined;
  };

  const claims = (e: SimEvent, c: FxCtx): boolean => {
    switch (e.t) {
      case "abilityFire":
      case "retaliate":
      case "rollHit":
        return !!quillCode(e.abilityId);
      case "projectileEnd":
        return !!quillCode(e.abilityId);
      case "groundSpawn":
      case "groundBurst":
        return quillCode(e.abilityId) === "quill_rain";
      case "rollGo":
        return quillCode(e.abilityId) === "quill_tumble";
      case "rollEnd": {
        const u = unitOf(c, e.unit);
        return isQuill(u) && !!getChampion(u.champion).abilities.mobility && quillCode(getChampion(u.champion).abilities.mobility!.id) === "quill_tumble";
      }
      case "companionCover":
      case "companionPush": {
        const h = unitOf(c, e.unit);
        return h?.kind === "companion" && isPet(c, h);
      }
      case "companionAttack": {
        const h = unitOf(c, e.unit);
        return e.heavy && h?.kind === "companion" && isPet(c, h);
      }
      case "slam":
        return e.stacks > 0;
      case "damage":
        return !!guarded(c, e);
      default:
        return false;
    }
  };

  const fire = (e: Extract<SimEvent, { t: "abilityFire" }>, a: Ability, c: FxCtx): void => {
    const d = Math.hypot(e.aimX - e.x, e.aimZ - e.z);
    const u = unitOf(c, e.unit);
    const face = d > 1e-3 ? Math.atan2(e.aimX - e.x, e.aimZ - e.z) : (u?.face ?? 0);
    const dx = Math.sin(face);
    const dz = Math.cos(face);
    const hidden = c.hidden.has(e.unit);
    switch (quillCode(a.id)) {
      case "quill_spray":
        if (!hidden && a.kind === "projectile") spray.fire(a, e.x, e.z, dx, dz);
        break;
      case "quill_long":
        if (!hidden) longQuill.fire(e.x, e.z, dx, dz);
        break;
      case "quill_bristle":
        if (!hidden) bristle.fire(e.x, e.z, dx, dz);
        break;
      case "quill_rain":
        rain.fire(e.x, e.z, dx, dz);
        break;
      case "quill_burst":
        burstAim.set(e.unit, face);
        if (a.kind === "projectile") burst.fire(a, e.x, e.z, face);
        break;
      default:
        break;
    }
  };

  /** A slam that drove his quills in: into his curled Hoglet, or nailed into something solid. */
  const slam = (e: Extract<SimEvent, { t: "slam" }>, c: FxCtx): void => {
    const u = unitOf(c, e.unit);
    if (!u) return;
    const way = longQuill.thrown(u.id);
    if (!way) {
      longQuill.driven(u, e.x, e.z, e.stacks);
      ringWave(kit, pal, e.x, e.z, 0.4, 1.6, 0.3, 0.18, 0.7);
      return;
    }
    const pet = hoglet.near(c, e.x + way.dx * u.radius, e.z + way.dz * u.radius, HOGLET_REACH, (h) => h.team !== u.team && isPet(c, h));
    if (pet) {
      hoglet.slam(pet.id, pet.x, pet.z, e.x, e.z);
      longQuill.driven(u, e.x, e.z, e.stacks);
    } else longQuill.slam(u, e.x, e.z, way.dx, way.dz, e.stacks, nail);
  };

  /** A bump into wood that drove his quills in: the quills sink, a ring, no nail into the obstacle. */
  const driven = (e: Extract<SimEvent, { t: "bump" }>, c: FxCtx): void => {
    const u = unitOf(c, e.unit);
    if (!u) return;
    longQuill.driven(u, e.x, e.z, e.stacks);
    ringWave(kit, pal, e.x, e.z, 0.4, 1.6, 0.3, 0.18, 0.7);
  };

  const event = (e: SimEvent, c: FxCtx): void => {
    switch (e.t) {
      case "abilityFire": {
        const a = abilityById(e.abilityId);
        if (a && quillCode(a.id)) fire(e, a, c);
        break;
      }
      case "projectileEnd":
        if (quillCode(e.abilityId)) flight.end(e);
        break;
      case "retaliate":
        if (quillCode(e.abilityId) && !c.hidden.has(e.unit)) {
          const d = Math.hypot(e.aimX - e.x, e.aimZ - e.z) || 1;
          bristle.retaliate(e.unit, e.x, e.z, (e.aimX - e.x) / d, (e.aimZ - e.z) / d);
        }
        break;
      case "rollGo":
        if (quillCode(e.abilityId) === "quill_tumble" && !c.hidden.has(e.unit)) tumble.go(e.x, e.z);
        break;
      case "rollHit": {
        const t = unitOf(c, e.target);
        const u = unitOf(c, e.unit);
        if (t && u && quillCode(e.abilityId)) tumble.hit(t, u.x, u.z);
        break;
      }
      case "rollEnd":
        if (claims(e, c) && !c.hidden.has(e.unit)) tumble.end(e.x, e.z);
        break;
      case "groundBurst": {
        const a = abilityById(e.abilityId);
        if (a?.kind === "groundAoe" && quillCode(a.id) === "quill_rain") rain.burst(e.id, e.x, e.z, e.radius, a, c.state);
        break;
      }
      case "companionCover":
      case "companionPush":
      case "companionAttack": {
        const h = unitOf(c, e.unit);
        if (h?.kind !== "companion" || !isPet(c, h) || c.hidden.has(h.id)) break;
        if (e.t === "companionCover") hoglet.curl(e.x, e.z);
        else if (e.t === "companionPush") tumble.launch(e.x, e.z, e.dx, e.dz);
        else if (e.heavy) {
          const o = unitOf(c, h.owner);
          const ult = o?.kind === "champion" ? getChampion(o.champion).abilities.ultimate : undefined;
          const echo = ult?.kind === "projectile" ? ult.companionEcho : undefined;
          if (echo) hoglet.echo(e.x, e.z, burstAim.get(h.owner) ?? o?.face ?? 0, echo.fan.count, echo.projectile.range, echo.projectile.speed);
        }
        break;
      }
      case "slam":
        if (e.stacks > 0) slam(e, c);
        break;
      case "bump":
        // Wood: no nail, but the quills stuck in the body are driven in all the same. Not claimed: the plain bump's
        // dust against the wood stays under it.
        if (e.stacks > 0) driven(e, c);
        break;
      case "damage": {
        if (e.targetKind !== "orb" && isQuill(unitOf(c, e.source))) longQuill.blow(e);
        const g = guarded(c, e);
        if (g && !c.hidden.has(g.id)) {
          const p = c.pos(g);
          bristle.struck(g, e, p.x, p.z);
        }
        break;
      }
      default:
        break;
    }
  };

  const frame = (c: FxCtx, dt: number): void => {
    q.t += dt;
    flight.frame();
    bristle.frame(c, dt, (a: BristleAbility) => quillCode(a.id) === "quill_bristle");
    tumble.frame(c, dt, rollOf);
    rain.frame(c, dt, (g) => quillCode(g.abilityId) === "quill_rain");
    hoglet.frame(c, dt, (h) => isPet(c, h));
    burst.frame(dt);
    longQuill.frame(c);
    drawShots(q.shots, q.t, q.qs);
    drawStuck(q.stuck, q.t, q.qs);
    q.qs.end();
    // The next frame's projectiles and wind-ups are drawn before its frame(): the list starts again here.
    q.qs.begin();
  };

  return {
    claims,
    event,
    frame,
    head: (p) => p.visual.shape === "quill" && !!quillCode(p.abilityId),
    projectile(p, x, z, dx, dz, c) {
      if (!quillCode(p.abilityId)) return false;
      flight.fly(p, x, z, dx, dz, c.trail?.(p));
      return true;
    },
    cast(unit, x, z, dx, dz, a, k, c, dt) {
      const code = quillCode(a.id);
      if (!code) return;
      if (code === "quill_burst") return burst.cast(unit, x, z, k, c, dt);
      if (c.hidden.has(unit)) return;
      if (code === "quill_spray") spray.cast(x, z, dx, dz, k, dt);
      else if (code === "quill_long" && a.kind === "projectile") longQuill.cast(a, x, z, dx, dz, k, dt, c.focus?.(unit));
    },
    clear() {
      flight.clear();
      longQuill.clear();
      tumble.clear();
      bristle.clear();
      rain.clear();
      hoglet.clear();
      burst.clear();
      burstAim.clear();
      q.shots.length = 0;
      q.stuck.length = 0;
      q.qs.begin();
      q.qs.end();
    },
    warm(_kit, c) {
      // This instance was built on the warm-up's kit: every part of every effect once, so each program compiles.
      const at = new THREE.Vector3(0, 1.15, 0);
      if (short?.kind === "projectile") {
        spray.cast(0, 0, 0, 1, 0.5, 0.1);
        spray.fire(short, 0, 0, 0, 1);
      }
      if (long?.kind === "projectile") {
        longQuill.cast(long, 0, 0, 0, 1, 0.5, 0.1);
        longQuill.fire(0, 0, 0, 1);
      }
      const dummy = { id: -1, kind: "champion", radius: 0.7, face: 0, x: 0, z: 0 } as Unit;
      longQuill.slam(dummy, 0, 0, 0, 1, 2, nail);
      bristle.warm(0, 0);
      bristle.fire(0, 0, 0, 1);
      tumble.warm(0, 0);
      rain.warm(0, 0);
      rain.fire(0, 0, 0, 1);
      hoglet.warm(0, 0);
      const ult = champ.abilities.ultimate;
      if (ult?.kind === "projectile") {
        burst.cast(-1, 0, 0, 0.5, c, 0.1);
        burst.fire(ult as ProjectileAbility, 0, 0, 0);
      }
      glint(kit, pal, at.x, at.y, at.z, 0, 1, true);
      q.qs.quill(at, new THREE.Vector3(0, 0, 1), 1, 0.1);
      q.qs.trail(at, new THREE.Vector3(0, 0, 1), 1);
      q.qs.end();
    },
  };
};
