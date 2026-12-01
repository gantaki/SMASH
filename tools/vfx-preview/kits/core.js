// The shared core of the champions' VFX preview (docs/VFX_GUIDE.md §9 "Preview first"): the game's camera, lights and
// floor, stand-in figures, the game's particle cloud, and parts drawn as light in a champion's palette. Every part
// takes its palette from `K.pal` at the moment it is made (set by the page to the champion of the take), or from an
// explicit `pal`. Shaders are shared: one program per kind of part, the palette and the look are uniforms.
//
// A kit file registers its champion:  K.kit("grakk", { name, pal, body, takes: { cleave: { name, key, loop, init,
// frame(t, dt, ev) , now, neu, time, cost, how } } })   (see README.md in this folder).
(() => {
const THREE = window.THREE;
const TAU = Math.PI * 2, rand = (a, b) => a + Math.random() * (b - a);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const col = (h) => new THREE.Color(h);
const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeOut = (k) => 1 - (1 - clamp01(k)) ** 2;
const easeOut3 = (k) => 1 - (1 - clamp01(k)) ** 3;

const K = { THREE, TAU, rand, V, col, rgb, clamp01, easeOut, easeOut3, kits: {}, order: [] };
window.K = K;

// ---------- palette ----------
// hot: near white tinted with the champion; main: the signature colour; deep: where light dies; dark: smoke, char,
// normal-blend partners. `yel` is the step between hot and main (defaults to a mix of the two).
function normPal(p) {
  const q = { ...p };
  if (!q.yel) q.yel = "#" + col(p.hot).lerp(col(p.main), 0.45).getHexString();
  if (!q.core) q.core = "#" + col(p.hot).lerp(col("#ffffff"), 0.35).getHexString();
  return q;
}
K.pal = normPal({ hot: "#fff3c4", main: "#ffc93c", deep: "#d9730d", dark: "#1a1420" });
K.setPal = (p) => { K.pal = normPal(p); K.P0 = rgb(K.pal.main); K.P1 = rgb(K.pal.deep); K.WHITE = rgb(K.pal.hot); K.YEL = rgb(K.pal.yel); };
K.setPal(K.pal);
// A palette passed without yel/core gets them derived (else those uniforms would read as white).
const palU = (p0 = K.pal) => { const p = p0.yel && p0.core ? p0 : normPal(p0); return { uCore: { value: col(p.core) }, uYel: { value: col(p.yel) }, uMid: { value: col(p.main) }, uEdge: { value: col(p.deep) }, uDark: { value: col(p.dark ?? K.pal.dark) } }; };
K.palU = palU; K.normPal = normPal;

// ---------- GLSL ----------
const NOISE = `
float hash(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);
return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=0.5,s=0.0;for(int i=0;i<4;i++){s+=a*noise(p);p*=2.03;a*=0.5;}return s;}
float fbm2(vec3 p){return 0.6*noise(p)+0.4*noise(p*2.07);}
vec3 palCol(float v){vec3 c=mix(uEdge,uMid,smoothstep(0.08,0.4,v));c=mix(c,uYel,smoothstep(0.5,0.85,v));return mix(c,uCore,smoothstep(1.0,1.35,v));}`;
const PALU = `uniform vec3 uCore,uYel,uMid,uEdge,uDark; uniform float uUnder;`;
const LOCAL_VERT = `varying vec3 vL; varying vec2 vUv; void main(){ vL=position; vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const BOX = `vec2 box(vec3 ro,vec3 rd){vec3 a=(uMin-ro)/rd,b=(uMax-ro)/rd;vec3 lo=min(a,b),hi=max(a,b);return vec2(max(max(lo.x,lo.y),lo.z),min(min(hi.x,hi.y),hi.z));}`;
const END = `#include <colorspace_fragment>\n}`;
const MARCH = (steps) => `
void main(){
  vec3 ro=uCam,rd=normalize(vL-uCam); vec2 t=box(ro,rd); float t0=max(t.x,0.0),t1=t.y;
  if(t1<=t0) discard;
  const int N=${steps}; float dt=(t1-t0)/float(N);
  vec3 acc=vec3(0.0);
  for(int i=0;i<N;i++){ float v=field(ro+rd*(t0+(float(i)+0.5)*dt)); if(v>0.0) acc+=shade(v)*smoothstep(0.0,0.3,v)*dt; }
  gl_FragColor=vec4(acc*uGain,1.0);
  ${END}`;
K.GLSL = { NOISE, PALU, LOCAL_VERT, BOX, MARCH, END };

const ADD = THREE.AdditiveBlending, NORM = THREE.NormalBlending;
function mat(vert, frag, uniforms, { additive = true, side = THREE.FrontSide, pal } = {}) {
  return new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: additive ? ADD : NORM, side,
    uniforms: { ...palU(pal), uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, uGain: { value: 1 }, uUnder: { value: 0 }, ...uniforms } });
}
K.mat = mat;
// Every material made through the core is ticked with the page's time (uTime) by `tick`.
const timed = new Set();
const T = (m) => { timed.add(m); return m; };
K.timed = T;

function marched(frag, uniforms, box, pal) {
  const m = T(mat(LOCAL_VERT, frag, { uCam: { value: V() }, uMin: { value: box[0] }, uMax: { value: box[1] }, ...uniforms }, { pal }));
  const g = new THREE.BoxGeometry(box[1].x - box[0].x, box[1].y - box[0].y, box[1].z - box[0].z).translate((box[0].x + box[1].x) / 2, (box[0].y + box[1].y) / 2, (box[0].z + box[1].z) / 2);
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4;
  mesh.onBeforeRender = (r, s, cam) => { m.uniforms.uCam.value.copy(cam.position); mesh.worldToLocal(m.uniforms.uCam.value); };
  return mesh;
}
K.marched = marched;

// ---------- orb: a ray-marched ball of light/fire, unit radius, tail streaming back along -z ----------
// uRough: how ragged it is (1.35 fire, 0.5 a calm glow of moonlight); uAge burns it away and cools it to deep.
const ORB = `uniform float uTime,uAge,uSeed,uTail,uGain,uFlow,uRough,uCoreW; uniform vec3 uCam,uMin,uMax; ${PALU} varying vec3 vL; ${NOISE} ${BOX}
float field(vec3 p){ float pz=p.z<0.0?p.z/uTail:p.z; float r=length(vec3(p.xy,pz));
  float n=fbm(p*2.3+vec3(uSeed,uSeed*0.7,uTime*uFlow)); return (1.0-r)*1.6+(n-0.5)*uRough-uAge*1.5+uCoreW*exp(-r*r*9.0); }
vec3 shade(float v){ vec3 c=palCol(v); return mix(c,uEdge*0.55,smoothstep(0.35,0.95,uAge)); }`;
// steps: 14–30 (cost); core: an extra white-hot heart (0 none, 0.5 a clear one).
K.orb = ({ tail = 1, steps = 20, gain = 1, flow = 2.5, rough = 1.35, core = 0, pal } = {}) =>
  marched(ORB + MARCH(Math.round(steps * 1.4)), { uGain: { value: gain }, uAge: { value: 0 }, uTail: { value: tail }, uFlow: { value: flow }, uRough: { value: rough }, uCoreW: { value: core } },
    [V(-1, -1, -tail), V(1, 1, 1)], pal);

// ---------- ring curtain: a ring of low flames/light at radius uR (m) ----------
const RINGWALL = `uniform float uTime,uR,uW,uH,uLife,uSeed,uGain,uRough,uRise; uniform vec3 uCam,uMin,uMax; ${PALU} varying vec3 vL; ${NOISE} ${BOX}
float field(vec3 p){ float r=length(p.xz); vec2 d=p.xz/max(r,0.001);
  float H=uH*(0.55+0.6*noise(vec3(d*3.0,uTime*1.5+uSeed)))*uLife; if(H<0.03) return -1.0;
  float y=p.y/H; float w=abs(r-uR)/(uW*(1.15-0.75*clamp(y,0.0,1.0)));
  float n=fbm(vec3(d.x*uR*1.4+uSeed,p.y*1.15-uTime*uRise,d.y*uR*1.4));
  return (1.0-y)+(n-0.5)*uRough*(0.8+1.3*clamp(y,0.0,1.2))-w*w*0.85-0.08; }
vec3 shade(float v){ return palCol(v); }`;
K.ringWall = (rmax, h, { rough = 1, rise = 3.6, steps = 36, pal } = {}) =>
  marched(RINGWALL + MARCH(steps), { uR: { value: 0.5 }, uW: { value: 0.45 }, uH: { value: h }, uLife: { value: 0 }, uRough: { value: rough }, uRise: { value: rise } }, [V(-rmax, 0, -rmax), V(rmax, h * 2.2, rmax)], pal);
K.setRing = (m, r, life, w = 0.45, gain = 1.2) => { const u = m.material.uniforms; u.uR.value = r; u.uLife.value = life; u.uW.value = w; u.uGain.value = gain; };

// ---------- cloud: a soft ray-marched puff (dust of light, steam, spores), unit radius ----------
const CLOUD = `uniform float uTime,uSeed,uGain,uA,uFlow,uDens; uniform vec3 uCam,uMin,uMax; ${PALU} varying vec3 vL; ${NOISE} ${BOX}
float field(vec3 p){ float r=length(p*vec3(1.0,1.3,1.0)); float n=fbm(p*1.9+vec3(uSeed,uSeed-uTime*uFlow,uSeed*0.5));
  return ((1.0-r)*1.2+(n-0.5)*1.3)*uA-0.15; }
vec3 shade(float v){ return palCol(v*uDens)*0.55; }`;
K.cloud = ({ steps = 24, gain = 0.8, flow = 0.4, dens = 1, pal } = {}) =>
  marched(CLOUD + MARCH(steps), { uGain: { value: gain }, uA: { value: 1 }, uFlow: { value: flow }, uDens: { value: dens } }, [V(-1, -1, -1), V(1, 1, 1)], pal);

// ---------- ribbon / beam: a camera-facing strip from uHead back along uDir for uLen m ----------
const RIBBON_VERT = `uniform vec3 uHead,uDir; uniform float uLen,uW,uTaper,uWave,uWaveF; varying vec2 vUv;
void main(){ vUv=uv; float u=1.0-uv.y; vec3 c=uHead-uDir*u*uLen; vec3 side=normalize(cross(uDir,normalize(cameraPosition-c)));
  c+=side*sin(u*uLen*uWaveF)*uWave*u;
  float w=uW*pow(max(1.0-u,0.0),uTaper)+0.01; gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.x-0.5)*w,1.0); }`;
// A ribbon of flame/energy, its noise pinned to the distance travelled (uDist).
const RIBBON_FRAG = `uniform float uTime,uSeed,uGain,uFade,uDist,uLen,uRough,uHeadSoft; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float a=abs(vUv.x-0.5)*2.0;
  float n=fbm(vec3((uDist-u*uLen)*1.6,vUv.x*2.5,uTime*2.2+uSeed));
  float v=(1.0-u)*(1.0-a*a)*1.4+(n-0.5)*uRough;
  float head=uHeadSoft>0.0?smoothstep(0.0,uHeadSoft,u*uLen):1.0;
  gl_FragColor=vec4(palCol(v)*smoothstep(0.05,0.35,v)*uGain*uFade*head,1.0);
  ${END}`;
// A clean tracer: a hot line with a soft glow, fading toward the tail. No noise at all.
const BEAM_FRAG = `uniform float uGain,uFade,uHot; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float a=abs(vUv.x-0.5)*2.0;
  float core=exp(-a*a*18.0), halo=exp(-a*a*3.0)*0.45; float along=pow(1.0-u,1.4);
  float v=(core*uHot+halo)*along;
  gl_FragColor=vec4(palCol(v*1.35)*v*uGain*uFade,1.0);
  ${END}`;
function strip(frag, width, taper, gain, pal, segs = 28) {
  const m = T(mat(RIBBON_VERT, frag, { uHead: { value: V() }, uDir: { value: V(0, 0, -1) }, uLen: { value: 0.01 }, uW: { value: width }, uTaper: { value: taper }, uFade: { value: 1 }, uDist: { value: 0 },
    uRough: { value: 0.9 }, uHeadSoft: { value: 0 }, uHot: { value: 1 }, uWave: { value: 0 }, uWaveF: { value: 3 } }, { side: THREE.DoubleSide, pal }));
  m.uniforms.uGain.value = gain;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 2, segs), m); mesh.frustumCulled = false; mesh.renderOrder = 3;
  return mesh;
}
K.ribbon = (width, taper = 0.6, gain = 1, { rough = 0.9, headSoft = 0, pal } = {}) => { const r = strip(RIBBON_FRAG, width, taper, gain, pal); r.material.uniforms.uRough.value = rough; r.material.uniforms.uHeadSoft.value = headSoft; return r; };
K.beam = (width, taper = 0.3, gain = 1, { pal, hot = 1 } = {}) => { const r = strip(BEAM_FRAG, width, taper, gain, pal, 6); r.material.uniforms.uHot.value = hot; return r; };
// Aim a ribbon/beam: head point, unit direction of flight, length, distance travelled.
K.aim = (r, head, dir, len, dist = 0) => { const u = r.material.uniforms; u.uHead.value.copy(head); u.uDir.value.copy(dir).normalize(); u.uLen.value = Math.max(0.01, len); u.uDist.value = dist; };
// A tracer from a to b that fades out over dur: a shot that has already landed.
K.tracer = (a, b, width, dur, { gain = 1.4, pal } = {}) => {
  const r = K.beam(width, 0.15, gain, { pal }); const d = b.clone().sub(a), L = d.length();
  K.aim(r, b, d, L); K.fade(r, dur, (k) => { r.material.uniforms.uFade.value = (1 - k) ** 1.5; r.material.uniforms.uW.value = width * (1 - 0.6 * k); });
  return r;
};

// ---------- floor shaders: all on a flat square in local xz, 1 unit = 1 m unless noted ----------
const flatGeo = (r) => new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2);
K.flatGeo = flatGeo;
function floorMesh(frag, r, uniforms, { additive = true, pal, order = 2 } = {}) {
  const m = new THREE.Mesh(flatGeo(r), T(mat(LOCAL_VERT, frag, uniforms, { additive, pal })));
  m.renderOrder = order; m.position.y = 0.04; return m;
}
K.floorMesh = floorMesh;
// A dark partner under an additive floor mesh (normal blend, the palette's dark tone at `op` of its brightness): it
// keeps light from burning to white on the arena's pale floor (VFX_GUIDE §4 "What went wrong before").
K.under = (m, op = 0.45) => {
  const u = m.material.clone(); u.uniforms = m.material.uniforms; u.blending = NORM;
  const d = new THREE.Mesh(m.geometry, u); d.renderOrder = m.renderOrder - 1; d.position.y = -0.01; d.onBeforeRender = () => { u.uniforms.uUnder.value = op; };
  d.onAfterRender = () => { u.uniforms.uUnder.value = 0; }; m.add(d); return m;
};

// A ring of light growing on the floor (unit disc; uK radius, uWid width, both as a fraction).
const RING_FRAG = `uniform float uK,uWid,uA,uSeed,uTime; ${PALU} varying vec3 vL; ${NOISE}
void main(){ float l=length(vL.xz); float d=(l-uK)/uWid; float n=noise(vec3(vL.xz/max(l,0.001)*2.5,uSeed));
  float g=exp(-d*d)*(0.8+0.35*n)*uA; vec3 c=mix(uEdge,uMid,smoothstep(0.15,0.6,g)); c=mix(c,uYel,smoothstep(0.8,1.2,g));
  gl_FragColor=vec4(c*g,1.0);
  ${END}`;
K.wave = (x, z, r0, r1, dur, wid = 0.35, a = 1.1, { pal, y = 0.05 } = {}) => {
  const m = floorMesh(RING_FRAG, 1, { uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 } }, { pal });
  m.position.set(x, y, z);
  K.fade(m, dur, (k) => { const r = r0 + (r1 - r0) * easeOut(k); m.scale.setScalar(r + wid * 2); const u = m.material.uniforms; u.uK.value = r / (r + wid * 2); u.uWid.value = wid / (r + wid * 2); u.uA.value = a * (1 - k); });
  return m;
};

// Cracks and a hot heart in the floor, cooling to deep; uCrackS sets the look (1 radial cracks, 0 a soft heat only).
const GROUND_FRAG = `uniform float uTime,uR,uWarm,uCrack,uCool,uSeed,uGain; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float l=length(p); float r=l/uR; vec2 d=p/max(l,0.001);
  float cr=fbm(vec3(d*2.3+uSeed,l*0.5)); float crack=(1.0-smoothstep(0.0,0.03+0.02*r,abs(cr-0.5)))*smoothstep(1.02,0.15,r)*uCrack*(1.0-0.85*uCool);
  float heart=exp(-r*r*2.6)*uWarm*0.45*(1.0-0.7*uCool);
  float v=max(crack*1.1,heart);
  vec3 c=mix(uEdge,uMid,smoothstep(0.1,0.4,v)); c=mix(c,uYel,smoothstep(0.4,0.7,v)); c=mix(c,uCore,smoothstep(0.7,0.95,v));
  gl_FragColor=vec4(c*smoothstep(0.02,0.15,v)*uGain+uEdge*heart*0.25,1.0);
  ${END}`;
// Char / stain under a blast in the dark tone, normal blend.
const CHAR_FRAG = `uniform float uA,uSeed,uOp; ${PALU} varying vec3 vL; ${NOISE}
void main(){ float l=length(vL.xz); float n=fbm(vec3(vL.xz*1.3,uSeed)); float a=smoothstep(1.0,0.55,l+(n-0.5)*0.5)*uA;
  gl_FragColor=vec4(uDark,a*uOp);
  ${END}`;
K.cracks = (r, { gain = 1, pal } = {}) => floorMesh(GROUND_FRAG, r, { uR: { value: r }, uWarm: { value: 0 }, uCrack: { value: 0 }, uCool: { value: 0 }, uGain: { value: gain } }, { pal });
K.scorch = (x, z, r, dur, { hot = 0.12, crack = 1, warm = 1, char = 0.6, pal } = {}) => {
  const g = K.cracks(r, { gain: 1.2, pal }); g.position.set(x, 0.03, z);
  g.material.uniforms.uCrack.value = crack; g.material.uniforms.uWarm.value = warm;
  K.fade(g, dur, (k) => { const u = g.material.uniforms; u.uCool.value = clamp01((k - hot) / (1 - hot)); u.uWarm.value = warm * (1 - k * 0.6); });
  if (char > 0) { const c = floorMesh(CHAR_FRAG, 1, { uA: { value: 1 }, uOp: { value: char } }, { additive: false, pal, order: 1 }); c.position.set(x, 0.02, z); c.scale.setScalar(r * 1.1);
    K.fade(c, dur * 1.3, (k) => { c.material.uniforms.uA.value = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4; }); }
  return g;
};
K.stain = (x, z, r, dur, op = 0.5, pal) => { const c = floorMesh(CHAR_FRAG, 1, { uA: { value: 1 }, uOp: { value: op } }, { additive: false, pal, order: 1 }); c.position.set(x, 0.02, z); c.scale.setScalar(r);
  return K.fade(c, dur, (k) => { c.material.uniforms.uA.value = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5; }); };

// A crescent swept on the floor around the mesh's origin, the blow along local +z.
// uR outer radius (m, mesh is 2R square), uIn inner radius as a fraction of R, uArc half-angle (rad), uSweep 0..1 the
// leading edge from -arc to +arc, uTrail how far behind the edge the body lasts (rad), uA alpha.
const SLASH_FRAG = `uniform float uR,uIn,uArc,uSweep,uTrail,uA,uSeed,uTime; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p)/uR; float a=atan(p.x,p.y);
  float edge=mix(-uArc,uArc,uSweep); float behind=edge-a;
  float body=(behind<0.0? exp(-behind*behind*400.0) : exp(-behind/uTrail)) * smoothstep(-uArc-0.25,-uArc+0.05,a)*(1.0-smoothstep(uArc,uArc+0.25,a));
  float mid=(1.0+uIn)*0.5, hw=(1.0-uIn)*0.5;
  float th=hw*(0.45+0.55*exp(-behind*behind*6.0));
  float band=1.0-smoothstep(0.0,1.0,abs(r-mid)/max(th,0.01));
  float streak=0.75+0.5*noise(vec3(r*14.0,a*1.5,uSeed));
  float lead=exp(-behind*behind*120.0)*smoothstep(0.0,0.6,band);
  float v=(band*body*streak*1.1+lead*0.6)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.25)*smoothstep(0.02,0.25,v),1.0);
  ${END}`;
K.slash = (x, z, angle, { r = 3, inner = 0.45, arc = 0.6, dur = 0.25, trail = 0.5, a = 1.3, y = 0.06, flip = false, under = 0.45, pal } = {}) => {
  const m = floorMesh(SLASH_FRAG, r, { uR: { value: r }, uIn: { value: inner }, uArc: { value: arc }, uSweep: { value: 0 }, uTrail: { value: trail }, uA: { value: 0 } }, { pal });
  if (under) K.under(m, under);
  m.position.set(x, y, z); m.rotation.y = angle; if (flip) m.scale.x = -1;
  K.fade(m, dur, (k) => { const u = m.material.uniforms; u.uSweep.value = easeOut3(k * 1.6); u.uA.value = a * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4); });
  return m;
};

// A gust in a cone along local +z: streaks rushing out with the front at uK*uR.
const GUST_FRAG = `uniform float uR,uArc,uK,uA,uSeed,uTime,uLen; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float l=length(p); float r=l/uR; float a=atan(p.x,p.y);
  float inCone=1.0-smoothstep(uArc*0.75,uArc,abs(a));
  float front=uK; float d=front-r; float tail=d<0.0? exp(-d*d*300.0) : exp(-d/uLen);
  float st=noise(vec3(a*9.0/uArc,(l-front*uR)*0.9,uSeed)); st=smoothstep(0.42,0.85,st);
  float v=inCone*tail*(0.25+st*1.1)*smoothstep(0.03,0.15,r)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.2)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
K.gust = (x, z, angle, { r = 4, arc = 0.6, dur = 0.3, len = 0.35, a = 1.2, y = 0.07, under = 0.4, pal } = {}) => {
  const m = floorMesh(GUST_FRAG, r * 1.05, { uR: { value: r }, uArc: { value: arc }, uK: { value: 0 }, uA: { value: 0 }, uLen: { value: len } }, { pal });
  if (under) K.under(m, under);
  m.position.set(x, y, z); m.rotation.y = angle;
  K.fade(m, dur, (k) => { const u = m.material.uniforms; u.uK.value = easeOut(k) * 1.02; u.uA.value = a * (1 - k * k); });
  return m;
};

// A line on the ground from local (0,0,0) along +z for uL m, uW wide: revealed to uK, cooling with uCool.
// uStyle 0: a crack of light (fault line); 1: a soft trail (puddle of light, chili trail).
const LINE_FRAG = `uniform float uL,uW,uK,uCool,uA,uSeed,uTime,uStyle; ${PALU} varying vec3 vL; ${NOISE}
void main(){ float s=vL.z/uL; float x=vL.x/uW;
  float wig=(noise(vec3(vL.z*1.3,uSeed,0.0))-0.5)*0.9; float xc=x-wig*(1.0-uStyle);
  float reveal=smoothstep(uK+0.02,uK-0.04,s)*smoothstep(-0.02,0.03,s)*smoothstep(1.02,0.96,s);
  float crack=exp(-xc*xc*40.0)*(0.7+0.6*noise(vec3(vL.z*4.0,uSeed,1.0)));
  float side=0.0; for(int i=0;i<3;i++){ float fi=float(i); float n=noise(vec3(vL.z*2.0+fi*7.0,uSeed+fi,2.0)); side+=exp(-pow((abs(xc)-0.25-0.5*n)*6.0,2.0))*step(0.6,noise(vec3(vL.z*1.1+fi*3.0,uSeed,3.0)))*0.5; }
  float soft=exp(-x*x*2.2)*(0.55+0.45*fbm(vec3(vL.xz*1.2,uSeed+uTime*0.3)));
  float v=mix(crack+side*0.6,soft,uStyle)*reveal*uA*(1.0-0.8*uCool);
  float front=exp(-pow((s-uK)*uL*1.5,2.0))*reveal*(1.0-uStyle)*(1.0-uCool);
  v+=front*exp(-x*x*3.0)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.2)*smoothstep(0.02,0.18,v),1.0);
  ${END}`;
K.line = (L, W, { style = 0, pal } = {}) => {
  const g = new THREE.PlaneGeometry(W * 2, L).rotateX(-Math.PI / 2).translate(0, 0, L / 2);
  const m = new THREE.Mesh(g, T(mat(LOCAL_VERT, LINE_FRAG, { uL: { value: L }, uW: { value: W }, uK: { value: 0 }, uCool: { value: 0 }, uA: { value: 1 }, uStyle: { value: style } }, { pal })));
  m.renderOrder = 2; m.position.y = 0.04; return m;
};

// A disc turning on the floor: soft spiral arms drawn inward (uSpin > 0 pulls in), an eye at the middle.
const VORTEX_FRAG = `uniform float uA,uSeed,uTime,uSpin,uArms,uTwist,uEye; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a=atan(p.y,p.x);
  float s=a*uArms+log(max(r,0.02))*uTwist+uTime*uSpin;
  float arm=0.5+0.5*sin(s); arm=pow(arm,2.0);
  float n=fbm(vec3(cos(s/uArms)*2.0,r*3.0,uSeed));
  float rim=smoothstep(1.0,0.75,r)*smoothstep(uEye*0.6,uEye+0.12,r);
  float v=(arm*0.8+n*0.4)*rim*uA;
  float eye=exp(-pow((r-uEye)*14.0,2.0))*uA*0.6;
  v+=eye;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.1)*smoothstep(0.03,0.3,v),1.0);
  ${END}`;
K.vortex = (r, { arms = 3, twist = 2.4, spin = 2, eye = 0.12, pal } = {}) => {
  const m = floorMesh(VORTEX_FRAG, 1, { uA: { value: 1 }, uSpin: { value: spin }, uArms: { value: arms }, uTwist: { value: twist }, uEye: { value: eye } }, { pal });
  m.scale.setScalar(r); return m;
};

// A ring of marks (runes, seams) on the floor: uN blocks around radius 0.85 of the unit disc, lit to uOn.
const RUNES_FRAG = `uniform float uA,uSeed,uTime,uN,uOn,uRot; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a01=fract((atan(p.y,p.x)+uRot)/6.2831853); float f=fract(a01*uN);
  float cell=floor(a01*uN);
  float glyph=step(0.5,noise(vec3(f*5.0,(r-0.8)*30.0,cell*3.1+uSeed)));
  float band=smoothstep(0.035,0.0,abs(r-0.86)-0.035);
  float block=smoothstep(0.0,0.08,f)*smoothstep(1.0,0.82,f);
  float rim=exp(-pow((r-0.93)*60.0,2.0))+exp(-pow((r-0.79)*60.0,2.0));
  float lit=smoothstep(cell,cell+1.0,uOn*uN); // cells 0..N-1 light in turn as uOn goes 0 to 1
  float v=(band*block*(0.35+0.9*glyph)+rim*0.5)*uA*lit;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.2)*smoothstep(0.03,0.2,v),1.0);
  ${END}`;
K.runes = (r, { n = 18, pal } = {}) => { const m = floorMesh(RUNES_FRAG, 1, { uA: { value: 1 }, uN: { value: n }, uOn: { value: 1 }, uRot: { value: 0 } }, { pal }); m.scale.setScalar(r); return m; };

// A pool of liquid (broth, brine, light): slow swirling bands, highlights on ridges, a rim; normal blend.
const POOL_FRAG = `uniform float uA,uSeed,uTime,uFlow,uBub; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p);
  float edge=fbm(vec3(p*1.6,uSeed))*0.18; float body=smoothstep(1.0,0.86,r+edge);
  vec2 q=p*2.2; float ang=uTime*uFlow; q=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*q;
  float n=fbm(vec3(q,uSeed+uTime*0.25)); float ridge=1.0-abs(n*2.0-1.0); ridge=pow(ridge,6.0);
  vec3 c=mix(uDark,uEdge,0.55+0.45*smoothstep(0.3,0.8,n)); c=mix(c,uMid,smoothstep(0.55,0.9,n)*0.6);
  c+=uYel*ridge*0.55; float rim=smoothstep(0.12,0.0,abs(r+edge-0.9))*0.5; c+=uMid*rim;
  gl_FragColor=vec4(c,body*uA*0.92);
  ${END}`;
K.pool = (r, { flow = 0.15, pal } = {}) => { const m = floorMesh(POOL_FRAG, 1, { uA: { value: 1 }, uFlow: { value: flow }, uBub: { value: 0 } }, { additive: false, pal }); m.scale.setScalar(r); return m; };

// A net or web opening on the floor/in the air: radial spokes and rings of wire, glowing; unit disc in local xz.
const NET_FRAG = `uniform float uA,uSeed,uTime,uSpokes,uRings,uOpen; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p)/max(uOpen,0.01); float a=atan(p.y,p.x);
  float sp=abs(fract(a/6.2831853*uSpokes+0.5)-0.5)*2.0; float spoke=exp(-sp*sp*r*r*900.0/uSpokes);
  float rr=r*uRings; float sag=0.06*sin(a*uSpokes); float ring=exp(-pow((fract(rr+sag)-0.5)*2.0,2.0)*60.0)*step(0.5,rr);
  float v=max(spoke,ring)*smoothstep(1.0,0.9,r)*uA;
  float knot=exp(-sp*sp*400.0)*exp(-pow((fract(rr+sag)-0.5)*2.0,2.0)*30.0)*step(0.5,rr)*uA;
  v+=knot*0.6;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*smoothstep(0.03,0.3,v),1.0);
  ${END}`;
K.net = (r, { spokes = 8, rings = 4, pal } = {}) => { const m = floorMesh(NET_FRAG, 1, { uA: { value: 1 }, uSpokes: { value: spokes }, uRings: { value: rings }, uOpen: { value: 1 } }, { pal }); m.scale.setScalar(r); return m; };

// ---------- shells and columns ----------
const FRES_VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vW=position; vUv=uv; gl_Position=projectionMatrix*mv; }`;
// A shell: bright on its rim, licks rising from its lower half (uLick), a pattern of cells (uCells > 0: hex-ish plates).
const SHELL_FRAG = `uniform float uTime,uA,uSeed,uLick,uCells,uRise; ${PALU} varying vec3 vN; varying vec3 vV; varying vec3 vW; ${NOISE}
void main(){ float rim=1.0-abs(dot(normalize(vN),normalize(vV)));
  float n=fbm(vec3(vW.x*2.2,vW.y*2.0-uTime*uRise,vW.z*2.2+uSeed));
  float lick=smoothstep(0.35,0.95,n+(0.2-vW.y)*0.9)*uLick;
  vec3 q=vW*3.2; vec3 f=fract(q)-0.5; float cell=1.0-smoothstep(0.36,0.5,max(max(abs(f.x),abs(f.y)),abs(f.z)));
  float plates=(1.0-cell)*uCells*rim;
  float g=(pow(rim,2.6)*0.9+lick*0.55*rim+plates*0.5+0.05)*uA;
  vec3 c=mix(uEdge,uMid,smoothstep(0.1,0.5,g)); c=mix(c,uYel,smoothstep(0.55,0.95,g));
  gl_FragColor=vec4(c*g,1.0);
  ${END}`;
K.shell = (radius, { lick = 1, cells = 0, rise = 2.4, pal } = {}) => {
  const m = T(mat(FRES_VERT, SHELL_FRAG, { uA: { value: 0 }, uLick: { value: lick }, uCells: { value: cells }, uRise: { value: rise } }, { pal }));
  const s = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 24), m); s.renderOrder = 5; return s;
};
// An open column of light from the floor up: brighter at its rim and foot, wisps rising.
const PILLAR_FRAG = `uniform float uTime,uA,uSeed,uRise; ${PALU} varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv; ${NOISE}
void main(){ float rim=1.0-abs(dot(normalize(vN),normalize(vV)));
  float a=atan(vW.z,vW.x); float h=vUv.y;
  float n=fbm(vec3(cos(a)*1.5+uSeed,sin(a)*1.5,h*3.0-uTime*uRise));
  float v=(pow(rim,1.6)*0.7+0.25)*(0.55+0.8*n)*pow(1.0-h,1.6)*uA;
  v+=exp(-h*h*60.0)*0.5*uA;
  gl_FragColor=vec4(palCol(v*1.2)*v,1.0);
  ${END}`;
K.pillar = (r, h, { rise = 1.2, pal } = {}) => {
  const m = T(mat(FRES_VERT, PILLAR_FRAG, { uA: { value: 1 }, uRise: { value: rise } }, { pal, side: THREE.DoubleSide }));
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40, 1, true).translate(0, h / 2, 0), m); c.renderOrder = 5; return c;
};

// ---------- sprites, smoke, flares ----------
const canvasTex = (s, draw) => { const cv = document.createElement("canvas"); cv.width = cv.height = s; draw(cv.getContext("2d"), s); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
K.canvasTex = canvasTex;
const glowTex = canvasTex(64, (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,.45)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, s, s); });
const smokeTex = canvasTex(128, (g, s) => {
  for (let i = 0; i < 14; i++) { const x = s / 2 + rand(-18, 18), y = s / 2 + rand(-18, 18), r = rand(18, 34); const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, s, s); } });
K.glowTex = glowTex; K.smokeTex = smokeTex;
K.sprite = (c, add = true, map = glowTex) => new THREE.Sprite(new THREE.SpriteMaterial({ map, color: c, blending: add ? ADD : NORM, depthWrite: false, transparent: true }));
K.flare = (x, y, z, size, dur, c) => { const s = K.sprite(c ?? K.pal.hot); s.position.set(x, y, z); s.renderOrder = 9; K.fade(s, dur, (k) => { s.scale.setScalar(size * (0.5 + 0.8 * k)); s.material.opacity = 1 - k; }); return s; };
// Soft smoke/dust, normal blend. v: velocity (Vector3), slowed by drag.
K.smoke = (x, y, z, v, life, s0, s1, op = 0.45, tint, delay = 0) => {
  const m = new THREE.SpriteMaterial({ map: smokeTex, color: tint ?? K.pal.dark, transparent: true, depthWrite: false, opacity: 0, rotation: rand(0, TAU) });
  const s = new THREE.Sprite(m); s.position.set(x, y, z); s.renderOrder = 6;
  K.fade(s, life + delay, (k, dt = 0) => { const q = Math.max(0, (k * (life + delay) - delay) / life); s.visible = k * (life + delay) >= delay; s.position.addScaledVector(v, dt); v.multiplyScalar(Math.exp(-0.9 * dt));
    s.scale.setScalar(s0 + (s1 - s0) * Math.sqrt(q)); m.opacity = op * Math.sin(Math.PI * Math.min(1, q * 1.3)) * (1 - q * 0.4); });
  return s;
};
// A ring of dust pushed out along the floor (normal blend).
K.dustRing = (x, z, r, n = 10, { tint = "#c4b49a", op = 0.4, speed = 3, life = 0.9, size = [0.8, 2] } = {}) => {
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rand(-0.2, 0.2); K.smoke(x + Math.cos(a) * r, 0.35, z + Math.sin(a) * r, V(Math.cos(a) * speed, 0.5, Math.sin(a) * speed), life * rand(0.85, 1.15), size[0], size[1], op, tint, rand(0, 0.06)); }
};

// ---------- meshes ----------
K.rockGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = V();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const d = Math.sin(v.x * 3.1 + 0.7) * Math.sin(v.y * 2.7 + 1.3) * Math.sin(v.z * 3.7 + 0.3) + 0.5 * Math.sin(v.x * 7.3 - v.z * 5.1); v.multiplyScalar(1 + 0.16 * d); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); g.shared = true; return g; })();
// A block of stone (walls): a box with chipped, uneven faces.
K.blockGeo = (w, h, d, seed = 1) => { const g = new THREE.BoxGeometry(w, h, d, 6, 4, 2), p = g.attributes.position, v = V();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = Math.sin(v.x * 5.1 + seed) * Math.sin(v.y * 4.3 + seed * 2) * Math.sin(v.z * 6.7 + seed * 3); v.x += n * 0.06; v.z += n * 0.08; v.y += Math.max(0, v.y) * n * 0.08; p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g; };
K.stdMat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
// A rock lit as an object, with seams of the palette's light (emissiveMap).
// Seams of light in stone: a few long cracks that fork, a soft glow under a thin bright line (not squiggles).
const seamTex = canvasTex(256, (g, s) => {
  g.fillStyle = "#000"; g.fillRect(0, 0, s, s); g.lineCap = "round"; g.lineJoin = "round";
  const crack = (x, y, a, len, w, depth) => {
    const pts = [[x, y]];
    for (let k = 0; k < len; k++) { a += rand(-0.35, 0.35); x += Math.cos(a) * 9; y += Math.sin(a) * 9; pts.push([x, y]);
      if (depth < 2 && Math.random() < 0.12) crack(x, y, a + rand(0.6, 1.1) * (Math.random() < 0.5 ? -1 : 1), len * 0.45, w * 0.6, depth + 1); }
    for (const [lw, col] of [[w * 4, "rgba(255,255,255,.18)"], [w * 2, "rgba(255,255,255,.35)"], [w, "rgba(255,255,255,1)"]]) {
      g.lineWidth = lw; g.strokeStyle = col; g.beginPath(); g.moveTo(...pts[0]); for (const q of pts) g.lineTo(...q); g.stroke(); }
  };
  for (let i = 0; i < 7; i++) crack(rand(0, s), rand(0, s), rand(0, TAU), 14 + rand(0, 10), rand(1.2, 2), 0);
});
K.seamTex = seamTex;
K.rockMat = (base, glow, intensity = 1.4) => new THREE.MeshStandardMaterial({ color: base, roughness: 0.95, emissive: glow ?? K.pal.main, emissiveMap: seamTex, emissiveIntensity: intensity });
K.debris = (x, z, n, { mat, size = [0.12, 0.3], speed = [4, 8], up = [5, 9], trail = true, life = [0.8, 1.2] } = {}) => {
  const m0 = mat ?? K.rockMat("#4a4038", K.pal.main, 0.9);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.25, 0.25), sp = rand(...speed), s = rand(...size);
    const m = new THREE.Mesh(K.rockGeo, m0); m.position.set(x + Math.cos(a) * 0.4, 0.4, z + Math.sin(a) * 0.4);
    const v = V(Math.cos(a) * sp, rand(...up), Math.sin(a) * sp), spin = V(rand(-9, 9), rand(-9, 9), rand(-9, 9));
    K.fade(m, rand(...life), (k, dt = 0) => { v.y -= 22 * dt; m.position.addScaledVector(v, dt);
      if (m.position.y < s && v.y < 0) { m.position.y = s; v.set(v.x * 0.5, -v.y * 0.3, v.z * 0.5); }
      m.rotation.x += spin.x * dt; m.rotation.y += spin.y * dt; m.scale.setScalar(s * Math.min(1, (1 - k) * 4));
      if (trail && k < 0.5 && dt > 0 && Math.random() < 0.5) K.P.emit(m.position.x, m.position.y, m.position.z, { spd: 0.2, col: K.P0, col2: K.P1, life: 0.25, size: 0.22 }); });
  }
};

// ---------- the game's particle cloud (Particles.ts) ----------
class Particles {
  constructor() {
    this.MAX = 3000; this.list = []; this.next = 0;
    const g = (this.geo = new THREE.BufferGeometry());
    for (const [n, k] of [["position", 3], ["pcolor", 3], ["size", 1], ["alpha", 1]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(this.MAX * k), k));
    this.mat = new THREE.ShaderMaterial({ uniforms: { scale: { value: 800 } }, transparent: true, depthWrite: false, blending: ADD,
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 pcolor; uniform float scale; varying float vA; varying vec3 vC;
        void main(){ vA=alpha; vC=pcolor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*scale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ float r=length(gl_PointCoord-0.5)*2.0; float a=clamp(1.0-r,0.0,1.0); a*=a;
        if(a*vA<0.003) discard; gl_FragColor=vec4(vC,a*vA);
        #include <colorspace_fragment>
      }` });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 10;
    for (let i = 0; i < this.MAX; i++) this.list.push({ life: 0, max: 1 });
  }
  // o: n, spd, dx/dz (+cone) direction, vy, up, jit, size, size1, grav, drag, col, col2, life, swirl (around x/z of emit)
  emit(x, y, z, o) {
    for (let i = 0; i < (o.n ?? 1); i++) {
      const p = this.list[this.next]; this.next = (this.next + 1) % this.MAX;
      const a = Math.random() * TAU, s = (o.spd ?? 0) * (0.35 + Math.random() * 0.65), j = o.jit ?? 0;
      let vx = Math.cos(a) * s, vz = Math.sin(a) * s;
      if (o.dx !== undefined) { const k = o.cone ?? 0.3; vx = vx * k + o.dx * s; vz = vz * k + o.dz * s; }
      Object.assign(p, { x: x + (Math.random() - 0.5) * j, y: y + (Math.random() - 0.5) * j * 0.5, z: z + (Math.random() - 0.5) * j, vx, vz,
        vy: (o.vy ?? 0) + (o.up ?? 0) * s * Math.random(), s0: (o.size ?? 0.4) * (0.7 + Math.random() * 0.6), s1: o.size1 ?? 0, g: o.grav ?? 0, dr: o.drag ?? 0, c: o.col ?? K.P0, c2: o.col2 ?? o.col ?? K.P1,
        pull: o.pull ?? 0, px: o.px ?? x, pz: o.pz ?? z, floor: o.floor ?? 0.03 });
      p.max = p.life = (o.life ?? 0.5) * (0.6 + Math.random() * 0.7);
    }
    return this.list[(this.next + this.MAX - 1) % this.MAX];
  }
  update(dt) {
    const A = this.geo.attributes, pos = A.position.array, c = A.pcolor.array, sz = A.size.array, al = A.alpha.array;
    for (let i = 0; i < this.MAX; i++) {
      const p = this.list[i];
      if (p.life <= 0) { sz[i] = 0; al[i] = 0; continue; }
      p.life -= dt; const k = Math.max(0, p.life / p.max), t = 1 - k, dr = Math.max(0, 1 - p.dr * dt);
      if (p.pull) { p.vx += (p.px - p.x) * p.pull * dt; p.vz += (p.pz - p.z) * p.pull * dt; }
      p.vx *= dr; p.vy *= dr; p.vz *= dr; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; }
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      for (let q = 0; q < 3; q++) c[i * 3 + q] = p.c[q] + (p.c2[q] - p.c[q]) * t;
      sz[i] = p.s1 + (p.s0 - p.s1) * k; al[i] = Math.min(1, k * 1.8);
    }
    for (const n in A) A[n].needsUpdate = true;
  }
  clear() { for (const p of this.list) p.life = 0; }
}

// ---------- the scene ----------
const scene = new THREE.Scene(); K.scene = scene;
scene.background = new THREE.Color(0x14100d); scene.fog = new THREE.Fog(0x14100d, 40, 78);
scene.add(new THREE.HemisphereLight(0xfff0dc, 0x3a2416, 1.25));
const sun = new THREE.DirectionalLight(0xffdcb0, 2.5); sun.position.set(-8, 16, 10); scene.add(sun);
const floorTex = canvasTex(512, (g) => {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = rand(-10, 10); g.fillStyle = `rgb(${194 + v},${180 + v},${150 + v})`; g.fillRect(i * 128, j * 128, 128, 128);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(120,100,75,${rand(0.04, 0.1)})`; g.beginPath(); g.arc(i * 128 + rand(0, 128), j * 128 + rand(0, 128), rand(2, 9), 0, TAU); g.fill(); } }
  g.strokeStyle = "rgba(110,92,70,.75)"; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.stroke(); g.beginPath(); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke(); } });
floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(10, 10);
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: floorTex })));
const lamp = new THREE.PointLight(0xffffff, 0, 18, 1.5); scene.add(lamp);
const P = new Particles(); scene.add(P.points); K.P = P;

const ringGeo = new THREE.RingGeometry(0.62, 0.74, 48).rotateX(-Math.PI / 2);
function figure(body, team) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: body, roughness: 0.8 });
  const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.85, 6, 16), m); b.position.y = 0.83;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 14), m); head.position.y = 1.72;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), m); nose.position.set(0, 1.72, 0.26); // which way it faces
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: team, transparent: true, opacity: 0.9 })); ring.position.y = 0.03;
  g.add(b, head, nose, ring); g.bodyMat = m; return g;
}
K.figure = figure;
K.hero = figure(0x9a8a7a, 0x39d0ff); K.foe = figure(0x7d6a5c, 0xff4d3d); K.ally = figure(0x8a9a9a, 0x39d0ff);
scene.add(K.hero, K.foe, K.ally);
K.HOME = V(0, 0, 4); K.FOE = V(0, 0, -6);
// The hand of a figure facing `face` (radians, 0 = +z): a little to its right and in front, at shot height.
K.hand = (fig = K.hero, h = 1.3) => { const f = fig.rotation.y; return V(fig.position.x + Math.cos(f) * 0.35 + Math.sin(f) * 0.5, h, fig.position.z - Math.sin(f) * 0.35 + Math.cos(f) * 0.5); };
// Turn a figure to face a point.
K.face = (fig, p) => { fig.rotation.y = Math.atan2(p.x - fig.position.x, p.z - fig.position.z); };
K.dirTo = (a, b) => b.clone().sub(a).setY(0).normalize();
K.angleOf = (d) => Math.atan2(d.x, d.z);

// Things that play out and go, and things a take keeps for its whole loop.
let fades = [], held = [];
K.fade = (obj, dur, step, done) => { step(0, 0); scene.add(obj); fades.push({ obj, t: 0, dur, step, done }); return obj; };
// A step with no object of its own (timers, emitters).
K.after = (dur, step, done) => { fades.push({ obj: null, t: 0, dur, step, done }); };
function disposeObj(o) { if (!o) return; o.traverse((c) => { if (c.geometry && !c.geometry.shared && c.geometry !== ringGeo && !c.isSprite && !c.isPoints) c.geometry.dispose(); if (c.material && !c.isPoints) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => { if (!m.shared) { timed.delete(m); m.dispose(); } }); }); }
K.hold = (o) => { scene.add(o); held.push(o); return o; };

let lampGoal = 0, flashT = 1, flashDur = 1, flashPeak = 0, lampCol = col("#ffffff");
K.glow = (x, y, z, i, c) => { if (i > lampGoal) { lampGoal = i; lamp.position.set(x, y, z); if (c) lamp.color.set(c); else lamp.color.set(K.pal.main); } };
K.flash = (x, y, z, peak, dur, c) => { flashT = 0; flashDur = dur; flashPeak = peak; lamp.position.set(x, y, z); lamp.color.set(c ?? K.pal.main); };

// The dummy: a small hop, a push away from a point, a pull toward one.
let hopT = 9, hopH = 0, pushV = null, pushT = 9, pushDur = 0.2;
K.hop = (h) => { hopT = 0; hopH = h; };
K.push = (from, dist, dur = 0.2, fig = K.foe) => { const d = fig.position.clone().sub(from).setY(0).normalize(); pushV = d.multiplyScalar(dist / dur); pushT = 0; pushDur = dur; };
K.pushDir = (dir, dist, dur = 0.2) => { pushV = dir.clone().setY(0).normalize().multiplyScalar(dist / dur); pushT = 0; pushDur = dur; };

// A team-coloured telegraph (gameplay, drawn under an effect): ring + fill that grows with fill(k).
K.telegraph = (x, z, r, team = 0x39d0ff) => {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.96, r, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: team, transparent: true, opacity: 0.75, depthWrite: false }));
  const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: team, transparent: true, opacity: 0.16, depthWrite: false }));
  g.add(ring, fill); g.position.set(x, 0.035, z); g.fill = fill; g.setFill = (k) => fill.scale.setScalar(Math.max(0.01, r * k)); return g;
};

// ---------- registry ----------
K.kit = (id, def) => { K.kits[id] = def; if (!K.order.includes(id)) K.order.push(id); };

// ---------- the page loop (the page calls K.run) ----------
K.run = ({ canvas, stage, onStart, onFrame }) => {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
  const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 220);
  const ui = { skill: null, cam: "close", speed: 1 };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) ui.speed = 0.25;
  let clock = 0, prev = -1, cur = null, curKit = null;
  K.time = 0;
  function reset() {
    K.hero.position.copy(K.HOME); K.hero.rotation.set(0, Math.PI, 0); K.hero.visible = true; K.hero.scale.setScalar(1);
    K.foe.position.copy(K.FOE); K.foe.rotation.set(0, 0, 0); K.foe.visible = true; K.foe.scale.setScalar(1);
    K.ally.visible = false; K.ally.position.set(-3, 0, 0); K.ally.rotation.set(0, 0, 0);
    hopT = pushT = 9;
  }
  function start(key) {
    const [kid, tid] = key.split(".");
    for (const o of held) { scene.remove(o); disposeObj(o); } held = [];
    for (const f of fades) { if (f.obj) { scene.remove(f.obj); disposeObj(f.obj); } } fades = [];
    P.clear(); curKit = K.kits[kid]; K.setPal(curKit.pal);
    K.hero.bodyMat.color.set(curKit.body ?? "#8a7a6a");
    reset(); cur = curKit.takes[tid]; cur.id = tid; ui.skill = key; cur.init?.(); clock = 0; prev = -1;
    onStart?.(kid, tid, cur, curKit);
  }
  let w = 0, h = 0;
  new ResizeObserver(() => { w = stage.clientWidth; h = stage.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); }).observe(stage);
  let last = performance.now();
  function loop(now) {
    const real = Math.min(0.05, (now - last) / 1000); last = now;
    const dt = real * ui.speed; K.time += dt;
    let t = clock + dt;
    if (cur && t >= cur.loop) { t = 0; prev = -1; reset(); cur.restart?.(); }
    clock = t;
    const ev = (a) => prev < a && t >= a;
    lampGoal = 0;
    if (cur) cur.frame(t, dt, ev);
    prev = t;
    if (hopT < 0.3) { hopT += dt; K.foe.position.y = hopH * Math.sin(Math.PI * Math.min(1, hopT / 0.3)); } else K.foe.position.y = 0;
    if (pushT < pushDur) { pushT += dt; K.foe.position.addScaledVector(pushV, dt); }
    for (let i = fades.length - 1; i >= 0; i--) { const f = fades[i]; f.t += dt; const k = Math.min(1, f.t / f.dur); if (dt > 0 || k >= 1) f.step(k, dt); if (k >= 1) { if (f.obj) { scene.remove(f.obj); disposeObj(f.obj); } f.done?.(); fades.splice(i, 1); } }
    for (const m of timed) m.uniforms.uTime.value = K.time;
    flashT += dt; const fl = flashT < flashDur ? flashPeak * (1 - flashT / flashDur) ** 2 : 0;
    lamp.intensity = Math.max(lampGoal, fl);
    P.update(dt);
    onFrame?.(t, cur);
    if (w && h && cur) {
      const c = cur.cam ?? {};
      const look = V(...(c.look ?? [0, 0.8, -0.3]));
      if (ui.cam === "game") { cam.fov = (2 * Math.atan(Math.tan((22.5 * Math.PI) / 180) * Math.max(h, 200) / 1080) * 180) / Math.PI; cam.position.set(0, 26, 12.5); look.set(0, 0, 0); }
      else if (cur.wide) { cam.fov = 46; cam.position.set(...(c.wide ?? [0, 14, 12])); look.set(...(c.wideLook ?? [0, 0.6, -1])); }
      else { cam.fov = 46; cam.position.set(...(c.pos ?? [0, 8.6, 9.5])); }
      cam.aspect = w / h; cam.updateProjectionMatrix(); cam.lookAt(look);
      P.mat.uniforms.scale.value = (h * renderer.getPixelRatio()) / (2 * Math.tan((cam.fov * Math.PI) / 360));
      renderer.render(scene, cam);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  const api = { ui, start, setClock: (c) => { clock = c; prev = c - 0.0001; }, get clock() { return clock; }, renderer, info: () => renderer.info };
  window.__kit = api;
  return api;
};
})();
