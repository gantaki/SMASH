// Melt, Votives, Jinx and Effigy. The wet edge closes in for Melt, runs out to the
// actual reach on Rise, and breaks into loose arcs when a Votive is crossed.
import * as THREE from "three";
import { effigyAbilityOf, type SimEvent } from "@smash/sim";
import { G, TAU } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { V, type Engine } from "./engine.ts";

type Rite = Extract<SimEvent, { t: "fizzle" | "melt" | "rise" | "companionCircle" | "circleBreak" | "effigy" }>;
export const isRite = (e: SimEvent): e is Rite =>
  e.t === "fizzle" || e.t === "melt" || e.t === "rise" || e.t === "companionCircle" || e.t === "circleBreak" || e.t === "effigy";

const MODE = { sink: 0, rise: 1, snap: 2, jinx: 3 };

function mark() {
  const age = { value: 0 }, mode = { value: 0 };
  const mesh = new THREE.Mesh(G.circle, new THREE.ShaderMaterial({
    uniforms: { age, mode }, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float mode, age;
      varying vec2 p;
      void main() {
        p = vec2(position.x, -position.z);
        vec4 at = modelViewMatrix * vec4(position, 1.);
        if (mode > 2.5) {
          at = modelViewMatrix[3];
          at.xy += p * (.62 + .14 * age);
        }
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float mode, age;
      void main() {
        float r = length(p);
        float aa = max(.004, fwidth(r));
        float k = 1. - (1. - age) * (1. - age);
        float fade = 1. - smoothstep(.36, 1., age);
        if (mode > 2.5) {
          // A green, split eye crossed out over the interrupted caster.
          vec2 q = abs(p);
          float lid = abs(q.y + .70*q.x*q.x - .34);
          float cut = abs(q.y - q.x * .94);
          float d = min(max(lid, q.x - .69), max(cut, r - .79));
          float ink = 1. - smoothstep(.035, .064 + aa, d);
          vec3 color = mix(vec3(.02,.06,.004), vec3(.68,1.,.09), ink);
          gl_FragColor = vec4(color, fade * max(1. - smoothstep(.08,.14,d), .76 * (1. - smoothstep(.28,.84,r))));
        } else {
          float a = atan(p.y,p.x);
          float snap = step(1.5,mode);
          float outwards = step(.5,mode) * (1. - snap);
          float wave = mix(.96 - .68*age, .34 + .61 * min(1.,k*1.6), outwards);
          wave = mix(wave, .94 - .25*k, snap);
          float scallop = sin(9.*a + .4) + .55*sin(15.*a - 1.);
          float d = abs(r - wave + (.05 - .032*outwards)*scallop);
          float breaks = smoothstep(.1,.32,abs(sin(7.*a + k*.6)));
          float rim = 1. - smoothstep(.02,.03 + aa,d);
          float reach = outwards * (1. - smoothstep(.018,.027 + aa, abs(.975-r)));
          float hot = max(reach, rim) + .35 * exp(-22.*d);
          float film = 1. - smoothstep(.04,.14,d);
          vec3 color = mix(vec3(.29,.066,.016), vec3(1.,.59,.09),film);
          color = mix(color,vec3(1.,.96,.66),min(1.,hot));
          gl_FragColor = vec4(color, fade * mix(1.,breaks,snap) * max(.91*reach, .72*film+.25*rim));
        }
        #include <colorspace_fragment>
      }`,
  }));
  mesh.visible = false;
  mesh.renderOrder = 2;
  return { mesh, age, mode, unit: -1, life: 0 };
}

export class Rites {
  private readonly marks = Array.from({ length: 6 }, mark);
  private readonly quiet = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(private readonly wax: Engine) {
    for (const m of this.marks) wax.kit.group.add(m.mesh);
  }

  private stamp(kind: keyof typeof MODE, unit: number, x: number, z: number, radius: number): void {
    const m = this.marks.find(s => s.life === 0) ?? this.marks.reduce((a, b) => a.age.value > b.age.value ? a : b);
    m.mesh.position.set(x, kind === "jinx" ? 2.35 : 0.052, z);
    m.mesh.scale.setScalar(radius);
    m.mesh.material.depthTest = kind !== "jinx";
    m.unit = unit;
    m.life = kind === "jinx" ? 0.48 : 0.4;
    m.mode.value = MODE[kind];
    m.age.value = 0;
    m.mesh.visible = true;
  }

  event(e: Rite, c: FxCtx): void {
    const wax = this.wax;
    const sparse = this.quiet || wax.kit.particles.crowded;
    if (e.t === "fizzle") {
      const u = c.state.units.find(o => o.id === e.unit);
      if (!u || c.hidden.has(u.id) || !c.seen(u.id, u.x, u.z)) return;
      const p = c.pos(u);
      this.stamp("jinx", u.id, p.x, p.z, 1);
      return;
    }
    if (!c.seen(e.unit, e.x, e.z)) return;
    const base = V(e.x, 0.09, e.z);
    if (e.t === "effigy") {
      const heart = V(e.x, 0.95, e.z);
      if (e.phase === "rise") {
        wax.spill(e.x, e.z, 0.91, 0.77, e.unit);
        wax.flareAt(heart, 1.6, 0.5, 0.33);
      }
      if (e.phase === "rise") {
        const u = c.state.units.find(o => o.id === e.victim);
        if (!u || u.dead || c.hidden.has(u.id) || !c.seen(u.id, u.x, u.z)) {
          wax.arc(heart, base, 0.23, 0, { size: 0.15 });
          return;
        }
        const at = c.pos(u);
        // Beads gather along the visible thread, never follow a victim into the fog.
        for (let i = 0; i < (sparse ? 1 : 4); i++) {
          wax.arc(V(at.x, 0.33, at.z), heart, 0.31, 0.26, { size: 0.16 - i * 0.022, glow: 0.48, delay: i * 0.048, on: u.id });
        }
      } else if (e.phase === "break" || e.phase === "snap") {
        if (e.phase === "snap") {
          // Left: the line of its link parts, and its wax is thrown after whoever stepped over it.
          this.stamp("snap", e.unit, e.x, e.z, effigyAbilityOf("wick")?.link ?? 0);
          const u = c.state.units.find(o => o.id === e.victim);
          if (u && !c.hidden.has(u.id) && c.seen(u.id, u.x, u.z)) {
            for (let i = 0; i < (sparse ? 2 : 6); i++) wax.arc(heart, { unit: u.id, y: 0.82 }, 0.24, 0.5, { size: 0.16, glow: 0.48, delay: i * 0.02 });
          }
        }
        wax.pop(heart, 1.65, 0.21);
        wax.ember(heart, sparse ? 3 : 12);
        const count = sparse ? 4 : 13;
        for (let i = 0; i < count; i++) {
          const a = i * TAU / count;
          wax.fling(heart, V(Math.sin(a) * 3, 1 + i % 3, Math.cos(a) * 3), 0.19, { set: 0.54 });
        }
      } else {
        // A natural expiry runs down gently instead of bursting.
        wax.arc(heart, base, 0.32, 0, { size: 0.28 });
        wax.spill(e.x, e.z, 0.86, 0.55, e.unit);
      }
      return;
    }
    if (e.t === "companionCircle") {
      wax.spill(e.x, e.z, 0.85, 0.65, e.unit);
      wax.ember(base, sparse ? 3 : 8, { spd: [1, 2], up: 1 });
      return;
    }
    if (e.t === "circleBreak") {
      this.stamp("snap", e.unit, e.x, e.z, e.radius);
      const target = c.state.units.find(o => o.id === e.target);
      if (!target || c.hidden.has(target.id) || !c.seen(target.id, target.x, target.z)) return;
      const angle = Math.atan2(target.x - e.x, target.z - e.z);
      for (const turn of sparse ? [-0.36, 0.36] : [-0.92, -0.61, -0.29, 0.29, 0.61, 0.92]) {
        const a = angle + turn;
        const start = V(e.x + Math.sin(a) * e.radius, 0.08, e.z + Math.cos(a) * e.radius);
        wax.arc(start, { unit: e.target, y: 0.82 }, 0.24, 0.33, { size: 0.14, glow: 0.48 });
      }
      return;
    }

    if (c.hidden.has(e.unit)) return;
    const rise = e.t === "rise";
    const r = rise ? e.radius : 1.69;
    this.stamp(rise ? "rise" : "sink", e.unit, e.x, e.z, r);
    wax.spill(e.x, e.z, rise ? r * 0.57 : 1.34, 0.7, e.unit);
    const count = sparse ? 4 : rise ? 15 : 9;
    for (let i = 0; i < count; i++) {
      const a = TAU * i / count;
      const x = Math.sin(a), z = Math.cos(a);
      const edge = V(e.x + x * r * 0.91, 0.06, e.z + z * r * 0.91);
      const shoulder = V(e.x + x * 0.46, 1.34 + 0.24 * (i % 3), e.z + z * 0.46);
      if (rise) {
        wax.arc(base, edge, 0.32, 0.5 + 0.22 * (i % 3), { size: 0.17, hot: 0.95, on: e.unit });
        if (i % 3 === 0) wax.flareAt(edge, 0.93, 0.65, 0.37, a);
      } else wax.arc(shoulder, edge, 0.25, 0, { size: 0.16, delay: 0.013 * i, on: e.unit });
    }
  }

  frame(c: FxCtx, dt: number): void {
    for (const m of this.marks) {
      if (!m.life) continue;
      m.age.value += dt / m.life;
      if (m.age.value >= 1) {
        m.life = 0;
        m.mesh.visible = false;
        continue;
      }
      if (m.mode.value === MODE.jinx) {
        const u = c.state.units.find(o => o.id === m.unit);
        if (u) {
          const p = c.pos(u);
          m.mesh.position.set(p.x, 2.35, p.z);
        }
        m.mesh.visible = !!u && !u.dead && !c.hidden.has(m.unit);
      }
    }
  }

  clear(): void {
    for (const m of this.marks) {
      m.life = 0;
      m.mesh.visible = false;
    }
  }

  warm(): void {
    this.stamp("rise", -1, 0, 0, 2.5);
    this.stamp("jinx", -1, 0, 0, 1);
  }
}
