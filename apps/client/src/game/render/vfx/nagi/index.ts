// Zari's wind-ups, shots and impacts. Threads.ts owns the persistent paths, even in fog.
import { abilityById } from "@smash/content";
import { onField, statusOf } from "@smash/sim";
import type { ChampionFxFactory } from "../kits.ts";
import { flourish } from "../Flourish.ts";
import { Silk } from "./silk.ts";

const code = (id?: string | null) => id ? abilityById(id)?.vfx?.code : undefined;
/** Needlefall: the needles that come down with it, from how high, over the last share of its delay; how long they stand and what is drawn tight stays. */
const FALL = { needles: 14, height: 13, share: 0.62, stand: 0.75, pull: 0.42 };
/** Where the i-th needle comes down, from the middle: every other one on the rim, the rest inside, none beside its neighbour. */
const fallSpot = (i: number, radius: number) => {
  const a = i * 2.399963;
  const r = radius * (i % 2 ? 0.94 : 0.24 + 0.46 * ((i * 0.618) % 1));
  return { x: Math.sin(a) * r, z: Math.cos(a) * r };
};
type Fall = { x: number; z: number; radius: number; age: number };
type Flash = { x: number; z: number; age: number; size: number; kind: "wind" | "hit" | "light"; y: number };

export const nagiFx: ChampionFxFactory = (kit) => {
  const silk = new Silk(kit.group, kit.silhouettes);
  const flashes: Flash[] = [];
  const falls: Fall[] = [];
  // Projectile and cast hooks run before frame. Keep all three in the same pool.
  let started = false;
  function begin(time: number) {
    if (!started) silk.begin(time);
    started = true;
  }
  return {
    claims(e, c) {
      if (e.t === "companionCover") {
        const pet = c.state.units.find(u => u.id === e.unit);
        return pet?.kind === "companion" && pet.def === "shuttle";
      }
      if (e.t === "abilityFire") return code(e.abilityId) === "nagi_needle" || e.abilityId === "nagi.cut";
      if (e.t === "groundBurst" || e.t === "groundSpawn" || e.t === "blink" || e.t === "buff")
        return code(e.abilityId) === "nagi_silk";
      return e.t === "projectileEnd" && e.reason === "hit" && code(e.abilityId) === "nagi_needle";
    },

    projectile(p, x, z, dx, dz, c) {
      if (code(p.abilityId) !== "nagi_needle") return false;
      begin(c.time);
      silk.needle({ x, z }, 1.32, dx, dz, c.trail?.(p) ?? p.dist);
      return true;
    },

    cast(unit, x, z, dx, dz, a, k, c) {
      if ((a.vfx?.code !== "nagi_needle" && a.vfx?.code !== "nagi_silk") || c.hidden.has(unit)) return;
      begin(c.time);
      const shift = a.kind === "blink" ? 0 : .56;
      const size = a.kind === "blink" ? 3.6 : a.kind === "groundAoe" && (a.plantPins ?? 0) > 1 ? 2.6 : 2;
      silk.mark("wind", { x: x + dx * shift, z: z + dz * shift }, 1.34, size, k, .55 + .45 * k);
    },

    event(e, c) {
      if (e.t === "projectileSpawn" && code(e.abilityId) === "nagi_needle" && c.seen(e.owner,e.x,e.z)) {
        flashes.push({ x:e.x, z:e.z, y:1.32, age:0, size:.72, kind:"light" });
      }
      if (e.t === "companionCover" || e.t === "buff") {
        const unit = c.state.units.find(u => u.id === e.unit);
        if (unit && c.seen(unit.id,unit.x,unit.z)) {
          if (e.t === "companionCover" && unit.kind === "companion" && unit.def === "shuttle") {
            flashes.push({ x:e.x, z:e.z, y:.18, age:0, size:1.13, kind:"light" });
          } else if (e.t === "buff" && code(e.abilityId) === "nagi_silk") {
            flashes.push({ x:unit.x, z:unit.z, y:1.25, age:0, size:1.05, kind:"light" });
          }
        }
      }
      if (e.t === "groundBurst" && code(e.abilityId) === "nagi_silk") {
        const a = abilityById(e.abilityId!);
        if (a?.kind === "groundAoe" && (a.plantPins ?? 0) > 1) {
          // Needlefall already draws its own inward pull and individual pin impacts.
          falls.push({ x: e.x, z: e.z, radius: e.radius, age: 0 });
        } else {
          flourish(kit, "nagi", e.x, .12, e.z, e.radius, 0, .26);
          flashes.push({ x:e.x, z:e.z, age:0, size:e.radius * 2, kind:"wind", y:.25 });
        }
      }
      if (e.t === "blink" && code(e.abilityId) === "nagi_silk") {
        for (const [x,z] of [[e.fromX,e.fromZ],[e.toX,e.toZ]] as const) {
          if (c.seen(e.unit,x,z)) flashes.push({ x, z, age: 0, size: 3.6, kind: "wind", y:1.3 });
        }
      }
      if (e.t === "projectileEnd" && e.reason === "hit" && code(e.abilityId) === "nagi_needle") {
        flashes.push({ x: e.x, z: e.z, age: 0, size: 2, kind: "hit", y:1.42 });
      }
      if (e.t === "damage" && code(e.abilityId) === "nagi_silk" && !c.hidden.has(e.target)) {
        const a = abilityById(e.abilityId!);
        const size = a?.kind === "groundAoe" && (a.plantPins ?? 0) > 1 ? 3.12 : 2.1;
        flashes.push({ x: e.x, z: e.z, age: 0, size, kind: "hit", y:1.42 });
      }
    },

    frame(c, dt) {
      begin(c.time);
      for (const u of c.state.units) {
        if (!onField(u) || c.hidden.has(u.id)) continue;
        if (u.kind === "companion" && u.def === "shuttle" && u.mode === "cover") {
          silk.mark("spool", c.pos(u), .09, 2.53, 0);
        }
        if (u.kind === "champion" && u.sewing && statusOf(u, "haste") && statusOf(u, "shield")) {
          silk.mark("knot", c.pos(u), 1.15, 3.52, 0);
        }
      }
      // Needlefall on its way: a seal of thread turns on the floor and the needles come down on it, one after another.
      for (const g of c.state.grounds) {
        const a = abilityById(g.abilityId);
        if (a?.kind !== "groundAoe" || a.vfx?.code !== "nagi_silk" || (a.plantPins ?? 0) < 2) continue;
        const k = Math.min(1, g.t / g.delay);
        silk.mark("spool", g, .1, g.radius * (2.9 - .55 * k), 0, .25 + .75 * k);
        for (let i = 0; i < FALL.needles; i++) {
          const from = (1 - FALL.share) * (i / FALL.needles);
          const t = Math.max(0, Math.min(1, (k - from) / (1 - from)));
          if (t <= 0) continue;
          const at = fallSpot(i, g.radius);
          silk.needle({ x: g.x + at.x, z: g.z + at.z }, Silk.base + FALL.height * (1 - t * t), 1, 0, 0, Math.PI / 2, Math.min(1, t * 3));
        }
      }
      // Landed: every needle strikes its own sparks, and the threads between them are drawn in to the middle with the enemy.
      for (let i = falls.length - 1; i >= 0; i--) {
        const f = falls[i]!;
        if (f.age >= FALL.stand) { falls.splice(i, 1); continue; }
        const left = Math.min(1, (FALL.stand - f.age) * 5);
        const k = Math.min(1, f.age / FALL.pull);
        // Keep the centre open while the individual needles pull the victim inward.
        silk.burst(f, .17, f.age, 1.75 * f.radius / 3.5);
        silk.mark("spool", f, .1, f.radius * (2.35 - 1.5 * k), k, (1 - k * k) * left);
        for (let n = 0; n < FALL.needles; n++) {
          const spot = fallSpot(n, f.radius);
          const at = { x: f.x + spot.x, z: f.z + spot.z };
          silk.needle(at, Silk.base, 1, 0, 0, Math.PI / 2, left);
          silk.burst(at, .12, f.age - .015 * (n % 5), .72);
          if (n % 2 && k < 1) silk.thread(at, { x: f.x + spot.x * .12, z: f.z + spot.z * .12 }, .8 - .45 * k, k, (1 - k) * .83, 1, Silk.eye, .58);
        }
        f.age += dt;
      }
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i]!;
        if (f.age >= .45) { flashes.splice(i, 1); continue; }
        const scale = f.kind === "hit" ? f.size * .55 : f.kind === "wind" ? 1.1 : f.size;
        silk.burst(f, f.y, f.age, scale);
        const k = f.age / (f.kind === "wind" ? .22 : .32);
        if (f.kind !== "light" && k < 1) {
          const z = f.z + (f.kind === "wind" ? 0 : .46);
          silk.mark(f.kind, { x: f.x, z }, f.y, f.size, k, Math.min(1, (1-k) * 2));
        }
        f.age += dt;
      }
      silk.end();
      started = false;
    },

    clear() {
      silk.clear();
      started = false;
      flashes.length = 0;
      falls.length = 0;
    },

    warm() {
      // Precompile the sheets and the instanced particle variant.
      silk.begin(0);
      silk.needle({ x: 0, z: 0 }, 1.32, 1, 0, Silk.trail);
      silk.burst({ x: 0, z: 0 }, 1, .08);
      silk.end();
    },
  };
};
