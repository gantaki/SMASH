// Rosmar's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): seawater off a walrus, the chain on his harpoon,
// his iron on the floor. The Belly Slide's wet streak and bow spray (BellySlide.ts), Blubber's shake and drips
// (Blubber.ts), the Gaff's smear and its hook's water (Gaff.ts), Heave-Ho's whirlpool (Whirlpool.ts), all thrown as the
// drops of water.ts; the Harpoon's chain to the harpoon, the catch and the Anchor (HarpoonChain.ts), held on the Anchor
// too while it is whirled before a throw; the Anchor's groove, clang and dent (AnchorThrow.ts); the Tangle's bola
// (Bola.ts).
// Each part answers to its ability's `vfx.code` (codes.ts), not to his name: whoever carries the code gets the effect.
// What is drawn on a unit hides with it in the fog.

import { abilityById, anchor, getChampion } from "@smash/content";
import { abilityOf, onField, statusStrength, statusTime, type ChampionUnit, type CompanionUnit, type Projectile, type SimEvent, type Unit } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { AnchorThrow } from "./AnchorThrow.ts";
import { BellySlide } from "./BellySlide.ts";
import { Blubber } from "./Blubber.ts";
import { Bola } from "./Bola.ts";
import type { HaulCode } from "./codes.ts";
import { Gaff } from "./Gaff.ts";
import { CHAIN_HEIGHTS, HarpoonChain, type ChainEnd } from "./HarpoonChain.ts";
import { Spray, foamRing, shed } from "./water.ts";
import { Whirlpool } from "./Whirlpool.ts";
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

/** Whether a champion's companion carries code `id`. */
const petHas = (champion: string, id: HaulCode): boolean => is(getChampion(champion).companion?.vfx?.code, id);

/** The champion that owns unit `u`: itself, or a companion's owner. */
const ownerOf = (state: FxCtx["state"], u: Unit | undefined): ChampionUnit | undefined => {
  if (!u) return undefined;
  if (u.kind === "champion") return u;
  const o = state.units.find((x) => x.id === u.owner);
  return o?.kind === "champion" ? o : undefined;
};

/** Whether unit `id` is a thrown Anchor drawn by its code (a companion whose owner's companion has `haul_anchor`). */
const anchorOf = (state: FxCtx["state"], id: number): CompanionUnit | undefined => {
  const c = state.units.find((u) => u.id === id);
  if (c?.kind !== "companion") return undefined;
  const o = ownerOf(state, c);
  return o && petHas(o.champion, "haul_anchor") ? c : undefined;
};

/** How far past a body's edge the bola may end and still be the one that grounded it (m: its head and a little). */
const BOLA_NEAR = 0.6;

/** How near where the harpoon ended a body dragged (or thrown) by its thrower must be to be the one it caught (m). */
const CATCH_NEAR = 2.5;

export const haulFx: ChampionFxFactory = (kit) => {
  const spray = new Spray(kit);
  const slide = new BellySlide(kit, spray);
  const blubber = new Blubber(kit, spray);
  const chain = new HarpoonChain(kit);
  const gaff = new Gaff(kit, spray);
  const bola = new Bola(kit, spray);
  const anchorThrow = new AnchorThrow(kit, spray);
  const whirl = new Whirlpool(kit, spray);
  const rolling = new Set<number>();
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
    // His Anchor whirled overhead before a throw: on the chain by its eye, where the model has it (anchorLay.ts).
    const whirled = c.state.units.find((o) => o.kind === "companion" && o.owner === u.id && !o.dead && o.mode === "roll" && o.modeTime > 0);
    if (whirled?.kind === "companion" && getChampion(u.champion).companion?.id === anchor.id && !c.hidden.has(whirled.id)) {
      const q = c.pos(whirled);
      return anchorEye(anchorLay(whirled, q.x, q.z, whirled.face, null));
    }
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
    claims(e: SimEvent, c: FxCtx): boolean {
      switch (e.t) {
        // The slide's start (its splash is drawn here, in place of the view's ring and sparks); a thrust (its smear,
        // in place of the cone flashed on the floor and the sparks along it).
        case "abilityFire": {
          const code = codeOf(e.abilityId);
          return is(code, "haul_belly_slide") || is(code, "haul_gaff") || is(code, "haul_harpoon") || is(code, "haul_tangle");
        }
        // Blubber's shake, in place of the plain wave.
        case "buff":
          return is(codeOf(e.abilityId), "haul_blubber");
        // A thrust's hit (a blink and streaks; the hook's bright and wet), in place of the sparks.
        case "meleeHit":
          return is(codeOf(e.abilityId), "haul_gaff");
        // The bola's end: drops off the body, or its weights down where it fell.
        case "projectileEnd":
          return is(codeOf(e.abilityId), "haul_tangle") || is(codeOf(e.abilityId), "haul_harpoon");
        // The Anchor's clang, in place of the sparks and the white ring.
        case "companionAttack":
          return e.heavy && !!anchorOf(c.state, e.unit);
        // The grab's slap of water, in place of the ring and dust; the throw's ring of foam, in place of the burst.
        case "heaveGrab":
        case "heaveThrow":
          return is(codeOf(e.abilityId), "haul_heave");
        default:
          return false;
      }
    },

    event(e: SimEvent, c: FxCtx): void {
      const unit = (id: number): Unit | undefined => c.state.units.find((u) => u.id === id);
      switch (e.t) {
        case "buff":
          if (is(codeOf(e.abilityId), "haul_blubber") && !c.hidden.has(e.unit)) blubber.swell(e.unit, e.x, e.z);
          return;
        case "abilityFire": {
          const code = codeOf(e.abilityId);
          if (is(code, "haul_harpoon") || is(code, "haul_tangle")) {
            if (!c.seen(e.unit, e.x, e.z)) return;
            const a = Math.atan2(e.aimX - e.x, e.aimZ - e.z);
            const dx = Math.sin(a), dz = Math.cos(a);
            shed(spray, e.x + dx, 1.18, e.z + dz, 6, .14, [1.3, 2.4], [.6, 2.3], [.05, .12], dx * 3, 0, dz * 3);
            return;
          }
          if (!is(code, "haul_gaff") || c.hidden.has(e.unit)) return;
          const d = Math.hypot(e.aimX - e.x, e.aimZ - e.z);
          const u = unit(e.unit);
          const face = d > 0.05 ? Math.atan2(e.aimX - e.x, e.aimZ - e.z) : (u?.face ?? 0);
          gaff.thrust(e.x, e.z, Math.sin(face), Math.cos(face), e.empowered);
          return;
        }
        case "meleeHit": {
          if (!is(codeOf(e.abilityId), "haul_gaff") || c.hidden.has(e.target)) return;
          const t = unit(e.target);
          const s = unit(e.source);
          if (!t || !s) return;
          const tp = c.pos(t);
          const sp = c.pos(s);
          if (e.empowered) gaff.hit(t.id, s.id, tp.x, tp.z, sp.x, sp.z);
          else gaff.strike(tp.x, tp.z, sp.x, sp.z);
          return;
        }
        case "projectileEnd": {
          if (is(codeOf(e.abilityId), "haul_harpoon")) {
            if (e.reason === "hit" || e.reason === "hook") {
              foamRing(kit, e.x, e.z, .26, e.heavy ? 1.44 : 1.1, .33);
              shed(spray, e.x, 1.12, e.z, 11, .25, [1.8, 4.2], [1.6, 3.7], [.08, .16]);
            }
            return;
          }
          if (!is(codeOf(e.abilityId), "haul_tangle")) return;
          // Caught only if somebody there is grounded now (the status lands before the shot ends): a hit on the orb,
          // or on a body the ground does not take, drops the weights as a miss does.
          const caught = e.reason === "hit" && c.state.units.some((u) => onField(u) && statusTime(u, "ground") > 0 && Math.hypot(u.x - e.x, u.z - e.z) < u.radius + BOLA_NEAR);
          // Across which way: the thrower's, for a shot never drawn.
          const from = c.state.units.find((u) => u.kind === "champion" && u.team === e.team && hasCode(u.champion, "haul_tangle"));
          bola.end(e.id, e.x, e.z, caught, from ? e.x - from.x : 0, from ? e.z - from.z : 1);
          return;
        }
        case "status": {
          // Grounded by his bola.
          if (e.status !== "ground" || c.hidden.has(e.unit)) return;
          const s = unit(e.source);
          const t = unit(e.unit);
          if (s?.kind !== "champion" || !t || !hasCode(s.champion, "haul_tangle")) return;
          const tp = c.pos(t);
          const sp = c.pos(s);
          bola.strike(t.id, tp.x, tp.z, t.radius, sp.x, sp.z);
          return;
        }
        case "companionAttack": {
          const a = e.heavy ? anchorOf(c.state, e.unit) : undefined;
          if (!a || c.hidden.has(e.unit)) return;
          const dx = e.x - a.x;
          const dz = e.z - a.z;
          const d = Math.hypot(dx, dz);
          const [ux, uz] = a.mode === "roll" || d < 0.05 ? [a.rollX, a.rollZ] : [dx / d, dz / d];
          anchorThrow.clang(e.x, e.z, ux, uz);
          return;
        }
        case "heaveGrab": {
          if (!is(codeOf(e.abilityId), "haul_heave") || c.hidden.has(e.target)) return;
          const t = unit(e.target);
          if (t) {
            const tp = c.pos(t);
            whirl.grab(tp.x, tp.z);
          }
          return;
        }
        case "heaveThrow":
          if (is(codeOf(e.abilityId), "haul_heave") && !c.hidden.has(e.unit)) whirl.throw(e.unit, e.target, e.x, e.z, e.dx, e.dz);
          return;
        case "slam":
          if (!c.hidden.has(e.unit)) whirl.slam(e.unit, e.x, e.z);
          return;
        default:
          return;
      }
    },

    frame(c: FxCtx, dt: number): void {
      sliding.clear();
      seen.clear();
      rolling.clear();
      for (const u of c.state.units) {
        // His Anchor thrown along the ground (and whirled before it: its groove waits for it to touch down).
        // (Kept while it rolls through the fog, its groove hidden there, so it does not start again where it shows.)
        if (u.kind === "companion" && !u.dead && u.mode === "roll" && anchorOf(c.state, u.id)) {
          if (c.hidden.has(u.id)) anchorThrow.hide(u.id);
          else {
            const p = c.pos(u);
            anchorThrow.hold(u.id, p.x, p.z, u.rollX, u.rollZ, u.travel, u.modeTime <= 0, dt);
          }
          rolling.add(u.id);
        }
        if (u.kind !== "champion" || c.hidden.has(u.id) || u.dead) continue;
        if (u.heave) {
          const a = abilityOf(u, u.heave.slot);
          if (a?.kind === "heave" && is(a.vfx?.code, "haul_heave")) {
            const p = c.pos(u);
            whirl.hold(u.id, p.x, p.z, a.hold > 0 ? 1 - u.heave.time / a.hold : 1, c.time, dt);
          }
        }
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
      const drawn = (id: number): Unit | null => {
        const u = c.state.units.find((o) => o.id === id);
        return u && !u.dead && !c.hidden.has(id) ? u : null;
      };
      gaff.frame((id, by) => {
        const u = drawn(id);
        return u ? { ...c.pos(u), pulled: u.forced?.kind === "pull" && u.forced.source === by } : null;
      }, dt);
      bola.frame(
        (id) => {
          const u = drawn(id);
          return u ? c.pos(u) : null;
        },
        (id) => {
          const u = c.state.units.find((o) => o.id === id);
          return !!u && !u.dead && statusTime(u, "ground") > 0;
        },
        dt,
      );
      anchorThrow.retain(rolling, (id) => {
        const u = drawn(id);
        return u?.kind === "companion" && u.mode === "cover" ? c.pos(u) : null;
      });
      whirl.frame((id) => {
        const u = drawn(id);
        return u ? { ...c.pos(u), thrown: u.forced?.kind === "knock" } : null;
      }, dt);
      spray.step(dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, _c: FxCtx, dt: number): boolean {
      if (!is(codeOf(p.abilityId), "haul_tangle")) return false;
      bola.fly(p.id, x, z, dx, dz, dt);
      return true;
    },

    clear(): void {
      chain.clear();
      gaff.clear();
      bola.clear();
      anchorThrow.clear();
      whirl.clear();
      rolling.clear();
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
      gaff.warm();
      bola.warm();
      anchorThrow.warm();
      whirl.warm();
      spray.drop(0, 1, 0, 0, 0, 0, 0.05);
      spray.splash(0, 0, 0.1);
      spray.step(0);
    },
  };
};
