// Grakk's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): each ability's effect in a file beside this one,
// wired here to the view through ChampionFx. His approved Spine effects (Cleave's slash and hit, the axe's throw and
// hit, the leap's landing, Counter's stance and answer, Whirlwind's loop, tick and end, the Hound's bite and pin) stay;
// these complement them. An ability is his when its `vfx.code` is one of GRAKK_CODES (codes.ts); everything that shapes
// the picture (positions, reach, durations) is read from the sim's state and events and the ability's data.

import { abilityById, getChampion, type Ability } from "@smash/content";
import { abilityOf, hasStatus, statusOf, type ChampionUnit, type MatchState, type Unit } from "@smash/sim";
import type { RGB } from "../../gfx.ts";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { flourish } from "../Flourish.ts";
import { AxeThrow } from "./AxeThrow.ts";
import { Cleave } from "./Cleave.ts";
import { Counter } from "./Counter.ts";
import { Hound } from "./Hound.ts";
import { Leap } from "./Leap.ts";
import { Standard, isStandard } from "./Standard.ts";
import { ShieldBash } from "./ShieldBash.ts";
import { Whirlwind } from "./Whirlwind.ts";
import type { GRAKK_CODES } from "./codes.ts";

type Code = keyof typeof GRAKK_CODES;

const DEG = Math.PI / 180;
/** How far from where an axe came down the one it hooked may stand (m). */
const HOOK_REACH = 2;

const codeOf = (id: string | null | undefined): string | undefined => (id ? abilityById(id)?.vfx?.code : undefined);
const is = (a: Ability | undefined, code: Code): boolean => a?.vfx?.code === code;

/** Whether a champion's kit has an ability drawn by `code`. */
const kitHas = (champion: string, code: Code): boolean => Object.values(getChampion(champion).abilities).some((a) => a.vfx?.code === code);

const unitOf = (s: MatchState, id: number): Unit | undefined => s.units.find((u) => u.id === id);

/** A champion whose companion is drawn by the Hound's code (the hound's owner, the one a root or scent is credited to). */
function houndOwner(s: MatchState, id: number): ChampionUnit | undefined {
  const u = unitOf(s, id);
  return u?.kind === "champion" && getChampion(u.champion).companion?.vfx?.code === "grakk_hound" ? u : undefined;
}

/** Whether unit `u` is a companion drawn by the Hound's code. */
const isHound = (s: MatchState, u: Unit | undefined): boolean => u?.kind === "companion" && !!houndOwner(s, u.owner);

export const grakkFx: ChampionFxFactory = (kit) => {
  const cleave = new Cleave(kit);
  const axe = new AxeThrow(kit);
  const leap = new Leap(kit);
  const counter = new Counter(kit);
  const bash = new ShieldBash(kit);
  const hound = new Hound(kit);
  const standard = new Standard(kit);
  const whirl = new Whirlwind(kit);

  return {
    claims(e, c) {
      const s = c.state;
      switch (e.t) {
        case "abilityFire": {
          const code = codeOf(e.abilityId);
          return code === "grakk_cleave" || code === "grakk_bash" || code === "grakk_whirl";
        }
        case "projectileEnd":
          return e.reason === "hit" && codeOf(e.abilityId) === "grakk_axe";
        case "leapLand":
          return codeOf(e.abilityId) === "grakk_leap";
        case "counter":
        case "shieldBlock": {
          const u = unitOf(s, e.unit);
          return u?.kind === "champion" && kitHas(u.champion, "grakk_counter");
        }
        case "meleeHit":
          return codeOf(e.abilityId) === "grakk_bash";
        case "slam":
          return bash.owns(e.unit, c.time);
        case "channelTick":
          return codeOf(e.abilityId) === "grakk_whirl";
        case "companionCover":
          return isStandard(unitOf(s, e.unit));
        case "companionAttack":
          return e.heavy && isHound(s, unitOf(s, e.unit));
        default:
          return false;
      }
    },

    event(e, c) {
      const s = c.state;
      switch (e.t) {
        case "companionCover":
          if (isStandard(unitOf(s, e.unit)) && c.seen(e.unit, e.x, e.z)) standard.plant(e.x, e.z);
          return;
        case "abilityFire": {
          const a = abilityById(e.abilityId);
          if (a?.kind !== "cone" || c.hidden.has(e.unit)) return;
          const { col, hex } = c.palette(e.unit);
          const dx = e.aimX - e.x;
          const dz = e.aimZ - e.z;
          const d = Math.hypot(dx, dz) || 1;
          if (is(a, "grakk_cleave")) cleave.chop(e.x, e.z, dx / d, dz / d, a.range, a.halfAngleDeg * DEG, col, hex);
          else if (is(a, "grakk_bash")) bash.blow(e.x, e.z, dx / d, dz / d, a.range, a.halfAngleDeg * DEG, a.color, col, hex);
          return;
        }
        case "projectileEnd": {
          const a = e.abilityId ? abilityById(e.abilityId) : undefined;
          if (e.reason !== "hit" || a?.kind !== "projectile" || !is(a, "grakk_axe")) return;
          const ownerId = axe.ownerOf(e.id);
          const owner = (ownerId >= 0 ? unitOf(s, ownerId) : undefined) ?? s.units.find((u) => u.kind === "champion" && u.team === e.team && kitHas(u.champion, "grakk_axe"));
          const { col, hex } = c.palette(owner?.id ?? -1);
          axe.hit(e.id, e.x, e.z, col, hex);
          // Hooked Axe drags whoever it hit back toward him: the chain, for as long as the drag lasts.
          const kb = a.onHit.knockback;
          if (kb?.toward && owner) {
            let best: Unit | undefined;
            let bd = HOOK_REACH;
            for (const u of s.units) {
              if (u.dead || u.team === e.team) continue;
              const d = Math.hypot(u.x - e.x, u.z - e.z);
              if (d < bd) [best, bd] = [u, d];
            }
            if (best) axe.hook(owner.id, best.id, kb.duration, col, hex);
          }
          return;
        }
        case "leapLand": {
          if (codeOf(e.abilityId) !== "grakk_leap") return;
          const { col, hex } = c.palette(e.unit);
          leap.land(e.x, e.z, e.radius, col, hex);
          return;
        }
        case "counter":
        case "shieldBlock": {
          // The raised shield (Shield Wall) only stops what strikes it, a blow as a shot: a flash on its face.
          const u = unitOf(s, e.unit);
          if (u?.kind !== "champion" || !kitHas(u.champion, "grakk_counter")) return;
          if (e.t === "shieldBlock") {
            if (c.seen(u.id, u.x, u.z)) {
              const p = c.pos(u);
              flourish(kit, "grakk", p.x + Math.sin(u.face), 1.28, p.z + Math.cos(u.face), .92, u.face, .23);
            }
            return;
          }
          const by = unitOf(s, e.attacker);
          const p = c.pos(u);
          const b = by ? c.pos(by) : { x: p.x, z: p.z - 3 };
          const { col, hex } = c.palette(u.id);
          counter.trigger(u.id, p.x, p.z, b.x, b.z, col, hex);
          return;
        }
        case "statusEnd": {
          const u = unitOf(s, e.unit);
          if (u?.kind !== "champion" || c.hidden.has(u.id)) return;
          if (e.status === "tied" && e.reason === "snapped") return standard.snap(u.id, c.pos(u).x, c.pos(u).z);
          // The shield came down on something stored: what it leaves stands round him now.
          const left = statusOf(u, "shield");
          if (e.status !== "block" || !left?.slot || !is(abilityOf(u, left.slot), "grakk_counter")) return;
          const { col, hex } = c.palette(u.id);
          counter.bank(c.pos(u).x, c.pos(u).z, col, hex);
          return;
        }
        case "meleeHit": {
          if (codeOf(e.abilityId) !== "grakk_bash") return;
          const src = unitOf(s, e.source);
          const t = unitOf(s, e.target);
          if (!src || !t) return;
          const dx = t.x - src.x;
          const dz = t.z - src.z;
          const d = Math.hypot(dx, dz) || 1;
          bash.struck(t.id, t.x, t.z, dx / d, dz / d, c.time, c.palette(src.id).col);
          return;
        }
        case "slam": {
          if (!bash.owns(e.unit, c.time)) return;
          const u = unitOf(s, e.unit);
          const grakk = s.units.find((o) => o.kind === "champion" && o.team !== u?.team && kitHas(o.champion, "grakk_bash"));
          const { col, hex } = c.palette(grakk?.id ?? -1);
          bash.slam(e.unit, e.x, e.z, u?.radius ?? 0.6, col, hex);
          return;
        }
        case "channelTick": {
          if (codeOf(e.abilityId) !== "grakk_whirl") return;
          const { col, hex } = c.palette(e.unit);
          whirl.tick(e.x, e.z, e.radius, col, hex);
          return;
        }
        case "companionCommand":
        case "companionWhistle": {
          const u = unitOf(s, e.unit);
          if (u && isHound(s, u) && !c.hidden.has(u.id)) hound.pushOff(u.x, u.z);
          return;
        }
        case "companionAttack": {
          const u = unitOf(s, e.unit);
          if (!e.heavy || u?.kind !== "companion" || !isHound(s, u)) return;
          const { col, hex } = c.palette(u.owner);
          hound.pin(e.x, e.z, col, hex);
          return;
        }
        default:
          return;
      }
    },

    projectile(p, x, z, dx, dz, c, dt) {
      if (codeOf(p.abilityId) !== "grakk_axe") return false;
      const { col, hex } = c.palette(p.owner);
      axe.fly(p.id, p.owner, x, z, dx, dz, col, hex, c.time, dt);
      return true;
    },

    cast(unit, x, z, dx, dz, a, k, c, dt) {
      if (c.hidden.has(unit)) return;
      if (is(a, "grakk_bash")) bash.windUp(x, z, dx, dz, k, a.color, c.palette(unit).col, dt);
    },

    channel(unit, x, z, a, c, dt) {
      if (!is(a, "grakk_whirl")) return;
      const { col, hex } = c.palette(unit);
      whirl.spin(unit, x, z, a.radius, col, hex, c.time, dt);
    },

    frame(c, dt) {
      const s = c.state;
      for (const u of s.units) {
        if (u.dead) continue;
        const hidden = c.hidden.has(u.id);
        const p = c.pos(u);
        if (u.kind === "champion") {
          if (u.leap && !u.leap.pad) {
            const a = abilityOf(u, u.leap.slot);
            if (a?.kind === "leap" && is(a, "grakk_leap")) {
              const { col, hex } = c.palette(u.id);
              const l = u.leap;
              leap.fly(u.id, l.x0, l.z0, l.x1, l.z1, Math.min(1, l.t / l.duration), a.landing.radius, hidden, col, hex, c.time, dt);
            }
          }
          // The ward of plates stands for the stance: the Counter's, or the shield raised in its place (Shield Wall).
          const st = statusOf(u, "counter") ?? statusOf(u, "block");
          if (st && !hidden && is(st.slot ? abilityOf(u, st.slot) : undefined, "grakk_counter")) {
            const { col, hex } = c.palette(u.id);
            const a = st.slot ? abilityOf(u, st.slot) : undefined;
            const stores = a?.kind === "block" ? a.stores : undefined;
            counter.hold(u.id, p.x, p.z, col, hex, c.time, dt, stores ? Math.min(1, ((st.stopped ?? 0) * stores.share) / stores.max) : 0);
          }
        } else if (u.mode === "cover" && isStandard(u) && !hidden) {
          standard.hold(u, p.x, p.z);
        } else if (u.mode === "go" && isHound(s, u)) {
          // A companion's colours are its owner's.
          const { col, hex } = c.palette(u.owner);
          hound.run(u.id, p.x, p.z, hidden, col, hex, c.time);
        }
        if (hidden) continue;
        // The chain from his Standard to whoever it holds.
        const tied = u.kind === "champion" ? statusOf(u, "tied") : undefined;
        const holder = tied?.from !== undefined ? unitOf(s, tied.from) : undefined;
        if (tied && isStandard(holder) && !c.hidden.has(holder.id)) {
          const { col, hex } = c.palette(holder.owner);
          standard.chain(u.id, c.pos(holder), p, tied.amount, col, hex, c.time);
        }
        // What the Hound leaves on the one it pinned: the collar for the root, the column for the scent.
        const root = statusOf(u, "root");
        if (root && houndOwner(s, root.source)) {
          const { col, hex } = c.palette(root.source);
          hound.collar(u.id, p.x, p.z, col, hex, dt);
        }
        const scent = statusOf(u, "revealed");
        if (scent && houndOwner(s, scent.source)) {
          const { col, hex } = c.palette(scent.source);
          hound.column(u.id, p.x, p.z, scent.time, col, hex, c.time, dt);
        }
      }
      axe.frame((id) => at(c, id), c.time, dt);
      leap.frame();
      counter.frame();
      standard.endFrame();
      hound.frame();
      whirl.frame();
      bash.frame(c.time);
    },

    clear() {
      axe.clear();
      leap.clear();
      counter.clear();
      bash.clear();
      standard.clear();
      hound.clear();
      whirl.clear();
    },

    warm() {
      // Every part once, with made-up input, on this module's own kit (the warm-up's, never drawn): each shader and
      // texture compiles and uploads before the fight (docs/PERFORMANCE.md §1).
      const col: [RGB, RGB] = [
        [1, 0.88, 0.45],
        [0.85, 0.45, 0.05],
      ];
      const hex = "#ffc93c";
      const dt = 0.3;
      cleave.chop(0, 0, 0, 1, 3.2, 0.44, col, hex);
      axe.fly(1, 0, 0, 2, 0, 1, col, hex, 0, dt);
      axe.hit(1, 0, 4, col, hex);
      axe.hook(0, 2, 0.22, col, hex);
      leap.fly(1, 0, 0, 4, 0, 0.5, 2.4, false, col, hex, 0, dt);
      leap.land(4, 0, 2.4, col, hex);
      counter.hold(1, 0, 0, col, hex, 0, dt);
      counter.hold(2, 3, 0, col, hex, 0, dt);
      counter.trigger(1, 0, 0, 3, 0, col, hex);
      counter.bank(0, 0, col, hex);
      bash.windUp(0, 0, 0, 1, 0.5, "#fff0b0", col, dt);
      bash.blow(0, 0, 0, 1, 3.1, 0.7, "#fff0b0", col, hex);
      bash.struck(5, 0, 2, 0, 1, 0, col);
      bash.slam(5, 0, 4, 0.7, col, hex);
      standard.warm(col, hex);
      hound.pushOff(0, 0);
      hound.run(3, 0, 0, false, col, hex, 0);
      hound.run(3, 1, 0, false, col, hex, 0);
      hound.pin(1, 0, col, hex);
      hound.collar(4, 1, 0, col, hex, dt);
      hound.column(4, 1, 0, 3, col, hex, 0, dt);
      whirl.spin(2, 0, 0, 3.2, col, hex, 0, dt);
      whirl.tick(0, 0, 3.2, col, hex);
      // The end of a spin: its wall opening (the same wall, kept by the fade), its dust.
      whirl.frame();
      whirl.frame();
    },
  };
};

/** Where unit `id` is drawn and which way it faces, or null when it is gone, dead or hidden by the fog. */
function at(c: FxCtx, id: number): { x: number; z: number; face: number } | null {
  const u = unitOf(c.state, id);
  if (!u || u.dead || c.hidden.has(id)) return null;
  const p = c.pos(u);
  return { x: p.x, z: p.z, face: u.face };
}
