// Zari · Royal Silk. Shared by the match and the review stage. All distances are metres.
// One shader for the thread, metal, and signs. Alpha covers pale stone, the extra light is additive.
import * as THREE from "three";
import { SilhouetteLight } from "../SilhouetteLight.ts";
import { G } from "../../gfx.ts";
import { rigidPropMesh } from "../../characters.ts";

type Point = { x: number; z: number };
type Sheet = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

// The planted point sits at the ground. Both the 3D needle and the fallback
// metal SDF use the same eye offset. Shuttle's eye is centred 1.96 m above its foot.
const BASE = .65;
const EYE = .477;
const SHUTTLE = 1.96;
const NEEDLE_MODEL = "zariNeedle";
// Six simultaneous Needlefalls plus planted pins, recalls and the flying shots.
// An unusually crowded frame still has the original SDF as an overflow fallback.
const NEEDLE_CAPACITY = 256;

/**
 * Fit the needle's local +Z (the point) along its flight or down to the ground.
 * The eye's open plane is local XZ. While planted, face that eye toward the
 * arena camera (either side of +Z), while flying keep its broad side up.
 */
export function needleMatrix(out: THREE.Matrix4, at: Point, y: number, dx: number, dz: number, tilt: number): THREE.Matrix4 {
  const len = Math.hypot(dx, dz);
  const x = len > .001 ? dx / len : 1, z = len > .001 ? dz / len : 0;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const axis = needleAxis.set(x * cos, -sin, z * cos);
  const side = needleSide.set(z, 0, -x);
  const up = needleUp.set(x * sin, cos, z * sin);
  let roll = Math.atan2(-x, z);
  // The two sides of the eye are equivalent. Take the shorter twist.
  if (roll > Math.PI / 2) roll -= Math.PI;
  if (roll < -Math.PI / 2) roll += Math.PI;
  roll *= sin * sin;
  const rs = Math.sin(roll), rc = Math.cos(roll);
  const right = needleRight.copy(side).multiplyScalar(rc).addScaledVector(up, -rs);
  const normal = up.multiplyScalar(rc).addScaledVector(side, rs);
  return out.makeBasis(right, normal, axis).setPosition(at.x, y, at.z);
}
const needleAxis = new THREE.Vector3(), needleSide = new THREE.Vector3(), needleUp = new THREE.Vector3(), needleRight = new THREE.Vector3();
const needlePose = new THREE.Matrix4();

/** One draw for the physical needles in a Silk set; trails/braids still use the old shader. */
class NeedleBatch {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly fade = new THREE.InstancedBufferAttribute(new Float32Array(NEEDLE_CAPACITY), 1).setUsage(THREE.DynamicDrawUsage);
  private used = 0;

  constructor(src: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>, group: THREE.Group) {
    // Own the instance attribute, not the loader's shared geometry/map.
    const geometry = src.geometry.clone();
    geometry.setAttribute("instanceNeedleFade", this.fade);
    // Effects retain their colour in sudden death as the original needle did.
    // The baked texture carries the metal's highlights; its opaque surfaces
    // are seen even with the translucent lifetime fade of a planted pin.
    const material = new THREE.MeshBasicMaterial({
      color: src.material.color, map: src.material.map, transparent: true, depthWrite: false,
      side: THREE.FrontSide, toneMapped: false, fog: false,
    });
    material.customProgramCacheKey = () => "zari-needle-fade";
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "attribute float instanceNeedleFade;\nvarying float vNeedleFade;\nvoid main() {\n vNeedleFade=instanceNeedleFade;");
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "varying float vNeedleFade;\nvoid main() {")
        .replace("#include <alphatest_fragment>", "diffuseColor.a *= vNeedleFade;\n#include <alphatest_fragment>");
    };
    const mesh = this.mesh = new THREE.InstancedMesh(geometry, material, NEEDLE_CAPACITY);
    mesh.name = "Zari needle models";
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // GameView also frees subtrees that have not called Silk.clear().
    material.addEventListener("dispose", () => mesh.dispose());
    group.add(mesh);
  }

  begin() { this.used = 0; }

  add(at: Point, y: number, dx: number, dz: number, tilt: number, alpha: number): boolean {
    if (alpha <= .001) return true;
    if (this.used >= NEEDLE_CAPACITY) return false;
    this.mesh.setMatrixAt(this.used, needleMatrix(needlePose, at, y, dx, dz, tilt));
    this.fade.setX(this.used++, Math.min(1, alpha));
    return true;
  }

  end() {
    this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = this.fade.needsUpdate = true;
  }

  clear() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const vertex = /* glsl */ `
uniform float uShape, uRise, uK, uTime, uAccent;
uniform vec2 uSize;
varying vec2 p;
#ifdef SILK_SPARKS
varying float spark;
float hash(float x){return fract(sin(x*31.73+5.1)*457.23);}
#endif
void main() {
  p = (uv - .5) * uSize;
  vec4 o = modelViewMatrix[3];
  vec3 x = modelViewMatrix[0].xyz;
  vec3 up = modelViewMatrix[1].xyz;
  #ifdef SILK_SPARKS
    // Each particle has a stable launch angle, speed, lifetime and spin.
    float i=float(gl_InstanceID);
    float a=i*2.399963+uAccent;
    float life=.23+.22*hash(i+3.);
    float age=clamp(uK/life,0.,1.);
    float t=age*life;
    vec3 dir=vec3(cos(a),.26+hash(i+9.)*1.75,sin(a));
    vec3 delta=dir*(t*(1.-.58*age)*(3.2+hash(i)*4.6)*uSize.x);
    delta.y-=6.8*t*t;
    o.xyz+=mat3(modelViewMatrix)*delta;
    spark=hash(i+13.);
    float spin=t*(hash(i+4.)-.5)*13.+a;
    vec2 axes=vec2(cos(spin),sin(spin));
    vec2 local=(uv-.5)*vec2(.41,.18)*(.67+.65*spark)*(1.-age*age)*uSize.x;
    o.xy+=mat2(axes,vec2(-axes.y,axes.x))*local;
    p=uv*2.-1.;
    gl_Position=projectionMatrix*o;
  #else
    // Build the shaft in world space first. Only its thickness faces the camera.
    if (uShape==2.) x=x*cos(uK)-up*sin(uK);
    vec3 y=vec3(-x.y,x.x,0.);
    y=length(y)>.0001 ? normalize(y) : vec3(1.,0.,0.);
    if (uShape==7.) x+=up*(uRise/uSize.x);
    if (uShape==6.) y=-modelViewMatrix[2].xyz;
    if ((uShape>=3. && uShape<=5.) || uShape==8.) {
      x=vec3(1.,0.,0.); y=vec3(0.,1.,0.);
    }
    gl_Position=projectionMatrix*(o+vec4(x*p.x+y*p.y,0.));
  #endif
}`;

const fragment = /* glsl */ `
varying vec2 p;
uniform float uShape, uTime, uK, uFade, uAccent;
uniform vec2 uSize;
#ifdef SILK_SPARKS
varying float spark;
#endif
const vec3 rose=vec3(.949,.22,.467), plum=vec3(.43,.022,.222);
const vec3 gold=vec3(1.,.859,.459), ivory=vec3(1.,.972,.863);
float sat(float x){return clamp(x,0.,1.);}
float glow(float x){return exp(-x*x);}
float line(float d,float w){
  float aa=max(.002,.65*fwidth(d));
  return 1.-smoothstep(w-aa,w+aa,abs(d));
}
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float star(vec2 q){
  vec2 e=abs(q);
  return pow(max(0.,1.-length(e)-7.*sqrt(e.x*e.y)),1.2)+.44*exp(-108.*dot(q,q));
}
void paint(vec3 col,float opacity,float gain){
  gl_FragColor=vec4((sat(opacity)*col+gain*mix(col,rose,.26))*uFade,sat(opacity)*uFade);
}
// Phase travels down the length, independent of how much thread has been revealed.
// The ends stay at the pins. Two different bends and the moving highlight show the over/under crossing.
void braid(){
  float L=uSize.x, d=p.x+L*.5, t=uTime, y=p.y;

  float edge=smoothstep(0.,min(.48,L*.49),min(d,L-d));
  float flow=8.5+uAccent*2.;
  float phase=d*3.34-t*flow+.46*sin(2.25*d-6.*t);
  float pulse=.5+.5*cos(d*3.9-t*14.);
  float tension=uK;
  float amp=min(.214,uSize.y*.238)*edge*(1.-.59*tension);
  float sway=amp*(.36*sin(1.94*d-10.*t)+.14*cos(3.8*d+7.*t));
  float left=y-sway-amp*sin(phase)*(.83+.17*cos(d+13.*t));
  float right=y-sway+amp*sin(phase+.19*sin(3.*d+10.*t));
  float w=min(.041,uSize.y*.052)*(.79+.3*tension);
  float front=.5+.5*cos(phase);
  float a=line(left,w*(.85+.45*front)), b=line(right,w*(1.3-.45*front));
  float shine=line(left,w*.39)*front+line(right,w*.39)*(1.-front);
  float f=min(abs(left),abs(right));
  float halo=glow(f/(w*2.24));
  float light=pow(pulse,5.)*glow(f/(w*1.2));
  vec3 c=mix(plum,rose,.66+.34*max(a,b));
  c=mix(c,gold,sat(shine+.26*uAccent+.75*light));
  float glint=star(vec2(sin(phase)*1.1,(y-sway)*3.7))*pulse;
  float opacity=sat(a+b+.66*halo);
  // A pair of glints travels into the end eyes as a stitch tightens.
  float lock=smoothstep(.68,1.,tension)*glow(min(d,L-d)/.26)*glow(y/.115);
  float bright=.34*halo+light*.41+glint*.93+.86*lock;
  float bar=1.-smoothstep(L*uK-.04,L*uK+.04,d);
  bright+=bar*glow(y/.06)*(.16+.34*uK);
  opacity=max(opacity,.35*line(y,.014));
  paint(c,opacity,bright);
}
void metal(){
  vec2 q=p;
  float x=q.x+.36,y=q.y;
  float w=.058*(1.-smoothstep(.02,1.04,x))+.009;
  float shaft=line(y,w)*smoothstep(-.015,.016,x)*(1.-smoothstep(.99,1.05,x));
  float eye=line(length(vec2((q.x+${EYE})*.65,y))-.103,.031);
  float rim=glow((y/w-.32)*3.3)+eye*glow((y-.08)*48.);
  vec3 c=mix(vec3(.59,.2,.04),gold,.49+.46*glow((y/w-.4)*2.6));
  float tip=star((q-vec2(.65,0.))*3.5);
  float gleam=glow((q.x-.47*sin(uTime*7.))/.09)*shaft;
  float air=1.-smoothstep(.4,1.4,uK);
  float halo=glow(length(q*vec2(1.75,3.75)));
  float shine=glow(length((q-vec2(.58,0.))*3.8));
  c=mix(c,ivory,sat(rim+tip+gleam));
  float foot=glow(length((q-vec2(.56,0.))*vec2(6.,4.)))*(1.-air);
  c=mix(c,plum*.34,foot*(1.-sat(shaft+tip)));
  paint(c,shaft+eye+tip+.93*foot,tip+.44*gleam+(.09+.43*air)*halo+.37*shine);
}
void streak(){
  float v=p.x/uSize.x+.5;
  float d=p.y/(.012+.041*v);
  float body=glow(d)*v*v;
  paint(mix(rose,gold,uAccent),body,.55*body+.29*glow(d*.46)*v);
}
void flash(){
  vec2 q=p*2./uSize;
  float r=length(q),k=uK;
  float rays=star(rot(.27+k*.4)*q)+.6*star(rot(-.52)*q*1.53);
  float wave=glow((r-.13-.68*k)/(.038+.05*k))*(1.-k);
  float soft=glow(r*2.46), heart=glow(r*6.2);
  paint(mix(rose,ivory,heart),.47*heart,(1.-k)*(soft*.68+rays*1.64+heart*.64)+.39*wave);
}
void stitchMark(){
  vec2 q=p*2./uSize;
  float r=length(q), b=atan(q.y,q.x), k=uK;
  float turn=b-uTime*4.;
  float ink,lit;
  if(uShape==3.){
    // Two successive X stitches drawn from their ends, then pulled tight.
    vec2 s=rot(.07*sin(k*6.28))*q;
    float v=abs(abs(s.x)-.246);
    float d=abs(abs(s.y)-v);
    float clip=(1.-smoothstep(.243,.32,max(v,abs(s.y))))*smoothstep(-.1,.08,k*4.-s.x-.5);
    ink=glow(d/.092)*clip;
    lit=line(d,.032)*clip+star(q)*max(0.,1.-k*3.);
  }else{
    // The cast winds in, the counter knots in a figure eight, the spool turns like a bobbin.
    float radius=uShape==4.?mix(.76,.13,k):.6;
    float f=sin(2.*turn+k*3.);
    if(uShape==5.) radius=.31+.37*abs(cos(b+uTime*2.));
    if(uShape==6.) f=sin(6.*b-uTime*5.);
    float d=abs(r-radius)-(.09+.05*sin(3.*uTime))*f;
    float g=r-radius+.14*sin(2.*turn);
    ink=glow(d/.077)+.68*glow(g/.07);
    lit=line(d,.023)+.7*line(g,.018)+star(vec2(sin(turn),r-radius)*2.7);
  }
  paint(mix(rose,ivory,sat(lit*.8)),ink+lit,.41*ink+.5*lit);
}
void main(){
  #ifdef SILK_SPARKS
    float d=abs(p.x)+abs(p.y);
    float shard=1.-smoothstep(.26,.57,d);
    vec3 tint=mix(rose,gold,step(.42,spark));
    paint(mix(tint,ivory,shard*.49),shard,.41*shard+.37*glow(d*1.7));
  #else
    if(uShape==0.) streak();
    else if(uShape==7.) braid();
    else if(uShape==2.) metal();
    else if(uShape==8.) flash();
    else stitchMark();
  #endif
}`;

export class Silk {
  private readonly pool: Sheet[] = [];
  private readonly sparks: Sheet[] = [];
  private readonly eyes = new Map<Point, number>();
  private needles: NeedleBatch | null = null;
  private sparkCount = 0;
  private used = 0;
  static readonly base = BASE;
  static readonly eye = BASE + EYE;
  static readonly shuttle = SHUTTLE;
  static readonly trail = .33;
  private time = 0;

  private readonly group: THREE.Group;
  constructor(group: THREE.Group, private readonly silhouettes = new SilhouetteLight()) { this.group = group; }

  /** GameView warms the actual textured, instanced variant after its GLB loads. */
  static needleWarmup(): THREE.Group | null {
    const group = new THREE.Group();
    const silk = new Silk(group);
    if (!silk.needleBatch()) return null;
    silk.begin(0);
    silk.needle({ x: 0, z: 0 }, Silk.base, 1, 0, 0, Math.PI / 2);
    silk.end();
    return group;
  }

  private needleBatch(): NeedleBatch | null {
    if (this.needles) return this.needles;
    const src = rigidPropMesh(NEEDLE_MODEL);
    if (!src || !(src.material instanceof THREE.MeshToonMaterial)) return null;
    return this.needles = new NeedleBatch(src as THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>, this.group);
  }

  begin(time: number) {
    this.time = time;
    this.eyes.clear();
    this.sparkCount = 0;
    this.used = 0;
    this.needles?.begin();
  }

  private sheet(shape: number, at: Point, height: number, angle: number, w: number, h: number, k: number, alpha: number, accent = 0, rise = 0) {
    if (w < .001 || h < .001 || alpha <= .001) return;
    const particles = shape === 9;
    const pool = particles ? this.sparks : this.pool;
    let m = pool[particles ? this.sparkCount++ : this.used++];
    if (!m) {
      const material = new THREE.ShaderMaterial({
        defines: particles ? { SILK_SPARKS: 1 } : {},
        vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
        premultipliedAlpha: true, side: THREE.DoubleSide,
        uniforms: { uRise: { value: 0 }, uSize: { value: new THREE.Vector2() }, uK: { value: 0 }, uTime: { value: 0 },
          uShape: { value: 0 }, uFade: { value: 1 }, uAccent: { value: 0 } },
      });
      this.silhouettes.protect(material, true);
      m = particles ? new THREE.InstancedMesh(G.line, material, 19) : new THREE.Mesh(G.line, material);
      // The parent view may discard the entire subtree without calling Silk.clear().
      if (m instanceof THREE.InstancedMesh) {
        const batch = m;
        material.addEventListener("dispose", () => batch.dispose());
      }
      m.material.forceSinglePass = true;
      m.frustumCulled = false;
      pool.push(m);
      this.group.add(m);
    }
    m.name = shape === 2 ? "Zari needle" : shape === 0 ? "Zari trail" :
      shape === 7 ? "Zari thread" : particles ? "Zari sparks" : "Zari accent";
    m.visible = true;
    m.position.set(at.x, height, at.z);
    m.rotation.y = angle;
    m.renderOrder = shape === 7 || shape === 6 ? 3 : shape + 5;
    const u = m.material.uniforms;
    u.uRise!.value = rise;
    u.uSize!.value.set(w,h);
    u.uK!.value = k;
    u.uShape!.value = shape;
    u.uTime!.value = this.time;
    u.uFade!.value = alpha;
    u.uAccent!.value = accent;
  }

  pin(at: Point, age = Infinity, alpha = 1) {
    // Finish the turn before impact. The final movement is a straight plunge.
    const t = Math.max(0, Math.min(1, age / .09));
    const y = BASE + (1 - t*t) * .62;
    this.eyes.set(at, y + EYE);
    this.needle(at, y, 1, 0, 0, Math.PI / 2, alpha);
    this.burst(at, .09, age - .09, .77);
  }

  thread(a: Point, b: Point, width: number, tension: number, alpha = 1, accent = 0,
         from = this.eyes.get(a) ?? Silk.eye, to = this.eyes.get(b) ?? Silk.eye) {
    const dx = b.x-a.x, dz = b.z-a.z;
    this.sheet(7, { x: (a.x+b.x)/2, z: (a.z+b.z)/2 }, (from+to)/2,
      Math.atan2(-dz,dx), Math.hypot(dx,dz), width, Math.max(0,Math.min(1,tension)), alpha, accent, to-from);
  }

  needle(at: Point, y: number, dx: number, dz: number, distance: number, tilt = 0, alpha = 1, accent = 0) {
    const angle = Math.atan2(-dz,dx);
    const length = Math.min(Silk.trail, distance);
    if (length > .01 && tilt < .01) {
      const offset = EYE + .15 + length*.5;
      this.sheet(0, { x: at.x-dx*offset, z: at.z-dz*offset }, y, angle, length, .33, 0, alpha, accent);
    }
    if (!this.needleBatch()?.add(at, y, dx, dz, tilt, alpha)) this.sheet(2,at,y,angle,1.96,1.96,tilt,alpha);
  }

  burst(at: Point, y: number, age: number, scale = 1) {
    if (age < 0 || age >= .45) return;
    if (age < .19) {
      const k = age / .19, size = (2.28 + 1.3*k) * scale;
      this.sheet(8,at,y,0,size,size,k,1-k*k);
    }
    this.sheet(9,at,y,0,scale,scale,age,Math.min(1,(.45-age)*6),at.x*3.7+at.z);
  }

  mark(type: "hit" | "wind" | "knot" | "spool", at: Point, y: number, diameter: number, progress: number, alpha = 1) {
    const id = type === "hit" ? 3 : type === "wind" ? 4 : type === "knot" ? 5 : 6;
    this.sheet(id,at,y,0,diameter,diameter,progress,alpha);
  }

  end() {
    this.needles?.end();
    for (let i=this.sparkCount; i<this.sparks.length; i++) this.sparks[i]!.visible = false;
    for (let i=this.used; i<this.pool.length; i++) this.pool[i]!.visible = false;
  }

  clear() {
    this.needles?.clear();
    this.needles = null;
    for (const m of [...this.pool, ...this.sparks]) {
      this.group.remove(m);
      m.material.dispose();
    }
    this.eyes.clear();
    this.pool.length = this.used = this.sparks.length = this.sparkCount = 0;
  }
}
