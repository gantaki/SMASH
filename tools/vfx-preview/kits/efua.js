// Efua (id efua): a spirit sorceress. «Духи», the owner's pick of 23 December 2026 out of four (cloth, spirits, a black sun,
// cloth with masks: this file's first version in git): her magic is the masks she keeps, seen through, in turquoise fire.
// The masks are hers, not masks in general: the Spirit is the R icon's face, the small ones hang on her belt in the
// portrait, Masquerade raises its own icon's. The owner's notes on the first round: smaller, see-through, like her mask.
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
// uKind 0: one of the small spirits she keeps (the plain masks on her belt). 1: the Spirit (the R icon: a broad brow, a
// pointed chin, slanted eyes, an arch of cowrie with a column at the middle). 2: Masquerade's (its icon: ebony, a golden
// crown of rays and horns, turquoise stripes on the cheeks). All see-through: what carries the face is light on its edges.
const EXT = 1.75; // the sheet reaches this far past the middle, in half faces: flames, shells and rays go past the face
const MASK_VERT = `varying vec2 q; uniform vec2 uSize; uniform float uYaw,uTilt;
void main(){ q=(uv-0.5)*${(2 * EXT).toFixed(2)}; vec4 o=modelViewMatrix*vec4(0.0,0.0,0.0,1.0); vec2 p=q*uSize*0.5;
  float c=cos(uTilt),s=sin(uTilt); p.x*=cos(uYaw); p=mat2(c,s,-s,c)*p; gl_Position=projectionMatrix*(o+vec4(p,sin(uYaw)*p.x*0.6,0.0)); }`;
const MASK_FRAG = `varying vec2 q; uniform float uKind,uEyes,uOp,uFlame; uniform vec3 uLit,uShade;
float seg(vec2 p,vec2 a,vec2 b){ vec2 d=b-a; return length(p-a-d*sat(dot(p-a,d)/dot(d,d))); }
// The outline: a round brow, then jaws drawn in to a narrow chin.
float face(vec2 p){ float y=p.y-0.18; if(y>0.0) return (length(vec2(p.x/0.74,y/0.80))-1.0)*0.76; float t=-y/1.18; float b=0.74*(1.0-pow(min(t,1.0),2.1)); float sl=0.74*2.1*pow(min(t,1.0),1.1)/1.18; return (abs(p.x)-b)/sqrt(1.0+sl*sl)+max(0.0,t-1.0); }
vec2 eyeUV(vec2 p){ vec2 a=vec2(abs(p.x)-0.315,p.y-0.035); return vec2(a.x*0.966+a.y*0.259,-a.x*0.259+a.y*0.966); }
float slit(vec2 p){ vec2 a=eyeUV(p); float u=a.x/0.205; float top=0.088*(1.0-u*u),low=-0.050*(1.0-u*u); return max(a.y-top,low-a.y)+step(1.0,abs(u))*(abs(u)-1.0)*0.205; }
float browL(vec2 p){ float x=abs(p.x); float y=0.285-1.75*(x-0.36)*(x-0.36); return abs(p.y-y)+max(0.0,x-0.66)*2.0+max(0.0,0.075-x)*2.0; }
float noseW(float y){ return mix(0.115,0.052,ss(-0.42,0.05,y)); }
float hollow(vec2 p){ vec2 a=vec2(abs(p.x),p.y),n=normalize(vec2(0.52,-0.40)); float s=dot(a-vec2(0.17,-0.70),n); return ss(-0.01,0.03,s)*exp(-max(s,0.0)*2.6)*ss(-0.98,-0.62,p.y)*(1.0-ss(-0.24,-0.10,p.y-(a.x-0.45)*0.35)); }
float relief(vec2 p){ float d=face(p); float h=0.62*sqrt(sat(-d*1.5)); h+=0.07*(1.0-ss(0.0,0.075,browL(p))); float w=noseW(p.y); h+=0.20*(1.0-ss(w*0.35,w*1.25,abs(p.x)))*ss(-0.47,-0.40,p.y)*(1.0-ss(0.10,0.34,p.y));
  float under=(1.0-ss(0.0,0.2,browL(p)))*step(p.y,0.30)*0.05; h-=under+0.10*(1.0-ss(-0.02,0.06,slit(p)))+0.13*hollow(p); return h; }
// Cowrie: a column of three at the middle (the first stands over the crown), an arch of three to each side.
float shellD(vec2 p,vec2 c,float a,vec2 r,inout float cut,float best){ vec2 v=p-c; float k=cos(a),s=sin(a); v=vec2(k*v.x+s*v.y,-s*v.x+k*v.y)/r; float l=(length(v)-1.0)*min(r.x,r.y); if(l<best){ cut=max(abs(v.y+0.07*sin(v.x*13.0))*1.0,(abs(v.x)-0.80)*1.4); return l; } return best; }
float cowries(vec2 p,out float cut){ cut=9.0; float d=9.0; vec2 a=vec2(abs(p.x),p.y); d=shellD(a,vec2(0.66,0.385),-0.95,vec2(0.115,0.082),cut,d); d=shellD(a,vec2(0.475,0.525),-0.50,vec2(0.135,0.092),cut,d); d=shellD(a,vec2(0.235,0.605),-0.18,vec2(0.135,0.095),cut,d);
  d=shellD(p,vec2(0.0,0.385),1.5708,vec2(0.135,0.092),cut,d); d=shellD(p,vec2(0.0,0.655),1.5708,vec2(0.160,0.108),cut,d); d=shellD(p,vec2(0.0,0.975),1.5708,vec2(0.165,0.112),cut,d); return d; }
void main(){ float d=face(q); float aa=max(fwidth(d),0.002)*1.2; float body=1.0-ss(-aa,aa,d); float s=slit(q); float sa=max(fwidth(s),0.002)*1.2; float eye=(1.0-ss(-sa,sa,s))*body;
  float lw=max(fwidth(q.y)*1.1,0.016); // no line thinner than a pixel, or a small mask loses its face
  float fine=pow(0.016/lw,0.7); // ...and the wider it has to be, the fainter, or a small mask is all line
  vec2 h=vec2(0.014,0.0); vec3 n=normalize(vec3(relief(q-h)-relief(q+h),relief(q-h.yx)-relief(q+h.yx),0.062)); vec3 L=normalize(vec3(-0.42,0.72,0.55)); float dif=sat(dot(n,L)); float spec=pow(sat(dot(reflect(-L,n),vec3(0.0,0.0,1.0))),18.0);
  float w=noseW(q.y); float inY=ss(-0.44,-0.38,q.y)*(1.0-ss(0.02,0.16,q.y)); float noseLine=exp(-pow((abs(q.x)-w)/lw,2.0))*inY; float browLine=1.0-ss(lw*0.6,lw*1.8,browL(q)); float rim=exp(-pow((d+0.055)/(lw*1.3),2.0))*body;
  float nost=(1.0-ss(0.0,0.02,abs(q.x)-0.115*(1.0-ss(-0.47,-0.36,-0.83-q.y)*0.0)*sat((q.y+0.50)/0.10)))*ss(-0.50,-0.47,q.y)*(1.0-ss(-0.41,-0.39,q.y)); float hol=hollow(q)*body; float sock=exp(-max(s,0.0)*16.0)*body*(1.0-eye);
  float dark=sat(hol*1.1+nost+sock*0.75);
  // Flames up both sides, as the icon draws them: tongues that leave the cheeks and curl over the brow.
  float up=q.y+0.95; float fx=abs(q.x); float fn=fbm(vec3(q.x*2.6,q.y*2.1-uTime*2.1,uSeed)),fm=noise(vec3(fx*5.0,q.y*3.6-uTime*3.4,uSeed+9.0)); float fl=0.0;
  { float dd=max(d,0.0); float reach=0.16+0.34*ss(0.0,0.8,up)*(1.0-ss(1.0,2.1,up)); float tongue=0.62*fn+0.38*fm; fl=ss(0.0,0.30,tongue*1.55-0.22-dd/reach)*ss(-0.25,0.2,up); }
  float flCore=ss(0.55,1.0,fl)*ss(0.42,0.72,fm);
  float cut=9.0,shell=0.0,sd=9.0; vec3 c; float op,gain;
  if(uKind<1.5){
    c=mix(uShade,uLit,0.18+0.95*dif); c=mix(c,uShade*0.35,dark); float edge=exp(d*9.0)*body;
    op=body*(uOp+0.30*edge+0.42*dark+0.14*(1.0-dif)); gain=(rim*0.22+browLine*0.18+noseLine*0.16+spec*0.25)*body*(1.0-dark)*fine;
    c=mix(c,uLit*1.15,sat(rim+browLine+noseLine)*body*0.55*fine); op=max(op,body*sat(rim*0.8+browLine*0.6+noseLine*0.5)*0.75);
    if(uKind>0.5){ sd=cowries(q,cut); float ca=max(fwidth(sd),0.002)*1.2; shell=1.0-ss(-ca,ca,sd); float ring=(1.0-ss(0.0,0.03+lw,sd))*(1.0-shell); c=mix(c,uShade*0.3,ring*0.7); op=max(op,ring*0.45);
      vec3 sc=uIvory*(0.72+0.4*sat(0.5+sd*-7.0)); sc=mix(sc,vec3(0.10,0.05,0.03),(1.0-ss(0.12,0.24,cut))*(0.35+0.65*fine)); c=mix(c,sc,shell); op=mix(op,min(1.0,uOp+0.42),shell); gain=mix(gain,0.10,shell); }
    float fa=fl*(1.0-body)*(1.0-shell)*uFlame; vec3 fc=mix(uDeep*0.7,uTeal,ss(0.1,0.85,fl)); fc=mix(fc,mix(uTeal,uHot,0.28),flCore); c=mix(c,fc,fa); op=max(op,fa*0.74); gain+=fa*0.10*flCore;
    float halo=exp(-max(s,0.0)*max(s,0.0)*150.0); c=mix(c,mix(uTeal*1.3,uHot,ss(0.0,0.05,-s)),eye*uEyes); c=mix(c,vec3(0.02,0.015,0.02),eye*(1.0-sat(uEyes))); op=max(op,eye*0.9); gain=mix(gain,0.0,eye)+(eye*0.7)*uEyes;
    paint(c,op,gain); gl_FragColor.rgb+=uTeal*halo*body*(1.0-eye)*0.42*uEyes*uA;
  } else {
    // Masquerade: ebony and gold.
    float r=length(q-vec2(0.0,0.30)),a=atan(q.x,q.y-0.30); vec3 gold=mix(vec3(0.30,0.13,0.004),uSun*0.92,0.2+0.75*dif);
    float k=a/6.2831853*18.0,cell=floor(k+0.5),f=abs(fract(k+0.5)-0.5)*2.0; float lng=mix(1.36,1.08,mod(cell,2.0)); float arc=1.0-ss(2.15,2.35,abs(a)); float wd=0.62*(lng-r)/(lng-0.70); float ray=(1.0-ss(-0.03,0.05,f-wd))*step(0.0,d)*step(r,lng)*arc; float facet=mix(0.62,1.0,step(0.0,(k-cell)));
    float horn=9.0; { vec2 b=vec2(fx,q.y),o=vec2(0.66,0.40); for(int i=1;i<=6;i++){ float t=float(i)/6.0; vec2 e=vec2(0.66+0.50*t-0.10*t*t*t,0.40-0.16*sin(t*2.6)*(1.0-t)+0.50*t*t*t); vec2 v=e-o; float hh=sat(dot(b-o,v)/dot(v,v)); horn=min(horn,length(b-o-v*hh)-0.082*(1.0-(t-1.0/6.0+hh/6.0)*0.94)); o=e; } horn=(1.0-ss(-0.008,0.012,horn))*step(0.0,d+0.02); }
    c=mix(vec3(0.008,0.010,0.018),vec3(0.10,0.13,0.20),dif)+vec3(0.35,0.55,0.75)*spec*0.6; float edge=exp(d*7.0)*body; op=body*(uOp+0.25*edge+0.2*dark); gain=(rim*0.22+spec*0.25)*body; c=mix(c,uTeal,edge*0.35);
    // Three bands over the brow, risen toward the middle, and the stone there.
    float g=0.0; for(int i=0;i<3;i++){ float y0=0.47+0.115*float(i); float yy=y0+0.13*(1.0-ss(0.0,0.6,fx))-0.12*fx*fx; g=max(g,1.0-ss(0.028,0.028+lw,abs(q.y-yy))); } g*=body; g=max(g,(1.0-ss(lw,lw*2.2,browL(q)))*body);
    float gem=1.0-ss(-0.01,0.01,length((q-vec2(0.0,0.80))/vec2(0.115,0.175))-1.0); float drop=1.0-ss(0.0,0.1,min(length((q-vec2(0.0,0.555))/0.062),length((q-vec2(0.0,0.43))/0.045))-1.0); float slot=(1.0-ss(0.16,0.3,abs(q.x)/0.115))*gem*ss(1.0,0.6,abs(q.y-0.80)/0.175);
    float gp=sat(max(max(g,max(ray,horn)),max(gem,drop))); c=mix(c,gold*mix(1.0,facet,ray*(1.0-horn)),gp); c=mix(c,vec3(0.02),slot); op=mix(op,min(1.0,uOp+0.36),gp); gain=mix(gain,0.05,gp);
    // Turquoise chevrons on the cheeks.
    float st=0.0; for(int i=0;i<2;i++){ float o=0.165*float(i); vec2 b=vec2(fx,q.y),k0=vec2(0.64-o*0.55,-0.06-o*0.55),k1=vec2(0.40-o*0.10,-0.24-o*0.62)+vec2(o*0.55,0.0),k2=vec2(0.36+o*0.42,-0.62+o*0.5); st=max(st,1.0-ss(0.022,0.022+lw*0.7,min(seg(b,k0,k1),seg(b,k1,k2)))); } st*=body*step(0.13,fx); c=mix(c,uTeal,st); op=max(op,st*0.75); gain+=st*0.10;
    // Lips.
    float lip=(1.0-ss(0.0,0.012+lw,abs(q.y+0.665)-0.055*(1.0-pow(fx/0.20,2.0))))*step(fx,0.20); c=mix(c,vec3(0.09,0.11,0.17)*(0.7+dif),lip*0.8); op=max(op,lip*0.6); c=mix(c,vec3(0.005),(1.0-ss(0.0,lw,abs(q.y+0.665-0.012*cos(fx*22.0))))*step(fx,0.18)*0.8);
    float mist=fl*(1.0-body)*(1.0-gp)*uFlame*0.7; c=mix(c,mix(uDeep,uTeal,fl),mist); op=max(op,mist*0.5); gain+=mist*0.12;
    float halo=exp(-max(s,0.0)*max(s,0.0)*110.0); c=mix(c,uHot,eye*uEyes); c=mix(c,vec3(0.0),eye*(1.0-sat(uEyes))); op=max(op,eye*0.9); gain=mix(gain,0.0,eye)+eye*uEyes*0.9; paint(c,op,gain); gl_FragColor.rgb+=uTeal*halo*body*(1.0-eye)*0.5*uEyes*uA;
  } }`;
const quad = new THREE.PlaneGeometry(1, 1); quad.shared = true;
// size: the face's height in metres; op: how much of the floor the face covers (0.4: more than half of the floor shows through; the edges and the hollows hold the face).
function mask(kind = 0, size = 0.8, { op = 0.4, order = 7 } = {}) {
  const m = new THREE.Mesh(quad, mk(MASK_VERT, MASK_FRAG, { uKind: { value: kind }, uEyes: { value: 1 }, uOp: { value: op }, uFlame: { value: 1 }, uSize: { value: new THREE.Vector2(size, size) }, uYaw: { value: 0 }, uTilt: { value: 0 }, uLit: { value: K.col("#ff8a14") }, uShade: { value: K.col("#8f3204") } }));
  m.frustumCulled = false; m.renderOrder = order; m.size = (s) => U(m).uSize.value.set(s, s); return m;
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
const MIST_FRAG = `varying vec3 vL; uniform float uK,uR; void main(){ vec2 p=vL.xz; float r=length(p),a=atan(p.y,p.x); float tw=a+(1.0-r)*2.6*uK+uTime*0.5; vec2 s=vec2(cos(tw),sin(tw))*r;
  float n=fbm(vec3(s*2.6,uTime*0.35+uSeed)),m=fbm(vec3(s*5.5+4.0,uTime*0.5)); float in1=1.0-ss(0.86,1.0,r+(n-0.5)*0.12); float ridge=pow(1.0-abs(n*2.0-1.0),5.0); float rim=exp(-pow((r-1.0)*uR*9.0,2.0));
  float close=exp(-pow((r-mix(1.0,0.12,uK))*uR*5.5,2.0)); vec3 c=mix(uInk*0.6+uDeep*0.25,uDeep,m); c=mix(c,uTeal,ridge*0.8); c=mix(c,uHot,sat(rim*0.6+close*0.7)); paint(c,in1*(0.62+0.25*uK)+rim*0.8,rim*0.3+close*0.3*in1+ridge*in1*0.25); }`;
const FRONT_FRAG = `varying vec3 vL; uniform float uK; void main(){ vec2 p=vL.xz; float r=length(p); vec2 d=p/max(r,0.001); float n=fbm(vec3(d*3.2,uTime*1.2+uSeed)); float f=uK; float x=r-f-(n-0.5)*0.1;
  float lead=exp(-pow(x*mix(9.0,20.0,uK),2.0)); float tail=x<0.0?exp(x*mix(3.0,7.0,uK))*ss(0.0,0.2,r)*(0.4+n):0.0; float a=1.0-uK*uK*uK; vec3 c=mix(uDeep,uTeal,tail+lead); c=mix(c,uHot,lead*lead*0.75); paint(c,(tail*0.55+lead*0.8)*a,(lead*0.4+tail*0.15)*a); }`;
const mist = (r) => flat(MIST_FRAG, r, { uR: { value: r } });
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
const SIZE = { spirit: 0.88, hand: 0.45, ring: 0.78, dread: 0.78, terror: 0.9, ward: 0.52, blink: 1.05, giant: 3.3, crowd: 0.76, mark: 0.7 };
const tint = (m, a, b) => { U(m).uTeal.value.set(a); U(m).uDeep.value.set(b); return m; };
const GOLD = [SUN, "#8a5a08"];
// The Spirit: her mask with two streams of smoke behind it.
class Spirit {
  constructor() { this.m = K.hold(mask(1, SIZE.spirit)); this.t = [new Tail(16, 1.5), new Tail(16, 1.15)]; this.s = this.t.map(() => { const s = smoke(16); K.hold(s.mesh); return s; }); }
  reset() { this.t.forEach((t) => (t.fresh = true)); }
  set(p, dt, { size = SIZE.spirit, a = 1, eyes = 1, tails = 1 } = {}) {
    const on = a > 0.01; this.m.visible = on; this.m.position.copy(p); this.m.size(size); const u = U(this.m); u.uA.value = a; u.uEyes.value = eyes; u.uTilt.value = Math.sin(K.time * 2.1) * 0.09; u.uYaw.value = Math.sin(K.time * 1.3) * 0.28;
    this.t.forEach((t, i) => { const pts = t.step(p.clone().add(V((i ? 0.13 : -0.13) * size, -0.22 * size, -0.02)), dt, { grav: -0.8, wind: 1.5 }); this.s[i].mesh.visible = on && tails > 0.01; this.s[i].set(pts, (v) => (0.46 - 0.28 * v) * size); U(this.s[i].mesh).uA.value = a * tails * 0.85; });
  }
}
// The leash of smoke between her hand and the Spirit, with sparks that run home along it.
class Leash {
  constructor() { this.s = smoke(36, 0.8); K.hold(this.s.mesh); this.b = Array.from({ length: 4 }, () => K.hold(K.sprite("#19d3da"))); }
  set(on, a, b, tight = 0, alpha = 0.75) { this.s.mesh.visible = on; this.b.forEach((x) => (x.visible = on)); if (!on) return; const p = leash(a, b, 36, tight, 0.26); this.s.set(p, () => mix(0.2, 0.42, tight)); U(this.s.mesh).uA.value = alpha + 0.25 * tight;
    this.b.forEach((x, i) => { const u = (K.time * (0.3 + tight * 1.4) + i / 4) % 1; x.position.copy(p[Math.floor((1 - u) * 36)]); x.scale.setScalar(0.32 * Math.sin(Math.PI * u) + 0.05); }); }
}
// What lies under a host: a small pool of her mist; sunflower under a friend.
const hostRing = (ally) => { const m = K.hold(mist(1.05)); if (ally) tint(m, ...GOLD); return m; };
// Faces let loose from a point: n of them out to r, a stream of smoke behind each.
function loose(x, z, r, n, size, dur, { y = 1, from = 0.45, gold = false, turn = 0.2 } = {}) {
  for (let i = 0; i < n; i++) { const m = mask(0, size), s = smoke(8), a = (i / n) * TAU + turn, q = (k) => from + (r - from) * easeOut(k * 1.15);
    K.fade(m, dur, (k) => { m.position.set(x + Math.cos(a) * q(k), y + 0.16 * Math.sin(k * 6 + i), z + Math.sin(a) * q(k)); m.size(size * (0.55 + 0.45 * easeOut(k * 1.8))); U(m).uA.value = 1 - k ** 3; U(m).uEyes.value = 1.3; U(m).uYaw.value = Math.cos(a) * 0.6; });
    K.fade(s.mesh, dur, (k) => { s.set(Array.from({ length: 9 }, (_, j) => { const e = Math.max(0.15, q(k) - j * 0.17), b = a - j * 0.05; return V(x + Math.cos(b) * e, y - 0.08, z + Math.sin(b) * e); }), (u) => size * 0.75 * (1 - u)); U(s.mesh).uA.value = (1 - k * k) * 0.8; if (gold) tint(s.mesh, ...GOLD); }); }
}
const spill = (p, n, spd, o) => burst(p, n, spd, HOTP, TEALP, o);

// Cowrie: the shell, a wisp of spirit behind it; a face looks out for a moment where it strikes.
class Shell {
  constructor() { this.m = K.hold(cowrie(1.2)); this.t = new Tail(10, 1.2); this.s = smoke(10, 1.2); K.hold(this.s.mesh); }
  set(on, p, dt, held = false) { this.m.visible = on || held; this.m.position.copy(p); this.m.rotation.set(0, K.time * 14, K.time * 9); this.s.mesh.visible = on; if (on) this.s.set(this.t.step(p, dt, { grav: 0, wind: 0.4 }), (u) => 0.36 * (1 - 0.6 * u)); else this.t.fresh = true; }
}
function shellHit(p, fed) { const m = mask(0, 0.6); m.position.copy(p).add(V(0, 0.12, 0.25)); K.fade(m, 0.3, (k) => { m.size(0.4 + 0.3 * easeOut(k)); U(m).uA.value = 1 - k * k; }); spill(p, 14, 4.5); if (fed) { K.wave(p.x, p.z, 0.4, 1.5, 0.35, 0.22, 0.8, { pal: { ...PAL, main: SUN, deep: "#a8650a", yel: "#ffe08a" } }); burst(p, 12, 3, SUNP, TEALP, { vy: 2 }); } }
// Mask Circle: a pool of mist; six of the small spirits come up out of it, open their eyes and close in.
function circleMake(x, z, r) { const g = new THREE.Group(), f = mist(r); g.add(f); g.f = f; g.r = r; g.m = Array.from({ length: 6 }, () => { const m = mask(0, SIZE.ring); g.add(m); return m; }); g.position.set(x, 0, z); K.hold(g); return g; }
function circleGrow(g, k) { g.visible = true; U(g.f).uK.value = k; U(g.f).uA.value = clamp01(k * 6) * 0.85; g.m.forEach((m, i) => { const a = (i / 6) * TAU + 0.5 + k * 1.2, r = g.r * mix(0.92, 0.74, k * k), up = easeOut3(clamp01(k * 1.9 - i * 0.05)); m.position.set(Math.cos(a) * r, -0.3 + 1.05 * up, Math.sin(a) * r); m.size(SIZE.ring * (0.6 + 0.4 * up)); U(m).uA.value = up; U(m).uEyes.value = ss(0.4, 0.75, k); U(m).uYaw.value = Math.cos(a) * -0.7; }); }
function circleBlow(g, gold) { const { x, z } = g.position, r = g.r; K.fade(g, 0.5, (k) => { U(g.f).uA.value = 0.85 * (1 - k) ** 1.3; g.m.forEach((m, i) => { const a = (i / 6) * TAU + 1.7 + k * 2.8, q = easeOut(k * 1.5); m.position.set(Math.cos(a) * r * 0.74 * (1 - q), 0.75 + 1.7 * q, Math.sin(a) * r * 0.74 * (1 - q)); m.size(SIZE.ring * (1 + 0.25 * k)); U(m).uA.value = 1 - k ** 2.2; }); });
  front(x, z, r, 0.42); K.flare(x, 0.9, z, r * 1.1, 0.14, "#5fe9e6"); spill(V(x, 0.5, z), 34, 6, { vy: 3, size: 0.3 }); if (gold) { const f = front(x, z, r * 0.8, 0.5); tint(f, ...GOLD); burst(V(x, 0.8, z), 20, 4, SUNP, TEALP, { vy: 3 }); } }
// Dread: she lets them loose; her shield is three that stay by her.
function dread(x, z, r, ex) { front(x, z, r, 0.48); if (ex) K.after(0.12, () => {}, () => front(x, z, r, 0.45)); loose(x, z, r - 0.25, ex ? 12 : 8, ex ? SIZE.terror : SIZE.dread, 0.6); K.flare(x, 1.1, z, 2, 0.13, "#5fe9e6"); spill(V(x, 1, z), 20, 7); }
class Ward {
  constructor() { this.m = [0, 1, 2].map(() => K.hold(mask(0, SIZE.ward))); this.s = this.m.map(() => { const s = smoke(12); K.hold(s.mesh); return s; }); }
  set(p, a) { this.m.forEach((m, i) => { const g = (i / 3) * TAU + K.time * 2.5, at = (h) => V(p.x + Math.cos(h) * 0.95, 1.05 + 0.1 * Math.sin(K.time * 3 + i * 2), p.z + Math.sin(h) * 0.95); const on = a > 0.01; m.visible = this.s[i].mesh.visible = on; m.position.copy(at(g)); U(m).uA.value = a; U(m).uYaw.value = Math.cos(g) * 0.7; this.s[i].set(Array.from({ length: 13 }, (_, j) => at(g - j * 0.14)), (u) => 0.32 * (1 - u)); U(this.s[i].mesh).uA.value = a * 0.8; }); }
}
// Shroud: she goes out of her mask's eyes; smoke holds her shape a moment, and what is left behind clings to the floor.
function gone(p, r = 2.8, gold = false) { const f = mist(r); f.position.set(p.x, 0.05, p.z); K.fade(f, 1.2, (k) => { U(f).uK.value = 0.2 + 0.4 * k; U(f).uA.value = 0.6 * (1 - k) ** 1.4; f.scale.setScalar(r * (0.5 + 0.5 * easeOut(k * 5))); }); if (gold) tint(f, ...GOLD); const m = mask(0, SIZE.blink); K.fade(m, 0.42, (k) => { m.position.set(p.x, 1.35 + 0.9 * easeOut(k), p.z); m.size(SIZE.blink * (0.75 + 0.35 * k)); U(m).uA.value = 1 - k ** 1.6; U(m).uEyes.value = 1 - k; }); coil(p, false); }
function come(p) { const m = mask(0, SIZE.blink); K.fade(m, 0.4, (k) => { m.position.set(p.x, 1.95 - 0.3 * k, p.z + 0.1); m.size(SIZE.blink * (1.1 - 0.45 * k)); U(m).uA.value = (1 - k) ** 1.2; U(m).uEyes.value = 1.4; }); front(p.x, p.z, 1.3, 0.34); coil(p, true); spill(V(p.x, 1, p.z), 12, 2.6); }
function coil(p, inn) { for (let i = 0; i < 4; i++) { const s = smoke(12), o = (i / 4) * TAU; K.fade(s.mesh, 0.46, (k) => { s.set(Array.from({ length: 13 }, (_, j) => { const u = j / 12, b = o + u * 3 + k * 5 * (inn ? -1 : 1), r = (0.2 + 0.5 * u) * (inn ? 1 - 0.5 * k : 0.5 + k); return V(p.x + Math.cos(b) * r, 0.2 + (1 - u) * 1.8 * (inn ? 1 - 0.3 * k : 1) + (inn ? 0 : k), p.z + Math.sin(b) * r); }), () => 0.34 * (1 - k)); }); } }

// ---------- takes ----------
const hand = () => K.hero.position.clone().add(V(-0.45, 1.25, -0.25)); // the hand the mask lives in
const seat = (p) => p.clone().add(V(0.36, 1.95 + 0.06 * Math.sin(K.time * 3), -0.12));
const fly = (a, b, u, arc = 0.6) => a.clone().lerp(b, u).add(V(0, Math.sin(Math.PI * u) * arc, 0));
const put = (fig, p) => { fig.position.x = p.x; fig.position.z = p.z; };
const NOW = "Плоские бирюзовые кольца и частицы";
const base = { how: "code", parts: "Свои шейдеры, без текстур", now: NOW };

// The three faces, close.
const takeMasks = { ...base, name: "Маски", short: "Маски", slot: "крупно", key: "Из чего сделан набор", loop: 6, cam: { pos: [0, 5.2, 4.6], look: [0, 1.35, 0] },
  neu: "Слева Дух: лицо с иконки R, дуга ракушек, раскосые глаза, пламя по бокам. В центре малый дух: маска с её пояса, такие выходят из круга и Dread. Справа маска Masquerade с её иконки: чёрное дерево, золотая корона, бирюзовые полосы. Сквозь все три видно пол.", time: "Дух 0,9 м, малые 0,5–0,9 м, маска ульты 3,3 м (в первой версии было 1,2 и 4,6–6 м). Рост героя около 1,9 м", cost: "Одна плоскость на маску", summary: "Три маски крупно",
  init() { this.m = [[1, 1.45, -2.1], [0, 1.15, -0.15], [2, 1.75, 2.1]].map(([k, s, x]) => { const m = K.hold(mask(k, s)); m.position.set(x, 1.45, 0.6); return m; }); this.s = this.m.map(() => new Tail(16, 1.5)); this.w = this.m.slice(0, 2).map(() => [0, 1].map(() => { const s = smoke(16); K.hold(s.mesh); return s; })); this.tt = this.w.map(() => [new Tail(16, 1.3), new Tail(16, 1)]); },
  frame(t, dt) { K.hero.visible = K.foe.visible = false; this.m.forEach((m, i) => { m.position.y = (i === 2 ? 1.25 : 1.4) + 0.05 * Math.sin(K.time * 1.6 + i); U(m).uYaw.value = 0.4 * Math.sin(K.time * 0.9 + i); U(m).uTilt.value = 0.06 * Math.sin(K.time * 1.3 + i); }); this.w.forEach((w, i) => w.forEach((s, j) => { const p = this.m[i].position.clone().add(V((j ? 0.3 : -0.3) * (i ? 0.8 : 1), -0.4, -0.1)); s.set(this.tt[i][j].step(p, dt, { grav: 1.2, wind: 1.6 }), (u) => 0.42 * (1 - 0.6 * u)); })); } };

const takeCowrie = { ...base, name: "Cowrie", short: "Cowrie", slot: "ЛКМ", key: "ЛКМ · основная атака", loop: 3.2, cam: { pos: [2.4, 5, 7.6], look: [0.2, 0.8, 0] },
  neu: "Ракушка летит со шлейфом духа. На попадании на миг выглядывает лицо малого духа. Второй и третий бросок по врагу с Духом на спине: удар кормит Духа, вокруг подсолнечное кольцо.", time: "Замах 0,25 с, 34 м/с, 11 м", cost: "Низкая", summary: "Ракушка со шлейфом духа",
  init() { this.sh = new Shell(); this.sp = new Spirit(); this.r = hostRing(); this.sk = skirt(); }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { const foe = V(0.4, 0, -4); put(K.foe, foe); wear(this.sk); const host = t > 1.05 && t < 3; this.sp.set(seat(foe), dt, { a: ss(1.0, 1.2, t) * (1 - ss(2.95, 3.1, t)) }); this.r.visible = host; this.r.position.set(foe.x, 0.05, foe.z); U(this.r).uK.value = 0.4; U(this.r).uA.value = 0.6; const a = K.hand(K.hero), b = V(foe.x, 1.15, foe.z + 0.4), d = a.distanceTo(b) / 34; let on = false, held = false, p = a;
    for (const s of [0.3, 1.4, 2.0]) { const q = (t - s) / d; if (q >= 0 && q < 1) { on = true; p = a.clone().lerp(b, q); } if (t > s - 0.25 && t < s) held = true; if (ev(s + d)) { shellHit(b, s > 1); K.hop(0.12); } } this.sh.set(on, p, dt, held); } };

const takeRush = { ...base, name: "Spirit Rush", short: "Rush", slot: "ПКМ", key: "ПКМ · тяжёлый удар", loop: 4.4, cam: { pos: [2.6, 5.9, 8.4], look: [0, 0.7, 0] },
  neu: "Дух висит там, куда она его послала. На замахе глаза разгораются, он вытягивается в струю дыма, бьёт врага и садится ему на спину. Во второй половине Духа на поле нет, и он вылетает прямо из руки.", time: "Замах 0,5 с, 38 м/с, 12 м, толчок 1,8 м", cost: "Низкая", summary: "Дух бьёт и садится",
  init() { this.sp = new Spirit(); this.l = new Leash(); this.sk = skirt(); this.r = hostRing(); this.w = smoke(14, 1.3); K.hold(this.w.mesh); }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { wear(this.sk); const F0 = V(1.6, 0, -4), hang = V(-3.2, 1.7, -1.4); const two = t >= 2.4, t0 = two ? 2.9 : 0.8; const from = two ? hand() : hang, dir = V(F0.x, 0, F0.z).sub(from).setY(0).normalize(); const hit = t0 + from.clone().setY(0).distanceTo(F0) / 38; const foe = F0.clone().addScaledVector(dir, 1.8 * easeOut(step01(t, hit, hit + 0.18))); put(K.foe, foe); const cast = step01(t, t0 - 0.5, t0), u = step01(t, t0, hit); let p = u > 0 ? (u < 1 ? fly(from, seat(F0), u, 0) : seat(foe)) : from.clone().add(V(0, 0.06 * Math.sin(K.time * 3), 0)); if (u === 0) p.addScaledVector(dir, -0.45 * smooth(cast));
    const vis = two ? 1 : 1 - ss(2.2, 2.4, t); this.sp.set(p, dt, { size: two && u === 0 ? SIZE.hand + 0.3 * cast : SIZE.spirit * (1 + 0.15 * (u > 0 && u < 1)), a: vis * (1 - ss(4.2, 4.4, t)), eyes: 0.8 + 0.8 * cast, tails: two && u === 0 ? 0 : 1 }); this.w.mesh.visible = t > t0 && t < hit + 0.22; if (this.w.mesh.visible) { const k = step01(t, hit, hit + 0.22), h = p.clone(), L = Math.min(4, 38 * (t - t0)); this.w.set(Array.from({ length: 15 }, (_, i) => h.clone().addScaledVector(dir, -(i / 14) * L).add(V(0, Math.sin(i * 0.9 + t * 20) * 0.05, 0))), (v) => 0.9 * (1 - v) * (1 - k)); }
    this.l.set(!two ? t < 2.3 : u > 0 && t < 4.2, hand(), p.clone().add(V(0, -0.15, 0)), 0, 0.55); if (ev(hit)) { front(F0.x, F0.z, 1.5, 0.3); const c = V(F0.x, 1.1, F0.z); spill(c, 26, 7, { dx: dir.x, dz: dir.z, cone: 0.8 }); K.flare(c.x, 1.2, c.z, 1.5, 0.13, "#5fe9e6"); K.hop(0.12); } this.r.visible = t > hit && vis > 0.05; this.r.position.set(foe.x, 0.05, foe.z); U(this.r).uK.value = 0.4; U(this.r).uA.value = 0.6; } };

const takeShroud = { ...base, name: "Shroud", short: "Shroud", slot: "Space", key: "Space · рывок", loop: 5, cam: { pos: [1.2, 6.6, 9.6], look: [0.3, 0.5, 1] },
  neu: "Она уходит в маску: лицо закрывает глаза и гаснет, на полу остаётся туман, который замедляет. На новом месте лицо открывает глаза, и из дыма выходит она. Во второй половине обмен местами с висящим Духом: между ними пробегает дым.", time: "Замах 0,2 с, 7,5 м, обмен до 11 м, замедление в 2,8 м на 1,2 с", cost: "Низкая", summary: "Уходит в маску, выходит из маски",
  init() { this.sk = skirt(); this.sp = new Spirit(); this.w = smoke(20, 1); K.hold(this.w.mesh); }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { const A = V(-2.6, 0, 4), B = V(4, 0, 0.6), hang = V(-3, 1.7, -2); put(K.foe, V(-1.2, 0, 2)); const at = t < 0.8 ? A : t < 3.2 ? B : V(hang.x, 0, hang.z); K.hero.position.copy(at); const off = (t > 0.6 && t < 0.86) || (t > 3 && t < 3.26); K.hero.visible = !off; wear(this.sk); if (ev(0.62)) gone(A); if (ev(0.82)) come(B); if (ev(3.02)) gone(B, 2.8, true); if (ev(3.22)) come(V(hang.x, 0, hang.z));
    const k = step01(t, 3.05, 3.22), sw = B.clone().setY(1.7); this.sp.set(k > 0 ? fly(hang, sw, smooth(k), 0) : hang.clone().add(V(0, 0.06 * Math.sin(K.time * 3), 0)), dt, { a: ss(1.4, 1.7, t) * (1 - ss(4.6, 4.9, t)) }); this.w.mesh.visible = t > 3 && t < 3.55; if (this.w.mesh.visible) { this.w.set(leash(hang, sw, 20, 0.6, 0.4), () => 0.5); U(this.w.mesh).uA.value = 1 - step01(t, 3.15, 3.55); } } };

const takeDread = { ...base, name: "Dread и Terror", short: "Dread", slot: "Q", key: "Q · защита, Shift + Q · EX", loop: 6.6, cam: { pos: [0, 9.8, 12.6], look: [-0.6, 0.4, 1.4] },
  neu: "Она спускает малых духов с пояса: восемь лиц разлетаются до края круга, а трое остаются кружить вокруг неё щитом. Если Дух висит, второй такой же взрыв идёт от него. Terror: двенадцать лиц крупнее и двойная волна.", time: "Замах 0,15 с. Радиус 3,5 м, щит 2,5 с. EX: 4,5 м вокруг неё и 5 м вокруг Духа", cost: "Средняя: до 24 лиц на 0,6 с у Terror", summary: "Лица разлетаются, трое остаются щитом",
  init() { this.sk = skirt(); this.w = new Ward(); this.sp = new Spirit(); }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { wear(this.sk); const hang = V(-4.4, 1.7, -0.8), N = V(1.1, 0, 1.6), far = (k) => N.clone().add(V(0.8, 0, -4.6).multiplyScalar(k)); const run = t < 3.4 ? step01(t, 0.5, 1.3) : step01(t, 3.9, 5.1); const back = t < 3.4 ? step01(t, 2.0, 3.0) : 0; put(K.foe, far(run * (1 - back) * (t < 3.4 ? 0.85 : 1.15))); if (ev(0.5)) { dread(0, 4, 3.5); dread(hang.x, hang.z, 3.5); } if (ev(3.9)) { dread(0, 4, 4.5, true); dread(hang.x, hang.z, 5, true); }
    const a = Math.max(ss(0.55, 0.75, t) * (1 - ss(2.9, 3.05, t)), ss(3.95, 4.15, t) * (1 - ss(6.2, 6.4, t))); this.w.set(K.hero.position, a); const p = (x) => Math.exp(-((t - x) ** 2) * 60); this.sp.set(hang.clone().add(V(0, 0.06 * Math.sin(K.time * 3), 0)), dt, { size: SIZE.spirit * (1 + 0.35 * (p(0.5) + p(3.9))), eyes: 0.9 + p(0.5) + p(3.9) }); } };

const takeCircle = { ...base, name: "Mask Circle", short: "Circle", slot: "E", key: "E · контроль", loop: 4.6, cam: { pos: [2.6, 4.9, 4.4], look: [0.3, 0.7, -1.9] }, now: "Плоский круг с шестью овалами, вспышка кольца",
  neu: "На полу разливается туман, из него поднимаются шесть малых духов. Глаза у них закрыты, открываются к моменту удара. Затем лица сходятся на враге и уходят вверх. Второй раз на враге сидит Дух: удар вспыхивает подсолнечным и отдаёт искры ей.", time: "Замах 0,3 с, задержка 0,65 с, радиус 2,8 м", cost: "Средняя: шесть лиц и один слой пола", summary: "Шесть лиц из тумана сходятся на враге",
  init() { this.sk = skirt(); this.g = [circleMake(0.4, -3, 2.8), circleMake(0.4, -3, 2.8)]; this.g.forEach((g) => (g.visible = false)); this.sp = new Spirit(); this.r = hostRing(); }, restart() { this.g = [circleMake(0.4, -3, 2.8), circleMake(0.4, -3, 2.8)]; this.g.forEach((g) => (g.visible = false)); this.sp.reset(); },
  frame(t, dt, ev) { wear(this.sk); const foe = V(0.4, 0, -3); put(K.foe, foe); [0.5, 2.8].forEach((s, i) => { if (t >= s && t < s + 0.65) circleGrow(this.g[i], step01(t, s, s + 0.65)); if (ev(s + 0.65)) { circleBlow(this.g[i], i === 1); K.hop(0.16); if (i) for (let n = 0; n < 9; n++) { const q = K.sprite(SUN), d = n * 0.03, o = V(rand(-0.6, 0.6), rand(0.2, 1.2), 0); K.fade(q, 0.55 + d, (k) => { const u = clamp01((k * (0.55 + d) - d) / 0.55); q.position.copy(fly(foe.clone().add(V(0, 1.1, 0)).add(o), hand(), smooth(u), 1.3)); q.scale.setScalar(0.42 * Math.sin(Math.PI * u) + 0.02); }); } } }); const a = ss(2.0, 2.3, t) * (1 - ss(4.2, 4.5, t)); this.sp.set(seat(foe), dt, { a }); this.r.visible = a > 0.05; this.r.position.set(foe.x, 0.05, foe.z); U(this.r).uK.value = 0.4; U(this.r).uA.value = 0.6 * a; } };

const takeSpirit = { ...base, name: "Spirit", short: "Spirit", slot: "R", key: "R · Дух, R ещё раз · рывок", loop: 7, cam: { pos: [0.8, 6, 8.8], look: [-0.2, 0.7, 0.4] }, now: "Простая фигурка маски, нить и кольца на полу",
  neu: "Маска вылетает из руки на поводке из дыма. Сначала садится на врага: под ним бирюзовый туман. Повторное R: поводок натягивается, глаза разгораются, и она рывком тащит врага. Затем Дух садится на друга: туман под ним подсолнечный.", time: "20 м/с, 6 с на поле. Рывок: замах 0,5 с, 3,5 м, 14 урона", cost: "Низкая", summary: "Маска на поводке, рывок, друг",
  init() { this.sk = skirt(); this.sp = new Spirit(); this.l = new Leash(); this.r = [hostRing(), hostRing(true)]; }, restart() { this.sp.reset(); },
  frame(t, dt, ev) { wear(this.sk); K.ally.visible = true; const al = V(-3.4, 0, 1.6); K.ally.position.copy(al); const F0 = V(2.6, 0, -3); const y = easeOut(step01(t, 3, 3.28)); const foe = F0.clone().add(V(-3.3 * y, 0, 1 * y)); put(K.foe, foe); let p, size = SIZE.spirit, tight = 0, on = true;
    if (t < 0.6) { p = hand(); size = SIZE.hand; on = false; } else if (t < 1.05) { const u = step01(t, 0.6, 1.05); p = fly(hand(), seat(foe), u); size = mix(SIZE.hand, SIZE.spirit, easeOut3(u * 2)); } else if (t < 3.1) { p = seat(foe); tight = step01(t, 2.5, 2.95); } else if (t < 3.6) { const u = smooth(step01(t, 3.1, 3.6)); p = fly(seat(foe), hand(), u, 0.2); size = mix(SIZE.spirit, SIZE.hand, u); } else if (t < 4.3) { p = hand(); size = SIZE.hand; on = false; } else if (t < 4.55) { const u = step01(t, 4.3, 4.55); p = fly(hand(), seat(al), u); size = mix(SIZE.hand, SIZE.spirit, u); } else p = seat(al);
    this.sp.set(p, dt, { size: size * (1 + 0.2 * tight), eyes: 1 + 0.8 * tight, tails: on ? 1 : 0, a: 1 - ss(6.8, 7, t) }); this.l.set(on, hand(), p.clone().add(V(0, -0.15, 0)), tight, 0.6); if (ev(1.05)) { spill(p, 14, 3); front(foe.x, foe.z, 1.2, 0.35); } if (ev(4.55)) { burst(p, 16, 3, SUNP, TEALP); tint(front(al.x, al.z, 1.3, 0.4), ...GOLD); }
    if (ev(3)) { front(F0.x, F0.z, 1.7, 0.34); spill(V(F0.x, 1.1, F0.z), 26, 6, { dx: -1, dz: 0.3, cone: 0.7 }); } this.r[0].visible = t > 1.05 && t < 3.15; this.r[1].visible = t > 4.55; [foe, al].forEach((q, i) => { this.r[i].position.set(q.x, 0.05, q.z); U(this.r[i]).uK.value = 0.4; U(this.r[i]).uA.value = 0.65; }); } };

const U0 = 0.4, U1 = 1.4;
class Masq { // the rite: a pool of mist, the ebony mask rising behind her
  constructor() { this.f = K.hold(mist(6)); this.g = K.hold(mask(2, SIZE.giant, { op: 0.42, order: 8 })); this.s = [0, 1, 2].map(() => { const s = smoke(20); K.hold(s.mesh); return s; }); }
  pose(p, y, size, a, eyes) { const g = this.g; g.visible = a > 0.01; g.position.set(p.x, y, p.z - 0.6); g.size(size); U(g).uA.value = a; U(g).uEyes.value = eyes; this.s.forEach((s, i) => { s.mesh.visible = a > 0.01; s.set(Array.from({ length: 21 }, (_, j) => { const u = j / 20, b = i * 2.1 + K.time * 2.1 + u * 4; return V(p.x + Math.cos(b) * (0.2 + u), Math.max(0.12, y - size * 0.42 - u * 1.7), p.z - 0.4 + Math.sin(b) * (0.2 + u)); }), (u) => 0.55 * (1 - 0.4 * u)); U(s.mesh).uA.value = a * 0.8; }); }
  cast(p, k) { this.f.position.set(p.x, 0.05, p.z); U(this.f).uK.value = 1 - k; U(this.f).uA.value = k * 0.55; this.pose(p, 0.9 + 1.9 * smooth(k), SIZE.giant * (0.45 + 0.45 * smooth(k)), clamp01(k * 1.4), ss(0.85, 1, k)); }
  blow(p) { front(p.x, p.z, 6, 0.65); K.flare(p.x, 2.8, p.z, 3.6, 0.18, "#5fe9e6"); spill(V(p.x, 1.2, p.z), 50, 13, { size: 0.36 }); loose(p.x, p.z, 5.75, 12, SIZE.crowd, 0.8, { from: 0.8, y: 1.05 }); }
  after(p, t) { const k = clamp01(t / 0.8); this.pose(p, 2.8 + 0.5 * k, SIZE.giant * (0.9 + 0.18 * easeOut(t * 6)), 1 - ss(0.25, 0.8, t), 1.3); U(this.f).uK.value = 0.2; U(this.f).uA.value = 0.55 * (1 - ss(0.6, 1.3, t)); }
}
const takeUlt = { ...base, name: "Masquerade", short: "Masquerade", slot: "X", key: "X · ультимейт", loop: 4.6, cam: { pos: [0, 9.2, 12.8], look: [0, 1.1, 2.7] }, now: "Два кольца на полу и частицы",
  neu: "За ней встаёт маска с иконки ульты: чёрное дерево, золотая корона, глаза закрыты. В момент удара глаза вспыхивают, и малые духи разлетаются на все 6 метров. На каждом пойманном враге остаётся маленькая маска, под другом загорается подсолнечный туман.", time: "Замах 1 с, радиус 6 м. weaken 4 с, silence 2 с", cost: "Самая дорогая: большая маска и 12 лиц около секунды", summary: "Маска ульты открывает глаза",
  init() { this.sk = skirt(); this.q = new Masq(); this.two = K.hold(K.figure(0x7d6a5c, 0xff4d3d)); this.fs = [V(1.7, 0, -0.4), V(-2.8, 0, 0.9)]; this.mk = this.fs.map(() => K.hold(mask(0, SIZE.mark))); this.r = this.fs.map(() => hostRing()); this.al = hostRing(true); this.te = K.hold(K.telegraph(0, 4, 6)); },
  frame(t, dt, ev) { wear(this.sk); K.ally.visible = true; K.ally.position.set(3.4, 0, 4.6); const h = K.hero.position, c = step01(t, U0, U1); put(K.foe, this.fs[0]); put(this.two, this.fs[1]); K.face(K.foe, K.HOME); K.face(this.two, K.HOME); this.te.visible = t > U0 && t < U1; this.te.setFill(c); if (t < U1) this.q.cast(h, Math.max(0.001, c)); else this.q.after(h, t - U1); if (ev(U1)) { this.q.blow(h); K.hop(0.22); tint(front(3.4, 4.6, 1.4, 0.5), ...GOLD); }
    this.mk.forEach((m, i) => { const w = U1 + 0.1 + this.fs[i].distanceTo(K.HOME) / 14, k = step01(t, w, w + 0.18), a = k * (1 - step01(t, 4.1, 4.4)); m.visible = this.r[i].visible = a > 0.01; m.position.copy(this.fs[i]).add(V(0, mix(2.7, 2.2, easeOut3(k)) + 0.05 * Math.sin(K.time * 3 + i), 0.1)); m.size(mix(1.0, SIZE.mark, easeOut3(k))); U(m).uA.value = a; U(m).uTilt.value = Math.sin(K.time * 2 + i) * 0.1; this.r[i].position.set(this.fs[i].x, 0.05, this.fs[i].z); U(this.r[i]).uA.value = 0.55 * a; U(this.r[i]).uK.value = 0.4; });
    const g = ss(U1, U1 + 0.2, t) * (1 - ss(4.1, 4.4, t)); this.al.position.set(3.4, 0.05, 4.6); U(this.al).uA.value = 0.6 * g; U(this.al).uK.value = 0.4; } };

// The whole of it, as in a fight.
const T = { shot: 0.55, send: 1.15, sit: 1.6, circle: 2.35, burst: 3.0, walk: [3.35, 4.25], dread: 4.4, flee: 5.2, yank: 6.0, home: 6.4, blink: 7.0 };
const NEAR = V(0.4, 0, 0.9), FAR = V(0, 0, -3.2), FLED = V(1.6, 0, -2.6);
const takeFight = { ...base, name: "Всё вместе", short: "Бой", slot: "связка", key: "Cowrie → Spirit → Mask Circle → Dread → рывок → Shroud", loop: 8.2, cam: { pos: [2.2, 6.3, 9.3], look: [0.5, 0.5, 1.4] },
  neu: "Связка подряд, как в бою. Удобно смотреть с игровой камеры: видно, как маски читаются в настоящем размере.", time: "Все тайминги из набора", cost: "Средняя", summary: "Связка из шести кнопок",
  init() { this.sk = skirt(); this.sh = new Shell(); this.sp = new Spirit(); this.l = new Leash(); this.w = new Ward(); this.r = hostRing(); this.g = circleMake(FAR.x, FAR.z, 2.8); this.g.visible = false; }, restart() { this.sp.reset(); this.g = circleMake(FAR.x, FAR.z, 2.8); this.g.visible = false; },
  frame(t, dt, ev) { const y = easeOut(step01(t, T.yank, T.yank + 0.3)); const foe = t < T.walk[0] ? FAR.clone() : t < T.dread ? FAR.clone().lerp(NEAR, step01(t, ...T.walk)) : t < T.flee ? NEAR.clone().lerp(FLED, step01(t, T.dread, T.flee)) : FLED.clone().add(V(-3.4 * y, 0, 0.6 * y)); put(K.foe, foe); const to2 = V(3.6, 0, 2.2); K.hero.visible = !(t > T.blink && t < T.blink + 0.18); if (t >= T.blink + 0.08) K.hero.position.copy(to2); wear(this.sk); if (ev(T.blink)) gone(K.HOME); if (ev(T.blink + 0.14)) come(to2);
    const a = K.hand(K.hero), b = V(FAR.x, 1.15, FAR.z + 0.4), q = (t - T.shot) / (a.distanceTo(b) / 34), on = q >= 0 && q < 1; this.sh.set(on, on ? a.clone().lerp(b, q) : a, dt, t > T.shot - 0.25 && t < T.shot); if (ev(T.shot + a.distanceTo(b) / 34)) { shellHit(b); K.hop(0.12); }
    let p, size = SIZE.spirit, out = true; const tight = t < T.yank + 0.1 ? step01(t, T.yank - 0.5, T.yank - 0.05) : 0; if (t < T.send) { p = hand(); size = SIZE.hand; out = false; } else if (t < T.sit) { const u = step01(t, T.send, T.sit); p = fly(hand(), seat(foe), u); size = mix(SIZE.hand, SIZE.spirit, easeOut3(u * 2)); } else if (t < T.yank + 0.1) p = seat(foe); else { const u = smooth(step01(t, T.yank + 0.1, T.home + 0.1)); p = fly(seat(foe), hand(), u, 0.2); size = mix(SIZE.spirit, SIZE.hand, u); out = u < 1; }
    this.sp.set(p, dt, { size: size * (1 + 0.2 * tight), eyes: 1 + 0.8 * tight, tails: out ? 1 : 0, a: K.hero.visible || out ? 1 : 0 }); this.l.set(out && t > T.send, hand(), p.clone().add(V(0, -0.15, 0)), tight, 0.6); this.r.visible = t > T.sit && t < T.yank + 0.15; this.r.position.set(foe.x, 0.05, foe.z); U(this.r).uK.value = 0.4; U(this.r).uA.value = 0.6; if (ev(T.sit)) { spill(p, 14, 3); front(foe.x, foe.z, 1.2, 0.35); } if (ev(T.yank)) { front(foe.x, foe.z, 1.7, 0.34); spill(foe.clone().setY(1.1), 24, 6, { dx: -1, dz: 0.2, cone: 0.7 }); }
    if (t >= T.circle && t < T.burst) circleGrow(this.g, step01(t, T.circle, T.burst)); if (ev(T.burst)) { circleBlow(this.g, true); K.hop(0.18); } if (ev(T.dread)) { dread(K.HOME.x, K.HOME.z, 3.5); K.hop(0.2); } this.w.set(K.hero.position, K.hero.visible ? ss(T.dread + 0.05, T.dread + 0.25, t) * (1 - ss(T.dread + 2.3, T.dread + 2.5, t)) : 0); } };

K.kit("efua", {
  name: "Efua", body: "#4b5573", pal: PAL,
  note: "Язык набора: духи, которых она держит в страхе. Маски нарисованы по её портрету и иконкам, сквозь них виден пол. Бирюзовый туман и пламя значат врага или удар, подсолнечный цвет значит друга, усиление или награду. Фигуры здесь заглушки.",
  takes: { fight: takeFight, masks: takeMasks, cowrie: takeCowrie, rush: takeRush, shroud: takeShroud, dread: takeDread, circle: takeCircle, spirit: takeSpirit, ult: takeUlt },
});
})();
