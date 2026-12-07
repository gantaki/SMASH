// Where each team may walk in the countdown (rules.spawnZone, docs/GAME_DESIGN.md §2 "Match flow"): a pen against its own
// wall, closed by a barrier of light standing on the zone's edge, in the team's colour (the viewer's side ally, the
// other foe), and a faint wash on the floor inside it. The barrier rises out of the floor with the countdown, breathes
// once on each of its seconds and sinks back into the floor on "Fight!". Presentation only: the zone is the sim's
// `spawnZoneOf`, and the sim holds the champions to it.
//
// One strip a team, built once per arena; the shader does the rest (a soft glow fading up from a bright foot, a slow
// rising flow of noise pinned to the barrier, and no edge at the top: it thins out there through that same noise, so
// wisps of it rise off and dissolve). A few motes drift up from it on the shared particle cloud. Light, no texture,
// no flicker.

import * as THREE from "three";
import { arenaShape, spawnZoneOf, wallDistance, type MatchState } from "@smash/sim";
import { ALLY, FOE, basic, rgb, type RGB } from "./gfx.ts";
import type { Particles } from "./Particles.ts";

/** The barrier's height, meters. */
const HEIGHT = 2.8;
/** How high over the floor the wash lies (under the dais's edge, over the paving). */
const LIFT = 0.03;
/** How bright the wash is when shown. */
const WASH_OPACITY = 0.07;
/** How fast the barrier rises and sinks (per second: a rise of 0.4 s, a fall of 0.25 s). */
const RISE = 2.5;
const FALL = 4;
/** Meters along the barrier, where it meets the wall, over which it fades out. */
const END_FADE = 0.6;
/** Steps a meter along the arc, to find where it meets the wall. */
const STEPS_PER_METER = 6;
/** Columns of the strip, meters apart. */
const COLUMN = 0.25;
/** How fast a countdown second's breath fades (per second). */
const BREATH = 5;
/** Motes drifting up off the barrier: how many a second for each meter of it, and how many burst off it on "Fight!". */
const MOTES_PER_METER = 2;
const FIGHT_MOTES_PER_METER = 3;
/** A mote's size: most are small, a few as big as this (meters). */
const MOTE_SIZE = 0.26;
/** How far toward white a mote's colour is lifted at its birth, so it reads over the barrier's own light. */
const MOTE_LIFT = 0.45;

const VERT = /* glsl */ `
attribute vec2 aUv;
attribute float aEnd;
uniform float uRise;
varying vec2 vUv;
varying float vEnd;
void main() {
  vUv = aUv;
  vEnd = aEnd;
  vec3 p = vec3(position.x, aUv.y * ${HEIGHT.toFixed(2)} * uRise, position.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime, uA, uPulse;
varying vec2 vUv;
varying float vEnd;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
void main(){
  float h=vUv.y;
  float y=h*${HEIGHT.toFixed(2)};
  // A slow flow rising up the barrier, pinned to it (it moves only upward, as a whole: no shimmer).
  vec2 q=vec2(vUv.x*0.8, y*0.9-uTime*0.45);
  float n=0.65*n2(q)+0.35*n2(q*2.1+vec2(3.7,1.3));
  // Broader and slower, for where the top thins out: tongues of it reach higher than others and drift along.
  float m=n2(vec2(vUv.x*0.45+uTime*0.06, y*0.5-uTime*0.3));
  float body=mix(0.35,1.0,pow(1.0-h,1.2));
  float foot=exp(-y*10.0);
  // No edge at the top: the alpha runs out over the upper half, sooner where the noise is thin.
  float fade=1.0-smoothstep(0.35+0.25*m, 1.0, h+(0.5-n)*0.3);
  float a=body*(0.28+0.75*n)*fade+foot*0.9;
  a*=1.0+uPulse*0.7;
  a*=smoothstep(0.0,${END_FADE.toFixed(2)},vEnd)*uA;
  vec3 c=mix(uColor,vec3(1.0),clamp(foot*0.45+uPulse*0.1,0.0,1.0));
  gl_FragColor=vec4(c,1.0);
  #include <colorspace_fragment>
  // Premultiplied: the light is added, and a little of what is behind is taken away, so the team's colour holds on a
  // bright floor instead of washing out to white.
  gl_FragColor=vec4(gl_FragColor.rgb*a*0.8,clamp(a*0.45,0.0,0.6));
}`;

interface Pen {
  barrier: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  wash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** The motes' colour (lifted toward white at birth, the team's own as they fade), and the barrier's foot: points along it, a column apart (empty where there is no pen). */
  col: RGB;
  hot: RGB;
  foot: number[];
  /** Motes owed, carried from frame to frame; whether the burst on "Fight!" is still to come. */
  owed: number;
  armed: boolean;
}

export class SpawnZoneView {
  readonly group = new THREE.Group();
  /** The viewer's side first, then the other. */
  private readonly pens: Pen[];
  private readonly time = { value: 0 };
  private readonly rise = { value: 0 };
  private readonly alpha = { value: 0 };
  private readonly pulse = { value: 0 };
  private key = "";
  private level = 0;

  constructor(
    private readonly viewerTeam: 0 | 1,
    private readonly particles: Particles,
  ) {
    this.pens = [ALLY, FOE].map((color) => {
      // Built in the constructor and kept in the scene hidden: the scene's warm-up compiles them (vfx/warm.ts warmHidden).
      const material = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uColor: { value: new THREE.Color(color) }, uTime: this.time, uRise: this.rise, uA: this.alpha, uPulse: this.pulse },
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        side: THREE.DoubleSide,
      });
      const barrier = new THREE.Mesh(new THREE.BufferGeometry(), material);
      // The same material as the dais's edge (Objectives.ts): its program is compiled before the fight either way.
      const wash = new THREE.Mesh(new THREE.BufferGeometry(), basic(color, 0, true));
      wash.position.y = LIFT - 0.005;
      wash.renderOrder = -1;
      barrier.frustumCulled = false;
      this.group.add(wash, barrier);
      return { barrier, wash, col: rgb(color), hot: rgb(color).map((c) => c + (1 - c) * MOTE_LIFT) as RGB, foot: [], owed: 0, armed: false };
    });
    this.group.visible = false;
  }

  /** `shown`: false behind the menu (the demo's orbiting camera), where there is nobody's pen to show. */
  update(state: MatchState, dt: number, shown: boolean): void {
    const on = shown && state.phase === "countdown" && state.config.mode !== "training";
    this.level = Math.max(0, Math.min(1, this.level + (on ? RISE : -FALL) * dt));
    this.group.visible = this.level > 0;
    if (!this.group.visible) return;
    this.build(state);
    // Motes rise off it while it stands, and a burst flies off it as it falls on "Fight!".
    for (const p of this.pens) {
      const length = (p.foot.length / 2) * COLUMN;
      if (length <= 0) continue;
      if (on) {
        p.armed = true;
        // Capped at a quarter second's worth: a long frame (a tab coming back) does not dump a cloud of them at once.
        const rate = length * MOTES_PER_METER;
        p.owed = Math.min(p.owed + rate * dt * this.level, rate * 0.25);
        for (; p.owed >= 1; p.owed--) this.mote(p, false);
      } else if (p.armed) {
        p.armed = false;
        p.owed = 0;
        for (let k = 0; k < length * FIGHT_MOTES_PER_METER; k++) this.mote(p, true);
      }
    }
    this.time.value += dt;
    // Rises easing out; on the way down it sinks the same way, a little brighter as it goes.
    this.rise.value = 1 - (1 - this.level) * (1 - this.level);
    this.alpha.value = this.level;
    // A breath on each of the countdown's seconds (phaseTime counts them down), a flash as it falls on "Fight!".
    const frac = state.phaseTime - Math.floor(state.phaseTime);
    this.pulse.value = on ? (frac > 0 ? Math.exp(-(1 - frac) * BREATH) : 0) : 1 - this.level;
    for (const p of this.pens) p.wash.material.opacity = WASH_OPACITY * this.level;
  }

  /** One mote off a random point of the barrier: drifting up while it stands, flung up as it falls. */
  private mote(p: Pen, falling: boolean): void {
    const i = Math.floor(Math.random() * (p.foot.length / 2)) * 2;
    this.particles.emit(p.foot[i]!, falling ? Math.random() * 0.4 : Math.random() * HEIGHT * 0.7, p.foot[i + 1]!, {
      vy: falling ? 1.6 : 0.55,
      up: 1,
      spd: falling ? 0.6 : 0.25,
      jit: 0.15,
      life: falling ? 0.9 : 1.8,
      // Squared: most are small, a few are big.
      size: MOTE_SIZE * (0.25 + 0.75 * Math.random() ** 2),
      size1: 0.02,
      drag: 0.6,
      col: p.hot,
      col2: p.col,
    });
  }

  /** The geometry follows the arena (its wall and spawns): built once for it. */
  private build(state: MatchState): void {
    const key = state.config.arena ?? "classic";
    if (key === this.key) return;
    this.key = key;
    const teams = [this.viewerTeam, (1 - this.viewerTeam) as 0 | 1];
    teams.forEach((team, i) => {
      const pen = this.pens[i]!;
      const zone = spawnZoneOf(state, team);
      pen.barrier.visible = pen.wash.visible = !!zone;
      pen.foot = [];
      if (!zone) return;
      const shape = arenaShape(state);
      // The arc of the zone's circle that lies inside the arena, as angles round its centre.
      const steps = Math.ceil(Math.PI * 2 * zone.radius * STEPS_PER_METER);
      const inside = (a: number): boolean => wallDistance(shape, zone.x + Math.sin(a) * zone.radius, zone.z + Math.cos(a) * zone.radius).distance > 0.05;
      // Start from the point straight toward the middle (always inside) and walk each way to the wall.
      const toward = Math.atan2(-zone.x, -zone.z);
      const da = (Math.PI * 2) / steps;
      let lo = toward;
      let hi = toward;
      for (let k = 0; k < steps / 2 && inside(lo - da); k++) lo -= da;
      for (let k = 0; k < steps / 2 && inside(hi + da); k++) hi += da;

      // The barrier: a strip standing on the arc, its texture coordinates in meters along it from the middle.
      const r = zone.radius;
      const columns = Math.max(2, Math.ceil(((hi - lo) * r) / COLUMN));
      const pos: number[] = [];
      const uv: number[] = [];
      const end: number[] = [];
      const idx: number[] = [];
      for (let k = 0; k <= columns; k++) {
        const a = lo + ((hi - lo) * k) / columns;
        const x = zone.x + Math.sin(a) * r;
        const z = zone.z + Math.cos(a) * r;
        const s = (a - toward) * r;
        const e = Math.min(a - lo, hi - a) * r;
        pos.push(x, 0, z, x, 0, z);
        // The motes leave it away from its ends, where it has faded.
        if (e > END_FADE) pen.foot.push(x, z);
        uv.push(s, 0, s, 1);
        end.push(e, e);
        if (k < columns) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
      }
      const barrier = new THREE.BufferGeometry();
      barrier.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      barrier.setAttribute("aUv", new THREE.Float32BufferAttribute(uv, 2));
      barrier.setAttribute("aEnd", new THREE.Float32BufferAttribute(end, 1));
      barrier.setIndex(idx);

      // The wash: a fan from the zone's centre (on the wall) to the arc: chords of a convex wall, so all inside it.
      const wash: number[] = [];
      const n = Math.max(8, Math.ceil(((hi - lo) * r) / 0.4));
      for (let k = 0; k < n; k++) {
        const a0 = lo + ((hi - lo) * k) / n;
        const a1 = lo + ((hi - lo) * (k + 1)) / n;
        wash.push(zone.x, 0, zone.z, zone.x + Math.sin(a0) * r, 0, zone.z + Math.cos(a0) * r, zone.x + Math.sin(a1) * r, 0, zone.z + Math.cos(a1) * r);
      }
      pen.barrier.geometry.dispose();
      pen.wash.geometry.dispose();
      pen.barrier.geometry = barrier;
      pen.wash.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(wash, 3));
    });
  }
}
