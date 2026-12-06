// Atrax's Frenzy, on the screen of the player under it (a status with `seesEnemies`: render it for the viewer's own
// champion): the blood haze. The arena goes red-black but for a dim 2 m round him; its walls are left as faint red
// contours; the enemy champions (and what passes for one, a double) burn red, pulsing, wherever they are, fog and veil
// or not (the sim's `seenBy`: his own eyes, not his side's); enemy shots are red streaks. No telegraph, no ally, no
// companion is shown. Drawn over the finished frame (before the bloom), so that it costs nothing while off.
// Presentation only: what he sees is the sim's (vision.ts), this only hides the rest.

import * as THREE from "three";
import type { MatchState, Unit } from "@smash/sim";
import { arenaShape, seesEnemies, wallCorners } from "@smash/sim";
import { OBSTACLES } from "@smash/content";

/** How it closes in when cast (from far out to 2 m) and fades when it ends, seconds. */
const CLOSE_TIME = 0.35;
const OPEN_TIME = 0.3;
/** The dim ground round him, meters; how far out it starts when cast. */
const SIGHT = 2;
const SIGHT_START = 18;
/** The height the 2 m is measured at: about the middle of a body, so what stands in it is in it. */
const SIGHT_Y = 0.6;
/** The haze (display colour), what is left in his 2 m (a multiplier: dim and reddened). */
const HAZE = new THREE.Vector3(0.075, 0.012, 0.014);
const INSIDE = new THREE.Vector3(0.75 * 0.68, 0.42 * 0.68, 0.4 * 0.68);
/** The walls' contours. */
const CONTOUR = 0x5a0c0c;
const CONTOUR_OPACITY = 0.45;
const CONTOUR_HIGH = 1.2;
/** The hunted: the pulse's period (a heartbeat), the halo round each, meters. */
const PULSE = 0.6;
const HALO = 3.4;
const HALO_Y = 1.1;
/** An enemy shot: its streak's least width and how much longer than wide it is drawn per m/s. */
const SHOT_WIDTH = 0.35;
const SHOT_STRETCH = 0.05;
const SHOT_Y = 1.15;
const MAX_SHOTS = 96;
/** How far off his 2 m, or off a hunted enemy, a floating text (a damage number, a callout) is still shown, meters. */
const TEXT_PAD = 0.75;
const MAX_HALOS = 8;
const MAX_CONTOUR_VERTS = 12000;
const CIRCLE_SEGMENTS = 18;
const WALL_SEGMENTS = 96;

/** A champion's view as the game keeps it: its root, and whether its unit is drawn now. */
export interface HuntedView {
  root: THREE.Object3D;
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The hunted's shading: a red matcap, hot where the light is, blood at the edge. */
function redMatcap(): THREE.CanvasTexture {
  return canvas(128, 128, (g) => {
    const r = g.createRadialGradient(52, 46, 4, 64, 64, 64);
    r.addColorStop(0, "#ffb08a");
    r.addColorStop(0.42, "#e01a16");
    r.addColorStop(0.8, "#7a0508");
    r.addColorStop(1, "#2a0003");
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}

function haloTexture(): THREE.CanvasTexture {
  return canvas(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,40,30,0.9)");
    r.addColorStop(0.35, "rgba(220,20,16,0.45)");
    r.addColorStop(1, "rgba(120,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
}

/** A shot's streak: a bright head at +y of the picture (the way it flies), a tail fading behind. */
function streakTexture(): THREE.CanvasTexture {
  return canvas(32, 128, (g) => {
    const along = g.createLinearGradient(0, 128, 0, 0);
    along.addColorStop(0, "rgba(255,30,20,0)");
    along.addColorStop(0.7, "rgba(255,40,30,0.55)");
    along.addColorStop(0.9, "rgba(255,150,120,1)");
    along.addColorStop(1, "rgba(255,150,120,0)");
    g.fillStyle = along;
    g.beginPath();
    g.ellipse(16, 64, 15, 63, 0, 0, Math.PI * 2);
    g.fill();
  });
}

const QUAD_VERT = /* glsl */ `
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** How lit a pixel is (1 in his 2 m, 0 in the haze): the floor point its ray meets at body height, against the circle. */
const LIGHT = /* glsl */ `
uniform mat4 uInv;
uniform vec2 uHero;
uniform float uRadius;
uniform float uY;
varying vec2 vNdc;
float lightAt() {
  vec4 a = uInv * vec4(vNdc, -1.0, 1.0);
  vec4 b = uInv * vec4(vNdc, 1.0, 1.0);
  a /= a.w;
  b /= b.w;
  float t = (uY - a.y) / (b.y - a.y);
  if (t < 0.0) return 0.0;
  vec3 p = mix(a.xyz, b.xyz, t);
  float d = length(p.xz - uHero) / uRadius;
  return 1.0 - smoothstep(0.6, 1.15, d);
}`;

export class FrenzySight {
  /** 0 off, 1 fully on: how far it has faded in. */
  private k = 0;
  /** How far it has closed in since cast, 0..1. */
  private close = 0;
  private on = false;
  private time = 0;
  private readonly hero = new THREE.Vector2();
  private readonly hunted: HuntedView[] = [];
  /** Where the hunted stand this frame. */
  private readonly huntedAt: { x: number; z: number }[] = [];
  private readonly uniforms = {
    uInv: { value: new THREE.Matrix4() },
    uHero: { value: this.hero },
    uRadius: { value: SIGHT },
    uY: { value: SIGHT_Y },
    uK: { value: 0 },
    uInside: { value: INSIDE },
    uHaze: { value: HAZE },
  };
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly marks = new THREE.Scene();
  private readonly contours: THREE.LineSegments;
  private readonly contourPos: Float32Array;
  private readonly shots: THREE.InstancedMesh;
  private readonly halos: THREE.Sprite[] = [];
  private readonly haloMat: THREE.SpriteMaterial;
  /** The hunted's material, skinned or not, and what hides every other part of a champion in that pass. */
  private readonly red: THREE.MeshMatcapMaterial;
  private readonly redRigid: THREE.MeshMatcapMaterial;
  private readonly none = new THREE.MeshBasicMaterial({ visible: false });
  private readonly textures: THREE.Texture[];
  private readonly swapped: { o: THREE.Object3D; material?: THREE.Material | THREE.Material[]; visible?: boolean }[] = [];
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    // His 2 m dimmed and reddened, the rest down to nothing: a multiply over the frame...
    const dim = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: QUAD_VERT,
      fragmentShader: `${LIGHT}
uniform float uK;
uniform vec3 uInside;
void main() { gl_FragColor = vec4(mix(vec3(1.0), uInside * lightAt(), uK), 1.0); }`,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
    });
    // ...then the haze added where it is dark.
    const haze = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: QUAD_VERT,
      fragmentShader: `${LIGHT}
uniform float uK;
uniform vec3 uHaze;
void main() { gl_FragColor = vec4(uHaze * (1.0 - lightAt()) * uK, 1.0); }`,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
    });
    const dimMesh = new THREE.Mesh(quad, dim);
    const hazeMesh = new THREE.Mesh(quad, haze);
    dimMesh.frustumCulled = hazeMesh.frustumCulled = false;
    hazeMesh.renderOrder = 1;
    this.quadScene.add(dimMesh, hazeMesh);

    this.contourPos = new Float32Array(MAX_CONTOUR_VERTS * 3);
    const cg = new THREE.BufferGeometry();
    cg.setAttribute("position", new THREE.BufferAttribute(this.contourPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.contours = new THREE.LineSegments(
      cg,
      new THREE.LineBasicMaterial({ color: CONTOUR, transparent: true, opacity: CONTOUR_OPACITY, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, toneMapped: false }),
    );
    this.contours.frustumCulled = false;

    const matcap = redMatcap();
    const halo = haloTexture();
    const streak = streakTexture();
    this.textures = [matcap, halo, streak];
    const shotGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // The picture's +y (the head) along the quad's -z once laid down: turned so that it leads along +z.
    shotGeo.rotateY(Math.PI);
    this.shots = new THREE.InstancedMesh(
      shotGeo,
      new THREE.MeshBasicMaterial({ map: streak, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, toneMapped: false }),
      MAX_SHOTS,
    );
    this.shots.frustumCulled = false;
    this.shots.count = 0;
    this.haloMat = new THREE.SpriteMaterial({ map: halo, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
    for (let i = 0; i < MAX_HALOS; i++) {
      const h = new THREE.Sprite(this.haloMat);
      h.visible = false;
      h.frustumCulled = false;
      this.halos.push(h);
      this.marks.add(h);
    }
    this.marks.add(this.contours, this.shots);
    this.red = new THREE.MeshMatcapMaterial({ matcap, fog: false, toneMapped: false });
    this.redRigid = this.red.clone();
  }

  /** Whether it is on the screen now (fading in or out included). */
  get active(): boolean {
    return this.k > 0;
  }

  /**
   * One frame: whether the viewer's champion (`me`) is under it (in the fight, standing), and what is drawn red.
   * `views` gives the view of an enemy champion or double by unit id, if it has one.
   */
  update(state: MatchState, me: Unit, fighting: boolean, viewerTeam: number, views: (u: Unit) => HuntedView | undefined, pose: (e: { id: number; x: number; z: number }) => { x: number; z: number }, dt: number): void {
    const on = fighting && !me.dead && seesEnemies(me);
    if (on && !this.on) this.close = 0;
    this.on = on;
    this.k = on ? Math.min(1, this.k + dt / CLOSE_TIME) : Math.max(0, this.k - dt / OPEN_TIME);
    if (on) this.close = Math.min(1, this.close + dt / CLOSE_TIME);
    this.time += dt;
    this.hunted.length = 0;
    this.huntedAt.length = 0;
    if (this.k <= 0) return;
    const at = pose(me);
    this.hero.set(at.x, at.z);
    this.uniforms.uRadius.value = SIGHT + (SIGHT_START - SIGHT) * (1 - this.close) ** 2;
    this.uniforms.uK.value = this.k;
    // The hunted, and a halo under each.
    const beat = 0.5 + 0.5 * Math.sin((this.time / PULSE) * Math.PI * 2);
    let h = 0;
    for (const u of state.units) {
      if (u.team === viewerTeam || u.dead) continue;
      const view = views(u);
      if (!view || !view.root.visible) continue;
      this.hunted.push(view);
      const p = pose(u);
      this.huntedAt.push({ x: p.x, z: p.z });
      const halo = this.halos[h++];
      if (!halo) continue;
      halo.visible = true;
      halo.position.set(p.x, HALO_Y, p.z);
      halo.scale.setScalar(HALO * (0.85 + 0.25 * beat));
    }
    for (; h < this.halos.length; h++) this.halos[h]!.visible = false;
    this.haloMat.opacity = this.k * (0.45 + 0.55 * beat);
    const glow = 0.85 + 0.4 * beat;
    this.red.color.setScalar(glow);
    this.redRigid.color.setScalar(glow);
    // Enemy shots, as red streaks along their flight.
    let n = 0;
    for (const p of state.projectiles) {
      if (p.team === viewerTeam || n >= MAX_SHOTS) continue;
      const q = pose(p);
      const speed = Math.hypot(p.vx, p.vz);
      const w = Math.max(SHOT_WIDTH, p.radius * 2);
      this.q.setFromAxisAngle(this.up, Math.atan2(p.vx, p.vz));
      this.s.set(w, 1, w * (1.6 + speed * SHOT_STRETCH));
      this.m4.compose(this.v.set(q.x, SHOT_Y, q.z), this.q, this.s);
      this.shots.setMatrixAt(n++, this.m4);
    }
    this.shots.count = n;
    this.shots.instanceMatrix.needsUpdate = true;
    (this.shots.material as THREE.MeshBasicMaterial).opacity = this.k;
    (this.contours.material as THREE.LineBasicMaterial).opacity = CONTOUR_OPACITY * this.k;
    this.buildContours(state);
  }

  /** The obstacles still standing and the arena wall, as faint lines: a footprint, and the top of what is tall. */
  private buildContours(state: MatchState): void {
    const out = this.contourPos;
    let i = 0;
    const seg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      if (i + 6 > out.length) return;
      out[i++] = ax;
      out[i++] = ay;
      out[i++] = az;
      out[i++] = bx;
      out[i++] = by;
      out[i++] = bz;
    };
    const ring = (pts: [number, number][], high: number) => {
      for (let j = 0; j < pts.length; j++) {
        const [ax, az] = pts[j]!;
        const [bx, bz] = pts[(j + 1) % pts.length]!;
        seg(ax, 0.02, az, bx, 0.02, bz);
        if (high > 0) seg(ax, high, az, bx, high, bz);
      }
    };
    for (const o of state.obstacles) {
      if (!o.alive) continue;
      const high = OBSTACLES[o.kind].tall ? CONTOUR_HIGH : 0;
      if (o.shape === "circle") {
        const pts: [number, number][] = [];
        for (let j = 0; j < CIRCLE_SEGMENTS; j++) {
          const a = (j / CIRCLE_SEGMENTS) * Math.PI * 2;
          pts.push([o.x + Math.cos(a) * o.radius, o.z + Math.sin(a) * o.radius]);
        }
        ring(pts, high);
      } else {
        const c = Math.cos(o.rot);
        const s = Math.sin(o.rot);
        const corner = (sx: number, sz: number): [number, number] => {
          const lx = sx * o.halfWidth;
          const lz = sz * o.halfDepth;
          return [o.x + lx * c - lz * s, o.z + lx * s + lz * c];
        };
        ring([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], high);
      }
    }
    // The wall where it stands now (the Press's close in).
    const wall = arenaShape(state);
    const pts: [number, number][] = [];
    if (wall.kind === "circle") {
      for (let j = 0; j < WALL_SEGMENTS; j++) {
        const a = (j / WALL_SEGMENTS) * Math.PI * 2;
        pts.push([Math.cos(a) * wall.radius, Math.sin(a) * wall.radius]);
      }
    } else for (const c of wallCorners(wall)) pts.push([c.x, c.z]);
    ring(pts, CONTOUR_HIGH);
    const geo = this.contours.geometry;
    geo.setDrawRange(0, i / 3);
    (geo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
  }

  /**
   * Units whose bars are not shown while it is on: everything but the enemy champions he hunts and himself (the
   * overlay's `hidden`, added to the fog's).
   */
  hiddenBars(state: MatchState, me: Unit, hunted: (u: Unit) => boolean, fog: ReadonlySet<number>, out: Set<number>): ReadonlySet<number> {
    if (!this.active) return fog;
    out.clear();
    for (const id of fog) out.add(id);
    for (const u of state.units) if (u.id !== me.id && !hunted(u)) out.add(u.id);
    return out;
  }

  /** Whether a text floated up at a spot is seen while it is on: in his 2 m, or on an enemy he hunts. */
  shows(x: number, z: number): boolean {
    if (!this.on) return true;
    if (Math.hypot(x - this.hero.x, z - this.hero.y) <= SIGHT + TEXT_PAD) return true;
    return this.huntedAt.some((p) => Math.hypot(x - p.x, z - p.z) <= TEXT_PAD * 2);
  }

  /** Over the finished frame (`renderer.render(scene, camera)` done), before the bloom. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (this.k <= 0) return;
    this.pass(renderer, camera, this.hunted);
  }

  /**
   * Draws every pass once over the frame, with `roots` as the hunted (every champion of the match: skinned, rigid,
   * morphed), so that no program compiles when it is first cast. The next frame draws over it.
   */
  warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, roots: HuntedView[]): void {
    const k = this.k;
    this.uniforms.uK.value = 1;
    this.shots.count = 1;
    this.shots.setMatrixAt(0, this.m4.identity());
    for (const h of this.halos) h.visible = false;
    this.halos[0]!.visible = true;
    this.pass(renderer, camera, roots.filter((r) => r.root.visible));
    this.halos[0]!.visible = false;
    this.shots.count = 0;
    this.uniforms.uK.value = k;
  }

  private pass(renderer: THREE.WebGLRenderer, camera: THREE.Camera, hunted: HuntedView[]): void {
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    camera.updateMatrixWorld();
    this.uniforms.uInv.value.multiplyMatrices(camera.matrixWorld, (camera as THREE.PerspectiveCamera).projectionMatrixInverse);
    renderer.render(this.quadScene, this.quadCamera);
    renderer.render(this.marks, camera);
    // The hunted over everything, seen through walls: each champion's root drawn alone, its toon parts red and the
    // rest (ink, glows, motes) left out for the pass. A root drawn as the scene keeps no lights and no shadows.
    renderer.clearDepth();
    for (const view of hunted) {
      this.swapIn(view.root);
      renderer.render(view.root, camera);
      this.swapOut();
    }
    renderer.autoClear = auto;
  }

  private swapIn(root: THREE.Object3D): void {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const red = m instanceof THREE.MeshToonMaterial && m.side !== THREE.BackSide && m.visible;
        this.swapped.push({ o, material: mesh.material });
        mesh.material = red ? ((mesh as THREE.SkinnedMesh).isSkinnedMesh ? this.red : this.redRigid) : this.none;
      } else if ((o as THREE.Sprite).isSprite || (o as THREE.Line).isLine || (o as THREE.Points).isPoints) {
        this.swapped.push({ o, visible: o.visible });
        o.visible = false;
      }
    });
  }

  private swapOut(): void {
    for (const s of this.swapped) {
      if (s.material) (s.o as THREE.Mesh).material = s.material;
      else s.o.visible = s.visible!;
    }
    this.swapped.length = 0;
  }

  dispose(): void {
    for (const t of this.textures) t.dispose();
    this.quadScene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) (m.material as THREE.Material).dispose();
    });
    this.quadScene.children[0] && (this.quadScene.children[0] as THREE.Mesh).geometry.dispose();
    this.contours.geometry.dispose();
    (this.contours.material as THREE.Material).dispose();
    this.shots.geometry.dispose();
    (this.shots.material as THREE.Material).dispose();
    this.shots.dispose();
    this.haloMat.dispose();
    this.red.dispose();
    this.redRigid.dispose();
    this.none.dispose();
  }
}
