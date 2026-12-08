// Tenebra: tallow ivory wax, oxblood wine cloth, pale ivory flames, old dark tin (ART_STYLE.md §3); her candles burn in
// the approved "witch lights" flame (render/candleFlames.ts, take B): a teardrop with an ivory heart and a soft halo,
// lit in her Hex Candle's amber (#ffb347). Her Drip flies ivory (visual.core #fff6dc, glow #f3e3b3), her Hex Candle
// amber. Beside Pyra's fire her light is small, pale and still: a candle's flame, never a blaze; her darks are tallow
// and soot, never char and ember red.
//
// Three takes of her language, played on her core loop, as the buttons are used in a fight: a Drip at the enemy (a
// plain hit), the Hex Candle (the candle lit over the head, burning down for 3 s), Drips that feed it (none, one, two,
// three, loop after loop), and the candle going off: the burst on the bearer and half of it drained back into her.
// The owner chose take A («Воск»): she is made of wax, and the wax of the burst comes back to her as hot drops (her
// heal), more of them the more the candle was fed. B and C stay for comparison only.
// A: «Воск» (hot wax: drops, drips, a candle that melts down), B: «Ведьмины огни» (her flame: the shot is the flame
// that ends up on the candle, the burst sends it back to her), C: «Копоть и печать» (soot and a seal: a ring of runes
// round the head that counts the 3 s down).
(() => {
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const ZZ = V(0, 0, 1), UP = V(0, 1, 0);
const BODY = "#5e2228";
// Her light: the flame of her candles (pale ivory heart, amber body) — the Hex Candle's colour.
const PAL = { hot: "#fff6dc", yel: "#ffdf9e", main: "#ffb347", deep: "#c4661f", dark: "#2a1d12" };
// Wax, lit as a body (normal blend): highlight, warm ivory, tallow, its shadow, dark tallow (her tile).
const WAX = { hot: "#fffaf0", yel: "#ffc66e", main: "#f3e3b3", deep: "#a88a55", dark: "#3d3420" };
// Soot of a snuffed wick: a dark drop with an ivory light on it and an amber edge while it burns.
const SOOTP = { hot: "#fff6dc", yel: "#ffb347", main: "#3e342b", deep: "#17120e", dark: "#0c0907" };
const SOOT = "#2b231c";
const RGB = { hot: K.rgb(PAL.hot), main: K.rgb(PAL.main), deep: K.rgb(PAL.deep), wax: K.rgb(WAX.main), waxDeep: K.rgb(WAX.deep), soot: K.rgb("#5a4a3a"), sootDeep: K.rgb("#241c16") };
// The flame's own colours, as candleFlames.ts builds them from the colour it is lit in.
const LIT = new THREE.Color(PAL.main);
const FLAME = { hot: new THREE.Color("#fff3c4"), mid: LIT.clone().lerp(new THREE.Color(1, 1, 1), 0.3), edge: LIT.clone().multiply(new THREE.Color(1, 0.77, 0.6)) };
FLAME.halo = LIT.clone().lerp(FLAME.edge, 0.5);
// 1 until `from`, then easing out to 0 at 1: how everything here fades.
const tail = (k, from = 0.5) => { const x = clamp01((k - from) / (1 - from)); return 1 - x * x * (3 - 2 * x); };
// Her buttons (content: wick.ts). hitR is only where the demo's figure is reached.
const DRIP = { cast: 0.3, spd: 30, range: 10.5 }, HEX = { cast: 0.6, spd: 36, range: 12 };
const DOOM = { dur: 3, drain: 0.5 };
// Take A's burst by the candle's feeds n (0 to 3): [at none, more a feed]. The drain's drops are her heal coming back.
const BURST = { drain: [3, 3], runs: [7, 2], splash: [4, 2], pool: [0.8, 0.1] };
const HIT_R = 0.55, HAND_Y = 1.3;
// The doom's candle over a head, as Units.ts draws it (CANDLE), brought to the preview's smaller figure: its foot over
// the head, its height burning down from tall to a stub, its flame (candleFlames' 0.4 m at size 1) bigger with a feed.
const CANDLE = { y: 2.25, tall: 0.42, stub: 0.08, flame: 0.8, fed: 0.3 };
const FLAME_H = 0.4;
// Where her four candles stand on the stand-in (two on the hat, one on each shoulder), in its own space.
const WICKS = [V(-0.13, 2.04, -0.03), V(0.15, 2.0, 0.02), V(-0.42, 1.52, 0), V(0.42, 1.52, 0)];

// ---------- instanced quads ----------
const { PALU, NOISE, END } = K.GLSL;
const VARY = `varying vec2 vUv; varying float vA; varying float vT; varying float vS; varying float vE;`;
// A quad along its instance's z axis, turned about it to face the camera; vE its width over its length.
const AX_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); vec3 d=ax/max(L,1e-5);
  float W=length(M[0].xyz); vE=W/max(L,1e-4); vec3 side=normalize(cross(d,normalize(cameraPosition-c)));
  vec3 p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
// A quad facing the camera, turned on the screen by vS; uAnchor: where in the quad its point is (a flame stands on it).
const BB_VERT = `${VARY} uniform vec2 uAnchor;
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec2 S=vec2(length(M[0].xyz),length(M[1].xyz)); vE=length(M[2].xyz);
  vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec2 q=(uv-uAnchor)*S; float cs=cos(vS), sn=sin(vS); q=vec2(cs*q.x-sn*q.y,sn*q.x+cs*q.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(c+R*q.x+U*q.y,1.0); }`;
// Lying on the floor: centre, size, turned by vS.
const SPOT_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b; vE=1.0;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; float S=length(M[0].xyz);
  vec2 q=(uv-0.5)*S; float cs=cos(vS), sn=sin(vS); q=vec2(cs*q.x-sn*q.y,sn*q.x+cs*q.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(c+vec3(q.x,0.0,q.y),1.0); }`;
// A soft round glow with a hot heart (vT: how hot).
const GLOW_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float v=(exp(-r2*4.5)*0.65+exp(-r2*26.0)*(0.5+vT))*smoothstep(1.0,0.75,sqrt(r2))*vA;
  gl_FragColor=vec4(palCol(v*1.25+vT*0.35)*v*uGain,1.0);
  ${END}`;
// A thin ring in the air (vE its line's width, in the quad's half-size).
const RING_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q);
  float v=(exp(-pow((r-0.86)/max(vE,0.01),2.0))+smoothstep(0.86,0.2,r)*0.06)*vA;
  gl_FragColor=vec4(palCol(v*1.2+vT*0.4)*v*uGain,1.0);
  ${END}`;
// An ember: a hot thread in a soft halo, along its flight.
const STREAK_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float halo=exp(-r2*3.2)*smoothstep(1.0,0.6,sqrt(r2)); float thread=exp(-(q.x*q.x*60.0+q.y*q.y*2.5));
  float v=(halo*0.4+thread*(0.9+vT))*vA;
  gl_FragColor=vec4(palCol(v*1.5+vT*0.4)*v*uGain,1.0);
  ${END}`;
// Her flame (candleFlames.ts's, as approved): a teardrop round at the wick and drawn to a point, swaying by noise that
// rises up it, an ivory heart, a soft halo round the wick. The quad's point is the wick (uAnchor 0.5, 0.22); vT its
// seed, vE how far it is flared (1 as it burns, more: taller and hotter for a moment).
const FLAME_FRAG = `uniform float uGain,uTime; uniform vec3 uFHot,uFMid,uFEdge,uFHalo; ${PALU} ${VARY} ${NOISE}
void main(){ float fl=max(vE,1.0);
  float y=(vUv.y-0.22)/0.74; float xs=(vUv.x-0.5)/0.74; float x=xs*2.35*fl/(0.6+0.4*fl);
  x-=(noise(vec3(y*2.6-uTime*2.2,vT*7.31,0.0))-0.5)*0.22*smoothstep(0.1,1.0,y);
  float w=0.42*pow(clamp(y/0.28,0.0,1.0),0.5)*pow(clamp((1.0-y)/0.72,0.0,1.0),1.25);
  float d=abs(x)/max(w,1e-3);
  float body=(1.0-smoothstep(0.55,1.0,d))*smoothstep(0.0,0.06,y)*step(y,1.0);
  float core=(1.0-smoothstep(0.0,0.55,d))*(1.0-smoothstep(0.15,0.6+0.15*(fl-1.0),y));
  float r=length(vec2(vUv.x-0.5,vUv.y-0.22))/0.34; float halo=pow(max(0.0,1.0-r),2.2)*0.55*(0.7+0.3*fl);
  vec3 c=mix(mix(uFEdge,uFMid,smoothstep(0.0,0.8,1.0-d)),uFHot,core);
  gl_FragColor=vec4((c*body*1.4+uFHalo*halo)*vA*uGain,1.0);
  ${END}`;
// A drop along its flight (its head at the front): lit as a body from the upper left, a highlight on the head; vT how
// hot it is (an amber edge). Normal blend.
const DROP_FRAG = `uniform float uGain; ${PALU} ${VARY}
void main(){ vec2 p=vec2((vUv.x-0.5)*vE,vUv.y-0.5); float r=0.5*vE*0.92; float hc=0.5-r; float dist;
  if(p.y>=hc) dist=length(p-vec2(0.0,hc))/r;
  else { float t=clamp((p.y+0.5)/(hc+0.5),0.0,1.0); dist=abs(p.x)/max(r*pow(t,0.85),1e-4); }
  float a=(1.0-smoothstep(0.78,1.0,dist))*vA; if(a<0.01) discard;
  vec2 q=(p-vec2(0.0,hc))/r;
  vec3 c=mix(uEdge,uMid,clamp(0.62-0.4*q.x+0.2*q.y,0.0,1.0));
  c=mix(c,uYel,smoothstep(0.45,0.95,dist)*vT*0.9+vT*0.2);
  vec2 h=q-vec2(-0.32,0.3); c=mix(c,uCore,exp(-dot(h,h)*16.0)*0.95);
  gl_FragColor=vec4(c,a);
  ${END}`;
// A spot of wax on the floor: a blob with a soft, uneven edge, amber while hot (vT), setting to ivory. Normal blend.
const SPOT_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q); float n=noise(vec3(q*2.2,vS*3.1));
  float a=(1.0-smoothstep(0.62,0.95,r+(n-0.5)*0.35))*vA; if(a<0.01) discard;
  vec3 c=mix(uEdge,uMid,0.55+0.45*smoothstep(0.7,0.1,r)); c=mix(c,uYel,vT*smoothstep(0.9,0.2,r));
  c=mix(c,uCore,exp(-dot(q-vec2(-0.25,0.25),q-vec2(-0.25,0.25))*14.0)*0.6);
  gl_FragColor=vec4(c,a*0.95);
  ${END}`;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion(), _s = V(), _d = V();
function quads(vert, frag, max, { additive = true, gain = 1, order = 3, pal = PAL, anchor = [0.5, 0.5], extra = {} } = {}) {
  const m = K.mat(vert, frag, { uAnchor: { value: new THREE.Vector2(...anchor) }, ...extra }, { additive, side: THREE.DoubleSide, pal });
  m.uniforms.uGain.value = gain; K.timed(m);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = order; K.hold(mesh);
  const s = {
    n: 0,
    begin() { s.n = 0; },
    // Along an axis: centre, direction, length, width.
    ax(c, dir, len, w, a = 1, t = 0, ph = 0) {
      if (s.n >= max || len < 0.005 || a < 0.004) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(c, _q, _s.set(w, 1, len));
      mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, ph); s.n++;
    },
    // Facing the camera (or lying on the floor): point, size, alpha, heat/seed, turn, one more number.
    bb(c, size, a = 1, t = 0, rot = 0, ex = 1) {
      if (s.n >= max || size < 0.005 || a < 0.004) return;
      _m.compose(c, _q0, _s.set(size, size, ex)); mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, rot); s.n++;
    },
    end() { mesh.count = s.n; mesh.visible = s.n > 0; if (s.n) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; },
  };
  return s;
}
const flameUniforms = () => ({ uFHot: { value: FLAME.hot }, uFMid: { value: FLAME.mid }, uFEdge: { value: FLAME.edge }, uFHalo: { value: FLAME.halo } });

// ---------- strips that follow a shot ----------
// uRise lifts the older part of the strip (smoke rising off the path behind the shot).
const STRIP_VERT = `uniform vec3 uHead,uDir; uniform float uLen,uW,uRise; varying vec2 vUv;
void main(){ vUv=uv; float u=1.0-uv.y; vec3 c=uHead-uDir*u*uLen; c.y+=u*u*uRise; vec3 side=normalize(cross(uDir,normalize(cameraPosition-c)));
  gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.x-0.5)*uW*(0.5+0.9*u),1.0); }`;
// A thread of soot off a wick: thin and soft, its noise pinned to the path (uDist), widening and thinning as it rises.
const SMOKE_FRAG = `uniform float uGain,uFade,uDist,uLen,uTime; uniform vec3 uCol; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float x=(vUv.x-0.5)*2.0; float s=uDist-u*uLen;
  float wob=(noise(vec3(s*1.7,uTime*0.6,0.0))-0.5)*0.8*u;
  float n=fbm(vec3(s*2.2,x*1.5,uTime*0.4));
  float v=exp(-pow((x-wob)/(0.28+0.5*u),2.0))*(0.55+0.7*n)*pow(1.0-u,1.3)*smoothstep(0.0,0.12,u);
  gl_FragColor=vec4(uCol,clamp(v*uGain*uFade,0.0,1.0));
  ${END}`;
// A thread of her light (a drain): a hot line in a soft amber glow, beads of light running along it toward its head.
const THREAD_FRAG = `uniform float uGain,uFade,uDist,uLen,uTime; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float a=abs(vUv.x-0.5)*2.0;
  float core=exp(-a*a*22.0), halo=exp(-a*a*3.0)*0.35;
  float bead=pow(0.5+0.5*sin((u*uLen+uTime*7.0)*4.2),6.0)*exp(-a*a*6.0)*0.8;
  float v=(core+halo+bead)*smoothstep(0.0,0.05,u)*smoothstep(1.0,0.9,u);
  gl_FragColor=vec4(palCol(v*1.3)*v*uGain*uFade,1.0);
  ${END}`;
function strip(frag, w, gain, { pal = PAL, additive = true, rise = 0, col = SOOT } = {}) {
  const m = K.timed(K.mat(STRIP_VERT, frag, { uHead: { value: V() }, uDir: { value: V(0, 0, -1) }, uLen: { value: 0.01 }, uW: { value: w }, uFade: { value: 1 }, uDist: { value: 0 }, uRise: { value: rise }, uCol: { value: new THREE.Color(col) } }, { side: THREE.DoubleSide, pal, additive }));
  m.uniforms.uGain.value = gain;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 2, 32), m); mesh.frustumCulled = false; mesh.renderOrder = additive ? 3 : 2; mesh.visible = false;
  return K.hold(mesh);
}

// ---------- bodies of wax: what runs down a body, what pools ----------
// A pool of wax on the floor: spreading to uR (of the unit disc), uneven rim, a highlight, amber setting to ivory.
const POOLW_FRAG = `uniform float uR,uHeat,uA,uSeed; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float n=fbm(vec3(p*2.4,uSeed));
  float a=(1.0-smoothstep(uR*0.82,uR,r+(n-0.5)*0.35*uR))*uA; if(a<0.01) discard;
  vec3 c=mix(uEdge,uMid,0.55+0.45*smoothstep(uR,0.0,r)); c=mix(c,uYel,uHeat*smoothstep(uR,0.0,r));
  float rim=smoothstep(0.1,0.0,abs(r+(n-0.5)*0.35*uR-uR*0.85))*0.4; c=mix(c,uCore,rim+exp(-dot(p-vec2(-0.2,0.2)*uR,p-vec2(-0.2,0.2)*uR)/max(uR*uR*0.05,1e-3))*0.4);
  gl_FragColor=vec4(c,a*0.9);
  ${END}`;
// A ring of runes (take C): N marks round a band between two thin lines; uLeft the share still lit (a clock running down
// round the circle), uFed how much it was fed (the lines thicken), uDraw how much of it is traced. Additive, with its
// dark partner (uUnder) so it reads on the pale floor below it.
const SEAL_FRAG = `uniform float uA,uLeft,uFed,uDraw,uRot,uN,uSeed; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a01=fract(atan(p.x,-p.y)/6.2831853+uRot);
  float cell=floor(a01*uN); float f=fract(a01*uN);
  float on=step(cell/uN,uLeft-0.0001)*step(a01,uDraw);
  float glyph=step(0.45,noise(vec3(f*4.0,(r-0.78)*26.0,cell*3.1+uSeed)));
  float band=smoothstep(0.06,0.0,abs(r-0.78)-0.05)*smoothstep(0.0,0.12,f)*smoothstep(1.0,0.88,f);
  float lw=0.016+0.012*uFed; float lines=exp(-pow((r-0.93)/lw,2.0))+exp(-pow((r-0.63)/lw,2.0));
  float v=(band*(0.3+0.9*glyph)*on+lines*step(a01,uDraw)*(0.55+0.45*on))*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.25)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;

// ---------- the engine: shots, the candle, everything short-lived ----------
// A style draws one take: cast(e, s, k, dt), release(e, s), fly(e, s, head, d, dt), end(e, s) (s.kind "drip" | "hex";
// s.fed: a drip that feeds a burning candle), lit(e, c), burn(e, c, dt), burst(e, c). The engine aims, flies, keeps the
// candle and her four flames, and runs whatever lives.
function engine(style) {
  const e = { style };
  e.G = quads(BB_VERT, GLOW_FRAG, 160, { gain: 1.3, order: 6 });
  e.FL = quads(BB_VERT, FLAME_FRAG, 64, { gain: 1, order: 9, anchor: [0.5, 0.22], extra: flameUniforms() });
  e.ST = quads(AX_VERT, STREAK_FRAG, 160, { gain: 1.4, order: 7 });
  e.RG = quads(BB_VERT, RING_FRAG, 48, { gain: 1.2, order: 5 });
  e.DW = quads(AX_VERT, DROP_FRAG, 96, { additive: false, order: 8, pal: WAX });
  e.DS = quads(AX_VERT, DROP_FRAG, 64, { additive: false, order: 8, pal: SOOTP });
  e.SP = quads(SPOT_VERT, SPOT_FRAG, 96, { additive: false, order: 1, pal: WAX });
  // The flame flying along its flight (take B): its tip streaming back behind the wick, in a square quad.
  e.FA = quads(AX_VERT, FLAME_FRAG, 32, { gain: 1, order: 9, extra: flameUniforms() });
  const _fc = V();
  e.flameAx = (head, dir, L) => e.FA.ax(_fc.copy(head).addScaledVector(dir, -(0.5 - 0.22) * L), dir.clone().negate(), L, L, 1, 2.1);
  const all = [e.G, e.FL, e.FA, e.ST, e.RG, e.DW, e.DS, e.SP];
  let shots = [], lives = [];
  e.pool = (make, n) => { const items = Array.from({ length: n }, make).map((m) => ({ m, free: true }));
    return { take() { const x = items.find((i) => i.free); if (!x) return null; x.free = false; x.m.visible = true; x.m.material.uniforms.uFade.value = 1; return x.m; },
      give(m) { const x = items.find((i) => i.m === m); if (x) { x.free = true; x.m.visible = false; } } }; };
  e.live = (life, f, delay = 0, done) => lives.push({ life, age: -delay, f, done });
  e.stream = (life, rate, emit, delay = 0) => { let acc = 0; e.live(life, (k, age, dt) => { acc += rate * dt; while (acc >= 1) { acc -= 1; emit(k); } }, delay); };
  // A flame of hers (`size` as candleFlames' size: 1 is 0.4 m tall), standing on point p.
  e.flame = (p, size, a = 1, seed = 0, flare = 1, rot = 0) => e.FL.bb(p, (FLAME_H * size) / 0.74, a, seed, rot, flare);
  // A glow that blooms and goes.
  e.pop = (p, size, life, { hot = 1, a = 1, delay = 0 } = {}) => { p = p.clone(); e.live(life, (k) => e.G.bb(p, size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))), a * tail(k, 0) ** 1.2, hot * (1 - k)), delay); };
  e.ring = (p, r0, r1, life, { w = 0.05, a = 0.9, hot = 0.2, delay = 0 } = {}) => { p = p.clone();
    e.live(life, (k) => { const r = r0 + (r1 - r0) * easeOut(k); e.RG.bb(p, (r * 2) / 0.86, a * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), hot, 0, w / r); }, delay); };
  // Embers: quick sparks streaking out that slow and fade (s its scale; `up` lifts them).
  e.embers = (p, n, { spd = [3, 7], life = [0.3, 0.5], len = [0.16, 0.28], away = null, up = 0.4, w = 0.09 } = {}) => {
    for (let i = 0; i < n; i++) {
      const v = V(rand(-1, 1), rand(-0.3, 1) + up, rand(-1, 1)).normalize().multiplyScalar(rand(...spd)); if (away) v.addScaledVector(away, rand(1, 3));
      const q = p.clone(), L = rand(...len), lf = rand(...life), hot = rand(0.2, 0.9);
      e.live(lf, (k, age, dt) => { v.multiplyScalar(Math.exp(-5 * dt)); v.y += 1.2 * dt; q.addScaledVector(v, dt); e.ST.ax(q, v, L * (1 - 0.6 * k), w, tail(k, 0.15) ** 1.5, hot); });
    }
  };
  // A drop of wax flung from p with v: it falls, and where it meets the floor it sets as a spot that cools and goes.
  e.drop = (p, v, size, { hot = 0.8, set = 1.4, delay = 0, soot = false } = {}) => {
    p = p.clone(); let landed = false;
    e.live(2.2, (k, age, dt) => {
      if (landed) return;
      v.y -= 11 * dt; p.addScaledVector(v, dt);
      if (p.y <= 0.04) { landed = true; const at = p.clone().setY(0.03), s = size * rand(1.8, 2.6), rot = rand(0, TAU);
        if (!soot) e.live(set, (q) => e.SP.bb(at, s * (0.7 + 0.3 * easeOut(Math.min(1, q * 6))), tail(q, 0.45), hot * (1 - q) ** 1.5, rot));
        return; }
      (soot ? e.DS : e.DW).ax(p, v, size * 1.6, size, 1, hot);
    }, delay);
  };
  // An arc from a to b in `dur` (b may move: a function), rising `lift` m in its middle: step(p, dir, k) each frame.
  e.arc = (a, b, dur, lift, step, done, delay = 0) => { a = a.clone(); const p = a.clone(), q = V(), prev = V();
    e.live(dur, (k) => { const to = typeof b === "function" ? b() : b, x = easeOut(k) * 0.4 + k * 0.6; prev.copy(p);
      p.copy(a).lerp(to, x); p.y += Math.sin(Math.PI * x) * lift; q.copy(p).sub(prev); step(p, k > 0 ? q.normalize() : V(0, 1, 0), k); }, delay, done); };
  e.motes = (p, o) => K.P.emit(p.x, p.y, p.z, { col: RGB.hot, col2: RGB.deep, size: 0.13, life: 0.4, drag: 3, ...o });
  e.soot = (p, n, { spread = 0.25, rise = 1.2, life = 1.1, s0 = 0.35, s1 = 1.1, op = 0.4 } = {}) => {
    for (let i = 0; i < n; i++) K.smoke(p.x + rand(-spread, spread), p.y + rand(-0.1, 0.15), p.z + rand(-spread, spread), V(rand(-0.3, 0.3), rand(0.6, 1) * rise, rand(-0.3, 0.3)), life * rand(0.8, 1.2), s0, s1, op, SOOT, i * 0.03);
  };

  // ---------- her four flames, and the candle over the enemy's head ----------
  const _w = V();
  e.wick = (i) => { const h = K.hero, w = WICKS[i], f = h.rotation.y; return _w.set(h.position.x + w.x * Math.cos(f) + w.z * Math.sin(f), w.y, h.position.z - w.x * Math.sin(f) + w.z * Math.cos(f)).clone(); };
  e.heroFlare = 0;
  const candle = new THREE.Group();
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1, 12).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: "#f3e3b3", roughness: 0.6, emissive: "#3a2a12", emissiveIntensity: 0.4 }));
  candle.add(wax); K.hold(candle); candle.visible = false;
  e.candle = { g: candle, wax, on: false, t0: 0, fed: 0, flare: 0, scale: 1, tall: CANDLE.tall, grow: 1, top: V(), foot: V(), seed: rand(0, 9) };
  e.light = (t) => { const c = e.candle; Object.assign(c, { on: true, t0: t, fed: 0, flare: 0, grow: 0 }); candle.visible = true; };
  const candleFrame = (t, dt) => {
    const c = e.candle; if (!c.on) return;
    const left = clamp01(1 - (t - c.t0) / DOOM.dur);
    c.tall = CANDLE.stub + (CANDLE.tall - CANDLE.stub) * left;
    c.foot.set(K.foe.position.x, CANDLE.y + K.foe.position.y, K.foe.position.z);
    c.top.copy(c.foot).addScaledVector(UP, c.tall * c.grow);
    candle.position.copy(c.foot); wax.scale.set(c.scale, Math.max(0.001, c.tall * c.grow), c.scale);
    c.flare = Math.max(0, c.flare - dt * 2.6);
    style.burn?.(e, c, t, dt);
    if (c.grow > 0.6 && !c.hideFlame) e.flame(c.top, CANDLE.flame + CANDLE.fed * c.fed + c.flare * 0.8, 1, c.seed, 1 + c.flare);
    if (t - c.t0 >= DOOM.dur) { c.on = false; candle.visible = false; style.burst(e, c); }
  };

  // ---------- shots ----------
  const _head = V();
  e.fire = (o) => shots.push({ ...o, done: false, last: 0, acc: 0 });
  e.reset = () => { style.clear?.(e); for (const s of shots) for (const tr of s.trails ?? []) tr.pool.give(tr.m); shots = []; for (const l of lives) l.done?.(); lives = []; e.candle.on = false; candle.visible = false; e.heroFlare = 0; };
  e.step = (t, dt) => {
    for (const q of all) q.begin();
    for (const s of shots) {
      if (s.done || t < s.t0) continue;
      const B = s.kind === "hex" ? HEX : DRIP, tc = t - s.t0;
      if (tc < B.cast) { style.cast(e, s, tc / B.cast, dt); continue; }
      if (!s.p0) { s.p0 = K.hand(K.hero, HAND_Y); const f = K.foe.position; s.dir = V(f.x - s.p0.x, 0, f.z - s.p0.z).normalize();
        s.L = Math.min(B.range, Math.hypot(f.x - s.p0.x, f.z - s.p0.z) - HIT_R); s.tr = s.t0 + B.cast; s.trails = []; style.release(e, s); }
      const d = (t - s.tr) * B.spd;
      if (s.tEnd === undefined) {
        if (d < s.L) { style.fly(e, s, _head.copy(s.p0).addScaledVector(s.dir, d), d, dt); continue; }
        s.tEnd = t; s.hit = s.p0.clone().addScaledVector(s.dir, s.L);
        if (s.kind === "drip") s.fed = e.candle.on;
        style.end(e, s);
        if (s.kind === "hex") { e.light(t); style.lit(e, e.candle, s); }
        else if (s.fed) e.candle.fed = Math.min(3, e.candle.fed + 1);
        K.hop(s.kind === "hex" ? 0.12 : 0.07);
      }
      const k = (t - s.tEnd) / 0.13;
      if (k < 1) for (const tr of s.trails) { K.aim(tr.m, _head.copy(s.hit).addScaledVector(s.dir, -tr.back), s.dir, Math.min(s.L, tr.cap) * (1 - k), s.L); tr.m.material.uniforms.uFade.value = (1 - k) ** 1.3; }
      else { for (const tr of s.trails) tr.pool.give(tr.m); s.done = true; }
    }
    shots = shots.filter((s) => !s.done);
    candleFrame(t, dt);
    for (let i = lives.length - 1; i >= 0; i--) {
      const l = lives[i]; l.age += dt; if (l.age < 0) continue;
      const k = l.age / l.life; if (k >= 1) { l.done?.(); lives.splice(i, 1); continue; }
      l.f(k, l.age, dt);
    }
    // Her four candles, always burning; a drain arriving flares them.
    e.heroFlare = Math.max(0, e.heroFlare - dt * 1.8);
    for (let i = 0; i < 4; i++) e.flame(e.wick(i), 0.8 + 0.9 * e.heroFlare, 1, i * 1.7, 1 + 1.2 * e.heroFlare);
    for (const q of all) q.end();
  };
  e.trail = (s, pool, cap, back = 0) => { const m = pool.take(); if (m) s.trails.push({ m, pool, cap, back }); return m; };
  e.aimTrails = (s, head, d) => { for (const tr of s.trails) K.aim(tr.m, _head.copy(head).addScaledVector(s.dir, -tr.back), s.dir, Math.min(d, tr.cap), d); };
  // The drain: what goes back to her ends on her candles (each arrival flares them).
  e.home = () => e.wick(0).lerp(e.wick(1), 0.5);
  style.make?.(e);
  return e;
}

// ======================================================================================================
// Take A: «Воск». Her shots are hot wax: a glossy drop that drips as it flies, wax that sets where it falls. The
// candle is wax gathered over the head; it goes off by melting down all at once, the wax running down the body.
// ======================================================================================================
const waxTake = {
  make(e) { e.heat = e.pool(() => strip(SMOKE_FRAG, 0.22, 0.32, { additive: false, rise: 0.35, col: "#6e5a3e" }), 4);
    e.pools = Array.from({ length: 2 }, () => { const m = K.hold(K.floorMesh(POOLW_FRAG, 1, { uR: { value: 0 }, uHeat: { value: 1 }, uA: { value: 0 } }, { additive: false, pal: WAX, order: 1 })); m.visible = false; return m; }); },
  clear(e) { for (const m of e.pools) m.visible = false; },
  cast(e, s, k, dt) {
    const h = K.hand(K.hero, HAND_Y), ee = easeOut(k), dir = K.dirTo(K.hero.position, K.foe.position);
    const big = s.kind === "hex", sz = (big ? 0.34 : 0.2) * (0.3 + 0.7 * ee);
    e.DW.ax(h, dir, sz * 1.5, sz, Math.min(1, k * 4), 0.4 + 0.6 * ee);
    e.G.bb(h, (big ? 1.2 : 0.7) * ee, 0.45, 0.2);
    if (big) e.flame(h.clone().addScaledVector(UP, sz * 0.45), 0.55 * ee, Math.min(1, k * 3), 3.3);
    // Heat drawn into the hand.
    s.acc += (big ? 26 : 14) * dt;
    while (s.acc >= 1) { s.acc -= 1; const o = V(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.5, 0.8)), at = h.clone().add(o), v = o.multiplyScalar(-1 / 0.2), L = v.length();
      e.motes(at, { spd: L, dx: v.x / L, dz: v.z / L, cone: 0, vy: v.y, life: 0.2, drag: 0, size: 0.1 }); }
  },
  release(e, s) {
    const big = s.kind === "hex";
    e.trail(s, e.heat, big ? 2.2 : 1.4, 0.1);
    e.pop(s.p0, big ? 1.3 : 0.8, 0.18, { a: 0.8 });
    for (let i = 0; i < (big ? 4 : 2); i++) e.drop(s.p0, V(rand(-1.5, 1.5), rand(1, 2.5), rand(-1.5, 1.5)).addScaledVector(s.dir, rand(0.5, 2)), rand(0.06, 0.09));
  },
  fly(e, s, head, d) {
    const big = s.kind === "hex", L = big ? 0.62 : 0.4, W = big ? 0.42 : 0.26;
    e.DW.ax(head, s.dir, L, W, 1, big ? 1 : 0.7);
    e.G.bb(head, big ? 1.4 : 0.8, big ? 0.55 : 0.35, 0.15);
    if (big) e.flame(head.clone().addScaledVector(UP, 0.14).addScaledVector(s.dir, -0.12), 0.75, 1, 5.1, 1.2);
    e.aimTrails(s, head, d);
    const every = big ? 0.5 : 0.7;
    while (s.last + every < d) { s.last += every; e.drop(s.p0.clone().addScaledVector(s.dir, s.last), V(rand(-0.4, 0.4), rand(-0.5, 0.4), rand(-0.4, 0.4)).addScaledVector(s.dir, 2), rand(0.05, big ? 0.09 : 0.07), { hot: 0.9 }); }
  },
  end(e, s) {
    const h = s.hit, dir = s.dir;
    if (s.kind === "drip" && s.fed) {
      // The splash runs up into the candle: drops fly up to it, its flame jumps.
      e.pop(h, 0.9, 0.18, { a: 0.7 });
      for (let i = 0; i < 4; i++) { const sz = rand(0.06, 0.09);
        e.arc(h.clone().add(V(rand(-0.2, 0.2), rand(-0.1, 0.2), rand(-0.2, 0.2))), () => e.candle.foot.clone().addScaledVector(UP, e.candle.tall * 0.5), 0.26, 0.35, (p, v) => { e.DW.ax(p, v, sz * 1.7, sz, 1, 0.9); e.G.bb(p, 0.35, 0.4, 0.3); },
          i === 0 ? () => { const c = e.candle; c.flare = 1; c.scale = 1 + 0.12 * c.fed; e.ring(c.top, 0.12, 0.6, 0.25, { w: 0.04, a: 0.8 }); e.embers(c.top, 6, { spd: [1.5, 3], up: 1.2 }); } : null, i * 0.03); }
      for (let i = 0; i < 3; i++) e.drop(h, V(rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5)).addScaledVector(dir, -1), rand(0.05, 0.08));
      return;
    }
    // A splash of hot wax: drops thrown back and to the sides fall and set on the floor round the feet.
    e.pop(h, s.kind === "hex" ? 1.5 : 1.0, 0.2, { a: 0.85 });
    e.ring(h, 0.15, s.kind === "hex" ? 0.9 : 0.6, 0.2, { w: 0.04, a: 0.7 });
    for (let i = 0; i < (s.kind === "hex" ? 6 : 7); i++) e.drop(h, V(rand(-1, 1), rand(0.3, 1.6), rand(-1, 1)).normalize().multiplyScalar(rand(2, 4)).addScaledVector(dir, -rand(0.5, 1.5)), rand(0.06, 0.1));
    e.motes(h, { n: 8, spd: 4, vy: 0.8, up: 0.4, life: 0.35, grav: 3 });
  },
  lit(e, c, s) {
    // The rest of the wax flies up and gathers into the candle; the wick catches.
    c.grow = 0; c.hideFlame = false;
    for (let i = 0; i < 6; i++) { const sz = rand(0.06, 0.1);
      e.arc(s.hit.clone().add(V(rand(-0.25, 0.25), rand(-0.1, 0.2), rand(-0.25, 0.25))), () => c.foot.clone().addScaledVector(UP, 0.1), 0.2, 0.4, (p, v) => e.DW.ax(p, v, sz * 1.7, sz, 1, 0.9), null, i * 0.02); }
    e.live(0.22, (k) => { c.grow = easeOut(k); }, 0.18, () => { c.grow = 1; e.pop(c.top, 0.9, 0.25, { a: 0.8 }); c.flare = 0.8; });
  },
  burn(e, c, t) {
    // Wax runs down the candle as it burns: a drip down its side now and then.
    if ((c.nextDrip ?? 0) < t) { c.nextDrip = t + rand(0.35, 0.6); const a = rand(0, TAU); e.drop(c.foot.clone().add(V(Math.cos(a) * 0.09, c.tall * c.grow * 0.6, Math.sin(a) * 0.09)), V(Math.cos(a) * 0.3, -0.2, Math.sin(a) * 0.3), 0.04, { hot: 0.5, set: 1 }); }
  },
  burst(e, c) {
    // The candle melts down all at once: the flame flares and is gone, a ring, molten wax running down the body into a
    // pool round the feet that sets. She is made of wax: the wax comes back to her as hot drops, her heal, and the
    // more the candle was fed the more of it there is (BURST: by its feeds, 0 to 3).
    const top = c.top.clone(), f = K.foe.position, n = c.fed;
    e.live(0.28, (k) => e.flame(top, (CANDLE.flame + CANDLE.fed * c.fed) * (1 + (2.2 + 0.4 * n) * Math.sin(Math.PI * Math.min(1, k * 1.4))), tail(k, 0.5), c.seed, 2.2));
    e.pop(top, 2.4, 0.35, { a: 0.9 }); e.ring(top.clone().addScaledVector(UP, -0.1), 0.2, 1.4, 0.28, { w: 0.07, a: 1 });
    e.embers(top, 12, { spd: [3, 7], up: 0.3 });
    const pool = e.pools.find((p) => !p.visible);
    // Runs of molten wax down the body: streaks sliding from the head, longer as they go, cooling as they slow.
    const front = Math.atan2(K.hero.position.x - f.x, K.hero.position.z - f.z);
    for (let i = 0; i < BURST.runs[0] + BURST.runs[1] * n; i++) { const ang = front + rand(-1.3, 1.3), y1 = rand(0.25, 1.1), w = rand(0.07, 0.12), sp = rand(0.5, 0.8);
      e.live(1.15, (k) => { const q = easeOut(Math.min(1, k / sp)), y = 1.95 - (1.95 - y1) * q, len = 0.12 + (1.95 - y) * 0.55, fp = K.foe.position;
        const p = V(fp.x + Math.sin(ang) * 0.43, y + len * 0.5, fp.z + Math.cos(ang) * 0.43);
        e.DW.ax(p, V(0, -1, 0), len, w, tail(k, 0.6), 0.9 * (1 - q)); }, rand(0, 0.12)); }
    if (pool) { pool.visible = true; const u = pool.material.uniforms; u.uSeed.value = rand(0, 40); pool.position.set(f.x, 0.025, f.z); pool.scale.setScalar(1.4);
      e.live(1.6, (k) => { u.uR.value = (BURST.pool[0] + BURST.pool[1] * n) * easeOut(Math.min(1, k * 3)); u.uHeat.value = (1 - k) ** 1.5; u.uA.value = tail(k, 0.6); }, 0.28, () => { pool.visible = false; }); }
    for (let i = 0; i < BURST.splash[0] + BURST.splash[1] * n; i++) e.drop(top, V(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)).normalize().multiplyScalar(rand(1.5, 3.5)), rand(0.06, 0.1));
    // The drain: glowing drops in arcs back to her candles, as many as the candle was fed for; each arrival flares them.
    const back = BURST.drain[0] + BURST.drain[1] * n, grow = 1 + 0.12 * n;
    for (let i = 0; i < back; i++) { const sz = rand(0.07, 0.1) * grow;
      e.arc(top.clone().add(V(rand(-0.25, 0.25), rand(-0.1, 0.1), rand(-0.25, 0.25))), () => e.wick(i % 4), rand(0.45, 0.6), rand(1.1, 2.2), (p, v) => { e.DW.ax(p, v, sz * 1.8, sz, 1, 1); e.G.bb(p, 0.55 * grow, 0.6, 0.6); },
        () => { e.heroFlare = Math.min(1, e.heroFlare + 1.6 / back); e.pop(e.wick(i % 4), 0.6, 0.2, { a: 0.7 }); }, 0.16 + (i * 0.32) / back); }
  },
};

// ======================================================================================================
// Take B: «Ведьмины огни». Her shots are her own flame thrown: a teardrop of it flying wick first with a thread of
// soot off it. The Hex Candle's flame is the one that ends up on the candle; when it goes off it flares into a column
// and flies back to her, onto her own candles.
// ======================================================================================================
const flameTake = {
  make(e) { e.smk = e.pool(() => strip(SMOKE_FRAG, 0.3, 0.38, { additive: false, rise: 0.55 }), 4);
    e.cols = Array.from({ length: 2 }, () => { const m = K.hold(K.pillar(0.62, 3.0, { rise: 1.8, pal: PAL })); m.visible = false; return m; }); },
  clear(e) { for (const m of e.cols) m.visible = false; },
  cast(e, s, k, dt) {
    const h = K.hand(K.hero, HAND_Y), ee = easeOut(k), big = s.kind === "hex";
    e.flame(h, (big ? 1.25 : 0.75) * (0.25 + 0.75 * ee), Math.min(1, k * 3), 2.2, 1 + 0.4 * ee);
    e.G.bb(h.clone().addScaledVector(UP, 0.12), (big ? 1.2 : 0.7) * ee, 0.4, 0.2);
    if (big) for (let i = 0; i < 2; i++) { const a = k * 9 + i * Math.PI, o = V(Math.cos(a) * 0.36, 0.12 + 0.1 * Math.sin(a * 0.5), Math.sin(a) * 0.36);
      e.flame(h.clone().add(o), 0.4 * ee, Math.min(1, k * 3), 4 + i); }
  },
  release(e, s) {
    const big = s.kind === "hex";
    e.trail(s, e.smk, big ? 2.8 : 1.8, 0.15);
    e.pop(s.p0, big ? 1.3 : 0.8, 0.16, { a: 0.8 }); e.ring(s.p0, 0.1, big ? 0.55 : 0.35, 0.16, { w: 0.03, a: 0.6 });
    e.motes(s.p0, { n: big ? 10 : 6, spd: 5, dx: s.dir.x, dz: s.dir.z, cone: 0.4, vy: 0.5, life: 0.35 });
  },
  fly(e, s, head, d) {
    const big = s.kind === "hex", L = big ? 0.95 : 0.6;
    // The flame flies wick first: its tip streams back along the flight.
    e.flameAx(head, s.dir, L);
    e.G.bb(head, big ? 1.5 : 0.9, big ? 0.5 : 0.35, 0.2);
    if (big) for (let i = 0; i < 2; i++) { const a = d * 1.6 + i * Math.PI, side = V(s.dir.z, 0, -s.dir.x);
      e.flame(head.clone().addScaledVector(side, Math.cos(a) * 0.4).addScaledVector(UP, Math.sin(a) * 0.4 - 0.05), 0.42, 1, 6 + i, 1.1); }
    e.aimTrails(s, head, d);
  },
  end(e, s) {
    const h = s.hit, dir = s.dir;
    if (s.kind === "hex") { e.pop(h, 1.2, 0.2, { a: 0.7 }); e.embers(h, 7, { away: dir.clone().multiplyScalar(-0.5) }); return; }
    if (s.fed) {
      // The flame leaps up from where it struck onto the candle's: it jumps taller.
      e.pop(h, 0.8, 0.15, { a: 0.6 });
      e.arc(h, () => e.candle.top, 0.2, 0.3, (p) => e.flame(p, 0.6, 1, 8.8, 1.3), () => { const c = e.candle; c.flare = 1.2; e.ring(c.top.clone().addScaledVector(UP, 0.1), 0.12, 0.65, 0.25, { w: 0.04, a: 0.85 }); e.embers(c.top, 6, { spd: [1.5, 3], up: 1.4 }); });
      return;
    }
    // A plain hit: the flame bursts into embers and a puff of soot.
    e.pop(h, 1.1, 0.18, { a: 0.85 }); e.ring(h, 0.15, 0.7, 0.2, { w: 0.04, a: 0.75 });
    e.embers(h, 9, { away: dir.clone().multiplyScalar(-0.6) });
    e.soot(h, 2, { s0: 0.3, s1: 0.8, op: 0.32, life: 0.9 });
  },
  lit(e, c, s) {
    // The shot's flame rises off the body and settles on the wick of the candle standing up under it.
    c.grow = 0; c.hideFlame = true;
    e.live(0.16, (k) => { c.grow = easeOut(k); });
    e.arc(s.hit, () => c.top, 0.26, 0.25, (p, v, k) => e.flame(p, 1.4 - 0.6 * k, 1, 1.3, 1.2), () => { c.hideFlame = false; c.flare = 0.6; e.pop(c.top, 0.8, 0.22, { a: 0.6 }); });
  },
  burst(e, c) {
    // The flame flares into a column of pale fire round the body; the wick is snuffed (a curl of soot); the flame
    // leaves as a wisp that flies back to her and splits onto her four candles.
    const top = c.top.clone(), f = K.foe.position;
    const col = e.cols.find((m) => !m.visible);
    if (col) { col.visible = true; col.position.set(f.x, 0, f.z); const u = col.material.uniforms;
      e.live(0.5, (k) => { col.position.set(K.foe.position.x, 0, K.foe.position.z); col.scale.set(0.8 + 0.4 * easeOut(k), 0.4 + 0.75 * easeOut(Math.min(1, k * 3)), 0.8 + 0.4 * easeOut(k)); u.uA.value = 1.3 * (k < 0.15 ? k / 0.15 : tail(k, 0.15)); }, 0, () => { col.visible = false; }); }
    e.live(0.22, (k) => e.flame(top, (CANDLE.flame + CANDLE.fed * c.fed) * (1 + 3 * Math.sin(Math.PI * k)), 1 - k * k, c.seed, 2.5));
    e.pop(top.clone().addScaledVector(UP, -0.6), 2.6, 0.32, { a: 0.85 });
    K.wave(f.x, f.z, 0.4, 1.9, 0.4, 0.3, 1.1);
    e.embers(V(f.x, 1.0, f.z), 14, { spd: [2, 5], up: 1.2, life: [0.4, 0.7] });
    e.soot(top, 4, { spread: 0.08, rise: 1.6, s0: 0.2, s1: 1.0, op: 0.5, life: 1.3 });
    // The wisp: one flame in an arc, splitting near her into four that land on her candles.
    e.arc(top, () => e.home().addScaledVector(UP, 0.5), 0.42, 1.8, (p, v) => { e.flame(p, 1.5, 1, 2.9, 1.3); e.G.bb(p.clone().addScaledVector(UP, 0.2), 1.1, 0.4, 0.2); },
      () => { const from = e.home().addScaledVector(UP, 0.5);
        for (let i = 0; i < 4; i++) e.arc(from, () => e.wick(i), 0.16, 0.15, (p) => e.flame(p, 0.8, 1, i * 1.7, 1.2), () => { e.heroFlare = Math.min(1, e.heroFlare + 0.3); }); }, 0.12);
  },
};

// ======================================================================================================
// Take C: «Копоть и печать». Her shots are soot with a burning edge, and her hex is a seal: a ring of runes traced in
// the air carries the candle, settles round the head under it and goes out a rune at a time as its 3 s run down. When
// the last goes out the seal snaps shut, the soot is drawn in and bursts, and a thread of light carries the drain back.
// ======================================================================================================
const sealTake = {
  make(e) { e.smk = e.pool(() => strip(SMOKE_FRAG, 0.24, 0.45, { additive: false, rise: 0.3 }), 4);
    e.thr = e.pool(() => strip(THREAD_FRAG, 0.2, 1.4), 2);
    const seal = () => { const m = K.under(K.floorMesh(SEAL_FRAG, 1, { uA: { value: 0 }, uLeft: { value: 1 }, uFed: { value: 0 }, uDraw: { value: 1 }, uRot: { value: 0 }, uN: { value: 12 } }, { pal: PAL, order: 5 }), 0.5); m.visible = false; return K.hold(m); };
    e.seals = [seal(), seal(), seal()]; },
  clear(e) { for (const m of e.seals) m.visible = false; },
  takeSeal(e) { const m = e.seals.find((x) => !x.visible); if (m) m.visible = true; return m; },
  cast(e, s, k) {
    const h = K.hand(K.hero, HAND_Y), ee = easeOut(k), dir = K.dirTo(K.hero.position, K.foe.position);
    if (s.kind === "hex") {
      // The seal traced in the air before her, round a flame.
      s.seal = s.seal ?? this.takeSeal(e); const m = s.seal;
      if (m) { const u = m.material.uniforms; m.position.copy(h).addScaledVector(dir, 0.2); m.scale.setScalar(0.48); u.uDraw.value = ee; u.uA.value = 1.1; u.uRot.value = 0; }
      e.flame(h.clone().addScaledVector(dir, 0.2), 0.7 * ee, Math.min(1, k * 3), 7.7);
    } else {
      e.DS.ax(h, dir, 0.3 * (0.3 + 0.7 * ee), 0.2 * (0.3 + 0.7 * ee), Math.min(1, k * 4), ee);
      e.G.bb(h, 0.5 * ee, 0.35, 0.1);
    }
  },
  release(e, s) {
    e.trail(s, e.smk, s.kind === "hex" ? 2.4 : 1.6, 0.1);
    e.pop(s.p0, 0.8, 0.15, { a: 0.7 });
    e.soot(s.p0, 1, { s0: 0.2, s1: 0.6, op: 0.3, life: 0.6 });
  },
  fly(e, s, head, d) {
    if (s.kind === "hex") {
      const m = s.seal; if (m) { m.position.copy(head); m.scale.setScalar(0.5); m.material.uniforms.uRot.value = d * 0.12; m.material.uniforms.uDraw.value = 1; }
      e.flame(head, 0.85, 1, 7.7, 1.15); e.G.bb(head, 1.1, 0.4, 0.2);
    } else { e.DS.ax(head, s.dir, 0.42, 0.27, 1, 1); e.G.bb(head, 0.75, 0.3, 0.1); }
    e.aimTrails(s, head, d);
  },
  end(e, s) {
    const h = s.hit, dir = s.dir;
    if (s.kind === "hex") { e.pop(h, 1.2, 0.2, { a: 0.7 }); e.soot(h, 2, { s0: 0.3, s1: 0.9, op: 0.35 }); return; }
    // A blot of soot on the body, a spark of the seal at its heart.
    e.soot(h, s.fed ? 2 : 3, { s0: 0.3, s1: 0.9, op: 0.42, life: 1 });
    e.pop(h, 0.9, 0.15, { a: 0.7 }); e.ring(h, 0.12, 0.5, 0.18, { w: 0.035, a: 0.7 });
    e.embers(h, 5, { away: dir.clone().multiplyScalar(-0.5), spd: [2, 5] });
    if (s.fed) {
      // Fed: soot drawn up into the candle in a thin curl, the seal's lines grow heavier and its runes flash.
      for (let i = 0; i < 3; i++) e.arc(h.clone().add(V(rand(-0.15, 0.15), 0, rand(-0.15, 0.15))), () => e.candle.foot, 0.3, 0.3, (p, v) => e.DS.ax(p, v, 0.18, 0.12, 0.9, 0.8), i ? null : () => { const c = e.candle; c.flare = 0.9; c.pulse = 1; }, i * 0.04);
    }
  },
  lit(e, c, s) {
    // The seal rises off the body and settles round the head; the candle stands up in its middle.
    c.grow = 0; c.hideFlame = true; c.seal = s.seal; s.seal = null; c.pulse = 0;
    const m = c.seal, from = s.hit.clone();
    if (m) e.live(0.24, (k) => { const q = easeOut(k); m.position.copy(from).lerp(c.foot.clone().addScaledVector(UP, -0.05), q); m.scale.setScalar(0.5 + 0.18 * q); m.material.uniforms.uLeft.value = 1; m.material.uniforms.uFed.value = 0; });
    e.live(0.18, (k) => { c.grow = easeOut(k); }, 0.12, () => { c.hideFlame = false; e.pop(c.top, 0.8, 0.2, { a: 0.6 }); });
  },
  burn(e, c, t, dt) {
    const m = c.seal; if (!m) return; const u = m.material.uniforms, left = clamp01(1 - (t - c.t0) / DOOM.dur);
    m.position.copy(c.foot).addScaledVector(UP, -0.05); u.uLeft.value = left; u.uRot.value += dt * 0.05;
    c.pulse = Math.max(0, (c.pulse ?? 0) - dt * 3); u.uFed.value = c.fed + 1.5 * c.pulse; u.uA.value = 1 + 0.8 * c.pulse;
  },
  burst(e, c) {
    // The seal snaps shut on the candle, the soot round the body is drawn in, then the burst: pale flame, embers, a
    // plume of soot; a thread of light from the body to her carries the drain.
    const top = c.top.clone(), f = K.foe.position, m = c.seal; c.seal = null;
    if (m) { const u = m.material.uniforms, s0 = m.scale.x; u.uLeft.value = 1;
      e.live(0.14, (k) => { m.scale.setScalar(s0 * (1 - 0.85 * k * k)); u.uA.value = 1.6 * (1 - k * 0.3); }, 0, () => { m.visible = false; }); }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, p = V(f.x + Math.cos(a) * 1.1, 1.2, f.z + Math.sin(a) * 1.1);
      K.smoke(p.x, p.y, p.z, V(f.x - p.x, 0.5, f.z - p.z).multiplyScalar(7), 0.18, 0.7, 0.35, 0.4, SOOT); }
    e.live(0.3, (k) => e.flame(top, (CANDLE.flame + CANDLE.fed * c.fed) * (1 + 2.6 * Math.sin(Math.PI * k)), tail(k, 0.4), c.seed, 2.4), 0.12);
    e.pop(V(f.x, 1.4, f.z), 2.6, 0.35, { a: 0.9, delay: 0.12 }); e.ring(V(f.x, 1.4, f.z), 0.3, 1.6, 0.3, { w: 0.07, a: 1, delay: 0.12 });
    e.live(0.01, () => {}, 0.12, () => { e.embers(V(f.x, 1.4, f.z), 14, { spd: [3, 7] }); e.soot(top, 4, { spread: 0.15, rise: 1.8, s0: 0.3, s1: 1.3, op: 0.5, life: 1.4 }); });
    // The drain: a thread drawn from the body to her, light running along it.
    const thr = e.thr.take();
    if (thr) e.live(0.55, (k) => { const a = V(K.foe.position.x, 1.2, K.foe.position.z), b = e.home(), d = b.clone().sub(a), L = d.length();
      K.aim(thr, a.clone().addScaledVector(d, Math.min(1, k * 4)), d.normalize(), L * Math.min(1, k * 4), 0); thr.material.uniforms.uFade.value = tail(k, 0.55); }, 0.16, () => { e.thr.give(thr); });
    for (let i = 0; i < 4; i++) e.arc(V(f.x, 1.2, f.z), () => e.wick(i), 0.38, 0.15, (p) => e.G.bb(p, 0.4, 0.85, 0.8), () => { e.heroFlare = Math.min(1, e.heroFlare + 0.3); }, 0.22 + i * 0.05);
  },
};

// ---------- the stage: her and the enemy; the loop ----------
const FOE_AT = V(0.9, 0, -1.4);
// The candle is fed 0, 1, 2, 3 times in turn, loop after loop (a drip every 0.7 s, as her button fires).
const SHOTS = [{ t0: 0.1, kind: "drip" }, { t0: 0.95, kind: "hex" }, { t0: 2.3, kind: "drip", feed: 1 }, { t0: 3.0, kind: "drip", feed: 2 }, { t0: 3.7, kind: "drip", feed: 3 }];
const LOOP = 6.4;
const place = () => { K.foe.position.copy(FOE_AT); K.face(K.foe, K.HOME); K.face(K.hero, FOE_AT); K.ally.visible = false; };
const NOW = "Сейчас в игре: общее ядро снаряда (projectileCore) в её цветах — Drip слоновой костью, Hex Candle янтарём, общее попадание частицами. Свеча над головой (doom) уже нарисована её пламенем; подпитка — горстка частиц и «+1», взрыв — частицы и простое кольцо. Отток здоровья к ней не показан.";
const TIME = "Drip: замах 0,3 с, 30 м/с, 10,5 м, 10 урона, +4 к взрыву (до 3 раз). Hex Candle: замах 0,6 с, 36 м/с, 12 м, 6 урона и свеча на 3 с; взрыв 14 (накормленная до 26), ей возвращается 50%.";
const take = (style, o) => (() => {
  let e;
  const self = {
    how: "code", slot: "ЛКМ·ПКМ", key: "ЛКМ Drip + ПКМ Hex Candle · вариант " + o.letter, loop: LOOP, time: TIME, now: NOW,
    cam: { pos: [3.2, 6.4, 8.6], look: [0.4, 1.1, 1.0] },
    ...o,
    feeds: 0,
    init() { place(); e = engine(style); self.feeds = 0; self.name = o.name + " · подпитка ×0"; },
    restart() { e.reset(); place(); self.feeds = (self.feeds + 1) % 4; self.name = o.name + " · подпитка ×" + self.feeds; },
    frame(t, dt, ev) {
      for (const s of SHOTS) if ((s.feed ?? 0) <= self.feeds && ev(s.t0)) { K.face(K.hero, K.foe.position); e.fire({ kind: s.kind, t0: s.t0 }); }
      e.step(t, dt);
    },
  };
  return self;
})();

K.kit("wick", {
  name: "Tenebra", body: BODY, pal: PAL,
  note: "Язык Тенебры утверждён по варианту A «Воск»: она сделана из воска, её снаряды — горячий воск, свеча над головой — воск, который при взрыве тает по телу врага и возвращается к ней каплями (лечение; больше капель с каждой подпиткой). Варианты B и C оставлены для сравнения. Цикл: Drip по врагу, Hex Candle зажигает свечу над головой на 3 с, Drip её кормят (0, 1, 2, 3 раза — по очереди, круг за кругом), свеча взрывается, и половина урона возвращается к ней (её четыре свечи вспыхивают). Её цвета: пламя её свечей (утверждённые «ведьмины огни»: сердце слоновой кости #fff6dc, тело янтарное #ffb347, глубокий #c4661f), воск #f3e3b3 → сало #a88a55, копоть #2b231c. Рядом с Пирой её свет маленький, бледный и спокойный — пламя свечи, а не пожар; её тёмное — сало и копоть, не уголь и не красный жар. Её свечи на модели горят всегда (здесь — четыре огонька на заглушке).",
  takes: {
    wax: take(waxTake, {
      letter: "A", name: "A «Воск» (утверждён)", short: "A · Воск",
      neu: "Утверждён (стиль и палитра всего кита). Её снаряды — горячий воск. Drip: глянцевая капля слоновой кости с янтарным краем, по пути роняет капли; там, где капля падает на пол, остаётся пятнышко воска и застывает (янтарь → слоновая кость → исчезает). Попадание: брызги воска разлетаются и застывают у ног. Hex Candle: большая расплавленная капля с горящим фитилём; на враге её воск взлетает вверх и собирается в свечу над головой, фитиль загорается. Подпитка: брызги взлетают в свечу, пламя подскакивает, свеча становится толще. Пока горит, по свече стекают капли. Взрыв: свеча разом тает — пламя вспыхивает и гаснет, кольцо, расплавленный воск стекает по телу и растекается лужей у ног, застывает; она сама из воска, и воск возвращается к ней горячими каплями — это её лечение: чем сильнее накормлена свеча, тем больше капель (3 без подпитки, +3 за каждую, до 12), тем больше потёков и лужа; каждая прилетевшая капля разжигает её свечи. Цикл показывает по очереди 0, 1, 2 и 3 подпитки.",
      parts: "Капли: инстанс-квады вдоль полёта (обычное смешивание, блик, янтарный край); пятна на полу: инстанс-квады; пламя — её утверждённый шейдер (инстансы); воск по телу: те же капли, вытянутые потёками; лужа: диск-шейдер. Следы: полупрозрачное марево.",
      cost: "Лёгкий: каждая часть — один инстанс-вызов; лужа — два меша в пуле на всё поле; ничего не создаётся на попадание.",
      summary: "Утверждён. Горячий воск: капли, застывающие пятна, свеча тает по телу, воск возвращается к ней — больше с каждой подпиткой",
    }),
    flame: take(flameTake, {
      letter: "B", name: "B «Ведьмины огни»", short: "B · Ведьмины огни",
      neu: "Её снаряды — её собственное пламя, то самое, что горит у неё на шляпе. Drip: капля пламени летит фитилём вперёд, язык тянется назад, за ней тонкая нить копоти поднимается и тает. Попадание: пламя рассыпается искрами, клуб копоти. Hex Candle: пламя крупнее, вокруг него кружат два маленьких огонька. На враге свеча встаёт над головой, и пламя выстрела поднимается и садится на её фитиль — это тот же огонь. Подпитка: пламя Drip прыгает с тела на свечу, огонь подскакивает. Взрыв: пламя взмывает столбом бледного огня вокруг тела, кольцо по полу, искры; фитиль гаснет завитком копоти, а огонь улетает дугой обратно к ней и делится на четыре — по одному на её свечи, которые вспыхивают.",
      parts: "Пламя — её утверждённый шейдер (инстансы: стоячее и летящее вдоль полёта); нить копоти: полоса-шейдер, обычное смешивание, приколота к пути и поднимается; столб: цилиндр-шейдер (пул на двоих); копоть: мягкие спрайты.",
      cost: "Лёгкий: пламя всех видов — два инстанс-вызова, нить — одна полоса на выстрел (в пуле), столб — два меша в пуле.",
      summary: "Её пламя: летит огонёк, садится на свечу, при взрыве возвращается к ней",
    }),
    seal: take(sealTake, {
      letter: "C", name: "C «Копоть и печать»", short: "C · Копоть и печать",
      neu: "Её магия — копоть и печать. Drip: капля копоти с горящим янтарным краем и бликом, за ней тёмная нить. Попадание: клуб копоти, вспышка и маленькое кольцо. Hex Candle: в замахе перед ней чертится круг рун вокруг огонька; круг летит, вращаясь; на враге он поднимается и ложится вокруг головы, а в его центре встаёт свеча. Руны гаснут по одной, круг — это часы её 3 с. Подпитка: копоть взлетает в свечу, линии печати становятся толще, руны вспыхивают. Взрыв: последняя руна гаснет, печать захлопывается на свече, копоть вокруг тела втягивается внутрь, затем вспышка бледного огня, искры, столб копоти; нить света тянется от тела к ней, по ней бегут огоньки, её свечи вспыхивают.",
      parts: "Капли копоти: инстанс-квады (обычное смешивание); печать: диск-шейдер рун с тёмной подложкой (пул из трёх); нить оттока: полоса-шейдер; пламя — её шейдер; копоть — мягкие спрайты.",
      cost: "Лёгкий: инстанс-вызовы на части, печати и нити в пулах. Печать над головой — третий таймер на враге рядом с тегом и свечой: читаемость проверить.",
      summary: "Копоть и печать: круг рун вокруг головы отсчитывает 3 с",
    }),
  },
});
})();
