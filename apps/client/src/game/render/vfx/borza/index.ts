// The Hound already has a run, bite and pin (grakk/Hound). The trap's standing jaws and
// visibility stay with Fx.makeTrap. A trap that expires or is replaced leaves no trace.

import { abilityById, getChampion } from "@smash/content";
import { onField, statusOf } from "@smash/sim";
import { rgb } from "../../gfx.ts";
import type { ChampionFxFactory } from "../kits.ts";
import { BOLTS, Bolts, FOX, type Bolt } from "./Bolts.ts";
import { flourish } from "../Flourish.ts";
import { Hunt } from "./Hunt.ts";
import { borzaCode } from "./codes.ts";

const isBolt = (code?: string): code is Bolt => !!code && Object.hasOwn(BOLTS, code);

export const borzaFx: ChampionFxFactory = (kit) => {
  const bolts = new Bolts(kit);
  const hunt = new Hunt(kit);
  return {
    claims(e) {
      switch (e.t) {
        case "abilityFire":
        case "projectilePierce":
          return isBolt(borzaCode(e.abilityId));
        case "projectileEnd":
          return e.reason === "hit" && isBolt(borzaCode(e.abilityId));
        case "groundSpawn":
        case "groundBurst":
          return borzaCode(e.abilityId) === "borza_pack";
        case "buff":
          return borzaCode(e.abilityId) === "borza_chase";
        case "leapLand":
        case "zoneSpawn":
          return borzaCode(e.abilityId) === "borza_bound";
        default:
          return false;
      }
    },

    cast(unit, x, z, dx, dz, a, k, c) {
      if (isBolt(a.vfx?.code) && !c.hidden.has(unit)) bolts.cast(unit, a.vfx.code, x, z, dx, dz, k, c.time, c.focus?.(unit));
    },

    projectile(p, x, z, dx, dz, c) {
      const code = borzaCode(p.abilityId);
      if (!isBolt(code)) return false;
      bolts.fly(p, code, x, z, dx, dz, c.time, c.trail?.(p));
      return true;
    },

    event(e, c) {
      switch (e.t) {
        case "abilityFire": {
          const code = borzaCode(e.abilityId);
          if (!isBolt(code) || !c.seen(e.unit, e.x, e.z)) return;
          const angle = Math.atan2(e.aimX - e.x, e.aimZ - e.z);
          bolts.strike(e.x + Math.sin(angle), e.z + Math.cos(angle), code, angle, 0.65);
          break;
        }
        case "projectileEnd":
        case "projectilePierce": {
          const code = borzaCode(e.abilityId);
          if (!isBolt(code) || (e.t === "projectileEnd" && e.reason !== "hit")) return;
          // Point blank hits can end before the shot is ever drawn.
          const from = c.state.units.find((u) => u.team === e.team && u.kind === "champion" && u.champion === "borza");
          const angle = bolts.angle(e.id) ?? (from ? Math.atan2(e.x - from.x, e.z - from.z) : 0);
          bolts.strike(e.x, e.z, code, angle, e.t === "projectilePierce" ? 1.24 : 1);
          break;
        }
        case "trapEnd": {
          if (!e.sprung || borzaCode(e.abilityId) !== "borza_snare") return;
          const a = abilityById(e.abilityId);
          if (a?.kind === "trap") hunt.snap(e.x, e.z, a.radius, 0.16);
          break;
        }
        case "status": {
          if (e.status !== "prey") return;
          const u = c.state.units.find((v) => v.id === e.unit);
          if (u && c.seen(u.id, u.x, u.z)) hunt.snap(u.x, u.z, u.radius + 0.22, 1.35);
          break;
        }
        case "buff":
        case "leapLand": {
          const chase = e.t === "buff";
          if (borzaCode(e.abilityId) !== (chase ? "borza_chase" : "borza_bound") || !c.seen(e.unit, e.x, e.z)) return;
          const u = c.state.units.find(unit => unit.id === e.unit);
          flourish(kit, "borza", e.x, chase ? .52 : .12, e.z, chase ? 1.69 : 1.23, u?.face ?? 0, .29, chase);
          break;
        }
        case "zoneSpawn":
          if (borzaCode(e.abilityId) === "borza_bound") {
            kit.particles.emit(e.x, 0.2, e.z, { n: 17, spd: 4.1, vy: 1.7, grav: 6, life: 0.38, size: 0.23, col: rgb(FOX[0]), col2: rgb(FOX[1]) });
          }
          break;
        case "groundBurst":
          if (borzaCode(e.abilityId) === "borza_pack") hunt.burst(e.x, e.z, e.radius);
          break;
      }
    },

    frame(c) {
      for (const t of c.state.traps) {
        if (t.age < t.armTime && borzaCode(t.abilityId) === "borza_snare") hunt.arm(t.id, t.x, t.z, t.radius, t.age / t.armTime);
      }
      for (const z of c.state.zones) if (borzaCode(z.abilityId) === "borza_bound") hunt.scatter(z);
      for (const g of c.state.grounds) {
        if (borzaCode(g.abilityId) === "borza_pack") hunt.mark(g.id, g.x, g.z, g.radius, Math.min(1, g.t / g.delay));
      }
      for (const u of c.state.units) {
        if (!onField(u) || c.hidden.has(u.id)) continue;
        const haste = statusOf(u, "haste");
        if (!haste) continue;
        const source = c.state.units.find((v) => v.id === haste.source);
        if (source?.kind !== "champion" || getChampion(source.champion).abilities.q?.vfx?.code !== "borza_chase") continue;
        const p = c.pos(u);
        hunt.pursuit(u.id, p.x, p.z, u.face, c.time, haste.time);
      }
      bolts.endFrame();
      hunt.endFrame();
    },

    clear() { bolts.clear(); hunt.clear(); },
    warm() { bolts.warm(); hunt.warm(); },
  };
};
