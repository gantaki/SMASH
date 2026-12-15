// Short combat cues shared by the playable roster. The profile describes the way light
// leaves a champion. Shape, colour and speed belong to the hero, never to its team.
import * as THREE from "three";
import { getChampion, type ChampionId } from "@smash/content";
import type { SimEvent } from "@smash/sim";
import { G, TAU, rgb, type RGB } from "../gfx.ts";
import { shader, type Kit } from "./kit.ts";

function style(id: ChampionId, rays: number, speed: number, lift: number, accent?: string) {
  const c = getChampion(id);
  const tint = new THREE.Color(accent ?? c.color);
  return { rays, speed, lift, tint, hot: rgb(c.particles[0]), main: rgb(tint), deep: rgb(c.particles[1]) };
}

// A few rising rays for fire, a low, dense fan for silk and a fast spray for quills.
const looks = {
  pyra: style("pyra", 3, 5, 2.4),
  grakk: style("grakk", 5, 7, 0.8),
  cairn: style("cairn", 6, 4, 0.5),
  lune: style("lune", 4, 4.5, 1.6, "#927bff"),
  gochu: style("gochu", 5, 4.8, 1.9),
  quill: style("quill", 9, 7.5, 0.35),
  tally: style("tally", 6, 7.8, 0.6),
  hush: style("hush", 5, 3.2, 2.5),
  feint: style("feint", 4, 6.4, 1.6, "#ae88ff"),
  gulp: style("gulp", 5, 4.2, 1.2),
  wick: style("wick", 3, 3.5, 2.8, "#ffae4d"),
  latch: style("latch", 8, 6, 0.4),
  fold: style("fold", 4, 5.2, 1.8, "#ff8773"),
  trill: style("trill", 3, 5.6, 1.4),
  haul: style("haul", 6, 4.6, 1.2, "#65bfda"),
  borza: style("borza", 3, 7.2, 0.65),
  ferro: style("ferro", 5, 7.4, 0.45),
  solara: style("solara", 8, 5.4, 1.6),
  nagi: style("nagi", 4, 6.8, 0.75),
  efua: style("efua", 4, 4.4, 2.2),
} satisfies Record<Exclude<ChampionId, "dummy">, ReturnType<typeof style>>;

type Look = ReturnType<typeof style>;
export function combatLook(id: string): Look | undefined {
  return Object.hasOwn(looks, id) ? looks[id as keyof typeof looks] : undefined;
}

const MINT = rgb("#64ffc1");
const JADE = rgb("#069e63");
const PEARL = rgb("#fff8db");
const SKY = rgb("#60baff");
const GUARD = new THREE.Color("#87dfff");

// A compact flare and a ripple use the same ground-parallel disc. +z points to the
// incoming hit. Attenuate the paving a little under the light to retain its colour.
const CONTACT = /* glsl */ `
uniform vec3 uTint;
uniform float uAge, uShield;
varying vec3 vP;
void main() {
  vec2 p = vP.xz;
  float r = length(p);
  float energy;
  if (uShield > 0.5) {
    float spread = 1.0 - (1.0 - uAge) * (1.0 - uAge);
    float d = abs(r - 0.59 - 0.25 * spread);
    float side = smoothstep(0.9 - 0.64 * spread, 0.99, p.y / max(r, 0.001));
    energy = side * (0.67 * (1.0 - smoothstep(0.0, 0.075, d)) + 0.36 * (1.0 - smoothstep(0.0, 0.16, d)));
  } else {
    float ray = min(abs(p.x) * 5.0 + abs(p.y), abs(p.y) * 6.0 + abs(p.x) * 1.5);
    energy = 0.78 * (1.0 - smoothstep(0.0, 1.0, ray)) + 0.48 * (1.0 - smoothstep(0.0, 0.52, r));
  }
  float a = energy * (1.0 - uAge * uAge);
  gl_FragColor = vec4(mix(uTint, vec3(1.0), smoothstep(0.52, 1.18, energy)), 0.52 * a);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= a;
}`;

export function contact(kit: Kit, x: number, z: number, face: number, radius: number, tint: THREE.Color, shield: boolean): void {
  const mat = shader(CONTACT, {
    uTint: { value: tint }, uAge: { value: 0 }, uShield: { value: shield ? 1 : 0 },
  }, { transparent: true });
  mat.premultipliedAlpha = true;
  const m = new THREE.Mesh(G.circle, mat);
  m.position.set(x, 1.35, z);
  m.rotation.y = face;
  m.renderOrder = 6;
  kit.fade(m, [mat], shield ? 0.22 : 0.135, (k) => {
    mat.uniforms.uAge!.value = k;
    m.scale.setScalar(radius * (shield ? 1 : 1 - 0.42 * k));
  });
}

type Damage = Extract<SimEvent, { t: "damage" }>;

export class CombatLight {
  private readonly hits = new Map<number, number>();
  private readonly blocks = new Map<number, number>();
  private readonly heals = new Map<number, number>();

  constructor(private readonly kit: Kit, private readonly reduced: boolean) {}

  clear(): void {
    this.hits.clear();
    this.blocks.clear();
    this.heals.clear();
  }

  private ready(times: Map<number, number>, id: number, interval: number): boolean {
    const now = this.kit.time;
    if (now < (times.get(id) ?? -Infinity)) return false;
    times.set(id, now + interval);
    return true;
  }

  /** A volley reads as one contact. A prison bubble is a separate effect. */
  hit(e: Damage, radius: number, dir: { dx: number; dz: number } | null, look?: Look): void {
    if (e.targetKind !== "champion" || e.dot || !dir || !(dir.dx || dir.dz)) return;
    const shield = e.absorbed > (e.bubbleAbsorbed ?? 0);
    if ((!shield && e.amount <= 0) || !this.ready(shield ? this.blocks : this.hits, e.target, 0.105)) return;
    const { dx, dz } = dir;
    const x = e.x - dx * radius, z = e.z - dz * radius;
    const p = this.kit.particles;
    if (!this.reduced && !p.crowded) {
      contact(this.kit, shield ? e.x : x, shield ? e.z : z, Math.atan2(-dx, -dz),
        shield ? radius + 0.95 : 0.8, shield ? GUARD : look?.tint ?? GUARD, shield);
    }
    p.emit(x, 1.35, z, { n: this.reduced || p.crowded ? 3 : 7, dx: -dx, dz: -dz, spd: shield ? 3 : 5,
      up: 0.52, cone: 0.75, life: 0.23, size: 0.34, drag: 3, col: shield ? PEARL : look?.hot ?? PEARL,
      col2: shield ? SKY : look?.main ?? PEARL });
  }

  heal(id: number, x: number, z: number, amount: number): void {
    const p = this.kit.particles;
    if (amount <= 0 || !this.ready(this.heals, id, 0.24)) return;
    const n = this.reduced || p.crowded ? 4 : amount < 5 ? 6 : 12;
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n;
      p.emit(x + Math.cos(a) * 0.92, 0.42 + (i % 3) * 0.22, z + Math.sin(a) * 0.92, {
        vy: this.reduced ? 1 : 2.65, life: 0.54, size: 0.54, size1: 0.12, jit: 0.22, col: MINT, col2: JADE,
      });
    }
  }

  /** A short hot accent at release. Never extends the attack's ground markings. */
  power(x: number, z: number, face: number, look: Look): void {
    const px = x + Math.sin(face) * 0.86, pz = z + Math.cos(face) * 0.86;
    if (!this.reduced && !this.kit.particles.crowded) contact(this.kit, px, pz, face, 1.24, look.tint, false);
    this.spray(px, pz, face, look, false);
  }

  /** Energy leaves the body briefly. The ragdoll still takes the full impulse. */
  spray(x: number, z: number, face: number, look: Look, death: boolean): void {
    const p = this.kit.particles;
    const quiet = this.reduced || p.crowded;
    const n = quiet ? 3 : look.rays;
    for (let i = 0; i < n; i++) {
      const a = face + (death ? TAU * i / n : (i / (n - 1) - 0.5) * 1.9);
      p.emit(x, 1.25, z, { n: quiet ? 2 : death ? 5 : 2, dx: Math.sin(a), dz: Math.cos(a), cone: 0.18,
        spd: look.speed * (quiet ? 0.45 : 1), vy: look.lift, up: 0.45, size: death ? 0.52 : 0.4,
        life: death ? 0.61 : 0.29, drag: 1.7, grav: 3, col: death ? look.main : look.hot, col2: look.deep });
    }
    if (death && !quiet) p.emit(x, 1.2, z, { n: 12, jit: 1.4, vy: 2.6, spd: 1, life: 0.64, size: 0.46, col: look.hot, col2: look.main });
  }
}
