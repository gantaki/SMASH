// Thunder Court. The lab and sudden death use the ordinary floor. The rail, lanterns and
// foundations are one static set. Each drum has its own band so the answering side can light up.
import * as THREE from "three";
import { rules } from "@smash/content";
import { arenaOf, arenaOutline, type MatchState } from "@smash/sim";
import { arenaTexture } from "../arenaLook.ts";
import { masonryBox } from "../ArenaWalls.ts";
import { StaticSet } from "../kit/StaticSet.ts";
import { cylinderInMetres, drawnPaint, fixtureFace } from "../kit/drawn.ts";
import { ENV_INK, inkMaterial, toon } from "../toon.ts";
import { rand, rgb } from "../gfx.ts";
import type { Particles } from "../Particles.ts";
import { FixtureGauge } from "../FixtureGauge.ts";
import { ZONE } from "../zone.ts";

const GOLD = 0xe6a349;
const BRASS = 0x895025;
const DARK = 0x2a2330;
const SLATE = 0x3b465d;
const SIDES = [-1, 1] as const;

function stoneMap(id: "masonry" | "basalt"): THREE.MeshToonMaterial {
  const m = toon(0xffffff, arenaTexture(id, THREE.RepeatWrapping));
  m.vertexColors = true;
  return m;
}

/** Each part has its colour in its vertices. Brick courses always have the same height. */
function parts(set: StaticSet) {
  // Brushed metal carries each part's enamel or brass tint in the existing batch.
  const paint = drawnPaint("steel");
  paint.color.setRGB(3.05, 3.6, 3.92);
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, mat = paint, cast = true, ry = 0): void {
    const geo = masonryBox(w, h, d, mat === paint ? 2.1 : 2.8);
    set.place(mat, geo, { x, y, z, ry }, { color, cast, ink: cast });
    geo.dispose();
  }
  function ring(x: number, y: number, z: number, r: number, h: number, color: number, top = r, sides = 8, mat = paint): void {
    const geo = new THREE.CylinderGeometry(top, r, h, sides);
    if (mat === paint) cylinderInMetres(geo, 2.1);
    set.place(mat, geo, { x, y, z, ry: Math.PI / sides }, { color, cast: mat === paint });
    geo.dispose();
  }
  return { box, ring, paint };
}

export function buildTempleWall(group: THREE.Group, w: number, d: number, h: number): void {
  const set = new StaticSet();
  const { box, paint } = parts(set);
  const brick = stoneMap("masonry");
  box(0, 0.2, 0, w + 0.24, 0.4, d + 0.26, DARK);
  box(0, h / 2, 0, w, h - 0.26, d, 0xb6cce2, brick);
  box(0, 0.48, 0, w + 0.06, 0.11, d + 0.1, BRASS);
  box(0, h - 0.13, 0, w + 0.18, 0.27, d + 0.18, DARK);
  for (const side of SIDES) {
    const x = (w / 2 - 0.44) * side;
    box(0, h + 0.04, d * 0.52 * side, w + 0.04, 0.09, 0.095, GOLD);
    box(x, h / 2, 0, 0.88, h, d + 0.18, SLATE);
    box(x, h - 0.03, 0, 1.04, 0.2, d + 0.3, BRASS);
    box(x, h + 0.14, 0, 1.12, 0.16, d + 0.38, GOLD);
    box(x, h + 0.24, 0, 0.92, 0.07, d + 0.16, DARK);
    box(x, h + 0.31, 0, 0.49, 0.1, 0.49, GOLD, paint, true, Math.PI / 4);
  }
  const step = (w - 1.82) / 5;
  for (let j = -2; j <= 2; j++) box(j * step, h + 0.04, 0, step - 0.035, 0.17, d - 0.17, 0xdbebf5, brick);
  group.add(set.build());
}

export function buildDrum(group: THREE.Group, radius: number): THREE.MeshToonMaterial {
  const set = new StaticSet();
  const { ring } = parts(set);
  const band = toon(0xffffff, null, "thing", false);
  band.vertexColors = true;
  band.emissive.set(0xff276e);
  ring(0, 0.13, 0, radius * 1.08, 0.26, DARK, radius, 24);
  ring(0, 0.29, 0, radius, 0.1, GOLD, radius, 24);
  ring(0, 0.61, 0, radius * 0.97, 0.57, 0xab1548, radius * 0.97, 24);
  ring(0, 0.64, 0, radius, 0.26, 0xffffff, radius, 24, band);
  ring(0, 0.93, 0, radius * 1.04, 0.21, 0x542736, radius, 24);
  ring(0, 1.06, 0, radius, 0.08, GOLD, radius, 24);
  ring(0, 1.12, 0, radius * 0.95, 0.08, 0xffffff, radius * 0.95, 24, band);
  // Keep the painted skin below the bolt and the independent cooldown gauge.
  const hide = fixtureFace("hide");
  const r = radius * 0.76;
  set.place(toon(0xffffff, arenaTexture("fixtures")), hide, { y: 1.2, sx: r, sz: r }, { cast: false });
  hide.dispose();
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    ring(Math.sin(a) * radius * 0.85, 1.18, Math.cos(a) * radius * 0.85, 0.052, 0.05, 0xffdc92, 0.052, 6);
  }
  const bolt = new THREE.Shape();
  bolt.moveTo(-0.53, -0.09);
  bolt.lineTo(0.19, 0.83);
  bolt.lineTo(0.08, 0.13);
  bolt.lineTo(0.57, 0.13);
  bolt.lineTo(-0.27, -0.81);
  bolt.lineTo(-0.09, -0.09);
  const face = new THREE.ShapeGeometry(bolt);
  set.place(band, face, { rx: -Math.PI / 2, y: 1.21 }, { cast: false });
  face.dispose();
  group.add(set.build());
  return band;
}

/** Billboard all the warm pools of light in one draw. No per-lantern lights or shadow passes. */
function lanterns(out: number, sides: number): THREE.Group {
  const set = new StaticSet();
  const { box, ring, paint } = parts(set);
  const brick = stoneMap("masonry");
  const basalt = stoneMap("basalt");
  const glass = toon(0xffd778);
  glass.emissive.set(0xffad42);
  const tiles = drawnPaint("roof-tiles");
  tiles.color.setRGB(1.55, 3.6, 5.3);
  const size = out + 0.5;
  const half = size * Math.tan(Math.PI / sides);
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.ShaderMaterial({
    uniforms: { limit: ZONE.uVoidR },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float limit;
      varying vec2 v;
      void main() {
        v = uv - 0.5;
        vec4 center = instanceMatrix[3];
        vec4 mv = modelViewMatrix * center;
        mv.z += 0.8;
        if (length(center.xz) < limit) mv.xy += position.xy;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec2 v;
      void main() {
        float f = max(0., 1. - length(v) * 2.);
        gl_FragColor = vec4(1., .47, .12, f*f*f);
      }`,
  }), sides * 3);
  for (let i = 0; i < sides; i++) {
    const a = i * 2 * Math.PI / sides;
    set.base = new THREE.Matrix4().makeRotationY(a).setPosition(size * Math.sin(a), 0, size * Math.cos(a));
    box(0, -2.18, 0, 2 * half + 0.4, 4.2, 1.1, 0xa59ca9, basalt, false);
    box(0, -0.48, 0, 2 * half + 0.5, 0.85, 1.32, 0xd9bfad, brick, false);
    box(0, -0.96, 0, 2 * half + 0.5, 0.17, 1.23, BRASS, paint, false);
    const entrance = i === 0 || i === sides / 2;
    if (entrance) {
      for (const s of SIDES) box(s * (half + 1.8) / 2, .16, 0, half - 1.61, .36, 1, SLATE);
    } else {
      box(0, .16, 0, 2 * half + .38, .36, 1, SLATE);
    }
    const step = half / 3.5;
    for (let j = -3; j <= 3; j++) {
      box(j * step, -4.13, 0, step - 0.04, 1.8 + Math.sin(j * 36 + i) * 0.55, 0.86, 0x756e84, basalt, false);
      if (entrance && j === 0) continue;
      box(j * step, 0.405, 0, step - 0.04, 0.16, 1.03, 0xe5d6c5, brick);
      box(j * step, 0.74, 0, 0.18, 0.6, 0.19, 0x902721);
    }
    // Close the two handrails against the jambs. The doors keep the entire
    // collision boundary legible, even when seen from inside the court.
    const span = entrance ? half - 1.78 : half;
    for (const s of SIDES) {
      const x = s * (half - span / 2);
      box(x, 0.62, 0, span, 0.12, 0.2, BRASS);
      box(x, 1.07, 0, span, 0.22, 0.32, 0xc53421);
      box(x, 1.2, 0, span, 0.06, 0.35, 0xa93427);
      box(x, 1.23, 0, span, 0.05, 0.052, GOLD);
      if (!entrance) continue;
      const post = s * 1.8;
      box(post, 1.35, 0, .42, 2.7, .76, 0x912b21);
      box(post, .33, 0, .68, .76, .95, SLATE, brick);
      for (const y of [.72, 2.26]) box(post, y, 0, .56, .14, .91, GOLD);
      box(s * .81, 1.32, 0, 1.58, 2.32, .36, 0x8d221c);
      for (const face of SIDES) {
        for (const y of [.56, 1.96]) box(s * .81, y, face * .21, 1.56, .12, .09, BRASS);
        box(s * .1, 1.23, face * .21, .08, 2.22, .08, GOLD);
        box(s * .36, 1.2, face * .24, .28, .32, .1, GOLD, paint, true, .24);
      }
      ring(s * 2.28, 1.67, .32, .28, .64, 0xffcb6e, .28, 8, glass);
      for (const y of [1.31, 2.04]) ring(s * 2.28, y, .32, .33, .12, BRASS);
      box(s * 2.28, 2.23, .32, .07, .36, .07, BRASS);
    }
    if (entrance) {
      box(0, -.08, .92, 4.1, .36, 1.26, 0xd9bfad, brick, false);
      box(0, .08, .52, 3.32, .12, .88, 0xcd924c, paint, false);
      box(0, 2.46, 0, 5.18, .27, .86, 0xb13723);
      box(0, 2.63, 0, 5.34, .1, 1.55, GOLD);
      for (const s of SIDES) {
        const roof = masonryBox(5.32, .16, .97, 2.5);
        set.place(tiles, roof, {y: 2.92, z: s * .4, rx: s * .43}, {color: 0x7486ac, ink: true});
        roof.dispose();
      }
      box(0, 3.18, 0, 5.07, .09, .27, GOLD);
      for (const s of SIDES) ring(s * 2.49, 3.23, 0, .16, .49, GOLD, .03);
    }
    for (const [j, x] of [-2 * step, 2 * step, half].entries()) {
      const k = j === 2 ? 1.24 : 1;
      box(x, 0.55, 0, 1.1 * k, 1.1, 1.1 * k, 0x474352, basalt);
      ring(x, 1.2, 0, 0.66 * k, 0.25, BRASS, 0.55 * k);
      ring(x, 1.38, 0, 0.59 * k, 0.12, GOLD);
      ring(x, 1.76, 0, 0.43 * k, 0.7, 0xffffff, 0.43 * k, 8, glass);
      for (const dx of SIDES) for (const dz of SIDES) box(x + dx * 0.3 * k, 1.76, dz * 0.3 * k, 0.075, 0.76, 0.075, BRASS);
      ring(x, 2.2, 0, 0.64 * k, 0.23, DARK, 0.4 * k);
      ring(x, 2.36, 0, 0.43 * k, 0.16, GOLD, 0.15 * k);
      ring(x, 2.55, 0, 0.1, 0.22, GOLD, 0.02);
      halo.setMatrixAt(i * 3 + j, new THREE.Matrix4().makeTranslation(x, 1.7, 0).premultiply(set.base));
    }
  }
  const group = set.build(inkMaterial(ENV_INK));
  group.add(halo);
  return group;
}

const DUST = rgb(0xc8925e);
const ASH = rgb(0x563631);

/** The warning stays on the answering drum. Only the moving crest touches the floor. */
export class ThunderCourt {
  readonly group: THREE.Group;
  private readonly phase = { value: 0 };
  private readonly wave: THREE.Mesh;
  private readonly reach: number;
  private readonly gauges: FixtureGauge[] = [];

  constructor(state: MatchState, private readonly reducedMotion: boolean) {
    const shape = arenaOutline(state);
    if (shape.kind !== "polygon") throw new Error("Thunder Court needs a polygon");
    this.group = lanterns(shape.apothem, shape.sides);
    this.reach = arenaOf(state).echo!.reach;
    for (const drum of arenaOf(state).obstacles) {
      if (drum.kind !== "bumper") continue;
      const r = drum.radius!;
      const gauge = new FixtureGauge(r * .63, r * .75, 0xff2363);
      gauge.position.set(drum.x, 1.225, drum.z);
      this.group.add(gauge);
      this.gauges.push(gauge);
    }
    const edge = rules.echo.halfWidth;
    const mat = new THREE.ShaderMaterial({
      uniforms: { phase: this.phase, edge: { value: edge } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 v;
        void main() {
          v = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 v;
        uniform float phase, edge;
        void main() {
          float z = v.y / edge;
          float q = -v.x - .47 * z * z;
          float rim = exp(-abs(q) * 16.) + .45 * exp(-abs(q) * 3.);
          float ripples = abs(q - .38 - .07 * sin(12. * z + 23. * phase) - .04 * sin(35. * z));
          float wake = smoothstep(0., .12, q) * exp(-2. * abs(q));
          float fade = (1. - smoothstep(.88, 1.06, abs(z))) * (1. - smoothstep(1., 1.16, phase));
          vec3 gold = vec3(1., .57, .16) * (rim + .56 * wake + .45 * exp(-22. * ripples));
          gl_FragColor = vec4(gold + vec3(.24, .38, .55) * exp(-abs(q) * 24.), fade);
        }`,
    });
    this.wave = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.14 * edge).rotateX(-Math.PI / 2), mat);
    this.wave.position.y = 0.035;
    this.wave.visible = false;
    this.group.add(this.wave);
  }

  update(state: MatchState, dt: number, particles: Particles, economy: boolean): void {
    const echo = state.echo;
    const cfg = rules.echo;
    for (const gauge of this.gauges) {
      gauge.visible = !state.training.lab;
      gauge.material.color.setHex(echo ? 0x66314a : 0xff2363);
      gauge.fill(echo ? 1 - (state.roundTime - echo.at) / cfg.cooldown : 1);
    }
    const phase = echo ? (state.roundTime - echo.at - cfg.warn) / cfg.travel : -1;
    this.wave.visible = phase >= 0 && phase < 1.16;
    if (!echo || !this.wave.visible) return;
    this.phase.value = phase;
    const x = echo.dir * this.reach * (2 * Math.min(phase, 1) - 1);
    this.wave.position.x = x;
    this.wave.scale.x = echo.dir;
    if (phase >= 1 || this.reducedMotion || economy || particles.crowded) return;
    const n = Math.floor(115 * dt + Math.random());
    for (let i = 0; i < n; i++) {
      const z = rand(-cfg.halfWidth, cfg.halfWidth);
      particles.emit(x - echo.dir * rand(.3, 1.3), .12, z, {
        dx: echo.dir, dz: 0, spd: 2.4, cone: .35, vy: 1.5, up: .6, grav: 5,
        life: .32, size: .38, size1: .1, col: DUST, col2: ASH,
      });
    }
  }

  tint(mat: THREE.MeshToonMaterial, x: number, state: MatchState): void {
    const echo = state.echo;
    const age = echo ? state.roundTime - echo.at : 0;
    const answering = echo && x * echo.dir < 0;
    if (answering && age < rules.echo.warn) {
      const k = age / rules.echo.warn;
      const pulse = this.reducedMotion ? 0 : .46 * Math.sin(2 * Math.PI * (2 * k + k * k));
      mat.color.set(0xffa535);
      mat.emissive.set(0xffac24);
      mat.emissiveIntensity = .65 + k * 1.1 + pulse;
      return;
    }
    const flash = echo ? Math.max(0, 1 - (age - (answering ? rules.echo.warn : 0)) / .19) : 0;
    mat.color.set(echo ? 0x69374b : 0xdc1854);
    mat.emissive.set(flash && answering ? 0xffd46b : 0xff2879);
    mat.emissiveIntensity = echo ? .08 + 2.5 * flash : .7;
  }
}
