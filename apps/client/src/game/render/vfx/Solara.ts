// Solara's sunlight. A sweep is attached to the wind-up and released in the
// direction of the actual strike. Blue glass marks protection and healing,
// gold marks damage or a cost. The disc pays at its own position.
import { solara } from "@smash/content";
import { companionOf, onField, statusOf, unitById } from "@smash/sim";
import { rgb } from "../gfx.ts";
import type { ChampionFxFactory } from "./kits.ts";
import { Sunlight } from "./solara/sunlight.ts";

const primary = solara.abilities.primary!;
const gift = solara.abilities.secondary!;
const dawn = solara.abilities.ultimate!;
const flare = solara.abilities.e!;
const sanctuary = solara.companion!.command;
const gold = rgb("#ffac23"),
  azure = rgb("#31ccff"),
  cream = rgb("#fffad6");
const floor = -Math.PI / 2;
const ease = (t: number) => 1 - (1 - t) ** 2;
const claimed = new Set(["abilityFire", "meleeHit", "buff", "projectileEnd", "throughAlly", "leapLand", "groundBurst", "nova"]);

export const solaraFx: ChampionFxFactory = (kit) => {
  const light = new Sunlight(kit);
  const draw = light.draw.bind(light);
  const flashes: { t: number; duration: number; paint: (k: number) => void }[] = [];
  function play(duration: number, paint: (k: number) => void) {
    flashes.push({ t: 0, duration, paint });
  }
  function spark(x: number, y: number, z: number, r: number, cool: number, alpha = 1) {
    draw("sun", x, y, z, r, alpha, cool, 0, 0, -0.91);
  }
  function shaft(x: number, z: number, height: number, r: number, cool: number, alpha: number) {
    // A vertical shaft seen from either end of the arena.
    const m = draw("column", x, height * 0.5, z, 1, alpha, cool, 0, 0, 0);
    m.scale.set(r, height * 0.5, 1);
    const back = draw("column", x, height * 0.5, z, 1, alpha, cool, 0, Math.PI, 0);
    back.scale.copy(m.scale);
  }
  function impact(x: number, z: number, r: number, cool = 0, y = 1.17) {
    play(0.46, (k) => {
      const fade = 1 - k;
      if (k < 0.64) spark(x, y, z, r * (0.55 + ease(k) * 0.8), cool, 1.25 * (1 - k / 0.64));
      draw("sparks", x, y, z, r * 1.3, fade, cool, k, 0, -1.02);
    });
    kit.particles.emit(x, y, z, {
      n: 10,
      spd: 2.9,
      vy: 2.3,
      grav: 6,
      life: 0.43,
      size: 0.1,
      col: cool ? azure : gold,
      col2: cream,
    });
  }
  function ring(x: number, z: number, r: number, cool: number, life = 0.45) {
    play(life, (k) => draw("wave", x, 0.108, z, (r * (0.18 + 0.82 * ease(k))) / 0.845, 1 - k ** 2, cool, k));
  }
  function bless(x: number, z: number, r = 1.25) {
    impact(x, z, r, 1);
    play(0.62, (k) => {
      draw("seal", x, 0.09, z, r * (1.32 - 0.57 * ease(k)), 1 - k * k, 1);
      shaft(x, z, 2.55 + 1.6 * k, 0.9, 1, 0.88 * (1 - k));
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 2 * k;
        spark(x + 0.73 * Math.sin(a), 0.48 + 2.05 * ease(k), z + 0.73 * Math.cos(a), 0.36, 1, 1 - k);
      }
    });
  }
  function slice(x: number, z: number, face: number, k: number) {
    if (primary.kind !== "cone") return;
    const half = (primary.halfAngleDeg * Math.PI) / 180;
    const range = primary.range;
    const fade = 1 - ease(Math.max(0, (k - 0.37) / 0.63));
    const size = range * (0.88 + 0.12 * ease(Math.min(k * 3, 1)));
    draw("sweep", x, 1.17, z, size / 0.835, fade, 0, k, face, floor, half);
    const t = Math.min(1, k / 0.44);
    const angle = face + half * (2 * t * t * (3 - 2 * t) - 1);
    if (k < 0.5) spark(x + Math.sin(angle) * size, 0.99, z + Math.cos(angle) * size, 0.78, 0, 1 - k * 2);
  }
  return {
    warm() {
      light.warm();
    },
    claims(e, c) {
      if (e.t === "companionStand") {
        const pet = unitById(c.state, e.unit);
        return pet?.kind === "companion" && pet.def === "sunDisc";
      }
      return "abilityId" in e && !!e.abilityId?.startsWith("solara.") && claimed.has(e.t);
    },
    event(e, c) {
      if (e.t === "sacrifice") {
        if (!c.seen(e.unit, e.x, e.z)) return;
        const r = 0.76 + Math.min(1, e.amount / 30) * 0.66;
        play(0.36, (k) => draw("wave", e.x, 0.9, e.z, r * (1 - 0.89 * k), 1 - k, 0, k));
        return;
      }
      if (e.t === "companionDeath" || e.t === "companionLeave" || e.t === "companionStand") {
        const pet = unitById(c.state, e.unit);
        if (pet?.kind !== "companion" || pet.def !== "sunDisc" || !c.seen(pet.id, pet.x, pet.z)) return;
        const { x, z } = pet;
        impact(x, z, 1.7);
        if (e.t === "companionStand") {
          ring(x, z, e.radius, 0, 0.49);
          play(0.5, (k) => shaft(x, z, 4.4, 1.3, 0, 1 - k));
        }
        return;
      }
      if (e.t === "heal" && e.unit !== e.source) {
        const owner = unitById(c.state, e.source);
        if (owner?.kind === "champion" && owner.champion === "solara" && owner.dawn && !c.hidden.has(e.unit)) bless(e.x, e.z);
        return;
      }
      if (!("abilityId" in e) || !e.abilityId?.startsWith("solara.")) return;
      switch (e.t) {
        case "abilityFire": {
          if (c.hidden.has(e.unit)) break;
          const face = Math.atan2(e.aimX - e.x, e.aimZ - e.z);
          if (e.abilityId === primary.id) play(0.33, (k) => slice(e.x, e.z, face, 0.205 + 0.795 * k));
          if (e.abilityId === gift.id) impact(e.x + 0.8 * Math.sin(face), e.z + 0.8 * Math.cos(face), 0.72, 1);
          if (e.slot === "mobility") ring(e.x, e.z, 1.4, 0, 0.33);
          break;
        }
        case "meleeHit": {
          const target = unitById(c.state, e.target);
          if (target && !c.hidden.has(e.target)) impact(target.x, target.z, 1.86);
          break;
        }
        case "projectileEnd":
          if (e.reason !== "hit") impact(e.x, e.z, e.reason === "expired" ? 0.6 : 1.1, 1);
          break;
        case "throughAlly":
          if (!c.hidden.has(e.unit)) bless(e.x, e.z);
          break;
        case "buff": {
          const who = unitById(c.state, e.target ?? e.unit);
          if (who && !c.hidden.has(who.id)) bless(who.x, who.z, 1.42);
          break;
        }
        case "leapLand": {
          const ex = e.abilityId.endsWith(".ex");
          ring(e.x, e.z, e.radius, 0);
          impact(e.x, e.z, 2.22, 0, 0.5);
          play(0.61, (k) => {
            draw("seal", e.x, 0.064, e.z, e.radius * (0.69 + 0.49 * ease(k)), 0.78 * (1 - k * k), ex ? 1 : 0);
            if (ex) shaft(e.x, e.z, 4, 2, 1, 0.84 * (1 - k));
          });
          if (ex) ring(e.x, e.z, e.radius, 1, 0.64);
          break;
        }
        case "groundBurst":
          impact(e.x, e.z, 2.65);
          ring(e.x, e.z, e.radius, 0);
          play(0.48, (k) => {
            shaft(e.x, e.z, 5.3, 1.3, 0, 1 - k);
            draw("sun", e.x, 1.5, e.z, 1, 1 - k, 0, 0, 0, -1).scale.set(3.75, 1.34, 1);
          });
          break;
        case "nova":
          if (dawn.kind === "nova" && dawn.wave) {
            const dur = dawn.wave.duration;
            impact(e.x, e.z, 3.6);
            play(0.95, (k) => {
              draw("seal", e.x, 0.073, e.z, e.radius * (0.2 + 0.88 * ease(k)), 0.74 * (1 - k * k));
              shaft(e.x, e.z, 6.5, 2.36, 0, 0.9 * (1 - k));
              draw("wings", e.x, 2.1 + k, e.z, 1, 1 - k, 0, k, 0, -1.04).scale.set(4.18 + 1.64 * ease(k), 2.5, 1);
            });
            play(dur + 0.18, (k) => {
              const r = e.radius * Math.min(1, (k * (dur + 0.18)) / dur);
              draw("wave", e.x, 0.127, e.z, r / 0.845, 1 - k ** 6, 0, k);
              draw("wave", e.x, 0.095, e.z, r * 0.97, 0.68 * (1 - k ** 4), 1, k);
              for (let i = 0; i < 8; i++) {
                const a = (i * Math.PI) / 4;
                spark(e.x + Math.sin(a) * r, 0.31, e.z + Math.cos(a) * r, 0.28 + 0.38 * k, 0, Math.sin(Math.PI * k));
              }
            });
          }
          break;
      }
    },
    cast(_id, x, z, dx, dz, a, k) {
      if (!a.id.startsWith("solara.")) return;
      if (a.id === primary.id) {
        const face = Math.atan2(dx, dz);
        if (k > 0.62) slice(x, z, face, (0.205 * (k - 0.62)) / 0.38);
        spark(x + 0.52 * (dx - dz), 1.36, z + 0.52 * (dz + dx), 0.17 + 0.39 * k, 0);
      } else if (a.id === dawn.id) {
        draw("seal", x, 0.09, z, 3.6 - 1.9 * k, 0.36 + 0.58 * k);
        shaft(x, z, 2.6 + 2 * k, 1.1, 0, 0.85 * k);
        spark(x, 1.35 + 1.34 * k, z, 0.41 + 1.3 * k, 0);
      } else {
        const heal = a.id === gift.id;
        spark(x + 0.66 * dx, 1.37, z + 0.66 * dz, 0.33 + k * 0.84, heal ? 1 : 0);
        if (heal) draw("seal", x, 0.06, z, 1.7 - 0.52 * k, 0.36 + 0.6 * k, 1);
      }
    },
    projectile(p, x, z, dx, dz) {
      if (p.abilityId !== gift.id || gift.kind !== "projectile") return false;
      const charged = p.allyHeal === gift.gift?.fullHeal;
      const len = Math.min(p.dist, Math.hypot(x - p.ox, z - p.oz), charged ? 4.1 : 2.8);
      if (len > 0.01)
        draw("trail", x - dx * len * 0.5, 1.18, z - dz * len * 0.5, 1, 1, 1, 0, Math.atan2(-dx, -dz), floor, len).scale.set(
          charged ? 0.66 : 0.41,
          len * 0.5,
          1,
        );
      spark(x, 1.18, z, charged ? 1.14 : 0.77, 1);
      if (charged) draw("seal", x, 1.18, z, 0.53, 0.94, 0, 0, 0, -1);
      return true;
    },
    frame(c, dt) {
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i]!;
        f.paint(f.t / f.duration);
        f.t += dt;
        if (f.t >= f.duration) flashes.splice(i, 1);
      }
      for (const u of c.state.units) {
        if (!onField(u) || c.hidden.has(u.id)) continue;
        const { x, z } = c.pos(u);
        if (u.kind === "companion") {
          if (u.def === "sunDisc" && sanctuary.kind === "sanctuary") {
            if (u.mode === "stand") {
              draw("seal", x, 0.072, z, sanctuary.radius / 0.84, 0.84);
              draw("sun", x, 1, z, 1.65, 0.54);
              shaft(x, z, 2.6, 0.78, 0, 0.45);
            } else spark(x, 1.46, z, 1.14, 0);
          }
          continue;
        }
        if (u.cover) {
          const guard = unitById(c.state, u.cover.owner);
          if (guard && onField(guard) && !c.hidden.has(guard.id)) {
            const q = c.pos(guard),
              dx = q.x - x,
              dz = q.z - z,
              len = Math.hypot(dx, dz);
            draw("flow", (x + q.x) / 2, 1.15, (z + q.z) / 2, 1, 0.98, 0, 0, Math.atan2(-dx, -dz), floor, len).scale.set(
              0.48,
              len * 0.5,
              1,
            );
            draw("shield", x, 1.17, z, 1.22, 0.8, 1);
            draw("seal", x, 0.045, z, 1.34, 0.69, 1);
          }
        }
        const shield = statusOf(u, "shield");
        if (shield) {
          const from = unitById(c.state, shield.source);
          if (from?.kind === "champion" && from.champion === "solara")
            draw("shield", x, 1.14, z, 1.32, Math.min(1, shield.time * 4), 1);
        }
        if (u.champion !== "solara") continue;
        const h = u.leap ? 2 * Math.sin((Math.PI * u.leap.t) / u.leap.duration) : 0;
        const pet = companionOf(c.state, u);
        if (pet?.dead && pet.respawn <= 0)
          draw("seal", x - 0.32 * Math.sin(u.face), 2.12 + h, z - 0.32 * Math.cos(u.face), 0.58, 0.84, 0, 0, u.face, -1.15);
        if (u.leap && !u.leap.pad) {
          const k = u.leap.t / u.leap.duration;
          const open = Math.sin(k * Math.PI);
          draw("wings", x, h + 1.1, z, 1, open, 0, k, u.face, floor).scale.set(1.3 + 1.34 * open, 1.32, 1);
        }
      }
      for (const g of c.state.grounds)
        if (g.abilityId === flare.id && flare.kind === "groundAoe") {
          const k = Math.min(1, g.t / g.delay);
          draw("seal", g.x, 0.1, g.z, flare.radius / 0.84, 0.94);
          spark(g.x, 0.91 + 1.13 * k, g.z, 0.44 + k, 0);
        }
      light.finish();
    },
    clear() {
      flashes.length = 0;
      light.finish(true);
    },
  };
};
