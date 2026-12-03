// Sudden death on the ground: the safe zone's edge (a thin pale line), the dark mist drifting outside it, and past the
// void's ragged edge a window into space. What it does to the world standing on that ground is the toon patch
// (zone.ts); this layer only lies over the floor.
//
// One ring built once: its inner edge just inside the zone, its outer far past the arena, both moved by the vertex
// shader (nothing is rebuilt as the zone closes). Premultiplied blending, so one draw darkens what is under it (alpha)
// and adds the light (rgb). Past the void it is opaque: the arena's ground, the chasm, the rift under it are covered.
// Space is the view ray carried on under the floor to layers at fixed depths, so the stars move with parallax as the
// camera follows (a hole, not a picture on the ground). No texture; a few value-noise samples, the stars only past the
// void.

import * as THREE from "three";

/** The zone's line, its glow, the mist's tint. */
const HOT = new THREE.Color("#d8d0ff");
const MID = new THREE.Color("#5a3cff");
const ASH = new THREE.Color("#0e1020");
/** Space: the dark of it, and the nebula. */
const VOID_A = new THREE.Color("#2a1a6e");
const VOID_B = new THREE.Color("#6a2aa8");
/** How dense the mist outside the zone lies. */
const MIST = 0.5;
/** How far inside the zone the ring starts (the line's inner glow), and how far out it reaches. */
const INNER = 1;
const OUTER = 140;
/** Over the floor's paint and its marks (FLOOR_MARK_ORDER), under the telegraphs: a danger is never hidden. */
export const ZONE_FLOOR_ORDER = -0.25;
const HEIGHT = 0.045;
/**
 * Metres the void's drawn edge is pulled in from its circle: its jag reaches out to the circle and no further, so
 * what stands on the drawn void is in it (it is hurt as such, and a thing the void has passed is taken off).
 */
const VOID_PULL = 0.55;

const VERT = /* glsl */ `
attribute float aT;
uniform float uIn, uOut;
varying vec2 vP;
void main() {
  float r = mix(uIn, uOut, aT);
  vec3 p = vec3(position.x * r, 0.0, position.z * r);
  vP = p.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec3 uHot, uMid, uAsh, uVoidA, uVoidB;
uniform float uR, uVoidR, uTime, uA, uVoidK, uMist;
varying vec2 vP;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm3(vec2 p){return 0.5*n2(p)+0.25*n2(p*2.03+vec2(7.1,3.3))+0.125*n2(p*4.07+vec2(1.7,9.2));}
vec2 hh(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(0.1031,0.1030,0.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float stars(vec2 p,float cell,float keep,float rad){vec2 c=floor(p/cell);vec2 h=hh(c);if(h.x>keep)return 0.0;
  vec2 pt=(c+0.2+0.6*hh(c+17.0))*cell;return smoothstep(rad,0.0,length(p-pt))*(0.35+0.65*h.y);}
// Where the view ray through this point of the floor meets a layer D metres under it.
vec2 below(float D){vec3 dir=vec3(vP.x,${HEIGHT},vP.y)-cameraPosition;return vP+dir.xz*(D/max(0.5,-dir.y));}
void main(){
  float l=length(vP);
  // The void: a jagged edge pinned to the ground, all of it inside its circle. (Its width comes first, out of any
  // branch: a derivative needs every pixel of the quad.)
  float dv=l-uVoidR+${VOID_PULL.toFixed(2)}+(n2(vP*0.6)-0.5)*0.8+(n2(vP*1.8+3.1)-0.5)*0.3;
  float aa=fwidth(dv)*1.5;
  float kv=smoothstep(-aa,aa,dv)*uVoidK;
  float lip=exp(-dv*dv/0.004)*uVoidK;
  vec3 glow=mix(uMid,uHot,0.45)*lip*0.55+uMid*exp(-abs(dv)*3.0)*0.2*uVoidK;
  float mist=0.0;
  // The zone's line and the mist: not where space covers all (most of the screen once the void is in).
  if(kv<0.999){
    float d=l-uR+(n2(vP*0.35+vec2(0.0,uTime*0.1))-0.5)*0.2;
    glow+=uHot*exp(-d*d/0.003)*0.35+uMid*(d>0.0?exp(-d*4.0):exp(d*5.0))*0.08;
    if(d>0.0){
      float m=fbm3(vP*0.16+vec2(uTime*0.06,uTime*0.025));
      float m2=n2(vP*0.45-vec2(uTime*0.03,uTime*0.07));
      mist=smoothstep(0.0,0.8,d)*smoothstep(0.35,0.78,m*0.85+m2*0.4)*uMist;
    }
  }
  vec3 space=uVoidA*0.12;
  if(kv>0.0){
    float far=exp(-max(dv,0.0)*0.9);
    vec2 p1=below(5.0),p2=below(11.0),p3=below(24.0);
    space+=uVoidB*smoothstep(0.35,0.85,fbm3(p1*0.09+vec2(uTime*0.012,0.0)))*0.4;
    space+=uVoidA*smoothstep(0.3,0.9,fbm3(p3*0.05+7.0))*0.3;
    glow+=vec3(0.85,0.88,1.0)*(stars(p2,1.1,0.32,0.075)*0.9+stars(p3,0.75,0.45,0.05)*0.55)*kv;
    space+=uMid*far*0.3;
  }
  vec3 tint=mix(uAsh,space,kv);
  float alpha=mix(mist,1.0,kv);
  // The tint and the glow brought to the screen's colour space each on its own, then mixed premultiplied: a dark tint
  // stays dark (converting tint*alpha would lift it).
  gl_FragColor=vec4(tint,1.0);
  #include <colorspace_fragment>
  vec3 tOut=gl_FragColor.rgb;
  gl_FragColor=vec4(glow,1.0);
  #include <colorspace_fragment>
  gl_FragColor=vec4((tOut*alpha+gl_FragColor.rgb)*uA,alpha*uA);
}`;

function ringGeometry(segments: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const t: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pos.push(Math.cos(a), 0, Math.sin(a), Math.cos(a), 0, Math.sin(a));
    t.push(0, 1);
  }
  // Wound to face up.
  for (let i = 0; i < segments; i++) {
    const o = i * 2;
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aT", new THREE.Float32BufferAttribute(t, 1));
  g.setIndex(idx);
  return g;
}

export class ZoneFloor {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly u: Record<string, THREE.IUniform>;

  constructor() {
    this.u = {
      uHot: { value: HOT },
      uMid: { value: MID },
      uAsh: { value: ASH },
      uVoidA: { value: VOID_A },
      uVoidB: { value: VOID_B },
      uIn: { value: 0 },
      uOut: { value: OUTER },
      uR: { value: 999 },
      uVoidR: { value: 999 },
      uTime: { value: 0 },
      uA: { value: 0 },
      uVoidK: { value: 0 },
      uMist: { value: MIST },
    };
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(ringGeometry(192), material);
    this.mesh.position.y = HEIGHT;
    this.mesh.renderOrder = ZONE_FLOOR_ORDER;
    // Its shape is the vertex shader's: the geometry's own bounds mean nothing.
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** `zone` and `void` radii, `a` how far it has come up (0..1), `voidK` how far the void has (0..1). */
  set(zone: number, voidR: number, a: number, voidK: number, time: number): void {
    const u = this.u;
    this.mesh.visible = a > 0.001;
    u.uIn!.value = Math.max(0, zone - INNER);
    u.uR!.value = zone;
    u.uVoidR!.value = voidR;
    u.uA!.value = a;
    u.uVoidK!.value = voidK;
    u.uTime!.value = time;
  }
}
