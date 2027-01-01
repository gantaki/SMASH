// Sudden death's mark on the world, drawn inside the toon materials themselves (ADR 0053): no pass over the frame, no
// mesh per object. Every toon material (and every outline) carries this patch:
//
// - Outside the safe zone a fragment is drained to a cold monochrome, darkened the further out it is, under a dark
//   mist that drifts over the world (pinned to the ground, so it does not slide with a body): the limbo.
// - Past the void's edge (sudden death's second circle) the arena is gone. A thing (a crate, a wall, the rim, the
//   stands) is eaten by a ragged lip of the void's light and then cut out; the ground is not cut, the void's floor
//   (Hazards.ts) lies over it; a body (a champion, a companion) is never eaten, it is a dark silhouette with a rim of
//   the void's light, unless it melts (a champion who died in the void).
//
// One block of uniforms shared by all of them (`ZONE`), set by Hazards every frame; strength 0 until sudden death.
// Cutting (`discard`) is compiled only into the void's variant of each program (ZONE_VOID): a program that can discard
// loses the GPU's early depth rejection, so the fight before the void pays nothing for it. Sudden death switches every
// material to its void variant at once (`setVoid`), and GameView compiles those variants before the fight
// (`warmVoid`), so nothing compiles when it starts (docs/PERFORMANCE.md §1). Team rings, health bars and every effect
// are not toon: they keep their colour, so dangers stay readable.

import * as THREE from "three";

/** The shared uniforms (Hazards.ts writes them). */
export const ZONE = {
  /** The safe zone's radius, and how far its mark has come up (0..1). */
  uZoneR: { value: 999 },
  uZoneK: { value: 0 },
  /** Seconds, for the mist's drift. */
  uZoneT: { value: 0 },
  /** The monochrome's tint (linear), the mist's colour, how dark, how much colour is kept, how much mist. */
  uZTint: { value: new THREE.Vector3(0.66, 0.78, 1.28) },
  uZFog: { value: new THREE.Color("#14162a") },
  uZDark: { value: 0.34 },
  uZSat: { value: 0 },
  uZMist: { value: 0.42 },
  /** Metres past the edge to the darkest (half again as dark). */
  uZDeep: { value: 4.5 },
  /** The void's radius, and its strength (0..1). */
  uVoidR: { value: 999 },
  uVoidK: { value: 0 },
  /** The void's light: the lip of what it eats, the rim of a body in it. */
  uVoidRim: { value: new THREE.Color("#9a86ff") },
};

/** What a material is to the void: a thing is eaten, a body only darkens (or melts), the ground is covered. */
export type ZoneRole = "thing" | "body" | "ground";
const ROLE: Record<ZoneRole, number> = { thing: 0, body: 1, ground: 2 };

/** A material's own part of the patch: its role, and how far a dead body has melted (0..1). */
interface ZoneOwn {
  uZRole: { value: number };
  uZMelt: { value: number };
}

const own = new WeakMap<THREE.Material, ZoneOwn>();
/** Every patched material, so `setVoid` can switch their programs. Weak: a dropped material is not held. */
const patched = new Set<WeakRef<THREE.Material>>();
let voidOn = false;

const GLSL = /* glsl */ `
uniform float uZoneR,uZoneK,uZoneT,uZDark,uZSat,uZMist,uZDeep,uVoidR,uVoidK,uZRole,uZMelt;
uniform vec3 uZTint,uZFog,uVoidRim;
varying vec3 vZoneP;
float zh(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float zn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(zh(i),zh(i+vec2(1,0)),f.x),mix(zh(i+vec2(0,1)),zh(i+vec2(1,1)),f.x),f.y);}
// How far into being eaten this fragment is (> 0: gone). A thing: the void's ragged edge, all of it inside the void's
// circle (the sim takes a thing off once the void has passed all of it, hazards.ts). A body: its melt. The ground: never.
float zoneBite(){
  if(uZRole>1.5) return -9.0;
  #ifdef ZONE_SCENERY
  if(vZoneP.y<0.0) return -9.0;
  #endif
  vec2 w=vZoneP.xz;
  float n=0.6*zn(w*1.6+vZoneP.y*0.9)+0.4*zn(w*4.2-vZoneP.y*2.3+3.0);
  if(uZRole>0.5) return uZMelt>0.0?uZMelt*1.5-0.25-n:-9.0;
  return uVoidK>0.0?length(w)-uVoidR+0.45+(n-0.5)*0.9:-9.0;
}
vec3 zoneLimbo(vec3 c,vec3 nV,vec3 vV){
  #ifdef ZONE_VOID
  float f=zoneBite();
  if(f>0.0) discard;
  #endif
  vec2 w=vZoneP.xz; float l=length(w);
  float d=l-uZoneR; float k=smoothstep(-0.1,0.6,d)*uZoneK;
  if(k<=0.001) return c;
  vec2 q=w*0.22;
  float m=0.6*zn(q+vec2(uZoneT*0.05,uZoneT*0.02))+0.4*zn(q*2.1-vec2(uZoneT*0.03,uZoneT*0.06)+5.0);
  float lum=dot(c,vec3(0.2126,0.7152,0.0722));
  vec3 o=mix(uZTint*lum,c,uZSat)*uZDark;
  o*=1.0-0.5*smoothstep(0.0,uZDeep,d);
  o=mix(o,uZFog,uZMist*(0.2+1.1*smoothstep(0.25,0.85,m)));
  if(uVoidK>0.0&&uZRole>0.5&&uZRole<1.5){
    // A body in the void: a dark silhouette with a rim of its light.
    float fres=pow(1.0-clamp(abs(dot(nV,vV)),0.0,1.0),3.0);
    o=mix(o,uZFog*0.12+uVoidRim*fres*0.6,smoothstep(-0.5,0.5,l-uVoidR)*uVoidK);
  }
  #ifdef ZONE_VOID
  // The burning lip of what is being eaten, and the darkness just before it.
  float lip=smoothstep(-0.22,0.0,f);
  o=mix(o,o*0.3,smoothstep(-0.9,-0.2,f))+uVoidRim*lip*lip*1.6;
  #endif
  return mix(c,o,k);
}
`;

/** The world position, for the fragment: after skinning and morphs, through the instance's matrix. */
const VERTEX = `
  vec4 zoneW=vec4(transformed,1.0);
  #ifdef USE_INSTANCING
  zoneW=instanceMatrix*zoneW;
  #endif
  vZoneP=(modelMatrix*zoneW).xyz;`;

const ownOf = (m: THREE.Material): ZoneOwn => {
  let o = own.get(m);
  if (!o) own.set(m, (o = { uZRole: { value: 0 }, uZMelt: { value: 0 } }));
  return o;
};

/** Whether this material's program is the void's variant now (the ground never is: it is not cut). */
const cuts = (m: THREE.Material): boolean => voidOn && ownOf(m).uZRole.value !== ROLE.ground;

/**
 * Adds the patch to a material, on top of what its own `onBeforeCompile` does (`base`). `kind` is the program's key
 * without the patch's part. `colour`: a toon surface (drained, darkened, cut); otherwise an outline (only cut).
 */
export function zonePatch<M extends THREE.Material>(m: M, kind: string, colour: boolean, base?: (shader: THREE.WebGLProgramParametersWithUniforms) => void): M {
  const mine = ownOf(m);
  m.onBeforeCompile = (shader) => {
    base?.(shader);
    Object.assign(shader.uniforms, ZONE, mine);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vZoneP;\nvoid main() {")
      .replace("#include <project_vertex>", `#include <project_vertex>${VERTEX}`);
    shader.fragmentShader = (cuts(m) ? "#define ZONE_VOID\n" : "") + shader.fragmentShader.replace("void main() {", `${GLSL}\nvoid main() {`);
    shader.fragmentShader = colour
      ? shader.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight = zoneLimbo(outgoingLight, normalize(normal), normalize(vViewPosition));\n#include <opaque_fragment>")
      : shader.fragmentShader.replace("#include <opaque_fragment>", "#ifdef ZONE_VOID\nif (zoneBite() > 0.0) discard;\n#endif\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => `${kind}${cuts(m) ? "-void" : ""}`;
  patched.add(new WeakRef(m));
  return m;
}

/** The patch as a scenery shader calls it: `zoneAt` in the vertex shader, `zoneMark` on the linear colour. */
const SCENERY_VERTEX = `varying vec3 vZoneP;
void zoneAt(vec3 world){vZoneP=world;}
`;
const SCENERY_FRAGMENT = `#define ZONE_SCENERY
${GLSL}
vec3 zoneMark(vec3 c){return zoneLimbo(c,vec3(0.0),vec3(0.0));}
`;

/**
 * The same patch for scenery drawn with a shader of its own (the distant props, `sets/`): always a thing. Its vertex
 * shader says where it stands with `zoneAt(world position)`, its fragment shader passes its colour through
 * `zoneMark(colour)`. What lies under the floor is not cut: the void's floor (ZoneFloor.ts) is drawn over it, and the
 * point of the edge that is seen there is not the one over it.
 *
 * Anything that reaches above the floor and is welded or instanced round the arena needs this (or a toon material):
 * hiding by distance (World.setVoid) takes a mesh whole, and such a mesh always has a part inside the void's circle.
 */
export function zoneScenery(m: THREE.ShaderMaterial): THREE.ShaderMaterial {
  Object.assign(m.uniforms, ZONE, ownOf(m));
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = SCENERY_VERTEX + shader.vertexShader;
    shader.fragmentShader = (cuts(m) ? "#define ZONE_VOID\n" : "") + SCENERY_FRAGMENT + shader.fragmentShader;
  };
  m.customProgramCacheKey = () => (cuts(m) ? "scenery-void" : "scenery");
  patched.add(new WeakRef(m));
  return m;
}

/** Sets what every patched material under `root` is to the void (a champion's model: "body"). */
export function setZoneRole(root: THREE.Object3D | THREE.Material, role: ZoneRole): void {
  const set = (m: THREE.Material) => {
    const o = ownOf(m);
    if (o.uZRole.value === ROLE[role]) return;
    const wasGround = o.uZRole.value === ROLE.ground;
    o.uZRole.value = ROLE[role];
    // The ground's program has no void variant: a change to or from it changes the program.
    if (wasGround || role === "ground") m.needsUpdate = true;
  };
  if (root instanceof THREE.Material) {
    set(root);
    return;
  }
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) if (own.has(m)) set(m);
  });
}

/** How far a body's materials have melted away (0 whole, 1 gone): a champion who died in the void. */
export function setZoneMelt(mats: Iterable<THREE.Material>, k: number): void {
  for (const m of mats) {
    const o = own.get(m);
    if (o) o.uZMelt.value = k;
  }
}

/**
 * Switches every patched material to its void variant (or back). Its programs are compiled before the fight
 * (GameView's warm-up), so this costs a lookup per material, not a compile.
 */
export function setVoid(on: boolean): void {
  if (on === voidOn) return;
  voidOn = on;
  for (const ref of patched) {
    const m = ref.deref();
    if (!m) patched.delete(ref);
    else if (ownOf(m).uZRole.value !== ROLE.ground) m.needsUpdate = true;
  }
}

export const voidIsOn = (): boolean => voidOn;

/** Back to no sudden death at all: a match's view is going away, the next must not start in its void. */
export function resetZone(): void {
  setVoid(false);
  ZONE.uZoneK.value = ZONE.uVoidK.value = 0;
  ZONE.uZoneR.value = ZONE.uVoidR.value = 999;
}

/** Whether the material carries the patch (what does not, the void cannot eat: World hides it by distance). */
export const isZoned = (m: THREE.Material): boolean => own.has(m);
