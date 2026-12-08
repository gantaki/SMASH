// What a champion's model shows of its statuses (statusLooks.ts says what, this draws it):
//
// - On the body: a patch in the champion's own toon materials (on top of what they already carry: sudden death's mark,
//   zone.ts), so every status and every mix is uniforms on the program the model already has: a rim round the model,
//   the body paled, and up to three bands (feet, body, head) turned to a material. The patch is the same for every
//   champion: one program more for all of them, compiled with the models before the fight.
// - On the floor: the mark of the status at the feet (one ShaderMaterial, the kind a uniform).
// - Round the body: a shell for a protection (one ShaderMaterial).
// - Over the head: signs (sprites cut from one drawn sheet).
//
// Light, not ink: no outlines, nothing flickers (docs/VFX_GUIDE.md §0). Everything here is made when the view is,
// hidden, and the scene's warm-up compiles it (warmHidden): nothing compiles in the fight.

import * as THREE from "three";
import { STATUSES, type StatusId } from "@smash/content";
import type { Unit } from "@smash/sim";
import { LOOKS, MAX_GLYPHS, PLACES, glyphCount, reachOf, shownOn, type BandKind, type FloorKind, type Glyph, type Place, type Shown } from "./statusLooks.ts";

const BAND_KIND: Record<BandKind, number> = { frost: 1, vines: 2, char: 3, stone: 4, ink: 5, fog: 6, drain: 7, streams: 8, glow: 9, steel: 10 };
const FLOOR_KIND: Record<FloorKind, number> = { frost: 1, vines: 2, swirl: 3, cracks: 4, streaks: 5, ring: 6 };
const GLYPHS: readonly Glyph[] = ["star", "z", "drop", "heart", "eye", "moon", "spark"];

/** Where each place's band lies on the body, as shares of the model's height (the feet's top is the look's reach). */
const BAND_BODY: [number, number] = [0.36, 0.73];
const BAND_HEAD = 0.3;
/** How fast a place's look comes in and goes (per second); a new status in a place waits for the old one to go. */
const FADE_RATE = 7;
/** The rim's flash as it comes on, and how fast it settles. */
const RIM_FLASH = 1.0;
const RIM_SETTLE = 7;
/** How much a frozen model still moves (stun, sleep): a share of its clips' speed. */
const FROZEN_RATE = 0.08;
/** The floor mark's size (m), the shell's size round the body and its middle's height (m). */
const FLOOR_SIZE = 2.6;
const SHELL_SCALE = new THREE.Vector3(0.95, 1.35, 0.95);
const SHELL_Y = 1.2;
/**
 * Signs round the head: how far above it, how far out they circle (m), their size (m) and their speeds. Low and wide,
 * round the head rather than over it: from the game's camera what is over the head is under the health bar.
 */
const GLYPH_ABOVE = 0.12;
const GLYPH_RING = 0.62;
const GLYPH_SIZE: Record<Glyph, number> = { star: 0.6, z: 0.5, drop: 0.4, heart: 0.48, eye: 0.6, moon: 0.32, spark: 0.44 };
const GLYPH_SPIN: Record<Glyph, number> = { star: 3.6, z: 0.55, drop: 7, heart: 3.2, eye: 0, moon: 2.2, spark: 2.6 };
/** Embers off a burning body: a second, their colours. */
const EMBER_RATE = 34;
export const EMBER_A = "#ffb24d";
export const EMBER_B = "#8a1e00";

// ---------- the body ----------

const NOISE = /* glsl */ `
float sHash(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float sNoise(vec3 x){vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);
return mix(mix(mix(sHash(i),sHash(i+vec3(1,0,0)),f.x),mix(sHash(i+vec3(0,1,0)),sHash(i+vec3(1,1,0)),f.x),f.y),
mix(mix(sHash(i+vec3(0,0,1)),sHash(i+vec3(1,0,1)),f.x),mix(sHash(i+vec3(0,1,1)),sHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float sFbm(vec3 p){float a=0.5,s=0.0;for(int i=0;i<4;i++){s+=a*sNoise(p);p*=2.03;a*=0.5;}return s;}`;

const BANDS = 3;

const BODY_PARS = /* glsl */ `
uniform float sT,sRim,sPale,sDim,sY0,sY1,sNoiseK;
uniform vec3 sRimC,sCtr;
uniform vec4 sBandP[${BANDS}];
uniform vec3 sBandC[${BANDS}];
varying vec3 sSkin;
varying float sH;
${NOISE}
float sLum(vec3 c){return dot(c,vec3(0.299,0.587,0.114));}`;

// After the map: the body paled, then each band turns its stretch of the body to its material.
const BODY_DIFFUSE = /* glsl */ `
vec3 sEm=vec3(0.0);
if(sRim>0.0||sPale>0.0||sDim>0.0||sBandP[0].w+sBandP[1].w+sBandP[2].w>0.0){
  vec3 p=(sSkin-sCtr)*sNoiseK; float h=(sH-sY0)/max(sY1-sY0,0.001);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(sLum(diffuseColor.rgb))*1.05,sPale)*(1.0-sDim);
  for(int i=0;i<${BANDS};i++){
    vec4 bp=sBandP[i]; if(bp.w<=0.001) continue;
    vec3 c=sBandC[i];
    float hn=h+(sNoise(p*7.0+float(i)*3.1)-0.5)*0.06;
    float e=0.025;
    float m=smoothstep(bp.x-e,bp.x+e,hn)*(1.0-smoothstep(bp.y-e,bp.y+e,hn))*bp.w;
    if(m<=0.001) continue;
    float edge=((bp.y<1.0?exp(-pow((hn-bp.y)/0.022,2.0)):0.0)+(bp.x>0.0?exp(-pow((hn-bp.x)/0.022,2.0)):0.0))*bp.w;
    int k=int(bp.z+0.5);
    vec3 d=diffuseColor.rgb; float l=sLum(d);
    if(k==1){ // frost: faceted ice, the facets brighter, rime along its top
      float cell=sHash(floor(p*16.0)); vec3 ice=mix(c,vec3(1.0),0.5);
      d=mix(d,ice*(0.72+0.4*cell),m*0.88); sEm+=c*m*(0.12+0.2*cell)+c*edge*0.5;
    } else if(k==2){ // vines: two spirals wound round the limbs
      float a=atan(p.x,p.z);
      float s1=sin(a*3.0+p.y*11.0+sFbm(p*4.0)*3.0), s2=sin(-a*2.0+p.y*8.0+1.7+sNoise(p*5.0)*2.0);
      float v=max(smoothstep(0.35,0.75,s1),smoothstep(0.5,0.85,s2));
      d=mix(d*(1.0-0.25*m),mix(c*0.3,c*0.85,v),m*v*0.95); sEm+=c*m*v*0.14+c*edge*0.2;
    } else if(k==3){ // char: soot in patches, cracks of heat that breathe as a whole, embers drifting up
      float n=sFbm(p*4.0+vec3(0.0,-sT*0.25,0.0));
      d=mix(d,d*0.25+vec3(0.035,0.02,0.012),m*smoothstep(0.32,0.62,n)*0.92);
      float cn=sFbm(p*4.5);
      float crack=1.0-smoothstep(0.0,0.07,abs(cn-0.5));
      float core=1.0-smoothstep(0.0,0.025,abs(cn-0.5));
      float ember=smoothstep(0.76,0.93,sNoise(p*vec3(9.0,4.0,9.0)-vec3(0.0,sT*1.8,0.0)));
      float breath=0.85+0.15*sin(sT*3.0);
      d=mix(d,vec3(0.05,0.025,0.015),m*crack*0.7);
      sEm+=m*(c*crack*0.55*breath+vec3(1.0,0.75,0.35)*core*0.5*breath+c*ember*0.8);
    } else if(k==4){ // stone
      float n=sFbm(p*7.0); float crack=1.0-smoothstep(0.0,0.035,abs(sFbm(p*6.0+5.0)-0.5));
      d=mix(d,mix(vec3(0.5,0.46,0.42),c,0.35)*(0.75+0.45*n)*(1.0-0.65*crack),m*0.95); sEm+=c*edge*0.3;
    } else if(k==5){ // ink running down from the head
      float n=sFbm(p*3.0+vec3(0.0,sT*0.6,0.0));
      d=mix(d,c*0.12,m*0.88); sEm+=c*m*(0.06+0.16*n)+c*edge*0.9;
    } else if(k==6){ // fog: a milky veil
      d=mix(d,vec3(0.82),m*0.65); sEm+=c*m*(0.25+0.15*sFbm(p*3.0+vec3(sT*0.3)));
    } else if(k==7){ // drain: the colour leaves, dull veins show
      d=mix(d,vec3(l)*mix(vec3(1.0),c,0.55)*0.62,m*0.85);
      float vein=1.0-smoothstep(0.0,0.03,abs(sFbm(p*7.0)-0.5)); sEm+=c*m*vein*0.55;
    } else if(k==8){ // streams: light rising up the body
      float a=atan(p.x,p.z);
      float s=fract(p.y*2.2-sT*0.8+sNoise(vec3(a*1.6,0.0,0.0))*0.9);
      float st=smoothstep(0.78,0.97,s)*(0.5+0.5*sNoise(vec3(a*4.0,p.y*2.0,1.0)));
      d=mix(d,mix(d,c,0.12),m); sEm+=c*m*st*1.0;
    } else if(k==9){ // glow fading upward from the soles
      float g=1.0-clamp((h-bp.x)/max(bp.y-bp.x,0.01),0.0,1.0);
      d=mix(d,mix(d,c,0.3),m); sEm+=c*m*g*g*0.8;
    } else if(k==10){ // steel: cold, its colour gone
      d=mix(d,vec3(l)*mix(vec3(1.0),c,0.6)*1.08,m*0.75); sEm+=c*edge*0.35;
    }
    diffuseColor.rgb=d;
  }
}`;

const BODY_EMISSIVE = /* glsl */ `
if(sRim>0.0){
  float ndv=abs(dot(normalize(normal),normalize(vViewPosition)));
  totalEmissiveRadiance+=sRimC*pow(1.0-ndv,3.2)*0.75*sRim;
}
totalEmissiveRadiance+=sEm;`;

/** The uniforms every material of one model shares (the model's statuses), and the ones each has of its own. */
interface BodyUniforms {
  sT: { value: number };
  sRim: { value: number };
  sPale: { value: number };
  sDim: { value: number };
  sY0: { value: number };
  sY1: { value: number };
  sRimC: { value: THREE.Color };
  sBody: { value: THREE.Matrix4 };
  sBandP: { value: THREE.Vector4[] };
  sBandC: { value: THREE.Color[] };
}

/**
 * Puts the status patch on a model's toon materials, on top of what each already does. `body`: the object whose space
 * the bands are measured in (its feet at y = 0), `y0`..`y1` the model's height in it. Each material reads its noise
 * from the mesh's rest pose, scaled to the body (`noise`): the frost and the vines stay on the skin as it moves.
 */
function patchBody(mats: readonly THREE.Material[], shared: BodyUniforms, noise: Map<THREE.Material, { ctr: THREE.Vector3; k: number }>): void {
  for (const m of mats) {
    if (m.userData.statusPatched) continue;
    m.userData.statusPatched = true;
    const n = noise.get(m) ?? { ctr: new THREE.Vector3(), k: 1 };
    const own = { sCtr: { value: n.ctr }, sNoiseK: { value: n.k } };
    const base = m.onBeforeCompile.bind(m);
    const baseKey = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      base(shader, renderer);
      Object.assign(shader.uniforms, shared, own);
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "uniform mat4 sBody;\nvarying vec3 sSkin;\nvarying float sH;\nvoid main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nsSkin = position;")
        .replace("#include <project_vertex>", "sH = (sBody * modelMatrix * vec4(transformed, 1.0)).y;\n#include <project_vertex>");
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", `${BODY_PARS}\nvoid main() {`)
        .replace("#include <map_fragment>", `#include <map_fragment>\n${BODY_DIFFUSE}`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${BODY_EMISSIVE}`);
    };
    m.customProgramCacheKey = () => `${baseKey()}+status`;
    m.needsUpdate = true;
  }
}

/** The rest-pose scale of each material's noise: the meshes' own units turned to the body's (about a metre). */
function noiseScales(body: THREE.Object3D, height: number): Map<THREE.Material, { ctr: THREE.Vector3; k: number }> {
  const out = new Map<THREE.Material, { ctr: THREE.Vector3; k: number }>();
  // A skinned model's meshes share their rest-pose units (a packed model's are quantized): one box for all of them.
  const skinBox = new THREE.Box3();
  const skinned: THREE.SkinnedMesh[] = [];
  const bodyScale = new THREE.Vector3();
  body.getWorldScale(bodyScale);
  const s = new THREE.Vector3();
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      skinBox.union(g.boundingBox!);
      skinned.push(mesh as THREE.SkinnedMesh);
      return;
    }
    // A rigid part: its own units, through its scale, to the body's.
    mesh.getWorldScale(s);
    const k = s.y / Math.max(bodyScale.y, 1e-6);
    for (const m of mats) if (!out.has(m)) out.set(m, { ctr: new THREE.Vector3(), k });
  });
  if (skinned.length) {
    const ctr = skinBox.getCenter(new THREE.Vector3());
    const k = height / Math.max(skinBox.max.y - skinBox.min.y, 1e-6);
    for (const mesh of skinned) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) out.set(m, { ctr, k });
  }
  return out;
}

// ---------- the floor ----------

const DECAL_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const DECAL_FRAG = /* glsl */ `uniform float uT,uKind,uA,uSeed; uniform vec3 uC; varying vec2 vUv; ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.6; float r=length(q); float a=atan(q.y,q.x); vec4 o=vec4(0.0); int k=int(uKind+0.5);
  if(k==1){ // frost: a patch of rime with needles
    float n=sFbm(vec3(q*3.0,uSeed)); float edge=0.72+0.22*n+0.1*pow(abs(sin(a*9.0+n*3.0)),6.0);
    float inside=1.0-smoothstep(edge-0.07,edge,r);
    float spokes=pow(abs(sin(a*13.0+sFbm(vec3(q*2.0,1.0))*4.0)),16.0)*smoothstep(0.15,0.85,r);
    float grain=sFbm(vec3(q*7.0,uSeed+3.0));
    o=vec4(mix(uC,vec3(1.0),0.3+0.45*spokes),inside*(0.16+0.6*spokes+0.18*grain)*(0.55+0.45*smoothstep(0.2,0.75,r)));
  } else if(k==2){ // vines: tendrils in a ring round the feet, a leaf here and there
    float n=sFbm(vec3(q*2.5,uSeed));
    float t1=abs(sin(a*4.0+r*7.0+n*2.5)), t2=abs(sin(-a*3.0+r*9.0+1.3+n*2.0));
    float band=smoothstep(0.35,0.55,r)*(1.0-smoothstep(0.95,1.1,r));
    float vine=max(smoothstep(0.93,0.99,t1),smoothstep(0.94,0.995,t2))*band;
    vec2 cq=q*5.0; float leaf=step(0.86,sHash(vec3(floor(cq),uSeed)))*(1.0-smoothstep(0.15,0.35,length(fract(cq)-0.5)))*band;
    o=vec4(mix(uC*0.35,uC,vine*0.6+leaf*0.4),max(vine*0.9,leaf*0.85));
  } else if(k==3){ // a slow whirl
    float arms=sin(a*3.0-log(r+0.05)*5.0+uT*1.3);
    float s=smoothstep(0.55,1.0,arms)*(1.0-smoothstep(0.4,1.05,r))*smoothstep(0.06,0.25,r);
    o=vec4(mix(uC,vec3(1.0),0.25*s),s*0.7+(1.0-smoothstep(0.2,1.0,r))*0.18);
  } else if(k==4){ // cracks in the floor
    float c1=sFbm(vec3(normalize(q)*2.6,r*0.7+uSeed));
    float crack=(1.0-smoothstep(0.0,0.03,abs(c1-0.5)))*(1.0-smoothstep(0.7,1.05,r))*smoothstep(0.1,0.3,r);
    float dust=(1.0-smoothstep(0.3,1.0,r))*0.22*sFbm(vec3(q*4.0,2.0));
    o=vec4(mix(vec3(0.18,0.12,0.08),uC,0.45*crack),max(crack*0.9,dust));
  } else if(k==5){ // streaks rushing round
    float band=smoothstep(0.55,0.7,r)*(1.0-smoothstep(0.95,1.05,r));
    float s=pow(fract(a/6.2832*5.0-uT*0.9+sNoise(vec3(r*6.0,0.0,uSeed))*0.3),5.0);
    o=vec4(mix(uC,vec3(1.0),0.3*s),s*band*0.95);
  } else if(k==6){ // a steady ring
    float ring=exp(-pow((r-0.82)/0.05,2.0)); float fill=(1.0-smoothstep(0.3,0.85,r))*0.18;
    o=vec4(mix(uC,vec3(1.0),0.35*ring),ring*0.95+fill);
  }
  gl_FragColor=vec4(o.rgb,o.a*uA);
  #include <colorspace_fragment>
}`;

// ---------- the shell ----------

const SHELL_VERT = /* glsl */ `varying vec3 vN,vV,vL; void main(){ vL=position; vec4 mv=modelViewMatrix*vec4(position,1.0); vV=-mv.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*mv; }`;
const SHELL_FRAG = /* glsl */ `uniform float uA,uKind,uT; uniform vec3 uC; varying vec3 vN,vV,vL;
float hexD(vec2 p){ p=abs(p); return max(dot(p,normalize(vec2(1.0,1.732))),p.x); }
void main(){ float ndv=abs(dot(normalize(vN),normalize(vV))); float f=pow(1.0-ndv,2.2);
  vec3 col=uC*(f*0.95+0.04);
  if(uKind>1.5){ vec2 hp=vec2(atan(vL.x,vL.z)*2.6,vL.y*3.2); vec2 rr=vec2(1.0,1.732); vec2 hh=rr*0.5;
    vec2 a1=mod(hp,rr)-hh, b1=mod(hp-hh,rr)-hh; vec2 g=dot(a1,a1)<dot(b1,b1)?a1:b1;
    float e=smoothstep(0.42,0.48,hexD(g)); col=uC*(f*0.75+e*(0.18+0.55*f)+0.015); }
  else { col+=uC*0.06*(0.6+0.4*f); }
  float al=clamp(max(max(col.r,col.g),col.b)/max(max(max(uC.r,uC.g),uC.b),0.001),0.0,1.0);
  gl_FragColor=vec4(mix(uC,vec3(1.0),0.25*f),al*uA*(0.92+0.08*sin(uT*2.0)));
  #include <colorspace_fragment>
}`;

// ---------- the signs over the head: one sheet, drawn once, white (the sprite tints it) ----------

let sheet: Record<Glyph, THREE.Texture> | null = null;
/** The sheet's textures, one a sign (each a window on the same picture, uploaded once). Made on first use. */
function glyphSheet(): Record<Glyph, THREE.Texture> {
  if (sheet) return sheet;
  // Without a page (the tests run the views headless) there is nothing to draw on: blank signs.
  if (typeof document === "undefined") return (sheet = Object.fromEntries(GLYPHS.map((id) => [id, new THREE.Texture()])) as Record<Glyph, THREE.Texture>);
  const cell = 128;
  const canvas = document.createElement("canvas");
  canvas.width = cell * GLYPHS.length;
  canvas.height = cell;
  const g = canvas.getContext("2d")!;
  const TAU = Math.PI * 2;
  const glow = (r: number) => {
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grd.addColorStop(0, "rgba(255,255,255,0.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(-r, -r, r * 2, r * 2);
  };
  const draw: Record<Glyph, () => void> = {
    star: () => {
      glow(60);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 17 : 42;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
    },
    z: () => {
      glow(56);
      g.font = "900 78px Rubik, Arial Black, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("Z", 0, 4);
    },
    drop: () => {
      glow(52);
      g.beginPath();
      g.moveTo(0, -40);
      g.bezierCurveTo(22, -8, 28, 10, 26, 18);
      g.arc(0, 18, 26, 0, Math.PI);
      g.bezierCurveTo(-28, 10, -22, -8, 0, -40);
      g.fill();
    },
    heart: () => {
      glow(56);
      g.beginPath();
      g.moveTo(0, 36);
      g.bezierCurveTo(-46, 6, -36, -36, 0, -14);
      g.bezierCurveTo(36, -36, 46, 6, 0, 36);
      g.fill();
    },
    eye: () => {
      glow(60);
      g.beginPath();
      g.moveTo(-50, 0);
      g.quadraticCurveTo(0, -40, 50, 0);
      g.quadraticCurveTo(0, 40, -50, 0);
      g.fill();
      g.globalCompositeOperation = "destination-out";
      g.beginPath();
      g.arc(0, 0, 15, 0, TAU);
      g.fill();
      g.globalCompositeOperation = "source-over";
      g.beginPath();
      g.arc(0, 0, 8, 0, TAU);
      g.fill();
    },
    moon: () => {
      glow(50);
      g.beginPath();
      g.arc(0, 0, 22, 0, TAU);
      g.fill();
    },
    spark: () => {
      glow(56);
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 9 : 44;
        const a = -Math.PI / 2 + (i * Math.PI) / 4;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
    },
  };
  GLYPHS.forEach((id, i) => {
    g.save();
    g.translate(cell * i + cell / 2, cell / 2);
    g.fillStyle = "#fff";
    draw[id]();
    g.restore();
  });
  const base = new THREE.CanvasTexture(canvas);
  base.colorSpace = THREE.SRGBColorSpace;
  const out = {} as Record<Glyph, THREE.Texture>;
  GLYPHS.forEach((id, i) => {
    const t = base.clone();
    t.repeat.set(1 / GLYPHS.length, 1);
    t.offset.set(i / GLYPHS.length, 0);
    t.needsUpdate = true;
    out[id] = t;
  });
  sheet = out;
  return out;
}

// ---------- one model's statuses ----------

/** A place's look as it fades: the status shown, and how far in (0..1). */
interface Fading {
  id: StatusId | null;
  k: number;
}

export interface StatusBodyFrame {
  /** Seconds, for what moves. */
  time: number;
  dt: number;
  /** The body's height off the ground now (m): the floor mark stays on the ground under a lifted champion. */
  lift: number;
  /** The see-through share of the veil look (1 when not veiled). */
  opacity: number;
  /** Whether a status may have its shell drawn (a shield its kit draws itself has none). */
  shellOk: (id: StatusId) => boolean;
  /** A shell the status table does not know of: a brace is an immunity, a feint a parry. */
  shellExtra?: StatusId;
  /** Nothing is shown (dead, a puddle, in the void). */
  off: boolean;
}

export class StatusBody {
  /** What is shown now: the status in each place (after its fade) and the shell's. */
  readonly shown: Shown = {};
  /** How fast the model's clips play now (a stun all but stops them). */
  animRate = 1;
  /** Whether embers rise off the body this frame (a burn shown on it). */
  embers = 0;

  private readonly u: BodyUniforms;
  private readonly places: Record<Place, Fading> = { feet: { id: null, k: 0 }, body: { id: null, k: 0 }, head: { id: null, k: 0 } };
  private readonly rim: Fading = { id: null, k: 0 };
  private readonly shellFade: Fading = { id: null, k: 0 };
  private rimT = 0;
  private readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly shell: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly glyphs: THREE.Sprite[] = [];
  private readonly inv = new THREE.Matrix4();
  private readonly tmp = new THREE.Vector3();

  constructor(
    private readonly root: THREE.Object3D,
    private readonly body: THREE.Object3D,
    mats: readonly THREE.Material[],
    /** Where its head is (m). */
    private readonly head: number,
  ) {
    // The model's height in its body's space, standing in its rest pose as it is made.
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(body);
    body.getWorldScale(this.tmp);
    const y0 = (box.min.y - root.position.y) / this.tmp.y;
    const y1 = (box.max.y - root.position.y) / this.tmp.y;
    const ok = Number.isFinite(y0) && Number.isFinite(y1) && y1 > y0;
    this.u = {
      sT: { value: 0 },
      sRim: { value: 0 },
      sPale: { value: 0 },
      sDim: { value: 0 },
      sY0: { value: ok ? Math.max(0, y0) : 0 },
      sY1: { value: ok ? y1 : head / this.tmp.y },
      sRimC: { value: new THREE.Color() },
      sBody: { value: new THREE.Matrix4() },
      sBandP: { value: Array.from({ length: BANDS }, () => new THREE.Vector4()) },
      sBandC: { value: Array.from({ length: BANDS }, () => new THREE.Color()) },
    };
    patchBody(mats, this.u, noiseScales(body, (this.u.sY1.value - this.u.sY0.value) * this.tmp.y));

    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader: DECAL_VERT,
        fragmentShader: DECAL_FRAG,
        uniforms: { uT: { value: 0 }, uKind: { value: 0 }, uA: { value: 0 }, uSeed: { value: (root.id * 7.31) % 30 }, uC: { value: new THREE.Color() } },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    this.floor.renderOrder = 2;
    this.floor.visible = false;
    this.floor.name = "status-floor";
    root.add(this.floor);

    this.shell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 22),
      new THREE.ShaderMaterial({
        vertexShader: SHELL_VERT,
        fragmentShader: SHELL_FRAG,
        uniforms: { uA: { value: 0 }, uKind: { value: 1 }, uT: { value: 0 }, uC: { value: new THREE.Color() } },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.shell.scale.copy(SHELL_SCALE);
    this.shell.position.y = SHELL_Y;
    this.shell.renderOrder = 5;
    this.shell.visible = false;
    this.shell.name = "status-shell";
    root.add(this.shell);

    const tex = glyphSheet();
    for (let i = 0; i < MAX_GLYPHS; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.star, transparent: true, depthWrite: false, toneMapped: false }));
      s.renderOrder = 7;
      s.visible = false;
      root.add(s);
      this.glyphs.push(s);
    }
  }

  /** Every object this adds round the model (to be hidden with it). */
  get parts(): THREE.Object3D[] {
    return [this.floor, this.shell, ...this.glyphs];
  }

  update(unit: Unit, f: StatusBodyFrame): void {
    const want: Shown = f.off ? {} : shownOn(unit, f.shellOk);
    if (!f.off && f.shellExtra && !want.shell) want.shell = f.shellExtra;
    const step = f.dt * FADE_RATE;
    const fade = (x: Fading, id: StatusId | undefined) => {
      // An empty place takes a status at once; one that shows a status lets it go first.
      if (x.id === null) {
        x.id = id ?? null;
        x.k = 0;
      } else if (x.id === (id ?? null)) x.k = Math.min(1, x.k + step);
      else {
        x.k = Math.max(0, x.k - step);
        if (x.k <= 0) x.id = id ?? null;
      }
    };
    for (const p of PLACES) fade(this.places[p], want[p]);
    const rimWas = this.rim.id;
    fade(this.rim, want.rim);
    if (this.rim.id !== rimWas) this.rimT = 0;
    this.rimT += f.dt;
    fade(this.shellFade, want.shell);
    for (const p of PLACES) this.shown[p] = this.places[p].id ?? undefined;
    this.shown.rim = this.rim.id ?? undefined;
    this.shown.shell = this.shellFade.id ?? undefined;

    // The body.
    const u = this.u;
    u.sT.value = f.time;
    this.body.updateWorldMatrix(true, false);
    u.sBody.value.copy(this.inv.copy(this.body.matrixWorld).invert());
    const rim = this.rim.id ? LOOKS[this.rim.id] : undefined;
    const rk = this.rim.k;
    u.sRim.value = this.rim.id ? rk * (1 + RIM_FLASH * Math.exp(-this.rimT * RIM_SETTLE)) : 0;
    if (this.rim.id) u.sRimC.value.set(STATUSES[this.rim.id].color);
    u.sPale.value = (rim?.pale ?? 0) * rk;
    u.sDim.value = (rim?.dim ?? 0) * rk;
    this.animRate = rim?.freeze ? 1 - (1 - FROZEN_RATE) * rk : 1;
    PLACES.forEach((p, i) => {
      const x = this.places[p];
      const look = x.id ? LOOKS[x.id] : undefined;
      const band = u.sBandP.value[i]!;
      if (!x.id || !look?.band || x.k <= 0) {
        band.w = 0;
        return;
      }
      u.sBandC.value[i]!.set(STATUSES[x.id].color);
      const kind = BAND_KIND[look.band];
      // A band grows in from where it starts: up from the soles, down from the crown.
      if (p === "feet") band.set(-0.1, (look.reach ?? 0.3) * reachOf(unit, x.id) * x.k, kind, 1);
      else if (p === "body") band.set(BAND_BODY[0], BAND_BODY[1], kind, x.k);
      else band.set(1 - BAND_HEAD * x.k, 1.2, kind, 1);
    });
    this.embers = this.places.body.id && LOOKS[this.places.body.id]?.embers ? this.places.body.k * EMBER_RATE : 0;

    // The floor.
    const feet = this.places.feet;
    const floorKind = feet.id ? LOOKS[feet.id]?.floor : undefined;
    this.floor.visible = !!floorKind && feet.k > 0;
    if (floorKind && feet.id) {
      const du = this.floor.material.uniforms;
      du.uT!.value = f.time;
      du.uKind!.value = FLOOR_KIND[floorKind];
      du.uA!.value = feet.k * f.opacity;
      (du.uC!.value as THREE.Color).set(STATUSES[feet.id].color);
      this.floor.position.y = 0.02 - f.lift;
    }

    // The shell.
    const sh = this.shellFade;
    this.shell.visible = !!sh.id && sh.k > 0;
    if (sh.id) {
      const su = this.shell.material.uniforms;
      (su.uC!.value as THREE.Color).set(STATUSES[sh.id].color);
      su.uKind!.value = LOOKS[sh.id]?.shell === "hex" ? 2 : 1;
      su.uA!.value = sh.k * f.opacity;
      su.uT!.value = f.time;
    }

    // The signs over the head.
    const head = this.places.head;
    const glyph = head.id ? LOOKS[head.id]?.glyph : undefined;
    const n = glyph && head.id ? glyphCount(unit, head.id) : 0;
    const tex = glyph ? glyphSheet()[glyph] : null;
    const H = this.head + GLYPH_ABOVE;
    this.glyphs.forEach((s, i) => {
      s.visible = !!glyph && i < n && head.k > 0;
      if (!s.visible || !glyph || !head.id) return;
      const m = s.material;
      if (m.map !== tex) m.map = tex;
      m.color.set(STATUSES[head.id].color);
      m.opacity = head.k * f.opacity;
      const size = GLYPH_SIZE[glyph];
      if (glyph === "z") {
        // Rising off the head one after another, growing and fading.
        const k = (f.time * GLYPH_SPIN.z + i / n) % 1;
        s.position.set(0.3 + k * 0.45, H - 0.25 + k * 0.4, 0.25);
        m.opacity *= Math.sin(k * Math.PI);
        s.scale.setScalar(size * (0.8 + k * 0.55));
      } else if (glyph === "eye") {
        // In front of the face, on the camera's side (+z): over the head it would be under the health bar.
        s.position.set(0, H + Math.sin(f.time * 2) * 0.04, GLYPH_RING * 0.8);
        s.scale.setScalar(size);
      } else {
        const a = f.time * GLYPH_SPIN[glyph] + (i / n) * Math.PI * 2;
        s.position.set(Math.cos(a) * GLYPH_RING, H + Math.sin(a * 2) * 0.03, Math.sin(a) * GLYPH_RING);
        s.scale.setScalar(size);
      }
    });
  }

  /** Everything off at once (a ragdoll, a body leaving the field). */
  hide(): void {
    for (const p of PLACES) this.places[p] = { id: null, k: 0 };
    this.rim.id = this.shellFade.id = null;
    this.rim.k = this.shellFade.k = 0;
    this.u.sRim.value = this.u.sPale.value = this.u.sDim.value = 0;
    for (const b of this.u.sBandP.value) b.w = 0;
    this.animRate = 1;
    this.embers = 0;
    for (const o of this.parts) o.visible = false;
  }
}
