import * as THREE from "three";
import type { HazardZone } from "@smash/sim";
import { FLOOR_MARK_ORDER, G, TAU, rgb, share } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { HeldLayers, layer, pose } from "../layer.ts";
import { FOX } from "./Bolts.ts";

// A recessed pad, four toe prints and a crown of teeth. During the warning the teeth fold in.
// The team marker and its closing ring remain the only boundary and clock.
const PACK = /* glsl */ `
uniform float uBurst;
float pad(vec2 p, vec2 axes) {
  return length(p / axes) - 1.;
}
void main() {
  vec2 p = vP.xz;
  float r = length(p);
  float k = uBurst > .5 ? 1. - uAge : uAge;
  float a = atan(p.y, p.x + .00001) * 12.;
  float tooth = pow(max(0., cos(a)), 3.);
  float edge = r - (.86 - (.05 + .12 * k) * tooth);
  float teeth = soft(edge, .043) * (.42 + .58 * tooth);
  float gold = soft(edge, .145) * .35;
  vec2 q = vec2(abs(p.x), p.y) / (.78 + .22 * k);
  float heel = pad(vec2(q.x, q.y - .16 + q.x * q.x * .65 + .09 * soft(q.x, .21) * smoothstep(.13, .38, q.y)), vec2(.32, .26));
  float inner = pad(q - vec2(.135, -.285), vec2(.104, .16));
  float outer = pad(turn(.55) * (q - vec2(.37, -.11)), vec2(.097, .143));
  float paw = min(heel, min(inner, outer));
  const float pawStrength = .45;
  float rim = pawStrength * soft(paw, .26);
  float stamp = pawStrength * (1. - smoothstep(-.15, .14, paw));
  float light = sat(teeth + .84 * rim + .38 * stamp + gold);
  float soil = .21 * soft(r, .96) + .4 * soft(edge, .12);
  float flash = uBurst * soft(r - (.18 + .72 * uAge), .25);
  vec3 col = mix(uShade, uBody, sat(1.4 * light + flash));
  col = mix(col, uHot, smoothstep(.68, 1.15, light + flash));
  paint(col, soil + .8 * light + .25 * stamp, .23 * light + .45 * flash);
}`;

function pack(burst = false) {
  const m = layer(PACK, FOX, G.circle);
  m.material.uniforms.uBurst = { value: burst ? 1 : 0 };
  m.renderOrder = FLOOR_MARK_ORDER;
  return m;
}

// Two serrated jaws snap shut. Used for the trap and, smaller, on the third hit that marks prey.
const JAWS = /* glsl */ `
void main() {
  vec2 p = abs(vP.xz);
  float open = pow(max(0., 1. - 2.6 * uAge), 2.);
  float d = p.y - (.06 + .61 * open) * (1. - p.x * p.x);
  float tooth = max(0., 1. - abs(fract(p.x * 3.5) - .5) * 3.);
  float cut = d + .18 * tooth * (.5 + .5 * open);
  float tip = soft(cut, .08);
  float jaw = soft(d, .115);
  float a = (1. - smoothstep(.68, .94, p.x)) * sat(tip + .82 * jaw);
  float glow = soft(d, .26) * soft(p.x, 1.);
  paint(mix(uBody, uHot, tip), a, .55 * glow);
}`;

// Paired swept tufts at the flanks, open in front so the direction of the sprint stays legible.
const CHASE = /* glsl */ `
void main() {
  float x = abs(vP.x), y = vP.z;
  float span = .57 + .1 * sin(uTime * 6.);
  float d = x - span + .13 * y + .19 * y * y;
  float taper = soft(y + .09, .89);
  float inner = soft(d, .065) * taper;
  float outer = soft(d - .14 + .13 * y, .048) * soft(y + .24, .65);
  float v = inner + outer;
  paint(mix(uBody, uHot, inner), v * .8, .39 * soft(d, .27) * taper);
}`;

// Four tapered steel points per caltrop, all thrown in one draw. Each vertex stores its landing
// point and its time of flight so skips, paused frames and joining an existing zone cost the same.
const POINTS = 19;
function scatter() {
  const positions: number[] = [];
  const land: number[] = [];
  const axis = new THREE.Vector3(), left = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i < POINTS; i++) {
    const a = i * 2.399963;
    const r = 0.86 * Math.sqrt((i + 0.5) / POINTS);
    for (let j = 0; j < 4; j++) {
      const t = a + j * TAU / 3;
      if (j === 3) axis.set(0, 1, 0);
      else axis.set(Math.sin(t), -0.37, Math.cos(t)).normalize();
      left.set(Math.cos(t), 0, -Math.sin(t));
      up.crossVectors(axis, left);
      const corner = (n: number) => left.clone().multiplyScalar(0.085 * Math.cos(n * TAU / 4)).addScaledVector(up, 0.085 * Math.sin(n * TAU / 4));
      for (let n = 0; n < 4; n++) {
        for (const p of [corner(n), corner(n + 1), axis.clone().multiplyScalar(0.26)]) {
          positions.push(p.x, p.y, p.z);
          land.push(Math.sin(a) * r, Math.cos(a) * r, 0.16 + 0.22 * r);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("aLand", new THREE.Float32BufferAttribute(land, 3));
  geo.computeVertexNormals();
  return share(geo);
}
const iron = scatter();
function caltrops() {
  const m = layer(/* glsl */ `
    varying float vLit, vPoint;
    void main() {
      float pulse = .5 + .5 * cos(6.283185 * uTime);
      vec3 steel = mix(vec3(.032,.018,.011), vec3(.37,.27,.17), vLit);
      vec3 glint = mix(uBody, uHot, vLit);
      paint(mix(steel, glint, smoothstep(.45, .94, vPoint)), 1., .32 * vPoint * pulse);
    }`, FOX, iron);
  m.material.vertexShader = /* glsl */ `
    attribute vec3 aLand;
    uniform float uAge, uRadius;
    varying float vLit, vPoint;
    void main() {
      float k = min(1., uAge / aLand.z);
      float angle = (k - 1.) * 5.;
      mat2 spin = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
      vec3 p = position;
      p.yz = spin * p.yz;
      p.xz += aLand.xy * uRadius * (1. - pow(1. - k, 2.));
      p.y += .105 + 2.8 * k * (1. - k);
      vec3 n = normal;
      n.yz = spin * n.yz;
      vLit = max(0., dot(n, normalize(vec3(-.4, .8, .5))));
      vPoint = smoothstep(.08, .26, length(position));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
    }`;
  m.material.uniforms.uRadius = { value: 1 };
  m.frustumCulled = false; // The vertex shader spreads the cluster to the sim's radius.
  return m;
}

const BED = /* glsl */ `
void main() {
  float r = length(vP.xz);
  float pulse = .5 + .5 * cos(6.283185 * uTime);
  float rim = soft(r - .86, .14);
  float bed = 1. - smoothstep(.74, .98, r);
  paint(mix(uShade, uBody, .67 * rim), .22 * bed + rim * (.18 + .13 * pulse), .035 * rim);
}`;

export class Hunt {
  private readonly marks: HeldLayers;
  private readonly steel: HeldLayers;
  private readonly beds: HeldLayers;
  private readonly tufts: HeldLayers;
  private readonly traps: HeldLayers;
  private readonly layers: HeldLayers[];
  constructor(private readonly kit: Kit) {
    this.marks = new HeldLayers(kit, () => pack());
    this.steel = new HeldLayers(kit, caltrops);
    this.beds = new HeldLayers(kit, () => layer(BED, FOX, G.circle));
    this.tufts = new HeldLayers(kit, () => layer(CHASE, FOX));
    this.traps = new HeldLayers(kit, () => layer(JAWS, FOX));
    this.layers = [this.marks, this.steel, this.beds, this.tufts, this.traps];
  }

  scatter(z: HazardZone): void {
    const age = z.duration - z.time;
    const pulse = age / z.tickInterval;
    const fade = Math.min(1, z.time / 0.25);
    const m = this.steel.draw(z.id);
    pose(m, z.x, 0.04, z.z, 1, age, pulse, fade);
    m.material.uniforms.uRadius!.value = z.radius;
    const floor = this.beds.draw(z.id);
    floor.renderOrder = FLOOR_MARK_ORDER;
    pose(floor, z.x, 0.033, z.z, z.radius, age, pulse, fade);
  }

  mark(id: number, x: number, z: number, r: number, k: number): void {
    pose(this.marks.draw(id), x, 0.048, z, r, k, 0, 0.48 + 0.46 * k);
  }

  pursuit(id: number, x: number, z: number, face: number, time: number, left: number): void {
    const m = this.tufts.draw(id);
    pose(m, x, 0.36, z, 1.33, 0, time, Math.min(0.86, left / 0.2));
    m.rotation.y = face;
  }

  /** Open the jaws while the trap is visible to both sides. The iron model takes over once armed. */
  arm(id: number, x: number, z: number, radius: number, progress: number): void {
    pose(this.traps.draw(id), x, 0.16, z, radius, 0.36 * (1 - progress), 0, 0.86 * (1 - progress ** 4));
  }

  snap(x: number, z: number, radius: number, height: number): void {
    const m = layer(JAWS, FOX);
    this.kit.fade(m, [m.material], 0.32, (k) => {
      pose(m, x, height + 0.42 * Math.sin(k * Math.PI), z, radius * 1.28, k, 0, 1 - k ** 2);
    });
  }

  burst(x: number, z: number, radius: number): void {
    const m = pack(true);
    this.kit.fade(m, [m.material], 0.48, (k) => {
      pose(m, x, 0.055, z, radius, 1 - (1 - k) ** 3, 0, (1 - k) ** 1.35);
    });
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12;
      const dx = Math.cos(a), dz = Math.sin(a);
      this.kit.particles.emit(x + dx * radius * 0.7, 0.18, z + dz * radius * 0.7, {
        n: 4, dx: -dx, dz: -dz, spd: 2.6, cone: 0.37, vy: 4, up: 0.65, life: 0.47, size: 0.32,
        grav: 12, drag: 2, col: rgb(FOX[0]), col2: rgb(FOX[1]),
      });
    }
  }

  endFrame(): void {
    for (const layers of this.layers) layers.endFrame();
  }

  clear(): void {
    for (const layers of this.layers) layers.clear();
  }

  warm(): void {
    this.marks.draw(0);
    this.steel.draw(0);
    this.beds.draw(0);
    this.tufts.draw(0);
    this.snap(0, 0, 1, 0);
    this.burst(0, 0, 3.5);
  }
}
