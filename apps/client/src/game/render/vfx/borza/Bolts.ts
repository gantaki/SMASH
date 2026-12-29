// Fox-fur fletching, a hot triangular point and twin wakes. The Windlass closes its limbs as it
// winds up and locks a diamond at full draw. The EX has two crimson barbs instead of the diamond.

import * as THREE from "three";
import type { Projectile } from "@smash/sim";
import { rgb } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { HeldLayers, layer, pose, type Palette } from "../layer.ts";

export const FOX: Palette = ["#fff1cb", "#ff9b40", "#772911"];
const BARB: Palette = ["#ffe3cc", "#f93649", "#6a102c"];
export const BOLTS = {
  borza_bolt: { size: 0.95, colour: FOX, barbs: false },
  borza_windlass: { size: 1.22, colour: FOX, barbs: false },
  borza_barbed: { size: 1.18, colour: BARB, barbs: true },
};
export type Bolt = keyof typeof BOLTS;

const DRAW = /* glsl */ `
uniform float uFull;
void main() {
  vec2 p = vP.xz;
  float x = abs(p.x), y = p.y;
  float span = .9 - .34 * uAge;
  float t = x / span;
  float limb = y - .43 + .54 * t * t;
  float cord = y + .11 + .47 * uAge * (1. - t);
  float arch = soft(limb, .085) * (1. - smoothstep(.85, 1., t));
  float string = stroke(cord, .012) * (1. - smoothstep(.94, 1., t));
  float shaft = soft(x, .065) * soft(y - .12, .74);
  float gem = abs(y - .43) + x * 1.3 - .29;
  float lock = soft(gem, .06) * uFull;
  float spark = soft(length(vec2(x, y - .43)), .13 + .12 * uAge);
  float heat = sat(arch + string * .6 + shaft + spark + lock);
  float halo = soft(limb, .21) * soft(t, 1.) + soft(gem, .32) * uAge;
  paint(mix(uBody, uHot, heat), heat * .9, .26 * halo + .3 * heat);
}`;

// +z along the shot. The wake grows from its origin, and the eddies are fixed to the path in metres.
const FLIGHT = /* glsl */ `
uniform float uDist, uBarb, uFull;
void main() {
  float x = abs(vP.x);
  float y = vP.z * 2. - 1.4;
  float path = uDist + y;
  float t = .33 - y;
  float point = max(x - t * .57, t - .46 - x * .6);
  float tip = (1. - smoothstep(-.025, .025, point)) * (.5 + .5 * soft(x, .14));
  float spine = soft(x, .105) * soft(y + .35, .94);
  float fins = soft(abs(y + .72 + .85 * x) - .12, .11) * soft(x, .34);
  float hooks = soft(y + .18 + 1.1 * x, .1) * soft(x, .52) * uBarb;
  float diamond = soft(abs(y + .14) + x * 1.2 - .64, .062) * uFull;
  float wake = sat(1. + y / 3.35) * smoothstep(-.9, .1, path) * (1. - smoothstep(-.37, .15, y));
  float curve = .29 + .1 * sin(path * 2.2 + uTime * 3.) + .14 * uFull;
  float filament = soft(x - curve * (1. - wake * .52), .075) * wake;
  float line = soft(x, .06 + .1 * wake) * wake;
  float bloom = soft(length(vec2(x, y * .85)), .75) + soft(x, .5) * wake;
  float hot = sat(.82 * tip + .75 * spine + fins + hooks + diamond + .7 * line);
  vec3 c = mix(uShade, uBody, sat(hot * 2. + filament + .25 + .35 * bloom));
  c = mix(c, uHot, smoothstep(.43, .97, hot));
  float a = sat(hot + .64 * filament + .55 * bloom);
  float cap = 1. - smoothstep(.4, .59, y);
  paint(c, a * cap, (.18 * bloom + .14 * hot) * cap);
}`;

// A flash split along the line of travel. A second, shorter pair of cuts opens across it.
const STRIKE = /* glsl */ `
void main() {
  vec2 p = vP.xz;
  float k = 1. - (1. - uAge) * (1. - uAge);
  float r = length(p);
  float shock = soft(r - (.14 + .72 * k), .1 - .055 * k) * (1. - k);
  float ray = soft(p.x, .12 - .08 * k) * soft(p.y, .99);
  vec2 s = turn(.72) * vec2(abs(p.x), p.y);
  float cut = soft(s.x, .085) * soft(s.y - .31 * k, .7);
  float core = soft(r, .38 - .3 * k);
  float v = sat(ray + cut + core + shock);
  paint(mix(uBody, uHot, v), v, .4 * v + .46 * soft(r, .78) * (1. - k));
}`;

function boltLayer(frag: string) {
  const m = layer(frag, FOX);
  Object.assign(m.material.uniforms, { uFull: { value: 0 }, uBarb: { value: 0 }, uDist: { value: 0 } });
  return m;
}

function tint(m: ReturnType<typeof layer>, palette: Palette): void {
  const u = m.material.uniforms;
  (u.uHot!.value as THREE.Color).set(palette[0]);
  (u.uBody!.value as THREE.Color).set(palette[1]);
  (u.uShade!.value as THREE.Color).set(palette[2]);
}

export class Bolts {
  private readonly casts: HeldLayers;
  private readonly flights: HeldLayers;

  constructor(private readonly kit: Kit) {
    this.casts = new HeldLayers(kit, () => boltLayer(DRAW));
    this.flights = new HeldLayers(kit, () => boltLayer(FLIGHT));
  }

  cast(id: number, code: Bolt, x: number, z: number, dx: number, dz: number, k: number, time: number, focus?: Readonly<THREE.Vector3>): void {
    const m = this.casts.draw(id);
    const b = BOLTS[code];
    tint(m, b.colour);
    pose(m, focus ? focus.x + dx * 0.2 : x + dx * 0.82, focus?.y ?? 1.28, focus ? focus.z + dz * 0.2 : z + dz * 0.82, b.size * (0.72 + 0.38 * k), k, time, 0.35 + 0.65 * k);
    m.rotation.y = Math.atan2(dx, dz);
    m.material.uniforms.uFull!.value = code === "borza_windlass" && k >= 0.999 ? 1 : 0;
  }

  fly(p: Projectile, code: Bolt, x: number, z: number, dx: number, dz: number, time: number, distance = p.dist): void {
    const b = BOLTS[code];
    const m = this.flights.draw(p.id);
    const size = b.size * (p.pierce ? 1.22 : 1);
    tint(m, b.colour);
    pose(m, x - dx * 1.4 * size, 1.15, z - dz * 1.4 * size, size, p.age, time);
    m.scale.z = 2 * size;
    m.rotation.y = Math.atan2(dx, dz);
    const u = m.material.uniforms;
    u.uDist!.value = distance / size;
    u.uBarb!.value = b.barbs ? 1 : 0;
    u.uFull!.value = p.pierce ? 1 : 0;
  }

  strike(x: number, z: number, code: Bolt, angle: number, strength: number): void {
    const b = BOLTS[code];
    const m = layer(STRIKE, b.colour);
    m.rotation.y = angle;
    const size = b.size * strength;
    this.kit.fade(m, [m.material], 0.16 + 0.11 * size, (k) => {
      pose(m, x, 1.25, z, size * (0.57 + 0.82 * (1 - (1 - k) ** 3)), k, 0, (1 - k) ** 1.5);
    });
    this.kit.particles.emit(x, 1.14, z, {
      n: Math.round(10 * size), dx: -Math.sin(angle), dz: -Math.cos(angle), spd: 4.2 * size, up: 0.65, cone: 0.85,
      life: 0.29, size: 0.24, drag: 3, grav: 6, col: rgb(b.colour[0]), col2: rgb(b.colour[1]),
    });
  }

  angle(id: number): number | undefined { return this.flights.get(id)?.rotation.y; }

  endFrame(): void {
    this.casts.endFrame();
    this.flights.endFrame();
  }

  clear(): void {
    this.casts.clear();
    this.flights.clear();
  }

  warm(): void {
    this.casts.draw(0);
    this.flights.draw(0);
    this.strike(0, 0, "borza_bolt", 0, 1);
  }
}
