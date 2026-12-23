// Efua (id efua): a spirit sorceress. Turquoise cloth with a sunflower zigzag, a carved mask with a cross of cowrie, a
// ring of black ebony stakes behind her head, black braids tipped with shells (docs/champions/efua.md "Look").
//
// Four takes of what her magic is made of, for the owner to choose one before the kit is made (docs/VFX_GUIDE.md §9
// "Preview first"). Each is played on the same two scenes with the ability's own numbers: a fight that uses every button
// but the Rush, and Masquerade.
//   A «Ткань»: her cloth. Lengths of it fly, wrap, snap and spread; lit as cloth, light only where it tears into threads.
//   B «Духи»: the masks she keeps. Faces of turquoise mist with burning eye slits, smoke for a body.
//   C «Чёрное солнце»: her ebony halo. Black stakes and a black disc with a burning rim, a braid for a leash.
//   D «Смесь»: A's cloth for the body, B's masks for the faces.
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

// ---------- the mask: an egg of a face, brow, nose, two slits, a cross of cowrie; no mouth ----------
const MASK_VERT = `varying vec2 q; uniform vec2 uSize; uniform float uYaw,uTilt;
void main(){ q=(uv-0.5)*2.4; vec4 o=modelViewMatrix*vec4(0.0,0.0,0.0,1.0); vec2 p=(uv-0.5)*2.4*uSize*0.5;
  float c=cos(uTilt),s=sin(uTilt); p.x*=cos(uYaw); p=mat2(c,s,-s,c)*p; gl_Position=projectionMatrix*(o+vec4(p,sin(uYaw)*p.x*0.6,0.0)); }`;
const MASK_FRAG = `varying vec2 q; uniform float uMode,uEyes;
float egg(vec2 p){ float w=mix(0.40,0.70,ss(-1.05,0.25,p.y)); w*=mix(1.0,0.86,ss(0.45,1.0,p.y)); return length(vec2(p.x/w,p.y))-1.0; }
float slit(vec2 p){ vec2 a=vec2(abs(p.x)-0.29,p.y-0.02-0.16*(abs(p.x)-0.29)); return abs(a.y)-0.078*(1.0-a.x*a.x/0.05); }
float brow(vec2 p){ vec2 a=vec2(abs(p.x)-0.27,p.y-0.24); return abs(a.y+a.x*a.x*1.6-0.03)-0.035*(1.0-ss(0.2,0.3,abs(a.x))); }
float cow(vec2 p,out float cut){ float d=9.0; cut=9.0; for(int i=0;i<4;i++){ vec2 c=vec2(0.0,0.40+0.17*float(i)); vec2 a=(p-c)/vec2(0.075,0.1); float l=length(a)-1.0; if(l<d){d=l;cut=abs(a.x+0.15*sin(a.y*9.0));} }
  for(int i=0;i<2;i++){ vec2 c=vec2(0.17+0.17*float(i),0.46-0.05*float(i)); vec2 a=(vec2(abs(p.x),p.y)-c)/vec2(0.1,0.075); float l=length(a)-1.0; if(l<d){d=l;cut=abs(a.y+0.15*sin(a.x*9.0));} } return d; }
float relief(vec2 p){ float r=egg(p)+1.0; float h=sqrt(max(0.0,1.0-r*r))*0.75; h+=0.13*(1.0-ss(0.0,0.09,brow(p)));
  float nose=(1.0-ss(0.03,0.13,abs(p.x)*(1.0-0.25*p.y)))*ss(-0.5,-0.36,p.y)*(1.0-ss(0.12,0.3,p.y)); h+=nose*0.22; float ct; h+=0.11*(1.0-ss(-0.5,0.1,cow(p,ct))); h-=0.14*(1.0-ss(-0.03,0.03,slit(p))); return h; }
void main(){ float e=egg(q); float aa=fwidth(e)*1.2; float body=1.0-ss(-aa,aa,e); float s=slit(q); float sa=fwidth(s)*1.2; float eye=(1.0-ss(-sa,sa,s))*body;
  float ct; float cw=cow(q,ct); float shell=(1.0-ss(-0.1,0.1,cw))*body; float cut=1.0-ss(0.1,0.22,ct);
  vec2 h=vec2(0.012,0.0); vec3 n=normalize(vec3(relief(q-h)-relief(q+h),relief(q-h.yx)-relief(q+h.yx),0.05)); vec3 L=normalize(vec3(-0.5,0.75,0.55));
  float dif=sat(dot(n,L)); float spec=pow(sat(dot(reflect(-L,n),vec3(0.0,0.0,1.0))),14.0);
  float halo=exp(-max(s,0.0)*max(s,0.0)*70.0)*body;
  if(uMode<0.5){ // carved wood
    float g=fbm(vec3(q.x*9.0,q.y*2.0,3.0)); vec3 c=mix(vec3(0.26,0.075,0.02),vec3(0.72,0.24,0.05),0.35+0.65*dif)*(0.82+0.3*g); c+=vec3(1.0,0.7,0.4)*spec*0.25;
    c=mix(c,uIvory*(0.45+0.65*dif),shell); c=mix(c,vec3(0.1,0.04,0.02),shell*cut*0.8); c=mix(c,vec3(0.02),eye); c=mix(c,uTeal*1.2,eye*uEyes);
    paint(c,body,(eye*0.9+halo*0.22)*uEyes);
  } else if(uMode<1.5){ // a face of mist
    float wisp=fbm(vec3(q.x*2.6,q.y*1.7+uTime*1.5,uSeed)); float low=ss(-1.15,0.1,q.y); float keep=ss(0.0,0.35,wisp+low*1.1-0.55);
    float soft=1.0-ss(-0.22,0.16,e+(wisp-0.5)*0.35*(1.0-low)); float rim=exp(-pow((e+0.05)*7.5,2.0)); float line=(1.0-ss(0.0,0.05,brow(q)))*0.8+shell*(1.0-cut)*0.75;
    float v=soft*keep; float sock=exp(-max(s,0.0)*9.0)*body; vec3 c=mix(uDeep*0.35,uTeal*1.15,pow(dif,1.6)); c*=1.0-0.75*sock*(1.0-eye); c=mix(c,uHot,sat(rim*0.45+shell*(1.0-cut)*0.55+spec*0.5)); c=mix(c,uSun,eye*uEyes); c=mix(c,vec3(0.0,0.02,0.03),eye*(1.0-uEyes));
    float outer=exp(-max(e,0.0)*6.5)*0.25*keep;
    paint(c,v*0.9+outer,(rim*0.28+shell*0.12)*keep*body+eye*0.7*uEyes*keep); gl_FragColor.rgb+=uSun*halo*0.28*uEyes*keep*uA;
  } else { // ebony, burning from behind
    vec3 c=mix(vec3(0.006,0.007,0.013),vec3(0.05,0.065,0.11),dif)+vec3(0.35,0.55,0.75)*spec*0.5; c=mix(c,uIvory*(0.4+0.6*dif),shell); c=mix(c,vec3(0.02),shell*cut); c=mix(c,uSun,eye*uEyes);
    float edge=exp(-pow(e*9.0,2.0)); float fl=noise(vec3(normalize(q+0.001)*3.0,uTime*1.4)); float cor=exp(-max(e,0.0)*mix(9.0,4.0,fl))*(1.0-body);
    c=mix(c,mix(uTeal,uHot,edge),max(edge*0.7,1.0-body)); paint(c,max(body,edge*0.8),cor*0.75+edge*0.5+(eye*1.5+halo*0.4)*uEyes);
  } }`;
const quad = new THREE.PlaneGeometry(1, 1); quad.shared = true;
// size: the face's height in metres. mode 0 wood, 1 mist, 2 ebony.
function mask(mode, size = 0.8, order = 7) {
  const m = new THREE.Mesh(quad, mk(MASK_VERT, MASK_FRAG, { uMode: { value: mode }, uEyes: { value: 1 }, uSize: { value: new THREE.Vector2(size, size) }, uYaw: { value: 0 }, uTilt: { value: 0 } }));
  m.frustumCulled = false; m.renderOrder = order; m.size = (s) => U(m).uSize.value.set(s, s); return m;
}

// ---------- a strip through points: cloth, smoke or a braid ----------
const STRIP_VERT = `varying vec2 vUv; varying vec3 vN; void main(){ vUv=uv; vN=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const CLOTH_FRAG = `varying vec2 vUv; varying vec3 vN; uniform float uLen,uDis,uBig;
void main(){ float v=vUv.x,s=vUv.y; float tooth=abs(fract(v*3.0)-0.5)*0.22; if(s>uLen-tooth) discard;
  float n=fbm(vec3(v*5.0,s*3.0,uSeed)); float gone=ss(uDis,uDis+0.02,n+0.001); if(gone<0.01) discard;
  float l=abs(dot(normalize(vN),normalize(vec3(-0.45,0.8,0.4)))); vec3 c=weave(s,v,uBig)*(0.34+0.8*l); c*=gl_FrontFacing?1.0:0.72;
  float burn=uDis>0.001?1.0-ss(0.0,0.09,n-uDis):0.0; c=mix(c,uSun,burn); paint(c,gone,burn*0.9); }`;
const SMOKE_FRAG = `varying vec2 vUv; varying vec3 vN; uniform float uLen,uGain;
void main(){ float a=abs(vUv.x-0.5)*2.0,u=vUv.y/uLen; float n=fbm(vec3(vUv.x*3.0,vUv.y*2.2-uTime*2.4,uSeed)); float w=fbm(vec3(vUv.x*6.0+7.0,vUv.y*4.0-uTime*3.0,uSeed));
  float v=(1.0-a*a)*(1.05-u)+(n-0.55)*1.3; float op=ss(0.05,0.75,v)*ss(0.0,0.06,u); float core=exp(-a*a*14.0)*(1.0-u)*(0.55+0.6*w);
  vec3 c=mix(uDeep,uTeal,ss(0.1,0.8,v)); c=mix(c,uHot,core); paint(c,op*0.72,(core*0.9+op*0.22)*uGain); }`;
const BRAID_FRAG = `varying vec2 vUv; varying vec3 vN; uniform float uLen,uRun;
void main(){ float x=(vUv.x-0.5)*2.0,s=vUv.y*7.0; float w1=sin(s*3.1416)*0.42; float a=x-w1,b=x+w1; float ra=1.0-a*a*3.4,rb=1.0-b*b*3.4; float top=step(0.0,sin(s*6.2832));
  float h=mix(max(rb,ra*0.8),max(ra,rb*0.8),top); if(h<0.02) discard; float sh=sqrt(h); float hair=0.8+0.35*noise(vec3((mix(b,a,top))*16.0,s*1.2,uSeed));
  vec3 c=mix(vec3(0.004,0.005,0.01),vec3(0.055,0.07,0.115),sh*hair)+vec3(0.3,0.42,0.6)*pow(sh,9.0)*0.35; float run=exp(-pow((vUv.y-uRun)*1.5,2.0));
  c=mix(c,uTeal,run*0.7); paint(c,ss(0.02,0.16,h),run*0.9+(1.0-sh)*0.12); }`;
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
const cloth = (n = 26, big = 1.6) => new Strip(n, mk(STRIP_VERT, CLOTH_FRAG, { uLen: { value: 1 }, uDis: { value: 0 }, uBig: { value: big } }));
const smoke = (n = 22, gain = 1) => new Strip(n, mk(STRIP_VERT, SMOKE_FRAG, { uLen: { value: 1 }, uGain: { value: gain } }), 3);
const braid = (n = 30) => new Strip(n, mk(STRIP_VERT, BRAID_FRAG, { uLen: { value: 1 }, uRun: { value: -9 } }), 2);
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

// ---------- cloth in the round ----------
// A round cloth on the floor, unit radius: it unrolls (uOpen), its rim lifts (uLift, m over the scale), it tears (uDis).
const DISC_VERT = `varying vec2 vP; varying float vF; uniform float uTime,uLift,uWave,uOpen,uSpin; void main(){ vec3 p=position; vP=p.xz; float r=length(p.xz),a=atan(p.z,p.x)+uSpin;
  float f=sin(a*9.0+r*5.0+uTime*2.2)*0.6+sin(a*5.0-r*7.0-uTime*1.6)*0.4; vF=f; p.xz*=uOpen; p.y+=(f*0.5+0.5)*uWave*r+uLift*pow(r,3.0)*(1.0+0.25*f); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`;
const DISC_FRAG = `varying vec2 vP; varying float vF; uniform float uDis,uHotR,uSpin;
void main(){ vec2 q=vec2(length(vP),atan(vP.y,vP.x)+uSpin); float r=q.x,a=q.y/6.2831853; float tooth=0.055*abs(fract(a*36.0)-0.5)*2.0; if(r>0.995-tooth) discard;
  float n=fbm(vec3(cos(q.y)*r*4.0,sin(q.y)*r*4.0,uSeed)); if(uDis>0.001&&n<uDis) discard; vec3 c;
  if(r<0.2){ float ray=abs(fract(a*14.0)-0.5)*2.0; c=mix(uSun,uInk,ss(0.0,0.04,r-mix(0.09,0.19,ray))); c=mix(c,uIvory,1.0-ss(0.035,0.045,r)); }
  else if(r<0.5){ c=weave(a*9.0,(r-0.2)/0.3,1.0); } else if(r<0.6){ float t=abs(fract(a*28.0)-0.5)*2.0; c=mix(uTeal,uIvory,ss(-0.05,0.05,t-(r-0.5)/0.1)); c=mix(c,uTeal,0.0); }
  else { c=weave(a*14.0,(r-0.6)/0.4,1.0); }
  c*=0.72+0.3*vF; float wave=exp(-pow((r-uHotR)*9.0,2.0)); float burn=uDis>0.001?1.0-ss(0.0,0.07,n-uDis):0.0; c=mix(c,uSun,burn); paint(c,0.97,burn*0.9+wave*0.55); }`;
const discGeo = new THREE.RingGeometry(0.001, 1, 120, 16).rotateX(-Math.PI / 2); discGeo.shared = true;
function disc(r) { const m = new THREE.Mesh(discGeo, mk(DISC_VERT, DISC_FRAG, { uLift: { value: 0 }, uWave: { value: 0.03 }, uOpen: { value: 0 }, uSpin: { value: 0 }, uDis: { value: 0 }, uHotR: { value: -1 } })); m.scale.set(r, 1, r); m.position.y = 0.05; m.renderOrder = 2; m.frustumCulled = false; return m; }
// A band of cloth round a centre: radius uR, height uH, flared, its top hem toothed, twisted by uTwist.
const BAND_VERT = `varying vec2 vUv; varying float vF; uniform float uTime,uR,uH,uFlare,uTwist,uRip,uY; void main(){ vUv=uv; float a=uv.x*6.2831853+uTwist*uv.y; float f=sin(a*8.0+uTime*7.0+uv.y*2.0); vF=f;
  float r=uR*(1.0+uFlare*uv.y)+f*uRip*(0.3+uv.y); gl_Position=projectionMatrix*modelViewMatrix*vec4(cos(a)*r,uY+uv.y*uH+f*uRip*0.3,sin(a)*r,1.0); }`;
const BAND_FRAG = `varying vec2 vUv; varying float vF; uniform float uDis,uRep; void main(){ float t=abs(fract(vUv.x*uRep*3.0)-0.5)*0.24; if(vUv.y>1.0-t) discard; float n=fbm(vec3(vUv.x*uRep*3.0,vUv.y*4.0,uSeed)); if(uDis>0.001&&n<uDis) discard;
  vec3 c=weave(vUv.x*uRep,vUv.y,1.0)*(0.72+0.3*vF); c*=gl_FrontFacing?0.8:1.0; float burn=uDis>0.001?1.0-ss(0.0,0.08,n-uDis):0.0; c=mix(c,uSun,burn); paint(c,1.0,burn*0.9); }`;
const bandGeo = new THREE.PlaneGeometry(1, 1, 120, 8); bandGeo.shared = true;
function band(rep = 8) { const m = new THREE.Mesh(bandGeo, mk(BAND_VERT, BAND_FRAG, { uR: { value: 1 }, uH: { value: 1 }, uFlare: { value: 0 }, uTwist: { value: 0 }, uRip: { value: 0.06 }, uY: { value: 0 }, uDis: { value: 0 }, uRep: { value: rep } })); m.frustumCulled = false; m.renderOrder = 6; return m; }

// ---------- floors of mist and of the black sun ----------
const flat = (frag, r, u = {}, order = 2) => { const m = new THREE.Mesh(K.flatGeo(1.5), mk(LOCAL_VERT, frag, { uK: { value: 0 }, ...u })); m.scale.setScalar(r); m.position.y = 0.05; m.renderOrder = order; return m; };
const MIST_FRAG = `varying vec3 vL; uniform float uK,uR; void main(){ vec2 p=vL.xz; float r=length(p),a=atan(p.y,p.x); float tw=a+(1.0-r)*2.6*uK+uTime*0.5; vec2 s=vec2(cos(tw),sin(tw))*r;
  float n=fbm(vec3(s*2.6,uTime*0.35+uSeed)),m=fbm(vec3(s*5.5+4.0,uTime*0.5)); float in1=1.0-ss(0.86,1.0,r+(n-0.5)*0.12); float ridge=pow(1.0-abs(n*2.0-1.0),5.0); float rim=exp(-pow((r-1.0)*uR*9.0,2.0));
  float close=exp(-pow((r-mix(1.0,0.12,uK))*uR*5.5,2.0)); vec3 c=mix(uInk*0.6+uDeep*0.25,uDeep,m); c=mix(c,uTeal,ridge*0.8); c=mix(c,uHot,sat(rim*0.6+close*0.7)); paint(c,in1*(0.62+0.25*uK)+rim*0.8,rim*0.3+close*0.3*in1+ridge*in1*0.25); }`;
const FRONT_FRAG = `varying vec3 vL; uniform float uK; void main(){ vec2 p=vL.xz; float r=length(p); vec2 d=p/max(r,0.001); float n=fbm(vec3(d*3.2,uTime*1.2+uSeed)); float f=uK; float x=r-f-(n-0.5)*0.1;
  float lead=exp(-pow(x*mix(9.0,20.0,uK),2.0)); float tail=x<0.0?exp(x*mix(3.0,7.0,uK))*ss(0.0,0.2,r)*(0.4+n):0.0; float a=1.0-uK*uK*uK; vec3 c=mix(uDeep,uTeal,tail+lead); c=mix(c,uHot,lead*lead*0.75); paint(c,(tail*0.55+lead*0.8)*a,(lead*0.4+tail*0.15)*a); }`;
const SUN_FRAG = `varying vec3 vL; uniform float uK,uRay; void main(){ vec2 p=vL.xz; float r=length(p); vec2 d=p/max(r,0.001); float a=atan(p.y,p.x);
  float n=noise(vec3(d*4.0,uTime*0.6+uSeed)),m=noise(vec3(d*11.0,uTime*0.9)); float R=uK; float x=(r-R); float body=1.0-ss(-0.012,0.012,x); float rim=exp(-pow(x*34.0,2.0));
  float len=uRay*(0.35+0.9*n*n+0.35*m); float ray=x>0.0?exp(-x/max(0.02,len*0.32))*ss(1.5,1.05,r):0.0; float inner=x<0.0?exp(x*9.0)*0.35:0.0;
  vec3 dark=mix(vec3(0.004,0.006,0.012),uDeep*0.25,inner*2.0); vec3 lit=mix(uTeal,uSun,ss(0.2,0.9,n*0.7+x*1.4)); lit=mix(lit,uHot,rim); vec3 c=mix(lit,dark,body*(1.0-rim)); paint(c,max(body*0.93,ray*0.55),rim*0.95+ray*0.6); }`;
const mist = (r) => flat(MIST_FRAG, r, { uR: { value: r } }), sunDisc = (r) => flat(SUN_FRAG, r, { uRay: { value: 0.35 } });
const front = (x, z, r, dur) => { const m = flat(FRONT_FRAG, r / 0.98, {}, 3); m.position.set(x, 0.07, z); K.fade(m, dur, (k) => { U(m).uK.value = 0.06 + 0.92 * easeOut(k); }); return m; };

// ---------- ebony stakes ----------
const STAKE_VERT = `varying vec3 vN; varying vec3 vV; varying float vH; void main(){ vec4 w=vec4(position,1.0);
  #ifdef USE_INSTANCING
  w=instanceMatrix*w; vN=normalize(normalMatrix*mat3(instanceMatrix)*normal);
  #else
  vN=normalize(normalMatrix*normal);
  #endif
  vec4 mv=modelViewMatrix*w; vV=normalize(-mv.xyz); vH=uv.y; gl_Position=projectionMatrix*mv; }`;
const STAKE_FRAG = `varying vec3 vN; varying vec3 vV; varying float vH; uniform float uHeat; void main(){ float f=1.0-abs(dot(normalize(vN),normalize(vV))); vec3 L=normalize(vec3(-0.4,0.8,0.5)); float s=pow(sat(dot(reflect(-L,normalize(vN)),normalize(vV))),12.0);
  vec3 c=mix(vec3(0.004,0.005,0.01),vec3(0.05,0.065,0.11),sat(dot(normalize(vN),L)))+vec3(0.4,0.6,0.8)*s*0.55; float root=exp(-vH*7.0)*uHeat; vec3 g=mix(uTeal,uSun,sat(root)); c=mix(c,g,sat(pow(f,5.0)*0.9+root*0.8)); paint(c,1.0,pow(f,5.0)*0.3*uHeat+root*0.7); }`;
const coneGeo = new THREE.ConeGeometry(0.5, 1, 8, 1, true).translate(0, 0.5, 0); coneGeo.shared = true;
const torusGeo = new THREE.TorusGeometry(1, 0.045, 10, 72); torusGeo.shared = true;
const ebony = () => { const m = mk(STAKE_VERT, STAKE_FRAG, { uHeat: { value: 1 } }, THREE.FrontSide); m.depthWrite = true; return m; };
class Stakes { // list of {p, dir, h, w}; grow(i, k) 0..1
  constructor(list) { this.l = list; this.mesh = new THREE.InstancedMesh(coneGeo, ebony(), list.length); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.set(() => 0); }
  set(grow) { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), y = V(0, 1, 0); this.l.forEach((s, i) => { const k = Math.max(0.001, grow(i, s)); q.setFromUnitVectors(y, s.dir); m.compose(s.p, q, V(s.w * Math.min(1, k * 1.6), s.h * k, s.w * Math.min(1, k * 1.6))); this.mesh.setMatrixAt(i, m); }); this.mesh.instanceMatrix.needsUpdate = true; }
}
// Her halo: a ring with stakes out (or in), lying in its own xz plane.
function halo(r, n = 14, len = 0.5, inward = false) {
  const g = new THREE.Group(), t = new THREE.Mesh(torusGeo, ebony()); t.rotation.x = Math.PI / 2; t.scale.set(r, r, r * 0.9 + 0.3); t.renderOrder = 4;
  const s = new Stakes(Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, d = V(Math.cos(a), 0, Math.sin(a)); return { p: d.clone().multiplyScalar(r), dir: inward ? d.clone().negate() : d, h: len * (i % 2 ? 0.8 : 1.1), w: 0.1 + r * 0.035 }; }));
  g.add(t, s.mesh); g.stakes = s; g.heat = (h) => { U(t).uHeat.value = h; U(s.mesh).uHeat.value = h; }; s.set(() => 1); return g;
}

// ---------- the shell ----------
const shellGeo = new THREE.SphereGeometry(1, 20, 14).scale(0.17, 0.11, 0.25); shellGeo.shared = true;
const cowrie = (size = 1, c = IVORY) => { const m = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, emissive: c, emissiveIntensity: 0.25 })); m.scale.setScalar(size); return m; };
const burst = (p, n, spd, c, c2, o = {}) => K.P.emit(p.x, p.y, p.z, { n, spd, up: 0.7, vy: 1, col: c, col2: c2, life: 0.45, size: 0.26, drag: 2.5, ...o });

// ==================================================================================================
// The three languages. Each: spirit (how the mask looks and what follows it), leash, shot, circle, dread, ward, shroud, ult.
// ==================================================================================================
const A = {
  mode: 0,
  init(S) { S.tail = [cloth(16), cloth(16)]; S.tails = [new Tail(16, 1.7), new Tail(16, 1.35)]; S.tail.forEach((s) => K.hold(s.mesh)); S.lead = cloth(40, 1.2); K.hold(S.lead.mesh);
    S.shotTail = cloth(10, 2.4); S.shotSim = new Tail(10, 0.9); K.hold(S.shotTail.mesh); S.wards = [band(5), band(5)]; S.wards.forEach((w) => K.hold(w)); },
  spirit(S, p, k, dt) { S.tails.forEach((t, i) => { const h = p.clone().add(V((i ? 0.16 : -0.16) * k, -0.25 * k, -0.05)); S.tail[i].mesh.visible = k > 0.55; S.tail[i].set(t.step(h, dt, { grav: 2.4, wind: 1.3 }), (u) => (0.34 - 0.1 * u) * k, (u) => 0.5 + u * 1.6 + Math.sin(K.time * 3 + i * 2) * 0.4, 0.5); }); },
  leash(S, a, b, tight, on) { S.lead.mesh.visible = on; if (on) S.lead.set(leash(a, b, 40, tight, 0.34), (u) => mix(0.2, 0.3, Math.sin(Math.PI * u)) * (1 - 0.45 * tight), (u) => u * 8 * (1 - tight * 0.7) + K.time * 1.5, 0.3); },
  shot(S, p, on, dt) { S.shotTail.mesh.visible = on; if (on) S.shotTail.set(S.shotSim.step(p, dt, { grav: 0, wind: 0.6 }), (u) => 0.26 * (1 - 0.3 * u), (u) => u * 3 + K.time * 9, 0.4); else S.shotSim.fresh = true; },
  hit(p) { burst(p, 16, 5, IVP, SUNP); K.flare(p.x, p.y, p.z, 1.1, 0.14, "#fff4d0"); rags(p, 7, 4.2); },
  circle(S, x, z, r) { const d = disc(r); d.position.set(x, 0.05, z); return d; },
  circleK(S, m, k) { const o = easeOut3(k * 2.2); U(m).uOpen.value = o; U(m).uSpin.value = (1 - o) * 3 + k * 0.5; U(m).uWave.value = 0.05 + 0.12 * k; U(m).uHotR.value = 1.1 - k * 1.1; },
  circleBurst(S, m, x, z, r) { const u = U(m); K.fade(m, 0.62, (k) => { u.uOpen.value = 1 - 0.55 * smooth(clamp01(k * 1.3)); u.uLift.value = 2.5 * Math.sin(Math.PI * Math.min(1, k * 0.95 + 0.05)); u.uSpin.value = 0.5 + k * 1.5; u.uDis.value = k < 0.4 ? 0 : (k - 0.4) * 1.5; });
    K.wave(x, z, 0.6, r, 0.35, 0.4, 0.9, { pal: { ...PAL, main: SUN, deep: "#a8650a", yel: "#ffe08a" } }); burst(V(x, 0.8, z), 34, 7, SUNP, TEALP, { size: 0.34 }); rags(V(x, 0.7, z), 14, 6.5); K.flare(x, 0.9, z, r * 1.5, 0.16, "#ffe9b0"); },
  dread(x, z, r) { const b = band(16); b.position.set(x, 0, z); K.fade(b, 0.55, (k) => { const u = U(b); u.uR.value = 0.5 + (r - 0.5) * easeOut3(k * 1.25); u.uH.value = 1.35 * Math.sin(Math.PI * Math.min(1, 0.18 + k * 0.8)); u.uFlare.value = 0.22; u.uRip.value = 0.16; u.uTwist.value = -0.5; u.uDis.value = k < 0.55 ? 0 : (k - 0.55) * 1.8; });
    const f = disc(r); f.position.set(x, 0.05, z); K.fade(f, 0.5, (k) => { U(f).uOpen.value = 0.15 + 0.85 * easeOut3(k * 1.3); U(f).uSpin.value = -k * 1.4; U(f).uWave.value = 0.2; U(f).uDis.value = k < 0.22 ? 0 : (k - 0.22) * 1.2; }); rags(V(x, 1, z), 12, 7); burst(V(x, 1, z), 26, 8, SUNP, TEALP); },
  ward(S, p, a) { S.wards.forEach((w, i) => { w.visible = a > 0.01; w.position.set(p.x, 0, p.z); const u = U(w); u.uR.value = 0.86 + i * 0.12; u.uH.value = 0.36; u.uY.value = i ? 1.15 : 0.45; u.uFlare.value = i ? -0.12 : 0.12; u.uTwist.value = 0; u.uRip.value = 0.03; w.rotation.set(0.16 * (i ? 1 : -1), K.time * (i ? -2.4 : 2), 0.12); u.uDis.value = a < 1 ? (1 - a) * 0.8 : 0; }); },
  shroud(p, inn) { const b = band(5); b.position.set(p.x, 0, p.z); K.fade(b, 0.42, (k) => { const u = U(b), q = inn ? 1 - k : k; u.uR.value = mix(0.95, 0.07, easeOut(q)); u.uH.value = mix(2.2, 0.8, q * q); u.uTwist.value = (inn ? -1 : 1) * q * 6; u.uRip.value = 0.08 * (1 - q); u.uFlare.value = 0.25; u.uDis.value = inn ? k * 0.75 : k > 0.7 ? (k - 0.7) * 2.4 : 0; }); rags(V(p.x, 1, p.z), 6, 3.5); },
  ultInit(S) { S.big = disc(6); S.wrap = [cloth(40, 1.3), cloth(40, 1.3)]; S.wrap.forEach((w) => K.hold(w.mesh)); K.hold(S.big); },
  ultCast(S, k) { const p = K.hero.position; U(S.big).uOpen.value = 0.12 + 0.12 * k; S.big.position.set(p.x, 0.05, p.z); U(S.big).uSpin.value = K.time * 2; U(S.big).uWave.value = 0.5; U(S.big).uDis.value = 0;
    S.wrap.forEach((w, j) => { w.mesh.visible = true; w.set(Array.from({ length: 41 }, (_, i) => { const u = i / 40, a = u * 9 + K.time * 6 + j * Math.PI; const r = (0.7 + 0.9 * u) * (0.5 + 0.7 * k); return V(p.x + Math.cos(a) * r, 0.3 + u * 2.6 * k, p.z + Math.sin(a) * r); }), () => 0.42 * k, (u) => 1.2, 0.3); }); },
  ultBurst(S) { S.wrap.forEach((w) => (w.mesh.visible = false)); const p = K.hero.position; rags(V(p.x, 1.4, p.z), 26, 11); burst(V(p.x, 1.2, p.z), 60, 13, SUNP, TEALP, { size: 0.4 }); K.flare(p.x, 1.4, p.z, 5, 0.2, "#ffe9b0");
    const b = band(26); b.position.set(p.x, 0, p.z); K.fade(b, 0.8, (k) => { const u = U(b); u.uR.value = 1 + 5 * easeOut(k * 1.2); u.uH.value = 2 * Math.sin(Math.PI * Math.min(1, 0.15 + k * 0.85)); u.uFlare.value = 0.1; u.uRip.value = 0.22; u.uDis.value = k < 0.6 ? 0 : (k - 0.6) * 1.9; }); },
  ultAfter(S, t) { const o = easeOut3(t / 0.55); U(S.big).uOpen.value = mix(0.24, 1, o); U(S.big).uSpin.value = t * 0.35 + 3 * (1 - o); U(S.big).uWave.value = 0.5 - 0.42 * o; U(S.big).uHotR.value = t * 1.9; U(S.big).uDis.value = t < 0.7 ? 0 : (t - 0.7) * 1.1; },
};
// Torn scraps of her cloth, tumbling and falling.
function rags(p, n, spd) { for (let i = 0; i < n; i++) { const s = cloth(4, 3.2), a = rand(0, TAU), v = V(Math.cos(a) * spd * rand(0.4, 1), rand(1.5, 4.5), Math.sin(a) * spd * rand(0.4, 1)), at = p.clone(), w = rand(0.14, 0.26), L = rand(0.25, 0.5), f = rand(0, 9);
  K.fade(s.mesh, rand(0.5, 0.95), (k, dt) => { v.y -= 9 * dt; v.multiplyScalar(Math.exp(-2 * dt)); at.addScaledVector(v, dt); if (at.y < 0.1) at.y = 0.1; const q = f + k * 7; const d = V(Math.cos(q), Math.sin(q * 1.3) * 0.5, Math.sin(q)); s.set(Array.from({ length: 5 }, (_, j) => at.clone().addScaledVector(d, (j / 4 - 0.5) * L).add(V(0, Math.sin(j * 1.4 + q * 2) * 0.05, 0))), () => w, () => q * 0.8, 0.5); U(s.mesh).uDis.value = k < 0.55 ? 0 : (k - 0.55) * 1.7; }); } }

const ghost = (size, eyes = 1) => { const m = mask(1, size); U(m).uEyes.value = eyes; return m; };
const B = {
  mode: 1,
  init(S) { S.tail = [smoke(18), smoke(18)]; S.tails = [new Tail(18, 1.9), new Tail(18, 1.4)]; S.tail.forEach((s) => K.hold(s.mesh)); S.lead = smoke(36, 0.8); K.hold(S.lead.mesh); S.beads = Array.from({ length: 5 }, () => K.hold(K.sprite("#19d3da"))); S.shotTail = smoke(10, 1.4); S.shotSim = new Tail(10, 1.3); K.hold(S.shotTail.mesh);
    S.wards = [0, 1, 2].map(() => K.hold(ghost(0.62))); S.wisps = [0, 1, 2].map(() => { const s = smoke(10); K.hold(s.mesh); return s; }); },
  spirit(S, p, k, dt) { S.tails.forEach((t, i) => { S.tail[i].mesh.visible = k > 0.55; S.tail[i].set(t.step(p.clone().add(V((i ? 0.1 : -0.1) * k, -0.2 * k, 0)), dt, { grav: -0.6, wind: 1.6 }), (u) => (0.6 - 0.35 * u) * k); }); },
  leash(S, a, b, tight, on) { S.lead.mesh.visible = on; const pts = on ? leash(a, b, 36, tight, 0.3) : null; if (on) S.lead.set(pts, () => mix(0.34, 0.5, tight)); S.beads.forEach((s, i) => { s.visible = on; if (!on) return; const u = (K.time * (0.35 + tight) + i / 5) % 1; s.position.copy(pts[Math.floor((1 - u) * 36)]); s.scale.setScalar(0.45 * Math.sin(Math.PI * u) + 0.1); }); },
  shot(S, p, on, dt) { S.shotTail.mesh.visible = on; if (on) S.shotTail.set(S.shotSim.step(p, dt, { grav: 0, wind: 0.4 }), (u) => 0.42 * (1 - 0.6 * u)); else S.shotSim.fresh = true; },
  hit(p) { const m = ghost(0.9); m.position.copy(p); m.position.y += 0.1; K.fade(m, 0.32, (k) => { m.size(0.7 + 1.1 * easeOut(k)); U(m).uA.value = 1 - k * k; }); burst(p, 18, 5, HOTP, TEALP); },
  circle(S, x, z, r) { const g = new THREE.Group(), f = mist(r); g.add(f); g.f = f; g.m = Array.from({ length: 6 }, () => { const m = ghost(1); g.add(m); return m; }); g.position.set(x, 0, z); g.r = r; return g; },
  circleK(S, g, k) { U(g.f).uK.value = k; U(g.f).uA.value = clamp01(k * 6); g.m.forEach((m, i) => { const a = (i / 6) * TAU + k * 1.3, r = g.r * mix(0.93, 0.72, k * k), up = easeOut3(clamp01(k * 1.8 - i * 0.05)); m.position.set(Math.cos(a) * r, -0.35 + 1.25 * up, Math.sin(a) * r); m.size(0.55 + 0.6 * up); U(m).uA.value = up; U(m).uEyes.value = ss(0.45, 0.8, k); U(m).uYaw.value = Math.cos(a) * -0.7; }); },
  circleBurst(S, g, x, z, r) { K.fade(g, 0.55, (k) => { U(g.f).uA.value = (1 - k) ** 1.3; g.m.forEach((m, i) => { const a = (i / 6) * TAU + 1.3 + k * 2.6, q = easeOut(k * 1.4); m.position.set(Math.cos(a) * r * 0.72 * (1 - q), 0.9 + 2 * q, Math.sin(a) * r * 0.72 * (1 - q)); m.size(1.15 + 0.5 * k); U(m).uA.value = 1 - k ** 2.5; }); });
    front(x, z, r, 0.45); K.flare(x, 1, z, r * 1.7, 0.18, "#7ff6f4"); burst(V(x, 0.6, z), 40, 6, HOTP, TEALP, { vy: 3, size: 0.32 }); },
  dread(x, z, r) { front(x, z, r, 0.5); for (let i = 0; i < 9; i++) { const m = ghost(0.8), s = smoke(8), a = (i / 9) * TAU + 0.2; K.fade(m, 0.62, (k) => { const q = 0.5 + (r - 0.35) * easeOut(k * 1.15); m.position.set(x + Math.cos(a) * q, 1 + 0.25 * Math.sin(k * 5), z + Math.sin(a) * q); m.size(0.5 + 0.75 * easeOut(k * 1.5)); U(m).uA.value = 1 - k ** 3; U(m).uYaw.value = Math.cos(a) * 0.6; });
      K.fade(s.mesh, 0.62, (k) => { const q = 0.5 + (r - 0.35) * easeOut(k * 1.15); s.set(Array.from({ length: 9 }, (_, j) => { const e = Math.max(0.2, q - j * 0.22), b = a - j * 0.05; return V(x + Math.cos(b) * e, 0.95, z + Math.sin(b) * e); }), (u) => 0.6 * (1 - u)); U(s.mesh).uA.value = 1 - k ** 2; }); } K.flare(x, 1.2, z, 3, 0.16, "#aefbff"); },
  ward(S, p, a) { S.wards.forEach((m, i) => { const g = (i / 3) * TAU + K.time * 2.6, at = (h) => V(p.x + Math.cos(h) * 1.02, 1.12 + 0.12 * Math.sin(K.time * 3 + i * 2), p.z + Math.sin(h) * 1.02); m.visible = S.wisps[i].mesh.visible = a > 0.01; m.position.copy(at(g)); U(m).uA.value = a; U(m).uYaw.value = Math.cos(g) * 0.7; S.wisps[i].set(Array.from({ length: 11 }, (_, j) => at(g - j * 0.15)), (u) => 0.46 * (1 - u)); U(S.wisps[i].mesh).uA.value = a; }); },
  shroud(p, inn) { front(p.x, p.z, inn ? 1.6 : 2.8, 0.42); const m = ghost(1.6); K.fade(m, 0.5, (k) => { m.position.set(p.x, inn ? 1.9 - 0.7 * k : 1.2 + 1.5 * easeOut(k), p.z); m.size(inn ? 1.9 - 0.7 * k : 1.1 + 0.9 * k); U(m).uA.value = inn ? 1 - k : 1 - k ** 2; }); for (let i = 0; i < 4; i++) { const s = smoke(12), o = (i / 4) * TAU; K.fade(s.mesh, 0.5, (k) => { s.set(Array.from({ length: 13 }, (_, j) => { const u = j / 12, b = o + u * 3 + k * 5 * (inn ? -1 : 1), r = (0.25 + 0.6 * u) * (inn ? 1 - 0.5 * k : 0.5 + k); return V(p.x + Math.cos(b) * r, 0.2 + (1 - u) * 1.9 * (inn ? 1 - 0.3 * k : 1) + (inn ? 0 : k), p.z + Math.sin(b) * r); }), () => 0.4 * (1 - k)); }); } },
  ultInit(S) { S.f = K.hold(mist(6)); S.giant = K.hold(ghost(4.6, 0)); S.giant.renderOrder = 8; S.gt = [smoke(20), smoke(20), smoke(20)]; S.gt.forEach((s) => K.hold(s.mesh)); },
  ultCast(S, k) { const p = K.hero.position; S.f.position.set(p.x, 0.05, p.z); U(S.f).uK.value = 1 - k; U(S.f).uA.value = k * 0.75; giant(S, p, 0.6 + 2.7 * smooth(k), 1.6 + 3 * smooth(k), clamp01(k * 1.5), ss(0.86, 1, k)); },
  ultBurst(S) { const p = K.hero.position; front(p.x, p.z, 6, 0.7); K.flare(p.x, 3, p.z, 8, 0.22, "#9ffbff"); burst(V(p.x, 1.2, p.z), 60, 13, HOTP, TEALP, { size: 0.4 }); for (let i = 0; i < 14; i++) { const m = ghost(1), a = (i / 14) * TAU + 0.1; K.fade(m, 0.85, (k) => { const q = 0.8 + 5 * easeOut(k * 1.1); m.position.set(p.x + Math.cos(a) * q, 1.1, p.z + Math.sin(a) * q); m.size(0.7 + 0.8 * easeOut(k)); U(m).uA.value = 1 - k ** 3; U(m).uYaw.value = Math.cos(a) * 0.6; }); } },
  ultAfter(S, t) { const p = K.hero.position, k = clamp01(t / 0.9); giant(S, p, 3.3 + k * 0.7, 4.6 + 1.4 * easeOut(t * 5) - k * 0.4, 1 - smooth(clamp01((t - 0.35) / 0.7)), 1); U(S.f).uK.value = 0.2; U(S.f).uA.value = 0.75 * (1 - clamp01((t - 0.9) / 0.7)); },
};
const ss = (a, b, x) => smooth(clamp01((x - a) / (b - a)));
function giant(S, p, y, size, a, eyes, wide = 0.9) { S.giant.position.set(p.x, y, p.z - 0.6); S.giant.size(size); U(S.giant).uA.value = a; U(S.giant).uEyes.value = eyes; S.giant.visible = a > 0.01; S.gt.forEach((s, i) => { s.mesh.visible = a > 0.01; s.set(Array.from({ length: 21 }, (_, j) => { const u = j / 20, g = i * 2.1 + K.time * 2.2 + u * 4; return V(p.x + Math.cos(g) * (0.3 + u * 1.3), Math.max(0.15, y - size * 0.35 - u * 2.4), p.z - 0.4 + Math.sin(g) * (0.3 + u * 1.3)); }), (u) => wide * a * (1 - 0.4 * u)); U(s.mesh).uA.value = a; }); }

const C = {
  mode: 2,
  init(S) { S.halo = K.hold(halo(0.42, 12, 0.26)); S.lead = braid(44); K.hold(S.lead.mesh); S.tips = [0, 1].map(() => K.hold(cowrie(0.8))); S.tail = [braid(12), braid(12), braid(12)]; S.tails = [new Tail(12, 1.15), new Tail(12, 1.35), new Tail(12, 1.15)]; S.tail.forEach((s) => K.hold(s.mesh)); S.ends = [0, 1, 2].map(() => K.hold(cowrie(0.55))); S.streak = K.hold(K.beam(0.5, 0.2, 1.3)); S.wards = [K.hold(halo(0.95, 16, 0.42))]; },
  spirit(S, p, k, dt, cam) { S.halo.visible = k > 0.55; S.halo.position.copy(p).add(V(0, 0.08, -0.1)); S.halo.rotation.set(0.95, 0, 0); S.halo.scale.setScalar(k * 1.15); S.halo.children.forEach((c) => (c.renderOrder = 6)); S.tails.forEach((t, i) => { const h = p.clone().add(V((i - 1) * 0.2 * k, -0.35 * k, 0)), q = t.step(h, dt, { grav: 6, wind: 0.8 }); S.tail[i].mesh.visible = S.ends[i].visible = k > 0.55; S.tail[i].set(q, () => 0.15 * k); S.ends[i].position.copy(q[12]); }); },
  leash(S, a, b, tight, on) { S.lead.mesh.visible = on; if (on) { S.lead.set(leash(a, b, 44, tight, 0.22), () => 0.22); U(S.lead.mesh).uRun.value = (K.time * (tight > 0.5 ? 26 : 7)) % 16; } S.tips.forEach((c) => (c.visible = false)); },
  shot(S, p, on) { S.streak.visible = on; if (on) K.aim(S.streak, p, S.dir, 1.6); },
  hit(p) { crown(p.x, p.z, 0.9, p.y, 9, 0.22); burst(p, 16, 5, HOTP, SUNP); K.flare(p.x, p.y, p.z, 1.3, 0.13, "#aefbff"); },
  circle(S, x, z, r) { const g = new THREE.Group(), f = sunDisc(r), h = halo(r * 0.94, 18, r * 0.42, true); h.position.y = 0.16; g.add(f, h); g.f = f; g.h = h; g.position.set(x, 0, z); g.r = r; return g; },
  circleK(S, g, k) { U(g.f).uK.value = 0.93 * easeOut3(k * 2); U(g.f).uRay.value = 0.16; g.h.rotation.y = k * 1.4; g.h.stakes.set((i) => easeOut3(clamp01(k * 2 - (i % 3) * 0.12)) * (1 + 0.8 * k * k)); g.h.heat(0.6 + k * 1.2); },
  circleBurst(S, g, x, z, r) { const l = []; for (const [n, q, h] of [[1, 0, 2.6], [7, 0.36, 2.1], [13, 0.72, 1.5]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU + q; l.push({ p: V(x + Math.cos(a) * r * q, 0, z + Math.sin(a) * r * q), dir: V(Math.cos(a) * q * 0.55, 1, Math.sin(a) * q * 0.55).normalize(), h: h * rand(0.85, 1.15), w: 0.34, d: q * 0.1 }); }
    const s = new Stakes(l); K.fade(s.mesh, 0.72, (k) => { s.set((i, e) => { const q = k * 0.72 - e.d; return q < 0 ? 0 : easeOut3(q / 0.09) * (1 - smooth(clamp01((q - 0.36) / 0.22))); }); U(s.mesh).uHeat.value = 2.2 * (1 - k); }); K.fade(g, 0.6, (k) => { U(g.f).uA.value = 1 - k ** 2; U(g.f).uRay.value = 0.16 + 0.5 * easeOut(k * 2) * (1 - k); g.h.stakes.set(() => (1.8 * (1 - k)) ** 1); g.h.scale.setScalar(1 - 0.0 * k); g.h.position.y = 0.16 - 0.5 * k; }); K.flare(x, 1, z, r * 1.6, 0.16, "#aefbff"); burst(V(x, 0.6, z), 34, 7, HOTP, SUNP, { vy: 3 }); },
  dread(x, z, r) { const f = sunDisc(r); f.position.set(x, 0.06, z); K.fade(f, 0.55, (k) => { U(f).uK.value = 0.1 + 0.86 * easeOut3(k * 1.3); U(f).uRay.value = 0.45 * (1 - k); U(f).uA.value = 1 - k ** 2; }); const l = []; for (const [n, q, h] of [[10, 0.4, 1.3], [16, 0.72, 1.6], [22, 0.98, 1.2]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU + q * 3; const d = V(Math.cos(a), 0, Math.sin(a)); l.push({ p: V(x + d.x * r * q * 0.92, 0, z + d.z * r * q * 0.92), dir: V(d.x, 0.75, d.z).normalize(), h: h * rand(0.85, 1.15), w: 0.26, d: q * 0.16 }); }
    const s = new Stakes(l); K.fade(s.mesh, 0.68, (k) => { s.set((i, e) => { const q = k * 0.68 - e.d; return q < 0 ? 0 : easeOut3(q / 0.08) * (1 - smooth(clamp01((q - 0.2) / 0.22))); }); U(s.mesh).uHeat.value = 2 * (1 - k); }); burst(V(x, 1, z), 26, 8, HOTP, SUNP); },
  ward(S, p, a) { const h = S.wards[0]; h.visible = a > 0.01; h.position.set(p.x, 1.05, p.z); h.rotation.set(0.14 * Math.sin(K.time * 1.3), K.time * 1.8, 0.1); h.stakes.set(() => a); h.scale.setScalar(0.7 + 0.3 * a); h.heat(1.2); },
  shroud(p, inn) { const f = sunDisc(1.9); f.position.set(p.x, 0.06, p.z); K.fade(f, 0.5, (k) => { U(f).uK.value = 0.62 * Math.sin(Math.PI * clamp01(k * 0.9 + 0.1)); U(f).uRay.value = 0.5; }); crown(p.x, p.z, 1.15, 0, 12, 0.42); burst(V(p.x, 0.5, p.z), 14, 3, HOTP, TEALP, { vy: 3 }); },
  ultInit(S) { S.f = K.hold(sunDisc(6)); S.bigHalo = K.hold(halo(1.5, 18, 1)); },
  ultCast(S, k) { const p = K.hero.position; S.f.position.set(p.x, 0.05, p.z); U(S.f).uK.value = 0.24 * easeOut(k); U(S.f).uRay.value = 0.12 + 0.12 * k; U(S.f).uA.value = 1; S.bigHalo.visible = true; S.bigHalo.position.set(p.x, 1.2 + 1.6 * smooth(k), p.z - 0.5); S.bigHalo.rotation.set(0.9 * smooth(k), 0, 0); S.bigHalo.rotateY(k * 5); S.bigHalo.stakes.set((i) => clamp01(k * 1.6 - (i / 18) * 0.6)); S.bigHalo.scale.setScalar(0.5 + 0.6 * k); S.bigHalo.heat(0.8 + 1.6 * k); },
  ultBurst(S) { const p = K.hero.position; K.flare(p.x, 2, p.z, 7, 0.2, "#aefbff"); burst(V(p.x, 1.2, p.z), 60, 13, HOTP, SUNP, { size: 0.4 }); const l = []; for (const [n, q] of [[14, 0.42], [22, 0.7], [32, 0.97]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU + q; const d = V(Math.cos(a), 0, Math.sin(a)); l.push({ p: V(p.x + d.x * 6 * q, 0, p.z + d.z * 6 * q), dir: V(d.x * 0.6, 1, d.z * 0.6).normalize(), h: (1 + q) * rand(0.8, 1.15), w: 0.32, d: 0.08 + q * 0.28 }); }
    const s = new Stakes(l); K.fade(s.mesh, 1.15, (k) => { s.set((i, e) => { const q = k * 1.15 - e.d; return q < 0 ? 0 : easeOut3(q / 0.1) * (1 - smooth(clamp01((q - 0.4) / 0.3))); }); U(s.mesh).uHeat.value = 2.2 * (1 - k); }); },
  ultAfter(S, t) { const o = easeOut3(t / 0.5); U(S.f).uK.value = mix(0.24, 0.96, o); U(S.f).uRay.value = 0.24 * (1 - clamp01(t / 1.4)) + 0.08; U(S.f).uA.value = 1 - clamp01((t - 1) / 0.6); S.bigHalo.visible = t < 0.5; S.bigHalo.scale.setScalar(1.1 + 3 * easeOut(t * 2)); S.bigHalo.position.y = 2.8 - 2.6 * easeOut(t * 2); S.bigHalo.rotation.x = 0.9 * (1 - easeOut(t * 2)); S.bigHalo.stakes.set(() => 1 - clamp01(t / 0.5) ** 3); },
};
// D: her cloth for a body, her masks for a face.
const D = {
  ...A,
  circle(S, x, z, r) { const g = new THREE.Group(), d = disc(r); g.add(d); g.d = d; g.m = Array.from({ length: 6 }, () => { const m = mask(0, 1); g.add(m); return m; }); g.position.set(x, 0, z); g.r = r; return g; },
  circleK(S, g, k) { A.circleK(S, g.d, k); g.m.forEach((m, i) => { const a = (i / 6) * TAU + k * 1.3, r = g.r * mix(0.95, 0.76, k * k), up = easeOut3(clamp01(k * 1.8 - i * 0.05)); m.position.set(Math.cos(a) * r, -0.4 + 1.25 * up, Math.sin(a) * r); m.size(0.5 + 0.45 * up); m.visible = up > 0.02; U(m).uEyes.value = ss(0.4, 0.8, k); U(m).uYaw.value = Math.cos(a) * -0.7; }); },
  circleBurst(S, g, x, z, r) { const ms = g.m; g.remove(g.d); g.d.position.set(x, 0.05, z); A.circleBurst(S, g.d, x, z, r); K.fade(g, 0.42, (k) => ms.forEach((m, i) => { const a = (i / 6) * TAU + 1.3 + k * 2.4, q = easeOut(k * 1.5); m.position.set(Math.cos(a) * r * 0.76 * (1 - q), 0.85 + 1.9 * q, Math.sin(a) * r * 0.76 * (1 - q)); U(m).uA.value = 1 - k ** 3; U(m).uEyes.value = 1.6; })); },
  dread(x, z, r) { front(x, z, r, 0.5); rags(V(x, 1, z), 10, 7); for (let i = 0; i < 8; i++) { const m = mask(0, 0.9), s = cloth(8, 1.6), a = (i / 8) * TAU + 0.2, q = (k) => 0.5 + (r - 0.4) * easeOut(k * 1.15); K.fade(m, 0.62, (k) => { m.position.set(x + Math.cos(a) * q(k), 1.05 + 0.2 * Math.sin(k * 5), z + Math.sin(a) * q(k)); m.size(0.5 + 0.6 * easeOut(k * 1.5)); U(m).uA.value = 1 - k ** 4; U(m).uEyes.value = 1.5; U(m).uYaw.value = Math.cos(a) * 0.6; });
      K.fade(s.mesh, 0.62, (k) => { s.set(Array.from({ length: 9 }, (_, j) => { const e = Math.max(0.15, q(k) - j * 0.2), b = a - j * 0.045; return V(x + Math.cos(b) * e, 0.95 + 0.12 * Math.sin(j * 1.1 - k * 16 + i), z + Math.sin(b) * e); }), (u) => 0.5 * (1 - 0.35 * u), (u) => Math.sin(u * 4 - k * 9) * 0.5, 0.4); U(s.mesh).uDis.value = k < 0.5 ? 0 : (k - 0.5) * 1.6; }); } K.flare(x, 1.2, z, 2.6, 0.15, "#ffe9b0"); },
  ultInit(S) { A.ultInit(S); S.giant = K.hold(ghost(4.6, 0)); S.giant.renderOrder = 8; S.gt = [0, 1, 2].map(() => K.hold2(cloth(20, 1.3))); },
  ultCast(S, k) { A.ultCast(S, k); S.wrap.forEach((w) => (w.mesh.visible = false)); giant(S, K.hero.position, 0.6 + 2.7 * smooth(k), 1.6 + 3 * smooth(k), clamp01(k * 1.5), ss(0.86, 1, k), 0.5); },
  ultBurst(S) { const p = K.hero.position; A.ultBurst(S); for (let i = 0; i < 12; i++) { const m = mask(0, 1), a = (i / 12) * TAU + 0.1; K.fade(m, 0.8, (k) => { const q = 0.8 + 5 * easeOut(k * 1.1); m.position.set(p.x + Math.cos(a) * q, 1.35, p.z + Math.sin(a) * q); m.size(0.7 + 0.5 * easeOut(k)); U(m).uA.value = 1 - k ** 4; U(m).uYaw.value = Math.cos(a) * 0.6; }); } },
  ultAfter(S, t) { A.ultAfter(S, t); const k = clamp01(t / 0.9); giant(S, K.hero.position, 3.3 + k * 0.7, 4.6 + 1.4 * easeOut(t * 5) - k * 0.4, 1 - smooth(clamp01((t - 0.35) / 0.7)), 1, 0.5); },
};
K.hold2 = (s) => { K.hold(s.mesh); return s; };
// A crown of stakes thrust out round a point.
function crown(x, z, r, y, n, dur) { const s = new Stakes(Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, d = V(Math.cos(a), y ? 0.25 : 0.7, Math.sin(a)).normalize(); return { p: V(x + d.x * 0.25, y, z + d.z * 0.25), dir: d, h: r * rand(0.8, 1.2), w: 0.13 * (0.6 + r) }; })); K.fade(s.mesh, dur, (k) => { s.set(() => easeOut3(k * 4) * (1 - smooth(clamp01((k - 0.45) / 0.55)))); U(s.mesh).uHeat.value = 1.8; }); }

// ==================================================================================================
// The scenes, the same for all three.
// ==================================================================================================
const T = { shot: 0.55, send: 1.15, sit: 1.65, circle: 2.35, burst: 3.0, walk: [3.35, 4.25], dread: 4.4, flee: 5.2, yank: 6.0, home: 6.35, blink: 7.0 };
const NEAR = V(0.4, 0, 0.9), FAR = K.FOE.clone().setZ(-3.2), FLED = V(1.6, 0, -2.6);
// The stand-in wears her skirt, so that the eye finds her.
function skirt() { const g = new THREE.CylinderGeometry(0.4, 0.62, 0.85, 40, 1, true); const m = K.hold(new THREE.Mesh(g, mk(STRIP_VERT, `varying vec2 vUv; varying vec3 vN; void main(){ float l=0.45+0.7*sat(dot(normalize(vN),normalize(vec3(-0.4,0.7,0.5)))); paint(weave(vUv.x*5.0,vUv.y,1.0)*l,1.0,0.0); }`))); m.material.depthWrite = true; return m; }
const wear = (m) => { m.visible = K.hero.visible; m.position.copy(K.hero.position).y += 0.55; m.rotation.y = K.hero.rotation.y; };
function fightScene(L) {
  let S;
  const foeAt = (t) => { if (t < T.walk[0]) return FAR.clone(); if (t < T.walk[1]) return FAR.clone().lerp(NEAR, step01(t, ...T.walk)); if (t < T.dread) return NEAR.clone(); if (t < T.flee) return NEAR.clone().lerp(FLED, step01(t, T.dread, T.flee)); const y = easeOut(step01(t, T.yank, T.yank + 0.3)); return FLED.clone().add(V(-3.4 * y, 0, 0.6 * y)); };
  const left = () => K.hero.position.clone().add(V(-0.5, 1.25, -0.25));
  return {
    init() { S = this.S = { dir: V(0, 0, -1) }; S.mask = K.hold(mask(L.mode, 0.95)); L.init(S); S.shell = K.hold(cowrie(1.25)); S.skirt = skirt(); S.circle = null; },
    restart() { S.shotSim && (S.shotSim.fresh = true); S.tails.forEach((t) => (t.fresh = true)); if (S.circle) { K.scene.remove(S.circle); S.circle = null; } K.hero.visible = true; },
    frame(t, dt, ev) {
      const foe = foeAt(t); K.foe.position.x = foe.x; K.foe.position.z = foe.z; K.face(K.foe, t > T.dread && t < T.flee ? FLED : K.hero.position);
      // Shroud: gone from where she stood, there a moment after.
      K.hero.visible = !(t > T.blink && t < T.blink + 0.16); if (t >= T.blink + 0.08) K.hero.position.set(3.6, 0, 2.2);
      K.face(K.hero, foe);
      if (ev(T.blink - 0.02)) L.shroud(K.HOME, false); if (ev(T.blink + 0.12)) L.shroud(V(3.6, 0, 2.2), true);
      // Cowrie.
      const from = K.hand(K.hero), to = V(FAR.x, 1.2, FAR.z), q = (t - T.shot) / (from.distanceTo(to) / 34), on = q >= 0 && q < 1; const p = from.clone().lerp(to, clamp01(q)); S.dir.copy(to).sub(from).normalize();
      S.shell.visible = on || (t > T.shot - 0.25 && t < T.shot); S.shell.position.copy(on ? p : from); S.shell.rotation.set(0, K.time * 14, K.time * 9); L.shot(S, p, on, dt); if (ev(T.shot + from.distanceTo(to) / 34)) { L.hit(to.clone().setZ(to.z + 0.4)); K.hop(0.12); }
      // The Spirit: in the hand, sent, on the back of its host, torn off and home.
      const seat = foe.clone().add(V(0.42, 2.15 + 0.07 * Math.sin(K.time * 3), -0.1)); let sp, k = 1;
      if (t < T.send) { sp = left(); k = 0.5; } else if (t < T.sit) { const u = step01(t, T.send, T.sit); sp = left().lerp(seat, u).add(V(0, Math.sin(Math.PI * u) * 0.8, 0)); k = mix(0.5, 1, easeOut3(u * 2)); } else if (t < T.yank + 0.12) sp = seat; else { const u = step01(t, T.yank + 0.12, T.home + 0.15); sp = seat.lerp(left(), smooth(u)); k = mix(1, 0.5, u); }
      if (t > T.blink - 0.05 && t < T.blink + 0.18) k = 0.01;
      S.mask.position.copy(sp); S.mask.size(0.95 * k * (t > T.yank - 0.4 && t < T.yank + 0.2 ? 1.3 : 1)); U(S.mask).uTilt.value = Math.sin(K.time * 2.2) * 0.1; U(S.mask).uYaw.value = Math.sin(K.time * 1.4) * 0.3; L.spirit(S, sp, k, dt);
      if (ev(T.sit)) { burst(sp, 18, 3.5, TEALP, HOTP); K.flare(sp.x, sp.y, sp.z, 1.5, 0.2, "#7ff6f4"); }
      const tight = step01(t, T.yank - 0.5, T.yank - 0.05); L.leash(S, left(), sp.clone().add(V(0, -0.2, 0)), tight, t > T.send + 0.05 && t < T.home); if (ev(T.yank)) { L.hit(foe.clone().setY(1.2)); K.flare(foe.x, 1.4, foe.z, 2.4, 0.16, "#ffe9b0"); }
      // Mask Circle.
      if (ev(T.circle)) { S.circle = L.circle(S, FAR.x, FAR.z, 2.8); K.hold(S.circle); } if (S.circle && t < T.burst) L.circleK(S, S.circle, step01(t, T.circle, T.burst)); if (ev(T.burst) && S.circle) { const c = S.circle; S.circle = null; L.circleBurst(S, c, FAR.x, FAR.z, 2.8); K.hop(0.18); }
      wear(S.skirt);
      // Dread and its shield.
      if (ev(T.dread)) { L.dread(K.HOME.x, K.HOME.z, 3.5); K.hop(0.2); } L.ward(S, K.hero.position, t < T.dread || !K.hero.visible ? 0 : Math.min(1, (t - T.dread) * 6) * (1 - step01(t, T.dread + 2.3, T.dread + 2.5)));
    },
  };
}
const U0 = 0.4, U1 = 1.4;
function ultScene(L) {
  let S; const FOES = [V(1.4, 0, -0.6), V(-2.6, 0, 1.2)];
  return {
    init() { S = this.S = {}; L.ultInit(S); S.skirt = skirt(); S.two = K.hold(K.figure(0x7d6a5c, 0xff4d3d)); S.marks = FOES.map(() => K.hold(mask(L.mode, 0.95))); S.tele = K.hold(K.telegraph(0, 4, 6)); },
    restart() { [S.big, S.f].forEach((m) => m && (U(m).uA.value = 1)); },
    frame(t, dt, ev) {
      K.foe.position.copy(FOES[0]); S.two.position.copy(FOES[1]); K.face(K.foe, K.HOME); K.face(S.two, K.HOME);
      const cast = step01(t, U0, U1); S.tele.visible = t > U0 && t < U1; S.tele.setFill(cast); if (t < U1) L.ultCast(S, Math.max(0.001, cast)); else L.ultAfter(S, t - U1); K.hero.position.y = t < U1 ? 0.35 * smooth(cast) : 0.35 * (1 - step01(t, U1, U1 + 0.15));
      wear(S.skirt); if (ev(U1)) { L.ultBurst(S); K.hop(0.25); }
      // A mask settles on every enemy caught, and stays for the weaken.
      S.marks.forEach((m, i) => { const w = U1 + 0.12 + FOES[i].distanceTo(K.HOME) / 14, k = step01(t, w, w + 0.18); m.visible = k > 0; m.position.copy(FOES[i]).add(V(0, mix(3.4, 2.35, easeOut3(k)) + 0.06 * Math.sin(K.time * 3 + i), 0.1)); m.size(mix(1.9, 1.05, easeOut3(k))); U(m).uA.value = k * (1 - step01(t, 4, 4.3)); U(m).uTilt.value = Math.sin(K.time * 2 + i) * 0.1; });
    },
  };
}
const FCAM = { pos: [2.7, 7.4, 10.2], look: [0.5, 0.5, 1.3] }, UCAM = { pos: [0, 12.2, 15.2], look: [0, 0.9, 3.1] };
const FT = "LMB 0,25 с, 34 м/с · R 20 м/с, 6 с · E 0,3 + 0,65 с, радиус 2,8 м · Q радиус 3,5 м, щит 2,5 с · R ещё раз 0,5 с, рывок 3,5 м · Space 0,2 с", UT = "Замах 1 с, радиус 6 м. Враги: weaken 4 с, silence 2 с";
const NOW = "Плоские бирюзовые кольца и частицы, маски только на полу под E";
const fight = (L, letter, name, neu, summary, cost) => ({ name: `${letter} · ${name}: бой`, short: `${letter} · ${name}`, slot: "бой", key: "Cowrie → Spirit → Mask Circle → Dread → рывок → Shroud", how: "code", loop: 8.2, cam: FCAM, now: NOW, neu, time: FT, parts: "Свои шейдеры, без текстур", cost, summary, ...fightScene(L) });
const ult = (L, letter, name, neu, summary, cost) => ({ name: `${letter} · ${name}: Masquerade`, short: `${letter} · ${name}`, slot: "ульта", key: "X · Masquerade", how: "code", loop: 4.6, cam: UCAM, now: "Два кольца на полу и частицы", neu, time: UT, parts: "Свои шейдеры, без текстур", cost, summary, ...ultScene(L) });
K.kit("efua", {
  name: "Efua", body: "#4b5573", pal: PAL,
  note: "Варианты того, из чего сделана её магия. Сцена и тайминги у всех одинаковые, меняется только материал. Выбирается один язык на весь набор. Фигуры здесь заглушки, Spirit Rush появится вместе с полным набором.",
  takes: {
    clothFight: fight(A, "A", "Ткань", "Магия это её ткань: бирюза с подсолнечным зигзагом. Дух летит резной маской на двух полотнищах, поводок это лента, круг разворачивается полотном на полу и схлопывается вокруг врага, Dread хлещет подолом во все стороны, щит обвивает её лентами, в Shroud она закручивается в ткань. Исчезая, ткань рвётся и тлеет по краю.", "Живые полотнища с её узором, лоскуты", "Средняя: сетки ткани считаются каждый кадр, но их мало"),
    clothUlt: ult(A, "A", "Ткань", "Ленты поднимаются вокруг неё спиралью, затем подол раскрывается полотном на все 6 метров с волной по краю. На каждого пойманного садится маска.", "Полотно с узором на весь радиус", "Одна большая плоскость и одна лента"),
    ghostFight: fight(B, "B", "Духи", "Магия это маски, которых она держит в страхе: лица из бирюзового тумана с горящими прорезями глаз. Из круга поднимаются шесть лиц, открывают глаза и сходятся на враге. Dread выпускает лица во все стороны, щит это три лица, что кружат вокруг неё. Поводок из дыма с бегущими огоньками.", "Призрачные лица с дымом вместо тела", "Средняя: полупрозрачные слои, до 9 лиц сразу"),
    ghostUlt: ult(B, "B", "Духи", "За её спиной встаёт огромная маска с закрытыми глазами. В момент удара глаза вспыхивают, и толпа лиц разлетается на 6 метров.", "Гигантская маска открывает глаза", "Самая дорогая заливка из трёх"),
    sunFight: fight(C, "C", "Чёрное солнце", "Магия это её нимб: эбеновые шипы и чёрный диск с горящим краем. Круг это нимб на полу шипами внутрь, на ударе шипы пробивают пол. Dread выстреливает шипами наружу, щит это нимб вокруг пояса, поводок это её коса, в Shroud она уходит в чёрный диск.", "Чёрные шипы и затмение", "Низкая: шипы одним вызовом"),
    sunUlt: ult(C, "C", "Чёрное солнце", "Нимб поднимается над ней и растёт, затем падает на пол затмением на 6 метров, и по нему волной встают шипы.", "Затмение и волна шипов", "Низкая"),
    mixFight: fight(D, "D", "Смесь", "Ткань из A как тело магии, резные маски из B как её лица. Из полотна на полу поднимаются шесть масок и сходятся на враге, Dread выпускает маски на лентах во все стороны, щит и поводок тканевые.", "Полотно и маски вместе", "Как A, плюс до 8 масок"),
    mixUlt: ult(D, "D", "Смесь", "За спиной встаёт призрачная маска на лентах ткани. Глаза вспыхивают, полотно раскрывается на 6 метров, маски разлетаются к его краю.", "Гигантская маска и полотно", "Самая дорогая, но живёт около секунды"),
  },
});
})();
