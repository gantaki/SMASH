// Solara's sun hammer: her rig carries no weapon, so it is laid on the bones of her right fist (FxCtx.fist). It comes out
// of light when she swings, stays a moment, and goes back into it; while her next swing is the charged one she holds it,
// larger, its edges burning gold: everybody sees the stun coming. The model is drawn as the champions are (toon, ink):
// assets/characters/solara_hammer.glb, built by tools/blender/sun_hammer.py off its own drawing. The glow over it and
// the ribbon its head leaves are light: drawn, no light source, nothing that flickers (docs/VFX_GUIDE.md §0).
import * as THREE from "three";
import { propModel } from "../../characters.ts";
import { addInk, inkMaterial } from "../../toon.ts";
import { shader, type Kit } from "../kit.ts";

/** The model as it was built: its head's width (what propModel scales by), and from the fist to the head's middle (m). */
const HEAD = 0.94;
const HAFT = 1.14;
/** How large it is drawn beside her (1: as built). */
const SIZE = 0.72;
/** How much larger the charged one is. */
const CHARGED = 1.26;
/** Seconds it takes to form in her hand, and to go out. */
const FORM = 0.12;
const FADE = 0.18;
/** Thrown: how much larger than in hand, how fast it spins (radians a second), the seconds it takes to come to rest, and
 * how high its middle flies and its head lies (m). */
const OUT = 1.3;
const SPIN = 21;
const REST = 0.1;
const FLY_Y = 1.1;
const REST_Y = 0.24;
/** Lying, before it flies back: how far the haft swings to and fro at its worst (radians), and how fast (radians a second). */
const TREMBLE = 0.2;
const TREMBLE_RATE = [47, 31] as const;
/** Points of the ribbon, and how long each lasts (s). */
const POINTS = 18;
const LAST = 0.2;

// The light on it: its edges as seen (a fresnel), and all of it while it is still forming.
const FACET = /* glsl */ `
varying vec3 vN, vV;
uniform float forming, hot;
void main() {
  float f = 1. - clamp(abs(dot(normalize(vN), normalize(vV))), 0., 1.);
  float rim = f * (.35 * f + .65 * hot);
  vec3 c = mix(vec3(1., .50, .05), vec3(1., .90, .55), clamp(forming + .55 * hot * f, 0., 1.));
  gl_FragColor = vec4(c, clamp(rim * hot * 1.2 + .34 * hot + forming, 0., 1.));
}`;

const RIBBON = /* glsl */ `
varying vec2 vUv;
uniform float opacity, hot;
void main() {
  // x: how old the point is (0 at the head), y: across, 1 at the head's far end.
  float tail = 1. - vUv.x;
  float across = smoothstep(0., .3, vUv.y) * (1. - smoothstep(.9, 1., vUv.y));
  float blade = smoothstep(.55, .97, vUv.y) * (1. - smoothstep(.97, 1., vUv.y));
  float a = tail * (.5 * across * tail + blade);
  vec3 c = mix(vec3(.93, .33, .01), vec3(1., .86, .30), clamp(tail * tail * (.35 + .65 * blade) + .3 * hot * blade, 0., 1.));
  gl_FragColor = vec4(c, a * opacity);
}`;

const Y = new THREE.Vector3(0, 1, 0);
const side = new THREE.Vector3();
const smooth = (k: number): number => k * k * (3 - 2 * k);

export class Hammer {
  private readonly group = new THREE.Group();
  private readonly shine = shader(FACET, { forming: { value: 1 }, hot: { value: 0 } }, { transparent: true });
  /** The model once its file is in: the first frames of a match can come before it. */
  private model: THREE.Object3D | null = null;
  private readonly glow = shader(RIBBON, { opacity: { value: 1 }, hot: { value: 0 } }, { transparent: true, side: THREE.DoubleSide });
  private readonly ribbon: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly trail: { near: THREE.Vector3; far: THREE.Vector3; age: number }[] = [];
  private readonly at = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly out = new THREE.Vector3();
  private readonly face = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private formed = 0;
  private hot = 0;
  /** The way its head goes round her, eased (radians a second, + to her left), and where it was. */
  private turning = 0;
  private yaw: number | null = null;
  /** Thrown: how far it has come to rest (0 spinning, 1 on its head on the floor), and the turn of its spin. */
  private rest = 0;
  private grow = 1;
  private spin = 0;
  private shaken = 0;
  /** Where the middle of its head is, and the middle of its haft. */
  readonly tip = new THREE.Vector3();
  readonly haft = new THREE.Vector3();

  constructor(kit: Kit) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(POINTS * 4), 2).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < POINTS - 1; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    g.setIndex(index);
    this.ribbon = new THREE.Mesh(g, this.glow);
    this.ribbon.frustumCulled = false;
    this.ribbon.renderOrder = 5;
    this.group.visible = this.ribbon.visible = false;
    kit.group.add(this.group, this.ribbon);
  }

  /**
   * Put together as soon as its file is in, hidden, whether she is seen or not: the scene's last warm-up before the
   * fight then compiles it. Built when she first came out of the fog, it compiled its light on that frame.
   */
  ready(): void {
    if (!this.model) this.build();
  }

  /** Puts the model in, with its ink, and over each part of it the same part as light. */
  private build(): void {
    const model = propModel("solara_hammer", HEAD);
    if (!model) return;
    // The same shape again, a hair larger, as light: over the model, or alone while she is not there to be hit.
    const light = model.clone();
    light.scale.multiplyScalar(1.012);
    light.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = this.shine;
      mesh.renderOrder = 4;
    });
    model.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    addInk(model, inkMaterial(), true);
    this.group.add(light);
    this.group.add(model);
    this.model = model;
  }

  /** How far it burns with the charge (0..1, eased). */
  get heat(): number {
    return this.formed * this.hot;
  }

  /** The way the swing goes right now: 1 to her left, -1 to her right. */
  get way(): 1 | -1 {
    return this.turning < 0 ? -1 : 1;
  }

  /**
   * One frame: `held` while it is in her hand, `charged` while the next swing is, `ghost` while she is immaterial (it is
   * light then, as she is); `body`: where she stands.
   */
  update(held: boolean, charged: boolean, ghost: boolean, body: { x: number; z: number }, fist: (at: THREE.Vector3, up: THREE.Vector3, out: THREE.Vector3) => boolean, dt: number): void {
    const there = fist(this.at, this.up, this.out);
    this.formed = there ? Math.min(1, Math.max(0, this.formed + (held ? dt / FORM : -dt / FADE))) : 0;
    this.hot += ((charged ? 1 : 0) - this.hot) * Math.min(1, dt * 12);
    this.ready();
    const shown = this.formed > 0;
    this.group.visible = shown;
    if (shown) {
      const k = smooth(this.formed);
      const size = this.grow * SIZE * k * (1 + (CHARGED - 1) * this.hot);
      this.face.crossVectors(this.up, this.out).normalize();
      this.out.crossVectors(this.up, this.face);
      this.basis.makeBasis(this.out, this.up, this.face);
      this.group.position.copy(this.at);
      this.group.quaternion.setFromRotationMatrix(this.basis);
      this.group.scale.setScalar(size);
      this.shine.uniforms.forming!.value = ghost ? 0.5 : Math.min(1, 1.6 * (1 - k));
      if (this.model) this.model.visible = !ghost;
      this.shine.uniforms.hot!.value = this.hot;
      this.tip.copy(this.at).addScaledVector(this.up, HAFT * size);
      this.haft.copy(this.at).addScaledVector(this.up, HAFT * size * 0.55);
      const yaw = Math.atan2(this.tip.x - body.x, this.tip.z - body.z);
      if (this.yaw !== null && dt > 0) {
        const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / dt;
        this.turning += (d - this.turning) * Math.min(1, dt * 30);
      }
      this.yaw = yaw;
      const p = this.trail.length < POINTS ? { near: new THREE.Vector3(), far: new THREE.Vector3(), age: 0 } : this.trail.pop()!;
      p.near.copy(this.at).addScaledVector(this.up, HAFT * size * 0.45);
      p.far.copy(this.at).addScaledVector(this.up, (HAFT + 0.3) * size);
      p.age = 0;
      this.trail.unshift(p);
    } else this.yaw = null;
    this.drawRibbon(dt);
  }

  /**
   * One frame out of her hand: over (`x`, `z`), flying along (`dx`, `dz`), or `lying` there, its head sunk where it fell and
   * the haft sticking up the way it came. `tremble` (0..1): it is about to fly back, and shakes on its head, the haft's
   * end the most.
   */
  fly(x: number, z: number, dx: number, dz: number, lying: boolean, dt: number, tremble = 0): void {
    this.rest = lying ? Math.min(1, this.rest + dt / REST) : 0;
    if (!lying) this.spin += SPIN * dt;
    const k = smooth(this.rest);
    this.formed = 1;
    this.shaken = tremble > 0 ? this.shaken + dt : 0;
    const swing = TREMBLE * tremble * k;
    const across = swing * Math.sin(this.shaken * TREMBLE_RATE[0]);
    const along = 0.6 * swing * Math.sin(this.shaken * TREMBLE_RATE[1]);
    const size = SIZE * OUT;
    this.grow = OUT;
    this.update(true, false, false, { x, z }, (at, up, out) => {
      // Its head goes round flat in the air; at rest it points at the floor.
      up.set(Math.sin(this.spin) * (1 - k) + 0.85 * dx * k, 0.12 * (1 - k) - 0.5 * k, Math.cos(this.spin) * (1 - k) + 0.85 * dz * k).normalize();
      // Turned about its head, which stays where it lies (`at` is found from the head back).
      if (swing > 0) up.set(up.x - dz * across, up.y + along, up.z + dx * across).normalize();
      // The emblem on its side looks up, to the camera.
      side.crossVectors(up, Y).normalize();
      out.crossVectors(side, up);
      side.set(x, FLY_Y + (REST_Y - FLY_Y) * k, z);
      at.copy(side).addScaledVector(up, -HAFT * size * (0.62 + 0.38 * k));
      return true;
    }, dt);
    this.grow = 1;
  }

  private drawRibbon(dt: number): void {
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i]!.age += dt;
      if (this.trail[i]!.age > LAST) this.trail.splice(i, 1);
    }
    // Only a head that travels leaves one: held still, its points lie on each other and there is nothing to see.
    const n = this.trail.length;
    this.ribbon.visible = n > 1;
    if (n < 2) return;
    const pos = this.ribbon.geometry.getAttribute("position") as THREE.BufferAttribute;
    const uv = this.ribbon.geometry.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < POINTS; i++) {
      const p = this.trail[Math.min(i, n - 1)]!;
      const u = Math.min(1, p.age / LAST);
      pos.setXYZ(2 * i, p.near.x, p.near.y, p.near.z);
      pos.setXYZ(2 * i + 1, p.far.x, p.far.y, p.far.z);
      uv.setXY(2 * i, u, 0);
      uv.setXY(2 * i + 1, u, 1);
    }
    pos.needsUpdate = uv.needsUpdate = true;
    this.glow.uniforms.hot!.value = this.hot;
  }

  /** Built and shown once, off a made-up fist, for the warm-up. */
  warm(): void {
    for (const x of [0, 0.4]) this.update(true, true, false, { x: 0, z: 0 }, (at, up, out) => (at.set(x, 1, 0), up.copy(Y), out.set(0, 0, 1), true), 0.05);
  }

  hide(): void {
    this.formed = 0;
    this.trail.length = 0;
    this.yaw = null;
    this.group.visible = this.ribbon.visible = false;
  }
}
