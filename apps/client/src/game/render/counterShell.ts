// The counter's shell: while a champion stands in a counter (status `counter`, or a Fake Out its own team sees), its
// model turns to a hologram: the body itself goes see-through (ChampionView, HOLO_OPACITY) and is drawn a second time,
// a little swollen, in light added onto it: a rim in the counter's colour (the one signal every counter shares, the
// colour of its COUNTER tag) with a fill, scan lines climbing it and a slow pattern in the champion's own palette
// (Atrax's silk threads, Jana's violet shards; the plates were Grakk's Counter's and the wax running down Tenebra's, kept for a counter to come). Its motes move round
// it (counterAura.ts). A pass of the skinned meshes on the same skeleton, as the ink hull is (toon.ts `addInk`), so it
// bends with every clip.
//
// Only the counter class has it ("counter" in docs/MECHANICS.md "Counters and stances"): a stance that holds (a
// bristle, a veil) shows its own status, never this. Presentation only; drawn, never a light; nothing flickers: the
// pattern moves slowly and evenly (docs/VFX_GUIDE.md §0). The shell is built hidden with the view, so the warm-up
// compiles its program (`warmHidden`); every champion's shell is the same program, the look is uniforms.
//
// When a blow is countered it flashes white and the accent, and swells as it goes; when a directed shove breaks the
// counter it goes out at once with a short flash of the accent alone.

import * as THREE from "three";
import { STATUSES } from "@smash/content";

/** The pattern drawn in the fill: one program, chosen by a uniform. */
export const PATTERN = { plain: 0, plates: 1, drips: 2, threads: 3, shards: 4 } as const;
export type Pattern = keyof typeof PATTERN;

export interface CounterLook {
  /** The fill and the pattern's colour: the champion's own. */
  accent: THREE.ColorRepresentation;
  /** The pattern's bright lines and the flash. */
  hot: THREE.ColorRepresentation;
  pattern: Pattern;
  /** The even fill's strength, lower on a pale model, which added light washes white (FILL when not given). */
  fill?: number;
}

/** Each counter champion's look, from its palette (docs/ART_STYLE.md); any other one gets its colour, plain. */
export const COUNTER_LOOKS: Readonly<Record<string, CounterLook>> = {
  latch: { accent: "#e3c07e", hot: "#fff6e2", pattern: "threads", fill: 0.07 },
  feint: { accent: "#9a7cff", hot: "#f76cff", pattern: "shards" },
  // Her cloak held up: fox-orange cloth with the weave's threads in a pale straw.
  borza: { accent: "#d9762b", hot: "#ffe2b0", pattern: "threads", fill: 0.12 },
};

/** How far the shell stands off the body (metres, along the normal), and how much more at the peak of a flash. */
const PUSH = 0.018;
const SWELL = 0.05;
/** The even fill over the whole body (opacity of the added shell), under the rim and the pattern: the hologram's tint. */
const FILL = 0.18;
/** Seconds it takes to come up when the counter starts, and to fade over the counter's last moments. */
const RISE = 0.12;
const FADE = 0.15;
/** Seconds of the flash when a blow is countered, and of the going out when the counter is broken. */
const FLASH = 0.35;
const BREAK = 0.22;

const VERT = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  uniform float uPush;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  void main() {
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    vec4 wp = modelMatrix * vec4(transformed, 1.0);
    vec3 wn = normalize(mat3(modelMatrix) * objectNormal);
    wp.xyz += wn * uPush;
    vN = wn;
    vV = normalize(cameraPosition - wp.xyz);
    vW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const FRAG = /* glsl */ `
  uniform vec3 uRim;
  uniform vec3 uAccent;
  uniform vec3 uHot;
  uniform float uPattern;
  uniform float uFill;
  uniform float uTime;
  uniform float uBase;
  uniform float uAlpha;
  uniform float uFlash;
  uniform float uBreak;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;

  // A thin line where f crosses a whole number: 1 on it, 0 a width w away.
  float line(float f, float w) { return smoothstep(w, 0.0, 0.5 - abs(fract(f) - 0.5)); }

  void main() {
    float ndv = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
    float rim = pow(1.0 - ndv, 2.2);
    float h = vW.y - uBase;
    float a = atan(vW.x, vW.z);
    float p = 0.0;
    if (uPattern > 3.5) {
      // Shards: facets, cut at angles, that turn slowly round the body.
      float s1 = line(a * 2.5 + h * 1.6 + uTime * 0.25, 0.05);
      float s2 = line(a * 2.5 - h * 2.2 - uTime * 0.18, 0.05);
      p = max(s1, s2);
    } else if (uPattern > 2.5) {
      // Threads: fine lines wound round the body, drawn upward.
      p = line(a * 3.0 + h * 9.0 - uTime * 1.2, 0.035) * 0.8;
    } else if (uPattern > 1.5) {
      // Drips: streaks running slowly down, each at its own pace.
      float col = floor(a * 4.5);
      float pace = 0.35 + 0.25 * fract(col * 0.618);
      float streak = smoothstep(0.35, 0.0, abs(fract(a * 4.5) - 0.5));
      float run = fract(h * 0.8 + uTime * pace + fract(col * 0.37));
      p = streak * smoothstep(0.0, 0.6, run) * smoothstep(1.0, 0.85, run);
    } else if (uPattern > 0.5) {
      // Plates: a lattice of stone plates, offset row by row, with a band of light climbing through.
      vec2 q = vec2(a * 2.4, h * 3.2);
      vec2 g = abs(fract(q + vec2(0.5 * floor(q.y), 0.0)) - 0.5);
      p = smoothstep(0.07, 0.0, 0.5 - max(g.x, g.y));
    }
    // The band every counter has: a bright ring climbing the body, slowly: "it is up".
    float band = line(h * 0.55 - uTime * 0.9, 0.08);
    // The hologram's scan lines: thin, close and even, climbing at one steady pace.
    float scan = line(h * 16.0 - uTime * 1.6, 0.14);
    vec3 col = mix(uAccent, uRim, rim);
    col = mix(col, vec3(1.0), rim * 0.4);
    col = mix(col, uHot, max(max(p, band), scan * 0.6) * 0.8);
    float alpha = rim * 1.1 + uFill + p * 0.45 + band * 0.3 + scan * 0.16;
    // Countered: the whole shell lit, white then the accent. Broken: the accent alone, going out.
    alpha = mix(alpha, 1.0, max(uFlash, uBreak));
    col = mix(col, mix(uHot, vec3(1.0), uFlash), max(uFlash, uBreak) * 0.85);
    gl_FragColor = vec4(col * alpha * uAlpha, 1.0);
  }`;

/** The meshes of a model the shell is drawn over: those the ink hull lines (the toon ones), not the hull itself. */
function shellSources(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material instanceof THREE.MeshToonMaterial && !m.userData.noInk && m.geometry.getAttribute("normal")) out.push(m);
  });
  return out;
}

export class CounterShell {
  private readonly mat: THREE.ShaderMaterial;
  private readonly shells: THREE.Mesh[] = [];
  /** How far it is up (0..1), coming up with the counter. */
  private up = 0;
  /** Seconds left of a flash (countered) or of the going out (broken). */
  private flashT = 0;
  private breakT = 0;
  private lvl = 0;

  constructor(model: THREE.Object3D, look: CounterLook) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uRim: { value: new THREE.Color(STATUSES.counter.color) },
        uAccent: { value: new THREE.Color(look.accent) },
        uHot: { value: new THREE.Color(look.hot) },
        uPattern: { value: PATTERN[look.pattern] },
        uFill: { value: look.fill ?? FILL },
        uTime: { value: 0 },
        uBase: { value: 0 },
        uAlpha: { value: 0 },
        uFlash: { value: 0 },
        uBreak: { value: 0 },
        uPush: { value: PUSH },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    for (const src of shellSources(model)) {
      const skinned = src as THREE.SkinnedMesh;
      let shell: THREE.Mesh;
      if (skinned.isSkinnedMesh) {
        const s = new THREE.SkinnedMesh(skinned.geometry, this.mat);
        s.bindMode = skinned.bindMode;
        s.bind(skinned.skeleton, skinned.bindMatrix);
        shell = s;
      } else shell = new THREE.Mesh(src.geometry, this.mat);
      shell.name = "counter-shell";
      shell.frustumCulled = false;
      shell.castShadow = false;
      shell.renderOrder = 5;
      shell.raycast = () => undefined;
      shell.visible = false;
      src.add(shell);
      this.shells.push(shell);
    }
  }

  /** The look a champion's shell takes: its own, or its colour with no pattern. */
  static lookOf(championId: string, color: THREE.ColorRepresentation): CounterLook {
    return COUNTER_LOOKS[championId] ?? { accent: color, hot: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5), pattern: "plain" };
  }

  /** How far the stance's hologram is up (0..1): the model's body fades by it (ChampionView). Not the flash. */
  get level(): number {
    return this.lvl;
  }

  /** A blow was countered: it flashes and swells as it goes. */
  answered(): void {
    this.flashT = FLASH;
    this.breakT = 0;
  }

  /** A directed shove broke the counter: it goes out at once. */
  broken(): void {
    this.breakT = BREAK;
    this.flashT = 0;
    this.up = 0;
  }

  /**
   * Every frame: whether the counter is up, its seconds left (Infinity when it has no end shown), the height of the
   * champion's feet, and how much of the model shows (a veil fades it with the model).
   */
  update(on: boolean, left: number, base: number, time: number, dt: number, show: number): void {
    this.flashT = Math.max(0, this.flashT - dt);
    this.breakT = Math.max(0, this.breakT - dt);
    this.up = on ? Math.min(1, this.up + dt / RISE) : 0;
    const ending = on ? Math.min(1, Math.max(0, left) / FADE) : 0;
    const flash = this.flashT / FLASH;
    const broke = this.breakT / BREAK;
    // A flash outlasts the stance it answers for (a counter ends on its answer): it carries the shell itself.
    this.lvl = this.up * ending;
    const alpha = Math.max(this.lvl, flash, broke * 0.8) * show;
    const u = this.mat.uniforms;
    u.uAlpha!.value = alpha;
    u.uFlash!.value = flash * flash;
    u.uBreak!.value = broke;
    u.uPush!.value = PUSH + SWELL * (1 - flash) * (flash > 0 ? 1 : 0) + SWELL * 0.5 * (1 - broke) * (broke > 0 ? 1 : 0);
    u.uTime!.value = time;
    u.uBase!.value = base;
    const visible = alpha > 0.005;
    for (const s of this.shells) s.visible = visible;
  }

  /** Off at once (a death, a new round). */
  reset(): void {
    this.up = this.flashT = this.breakT = this.lvl = 0;
    this.mat.uniforms.uAlpha!.value = 0;
    for (const s of this.shells) s.visible = false;
  }
}
