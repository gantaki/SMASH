// Solara's sunlight. She swings a hammer that forms out of light (solara/hammer.ts); the arc it struck is
// lit from the side it came from. Blue glass marks protection and healing,
// gold marks damage or a cost. The disc pays at its own position.
import { solara } from "@smash/content";
import { abilityOf, companionOf, isImmaterial, onField, powerReady, statusOf, unitById } from "@smash/sim";
import { rgb } from "../gfx.ts";
import type { ChampionFxFactory } from "./kits.ts";
import { Hammer } from "./solara/hammer.ts";
import { Sunlight } from "./solara/sunlight.ts";

const primary = solara.abilities.primary!;
const gift = solara.abilities.secondary!;
const dawn = solara.abilities.ultimate!;
const flare = solara.abilities.e!;
const comet = gift.ex!;
const sunfall = solara.abilities.mobility!.ex!;
const swings = new Set([primary.id, comet.id, solara.abilities.mobility!.id, sunfall.id]);
const sanctuary = solara.companion!.command;
const gold = rgb("#ffac23"),
  azure = rgb("#31ccff"),
  cream = rgb("#fffad6");
const floor = -Math.PI / 2;
/** Seconds before the hammer flies back that its way to her is lit. */
const WARN = 0.6;
const ease = (t: number) => 1 - (1 - t) ** 2;
const claimed = new Set(["abilityFire", "meleeHit", "buff", "groundBurst", "nova", "passThrough", "projectileEnd", "projectilePierce", "leapLand"]);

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
  /** The arc her swing struck, at the reach it has: from the side the hammer came from (`way`: 1 goes to her left). */
  function slice(x: number, z: number, face: number, k: number, way: 1 | -1) {
    if (primary.kind !== "cone") return;
    const half = (primary.halfAngleDeg * Math.PI) / 180;
    const range = primary.range;
    const fade = 1 - ease(Math.max(0, (k - 0.3) / 0.7));
    const size = range * (0.88 + 0.12 * ease(Math.min(k * 3, 1)));
    draw("sweep", x, 0.5, z, size / 0.835, fade * 0.8, 0, k, face, floor, half).scale.x *= way;
  }
  /** The charged hammer comes down: the floor lit over the whole arc it strikes, a shaft where the head fell. */
  function smite(x: number, z: number, face: number) {
    if (primary.kind !== "cone") return;
    const half = (primary.halfAngleDeg * Math.PI) / 180;
    const r = primary.range;
    const hx = x + Math.sin(face) * r * 0.72;
    const hz = z + Math.cos(face) * r * 0.72;
    impact(hx, hz, 2.5, 0, 0.45);
    play(0.42, (k) => {
      const fade = 1 - k * k;
      for (const way of [1, -1]) draw("sweep", x, 0.12, z, (r * (0.7 + 0.3 * ease(Math.min(1, k * 4)))) / 0.835, fade, 0, 0.25 + 0.6 * k, face, floor, half).scale.x *= way;
      shaft(hx, hz, 3.4 * (1 - 0.4 * k), 0.95, 0, 0.95 * (1 - k));
      draw("wave", hx, 0.1, hz, (0.5 + 1.1 * ease(k)) / 0.845, fade, 0, k);
    });
  }
  /** Sunfall comes down: the floor lit out to the reach of the blow, and a shaft where the head struck. */
  function fall(x: number, z: number, r: number) {
    impact(x, z, 3, 0, 0.45);
    ring(x, z, r, 0, 0.5);
    play(0.55, (k) => {
      const fade = 1 - k * k;
      draw("seal", x, 0.08, z, (r * (0.55 + 0.45 * ease(Math.min(1, k * 3)))) / 0.84, 0.95 * fade);
      draw("dawnFront", x, 0.12, z, (r * ease(Math.min(1, k * 2.5))) / 0.845, fade, 0, k);
      shaft(x, z, 5 * (1 - 0.4 * k), 1.35, 0, 1 - k);
    });
  }
  const hammers = new Map<number, Hammer>();
  /** The hammers out of their hands, drawn this frame: by whom they were thrown. */
  const out = new Set<number>();
  /** Her hammer, turned by an enemy or spat out of a well: another's shot, drawn with one of its own. */
  let stray: Hammer | null = null;
  let strayFlew = false;
  let step = 0;
  /** Seconds the hammer stays in her hand after a swing or a dash: through a run of swings it does not go. */
  const HELD = 1;
  /** What is left of it, by unit. */
  const lingers = new Map<number, number>();
  return {
    head: (p) => p.abilityId === comet.id,
    projectile(p, x, z, dx, dz, c) {
      if (p.abilityId !== comet.id) return false;
      const mine = !!p.disc?.weapon;
      const h = mine ? hammers.get(p.owner) : stray;
      if (!h) return true;
      const lying = p.disc?.phase === "pause";
      h.fly(x, z, dx, dz, lying, step);
      if (mine) out.add(p.owner);
      else strayFlew = true;
      if (!lying) {
        spark(x, 1.1, z, 0.95, 0, 0.75);
        return true;
      }
      // The ring round it closes as its time runs out; then the way it will come lights up between it and her.
      const { pause } = p.disc!.spec;
      const k = 1 - Math.max(0, p.disc!.time) / pause;
      draw("seal", x, 0.07, z, 1.75 - 0.95 * k, 0.55 + 0.4 * k);
      const warn = Math.max(0, 1 - p.disc!.time / WARN);
      const to = unitById(c.state, p.owner);
      if (warn > 0 && to && !c.hidden.has(to.id)) {
        const q = c.pos(to);
        const lx = q.x - x, lz = q.z - z, len = Math.hypot(lx, lz);
        if (len > 0.5) draw("flow", (x + q.x) / 2, 0.1, (z + q.z) / 2, 1, 0.75 * warn, 0, 0, Math.atan2(lx, lz), floor, len).scale.set(p.radius, len * 0.5, 1);
        spark(x, 0.5, z, 0.7 + 0.6 * warn, 0, warn);
      }
      return true;
    },
    warm() {
      light.warm();
      new Hammer(kit).warm();
    },
    claims(e, c) {
      if (e.t === "companionStand" || e.t === "companionLeave") {
        const pet = unitById(c.state, e.unit);
        return pet?.kind === "companion" && pet.def === "sunDisc";
      }
      if (e.t === "groundSpawn") return e.abilityId === flare.id;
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
          if (e.abilityId === primary.id) {
            lingers.set(e.unit, HELD);
            if (e.empowered) smite(e.x, e.z, face);
            else {
              const way = hammers.get(e.unit)?.way ?? 1;
              play(0.3, (k) => slice(e.x, e.z, face, 0.3 + 0.7 * k, way));
            }
          }
          if (e.abilityId === gift.id || e.abilityId === comet.id) impact(e.x + 0.8 * Math.sin(face), e.z + 0.8 * Math.cos(face), 0.72, e.abilityId === gift.id ? 1 : 0);
          if (e.slot === "mobility") {
            const ex = e.abilityId === sunfall.id;
            lingers.set(e.unit, HELD);
            ring(e.x, e.z, ex ? 1.9 : 1.4, 0, 0.33);
            play(0.4, (k) => shaft(e.x, e.z, 3 * (1 - k), 0.9, 0, 0.8 * (1 - k)));
          }
          break;
        }
        case "projectilePierce":
          impact(e.x, e.z, 1.9);
          break;
        case "projectileEnd":
          if (e.reason === "hit" || e.reason === "blocked") impact(e.x, e.z, 1.7);
          break;
        case "discPhase":
          if (e.phase === "lie") {
            impact(e.x, e.z, 1.8, 0, 0.35);
            ring(e.x, e.z, 1.7, 0, 0.35);
          } else if (e.phase === "return") ring(e.x, e.z, 1.5, 0, 0.3);
          else if (e.owner !== undefined && c.seen(e.owner, e.x, e.z)) {
            lingers.set(e.owner, HELD);
            impact(e.x, e.z, 1.1);
          }
          break;
        case "leapLand":
          fall(e.x, e.z, e.radius);
          break;
        case "meleeHit": {
          const target = unitById(c.state, e.target);
          if (target && !c.hidden.has(e.target)) impact(target.x, target.z, 1.86);
          break;
        }
        case "buff": {
          const who = unitById(c.state, e.target ?? e.unit);
          if (who && !c.hidden.has(who.id)) bless(who.x, who.z, 1.42);
          break;
        }
        case "passThrough": {
          if (!c.seen(e.unit, e.x, e.z)) break;
          if (e.who === "foe") impact(e.x, e.z, 1.9);
          else {
            // A friend is blessed by the heal it got; her disc flares. Given back, the dash gathers to her in blue.
            if (e.who === "ally") bless(e.x, e.z, 1.35);
            else {
              impact(e.x, e.z, 1.7, 1);
              play(0.4, (k) => shaft(e.x, e.z, 4.4, 1.2, 1, 0.9 * (1 - k)));
            }
            if (e.again) {
              const id = e.unit;
              play(0.45, (k) => {
                const u = unitById(c.state, id);
                if (u && !c.hidden.has(id)) draw("seal", c.pos(u).x, 0.08, c.pos(u).z, 1.9 - 1.1 * ease(k), 0.9 * (1 - k * k), 1);
              });
            }
          }
          break;
        }
        case "groundBurst":
          if (e.abilityId === gift.id && gift.kind === "groundAoe") {
            const full = e.radius > gift.radius;
            play(0.55, (k) => {
              draw("bloom", e.x, 0.1, e.z, e.radius / 0.92, 1 - k * k, 1, k);
              if (full) draw("seal", e.x, 0.08, e.z, e.radius / 0.84, 0.78 * (1 - k));
              spark(e.x, 0.35 + ease(k), e.z, 0.85 + k, 1, 1 - k);
            });
            break;
          }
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
            // Hold the last crest at full reach while it fades, never beyond the hit radius.
            const fade = 0.16;
            play(dur + fade, (k) => {
              const elapsed = k * (dur + fade);
              const travel = Math.min(1, elapsed / dur);
              const r = e.radius * travel;
              const alpha = 1 - Math.max(0, (elapsed - dur) / fade) ** 2;
              draw("dawnFront", e.x, 0.127, e.z, r / 0.845, alpha, 0, travel);
              draw("wave", e.x, 0.095, e.z, r * 0.95, 0.84 * alpha, 1, travel);
              for (let i = 0; i < 8; i++) {
                const a = (i * Math.PI) / 4;
                spark(e.x + Math.sin(a) * r, 0.31, e.z + Math.cos(a) * r, 0.34 + 0.48 * travel, 0, alpha * travel);
              }
            });
          }
          break;
      }
    },
    cast(id, x, z, dx, dz, a, k, c) {
      if (!a.id.startsWith("solara.")) return;
      if (a.id === primary.id) {
        // The hammer in her fist says it (frame): only the charged one gathers light on its head as well.
        const h = hammers.get(id);
        const u = unitById(c.state, id);
        if (h && u && powerReady(u)) spark(h.tip.x, h.tip.y, h.tip.z, 0.5 + 0.7 * k, 0, 0.5 + 0.5 * k);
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
    frame(c, dt) {
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i]!;
        f.paint(f.t / f.duration);
        f.t += dt;
        if (f.t >= f.duration) flashes.splice(i, 1);
      }
      const held = new Set<number>();
      for (const u of c.state.units) {
        if (u.kind === "champion" && u.champion === "solara") {
          if (!hammers.has(u.id)) hammers.set(u.id, new Hammer(kit));
          hammers.get(u.id)!.ready();
          (stray ??= new Hammer(kit)).ready();
        }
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
        const charged = powerReady(u) && !u.dead && !u.unarmed;
        const hammer = hammers.get(u.id)!;
        const linger = Math.max(0, (lingers.get(u.id) ?? 0) - dt);
        lingers.set(u.id, linger);
        held.add(u.id);
        if (u.unarmed) {
          // Out where she threw it (projectile above), or not on screen yet.
          if (!out.has(u.id)) hammer.hide();
          continue;
        }
        // (Her other buttons are done with open hands.)
        const swing = u.cast ? swings.has(abilityOf(u, u.cast.slot)?.id ?? "") : !!u.leap && u.leap.slot === "mobility";
        const busy = !!u.cast && !swing;
        hammer.update(!busy && !u.dead && (charged || swing || linger > 0), charged || !!u.leap, isImmaterial(u), { x, z }, (at, up, dir) => c.fist(u.id, at, up, dir), dt);
        if (u.leap?.slot === "mobility") {
          // Up on the same wings as the dash's, spread wide.
          const k = u.leap.t / u.leap.duration;
          const open = Math.sin(Math.min(1, k * 1.15 + 0.1) * Math.PI);
          draw("wings", x - 0.4 * Math.sin(u.face), 1.4 + h, z - 0.4 * Math.cos(u.face), 1, open, 0, k, u.face, floor).scale.set(2 + 0.9 * open, 1.9, 1);
        }
        if (u.scurry) {
          // The wings of the dash, laid back along the way she goes; full while she cannot be touched.
          const k = 1 - Math.max(0, u.scurry.time) / u.scurry.total;
          const open = Math.sin(Math.min(1, k + 0.15) * Math.PI);
          const way = Math.atan2(u.scurry.vx, u.scurry.vz);
          draw("wings", x - 0.5 * Math.sin(way), 1.15, z - 0.5 * Math.cos(way), 1, open * (isImmaterial(u) ? 1 : 0.6), 0, k, way, floor).scale.set(1.5 + 1.2 * open, 1.6, 1);
        }
      }
      for (const g of c.state.grounds)
        if (g.abilityId === flare.id && flare.kind === "groundAoe") {
          const k = Math.min(1, g.t / g.delay);
          draw("seal", g.x, 0.1, g.z, flare.radius / 0.84, 0.94);
          spark(g.x, 0.91 + 1.13 * k, g.z, 0.44 + k, 0);
        }
      for (const [id, h] of hammers) if (!held.has(id)) h.hide();
      if (!strayFlew) stray?.hide();
      out.clear();
      strayFlew = false;
      step = dt;
      light.finish();
    },
    clear() {
      flashes.length = 0;
      lingers.clear();
      for (const h of hammers.values()) h.hide();
      stray?.hide();
      light.finish(true);
    },
  };
};
