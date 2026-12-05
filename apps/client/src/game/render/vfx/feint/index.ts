// Feint's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved preview tools/vfx-preview/kits/feint.js).
// Her effects are feathers and tricks of the eye: a real feather (a drawing) in a violet halo, glints like a mirror
// catching the light, diamond sparks, panes of mirror light, feathers fluttering down. Every shot of hers is thrown by
// her doubles too, and every unit of hers that pops pops the same: nothing in an effect tells the real one.
// One file per effect beside this one: Feathers (her three thrown feathers), Lure (its charm), Tricks (Switch, Fake
// Out, Double Bluff, Double), Hall (Hall of Mirrors); engine (what they are all made of, the shared burst and pop);
// parts (palettes, shaders, the feather, the hearts); figures (who plays a move of hers).

import { abilityById, getChampion, type Ability } from "@smash/content";
import type { Projectile, SimEvent, Unit } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { feintCode } from "./codes.ts";
import { Engine } from "./engine.ts";
import { Feathers, isFeather } from "./Feathers.ts";
import { HallOfMirrors } from "./Hall.ts";
import { LureCharm } from "./Lure.ts";
import { LURE, VIOLET } from "./parts.ts";
import { Tricks } from "./Tricks.ts";

/** The champion whose shots a unit's are: its own, or its owner's for a double (a status's source may be either). */
function championOf(c: FxCtx, id: number): Unit | undefined {
  const u = c.state.units.find((x) => x.id === id);
  if (u?.kind === "companion") return c.state.units.find((x) => x.id === u.owner);
  return u;
}

/** The code effect of slot `slot` of the champion whose shots unit `id`'s are. */
function slotCode(c: FxCtx, id: number, slot: "primary" | "e"): ReturnType<typeof feintCode> {
  const src = championOf(c, id);
  return src?.kind === "champion" ? feintCode(getChampion(src.champion).abilities[slot]?.id) : undefined;
}

/**
 * Whether a slow of `duration` s from unit `id` is her Quick Feather's: its champion's primary is the Quick Feather and
 * the slow lasts as long as that ability's (the event names no ability; a shove's bump into wood, also credited to her,
 * lasts as long as rules.bump's).
 */
function quickSlow(c: FxCtx, id: number, duration: number): boolean {
  const src = championOf(c, id);
  if (src?.kind !== "champion") return false;
  const a = getChampion(src.champion).abilities.primary;
  if (feintCode(a?.id) !== "feint_quick_feather" || a?.kind !== "projectile") return false;
  const own = a.onHit.status?.find((s) => s.id === "slow");
  return !!own && Math.abs(own.duration - duration) < 1e-3;
}

/** Whether unit `id` is a champion whose Space is her Switch. */
function switches(c: FxCtx, id: number): boolean {
  const u = c.state.units.find((x) => x.id === id);
  return u?.kind === "champion" && feintCode(getChampion(u.champion).abilities.mobility?.id) === "feint_switch";
}

export const feintFx: ChampionFxFactory = (kit) => {
  const violet = new Engine(kit, VIOLET);
  const magenta = new Engine(kit, LURE);
  const feathers = new Feathers(violet, magenta);
  const charm = new LureCharm(magenta);
  const tricks = new Tricks(violet);
  const hall = new HallOfMirrors(violet);

  return {
    claims(e: SimEvent, c: FxCtx): boolean {
      switch (e.t) {
        // Her throws (and her doubles' sparks with them) and where they land are drawn here; sounds stay. So is the
        // announcement of her Hall and of her Double (the view's plain ring and disc for a button that costs energy):
        // the hall's entry and the Double's pane say it.
        case "abilityFire": {
          const code = feintCode(e.abilityId);
          return isFeather(code) || code === "feint_hall" || code === "feint_double";
        }
        case "projectileEnd":
          return isFeather(feintCode(e.abilityId));
        case "fakeOut":
        case "puff":
          return feintCode(e.abilityId) === "feint_fake_out";
        case "mirrors":
          return feintCode(e.abilityId) === "feint_hall";
        case "swap":
          return switches(c, e.unit);
        case "doublePop":
        case "doublePlace":
        case "companionLeave":
        case "companionSummon":
          return Tricks.feintDouble(c, e.unit);
        default:
          return false;
      }
    },

    event(e: SimEvent, c: FxCtx): void {
      switch (e.t) {
        case "projectileEnd": {
          const code = feintCode(e.abilityId);
          if (!isFeather(code)) break;
          const h = feathers.end(code, e, c);
          if (h && code === "feint_lure") charm.burst(h);
          break;
        }
        case "status":
          if (e.status === "slow" && quickSlow(c, e.source, e.duration)) feathers.slow(e.unit, e.duration);
          else if (e.status === "lure" && slotCode(c, e.source, "e") === "feint_lure") charm.start(c, e.unit, e.duration);
          break;
        case "statusEnd":
          if (e.status === "lure") charm.stop(e.unit);
          else if (e.status === "slow") feathers.unslow(e.unit);
          break;
        case "castCancel":
          if (feintCode(e.abilityId) === "feint_hall") hall.cancel(e.unit);
          break;
        case "swap":
          if (switches(c, e.unit)) tricks.swap(c, e);
          break;
        case "fakeOut":
          if (feintCode(e.abilityId) === "feint_fake_out") tricks.fakeOut(c, e);
          break;
        case "puff":
          if (feintCode(e.abilityId) === "feint_fake_out") tricks.cloud(e.x, e.z, e.radius);
          break;
        case "mirrors": {
          const a = abilityById(e.abilityId);
          if (feintCode(e.abilityId) === "feint_hall" && a?.kind === "mirrors") hall.enter(c, e, a);
          break;
        }
        case "companionSummon":
          if (Tricks.feintDouble(c, e.unit)) tricks.summon(c, e);
          break;
        // Every unit of hers that pops (hit, or spent by her Fake Out) or goes (its time up, her hall over): the one pop.
        case "doublePop":
        case "companionLeave":
          if (Tricks.feintDouble(c, e.unit) && !c.hidden.has(e.unit)) violet.pop(e.x, e.z);
          break;
        default:
          break;
      }
    },

    frame(c: FxCtx, dt: number): void {
      feathers.frame(c, dt);
      tricks.stance(c);
      hall.frame(c, dt);
      charm.frame(c, dt);
      violet.frame(c.time, dt);
      magenta.frame(c.time, dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
      const code = feintCode(p.abilityId);
      if (!isFeather(code)) return false;
      feathers.fly(code, p, x, z, dx, dz, c, dt);
      return true;
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
      const code = feintCode(a.id);
      if (isFeather(code)) feathers.cast(c, code, unit, x, z, dx, dz, a, k, dt);
      else if (code === "feint_hall") hall.cast(c, unit, x, z, dx, dz, a, k, dt);
    },

    clear(): void {
      feathers.clear();
      charm.clear();
      hall.clear();
      violet.clear();
      magenta.clear();
    },

    warm(): void {
      // This instance was built on the warm-up's kit: every part once, so each program compiles.
      feathers.warm();
      charm.warm();
      tricks.warm();
      hall.warm();
      violet.warm();
      magenta.warm();
    },
  };
};
