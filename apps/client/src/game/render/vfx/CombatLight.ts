// Short combat cues shared by the playable roster. The profile describes the way light
// leaves a champion. Shape, colour and speed belong to the hero, never to its team.
import * as THREE from "three";
import { exBaseOf, getChampion, type ChampionId } from "@smash/content";
import type { SimEvent } from "@smash/sim";
import { G, TAU, rgb, type RGB } from "../gfx.ts";
import { directContact, type Strike } from "../impactMotion.ts";
import { response } from "./Responses.ts";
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
  varga: style("varga", 5, 4.6, 1.1),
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

// Duration covers the approach to the peak pose. Its return is deliberately free of light.
const accents = {
  bash:      { level: 2, radius: 1.54, time: 0.16, sparks: 11, speed: 8 },
  repulse:   { level: 2, radius: 1.58, time: 0.22, sparks: 9, speed: 6 },
  tether:    { level: 1, radius: 1.19, time: 0.18, sparks: 5, speed: 4 },
  snare:     { level: 1, radius: 1.34, time: 0.19, sparks: 6, speed: 3 },
  echo:      { level: 1, radius: 1.25, time: 0.25, sparks: 5, speed: 2 },
  companion: { level: 1, radius: 1.02, time: 0.13, sparks: 5, speed: 4 },
  guard:    { level: 0, radius: 0.95, time: 0.22,  sparks: 7,  speed: 3 },
  light:    { level: 1, radius: 0.87, time: 0.115, sparks: 7,  speed: 4 },
  pulse:    { level: 2, radius: 1.06, time: 0.135, sparks: 7,  speed: 5 },
  heavy:    { level: 2, radius: 1.48, time: 0.19,  sparks: 11, speed: 7 },
  ultimate: { level: 3, radius: 2.12, time: 0.265, sparks: 16, speed: 9 },
} as const;

const forms: Partial<Record<Strike, number>> = { bash: 1, repulse: 2, tether: 3, snare: 4, echo: 5, companion: 6 };

// A compact flare and a ripple use the same ground-parallel disc. +z points to the
// incoming hit. Attenuate the paving a little under the light to retain its colour.
const CONTACT = /* glsl */ `
uniform vec3 uTint;
uniform float uAge, uShield, uLevel, uRadial, uForm, uEX, uLeak;
varying vec3 vP;
float streak(float d, float width) { return 1.0 - smoothstep(width * .22, width, abs(d)); }
// Taper both ends. The inner tip slides out with the hit, clearing the pose underneath.
float shard(vec2 p, vec2 axis, float start, float end, float width) {
  float d = dot(p, axis);
  float h = abs(dot(p, vec2(-axis.y, axis.x)));
  float k = clamp((d - start) / (end - start), 0., 1.);
  return smoothstep(start,start+.10,d) * (1.-smoothstep(end-.11,end,d))
    * (1.-smoothstep(.005,width*(1.-.76*k)+.012,h));
}
void main() {
  vec2 p = vP.xz;
  float r = length(p);
  float energy;
  if (uShield > 0.5) {
    float spread = 1.0 - (1.0 - uAge) * (1.0 - uAge);
    float d = abs(r - 0.59 - 0.25 * spread);
    float side = uRadial > .5 ? 1. : smoothstep(0.9 - 0.64 * spread, 0.99, p.y / max(r, 0.001));
    if (uLeak > .5) side *= smoothstep(.08,.22,abs(p.x));
    energy = side * (0.67 * (1.0 - smoothstep(0.0, 0.075, d)) + 0.36 * (1.0 - smoothstep(0.0, 0.16, d)));
  } else if (uLevel > 0.5) {
    float t = uAge;
    float sweep = 1.0 - (1.0-t)*(1.0-t);
    float hot = 1.0 - smoothstep(.0,.43,t);
    float core = 1.0 - smoothstep(.03,.32+hot*.08,r);
    float cut = 1.0 - smoothstep(.0,1.0,abs(p.x)*5.5+abs(p.y)*1.16);
    float edge = 1.0 - smoothstep(.0,1.0,abs(p.y)*6.5+abs(p.x)*1.52);
    energy = (core*.57 + max(cut,edge)*.94) * (.26+.92*hot);
    if (uForm > .5) {
      // Local +Y faces the source. A flat shield edge, outward pressure, two hooks pulling
      // back, closing jaws at the ankles, two fading sound waves and a companion's claw.
      float x = abs(p.x);
      float y = p.y;
      float shape;
      if (uForm < 1.5) {
        shape = streak(y+.46*sweep-.32*x*x,.11-.06*t)*(1.-smoothstep(.46,.92,x));
        shape += .7*shard(vec2(x,y),vec2(.67,-.74),.13+.37*sweep,.9,.058);
      } else if (uForm < 2.5) {
        shape = streak(r-.22-.65*sweep,.096-.045*t)*(.36+.7*smoothstep(-.1,.56,-y));
      } else if (uForm < 3.5) {
        shape = streak(x-.09-.33*abs(y-.53*sweep),.068)*(1.-smoothstep(.23,.61,abs(y-.53*sweep)));
      } else if (uForm < 4.5) {
        shape = streak(x-.16-.49*(1.-sweep)-.55*abs(y),.085)*(1.-smoothstep(.30,.66,abs(y)));
      } else if (uForm < 5.5) {
        shape = (.46+.54*smoothstep(.1,.62,x))*(streak(r-.18-.63*t,.061)+.72*streak(r-.42-.56*t,.048));
      } else {
        shape = shard(vec2(x,y),vec2(.37,.93),.04+.29*sweep,.78,.072);
      }
      energy = .65*core*hot + 1.37*shape*(1.-.5*t);
    } else if (uLevel > 2.5) {
      // Uneven slivers, with the longest ones on the incoming side. Keep the spine clear for radial hits.
      float a = .16 + .54*sweep;
      float rays = shard(p,vec2(.81,.59),a,.98,.085) + shard(p,vec2(-.68,.73),a,.92,.073)
        + shard(p,vec2(.95,.31),a*.94,.79,.041) + shard(p,vec2(-.98,.20),a,.96,.061)
        + shard(p,vec2(-.81,-.59),a,.86,.045) + shard(p,vec2(.56,-.83),a,.95,.058)
        + shard(p,vec2(.89,-.46),a*.82,.74,.048);
      energy = .75*energy*hot + rays*(1.24-.32*t);
      if (uRadial > .5) energy *= smoothstep(.22,.49,r);
    } else if (uLevel > 1.5) {
      float a = .09 + .42*sweep;
      float chips = shard(p,vec2(.75,.66),a,.95,.089) + shard(p,vec2(-.89,.46),a,.84,.062);
      float side = smoothstep(.48,.96,p.y/max(.001,r));
      float shoulder = streak(r-.24-.4*sweep,.072-.04*t)*side;
      energy += (chips*1.2+shoulder*.9)*(1.-.38*t);
    }
    float fade = (1.-t*t)*(1.-smoothstep(.91,1.,r));
    // Carry the two gold corners from an EX wind-up through to contact.
    float gold = 0.;
    if (uEX > .5) {
      gold = streak(abs(p.x)-.69-.11*sweep+.68*abs(p.y),.07)*(1.-smoothstep(.14,.31,abs(p.y)));
      energy = max(energy, gold);
    }
    float ink = smoothstep(.04,.53,energy);
    vec3 hue = mix(uTint*.19,uTint,smoothstep(.16,.56,energy));
    vec3 colour = mix(hue, vec3(1.,.97,.79), smoothstep(.56,1.42,energy));
    gl_FragColor = vec4(mix(colour,vec3(1.,.57,.06),gold),ink*fade);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= (ink+.29*energy)*fade;
    return;
  } else {
    float ray = min(abs(p.x) * 5.0 + abs(p.y), abs(p.y) * 6.0 + abs(p.x) * 1.5);
    energy = 0.78 * (1.0 - smoothstep(0.0, 1.0, ray)) + 0.48 * (1.0 - smoothstep(0.0, 0.52, r));
  }
  float a = energy * (1.0 - uAge * uAge);
  gl_FragColor = vec4(mix(uTint, vec3(1.0), smoothstep(0.52, 1.18, energy)), 0.52 * a);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= a;
}`;

export function contact(kit: Kit, x: number, z: number, face: number, radius: number, tint: THREE.Color, shield: boolean, kind?: Strike, radial = false, ex = false, leak = false): void {
  const accent = kind && accents[kind];
  const mat = shader(CONTACT, {
    uTint: { value: tint }, uAge: { value: 0 }, uShield: { value: shield ? 1 : 0 },
    uLeak: { value: +leak }, uForm: { value: kind ? forms[kind] ?? 0 : 0 }, uEX: { value: +ex },
    uLevel: { value: accent?.level ?? 0 }, uRadial: { value: +radial },
  }, { transparent: true });
  mat.premultipliedAlpha = true;
  const m = new THREE.Mesh(G.circle, mat);
  m.position.set(x, kind === "snare" ? 0.22 : radial ? 1.98 : kind && !shield ? 1.6 : 1.35, z);
  m.rotation.y = face;
  m.renderOrder = 6;
  kit.fade(m, [mat], accent?.time ?? (shield ? 0.22 : 0.135), (k) => {
    mat.uniforms.uAge!.value = k;
    m.scale.setScalar(radius * (shield || (accent && accent.level >= 2) ? 1 : 1 - 0.42 * k));
  });
}

type Damage = Extract<SimEvent, { t: "damage" }>;

export class CombatLight {
  private readonly hits = new Map<number, { until: number; level: number }>();
  private readonly blocks = new Map<number, number>();
  private readonly heals = new Map<number, number>();
  private readonly rescues = new Map<number, number>();
  private readonly cleanses = new Map<number, number>();
  private readonly buffs = new Map<number, number>();

  constructor(private readonly kit: Kit, private readonly reduced: boolean) {}

  clear(): void {
    this.hits.clear();
    this.blocks.clear();
    this.heals.clear();
    this.rescues.clear();
    this.cleanses.clear();
    this.buffs.clear();
  }

  private ready(times: Map<number, number>, id: number, interval: number): boolean {
    const now = this.kit.time;
    if (now < (times.get(id) ?? -Infinity)) return false;
    times.set(id, now + interval);
    return true;
  }

  /** A volley reads as one contact. A prison bubble is a separate effect. */
  hit(e: Damage, radius: number, dir: { dx: number; dz: number } | null, look?: Look, kind = directContact(e), priority = false): void {
    if (e.targetKind !== "champion" || e.dot || !dir || !kind) return;
    const shield = e.absorbed > (e.bubbleAbsorbed ?? 0) || (kind === "guard" && e.reduced > 0);
    if (!shield && e.amount <= 0) return;
    const { dx, dz } = dir;
    const radial = !dx && !dz;
    const leak = shield && e.amount > 0;
    const accent = accents[shield && !leak ? "guard" : kind];
    if (shield) {
      if (!this.ready(this.blocks, e.target, 0.105)) return;
    } else {
      const prev = this.hits.get(e.target);
      if (prev && this.kit.time < prev.until && prev.level >= accent.level) return;
      this.hits.set(e.target, { until: this.kit.time + 0.105, level: accent.level });
    }
    const centered = kind === "snare" || kind === "echo" || kind === "repulse";
    const x = centered ? e.x : e.x - dx * radius, z = centered ? e.z : e.z - dz * radius;
    const ex = !!exBaseOf(e.abilityId ?? e.impactId ?? "");
    const p = this.kit.particles;
    const quiet = this.reduced || p.crowded;
    if (!quiet || (priority && !this.reduced)) {
      contact(this.kit, shield ? e.x : x, shield ? e.z : z, radial ? 0 : Math.atan2(-dx, -dz),
        shield ? radius + accent.radius : accent.radius * (ex ? 1.15 : 1), shield ? GUARD : look?.tint ?? GUARD,
        shield, shield ? "guard" : kind, radial, ex, leak);
      if (leak && accent.level >= 2) {
        contact(this.kit, x, z, Math.atan2(-dx, -dz), accent.radius, look?.tint ?? GUARD, false, kind, radial, ex);
      }
    }
    // A sparse ricochet back toward the source, then a short spray through the target on strong blows.
    const exit = quiet || radial ? 0 : leak ? 3 : shield ? 0 : kind === "ultimate" ? 7 : kind === "heavy" || kind === "bash" ? 4 : 0;
    p.emit(x, kind === "snare" ? 0.26 : 1.35, z, { signal: true, n: quiet ? 3 : accent.sparks - exit, dx: -dx, dz: -dz, spd: quiet ? 2.5 : accent.speed,
      up: look?.lift ?? 0.52, cone: radial ? Math.PI : 0.75, life: accent.time + 0.045, size: 0.29, size1: 0.035,
      drag: 3, col: shield ? PEARL : look?.hot ?? PEARL, col2: shield ? SKY : look?.main ?? PEARL });
    if (exit) p.emit(e.x, 1.3, e.z, { signal: true, n: exit, dx, dz, spd: accent.speed * 1.28, up: 1.15, cone: 0.54,
      life: accent.time, size: 0.38, size1: 0.025, drag: 3.5, col: look?.hot ?? PEARL, col2: look?.deep ?? PEARL });
  }

  block(id: number, x: number, z: number, face: number, radius: number): void {
    if (this.reduced || !this.ready(this.blocks, id, 0.105)) return;
    contact(this.kit, x, z, face, radius + 0.78, GUARD, true, "guard");
  }

  shieldBreak(x: number, z: number): void {
    if (!this.reduced) response(this.kit, "break", x, z);
    this.kit.particles.emit(x, 1.12, z, { n: this.reduced ? 3 : 9, signal: true, spd: 5, vy: 1.6, grav: 9,
      jit: 1.2, drag: 2, life: 0.35, size: 0.24, col: PEARL, col2: SKY });
  }

  counter(x: number, z: number, face: number): void {
    if (!this.reduced) response(this.kit, "counter", x, z, face);
  }

  support(kind: "cleanse" | "buff", id: number, x: number, z: number): void {
    const clean = kind === "cleanse";
    const now = this.kit.time;
    if (!clean && (this.kit.particles.crowded || now < (this.cleanses.get(id) ?? 0))) return;
    if (!this.ready(clean ? this.cleanses : this.buffs, id, clean ? 0.22 : 0.85)) return;
    if (!this.reduced) response(this.kit, kind, x, z);
    if (clean) this.kit.particles.emit(x, 0.32, z, { n: this.reduced ? 3 : 9, signal: true, spd: 2.4, vy: 4.2,
      jit: 1.35, drag: 1.8, life: 0.39, size: 0.24, col: PEARL, col2: SKY });
  }

  heal(id: number, x: number, z: number, amount: number, low = false): void {
    const p = this.kit.particles;
    const rescue = amount >= 24 || (low && amount >= 8);
    if (amount <= 0 || !this.ready(rescue ? this.rescues : this.heals, id, 0.24)) return;
    if (rescue) this.heals.set(id, this.kit.time + 0.24);
    const quiet = this.reduced || p.crowded;
    if (!this.reduced && (rescue || (amount >= 5 && !quiet))) response(this.kit, rescue ? "rescue" : "heal", x, z);
    const n = quiet ? 4 : amount < 5 ? 6 : rescue ? 16 : 12;
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n;
      p.emit(x + Math.cos(a) * 0.92, 0.42 + (i % 3) * 0.22, z + Math.sin(a) * 0.92, {
        dx: -Math.cos(a), dz: -Math.sin(a), spd: this.reduced ? 0 : 1.55, cone: 0.12, signal: rescue,
        vy: this.reduced ? 1 : rescue ? 3.8 : 2.65, life: 0.54, size: amount < 5 ? 0.28 : 0.46, size1: 0.12, jit: 0.22, col: MINT, col2: JADE,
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
