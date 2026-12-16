// Zari's wind-ups, shots and impacts. Threads.ts owns the persistent paths, even in fog.
import { abilityById } from "@smash/content";
import { onField, statusOf } from "@smash/sim";
import type { ChampionFxFactory } from "../kits.ts";
import { Silk } from "./silk.ts";

const code = (id?: string | null) => id ? abilityById(id)?.vfx?.code : undefined;
type Flash = { x: number; z: number; age: number; size: number; kind: "wind" | "hit" | "light"; y: number };

export const nagiFx: ChampionFxFactory = (kit) => {
  const silk = new Silk(kit.group);
  const flashes: Flash[] = [];
  // Projectile and cast hooks run before frame. Keep all three in the same pool.
  let started = false;
  function begin(time: number) {
    if (!started) silk.begin(time);
    started = true;
  }
  return {
    claims(e) {
      return e.t === "projectileEnd" && e.reason === "hit" && code(e.abilityId) === "nagi_needle";
    },

    projectile(p, x, z, dx, dz, c) {
      if (code(p.abilityId) !== "nagi_needle") return false;
      begin(c.time);
      silk.needle({ x, z }, 1.32, dx, dz, p.dist);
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
      if (e.t === "groundBurst" && e.owner !== undefined && code(e.abilityId) === "nagi_silk" && c.seen(e.owner,e.x,e.z)) {
        flashes.push({ x:e.x, z:e.z, age:0, size:e.radius * 2, kind:"wind", y:.25 });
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
