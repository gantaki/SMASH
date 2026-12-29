// Gochu's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): food made magical, in the light style of the
// approved preview (tools/vfx-preview/kits/gochu.js). Each effect is a file beside this one; this module hands them the
// sim's events and state: his abilities by their `vfx.code` (codes.ts), his companion by its own, the zones, grounds
// and statuses his kit leaves. What is drawn on a unit is hidden with it by the fog (`c.hidden`); dangers (a swing, a
// projectile, a falling pot, a zone) never are, and neither is the cloud where his veil began.

import { abilityById, getChampion, type Ability, type CompanionCommand } from "@smash/content";
import { powerReady, abilityOf, hasStatus, statusOf, type ChampionUnit, type CompanionUnit, type MatchState, type SimEvent, type Unit } from "@smash/sim";
import { rgb, type RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import type { ChampionFx, ChampionFxFactory, FxCtx } from "../kits.ts";
import { GOCHU_CODES } from "./codes.ts";
import { CrabRamen } from "./crabRamen.ts";
import { KimchiJar } from "./jar.ts";
import { brothPal, bubble, flare, gochuPal, rgbOf, sear, steam, wave, type Pal } from "./parts.ts";
import { Toss, bite, bothClaws, hotClaw, pinch } from "./pinch.ts";
import { BRINE, BROTH, Pools } from "./pools.ts";
import { Scuttle } from "./scuttle.ts";
import { BrothSteam } from "./steam.ts";
import { Tteokbokki } from "./tteokbokki.ts";

type Code = keyof typeof GOCHU_CODES;
const DEG = Math.PI / 180;

const codeOf = (a: Ability | undefined): Code | undefined => {
  const c = a?.vfx?.code;
  return c && Object.hasOwn(GOCHU_CODES, c) ? (c as Code) : undefined;
};
const codeById = (id: string | null | undefined): Code | undefined => (id ? codeOf(abilityById(id)) : undefined);

const unitOf = (s: MatchState, id: number): Unit | undefined => s.units.find((u) => u.id === id);
const champ = (s: MatchState, id: number): ChampionUnit | undefined => {
  const u = unitOf(s, id);
  return u?.kind === "champion" ? u : undefined;
};
/** A champion whose kit is drawn by this module. */
const ours = (u: Unit | undefined): u is ChampionUnit => u?.kind === "champion" && Object.values(getChampion(u.champion).abilities).some((a) => codeOf(a) !== undefined);
/** His veil's slot in the kit, and the version in play there. */
function veilOf(u: ChampionUnit): Ability | undefined {
  const abilities = getChampion(u.champion).abilities;
  const slot = (Object.keys(abilities) as (keyof typeof abilities)[]).find((k) => abilities[k]?.kind === "veil");
  return slot ? abilityOf(u, slot) : undefined;
}
/** A companion drawn by this module (the jar). */
function jarOf(s: MatchState, id: number): CompanionUnit | undefined {
  const c = unitOf(s, id);
  if (c?.kind !== "companion") return undefined;
  const owner = champ(s, c.owner);
  return owner && getChampion(owner.champion).companion?.vfx?.code === "gochu_jar" ? c : undefined;
}

/** The jar command of a jar this module draws. */
function jarCommandOf(s: MatchState, j: CompanionUnit): Extract<CompanionCommand, { kind: "jar" }> | undefined {
  const owner = champ(s, j.owner);
  const cmd = owner ? getChampion(owner.champion).companion?.command : undefined;
  return cmd?.kind === "jar" ? cmd : undefined;
}

export const gochuFx: ChampionFxFactory = (kit: Kit): ChampionFx => {
  const tteok = new Tteokbokki(kit);
  const scuttle = new Scuttle(kit);
  const veil = new BrothSteam(kit);
  const toss = new Toss(kit);
  const jar = new KimchiJar(kit);
  const pools = new Pools(kit);
  const ramen = new CrabRamen(kit);

  // His palette, one per set of colours (a mirror match shares it).
  const pals = new Map<string, Pal>();
  const palOf = (c: FxCtx, unit: number): Pal => {
    const { col, hex } = c.palette(unit);
    const key = `${hex}|${col.flat().join(",")}`;
    let p = pals.get(key);
    if (!p) pals.set(key, (p = gochuPal(col, hex)));
    return p;
  };
  const broths = new Map<string, Pal>();
  const brothOf = (p: Pal, a: Ability | undefined): Pal => {
    const hex = a?.color ?? `#${p.mid.getHexString()}`;
    let b = broths.get(hex);
    if (!b) broths.set(hex, (b = brothPal(p, hex)));
    return b;
  };

  /** Whether event `e` is one this module draws. */
  function claims(e: SimEvent, c: FxCtx): boolean {
    const s = c.state;
    switch (e.t) {
      case "abilityFire":
      case "meleeHit":
      case "zoneSpawn":
        return codeById(e.abilityId) !== undefined;
      case "projectileEnd":
        return codeById(e.abilityId) === "gochu_tteok";
      case "dashHit":
        return codeById(e.abilityId) === "gochu_toss";
      case "groundSpawn":
      case "groundBurst":
        return codeById(e.abilityId) === "gochu_ramen";
      case "status": {
        if (e.status !== "veil") return false;
        const u = champ(s, e.unit);
        return !!u && codeOf(veilOf(u)) === "gochu_steam";
      }
      case "unveil": {
        const u = champ(s, e.unit);
        return !!u && codeOf(veilOf(u)) === "gochu_steam";
      }
      case "companionCover":
      case "companionAttack":
      case "companionSpill":
        return !!jarOf(s, e.unit);
      case "jarIn":
        return !!jarOf(s, e.jar);
      default:
        return false;
    }
  }

  function event(e: SimEvent, c: FxCtx): void {
    const s = c.state;
    switch (e.t) {
      case "abilityFire": {
        const a = abilityById(e.abilityId);
        const code = codeOf(a);
        if (!code || !a) return;
        const p = palOf(c, e.unit);
        const dx = e.aimX - e.x;
        const dz = e.aimZ - e.z;
        const d = Math.hypot(dx, dz) || 1;
        const face = Math.atan2(dx, dz);
        const u = champ(s, e.unit);
        if (code === "gochu_claw" && a.kind === "cone") {
          // (The chain's last blow, of both claws, is `empowered` in the event too: drawn as the ambush is.)
          pinch(kit, e.x, e.z, face, a.range, a.halfAngleDeg * DEG, p, { strong: e.empowered });
        } else if (code === "gochu_toss" && a.kind === "dash") {
          // Crab Slide: he pushes off in dust, claws first.
          scuttle.launch(e.unit, e.x, e.z, dx / d, dz / d, p, !c.hidden.has(e.unit));
        } else if (code === "gochu_toss" && a.kind === "cone") {
          pinch(kit, e.x, e.z, face, a.range, a.halfAngleDeg * DEG, p, { a: 1.1, sear: false });
        } else if (code === "gochu_tteok") {
          if (!c.hidden.has(e.unit)) tteok.release(e.x, e.z, dx / d, dz / d, p);
        } else if (code === "gochu_scuttle") {
          scuttle.launch(e.unit, e.x, e.z, dx / d, dz / d, p, !c.hidden.has(e.unit));
        } else if (code === "gochu_ramen") {
          if (!c.hidden.has(e.unit)) ramen.fire(e.x, e.z, dx / d, dz / d, p);
        }
        return;
      }
      case "meleeHit": {
        const code = codeById(e.abilityId);
        if (!code) return;
        const src = unitOf(s, e.source);
        const t = unitOf(s, e.target);
        if (!src || !t) return;
        const p = palOf(c, e.source);
        const toss = code === "gochu_toss";
        bite(kit, t.x, t.z, src.x, src.z, p, e.empowered || toss);
        return;
      }
      case "dashHit": {
        // Crab Slide catching the first body in his way: the jaws close on it as the toss's do, and it is thrown.
        const a = abilityById(e.abilityId);
        if (codeOf(a) !== "gochu_toss") return;
        const src = unitOf(s, e.unit);
        const t = unitOf(s, e.target);
        if (!src || !t) return;
        const p = palOf(c, e.unit);
        pinch(kit, src.x, src.z, Math.atan2(t.x - src.x, t.z - src.z), Math.hypot(t.x - src.x, t.z - src.z) + 0.5, 0.6, p, { a: 1.1, sear: false });
        bite(kit, t.x, t.z, src.x, src.z, p, true);
        return;
      }
      case "projectileEnd": {
        if (codeById(e.abilityId) !== "gochu_tteok") return;
        const owner = s.units.find((u) => ours(u) && u.team === e.team);
        const p = palOf(c, owner?.id ?? -1);
        const dir = tteok.dirOf(e.id) ?? (owner ? { dx: e.x - owner.x, dz: e.z - owner.z } : { dx: 0, dz: 1 });
        const d = Math.hypot(dir.dx, dir.dz) || 1;
        tteok.land(e.x, e.z, dir.dx / d, dir.dz / d, e.reason === "hit", p);
        return;
      }
      case "groundBurst": {
        const a = abilityById(e.abilityId);
        if (codeOf(a) !== "gochu_ramen") return;
        const g = s.units.find((u) => u.kind === "champion" && ours(u) && Object.values(getChampion(u.champion).abilities).some((x) => x.id === e.abilityId));
        const p = palOf(c, g?.id ?? -1);
        ramen.land(e.id, e.x, e.z, e.radius, p, brothOf(p, a));
        return;
      }
      case "status": {
        if (e.status !== "veil") return;
        const u = champ(s, e.unit);
        if (!u || codeOf(veilOf(u)) !== "gochu_steam") return;
        veil.start(u.x, u.z, false, palOf(c, u.id));
        return;
      }
      case "unveil": {
        const u = champ(s, e.unit);
        if (!u || codeOf(veilOf(u)) !== "gochu_steam" || c.hidden.has(u.id)) return;
        veil.out(u.x, u.z);
        return;
      }
      case "companionCover": {
        const j = jarOf(s, e.unit);
        if (j && c.seen(j.id, e.x, e.z)) jar.clack(e.x, e.z, palOf(c, j.id));
        return;
      }
      case "companionAttack": {
        const j = jarOf(s, e.unit);
        if (!j || !e.heavy || c.hidden.has(j.id)) return;
        jar.hit(e.x, e.z, j.rollX, j.rollZ, palOf(c, j.id));
        return;
      }
      case "jarIn": {
        const j = jarOf(s, e.jar);
        if (j && !c.hidden.has(j.id)) jar.clack(e.x, e.z, palOf(c, j.id));
        return;
      }
      case "companionSpill": {
        const j = jarOf(s, e.unit);
        if (j) jar.spill(e.x, e.z, palOf(c, j.id));
        return;
      }
      case "damage": {
        // A tick of a burn he lit: a small flare of chili on the body.
        if (!e.dot || e.amount <= 0 || e.targetKind !== "champion" || c.hidden.has(e.target) || !ours(unitOf(s, e.source))) return;
        const p = palOf(c, e.source);
        flare(kit, e.x, 1.0, e.z, 1.1, 0.12, p.core);
        kit.particles.emit(e.x, 1, e.z, { n: 6, spd: 2.2, vy: 1, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.3, size: 0.18 });
        return;
      }
      default:
    }
  }

  function frame(c: FxCtx, dt: number): void {
    const s = c.state;
    const dashing = new Set<number>();
    for (const u of s.units) {
      if (u.dead) continue;
      const hidden = c.hidden.has(u.id);
      if (u.kind === "companion") {
        const j = jarOf(s, u.id);
        if (!j) continue;
        const q = c.pos(j);
        const p = palOf(c, j.id);
        // A tossed jar's trail: a thinner strip of the same sauce his scuttle lays. A danger, so drawn in the fog too.
        const cmd = j.mode === "toss" ? jarCommandOf(s, j) : undefined;
        if (cmd) {
          dashing.add(j.id);
          scuttle.dash(j.id, q.x, q.z, j.rollX * cmd.toss.speed, j.rollZ * cmd.toss.speed, cmd.toss.distance / cmd.toss.speed, cmd.toss.trail.zone.radius, cmd.toss.trail.zone.duration, p, dt);
        }
        if (hidden) continue;
        if (j.mode === "go" || j.mode === "toss") jar.fly(j.id, q.x, q.z, p, dt);
        else if (j.mode === "cover") jar.cover(j.id, q.x, q.z, s.units.some((t) => t.kind === "champion" && t.inside === j.id && !!t.hide), p, dt);
        continue;
      }
      const q = c.pos(u);
      if (ours(u)) {
        const p = palOf(c, u.id);
        if (u.scurry && codeOf(abilityOf(u, u.scurry.slot)) === "gochu_scuttle") {
          const a = abilityOf(u, u.scurry.slot);
          const zone = a?.kind === "scurry" ? a.trail?.zone : undefined;
          if (zone) {
            dashing.add(u.id);
            scuttle.dash(u.id, q.x, q.z, u.scurry.vx, u.scurry.vz, u.scurry.total, zone.radius, zone.duration, p, dt);
          }
        }
        if (!hidden && hasStatus(u, "veil") && codeOf(veilOf(u)) === "gochu_steam") veil.wake(q.x, q.z, false, p, dt);
        if (!hidden && powerReady(u) && codeOf(veilOf(u)) === "gochu_steam") hotClaw(kit, q.x, q.z, u.face, p, dt);
      }
      if (hidden) continue;
      // What his kit leaves on a body: a burn licking up it, a throw over him.
      const burn = statusOf(u, "burn");
      const burner = burn ? unitOf(s, burn.source) : undefined;
      if (burn && ours(burner)) burnLick(q.x, q.z, palOf(c, burner.id), dt);
      const f = u.forced;
      if (f && f.through !== undefined && ours(unitOf(s, f.source))) toss.fly(u.id, q.x, q.z, palOf(c, f.source), dt);
    }
    for (const g of s.grounds) {
      const a = abilityById(g.abilityId);
      if (codeOf(a) !== "gochu_ramen") continue;
      const p = palOf(c, g.owner);
      ramen.fall(g.id, g.x, g.z, g.radius, g.t, g.delay, p, brothOf(p, a), dt);
    }
    for (const z of s.zones) {
      const a = abilityById(z.abilityId);
      const code = codeOf(a);
      if (code === "gochu_jar") pools.hold(z.id, z.x, z.z, z.radius, z.duration - z.time, z.duration, BRINE, palOf(c, z.owner), dt);
      else if (code === "gochu_ramen") pools.hold(z.id, z.x, z.z, z.radius, z.duration - z.time, z.duration, BROTH, brothOf(palOf(c, z.owner), a), dt);
    }
    scuttle.update(dashing, c.time, dt);
    ramen.update(dt);
    tteok.retain();
    toss.retain(c.hidden);
    jar.retain();
    pools.retain();
  }

  /** Chili heat licking up a burning body (the plain flames of a burn are the view's). */
  function burnLick(x: number, z: number, p: Pal, dt: number): void {
    const n = dt > 0 && Math.random() < dt * 22 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.42 + Math.random() * 0.16;
      kit.particles.emit(x + Math.cos(a) * r, 0.3 + Math.random() * 1.2, z + Math.sin(a) * r, { spd: 0.2, vy: 1.7, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.45, size: 0.28, size1: 0.05, drag: 1 });
    }
    if (dt > 0 && Math.random() < dt * 0.6) steam(kit, x, 1.7, z, 0.35, 1.1, { life: 0.9, op: 0.22 });
  }

  return {
    claims,
    event,
    frame,
    projectile(p, x, z, dx, dz, c, dt) {
      if (codeById(p.abilityId) !== "gochu_tteok") return false;
      tteok.fly(p.id, x, 1.15, z, dx, dz, c.time, palOf(c, p.owner), dt, c.trail?.(p));
      return true;
    },
    cast(unit, x, z, dx, dz, ability, k, c, dt) {
      const code = codeOf(ability);
      if (!code || c.hidden.has(unit)) return;
      const p = palOf(c, unit);
      if (code === "gochu_tteok") tteok.hold(unit, x, z, dx, dz, k, p, dt, c.focus?.(unit));
      else if (code === "gochu_toss") bothClaws(kit, x, z, Math.atan2(dx, dz), k, p, dt);
      else if (code === "gochu_ramen") ramen.cast(x, z, dx, dz, k, p, dt);
    },
    clear() {
      for (const e of [tteok, scuttle, toss, jar, pools, ramen]) e.clear();
    },
    warm(wk) {
      // Every effect once, with made-up input, on the warm-up's kit (never drawn): its shaders compile before the fight.
      const g = getChampion("gochu");
      const col: [RGB, RGB] = [rgb(g.particles[0]), rgb(g.particles[1])];
      const p = gochuPal(col, g.color);
      const b = brothPal(p, g.abilities.ultimate?.color ?? g.color);
      const t = new Tteokbokki(wk);
      t.hold(1, 0, 0, 0, 1, 0.5, p, 0.3);
      t.fly(2, 0, 1.15, 0, 0, 1, 0, p, 0.3);
      t.land(0, 0, 0, 1, true, p);
      t.release(0, 0, 0, 1, p);
      pinch(wk, 0, 0, 0, 2.7, 1, p, { strong: true });
      sear(wk, 0, 0, 1, 1, p, { crack: 0.6 });
      wave(wk, 0, 0, 0.2, 1.4, 0.3, p);
      flare(wk, 0, 1, 0, 1, 0.2, p.core);
      steam(wk, 0, 1, 0, 0.4, 1, {});
      bubble(wk, 0, 0, 0.3, p);
      const sc = new Scuttle(wk);
      sc.launch(1, 0, 0, 1, 0, p, true);
      sc.dash(1, 1, 0, 20, 0, 0.3, 1.5, 3, p, 0.3);
      new BrothSteam(wk).start(0, 0, true, p);
      const kj = new KimchiJar(wk);
      kj.fly(1, 0, 0, p, 0.3);
      kj.hit(0, 0, 1, 0, p);
      kj.clack(0, 0, p);
      kj.cover(2, 0, 0, true, p, 0.3);
      kj.spill(0, 0, p);
      const pl = new Pools(wk);
      pl.hold(1, 0, 0, 2.5, 0.5, 3, BRINE, p, 0.3);
      pl.hold(2, 0, 0, 3.4, 0.5, 3.5, BROTH, b, 0.3);
      const r = new CrabRamen(wk);
      r.fall(1, 0, 0, 3.4, 0.4, 0.8, p, b, 0.3);
      r.fall(2, 0, 0, 3.4, 0.4, 0.8, p, b, 0.3);
      r.land(2, 0, 0, 3.4, p, b);
    },
  };
};
