// Efua's code effects: puppeteer Spirit tether, carved mask rings for Mask Circle,
// turquoise-gold cloth bursts, Dread shield ward, and swap shimmer.

import { abilityById } from "@smash/content";
import { onField, spiritHost, statusOf, statusStrength, unitById, type ChampionUnit, type CompanionUnit, type Projectile, type SimEvent } from "@smash/sim";
import * as THREE from "three";
import { rgb, share, type RGB } from "../../gfx.ts";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { tex } from "../kit.ts";
import { flareAt } from "../light.ts";
import { HeldLayers, layer, pose, type Layer, type Palette } from "../layer.ts";

const TURQUOISE_PAL: Palette = ["#e8ffff", "#19d3da", "#0a4c54"];
const GOLD_PAL: Palette = ["#fff6cf", "#f2c230", "#6b4708"];
const DREAD_PAL: Palette = ["#f6efe0", "#7feef2", "#14262e"];

const C_TURQ: RGB = rgb("#19d3da");
const C_BRIGHT: RGB = rgb("#8ff2f5");
const C_GOLD: RGB = rgb("#f2c230");
const C_IVORY: RGB = rgb("#f6efe0");
const C_EBONY: RGB = rgb("#1e1628");

/** Unit-length horizontal ribbon along +Z (0..1) for the Spirit puppeteer tether & swap trace. */
const TETHER_GEO = share(new THREE.PlaneGeometry(0.6, 1, 4, 16).rotateX(-Math.PI / 2).translate(0, 0, 0.5));

const TETHER_FRAG = /* glsl */ `
void main() {
  float yank = step(0.5, uAge);
  float along = clamp(vP.z, 0.0, 1.0);
  float endFade = smoothstep(0.0, 0.08, along) * smoothstep(1.0, 0.88, along);
  float freq = mix(10.0, 18.0, yank);
  float speed = mix(5.5, 16.0, yank);
  float amp = mix(0.055, 0.03, yank) * sin(along * 3.14159);
  float wave = sin(along * freq - uTime * speed) * amp;
  float dist = abs(vP.x - wave);
  float w = mix(0.075, 0.125, yank);
  float body = 1.0 - smoothstep(w * 0.4, w * 1.4, dist);
  float core = 1.0 - smoothstep(0.0, w * 0.45, dist);
  vec3 col = mix(uShade, uBody, body);
  col = mix(col, uHot, core * mix(0.7, 1.0, yank));
  float op = body * endFade * mix(0.58, 0.92, yank);
  if (op < 0.01) discard;
  paint(col, op, core * mix(0.45, 1.2, yank) * endFade);
}`;

const RING_FRAG = /* glsl */ `
void main() {
  float r = length(vP.xz);
  float ang = atan(vP.z, vP.x);
  if (uAge < 0.5) {
    // Enemy hex ring: crisp turquoise rim + 4 orbiting mask pips.
    float rim = stroke(r - 0.88, 0.045);
    float inner = stroke(r - 0.72, 0.02);
    float pips = pow(max(0.0, cos((ang - uTime * 1.8) * 4.0)), 14.0) * stroke(r - 0.88, 0.09);
    float op = clamp(rim * 0.75 + inner * 0.35 + pips, 0.0, 1.0);
    if (op < 0.01) discard;
    vec3 col = mix(uShade, uBody, rim);
    col = mix(col, uHot, pips);
    paint(col, op, pips * 0.8 + rim * 0.3);
  } else if (uAge < 1.5) {
    // Ally steady ring: warm sunflower aura.
    float pulse = 0.85 + 0.04 * sin(uTime * 4.0);
    float rim = stroke(r - pulse, 0.055);
    float pips = pow(max(0.0, cos((ang + uTime * 1.4) * 3.0)), 10.0) * stroke(r - pulse, 0.09);
    float op = clamp(rim * 0.75 + pips * 0.85, 0.0, 1.0);
    if (op < 0.01) discard;
    paint(mix(uBody, uHot, pips), op, (rim * 0.35 + pips * 0.9));
  } else if (uAge < 2.5) {
    // Dread ward shield around Efua: 3 rotating spirit arcs.
    float arc = smoothstep(0.0, 0.35, sin((ang - uTime * 2.6) * 3.0));
    float band = stroke(r - 0.9, 0.055) * (0.4 + 0.6 * arc);
    float inner = stroke(r - 0.76, 0.022);
    float op = clamp(band * 0.85 + inner * 0.45, 0.0, 1.0);
    if (op < 0.01) discard;
    paint(mix(uBody, uHot, arc * band), op, band * 0.55);
  } else {
    // Hanging Spirit 5 m sight perimeter (subtle whisper ring).
    float rim = stroke(r - 0.985, 0.012);
    float dash = smoothstep(-0.15, 0.2, sin(ang * 12.0 + uTime * 0.9));
    float op = rim * dash * 0.32;
    if (op < 0.005) discard;
    paint(uBody, op, op * 0.6);
  }
}`;

const MASK_CIRCLE_FRAG = /* glsl */ `
void main() {
  float r = length(vP.xz);
  float ang = atan(vP.z, vP.x);
  // 6 carved ebony mask silhouettes around the rim + inward-closing glyph ring.
  float k = clamp(uAge, 0.0, 1.0);
  float spin = uTime * (1.0 + k * 1.4);
  float a = mod(ang - spin + 3.14159265, 6.2831853 / 6.0) - 3.14159265 / 6.0;
  float mr = mix(0.84, 0.66, k * 0.35);
  vec2 mp = vec2(r - mr, a * mr);
  float oval = length(vec2(mp.x / 0.11, mp.y / 0.16));
  float maskBody = 1.0 - smoothstep(0.88, 1.02, oval);
  float slitL = (1.0 - smoothstep(0.025, 0.04, abs(mp.y - 0.05))) * (1.0 - smoothstep(0.015, 0.03, abs(mp.x + 0.015)));
  float slitR = (1.0 - smoothstep(0.025, 0.04, abs(mp.y + 0.05))) * (1.0 - smoothstep(0.015, 0.03, abs(mp.x + 0.015)));
  float slits = max(slitL, slitR) * maskBody;
  float inner = stroke(r - mix(0.75, 0.16, k), 0.032) * (0.55 + 0.45 * k);
  float rim = stroke(r - 0.98, 0.024);
  float op = clamp(maskBody * 0.78 + slits + inner + rim * 0.7, 0.0, 1.0);
  if (op < 0.01) discard;
  vec3 col = mix(uShade * 0.35, uBody, rim * 0.8 + inner);
  col = mix(col, uHot, slits);
  paint(col, op, slits * 1.2 + inner * 0.55);
}`;

const PULSE_FRAG = /* glsl */ `
void main() {
  float r = length(vP.xz);
  float ang = atan(vP.z, vP.x);
  float k = clamp(uAge, 0.0, 1.0);
  float front = mix(0.2, 0.98, 1.0 - (1.0 - k) * (1.0 - k));
  float band = stroke(r - front, mix(0.09, 0.035, k));
  float eyes = 0.65 + 0.35 * sin(ang * 4.0 + uTime * 3.0);
  float op = band * (1.0 - k * k) * eyes;
  if (op < 0.01) discard;
  paint(mix(uBody, uHot, band * (1.0 - k)), op, op * 1.15);
}`;

const claimed = new Set(["abilityFire", "blink", "nova", "buff", "groundBurst", "companionAttack"]);

export const efuaFx: ChampionFxFactory = (kit) => {
  const tethers = new HeldLayers(kit, () => {
    const m = layer(TETHER_FRAG, TURQUOISE_PAL, TETHER_GEO);
    m.renderOrder = 3;
    return m;
  });
  const rings = new HeldLayers(kit, () => {
    const m = layer(RING_FRAG, TURQUOISE_PAL);
    m.renderOrder = 2;
    return m;
  });
  const circles = new HeldLayers(kit, () => {
    const m = layer(MASK_CIRCLE_FRAG, TURQUOISE_PAL);
    m.renderOrder = 3;
    return m;
  });

  function pulseWave(x: number, z: number, radius: number, dur: number, pal: Palette, y = 0.07): void {
    const m = layer(PULSE_FRAG, pal);
    m.renderOrder = 4;
    kit.fade(m, [m.material], dur, (k) => pose(m, x, y, z, radius, k, kit.time, 1 - k * 0.25));
  }

  function swapRibbon(fromX: number, fromZ: number, toX: number, toZ: number): void {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.1) return;
    const m = layer(TETHER_FRAG, GOLD_PAL, TETHER_GEO);
    m.renderOrder = 4;
    m.position.set(fromX, 1.25, fromZ);
    m.rotation.y = Math.atan2(dx, dz);
    m.scale.set(1.4, 1, dist);
    kit.fade(m, [m.material], 0.36, (k) => {
      m.material.uniforms.uAge!.value = 1;
      m.material.uniforms.uTime!.value = kit.time;
      m.material.uniforms.uFade!.value = 1 - k * k;
    });
  }

  const isEfuaCode = (id?: string | null): boolean => {
    const code = id ? abilityById(id)?.vfx?.code : undefined;
    return typeof code === "string" && code.startsWith("efua_");
  };

  const spiritOwner = (c: FxCtx, petId: number): ChampionUnit | undefined => {
    const pet = unitById(c.state, petId);
    if (pet?.kind !== "companion" || pet.def !== "spirit") return undefined;
    const owner = unitById(c.state, pet.owner);
    return owner?.kind === "champion" && owner.champion === "efua" ? owner : undefined;
  };

  return {
    claims(e: SimEvent, c: FxCtx): boolean {
      if (e.t === "companionAttack") return !!spiritOwner(c, e.unit);
      if (!("abilityId" in e) || !isEfuaCode(e.abilityId)) return false;
      return claimed.has(e.t);
    },

    projectile(p: Projectile, x: number, z: number, _dx: number, _dz: number, c: FxCtx, dt: number): boolean {
      if (p.abilityId === "efua.cowrie") {
        if (dt > 0) kit.particles.emit(x, 1.15, z, { n: 2, spd: 0.9, col: C_IVORY, col2: C_TURQ, life: 0.18, size: 0.16, jit: 0.08 });
        return true;
      }
      if (p.abilityId === "efua.spiritRush") {
        if (dt > 0) kit.particles.emit(x, 1.15, z, { n: 3, spd: 1.4, col: C_BRIGHT, col2: C_GOLD, life: 0.25, size: 0.24, jit: 0.12 });
        return true;
      }
      void c;
      return false;
    },

    event(e: SimEvent, c: FxCtx): void {
      switch (e.t) {
        case "abilityFire": {
          if (!isEfuaCode(e.abilityId) || c.hidden.has(e.unit)) break;
          if (e.abilityId === "efua.dread" || e.abilityId === "efua.dread.ex") {
            const shieldR = 1.1;
            pulseWave(e.x, e.z, shieldR, 0.3, GOLD_PAL, 0.12);
          }
          break;
        }
        case "blink": {
          if (e.abilityId !== "efua.shroud") break;
          const u = unitById(c.state, e.unit);
          const seenFrom = u ? c.seen(u.id, e.fromX, e.fromZ) : true;
          const seenTo = u ? !c.hidden.has(u.id) && c.seen(u.id, e.toX, e.toZ) : true;
          if (seenFrom) {
            pulseWave(e.fromX, e.fromZ, 2.8, 0.42, e.swapped ? GOLD_PAL : TURQUOISE_PAL);
            kit.particles.emit(e.fromX, 1.0, e.fromZ, { n: 24, spd: 2.8, up: 0.6, col: C_TURQ, col2: C_EBONY, life: 0.45, size: 0.42, jit: 0.4 });
          }
          if (seenTo) {
            pulseWave(e.toX, e.toZ, 1.6, 0.3, e.swapped ? GOLD_PAL : DREAD_PAL);
            kit.particles.emit(e.toX, 1.0, e.toZ, { n: 20, spd: 2.6, up: 0.7, col: e.swapped ? C_GOLD : C_BRIGHT, col2: C_TURQ, life: 0.38, size: 0.38, jit: 0.3 });
          }
          if (e.swapped && seenFrom && seenTo) swapRibbon(e.fromX, e.fromZ, e.toX, e.toZ);
          break;
        }
        case "nova": {
          if (e.abilityId !== "efua.dread" && e.abilityId !== "efua.dread.ex") break;
          if (c.hidden.has(e.unit)) break;
          pulseWave(e.x, e.z, e.radius, 0.42, DREAD_PAL);
          kit.particles.emit(e.x, 1.1, e.z, { n: 26, spd: 4.5, up: 0.4, col: C_IVORY, col2: C_TURQ, life: 0.42, size: 0.36, jit: 0.3 });
          break;
        }
        case "groundBurst": {
          if (e.abilityId !== "efua.maskCircle") break;
          pulseWave(e.x, e.z, e.radius, 0.45, e.resonant ? GOLD_PAL : TURQUOISE_PAL);
          // The circle itself goes off, over the whole of what it hits: its masks flare, spread and are gone.
          const seal = layer(MASK_CIRCLE_FRAG, e.resonant ? GOLD_PAL : TURQUOISE_PAL);
          seal.renderOrder = 4;
          kit.fade(seal, [seal.material], 0.38, (k) => pose(seal, e.x, 0.09, e.z, e.radius * (1 + 0.12 * k), 1, kit.time, 1.6 * (1 - k) ** 1.5));
          flareAt(kit, tex().glow, e.x, 0.9, e.z, e.radius * 2.3, 0.2, e.resonant ? GOLD_PAL[1] : TURQUOISE_PAL[1]);
          flareAt(kit, tex().glow, e.x, 1.1, e.z, e.radius * 1.1, 0.12, "#f4ffff");
          kit.particles.emit(e.x, 0.8, e.z, {
            n: e.resonant ? 54 : 40,
            spd: e.resonant ? 7.5 : 6.2,
            up: 1.0,
            col: e.resonant ? C_GOLD : C_TURQ,
            col2: C_EBONY,
            life: 0.48,
            size: 0.38,
            jit: e.radius * 0.45,
          });
          if (e.resonant && e.owner !== undefined && !c.hidden.has(e.owner)) {
            const owner = unitById(c.state, e.owner);
            if (owner) {
              const p = c.pos(owner);
              pulseWave(p.x, p.z, 1.8, 0.4, GOLD_PAL, 0.14);
              kit.particles.emit(p.x, 1.4, p.z, { n: 16, spd: 2.2, vy: 2.0, col: C_GOLD, col2: C_BRIGHT, life: 0.42, size: 0.28, jit: 0.25 });
            }
          }
          break;
        }
        case "companionAttack": {
          if (!spiritOwner(c, e.unit)) break;
          pulseWave(e.x, e.z, 1.7, 0.34, GOLD_PAL, 0.12);
          kit.particles.emit(e.x, 1.15, e.z, { n: 24, spd: 4.5, up: 0.5, col: C_GOLD, col2: C_TURQ, life: 0.36, size: 0.38, jit: 0.25 });
          break;
        }
        case "damage": {
          if (e.abilityId !== "efua.cowrie" || e.targetKind !== "champion" || c.hidden.has(e.target)) break;
          const target = unitById(c.state, e.target);
          if (target?.kind !== "champion") break;
          const hasSpirit = c.state.units.some((u): u is CompanionUnit => u.kind === "companion" && !u.dead && u.def === "spirit" && u.owner === e.source && u.mode === "sit" && u.target === target.id);
          if (hasSpirit) {
            pulseWave(e.x, e.z, 1.35, 0.26, TURQUOISE_PAL, 0.1);
            kit.particles.emit(e.x, 1.25, e.z, { n: 8, spd: 2.2, vy: 1.2, col: C_BRIGHT, col2: C_GOLD, life: 0.3, size: 0.22, jit: 0.2 });
          }
          break;
        }
        case "buff": {
          if (e.abilityId !== "efua.masquerade" || c.hidden.has(e.unit)) break;
          pulseWave(e.x, e.z, e.radius, 0.65, GOLD_PAL, 0.1);
          pulseWave(e.x, e.z, e.radius * 0.72, 0.5, TURQUOISE_PAL, 0.12);
          kit.particles.emit(e.x, 1.3, e.z, { n: 44, spd: 5.5, up: 1.2, col: C_GOLD, col2: C_TURQ, life: 0.65, size: 0.44, jit: 0.6 });
          break;
        }
        default:
      }
    },

    frame(c: FxCtx): void {
      const { state, time, hidden, viewerTeam } = c;

      // Active Mask Circle telegraphs: 6 carved dark mask silhouettes turning around the ring.
      for (const g of state.grounds) {
        if (g.abilityId !== "efua.maskCircle") continue;
        const age = Math.min(1, Math.max(0, g.t / Math.max(0.01, g.delay)));
        const m = circles.draw(g.id);
        pose(m, g.x, 0.055, g.z, g.radius, age, time, 1);
      }

      for (const u of state.units) {
        if (u.kind === "champion" && u.champion === "efua" && onField(u) && !hidden.has(u.id)) {
          // Dread shield ward ring around Efua while her self-shield holds.
          if (statusStrength(u, "shield") > 0 && statusOf(u, "shield")?.source === u.id) {
            const p = c.pos(u);
            const ward = rings.draw(u.id * 10 + 1);
            pose(ward, p.x, 0.06, p.z, u.radius + 0.55, 2, time, 0.9);
          }
        }
        if (u.kind !== "companion" || u.def !== "spirit" || u.dead || hidden.has(u.id)) continue;
        const owner = unitById(state, u.owner);
        const pp = c.pos(u);

        // Spirit puppeteer tether from Efua to her visible Spirit.
        if (owner?.kind === "champion" && onField(owner) && !hidden.has(owner.id)) {
          const op = c.pos(owner);
          const dx = pp.x - op.x;
          const dz = pp.z - op.z;
          const len = Math.hypot(dx, dz);
          if (len > 0.25) {
            const m = tethers.draw(u.id);
            m.position.set(op.x, 1.35, op.z);
            m.rotation.y = Math.atan2(dx, dz);
            m.scale.set(1, 1, len);
            const uniforms = m.material.uniforms;
            const yank = u.mode === "yank";
            uniforms.uAge!.value = yank ? 1 : 0;
            uniforms.uTime!.value = time;
            uniforms.uFade!.value = yank ? 1 : 0.72;
            uniforms.uBody!.value.set(yank ? "#f2c230" : "#19d3da");
            uniforms.uHot!.value.set(yank ? "#fff6cf" : "#e8ffff");
          }
        }

        // Ground ring under a hanging or sitting Spirit.
        if (u.mode === "hang") {
          const halo = rings.draw(u.id * 10 + 2);
          pose(halo, pp.x, 0.05, pp.z, u.radius + 0.5, 0, time, 0.75);
          if (u.team === viewerTeam) {
            const sight = rings.draw(u.id * 10 + 3);
            pose(sight, pp.x, 0.045, pp.z, 5, 3, time, 1);
          }
        } else if (u.mode === "sit" || u.mode === "yank") {
          const host = u.mode === "sit" ? spiritHost(state, u) : unitById(state, u.target);
          if (host?.kind === "champion" && onField(host) && !hidden.has(host.id)) {
            const hp = c.pos(host);
            const ring = rings.draw(u.id * 10 + 4);
            const ally = host.team === u.team;
            pose(ring, hp.x, 0.055, hp.z, host.radius + 0.55, ally ? 1 : 0, time, u.mode === "yank" ? 1 : 0.85);
            ring.material.uniforms.uBody!.value.set(u.mode === "yank" || ally ? "#f2c230" : "#19d3da");
          }
        }
      }

      tethers.endFrame();
      rings.endFrame();
      circles.endFrame();
    },

    clear(): void {
      tethers.clear();
      rings.clear();
      circles.clear();
    },

    warm(k): void {
      const t = layer(TETHER_FRAG, TURQUOISE_PAL, TETHER_GEO);
      const r = layer(RING_FRAG, TURQUOISE_PAL);
      const c = layer(MASK_CIRCLE_FRAG, TURQUOISE_PAL);
      const p = layer(PULSE_FRAG, DREAD_PAL);
      k.group.add(t, r, c, p);
    },
  };
};
