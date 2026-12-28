// Solara's hammer of light: she carries no weapon, so one is drawn in her right fist (FxCtx.fist) for as long as she
// swings, and held there, larger and white-hot, while her next swing is the charged one: everybody sees the stun coming.
// Its head draws a ribbon behind it, so a swing reads by where it came from and where it goes. A gem-cut solid of light:
// no ink, no light source, nothing that flickers (docs/VFX_GUIDE.md §0).
import * as THREE from "three";
import { share } from "../../gfx.ts";
import { shader, type Kit } from "../kit.ts";

/** The haft's length from the fist to the middle of the head, and what stands out below the fist (m). */
const HAFT = 1.18;
const BUTT = 0.34;
/** How much larger the charged one is. */
const CHARGED = 1.32;
/** Seconds it takes to form in her hand, and to go out. */
const FORM = 0.09;
const FADE = 0.16;
/** Points of the ribbon, and how long each lasts (s). */
const POINTS = 18;
const LAST = 0.2;

const FACET = /* glsl */ `
varying vec3 vP, vN, vV;
uniform float opacity, hot;
void main() {
  float f = 1. - clamp(dot(normalize(vN), normalize(vV)), 0., 1.);
  // (Colours as the screen shows them, as the rest of her sunlight: dense amber edges hold on the lightest floor.)
  float edge = smoothstep(.22, .72, f);
  vec3 body = mix(vec3(1., .72, .09), vec3(1., .96, .70), clamp(.25 + .6 * hot - .9 * f, 0., 1.));
  vec3 rim = mix(vec3(.80, .25, .01), vec3(1., .45, .02), hot);
  gl_FragColor = vec4(mix(body, rim, edge), opacity);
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

/** The head: an eight-sided bar across the haft, its two faces drawn in, a collar round its middle. */
function headGeometry(): THREE.BufferGeometry {
  const profile: [number, number][] = [[0, -0.5], [0.19, -0.5], [0.28, -0.4], [0.28, -0.16], [0.21, -0.12], [0.21, 0.12], [0.28, 0.16], [0.28, 0.4], [0.19, 0.5], [0, 0.5]];
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 8).toNonIndexed();
  g.computeVertexNormals();
  return g;
}
const head = share(headGeometry());
const haft = share(new THREE.CylinderGeometry(0.042, 0.05, HAFT + BUTT, 6).translate(0, (HAFT - BUTT) / 2, 0));

const Y = new THREE.Vector3(0, 1, 0);
const smooth = (k: number): number => k * k * (3 - 2 * k);

export class Hammer {
  private readonly group = new THREE.Group();
  private readonly solid = shader(FACET, { opacity: { value: 1 }, hot: { value: 0 } }, { transparent: true });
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
  /** Where the middle of its head is. */
  readonly tip = new THREE.Vector3();

  constructor(kit: Kit) {
    const bar = new THREE.Mesh(head, this.solid);
    bar.position.y = HAFT;
    // The bar lies across the haft, its faces ahead and behind the swing.
    bar.rotation.x = Math.PI / 2;
    this.group.add(new THREE.Mesh(haft, this.solid), bar);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(POINTS * 4), 2).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < POINTS - 1; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    g.setIndex(index);
    this.ribbon = new THREE.Mesh(g, this.glow);
    for (const m of [...this.group.children, this.ribbon]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
    }
    this.group.visible = this.ribbon.visible = false;
    kit.group.add(this.group, this.ribbon);
  }

  /** The way the swing goes right now: 1 to her left, -1 to her right. */
  get way(): 1 | -1 {
    return this.turning < 0 ? -1 : 1;
  }

  /** One frame: `held` while it is in her hand, `charged` while the next swing is; `body`: where she stands. */
  update(held: boolean, charged: boolean, body: { x: number; z: number }, fist: (at: THREE.Vector3, up: THREE.Vector3, out: THREE.Vector3) => boolean, dt: number): void {
    const there = fist(this.at, this.up, this.out);
    this.formed = there ? Math.min(1, Math.max(0, this.formed + (held ? dt / FORM : -dt / FADE))) : 0;
    this.hot += ((charged ? 1 : 0) - this.hot) * Math.min(1, dt * 12);
    const shown = this.formed > 0;
    this.group.visible = shown;
    if (shown) {
      const k = smooth(this.formed);
      const size = k * (1 + (CHARGED - 1) * this.hot);
      this.face.crossVectors(this.up, this.out).normalize();
      this.out.crossVectors(this.up, this.face);
      this.basis.makeBasis(this.out, this.up, this.face);
      this.group.position.copy(this.at);
      this.group.quaternion.setFromRotationMatrix(this.basis);
      this.group.scale.setScalar(size);
      this.solid.uniforms.opacity!.value = Math.min(1, k * 1.4);
      this.solid.uniforms.hot!.value = this.hot;
      this.tip.copy(this.at).addScaledVector(this.up, HAFT * size);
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
    for (const x of [0, 0.4]) this.update(true, true, { x: 0, z: 0 }, (at, up, out) => (at.set(x, 1, 0), up.copy(Y), out.set(0, 0, 1), true), 0.05);
  }

  hide(): void {
    this.formed = 0;
    this.trail.length = 0;
    this.yaw = null;
    this.group.visible = this.ribbon.visible = false;
  }
}
