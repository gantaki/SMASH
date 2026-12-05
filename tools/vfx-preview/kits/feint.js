// Feint: white and ink, a violet-blue sheen, a magenta glint. Her effects are feathers and tricks of the eye, built
// from the parts of the approved Quick Feather («Хромовый росчерк»): a real feather (a drawing, tex/feint_feather.js)
// with a white-hot streak in a violet halo behind it, glints like a mirror catching the sun, diamond sparks (a card, a
// rhombus), feathers fluttering down, a diamond opening on the floor, and a pane of mirror light where she is copied
// or swapped. Whatever can pop (her Double, her image, her copies, herself in a Fake Out) pops the same way: a mirror
// shattering. Rule of the kit: nothing in an effect may tell the real one from a copy, so whatever her copies do is
// drawn exactly as hers, and nothing ties an effect to the Double alone.
(() => {
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const ZZ = V(0, 0, 1), UP = V(0, 1, 0);
const BODY = "#2a2a33";
const PAL = { hot: "#f6f2ff", main: "#9a7cff", deep: "#4630c4", dark: "#120f24", magenta: "#f76cff" };
const LURE = { hot: "#fff0fd", main: "#f76cff", deep: "#9c2cc9", dark: "#1d0d22", magenta: "#ffffff" };
// The enemy's shots in the demos: a neutral pale sand, never a team colour.
const SAND = { hot: "#fff6e2", main: "#d9c7a3", deep: "#7d6c52", dark: "#1e1a14" };
// The shots of her kit (content: feint.ts) and the look of a feather in flight; hitR is only where the demo's dummy is hit.
const QUICK = { cast: 0.3, spd: 32, range: 9, flen: 1.0, fw: 0.27, core: 0.1, halo: 0.42, scale: 1, peel: 1.5, hitR: 0.6 };
const PINCER = { cast: 0.55, spd: 34, range: 10, flen: 1.45, fw: 0.39, core: 0.16, halo: 0.62, scale: 1.35, peel: 0.9, hitR: 0.75 };
const LURE_SHOT = { cast: 0.35, spd: 34, range: 9, flen: 1.1, fw: 0.3, core: 0.11, halo: 0.46, scale: 1.1, peel: 99, twinkle: 0.85, hitR: 0.7 };

const featherTex = new THREE.TextureLoader().load(K.tex.feintFeather);
featherTex.colorSpace = THREE.SRGBColorSpace;
featherTex.anisotropy = 4;

// A four-pointed star: the glint of a mirror (and of her magenta pin).
const starTex = K.canvasTex(256, (g, s) => {
  const c = s / 2;
  const spike = (ang, len, thin) => {
    g.save(); g.translate(c, c); g.rotate(ang); g.scale(1, thin);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, len);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.beginPath(); g.arc(0, 0, len, 0, TAU); g.fill(); g.restore();
  };
  spike(0, c, 0.07); spike(Math.PI / 2, c, 0.07); spike(Math.PI / 4, c * 0.5, 0.06); spike(-Math.PI / 4, c * 0.5, 0.06);
  const r = g.createRadialGradient(c, c, 0, c, c, c * 0.32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,255,255,.5)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});

// A heart (Lure's charm): a body drawn in pinks with a white highlight (normal blend, it keeps its colour on a pale
// floor) and a soft white copy of its shape for the glow behind it (additive, tinted). No outline: effects are light.
const heartPath = (g, s) => { const k = s / 128; g.beginPath(); g.moveTo(64 * k, 112 * k);
  g.bezierCurveTo(20 * k, 84 * k, 6 * k, 56 * k, 18 * k, 34 * k); g.bezierCurveTo(30 * k, 12 * k, 58 * k, 14 * k, 64 * k, 38 * k);
  g.bezierCurveTo(70 * k, 14 * k, 98 * k, 12 * k, 110 * k, 34 * k); g.bezierCurveTo(122 * k, 56 * k, 108 * k, 84 * k, 64 * k, 112 * k); g.closePath(); };
const heartTex = K.canvasTex(128, (g, s) => {
  g.save(); g.translate(s * 0.1, s * 0.1); g.scale(0.8, 0.8); heartPath(g, s);
  const r = g.createRadialGradient(s * 0.38, s * 0.36, 2, s * 0.5, s * 0.55, s * 0.62);
  r.addColorStop(0, "#fff4fd"); r.addColorStop(0.25, "#ffa8f2"); r.addColorStop(0.6, "#f76cff"); r.addColorStop(1, "#b43bd6");
  g.fillStyle = r; g.fill();
  g.globalAlpha = 0.85; g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(s * 0.33, s * 0.32, s * 0.09, s * 0.05, -0.6, 0, TAU); g.fill(); g.restore();
});
const heartGlowTex = K.canvasTex(128, (g, s) => { g.filter = "blur(9px)"; g.save(); g.translate(s * 0.15, s * 0.17); g.scale(0.7, 0.7); heartPath(g, s); g.fillStyle = "#ffffff"; g.fill(); g.restore(); });
// A heart sprite pair (glow + body) as one object; set its size and opacity with `heartSet`.
const heartObj = (glowCol) => { const o = new THREE.Group();
  const gl = K.sprite(glowCol, true, heartGlowTex); gl.material.toneMapped = false; gl.renderOrder = 10;
  const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false, toneMapped: false })); b.renderOrder = 12;
  o.add(gl, b); o.gl = gl; o.b = b; return o; };
const heartSet = (o, size, a, rot = 0) => { o.b.scale.setScalar(size); o.gl.scale.setScalar(size * 2.1); o.b.material.opacity = a; o.gl.material.opacity = a * 0.8; o.b.material.rotation = o.gl.material.rotation = rot; };
// A heart floating up from p with velocity v, popping in, swaying, fading.
const heart = (p, v, size, life, glowCol = "#f76cff") => {
  const o = heartObj(glowCol); o.position.copy(p); const ph = rand(0, TAU), sw = rand(3, 5);
  return K.fade(o, life, (k, dt = 0) => { v.multiplyScalar(Math.exp(-2.2 * dt)); v.y += 0.9 * dt; o.position.addScaledVector(v, dt); o.position.x += Math.cos(ph + k * life * sw) * 0.35 * dt;
    const pop = k * life < 0.12 ? easeOut(k * life / 0.12) * 1.15 : 1 + 0.15 * Math.max(0, 1 - (k * life - 0.12) / 0.1);
    heartSet(o, size * pop, k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4, Math.sin(ph + k * life * sw) * 0.25); });
};

// ---------- one instanced quad for all her parts ----------
// A quad along its instance's z axis (length = the z column's length), as wide as its x column, turned about that
// axis to face the camera. instanceColor: r alpha, g a tint (a sheen, heat), b a phase (the sweep across a pane).
const AX_VERT = `varying vec2 vUv; varying float vA; varying float vT; varying float vS;
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); vec3 d=ax/max(L,1e-5);
  float W=length(M[0].xyz); vec3 side=normalize(cross(d,normalize(cameraPosition-c)));
  vec3 p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
const { PALU, NOISE, END } = K.GLSL;
const VARY = `varying vec2 vUv; varying float vA; varying float vT; varying float vS;`;
// The feather itself, as drawn: normal blend, not tone-mapped, a little brighter than the drawing, its sheen lifting.
const FEATHER_FRAG = `uniform sampler2D uMap; uniform float uBright; ${PALU} ${VARY}
void main(){ vec4 tx=texture2D(uMap,vec2(1.0-vUv.y,vUv.x)); if(tx.a*vA<0.01) discard;
  vec3 c=tx.rgb*uBright+uMid*vT*tx.a*0.6;
  gl_FragColor=vec4(c,tx.a*vA);
  ${END}`;
// A halo along the axis with a hot thread through it.
const GLOW_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float halo=exp(-r2*3.2)*smoothstep(1.0,0.6,sqrt(r2)); float thread=exp(-(q.x*q.x*60.0+q.y*q.y*2.5));
  float v=(halo*0.45+thread*(0.9+vT))*vA;
  gl_FragColor=vec4(palCol(v*1.5+vT*0.4)*v*uGain,1.0);
  ${END}`;
// A diamond spark: a rhombus with a white-hot heart.
const DIA_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float d=abs(q.x)+abs(q.y);
  float body=smoothstep(1.0,0.75,d); float heart=exp(-d*d*9.0);
  float v=(body*0.6+heart*1.1)*vA;
  gl_FragColor=vec4(palCol(v*1.3+vT*0.5)*v*uGain,1.0);
  ${END}`;
// A pane of mirror light: a tall rhombus, a bright rim, a faint fill and a band of sheen sweeping across it (vS).
const PANE_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float d=abs(q.x)+abs(q.y);
  float inside=smoothstep(1.0,0.94,d);
  float rim=exp(-pow((d-0.9)*13.0,2.0));
  float sweep=exp(-pow((q.y-q.x*0.7-(vS*3.2-1.6))*4.0,2.0))*inside;
  float v=(rim*0.8+inside*0.1+sweep*0.7)*vA;
  gl_FragColor=vec4(palCol(v*0.9+sweep*0.35)*v*uGain,1.0);
  ${END}`;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(), _d = V();
function axSet(frag, max, { additive = true, gain = 1, order = 3, map, pal } = {}) {
  const m = K.mat(AX_VERT, frag, { uMap: { value: map ?? null }, uBright: { value: 1.3 } }, { additive, side: THREE.DoubleSide, pal });
  m.uniforms.uGain.value = gain;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = order; K.hold(mesh);
  const s = {
    n: 0, mat: m,
    begin() { s.n = 0; },
    put(c, dir, len, w, a = 1, tint = 0, ph = 0) {
      if (s.n >= max || len < 0.005 || a < 0.005) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(c, _q, _s.set(w, 1, len));
      mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, tint, ph); s.n++;
    },
    end() { mesh.count = s.n; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; },
  };
  return s;
}

// The floor's flash where a shot lands or something pops: a diamond outline opening along a direction, a soft fill.
const DIAMOND_FLOOR = `uniform float uK,uA; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float d=abs(p.x)/0.62+abs(p.y)/1.0;
  float edge=exp(-pow((d-uK)*7.0,2.0)); float fill=smoothstep(uK,uK*0.2,d)*0.18;
  float v=(edge*1.1+fill)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
// The Hall of Mirrors on the floor: a circle, a pentagon joining the five places (not a five-pointed star: that reads
// as an occult sign), a diamond at each place. uOn draws the circle round and the pentagon in; uA fades it all.
const HALL_FLOOR = `uniform float uR,uA,uOn,uRot; ${PALU} varying vec3 vL; ${NOISE}
float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
void main(){ vec2 p=vL.xz; float r=length(p);
  float ang=fract((atan(p.x,p.y)-uRot)/6.2831853+1.0);
  float ring=exp(-pow((r-uR)*8.0,2.0))*smoothstep(uOn*1.05,uOn*1.05-0.04,ang)+exp(-pow((r-uR*0.96)*30.0,2.0))*0.35*uOn;
  float lines=0.0, dots=0.0;
  for(int i=0;i<5;i++){ float a=uRot+6.2831853*float(i)/5.0, b=uRot+6.2831853*float(i+1)/5.0;
    vec2 A=vec2(sin(a),cos(a))*uR, B=vec2(sin(b),cos(b))*uR;
    lines=max(lines,exp(-pow(seg(p,A,B)*14.0,2.0)));
    vec2 q=p-A; float dd=abs(q.x)/0.75+abs(q.y)/0.75; dots=max(dots,exp(-pow((dd-1.0)*9.0,2.0))+smoothstep(1.0,0.3,dd)*0.25); }
  float v=(ring*0.6+lines*0.32*smoothstep(0.5,1.0,uOn)+dots*0.75*smoothstep(0.2,0.6,uOn))*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.0)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;

// ---------- the engine: every part of her kit, in one palette ----------
// begin() each frame, then whatever the take draws itself, then step(t, dt) draws shots, sparks, feathers and panes.
function engine(pal0) {
  const pal = K.normPal(pal0), PW = K.rgb(pal.hot), P0 = K.rgb(pal.main), P1 = K.rgb(pal.deep);
  const e = { pal };
  e.F = axSet(FEATHER_FRAG, 128, { additive: false, order: 5, map: featherTex, pal });
  e.G = axSet(GLOW_FRAG, 160, { gain: 1.7, order: 3, pal });
  e.D = axSet(DIA_FRAG, 256, { gain: 2.0, order: 6, pal });
  e.PN = axSet(PANE_FRAG, 32, { gain: 0.85, order: 4, pal });
  let flutter = [], sparks = [], panes = [], shots = [];
  const pool = [];
  for (let i = 0; i < 8; i++) {
    const b = { core: K.hold(K.beam(0.1, 0.25, 2.4, { hot: 1.7, pal })), halo: K.hold(K.ribbon(0.42, 0.55, 1.2, { rough: 0.6, headSoft: 0.25, pal })), free: true };
    b.core.visible = b.halo.visible = false; pool.push(b);
  }
  const take = (core, halo) => { const b = pool.find((x) => x.free); if (!b) return null; b.free = false; b.core.visible = b.halo.visible = true;
    b.core.material.uniforms.uW.value = core; b.halo.material.uniforms.uW.value = halo; return b; };
  const give = (b) => { if (!b) return; b.free = true; b.core.visible = b.halo.visible = false; };

  e.glint = (p, size, dur, tint) => {
    const sp = K.sprite(tint ?? "#ffffff", true, starTex); sp.material.toneMapped = false; sp.position.copy(p); sp.renderOrder = 11;
    const rot = rand(-0.3, 0.3);
    return K.fade(sp, dur, (k) => { const g = k < 0.2 ? easeOut(k / 0.2) : 1 - 0.35 * (k - 0.2) / 0.8;
      sp.scale.setScalar(size * g); sp.material.opacity = 1 - k * k; sp.material.rotation = rot + k * 0.5; });
  };
  e.flare = (p, size, dur) => K.flare(p.x, p.y, p.z, size, dur, pal.main);
  e.motes = (p, n, spd = 4, life = 0.4) => K.P.emit(p.x, p.y, p.z, { n, spd, vy: 1, up: 0.6, col: PW, col2: P1, life, size: 0.2, drag: 3, grav: 2 });
  e.spark = (p, v, len, w, life, tint = 0.6, spin = 0) => sparks.push({ p: p.clone(), v, len, w, life, age: 0, tint, spin, ax: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize() });
  // A feather fluttering down: its axis swings, its width turns (the flat of the feather to the eye and back).
  // o.g: its fall; o.swirl: a centre it drifts round (a cloud of feathers).
  e.flut = (p, v, len, life, o = {}) => flutter.push({ p: p.clone(), v, len, life, age: 0, roll: rand(0, TAU), rs: rand(7, 12) * (Math.random() < 0.5 ? -1 : 1),
    ph: rand(0, TAU), ws: rand(5, 8), h: V(rand(-1, 1), 0, rand(-1, 1)).normalize(), g: o.g ?? 2.2, swirl: o.swirl ?? null, fade: o.fade ?? 0.3 });
  e.diamond = (x, z, angle, size = 1, a = 1.5, dur = 0.34) => {
    const m = K.floorMesh(DIAMOND_FLOOR, 1.7, { uK: { value: 0.2 }, uA: { value: 0 } }, { pal });
    K.under(m, 0.5); m.position.set(x, 0.05, z); m.rotation.y = angle; m.scale.setScalar(size);
    K.fade(m, dur, (k) => { const u = m.material.uniforms; u.uK.value = 0.25 + 1.2 * easeOut(k); u.uA.value = a * (1 - k) ** 1.3; });
  };
  e.ring = (x, z, r0, r1, dur, wid = 0.12, a = 1.1) => K.wave(x, z, r0, r1, dur, wid, a, { pal });
  // A pane of mirror light standing at p (its foot), flashing: it rises, a sheen sweeps across it, it fades.
  e.pane = (p, { h = 2.7, w = 1.35, dur = 0.45, a = 1 } = {}) => panes.push({ p: p.clone().setY(0), h, w, dur, a, age: 0 });
  e.paneAt = (p, h, w, a, ph) => e.PN.put(V(p.x, h / 2 + 0.05, p.z), UP, h, w, a, 0, ph);
  // A one-off chrome streak from a to b (what she or a copy leaves going from one place to another).
  e.streak = (a, b, dur = 0.24, core = 0.13, halo = 0.55) => {
    const bm = take(core, halo); if (!bm) return;
    const dir = b.clone().sub(a), L = dir.length(); dir.normalize();
    K.aim(bm.core, b, dir, L); K.aim(bm.halo, b, dir, L, L);
    bm.core.material.uniforms.uFade.value = bm.halo.material.uniforms.uFade.value = 1;
    K.after(dur, (k) => { const u = bm.core.material.uniforms, h = bm.halo.material.uniforms;
      K.aim(bm.core, b, dir, L * (1 - 0.5 * k)); u.uFade.value = 1 - k;
      K.aim(bm.halo, b, dir, L * (1 - 0.3 * k), L + k * 3); h.uFade.value = (1 - k) ** 1.5; }, () => give(bm));
  };
  // A feather landing: the burst every feather of hers makes, s its scale (1 Quick Feather).
  e.burst = (h, dir, s = 1) => {
    e.glint(h, 2.6 * s, 0.26); e.glint(h.clone().add(V(0, 0.05, 0)), 1.2 * s, 0.2, pal.magenta); e.flare(h, 3.4 * s, 0.24);
    for (let i = 0; i < Math.round(12 * s); i++) {
      const v = V(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 10) * s).addScaledVector(dir, rand(-3, 2));
      e.spark(h, v, rand(0.25, 0.4) * s, rand(0.1, 0.14) * s, rand(0.2, 0.32));
    }
    for (let i = 0; i < Math.round(6 * s); i++) e.flut(h.clone().add(V(rand(-0.2, 0.2), rand(-0.1, 0.2), rand(-0.2, 0.2))), V(rand(-2.5, 2.5), rand(1, 2.6), rand(-2.5, 2.5)).addScaledVector(dir, -1), rand(0.3, 0.42), rand(0.9, 1.2));
    e.motes(h, Math.round(18 * s), 5);
  };
  // A copy of her popping (her Double, her image, a copy in the Hall, or she herself in a Fake Out: all the same, so a
  // pop never tells which it was): a mirror shattering into tumbling shards and feathers.
  e.pop = (fp, s = 1) => {
    const c = V(fp.x, 1.1, fp.z);
    e.glint(c, 3.0 * s, 0.3); e.glint(c.clone().add(V(0, 0.4, 0)), 1.4 * s, 0.24, pal.magenta); e.flare(c, 2.6 * s, 0.26);
    e.pane(fp, { h: 2.6, w: 1.5, dur: 0.22, a: 0.9 });
    for (let i = 0; i < 18; i++) {
      const v = V(rand(-1, 1), rand(-0.1, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(3, 7.5));
      e.spark(c.clone().add(V(rand(-0.3, 0.3), rand(-0.7, 0.7), rand(-0.3, 0.3))), v, rand(0.35, 0.55), rand(0.16, 0.24), rand(0.45, 0.65), 0.8, rand(6, 12));
    }
    for (let i = 0; i < 10; i++) e.flut(c.clone().add(V(rand(-0.3, 0.3), rand(-0.5, 0.6), rand(-0.3, 0.3))), V(rand(-2.2, 2.2), rand(0.8, 2.6), rand(-2.2, 2.2)), rand(0.32, 0.45), rand(1.0, 1.4));
    e.motes(c, 24, 4.5, 0.5);
    e.diamond(fp.x, fp.z, rand(0, TAU), 1.15, 1.05, 0.4);
  };
  // A thrown feather: o = { fig, target (a figure), t0 (the cast starts, loop time), ...QUICK|PINCER|LURE_SHOT, onHit }.
  e.shoot = (o) => shots.push({ ...QUICK, ...o, done: false, last: 0, tw: 0 });

  function windUp(s, k) {
    const hand = K.hand(s.fig, 1.35), fwd = s.target.position.clone().setY(1.15).sub(hand).normalize();
    const ee = easeOut(k), axis = UP.clone().lerp(fwd, ee).normalize();
    const c = hand.clone().addScaledVector(UP, 0.28 * (1 - ee)).addScaledVector(axis, -s.flen * (0.15 + 0.2 * (s.scale - 1)));
    e.F.put(c, axis, s.flen * (0.7 + 0.3 * ee), s.fw, Math.min(1, k * 3), 0.5 * ee);
    e.G.put(c, axis, s.flen * 1.7, (0.5 + 0.4 * ee) * s.scale, 0.35 + 0.65 * ee, 0.3 * ee);
    if (Math.random() < 0.7 * s.scale) {
      const o = V(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.7, 1.0) * s.scale), at = hand.clone().add(o), v = o.clone().multiplyScalar(-1 / 0.22), L = v.length();
      K.P.emit(at.x, at.y, at.z, { spd: L, dx: v.x / L, dz: v.z / L, cone: 0, vy: v.y, col: PW, col2: P0, life: 0.2, size: 0.15 });
    }
  }
  function release(s) {
    s.p0 = K.hand(s.fig, 1.35);
    s.dir = s.target.position.clone().setY(1.15).sub(s.p0).normalize();
    s.tr = s.t0 + s.cast; s.bm = take(s.core, s.halo);
    e.glint(s.p0, 1.3 * s.scale, 0.16); e.flare(s.p0, 1.6 * s.scale, 0.14);
    for (let i = 0; i < 6; i++) { const v = s.dir.clone().multiplyScalar(rand(6, 10)).add(V(rand(-2, 2), rand(-1, 2), rand(-2, 2))); e.spark(s.p0, v, 0.26, 0.1, rand(0.14, 0.22), 1); }
    K.P.emit(s.p0.x, s.p0.y, s.p0.z, { n: 10, spd: 7, dx: s.dir.x, dz: s.dir.z, cone: 0.4, vy: 0.4, col: PW, col2: P0, life: 0.2, size: 0.16, drag: 4 });
  }
  const head = V(), tmp = V();
  function flight(s, t, dt) {
    const d = (t - s.tr) * s.spd, d0 = Math.max(0, d - s.spd * dt);
    if (!s.end) {
      // The hit: the first point between this frame's and the last frame's where the feather is within reach.
      const fp = s.target.position;
      for (let i = 1; i <= 6 && s.target.visible; i++) { const x = d0 + (d - d0) * (i / 6); tmp.copy(s.p0).addScaledVector(s.dir, x);
        if (Math.hypot(tmp.x - fp.x, tmp.z - fp.z) < s.hitR) { s.end = { d: x, t, hit: true }; break; } }
      if (!s.end && d >= s.range) s.end = { d: s.range, t, hit: false };
      if (s.end?.hit) s.onHit?.(s.p0.clone().addScaledVector(s.dir, s.end.d), s.dir, s);
    }
    const bm = s.bm;
    if (!s.end) {
      head.copy(s.p0).addScaledVector(s.dir, d);
      e.F.put(tmp.copy(head).addScaledVector(s.dir, -s.flen / 2), s.dir, s.flen, s.fw, 1, 0.35 + 0.25 * Math.sin(d * 2.2));
      e.G.put(tmp.copy(head).addScaledVector(s.dir, -s.flen * 0.45), s.dir, s.flen * 2.0, s.fw * 2.3, 1, 0.5);
      if (bm) {
        K.aim(bm.core, tmp.copy(head).addScaledVector(s.dir, -s.flen * 0.55), s.dir, Math.min(d, 2.4 * s.scale)); K.aim(bm.halo, head, s.dir, Math.min(d + s.flen, 3.0 * s.scale), d);
        bm.core.material.uniforms.uFade.value = bm.halo.material.uniforms.uFade.value = 1;
      }
      while (s.last + s.peel < d) { s.last += s.peel; e.flut(s.p0.clone().addScaledVector(s.dir, s.last), V(rand(-1.2, 1.2), rand(0.4, 1.2), rand(-1.2, 1.2)).addScaledVector(s.dir, 2), rand(0.22, 0.3) * s.scale, rand(0.6, 0.8)); }
      if (s.twinkle) while (s.tw + s.twinkle < d) { s.tw += s.twinkle; e.glint(s.p0.clone().addScaledVector(s.dir, s.tw), 0.9, 0.22, pal.main); }
      return;
    }
    const k = (t - s.end.t) / 0.12, h = s.p0.clone().addScaledVector(s.dir, s.end.d);
    if (k < 1 && bm) {
      K.aim(bm.core, h, s.dir, Math.min(s.end.d, 2.4 * s.scale) * (1 - k)); K.aim(bm.halo, h, s.dir, Math.min(s.end.d, 3.0 * s.scale) * (1 - k * 0.6), s.end.d);
      bm.core.material.uniforms.uFade.value = 1 - k; bm.halo.material.uniforms.uFade.value = (1 - k) ** 1.5;
    } else { give(bm); s.done = true; }
  }

  e.begin = () => { e.F.begin(); e.G.begin(); e.D.begin(); e.PN.begin(); };
  e.reset = () => { for (const s of shots) give(s.bm); shots = []; };
  e.step = (t, dt) => {
    for (const s of shots) {
      if (s.done || t < s.t0) continue;
      if (t < s.t0 + s.cast) { windUp(s, (t - s.t0) / s.cast); continue; }
      if (!s.p0) release(s);
      flight(s, t, dt);
    }
    shots = shots.filter((s) => !s.done);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.age += dt; const k = s.age / s.life; if (k >= 1) { sparks.splice(i, 1); continue; }
      s.v.multiplyScalar(Math.exp(-4 * dt)); s.v.y -= 6 * dt; s.p.addScaledVector(s.v, dt);
      // A shard tumbles: its axis turns about its own spin axis; a spark lies along its flight.
      const dir = s.spin ? s.v.clone().normalize().applyAxisAngle(s.ax, s.age * s.spin) : s.v;
      e.D.put(s.p, dir, s.len * (1 - 0.4 * k), s.w * (1 - 0.5 * k) * (s.spin ? 0.4 + 0.6 * Math.abs(Math.cos(s.age * s.spin)) : 1), 1 - k * k, s.tint * (1 - k));
    }
    for (let i = flutter.length - 1; i >= 0; i--) {
      const f = flutter[i]; f.age += dt; const k = f.age / f.life; if (k >= 1) { flutter.splice(i, 1); continue; }
      f.v.multiplyScalar(Math.exp(-3.2 * dt)); f.v.y -= f.g * dt; f.p.addScaledVector(f.v, dt);
      if (f.swirl) { const dx = f.p.x - f.swirl.x, dz = f.p.z - f.swirl.z; f.p.x += -dz * 0.55 * dt; f.p.z += dx * 0.55 * dt; }
      f.p.x += Math.cos(f.age * f.ws + f.ph) * 0.9 * dt; f.p.z += Math.sin(f.age * f.ws * 0.7 + f.ph) * 0.5 * dt;
      if (f.p.y < 0.06) { f.p.y = 0.06; f.v.set(0, 0, 0); }
      f.roll += f.rs * dt;
      const sw = Math.sin(f.age * f.ws + f.ph) * 0.75, axis = V(f.h.x * Math.cos(sw), Math.sin(sw) * 0.6, f.h.z * Math.cos(sw)).normalize();
      const flat = Math.max(0.22, Math.abs(Math.cos(f.roll))), a = Math.min(1, f.age / 0.06) * (k < 1 - f.fade ? 1 : (1 - k) / f.fade);
      e.F.put(f.p, axis, f.len, f.len * 0.25 * flat, a, 0.8 * Math.sin(f.roll) ** 2);
      e.G.put(f.p, axis, f.len * 1.6, f.len * 0.7, a * 0.45, 0.2);
    }
    for (let i = panes.length - 1; i >= 0; i--) {
      const p = panes[i]; p.age += dt; const k = p.age / p.dur; if (k >= 1) { panes.splice(i, 1); continue; }
      const a = p.a * (k < 0.15 ? k / 0.15 : (1 - (k - 0.15) / 0.85) ** 1.3), h = p.h * (0.75 + 0.25 * easeOut(Math.min(1, k * 3)));
      e.paneAt(p.p, h, p.w, a, k);
    }
    e.F.end(); e.G.end(); e.D.end(); e.PN.end();
  };
  // An enemy shot (neutral sand) from a figure at a target figure; onHit where it lands.
  const sand = [K.hold(K.beam(0.09, 0.3, 1.6, { pal: SAND })), K.hold(K.beam(0.09, 0.3, 1.6, { pal: SAND }))];
  for (const b of sand) b.visible = false;
  let foeShots = [];
  e.enemyShot = (from, target, t0, onHit, spd = 26) => foeShots.push({ from, target, t0, onHit, spd });
  e.enemyStep = (t) => {
    sand.forEach((b) => (b.visible = false));
    foeShots.forEach((s, i) => {
      if (t < s.t0 || s.done || i > 1) return;
      if (!s.p0) { s.p0 = s.from.position.clone().setY(1.2); s.to = s.target.position.clone().setY(1.2); s.L = s.p0.distanceTo(s.to) - 0.4; s.dir = s.to.clone().sub(s.p0).normalize(); }
      const d = (t - s.t0) * s.spd;
      if (d >= s.L) { s.done = true; s.onHit?.(s.p0.clone().addScaledVector(s.dir, s.L)); return; }
      const b = sand[i]; b.visible = true; K.aim(b, s.p0.clone().addScaledVector(s.dir, d), s.dir, Math.min(d, 1.6)); b.material.uniforms.uFade.value = 1;
    });
  };
  e.enemyReset = () => { foeShots = []; };
  return e;
}

// ---------- the stand-ins ----------
const show = (fig, on = true) => { fig.visible = on; };
const setFade = (fig, op) => { const m = fig.bodyMat; m.transparent = op < 1; m.opacity = op; m.depthWrite = op >= 1; };
const copyFig = () => { const f = K.hold(K.figure(BODY, 0x39d0ff)); f.visible = false; return f; };
const chest = (fig) => fig.position.clone().setY(1.15);
const at = (p, y = 1.15) => V(p.x, y, p.z);
// The Double (K.ally) dressed as her.
const asDouble = (x, z) => { show(K.ally); K.ally.position.set(x, 0, z); K.ally.bodyMat.color.set(BODY); };
// The orbit of her Fake Out stance: three shards round her chest (drawn on whoever plays the bluff: her and her Double).
const orbit = (e, fig, t, a) => {
  for (let i = 0; i < 3; i++) {
    const q = t * 3.2 + (i * TAU) / 3, p = fig.position.clone().add(V(Math.cos(q) * 0.85, 1.15 + 0.18 * Math.sin(q * 2 + i), Math.sin(q) * 0.85));
    e.D.put(p, V(-Math.sin(q), 0.25, Math.cos(q)), 0.42, 0.19, a, 0.15);
  }
};
// Feathers shaken off a figure standing at p.
const shake = (e, p, n = 5) => { for (let i = 0; i < n; i++) e.flut(V(p.x + rand(-0.4, 0.4), rand(0.7, 1.9), p.z + rand(-0.4, 0.4)), V(rand(-1.5, 1.5), rand(0.4, 1.4), rand(-1.5, 1.5)), rand(0.27, 0.36), rand(0.8, 1.05)); };

const NOW = "Сейчас в игре: ";
const tk = (o) => ({ how: "code", ...o, init() { setFade(K.hero, 1); o.init(); } });

K.kit("feint", {
  name: "Feint", body: BODY, pal: PAL,
  note: "Язык Фейнт, из утверждённого «Хромового росчерка»: настоящее перо (рисунок из gpt-image), белый раскалённый росчерк в фиолетовом ореоле, блики-звёзды как зайчик от зеркала, искры-ромбы (карта, обман), перья, слетающие вниз, ромб на полу, панель зеркального света там, где её копируют или меняют местами. Всё, что лопается (двойник, образ, копии в зале и она сама в Fake Out), лопается одинаково: разбитое зеркало. Правило набора: эффект никогда не выдаёт, кто настоящая. Копии бросают то же самое и выглядят так же, и ни один эффект не указывает на двойника.",
  takes: {
    // ---------- LMB: approved ----------
    quick: (() => {
      let e;
      const place = () => { K.foe.position.set(0.6, 0, -3.1); asDouble(-2.9, 2.3); for (const f of [K.hero, K.ally]) K.face(f, K.foe.position); K.face(K.foe, K.hero.position); };
      const hit = (h, dir) => { e.burst(h, dir); e.diamond(K.foe.position.x, K.foe.position.z, K.angleOf(dir)); e.ring(K.foe.position.x, K.foe.position.z, 1.05, 0.45, 0.5); K.hop(0.12); };
      return tk({
        name: "Quick Feather · «Хромовый росчерк» (утверждено)", short: "Quick Feather", slot: "ЛКМ", key: "ЛКМ · основная атака", loop: 1.75,
        cam: { pos: [7.5, 6.2, 4.2], look: [-0.4, 0.9, -0.2] },
        now: NOW + "белая «игла» (shape quill) с тёмным ореолом, общее попадание.",
        neu: "Утверждённый вариант, переносится в игру. Замах: перо в руке разворачивается к цели, сходятся искры. Бросок: блик и веер ромбов. Полёт: перо ведёт белый росчерк (2,4 м) в фиолетовом ореоле, по пути осыпаются мелкие перья. Попадание: звезда с маджентой, вспышка, 12 ромбов, 6 перьев вниз, ромб на полу, кольцо замедления стягивается к ногам. Двойник бросает то же самое.",
        time: "Замах 0,3 с · 32 м/с · 9 м · 9 урона + замедление 25% на 0,5 с. Двойник: то же, 50% урона, вид тот же.",
        parts: "Перо, ореол, искры: инстанс-меши на всех Фейнт; белый луч и лента-ореол на выстрел; ромб на полу; кольцо; звезда (спрайт).",
        cost: "Лёгкий: 4 инстанс-вызова на всех, 2 меша на выстрел, ~30 частиц на попадание. Текстура пера 512×128 (18 КБ).",
        summary: "Перо ведёт белый росчерк в фиолетовом ореоле; попадание: звезда, ромбы, перья вниз",
        init() { e = engine(PAL); place(); },
        restart() { e.reset(); place(); },
        frame(t, dt, ev) {
          for (const c of [0.05, 0.8]) if (ev(c)) for (const fig of [K.hero, K.ally]) e.shoot({ fig, target: K.foe, t0: c, onHit: hit });
          e.begin(); e.step(t, dt);
        },
      });
    })(),

    // ---------- RMB: Pincer ----------
    pincer: (() => {
      let e, shoved;
      const place = () => { K.foe.position.set(0.3, 0, -1.6); asDouble(1.0, -5.4); K.face(K.hero, K.foe.position); K.face(K.ally, K.foe.position); K.face(K.foe, K.hero.position); shoved = false; };
      const hit = (h, dir) => {
        const f = K.foe.position;
        e.burst(h, dir, 1.35); e.ring(f.x, f.z, 0.3, 2.4, 0.3, 0.22, 0.95);
        if (!shoved) {
          shoved = true; K.pushDir(dir, 3, 0.2);
          // A skid of light on the floor along the shove.
          const m = K.line(3.2, 0.55, { style: 1, pal: PAL }); K.under(m, 0.4); m.position.set(f.x, 0.045, f.z); m.rotation.y = K.angleOf(dir);
          K.fade(m, 0.75, (k) => { const u = m.material.uniforms; u.uK.value = Math.min(1, k / 0.27); u.uA.value = 1.3 * (1 - Math.max(0, k - 0.3) / 0.7); });
          for (let i = 0; i < 8; i++) e.spark(V(f.x, 0.15, f.z), dir.clone().setY(0).normalize().multiplyScalar(rand(4, 9)).add(V(rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5))), 0.3, 0.12, rand(0.25, 0.4));
          e.diamond(f.x, f.z, K.angleOf(dir), 1.35, 1.2, 0.42);
        } else e.diamond(f.x, f.z, K.angleOf(dir), 1.1);
        K.hop(0.18);
      };
      return tk({
        name: "Pincer", short: "Pincer", slot: "ПКМ", key: "ПКМ · вторая атака", loop: 2.0,
        cam: { pos: [8.6, 7.2, 0.6], look: [0.2, 0.9, -1.8] },
        now: NOW + "та же «игла», только крупнее (heavy), отталкивание без следа.",
        neu: "Тяжёлое перо: всё как у Quick Feather, но крупнее и ярче. Замах дольше: перо больше, свечение шире, искр больше. Полёт: росчерк шире, перья сыплются чаще. Попадание: большая звезда, ударное кольцо, 16 ромбов; цель отлетает по линии полёта, на полу остаётся светлый след и раскрывается большой ромб. Здесь двойник стоит за врагом: оба пера идут навстречу, как клешни. Первое отталкивает (к ней), второе бьёт без толчка: один толчок на цель.",
        time: "Замах 0,55 с · 34 м/с · 10 м · 12 урона + отталкивание 3 м за 0,2 с. Двойник: то же, 50% урона.",
        parts: "Те же части, что у ЛКМ, крупнее; плюс след на полу (K.line, мягкий, с тёмной подложкой).",
        cost: "Как ЛКМ, плюс один меш следа на 0,75 с.",
        summary: "Тяжёлое перо с широким росчерком; толчок оставляет светлый след на полу",
        init() { e = engine(PAL); place(); },
        restart() { e.reset(); place(); },
        frame(t, dt, ev) {
          if (ev(0.05)) for (const fig of [K.hero, K.ally]) e.shoot({ ...PINCER, fig, target: K.foe, t0: 0.05, onHit: hit });
          e.begin(); e.step(t, dt);
        },
      });
    })(),

    // ---------- Space: Switch ----------
    switch: (() => {
      let e, img;
      const A = V(0, 0, 4), D = V(-3.4, 0, 1.0), B2 = V(3.6, 0, 2.2);
      const place = () => { K.foe.position.set(0.8, 0, -3.6); asDouble(D.x, D.z); K.hero.position.copy(A); show(img, false);
        for (const f of [K.hero, K.ally, img]) K.face(f, K.foe.position); K.face(K.foe, K.hero.position); };
      // The same at both ends: a pane flashing, a glint, feathers shaken off.
      const flash = (p) => { e.pane(p); e.glint(at(p), 1.8, 0.24); shake(e, p, 4); e.motes(at(p, 1.1), 10, 3); };
      return tk({
        name: "Switch", short: "Switch", slot: "Пробел", key: "Пробел · рывок", loop: 3.4,
        cam: { pos: [1.5, 8.4, 10.5], look: [0, 0.8, 0.8] },
        now: NOW + "никакого эффекта, обмен и рывок мгновенные.",
        neu: "С двойником (0–1,5 с): через 0,15 с в обеих точках вспыхивает панель зеркального света, по ней проходит блик, слетают перья, и между ними на миг проходит белый росчерк. Обе точки получают одно и то же, так что не видно, кто куда ушёл. Щит рисует сама игра (статус), эффект его не повторяет. Без двойника (с 1,6 с): та же вспышка там, где она стояла, на её месте остаётся образ; росчерк, вспышка на новом месте. Враг стреляет в образ, и тот лопается как двойник (разбитое зеркало).",
        time: "Каст 0,15 с · обмен с двойником, щит 20 на 2 с · без двойника рывок до 5 м, образ стоит 1 с и лопается от попадания.",
        parts: "Панель (инстанс-квад, ромб с бегущим бликом), звезда, росчерк (луч и лента), перья, ромбы; «лопание» общее для всего, что лопается.",
        cost: "Лёгкий: всё в тех же инстанс-мешах, один росчерк на 0,24 с.",
        summary: "Зеркальные панели на обоих концах и росчерк между ними; образ лопается как двойник",
        init() { e = engine(PAL); img = copyFig(); place(); },
        restart() { e.reset(); e.enemyReset(); place(); },
        frame(t, dt, ev) {
          if (ev(0.25)) { const a = K.hero.position.clone(), b = K.ally.position.clone(); flash(a); flash(b); e.streak(chest(K.hero), chest(K.ally));
            K.hero.position.copy(b); K.ally.position.copy(a); }
          if (ev(1.5)) show(K.ally, false);
          if (ev(1.85)) { img.position.copy(K.hero.position); show(img); flash(K.hero.position.clone()); e.streak(chest(K.hero), at(B2));
            K.hero.position.copy(B2); flash(B2); }
          if (ev(2.3)) e.enemyShot(K.foe, img, 2.3, () => { e.pop(img.position); show(img, false); });
          if (ev(2.85)) show(img, false);
          e.begin(); e.enemyStep(t); e.step(t, dt);
        },
      });
    })(),

    // ---------- Q: Fake Out ----------
    fakeOut: (() => {
      let e, popped;
      const place = () => { K.foe.position.set(1.2, 0, -2.6); asDouble(-3.4, 0.6); setFade(K.hero, 1); popped = false;
        for (const f of [K.hero, K.ally]) K.face(f, K.foe.position); K.face(K.foe, K.hero.position); };
      return tk({
        name: "Fake Out", short: "Fake Out", slot: "Q", key: "Q · уловка", loop: 3.8,
        cam: { pos: [2.5, 8.4, 10.5], look: [0, 0.8, 0.6] },
        now: NOW + "ничего, кроме анимации bluff.",
        neu: "Стойка 0,8 с: три осколка-ромба кружат у груди. Двойник играет её жест, поэтому осколки и у него: не видно, кто в стойке. Попадание: на её месте всё лопается ровно так же, как лопается двойник. Она теперь там, где стоял двойник, и там нет никакой вспышки, иначе обман раскрыт. Без двойника (с 2,0 с): облачко перьев и короткий росчерк на 3 м в сторону; дальше [veil] рисует игра, здесь просто полупрозрачная фигура.",
        time: "Стойка 0,8 с · без двойника шаг 3 м и [veil] 1,5 с.",
        parts: "Осколки (инстанс-ромбы), «лопание» (общее с двойником), перья, росчерк.",
        cost: "Лёгкий: 3 ромба в кадр, пока длится стойка.",
        summary: "Осколки кружат у неё и у двойника; попадание лопает её точно как двойника",
        init() { e = engine(PAL); place(); },
        restart() { e.reset(); e.enemyReset(); place(); },
        frame(t, dt, ev) {
          e.begin();
          if (t > 0.1 && t < 0.9 && !popped) { const a = Math.min(1, (t - 0.1) / 0.1); orbit(e, K.hero, t, a); orbit(e, K.ally, t, a); }
          if (ev(0.3)) e.enemyShot(K.foe, K.hero, 0.3, () => { popped = true; e.pop(K.hero.position); K.hero.position.copy(K.ally.position); show(K.ally, false); });
          if (ev(1.9)) { K.hero.position.set(0, 0, 4); K.face(K.hero, K.foe.position); }
          if (ev(2.0)) { const a = K.hero.position.clone(), b = a.clone().add(V(3, 0, 0));
            shake(e, a, 10); e.glint(chest(K.hero), 1.4, 0.2); e.streak(chest(K.hero), at(b), 0.2, 0.1, 0.45); K.hero.position.copy(b); setFade(K.hero, 0.3); }
          if (ev(3.5)) setFade(K.hero, 1);
          e.enemyStep(t); e.step(t, dt);
        },
      });
    })(),
    // ---------- Q + Shift: Double Bluff ----------
    fakeOutEx: (() => {
      let e, popped;
      const place = () => { K.foe.position.set(1.3, 0, 1.6); asDouble(-3.6, 0.2); popped = false;
        for (const f of [K.hero, K.ally]) K.face(f, K.foe.position); K.face(K.foe, K.hero.position); };
      const cloud = (p) => {
        e.pop(p);
        for (let i = 0; i < 30; i++) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * 2.8;
          e.flut(V(p.x + Math.cos(a) * r * 0.3, rand(0.6, 2.2), p.z + Math.sin(a) * r * 0.3), V(Math.cos(a) * r * 1.6, rand(0.2, 1.2), Math.sin(a) * r * 1.6), rand(0.28, 0.42), rand(1.8, 2.2), { g: 0.35, swirl: p.clone(), fade: 0.25 }); }
        for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; K.smoke(p.x + Math.cos(a) * 1.6, 0.9, p.z + Math.sin(a) * 1.6, V(Math.cos(a) * 0.6, 0.15, Math.sin(a) * 0.6), 2.0, 1.6, 2.8, 0.32, PAL.deep, rand(0, 0.1)); }
        e.ring(p.x, p.z, 3, 3, 2.0, 0.12, 0.55); e.ring(p.x, p.z, 0.5, 3, 0.35, 0.25, 1.0);
      };
      return tk({
        name: "Double Bluff (EX)", short: "Double Bluff", slot: "Q + Shift", key: "Q + Shift · EX", loop: 3.0,
        cam: { pos: [2.0, 8.4, 10.8], look: [0, 0.8, 1.2] },
        now: NOW + "ничего.",
        neu: "То же, что Fake Out, но там, где она лопнула, остаётся облако перьев радиусом 3 м: 30 перьев медленно кружат и опускаются 2 с, фиолетовая дымка, кольцо по краю. Враги в нём получают [blind] (метку рисует игра).",
        time: "Облако радиус 3 м · [blind] 2 с (видно только вблизи).",
        parts: "«Лопание», перья (медленные, кружат вокруг центра), дымка (K.smoke, обычное смешивание, глубокий фиолетовый), кольцо на полу.",
        cost: "Средний на 2 с: ~40 перьев (в одном инстанс-меше), 9 спрайтов дымки.",
        summary: "Лопнув, она оставляет облако кружащих перьев на 3 м: [blind]",
        init() { e = engine(PAL); place(); },
        restart() { e.reset(); e.enemyReset(); place(); },
        frame(t, dt, ev) {
          e.begin();
          if (t > 0.1 && t < 0.9 && !popped) { const a = Math.min(1, (t - 0.1) / 0.1); orbit(e, K.hero, t, a); orbit(e, K.ally, t, a); }
          if (ev(0.3)) e.enemyShot(K.foe, K.hero, 0.3, () => { popped = true; cloud(K.hero.position.clone()); K.hero.position.copy(K.ally.position); show(K.ally, false); });
          e.enemyStep(t); e.step(t, dt);
        },
      });
    })(),

    // ---------- E: Lure ----------
    lure: (() => {
      let e, em, bait, orbitH, lured = -1, nextHeart = 0;
      const place = () => { K.foe.position.set(0.9, 0, -3.2); asDouble(-3.8, -0.6); lured = -1; bait.visible = false; for (const o of orbitH) o.visible = false;
        for (const f of [K.hero, K.ally]) K.face(f, K.foe.position); K.face(K.foe, K.hero.position); };
      const hit = (h, dir) => { em.burst(h, dir, 1.1); em.ring(K.foe.position.x, K.foe.position.z, 1.3, 0.4, 0.4, 0.14, 1.3); K.hop(0.12); lured = K.time; nextHeart = 0.12;
        // The charm takes: a handful of hearts bursts out of the hit.
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + rand(-0.3, 0.3); heart(h.clone(), V(Math.cos(a) * rand(2, 3.2), rand(1.5, 3), Math.sin(a) * rand(2, 3.2)), rand(0.38, 0.5), rand(0.65, 0.85)); } };
      return tk({
        name: "Lure", short: "Lure", slot: "E", key: "E · контроль", loop: 2.4,
        cam: { pos: [3.5, 8.0, 9.0], look: [-1.0, 0.9, -1.6] },
        now: NOW + "розовый шар (core #ffe3ff, glow #f76cff), общее попадание.",
        neu: "То же перо, но в маджентовом свете: розовый росчерк, по пути вспыхивают маленькие звёздочки (перо блестит). Попадание: маджентовая звезда, ромбы, перья и вылетают 6 сердечек (чары приворота). [lure] 1,1 с: перед лицом врага висит маджентовый блик-приманка и ведёт его, вокруг головы кружат три сердечка, и над ним всплывают новые, пока длятся чары. Нить к двойнику НЕ рисуется: она бы показала, кто двойник. Только враг, его шаги и приманка.",
        time: "Замах 0,35 с · 34 м/с · 9 м · 10 урона + [lure] 1,1 с (враг идёт к двойнику, без двойника к ней).",
        parts: "Те же части, что у ЛКМ, в маджентовой палитре; звёздочки по пути; приманка (спрайт-звезда); сердечки (рисунок с холста: розовое тело с бликом, обычное смешивание, и мягкое свечение позади, аддитивное).",
        cost: "Как ЛКМ; на 1,1 с приманка и ~10 сердечек (в игре — один инстанс-меш).",
        summary: "Перо в маджентовом свете со звёздочками; сердечки чар и приманка-блик ведут врага",
        init() { e = engine(PAL); em = engine(LURE);
          bait = K.hold(K.sprite(LURE.main, true, starTex)); bait.material.toneMapped = false; bait.renderOrder = 11; orbitH = [0, 1, 2].map(() => K.hold(heartObj(LURE.main))); place(); },
        restart() { e.reset(); em.reset(); place(); },
        frame(t, dt, ev) {
          if (ev(0.05)) em.shoot({ ...LURE_SHOT, fig: K.hero, target: K.foe, t0: 0.05, onHit: hit });
          e.begin(); em.begin();
          if (lured >= 0) {
            const k = (K.time - lured) / 1.1;
            if (k < 1) {
              const f = K.foe.position, to = K.ally.position, dir = K.dirTo(f, to);
              f.addScaledVector(dir, 2.4 * dt); K.face(K.foe, to);
              const bob = Math.sin(k * TAU * 1.5) * 0.08, a = Math.min(1, k * 6) * (k > 0.85 ? (1 - k) / 0.15 : 1);
              bait.visible = true; bait.position.set(f.x + dir.x * 0.95, 1.75 + bob, f.z + dir.z * 0.95); bait.scale.setScalar(1.15 + 0.15 * Math.sin(k * TAU)); bait.material.opacity = a; bait.material.rotation = k * 1.2;
              orbitH.forEach((o, i) => { const q = K.time * 3 + (i * TAU) / 3; o.visible = true; o.position.set(f.x + Math.cos(q) * 0.55, 2.1 + 0.08 * Math.sin(q * 2), f.z + Math.sin(q) * 0.55); heartSet(o, 0.3, a, Math.sin(q) * 0.2); });
              if ((K.time - lured) >= nextHeart && k < 0.8) { nextHeart += 0.17; heart(V(f.x + rand(-0.25, 0.25), 2.3, f.z + rand(-0.25, 0.25)), V(rand(-0.3, 0.3), 1.1, rand(-0.3, 0.3)), rand(0.26, 0.36), 0.8); }
            } else if (bait.visible) { bait.visible = false; for (const o of orbitH) o.visible = false; em.glint(bait.position, 1.1, 0.18); em.motes(bait.position, 8, 2.5);
              for (let i = 0; i < 3; i++) heart(bait.position.clone(), V(rand(-1, 1), rand(1, 2), rand(-1, 1)), 0.3, 0.5); lured = -2; }
          }
          e.step(t, dt); em.step(t, dt);
        },
      });
    })(),

    // ---------- R: Double ----------
    double: (() => {
      let e, run = null;
      const P = V(-4.2, 0, -0.6);
      const place = () => { K.foe.position.set(1.5, 0, -3.4); show(K.ally, false); K.ally.bodyMat.color.set(BODY); run = null;
        K.face(K.hero, P); K.face(K.foe, K.hero.position); };
      return tk({
        name: "Double", short: "Double", slot: "R", key: "R · компаньон", loop: 3.2,
        cam: { pos: [1.0, 8.4, 9.8], look: [-1.2, 0.8, 0.2] },
        now: NOW + "двойник просто появляется; лопается общим попаданием.",
        neu: "Призыв: у неё вспыхивает панель зеркального света, звезда, перья; из панели выходит копия и бежит к точке. Пока двойник стоит, на нём нет ничего: он должен быть ею для врага. Любое попадание его лопает: разбитое зеркало, большая звезда, кувыркающиеся осколки-ромбы, перья вниз, ромб на полу. Так же лопается образ от Switch, копии в зале и она сама в Fake Out.",
        time: "Бежит в точку на средней дистанции (до 9 м) · стоит 6 с · лопается от любого попадания.",
        parts: "Панель, звезда, перья при призыве; «лопание» (18 кувыркающихся осколков, 10 перьев, ромб на полу).",
        cost: "Лёгкий: всё в общих инстанс-мешах.",
        summary: "Копия выходит из зеркальной панели; лопается как разбитое зеркало",
        init() { e = engine(PAL); place(); },
        restart() { e.reset(); e.enemyReset(); place(); },
        frame(t, dt, ev) {
          if (ev(0.15)) { const a = K.hero.position.clone(); e.pane(a, { dur: 0.5 }); e.glint(chest(K.hero), 1.8, 0.26); shake(e, a, 6);
            show(K.ally); K.ally.position.copy(a); K.face(K.ally, P); run = { from: a, t0: 0.2 }; }
          if (run) { const k = clamp01((t - run.t0) / 0.75); K.ally.position.lerpVectors(run.from, P, k); if (k >= 1) { K.face(K.ally, K.foe.position); run = null; } }
          if (ev(2.0)) e.enemyShot(K.foe, K.ally, 2.0, () => { e.pop(K.ally.position); show(K.ally, false); });
          e.begin(); e.enemyStep(t); e.step(t, dt);
        },
      });
    })(),

    // ---------- X: Hall of Mirrors ----------
    hall: (() => {
      let e, floor, copies;
      const C = V(0, 0, -1.6), R = 5, N = 5, ACT = 0.55, END = ACT + 4, CAM = V(0, 0, 12.5);
      const spot = (i) => V(C.x + Math.sin((i * TAU) / N) * R, 0, C.z + Math.cos((i * TAU) / N) * R);
      const figs = () => [K.hero, ...copies];
      const place = () => { K.foe.position.copy(C); K.hero.position.set(0.6, 0, 6.4); K.face(K.hero, C); for (const c of copies) show(c, false); floor.material.uniforms.uA.value = 0; };
      return tk({
        name: "Hall of Mirrors", short: "Hall of Mirrors", slot: "X", key: "X · ультимейт", loop: 5.6, wide: true,
        cam: { wide: [0, 15.5, 12.5], wideLook: [0, 0.5, -1.6] },
        now: NOW + "копии просто появляются, на полу ничего.",
        neu: "Замах 0,5 с: вокруг точки по полу прочерчивается круг (5 м), к центру сходятся искры, у неё в руке растёт свечение. Вход: большая звезда в центре, волна по полу, круг, пятиугольник и ромбы на пяти местах; из точки, где она стояла, росчерки уходят ко всем пяти местам (не к одному её: иначе видно, где она), на каждом встаёт панель зеркального света и выходит фигура. 4 с: все пятеро одинаковы, за каждым тускло стоит своя панель с бегущим бликом. Копии повторяют её выстрелы (здесь два Quick Feather в центр). На 3,2 с она переходит в другое зеркало: росчерк и вспышки на обоих местах. Конец: копии лопаются, рисунок на полу гаснет.",
        time: "Замах 0,5 с · до 9 м · круг 5 м · 5 мест · 4 с · копии 25% урона · переход между зеркалами раз в 1 с.",
        parts: "Пол (один шейдер: круг, пятиугольник (не пятиконечная звезда: в круге она читается как пентаграмма), ромбы, с тёмной подложкой), 5 панелей (инстанс), волна, звёзды, росчерки, выстрелы ЛКМ, «лопание» в конце.",
        cost: "Средний: один пол-шейдер 12×12 м на 4 с, панели и всё остальное в общих инстанс-мешах; пять одновременных попаданий ЛКМ — самый тяжёлый кадр (~150 частиц).",
        summary: "Круг с пятиугольником на полу, пять зеркальных панелей; копии стреляют с ней и лопаются в конце",
        init() {
          e = engine(PAL); copies = [copyFig(), copyFig(), copyFig(), copyFig()];
          floor = K.hold(K.floorMesh(HALL_FLOOR, R + 0.9, { uR: { value: R }, uA: { value: 0 }, uOn: { value: 0 }, uRot: { value: 0 } }, { pal: PAL }));
          K.under(floor, 0.4); floor.position.set(C.x, 0.045, C.z); place();
        },
        restart() { e.reset(); place(); },
        frame(t, dt, ev) {
          const u = floor.material.uniforms;
          e.begin();
          if (t < ACT) {
            u.uOn.value = easeOut(t / ACT) * 0.999; u.uA.value = 0.8;
            e.G.put(K.hand(K.hero, 1.4), UP, 0.9, 0.5 + 0.5 * (t / ACT), 0.4 + 0.6 * (t / ACT), 0.4);
            if (Math.random() < 0.8) { const a = rand(0, TAU), p = V(C.x + Math.cos(a) * 4, 0.4, C.z + Math.sin(a) * 4); K.P.emit(p.x, p.y, p.z, { spd: 9, dx: -Math.cos(a), dz: -Math.sin(a), cone: 0, vy: 0.6, col: K.WHITE, col2: K.P0, life: 0.45, size: 0.18 }); }
          }
          if (ev(ACT)) {
            const c = at(C, 1.2);
            e.glint(c, 4.5, 0.35); e.flare(c, 5, 0.3); e.ring(C.x, C.z, 0.3, R + 0.3, 0.4, 0.5, 1.6); e.diamond(C.x, C.z, 0, 2.2, 1.6, 0.45);
            // A streak from where she cast to every one of the five places, not only hers: none of them is told apart.
            const from = chest(K.hero); for (let i = 0; i < N; i++) e.streak(from, at(spot(i)), 0.3, 0.12, 0.5);
            figs().forEach((f, i) => { const p = spot(i); f.position.copy(p); show(f); K.face(f, C); e.pane(p, { h: 3.0, w: 1.6, dur: 0.6, a: 1.0 }); e.glint(chest(f), 2.0, 0.3); shake(e, p, 5); });
          }
          if (t >= ACT && t < END + 0.4) {
            const k = clamp01((t - END) / 0.4);
            u.uOn.value = 1; u.uA.value = (t < ACT + 0.2 ? 1.6 - 0.6 * ((t - ACT) / 0.2) : 1.0) * (1 - k);
            // Each pane stands just behind its figure as the camera sees it, so it lights none of them more than another.
            if (t < END) for (let i = 0; i < N; i++) { const p = spot(i), out = p.clone().sub(CAM).setY(0).normalize().multiplyScalar(0.6);
              e.paneAt(p.clone().add(out), 2.6, 1.3, 0.32 * Math.min(1, (t - ACT) / 0.4), (K.time * 0.35 + i * 0.2) % 1); }
          } else if (t >= END + 0.4) u.uA.value = 0;
          for (const c of [1.3, 2.3]) if (ev(c)) for (const fig of figs()) e.shoot({ fig, target: K.foe, t0: c, onHit: (h, dir) => { e.burst(h, dir); e.diamond(C.x, C.z, K.angleOf(dir)); e.ring(C.x, C.z, 1.05, 0.45, 0.5); K.hop(0.15); } });
          if (ev(3.2)) { const a = K.hero.position.clone(), b = copies[1].position.clone(); e.pane(a, { dur: 0.4 }); e.pane(b, { dur: 0.4 }); e.glint(chest(K.hero), 1.6, 0.22); e.glint(chest(copies[1]), 1.6, 0.22);
            e.streak(at(a), at(b)); K.hero.position.copy(b); copies[1].position.copy(a); K.face(K.hero, C); K.face(copies[1], C); }
          if (ev(END)) for (const c of copies) { e.pop(c.position); show(c, false); }
          e.step(t, dt);
        },
      });
    })(),
  },
});
})();
