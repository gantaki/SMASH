// Atrax: a jumping spider of a man, hooks on his forearms. Pale silk and sand gold for everything he does, and red for
// the strike that matters: the heavy Fang after a landing, and his Frenzy, in which every Fang is the heavy one (the
// owner's call of 6 December 2026: the charged strike is reddish; no web on the floor; the quick strike lightning).
// His language: a filament of silk catching the light (a white-hot thread in a gold halo), star glints where the light
// catches a hook, shards of chitin and sparks thrown along the blow. Several takes per button, for the owner to choose.
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01 } = K;
const ZZ = V(0, 0, 1), UP = V(0, 1, 0);
const SILK = { hot: "#fff6e2", main: "#e3c07e", deep: "#8a6534", dark: "#22180b" };
const RED = { hot: "#ffe6dc", main: "#ff4a2c", deep: "#a3141a", dark: "#260705" };
const BODY = "#6b4f2a";
const PW = K.rgb(SILK.hot), PG = K.rgb(SILK.main), PB = K.rgb(SILK.deep);
const RW = K.rgb(RED.hot), RM = K.rgb(RED.main), RD = K.rgb(RED.deep);
// His numbers (packages/content/src/champions/latch.ts).
const FANG = { cast: 0.15, heavyCast: 0.3, range: 2.6, half: (40 * Math.PI) / 180 };
const LINE = { cast: 0.4, spd: 40, stop: 1.2, reel: 20 };
const POUNCE = { range: 6, dur: 0.4, r: 1.8, wall: 3 };
const FLIP = { stance: 0.7, behind: 2, dur: 0.3 };
const SPRAY = { cast: 0.3, range: 8, half: (25 * Math.PI) / 180, slow: 2 };
const FRENZY = { dur: 3 };

const fwd = (f) => V(Math.sin(f), 0, Math.cos(f));
// His right, facing f (0 = +z): facing -z (away from the camera) it is +x.
const right = (f) => V(-Math.cos(f), 0, Math.sin(f));
const handAt = (fig, side = 1, h = 1.25) => { const f = fig.rotation.y; return fig.position.clone().addScaledVector(fwd(f), 0.35).addScaledVector(right(f), 0.42 * side).setY(h); };
const later = (d, fn) => K.after(d, () => {}, fn);

// A four-pointed star: light caught on a hook or a filament.
const starTex = K.canvasTex(256, (g, s) => {
  const c = s / 2;
  const spike = (ang, len, thin) => {
    g.save(); g.translate(c, c); g.rotate(ang); g.scale(1, thin);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, len);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.beginPath(); g.arc(0, 0, len, 0, TAU); g.fill(); g.restore();
  };
  spike(0, c, 0.07); spike(Math.PI / 2, c, 0.07); spike(Math.PI / 4, c * 0.45, 0.06); spike(-Math.PI / 4, c * 0.45, 0.06);
  const r = g.createRadialGradient(c, c, 0, c, c, c * 0.3);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,255,255,.5)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});

const { PALU, NOISE, END } = K.GLSL;

// ---------- instanced quads: sparks, shards, filaments ----------
// A quad along its instance's z axis, as wide as its x column, turned about that axis to face the camera.
// instanceColor: r alpha, g heat (toward white).
const AX_VERT = `varying vec2 vUv; varying float vA; varying float vT;
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); vec3 d=ax/max(L,1e-5);
  float W=length(M[0].xyz); vec3 side=normalize(cross(d,normalize(cameraPosition-c)));
  vec3 p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
const VARY = `varying vec2 vUv; varying float vA; varying float vT;`;
// A spark or a shard: a lens, pointed at both ends, a white-hot thread down its middle in a soft halo.
const LENS_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float w=sqrt(max(1.0-q.y*q.y,0.0)); float x=q.x/max(w,0.05);
  float v=(exp(-x*x*22.0)*w*(0.9+vT)+exp(-x*x*2.4)*w*w*0.45)*vA;
  gl_FragColor=vec4(palCol(v*1.4+vT*0.45)*v*uGain,1.0);
  ${END}`;
// A filament: even along its length (ends soft over the last few percent), a hot core in a soft halo.
const THREAD_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float ends=smoothstep(1.0,0.94,abs(q.y));
  float v=(exp(-q.x*q.x*18.0)*(1.0+vT)+exp(-q.x*q.x*2.0)*0.3)*vA*ends;
  gl_FragColor=vec4(palCol(v*1.4+vT*0.5)*v*uGain,1.0);
  ${END}`;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(), _d = V();
function axSet(frag, max, { gain = 1, order = 6, pal } = {}) {
  const m = K.mat(AX_VERT, frag, {}, { side: THREE.DoubleSide, pal });
  m.uniforms.uGain.value = gain;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = order; K.hold(mesh);
  const s = {
    n: 0,
    begin() { s.n = 0; },
    put(c, dir, len, w, a = 1, heat = 0) {
      if (s.n >= max || len < 0.004 || a < 0.004) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(c, _q, _s.set(w, 1, len));
      mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, heat, 0); s.n++;
    },
    end() { mesh.count = s.n; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; },
  };
  return s;
}

// ---------- a stroke through the air: a strip along a curve, its head sweeping along it ----------
const STROKE_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
// uHead: how far along (0..1) the head has gone; behind it the body lasts uTrail; uThin: how thin the body is behind
// the head (a share of the full width at the head); thickest in the middle of the curve, pointed at both ends.
const SWEEP_FRAG = `uniform float uHead,uTrail,uA,uHot,uThin; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float s=vUv.y; float d=uHead-s; if(d<-0.03) discard;
  float body=d<0.0? smoothstep(-0.03,0.0,d) : exp(-d/uTrail);
  float taper=pow(sin(3.14159265*clamp(s,0.0,1.0)),0.7);
  float th=(uThin+(1.0-uThin)*exp(-d*d*40.0))*taper;
  float x=(vUv.x-0.5)*2.0/max(th,0.03);
  float lead=exp(-d*d*300.0);
  float v=(exp(-x*x*20.0)*uHot*(0.7+0.9*lead)+exp(-x*x*2.2)*0.5)*body*uA*step(abs(x),3.0);
  gl_FragColor=vec4(palCol(v*1.35)*v,1.0);
  ${END}`;
function strokeGeo(pts, normal, width) {
  const n = pts.length, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
  const t = V(), side = V();
  for (let i = 0; i < n; i++) {
    t.copy(pts[Math.min(i + 1, n - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
    side.crossVectors(t, normal).normalize().multiplyScalar(width / 2);
    const p = pts[i];
    pos.set([p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z], i * 6);
    uv.set([0, i / (n - 1), 1, i / (n - 1)], i * 4);
    if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
function sweep(pts, { normal = UP, width = 0.4, dur = 0.2, lead = 0.45, trail = 0.35, a = 1.2, hot = 1.4, thin = 0.35, pal = SILK, hold = 0.5 } = {}) {
  const m = new THREE.Mesh(strokeGeo(pts, normal, width), K.timed(K.mat(STROKE_VERT, SWEEP_FRAG, { uHead: { value: 0 }, uTrail: { value: trail }, uA: { value: a }, uHot: { value: hot }, uThin: { value: thin } }, { side: THREE.DoubleSide, pal })));
  m.renderOrder = 7; m.frustumCulled = false;
  const u = m.material.uniforms;
  return K.fade(m, dur, (k) => { u.uHead.value = easeOut3(Math.min(1, k / lead)); u.uA.value = a * (k < hold ? 1 : 1 - (k - hold) / (1 - hold)); });
}
// Points along an arc round c (radius r0 to r1, angle a0 to a1, height y0 to y1), angle 0 along +z.
const arcPts = (c, r0, r1, a0, a1, y0, y1, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const s = i / n, a = a0 + (a1 - a0) * s, r = r0 + (r1 - r0) * s; return V(c.x + Math.sin(a) * r, y0 + (y1 - y0) * s, c.z + Math.cos(a) * r); });
const bez = (p0, p1, p2, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const s = i / n, a = (1 - s) * (1 - s), b = 2 * s * (1 - s), c = s * s; return V(p0.x * a + p1.x * b + p2.x * c, p0.y * a + p1.y * b + p2.y * c, p0.z * a + p1.z * b + p2.z * c); });

// ---------- on the floor ----------
// An X cut into the floor (the heavy strike's mark): two lines at ±uAng, revealed from the middle out to uK.
const XSCAR_FRAG = `uniform float uK,uA,uL,uAng,uSeed; ${PALU} varying vec3 vL; ${NOISE}
float cut(vec2 p,float ang){ vec2 t=vec2(sin(ang),cos(ang)); vec2 n=vec2(t.y,-t.x); float al=dot(p,t)/uL; float ac=dot(p,n);
  float reveal=smoothstep(uK+0.02,uK-0.06,abs(al)); float taper=clamp(1.0-abs(al),0.0,1.0); float w=0.035+0.075*taper;
  float grain=0.75+0.5*noise(vec3(al*14.0,uSeed,ang));
  return (exp(-pow(ac/w,2.0))+exp(-pow(ac/(w*4.5),2.0))*0.22)*reveal*taper*grain; }
void main(){ vec2 p=vL.xz; float v=max(cut(p,uAng),cut(p,-uAng))*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
function xscar(x, z, face, { L = 1.6, ang = 0.62, dur = 0.7, a = 1.3, pal = RED } = {}) {
  const m = K.floorMesh(XSCAR_FRAG, L * 1.1, { uK: { value: 0 }, uA: { value: 0 }, uL: { value: L }, uAng: { value: ang } }, { pal });
  K.under(m, 0.55); m.position.set(x, 0.05, z); m.rotation.y = face;
  const u = m.material.uniforms;
  return K.fade(m, dur, (k) => { u.uK.value = easeOut(Math.min(1, k / 0.18)); u.uA.value = a * (k < 0.35 ? 1 : (1 - (k - 0.35) / 0.65) ** 1.4); });
}
// Claw marks round a landing: uN short strokes pointing out, as a spider's legs come down, revealed outward.
const CLAWS_FRAG = `uniform float uK,uA,uN,uSeed; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a=atan(p.x,p.y); float sec=6.2831853/uN; float i=floor(a/sec+0.5);
  float off=(noise(vec3(i,uSeed,0.0))-0.5)*0.45*sec; float da=a-i*sec-off;
  float r0=0.32+0.1*noise(vec3(i,uSeed,5.0)), r1=0.78+0.2*noise(vec3(i,uSeed,3.0)); float al=(r-r0)/(r1-r0);
  float inside=smoothstep(-0.05,0.0,al)*smoothstep(1.0,0.9,al);
  float reveal=smoothstep(uK+0.08,uK-0.04,al);
  float w=0.05*(1.0-al*0.8); float d=abs(sin(da))*r;
  float v=(exp(-pow(d/w,2.0))+exp(-pow(d/(w*4.0),2.0))*0.2)*inside*reveal*(1.0-al*0.5)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
function claws(x, z, r, { n = 8, dur = 0.7, a = 1.3, pal = SILK } = {}) {
  const m = K.floorMesh(CLAWS_FRAG, 1, { uK: { value: 0 }, uA: { value: 0 }, uN: { value: n } }, { pal });
  K.under(m, 0.5); m.position.set(x, 0.05, z); m.rotation.y = rand(0, TAU); m.scale.setScalar(r);
  const u = m.material.uniforms;
  return K.fade(m, dur, (k) => { u.uK.value = easeOut(Math.min(1, k / 0.16)); u.uA.value = a * (k < 0.3 ? 1 : (1 - (k - 0.3) / 0.7) ** 1.4); });
}

// ---------- the rig of a take: sparks, shards, filaments, glints ----------
function rig() {
  const e = {
    SL: axSet(LENS_FRAG, 400, { gain: 1.9, order: 8, pal: SILK }), RL: axSet(LENS_FRAG, 400, { gain: 1.9, order: 8, pal: RED }),
    ST: axSet(THREAD_FRAG, 400, { gain: 1.5, order: 6, pal: SILK }), RT: axSet(THREAD_FRAG, 400, { gain: 1.5, order: 6, pal: RED }),
  };
  let sparks = [];
  e.L = (red) => (red ? e.RL : e.SL);
  e.T = (red) => (red ? e.RT : e.ST);
  // A spark (along its flight) or a shard of chitin (spin > 0: it tumbles).
  e.spark = (p, v, len, w, life, { red = false, spin = 0, heat = 0.7, g = 6, drag = 4 } = {}) =>
    sparks.push({ p: p.clone(), v, len, w, life, age: 0, red, spin, heat, g, drag, ax: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize() });
  // n sparks thrown from p along dir (a unit vector; spread: how much of a random direction is mixed in).
  e.burst = (p, dir, n, spd, { red = false, spread = 0.8, up = 0.5, len = [0.25, 0.45], w = [0.06, 0.1], life = [0.2, 0.34], spin = 0 } = {}) => {
    for (let i = 0; i < n; i++) {
      const v = dir.clone().multiplyScalar(1 - spread).add(V(rand(-1, 1), rand(-0.2, 1) * up, rand(-1, 1)).normalize().multiplyScalar(spread)).normalize().multiplyScalar(spd * rand(0.55, 1.1));
      e.spark(p, v, rand(...len), rand(...w), rand(...life), { red, spin: spin ? rand(spin * 0.5, spin) : 0 });
    }
  };
  e.glint = (p, size, dur, tint = "#ffffff") => {
    const sp = K.sprite(tint, true, starTex); sp.material.toneMapped = false; sp.position.copy(p); sp.renderOrder = 11;
    const rot = rand(-0.3, 0.3);
    return K.fade(sp, dur, (k) => { const g = k < 0.2 ? easeOut(k / 0.2) : 1 - 0.35 * (k - 0.2) / 0.8; sp.scale.setScalar(size * g); sp.material.opacity = 1 - k * k; sp.material.rotation = rot + k * 0.5; });
  };
  // A glow held on the hands (steady, never flickering): the strike is armed.
  e.ember = (red = true) => { const s = K.hold(K.sprite(red ? RED.main : SILK.main)); s.material.toneMapped = false; s.renderOrder = 9; s.visible = false; return s; };
  // A filament along a polyline.
  e.thread = (pts, w, a, red = false, heat = 0.6) => { const T = e.T(red); for (let i = 0; i + 1 < pts.length; i++) { _d.copy(pts[i + 1]).sub(pts[i]); const L = _d.length(); if (L > 1e-4) T.put(pts[i].clone().add(pts[i + 1]).multiplyScalar(0.5), _d, L * 1.04, w, a, heat); } };
  e.motes = (p, n, red = false, spd = 3) => K.P.emit(p.x, p.y, p.z, { n, spd, vy: 0.8, up: 0.6, col: red ? RW : PW, col2: red ? RD : PB, life: 0.45, size: 0.18, drag: 3, grav: 1.5 });
  e.begin = () => { e.SL.begin(); e.RL.begin(); e.ST.begin(); e.RT.begin(); };
  e.step = (dt) => {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.age += dt; const k = s.age / s.life; if (k >= 1) { sparks.splice(i, 1); continue; }
      s.v.multiplyScalar(Math.exp(-s.drag * dt)); s.v.y -= s.g * dt; s.p.addScaledVector(s.v, dt);
      const dir = s.spin ? s.v.clone().normalize().applyAxisAngle(s.ax, s.age * s.spin) : s.v;
      const flat = s.spin ? 0.35 + 0.65 * Math.abs(Math.cos(s.age * s.spin)) : 1;
      e.L(s.red).put(s.p, dir, s.len * (1 - 0.4 * k), s.w * (1 - 0.5 * k) * flat, 1 - k * k, s.heat * (1 - k));
    }
    e.SL.end(); e.RL.end(); e.ST.end(); e.RT.end();
  };
  e.reset = () => { sparks = []; };
  return e;
}

// ---------- the stand-ins ----------
const meleeFoe = () => { K.foe.position.set(0, 0, 1.9); K.face(K.foe, K.hero.position); };
const NOW = "Сейчас в игре: ";
const NOW_FANG = NOW + "плоский серп по полу на каждый удар; тяжёлый — два серпа и вспышка, в цвете шёлка (не красный).";

// ---------- Fang: three quick strikes, a landing, the heavy one ----------
// The timeline every Fang take shares: right, left, right (strikes at the end of 0.15 s wind-ups), then he lands (the
// next strike is armed: red at his hands), the heavy one's 0.3 s wind-up with the hooks crossed over his brow, the tear.
const QUICK_AT = [[0.35, 1], [0.75, -1], [1.15, 1]];
const LAND_AT = 1.35, HEAVY_AT = 1.95;
function fangTake(o) {
  let e, em;
  return {
    how: "code", short: o.short, slot: "ЛКМ", key: "ЛКМ · основная атака", loop: 2.9,
    cam: { pos: [5.2, 6.4, 8.6], look: [0, 0.9, 2.4] },
    now: NOW_FANG,
    time: "Быстрый: замах 0,15 с, 2,6 м, ±40°, 7 урона, раз в 0,4 с, руки по очереди. Тяжёлый (после приземления): замах 0,3 с, 18 урона, замедление 40% на 1 с, лечит 8.",
    ...o,
    init() { e = rig(); em = [e.ember(), e.ember()]; meleeFoe(); },
    restart() { meleeFoe(); },
    frame(t, dt, ev) {
      e.begin();
      const h = K.hero;
      for (const [at, side] of QUICK_AT) {
        if (t > at - FANG.cast && t < at) o.windQuick?.(e, side, (t - (at - FANG.cast)) / FANG.cast, dt);
        if (ev(at)) { o.quick(e, side); K.hop(0.1); }
      }
      if (ev(LAND_AT)) { K.dustRing(h.position.x, h.position.z, 0.5, 8, { op: 0.3, speed: 2.2, life: 0.5, size: [0.5, 1] }); for (const s of [1, -1]) e.glint(handAt(h, s), 1.1, 0.25, RED.main); }
      // Armed: a steady red glow at both hooks, from the landing to the heavy strike.
      const armed = t > LAND_AT && t < HEAVY_AT;
      em.forEach((s, i) => { s.visible = armed; if (armed) { s.position.copy(handAt(h, i ? -1 : 1, 1.15)); s.scale.setScalar(0.75); s.material.opacity = 0.75; } });
      if (t > HEAVY_AT - FANG.heavyCast && t < HEAVY_AT) {
        const k = (t - (HEAVY_AT - FANG.heavyCast)) / FANG.heavyCast;
        // The wind-up: both hooks raised, crossed over his brow, glowing red and hotter as it fills.
        const c = h.position.clone().addScaledVector(fwd(h.rotation.y), 0.3).setY(2.05 + 0.15 * easeOut(k));
        const R = right(h.rotation.y);
        for (const s of [1, -1]) e.RT.put(c, R.clone().multiplyScalar(s).add(V(0, 0.9, 0)).normalize(), 0.9, 0.16, 0.35 + 0.65 * k, 0.4 + 0.6 * k);
        if (dt > 0 && Math.random() < 0.5 + k) { const q = c.clone().add(V(rand(-0.9, 0.9), rand(-0.4, 0.6), rand(-0.9, 0.9))); const v = c.clone().sub(q).multiplyScalar(1 / 0.18); const L = v.length(); K.P.emit(q.x, q.y, q.z, { spd: L, dx: v.x / L, dz: v.z / L, cone: 0, vy: v.y, col: RW, col2: RM, life: 0.18, size: 0.14 }); }
      }
      if (ev(HEAVY_AT)) { o.heavy(e); K.hop(0.28); }
      e.step(dt);
    },
  };
}
// The quick strike's arc round him: from his right to his left for the right hook (side 1), back for the left.
const quickArc = (side, r, dy = 0) => { const h = K.hero, f = h.rotation.y; return arcPts(h.position, r, r + 0.15, f - side * 1.35, f + side * 1.05, 1.4 + dy, 0.95 + dy); };
const tipOf = (r = 2.0, y = 1.1) => K.hero.position.clone().addScaledVector(fwd(K.hero.rotation.y), r).setY(y);
// Which way the hook is going at the front of the arc (toward his left for the right hook).
const sweepDir = (side) => right(K.hero.rotation.y).multiplyScalar(-side).addScaledVector(fwd(K.hero.rotation.y), 0.6).normalize();
// The heavy strike's two tears, down and apart, in a plane leaning back toward him over the cone.
function tears(at, f, size = 1) {
  const F = fwd(f), R = right(f), n = UP.clone().multiplyScalar(0.7).addScaledVector(F, -0.7).normalize();
  return [1, -1].map((side) => {
    const p0 = at.clone().addScaledVector(R, -side * 0.85 * size).addScaledVector(F, -0.45).setY(2.25);
    const p1 = at.clone().addScaledVector(R, side * 0.15 * size).addScaledVector(F, 0.25).setY(1.45);
    const p2 = at.clone().addScaledVector(R, side * 1.35 * size).addScaledVector(F, 0.55).setY(0.35);
    return { pts: bez(p0, p1, p2), n };
  });
}

// ---------- Space / Q / RMB helpers ----------
const arcY = (k, hgt) => hgt * Math.sin(Math.PI * clamp01(k));
function leapPts(a, b, hgt, k0, k1, n = 24) { return Array.from({ length: n + 1 }, (_, i) => { const k = k0 + (k1 - k0) * (i / n); return a.clone().lerp(b, k).setY(0.25 + arcY(k, hgt)); }); }
// A filament laid along a leap, from where he left to where he is; once he is down it shines and breaks into beads.
function dragline(e, a, b, hgt, k, red = false, a0 = 0.8) { e.thread(leapPts(a, b, hgt, 0, k), 0.07, a0, red, 0.7); }
function beads(e, pts, red = false) {
  for (let i = 0; i < pts.length; i += 2) { const p = pts[i]; K.P.emit(p.x, p.y, p.z, { n: 1, spd: 0.4, vy: -0.4, col: red ? RW : PW, col2: red ? RM : PG, life: 0.55, size: 0.16, grav: 1.2, drag: 1 }); }
  for (let i = 3; i < pts.length; i += 7) e.glint(pts[i], 0.7, 0.3, red ? RED.main : SILK.main);
}

K.kit("latch", {
  name: "Atrax", body: BODY, pal: SILK,
  note: "Язык Атракса: нить шёлка, ловящая свет (белая раскалённая жилка в золотом ореоле), звёздные блики там, где свет ловит крюк, осколки хитина и искры по направлению удара. Шёлк и песочное золото на всём, красный только на том, что важно: тяжёлый Fang после приземления (и весь Frenzy, где каждый Fang тяжёлый); пока следующий удар заряжен, на крюках ровно горит красный. Паутины на полу нет. На каждую кнопку несколько вариантов: выбери по одному, и он пойдёт в игру.",
  takes: {
    // ---------- LMB ----------
    fangA: fangTake({
      name: "Fang · A «Когти в воздухе»", short: "Fang A",
      neu: "Каждый крюк проводит в воздухе на уровне груди две тонкие дуги рядом (след двух когтей): белая раскалённая жилка в золотом ореоле, за 0,1 с справа налево (правая рука) или обратно (левая). Блик на кончике, веер искр в сторону удара. Заряжен (после приземления): ровное красное свечение на крюках. Тяжёлый: на замахе над головой скрещиваются два красных крюка, разгораясь; удар — красный X в воздухе (два разрыва сверху вниз и в стороны), такой же X прорезается в полу, звезда, вспышка, красные осколки хитина, кольцо.",
      parts: "Дуги: лента вдоль кривой (1 меш на дугу). Искры, осколки, нити: инстанс-меши на всех. Звезда и свечение: спрайты. X в полу: плоский шейдер с тёмной подложкой.",
      cost: "Лёгкий: 2 меша на быстрый удар (0,2 с), 2 меша + 1 плоский на тяжёлый, ~10–30 искр.",
      summary: "Две тонкие дуги-когтя в воздухе; тяжёлый — красный X в воздухе и в полу",
      quick(e, side) {
        sweep(quickArc(side, 1.7), { width: 0.42, dur: 0.2, lead: 0.4, trail: 0.3, a: 1.2, hot: 1.6, thin: 0.3 });
        later(0.025, () => sweep(quickArc(side, 2.05, -0.1), { width: 0.34, dur: 0.18, lead: 0.4, trail: 0.25, a: 1.0, hot: 1.4, thin: 0.3 }));
        const tip = tipOf(1.95, 1.15);
        e.glint(tip, 1.2, 0.16); e.burst(tip, sweepDir(side), 9, 8, { spread: 0.45 });
      },
      heavy(e) {
        const h = K.hero, f = h.rotation.y, at = tipOf(1.5, 0);
        for (const tr of tears(at, f)) sweep(tr.pts, { normal: tr.n, width: 0.8, dur: 0.34, lead: 0.32, trail: 0.45, a: 1.35, hot: 1.8, thin: 0.32, pal: RED });
        xscar(at.x, at.z, f, { L: 1.5, dur: 0.8 });
        const c = at.clone().setY(1.25);
        e.glint(c, 3.2, 0.3); e.glint(c.clone().add(V(0, 0.05, 0)), 1.8, 0.26, RED.main); K.flare(c.x, c.y, c.z, 3.2, 0.24, RED.main);
        e.burst(c, fwd(f), 16, 9, { red: true, spread: 0.7, len: [0.3, 0.5], w: [0.12, 0.18], life: [0.35, 0.55], spin: 12 });
        e.burst(c, fwd(f), 14, 11, { red: true, spread: 0.55 });
        K.wave(at.x, at.z, 0.3, 2.0, 0.34, 0.16, 1.0, { pal: RED });
        e.motes(c, 16, true, 4);
      },
    }),
    fangB: fangTake({
      name: "Fang · B «Серпы по полу»", short: "Fang B",
      neu: "Как сейчас в игре, но тоньше, острее и ярче: узкий серп по полу на всю длину удара (2,6 м) с белой раскалённой кромкой, за ней короткий золотой хвост; на кончике блик, искры по направлению удара. Заряжен: красное свечение на крюках. Тяжёлый: два красных серпа разбегаются от середины к краям конуса, раскалённые, с красной ударной волной, трещинами в полу и красными осколками.",
      parts: "Серп: плоский шейдер с тёмной подложкой (как у Гракка, другой профиль). Трещины: плоский шейдер. Искры, осколки: инстанс-меши.",
      cost: "Самый лёгкий: 1 плоский меш на быстрый удар, 3 на тяжёлый.",
      summary: "Узкий раскалённый серп по полу; тяжёлый — два красных серпа, волна и трещины",
      quick(e, side) {
        const h = K.hero, f = h.rotation.y;
        K.slash(h.position.x, h.position.z, f, { r: FANG.range, inner: 0.74, arc: FANG.half * 1.05, dur: 0.2, trail: 0.28, a: 1.7, flip: side === -1, under: 0.55 });
        const tip = tipOf(2.2, 0.8);
        e.glint(tip, 1.0, 0.14); e.burst(tip, sweepDir(side), 8, 8, { spread: 0.5 });
      },
      heavy(e) {
        const h = K.hero, f = h.rotation.y, x = h.position.x, z = h.position.z;
        K.slash(x, z, f + FANG.half * 0.5, { r: FANG.range * 1.05, inner: 0.5, arc: FANG.half * 0.55, dur: 0.34, trail: 0.4, a: 1.6, under: 0.55, pal: RED });
        K.slash(x, z, f - FANG.half * 0.5, { r: FANG.range * 1.05, inner: 0.5, arc: FANG.half * 0.55, dur: 0.34, trail: 0.4, a: 1.6, flip: true, under: 0.55, pal: RED });
        const at = tipOf(1.7, 0);
        K.scorch(at.x, at.z, 1.3, 0.9, { crack: 1, warm: 0.5, char: 0.25, pal: RED });
        K.wave(at.x, at.z, 0.4, 2.3, 0.36, 0.2, 1.0, { pal: RED });
        const c = at.clone().setY(1.0);
        e.glint(c, 2.6, 0.26, "#ffffff"); K.flare(c.x, c.y, c.z, 2.6, 0.22, RED.main);
        e.burst(c, fwd(f), 18, 10, { red: true, spread: 0.65, len: [0.3, 0.5], w: [0.12, 0.17], life: [0.35, 0.55], spin: 12 });
      },
    }),
    fangC: fangTake({
      name: "Fang · C «Шёлковая нить»", short: "Fang C",
      neu: "Крюк оставляет в воздухе одну тонкую нить шёлка по своей дуге; по ней пробегает блик, и она рвётся на бусины света, которые медленно оседают. Самый тонкий и «паучий» вариант. Заряжен: красное свечение на крюках. Тяжёлый: две толстые красные нити крест-накрест (X сверху вниз и в стороны), на каждой три красные звезды, обе лопаются красными бусинами; под ними в полу бледный красный X.",
      parts: "Нить: лента вдоль кривой. Бусины: частицы. Блики: спрайты-звёзды. X в полу: плоский шейдер.",
      cost: "Лёгкий: 1 меш на удар, несколько спрайтов, 20–40 частиц.",
      summary: "Тонкая нить по дуге крюка, рвётся на бусины света; тяжёлый — красный крест из нитей",
      quick(e, side) {
        const pts = quickArc(side, 1.85);
        sweep(pts, { width: 0.16, dur: 0.34, lead: 0.26, trail: 2.5, a: 1.3, hot: 2.0, thin: 0.75, hold: 0.45 });
                K.after(0.14, (k) => { const p = pts[Math.min(pts.length - 1, Math.round(k * (pts.length - 1)))]; if (k > 0.05 && k < 0.98 && Math.random() < 0.5) e.glint(p, 0.6, 0.12); }, () => beads(e, pts));
        e.glint(tipOf(1.85, 1.15), 0.9, 0.14);
      },
      heavy(e) {
        const h = K.hero, f = h.rotation.y, at = tipOf(1.5, 0);
        const trs = tears(at, f);
        for (const tr of trs) {
          sweep(tr.pts, { normal: tr.n, width: 0.3, dur: 0.42, lead: 0.24, trail: 2.5, a: 1.5, hot: 2.2, thin: 0.7, hold: 0.4, pal: RED });
          for (const s of [0.25, 0.5, 0.75]) later(0.06 + s * 0.1, () => e.glint(tr.pts[Math.round(s * 40)], 1.6, 0.24, s === 0.5 ? "#ffffff" : RED.main));
          later(0.2, () => beads(e, tr.pts, true));
        }
        xscar(at.x, at.z, f, { L: 1.4, dur: 0.7, a: 0.8 });
        e.motes(at.clone().setY(1.2), 18, true, 4);
      },
    }),

    // ---------- RMB: Dragline ----------
    dragline: (() => {
      let e, em, head, thread, stuck, from;
      const FOE_Z = -4, STRIKE = LINE.cast + 0.2, CAST0 = 0.2;
      return {
        name: "Dragline", short: "Dragline", slot: "ПКМ", key: "ПКМ · вторая атака", how: "code", loop: 2.4, wide: true,
        now: NOW + "нить от руки к снаряду, золотая вспышка там, где прилипла, пыль при приземлении (паутину убрали).",
        neu: "Замах: у правого запястья собирается блик, к нему стягиваются искорки шёлка. Бросок: от запястья к голове лески натянута тонкая нить (белая жилка в золотом ореоле), голова — маленький яркий крюк-блик. Прилипла: звезда, искры, кольцо. Подтягивание: нить укорачивается, по ней к нему бегут блики. Приземлился рядом: пыль, и на крюках загорается красное (следующий удар тяжёлый).",
        time: "Замах 0,4 с · 40 м/с · 10 м · 8 урона · подтягивает к цели, останавливает в 1,2 м.",
        parts: "Нить, голова, искры: инстанс-меши. Блики: спрайты. Кольцо: плоский шейдер.",
        cost: "Лёгкий: одна нить на бросок, несколько спрайтов, ~20 частиц.",
        summary: "Тонкая нить от запястья, блики бегут по ней к нему; приземлился — красное на крюках",
        init() { e = rig(); em = [e.ember(), e.ember()]; K.foe.position.set(0, 0, FOE_Z); stuck = false; },
        restart() { K.foe.position.set(0, 0, FOE_Z); stuck = false; },
        frame(t, dt, ev) {
          e.begin();
          const hero = K.hero, f = hero.rotation.y;
          const tStick = CAST0 + STRIKE, dist = Math.abs(FOE_Z - K.HOME.z) - LINE.stop, tLand = tStick + dist / LINE.reel;
          if (t > CAST0 && t < CAST0 + LINE.cast) {
            const k = (t - CAST0) / LINE.cast, hnd = handAt(hero, 1, 1.3);
            e.SL.put(hnd, UP, 0.25 + 0.35 * k, 0.25 + 0.3 * k, 0.4 + 0.6 * k, k);
            if (dt > 0 && Math.random() < 0.7) { const q = hnd.clone().add(V(rand(-0.8, 0.8), rand(-0.5, 0.7), rand(-0.8, 0.8))), v = hnd.clone().sub(q).multiplyScalar(1 / 0.2), L = v.length(); K.P.emit(q.x, q.y, q.z, { spd: L, dx: v.x / L, dz: v.z / L, cone: 0, vy: v.y, col: PW, col2: PG, life: 0.2, size: 0.13 }); }
          }
          if (ev(CAST0 + LINE.cast)) { from = handAt(hero, 1, 1.3); e.glint(from, 1.0, 0.14); }
          // In flight: the thread from his wrist to the head.
          if (t >= CAST0 + LINE.cast && t < tStick) {
            const k = (t - CAST0 - LINE.cast) / (tStick - CAST0 - LINE.cast), hnd = handAt(hero, 1, 1.3), tgt = V(0, 1.15, FOE_Z + 0.4);
            const hd = hnd.clone().lerp(tgt, k);
            e.thread([hnd, hd], 0.07, 1, false, 0.7);
            e.SL.put(hd, hd.clone().sub(hnd), 0.5, 0.2, 1, 1);
          }
          if (ev(tStick)) {
            const p = V(0, 1.15, FOE_Z + 0.4);
            e.glint(p, 2.2, 0.26); e.glint(p, 1.1, 0.2, SILK.main); e.burst(p, V(0, 0, 1), 12, 7, { spread: 0.8 });
            K.wave(0, FOE_Z, 0.3, 1.2, 0.3, 0.12, 0.9); K.hop(0.12); stuck = true;
          }
          // Reeled in: the thread taut from his wrist to where it stuck, glints running along it toward him.
          if (t >= tStick && t < tLand) {
            const k = (t - tStick) / (tLand - tStick);
            hero.position.z = K.HOME.z + (FOE_Z + LINE.stop - K.HOME.z) * easeOut(k);
            const hnd = handAt(hero, 1, 1.3), p = V(0, 1.15, FOE_Z + 0.4);
            e.thread([hnd, p], 0.07, 1, false, 0.8);
            for (const ph of [0, 0.5]) { const q = (k * 2.5 + ph) % 1; e.SL.put(p.clone().lerp(hnd, q), hnd.clone().sub(p), 0.35, 0.16, 1, 1); }
          }
          if (ev(tLand)) {
            K.dustRing(hero.position.x, hero.position.z, 0.5, 8, { op: 0.3, speed: 2.4, life: 0.5, size: [0.5, 1.0] });
            for (const s of [1, -1]) e.glint(handAt(hero, s, 1.15), 1.1, 0.25, RED.main);
          }
          const armed = t > tLand;
          em.forEach((s, i) => { s.visible = armed; if (armed) { s.position.copy(handAt(hero, i ? -1 : 1, 1.15)); s.scale.setScalar(0.75); s.material.opacity = 0.75; } });
          e.step(dt);
        },
      };
    })(),

    // ---------- Space: Pounce ----------
    ...(() => {
      const make = (variant) => {
        let e, em, n = 0, wall, trails, trail, from, to, lastPts;
        const T0 = 0.35;
        const setup = () => {
          const off = n % 2 === 1;
          wall.visible = off;
          K.hero.position.set(0, 0, off ? 4.6 : 4);
          from = K.hero.position.clone();
          to = V(0, 0, from.z - (off ? POUNCE.range + POUNCE.wall - 1.2 : POUNCE.range - 1));
          K.foe.position.set(0.4, 0, to.z - 1.2); K.face(K.foe, K.hero.position);
          lastPts = null;
          if (trails) { trails.forEach((r) => (r.visible = false)); trail = trails[off ? 1 : 0]; }
        };
        const name = variant === "A" ? "Pounce · A «Нить прыгуна»" : "Pounce · B «Рывок»";
        const neu = variant === "A"
          ? "Как прыгающий паук: он тянет за собой страховочную нить. От точки прыжка за ним по дуге ложится тонкая светящаяся нить; когда он приземляется, она вспыхивает и рассыпается бусинами. Приземление с ударом: восемь коротких «следов лап» расходятся по полу в круге удара, кольцо, пыль, искры; на крюках загорается красное. Каждый второй прыжок — от стены (+3 м, оглушение): всё то же, но красное и сильнее, звезда над оглушённым."
          : "Скорость, а не нить: за ним тянется плотный золотой шлейф по дуге. Приземление: звезда, большая пыль, осколки хитина разлетаются по кругу, кольцо удара, тёмное пятно на полу; на крюках загорается красное. Каждый второй прыжок — от стены: шлейф и удар красные, сильнее, звезда над оглушённым.";
        return [`pounce${variant}`, {
          name, short: `Pounce ${variant}`, slot: "Пробел", key: "Пробел · рывок", how: "code", loop: 2.4, wide: true,
          now: NOW + "слабая полоса по дуге, кольцо по кругу приземления, пыль (паутину убрали).",
          neu,
          time: "До 6 м за 0,4 с · удар в радиусе 1,8 м: 10 урона + затухающее замедление 30%. От стены: +3 м и оглушение 0,7 с.",
          parts: variant === "A" ? "Нить: инстанс-меши вдоль дуги. Следы лап: плоский шейдер с подложкой. Кольцо, пыль, искры, звёзды." : "Шлейф: лента. Осколки: инстанс-меши. Кольцо, пятно, пыль, звёзды.",
          cost: "Лёгкий: нить или лента на прыжок, 1–2 плоских меша на удар.",
          summary: variant === "A" ? "Страховочная нить по дуге, рассыпается бусинами; на полу расходятся следы лап" : "Плотный шлейф по дуге; приземление — осколки по кругу и пятно",
          init() {
            e = rig(); em = [e.ember(), e.ember()];
            wall = K.hold(new THREE.Mesh(K.blockGeo(6, 2.6, 0.8, 3), K.stdMat("#8a7a66"))); wall.position.set(0, 1.3, 5.6);
            trails = variant === "B" ? [SILK, RED].map((pal) => { const r = K.hold(K.ribbon(1.0, 0.7, 1.15, { rough: 0.55, headSoft: 0.5, pal })); r.visible = false; return r; }) : null;
            n = 0; setup();
          },
          restart() { n++; setup(); },
          frame(t, dt, ev) {
            e.begin();
            const off = n % 2 === 1, red = off, hgt = 1.8, hero = K.hero;
            const k = (t - T0) / POUNCE.dur;
            if (ev(T0)) { K.dustRing(from.x, from.z, 0.4, 6, { op: 0.25, speed: 2, life: 0.4, size: [0.4, 0.8] }); if (off) e.glint(V(from.x, 1, from.z + 0.6), 1.4, 0.2, RED.main); }
            if (k >= 0 && k <= 1) {
              const p = from.clone().lerp(to, k); p.y = arcY(k, hgt); hero.position.copy(p);
              if (variant === "A") { lastPts = leapPts(from, to, hgt, 0, k); e.thread(lastPts, 0.07, 0.85, red, 0.7); }
              else { trail.visible = true; const pp = from.clone().lerp(to, Math.max(0, k - 0.02)); pp.y = arcY(k - 0.02, hgt) + 0.9; const hd = p.clone().setY(p.y + 0.9); K.aim(trail, hd, hd.clone().sub(pp), Math.min(3, k * 8), k * 8); trail.material.uniforms.uFade.value = 1; }
            } else if (k > 1) { hero.position.set(to.x, 0, to.z); }
            if (variant === "B" && k > 1) { const q = clamp01((k - 1) * POUNCE.dur / 0.15); trail.material.uniforms.uFade.value = 1 - q; if (q >= 1) trail.visible = false; }
            // The thread, once he is down: shining a moment, then gone in beads.
            if (variant === "A" && k > 1 && lastPts) { const q = (k - 1) * POUNCE.dur / 0.25; if (q < 1) e.thread(lastPts, 0.07 * (1 + 0.5 * (1 - q)), (1 - q) * 1.2, red, 1); }
            if (ev(T0 + POUNCE.dur)) {
              const x = to.x, z = to.z, r = POUNCE.r * (off ? 1.2 : 1), pal = red ? RED : SILK, c = V(x, 0.6, z);
              if (variant === "A") { if (lastPts) later(0.2, () => beads(e, lastPts, red)); claws(x, z, r, { n: 8, a: off ? 1.5 : 1.25, pal }); }
              else { e.burst(c, UP, off ? 22 : 16, 8, { red, spread: 1, up: 0.4, len: [0.3, 0.5], w: [0.12, 0.18], life: [0.4, 0.6], spin: 12 }); K.stain(x, z, r * 0.8, 0.9, 0.35, pal); }
              K.wave(x, z, 0.4, r, 0.32, 0.16, off ? 1.2 : 1.0, { pal });
              K.dustRing(x, z, r * 0.45, off ? 12 : 9, { op: 0.35, speed: 3.5, life: 0.7, size: [0.6, 1.4] });
              e.glint(V(x, 1.0, z), off ? 2.6 : 2.0, 0.24, "#ffffff"); e.burst(c, UP, off ? 24 : 14, 7, { red, spread: 1, up: 0.6 });
              K.hop(off ? 0.25 : 0.15);
              if (off) later(0.05, () => e.glint(K.foe.position.clone().setY(2.3), 1.8, 0.5, RED.main));
              for (const s of [1, -1]) e.glint(handAt(hero, s, 1.15), 1.1, 0.25, RED.main);
            }
            // The second leap gives nothing, the first arms the next Fang.
            const armed = t > T0 + POUNCE.dur;
            em.forEach((s, i) => { s.visible = armed; if (armed) { s.position.copy(handAt(hero, i ? -1 : 1, 1.15)); s.scale.setScalar(0.75); s.material.opacity = 0.75; } });
            e.step(dt);
          },
        }];
      };
      return Object.fromEntries([make("A"), make("B")]);
    })(),

    // ---------- Q: Backflip ----------
    backflip: (() => {
      let e, em, shot, vaultFrom, vaultTo, struck;
      const ON = 0.2, HIT = 0.62, FOE_Z = -1;
      return {
        name: "Backflip", short: "Backflip", slot: "Q", key: "Q · защита", how: "code", loop: 2.6, wide: true,
        now: NOW + "без своего эффекта: стойка только в анимации, срабатывание — общие частицы (паутину убрали).",
        neu: "Стойка: два крюка скрещены перед грудью — ровно светящийся золотой X, у ног мягкое кольцо. Удар в стойку: X вспыхивает белым и разлетается осколками хитина в сторону атакующего, звезда. Он перелетает через врага по дуге, за ним ложится нить; приземляется за спиной врага: пыль, красное на крюках.",
        time: "Стойка 0,7 с · блок первого прямого попадания · перелёт за спину на 2 м за 0,3 с (до 6 м).",
        parts: "Крест: инстанс-меши (нити). Осколки: инстанс-меши. Нить перелёта: инстанс-меши. Кольцо, звёзды, пыль.",
        cost: "Лёгкий.",
        summary: "Золотой X из крюков перед грудью; удар — X разлетается осколками, перелёт с нитью",
        init() { e = rig(); em = [e.ember(), e.ember()]; shot = K.hold(K.beam(0.09, 0.3, 1.6, { pal: { hot: "#fff6e2", main: "#d9c7a3", deep: "#7d6c52", dark: "#1e1a14" } })); shot.visible = false; K.foe.position.set(0, 0, FOE_Z); struck = false; },
        restart() { K.foe.position.set(0, 0, FOE_Z); K.face(K.foe, K.hero.position); struck = false; },
        frame(t, dt, ev) {
          e.begin();
          const hero = K.hero, foe = K.foe;
          const inStance = t > ON && t < (struck ? HIT : ON + FLIP.stance);
          if (inStance) {
            const k = clamp01((t - ON) / 0.08), f = hero.rotation.y, c = hero.position.clone().addScaledVector(fwd(f), 0.55).setY(1.3), R = right(f);
            for (const s of [1, -1]) e.ST.put(c, R.clone().multiplyScalar(s).add(V(0, 1, 0)).normalize(), 1.0 * k, 0.17, 0.85, 0.6);
          }
          // The enemy's shot.
          const s0 = HIT - 0.22;
          shot.visible = t > s0 && t < HIT;
          if (shot.visible) { const p0 = foe.position.clone().setY(1.2), p1 = hero.position.clone().setY(1.2), d = p1.clone().sub(p0), q = (t - s0) / 0.22; K.aim(shot, p0.clone().lerp(p1, q), d, Math.min(1.6, d.length() * q)); }
          if (ev(HIT)) {
            struck = true;
            const f = hero.rotation.y, c = hero.position.clone().addScaledVector(fwd(f), 0.55).setY(1.3), toFoe = K.dirTo(hero.position, foe.position);
            e.glint(c, 2.6, 0.26); K.flare(c.x, c.y, c.z, 2.2, 0.2, SILK.main);
            e.burst(c, toFoe, 18, 9, { spread: 0.6, len: [0.3, 0.5], w: [0.12, 0.17], life: [0.35, 0.55], spin: 12 });
            vaultFrom = hero.position.clone(); vaultTo = foe.position.clone().addScaledVector(toFoe, FLIP.behind);
          }
          if (struck) {
            const k = (t - HIT) / FLIP.dur;
            if (k <= 1) { const p = vaultFrom.clone().lerp(vaultTo, k); p.y = arcY(k, 2.6); hero.position.copy(p); }
            const pts = leapPts(vaultFrom, vaultTo, 2.6, 0, Math.min(1, k));
            const a = k <= 1 ? 0.85 : Math.max(0, 1 - (k - 1) * FLIP.dur / 0.3);
            if (a > 0) e.thread(pts, 0.07, a, false, 0.7);
            if (ev(HIT + FLIP.dur)) { hero.position.copy(vaultTo); K.face(hero, foe.position); K.dustRing(vaultTo.x, vaultTo.z, 0.5, 8, { op: 0.3, speed: 2.4, life: 0.5, size: [0.5, 1] }); beads(e, pts); for (const s of [1, -1]) e.glint(handAt(hero, s, 1.15), 1.1, 0.25, RED.main); }
          }
          const armed = struck && t > HIT + FLIP.dur;
          em.forEach((s, i) => { s.visible = armed; if (armed) { s.position.copy(handAt(hero, i ? -1 : 1, 1.15)); s.scale.setScalar(0.75); s.material.opacity = 0.75; } });
          e.step(dt);
        },
      };
    })(),

    // ---------- E: Silk Spray ----------
    ...(() => {
      const make = (variant) => {
        let e, strands, clung, hitDone;
        const ON = 0.2, FIRE = ON + SPRAY.cast, FOE_Z = -1.6;
        return [`spray${variant}`, {
          name: variant === "A" ? "Silk Spray · A «Веер нитей»" : "Silk Spray · B «Облако шёлка»", short: `Spray ${variant}`, slot: "E", key: "E · контроль", how: "code", loop: 2.6, wide: true,
          now: NOW + "поток по полу в конусе (как порыв ветра) и частицы.",
          neu: variant === "A"
            ? "Замах: шёлк стягивается к сведённым запястьям, между ними растёт свет. Выстрел: из запястий веером в конусе (±25°, 8 м) вылетают десятки тонких нитей, быстро, тормозят и оседают; под ними едва заметный поток по полу. Попал: на враге остаются несколько бледных нитей, держатся всё замедление (2 с) и тают — видно, кто замедлен."
            : "Замах как у A. Выстрел: облако бледного шёлка катится по конусу (мягкий дым светлого песка), в нём искрятся блики; по полу — поток. Попал: на враге оседает бледная дымка с бликами на всё замедление.",
          time: "Замах 0,3 с · конус 8 м, ±25° · 8 урона + затухающее замедление 50% на 2 с.",
          parts: variant === "A" ? "Нити: инстанс-меши (до 50). Поток: плоский шейдер. Нити на враге: инстанс-меши." : "Облако: мягкие спрайты дыма (обычное смешивание). Блики: спрайты. Поток: плоский шейдер.",
          cost: variant === "A" ? "Лёгкий: всё в двух инстанс-вызовах." : "Средний: ~16 спрайтов дыма на 0,8 с.",
          summary: variant === "A" ? "Веер тонких нитей в конусе; на замедленном остаются нити" : "Облако бледного шёлка с бликами; на замедленном дымка",
          init() { e = rig(); strands = []; clung = []; hitDone = false; K.foe.position.set(0.5, 0, FOE_Z); },
          restart() { strands = []; clung = []; hitDone = false; K.foe.position.set(0.5, 0, FOE_Z); },
          frame(t, dt, ev) {
            e.begin();
            const hero = K.hero, f = hero.rotation.y, F = fwd(f), c = hero.position.clone().addScaledVector(F, 0.6).setY(1.1);
            if (t > ON && t < FIRE) {
              const k = (t - ON) / SPRAY.cast;
              e.SL.put(c, UP, 0.3 + 0.4 * k, 0.3 + 0.4 * k, 0.4 + 0.6 * k, k);
              if (dt > 0) for (let i = 0; i < 2; i++) { const q = c.clone().add(V(rand(-1, 1), rand(-0.5, 0.8), rand(-1, 1))), v = c.clone().sub(q).multiplyScalar(1 / 0.2), L = v.length(); K.P.emit(q.x, q.y, q.z, { spd: L, dx: v.x / L, dz: v.z / L, cone: 0, vy: v.y, col: PW, col2: PG, life: 0.2, size: 0.13 }); }
            }
            if (ev(FIRE)) {
              e.glint(c, 1.6, 0.18); K.gust(hero.position.x, hero.position.z, f, { r: SPRAY.range, arc: SPRAY.half, dur: 0.45, a: variant === "A" ? 0.55 : 0.9, under: 0.35 });
              if (variant === "A") for (let i = 0; i < 46; i++) { const a = f + rand(-1, 1) * SPRAY.half, d = V(Math.sin(a), rand(-0.05, 0.06), Math.cos(a)); strands.push({ p: c.clone(), v: d.multiplyScalar(rand(16, 26)), len: rand(0.6, 1.3), age: 0, life: rand(0.5, 0.75) }); }
              else for (let i = 0; i < 16; i++) { const a = f + rand(-0.8, 0.8) * SPRAY.half, d = V(Math.sin(a), 0, Math.cos(a)), sp = rand(7, 13); K.smoke(c.x, rand(0.6, 1.3), c.z, d.clone().multiplyScalar(sp).setY(rand(-0.2, 0.3)), rand(0.7, 0.9), 0.5, 1.8, 0.4, "#efe2c4", i * 0.01); later(rand(0.08, 0.4), () => e.glint(c.clone().addScaledVector(d, rand(2, 7)).setY(rand(0.6, 1.4)), rand(0.5, 0.9), 0.25, SILK.main)); }
            }
            for (let i = strands.length - 1; i >= 0; i--) {
              const s = strands[i]; s.age += dt; const k = s.age / s.life; if (k >= 1) { strands.splice(i, 1); continue; }
              s.v.multiplyScalar(Math.exp(-3.2 * dt)); s.v.y -= 1.2 * dt; s.p.addScaledVector(s.v, dt);
              e.ST.put(s.p, s.v, s.len * (0.5 + 0.5 * Math.min(1, s.v.length() / 10)), 0.06, 1 - k * k, 0.7 * (1 - k));
            }
            if (!hitDone && t > FIRE + 0.18) {
              hitDone = true; K.hop(0.1);
              const fp = K.foe.position;
              e.glint(fp.clone().setY(1.2), 1.3, 0.2, SILK.main);
              for (let i = 0; i < 6; i++) clung.push({ y: rand(0.4, 1.7), a: rand(0, TAU), tilt: rand(-0.8, 0.8), len: rand(0.5, 0.8) });
            }
            // The slow on the foe: a few pale strands (A) or a haze with glints (B), fading over its 2 s.
            if (hitDone) {
              const q = clamp01((t - FIRE - 0.18) / SPRAY.slow), fp = K.foe.position;
              if (variant === "A") for (const s of clung) { const p = fp.clone().add(V(Math.sin(s.a) * 0.45, s.y, Math.cos(s.a) * 0.45)); e.ST.put(p, V(Math.cos(s.a), s.tilt, -Math.sin(s.a)), s.len, 0.05, 0.7 * (1 - q), 0.3); }
              else if (dt > 0 && Math.random() < 0.4 * (1 - q)) K.P.emit(fp.x, rand(0.4, 1.8), fp.z, { spd: 0.3, vy: -0.2, col: PW, col2: PB, life: 0.6, size: 0.25, jit: 0.8 });
            }
            e.step(dt);
          },
        }];
      };
      return Object.fromEntries([make("A"), make("B")]);
    })(),

    // ---------- X: Frenzy ----------
    ...(() => {
      const make = (variant) => {
        let e, hist, ring, aura;
        const ON = 0.3;
        return [`frenzy${variant}`, {
          name: variant === "A" ? "Frenzy · A «Восемь глаз»" : "Frenzy · B «Красная волна»", short: `Frenzy ${variant}`, slot: "X", key: "X · ультимейт", how: "code", loop: 3.8, wide: true,
          now: NOW + "золотое кольцо по полу и пыль; затемнение экрана — от статуса (остаётся).",
          neu: variant === "A"
            ? "Над головой вспыхивают восемь красных глаз прыгающего паука (четыре больших в ряд, четыре малых над ними), по одному, за 0,15 с; держатся и гаснут. Затем красная ударная волна по полу, пыль, красные искры вверх. Все 3 с: за крюками тянутся короткие красные следы, у ног ровное красное кольцо."
            : "Низкая стена красного пламени-света рвётся от него кольцом, красные искры поднимаются от тела все 3 с, крюки ровно горят красным, у ног красное кольцо.",
          time: "3 с · бежит на 20% быстрее · каждый Fang тяжёлый · другие кнопки не работают · видит всех вражеских чемпионов.",
          parts: variant === "A" ? "Глаза: спрайты-звёзды. Волна: плоский шейдер. Следы крюков: инстанс-меши. Кольцо: плоский шейдер." : "Стена: объёмный шейдер (ray-march, 0,45 с). Искры: частицы. Кольцо: плоский шейдер.",
          cost: variant === "A" ? "Лёгкий." : "Средний: ray-march кольца на 0,45 с.",
          summary: variant === "A" ? "Восемь красных паучьих глаз над головой, волна; красные следы за крюками" : "Красное кольцо-стена, искры от тела все 3 с",
          init() {
            e = rig(); hist = [[], []];
            ring = K.hold(K.floorMesh(`uniform float uA; ${PALU} varying vec3 vL; ${NOISE} void main(){ float r=length(vL.xz); float v=(exp(-pow((r-0.82)*14.0,2.0))+exp(-pow((r-0.82)*4.0,2.0))*0.25)*uA; gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.2)*smoothstep(0.02,0.2,v),1.0);
${END}`, 1, { uA: { value: 0 } }, { pal: RED }));
            K.under(ring, 0.4); ring.scale.setScalar(1.1);
            aura = [e.ember(), e.ember()];
          },
          restart() { hist = [[], []]; },
          frame(t, dt, ev) {
            e.begin();
            const hero = K.hero, on = t > ON + 0.25 && t < ON + 0.25 + FRENZY.dur;
            // He runs a loop while it lasts, to show what trails behind him.
            if (on) { const q = (t - ON - 0.25) * 1.35; hero.position.set(Math.sin(q) * 2.4, 0, 4 - 2.4 + Math.cos(q) * 2.4); hero.rotation.y = q + Math.PI / 2; }
            ring.position.set(hero.position.x, 0.05, hero.position.z); ring.material.uniforms.uA.value = on ? 0.9 : 0;
            if (ev(ON)) {
              if (variant === "A") {
                const head = hero.position.clone().setY(2.35), R = right(hero.rotation.y);
                const eyes = [[-0.42, 0, 1.3], [-0.14, 0.05, 1.7], [0.14, 0.05, 1.7], [0.42, 0, 1.3], [-0.3, 0.38, 0.8], [-0.1, 0.45, 0.7], [0.1, 0.45, 0.7], [0.3, 0.38, 0.8]];
                eyes.forEach(([x, y, s], i) => later(i * 0.02, () => { const p = head.clone().addScaledVector(R, x).add(V(0, y, 0)); const g = e.glint(p, s, 0.65, RED.main); g.material.rotation = 0; }));
                later(0.25, () => { K.wave(hero.position.x, hero.position.z, 0.5, 3.4, 0.45, 0.25, 1.2, { pal: RED }); K.dustRing(hero.position.x, hero.position.z, 0.8, 14, { op: 0.35, speed: 4, life: 0.6, size: [0.6, 1.2] }); e.motes(hero.position.clone().setY(1.2), 30, true, 5); });
              } else {
                const w = K.ringWall(3.6, 1.1, { rough: 1.0, rise: 3.0, pal: RED }); w.position.set(hero.position.x, 0, hero.position.z);
                K.fade(w, 0.5, (k) => K.setRing(w, 0.5 + 3 * easeOut(k), Math.sin(Math.PI * Math.min(1, k * 1.2)), 0.45, 1.3));
                K.flare(hero.position.x, 1.3, hero.position.z, 3.5, 0.3, RED.main);
              }
            }
            const hands = [handAt(hero, 1, 1.15), handAt(hero, -1, 1.15)];
            aura.forEach((s, i) => { s.visible = on; if (on) { s.position.copy(hands[i]); s.scale.setScalar(0.8); s.material.opacity = 0.8; } });
            if (on) {
              if (variant === "A") hands.forEach((p, i) => { const h = hist[i]; h.unshift(p.clone()); if (h.length > 9) h.pop(); for (let j = 0; j + 1 < h.length; j++) { const d = h[j].clone().sub(h[j + 1]), L = d.length(); if (L > 1e-3) e.RT.put(h[j].clone().add(h[j + 1]).multiplyScalar(0.5), d, L * 1.05, 0.11 * (1 - j / 9), 0.9 * (1 - j / 9), 0.5); } });
              else if (dt > 0) K.P.emit(hero.position.x, rand(0.4, 1.8), hero.position.z, { n: 2, spd: 0.4, vy: 1.6, col: RW, col2: RD, life: 0.6, size: 0.22, jit: 0.6 });
            }
            e.step(dt);
          },
        }];
      };
      return Object.fromEntries([make("A"), make("B")]);
    })(),
  },
});
})();
