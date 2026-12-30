// A solid hit gets its colour from the surface and its direction from the point on the victim's edge.
import * as THREE from "three";
import type { ObstacleKind } from "@smash/content";
import type { ArenaLook } from "../arenaLook.ts";
import { G, rand, rgb } from "../gfx.ts";
import { fling, ROCK } from "./earth.ts";
import { flatMat, shader, tex, type Kit } from "./kit.ts";
import { flareAt } from "./light.ts";

function surface(hot: string, cold: string, flare: number, speed: number) {
  return { hot: rgb(hot), cold: rgb(cold), flare, speed };
}

const STONE = surface("#ffdb94", "#855239", 0xffae52, 11);
const IRON = surface("#fff1a5", "#ff4804", 0xff8126, 26);
const ICE = surface("#f3faff", "#6456db", 0x827aff, 18);
const WOOD = surface("#dc9c59", "#593314", 0xf4a656, 9);
const SPLINTER = new THREE.MeshStandardMaterial({ color: "#593314", emissive: "#dc9c59", emissiveIntensity: 0.18 });
const LEAF = surface("#c4d56e", "#407432", 0xf2da83, 10);
type Surface = ReturnType<typeof surface>;

/** The arena perimeter is distinct from a temporary stone wall raised by a champion. */
export function impactSurface(look: ArenaLook, kind: ObstacleKind | "rim" | undefined): Surface {
  switch (kind) {
    case "stake": return IRON;
    case "wood":
    case "crate": return WOOD;
    case "hedge": return LEAF;
    case "spikes":
    case "rim":
    case "concrete":
      if (look.walls === "ice") return ICE;
      return look.walls === "anvil" || kind === "spikes" ? IRON : STONE;
    default: return STONE;
  }
}

// A bright leading rim and a softer compression band that separates from it.
// Both arcs share a draw. Fade the ends back towards the wall and soften subpixel edges.
const SHOCK_FRONT = /* glsl */ `
varying vec3 vP;
uniform vec3 uTint;
uniform float uAge;
void main() {
  float r = length(vP.xz);
  float facing = vP.z / max(0.001, r);
  float arc = smoothstep(-0.55, 0.48, facing);
  float d = 0.83 - r;
  float aa = max(0.002, fwidth(r));
  float w = mix(0.056, 0.009, uAge);
  float rim = 1.0 - smoothstep(w * 0.25, w + aa, abs(d));
  float haze = exp(-abs(d) * 17.0);
  float wake = smoothstep(0.0, 0.07, d) * (1.0 - smoothstep(0.07, 0.38, d));
  float gap = 0.055 + 0.24 * uAge;
  float echo = 1.0 - smoothstep(0.0, w + aa, abs(d - gap));
  echo *= smoothstep(0.06, 0.28, uAge) * smoothstep(0.0, 0.8, facing);
  float fade = arc * (1.0 - smoothstep(0.26, 1.0, uAge)) * (1.0 - smoothstep(0.9, 0.99, r));
  float light = rim + 0.42 * echo + 0.38 * haze;
  vec3 tint = mix(uTint, vec3(1.0, 0.98, 0.87), rim);
  gl_FragColor = vec4(tint, min(1.0, light + 0.32 * wake) * fade);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= (light + 0.10 * wake) * fade;
}`;

export function shockwave(kit: Kit, x: number, z: number, nx: number, nz: number, tint: number, hard: boolean): void {
  const age = { value: 0 };
  const mat = shader(SHOCK_FRONT, { uTint: { value: new THREE.Color(tint) }, uAge: age }, { transparent: true });
  mat.premultipliedAlpha = true;
  const wave = new THREE.Mesh(G.circle, mat);
  wave.rotation.y = Math.atan2(nx, nz);
  kit.fade(wave, [mat], hard ? 0.26 : 0.19, (k) => {
    age.value = k;
    const travel = 1 - (1 - k) ** 2.5;
    wave.scale.setScalar(0.42 + (hard ? 3.85 : 2.42) * travel);
    wave.position.set(x, 0.09 + (hard ? 1.15 : 0.74) * (1 - travel), z);
  });
}

export function slamBurst(kit: Kit, x: number, z: number, nx: number, nz: number, surface: Surface, flash: boolean): void {
  const angle = Math.atan2(nz, nx);
  const y = surface === LEAF ? 1.35 : 2.1;
  for (let i = 0; i < 6; i++) {
    const a = angle + (i - 2.5) * 0.51;
    kit.particles.emit(x, y, z, {
      n: 5, dx: Math.cos(a), dz: Math.sin(a), cone: 0.14, spd: surface.speed, up: 0.16,
      col: surface.hot, col2: surface.cold, life: 0.38, size: 0.48, drag: 2.5, grav: 7, jit: 0.18,
    });
  }
  if (!flash) return;
  kit.decal(x, z, 2.35, flatMat(0x361920, { map: tex().cracks, opacity: 0.76 }), 1.25);
  flareAt(kit, tex().glow, x, y, z, 4.1, 0.115, surface.flare);
  shockwave(kit, x, z, nx, nz, surface.flare, true);
}

function splinters(kit: Kit, x: number, z: number, angle: number): void {
  const n = 7;
  const items = Array.from({ length: n }, (_, i) => {
    const a = angle + ((i + Math.random()) / n - 0.5) * 2.85;
    const speed = rand(2, 4);
    const size = rand(0.085, 0.16);
    return {
      p: new THREE.Vector3(x, 0.85, z),
      v: new THREE.Vector3(Math.cos(a) * speed, rand(1, 3), Math.sin(a) * speed),
      s: new THREE.Vector3(0.045, 0.04, size * 1.9),
      life: 0.62,
    };
  });
  fling(kit, items, ROCK, SPLINTER);
}

export function bumpBurst(kit: Kit, x: number, z: number, nx: number, nz: number, flash: boolean): void {
  const angle = Math.atan2(nz, nx);
  kit.particles.emit(x, 0.85, z, {
    n: 16, dx: Math.cos(angle), dz: Math.sin(angle), cone: 0.8, spd: 4, up: 0.65,
    col: WOOD.hot, col2: WOOD.cold, life: 0.46, size: 0.52, drag: 3, grav: 5, jit: 0.035,
  });
  if (!flash) return;
  splinters(kit, x, z, angle);
  flareAt(kit, tex().glow, x, 1.15, z, 2.6, 0.09, WOOD.flare);
  shockwave(kit, x, z, nx, nz, WOOD.flare, false);
}

/** A short wake just above the canal. The bank occludes the part on dry land. */
export function wake(kit: Kit, x: number, y: number, z: number): void {
  kit.wave(x, z, 0.25, 1.15, 0.36, 0xa8e9ea, 0.48, false, y + 0.025);
}

/** The last step of a shot. Dust falls back from cover, a piercing shot carries chips
 * through it. Expiry in empty air never uses the contact flare or a ricochet. */
export function projectileDebris(
  particles: Pick<Kit["particles"], "emit">, look: ArenaLook, x: number, z: number,
  kind: ObstacleKind | "rim", flight: { dx: number; dz: number } | undefined,
  through: boolean, reduced: boolean,
): void {
  const surface = impactSurface(look, kind);
  const sign = through ? 1 : -1;
  const dx = (flight?.dx ?? 0) * sign, dz = (flight?.dz ?? 0) * sign;
  const metal = surface === IRON;
  const wood = surface === WOOD || surface === LEAF;
  const raised = kind === "wall";
  const cold = surface === ICE || raised;
  const size = metal ? 0.16 : wood ? 0.28 : 0.23;
  particles.emit(x, 1.05, z, {
    n: reduced ? 3 : through ? 5 : metal ? 12 : 8,
    dx, dz, cone: flight ? (metal ? 0.38 : 0.77) : 1,
    spd: reduced ? 1.5 : surface.speed * (metal ? 0.51 : 0.41),
    up: metal ? 0.16 : 0.55, vy: cold ? 1.95 : 0.45,
    size, size1: 0.025, life: wood ? 0.48 : cold ? 0.41 : 0.29,
    drag: metal ? 2 : 3.7, grav: cold ? 1.5 : wood ? 10 : 7,
    col: raised ? ICE.hot : surface.hot, col2: surface.cold,
  });
  if (reduced || through || metal || cold) return;
  // A low, short puff on the ground, separate from the bright tips near the impact.
  particles.emit(x, 0.11, z, { n: 4, dx, dz, cone: 0.91, spd: 2.1, vy: 0.38, drag: 3,
    col: surface.cold, life: 0.38, size: 0.23, size1: 0.57, jit: 0.25 });
}
