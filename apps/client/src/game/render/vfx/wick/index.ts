// Tenebra's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved preview
// tools/vfx-preview/kits/wick.js, take «Воск»; her effect language: docs/champions/tenebra.md, "Effects"). She is
// made of wax, and so is what she throws: glossy ivory drops with an amber edge, drips that set on the floor, wax
// gathering into the candle over a head and running down the body when it goes off; her light is the small pale
// flame of her candles, never a blaze. What a burst drains comes back to her as wax: the more the candle was fed,
// the more of it.
// One file per effect beside this one: Shots (Drip and Hex Candle in the hand, in flight and where they strike), Doom
// (the candle lit, burning, fed, and its burst); engine (what they are all made of); parts (palettes, shaders, the
// pooled heat threads and wax pools).

import type { Ability } from "@smash/content";
import { unitById, type Projectile, type SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { wickCode, type WickCode } from "./codes.ts";
import { Doom } from "./Doom.ts";
import { Rites, isRite } from "./Rites.ts";
import { Engine } from "./engine.ts";
import { Seal } from "./Seal.ts";
import { Shots, type ShotKind, type Struck } from "./Shots.ts";

const KIND: Record<WickCode, ShotKind> = { wick_drip: "drip", wick_hex: "hex" };

export const wickFx: ChampionFxFactory = (kit) => {
  const engine = new Engine(kit);
  const seal = new Seal(engine);
  const shots = new Shots(engine);
  const doom = new Doom(engine);
  const rites = new Rites(engine);
  /** This batch's drips on enemies and feeds: which drip fed which candle is known only once the batch is read. */
  const struck: Struck[] = [];
  const fed: Extract<SimEvent, { t: "doomFed" }>[] = [];

  return {
    claims(e: SimEvent, c: FxCtx): boolean {
      if (isRite(e)) return true;
      switch (e.t) {
        // The release and where it lands are drawn here; sounds stay.
        case "shieldBlock": {
          const u = unitById(c.state, e.unit);
          return u?.kind === "champion" && u.champion === "wick";
        }
        case "abilityFire":
          if (e.abilityId === "wick.waxSeal") return true;
          return wickCode(e.abilityId) !== undefined;
        case "projectileEnd":
          return wickCode(e.abilityId) !== undefined;
        // A doom is only ever hers: its feeds and burst are drawn here (the "+n" and the sound stay).
        case "doomFed":
        case "doomBurst":
          return true;
        default:
          return false;
      }
    },

    event(e: SimEvent, c: FxCtx): void {
      if (e.t === "shieldBlock") seal.block(e, c);
      else if (isRite(e)) rites.event(e, c);
      else if (e.t === "projectileEnd") {
        const code = wickCode(e.abilityId);
        if (!code) return;
        const s = shots.end(KIND[code], e, c);
        if (s) struck.push(s);
      } else if (e.t === "doomFed") fed.push(e);
      else if (e.t === "doomBurst") doom.burst(c, e);
    },

    frame(c: FxCtx, dt: number): void {
      // A feed's wax flies up from where its drip struck (or off the body: her seal); a drip that fed nothing splashes.
      for (const f of fed) {
        const i = struck.findIndex((s) => s.foe === f.unit);
        const s = i >= 0 ? struck.splice(i, 1)[0]! : null;
        if (s) shots.fedSplash(s.at, s.dir);
        doom.feed(c, f, s?.at ?? null);
      }
      for (const s of struck) shots.splash("drip", s.at, s.dir);
      struck.length = 0;
      fed.length = 0;
      doom.frame(c, dt);
      shots.frame(c, dt);
      seal.frame(c);
      rites.frame(c, dt);
      engine.frame(c, dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, _c: FxCtx, dt: number): boolean {
      const code = wickCode(p.abilityId);
      if (!code) return false;
      shots.fly(KIND[code], p, x, z, dx, dz, dt, _c.trail?.(p));
      return true;
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
      const code = wickCode(a.id);
      if (code) shots.cast(c, KIND[code], unit, x, z, dx, dz, k, dt);
    },

    clear(): void {
      struck.length = 0;
      fed.length = 0;
      shots.clear();
      doom.clear();
      seal.clear();
      rites.clear();
      engine.clear();
    },

    warm(_kit, c: FxCtx): void {
      // This instance was built on the warm-up's kit: every part once, so each program compiles.
      shots.warm(c);
      seal.warm();
      rites.warm();
      engine.frame(c, 0.016);
      engine.warm();
    },
  };
};
