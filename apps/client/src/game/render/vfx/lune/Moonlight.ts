// All three patterns use the same silver core and indigo penumbra. Normal blending
// keeps the blue shadows on pale sandstone instead of clipping the whole spell to white.
import * as THREE from "three";
import type { Ability } from "@smash/content";
import type { FxCtx } from "../kits.ts";
import { shader } from "../kit.ts";
import { drop, set, type Fm } from "./parts.ts";
import type { Kit, Part } from "./own.ts";

const DISC = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const CONE = new THREE.CylinderGeometry(0.19, 1, 1, 48, 1, true).translate(0, 0.5, 0);
const LIGHT = /* glsl */ `
varying vec3 vP, vN, vV;
uniform float uTime, uA, uPhase, uStyle;
float glow(float d, float w) { return exp(-abs(d) / w); }
float star(vec2 p) {
  p = abs(p);
  return glow(p.x + p.y + 48.0 * p.x * p.y, 0.041);
}
void main() {
  float t = uTime;
  vec2 p = vP.xz;
  float r = length(p);
  float a = r < 0.0001 ? 0.0 : atan(p.y, p.x);
  float core, veil, tint;
  if (uStyle > 2.5) {
    // Streaming, tapering curtains under a stationary overhead source.
    float h = vP.y;
    float b = a + 0.14*sin(4.0*h + t) + 0.22*t;
    float rays = pow(0.5 + 0.5*cos(21.0*b + sin(7.0*b)), 10.0);
    float bands = 0.5 + 0.5*cos(7.0*b - 2.0*h);
    float depth = smoothstep(0.0,0.6,abs(dot(normalize(vN), normalize(vV))));
    float endFade = (1.0-smoothstep(0.15,0.98,h)) * depth;
    float stream = 0.5 + 0.5*cos(3.0*a + h*5.0 + t*1.7);
    float fall = fract(2.5*h + t*0.46 + sin(9.0*a)) - 0.5;
    float spark = star(vec2(0.38*sin(9.0*a), fall));
    float edgeLight = glow(h,0.055);
    float haze = 0.12 + 0.16*bands + 0.18*stream + 0.10*rays;
    float strength = (haze + 0.36*edgeLight + spark) * endFade;
    vec3 light = mix(vec3(0.32,0.14,0.98),vec3(0.24,0.73,1.0),stream);
    light = mix(light,vec3(0.93,0.98,1.0),min(1.0,0.23+0.7*bands*stream+spark+edgeLight));
    gl_FragColor = vec4(light, min(1.0,strength)*uA);
    #include <colorspace_fragment>
    return;
  } else {
    float spin = a - t * (uStyle < 0.5 ? 2.2 : 0.42);
    float arc = 0.5+0.5*cos(2.0*spin);
    float lane = 0.79 + 0.07*sin(2.0*spin);
    vec2 tip = vec2(abs(cos(spin))*r-0.79, sin(spin)*r);
    if (uStyle < 0.5) {
      // Two opposing crescent blades curl around the caster.
      float d = abs(r-lane);
      core = glow(d,0.008+0.038*arc)*arc + 2.2*star(tip);
      core += glow(r-0.92,0.009)*0.7*(1.0-arc);
      core += 1.3*star(vec2(r-0.91, sin(4.0*spin+0.7)*0.23));
      veil = glow(d,0.115)*arc + 0.7*glow(r-0.91,0.052)*(1.0-arc);
      tint = arc;
    } else {
      float spokes = pow(0.5+0.5*cos(12.0*spin),6.0);
      float fine = pow(0.5+0.5*cos(48.0*spin),10.0);
      float ray = pow(0.5+0.5*cos(24.0*spin+1.7*sin(8.0*spin)),4.0);
      float petal = 0.68+0.18*cos(6.0*spin);
      float edge = uStyle > 1.5 ? uPhase : 0.93;
      float d = r-edge;
      float ring = glow(d,0.013);
      float stars = star(vec2(r-0.83, sin(6.0*spin)*0.14));
      float pulse = glow(r-uPhase,0.036);
      core = ring*(0.5+0.7*spokes)+0.6*glow(r-0.91,0.006);
      core += stars*1.4 + fine*glow(r-0.88,0.055)*0.7;
      if (uStyle > 1.5) {
        core += glow(r-petal*edge,0.014)*0.72 + ray*glow(d+0.18,0.17);
        veil = glow(d,0.21)+glow(r-petal*edge,0.12)*0.7+0.36*ray;
      } else {
        core += pulse*0.55 + 0.3*glow(r-0.73,0.012);
        veil = 0.38+0.32*ray+0.35*pulse+0.52*glow(r-0.84,0.16);
      }
      tint = 0.45+0.4*sin(3.0*spin+r*4.0)+ray*0.15;
    }
    float mask = 1.0-smoothstep(0.96,1.0,r);
    core *= mask;
    veil *= mask;
  }
  vec3 deep = vec3(0.075,0.015,0.37);
  vec3 mid = mix(vec3(0.53,0.09,1.0),vec3(0.09,0.74,1.0),tint);
  vec3 col = mix(deep,mid,smoothstep(0.12,0.75,core+0.17*veil));
  col = mix(col,vec3(0.94,0.98,1.0),smoothstep(0.53,1.02,core));
  float opacity = clamp(0.68*veil+1.5*core,0.0,1.0)*uA;
  gl_FragColor = vec4(col,opacity);
  #include <colorspace_fragment>
}`;

export function moonlight(style: "cast" | "pool" | "burst" | "beam"): Fm {
  const beam = style === "beam";
  const material = shader(LIGHT, {
    uTime: { value: 0 }, uA: { value: 1 }, uPhase: { value: 0 },
    uStyle: { value: { cast: 0, pool: 1, burst: 2, beam: 3 }[style] },
  }, { transparent: true, side: THREE.DoubleSide });
  material.forceSinglePass = true;
  const m = new THREE.Mesh(beam ? CONE : DISC, material);
  m.renderOrder = beam ? 5 : 2;
  return m;
}

export class CastingLight implements Part {
  private readonly arcs = new Map<number, Fm>();
  constructor(private readonly kit: Kit) {}
  cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx): void {
    if (!a.vfx?.code?.startsWith("lune_") || c.hidden.has(unit) || a.kind === "blink") return;
    let m = this.arcs.get(unit);
    if (!m) {
      m = moonlight("cast");
      this.arcs.set(unit, m);
      this.kit.group.add(m);
    }

    m.position.set(x, 0.68 + k*0.72, z);
    m.scale.setScalar(1.4 + 0.28*Math.sin(k*Math.PI));
    m.rotation.set(0.4, Math.atan2(dx,dz), -0.33, "YXZ");
    set(m, "uTime", c.time + 0.5*k);
    set(m, "uA", 0.65 + 0.35*k);
  }
  frame(c: FxCtx): void {
    for (const [id, m] of this.arcs) {
      const unit = c.state.units.find(u => u.id === id);
      if (unit?.kind === "champion" && unit.cast && unit.cast.slot !== "mobility" && !c.hidden.has(id)) continue;
      drop(m);
      this.arcs.delete(id);
    }
  }
  clear(): void {
    for (const m of this.arcs.values()) drop(m);
    this.arcs.clear();
  }
  warm(): void { this.kit.group.add(moonlight("cast")); }
}
