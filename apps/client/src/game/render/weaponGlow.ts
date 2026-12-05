// The weapon in a model's hand, lit while its chain's last swing is ready (ConeAbility.combo): Rosmar's harpoon glows
// while his next thrust of the Gaff is the one that hooks. A shell over the weapon's own triangles (those bound only to
// its bone, as extract_prop.py cuts a thrown prop), on the same skeleton, drawn added onto it: it bends with every clip,
// and needs nothing from the model's build. Presentation only. Drawn, never a light (docs/VFX_GUIDE.md §0).
//
// It charges up over CHARGE seconds the moment the chain reaches its last swing (bright, then settling), then holds a
// steady glow until the swing is made (it flashes out) or the chain runs out (it fades). Nothing flickers.

import * as THREE from "three";
import { canvasTexture } from "./gfx.ts";

/** Seconds of the charging up, right after the swing that readies the last one. */
export const CHARGE = 0.25;
/** The steady glow it settles to, and the peak of the charging up (opacity of the added shell). */
const HOLD = 0.75;
const PEAK = 1;
/** Seconds it takes to fade out when the chain runs out, and to flash out on the swing. */
const FADE = 0.3;
/** How far the halo stands out from the weapon (metres, in view space), and how bright it is beside the surface. */
const HALO = 0.06;
const HALO_SHARE = 0.45;
/** The soft glow on the weapon's head: its width (metres) and how bright it is beside the surface. */
const SPARK = 1.3;
const SPARK_SHARE = 1;
/** A vertex is the weapon's when this much of its weight is on the weapon's bone (extract_prop.py's WEIGHT). */
const WEIGHT = 0.98;

/** A soft round glow, white to clear, shared by every weapon's spark (made on first use). */
let dot: THREE.Texture | null = null;
const glowDot = (): THREE.Texture =>
  (dot ??= canvasTexture(64, 64, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.35, "rgba(255,255,255,0.45)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  }));

/** Where, on bone `bone`, the weapon's corner farthest from the bone reaches (its head), in the bone's own space. */
function weaponTip(mesh: THREE.SkinnedMesh, bone: number, index: readonly number[]): THREE.Vector3 {
  const pos = mesh.geometry.getAttribute("position");
  const toBone = mesh.skeleton.boneInverses[bone]!.clone().multiply(mesh.bindMatrix);
  const v = new THREE.Vector3();
  const tip = new THREE.Vector3();
  let far = -1;
  for (const i of index) {
    v.fromBufferAttribute(pos, i).applyMatrix4(toBone);
    const d = v.lengthSq();
    if (d > far) {
      far = d;
      tip.copy(v);
    }
  }
  return tip;
}

/** The weapon's triangles of one skinned mesh: those whose three corners ride bone `bone` alone. */
function weaponIndex(mesh: THREE.SkinnedMesh, bone: number): number[] {
  const g = mesh.geometry;
  const si = g.getAttribute("skinIndex");
  const sw = g.getAttribute("skinWeight");
  if (!si || !sw) return [];
  const on = (v: number): boolean => {
    for (let k = 0; k < 4; k++) if (si.getComponent(v, k) === bone && sw.getComponent(v, k) >= WEIGHT) return true;
    return false;
  };
  const index = g.getIndex();
  const count = index ? index.count : (g.getAttribute("position")?.count ?? 0);
  const out: number[] = [];
  for (let i = 0; i + 2 < count; i += 3) {
    const a = index ? index.getX(i) : i;
    const b = index ? index.getX(i + 1) : i + 1;
    const c = index ? index.getX(i + 2) : i + 2;
    if (on(a) && on(b) && on(c)) out.push(a, b, c);
  }
  return out;
}

export class WeaponGlow {
  private readonly surface: THREE.MeshBasicMaterial;
  private readonly halo: THREE.MeshBasicMaterial;
  private readonly spark: THREE.SpriteMaterial;
  private readonly shells: THREE.Object3D[];
  private primed = false;
  /** Seconds since it was primed (the charging up), or since it went out (the fade). */
  private t = 0;
  /** It went out on the swing (a flash out) rather than with the chain running out (a fade). */
  private spent = false;

  private constructor(surface: THREE.MeshBasicMaterial, halo: THREE.MeshBasicMaterial, spark: THREE.SpriteMaterial, shells: THREE.Object3D[]) {
    this.surface = surface;
    this.halo = halo;
    this.spark = spark;
    this.shells = shells;
  }

  /**
   * The glow over the triangles bound to bone `boneName` in `model`, or null when there are none (a model without the
   * bone, a placeholder). The shells are hidden until primed; they sit in the scene from the start, so the warm-up
   * compiles them (`warmHidden`).
   */
  static build(model: THREE.Object3D, boneName: string, color: THREE.ColorRepresentation): WeaponGlow | null {
    const surface = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      // Over the weapon's own surface, never behind it.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    // A halo: the same triangles pushed out along their normals and drawn from inside, so a weapon as thin as a pole
    // still reads from the camera's height as a soft band of light around it.
    const halo = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide });
    halo.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        mvPosition.xyz += normalize(transformedNormal) * ${HALO.toFixed(3)};
        gl_Position = projectionMatrix * mvPosition;`,
      );
    };
    halo.customProgramCacheKey = () => "weapon-glow-halo";
    const sources: THREE.SkinnedMesh[] = [];
    model.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.name !== "ink") sources.push(o as THREE.SkinnedMesh);
    });
    const shells: THREE.Object3D[] = [];
    // A soft glow on the weapon's head, facing the camera: the part of it that reads from above whatever the pose.
    const spark = new THREE.SpriteMaterial({ map: glowDot(), color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const src of sources) {
      const bone = src.skeleton.bones.findIndex((b) => b.name === boneName);
      if (bone < 0) continue;
      const index = weaponIndex(src, bone);
      if (!index.length) continue;
      const g = new THREE.BufferGeometry();
      // The source's own attributes (quantized or not, as packed), only a new index of the weapon's triangles.
      for (const name of ["position", "normal", "skinIndex", "skinWeight"]) {
        const attr = src.geometry.getAttribute(name);
        if (attr) g.setAttribute(name, attr);
      }
      g.setIndex(index);
      for (const material of g.getAttribute("normal") ? [surface, halo] : [surface]) {
        const shell = new THREE.SkinnedMesh(g, material);
        shell.name = "weapon-glow";
        shell.bindMode = src.bindMode;
        shell.bind(src.skeleton, src.bindMatrix);
        shell.position.copy(src.position);
        shell.quaternion.copy(src.quaternion);
        shell.scale.copy(src.scale);
        shell.frustumCulled = false;
        shell.castShadow = false;
        shell.renderOrder = 2;
        shell.raycast = () => undefined;
        shell.visible = false;
        src.parent?.add(shell);
        shells.push(shell);
      }
      const head = new THREE.Sprite(spark);
      head.name = "weapon-glow";
      head.position.copy(weaponTip(src, bone, index));
      // The bone may be scaled (a model's units): the glow is sized in metres of the world.
      const k = new THREE.Vector3();
      src.skeleton.bones[bone]!.getWorldScale(k);
      head.scale.setScalar(SPARK / Math.max(1e-6, k.x));
      head.renderOrder = 3;
      head.visible = false;
      src.skeleton.bones[bone]!.add(head);
      shells.push(head);
    }
    return shells.length ? new WeaponGlow(surface, halo, spark, shells) : null;
  }

  /** Seconds into the charging up, or -1 when it is not charging (for the sparks drawn into the weapon). */
  get charging(): number {
    return this.primed && this.t < CHARGE ? this.t : -1;
  }

  /**
   * Every frame: whether the chain's last swing is ready; `swung`, when it is not, whether the swing was made (it
   * flashes out) rather than the chain running out (it fades).
   */
  update(primed: boolean, swung: boolean, dt: number): void {
    if (primed !== this.primed) {
      this.spent = !primed && swung;
      this.primed = primed;
      this.t = 0;
    }
    this.t += dt;
    let opacity: number;
    if (primed) {
      // Charging: up to the peak over the first half of CHARGE, settling to the hold over the rest.
      const k = this.t / CHARGE;
      opacity = k < 0.5 ? PEAK * (k / 0.5) : k < 1 ? PEAK + (HOLD - PEAK) * ((k - 0.5) / 0.5) : HOLD;
    } else {
      // Out: the swing flashes it up once as it goes; a chain run out only fades.
      const k = Math.min(1, this.t / FADE);
      const from = this.spent ? PEAK : HOLD;
      opacity = this.t < FADE ? from * (1 - k) * (1 - k) : 0;
    }
    this.surface.opacity = opacity;
    this.halo.opacity = opacity * HALO_SHARE;
    this.spark.opacity = opacity * SPARK_SHARE;
    for (const s of this.shells) s.visible = opacity > 0.005;
  }

  /** Off at once (a death, a new round). */
  reset(): void {
    this.primed = false;
    this.t = FADE;
    this.surface.opacity = this.halo.opacity = this.spark.opacity = 0;
    for (const s of this.shells) s.visible = false;
  }
}
