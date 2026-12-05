// Rosmar's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): seawater off a walrus, and the chain on his
// harpoon. The Belly Slide's wet streak and bow spray (BellySlide.ts), Blubber's shake and drips (Blubber.ts), both
// thrown as the drops of water.ts; the Harpoon's chain to the harpoon, the catch and the Anchor (HarpoonChain.ts).
// Each part answers to its ability's `vfx.code` (codes.ts), not to his name: whoever carries the code gets the effect.
// What is drawn on a unit hides with it in the fog.

import { abilityById, anchor, getChampion } from "@smash/content";
import { abilityOf, statusStrength, type ChampionUnit, type SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { BellySlide } from "./BellySlide.ts";
import { Blubber } from "./Blubber.ts";
import type { HaulCode } from "./codes.ts";
import { CHAIN_HEIGHTS, HarpoonChain, type ChainEnd } from "./HarpoonChain.ts";
import { Spray } from "./water.ts";
import { anchorEye, anchorLay, anchorLine } from "../../anchorLay.ts";

const codeOf = (abilityId: string | null | undefined): string | undefined => (abilityId ? abilityById(abilityId)?.vfx?.code : undefined);
const is = (code: string | undefined, id: HaulCode): boolean => code === id;

/** Whether a champion's kit has an ability with code `id` (cached by champion). */
const kitHas = new Map<string, boolean>();
const hasCode = (champion: string, id: HaulCode): boolean => {
  const key = `${champion}:${id}`;
  let v = kitHas.get(key);
  if (v === undefined) kitHas.set(key, (v = Object.values(getChampion(champion).abilities).some((a) => is(a.vfx?.code, id) || is(a.ex?.vfx?.code, id))));
  return v;
};

/** How near where the harpoon ended a body dragged (or thrown) by its thrower must be to be the one it caught (m). */
const CATCH_NEAR = 2.5;

export const haulFx: ChampionFxFactory = (kit) => {
  const spray = new Spray(kit);
  const slide = new BellySlide(kit, spray);
  const blubber = new Blubber(kit, spray);
  const chain = new HarpoonChain(kit);
  /** By Rosmar: where his harpoon was last frame (while it flies), and the body it caught (while it is moved). */
  const shots = new Map<number, { x: number; z: number }>();
  const catches = new Map<number, number>();
  const sliding = new Set<number>();
  const seen = new Set<number>();

  /** Whether `t` is moved by Rosmar `u` on his line: dragged to him, or thrown over him. */
  const onLine = (t: { forced: ChampionUnit["forced"] }, u: ChampionUnit): boolean => !!t.forced && t.forced.source === u.id && (t.forced.kind === "pull" || t.forced.through === u.id);

  /** Where Rosmar's chain ends this frame: his harpoon in flight, his Anchor on the line, the body it caught; or nowhere. */
  const chainEnd = (u: ChampionUnit, c: FxCtx): ChainEnd | null => {
    const shot = c.state.projectiles.find((p) => p.owner === u.id && is(codeOf(p.abilityId), "haul_harpoon"));
    if (shot) {
      const q = c.pos(shot);
      shots.set(u.id, q);
      catches.delete(u.id);
      return { x: q.x, y: CHAIN_HEIGHTS.shot, z: q.z };
    }
    const last = shots.get(u.id);
    shots.delete(u.id);
    if (u.yank) {
      const pet = c.state.units.find((o) => o.id === u.yank!.pet);
      if (pet && !pet.dead && !c.hidden.has(pet.id)) {
        const q = c.pos(pet);
        // Made fast to its eye, where the model has it (anchorLay.ts): pulled over, then swung by it.
        if (pet.kind === "companion" && getChampion(u.champion).companion?.id === anchor.id) return anchorEye(anchorLay(pet, q.x, q.z, pet.face, anchorLine(c.state.units, pet, c.pos)));
        return { x: q.x, y: CHAIN_HEIGHTS.pet, z: q.z };
      }
      return null;
    }
    // The harpoon has just ended: the body it caught is the one he now moves on his line nearest where it ended.
    if (last) {
      let best = -1;
      let near = CATCH_NEAR;
      for (const o of c.state.units) {
        if (o.dead || !onLine(o, u)) continue;
        const d = Math.hypot(o.x - last.x, o.z - last.z);
        if (d < near) [best, near] = [o.id, d];
      }
      if (best >= 0) catches.set(u.id, best);
    }
    const caught = catches.get(u.id);
    const t = caught === undefined ? undefined : c.state.units.find((o) => o.id === caught);
    if (!t || t.dead || !onLine(t, u) || c.hidden.has(t.id)) {
      catches.delete(u.id);
      return null;
    }
    const q = c.pos(t);
    return { x: q.x, y: CHAIN_HEIGHTS.body, z: q.z };
  };

  return {
    claims(e: SimEvent): boolean {
      // The slide's start (its splash is drawn here, in place of the view's ring and sparks) and Blubber's (its
      // shake, in place of the plain wave).
      if (e.t === "abilityFire") return is(codeOf(e.abilityId), "haul_belly_slide");
      return e.t === "buff" && is(codeOf(e.abilityId), "haul_blubber");
    },

    event(e: SimEvent, c: FxCtx): void {
      if (e.t !== "buff" || !is(codeOf(e.abilityId), "haul_blubber") || c.hidden.has(e.unit)) return;
      blubber.swell(e.unit, e.x, e.z);
    },

    frame(c: FxCtx, dt: number): void {
      sliding.clear();
      seen.clear();
      for (const u of c.state.units) {
        if (u.kind !== "champion" || c.hidden.has(u.id) || u.dead) continue;
        if (u.scurry && is(abilityOf(u, u.scurry.slot)?.vfx?.code, "haul_belly_slide")) {
          const d = Math.hypot(u.scurry.vx, u.scurry.vz);
          if (d > 1e-6) {
            const p = c.pos(u);
            slide.hold(u.id, p.x, p.z, u.scurry.vx / d, u.scurry.vz / d, dt);
            sliding.add(u.id);
          }
        }
        if (hasCode(u.champion, "haul_harpoon")) {
          const end = chainEnd(u, c);
          if (end) {
            const p = c.pos(u);
            const { col, hex } = c.palette(u.id);
            chain.hold(u.id, p.x, p.z, end, col, hex);
          }
        }
        if (hasCode(u.champion, "haul_blubber")) {
          const p = c.pos(u);
          blubber.hold(u.id, p.x, p.z, statusStrength(u, "guard") > 0, dt);
          seen.add(u.id);
        }
      }
      chain.frame((id) => {
        const u = c.state.units.find((o) => o.id === id);
        return u && !u.dead && !c.hidden.has(id) ? c.pos(u) : null;
      }, dt);
      slide.retain(sliding);
      blubber.retain(seen);
      spray.step(dt);
    },

    clear(): void {
      chain.clear();
      shots.clear();
      catches.clear();
      slide.clear();
      blubber.clear();
      spray.clear();
      sliding.clear();
      seen.clear();
    },

    warm(): void {
      // Made up: nothing here is ever drawn or updated (vfx/warm.ts). A drop and a splash live, so both compile.
      slide.warm();
      chain.warm([[1, 1, 1], [0.3, 0.36, 0.42]], "#8fb3c9");
      blubber.swell(-1, 0, 0);
      spray.drop(0, 1, 0, 0, 0, 0, 0.05);
      spray.splash(0, 0, 0.1);
      spray.step(0);
    },
  };
};
