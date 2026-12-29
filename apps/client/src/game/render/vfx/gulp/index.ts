// Chanchu's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved previews
// tools/vfx-preview/kits/gulp.js, take «Слюна» in «Кобальт» + «Желе», and gulp_kit.js; his effect language:
// docs/champions/chanchu.md, "Look"). Everything he does is his spit: a translucent cobalt jelly lit as a body, with
// small bubbles caught in it, that stretches into strings, sticks to a body and slides down; his tongue is the one warm
// accent. Nothing lies on the floor where a body lands (a crown of jelly is thrown up and its drops are gone at the
// floor); the shields he gives are round shells of his jelly. His Tadpole keeps the look it has (the owner's call).
// One file per part beside this one: Spit (Spitball, Tongue, shots spat back), Mouth (what goes in and comes out, Open
// Wide, Belly Flop), Bog, Gulp (Big Gulp), Shells (the shields he gives); engine (what they are all made of); parts
// (palettes, shaders, the pooled strips, shells, crowns, bogs and the big tongue).

import type { Ability } from "@smash/content";
import type { ChampionUnit, MatchState, Projectile, SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { Bog } from "./Bog.ts";
import { gulpCode } from "./codes.ts";
import { Engine } from "./engine.ts";
import { Gulp } from "./Gulp.ts";
import { Mouth } from "./Mouth.ts";
import { Shells } from "./Shells.ts";
import { Spit } from "./Spit.ts";

/** Whether unit `id` is one of him (a toad with a mouth). */
const toadOf = (state: MatchState, id: number): ChampionUnit | null => {
  const u = state.units.find((x) => x.id === id);
  return u?.kind === "champion" && u.champion === "gulp" ? u : null;
};

/** A shot one of him spat back (it flies on as his own, its ability someone else's): he draws its head. */
const spatBack = (p: Pick<Projectile, "owner" | "abilityId">, state: MatchState): boolean => !!toadOf(state, p.owner) && !!p.abilityId && !gulpCode(p.abilityId);

export const gulpFx: ChampionFxFactory = (kit) => {
  const e = new Engine(kit);
  const shells = new Shells(e);
  const spit = new Spit(e);
  const mouth = new Mouth(e, shells);
  const bog = new Bog(e);
  const gulp = new Gulp(e, shells);
  /** Shots of other kits spat back by him, by id. */
  const back = new Set<number>();

  return {
    claims(ev: SimEvent, c: FxCtx): boolean {
      switch (ev.t) {
        case "abilityFire":
        case "leapLand":
        case "groundSpawn":
        case "groundBurst":
        case "zoneSpawn":
          return gulpCode(ev.abilityId) !== undefined;
        case "projectileEnd": {
          const code = gulpCode(ev.abilityId);
          return code === "gulp_spit" || code === "gulp_tongue" || back.has(ev.id);
        }
        // Only a mouth swallows and spits: his.
        case "swallow":
        case "spit":
        case "mawBlock":
          return !!toadOf(c.state, ev.unit);
        default:
          return false;
      }
    },

    event(ev: SimEvent, c: FxCtx): void {
      e.begin(c);
      switch (ev.t) {
        case "abilityFire": {
          const code = gulpCode(ev.abilityId);
          const u = toadOf(c.state, ev.unit);
          if (!code || !u || !e.unit(u.id)) return;
          if (code === "gulp_spit") spit.release(u, 1.6);
          else if (code === "gulp_spitout") spit.release(u, 1.4);
          else if (code === "gulp_flop") mouth.takeOff(u, ev.aimX, ev.aimZ);
          else if (code === "gulp_bog") bog.fire(ev);
          return;
        }
        case "projectileSpawn":
          if (ev.abilityId && !gulpCode(ev.abilityId) && toadOf(c.state, ev.owner)) back.add(ev.id);
          return;
        case "projectileEnd": {
          const code = gulpCode(ev.abilityId);
          if (code === "gulp_spit" || code === "gulp_tongue" || back.has(ev.id)) spit.end(ev, c);
          back.delete(ev.id);
          return;
        }
        case "leapLand":
          if (gulpCode(ev.abilityId) === "gulp_flop") mouth.land(ev, c);
          return;
        case "groundSpawn":
          if (gulpCode(ev.abilityId) === "gulp_bog") bog.spawn(ev, c);
          return;
        case "zoneSpawn":
          if (gulpCode(ev.abilityId) === "gulp_bog") bog.zone(ev);
          return;
        case "swallow":
          if (!toadOf(c.state, ev.unit)) return;
          if (ev.what === "gulp") gulp.swallow(ev);
          else mouth.swallow(ev, c);
          return;
        case "spit":
          if (!toadOf(c.state, ev.unit)) return;
          mouth.spit(ev, c);
          if (ev.what === "gulp") gulp.release(ev);
          return;
        case "mawBlock":
          mouth.mawBlock(ev);
          return;
        case "damage":
          shells.damage(ev, c);
          return;
        default:
      }
    },

    frame(c: FxCtx, dt: number): void {
      e.begin(c);
      mouth.frame(c, dt);
      gulp.frame(c, dt);
      bog.frame(c, dt);
      shells.frame(c, dt);
      spit.frame();
      e.frame(c, dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx): boolean {
      const code = gulpCode(p.abilityId);
      if (code === "gulp_spit" || code === "gulp_tongue") {
        e.begin(c);
        if (c.hidden.has(p.owner) && code === "gulp_tongue") return true;
        spit.fly(code === "gulp_spit" ? "spit" : "tongue", p, x, z, dx, dz, c.trail?.(p));
        return true;
      }
      if (back.has(p.id) || spatBack(p, c.state)) {
        e.begin(c);
        back.add(p.id);
        spit.fly("back", p, x, z, dx, dz, c.trail?.(p));
        return true;
      }
      return false;
    },

    returns: spatBack,

    presence(unit: number): number | undefined {
      return mouth.presence(unit);
    },

    cast(unit: number, _x: number, _z: number, _dx: number, _dz: number, a: Ability, k: number, c: FxCtx): void {
      const code = gulpCode(a.id);
      if (!code) return;
      const u = toadOf(c.state, unit);
      if (!u) return;
      e.begin(c);
      if (code === "gulp_gulp" && a.kind === "gulp") gulp.cast(u, a, k, c);
      if (!e.unit(unit)) return;
      if (code === "gulp_spit") spit.cast(u, "spit", k, c.focus?.(unit));
      else if (code === "gulp_tongue") spit.cast(u, "tongue", k, c.focus?.(unit));
      else if (code === "gulp_spitout") mouth.spitCast(u, k);
      else if (code === "gulp_bog") bog.cast(u, k);
    },

    clear(): void {
      back.clear();
      spit.clear();
      mouth.clear();
      bog.clear();
      gulp.clear();
      shells.clear();
      e.clear();
    },

    warm(_kit, c: FxCtx): void {
      // This instance was built on the warm-up's kit: every part once, so each program compiles.
      e.begin(c);
      e.frame(c, 0.016);
      e.warm();
    },
  };
};

