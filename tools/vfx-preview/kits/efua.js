// Efua (id efua): a spirit sorceress. «Духи», the owner's pick of 23 December 2026 out of four (cloth, spirits, a black sun,
// cloth with masks: this file's first version in git): her magic is the masks she keeps, seen through, in turquoise fire.
// The masks are hers, not masks in general: the Spirit is the R icon's face, the small ones hang on her belt in the
// portrait. The owner's notes: smaller, see-through, like her mask (round 1); masks with real depth, no great mask over
// the ultimate, wind-ups that are brighter and telegraph (round 2); no ring
// on the Cowrie, a basic attack (round 3). In the game: apps/client/src/game/render/vfx/efua/.
(() => {
const { THREE, V, rand, TAU, clamp01, easeOut, easeOut3 } = K;
const { LOCAL_VERT } = K.GLSL;
// The core's noise without its fire palette (`palCol` wants uniforms these materials do not have).
const NOISE = K.GLSL.NOISE.split("vec3 palCol")[0];
const PAL = { hot: "#effffc", yel: "#8ff2f5", main: "#19d3da", deep: "#0b6f78", dark: "#0b2f33" };
const TEAL = "#14b8bd", SUN = "#f7bd1e", INK = "#14121c", IVORY = "#f6efe0";
const SUNP = K.rgb(SUN), IVP = K.rgb(IVORY), TEALP = K.rgb("#19d3da"), HOTP = K.rgb("#c9fffb");
const mix = (a, b, k) => a + (b - a) * k, step01 = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (k) => k * k * (3 - 2 * k);

// ---------- one material maker: opacity covers the floor, `gain` over it is pure light (as render/vfx/layer.ts) ----------
const HEAD = `uniform float uTime,uA,uSeed; uniform vec3 uTeal,uSun,uInk,uIvory,uHot,uDeep; ${NOISE}
float sat(float x){return clamp(x,0.0,1.0);}
float ss(float a,float b,float x){return smoothstep(a,b,x);}
void paint(vec3 c,float op,float gain){ gl_FragColor=vec4(c,1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb*=(sat(op)+gain)*uA; gl_FragColor.a=sat(op)*uA; }
// The weave: s metres along, v 0..1 across. A sunflower zigzag edged in ink on turquoise, a hem on both sides.
vec3 weave(float s,float v,float big){
  float z=abs(fract(s*big)-0.5)*2.0; float d=abs(v-mix(0.3,0.7,z)); float w=max(fwidth(v)*1.2,0.012);
  vec3 c=uTeal; c=mix(c,uInk,1.0-ss(0.128,0.128+w,d)); c=mix(c,uSun,1.0-ss(0.095,0.095+w,d));
  float tri=ss(0.0,w,0.2-abs(v-0.5)-abs(fract(s*big+0.5)-0.5)*0.0-abs(z-0.5)*0.9); c=mix(c,uInk,0.0*tri);
  float e=min(v,1.0-v); c=mix(c,uInk,1.0-ss(0.1,0.1+w,e)); c=mix(c,uSun,1.0-ss(0.08,0.08+w,e)); return c; }`;
function mk(vert, frag, u = {}, side = THREE.DoubleSide) {
  const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: HEAD + frag, transparent: true, depthWrite: false, side, premultipliedAlpha: true,
    uniforms: { uTime: { value: 0 }, uA: { value: 1 }, uSeed: { value: rand(0, 30) }, uTeal: { value: K.col(TEAL) }, uSun: { value: K.col(SUN) }, uInk: { value: K.col(INK) }, uIvory: { value: K.col(IVORY) }, uHot: { value: K.col(PAL.hot) }, uDeep: { value: K.col(PAL.deep) }, ...u } });
  return K.timed(m);
}
const U = (m) => m.material.uniforms;

// ---------- the masks, after her own art ----------
// Two faces, both real geometry (a carved shell with depth, a lip and an open back), see-through: the Spirit (the R icon:
// a broad brow, a pointed chin, slanted eyes, an arch of cowrie with a column at the middle, each shell a body of its
// own) and the plain small ones on her belt. The mesh carries the form, the shader the carving, from one relief: the
// functions below are written twice, in GLSL and here, and must say the same.
const DEEP = 0.8; // how far the relief stands out, in half faces
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const RELIEF = `
// The outline: a round brow, then jaws drawn in to a narrow chin.
float face(vec2 p){ float y=p.y-0.18; if(y>0.0) return (length(vec2(p.x/0.74,y/0.80))-1.0)*0.76; float t=-y/1.18; float b=0.74*(1.0-pow(min(t,1.0),2.1)); float sl=0.74*2.1*pow(min(t,1.0),1.1)/1.18; return (abs(p.x)-b)/sqrt(1.0+sl*sl)+max(0.0,t-1.0); }
vec2 eyeUV(vec2 p){ vec2 a=vec2(abs(p.x)-0.315,p.y-0.035); return vec2(a.x*0.966+a.y*0.259,-a.x*0.259+a.y*0.966); }
float slit(vec2 p){ vec2 a=eyeUV(p); float u=a.x/0.205; float top=0.088*(1.0-u*u),low=-0.050*(1.0-u*u); return max(a.y-top,low-a.y)+step(1.0,abs(u))*(abs(u)-1.0)*0.205; }
float browL(vec2 p){ float x=abs(p.x); float y=0.285-1.75*(x-0.36)*(x-0.36); return abs(p.y-y)+max(0.0,x-0.66)*2.0+max(0.0,0.075-x)*2.0; }
float noseW(float y){ return mix(0.115,0.052,ss(-0.42,0.05,y)); }
float hollow(vec2 p){ vec2 a=vec2(abs(p.x),p.y),n=normalize(vec2(0.52,-0.40)); float s=dot(a-vec2(0.17,-0.70),n); return ss(-0.01,0.03,s)*exp(-max(s,0.0)*2.6)*ss(-0.98,-0.62,p.y)*(1.0-ss(-0.24,-0.10,p.y-(a.x-0.45)*0.35)); }
float relief(vec2 p){ float d=face(p); float h=0.62*sqrt(sat(-d*1.5)); h+=0.07*(1.0-ss(0.0,0.075,browL(p))); float w=noseW(p.y); h+=0.20*(1.0-ss(w*0.35,w*1.25,abs(p.x)))*ss(-0.47,-0.40,p.y)*(1.0-ss(0.10,0.34,p.y));
  h-=(1.0-ss(0.0,0.2,browL(p)))*step(p.y,0.30)*0.05+0.10*(1.0-ss(-0.02,0.06,slit(p)))+0.13*hollow(p); return h; }`;
const faceJ = (x, y0) => { const y = y0 - 0.18; if (y > 0) return (Math.hypot(x / 0.74, y / 0.8) - 1) * 0.76; const t = -y / 1.18, b = 0.74 * (1 - Math.min(t, 1) ** 2.1), sl = (0.74 * 2.1 * Math.min(t, 1) ** 1.1) / 1.18; return (Math.abs(x) - b) / Math.sqrt(1 + sl * sl) + Math.max(0, t - 1); };
const reliefJ = (x, y) => {
  const ax = Math.abs(x), brow = Math.abs(y - (0.285 - 1.75 * (ax - 0.36) ** 2)) + Math.max(0, ax - 0.66) * 2 + Math.max(0, 0.075 - ax) * 2, w = mix(0.115, 0.052, sstep(-0.42, 0.05, y));
  const ex = (ax - 0.315) * 0.966 + (y - 0.035) * 0.259, ey = -(ax - 0.315) * 0.259 + (y - 0.035) * 0.966, u = ex / 0.205, slit = Math.max(ey - 0.088 * (1 - u * u), -0.05 * (1 - u * u) - ey) + (Math.abs(u) > 1 ? (Math.abs(u) - 1) * 0.205 : 0);
  const nl = Math.hypot(0.52, 0.4), s = ((ax - 0.17) * 0.52 - (y + 0.7) * 0.4) / nl, hol = sstep(-0.01, 0.03, s) * Math.exp(-Math.max(s, 0) * 2.6) * sstep(-0.98, -0.62, y) * (1 - sstep(-0.24, -0.1, y - (ax - 0.45) * 0.35));
  return 0.62 * Math.sqrt(clamp01(-faceJ(x, y) * 1.5)) + 0.07 * (1 - sstep(0, 0.075, brow)) + 0.2 * (1 - sstep(w * 0.35, w * 1.25, ax)) * sstep(-0.47, -0.4, y) * (1 - sstep(0.1, 0.34, y)) - (y < 0.3 ? (1 - sstep(0, 0.2, brow)) * 0.05 : 0) - 0.1 * (1 - sstep(-0.02, 0.06, slit)) - 0.13 * hol;
};
// The outline as points, from the crown down the right cheek to the chin and up the left.
const OUTLINE = (() => { const h = []; for (let i = 0; i <= 11; i++) { const a = (Math.PI / 2) * (1 - i / 11); h.push([0.74 * Math.cos(a), 0.18 + 0.8 * Math.sin(a)]); } for (let i = 1; i <= 15; i++) { const t = i / 15; h.push([0.74 * (1 - t ** 2.1), 0.18 - 1.18 * t]); } return [...h, ...h.slice(1, -1).reverse().map(([x, y]) => [-x, y])]; })();
// Cowrie: [x, y, angle, half length, half width]: a column of three (the first over the crown), an arch of three a side.
const SHELLS = [[0, 0.385, 1.5708, 0.135, 0.092], [0, 0.655, 1.5708, 0.16, 0.108], [0, 0.965, 1.5708, 0.165, 0.112], ...[[0.66, 0.385, -0.95, 0.115, 0.082], [0.475, 0.525, -0.5, 0.135, 0.092], [0.235, 0.605, -0.18, 0.135, 0.095]].flatMap(([x, y, a, l, w]) => [[x, y, a, l, w], [-x, y, -a, l, w]])];
function maskGeo(shells, rings = 16) {
  const pos = [], q = [], part = [], idx = [], n = OUTLINE.length, cy = 0.02;
  const add = (x, y, z, qx, qy, p) => { pos.push(x, y, z); q.push(qx, qy); part.push(p); return part.length - 1; };
  const c = add(0, cy, reliefJ(0, cy) * DEEP, 0, cy, 0); let prev = null;
  const ring = (f, p) => { const r = OUTLINE.map(([x, y]) => { const [X, Y, Z] = f(x, y); return add(X, Y, Z, X, Y, p); }); if (prev) for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push([prev[i], prev[j], r[i]], [prev[j], r[j], r[i]]); } return r; };
  for (let k = 1; k <= rings; k++) { const s = Math.sin((Math.PI / 2) * (k / rings)); const r = ring((x, y) => { const X = x * s, Y = cy + (y - cy) * s; return [X, Y, reliefJ(X, Y) * DEEP]; }, 0); if (!prev) for (let i = 0; i < n; i++) idx.push([c, r[(i + 1) % n], r[i]]); prev = r; }
  // The lip: a rounded border, then the edge of the wood going back.
  const at = (s, z) => (x, y) => [x * s, cy + (y - cy) * s, z]; prev = ring(at(1, 0), 1); prev = ring(at(1.03, 0.05), 1); prev = ring(at(1.06, 0), 1); ring(at(1.03, -0.2), 1);
  if (shells) for (const [x, y, a, l, w] of SHELLS) { const g = new THREE.SphereGeometry(1, 12, 8), P = g.attributes.position, z0 = Math.max(0.02, reliefJ(x, y) * DEEP), b = part.length, ca = Math.cos(a), sa = Math.sin(a); for (let i = 0; i < P.count; i++) { const u = P.getX(i), v = P.getY(i), z = P.getZ(i); add(x + ca * u * l - sa * v * w, y + sa * u * l + ca * v * w, z0 + 0.035 + z * w * 0.85, u, v, 2); } const I = g.index.array; for (let i = 0; i < I.length; i += 3) idx.push([b + I[i], b + I[i + 1], b + I[i + 2]]); g.dispose(); }
  // Nearest first: with depth written, what is behind is not laid over what is in front.
  const zc = (t) => pos[t[0] * 3 + 2] + pos[t[1] * 3 + 2] + pos[t[2] * 3 + 2]; idx.sort((a, b) => zc(b) - zc(a));
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aQ", new THREE.Float32BufferAttribute(q, 2)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx.flat()); g.computeVertexNormals(); g.shared = true; return g;
}
// The fire behind the face: a collar of tongues leaving the lip outward, back and up.
function maneGeo() {
  const pos = [], out = [], uv = [], idx = [], n = OUTLINE.length, R = 5; let arc = 0;
  for (let i = 0; i <= n; i++) { const [x, y] = OUTLINE[i % n], a = OUTLINE[(i + n - 1) % n], b = OUTLINE[(i + 1) % n]; let nx = b[1] - a[1], ny = a[0] - b[0]; const l = Math.hypot(nx, ny) || 1; nx = -nx / l; ny = -ny / l; if (nx * x + ny * (y - 0.02) < 0) { nx = -nx; ny = -ny; } if (i) arc += Math.hypot(x - a[0], y - a[1]); for (let j = 0; j <= R; j++) { pos.push(x * 0.97, y * 0.97, -0.1); out.push(nx, ny); uv.push(arc, j / R); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < R; j++) { const p = i * (R + 1) + j; idx.push(p, p + R + 1, p + 1, p + 1, p + R + 1, p + R + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aOut", new THREE.Float32BufferAttribute(out, 2)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.shared = true; return g;
}
// How a mask is held: rolled (uTilt), turned on its own axis (uYaw, a full turn shows its back), leaned back to the
// camera by part of the camera's height, so that a face is read from above and still shows its depth.
const POSE = `uniform vec2 uSize; uniform float uYaw,uTilt,uHeat; varying vec3 vT,vB,vF,vW;
vec3 spin(vec3 p,float cl,float sl,float cc,float sc){ float a=cos(uTilt),b=sin(uTilt); p.xy=vec2(a*p.x-b*p.y,b*p.x+a*p.y); a=cos(uYaw); b=sin(uYaw); p.xz=vec2(a*p.x+b*p.z,-b*p.x+a*p.z); p.yz=vec2(cl*p.y+sl*p.z,-sl*p.y+cl*p.z); p.xz=vec2(cc*p.x+sc*p.z,-sc*p.x+cc*p.z); return p; }
vec4 pose(vec3 p){ vec3 o=(modelMatrix*vec4(0.0,0.0,0.0,1.0)).xyz,d=cameraPosition-o; float w=atan(d.x,d.z),l=atan(d.y,length(d.xz))*0.62; float cl=cos(l),sl=sin(l),cc=cos(w),sc=sin(w);
  vT=spin(vec3(1.0,0.0,0.0),cl,sl,cc,sc); vB=spin(vec3(0.0,1.0,0.0),cl,sl,cc,sc); vF=spin(vec3(0.0,0.0,1.0),cl,sl,cc,sc); p*=uSize.x*0.5; vW=o+vT*p.x+vB*p.y+vF*p.z; return projectionMatrix*viewMatrix*vec4(vW,1.0); }`;
const MASK_VERT = `attribute vec2 aQ; attribute float aPart; varying vec2 q; varying float vPart; varying vec3 vN; ${POSE} void main(){ q=aQ; vPart=aPart; vN=normal; gl_Position=pose(position); }`;
const MASK_FRAG = `varying vec2 q; varying float vPart; varying vec3 vN,vT,vB,vF,vW; uniform float uEyes,uOp,uHeat; uniform vec3 uLit,uShade; ${RELIEF}
void main(){ vec3 V=normalize(cameraPosition-vW),n=normalize(vN); float s=9.0,dark=0.0,line=0.0,eye=0.0,lw=max(fwidth(q.y)*1.1,0.016),fine=pow(0.016/lw,0.7);
  if(vPart<0.5){ float d=face(q); s=slit(q); float sa=max(fwidth(s),0.002)*1.2; eye=1.0-ss(-sa,sa,s); vec2 h=vec2(0.012,0.0);
    n=normalize(vec3((relief(q-h)-relief(q+h))*${DEEP.toFixed(2)},(relief(q-h.yx)-relief(q+h.yx))*${DEEP.toFixed(2)},0.024));
    float w=noseW(q.y); float inY=ss(-0.44,-0.38,q.y)*(1.0-ss(0.02,0.16,q.y)); line=max(exp(-pow((abs(q.x)-w)/lw,2.0))*inY*0.5,(1.0-ss(lw*0.6,lw*1.8,browL(q)))*0.8);
    float nost=(1.0-ss(0.0,0.02,abs(q.x)-0.115*sat((q.y+0.50)/0.10)))*ss(-0.50,-0.47,q.y)*(1.0-ss(-0.41,-0.39,q.y)); dark=sat(hollow(q)*0.95+nost+exp(-max(s,0.0)*16.0)*0.8*(1.0-eye)+exp(d*16.0)*0.35); }
  vec3 N=normalize(vT*n.x+vB*n.y+vF*n.z); float back=gl_FrontFacing?0.0:1.0; if(back>0.5) N=-N;
  vec3 L=normalize(vec3(-0.55,0.72,0.42)); float dif=sat(dot(N,L)),sky=0.5+0.5*N.y,fr=pow(1.0-sat(dot(N,V)),2.5),spec=pow(sat(dot(reflect(-L,N),V)),22.0);
  vec3 lit=uLit,sh=uShade; float cut=9.0; if(vPart>1.5){ lit=uIvory*1.12; sh=vec3(0.42,0.27,0.16); cut=max(abs(q.y+0.07*sin(q.x*13.0)),(abs(q.x)-0.80)*1.4); }
  vec3 c=mix(sh,lit,sat(0.12+0.86*dif+0.16*sky)); c=mix(c,uShade*0.28,dark*(1.0-0.3*uHeat)); if(vPart>1.5) c=mix(c,vec3(0.09,0.04,0.02),(1.0-ss(0.12,0.26,cut))*(0.45+0.55*fine));
  c=mix(c,lit*1.12,line*0.55*fine*(1.0-dark)); c=mix(c,uShade*0.3,back*0.65);
  // The spirit in it: turquoise on what turns away from us, and through the wood as it charges.
  c=mix(c,uTeal*1.15,sat(fr*(0.45+0.35*uHeat)+uHeat*0.06)); float op=uOp+0.42*fr+0.34*dark+0.22*uHeat+(vPart>0.5?0.28:0.0); float gain=spec*0.34*(1.0-dark)+fr*(0.08+0.45*uHeat);
  float e=sat(uEyes); c=mix(c,mix(vec3(0.02,0.012,0.02),mix(uTeal*1.3,uHot,ss(0.0,0.04,-s)),e),eye); op=mix(op,0.95,eye); gain=mix(gain,0.75*uEyes*(1.0+0.6*uHeat),eye);
  paint(c,op,gain); float halo=exp(-max(s,0.0)*max(s,0.0)*mix(150.0,34.0,uHeat)); gl_FragColor.rgb+=uTeal*halo*(1.0-eye)*(0.45+0.5*uHeat)*uEyes*uA; }`;
const MANE_VERT = `attribute vec2 aOut; varying vec2 vUv; varying float vUp; uniform float uFlame; ${POSE}
void main(){ vUv=uv; float v=uv.y,up=position.y+0.95; vUp=up; float r=uFlame*(0.24+0.34*smoothstep(0.0,0.9,up))*(1.0+0.9*uHeat); vec3 p=position; p.xy+=aOut*r*v; p.y+=r*v*v*0.8; p.z-=r*v*0.75; gl_Position=pose(p); }`;
const MANE_FRAG = `varying vec2 vUv; varying float vUp; uniform float uHeat,uFlame; void main(){ float v=vUv.y; float n=fbm(vec3(vUv.x*2.3,v*1.5-uTime*1.9,uSeed)),m=noise(vec3(vUv.x*4.6,v*2.6-uTime*3.0,uSeed+9.0)); float f=ss(0.0,0.34,(0.62*n+0.38*m)*1.55-0.16-v)*ss(-0.2,0.3,vUp)*step(0.01,uFlame); float core=ss(0.5,1.0,f)*ss(0.40,0.72,m);
  vec3 c=mix(uDeep*0.7,uTeal,ss(0.1,0.85,f)); c=mix(c,uHot,core*(0.28+0.35*uHeat)); paint(c,f*0.78,f*(0.04+0.08*uHeat)+0.10*core*(1.0+uHeat)); }`;
const PLAIN = maskGeo(false), HERS = maskGeo(true), MANE = maneGeo();
// kind 1: the Spirit; 0: a small one. size: the face's height in metres; op: how much of what is behind the wood covers.
function mask(kind = 0, size = 0.8, { op = 0.52, order = 7 } = {}) {
  const mat = mk(MASK_VERT, MASK_FRAG, { uEyes: { value: 1 }, uOp: { value: op }, uFlame: { value: 1 }, uHeat: { value: 0 }, uSize: { value: new THREE.Vector2(size, size) }, uYaw: { value: 0 }, uTilt: { value: 0 }, uLit: { value: K.col("#ff8f1c") }, uShade: { value: K.col("#7d2a04") } }); mat.depthWrite = true;
  const m = new THREE.Mesh(kind ? HERS : PLAIN, mat), f = new THREE.Mesh(MANE, mk(MANE_VERT, MANE_FRAG)); f.material.uniforms = mat.uniforms; m.add(f);
  m.frustumCulled = f.frustumCulled = false; m.renderOrder = order; f.renderOrder = order - 0.5; m.size = (s) => U(m).uSize.value.set(s, s); return m;
}

// ---------- a strip through points: smoke ----------
const STRIP_VERT = `varying vec2 vUv; varying vec3 vN; void main(){ vUv=uv; vN=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const SMOKE_FRAG = `varying vec2 vUv; varying vec3 vN; uniform float uLen,uGain;
void main(){ float a=abs(vUv.x-0.5)*2.0,u=vUv.y/uLen; float n=fbm(vec3(vUv.x*3.0,vUv.y*2.2-uTime*2.4,uSeed)); float w=fbm(vec3(vUv.x*6.0+7.0,vUv.y*4.0-uTime*3.0,uSeed));
  float v=(1.0-a*a)*(1.05-u)+(n-0.55)*1.3; float op=ss(0.05,0.75,v)*ss(0.0,0.06,u); float core=exp(-a*a*14.0)*(1.0-u)*(0.55+0.6*w);
  vec3 c=mix(uDeep,uTeal,ss(0.1,0.8,v)); c=mix(c,uHot,core); paint(c,op*0.72,(core*0.9+op*0.22)*uGain); }`;
class Strip {
  constructor(n, material, across = 4) {
    this.n = n; this.a = across; const g = new THREE.BufferGeometry(), vn = (n + 1) * (across + 1);
    this.pos = new Float32Array(vn * 3); this.uv = new Float32Array(vn * 2); const idx = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < across; j++) { const p = i * (across + 1) + j; idx.push(p, p + 1, p + across + 1, p + 1, p + across + 2, p + across + 1); }
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(this.uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  // pts: n+1 points from the head; width(u), twist(u) radians round the strip's own line; cup bends it across.
  set(pts, width, twist = () => 0, cup = 0) {
    const up = V(0, 0.86, 0.5), t = V(), s = V(), b = V(), p = V(); let d = 0, k = 0, q = 0;
    for (let i = 0; i <= this.n; i++) {
      t.copy(pts[Math.min(i + 1, this.n)]).sub(pts[Math.max(i - 1, 0)]); if (t.lengthSq() < 1e-8) t.set(0, 0, 1); t.normalize();
      s.crossVectors(t, up); if (s.lengthSq() < 1e-4) s.set(1, 0, 0); s.normalize(); s.applyAxisAngle(t, twist(i / this.n)); b.crossVectors(t, s);
      if (i) d += pts[i].distanceTo(pts[i - 1]); const w = width(i / this.n);
      for (let j = 0; j <= this.a; j++) { const x = j / this.a - 0.5; p.copy(pts[i]).addScaledVector(s, x * w).addScaledVector(b, cup * w * (0.25 - x * x));
        this.pos[k++] = p.x; this.pos[k++] = p.y; this.pos[k++] = p.z; this.uv[q++] = x + 0.5; this.uv[q++] = d; }
    }
    U(this.mesh).uLen.value = d; const g = this.mesh.geometry; g.attributes.position.needsUpdate = g.attributes.uv.needsUpdate = true; g.computeVertexNormals();
  }
}
const smoke = (n = 22, gain = 1) => new Strip(n, mk(STRIP_VERT, SMOKE_FRAG, { uLen: { value: 1 }, uGain: { value: gain } }), 3);
// A tail that hangs and flies: a chain of points dragged by its head.
class Tail {
  constructor(n, len) { this.p = Array.from({ length: n + 1 }, () => V()); this.o = this.p.map(() => V()); this.seg = len / n; this.fresh = true; }
  step(head, dt, { grav = 3, wind = 1 } = {}) {
    if (this.fresh) { this.p.forEach((p, i) => { p.copy(head).y -= i * this.seg; this.o[i].copy(p); }); this.fresh = false; }
    const h = Math.min(dt, 0.033), v = V();
    for (let i = 1; i < this.p.length; i++) { const p = this.p[i]; v.copy(p).sub(this.o[i]).multiplyScalar(0.93); this.o[i].copy(p);
      v.y -= grav * h * h; const w = K.time * 5 - i * 0.55; v.x += Math.sin(w) * wind * h * h * 9; v.z += Math.cos(w * 0.8) * wind * h * h * 7; p.add(v); if (p.y < 0.12) p.y = 0.12; }
    this.p[0].copy(head);
    for (let r = 0; r < 4; r++) for (let i = 1; i < this.p.length; i++) { v.copy(this.p[i]).sub(this.p[i - 1]); const l = v.length() || 1; if (l > this.seg) this.p[i].addScaledVector(v, this.seg / l - 1); }
    return this.p;
  }
}
// n+1 points of a leash from a to b: sag, and a wave that dies as it is pulled tight.
function leash(a, b, n, tight, amp = 0.28) {
  const out = [], d = b.clone().sub(a), s = V(-d.z, 0, d.x).normalize();
  for (let i = 0; i <= n; i++) { const u = i / n, e = Math.sin(Math.PI * u), w = (1 - tight) * e; out.push(a.clone().addScaledVector(d, u).addScaledVector(s, Math.sin(u * 9 - K.time * 5) * amp * w).add(V(0, -0.45 * w + Math.sin(u * 7 - K.time * 4) * amp * 0.6 * w, 0))); }
  return out;
}

// ---------- floors of mist ----------
const flat = (frag, r, u = {}, order = 2) => { const m = new THREE.Mesh(K.flatGeo(1.5), mk(LOCAL_VERT, frag, { uK: { value: 0 }, ...u })); m.scale.setScalar(r); m.position.y = 0.05; m.renderOrder = order; return m; };
const MIST_FRAG = `varying vec3 vL; uniform float uK,uR,uWarn; void main(){ vec2 p=vL.xz; float r=length(p),a=atan(p.y,p.x); float tw=a+(1.0-r)*2.6*uK+uTime*0.5; vec2 s=vec2(cos(tw),sin(tw))*r;
  float n=fbm(vec3(s*2.6,uTime*0.35+uSeed)),m=fbm(vec3(s*5.5+4.0,uTime*0.5)); float in1=1.0-ss(0.86,1.0,r+(n-0.5)*0.12); float ridge=pow(1.0-abs(n*2.0-1.0),5.0); float rim=exp(-pow((r-1.0)*uR*9.0,2.0));
  float close=exp(-pow((r-mix(1.0,0.12,uK))*uR*5.5,2.0)); float up=0.35+0.65*uK; // a warning burns up as its time runs out
  float N=floor(uR*6.2831853/0.62),z=abs(fract(a/6.2831853*N)-0.5)*2.0,zd=abs((1.0-r)*uR-mix(0.16,0.46,z)),zz=(1.0-ss(0.045,0.075,zd))*uWarn; float edge=exp(-pow((r-1.0)*uR*mix(9.0,6.5,uWarn),2.0));
  vec3 c=mix(uInk*0.6+uDeep*0.25,uDeep,m); c=mix(c,uTeal,sat(ridge*0.8+uWarn*uK*(0.15+0.5*n))); c=mix(c,uTeal*1.2,zz); c=mix(c,uHot,sat(edge*edge*edge*0.7+close*close*0.7+zz*0.35*uK));
  paint(c,max(in1*(0.62+0.25*uK),zz*0.95)+rim*0.8+edge*0.6*uWarn,rim*0.3*(1.0-uWarn)+close*(0.3+0.2*uWarn*uK)*in1+ridge*in1*(0.25+0.35*uWarn*uK)+zz*0.35*up*uWarn+edge*edge*0.22*uWarn*up); }`;
const FRONT_FRAG = `varying vec3 vL; uniform float uK; void main(){ vec2 p=vL.xz; float r=length(p); vec2 d=p/max(r,0.001); float n=fbm(vec3(d*3.2,uTime*1.2+uSeed)); float f=uK; float x=r-f-(n-0.5)*0.1;
  float lead=exp(-pow(x*mix(9.0,20.0,uK),2.0)); float tail=x<0.0?exp(x*mix(3.0,7.0,uK))*ss(0.0,0.2,r)*(0.4+n):0.0; float a=1.0-uK*uK*uK; vec3 c=mix(uDeep,uTeal,tail+lead); c=mix(c,uHot,lead*lead*0.75); paint(c,(tail*0.55+lead*0.8)*a,(lead*0.4+tail*0.15)*a); }`;
const mist = (r, warn = 0) => flat(MIST_FRAG, r, { uR: { value: r }, uWarn: { value: warn } });
const front = (x, z, r, dur) => { const m = flat(FRONT_FRAG, r / 0.98, {}, 3); m.position.set(x, 0.07, z); K.fade(m, dur, (k) => { U(m).uK.value = 0.06 + 0.92 * easeOut(k); }); return m; };

// ---------- the shell ----------
const shellGeo = new THREE.SphereGeometry(1, 20, 14).scale(0.17, 0.11, 0.25); shellGeo.shared = true;
const cowrie = (size = 1, c = IVORY) => { const m = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, emissive: c, emissiveIntensity: 0.25 })); m.scale.setScalar(size); return m; };
const burst = (p, n, spd, c, c2, o = {}) => K.P.emit(p.x, p.y, p.z, { n, spd, up: 0.7, vy: 1, col: c, col2: c2, life: 0.45, size: 0.26, drag: 2.5, ...o });

// The stand-in wears her skirt, so that the eye finds her.
function skirt() { const g = new THREE.CylinderGeometry(0.4, 0.62, 0.85, 40, 1, true); const m = K.hold(new THREE.Mesh(g, mk(STRIP_VERT, `varying vec2 vUv; varying vec3 vN; void main(){ float l=0.45+0.7*sat(dot(normalize(vN),normalize(vec3(-0.4,0.7,0.5)))); paint(weave(vUv.x*5.0,vUv.y,1.0)*l,1.0,0.0); }`))); m.material.depthWrite = true; return m; }
const wear = (m) => { m.visible = K.hero.visible; m.position.copy(K.hero.position).y += 0.55; m.rotation.y = K.hero.rotation.y; };
// ---------- the parts of her language ----------
const ss = (a, b, x) => smooth(clamp01((x - a) / (b - a)));
// Sizes, metres of a face's height. A champion stands about 1.9 m.
const SIZE = { spirit: 0.88, hand: 0.45, ring: 0.78, dread: 0.78, terror: 0.9, ward: 0.52, blink: 1.05, crowd: 0.95, mark: 0.7 };
const tint = (m, a, b) => { U(m).uTeal.value.set(a); U(m).uDeep.value.set(b); return m; };
const GOLD = [SUN, "#8a5a08"];
// The Spirit: her mask with two streams of smoke behind it.
class Spirit {
  constructor() { this.m = K.hold(mask(1, SIZE.spirit)); this.t = [new Tail(16, 1.5), new Tail(16, 1.15)]; this.s = this.t.map(() => { const s = smoke(16); K.hold(s.mesh); return s; }); }
  reset() { this.t.forEach((t) => (t.fresh = true)); }
  set(p, dt, { size = SIZE.spirit, a = 1, eyes = 1, tails = 1, heat = 0, yaw = null } = {}) {
    const on = a > 0.01; this.m.visible = on; this.m.position.copy(p); this.m.size(size); const u = U(this.m); u.uA.value = a; u.uEyes.value = eyes; u.uTilt.value = Math.sin(K.time * 2.1) * 0.09; u.uYaw.value = yaw ?? Math.sin(K.time * 1.3) * 0.5; u.uHeat.value = heat;
    this.t.forEach((t, i) => { const pts = t.step(p.clone().add(V((i ? 0.13 : -0.13) * size, -0.22 * size, -0.02)), dt, { grav: -0.8, wind: 1.5 }); this.s[i].mesh.visible = on && tails > 0.01; this.s[i].set(pts, (v) => (0.46 - 0.28 * v) * size); U(this.s[i].mesh).uA.value = a * tails * 0.85; });
  }
}
// The leash of smoke between her hand and the Spirit, with sparks that run home along it.
class Leash {
  constructor() { this.s = smoke(36, 0.8); K.hold(this.s.mesh); this.b = Array.from({ length: 4 }, () => K.hold(K.sprite("#19d3da"))); }
  set(on, a, b, tight = 0, alpha = 0.75) { this.s.mesh.visible = on; this.b.forEach((x) => (x.visible = on)); if (!on) return; const p = leash(a, b, 36, tight, 0.26); this.s.set(p, (v) => mix(0.2, 0.55, tight) * (1 + 0.5 * tight * Math.sin(v * 16 + K.time * 22))); U(this.s.mesh).uA.value = alpha + 0.25 * tight;
    this.b.forEach((x, i) => { const u = (K.time * (0.3 + tight * 1.4) + i / 4) % 1; x.position.copy(p[Math.floor((1 - u) * 36)]); x.scale.setScalar(0.32 * Math.sin(Math.PI * u) + 0.05); }); }
}
// What lies under a host: a small pool of her mist; sunflower under a friend.
const hostRing = (ally) => { const m = K.hold(mist(1.05)); if (ally) tint(m, ...GOLD); return m; };
// Faces let loose from a point: n of them out to r, a stream of smoke behind each.
function loose(x, z, r, n, size, dur, { y = 1, from = 0.45, gold = false, turn = 0.2 } = {}) {
  for (let i = 0; i < n; i++) { const m = mask(0, size), s = smoke(8), a = (i / n) * TAU + turn, q = (k) => from + (r - from) * easeOut(k * 1.15);
    K.fade(m, dur, (k) => { m.position.set(x + Math.cos(a) * q(k), y + 0.16 * Math.sin(k * 6 + i), z + Math.sin(a) * q(k)); m.size(size * (0.55 + 0.45 * easeOut(k * 1.8))); U(m).uA.value = 1 - k ** 3; U(m).uEyes.value = 1.4; U(m).uHeat.value = 0.7 * (1 - k); U(m).uYaw.value = Math.cos(a) * 1.0 + (1 - easeOut(k * 1.3)) * 3; });
    K.fade(s.mesh, dur, (k) => { s.set(Array.from({ length: 9 }, (_, j) => { const e = Math.max(0.15, q(k) - j * 0.17), b = a - j * 0.05; return V(x + Math.cos(b) * e, y - 0.08, z + Math.sin(b) * e); }), (u) => size * 0.75 * (1 - u)); U(s.mesh).uA.value = (1 - k * k) * 0.8; if (gold) tint(s.mesh, ...GOLD); }); }
}
const spill = (p, n, spd, o) => burst(p, n, spd, HOTP, TEALP, o);

// ---------- the wind-ups: one language for everything she charges ----------
// Read off the progress k alone, so a cast cut short leaves nothing behind: a ring of spirit fire closing on what is
// charging (it touches at the blow), smoke drawn in to it, the eyes catching light, and round an area a wall of fire.
const HALO_VERT = `varying vec2 vUv; varying float vY; uniform float uR; void main(){ vUv=uv*2.0-1.0; vY=(modelMatrix*vec4(0.0,0.0,0.0,1.0)).y+dot(vec3(viewMatrix[1][0],viewMatrix[1][1],viewMatrix[1][2]),vec3(vUv*uR*1.2,-0.4)); vec4 o=modelViewMatrix*vec4(0.0,0.0,0.0,1.0); gl_Position=projectionMatrix*(o+vec4(vUv*uR*1.2,-0.4,0.0)); }`;
const HALO_FRAG = `varying vec2 vUv; varying float vY; uniform float uK,uR; void main(){ vec2 p=vUv*1.2; float r=length(p); vec2 d=p/max(r,0.001); float n=fbm(vec3(d*2.6,r*2.0+uTime*1.6+uSeed)); float at=mix(1.0,0.40,uK); float x=(r-at-(n-0.5)*0.10)*uR;
  float w=mix(9.0,5.5,uK); float ring=exp(-x*x*w*w); float back=exp(-x*x*w*w*0.22); float wake=x>0.0?exp(-x*3.2/uR)*(0.25+0.9*n)*(1.0-ss(0.92,1.12,r)):0.0; float core=exp(-r*r*mix(16.0,6.5,uK))*uK;
  vec3 c=mix(uDeep*0.7,uTeal,sat(ring*1.4+core+wake*0.5)); c=mix(c,uHot,sat(ring*ring*ring*0.75+core*core*0.8)); float on=ss(0.0,0.12,uK)*ss(0.03,0.5,vY); // fades out before the floor would cut it
  paint(c,on*(ring*0.95+back*0.42+wake*0.42*uK+core*0.75),on*(ring*ring*(0.12+0.38*uK)+core*0.5*uK)); }`;
const sheet = new THREE.PlaneGeometry(2, 2); sheet.shared = true;
class Charge {
  constructor(n = 6) { this.h = K.hold(new THREE.Mesh(sheet, mk(HALO_VERT, HALO_FRAG, { uK: { value: 0 }, uR: { value: 1 } }))); this.h.frustumCulled = false; this.h.renderOrder = 6; this.s = Array.from({ length: n }, () => { const s = smoke(12, 1.3); K.hold(s.mesh); return s; }); }
  // k 0..1 of the wind-up; anything else: not drawn. r: where the ring starts.
  set(p, k, r = 1.2) {
    const on = k > 0 && k < 1; this.h.visible = on; this.s.forEach((s) => (s.mesh.visible = on)); if (!on) return; this.h.position.copy(p); U(this.h).uK.value = k; U(this.h).uR.value = r;
    this.s.forEach((s, i) => { const n = this.s.length, t = (k * 1.7 + i / n) % 1, side = i % 2 ? 0.55 : -0.25; const at = (u) => { const q = clamp01(u), e = 1.25 * r * (1 - q) ** 1.1, a = i * 2.4 + 4.6 * q ** 1.6; return V(p.x + Math.cos(a) * e, Math.max(0.12, p.y + side * r * (1 - q)), p.z + Math.sin(a) * e); };
      s.set(Array.from({ length: 13 }, (_, j) => at(t - j * 0.035)), (u) => 0.34 * r ** 0.5 * (1 - 0.8 * u)); U(s.mesh).uA.value = Math.sin(Math.PI * t) ** 0.6 * ss(0, 0.15, k); });
  }
}
const release = (p, r) => { K.flare(p.x, p.y, p.z, r * 1.9, 0.16, "#5fe9e6"); spill(p, 16, 4.5); };
// The wall of fire on an area's edge: low, so that nobody is hidden behind it; its foot is the edge itself and holds still.
const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 96, 6, true).translate(0, 0.5, 0); wallGeo.shared = true;
const WALL_VERT = `varying vec3 vP; uniform float uR,uH; void main(){ vP=position; vec3 p=position; p.xz*=uR*(1.0+0.02*p.y); p.y*=uH; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`;
const WALL_FRAG = `varying vec3 vP; uniform float uR,uH,uK; void main(){ vec2 d=vP.xz*uR; float y=vP.y; float n=fbm(vec3(d.x*1.5,y*uH*1.6-uTime*1.7,d.y*1.5+uSeed)),m=noise(vec3(d.x*3.4,y*uH*3.0-uTime*3.0,d.y*3.4)); float f=ss(0.0,0.36,(0.62*n+0.38*m)*1.5-0.05-y/max(uK,0.02)); float foot=exp(-y*uH*9.0); float core=ss(0.55,1.0,f)*ss(0.45,0.75,m);
  vec3 c=mix(uDeep*0.7,uTeal,ss(0.1,0.8,f)); c=mix(c,uHot,sat(core*0.45+foot*0.7)); paint(c,f*(0.62-0.25*y)+foot*0.5,(f*0.14+foot*0.35)*(0.5+uK)); }`;
const wall = (r, h) => { const m = new THREE.Mesh(wallGeo, mk(WALL_VERT, WALL_FRAG, { uR: { value: r }, uH: { value: h }, uK: { value: 0 } })); m.position.y = 0.03; m.renderOrder = 4; m.frustumCulled = false; return m; };
const wallUp = (x, z, r, h, dur) => { const w = wall(r, h); w.position.set(x, 0.03, z); K.fade(w, dur, (k) => { U(w).uK.value = 0.7 + 0.5 * easeOut(k * 2); U(w).uA.value = (1 - k) ** 1.3; }); };

// Cowrie: the shell, a wisp of spirit behind it; a face looks out for a moment where it strikes.
class Shell {
  constructor() { this.m = K.hold(cowrie(1.2)); this.t = new Tail(10, 1.2); this.s = smoke(10, 1.2); K.hold(this.s.mesh); }
  set(on, p, dt, held = 0) { this.m.visible = on || held > 0; this.m.position.copy(p); this.m.rotation.set(0, K.time * 14, K.time * 9); this.s.mesh.visible = on; if (on) this.s.set(this.t.step(p, dt, { grav: 0, wind: 0.4 }), (u) => 0.36 * (1 - 0.6 * u)); else this.t.fresh = true; }
}
function shellHit(p, fed) { const m = mask(0, 0.6); m.position.copy(p).add(V(0, 0.12, 0.25)); K.fade(m, 0.3, (k) => { m.size(0.4 + 0.3 * easeOut(k)); U(m).uA.value = 1 - k * k; }); spill(p, 14, 4.5); if (fed) { K.wave(p.x, p.z, 0.4, 1.5, 0.35, 0.22, 0.8, { pal: { ...PAL, main: SUN, deep: "#a8650a", yel: "#ffe08a" } }); burst(p, 12, 3, SUNP, TEALP, { vy: 2 }); } }
// Mask Circle: a pool of mist walled in fire; six of the small spirits come up out of it, turn once, catch light, close in.
function circleMake(x, z, r) { const g = new THREE.Group(), f = mist(r, 1), w = wall(r, 1); g.add(f, w); g.f = f; g.w = w; g.r = r; g.m = Array.from({ length: 6 }, () => { const m = mask(0, SIZE.ring); g.add(m); return m; }); g.position.set(x, 0, z); g.visible = false; K.hold(g); return g; }
// c: her wind-up (the edge lights up), k: the delay after it.
function circleGrow(g, c, k) { g.visible = c > 0; U(g.f).uK.value = k; U(g.f).uA.value = 0.55 * ss(0, 0.5, c) + 0.45 * clamp01(k * 5); U(g.w).uK.value = 0.18 * c + 0.72 * smooth(k); U(g.w).uA.value = 0.5 * c + 0.5 * clamp01(k * 4); g.m.forEach((m, i) => { const a = (i / 6) * TAU + 0.5 + k * 1.2, r = g.r * mix(0.92, 0.74, k * k), up = easeOut3(clamp01(k * 1.9 - i * 0.05)); m.visible = up > 0.01; m.position.set(Math.cos(a) * r, -0.3 + 1.15 * up, Math.sin(a) * r); m.size(SIZE.ring * (0.6 + 0.4 * up) * (1 + 0.18 * k * k)); const u = U(m); u.uA.value = up; u.uEyes.value = 1.4 * ss(0.3, 0.65, k); u.uHeat.value = ss(0.4, 1, k); u.uYaw.value = -TAU * (1 - easeOut(clamp01(k * 1.4 - i * 0.04))) - Math.cos(a) * 0.55; }); }
function circleBlow(g, gold) { const { x, z } = g.position, r = g.r; g.w.visible = false; wallUp(x, z, r, 1.5, 0.38); K.fade(g, 0.5, (k) => { U(g.f).uA.value = (1 - k) ** 1.3; g.m.forEach((m, i) => { const a = (i / 6) * TAU + 1.7 + k * 2.8, q = easeOut(k * 1.5); m.position.set(Math.cos(a) * r * 0.74 * (1 - q), 0.85 + 1.7 * q, Math.sin(a) * r * 0.74 * (1 - q)); m.size(SIZE.ring * (1.18 + 0.2 * k)); U(m).uA.value = 1 - k ** 2.2; U(m).uHeat.value = 1 - k; U(m).uYaw.value = -Math.cos(a) * 0.6 + k * 3; }); });
  front(x, z, r, 0.42); K.flare(x, 0.9, z, r * 1.3, 0.16, "#5fe9e6"); spill(V(x, 0.5, z), 34, 6, { vy: 3, size: 0.3 }); if (gold) { const f = front(x, z, r * 0.8, 0.5); tint(f, ...GOLD); burst(V(x, 0.8, z), 20, 4, SUNP, TEALP, { vy: 3 }); } }
// Dread: she lets them loose; her shield is three that stay by her.
function dread(x, z, r, ex) { front(x, z, r, 0.48); if (ex) K.after(0.12, () => {}, () => front(x, z, r, 0.45)); loose(x, z, r - 0.25, ex ? 12 : 8, ex ? SIZE.terror : SIZE.dread, 0.6); K.flare(x, 1.1, z, 2, 0.13, "#5fe9e6"); spill(V(x, 1, z), 20, 7); }
class Ward {
  constructor() { this.m = [0, 1, 2].map(() => K.hold(mask(0, SIZE.ward))); this.s = this.m.map(() => { const s = smoke(12); K.hold(s.mesh); return s; }); }
  set(p, a) { this.m.forEach((m, i) => { const g = (i / 3) * TAU + K.time * 2.5, at = (h) => V(p.x + Math.cos(h) * 0.95, 1.05 + 0.1 * Math.sin(K.time * 3 + i * 2), p.z + Math.sin(h) * 0.95); const on = a > 0.01; m.visible = this.s[i].mesh.visible = on; m.position.copy(at(g)); U(m).uA.value = a; U(m).uYaw.value = Math.cos(g) * 1.0; this.s[i].set(Array.from({ length: 13 }, (_, j) => at(g - j * 0.14)), (u) => 0.32 * (1 - u)); U(this.s[i].mesh).uA.value = a * 0.8; }); }
}
// Shroud: she goes out of her mask's eyes; smoke holds her shape a moment, and what is left behind clings to the floor.
function gone(p, r = 2.8, gold = false) { const f = mist(r); f.position.set(p.x, 0.05, p.z); K.fade(f, 1.2, (k) => { U(f).uK.value = 0.2 + 0.4 * k; U(f).uA.value = 0.6 * (1 - k) ** 1.4; f.scale.setScalar(r * (0.5 + 0.5 * easeOut(k * 5))); }); if (gold) tint(f, ...GOLD); const m = mask(0, SIZE.blink); K.fade(m, 0.42, (k) => { m.position.set(p.x, 1.35 + 0.9 * easeOut(k), p.z); m.size(SIZE.blink * (0.75 + 0.35 * k)); U(m).uA.value = 1 - k ** 1.6; U(m).uEyes.value = 1 - k; U(m).uYaw.value = 2.6 * k * k; }); coil(p, false); }
function come(p) { const m = mask(0, SIZE.blink); K.fade(m, 0.4, (k) => { m.position.set(p.x, 1.95 - 0.3 * k, p.z + 0.1); m.size(SIZE.blink * (1.1 - 0.45 * k)); U(m).uA.value = (1 - k) ** 1.2; U(m).uEyes.value = 1.4; U(m).uHeat.value = 1 - k; U(m).uYaw.value = -2.2 * (1 - easeOut(k * 2)); }); front(p.x, p.z, 1.3, 0.34); coil(p, true); spill(V(p.x, 1, p.z), 12, 2.6); }
function coil(p, inn) { for (let i = 0; i < 4; i++) { const s = smoke(12), o = (i / 4) * TAU; K.fade(s.mesh, 0.46, (k) => { s.set(Array.from({ length: 13 }, (_, j) => { const u = j / 12, b = o + u * 3 + k * 5 * (inn ? -1 : 1), r = (0.2 + 0.5 * u) * (inn ? 1 - 0.5 * k : 0.5 + k); return V(p.x + Math.cos(b) * r, 0.2 + (1 - u) * 1.8 * (inn ? 1 - 0.3 * k : 1) + (inn ? 0 : k), p.z + Math.sin(b) * r); }), () => 0.34 * (1 - k)); }); } }

// ---------- takes ----------
const hand = () => K.hero.position.clone().add(V(-0.45, 1.25, -0.25)); // the hand the mask lives in
const seat = (p) => p.clone().add(V(0.36, 1.95 + 0.06 * Math.sin(K.time * 3), -0.12));
const fly = (a, b, u, arc = 0.6) => a.clone().lerp(b, u).add(V(0, Math.sin(Math.PI * u) * arc, 0));
const put = (fig, p) => { fig.position.x = p.x; fig.position.z = p.z; };
const NOW = "Плоские бирюзовые кольца и частицы";
const base = { how: "code", parts: "Свои шейдеры, без текстур", now: NOW };

// The faces, close: hers, a small one, and hers charging.
const takeMasks = { ...base, name: "Маски", short: "Маски", slot: "крупно", key: "Из чего сделан набор", loop: 6, cam: { pos: [0, 4.9, 4.9], look: [0, 1.35, 0] },
  neu: "Маски объёмные: выпуклое лицо, нос, борт, прорези глаз, каждая ракушка отдельным телом. Они поворачиваются, и видна даже полая изнанка. Слева Дух с иконки R, в центре малый дух с её пояса. Справа Дух заряжается: кольцо стягивается к маске, дым втягивается, глаза и дерево разгораются.", time: "Дух 0,9 м, малые 0,5–0,95 м. Рост героя около 1,9 м", cost: "Около 1,5–3 тысяч треугольников на маску", summary: "Объёмные маски крупно",
  init() { this.m = [[1, 1.5, -2.2], [0, 1.25, -0.25], [1, 1.35, 1.95]].map(([k, s, x]) => { const m = K.hold(mask(k, s)); m.position.set(x, 1.45, 0.6); m.x0 = s; return m; }); this.c = new Charge(6); },
  frame(t) { K.hero.visible = K.foe.visible = false; const [a, b, c] = this.m; a.position.y = 1.45 + 0.05 * Math.sin(K.time * 1.6); b.position.y = 1.4 + 0.05 * Math.sin(K.time * 1.6 + 1); U(a).uYaw.value = 0.9 * Math.sin((t / 6) * TAU); U(b).uYaw.value = (t / 6) * TAU; const k = step01(t % 2, 0.35, 1.35), off = ss(1.35, 1.6, t % 2); U(c).uHeat.value = k * (1 - off); U(c).uEyes.value = 0.7 + 0.9 * k * (1 - off); c.size(c.x0 * (1 + 0.16 * k * (1 - off))); U(c).uYaw.value = 0.25 * Math.sin(K.time); this.c.set(c.position, k, 1.5); } };

const takeCowrie = { ...base, name: "Cowrie", short: "Cowrie", slot: "ЛКМ", key: "ЛКМ · основная атака", loop: 3.2, cam: { pos: [2.4, 5, 7.6], look: [0.2, 0.8, 0] },
  neu: "Ракушка летит со шлейфом духа. На попадании на миг выглядывает лицо малого духа. Второй и третий бросок по врагу с Духом на спине: удар кормит Духа, вокруг подсолнечное кольцо.", time: "Замах 0,25 с, 34 м/с, 11 м", cost: "Низкая", summary: "Ракушка со шлейфом духа",
  init() { this.sh = new Shell(); this.sp = new Spirit(); this.r = hostRing(); this.sk = skirt(); }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { const foe = V(0.4, 0, -4); put(K.foe, foe); wear(this.sk); const host = t > 1.05 && t < 3; this.sp.set(seat(foe), dt, { a: ss(1.0, 1.2, t) * (1 - ss(2.95, 3.1, t)) }); this.r.visible = host; this.r.position.set(foe.x, 0.05, foe.z); U(this.r).uK.value = 0.4; U(this.r).uA.value = 0.6; const a = K.hand(K.hero), b = V(foe.x, 1.15, foe.z + 0.4), d = a.distanceTo(b) / 34; let on = false, held = 0, p = a;
    for (const s of [0.3, 1.4, 2.0]) { const q = (t - s) / d; if (q >= 0 && q < 1) { on = true; p = a.clone().lerp(b, q); } if (t > s - 0.25 && t < s) held = step01(t, s - 0.25, s); if (ev(s + d)) { shellHit(b, s > 1); K.hop(0.12); } } this.sh.set(on, p, dt, held); } };

const takeRush = { ...base, name: "Spirit Rush", short: "Rush", slot: "ПКМ", key: "ПКМ · тяжёлый удар", loop: 4.4, cam: { pos: [2.6, 5.9, 8.4], look: [0, 0.7, 0] },
  neu: "Дух висит там, куда она его послала. На замахе глаза разгораются, он вытягивается в струю дыма, бьёт врага и садится ему на спину. Во второй половине Духа на поле нет, и он вылетает прямо из руки.", time: "Замах 0,5 с, 38 м/с, 12 м, толчок 1,8 м", cost: "Низкая", summary: "Дух бьёт и садится",
  init() { this.sp = new Spirit(); this.l = new Leash(); this.sk = skirt(); this.r = hostRing(); this.w = smoke(14, 1.3); K.hold(this.w.mesh); this.c = new Charge(7); }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { wear(this.sk); const F0 = V(1.6, 0, -4), hang = V(-3.2, 1.7, -1.4); const two = t >= 2.4, t0 = two ? 2.9 : 0.8; const from = two ? hand() : hang, dir = V(F0.x, 0, F0.z).sub(from).setY(0).normalize(); const hit = t0 + from.clone().setY(0).distanceTo(F0) / 38; const foe = F0.clone().addScaledVector(dir, 1.8 * easeOut(step01(t, hit, hit + 0.18))); put(K.foe, foe); const cast = step01(t, t0 - 0.5, t0), u = step01(t, t0, hit); let p = u > 0 ? (u < 1 ? fly(from, seat(F0), u, 0) : seat(foe)) : from.clone().add(V(0, 0.06 * Math.sin(K.time * 3), 0)); if (u === 0) p.addScaledVector(dir, -0.6 * smooth(cast)); this.c.set(p, u === 0 ? cast : 0, two ? 1.15 : 1.45); if (ev(t0)) release(from, 1.4);
    const vis = two ? 1 : 1 - ss(2.2, 2.4, t); this.sp.set(p, dt, { size: two && u === 0 ? SIZE.hand + 0.45 * cast : SIZE.spirit * (1 + (u === 0 ? 0.35 * smooth(cast) : 0.25 * (u < 1))), a: vis * (1 - ss(4.2, 4.4, t)), eyes: 0.8 + 1.0 * cast * (1 - step01(t, hit, hit + 0.3)), heat: cast * (1 - step01(t, hit, hit + 0.3)), yaw: cast > 0 && u < 1 ? TAU * smooth(clamp01(cast * 1.25)) + 0.35 : null, tails: two && u === 0 ? 0 : 1 }); this.w.mesh.visible = t > t0 && t < hit + 0.22; if (this.w.mesh.visible) { const k = step01(t, hit, hit + 0.22), h = p.clone(), L = Math.min(4, 38 * (t - t0)); this.w.set(Array.from({ length: 15 }, (_, i) => h.clone().addScaledVector(dir, -(i / 14) * L).add(V(0, Math.sin(i * 0.9 + t * 20) * 0.05, 0))), (v) => 0.9 * (1 - v) * (1 - k)); }
    this.l.set(!two ? t < 2.3 : u > 0 && t < 4.2, hand(), p.clone().add(V(0, -0.15, 0)), 0, 0.55); if (ev(hit)) { front(F0.x, F0.z, 1.5, 0.3); const c = V(F0.x, 1.1, F0.z); spill(c, 26, 7, { dx: dir.x, dz: dir.z, cone: 0.8 }); K.flare(c.x, 1.2, c.z, 1.5, 0.13, "#5fe9e6"); K.hop(0.12); } this.r.visible = t > hit && vis > 0.05; this.r.position.set(foe.x, 0.05, foe.z); U(this.r).uK.value = 0.4; U(this.r).uA.value = 0.6; } };

const takeShroud = { ...base, name: "Shroud", short: "Shroud", slot: "Space", key: "Space · рывок", loop: 5, cam: { pos: [1.2, 6.6, 9.6], look: [0.3, 0.5, 1] },
  neu: "Она уходит в маску: лицо закрывает глаза и гаснет, на полу остаётся туман, который замедляет. На новом месте лицо открывает глаза, и из дыма выходит она. Во второй половине обмен местами с висящим Духом: между ними пробегает дым.", time: "Замах 0,2 с, 7,5 м, обмен до 11 м, замедление в 2,8 м на 1,2 с", cost: "Низкая", summary: "Уходит в маску, выходит из маски",
  init() { this.sk = skirt(); this.sp = new Spirit(); this.w = smoke(20, 1); K.hold(this.w.mesh); this.c = new Charge(6); }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { const A = V(-2.6, 0, 4), B = V(4, 0, 0.6), hang = V(-3, 1.7, -2); put(K.foe, V(-1.2, 0, 2)); const at = t < 0.8 ? A : t < 3.2 ? B : V(hang.x, 0, hang.z); K.hero.position.copy(at); const off = (t > 0.6 && t < 0.86) || (t > 3 && t < 3.26); K.hero.visible = !off; wear(this.sk); this.c.set(at.clone().setY(1.1), t < 1 ? step01(t, 0.4, 0.6) : step01(t, 2.8, 3), 1.5); if (ev(0.62)) gone(A); if (ev(0.82)) come(B); if (ev(3.02)) gone(B, 2.8, true); if (ev(3.22)) come(V(hang.x, 0, hang.z));
    const k = step01(t, 3.05, 3.22), sw = B.clone().setY(1.7); this.sp.set(k > 0 ? fly(hang, sw, smooth(k), 0) : hang.clone().add(V(0, 0.06 * Math.sin(K.time * 3), 0)), dt, { a: ss(1.4, 1.7, t) * (1 - ss(4.6, 4.9, t)) }); this.w.mesh.visible = t > 3 && t < 3.55; if (this.w.mesh.visible) { this.w.set(leash(hang, sw, 20, 0.6, 0.4), () => 0.5); U(this.w.mesh).uA.value = 1 - step01(t, 3.15, 3.55); } } };

const takeDread = { ...base, name: "Dread и Terror", short: "Dread", slot: "Q", key: "Q · защита, Shift + Q · EX", loop: 6.6, cam: { pos: [0, 9.8, 12.6], look: [-0.6, 0.4, 1.4] },
  neu: "Она спускает малых духов с пояса: восемь лиц разлетаются до края круга, а трое остаются кружить вокруг неё щитом. Если Дух висит, второй такой же взрыв идёт от него. Terror: двенадцать лиц крупнее и двойная волна.", time: "Замах 0,15 с. Радиус 3,5 м, щит 2,5 с. EX: 4,5 м вокруг неё и 5 м вокруг Духа", cost: "Средняя: до 24 лиц на 0,6 с у Terror", summary: "Лица разлетаются, трое остаются щитом",
  init() { this.sk = skirt(); this.w = new Ward(); this.sp = new Spirit(); this.c = [new Charge(6), new Charge(6)]; }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { wear(this.sk); const kc = t < 2 ? step01(t, 0.35, 0.5) : step01(t, 3.75, 3.9); const hang = V(-4.4, 1.7, -0.8), N = V(1.1, 0, 1.6), far = (k) => N.clone().add(V(0.8, 0, -4.6).multiplyScalar(k)); const run = t < 3.4 ? step01(t, 0.5, 1.3) : step01(t, 3.9, 5.1); const back = t < 3.4 ? step01(t, 2.0, 3.0) : 0; put(K.foe, far(run * (1 - back) * (t < 3.4 ? 0.85 : 1.15))); if (ev(0.5)) { dread(0, 4, 3.5); dread(hang.x, hang.z, 3.5); } if (ev(3.9)) { dread(0, 4, 4.5, true); dread(hang.x, hang.z, 5, true); }
    const a = Math.max(ss(0.55, 0.75, t) * (1 - ss(2.9, 3.05, t)), ss(3.95, 4.15, t) * (1 - ss(6.2, 6.4, t))); this.w.set(K.hero.position, a); this.c[0].set(K.hero.position.clone().setY(1.1), kc, t < 2 ? 1.7 : 2.2); this.c[1].set(hang, kc, t < 2 ? 1.5 : 2); const p = (x) => Math.exp(-((t - x) ** 2) * 60); this.sp.set(hang.clone().add(V(0, 0.06 * Math.sin(K.time * 3), 0)), dt, { size: SIZE.spirit * (1 + 0.35 * (p(0.5) + p(3.9))), eyes: 0.9 + p(0.5) + p(3.9), heat: Math.min(1, p(0.5) + p(3.9)) }); } };

const takeCircle = { ...base, name: "Mask Circle", short: "Circle", slot: "E", key: "E · контроль", loop: 4.6, cam: { pos: [2.6, 4.9, 4.4], look: [0.3, 0.7, -1.9] }, now: "Плоский круг с шестью овалами, вспышка кольца",
  neu: "На полу разливается туман, из него поднимаются шесть малых духов. Глаза у них закрыты, открываются к моменту удара. Затем лица сходятся на враге и уходят вверх. Второй раз на враге сидит Дух: удар вспыхивает подсолнечным и отдаёт искры ей.", time: "Замах 0,3 с, задержка 0,65 с, радиус 2,8 м", cost: "Средняя: шесть лиц и один слой пола", summary: "Шесть лиц из тумана сходятся на враге",
  init() { this.sk = skirt(); this.g = [circleMake(0.4, -3, 2.8), circleMake(0.4, -3, 2.8)]; this.sp = new Spirit(); this.r = hostRing(); this.c = new Charge(4); }, restart() { this.g = [circleMake(0.4, -3, 2.8), circleMake(0.4, -3, 2.8)]; this.sp.reset(); },
  frame(t, dt, ev) { wear(this.sk); const foe = V(0.4, 0, -3); put(K.foe, foe); [0.5, 2.8].forEach((s, i) => { if (t >= s - 0.3 && t < s + 0.65) circleGrow(this.g[i], step01(t, s - 0.3, s), step01(t, s, s + 0.65)); if (ev(s + 0.65)) { circleBlow(this.g[i], i === 1); K.hop(0.16); if (i) for (let n = 0; n < 9; n++) { const q = K.sprite(SUN), d = n * 0.03, o = V(rand(-0.6, 0.6), rand(0.2, 1.2), 0); K.fade(q, 0.55 + d, (k) => { const u = clamp01((k * (0.55 + d) - d) / 0.55); q.position.copy(fly(foe.clone().add(V(0, 1.1, 0)).add(o), hand(), smooth(u), 1.3)); q.scale.setScalar(0.42 * Math.sin(Math.PI * u) + 0.02); }); } } }); const a = ss(2.0, 2.3, t) * (1 - ss(4.2, 4.5, t)); this.c.set(hand(), t < 2 ? step01(t, 0.2, 0.5) : step01(t, 2.5, 2.8), 0.8); this.sp.set(seat(foe), dt, { a }); this.r.visible = a > 0.05; this.r.position.set(foe.x, 0.05, foe.z); U(this.r).uK.value = 0.4; U(this.r).uA.value = 0.6 * a; } };

const takeSpirit = { ...base, name: "Spirit", short: "Spirit", slot: "R", key: "R · Дух, R ещё раз · рывок", loop: 7, cam: { pos: [0.8, 6, 8.8], look: [-0.2, 0.7, 0.4] }, now: "Простая фигурка маски, нить и кольца на полу",
  neu: "Маска вылетает из руки на поводке из дыма. Сначала садится на врага: под ним бирюзовый туман. Повторное R: поводок натягивается, глаза разгораются, и она рывком тащит врага. Затем Дух садится на друга: туман под ним подсолнечный.", time: "20 м/с, 6 с на поле. Рывок: замах 0,5 с, 3,5 м, 14 урона", cost: "Низкая", summary: "Маска на поводке, рывок, друг",
  init() { this.sk = skirt(); this.sp = new Spirit(); this.l = new Leash(); this.r = [hostRing(), hostRing(true)]; this.c = new Charge(7); this.y = K.hold(mist(1.7, 1)); }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { wear(this.sk); K.ally.visible = true; const al = V(-3.4, 0, 1.6); K.ally.position.copy(al); const F0 = V(2.6, 0, -3); const y = easeOut(step01(t, 3, 3.28)); const foe = F0.clone().add(V(-3.3 * y, 0, 1 * y)); put(K.foe, foe); let p, size = SIZE.spirit, tight = 0, on = true;
    if (t < 0.6) { p = hand(); size = SIZE.hand; on = false; } else if (t < 1.05) { const u = step01(t, 0.6, 1.05); p = fly(hand(), seat(foe), u); size = mix(SIZE.hand, SIZE.spirit, easeOut3(u * 2)); } else if (t < 3.1) { p = seat(foe); tight = step01(t, 2.5, 2.95); } else if (t < 3.6) { const u = smooth(step01(t, 3.1, 3.6)); p = fly(seat(foe), hand(), u, 0.2); size = mix(SIZE.spirit, SIZE.hand, u); } else if (t < 4.3) { p = hand(); size = SIZE.hand; on = false; } else if (t < 4.55) { const u = step01(t, 4.3, 4.55); p = fly(hand(), seat(al), u); size = mix(SIZE.hand, SIZE.spirit, u); } else p = seat(al);
    const y0 = step01(t, 2.5, 3); this.c.set(p, t < 3 ? y0 : 0, 1.5); this.y.visible = y0 > 0 && t < 3; this.y.position.set(foe.x, 0.05, foe.z); U(this.y).uK.value = y0; U(this.y).uA.value = ss(0, 0.2, y0); if (ev(3)) release(p, 1.5); this.sp.set(p, dt, { size: size * (1 + 0.35 * tight), eyes: 1 + 0.8 * tight, heat: tight, yaw: tight > 0 && t < 3.1 ? TAU * smooth(clamp01(y0 * 1.2)) : null, tails: on ? 1 : 0, a: 1 - ss(6.8, 7, t) }); this.l.set(on, hand(), p.clone().add(V(0, -0.15, 0)), tight, 0.6); if (ev(1.05)) { spill(p, 14, 3); front(foe.x, foe.z, 1.2, 0.35); } if (ev(4.55)) { burst(p, 16, 3, SUNP, TEALP); tint(front(al.x, al.z, 1.3, 0.4), ...GOLD); }
    if (ev(3)) { front(F0.x, F0.z, 1.7, 0.34); spill(V(F0.x, 1.1, F0.z), 26, 6, { dx: -1, dz: 0.3, cone: 0.7 }); } this.r[0].visible = t > 1.05 && t < 3.15; this.r[1].visible = t > 4.55; [foe, al].forEach((q, i) => { this.r[i].position.set(q.x, 0.05, q.z); U(this.r[i]).uK.value = 0.4; U(this.r[i]).uA.value = 0.65; }); } };

const U0 = 0.4, U1 = 1.4;
class Masq { // the rite: a dance of twelve masks round the edge, closing on her at the blow
  constructor() { this.f = K.hold(mist(6, 1)); this.w = K.hold(wall(6, 1.25)); this.c = new Charge(8); this.m = Array.from({ length: 12 }, () => K.hold(mask(0, SIZE.crowd))); this.s = [0, 1, 2, 3].map(() => { const s = smoke(18, 1.2); K.hold(s.mesh); return s; }); }
  // Twelve faces come up on the edge and walk round it; their eyes catch light one after another: the last at the blow.
  static at(p, i, k) { const a = (i / 12) * TAU - Math.PI / 2 + k * 0.8; return { a, x: p.x + Math.cos(a) * 5.65, z: p.z + Math.sin(a) * 5.65 }; }
  cast(p, k) { const on = k > 0; [this.f, this.w].forEach((m) => { m.visible = on; m.position.x = p.x; m.position.z = p.z; }); U(this.f).uK.value = 1 - k; U(this.f).uA.value = 0.45 * ss(0, 0.12, k) + 0.5 * k; U(this.w).uK.value = 0.15 + 0.75 * smooth(k); U(this.w).uA.value = ss(0, 0.15, k); this.c.set(V(p.x, 1.25, p.z), k, 2.3);
    this.m.forEach((m, i) => { const q = Masq.at(p, i, k), up = easeOut3(clamp01(k * 2.4 - i * 0.03)), lit = ss((i / 12) * 0.82, (i / 12) * 0.82 + 0.13, k), u = U(m); m.visible = up > 0.01; m.position.set(q.x, -0.4 + 1.6 * up + 0.06 * Math.sin(K.time * 5 + i), q.z); m.size(SIZE.crowd * (0.55 + 0.45 * up) * (1 + 0.14 * lit)); u.uA.value = up; u.uEyes.value = 1.5 * lit; u.uHeat.value = lit * (0.45 + 0.55 * k); u.uYaw.value = -Math.cos(q.a) * 0.8 - TAU * (1 - lit) * 0.5; });
    this.s.forEach((s, i) => { s.mesh.visible = on; s.set(Array.from({ length: 19 }, (_, j) => { const u = j / 18, b = (i / 4) * TAU + K.time * 3 - u * 3.4, h = (1 - u) * (0.4 + 2.5 * smooth(k)); return V(p.x + Math.cos(b) * (0.5 + 0.55 * u), 0.12 + h, p.z + Math.sin(b) * (0.5 + 0.55 * u)); }), (u) => 0.5 * (0.4 + 0.6 * u)); U(s.mesh).uA.value = ss(0, 0.25, k); }); }
  blow(p) { this.w.visible = false; this.s.forEach((s) => (s.mesh.visible = false)); this.m.forEach((m) => (m.visible = false)); wallUp(p.x, p.z, 6, 2, 0.5); front(p.x, p.z, 6, 0.55); K.flare(p.x, 1.3, p.z, 4.6, 0.2, "#5fe9e6"); spill(V(p.x, 1.2, p.z), 50, 13, { size: 0.36 });
    for (let i = 0; i < 12; i++) { const m = mask(0, SIZE.crowd), s = smoke(9), q0 = Masq.at(p, i, 1), R = (k) => 5.65 * (1 - easeOut(clamp01(k * 1.7))) + 0.35, B = (k) => q0.a + 1.5 * k, Y = (k) => 1.2 + 2.2 * clamp01(k * 1.5 - 0.5) ** 1.5; const at = (k) => V(p.x + Math.cos(B(k)) * R(k), Y(k), p.z + Math.sin(B(k)) * R(k));
      K.fade(m, 0.6, (k) => { m.position.copy(at(k)); m.size(SIZE.crowd * (1.14 - 0.4 * k)); U(m).uA.value = 1 - k ** 3; U(m).uEyes.value = 1.6; U(m).uHeat.value = 1; U(m).uYaw.value = -Math.cos(B(k)) * 0.8; }); K.fade(s.mesh, 0.6, (k) => { s.set(Array.from({ length: 10 }, (_, j) => at(Math.max(0, k - j * 0.022))), (u) => 0.75 * (1 - u)); U(s.mesh).uA.value = (1 - k * k) * 0.9; }); } }
  after(p, t) { this.c.set(p, 0); [this.w, ...this.m].forEach((m) => (m.visible = false)); this.s.forEach((s) => (s.mesh.visible = false)); this.f.visible = t < 1.2; U(this.f).uK.value = 0; U(this.f).uA.value = 0.8 * (1 - ss(0.25, 1.1, t)); }
}
const takeUlt = { ...base, name: "Masquerade", short: "Masquerade", slot: "X", key: "X · ультимейт", loop: 4.6, cam: { pos: [0, 9.2, 12.8], look: [0, 1.1, 2.7] }, now: "Два кольца на полу и частицы",
  neu: "Большой маски больше нет. По границе зоны встаёт стена духовного огня, из неё поднимаются двенадцать масок и идут хороводом. Глаза загораются по одной: зажглась последняя, значит удар. Тогда все маски разом срываются к ней сквозь врагов. На каждом пойманном остаётся маленькая маска, под другом загорается подсолнечный туман.", time: "Замах 1 с, радиус 6 м. weaken 4 с, silence 2 с", cost: "Самая дорогая: 12 масок около полутора секунд", summary: "Хоровод масок по границе зоны",
  init() { this.sk = skirt(); this.q = new Masq(); this.two = K.hold(K.figure(0x7d6a5c, 0xff4d3d)); this.fs = [V(1.7, 0, -0.4), V(-2.8, 0, 0.9)]; this.mk = this.fs.map(() => K.hold(mask(0, SIZE.mark))); this.r = this.fs.map(() => hostRing()); this.al = hostRing(true); this.te = K.hold(K.telegraph(0, 4, 6)); },
  frame(t, dt, ev) { wear(this.sk); K.ally.visible = true; K.ally.position.set(3.4, 0, 4.6); const h = K.hero.position, c = step01(t, U0, U1); put(K.foe, this.fs[0]); put(this.two, this.fs[1]); K.face(K.foe, K.HOME); K.face(this.two, K.HOME); this.te.visible = t > U0 && t < U1; this.te.setFill(c); if (t < U1) this.q.cast(h, c); else this.q.after(h, t - U1); if (ev(U1)) { this.q.blow(h); K.hop(0.22); tint(front(3.4, 4.6, 1.4, 0.5), ...GOLD); }
    this.mk.forEach((m, i) => { const w = U1 + 0.1 + this.fs[i].distanceTo(K.HOME) / 14, k = step01(t, w, w + 0.18), a = k * (1 - step01(t, 4.1, 4.4)); m.visible = this.r[i].visible = a > 0.01; m.position.copy(this.fs[i]).add(V(0, mix(2.7, 2.2, easeOut3(k)) + 0.05 * Math.sin(K.time * 3 + i), 0.1)); m.size(mix(1.0, SIZE.mark, easeOut3(k))); U(m).uA.value = a; U(m).uTilt.value = Math.sin(K.time * 2 + i) * 0.1; this.r[i].position.set(this.fs[i].x, 0.05, this.fs[i].z); U(this.r[i]).uA.value = 0.55 * a; U(this.r[i]).uK.value = 0.4; });
    const g = ss(U1, U1 + 0.2, t) * (1 - ss(4.1, 4.4, t)); this.al.position.set(3.4, 0.05, 4.6); U(this.al).uA.value = 0.6 * g; U(this.al).uK.value = 0.4; } };

// The whole of it, as in a fight.
const T = { shot: 0.55, send: 1.15, sit: 1.6, circle: 2.35, burst: 3.0, walk: [3.35, 4.25], dread: 4.4, flee: 5.2, yank: 6.0, home: 6.4, blink: 7.0 };
const NEAR = V(0.4, 0, 0.9), FAR = V(0, 0, -3.2), FLED = V(1.6, 0, -2.6);
const takeFight = { ...base, name: "Всё вместе", short: "Бой", slot: "связка", key: "Cowrie → Spirit → Mask Circle → Dread → рывок → Shroud", loop: 8.2, cam: { pos: [2.2, 6.3, 9.3], look: [0.5, 0.5, 1.4] },
  neu: "Связка подряд, как в бою. Удобно смотреть с игровой камеры: видно, как маски читаются в настоящем размере.", time: "Все тайминги из набора", cost: "Средняя", summary: "Связка из шести кнопок",
  init() { this.sk = skirt(); this.sh = new Shell(); this.sp = new Spirit(); this.l = new Leash(); this.w = new Ward(); this.r = hostRing(); this.c = [new Charge(4), new Charge(7)]; this.y = K.hold(mist(1.7, 1)); this.g = circleMake(FAR.x, FAR.z, 2.8); }, restart() { this.sp.reset(); this.g = circleMake(FAR.x, FAR.z, 2.8); },
  frame(t, dt, ev) { const y = easeOut(step01(t, T.yank, T.yank + 0.3)); const foe = t < T.walk[0] ? FAR.clone() : t < T.dread ? FAR.clone().lerp(NEAR, step01(t, ...T.walk)) : t < T.flee ? NEAR.clone().lerp(FLED, step01(t, T.dread, T.flee)) : FLED.clone().add(V(-3.4 * y, 0, 0.6 * y)); put(K.foe, foe); const to2 = V(3.6, 0, 2.2); K.hero.visible = !(t > T.blink && t < T.blink + 0.18); if (t >= T.blink + 0.08) K.hero.position.copy(to2); wear(this.sk); if (ev(T.blink)) gone(K.HOME); if (ev(T.blink + 0.14)) come(to2);
    const a = K.hand(K.hero), b = V(FAR.x, 1.15, FAR.z + 0.4), q = (t - T.shot) / (a.distanceTo(b) / 34), on = q >= 0 && q < 1; this.sh.set(on, on ? a.clone().lerp(b, q) : a, dt, t < T.shot ? step01(t, T.shot - 0.25, T.shot) : 0); if (ev(T.shot + a.distanceTo(b) / 34)) { shellHit(b); K.hop(0.12); }
    let p, size = SIZE.spirit, out = true; const tight = t < T.yank + 0.1 ? step01(t, T.yank - 0.5, T.yank - 0.05) : 0; if (t < T.send) { p = hand(); size = SIZE.hand; out = false; } else if (t < T.sit) { const u = step01(t, T.send, T.sit); p = fly(hand(), seat(foe), u); size = mix(SIZE.hand, SIZE.spirit, easeOut3(u * 2)); } else if (t < T.yank + 0.1) p = seat(foe); else { const u = smooth(step01(t, T.yank + 0.1, T.home + 0.1)); p = fly(seat(foe), hand(), u, 0.2); size = mix(SIZE.spirit, SIZE.hand, u); out = u < 1; }
    const y0 = step01(t, T.yank - 0.5, T.yank); this.c[1].set(p, t < T.yank ? y0 : 0, 1.5); this.y.visible = y0 > 0 && t < T.yank; this.y.position.set(foe.x, 0.05, foe.z); U(this.y).uK.value = y0; U(this.y).uA.value = ss(0, 0.2, y0); if (ev(T.yank)) release(p, 1.5);
    const c0 = t < 3.2 ? step01(t, T.circle - 0.3, T.circle) : t < 6 ? step01(t, T.dread - 0.15, T.dread) : step01(t, T.blink - 0.2, T.blink); this.c[0].set(t < 3.2 ? hand() : K.hero.position.clone().setY(1.1), c0, t < 3.2 ? 0.8 : 1.6);
    this.sp.set(p, dt, { size: size * (1 + 0.35 * tight), eyes: 1 + 0.8 * tight, heat: tight, yaw: tight > 0 && t < T.yank ? TAU * smooth(clamp01(y0 * 1.2)) : null, tails: out ? 1 : 0, a: K.hero.visible || out ? 1 : 0 }); this.l.set(out && t > T.send, hand(), p.clone().add(V(0, -0.15, 0)), tight, 0.6); this.r.visible = t > T.sit && t < T.yank + 0.15; this.r.position.set(foe.x, 0.05, foe.z); U(this.r).uK.value = 0.4; U(this.r).uA.value = 0.6; if (ev(T.sit)) { spill(p, 14, 3); front(foe.x, foe.z, 1.2, 0.35); } if (ev(T.yank)) { front(foe.x, foe.z, 1.7, 0.34); spill(foe.clone().setY(1.1), 24, 6, { dx: -1, dz: 0.2, cone: 0.7 }); }
    if (t >= T.circle - 0.3 && t < T.burst) circleGrow(this.g, step01(t, T.circle - 0.3, T.circle), step01(t, T.circle, T.burst)); if (ev(T.burst)) { circleBlow(this.g, true); K.hop(0.18); } if (ev(T.dread)) { dread(K.HOME.x, K.HOME.z, 3.5); K.hop(0.2); } this.w.set(K.hero.position, K.hero.visible ? ss(T.dread + 0.05, T.dread + 0.25, t) * (1 - ss(T.dread + 2.3, T.dread + 2.5, t)) : 0); } };

K.kit("efua", {
  name: "Efua", body: "#4b5573", pal: PAL,
  note: "Язык набора: духи, которых она держит в страхе. Маски объёмные, вырезаны по её портрету и иконкам, сквозь них виден пол. Любая зарядка читается одинаково: кольцо огня стягивается к источнику и смыкается в момент удара. Бирюзовый туман и пламя значат врага или удар, подсолнечный цвет значит друга, усиление или награду. Фигуры здесь заглушки.",
  takes: { fight: takeFight, masks: takeMasks, cowrie: takeCowrie, rush: takeRush, shroud: takeShroud, dread: takeDread, circle: takeCircle, spirit: takeSpirit, ult: takeUlt },
});
})();
