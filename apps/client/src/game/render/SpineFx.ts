// Spine effects (BoneGyre exports) in the 3D scene. The official spine-core runtime reads the skeleton and the atlas
// and poses every instance; this file only turns the posed attachments into triangles for Three.js, either laid on
// the floor or facing the camera. All instances of one skeleton file share one mesh and one draw call.

import * as THREE from "three";
import {
  type Animation,
  AtlasAttachmentLoader,
  BlendMode,
  MeshAttachment,
  MixBlend,
  MixDirection,
  Physics,
  RegionAttachment,
  Skeleton,
  SkeletonBinary,
  type SkeletonData,
  TextureAtlas,
} from "@esotericsoftware/spine-core";
import { shareTexture } from "./gfx.ts";
import { compileInSlices } from "./programs.ts";
import { SPINE_PX_PER_M, SPINE_VFX, isSpineVfx, spineFiles, type SpineEffectDef } from "./vfx/spineManifest.ts";
import { asset } from "../../asset.ts";

const MAX_VERTICES = 8192;
const MAX_INDICES = 12288;
const MAX_INSTANCES = 12;
/** A billboard leans with the blow, but not so far that it lies down. */
const MAX_TILT = 0.55;
const QUAD = [0, 1, 2, 2, 3, 0];

type Vec3 = [number, number, number];

/** Reads a Spine binary skeleton against its atlas. No textures are needed for this: UVs come from the atlas text. */
export function parseSpine(atlasText: string, skel: Uint8Array): { atlas: TextureAtlas; data: SkeletonData } {
  const atlas = new TextureAtlas(atlasText);
  const data = new SkeletonBinary(new AtlasAttachmentLoader(atlas)).readSkeletonData(skel);
  return { atlas, data };
}

/**
 * World axes of an effect laid on the floor: its +X along the aim (dx, dz), its +Y to the left of the aim as seen
 * from above. (dx, dz) must be a unit vector.
 */
export function floorAxes(dx: number, dz: number): { x: Vec3; y: Vec3 } {
  return { x: [dx, 0, dz], y: [dz, 0, -dx] };
}

/**
 * Screen-plane axes of a billboard, in camera right/up units: +X follows the blow (dx, dz) as the camera sees it,
 * mirrored when the blow goes to the left and tilted by at most MAX_TILT. `e` is the camera's world matrix.
 */
export function billboardAxes(e: ArrayLike<number>, dx: number, dz: number): { x: [number, number]; y: [number, number] } {
  const sx = dx * e[0]! + dz * e[2]!;
  const sy = dx * e[4]! + dz * e[6]!;
  const f = sx < 0 ? -1 : 1;
  const th = Math.max(-MAX_TILT, Math.min(MAX_TILT, Math.atan2(sy, Math.abs(sx))));
  return { x: [f * Math.cos(th), Math.sin(th)], y: [-f * Math.sin(th), Math.cos(th)] };
}

interface Instance {
  skeleton: Skeleton;
  animation: Animation;
  opacity: number;
  t: number;
  /** Animation seconds per second: above or below 1 when the effect is stretched to a given length. */
  rate: number;
  origin: Vec3;
  /** Meters per Spine pixel, with the instance's scale. */
  k: number;
  /** Fixed world axes (floor), or null for a billboard. */
  axes: { x: Vec3; y: Vec3 } | null;
  /** Billboard axes in camera right/up units. */
  screen: { x: [number, number]; y: [number, number] };
  /** A held loop: who holds it, and whether it was held since the last update. */
  key?: string;
  held?: boolean;
}

/** One skeleton file: its data, its atlas page and the instances playing from it. */
class SpineSheet {
  private readonly live: Instance[] = [];
  private readonly pool: Skeleton[] = [];
  private readonly mesh: THREE.Mesh;
  private readonly scratch = new Float32Array(2048);
  private readonly noEvents: never[] = [];

  constructor(
    scene: THREE.Object3D,
    private readonly data: SkeletonData,
    texture: THREE.Texture,
  ) {
    const g = new THREE.BufferGeometry();
    const attr = (name: string, size: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(MAX_VERTICES * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
    };
    attr("position", 3);
    attr("uv", 2);
    attr("tint", 4);
    attr("solid", 1);
    const index = new THREE.BufferAttribute(new Uint16Array(MAX_INDICES), 1);
    index.setUsage(THREE.DynamicDrawUsage);
    g.setIndex(index);
    g.setDrawRange(0, 0);
    // Premultiplied output with "one, one minus source alpha": a slot that writes alpha 0 adds its light, a slot that
    // writes its alpha covers what is under it. Additive and normal slots keep their draw order in one mesh.
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { map: { value: texture } },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: `attribute vec4 tint; attribute float solid; varying vec4 vC; varying vec2 vU; varying float vS;
          void main(){ vC = tint; vU = uv; vS = solid; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform sampler2D map; varying vec4 vC; varying vec2 vU; varying float vS;
          void main(){ vec4 c = texture2D(map, vU) * vC; if (c.a < 0.003) discard; gl_FragColor = vec4(c.rgb, 1.0);
            #include <colorspace_fragment>
            gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a * vS);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  has(animation: string): boolean {
    return !!this.data.findAnimation(animation);
  }

  /**
   * Compiles the sheet's shader now, against the scene it will be drawn in (never drawn here), and uploads its page;
   * like every warm-up, in slices and not while compiles are held (programs.ts).
   */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene, alive: () => boolean): Promise<void> {
    // compileAsync looks at visible objects only.
    const under = () => {
      const was = this.mesh.visible;
      this.mesh.visible = true;
      return () => (this.mesh.visible = was);
    };
    await compileInSlices(renderer, this.mesh, camera, scene, null, { under, alive });
    if (alive()) renderer.initTexture((this.mesh.material as THREE.ShaderMaterial).uniforms.map!.value as THREE.Texture);
  }

  play(def: SpineEffectDef, camera: THREE.Camera, x: number, z: number, dx: number, dz: number, scale: number, seconds?: number): boolean {
    const animation = this.data.findAnimation(def.animation);
    if (!animation) return false;
    if (this.live.length >= MAX_INSTANCES) {
      // The oldest one-shot gives way; a held loop is never the one dropped.
      const n = this.live.findIndex((i) => i.key === undefined);
      this.pool.push(this.live.splice(n < 0 ? 0 : n, 1)[0]!.skeleton);
    }
    const skeleton = this.pool.pop() ?? new Skeleton(this.data);
    skeleton.setToSetupPose();
    camera.updateMatrixWorld();
    this.live.push({
      skeleton,
      animation,
      opacity: def.opacity ?? 1,
      t: 0,
      rate: seconds && seconds > 0 ? animation.duration / seconds : 1,
      origin: [x + dx * def.offset, def.height, z + dz * def.offset],
      k: scale / SPINE_PX_PER_M,
      axes: def.place === "floor" ? floorAxes(dx, dz) : null,
      screen: billboardAxes(camera.matrixWorld.elements, dx, dz),
    });
    return true;
  }

  /**
   * Keeps the loop `def` playing for `key` at (x, z). Call it every frame while the loop should show: a loop that
   * was not held since the last update is gone on that update.
   */
  hold(key: string, def: SpineEffectDef, camera: THREE.Camera, x: number, z: number, dx: number, dz: number, scale: number): boolean {
    let it = this.live.find((i) => i.key === key);
    if (!it) {
      if (!this.play(def, camera, x, z, dx, dz, scale)) return false;
      it = this.live[this.live.length - 1]!;
      it.key = key;
    }
    // It follows its holder: where it is, which way it goes and how big it is may change from frame to frame.
    it.origin[0] = x + dx * def.offset;
    it.origin[2] = z + dz * def.offset;
    it.k = scale / SPINE_PX_PER_M;
    if (it.axes) it.axes = floorAxes(dx, dz);
    else it.screen = billboardAxes(camera.matrixWorld.elements, dx, dz);
    it.held = true;
    return true;
  }

  update(camera: THREE.Camera, dt: number): void {
    for (let n = this.live.length - 1; n >= 0; n--) {
      const it = this.live[n]!;
      it.t += dt * it.rate;
      const loop = it.key !== undefined;
      if (loop ? !it.held : it.t > it.animation.duration) {
        this.pool.push(this.live.splice(n, 1)[0]!.skeleton);
        continue;
      }
      if (loop) {
        it.t %= it.animation.duration;
        it.held = false;
      }
    }
    const geo = this.mesh.geometry;
    const pos = geo.attributes.position!.array as Float32Array;
    const uv = geo.attributes.uv!.array as Float32Array;
    const tint = geo.attributes.tint!.array as Float32Array;
    const solid = geo.attributes.solid!.array as Float32Array;
    const index = geo.index!.array as Uint16Array;
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    const w = this.scratch;
    let nv = 0;
    let ni = 0;
    for (const it of this.live) {
      const sk = it.skeleton;
      it.animation.apply(sk, it.t, it.t, false, this.noEvents, 1, MixBlend.setup, MixDirection.mixIn);
      sk.updateWorldTransform(Physics.none);
      const ax: Vec3 = it.axes?.x ?? [0, 1, 2].map((c) => e[c]! * it.screen.x[0] + e[4 + c]! * it.screen.x[1]) as Vec3;
      const ay: Vec3 = it.axes?.y ?? [0, 1, 2].map((c) => e[c]! * it.screen.y[0] + e[4 + c]! * it.screen.y[1]) as Vec3;
      const [ox, oy, oz] = it.origin;
      for (const slot of sk.drawOrder) {
        const att = slot.getAttachment();
        let count: number;
        let uvs: ArrayLike<number>;
        let tris: readonly number[];
        if (att instanceof RegionAttachment) {
          count = 4;
          att.computeWorldVertices(slot, w, 0, 2);
          uvs = att.uvs;
          tris = QUAD;
        } else if (att instanceof MeshAttachment) {
          count = att.worldVerticesLength >> 1;
          if (count * 2 > w.length) continue;
          att.computeWorldVertices(slot, 0, att.worldVerticesLength, w, 0, 2);
          uvs = att.uvs;
          tris = att.triangles;
        } else continue;
        const a = it.opacity * sk.color.a * slot.color.a * att.color.a;
        if (a < 0.004 || nv + count > MAX_VERTICES || ni + tris.length > MAX_INDICES) continue;
        const r = sk.color.r * slot.color.r * att.color.r;
        const g = sk.color.g * slot.color.g * att.color.g;
        const b = sk.color.b * slot.color.b * att.color.b;
        const s = slot.data.blendMode === BlendMode.Additive ? 0 : 1;
        for (let v = 0; v < count; v++) {
          const px = w[v * 2]! * it.k;
          const py = w[v * 2 + 1]! * it.k;
          const o = nv + v;
          pos[o * 3] = ox + ax[0] * px + ay[0] * py;
          pos[o * 3 + 1] = oy + ax[1] * px + ay[1] * py;
          pos[o * 3 + 2] = oz + ax[2] * px + ay[2] * py;
          uv[o * 2] = uvs[v * 2]!;
          uv[o * 2 + 1] = uvs[v * 2 + 1]!;
          tint[o * 4] = r;
          tint[o * 4 + 1] = g;
          tint[o * 4 + 2] = b;
          tint[o * 4 + 3] = a;
          solid[o] = s;
        }
        for (let i = 0; i < tris.length; i++) index[ni + i] = nv + tris[i]!;
        nv += count;
        ni += tris.length;
      }
    }
    this.mesh.visible = ni > 0;
    geo.setDrawRange(0, ni);
    if (ni > 0) {
      for (const name of ["position", "uv", "tint", "solid"]) geo.attributes[name]!.needsUpdate = true;
      geo.index!.needsUpdate = true;
    }
  }

  clear(): void {
    for (const it of this.live) this.pool.push(it.skeleton);
    this.live.length = 0;
    this.mesh.visible = false;
  }

  /** Triangles drawn on the last update (for checks in the browser). */
  get triangles(): number {
    return this.mesh.visible ? this.mesh.geometry.drawRange.count / 3 : 0;
  }
}

export interface PlayOptions {
  /** An empowered strike: the entry's `empoweredScale` applies. */
  empowered?: boolean;
  /** A size multiplier on top of the entry's own. */
  scale?: number;
  /** Stretch or squeeze the effect to last this many seconds (a telegraph as long as its delay). */
  seconds?: number;
}

/** A skeleton file as loaded: its data and its page. */
interface SpineFile {
  data: SkeletonData;
  texture: THREE.Texture;
}

/**
 * The skeleton files fetched so far, by url, for the session: every view plays from the same data and draws with the
 * same page (shared: a view going away leaves it on the renderer, gfx.ts `release`). A file that failed is asked for
 * again by the next view.
 */
const files = new Map<string, Promise<SpineFile>>();

function loadFile(base: string, file: string): Promise<SpineFile> {
  const url = (ext: string) => `${base}/${file}/${file}.${ext}`;
  let pending = files.get(url(""));
  if (pending) return pending;
  const get = async (ext: string) => {
    const r = await fetch(asset(url(ext)));
    if (!r.ok) throw new Error(`${url(ext)}: ${r.status}`);
    return r;
  };
  pending = Promise.all([get("atlas").then((r) => r.text()), get("skel").then((r) => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(asset(url("png")))]).then(([atlasText, skel, texture]) => {
    const { atlas, data } = parseSpine(atlasText, new Uint8Array(skel));
    if (atlas.pages.length !== 1) throw new Error(`${url("atlas")}: ${atlas.pages.length} pages, one is supported`);
    // Spine UVs count from the top-left of the page.
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    return { data, texture: shareTexture(texture) };
  });
  pending.catch(() => files.delete(url("")));
  files.set(url(""), pending);
  return pending;
}

/** Every Spine effect of the manifest, played by id. An effect that is not loaded (yet) is simply not played. */
export class SpineFx {
  private readonly sheets = new Map<string, SpineSheet>();

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly baseUrl = "/vfx",
  ) {}

  /** Loads every skeleton file. One that fails does not take the others with it: it is reported when all are done. */
  async load(): Promise<void> {
    const results = await Promise.allSettled(
      spineFiles().map(async (file) => {
        const { data, texture } = await loadFile(this.baseUrl, file);
        this.sheets.set(file, new SpineSheet(this.scene, data, texture));
      }),
    );
    const failed = results.filter((r) => r.status === "rejected").map((r) => String(r.reason));
    if (failed.length) throw new Error(failed.join("; "));
  }

  /**
   * Plays the effect `id` for an event at (x, z) whose blow goes along the unit vector (dx, dz).
   * Returns false when there is nothing to play, so the caller can fall back to plain particles.
   */
  play(id: string | undefined, camera: THREE.Camera, x: number, z: number, dx: number, dz: number, opts: PlayOptions = {}): boolean {
    if (!isSpineVfx(id)) return false;
    const def: SpineEffectDef = SPINE_VFX[id];
    if (def.loop) return false;
    const scale = (def.scale ?? 1) * (opts.scale ?? 1) * (opts.empowered ? (def.empoweredScale ?? 1) : 1);
    return this.sheets.get(def.file)?.play(def, camera, x, z, dx, dz, scale, opts.seconds) ?? false;
  }

  /**
   * Keeps the looping effect `id` playing for `holder` (a unit or projectile id) at (x, z), turned along the unit
   * vector (dx, dz): call it every frame while it should show. It follows what it is given and ends on the first
   * update it was not held for.
   */
  hold(id: string | undefined, holder: number, camera: THREE.Camera, x: number, z: number, dx = 1, dz = 0, scale = 1): boolean {
    if (!isSpineVfx(id)) return false;
    const def: SpineEffectDef = SPINE_VFX[id];
    if (!def.loop) return false;
    return this.sheets.get(def.file)?.hold(`${id}:${holder}`, def, camera, x, z, dx, dz, (def.scale ?? 1) * scale) ?? false;
  }

  /**
   * Compiles the sheets' shader and uploads their pages before the fight (call once they are loaded): the first effect
   * played would otherwise do both mid-frame (docs/PERFORMANCE.md §1).
   */
  warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene, alive: () => boolean): Promise<unknown> {
    return Promise.all([...this.sheets.values()].map((sheet) => sheet.warm(renderer, camera, scene, alive).catch((e: unknown) => console.warn("[spine warm-up]", e))));
  }

  update(camera: THREE.Camera, dt: number): void {
    for (const sheet of this.sheets.values()) sheet.update(camera, dt);
  }

  clear(): void {
    for (const sheet of this.sheets.values()) sheet.clear();
  }

  /** Triangles drawn on the last update, over all sheets (for checks in the browser). */
  get triangles(): number {
    let n = 0;
    for (const sheet of this.sheets.values()) n += sheet.triangles;
    return n;
  }
}
