// Tala's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved preview tools/vfx-preview/kits/tally.js).
// Hybrids with her Spine effects, which all stay: the code draws what Spine cannot, along the real paths and in time
// with the sim (tracer halos, smoke, the drum's count, falling brass, the spring, the net, the Ticker's fuse). Each
// part answers to its ability's `vfx.code` (codes.ts), not to her name: whoever carries the code gets the effect.

import * as THREE from "three";
import { abilityById, champions, getChampion, type Ability, type Champion, type RecoilAbility } from "@smash/content";
import type { ChampionUnit, CompanionUnit, MatchState, Projectile, SimEvent, Unit } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { Drumfire } from "./Drumfire.ts";
import { Kickback } from "./Kickback.ts";
import { Longshot } from "./Longshot.ts";
import { Overwind } from "./Overwind.ts";
import { SixShooter } from "./SixShooter.ts";
import { Ticker } from "./Ticker.ts";
import { Lasso } from "./Lasso.ts";
import { casingPool, cogPool, tonesOf, type Tones } from "./parts.ts";
import { Shots } from "./shots.ts";
import { TALLY_CODES as CODES } from "./codes.ts";

type Code = keyof typeof CODES;

const codeOf = (abilityId: string | null | undefined): string | undefined => (abilityId ? abilityById(abilityId)?.vfx?.code : undefined);

/** The champion whose kit has ability `id` (base or EX). */
function champOfAbility(id: string | null | undefined): Champion | undefined {
  if (!id) return undefined;
  return Object.values(champions).find((c) => Object.values(c.abilities).some((a) => a?.id === id || a?.ex?.id === id));
}

const champion = (s: MatchState, id: number): ChampionUnit | undefined => {
  const u = s.units.find((x) => x.id === id);
  return u?.kind === "champion" ? u : undefined;
};

/** The code of a champion's ability in a slot. */
const slotCode = (u: ChampionUnit, slot: keyof Champion["abilities"]): string | undefined => getChampion(u.champion).abilities[slot]?.vfx?.code;

/** A companion's code: its owner's companion's. */
function petCode(s: MatchState, c: Unit | undefined): string | undefined {
  if (c?.kind !== "companion") return undefined;
  const owner = champion(s, c.owner);
  return owner ? getChampion(owner.champion).companion?.vfx?.code : undefined;
}

const is = (code: string | undefined, id: Code): boolean => code === id;

export const tallyFx: ChampionFxFactory = (kit) => {
  const shots = new Shots(kit);
  const casings = casingPool(kit);
  const cogs = cogPool(kit);
  const six = new SixShooter(kit, shots, casings);
  const longshot = new Longshot(kit, shots);
  const kickback = new Kickback(kit);
  const overwind = new Overwind(kit);
  const net = new Lasso(kit);
  const ticker = new Ticker(kit, cogs);
  const drumfire = new Drumfire(kit, shots, casings);
  const tones = (u: ChampionUnit): Tones => tonesOf(getChampion(u.champion));
  const aimOf = (e: { x: number; z: number; aimX: number; aimZ: number }): [number, number] => {
    const d = Math.hypot(e.aimX - e.x, e.aimZ - e.z) || 1;
    return [(e.aimX - e.x) / d, (e.aimZ - e.z) / d];
  };
  const alivePets = new Set<number>();

  return {
    claims(e: SimEvent, c: FxCtx): boolean {
      switch (e.t) {
        // Not the Drumfire's: its fire carries every ultimate's announcement, which stays.
        case "abilityFire": {
          const code = codeOf(e.abilityId);
          return is(code, "tally_six") || is(code, "tally_longshot") || is(code, "tally_kickback") || is(code, "tally_lasso");
        }
        case "burstShot":
          return is(codeOf(e.abilityId), "tally_drumfire");
        case "projectileEnd":
          return is(codeOf(e.abilityId), "tally_lasso");
        case "buff":
          return is(codeOf(e.abilityId), "tally_overwind");
        case "companionKick":
        case "companionChase":
        case "companionBlast":
          return is(petCode(c.state, c.state.units.find((u) => u.id === e.unit)), "tally_ticker");
        default:
          return false;
      }
    },

    event(e: SimEvent, c: FxCtx): void {
      const s = c.state;
      switch (e.t) {
        case "abilityFire": {
          const u = champion(s, e.unit);
          const a = abilityById(e.abilityId);
          if (!u || !a) break;
          const code = a.vfx?.code;
          // What she pressed last decides what a reload drops.
          if (is(slotCode(u, "primary"), "tally_six")) six.note(u, e.slot);
          const [dx, dz] = aimOf(e);
          if (is(code, "tally_six")) six.fire(u, e, a.id === getChampion(u.champion).abilities.primary?.ex?.id);
          else if (is(code, "tally_longshot")) longshot.fire(e, tones(u));
          else if (is(code, "tally_kickback") && a.kind === "recoil") {
            kickback.fire(u, e, a as RecoilAbility, tones(u), c.hidden.has(u.id));
            six.refillOnLanding(u);
          } else if (is(code, "tally_lasso")) net.fire(e.x, e.z, dx, dz, tones(u));
          else if (is(code, "tally_drumfire")) drumfire.shot(u, e.aimX, e.aimZ, c);
          break;
        }
        case "burstShot": {
          const u = champion(s, e.unit);
          if (u && is(codeOf(e.abilityId), "tally_drumfire")) drumfire.shot(u, e.aimX, e.aimZ, c);
          break;
        }
        case "projectileEnd": {
          shots.end(e.id, e.x, e.z);
          if (is(codeOf(e.abilityId), "tally_drumfire")) {
            const u = e.owner === undefined ? undefined : champion(s, e.owner);
            const d = u && Math.hypot(e.x - u.x, e.z - u.z);
            if (u && d && (e.reason === "hit" || e.reason === "blocked")) drumfire.strike(u, e.x, e.z, (e.x - u.x) / d, (e.z - u.z) / d);
          }
          if (is(codeOf(e.abilityId), "tally_lasso")) {
            const ch = champOfAbility(e.abilityId);
            if (ch) net.end(e.id, e.x, e.z, e.reason === "hit", tonesOf(ch));
          }
          break;
        }
        case "status": {
          const u = s.units.find((x) => x.id === e.unit);
          if (!u) break;
          if (e.status === "reload" && u.kind === "champion" && is(slotCode(u, "primary"), "tally_six")) six.reload(u, c);
          if (e.status === "root") {
            const src = champion(s, e.source);
            if (src && is(slotCode(src, "e"), "tally_lasso")) net.root(u, tones(src));
          }
          break;
        }
        case "statusEnd": {
          if (e.status !== "tied" || e.reason !== "snapped") break;
          // Only a wire this module draws (its holder's lasso of this code) snaps here.
          const u = s.units.find((x) => x.id === e.unit);
          if (u) net.snap(u, c);
          break;
        }
        case "buff": {
          const u = champion(s, e.unit);
          if (u && is(codeOf(e.abilityId), "tally_overwind")) overwind.fire(u, e.x, e.z, c.hidden.has(u.id));
          break;
        }
        case "companionKick": {
          const pet = s.units.find((x) => x.id === e.unit);
          const owner = pet?.kind === "companion" ? champion(s, pet.owner) : undefined;
          if (owner && is(petCode(s, pet), "tally_ticker")) ticker.kick(e, tones(owner));
          break;
        }
        case "companionChase": {
          const pet = s.units.find((x) => x.id === e.unit);
          if (pet?.kind === "companion" && is(petCode(s, pet), "tally_ticker")) ticker.chase(pet, c);
          break;
        }
        case "companionBlast": {
          const pet = s.units.find((x) => x.id === e.unit);
          const owner = pet?.kind === "companion" ? champion(s, pet.owner) : undefined;
          if (owner && is(petCode(s, pet), "tally_ticker")) ticker.blast(e, tones(owner));
          break;
        }
        default:
          break;
      }
    },

    frame(c: FxCtx, dt: number): void {
      const s = c.state;
      shots.frame(dt);
      casings.update(dt);
      cogs.update(dt);
      const mine: ChampionUnit[] = [];
      alivePets.clear();
      for (const u of s.units) {
        if (u.kind === "champion") {
          mine.push(u);
          if (is(slotCode(u, "primary"), "tally_six")) six.frame(u, c, dt);
          if (is(slotCode(u, "q"), "tally_overwind")) overwind.frame(u, c, dt);
          if (is(slotCode(u, "ultimate"), "tally_drumfire")) drumfire.frame(u, c, dt);
        } else if (!u.dead && is(petCode(s, u), "tally_ticker")) {
          const owner = champion(s, u.owner);
          const def = owner ? getChampion(owner.champion).companion : undefined;
          if (def) {
            alivePets.add(u.id);
            ticker.frame(u, def, c, dt);
          }
        }
      }
      ticker.retain(alivePets);
      kickback.frame(mine, c, dt);
      net.frame(c, dt, (holder) => (holder.kind === "champion" && is(slotCode(holder, "e"), "tally_lasso") ? tones(holder) : undefined));
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
      const code = codeOf(p.abilityId);
      if (!code || !(code in CODES)) return false;
      const owner = champion(c.state, p.credit);
      if (!owner) return false;
      if (is(code, "tally_six")) six.fly(p, x, z, dx, dz, owner, p.abilityId === getChampion(owner.champion).abilities.primary?.ex?.id, c.trail?.(p));
      else if (is(code, "tally_longshot")) longshot.fly(p, x, z, dx, dz, tones(owner), c.trail?.(p));
      else if (is(code, "tally_drumfire")) drumfire.fly(p, x, z, dx, dz, owner, c.trail?.(p));
      else if (is(code, "tally_lasso")) net.fly(p, x, z, dx, dz, tones(owner), dt, c.trail?.(p));
      else return false;
      return true;
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, ability: Ability, k: number, c: FxCtx, dt: number): void {
      const code = ability.vfx?.code;
      if (!code || !(code in CODES)) return;
      const u = champion(c.state, unit);
      if (!u) return;
      if (is(code, "tally_six") && ability.id === getChampion(u.champion).abilities.primary?.ex?.id) six.gather(u, x, z, dx, dz, k, c, dt);
      else if (is(code, "tally_lasso")) net.cast(x, z, dx, dz, tones(u), c.hidden.has(unit), dt, c.focus?.(unit));
      else if (is(code, "tally_drumfire")) drumfire.cast(u);
    },

    clear(): void {
      shots.clear();
      casings.clear();
      cogs.clear();
      six.clear();
      kickback.clear();
      overwind.clear();
      net.clear();
      ticker.clear();
      drumfire.clear();
    },

    warm(): void {
      // A champion of this kit, made up: nothing here is ever drawn or updated (vfx/warm.ts).
      const ch = Object.values(champions).find((x) => x.abilities.primary?.vfx?.code === "tally_six");
      if (!ch) return;
      const t = tonesOf(ch);
      const u = { id: -101, kind: "champion", champion: ch.id, team: 0, x: 0, z: 0, face: 0, ammo: 6, status: {}, dead: false, scurry: null, leap: null, cast: null } as unknown as ChampionUnit;
      const pet = { id: -102, kind: "companion", owner: -101, mode: "chase", modeTime: 1, armLeft: 0, x: 2, z: 0, tx: 2, tz: 0, face: 0, dead: false, status: {} } as unknown as CompanionUnit;
      const shot = (id: number, abilityId: string | undefined): Projectile => ({ id, abilityId: abilityId ?? null, ox: 0, oz: 0, vx: 1, vz: 0, speed: 30, onHit: { damage: 10 }, visual: { core: "#fff", glow: "#fff", size: 0.05, length: 1 }, pierce: { count: 2, damageLoss: 7 }, pierced: 0 }) as unknown as Projectile;
      // The tracers in each palette, with and without a cooling line and a smoke thread.
      shots.fly(shot(-1, ch.abilities.primary?.id), 3, 0, 1, 0, t, { pal: "patina", width: 0.1, gain: 1, len: 1, smoke: 0.2, w0: 0.1, w1: 0.5, rise: 0.5, life: 1, burn: 0.5 });
      shots.fly(shot(-2, ch.abilities.ultimate?.id), 3, 1, 1, 0, t, { pal: "brass", width: 0.1, gain: 1, len: 1, smoke: 0, w0: 0.1, w1: 0.5, rise: 0.5, life: 1, burn: 0 });
      shots.frame(0.016);
      net.fly(shot(-3, ch.abilities.e?.id), 3, 2, 1, 0, t, 0.016);
      six.warm(u);
      kickback.warm(t);
      overwind.warm(u);
      net.warm(t);
      ticker.warm(pet, t);
      drumfire.warm(u);
      // The brass pools: one bit each, so their instanced programs are built.
      casings.add(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 1, 0), 1, 1, t);
      cogs.add(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 1, 0), 0.15, 1, t);
      casings.update(0.016);
      cogs.update(0.016);
    },
  };
};
