// Rosmar (id haul): a walrus harpooner. Storm slate hide, ivory tusks, tar-black oilskin, hemp rope, rusted iron
// (ART_STYLE.md §3; content: haul.ts, ICE #8fb3c9, TUSK #f1ead6, IRON #4d5d6b). The effects already in the game set his
// language: seawater drawn as a liquid in normal blend (drops with a dark rim and a glint, splats, wet floor drying into
// puddles: render/vfx/haul/water.ts, ported here as it is), and a heavy chain of dark iron links (HarpoonChain.ts). This
// page holds the takes the owner chose (8 December 2026) for the buttons that had no effect of their own: Gaff (a
// straight smear on every thrust; water and a bright hit only on the charged 4th), Tangle B (the bola), Anchor A (the
// groove, which goes from its start to its end in a second once it lies; a little water off the foe it hits), Heave-Ho
// A (the whirlpool, turning slowly). The other takes are in git history (242b026).
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01 } = K;
const UP = V(0, 1, 0);
const ICE = "#8fb3c9", TUSK = "#f1ead6";
const PAL = { hot: "#f1f7fa", main: ICE, deep: "#3f6a86", dark: "#0f1a24" };
const BODY = "#4a5966";
// Seawater: the tones of water.ts. Body, rim and glint of a drop; the wet floor and its sheen; the deep of standing water.
const WATER = { body: "#86d0e4", rim: "#1f4f60", glint: "#ffffff", wet: "#33261b", sheen: "#f2f8f6", deep: "#1f4f60" };
// Iron (his Anchor, the bola's weights) and hemp (Tangle).
const IRON_HEX = "#3b4651";
const HEMP = { base: "#b39463", dark: "#6b5232", light: "#ddc797" };
const SPARK = [K.rgb("#fff3d6"), K.rgb("#ff9a46")];

const fwdOf = (f) => V(Math.sin(f), 0, Math.cos(f));
const later = (d, fn) => K.after(d, () => {}, fn);
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const tail = (k, from = 0.5) => 1 - smooth((k - from) / (1 - from));
const NOISE = `
float hash(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);
return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
const LOCAL_VERT = `varying vec3 vL; void main(){ vL=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const END = `#include <colorspace_fragment>\n}`;
const C = (h) => new THREE.Color(h);
const shaderMat = (vert, frag, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { uSeed: { value: rand(0, 40) }, uTime: { value: 0 }, ...uniforms }, transparent: true, depthWrite: false, ...o });
// Floor meshes made here get uTime from the page through K.timed.
const timedMat = (m) => K.timed(m);

// ======================================================================================================
// Water (a port of render/vfx/haul/water.ts: the same shaders and numbers)
// ======================================================================================================
const DROPS = 420, SPLASHES = 120, GRAVITY = 15, SPLASH = { life: 0.9, r0: 2.2, r1: 3.6 }, REBOUND = 0.06;
const DROP_VERT = `attribute vec3 aPos; attribute vec3 aVel; attribute float aSize; varying vec2 vUv;
void main(){ vUv=uv*2.0-1.0; vec4 c=modelViewMatrix*vec4(aPos,1.0); vec2 v=(modelViewMatrix*vec4(aVel,0.0)).xy; float sp=length(v);
  vec2 d=sp>1e-4?v/sp:vec2(0.0,1.0); vec2 n=vec2(d.y,-d.x); float stretch=1.0+min(sp*0.12,2.0);
  c.xy+=(n*position.x+d*position.y*stretch)*aSize*2.0; gl_Position=projectionMatrix*c; }`;
const DROP_FRAG = `uniform vec3 uBody,uRim,uGlint; varying vec2 vUv;
void main(){ float r=length(vUv); if(r>1.0) discard; vec3 c=mix(uBody,uRim,smoothstep(0.5,0.68,r));
  c=mix(c,uGlint,smoothstep(0.32,0.12,length(vUv-vec2(-0.3,0.32)))); gl_FragColor=vec4(c,0.95*smoothstep(1.0,0.85,r));
  ${END}`;
const SPLASH_VERT = `attribute float aAge; varying vec2 vUv; varying float vAge; varying float vSeed;
void main(){ vUv=uv*2.0-1.0; vAge=aAge; vSeed=instanceMatrix[3].x*3.1+instanceMatrix[3].z*1.7; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`;
const SPLASH_FRAG = `uniform vec3 uSheen,uWet; varying vec2 vUv; varying float vAge; varying float vSeed; ${NOISE}
void main(){ float a0=atan(vUv.y,vUv.x); float e=0.62+0.3*(noise(vec3(cos(a0)*1.6,sin(a0)*1.6,vSeed))-0.5)*2.0;
  float r=length(vUv)/e; float spot=smoothstep(1.0,0.86,r); if(spot<0.01) discard;
  float rim=smoothstep(0.62,0.86,r)*(1.0-vAge)*(1.0-vAge); vec3 c=mix(uWet,uSheen,rim*0.8);
  gl_FragColor=vec4(c,spot*mix(0.42,0.5,rim)*(1.0-vAge*vAge));
  ${END}`;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), _p = V(), _s = V();

class Spray {
  constructor() {
    this.drops = []; this.splashes = []; this.rebound = [];
    const dg = new THREE.PlaneGeometry(1, 1);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 3), 3);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 3), 3);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(DROPS), 1);
    for (const a of [this.aPos, this.aVel, this.aSize]) a.setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute("aPos", this.aPos); dg.setAttribute("aVel", this.aVel); dg.setAttribute("aSize", this.aSize);
    this.dropMesh = new THREE.InstancedMesh(dg, new THREE.ShaderMaterial({ vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, uniforms: { uBody: { value: C(WATER.body) }, uRim: { value: C(WATER.rim) }, uGlint: { value: C(WATER.glint) } }, transparent: true, depthWrite: false }), DROPS);
    this.dropMesh.count = 0; this.dropMesh.frustumCulled = false; this.dropMesh.renderOrder = 9;
    const sg = new THREE.PlaneGeometry(2, 2);
    this.aAge = new THREE.InstancedBufferAttribute(new Float32Array(SPLASHES), 1); this.aAge.setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute("aAge", this.aAge);
    this.splashMesh = new THREE.InstancedMesh(sg, new THREE.ShaderMaterial({ vertexShader: SPLASH_VERT, fragmentShader: SPLASH_FRAG, uniforms: { uSheen: { value: C(WATER.sheen) }, uWet: { value: C(WATER.wet) } }, transparent: true, depthWrite: false }), SPLASHES);
    this.splashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.splashMesh.count = 0; this.splashMesh.frustumCulled = false; this.splashMesh.renderOrder = 2;
    K.hold(this.dropMesh); K.hold(this.splashMesh);
  }
  drop(x, y, z, vx, vy, vz, s) { if (this.drops.length >= DROPS) this.drops.shift(); this.drops.push({ x, y, z, vx, vy, vz, s }); }
  dropV(p, v, s) { this.drop(p.x, p.y, p.z, v.x, v.y, v.z, s); }
  splash(x, z, r) { if (this.splashes.length >= SPLASHES) this.splashes.shift(); this.splashes.push({ x, z, r, t: 0 }); }
  burst(x, z, r, y0, y1, n, out, up, size) {
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rand(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a), sp = rand(out[0], out[1]);
      this.drop(x + c * r, rand(y0, y1), z + s * r, c * sp, rand(up[0], up[1]), s * sp, rand(size[0], size[1])); }
  }
  step(dt) {
    let n = 0;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.vy -= GRAVITY * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y <= 0.02) {
        this.splash(d.x, d.z, d.s);
        if (d.s >= REBOUND) for (let j = 0; j < 2; j++) { const a = rand(0, TAU), sp = rand(0.6, 1.4); this.rebound.push({ x: d.x, y: 0.03, z: d.z, vx: d.vx * 0.25 + Math.cos(a) * sp, vy: rand(0.9, 1.7), vz: d.vz * 0.25 + Math.sin(a) * sp, s: d.s * 0.5 }); }
        continue;
      }
      this.drops[n++] = d;
      this.aPos.setXYZ(n - 1, d.x, d.y, d.z); this.aVel.setXYZ(n - 1, d.vx, d.vy, d.vz); this.aSize.setX(n - 1, d.s);
    }
    this.drops.length = n;
    for (const r of this.rebound) this.drop(r.x, r.y, r.z, r.vx, r.vy, r.vz, r.s);
    this.rebound.length = 0;
    this.dropMesh.count = n;
    if (n) this.aPos.needsUpdate = this.aVel.needsUpdate = this.aSize.needsUpdate = true;
    let m = 0;
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i]; s.t += dt; const k = s.t / SPLASH.life; if (k >= 1) continue;
      this.splashes[m++] = s;
      const r = s.r * (SPLASH.r0 + (SPLASH.r1 - SPLASH.r0) * (1 - (1 - k) ** 3));
      _m.compose(_p.set(s.x, 0.035, s.z), _q, _s.set(r, r, r)); this.splashMesh.setMatrixAt(m - 1, _m); this.aAge.setX(m - 1, k);
    }
    this.splashes.length = m; this.splashMesh.count = m;
    if (m) { this.splashMesh.instanceMatrix.needsUpdate = true; this.aAge.needsUpdate = true; }
  }
  clear() { this.drops.length = this.splashes.length = 0; this.dropMesh.count = this.splashMesh.count = 0; }
}

// Wet floor (water.ts WET_FRAG): a strip along +z with round ends (uShape 0) or a disc (uShape 1), drying (uDry).
const WET_FRAG = `uniform float uShape,uL,uHalf,uK,uA,uDry,uSeed; uniform vec3 uWet,uSheen; varying vec3 vL; ${NOISE}
void main(){ vec2 m; float dist;
  if(uShape<0.5){ m=vec2(vL.x*uHalf,vL.z*uL); float z0=uHalf, z1=max(z0,uK*uL-uHalf); dist=length(vec2(m.x,m.y-clamp(m.y,z0,z1)))/uHalf; }
  else { m=vL.xz*uHalf; dist=length(vL.xz); }
  if(dist>1.3) discard;
  float wob=noise(vec3(m*1.1,uSeed))-0.5+0.45*(noise(vec3(m*2.6,uSeed+5.0))-0.5);
  float patchy=noise(vec3(m*1.4,uSeed+7.0)); float e=(0.9+wob*0.45)*(1.0-uDry*(0.5+0.7*patchy));
  float fw=fwidth(dist); float body=1.0-smoothstep(e-fw,e+fw,dist); if(body<0.01) discard;
  float tide=smoothstep(e-0.22,e-0.03,dist);
  float gloss=smoothstep(0.6,0.78,noise(vec3(m.x*1.4,m.y*0.45,uSeed+3.0)))*(1.0-smoothstep(e-0.4,e-0.15,dist))*(1.0-uDry);
  vec3 c=mix(uWet,uSheen,gloss*0.75); float a=mix(0.3+0.16*tide,0.3,gloss);
  gl_FragColor=vec4(c,body*uA*a);
  ${END}`;
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); SQUARE.shared = true;
const STRIP = new THREE.PlaneGeometry(2, 1, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5); STRIP.shared = true;
const wetMat = (shape, len, half) => shaderMat(LOCAL_VERT, WET_FRAG, { uShape: { value: shape }, uL: { value: len }, uHalf: { value: half }, uK: { value: 1 }, uA: { value: 1 }, uDry: { value: 0 }, uWet: { value: C(WATER.wet) }, uSheen: { value: C(WATER.sheen) } });
// A wet streak from (x, z) along the unit direction d, `len` m long: returns the mesh (set uK, then dry it with dryAway).
const wetStreak = (x, z, d, len, half) => { const m = new THREE.Mesh(STRIP, wetMat(0, len, half)); m.scale.set(half, 1, len); m.renderOrder = 1; m.position.set(x, 0.03, z); m.rotation.y = Math.atan2(d.x, d.z); m.material.uniforms.uK.value = 0; return m; };
const dryAway = (m, dur, hold = 0.2, a0 = 0.85) => { m.removeFromParent(); const u = m.material.uniforms; K.fade(m, dur, (k) => { const d = Math.max(0, (k - hold) / (1 - hold)); u.uDry.value = d; u.uA.value = a0 * (1 - d ** 3); }); };
const wetPatch = (x, z, r, dur, hold = 0.3) => { const mat = wetMat(1, r, r); const m = new THREE.Mesh(SQUARE, mat); m.position.set(x, 0.028, z); m.rotation.y = rand(0, TAU); m.scale.setScalar(r); m.renderOrder = 1;
  return K.fade(m, dur, (k) => { const d = Math.max(0, (k - hold) / (1 - hold)); mat.uniforms.uDry.value = d; mat.uniforms.uA.value = 1 - d ** 3; }); };

// ---------- new water parts for this page ----------
// A whirlpool on the floor (unit disc): dark turning water, foam drawn along spiral arms toward the eye, a foam rim.
const WHIRL_FRAG = `uniform float uA,uSeed,uTime,uSpin; uniform vec3 uWet,uSheen,uDeep,uDark; varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a=atan(p.y,p.x); vec2 dir=p/max(r,1e-3);
  float edge=1.0+0.16*(noise(vec3(dir*1.8,uSeed))-0.5);
  float body=1.0-smoothstep(edge-0.08,edge,r); if(body<0.01) discard;
  float s=a*3.0+log(max(r,0.04))*3.4+uTime*uSpin;
  float arm=0.5+0.5*sin(s);
  float n=noise(vec3(cos(s/3.0)*2.2,sin(s/3.0)*2.2,r*5.0+uSeed));
  float foam=smoothstep(0.62,0.92,arm*0.7+n*0.45)*smoothstep(0.1,0.32,r)*smoothstep(edge,edge*0.6,r);
  float rim=exp(-pow((r-edge*0.9)*11.0,2.0))*(0.45+0.6*noise(vec3(dir*3.0,uSeed+uTime*0.3)));
  float eye=1.0-smoothstep(0.06,0.3,r);
  vec3 col=mix(uDeep,uDark,eye*0.8); float al=0.42+0.3*eye;
  float f=clamp(foam*0.9+rim,0.0,1.0); col=mix(col,uSheen,f); al=max(al,0.85*f);
  gl_FragColor=vec4(col,al*body*uA);
  ${END}`;
const whirl = (spin = 4) => { const m = new THREE.Mesh(SQUARE, timedMat(shaderMat(LOCAL_VERT, WHIRL_FRAG, { uA: { value: 1 }, uSpin: { value: spin }, uWet: { value: C(WATER.wet) }, uSheen: { value: C(WATER.sheen) }, uDeep: { value: C(WATER.deep) }, uDark: { value: C("#0c1c24") } }))); m.renderOrder = 2; m.position.y = 0.036; return m; };
// A ring of foam running out over the floor (unit disc; uK its radius, uW its width as shares), wet inside it.
const FOAM_FRAG = `uniform float uK,uW,uA,uSeed; uniform vec3 uWet,uSheen; varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); vec2 dir=p/max(r,1e-3);
  float k=uK*(1.0+0.12*(noise(vec3(dir*2.4,uSeed))-0.5)); float d=(r-k)/uW;
  float foam=exp(-d*d)*(0.5+0.7*noise(vec3(p*7.0,uSeed+3.0))); float wet=smoothstep(0.3,-0.4,d)*0.28;
  float f=clamp(foam,0.0,1.0); vec3 c=mix(uWet,uSheen,f); float a=max(wet,0.85*f)*uA; if(a<0.004) discard;
  gl_FragColor=vec4(c,a);
  ${END}`;
const foamRing = (x, z, r0, r1, dur, w = 0.25) => {
  const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, FOAM_FRAG, { uK: { value: 0 }, uW: { value: 0.1 }, uA: { value: 1 }, uWet: { value: C(WATER.wet) }, uSheen: { value: C(WATER.sheen) } }));
  m.position.set(x, 0.04, z); m.renderOrder = 3;
  return K.fade(m, dur, (k) => { const r = r0 + (r1 - r0) * easeOut3(k), S = r + w * 2; m.scale.setScalar(S); const u = m.material.uniforms; u.uK.value = r / S; u.uW.value = w / S; u.uA.value = tail(k, 0.3); });
};

// A jet of water off a point (a camera-facing strip from its root to its head), thick at the root, breaking up toward
// the head into the drops thrown with it; body, dark rim and a glint, as a drop is drawn.
const JET_FRAG = `uniform vec3 uBody,uRim,uGlint; uniform float uLen,uA,uSeed,uDist; varying vec2 vUv; ${NOISE}
void main(){ float v=vUv.y; float x=(vUv.x-0.5)*2.0;
  float w=mix(1.0,0.5,v); float n=noise(vec3((v*uLen+uDist)*3.0,x*1.5,uSeed));
  float edge=abs(x)/w+(n-0.5)*0.45; if(edge>1.0) discard;
  float brk=smoothstep(0.5,1.0,v+(noise(vec3((v*uLen+uDist)*4.5,uSeed,1.0))-0.5)*0.7);
  vec3 c=mix(uBody,uRim,smoothstep(0.4,0.95,edge)); c=mix(c,uGlint,smoothstep(0.22,0.04,abs(x+0.3))*0.75);
  float a=0.94*smoothstep(1.0,0.82,edge)*(1.0-brk)*uA; if(a<0.01) discard;
  gl_FragColor=vec4(c,a);
  ${END}`;
const jet = (root, d, len, dur, width = 0.17) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 8), shaderMat(CHAIN_VERT, JET_FRAG, { uHead: { value: V() }, uDir: { value: d.clone() }, uLen: { value: 0.01 }, uW: { value: width }, uA: { value: 1 }, uDist: { value: 0 }, uBody: { value: C(WATER.body) }, uRim: { value: C(WATER.rim) }, uGlint: { value: C(WATER.glint) } }, { side: THREE.DoubleSide }));
  m.frustumCulled = false; m.renderOrder = 8;
  return K.fade(m, dur, (k) => { const u = m.material.uniforms, head = len * easeOut(k * 1.6), tail0 = len * 0.8 * smooth((k - 0.35) / 0.65);
    u.uHead.value.copy(root).addScaledVector(d, head); u.uLen.value = Math.max(0.01, head - tail0); u.uDist.value = tail0; u.uA.value = 1 - smooth((k - 0.6) / 0.4); });
};

// A thrust's smear: a straight streak in the air along the blow (camera-facing), thin at his hand, fuller toward the
// end of its reach, fading to nothing at both ends and at its sides: no edge and no outline, a soft pale ice, half
// transparent at most. It shoots out and is gone from the root forward. Normal blend.
const SMEAR_FRAG = `uniform vec3 uCore,uMid; uniform float uA,uSeed,uLen,uGain; varying vec2 vUv; ${NOISE}
void main(){ float v=vUv.y; float x=abs(vUv.x-0.5)*2.0;
  float w=mix(0.3,1.0,smoothstep(0.0,0.75,v))*(1.0-0.7*smoothstep(0.8,1.0,v));
  float e=x/max(w,0.05);
  float lines=0.8+0.3*noise(vec3(x*7.0,v*1.2,uSeed));
  float body=exp(-e*e*3.2);
  vec3 c=mix(uMid,uCore,exp(-e*e*9.0));
  float a=body*smoothstep(0.0,0.55,v)*smoothstep(1.0,0.82,v)*lines*uA*0.72*uGain; if(a<0.006) discard;
  gl_FragColor=vec4(c,a);
  ${END}`;
const smear = (root, d, len, dur, width, gain = 1) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 12), shaderMat(CHAIN_VERT, SMEAR_FRAG, { uHead: { value: V() }, uDir: { value: d.clone() }, uLen: { value: 0.01 }, uW: { value: width }, uA: { value: 1 }, uCore: { value: C("#f7fbfd") }, uMid: { value: C("#c4dce8") }, uGain: { value: gain } }, { side: THREE.DoubleSide }));
  m.frustumCulled = false; m.renderOrder = 8;
  return K.fade(m, dur, (k) => { const u = m.material.uniforms, head = len * easeOut3(k / 0.3), tail0 = len * 0.92 * smooth((k - 0.25) / 0.75);
    u.uHead.value.copy(root).addScaledVector(d, head); u.uLen.value = Math.max(0.01, head - tail0); u.uA.value = 1 - smooth((k - 0.55) / 0.45); });
};

// ======================================================================================================
// Iron, chain, hemp
// ======================================================================================================
const ironMat = () => new THREE.MeshStandardMaterial({ color: IRON_HEX, roughness: 0.55, metalness: 0.35 });
// The chain of HarpoonChain.ts: oval rings face-on and bars edge-on, solid, normal blend, a soft dark shadow round it.
const CHAIN_VERT = `uniform vec3 uHead,uDir; uniform float uLen,uW; varying vec2 vUv;
void main(){ vUv=uv; vec3 c=uHead-uDir*(1.0-uv.y)*uLen; vec3 side=normalize(cross(uDir,normalize(cameraPosition-c))); gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.x-0.5)*uW,1.0); }`;
const CHAIN_FRAG = `uniform vec3 uIron,uDeep,uShine,uHalo; uniform float uLink,uScroll,uLen,uFade,uHaloA,uShineA; varying vec2 vUv;
void main(){ float x=(vUv.x-0.5)*2.0; float a=abs(x); float k=(vUv.y*uLen+uScroll)/uLink; float f=fract(k)-0.5; float aa=max(fwidth(k),1e-4);
  float q,cover,near;
  if(mod(floor(k),2.0)<1.0){ float d=length(vec2(f/0.66,x/0.9)); q=abs(d-0.68)/0.3; cover=1.0-smoothstep(1.0-aa*8.0,1.0,q); near=abs(d-0.68)-0.3; }
  else { q=a/0.4; float len=abs(f)-0.62; cover=(1.0-smoothstep(1.0-aa*6.0,1.0,q))*(1.0-smoothstep(-aa*2.0,0.0,len)); near=max(a-0.4,len*0.6); }
  float rim=sqrt(max(0.0,1.0-q*q)); vec3 iron=mix(uDeep,uIron,rim); iron=mix(iron,uShine,pow(rim,10.0)*uShineA);
  float halo=(1.0-smoothstep(0.0,0.32,near))*uHaloA; gl_FragColor=vec4(mix(uHalo,iron,cover),max(cover,halo)*uFade);
  ${END}`;
const chain = (width = 0.3) => {
  const dark = C("#4d5d6b"), light = C(TUSK), sign = C(ICE);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: CHAIN_VERT, fragmentShader: CHAIN_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uHead: { value: V() }, uDir: { value: V(0, 0, 1) }, uLen: { value: 0.01 }, uW: { value: width }, uLink: { value: width * 1.2 }, uScroll: { value: 0 }, uFade: { value: 1 },
      uIron: { value: dark.clone().multiplyScalar(0.72) }, uDeep: { value: dark.clone().multiplyScalar(0.3) }, uShine: { value: dark.clone().lerp(light.clone().lerp(sign, 0.4), 0.32) }, uShineA: { value: 0.5 },
      uHalo: { value: dark.clone().multiplyScalar(0.25) }, uHaloA: { value: 0.35 } } }));
  m.frustumCulled = false; m.renderOrder = 3; return m;
};
const chainSpan = (c, a, b) => { const u = c.material.uniforms, d = b.clone().sub(a), L = d.length(); u.uHead.value.copy(b); u.uDir.value.copy(d).normalize(); u.uLen.value = Math.max(0.01, L); };

// Hemp rope: a twisted strand drawn on a canvas, lit as an object (no outline).
const ropeTex = (rep) => {
  const t = K.canvasTex(128, (g, s) => {
    g.fillStyle = HEMP.base; g.fillRect(0, 0, s, s);
    for (let i = -4; i < 8; i++) { const x = i * (s / 4);
      g.strokeStyle = HEMP.dark; g.lineWidth = 7; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + s, s); g.stroke();
      g.strokeStyle = HEMP.light; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 10, 0); g.lineTo(x + 10 + s, s); g.stroke(); }
    for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(60,40,20,${rand(0.05, 0.18)})`; g.fillRect(rand(0, s), rand(0, s), rand(1, 3), rand(4, 10)); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, 1); return t;
};
const ropeMat = (rep, wet = 0.82) => new THREE.MeshStandardMaterial({ map: ropeTex(rep), color: new THREE.Color(wet, wet, wet), roughness: 0.92, transparent: true });
// The Anchor (a stand-in: the game's is a placeholder model): shank along +y, its eye at +0.62, the crown below with two
// flukes. Nested so it can be laid any way: outer (where, which way the eye points), tilt (shank level), roll (about it).
function anchorRig() {
  const mat = ironMat();
  const parts = new THREE.Group();
  const add = (g, x, y, z, rx = 0, ry = 0, rz = 0, s) => { const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); if (s) m.scale.set(...s); parts.add(m); return m; };
  add(new THREE.CylinderGeometry(0.065, 0.08, 1.15, 10), 0, 0, 0);
  add(new THREE.TorusGeometry(0.12, 0.032, 8, 20), 0, 0.66, 0);
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 8), 0, 0.42, 0, Math.PI / 2, 0, 0);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.06, 10, 8), 0, 0.42, s * 0.4);
  add(new THREE.TorusGeometry(0.42, 0.065, 8, 28, Math.PI), 0, -0.13, 0, 0, 0, Math.PI);
  for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.15, 0.36, 4), s * 0.44, -0.02, 0, 0, Math.PI / 4, -s * 0.35, [1, 1, 0.45]);
  const roll = new THREE.Group(); roll.add(parts);
  const tilt = new THREE.Group(); tilt.add(roll); tilt.rotation.x = Math.PI / 2;
  const outer = new THREE.Group(); outer.add(tilt);
  outer.tilt = tilt; outer.roll = roll; outer.mat = mat;
  // Eye toward the unit direction e (from the anchor's middle), shank level, turned `r` about the shank.
  outer.lay = (pos, e, r) => { outer.position.copy(pos); outer.rotation.set(0, Math.atan2(e.x, e.z), 0); roll.rotation.y = r; };
  return outer;
}

// ======================================================================================================
// Shared floor marks: a groove scored by iron, a dent with cracks where it bit
// ======================================================================================================
const GROOVE_FRAG = `uniform float uL,uW,uK,uA,uGone,uSeed; uniform vec3 uDark,uPale; varying vec3 vL; ${NOISE}
void main(){ float zz=vL.z; float reveal=smoothstep(uK*uL+0.04,uK*uL-0.12,zz)*smoothstep(0.0,0.25,zz);
  float wig=(noise(vec3(zz*1.4,uSeed,0.0))-0.5)*0.5; float xc=vL.x/uW-wig;
  float groove=exp(-xc*xc*5.0)*(0.6+0.55*noise(vec3(zz*7.0,uSeed,1.0)));
  float lip=exp(-pow((abs(xc)-1.05)*3.2,2.0))*smoothstep(0.42,0.6,noise(vec3(zz*3.2,uSeed+sign(xc)*5.0,2.0)));
  float g=uGone*(uL+1.2)-0.6; float kept=smoothstep(g-0.6,g+0.6,zz);
  float a=max(groove*0.75,lip*0.5)*reveal*kept*uA; if(a<0.004) discard;
  gl_FragColor=vec4(mix(uPale,uDark,groove/(groove+lip+1e-3)),a);
  ${END}`;
const groove = (L, W) => { const g = new THREE.PlaneGeometry(W * 4, L).rotateX(-Math.PI / 2).translate(0, 0, L / 2);
  const m = new THREE.Mesh(g, shaderMat(LOCAL_VERT, GROOVE_FRAG, { uL: { value: L }, uW: { value: W }, uK: { value: 0 }, uA: { value: 1 }, uGone: { value: 0 }, uDark: { value: C("#2b2219") }, uPale: { value: C("#f3e8d2") } })); m.renderOrder = 1; m.position.y = 0.03; return m; };
const DENT_FRAG = `uniform float uA,uSeed; uniform vec3 uDark,uPale; varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); vec2 d=p/max(r,1e-3);
  float cr=noise(vec3(d*2.6+uSeed,r*0.7)); float crack=(1.0-smoothstep(0.0,0.035+0.03*r,abs(cr-0.5)))*smoothstep(1.0,0.25,r);
  float pit=exp(-r*r*14.0); float chips=smoothstep(0.7,0.8,noise(vec3(p*9.0,uSeed+3.0)))*smoothstep(0.75,0.3,r)*(1.0-pit);
  float a=max(max(crack*0.6,pit*0.55),chips*0.3)*uA; if(a<0.004) discard;
  gl_FragColor=vec4(mix(uDark,uPale,chips/(chips+crack+pit+1e-3)),a);
  ${END}`;
const dent = (x, z, r, dur, hold = 0.75) => { const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, DENT_FRAG, { uA: { value: 1 }, uDark: { value: C("#2b2219") }, uPale: { value: C("#f3e8d2") } }));
  m.position.set(x, 0.031, z); m.scale.setScalar(r); m.rotation.y = rand(0, TAU); m.renderOrder = 1; return K.fade(m, dur, (k) => { m.material.uniforms.uA.value = tail(k, hold); }); };

// The stand-in for a body carried overhead (the page's own foe is held on the floor by the core).
const carried = () => { const f = K.figure(0x7d6a5c, 0xff4d3d); f.ring = f.children[3]; return f; };
// Seawater shed off a body: n drops off a ring of radius r round p, out at `out`, up at `up`, pushed along `push`.
const shed = (sp, p, n, r, out, up, size, push = V()) => { for (let i = 0; i < n; i++) { const a = rand(0, TAU), c = Math.cos(a), s = Math.sin(a), o = rand(out[0], out[1]);
  sp.drop(p.x + c * r, p.y + rand(-0.25, 0.3), p.z + s * r, c * o + push.x, rand(up[0], up[1]) + push.y, s * o + push.z, rand(size[0], size[1])); } };

// ======================================================================================================
// LMB: Gaff. A thrust (4 m, ±22°, wind-up 0.35 s, cooldown 0.4 s); every 4th in a row hooks and pulls to 1.5 m in 0.2 s.
// Four thrusts on a loop, the last one the hook.
// ======================================================================================================
const GAFF = { cast: 0.35, range: 4, half: (22 * Math.PI) / 180, stop: 1.5, pull: 0.2, reach: 1.6 };
const GAFF_FIRES = [0.35, 1.1, 1.85, 2.6];
// Across the screen: he stands on the left and thrusts to the right, the foe 3.3 m off.
const G_HERO = V(-1.9, 0, 0.9), G_D = V(1, 0, 0), G_FOE = G_HERO.clone().addScaledVector(G_D, 3.3);
const GAFF_NOW = "Сейчас в игре: полупрозрачный конус-телеграф на полу, искры палитры вдоль удара, на 4-м ударе гарпун в руке светится заранее (это остаётся). Подтягивания не видно ничем, кроме движения.";
const GAFF_TIME = "Замах 0,35 с (×0,7 к ходу) · 4 м, ±22° · 14 урона · кд 0,4 с. 4-й удар подряд (окно 2,5 с): 16 урона, затухающее замедление 50% на 1 с, подтягивает к 1,5 м за 0,2 с.";

function gaffTake(o) {
  let sp, extra;
  const place = () => { K.hero.position.copy(G_HERO); K.foe.position.copy(G_FOE); K.face(K.hero, K.foe.position); K.face(K.foe, K.hero.position); };
  return {
    name: `Gaff · ${o.letter} «${o.title}»`, short: `Gaff ${o.letter}`, slot: "ЛКМ", key: `ЛКМ · основная атака · вариант ${o.letter}`, how: "code", loop: 3.7,
    cam: { pos: [0, 7.6, 8.6], look: [0, 0.6, 0.4] },
    now: GAFF_NOW, time: GAFF_TIME, neu: o.neu, parts: o.parts, cost: o.cost, summary: o.summary,
    init() { sp = new Spray(); extra = o.init?.() ?? {}; place(); },
    restart() { sp.clear(); place(); o.restart?.(extra); },
    frame(t, dt, ev) {
      const hero = K.hero, f = hero.rotation.y, fw = fwdOf(f);
      // A small lunge into each thrust and back.
      let lunge = 0;
      for (const tf of GAFF_FIRES) { const x = (t - tf + 0.08) / 0.26; if (x > 0 && x < 1) lunge = Math.max(lunge, Math.sin(Math.PI * x)); }
      hero.position.copy(G_HERO).addScaledVector(G_D, 0.18 * lunge);
      GAFF_FIRES.forEach((tf, i) => { if (ev(tf)) o.fire({ sp, extra, hook: i === 3, fw, f, hero, tip: hero.position.clone().addScaledVector(fw, GAFF.reach).setY(1.15) }); });
      // The hook's pull: the foe dragged to 1.5 m in front of him.
      const tp = GAFF_FIRES[3] + 0.05, to = G_HERO.clone().addScaledVector(G_D, GAFF.stop);
      if (t >= tp && t < tp + GAFF.pull + 0.02) { const k = clamp01((t - tp) / GAFF.pull); K.foe.position.copy(G_FOE).lerp(to, easeOut(k)); o.pull?.({ sp, extra, k, dt, fw }); }
      if (ev(tp + GAFF.pull)) o.pulled?.({ sp, extra, fw });
      o.frame?.({ sp, extra, t, dt, fw });
      sp.step(dt);
    },
  };
}
// A plain thrust's hit: a small pale ice blink where the point met the body and a fan of short streaks off it (the
// smear's own shader, small), no water and no white: the hook keeps those.
const IMPACT = { flare: 1.5, flareDur: 0.16, streaks: [-66, -34, 30, 62], len: 0.9, width: 0.16, gain: 1.4, dur: 0.16 };
const impact = (fw) => {
  const p = K.foe.position.clone().addScaledVector(fw, -0.42).setY(1.15);
  K.flare(p.x, p.y, p.z, IMPACT.flare, IMPACT.flareDur, "#cfe3ee");
  for (const deg of IMPACT.streaks) {
    const a = ((deg + rand(-8, 8)) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    // Back toward him and out to the sides, the way a blow's sparks leave a body.
    const d = V(-(fw.x * c - fw.z * s), rand(-0.25, 0.35), -(fw.x * s + fw.z * c)).normalize();
    smear(p.clone().addScaledVector(d, 0.12), d, IMPACT.len * rand(0.8, 1.1), IMPACT.dur, IMPACT.width, IMPACT.gain);
  }
};
const hitFoe = (hook, fw) => { if (hook) return; K.hop(0.06); impact(fw); };

const gaffA = gaffTake({
  letter: "A", title: "Удар и крюк",
  neu: "Обычный тычок: прямой smear по линии удара на 4 м, без конуса на полу — мягкий полупрозрачный росчерк бледного льда вылетает от руки к концу досягаемости и гаснет от руки вперёд, без края и обводки, к краям сходит на нет. Попадание: в точке, где острие встретило тело, маленький бледно-ледяной блик и веер коротких мягких штрихов назад и в стороны (тот же шейдер, что у smear), без воды и без белого. 4-й, заряженный: тот же smear шире, с острия бьёт струя морской воды, яркое попадание (белая вспышка, брызги с тела), вода хлещет обратно к нему, как по линю; врага волокут по полу, под ним мокрая полоса, она сохнет лужицами.",
  parts: "Smear: полоса к камере, свой шейдер (обычное смешивание). Крюк: струя, капли, шлепки и мокрая полоса water.ts, вспышки-спрайты.",
  cost: "Очень лёгкий: одна полоса на тычок; на крюке ~70 капель, один draw call.",
  summary: "Прямой smear на каждом тычке; на заряженном — струя воды, яркое попадание, мокрая полоса",
  init() { return {}; },
  fire({ sp, hook, fw, hero, tip }) {
    smear(hero.position.clone().addScaledVector(fw, 0.8).setY(1.15), fw, GAFF.range - 1.0, hook ? 0.22 : 0.18, hook ? 0.4 : 0.32);
    if (!hook) { later(0.07, () => hitFoe(false, fw)); return; }
    jet(tip.clone().addScaledVector(fw, -0.35), fw, 3.0, 0.24, 0.34);
    for (let i = 0; i < 46; i++) {
      const a = rand(-0.12, 0.12), d = V(fw.x * Math.cos(a) - fw.z * Math.sin(a), 0, fw.x * Math.sin(a) + fw.z * Math.cos(a)), along = rand(0.2, 1.4), sp0 = rand(6, 9.4);
      sp.drop(tip.x + fw.x * along, tip.y + rand(-0.05, 0.05) - along * 0.05, tip.z + fw.z * along, d.x * sp0, rand(-1.6, 0.4), d.z * sp0, rand(0.035, 0.08));
    }
    later(0.07, () => {
      const p = K.foe.position.clone().setY(1.05);
      K.flare(p.x - fw.x * 0.35, 1.1, p.z - fw.z * 0.35, 2.2, 0.22, "#ffffff");
      K.flare(p.x - fw.x * 0.35, 1.1, p.z - fw.z * 0.35, 1.3, 0.32, ICE);
      shed(sp, p, 18, 0.35, [0.6, 1.6], [0.6, 2.4], [0.04, 0.075], fw.clone().multiplyScalar(0.6));
      for (let i = 0; i < 16; i++) { const s = rand(-1, 1); sp.drop(p.x - fw.z * s * 0.3, p.y + rand(0, 0.3), p.z + fw.x * s * 0.3, -fw.x * rand(2.5, 4.5) - fw.z * s * 0.8, rand(2.2, 3.6), -fw.z * rand(2.5, 4.5) + fw.x * s * 0.8, rand(0.04, 0.07)); }
    });
  },
  pull({ sp, extra, k, dt, fw }) {
    const p = K.foe.position;
    if (!extra.track) { extra.from = p.clone(); extra.track = K.hold(wetStreak(p.x + fw.x * 0.3, p.z + fw.z * 0.3, fw.clone().negate(), 2.2, 0.42)); }
    extra.track.material.uniforms.uK.value = Math.min(1, p.distanceTo(extra.from) / 2.2 + 0.2);
    if (dt > 0) for (const s of [-1, 1]) for (let n = Math.floor(30 * dt + Math.random()); n-- > 0;) { const sd = V(-fw.z, 0, fw.x).multiplyScalar(s); sp.drop(p.x + sd.x * 0.4 + fw.x * 0.3, 0.2, p.z + sd.z * 0.4 + fw.z * 0.3, sd.x * rand(1.4, 2.6) + fw.x * rand(0, 1), rand(1.2, 2.4), sd.z * rand(1.4, 2.6) + fw.z * rand(0, 1), rand(0.04, 0.07)); }
  },
  pulled({ extra }) { if (extra.track) { dryAway(extra.track, 2.4, 0.15); extra.track = null; } },
  restart(extra) { if (extra.track) { extra.track.removeFromParent(); extra.track = null; } },
});

// ======================================================================================================
// E: Tangle. A coil of line: 28 m/s, 7 m, wind-up 0.35 s; ground 2.5 s and a fading 70% slow over 1.5 s.
// ======================================================================================================
const TANGLE = { cast: 0.35, spd: 28, ground: 2.5 };
// Across the screen: he on the left, the foe 6 m to the right.
const T_HERO = V(-3.4, 0, 1), T_FOE = V(2.6, 0, 1), T0 = 0.2;
const T_FIRE = T0 + TANGLE.cast, T_HIT = T_FIRE + (T_FOE.x - T_HERO.x - 0.9) / TANGLE.spd, T_END = T_HIT + TANGLE.ground;
const TANGLE_NOW = "Сейчас в игре: обычное ядро снаряда (цвет бивня в железном ореоле) и искры при попадании; на враге только тег GROUND над полоской здоровья.";
const TANGLE_TIME = "Замах 0,35 с (×0,2) · 28 м/с · 7 м · r 0,35 м · 10 урона · GROUND 2,5 с (ни блинка, ни прыжка, ни рывка) · затухающее замедление 70% на 1,5 с · кд 9 с.";
// The foe tries to walk away while it is grounded: slowly, as the fading slow lets it.
const shuffle = (t) => { const k = clamp01((t - T_HIT - 0.3) / (T_END - T_HIT)); return T_FOE.clone().add(V(1.0 * smooth(k) * (0.4 + 0.6 * k), 0, -0.6 * smooth(k))); };

function tangleTake(o) {
  let sp, x;
  return {
    name: `Tangle · ${o.letter} «${o.title}»`, short: `Tangle ${o.letter}`, slot: "E", key: `E · контроль · вариант ${o.letter}`, how: "code", loop: T_END + 0.8,
    cam: { pos: [0, 7.8, 9.6], look: [0, 0.6, 0.4] },
    now: TANGLE_NOW, time: TANGLE_TIME, neu: o.neu, parts: o.parts, cost: o.cost, summary: o.summary,
    init() { sp = new Spray(); x = o.init(); this.restart(); },
    restart() { sp.clear(); K.hero.position.copy(T_HERO); K.foe.position.copy(T_FOE); o.reset(x); },
    frame(t, dt, ev) {
      if (t > T_HIT + 0.3) K.foe.position.copy(shuffle(t)); else K.foe.position.copy(T_FOE);
      K.face(K.foe, K.hero.position); K.face(K.hero, K.foe.position);
      const from = K.hand(K.hero, 1.3), to = K.foe.position.clone().setY(1.0).add(V(-0.35, 0, 0));
      if (t >= T_FIRE && t < T_HIT) o.fly(x, from.clone().lerp(to, (t - T_FIRE) / (T_HIT - T_FIRE)), to.clone().sub(from).normalize(), t, dt, sp);
      if (ev(T_HIT)) { K.hop(0.08); o.hit(x, sp); }
      if (t >= T_HIT) o.hold(x, t - T_HIT, t, dt, sp);
      sp.step(dt);
    },
  };
}

const tangleB = tangleTake({
  letter: "B", title: "Болас",
  neu: "Летит болас: два железных груза на мокром канате, крутятся плашмя. Попал: грузы обегают ноги один круг, канат наматывается витками, и грузы с глухим стуком падают на пол по обе стороны (пыль, вмятины, брызги). Пока GROUND: враг прижат грузами, если ковыляет — волочит их по полу за собой. Конец: витки ослабевают, грузы остаются лежать и тают. Читается как «придавлен к земле»: не прыгнешь и не мигнёшь.",
  parts: "Железные шары и канат (цилиндр с текстурой пеньки), витки — торы; вмятины — плоский шейдер; пыль — мягкий дым; капли water.ts.",
  cost: "Лёгкий: ~7 мешей на враге на 2,5 с.",
  summary: "Болас: два груза обматывают ноги и падают на пол, враг тащит их за собой",
  init() {
    const iron = ironMat();
    const w = [0, 1].map(() => K.hold(new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), iron)));
    const rope = K.hold(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1, 6), ropeMat(1)));
    const tails = [0, 1].map(() => K.hold(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1, 6), ropeMat(1))));
    const rings = [0.24, 0.38, 0.52].map((y, i) => { const m = K.hold(new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.03, 6, 40), ropeMat(18))); m.baseY = y; m.tilt = [rand(-0.2, 0.2), rand(-0.2, 0.2)]; m.idx = i; return m; });
    return { w, rope, tails, rings, iron, lie: [V(), V()] };
  },
  reset(x) { [...x.w, x.rope, ...x.tails, ...x.rings].forEach((m) => (m.visible = false)); x.iron.opacity = 1; x.iron.transparent = true; x.dropped = false; },
  fly(x, p, d, t, dt, sp) {
    const a = t * 20, o = V(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45);
    x.w[0].position.copy(p).add(o); x.w[1].position.copy(p).sub(o); x.w.forEach((m) => (m.visible = true));
    span(x.rope, x.w[0].position, x.w[1].position); x.rope.visible = true;
    if (dt > 0 && Math.random() < 0.6) sp.drop(p.x, p.y, p.z, d.x * 8 + rand(-1, 1), rand(0, 1), d.z * 8 + rand(-1, 1), rand(0.03, 0.05));
  },
  hit(x, sp) { x.rope.visible = false; shed(sp, K.foe.position.clone().setY(0.5), 10, 0.4, [1, 2], [1, 2.4], [0.04, 0.065]); },
  hold(x, s, t, dt, sp) {
    const f = K.foe.position, WRAP = 0.24, DROP = 0.1, end = s > TANGLE.ground, k = end ? clamp01((s - TANGLE.ground) / 0.5) : 0;
    x.w.forEach((m) => (m.visible = k < 1));
    const side = V(1, 0, 0);
    x.rings.forEach((r) => {
      const on = clamp01((s - (r.idx / 3) * WRAP) / 0.06);
      r.visible = on > 0 && k < 1; r.position.set(f.x, r.baseY * (1 - k) + 0.04 * k, f.z);
      r.rotation.set(Math.PI / 2 + r.tilt[0] * (1 - k), 0, r.tilt[1] * (1 - k)); r.scale.setScalar(((0.47 + 0.2 * (1 - on)) * (1 + 0.3 * k)) / 0.47); r.material.opacity = 1 - smooth((k - 0.3) / 0.7);
    });
    if (s < WRAP) {
      // Round the legs once, closing in.
      const a = (s / WRAP) * TAU + Math.PI / 2, r = 0.9 - 0.4 * (s / WRAP);
      for (const [i, sg] of [[0, 1], [1, -1]]) x.w[i].position.set(f.x + Math.cos(a) * r * sg, 0.5 - 0.1 * i, f.z + Math.sin(a) * r * sg);
      x.tails.forEach((m) => (m.visible = false));
    } else {
      const kd = clamp01((s - WRAP) / DROP);
      for (const [i, sg] of [[0, 1], [1, -1]]) {
        const target = V(f.x + 0.18 * sg, 0.14, f.z + sg * 0.62);
        if (!x.dropped) x.lie[i].copy(target);
        // Lying, dragged along behind him when he moves (a little behind where he is).
        x.lie[i].lerp(target, 1 - Math.exp(-3 * dt));
        const hang = V(f.x, 0.45, f.z + sg * 0.55);
        x.w[i].position.copy(hang.lerp(x.lie[i], easeOut3(kd)));
        span(x.tails[i], V(f.x, 0.3 * (1 - k) + 0.04, f.z + sg * 0.45), x.w[i].position); x.tails[i].visible = true; x.tails[i].material.opacity = 1 - smooth((k - 0.3) / 0.7);
      }
      if (kd >= 1 && !x.dropped) {
        x.dropped = true;
        for (const i of [0, 1]) { const p = x.w[i].position; dent(p.x, p.z, 0.5, TANGLE.ground + 0.4, 0.8); K.dustRing(p.x, p.z, 0.15, 5, { op: 0.28, speed: 1.4, life: 0.5, size: [0.35, 0.8] }); sp.burst(p.x, p.z, 0.1, 0.1, 0.2, 5, [0.8, 1.8], [1.2, 2.2], [0.035, 0.055]); }
      }
    }
    x.iron.opacity = 1 - smooth((k - 0.4) / 0.6);
  },
});
const _y = V(0, 1, 0);
function span(m, a, b) { const d = b.clone().sub(a), L = d.length(); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(_y, d.normalize()); m.scale.set(1, Math.max(0.01, L), 1); }

// ======================================================================================================
// R: Anchor. Spun overhead 0.3 s, thrown along the ground at 20 m/s (3–9 m): the first enemy hit takes 14 damage, a
// 0.8 s stun and a 3 m knockback, and the Anchor stops there and lies 6 s as cover.
// ======================================================================================================
const ANCHOR = { windup: 0.3, spd: 20, kb: 3, stun: 0.8, cover: 6 };
const A0 = 0.25, A_REL = A0 + ANCHOR.windup, A_START = K.HOME.z - 0.9, A_STOP = K.FOE.z + 0.4 + 0.6;
// Where the lower fluke meets the floor as it slides (x): the anchor rolled 1.25 rad about its shank.
const FLUKE_X = 0.12 - 0.44 * Math.cos(1.25);
/** Seconds the groove takes to go once the Anchor lies, from its start to its end. */
const GROOVE_GONE = 1;
const A_HIT = A_REL + 0.05 + (A_START - A_STOP) / ANCHOR.spd, A_LOOP = 4.4;
const ANCHOR_NOW = "Сейчас в игре: модель-заглушка якоря, командная полоса пути на полу, при броске кольцо и искры, при попадании — обычный удар; пока лежит укрытием, ничего.";
const ANCHOR_TIME = "Раскрутка над головой 0,3 с · по земле 20 м/с, 3–9 м · первый враг: 14 урона, оглушение 0,8 с, отбрасывание 3 м · лежит укрытием 6 с (в макете короче) · кд 12 с, 25 энергии.";

function anchorTake(o) {
  let sp, A, ch, x;
  const head = () => K.hero.position.clone().setY(2.35);
  return {
    name: `Anchor · ${o.letter} «${o.title}»`, short: `Anchor ${o.letter}`, slot: "R", key: `R · компаньон · вариант ${o.letter}`, how: "code", loop: A_LOOP, wide: true,
    cam: { wide: [5, 10.5, 10.5], wideLook: [0, 0.4, -0.8] },
    now: ANCHOR_NOW, time: ANCHOR_TIME, neu: o.neu, parts: o.parts, cost: o.cost, summary: o.summary,
    init() { sp = new Spray(); A = K.hold(anchorRig()); ch = K.hold(chain(0.22)); x = o.init?.() ?? {}; this.restart(); },
    restart() { sp.clear(); A.visible = false; ch.visible = false; A.mat.transparent = true; A.mat.opacity = 1; x.done = false; o.reset?.(x); },
    frame(t, dt, ev) {
      const hero = K.hero, fw = V(0, 0, -1);
      // The spin: hung by its eye on a short chain, swung round over his head, crown out.
      if (t >= A0 && t < A_REL) {
        const k = (t - A0) / ANCHOR.windup, a = -Math.PI / 2 + k * k * TAU * 1.15 + 0.2, out = V(Math.cos(a), 0, Math.sin(a));
        const c = head(), pos = c.clone().addScaledVector(out, 1.0).setY(2.45);
        A.visible = true; A.lay(pos, out.clone().negate(), 0.25); A.tilt.rotation.x = Math.PI / 2 + 0.25;
        const eye = pos.clone().addScaledVector(out, -0.66), hnd = K.hand(hero, 1.9);
        ch.visible = true; chainSpan(ch, hnd, eye);
        o.spin?.({ sp, x, pos, out, k, dt, a });
      }
      // Let go: the chain is reeled back into his fist.
      if (t >= A_REL && t < A_REL + 0.12) { const k = (t - A_REL) / 0.12, hnd = K.hand(hero, 1.9), eye = A.position.clone(); chainSpan(ch, hnd, hnd.clone().lerp(eye, 1 - k)); }
      if (ev(A_REL + 0.12)) ch.visible = false;
      // Down to the floor and along it, crown first, a fluke biting the stone.
      if (t >= A_REL && t < A_HIT) {
        const fall = clamp01((t - A_REL) / 0.05), z = t < A_REL + 0.05 ? A_START : A_START - (t - A_REL - 0.05) * ANCHOR.spd;
        const pos = V(0.12, 2.3 + (0.5 - 2.3) * easeOut(fall), z);
        A.visible = true; A.lay(pos, V(0, 0, 1), 1.25 + 0.12 * Math.sin(t * 40)); A.tilt.rotation.x = Math.PI / 2;
        if (t >= A_REL + 0.05) o.slide?.({ sp, x, pos, from: A_START, run: A_START - z, dt });
      }
      if (ev(A_HIT)) { K.push(V(0, 0, A_STOP + 1), ANCHOR.kb, 0.2); o.hit?.({ sp, x, pos: V(0.12, 0.5, A_STOP), foe: K.foe.position.clone() }); }
      // Stopped: it falls over and lies there.
      if (t >= A_HIT) {
        const k = clamp01((t - A_HIT) / 0.16), pos = V(0.12, 0.5 + (0.14 - 0.5) * easeOut3(k), A_STOP);
        A.visible = true; A.lay(pos, V(0, 0, 1), 1.25 + (0.25 - 1.25) * easeOut3(k)); A.tilt.rotation.x = Math.PI / 2;
        if (ev(A_HIT + 0.16)) o.landed?.({ sp, x, pos });
        if (k >= 1) o.lie?.({ sp, x, pos, s: t - A_HIT, dt });
        const fade = clamp01((t - (A_LOOP - 0.3)) / 0.25); A.mat.opacity = 1 - fade;
      }
      sp.step(dt);
    },
  };
}

const anchorA = anchorTake({
  letter: "A", title: "Борозда",
  neu: "Железо по камню. Раскрутка: якорь на короткой цепи (той же, что у гарпуна) свистит над головой. Бросок: цепь втягивается в кулак, якорь падает и несётся по полу короной вперёд, лапа режет камень: за ним тёмная борозда со светлыми сколами по краям, из-под лапы короткие оранжевые искры и каменная крошка. Удар: звон — бледное ледяное кольцо и вспышка в точке удара, искры, с врага немного брызг воды. Лёг: лапа впилась в пол, вокруг вмятина и трещины; борозда плавно исчезает от начала к концу за секунду, вмятина держится, пока он лежит укрытием.",
  parts: "Цепь HarpoonChain, плоские шейдеры борозды и вмятины (нормальное смешивание), частицы-искры, мягкая пыль, K.wave для звона.",
  cost: "Лёгкий: две плоские сетки на 6 с, ~60 частиц за бросок.",
  summary: "Железо по камню: борозда с искрами из-под лапы, звон при ударе, вмятина под лежащим",
  init() { return {}; },
  reset(x) { x.groove?.removeFromParent(); x.groove = null; },
  slide({ x, pos, from, run, dt }) {
    if (!x.groove) { x.groove = K.hold(groove(from - A_STOP + 0.3, 0.17)); x.groove.position.set(FLUKE_X, 0.03, from); x.groove.rotation.y = Math.PI; x.L = from - A_STOP + 0.3; }
    x.groove.material.uniforms.uK.value = clamp01(run / x.L); x.groove.material.uniforms.uA.value = 1;
    const fl = V(FLUKE_X, 0.05, pos.z - 0.1);
    if (dt > 0) {
      K.P.emit(fl.x, fl.y + 0.03, fl.z, { n: 3, spd: 5, dx: 0, dz: 1, cone: 0.7, up: 0.9, col: SPARK[0], col2: SPARK[1], life: 0.22, size: 0.13, grav: 12 });
      if (Math.random() < 0.5) K.smoke(fl.x, 0.2, fl.z, V(rand(-0.5, 0.5), 0.4, 1.2), 0.5, 0.25, 0.7, 0.22, "#bfae92");
    }
  },
  hit({ sp, pos, foe }) {
    shed(sp, foe.clone().setY(0.9), 10, 0.3, [0.8, 1.8], [1, 2.6], [0.04, 0.07], V(0, 0, -1.2));
    K.flare(pos.x, 0.7, pos.z - 0.4, 1.8, 0.18, TUSK);
    K.wave(pos.x, pos.z - 0.4, 0.3, 1.9, 0.32, 0.18, 1.1);
    K.P.emit(pos.x, 0.7, pos.z - 0.5, { n: 18, spd: 6, dx: 0, dz: -1, cone: 0.9, up: 0.6, col: SPARK[0], col2: SPARK[1], life: 0.28, size: 0.14, grav: 10 });
    K.flare(foe.x, 1.1, foe.z, 1.1, 0.2);
  },
  landed({ x, pos }) {
    dent(pos.x - 0.35, pos.z - 0.1, 0.95, A_LOOP - A_HIT - 0.2, 0.85);
    K.dustRing(pos.x, pos.z, 0.4, 8, { op: 0.32, speed: 2, life: 0.6, size: [0.5, 1.2] });
    // The groove goes smoothly from where it began to where the Anchor lies, in a second.
    if (x.groove) { const g = x.groove; K.after(GROOVE_GONE, (k) => { g.material.uniforms.uGone.value = smooth(k); }); }
  },
});

// ======================================================================================================
// X: Heave-Ho. Wind-up 0.4 s, grabs an enemy within 3.5 m (±40°), spins it overhead 0.9 s, then throws it 8 m along
// his aim in 0.35 s: 24 damage, a wall slam on anything hard. Here a stone pillar stands 7 m off, so the throw slams.
// ======================================================================================================
const HEAVE = { cast: 0.4, hold: 0.9, dist: 8, dur: 0.35 };
const H0 = 0.2, H_GRAB = H0 + HEAVE.cast, H_LIFT = 0.16, H_THROW = H_GRAB + HEAVE.hold;
const H_DIR = V(-0.78, 0, -0.62).normalize();
const H_PILLAR = K.HOME.clone().addScaledVector(H_DIR, 8.1), H_LAND = K.HOME.clone().addScaledVector(H_DIR, 8.1 - 0.75 - 0.42);
const H_FLY = HEAVE.dur * (H_LAND.distanceTo(K.HOME) / HEAVE.dist), H_SLAM = H_THROW + H_FLY, H_LOOP = 3.6;
const HEAVE_NOW = "Сейчас в игре: при захвате — командное кольцо и пыль под врагом; пока крутит — командная полоса броска на полу (это остаётся); бросок — облако частиц палитры из-за головы; удар об стену — обычный слэм.";
const HEAVE_TIME = "Замах 0,4 с (стоит) · захват 3,5 м, ±40° · крутит над головой 0,9 с (UNSTOPPABLE, ходит ×0,4) · бросок 8 м за 0,35 с, 24 урона, о твёрдое — слэм (оглушение) · 100 энергии.";

function heaveTake(o) {
  let sp, body, pillar, x;
  const over = (a, r = 0.55) => K.hero.position.clone().add(V(Math.cos(a) * r, 2.4, Math.sin(a) * r));
  const angleAt = (t) => { const k = clamp01((t - H_GRAB - H_LIFT) / (HEAVE.hold - H_LIFT)); return Math.PI / 2 + TAU * 2.1 * k ** 1.6; };
  return {
    name: `Heave-Ho · ${o.letter} «${o.title}»`, short: `Heave ${o.letter}`, slot: "X", key: `X · ультимейт · вариант ${o.letter}`, how: "code", loop: H_LOOP, wide: true,
    cam: { wide: [1.5, 12.5, 11.5], wideLook: [-2.2, 0.6, 0.6] },
    now: HEAVE_NOW, time: HEAVE_TIME, neu: o.neu, parts: o.parts, cost: o.cost, summary: o.summary,
    init() {
      sp = new Spray(); body = K.hold(carried());
      pillar = K.hold(new THREE.Mesh(K.blockGeo(1.5, 2.4, 1.5, 3), K.stdMat("#a8987c")));
      pillar.position.set(H_PILLAR.x, 1.2, H_PILLAR.z); pillar.rotation.y = Math.atan2(H_DIR.x, H_DIR.z);
      x = o.init?.() ?? {}; this.restart();
    },
    restart() { sp.clear(); K.foe.visible = false; body.position.set(0, 0, 1.7); body.rotation.set(0, 0, 0); body.ring.visible = true; K.face(K.hero, body.position); K.face(body, K.hero.position); o.reset?.(x); },
    frame(t, dt, ev) {
      K.foe.visible = false;
      const hero = K.hero;
      if (t < H_GRAB) { K.face(hero, body.position); }
      if (ev(H_GRAB)) { body.ring.visible = false; o.grab?.({ sp, x, p: body.position.clone() }); }
      if (t >= H_GRAB && t < H_THROW) {
        const a = angleAt(t), lift = clamp01((t - H_GRAB) / H_LIFT), from = V(0, 0, 1.7), p = over(a);
        body.position.copy(from.lerp(p, easeOut(lift)));
        body.rotation.set(0, -a, (Math.PI / 2) * easeOut(lift));
        // He turns toward his aim while he swings.
        const k = clamp01((t - H_GRAB) / HEAVE.hold); hero.rotation.y = Math.PI + (Math.atan2(H_DIR.x, H_DIR.z) - Math.PI) * smooth(k);
        if (lift >= 1) o.spin?.({ sp, x, p, a, k, dt, t });
      }
      if (ev(H_THROW)) o.throw?.({ sp, x, p: body.position.clone() });
      if (t >= H_THROW && t < H_SLAM) {
        const k = (t - H_THROW) / H_FLY, start = over(angleAt(H_THROW - 1e-3)), end = H_LAND.clone().setY(1.0);
        const p = start.clone().lerp(end, k); p.y += Math.sin(Math.PI * k) * 0.5;
        body.position.copy(p); body.rotation.set(0, Math.atan2(H_DIR.x, H_DIR.z) + Math.PI / 2, Math.PI / 2 + k * 2.2);
        o.fly?.({ sp, x, p, k, dt });
      }
      if (ev(H_SLAM)) { body.position.copy(H_LAND); body.rotation.set(0, Math.atan2(-H_DIR.x, -H_DIR.z), 0); body.ring.visible = true; o.slam?.({ sp, x, p: H_LAND.clone() }); }
      if (t >= H_SLAM) body.position.copy(H_LAND);
      o.frame?.({ sp, x, t, dt });
      sp.step(dt);
    },
  };
}

const heaveA = heaveTake({
  letter: "A", title: "Водоворот",
  neu: "Схватил и поднял: из-под врага шлёпает вода. Пока крутит над головой: под ним на полу раскручивается водоворот (тёмная вода, пена по спиральным рукавам к глазу, пенный край), растёт до 2 м и вертится всё быстрее; с крутящегося тела по касательной летят брызги. Бросок: водоворот схлопывается и выплёскивает кольцо пены наружу; тело летит с хвостом брызг. Удар о столб: высокий выплеск воды вверх и назад, большое мокрое пятно у столба.",
  parts: "Новый шейдер водоворота и кольца пены (нормальное смешивание), капли и мокрый пол water.ts.",
  cost: "Средний: одна плоская сетка 1,3 с, ~250 капель за всё умение.",
  summary: "Под ним раскручивается водоворот, с тела летят брызги; удар о стену — высокий выплеск",
  init() { const w = K.hold(whirl(1.6)); w.visible = false; return { w }; },
  reset(x) { x.w.visible = false; },
  grab({ sp, p }) { sp.burst(p.x, p.z, 0.4, 0.1, 0.3, 14, [1.2, 2.6], [1.4, 2.8], [0.045, 0.08]); },
  spin({ sp, x, p, a, k, dt }) {
    const w = x.w, h = K.hero.position; w.visible = true; w.position.set(h.x, 0.036, h.z);
    w.scale.setScalar(0.4 + 1.7 * easeOut(k * 1.3)); w.material.uniforms.uA.value = smooth(k * 3); w.material.uniforms.uSpin.value = 1.6 + 3.2 * k;
    if (dt > 0) { const tan = V(-Math.sin(a), 0, Math.cos(a)), out = V(Math.cos(a), 0, Math.sin(a)), sp0 = 3 + 6 * k;
      for (let n = Math.floor((30 + 90 * k) * dt + Math.random()); n-- > 0;) sp.drop(p.x + rand(-0.4, 0.4) * tan.x, p.y + rand(-0.15, 0.15), p.z + rand(-0.4, 0.4) * tan.z, tan.x * sp0 * rand(0.8, 1.1) + out.x * rand(0.5, 2), rand(0, 1.6), tan.z * sp0 * rand(0.8, 1.1) + out.z * rand(0.5, 2), rand(0.04, 0.075)); }
  },
  throw({ x }) {
    const w = x.w, h = K.hero.position, s0 = w.scale.x;
    K.after(0.3, (k) => { w.scale.setScalar(s0 * (1 - 0.8 * easeOut(k))); w.material.uniforms.uA.value = 1 - k; }, () => (w.visible = false));
    foamRing(h.x, h.z, 0.8, 3.2, 0.55, 0.3);
  },
  fly({ sp, p, dt }) { if (dt > 0) for (let n = Math.floor(90 * dt + Math.random()); n-- > 0;) sp.drop(p.x + rand(-0.3, 0.3), p.y + rand(-0.2, 0.2), p.z + rand(-0.3, 0.3), H_DIR.x * rand(1, 4), rand(0, 1.5), H_DIR.z * rand(1, 4), rand(0.04, 0.07)); },
  slam({ sp, p }) {
    const face = p.clone().addScaledVector(H_DIR, 0.45);
    for (let i = 0; i < 46; i++) { const s = rand(-1, 1), side = V(-H_DIR.z, 0, H_DIR.x); sp.drop(face.x + side.x * s * 0.6, rand(0.5, 1.6), face.z + side.z * s * 0.6, -H_DIR.x * rand(0.5, 2.5) + side.x * s * 2, rand(3, 6.5), -H_DIR.z * rand(0.5, 2.5) + side.z * s * 2, rand(0.05, 0.11)); }
    wetPatch(p.x + H_DIR.x * 0.2, p.z + H_DIR.z * 0.2, 1.8, 2.2, 0.4);
    foamRing(p.x + H_DIR.x * 0.3, p.z + H_DIR.z * 0.3, 0.3, 1.8, 0.45, 0.2);
  },
});

K.kit("haul", {
  name: "Rosmar", body: BODY, pal: PAL,
  note: "Язык Росмара: морская вода, нарисованная как жидкость, в обычном смешивании (капли с тёмным ободком и бликом, шлепки, мокрый пол, высыхающий лужицами — как у Belly Slide и Blubber), тяжёлая цепь из тёмного железа (Harpoon), пеньковый канат и железо как предметы, освещённые сценой, без обводки. Выбрано 8 декабря: Gaff — прямой smear на каждом тычке, вода и яркое попадание только на заряженном 4-м; Tangle — болас; Anchor — борозда (уходит от начала к концу за секунду), немного брызг с врага при попадании; Heave-Ho — водоворот, вращается медленнее. Капли: ободок толще, вода светлее. Персонажи и якорь — заглушки.",
  takes: { gaffA, tangleB, anchorA, heaveA },
});
})();
