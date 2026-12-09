// Senba's kit beyond the Paper Dart: Crease, Slip, Pleat with Return to Sender, Paper Frog, the Crane's gates, Fold
// Over. Built in the language the owner approved from the dart's take A (docs/champions/senba.md, "Look"): paper lit
// as an object (her peach outside, cream inside), light only in creases, flashes and a gate's seam, scraps of torn
// paper; never Jana's diamonds and glints, never Trill's notes and rings. Two takes a button (three for the ultimate),
// for the owner to choose from before anything goes into the game. Every number is the ability's own
// (packages/content/src/champions/fold.ts, companions.ts crane).
(() => {
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const L = K.foldLib;
const { quads, engine, paperMats, twoSided, setDart, dartGeo, plan, pathAt, pieces, strip, aimStrip, tail, dartLife, makeStage, figReach, stage,
  PAL, DART_SCALE, HAND_Y, GATE_R, GATES, HERO_AT, FOE_AT, WALL, VARY, FLAT_VERT, BB_VERT, STRIP_VERT, CREASE_FRAG, CREASE_UNDER_FRAG, GLOW_FRAG, THREAD_FRAG, UP } = L;
const { PALU, END, LOCAL_VERT } = K.GLSL;
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const easeIn = (k) => k * k;
const smooth = (k) => k * k * (3 - 2 * k);
const sideOf = (d) => V(-d.z, 0, d.x);
const arc = (a, b, k, h) => a.clone().lerp(b, k).add(V(0, 4 * h * k * (1 - k), 0));
const X = V(1, 0, 0), Z = V(0, 0, 1);

// The frog's paper: the Paper Frog's own green (content: fold.ts, #3fae5a), cream inside.
const FROG_PAL = { hot: "#f1fbe9", main: "#7fd38a", deep: "#3fae5a", dark: "#10301a" };
const greenMats = () => [
  new THREE.MeshStandardMaterial({ color: "#5cbf68", emissive: "#5cbf68", emissiveIntensity: 0.3, roughness: 0.9, flatShading: true, side: THREE.FrontSide }),
  new THREE.MeshStandardMaterial({ color: "#f1f6e4", emissive: "#f1f6e4", emissiveIntensity: 0.25, roughness: 0.95, flatShading: true, side: THREE.BackSide }),
];

// ---------- paper things ----------
// A sheet of nx × ny facets, both sides, placed vertex by vertex each frame: f(u, v, out) in world space.
function sheet(nx, ny, mats) {
  const geo = new THREE.PlaneGeometry(1, 1, nx, ny), uv = geo.attributes.uv, pos = geo.attributes.position, p = V();
  const o = K.hold(twoSided(geo, mats)); o.visible = false;
  return { o, set(f) { for (let i = 0; i < pos.count; i++) { f(uv.getX(i), uv.getY(i), p); pos.setXYZ(i, p.x, p.y, p.z); } pos.needsUpdate = true; geo.computeVertexNormals(); } };
}
// Loose triangles (n of them), placed corner by corner each frame (a flat list of 3n points).
function tris(n, mats) {
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 9), 3));
  const pos = geo.attributes.position, o = K.hold(twoSided(geo, mats)); o.visible = false;
  return { o, set(list) { for (let i = 0; i < n * 3; i++) { const v = list[i] ?? list[0]; pos.setXYZ(i, v.x, v.y, v.z); } pos.needsUpdate = true; geo.computeVertexNormals(); } };
}
const triGeo = (a) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(a), 3)); g.computeVertexNormals(); return g; };

// The Crane: a folded keel with a neck and a tail raised, a bent head, two wings that beat (flap(a), a > 0 up).
function craneModel(mats) {
  const g = new THREE.Group();
  g.add(twoSided(triGeo([
    0, 0.05, 0.2, 0, 0.5, 0.62, -0.07, -0.1, 0.02, 0, 0.05, 0.2, 0.07, -0.1, 0.02, 0, 0.5, 0.62,
    0, 0.05, -0.2, -0.07, -0.1, -0.02, 0, 0.42, -0.66, 0, 0.05, -0.2, 0, 0.42, -0.66, 0.07, -0.1, -0.02,
    -0.07, -0.1, 0.02, 0, 0.05, 0.2, 0, 0.05, -0.2, -0.07, -0.1, 0.02, 0, 0.05, -0.2, -0.07, -0.1, -0.02,
    0.07, -0.1, 0.02, 0, 0.05, -0.2, 0, 0.05, 0.2, 0.07, -0.1, 0.02, 0.07, -0.1, -0.02, 0, 0.05, -0.2,
    0, 0.5, 0.62, 0.025, 0.44, 0.6, 0, 0.42, 0.8,
  ]), mats));
  const wing = (s) => { const p = new THREE.Group(); p.position.set(0, 0.05, 0);
    p.add(twoSided(triGeo([0, 0, 0.24, 0, 0, -0.2, s * 0.5, 0.02, 0.16, s * 0.5, 0.02, 0.16, 0, 0, -0.2, s * 0.95, 0.06, -0.22]), mats)); g.add(p); return p; };
  const wl = wing(-1), wr = wing(1);
  g.flap = (a) => { wl.rotation.z = -a; wr.rotation.z = a; };
  g.visible = false; return K.hold(g);
}
// The frog's model is wound the other way round: green outside.
const frogMats = () => { const [g, c] = greenMats(); g.side = THREE.BackSide; c.side = THREE.FrontSide; return [g, c]; };
// The frog: a folded pyramid of a body, two long back legs, two short front ones; about half a metre long.
const FROG_S = 2.2;
function frogModel(mats) {
  const g = new THREE.Group();
  g.add(twoSided(triGeo([
    0, 0.2, 0, 0, 0.04, 0.24, -0.17, 0.04, -0.12, 0, 0.2, 0, 0.17, 0.04, -0.12, 0, 0.04, 0.24, 0, 0.2, 0, -0.17, 0.04, -0.12, 0.17, 0.04, -0.12,
    -0.17, 0.04, -0.12, -0.32, 0, -0.02, -0.24, 0.13, -0.28, 0.17, 0.04, -0.12, 0.24, 0.13, -0.28, 0.32, 0, -0.02,
    -0.05, 0.04, 0.17, -0.17, 0, 0.3, -0.1, 0.1, 0.1, 0.05, 0.04, 0.17, 0.1, 0.1, 0.1, 0.17, 0, 0.3,
  ]), mats));
  g.scale.setScalar(FROG_S); g.visible = false; return K.hold(g);
}
// Scraps of a given paper (the engine's are her peach; the frog's are green).
const scrapG = triGeo([-0.5, 0, -0.42, 0.5, 0, -0.42, 0.08, 0, 0.58]);
function scraps(mats, max = 64) {
  const ms = mats.map((m) => { const x = new THREE.InstancedMesh(scrapG, m, max); x.frustumCulled = false; x.count = 0; return K.hold(x); });
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(), _e = new THREE.Euler();
  let list = [];
  return {
    add(p, v, o = {}) { if (list.length < max) list.push({ p: p.clone(), v, size: o.size ?? rand(0.16, 0.26), life: o.life ?? rand(0.85, 1.2), age: 0, rot: V(rand(0, TAU), rand(0, TAU), rand(0, TAU)), w: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(14), ph: rand(0, TAU), down: false }); },
    burst(p, dir, n, spd = 6) { for (let i = 0; i < n; i++) this.add(p, dir.clone().multiplyScalar(rand(0.3, 1) * spd).add(V(rand(-1, 1) * 4, rand(1.2, 4.2), rand(-1, 1) * 4))); },
    step(dt) {
      let n = 0;
      for (const s of list) {
        s.age += dt; const k = s.age / s.life; if (k >= 1) continue;
        if (!s.down) {
          s.v.multiplyScalar(Math.exp(-4.5 * dt)); s.v.y -= 3.2 * dt;
          const sway = Math.sin(s.age * 9 + s.ph) * 0.9 * dt; s.p.x += sway; s.p.z += sway * 0.6;
          s.p.addScaledVector(s.v, dt); s.rot.addScaledVector(s.w, dt);
          if (s.p.y < 0.03) { s.p.y = 0.03; s.down = true; s.rot.set(0, s.rot.y, 0); }
        }
        _e.set(s.rot.x, s.rot.y, s.rot.z); _q.setFromEuler(_e);
        _m.compose(s.p, _q, _s.setScalar(s.size * (k < 0.06 ? 0.5 + k / 0.12 : 1) * tail(k, 0.55)));
        for (const x of ms) x.setMatrixAt(n, _m);
        n++;
      }
      list = list.filter((s) => s.age < s.life);
      for (const x of ms) { x.count = n; x.visible = n > 0; x.instanceMatrix.needsUpdate = true; }
    },
    clear() { list = []; for (const x of ms) { x.count = 0; x.visible = false; } },
  };
}
// A plain enemy shot (not hers): a hot orange ball with a soft halo.
function foeShots(n) {
  const geo = new THREE.SphereGeometry(0.2, 14, 10), m = new THREE.MeshBasicMaterial({ color: 0xff6a45 });
  const hg = new THREE.SphereGeometry(0.4, 14, 10), hm = new THREE.MeshBasicMaterial({ color: 0xff3d22, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending });
  return Array.from({ length: n }, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(geo, m), new THREE.Mesh(hg, hm)); g.visible = false; return K.hold(g); });
}

// ---------- floor discs and a shaded region ----------
// Into a gate: a hole in the floor, dark at the bottom, her terracotta up its sides, a peach lip (normal blend).
const HOLE_FRAG = `uniform float uA; ${PALU} varying vec2 vUv; varying vec3 vL;
void main(){ float r=length(vUv-0.5)*2.0; float a=smoothstep(1.0,0.9,r)*uA;
  vec3 c=mix(uDark*0.6,uEdge,smoothstep(0.25,0.95,r)); c=mix(c,uMid,smoothstep(0.82,0.97,r)*0.85);
  gl_FragColor=vec4(c,a*0.92);
  ${END}`;
// A soft glow lying on the floor, additive.
const SOFT_FRAG = `uniform float uA; ${PALU} varying vec2 vUv; varying vec3 vL;
void main(){ float r=length(vUv-0.5)*2.0; float v=(exp(-r*r*1.6)*0.7+smoothstep(0.75,0.98,r)*smoothstep(1.0,0.98,r)*0.5)*uA;
  gl_FragColor=vec4(mix(uEdge,uMid,v)*v,1.0);
  ${END}`;
function disc(frag, pal, r, additive, order = 1) {
  const m = K.mat(LOCAL_VERT, frag, { uA: { value: 0 } }, { additive, pal });
  const o = new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), m); o.renderOrder = order; o.visible = false; o.frustumCulled = false;
  return K.hold(o);
}
const showDisc = (d, p, a) => { d.visible = a > 0.004; d.position.set(p.x, 0.03, p.z); d.material.uniforms.uA.value = a; };
// The far side of the Fold Over, shaded (normal blend): her peach, faint, with a fold line every metre parallel to
// the crease.
const REGION_FRAG = `uniform float uGain; ${PALU} ${VARY}
void main(){ float x=abs(vUv.x-0.5)*2.0; float y=vUv.y;
  float edge=smoothstep(1.0,0.97,x)*smoothstep(0.0,0.015,y)*smoothstep(1.0,0.985,y);
  float lines=exp(-pow((fract(y*6.0)-0.5)/0.03,2.0));
  float a=(0.2+lines*0.3)*edge*vA;
  gl_FragColor=vec4(mix(uMid,uEdge,0.25+lines*0.4),a);
  ${END}`;

// ---------- the engine of a take ----------
// The fold.js engine (its quads, lives, scraps, darts) with the green sets for the frog and the region for the ultimate.
// Large sheets of paper (a wave, a screen, a page) in the shade of the arena's sun read as cardboard: they carry a
// little light of their own, as thin paper with the light behind it does. The dart keeps the plain pair.
const sheetMats = () => [
  new THREE.MeshStandardMaterial({ color: "#f7a58f", emissive: "#f7a58f", emissiveIntensity: 0.38, roughness: 0.92, flatShading: true, side: THREE.FrontSide }),
  new THREE.MeshStandardMaterial({ color: "#fff0e2", emissive: "#fff0e2", emissiveIntensity: 0.3, roughness: 0.95, flatShading: true, side: THREE.BackSide }),
];
function eng() {
  const e = engine({});
  e.pm = sheetMats();
  e.GFL = e.add(quads(FLAT_VERT, CREASE_FRAG, 32, { gain: 0.95, order: 3, pal: FROG_PAL }));
  e.GFLU = e.add(quads(FLAT_VERT, CREASE_UNDER_FRAG, 32, { order: 2, additive: false, pal: FROG_PAL }));
  e.GG = e.add(quads(BB_VERT, GLOW_FRAG, 24, { gain: 1.2, order: 7, pal: FROG_PAL }));
  e.REG = e.add(quads(FLAT_VERT, REGION_FRAG, 4, { additive: false, order: 1 }));
  return e;
}
// A crease drawn on the floor from a to b: its light and its dark partner (green: the frog's).
function floorLine(e, a, b, w, al, heat, green = false) {
  const d = b.clone().sub(a).setY(0), len = d.length(); if (len < 0.01 || al < 0.004) return;
  const c = a.clone().add(b).multiplyScalar(0.5).setY(0.05); d.normalize();
  (green ? e.GFLU : e.FLU).ax(c, d, len, w * 2.2, 0.5 * al);
  (green ? e.GFL : e.FL).ax(c, d, len, w, al, heat);
}
// A take: the stage, the engine, the take's own objects (make), where everyone stands (home), what it plays (play).
const mk = (o) => (() => {
  let e; const st = {};
  return {
    how: "code", ...o,
    init() { makeStage(o.stageOpts ?? {}); e = eng(); o.make(e, st); o.home(st); },
    restart() { e.reset(); o.clear?.(e, st); o.home(st); },
    frame(t, dt, ev) { e.step(t, dt, () => o.play(e, st, t, dt, ev)); },
  };
})();
const DART_CAM = { pos: [0.4, 8.2, 9.6], look: [0.2, 0.6, -0.4] };

// ======================================================================================================
// RMB · Crease: a wide wave (r 0.6 m) that throws 3.5 m along its flight; into a wall, a slam; through a gate.
// ======================================================================================================
const CR = { cast: 0.55, spd: 36, range: 12, push: 3.5, pushT: 0.25, hw: 0.78, h: 1.0 };
const dirHA = () => V(GATES.a.x - HERO_AT.x, 0, GATES.a.z - HERO_AT.z).normalize();
// The point in front of the stone wall's face, `gap` metres out (the face itself at gap 0, a body's radius off it).
const wallFront = (gap) => { const w = stage().wall; const n = V(Math.sin(w.rotation.y), 0, Math.cos(w.rotation.y)); return V(WALL.at.x, 0, WALL.at.z).addScaledVector(n, WALL.d / 2 + 0.45 + gap); };
// The loop: at the enemy in the open; into ring A, out of B into the enemy; at the enemy before a wall; at nothing.
const CSHOTS = [
  { t0: 0.1, kind: "foe", foe: () => FOE_AT.clone(), aim: (f) => f },
  { t0: 1.45, kind: "gate", foe: () => GATES.b.clone().addScaledVector(dirHA(), 3.4), aim: () => GATES.a.clone() },
  { t0: 2.8, kind: "wall", foe: () => wallFront(1.6), aim: (f) => f },
  { t0: 4.1, kind: "miss", foe: () => FOE_AT.clone(), aim: () => V(0.4, 0, -9.5) },
];
// The shove, and the slam where the stone stops it: a flash on the wall, its crease of light, scraps thrown back.
function knock(e, s) {
  if (s.reason !== "wall") { K.pushDir(s.dir, CR.push, CR.pushT); return; }
  const f = K.foe.position.clone().setY(0), face = wallFront(0), dw = face.clone().sub(f), gap = Math.max(0.1, dw.length()); dw.normalize();
  const dur = CR.pushT * gap / CR.push;
  K.pushDir(dw, gap, dur);
  const c = face.clone().addScaledVector(dw, 0.45).setY(1.0);
  e.pop(c, 1.7, 0.26, { hot: 1.5, a: 1, delay: dur }); e.pop(c, 2.6, 0.32, { hot: 0.35, a: 0.5, delay: dur });
  e.live(0.32, (k) => e.AXC.ax(c.clone().setY(1.15), UP, 2.1 * (0.6 + 0.4 * easeOut(k * 3)), 0.45, tail(k, 0.3), 0.7 * (1 - k)), dur);
  e.live(0.01, () => {}, dur, () => { K.hop(0.12); dartLife.tear(e, c, dw.clone().negate(), 9, 4.5); });
}
const creasePlay = (style) => (e, st, t, dt, ev) => {
  for (const o of CSHOTS) if (ev(o.t0)) {
    const f = o.foe(); K.foe.position.copy(f); K.face(K.foe, HERO_AT); const aim = o.aim(f).clone(); K.face(K.hero, aim);
    st.shots.push({ fig: K.hero, aim, t0: o.t0, kind: o.kind, range: CR.range, reach: o.kind === "miss" ? null : figReach(K.foe) });
  }
  for (const s of st.shots) {
    const tc = t - s.t0; if (tc < 0) continue;
    if (tc < CR.cast) { style.cast(e, st, s, tc / CR.cast, dt); continue; }
    if (!s.segs) { plan(s); s.tr = s.t0 + CR.cast; style.release(e, st, s); }
    const d = (t - s.tr) * CR.spd;
    if (s.gateAt !== undefined && !s.passed && d >= s.gateAt) { s.passed = true; dartLife.gate(e, s); }
    if (d < s.D) { style.fly(e, st, s, d, dt); continue; }
    s.done = true; style.end(e, st, s);
    if (s.reason !== "expired") knock(e, s);
  }
  st.shots = st.shots.filter((s) => !s.done);
};
// How far a thing is folded shut going into ring A and out of ring B (0 open, 1 shut), at distance d.
const shutAt = (s, d, over = 1) => { if (s.gateAt === undefined) return 0; const b = s.gateAt - d, a = d - s.gateAt;
  return b >= 0 && b < over ? 1 - b / over : a >= 0 && a < over ? 1 - a / over : 0; };
const pool = (n, make) => { const items = Array.from({ length: n }, () => ({ x: make(), free: true }));
  return { take() { const i = items.find((q) => q.free); if (!i) return null; i.free = false; i.x.o.visible = true; return i.x; },
    give(x) { const i = items.find((q) => q.x === x); if (i) { i.free = true; i.x.o.visible = false; } },
    all() { for (const i of items) { i.free = true; i.x.o.visible = false; } } }; };

// Take A «Лист»: a sheet of paper stands across the flight, folded down its middle into a shallow V, its crease lit.
const SHEET = {
  // c its middle, dir the flight; a: how far its halves are folded back (0.35 a shallow V, 1.5 shut, below 0 wrapped
  // forward round a body); lean: tipped forward about its bottom edge.
  put(sh, c, dir, { a = 0.35, hw = CR.hw, h = CR.h, lean = 0 } = {}) {
    const side = sideOf(dir), up = UP.clone().multiplyScalar(Math.cos(lean)).addScaledVector(dir, Math.sin(lean));
    const fwd = dir.clone().multiplyScalar(Math.cos(lean)).addScaledVector(UP, -Math.sin(lean));
    sh.set((u, v, p) => { const s = u * 2 - 1, as = Math.abs(s);
      p.copy(c).addScaledVector(side, s * hw * Math.cos(a)).addScaledVector(fwd, -as * hw * Math.sin(a) - (v - 0.5) * 0.16).addScaledVector(up, (v - 0.5) * h); });
  },
  make(e, st) { st.shots = []; st.sheets = pool(3, () => sheet(8, 4, e.pm)); },
  clear(e, st) { st.shots = []; st.sheets.all(); },
  cast(e, st, s, k) {
    if (!s.sh) s.sh = st.sheets.take(); if (!s.sh) return;
    const dir = K.dirTo(s.fig.position, s.aim), c = s.fig.position.clone().addScaledVector(dir, 0.7).setY(1.05), ee = easeOut(k);
    // Her palms driven apart: the sheet opens out between them from a folded strip, its middle crease lighting up.
    const h = lerp(0.45, CR.h, ee);
    SHEET.put(s.sh, c, dir, { hw: lerp(0.08, CR.hw, ee), a: lerp(1.5, 0.35, ee), h });
    e.AXC.ax(c, UP, h * 0.95, 0.22, 0.25 + 0.75 * k * k, 0.2 + 0.7 * k);
  },
  release(e, st, s) { const c = s.fig.position.clone().addScaledVector(s.dir, 0.7).setY(1.05); e.pop(c, 1.0, 0.18, { hot: 1, a: 0.8 }); },
  fly(e, st, s, d) {
    if (!s.sh) return;
    const c = pathAt(s, d).p.clone().setY(1.0), sh = shutAt(s, d);
    SHEET.put(s.sh, c, s.dir, { a: lerp(0.35, 1.5, sh), hw: CR.hw * (1 - 0.25 * sh) });
    e.AXC.ax(c, UP, CR.h * 0.95, 0.3, 0.9 * (1 - 0.5 * sh), 0.5);
    // Where it passed, the floor is creased: a line along the flight, cooling behind it.
    for (const pc of pieces(s, d - 3.2, d)) { const a = pc.head.clone(), b = pc.head.clone().addScaledVector(s.dir, -pc.len); floorLine(e, b, a, 0.2, 0.75, 0.35); }
    e.SH.ax(c.clone().setY(0.03), sideOf(s.dir), CR.hw * 2, 0.6, 0.6);
  },
  end(e, st, s) {
    const x = s.sh; s.sh = null; if (!x) return;
    const dir = s.dir.clone();
    if (s.reason !== "expired") {
      // Wrapped round the body as it is thrown, then torn off it.
      e.live(0.13, (k) => SHEET.put(x, K.foe.position.clone().addScaledVector(dir, -0.5).setY(1.0), dir, { a: lerp(0.35, -0.95, easeOut(k)), hw: CR.hw * (1 - 0.15 * k) }), 0, () => {
        st.sheets.give(x); const c = K.foe.position.clone().setY(1.05);
        e.pop(c, 1.6, 0.24, { hot: 1.5, a: 1 }); e.pop(c, 2.5, 0.3, { hot: 0.4, a: 0.5 }); dartLife.tear(e, c, dir, 14, 6);
      });
      return;
    }
    // Out of range: it stalls, tips forward and falls flat, slides a little, and is gone.
    const p0 = s.hit.clone().setY(0);
    e.live(0.8, (k, age) => { const g = Math.min(1, age / 0.38), lean = Math.PI / 2 * easeIn(g);
      const base = p0.clone().addScaledVector(dir, 0.9 * easeOut(g)).setY(lerp(0.5, 0.04, easeIn(g)));
      const up = UP.clone().multiplyScalar(Math.cos(lean)).addScaledVector(dir, Math.sin(lean));
      SHEET.put(x, base.clone().addScaledVector(up, CR.h / 2), dir, { lean, hw: CR.hw * tail(k, 0.6) });
    }, 0, () => st.sheets.give(x));
  },
};
// Take B «Складка пола»: the floor folds up into a ridge that runs along the flight; its crest is the crease of light.
const RIDGE = {
  H: 0.62, hw: 0.82, wd: 0.42,
  put(sh, c, dir, { H = RIDGE.H, hw = RIDGE.hw } = {}) {
    const side = sideOf(dir);
    sh.set((u, v, p) => { const s = 1 - u * 2, fall = 1 - Math.abs(v - 0.5) * 2, hx = H * (1 - 0.6 * s ** 6);
      p.copy(c).addScaledVector(side, s * hw).addScaledVector(dir, (0.5 - v) * 2 * RIDGE.wd).setY(0.02 + hx * fall); });
  },
  crest(e, c, dir, H, al, heat) { if (H > 0.02) e.AXC.ax(c.clone().setY(H + 0.02), sideOf(dir), RIDGE.hw * 1.9, 0.28, al, heat); },
  make(e, st) { st.shots = []; st.ridges = pool(3, () => sheet(10, 2, e.pm)); },
  clear(e, st) { st.shots = []; st.ridges.all(); },
  cast(e, st, s, k) {
    if (!s.sh) s.sh = st.ridges.take(); if (!s.sh) return;
    const dir = K.dirTo(s.fig.position, s.aim), c = s.fig.position.clone().addScaledVector(dir, 0.95).setY(0);
    // A crease drawn across the floor at her feet, and the floor folding up along it.
    const side = sideOf(dir), H = RIDGE.H * easeIn(k);
    floorLine(e, c.clone().addScaledVector(side, -RIDGE.hw), c.clone().addScaledVector(side, RIDGE.hw), 0.18, 0.4 + 0.5 * k, 0.3 + 0.6 * k);
    RIDGE.put(s.sh, c, dir, { H: Math.max(0.01, H), hw: RIDGE.hw * (0.6 + 0.4 * easeOut(k)) });
    RIDGE.crest(e, c, dir, H, 0.3 + 0.7 * k, 0.4 * k);
  },
  release(e, st, s) { s.mark = 0; },
  fly(e, st, s, d) {
    if (!s.sh) return;
    const c = pathAt(s, d).p.clone().setY(0), H = RIDGE.H * (1 - shutAt(s, d, 0.9)) + 0.005;
    RIDGE.put(s.sh, c, s.dir, { H }); RIDGE.crest(e, c, s.dir, H, 0.95, 0.45);
    // Every 0.6 m it leaves a pressed fold across the floor, which cools and goes.
    while ((s.mark + 1) * 0.6 < d) {
      s.mark++; const dm = s.mark * 0.6; if (s.gateAt !== undefined && Math.abs(dm - s.gateAt) < 0.9) continue;
      const p = pathAt(s, dm).p.clone(), side = sideOf(s.dir);
      e.live(0.42, (k) => floorLine(e, p.clone().addScaledVector(side, -RIDGE.hw * 0.9), p.clone().addScaledVector(side, RIDGE.hw * 0.9), 0.15, 0.7 * tail(k, 0.2), 0.3 * (1 - k)));
    }
  },
  end(e, st, s) {
    const x = s.sh; s.sh = null; if (!x) return;
    const c = s.hit.clone().setY(0), dir = s.dir.clone(), side = sideOf(dir);
    if (s.reason !== "expired") {
      // It runs under the body and flips it: the ridge snaps flat with a flash along its crest, paper torn up.
      K.hop(0.45);
      e.live(0.12, (k) => { const H = RIDGE.H * (1 - easeOut(k)); RIDGE.put(x, c, dir, { H: Math.max(0.005, H) }); RIDGE.crest(e, c, dir, H, 1, 1.2 * (1 - k)); }, 0, () => st.ridges.give(x));
      e.live(0.32, (k) => floorLine(e, c.clone().addScaledVector(side, -1.2), c.clone().addScaledVector(side, 1.2), 0.3 * (1 + k), tail(k, 0.2), 1.3 * (1 - k)));
      const ch = K.foe.position.clone().setY(1.0);
      e.pop(ch, 1.4, 0.22, { hot: 1.4, a: 1 }); e.pop(c.clone().setY(0.4), 2.3, 0.28, { hot: 0.35, a: 0.5 });
      dartLife.tear(e, c.clone().setY(0.4), dir, 11, 5);
      return;
    }
    // Out of range: it sinks back flat, its crease left on the floor a moment.
    e.live(0.55, (k) => { const H = RIDGE.H * (1 - easeOut(Math.min(1, k * 2.2)));
      if (H > 0.006) RIDGE.put(x, c, dir, { H }); else x.o.visible = false;
      floorLine(e, c.clone().addScaledVector(side, -RIDGE.hw), c.clone().addScaledVector(side, RIDGE.hw), 0.18, 0.8 * tail(k, 0.3), 0.4 * (1 - k)); }, 0, () => st.ridges.give(x));
  },
};
const CR_NOW = "Сейчас в игре: общее ядро снаряда («тяжёлое»: кремовое ядро в терракотовом ореоле), общее попадание частицами; отбрасывание и удар о стену своим ничем не отмечены; через врата волна просто перескакивает.";
const CR_TIME = "Замах 0,55 с (движение ×0,3) · 36 м/с · 12 м · r 0,6 м · 12 урона и отбрасывание 3,5 м за 0,25 с, в стену — удар о стену · кд 7 с. Через врата проходит и волна, и тот, кого она отбросила.";
const creaseTake = (style, o) => mk({
  slot: "ПКМ", loop: 5.2, cam: DART_CAM, now: CR_NOW, time: CR_TIME,
  make: style.make, clear: style.clear,
  home() { K.hero.position.copy(HERO_AT); K.foe.position.copy(FOE_AT); K.face(K.foe, HERO_AT); K.face(K.hero, FOE_AT); },
  play: creasePlay(style),
  ...o,
});

// ======================================================================================================
// Space · Slip: a blink up to 7 m after 0.3 s, Immaterial from the press to 0.3 s after; to the Crane's gate.
// ======================================================================================================
const SL = { cast: 0.3, after: 0.3, fly: 0.1 };
const S0 = V(2.5, 0, 3.6), S1 = V(-3.0, 0, 0.7);
// With the Crane out: beside its gate, on the cursor's side.
const SLIP_CURSOR = V(2.4, 0, -1.4);
const S2 = (() => { const d = SLIP_CURSOR.clone().sub(GATES.b).setY(0).normalize(); return GATES.b.clone().addScaledVector(d, GATE_R + 0.55); })();
const BLINKS = [{ t0: 0.15, from: S0, to: S1 }, { t0: 1.75, from: S1, to: S2, gate: true }];
const slipPlay = (style) => (e, st, t, dt, ev) => {
  for (const b of BLINKS) {
    if (ev(b.t0)) { K.face(K.hero, b.to); style.start?.(e, st, b); }
    const ta = b.t0 + SL.cast;
    if (t < b.t0 || t > ta + SL.fly + SL.after + 0.4) continue;
    if (t < ta) { style.cast(e, st, b, (t - b.t0) / SL.cast); continue; }
    if (!b.went) { b.went = true; K.hero.position.copy(b.to); style.release(e, st, b);
      if (b.gate) { const side = sideOf(K.dirTo(b.from, b.to)); e.floorCrease(GATES.b, side, GATE_R * 2, { delay: SL.fly, life: 0.4 }); } }
    if (t < ta + SL.fly) { style.fly(e, st, b, (t - ta) / SL.fly); continue; }
    style.land(e, st, b, (t - ta - SL.fly) / SL.after);
  }
};
const slipHome = () => { for (const b of BLINKS) b.went = false; K.hero.position.copy(S0); K.hero.visible = true; K.hero.scale.setScalar(1); K.face(K.hero, S1);
  K.foe.position.copy(V(-1.0, 0, -4.6)); K.face(K.foe, S0); };

// Take A «Пакет»: four flaps rise round her and close over her like a waterbomb; the packet is flung to the spot and
// opens there, and she rises out of it.
const PK = { size: 0.62, H: 0.84 };
const PK_LT = Math.hypot(PK.size, PK.H), PK_SHUT = Math.PI - Math.atan2(PK.H, PK.size);
// The four flaps round c (turned by `turn`), each hinged on a side of the square: φ 0 lying out flat, PK_SHUT closed.
function flapsAround(c, turn, size, phi, out) {
  out.length = 0; const k = size / PK.size;
  for (let i = 0; i < 4; i++) {
    const ang = turn + i * Math.PI / 2, o = V(Math.sin(ang), 0, Math.cos(ang)), tng = V(o.z, 0, -o.x);
    const m = c.clone().addScaledVector(o, size).setY(c.y + 0.03);
    out.push(m.clone().addScaledVector(tng, size), m.clone().addScaledVector(tng, -size), m.clone().addScaledVector(o, PK_LT * k * Math.cos(phi)).addScaledVector(UP, PK_LT * k * Math.sin(phi)));
  }
  return out;
}
const _fl = [];
const packet = {
  make(e, st) { st.flaps = tris(4, e.pm); st.thread = strip(STRIP_VERT, THREAD_FRAG, [1, 24], 0.16, 1.15); },
  clear(e, st) { st.flaps.o.visible = false; st.thread.visible = false; },
  edges(e, c, turn, size, al, heat) { for (let i = 0; i < 4; i++) { const a = turn + i * Math.PI / 2 + Math.PI / 4, b = a + Math.PI / 2, r = size * Math.SQRT2;
    floorLine(e, c.clone().add(V(Math.sin(a) * r, 0, Math.cos(a) * r)), c.clone().add(V(Math.sin(b) * r, 0, Math.cos(b) * r)), 0.13, al, heat); } },
  cast(e, st, b, k) {
    const c = b.from.clone(), turn = K.hero.rotation.y, ei = easeIn(k);
    K.hero.scale.set(lerp(1, 0.6, ei), lerp(1, 0.3, ei), lerp(1, 0.6, ei));
    st.flaps.o.visible = true; st.flaps.set(flapsAround(c, turn, PK.size, PK_SHUT * smooth(k), _fl));
    this.edges(e, c, turn, PK.size, 0.7, 0.25 + 0.5 * k);
  },
  release(e, st, b) { K.hero.visible = false; e.pop(b.from.clone().setY(0.6), 1.0, 0.18, { hot: 1, a: 0.8 }); },
  fly(e, st, b, q) {
    const p = arc(b.from, b.to, easeOut(q), 1.0), turn = K.hero.rotation.y + q * 3;
    st.flaps.set(flapsAround(p, turn, PK.size * lerp(1, 0.45, Math.sin(Math.PI * q)), PK_SHUT, _fl));
    const dir = K.dirTo(b.from, b.to); st.thread.visible = true;
    aimStrip(st.thread, p.clone().setY(0.6), dir, b.from.distanceTo(b.to) * easeOut(q), 0, 1);
  },
  land(e, st, b, u) {
    const c = b.to.clone(), turn = K.hero.rotation.y, dir = K.dirTo(b.from, b.to);
    if (!b.popped) { b.popped = true; e.pop(c.clone().setY(0.7), 1.1, 0.22, { hot: 1.2, a: 0.9 }); }
    st.thread.visible = u < 1; aimStrip(st.thread, c.clone().setY(0.6), dir, b.from.distanceTo(b.to), 0, (1 - Math.min(1, u)) ** 1.5);
    if (u <= 1) {
      const eu = easeOut(u); K.hero.visible = true;
      K.hero.scale.set(lerp(0.6, 1, eu), lerp(0.3, 1, eu), lerp(0.6, 1, eu));
      st.flaps.set(flapsAround(c, turn, PK.size, PK_SHUT * (1 - eu), _fl));
      this.edges(e, c, turn, PK.size, 0.8, 0.9 * (1 - u));
    } else {
      // Lying open round her feet, it folds away into the floor.
      const g = Math.min(1, (u - 1) / 0.6); K.hero.scale.setScalar(1);
      if (g < 1) st.flaps.set(flapsAround(c, turn, PK.size * (1 - easeIn(g)), 0, _fl)); else st.flaps.o.visible = false;
    }
  },
  start(e, st, b) { b.popped = false; },
};
// Take B «Шов»: a seam of light opens on her and she is folded flat into it; a card slides along the floor to the spot,
// a seam opens there and she unfolds out of it.
const seamSlip = {
  make(e, st) { st.card = sheet(1, 1, e.pm); },
  clear(e, st) { st.card.o.visible = false; },
  seam(e, p, open, al, heat) { e.AXC.ax(p.clone().setY(0.95), UP, 2.1 * (0.6 + 0.4 * open), 0.2 + 1.1 * open, al, heat); },
  putCard(st, c, dir) { st.card.o.visible = true; st.card.set((u, v, p) => p.copy(c).addScaledVector(dir, (u - 0.5) * 0.75).setY(0.04 + v * 1.75)); },
  cast(e, st, b, k) {
    // Squeezed into a line of herself: the seam.
    const w = lerp(1, 0.07, easeIn(k)); K.hero.scale.set(w, 1, w);
    this.seam(e, b.from, easeOut(k), 0.3 + 0.7 * k, 0.6 * k);
  },
  release(e, st, b) { K.hero.visible = false; e.pop(b.from.clone().setY(1.0), 0.9, 0.16, { hot: 1, a: 0.8 });
    const a = b.from.clone(), z = b.to.clone();
    e.live(0.55, (k, age) => { const q = Math.min(1, age / SL.fly); floorLine(e, a, a.clone().lerp(z, easeIn(q)), 0.17, 0.9 * tail(k, 0.35), 0.6 * (1 - k)); }); },
  fly(e, st, b, q) { this.putCard(st, b.from.clone().lerp(b.to, easeIn(q)), K.dirTo(b.from, b.to)); this.seam(e, b.from, 1 - q, 1 - q, 0.4); },
  land(e, st, b, u) {
    st.card.o.visible = false;
    if (u <= 1) {
      K.hero.visible = true; const w = lerp(0.07, 1, easeOut(u)); K.hero.scale.set(w, 1, w);
      this.seam(e, b.to, 1 - easeIn(u), 1 - u * 0.6, 0.9 * (1 - u));
    } else K.hero.scale.setScalar(1);
  },
};

// ---------- a flock: many small paper things on one instanced pair ----------
// begin(), put(p, dir, { roll, up, s }), end(): nose along dir; `up` (optional) sets where the top of its wings faces.
function flockMesh(geo, mats, max) {
  const ms = mats.map((m) => { const x = new THREE.InstancedMesh(geo, m, max); x.frustumCulled = false; x.count = 0; x.visible = false; return K.hold(x); });
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = V(), _x = V(), _y = V(), _z = V();
  let n = 0;
  return {
    begin() { n = 0; },
    put(p, dir, { roll = 0, up = null, s = 1 } = {}) {
      if (n >= max || s < 0.01) return;
      _z.copy(dir).normalize();
      if (up) { _x.crossVectors(up, _z).normalize(); _y.crossVectors(_z, _x); _m.makeBasis(_x, _y, _z); _q.setFromRotationMatrix(_m); }
      else _q.setFromUnitVectors(Z, _z);
      if (roll) _q.multiply(_r.setFromAxisAngle(Z, roll));
      _m.compose(p, _q, _s.setScalar(s)); for (const x of ms) x.setMatrixAt(n, _m); n++;
    },
    end() { for (const x of ms) { x.count = n; x.visible = n > 0; x.instanceMatrix.needsUpdate = true; } },
  };
}
// A small dart (the Paper Dart's own folds) and a small crane with its wings at a (radians, up > 0), as one geometry.
const smallDartGeo = () => { const g = dartGeo(); setDart(g); return g; };
function smallCraneGeo(a) {
  const body = [
    0, 0.05, 0.2, 0, 0.5, 0.62, -0.07, -0.1, 0.02, 0, 0.05, 0.2, 0.07, -0.1, 0.02, 0, 0.5, 0.62,
    0, 0.05, -0.2, -0.07, -0.1, -0.02, 0, 0.42, -0.66, 0, 0.05, -0.2, 0, 0.42, -0.66, 0.07, -0.1, -0.02,
    -0.07, -0.1, 0.02, 0, 0.05, 0.2, 0, 0.05, -0.2, -0.07, -0.1, 0.02, 0, 0.05, -0.2, -0.07, -0.1, -0.02,
    0.07, -0.1, 0.02, 0, 0.05, -0.2, 0, 0.05, 0.2, 0.07, -0.1, 0.02, 0.07, -0.1, -0.02, 0, 0.05, -0.2,
    0, 0.5, 0.62, 0.025, 0.44, 0.6, 0, 0.42, 0.8,
  ];
  for (const sg of [-1, 1]) {
    const w = [0, 0, 0.24, 0, 0, -0.2, sg * 0.5, 0.02, 0.16, sg * 0.5, 0.02, 0.16, 0, 0, -0.2, sg * 0.95, 0.06, -0.22], th = sg * a, c = Math.cos(th), sn = Math.sin(th);
    for (let i = 0; i < w.length; i += 3) body.push(w[i] * c - w[i + 1] * sn, w[i] * sn + w[i + 1] * c + 0.05, w[i + 2]);
  }
  return triGeo(body);
}

// Take A/B «Стая»: she comes apart from the head down into a flock of small paper darts (or cranes) that swirl round
// her, fly to the spot in a stream, circle it and fold back into her from the feet up.
const FLK = { n: 16, H: 1.75, r0: 0.45, r1: 0.95, spin: 9, go: 0.14, gather: 0.13 };
const flockSlip = (kind) => ({
  make(e, st) {
    if (kind === "crane") { st.fa = flockMesh(smallCraneGeo(0.75), e.mats, FLK.n); st.fb = flockMesh(smallCraneGeo(-0.25), e.mats, FLK.n); }
    else st.fa = flockMesh(smallDartGeo(), e.mats, FLK.n);
    st.birds = Array.from({ length: FLK.n }, (_, i) => ({ i, ang: i * 2.4, side: i % 2 ? 1 : -1, ph: rand(0, TAU), r: rand(0.85, 1.15) }));
  },
  clear(e, st) { for (const f of [st.fa, st.fb]) if (f) { f.begin(); f.end(); } },
  start(e, st, b) { b.popped = false; b.inAll = false; e.pop(b.from.clone().setY(FLK.H), 0.8, 0.18, { hot: 0.8, a: 0.6 }); },
  // Times of bird i in blink b: out of her (top first), off to the spot, there, inside her again (feet first).
  times(b, i) {
    const t0 = b.t0, ta = t0 + SL.cast, q = i / FLK.n;
    const out = t0 + SL.cast * 0.85 * q, go = ta - 0.05 + 0.1 * q, at = go + FLK.go, enter = at + FLK.gather;
    return { out, go, at, enter };
  },
  orbit(c, bd, tt, r, y) { const a = bd.ang + FLK.spin * tt; return c.clone().add(V(Math.cos(a) * r * bd.r, y, Math.sin(a) * r * bd.r)); },
  where(b, bd, t) {
    const T = this.times(b, bd.i), q = bd.i / FLK.n, yOut = FLK.H * (1 - q) * 0.95 + 0.05, yIn = 0.15 + (FLK.H - 0.25) * q;
    const pA = (tt) => this.orbit(b.from, bd, tt - T.out, lerp(FLK.r0, FLK.r1, clamp01((tt - T.out) / 0.2)), yOut + 0.35 * clamp01((tt - T.out) / 0.25));
    const pC = (tt) => { const k = clamp01((tt - T.at) / FLK.gather); return this.orbit(b.to, bd, tt - T.at + 0.4, lerp(FLK.r1, 0.12, easeIn(k)), lerp(yOut + 0.2, yIn, k)); };
    if (t < T.out) return null;
    if (t < T.go) return { p: pA(t), s: Math.min(1, (t - T.out) / 0.06) };
    if (t < T.at) {
      const k = (t - T.go) / FLK.go, a = pA(T.go), z = pC(T.at), d = z.clone().sub(a);
      const side = sideOf(d.clone().setY(0).normalize()).multiplyScalar(bd.side * 0.7 * Math.sin(Math.PI * k));
      return { p: a.lerp(z, smooth(k)).add(side).add(V(0, 0.9 * Math.sin(Math.PI * k), 0)), s: 1, fly: true };
    }
    if (t < T.enter) return { p: pC(t), s: 1 - 0.7 * easeIn((t - T.at) / FLK.gather) };
    return null;
  },
  draw(e, st, b, t) {
    for (const f of [st.fa, st.fb]) if (f) f.begin();
    let inside = 0;
    for (const bd of st.birds) {
      const T = this.times(b, bd.i); if (t >= T.enter) inside++;
      const w = this.where(b, bd, t); if (!w) continue;
      const w2 = this.where(b, bd, t + 0.012), dir = w2 ? w2.p.clone().sub(w.p) : V(0, 0, 1); if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
      const roll = Math.sin(t * 11 + bd.ph) * 0.35 - bd.side * 0.5;
      if (kind === "crane") { const up = Math.sin(t * 24 + bd.ph) > 0; (up ? st.fa : st.fb).put(w.p, dir, { roll, s: 0.36 * w.s }); }
      else st.fa.put(w.p, dir, { roll, s: 0.62 * DART_SCALE * w.s });
      if (w.fly) { const d = dir.clone().normalize(); e.AXC.ax(w.p.clone().addScaledVector(d, -0.45), d, 0.9, 0.06, 0.55, 0.35); }
    }
    for (const f of [st.fa, st.fb]) if (f) f.end();
    return inside / FLK.n;
  },
  cast(e, st, b, k) {
    // From the head down: she is gone as fast as the flock comes out of her.
    const t = b.t0 + k * SL.cast; this.draw(e, st, b, t);
    const g = 1 - clamp01(k / 0.85); K.hero.visible = g > 0.04; K.hero.scale.set(lerp(0.75, 1, g), Math.max(0.04, g), lerp(0.75, 1, g));
  },
  release(e, st, b) { K.hero.visible = false; },
  fly(e, st, b, q) { this.draw(e, st, b, b.t0 + SL.cast + q * SL.fly); },
  land(e, st, b, u) {
    const t = b.t0 + SL.cast + SL.fly + u * SL.after, f = this.draw(e, st, b, t);
    // From the feet up as the flock folds back in.
    const g = easeOut(f); K.hero.visible = g > 0.04; K.hero.scale.set(lerp(0.75, 1, g), Math.max(0.04, g), lerp(0.75, 1, g));
    if (f >= 1 && !b.popped) { b.popped = true; e.pop(b.to.clone().setY(1.0), 1.2, 0.22, { hot: 1.1, a: 0.85 }); }
  },
});
const SL_NOW = "Сейчас в игре: общая вспышка частиц в начале и в конце прыжка, звук blink; неуязвимые кадры ничем не отмечены.";
const SL_TIME = "Замах 0,3 с (движение ×0,8) · до 7 м · неуязвима (*Immaterial*) с нажатия до 0,3 с после прибытия · кд 7,5 с. С Журавлём в 14 м — к его вратам, сбоку от них со стороны курсора.";
const slipTake = (style, o) => mk({
  slot: "Пробел", loop: 3.0, cam: DART_CAM, now: SL_NOW, time: SL_TIME,
  make: style.make, clear: style.clear, home: slipHome, play: slipPlay(style), ...o,
});

// ======================================================================================================
// Q · Pleat (and Shift+Q · Return to Sender): a fold 2 m ahead, r 2 m, for 2 s, swallows enemy shots.
// ======================================================================================================
const PL = { dist: 2, r: 2, dur: 2, shot: 20, back: 30, open: 0.18, shut: 0.2 };
const PL_C = V(0, 0, 4 - PL.dist);
const PHASES = [{ t0: 0.2, ex: false, shots: [0.55, 1.0, 1.45] }, { t0: 3.1, ex: true, shots: [3.45, 3.9, 4.35] }];
const PL_OFF = [-0.75, 0.65, 0.05];
const pleatPlay = (style) => (e, st, t, dt, ev) => {
  for (const ph of PHASES) {
    if (ev(ph.t0)) { st.ph = ph; st.caught = []; K.face(K.hero, K.foe.position); e.pop(K.hand(K.hero, 1.25), ph.ex ? 1.1 : 0.8, 0.18, { hot: ph.ex ? 1.4 : 1, a: 0.9 }); }
    ph.shots.forEach((ts, i) => { if (ev(ts)) { const g = st.balls.find((b) => !b.on); if (!g) return; const from = K.hand(K.foe, 1.15), to = V(PL_OFF[i], 1.15, 4);
      Object.assign(g, { on: true, from, dir: to.clone().sub(from).normalize(), ts }); g.m.visible = true; } });
    if (ev(ph.t0 + PL.dur)) style.shut(e, st, ph);
    if (ph.ex && ev(ph.t0 + PL.dur + 0.1)) for (const c of st.caught) sendBack(e, c);
  }
  const ph = st.ph;
  // The enemy's shots: flying at her, until the fold takes them.
  for (const g of st.balls) { if (!g.on) continue;
    const p = g.from.clone().addScaledVector(g.dir, (t - g.ts) * PL.shot); g.m.position.copy(p);
    const open = ph && t >= ph.t0 && t < ph.t0 + PL.dur;
    if (open && Math.hypot(p.x - PL_C.x, p.z - PL_C.z) <= PL.r) { g.on = false; g.m.visible = false; st.caught.push({ p: p.clone(), dir: g.dir.clone() }); style.swallow(e, st, p, ph); }
    else if (p.z > 5) { g.on = false; g.m.visible = false; } }
  if (ph) style.draw(e, st, t - ph.t0, ph);
};
// Return to Sender: each swallowed shot comes back out where it went in, as one of her darts, at the one who shot it.
function sendBack(e, c) {
  const x = e.takeDart(); if (!x) return;
  const p = c.p.clone(), tgt = K.foe.position.clone().setY(1.15), dir = tgt.clone().sub(p).normalize(), D = p.distanceTo(tgt) - 0.45;
  e.pop(p, 0.8, 0.18, { hot: 1.2, a: 0.9 });
  e.live(D / PL.back, (k) => { const q = p.clone().addScaledVector(dir, D * k); e.putDart(x, q, dir, { roll: Math.sin(k * 6) * 0.3 });
    e.AXC.ax(q.clone().addScaledVector(dir, -0.8), dir, 1.5, 0.14, 0.9, 0.5); e.SH.ax(q.clone().setY(0.03), dir, 0.75, 0.42, 0.8); }, 0, () => {
    e.giveDart(x); const h = p.clone().addScaledVector(dir, D + 0.2);
    e.pop(h, 1.5, 0.24, { hot: 1.6, a: 1 }); dartLife.tear(e, h, dir, 8, 6); K.hop(0.08);
  });
}
const pleatHome = (st) => { K.hero.position.set(0, 0, 4); K.foe.position.set(0, 0, -6); K.face(K.hero, K.foe.position); K.face(K.foe, K.hero.position);
  st.ph = null; st.caught = []; for (const g of st.balls ?? []) { g.on = false; g.m.visible = false; } };
// How open the fold is at time u into it (and how it shuts at the end).
const openAt = (u, ph) => u < 0 ? 0 : u < PL.dur ? easeOut(Math.min(1, u / PL.open)) : 1 - easeIn(Math.min(1, (u - PL.dur) / (ph.ex ? 0.1 : PL.shut)));

// Take A «Ширма»: a folding screen of six paper panels opens across the front of the fold; a shot that reaches it is
// folded into a panel with a flash of its crease.
const SCREEN = { n: 6, r: 1.9, zig: 0.16, h: 1.5, span: 1.25 };
const screen = {
  make(e, st) { st.balls = foeShots(4).map((m) => ({ m, on: false })); st.scr = tris(SCREEN.n * 2, e.pm); },
  clear(e, st) { st.scr.o.visible = false; },
  cols(o) { const out = []; for (let i = 0; i <= SCREEN.n; i++) { const f = (i / SCREEN.n - 0.5) * 2 * SCREEN.span * o, r = SCREEN.r + (i % 2 ? SCREEN.zig : -SCREEN.zig);
    out.push(V(PL_C.x + Math.sin(f) * r, 0, PL_C.z - Math.cos(f) * r)); } return out; },
  draw(e, st, u, ph) {
    const o = openAt(u, ph); if (o <= 0.001) { st.scr.o.visible = false; return; }
    const h = SCREEN.h * (0.35 + 0.65 * o), cs = this.cols(o), l = [];
    for (let i = 0; i < SCREEN.n; i++) { const a = cs[i], b = cs[i + 1], at = a.clone().setY(h), bt = b.clone().setY(h);
      l.push(a, b, bt, a, bt, at); }
    st.scr.o.visible = true; st.scr.set(l);
    // Its fold lines: lit, brighter on the EX (what it holds will come back).
    for (const c of cs) e.AXC.ax(c.clone().setY(h / 2), UP, h * 0.96, 0.13, (ph.ex ? 0.75 : 0.35) * o, ph.ex ? 0.6 : 0.15);
  },
  swallow(e, st, p) {
    e.live(0.22, (k) => { e.CR.bb(p, 0.18, 0.8 * (0.6 + 0.4 * easeOut(k * 3)), tail(k, 0.3), 1 - k, 0); });
    e.pop(p, 0.7, 0.16, { hot: 1, a: 0.85 });
  },
  shut(e, st, ph) { e.pop(PL_C.clone().setY(0.8).addScaledVector(Z, -SCREEN.r), ph.ex ? 1.6 : 1.0, 0.2, { hot: ph.ex ? 1.3 : 0.8, a: 0.8 }); },
};
// Take B «Веер»: a pleated paper fan opens out ahead of her, tipped toward the enemy; a shot that reaches it is folded
// in, a light running down its pleat to the pivot.
const FAN = { n: 14, r: 2.05, tilt: 0.95, depth: 0.13 };
const FAN_P = PL_C.clone().setY(0.15), FAN_Y = V(0, Math.cos(FAN.tilt), -Math.sin(FAN.tilt)), FAN_N = X.clone().cross(FAN_Y).normalize();
const fan = {
  make(e, st) { st.balls = foeShots(4).map((m) => ({ m, on: false })); st.fan = tris(FAN.n, e.pm); },
  clear(e, st) { st.fan.o.visible = false; },
  rim(o, r) { const out = []; for (let i = 0; i <= FAN.n; i++) { const a = Math.PI / 2 + (i / FAN.n - 0.5) * Math.PI * o;
    out.push(FAN_P.clone().addScaledVector(X, Math.cos(a) * r).addScaledVector(FAN_Y, Math.sin(a) * r).addScaledVector(FAN_N, i % 2 ? FAN.depth : -FAN.depth)); } return out; },
  draw(e, st, u, ph) {
    const o = openAt(u, ph); if (o <= 0.001) { st.fan.o.visible = false; return; }
    const r = FAN.r * (0.6 + 0.4 * Math.min(1, o * 1.5)), rim = this.rim(o, r), l = [];
    for (let i = 0; i < FAN.n; i++) l.push(FAN_P, rim[i], rim[i + 1]);
    st.fan.o.visible = true; st.fan.set(l);
    for (let i = 1; i < FAN.n; i += 2) { const d = rim[i].clone().sub(FAN_P), len = d.length(); e.AXC.ax(FAN_P.clone().addScaledVector(d, 0.5), d, len * 0.95, 0.1, (ph.ex ? 0.7 : 0.3) * o, ph.ex ? 0.6 : 0.15); }
  },
  swallow(e, st, p) {
    const q = p.clone();
    e.live(0.26, (k) => { const d = FAN_P.clone().sub(q), at = q.clone().addScaledVector(d, 0.15 + 0.7 * easeOut(k)); e.AXC.ax(at, d, 0.7, 0.16, tail(k, 0.3), 1 - k); });
    e.pop(p, 0.7, 0.16, { hot: 1, a: 0.85 });
  },
  shut(e, st, ph) { e.pop(FAN_P.clone().setY(0.6), ph.ex ? 1.5 : 0.9, 0.2, { hot: ph.ex ? 1.3 : 0.8, a: 0.8 }); },
};
const PL_NOW = "Сейчас в игре: простое кольцо зоны и частицы; поглощённый снаряд просто исчезает; EX возвращает снаряды как обычные снаряды без своего вида. Щит рисуется своей меткой статуса (оболочка), здесь не показан.";
const PL_TIME = "Мгновенно · в 2 м впереди, r 2 м, 2 с · глотает вражеские снаряды, влетевшие в неё; щит 30 на 2 с · кд 9,5 с. Shift+Q (25 энергии): когда закрывается, проглоченное летит обратно туда, откуда пришло, уже её выстрелами.";
const pleatTake = (style, o) => mk({
  slot: "Q", loop: 6.0, now: PL_NOW, time: PL_TIME, stageOpts: { gates: false, walls: false },
  cam: { pos: [0, 8.6, 10.2], look: [0, 0.6, -0.8] },
  make: style.make, clear: style.clear, home: pleatHome, play: pleatPlay(style), ...o,
});

// ======================================================================================================
// E · Paper Frog: a circle up to 9 m away; after 0.9 s, enemies in it are a frog for 2 s, until 20 damage.
// ======================================================================================================
const FR = { cast: 0.3, delay: 0.9, r: 2.2, t0: 0.1, darts: [2.55, 2.9], dartSpd: 30 };
const FR_REL = FR.t0 + FR.cast, FR_SNAP = FR_REL + FR.delay, FR_T = V(0, 0, -4);
// The enemy is a frog: he walks across (2.4 m/s here), is turned in the middle of the circle, hops slowly (0.9 m/s:
// the speed is the owner's to choose, the status has no slow yet) and walks on once he is broken.
const FB = { walk: 2.4, s: 4.4, turn: 0.14, back: 0.16, hop: 0.5, air: 0.62, len: 0.45, h: 0.36 };
const FR_START = FR_T.clone().addScaledVector(X, -FB.walk * (FR_SNAP + 0.1));
const frogHome = (st) => { K.hero.position.set(0, 0, 4); K.foe.position.copy(FR_START); K.face(K.hero, FR_T); K.face(K.foe, FR_START.clone().add(X)); st.hits = 0;
  st.frogT = st.unT = null; st.now = 0; K.foe.visible = true; K.foe.scale.setScalar(1); if (st.big) st.big.visible = false; };
const hopOff = (u) => { if (u <= 0) return 0; const n = Math.floor(u / FB.hop); return (n + smooth(clamp01((u - n * FB.hop) / (FB.hop * FB.air)))) * FB.len; };
const frogged = (st) => st.frogT != null && st.unT == null;
// Where he is along his walk at time t, and what he is: himself, turning, a frog hopping, turning back.
function frogBody(e, st, t) {
  const f = st.big, fT = st.frogT, uT = st.unT;
  let x = FB.walk * t;
  if (fT != null && t >= fT) { const xf = FB.walk * fT, hopAt = (tt) => hopOff(tt - fT - FB.turn);
    x = uT == null || t < uT ? xf + hopAt(t) : xf + hopAt(uT) + FB.walk * Math.max(0, t - uT - FB.back); }
  const pos = FR_START.clone().addScaledVector(X, x); K.foe.position.copy(pos);
  f.rotation.order = "YXZ"; f.rotation.set(0, Math.PI / 2, 0); f.position.copy(pos);
  // A soft green glow under the frog, so it reads as him under a status, not a creature of hers.
  const on = fT == null || t < fT ? 0 : uT == null || t < uT ? Math.min(1, (t - fT) / FB.turn) : Math.max(0, 1 - (t - uT) / FB.back);
  showDisc(st.under, pos, 0.55 * on);
  if (fT == null || t < fT) { K.foe.visible = true; K.foe.scale.setScalar(1); f.visible = false; return; }
  if (uT == null || t < uT) {
    const u = t - fT;
    if (u < FB.turn) {
      // He is folded down into it: squashed, and the frog opens out of him.
      const k = u / FB.turn; K.foe.visible = k < 0.9; K.foe.scale.set(1 - 0.5 * k, 1 - 0.9 * k, 1 - 0.5 * k);
      const g = clamp01((k - 0.3) / 0.7), over = 1 + 0.25 * Math.sin(Math.PI * g); f.visible = g > 0; f.scale.setScalar(FB.s * g * over);
      return;
    }
    K.foe.visible = false; f.visible = true;
    const v = u - FB.turn, n = Math.floor(v / FB.hop), ph = (v - n * FB.hop) / FB.hop;
    if (ph < FB.air) { const ka = ph / FB.air; f.position.y = 4 * FB.h * ka * (1 - ka); f.rotation.x = -0.45 * Math.cos(Math.PI * ka); f.scale.setScalar(FB.s); }
    else { const sq = Math.sin(Math.PI * (ph - FB.air) / (1 - FB.air)); f.rotation.x = 0; f.scale.set(FB.s * (1 + 0.1 * sq), FB.s * (1 - 0.22 * sq), FB.s * (1 + 0.1 * sq)); }
    return;
  }
  const k = (t - uT) / FB.back;
  if (k < 1) { f.visible = true; f.scale.set(FB.s * (1 + 0.5 * k), FB.s * (1 - k), FB.s * (1 + 0.5 * k)); K.foe.visible = true; const g = easeOut(k); K.foe.scale.set(0.5 + 0.5 * g, 0.1 + 0.9 * g, 0.5 + 0.5 * g); }
  else { f.visible = false; K.foe.visible = true; K.foe.scale.setScalar(1); }
}
// Broken: the frog unfolds flat and he stands up out of it; green paper torn off.
function unfrog(e, st) {
  st.unT = st.now; const p = K.foe.position.clone().setY(0.6);
  e.live(0.24, (k) => { const s = 1.6 * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))); e.GG.bb(p, s, s, tail(k, 0), 1.2 * (1 - k)); });
  st.S.burst(p, UP, 14, 3.5);
}
// Her darts that break the frog: 10 damage each, the second breaks it.
function frogDarts(e, st, t, ev, style) {
  for (const td of FR.darts) if (ev(td)) {
    const x = e.takeDart(); if (!x) continue;
    const p = K.hand(K.hero, HAND_Y), tgt = K.foe.position.clone().addScaledVector(X, frogged(st) ? 0.25 : 0.65).setY(frogged(st) ? 0.55 : 1.15), dir = tgt.clone().sub(p).normalize(), D = p.distanceTo(tgt) - 0.5;
    e.live(D / FR.dartSpd, (k) => { const q = p.clone().addScaledVector(dir, D * k); e.putDart(x, q, dir, { roll: Math.sin(k * 5) * 0.25 });
      e.AXC.ax(q.clone().addScaledVector(dir, -1.0), dir, 1.9, 0.12, 0.85, 0.4); }, 0, () => {
      e.giveDart(x); const h = p.clone().addScaledVector(dir, D + 0.2); e.pop(h, 1.4, 0.22, { hot: 1.5, a: 1 }); dartLife.tear(e, h, dir, 6, 5);
      st.hits++; if (st.hits === 2) style.broken(e, st);
    });
  }
}
// Take A «Лягушка»: a frog folded in her hand hops to the spot; it sits in the middle of the circle, gathers itself, and
// at 0.9 s leaps onto the enemy and is folded into him; broken, it jumps out of him and comes apart.
const hopper = {
  make(e, st) { st.frog = frogModel(frogMats()); st.S = scraps(greenMats()); st.glow = disc(SOFT_FRAG, FROG_PAL, FR.r, true); },
  clear(e, st) { st.frog.visible = false; st.S.clear(); st.glow.visible = false; },
  play(e, st, t, dt, ev) {
    const hand = K.hand(K.hero, 1.2), seat = FR_T.clone().addScaledVector(K.dirTo(FR_T, K.hero.position), 0.7), f = st.frog;
    if (t >= FR.t0 && t < FR_REL) {
      // Folded in her hand: a green square turning into the frog.
      const k = (t - FR.t0) / FR.cast; f.visible = true; f.position.copy(hand); f.scale.setScalar(FROG_S * (0.3 + 0.7 * easeOut(k))); f.rotation.set(0, K.hero.rotation.y + (1 - k) * 3, 0);
      if (k > 0.7) e.GG.bb(hand, 0.55, 0.55, 0.5 * (k - 0.7) / 0.3, 0.3);
    } else if (t >= FR_REL && t < FR_SNAP) {
      // Three hops to the middle of the circle, then sitting there, gathering itself for the leap.
      const q = (t - FR_REL) / 0.45, dirF = K.dirTo(hand, seat);
      f.rotation.set(0, Math.atan2(dirF.x, dirF.z), 0);
      if (q < 1) { const j = Math.min(2, Math.floor(q * 3)), k = q * 3 - j, hs = [0.9, 0.6, 0.35];
        const a = hand.clone().lerp(seat, j / 3).setY(j ? 0 : hand.y), b = hand.clone().lerp(seat, (j + 1) / 3).setY(0);
        f.position.copy(arc(a, b, k, hs[j])); f.rotation.x = -0.5 * Math.cos(Math.PI * k); f.scale.setScalar(FROG_S); }
      else { const c = seg(t, FR_SNAP - 0.16, FR_SNAP); f.position.copy(seat); f.rotation.x = 0; f.scale.set(FROG_S * (1 + 0.1 * c), FROG_S * (1 - 0.25 * c), FROG_S * (1 + 0.1 * c)); }
    } else if (t >= FR_SNAP && t < FR_SNAP + 0.08) {
      const k = (t - FR_SNAP) / 0.08; f.position.copy(arc(seat, K.foe.position.clone().setY(1.1), k, 0.4)); f.scale.setScalar(FROG_S * (1 - 0.4 * k)); f.rotation.x = -0.6;
    } else if (!st.out) f.visible = false;
    showDisc(st.glow, FR_T, t >= FR_REL && t < FR_SNAP + 0.25 ? (t < FR_SNAP ? 0.2 + 0.25 * seg(t, FR_REL, FR_SNAP) : 0.45 * (1 - (t - FR_SNAP) / 0.25)) : 0);
    if (ev(FR_SNAP + 0.08)) snapFrog(e, st);
    frogDarts(e, st, t, ev, this);
    st.S.step(dt);
  },
  broken(e, st) {
    // The frog jumps out of him and comes apart in the air.
    const f = st.frog, a = K.foe.position.clone().setY(1.9), b = a.clone().add(V(1.1, -1.9, 0.6)); st.out = true; f.visible = true;
    e.live(0.32, (k) => { f.position.copy(arc(a, b, k, 0.7)); f.rotation.set(-0.4, 0.8, k * 2); f.scale.setScalar(FROG_S); }, 0, () => {
      f.visible = false; st.out = false; const p = b.clone().setY(0.5);
      e.live(0.24, (k) => e.GG.bb(p, 1.2, 1.2, tail(k, 0), 1.0 * (1 - k))); st.S.burst(p, V(0, 1, 0), 9, 3);
    });
    breakFlash(e, st);
  },
};
// The moment the enemy is turned: a green flash on him, green paper torn off him.
function snapFrog(e, st) {
  st.frogT = st.now; const c = K.foe.position.clone().setY(1.1);
  e.live(0.26, (k) => { const s = 1.7 * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))); e.GG.bb(c, s, s, tail(k, 0) ** 1.2, 1.4 * (1 - k)); });
  e.live(0.32, (k) => { const s = 2.6 * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))); e.GG.bb(c, s, s, 0.5 * tail(k, 0) ** 1.2, 0.3 * (1 - k)); });
  st.S.burst(c, K.dirTo(K.hero.position, c), 13, 4);
  K.hop(0.18);
}
function breakFlash(e, st) {
  const c = K.foe.position.clone().setY(1.2);
  e.live(0.24, (k) => { const s = 1.4 * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))); e.GG.bb(c, s, s, tail(k, 0), 1.2 * (1 - k)); });
}
// Take B «Узор сгибов»: the crease pattern of a frog drawn on the floor in green light, in three steps that count the
// 0.9 s down (the square, its diagonals, the inner diamond); then its four corners fold up over the enemy and snap.
const PAT = { hs: FR.r * Math.SQRT1_2, hinge: 0.62 };
const pattern = {
  make(e, st) { st.flaps = tris(4, greenMats()); st.S = scraps(greenMats()); },
  clear(e, st) { st.flaps.o.visible = false; st.S.clear(); },
  corners() { const f = K.dirTo(K.hero.position, FR_T), s = sideOf(f), h = PAT.hs;
    return [FR_T.clone().addScaledVector(f, h).addScaledVector(s, h), FR_T.clone().addScaledVector(f, h).addScaledVector(s, -h), FR_T.clone().addScaledVector(f, -h).addScaledVector(s, -h), FR_T.clone().addScaledVector(f, -h).addScaledVector(s, h)]; },
  play(e, st, t, dt, ev) {
    const hand = K.hand(K.hero, 1.2);
    if (t >= FR.t0 && t < FR_REL) { const k = (t - FR.t0) / FR.cast; e.GG.bb(hand, 0.3 + 0.35 * k, 0.3 + 0.35 * k, 0.4 + 0.5 * k, 0.4 * k); }
    if (ev(FR_REL)) { const a = hand.clone(), b = FR_T.clone().setY(0.2); e.live(0.16, (k) => e.GG.bb(arc(a, b, k, 0.8), 0.45, 0.45, 1, 0.8)); }
    const c = this.corners(), end = FR_SNAP + 0.3;
    if (t >= FR_REL && t < end) {
      const fade = t < FR_SNAP + 0.05 ? 1 : tail(seg(t, FR_SNAP + 0.05, end), 0), hot = t > FR_SNAP - 0.06 && t < FR_SNAP + 0.1 ? 1 : 0;
      const step = (t0, lines) => { const g = seg(t, t0, t0 + 0.12); if (g <= 0) return; for (const [a, b] of lines) floorLine(e, a, b, 0.2, 0.9 * g * fade, 0.3 + 0.25 * g + 0.6 * hot, true); };
      const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
      step(FR_REL, [[c[0], c[1]], [c[1], c[2]], [c[2], c[3]], [c[3], c[0]]]);
      step(FR_REL + 0.3, [[c[0], c[2]], [c[1], c[3]]]);
      step(FR_REL + 0.6, [[mid(c[0], c[1]), mid(c[1], c[2])], [mid(c[1], c[2]), mid(c[2], c[3])], [mid(c[2], c[3]), mid(c[3], c[0])], [mid(c[3], c[0]), mid(c[0], c[1])]]);
    }
    // The corners fold up over him in 0.12 s and snap.
    if (t >= FR_SNAP && t < FR_SNAP + 0.18) {
      const k = Math.min(1, (t - FR_SNAP) / 0.12), phi = 2.35 * easeIn(k), l = [];
      for (let i = 0; i < 4; i++) { const cn = c[i], a = cn.clone().lerp(c[(i + 1) % 4], PAT.hinge / (2 * PAT.hs)), b = cn.clone().lerp(c[(i + 3) % 4], PAT.hinge / (2 * PAT.hs));
        const m = a.clone().add(b).multiplyScalar(0.5), w = cn.clone().sub(m), wl = w.length(); w.normalize();
        l.push(a.setY(0.04), b.setY(0.04), m.clone().addScaledVector(w, wl * Math.cos(phi)).addScaledVector(UP, wl * Math.sin(phi)).setY(0.04 + wl * Math.sin(phi))); }
      st.flaps.o.visible = true; st.flaps.set(l);
    } else st.flaps.o.visible = false;
    if (ev(FR_SNAP + 0.12)) snapFrog(e, st);
    frogDarts(e, st, t, ev, this);
    st.S.step(dt);
  },
  broken(e, st) { breakFlash(e, st); st.S.burst(K.foe.position.clone().setY(1.3), V(0, 1, 0), 12, 3.5); },
};
const FR_NOW = "Сейчас в игре: простая метка круга (кольцо цвета команды с заливкой), общие частицы на срабатывании; сама лягушка — только тег FROG над полосой здоровья (метки над головой хозяин убрал, модель не превращается).";
const FR_TIME = "Замах 0,3 с (движение ×0,6) · до 9 м · r 2,2 м · через 0,9 с — [frog] 2 с: нет способностей и атаки · кончается от 20 урона · кд 10 с. Здесь его ломают два её дротика (10 + 10).";
const frogTake = (style, o) => { const s2 = Object.assign(Object.create(style), { broken: unfrog }); return mk({
  slot: "E", loop: 4.0, now: FR_NOW, time: FR_TIME, stageOpts: { gates: false, walls: false },
  cam: { pos: [0.5, 8.6, 9.0], look: [0.3, 0.3, -0.9] },
  make: (e, st) => { style.make(e, st); st.big = frogModel(frogMats()); st.under = disc(SOFT_FRAG, FROG_PAL, 1.0, true); },
  clear: (e, st) => { style.clear(e, st); st.big.visible = false; st.under.visible = false; K.foe.visible = true; K.foe.scale.setScalar(1); },
  home: frogHome, play: (e, st, t, dt, ev) => { st.now = t; s2.play(e, st, t, dt, ev); frogBody(e, st, t); }, ...o,
}); };

// ======================================================================================================
// R · Crane: flies up to 11 m at 14 m/s and hangs 5 s; a gate under it and one where she stood (r 1.1 m).
// ======================================================================================================
const CN = { spd: 14, y: 2.3, hang: 3.0, open: 0.3, shut: 0.2, send: 0.15 };
const CN_FROM = GATES.a.clone(), CN_TO = GATES.b.clone();
const CN_ARRIVE = CN.send + 0.15 + CN_FROM.distanceTo(CN_TO) / CN.spd, CN_CLOSE = CN_ARRIVE + CN.hang;
const FOE_WALK = { t0: 1.25, from: GATES.b.clone().add(V(2.7, 0, -0.95)), spd: 2.6 };
const FOE_DIR = GATES.b.clone().sub(FOE_WALK.from).normalize();
const craneHome = (st) => { K.hero.position.copy(CN_FROM); K.face(K.hero, CN_TO); K.foe.position.copy(FOE_WALK.from); K.face(K.foe, GATES.b); st.passed = false; st.crane.visible = false; };
const cranePlay = (style) => (e, st, t, dt, ev) => {
  const cr = st.crane, hand = K.hand(K.hero, 1.3);
  // She steps off the ring she stood on once the Crane is away.
  K.hero.position.copy(CN_FROM.clone().lerp(CN_FROM.clone().add(V(2.4, 0, 1.0)), smooth(seg(t, 0.3, 1.0))));
  if (t < CN.send) cr.visible = false;
  else if (t < CN.send + 0.15) { const k = (t - CN.send) / 0.15; cr.visible = true; cr.position.copy(hand); cr.scale.setScalar(0.25 + 0.75 * easeOut(k)); cr.flap(1.2 * (1 - k)); cr.rotation.set(0, K.hero.rotation.y, 0); }
  else if (t < CN_ARRIVE) {
    // Away to the point: wings beating fast, a crease of light drawn behind it.
    const k = (t - CN.send - 0.15) / (CN_ARRIVE - CN.send - 0.15), a = CN_FROM.clone().setY(1.3), b = CN_TO.clone().setY(CN.y), p = a.clone().lerp(b, easeOut(k)); p.y += Math.sin(Math.PI * k) * 0.5;
    const dir = b.clone().sub(a).normalize(); cr.position.copy(p); cr.scale.setScalar(1); cr.flap(0.55 * Math.sin(K.time * 17)); cr.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
    st.thread.visible = true; aimStrip(st.thread, p.clone(), dir, Math.min(2.2, p.distanceTo(a)), 0, 1);
  } else if (t < CN_CLOSE) {
    st.thread.visible = false; cr.position.set(CN_TO.x, CN.y + Math.sin(K.time * 2.2) * 0.08, CN_TO.z); cr.flap(0.3 + 0.3 * Math.sin(K.time * 6)); cr.rotation.z = Math.sin(K.time * 2.2) * 0.06;
  } else cr.visible = false;
  if (ev(CN_ARRIVE)) style.arrive?.(e, st);
  if (ev(CN_CLOSE)) { const p = cr.position.clone(); e.pop(p, 1.3, 0.22, { hot: 1.2, a: 0.9 }); dartLife.tear(e, p, V(0, -1, 0), 12, 2); }
  // The two gates.
  const u = t - CN_ARRIVE, o = u < 0 ? 0 : t < CN_CLOSE ? easeOut(Math.min(1, u / CN.open)) : 1 - easeIn(Math.min(1, (t - CN_CLOSE) / CN.shut));
  const gone = t >= CN_CLOSE ? Math.min(1, (t - CN_CLOSE - CN.shut) / 0.15) : 0;
  style.gates(e, st, o, u, gone, t);
  // The rims the game draws now (gameplay: the team's colour), under the paper.
  for (const r of st.rims) { r.visible = o > 0.01 && gone < 1; r.material.opacity = 0.8 * Math.min(1, o * 1.5) * (1 - gone); }
  // An enemy walks into the Crane's ring and comes out of hers.
  if (t >= FOE_WALK.t0) {
    const d = (t - FOE_WALK.t0) * FOE_WALK.spd, p = FOE_WALK.from.clone().addScaledVector(FOE_DIR, d), inB = p.distanceTo(GATES.b) < GATE_R - 0.55 && o > 0.5;
    if (inB && !st.passed) { st.passed = true; st.off = GATES.a.clone().sub(GATES.b); style.pass?.(e, st, t); e.seam(p); e.seam(p.clone().add(st.off), { delay: 0.02 });
      const side = sideOf(FOE_DIR); e.floorCrease(GATES.b, side, GATE_R * 2); e.floorCrease(GATES.a, side, GATE_R * 2, { delay: 0.02 }); }
    K.foe.position.copy(st.passed ? p.add(st.off) : p); K.face(K.foe, K.foe.position.clone().add(FOE_DIR));
  }
};
const craneMake = (style) => (e, st) => {
  st.crane = craneModel(paperMats()); st.thread = strip(STRIP_VERT, THREAD_FRAG, [1, 24], 0.16, 1.15);
  st.rims = [GATES.a, GATES.b].map((c) => { const m = new THREE.Mesh(new THREE.RingGeometry(GATE_R * 0.93, GATE_R, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x39d0ff, transparent: true, opacity: 0, depthWrite: false }));
    m.position.set(c.x, 0.02, c.z); m.visible = false; return K.hold(m); });
  style.make(e, st);
};
// Take A «Конверт»: each gate a square of paper folded shut like the back of an envelope; its four flaps fold open
// outward, and under them is a hole in the floor. Shutting, they fold back over it.
const ENV = { hs: 0.78 };
const envelope = {
  make(e, st) { st.env = [GATES.a, GATES.b].map((c) => ({ c, f: tris(4, e.pm), hole: disc(HOLE_FRAG, PAL, ENV.hs * 1.02, false, 1) })); },
  gates(e, st, o, u, gone, t) {
    for (const g of st.env) {
      const show = u >= 0 && gone < 1; g.f.o.visible = show; showDisc(g.hole, g.c, show ? o * (1 - gone) : 0); if (!show) continue;
      const appear = easeOut(Math.min(1, u / 0.08)), hs = ENV.hs * appear * (1 - gone), phi = Math.PI * o, l = [];
      for (let i = 0; i < 4; i++) { const ang = Math.PI / 4 + i * Math.PI / 2, ou = V(Math.sin(ang), 0, Math.cos(ang)), tg = V(ou.z, 0, -ou.x);
        const m = g.c.clone().addScaledVector(ou, hs).setY(0.05);
        l.push(m.clone().addScaledVector(tg, hs), m.clone().addScaledVector(tg, -hs), m.clone().addScaledVector(ou, -hs * Math.cos(phi)).addScaledVector(UP, hs * Math.sin(phi) * 0.9)); }
      g.f.set(l);
      // The hinges: the square's edges, lit steady while it stands open, a flash as it opens.
      const flash = u < CN.open ? 1 - u / CN.open : 0;
      for (let i = 0; i < 4; i++) { const a0 = i * Math.PI / 2, a1 = a0 + Math.PI / 2, r = hs * Math.SQRT2;
        floorLine(e, g.c.clone().add(V(Math.sin(a0) * r, 0, Math.cos(a0) * r)), g.c.clone().add(V(Math.sin(a1) * r, 0, Math.cos(a1) * r)), 0.12, 0.75 * o, 0.25 + 0.8 * flash); }
    }
  },
};
// Take B «Корона»: the floor in each ring is cut into eight petals that fold up and outward into a crown of paper
// round a hole; a crease of light from the Crane down to its gate, a faint fold line along the floor between the two.
const CROWN = { n: 8, r: 1.05, open: 2.25 };
const crown = {
  make(e, st) { st.cr = [GATES.a, GATES.b].map((c) => ({ c, f: tris(CROWN.n, e.pm), hole: disc(HOLE_FRAG, PAL, CROWN.r * 0.95, false, 1) })); },
  arrive(e) { const top = CN_TO.clone().setY(CN.y - 0.2), mid = CN_TO.clone().setY(CN.y / 2);
    e.live(0.34, (k) => e.AXC.ax(mid, UP, (CN.y - 0.2) * (0.5 + 0.5 * easeOut(k * 3)), 0.35, tail(k, 0.3), 0.8 * (1 - k))); e.pop(top, 0.9, 0.18, { hot: 1, a: 0.8 }); },
  gates(e, st, o, u, gone, t) {
    for (const g of st.cr) {
      const show = u >= 0 && gone < 1; g.f.o.visible = show; showDisc(g.hole, g.c, show ? o * (1 - gone) : 0); if (!show) continue;
      const r = CROWN.r * (1 - gone), phi = CROWN.open * o, l = [];
      for (let i = 0; i < CROWN.n; i++) { const a0 = i / CROWN.n * TAU, a1 = (i + 1) / CROWN.n * TAU;
        const p0 = g.c.clone().add(V(Math.sin(a0) * r, 0.04, Math.cos(a0) * r)), p1 = g.c.clone().add(V(Math.sin(a1) * r, 0.04, Math.cos(a1) * r));
        const m = p0.clone().add(p1).multiplyScalar(0.5), w = g.c.clone().setY(0.04).sub(m), wl = w.length(); w.normalize();
        l.push(p0, p1, m.clone().addScaledVector(w, wl * Math.cos(phi)).addScaledVector(UP, wl * Math.sin(phi))); }
      g.f.set(l);
    }
    // The fold line between the two gates: dashes, faint and steady while they stand open.
    const a = GATES.a, b = GATES.b, d = b.clone().sub(a), len = d.length(), n = 14; d.normalize();
    const al = 0.4 * o * (1 - gone);
    if (al > 0.01) for (let i = 0; i < n; i++) { const s0 = GATE_R + 0.2 + i * (len - 2 * GATE_R - 0.4) / n, s1 = s0 + (len - 2 * GATE_R - 0.4) / n * 0.55;
      floorLine(e, a.clone().addScaledVector(d, s0), a.clone().addScaledVector(d, s1), 0.1, al, 0.12); }
  },
};
// Take A/B «Обруч»: each gate a standing hoop: twelve of her darts nose to tail running round it, motes of light
// running round the other way, a slow swirl of her colours inside; on the floor the ring stays (the gate is entered from
// any side: the hoop is only its picture). A: both hoops turned to the camera. B: the two hoops face each other.
const SWIRL_FRAG = `uniform float uA, uFlash, uTime; ${PALU} varying vec2 vUv; varying vec3 vL;
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q); float a=atan(q.y,q.x);
  float sw=0.5+0.5*sin(a*3.0-r*7.0+uTime*2.4);
  vec3 c=mix(uDark*0.5,uEdge,smoothstep(0.1,0.95,r)*0.7+sw*0.3*r);
  c=mix(c,uMid,smoothstep(0.8,0.98,r)*0.8); c=mix(c,uCore,uFlash*(1.0-r*0.6)*0.7);
  float al=smoothstep(1.0,0.94,r)*uA*(0.72+0.18*sw);
  gl_FragColor=vec4(c,al);
  ${END}`;
const HOOP = { n: 12, spin: 2.2, motes: 22, moteSpin: -4.0, lift: 0.1 };
const portal = (face) => ({
  make(e, st) {
    st.rim = flockMesh(smallDartGeo(), e.mats, HOOP.n * 2);
    st.po = [GATES.a, GATES.b].map((c, j) => {
      const m = K.timed(K.mat(LOCAL_VERT, SWIRL_FRAG, { uA: { value: 0 }, uFlash: { value: 0 } }, { additive: false, side: THREE.DoubleSide }));
      const o = new THREE.Mesh(new THREE.CircleGeometry(1, 48), m); o.visible = false; o.frustumCulled = false; o.renderOrder = 5; K.hold(o);
      const n = face === "cam" ? V(DART_CAM.pos[0] - c.x, 0, DART_CAM.pos[2] - c.z).normalize() : (j ? GATES.a : GATES.b).clone().sub(c).setY(0).normalize();
      return { c, o, n, u: sideOf(n).normalize(), flash: -9, glow: disc(SOFT_FRAG, PAL, GATE_R, true) };
    });
    st.motes = Array.from({ length: HOOP.motes }, () => ({ a: rand(0, TAU), r: rand(0.88, 1.12), w: rand(0.8, 1.2), s: rand(0.1, 0.2) }));
  },
  clear(e, st) { st.rim.begin(); st.rim.end(); for (const g of st.po) { g.o.visible = false; g.glow.visible = false; g.flash = -9; } },
  arrive(e, st) { for (const g of st.po) e.pop(g.c.clone().setY(GATE_R + HOOP.lift), 1.4, 0.24, { hot: 1, a: 0.8 }); },
  pass(e, st, t) { for (const g of st.po) g.flash = t; },
  gates(e, st, o, u, gone, t) {
    st.rim.begin();
    for (const g of st.po) {
      const show = u >= 0 && gone < 1; g.o.visible = show; showDisc(g.glow, g.c, show ? 0.3 * o * (1 - gone) : 0); if (!show) continue;
      const R = GATE_R * (0.15 + 0.85 * o) * (1 + 0.35 * easeOut(gone)), al = 1 - gone, cen = g.c.clone().setY(GATE_R + HOOP.lift);
      const fl = Math.max(0, 1 - (t - g.flash) / 0.35);
      g.o.position.copy(cen); g.o.lookAt(cen.clone().add(g.n)); g.o.scale.setScalar(R * 0.94);
      g.o.material.uniforms.uA.value = 0.9 * Math.min(1, o * 1.3) * al; g.o.material.uniforms.uFlash.value = fl;
      // The darts, nose to tail round the hoop, their wings in its plane.
      for (let i = 0; i < HOOP.n; i++) {
        const a = i / HOOP.n * TAU + HOOP.spin * t, ca = Math.cos(a), sa = Math.sin(a);
        const p = cen.clone().addScaledVector(g.u, ca * R).addScaledVector(UP, sa * R), tan = g.u.clone().multiplyScalar(-sa).addScaledVector(UP, ca);
        st.rim.put(p, tan, { up: g.n, s: 0.62 * DART_SCALE * Math.min(1, o * 1.2) * al });
      }
      // Motes of light run round the other way, faster.
      for (const m of st.motes) { const a = m.a + HOOP.moteSpin * m.w * t, rr = R * m.r;
        e.G.bb(cen.clone().addScaledVector(g.u, Math.cos(a) * rr).addScaledVector(UP, Math.sin(a) * rr), m.s, m.s, 0.75 * o * al, 0.5 + 0.6 * fl); }
    }
    st.rim.end();
  },
});
const CN_NOW = "Сейчас в игре: журавль-заглушка из кода (Units.ts); врата — плоское кольцо цвета команды, бледная заливка её цвета, вращающееся светлое кольцо и тонкая нить между вратами; проход сквозь врата ничем не отмечен.";
const CN_TIME = "25 энергии · кд 13 с · летит до 11 м со скоростью 14 м/с и висит 5 с (здесь 3 с, чтобы петля была короче) · врата r 1,1 м: под ним и там, где она стояла · журавль 30 здоровья, атаки нет; убит или улетел — закрываются обе.";
const craneTake = (style, o) => mk({
  slot: "R", loop: 4.75, cam: DART_CAM, now: CN_NOW, time: CN_TIME, stageOpts: { gates: false, walls: false },
  make: craneMake(style), clear: (e, st) => { st.thread.visible = false; }, home: craneHome, play: cranePlay(style), ...o,
});

// ======================================================================================================
// X · Fold Over: a crease 14 m long up to 6 m away; after 0.8 s, enemies up to 6 m beyond it land mirrored.
// ======================================================================================================
const FO = { t0: 0.15, cast: 0.4, delay: 0.8, half: 7, depth: 6, flip: 0.22 };
const FO_LINE = FO.t0 + FO.cast, FO_FOLD = FO_LINE + FO.delay, FO_LAND = FO_FOLD + FO.flip;
const FO_C = V(0, 0, -1), FO_FAR = V(0, 0, -1), FO_F = V(1.6, 0, -4.2), FO_D = FO_C.z - FO_F.z, FO_M = V(FO_F.x, 0, FO_C.z + FO_D);
const foHome = () => { K.hero.position.set(0, 0, 4); K.face(K.hero, FO_C); K.foe.position.copy(FO_F); K.face(K.foe, K.hero.position); K.foe.visible = true; K.foe.scale.setScalar(1); };
// The crease: drawn out from the point both ways during the wind-up, then lit, hotter as the fold comes.
function foCrease(e, t) {
  if (t < FO.t0) return;
  const k = seg(t, FO.t0, FO_LINE), w = FO.half * easeOut(k), heat = t < FO_LINE ? 0.8 : 0.4 + 0.6 * seg(t, FO_LINE, FO_FOLD);
  const fade = t > FO_LAND ? tail(seg(t, FO_LAND, FO_LAND + 0.7), 0) : 1;
  floorLine(e, FO_C.clone().addScaledVector(X, -w), FO_C.clone().addScaledVector(X, w), 0.22, 0.95 * fade, heat * fade);
  if (t < FO_LINE) e.G.bb(K.hand(K.hero, 1.9), 0.6, 0.6, 0.4 + 0.5 * k, 0.4 * k);
}
// The slam on landing: a flash along the whole crease, the enemy struck, paper torn up along the line.
function foSlam(e) {
  e.live(0.34, (k) => floorLine(e, FO_C.clone().addScaledVector(X, -FO.half), FO_C.clone().addScaledVector(X, FO.half), 0.4 * (1 + k), tail(k, 0.2), 1.4 * (1 - k)));
  const c = FO_M.clone().setY(1.0); e.pop(c, 1.8, 0.26, { hot: 1.6, a: 1 }); e.pop(c, 2.8, 0.32, { hot: 0.4, a: 0.5 });
  for (let i = 0; i < 16; i++) e.scrap(FO_C.clone().addScaledVector(X, rand(-FO.half, FO.half)).setY(0.1), V(rand(-1, 1), rand(1.5, 3.5), rand(-0.5, 2)), { size: rand(0.18, 0.3) });
  dartLife.tear(e, c, Z, 10, 4); K.hop(0.15);
}
// The page: the far side, d metres out from the crease, turned θ about it (0 lying on the far side, π on the near);
// amp: how high its pleats stand (take C), parallel to the crease, a metre apart.
const tri1 = (d) => 1 - Math.abs((d % 2) - 1);
function putPage(pg, th, ds, amp = 0) {
  const al = V(0, Math.sin(th), -Math.cos(th)), nm = V(0, Math.cos(th), Math.sin(th));
  pg.o.visible = ds > 0.002;
  pg.set((u, v, p) => { const d = v * FO.depth * ds; p.copy(FO_C).addScaledVector(X, (u - 0.5) * FO.half * 2).addScaledVector(al, d).addScaledVector(nm, 0.035 + amp * tri1(d)); if (p.y < 0.02) p.y = 0.02; });
}
// Where the enemy rides on the page as it turns.
const rideAt = (th, amp = 0) => FO_F.clone().setZ(FO_C.z - FO_D * Math.cos(th)).setY(Math.max(0, FO_D * Math.sin(th) + amp * tri1(FO_D) * Math.cos(th)));
const pageTake = (pleats) => ({
  make(e, st) { st.page = sheet(14, pleats ? 12 : 6, e.pm); },
  clear(e, st) { st.page.o.visible = false; },
  play(e, st, t, dt, ev) {
    foCrease(e, t);
    const amp = pleats ? (t < FO_LAND ? 0.32 * easeOut(seg(t, FO_LINE + 0.05, FO_FOLD)) : 0.32 * (1 - Math.min(1, (t - FO_LAND) / 0.08))) : 0;
    if (t < FO_LINE) st.page.o.visible = false;
    else if (t < FO_FOLD) { putPage(st.page, 0, easeOut(seg(t, FO_LINE, FO_LINE + 0.25)), amp); if (pleats) K.foe.position.copy(rideAt(0, amp)); }
    else if (t < FO_LAND) { const th = Math.PI * easeIn(seg(t, FO_FOLD, FO_LAND)); putPage(st.page, th, 1, amp); K.foe.position.copy(rideAt(th, amp)); }
    else { const back = seg(t, FO_LAND + 0.15, FO_LAND + 0.5); putPage(st.page, Math.PI, 1 - easeIn(back), amp); K.foe.position.copy(FO_M); }
    if (ev(FO_LAND)) foSlam(e);
  },
});
// Take B «Оттиск»: the far side shaded; on the near side, where he will land, a paper cut-out of him rises like a
// pop-up card over the 0.8 s; then he is folded flat where he stands and unfolds out of the cut-out.
const imprint = {
  make(e, st) { st.card = sheet(1, 1, e.pm); },
  clear(e, st) { st.card.o.visible = false; },
  play(e, st, t, dt, ev) {
    foCrease(e, t);
    if (t >= FO_LINE && t < FO_LAND + 0.25) e.REG.ax(FO_C.clone().addScaledVector(FO_FAR, FO.depth / 2).setY(0.04), FO_FAR, FO.depth, FO.half * 2, seg(t, FO_LINE, FO_LINE + 0.2) * (t > FO_LAND ? 1 - (t - FO_LAND) / 0.25 : 1));
    // The cut-out: hinged on the floor, lying away from the crease, standing up as the fold comes.
    if (t >= FO_LINE && t < FO_FOLD + 0.08) {
      const psi = Math.PI / 2 * easeOut(seg(t, FO_LINE + 0.05, FO_FOLD));
      st.card.o.visible = true; st.card.set((u, v, p) => p.copy(FO_M).addScaledVector(X, (u - 0.5) * 0.9).addScaledVector(UP, v * 1.75 * Math.sin(psi) + 0.04).addScaledVector(Z, v * 1.75 * Math.cos(psi)));
      // A thread of dashes across the crease, from him to it.
      const n = 8, a = FO_F.clone(), b = FO_M.clone(); for (let i = 0; i < n; i++) floorLine(e, a.clone().lerp(b, (i + 0.15) / n), a.clone().lerp(b, (i + 0.6) / n), 0.09, 0.5 * seg(t, FO_LINE, FO_LINE + 0.2), 0.2);
    } else st.card.o.visible = false;
    // At the fold he is folded flat, a seam where he stood; he unfolds out of the cut-out on the near side.
    if (t >= FO_FOLD && t < FO_FOLD + 0.08) { K.foe.position.copy(FO_F); K.foe.scale.set(lerp(1, 0.06, easeIn((t - FO_FOLD) / 0.08)), 1, 1); }
    else if (t >= FO_FOLD + 0.08) { K.foe.position.copy(FO_M); K.foe.scale.set(lerp(0.06, 1, easeOut(Math.min(1, (t - FO_FOLD - 0.08) / FO.flip))), 1, 1); }
    if (ev(FO_FOLD)) { e.seam(FO_F, { life: 0.3, w: 0.7 }); }
    if (ev(FO_FOLD + 0.08)) { e.seam(FO_M, { life: 0.3, w: 0.7 }); dartLife.tear(e, FO_M.clone().setY(1.0), Z, 9, 3); }
    if (ev(FO_LAND)) foSlam(e);
  },
};
// Take C, lit as an ultimate: the accordion of C with light all through it. The wind-up: a column of light on her, eight
// darts circling up round her; two darts ride out along the crease as it is drawn. The 0.8 s: the ridges of the pleats
// lit, hotter as they rise, sparks going up off the crease. The turn: a blade of light along the page's free edge, a
// band of light standing on the crease. Landing: a big flash on him, a wave of light rolling over the near side, a burst
// of darts and a storm of scraps.
const UB = { orbit: 8, burst: 14, spark: 0.022 };
const brightPage = () => {
  const base = pageTake(true);
  return {
    make(e, st) { base.make(e, st); st.fd = flockMesh(smallDartGeo(), e.mats, UB.orbit + 2 + UB.burst); st.acc = 0;
      st.bd = Array.from({ length: UB.burst }, (_, i) => { const a = i / UB.burst * Math.PI + rand(-0.1, 0.1); return { v: V(Math.cos(a) * rand(5, 8), rand(3, 6), Math.sin(a) * rand(4, 7)), r: rand(-2, 2) }; }); },
    clear(e, st) { base.clear(e, st); st.fd.begin(); st.fd.end(); st.acc = 0; },
    play(e, st, t, dt, ev) {
      base.play(e, st, t, dt, ev);
      const hero = K.hero.position, fd = st.fd; fd.begin();
      // The wind-up: the column and the darts circling up round her.
      if (t >= FO.t0 && t < FO_LINE + 0.15) {
        const k = seg(t, FO.t0, FO_LINE), out = t > FO_LINE ? 1 - (t - FO_LINE) / 0.15 : 1;
        e.AXC.ax(hero.clone().setY(2.2), UP, 4.6 * (0.4 + 0.6 * easeOut(k)), 1.5, out, 0.5 + 0.7 * k);
        e.G.bb(hero.clone().setY(1.0), 2.6, 2.6, 0.55 * out, 0.4 * k);
        for (let i = 0; i < UB.orbit; i++) { const a = i / UB.orbit * TAU + 7 * (t - FO.t0), r = 1.25 - 0.3 * k, y = 0.4 + 2.0 * ((i / UB.orbit + k) % 1);
          const p = hero.clone().add(V(Math.cos(a) * r, y, Math.sin(a) * r)), tan = V(-Math.sin(a), 0.25, Math.cos(a));
          fd.put(p, tan, { up: UP, s: 0.85 * DART_SCALE * out }); }
        e.G.bb(K.hand(K.hero, 1.9), 1.6, 1.6, 0.7 + 0.3 * k, 0.8 * k);
      }
      // Two darts ride the ends of the crease out as it is drawn.
      if (t >= FO.t0 && t < FO_LINE + 0.12) {
        const k = seg(t, FO.t0, FO_LINE), w = FO.half * easeOut(k), out = t > FO_LINE ? 1 - (t - FO_LINE) / 0.12 : 1;
        for (const sg of [-1, 1]) { const d = X.clone().multiplyScalar(sg), p = FO_C.clone().addScaledVector(X, sg * w).setY(0.35);
          fd.put(p, d, { roll: sg * 0.4, s: 0.8 * DART_SCALE * out }); e.AXC.ax(p.clone().addScaledVector(d, -0.9), d, 1.8, 0.16, 0.9 * out, 0.7); e.G.bb(p, 0.7, 0.7, 0.5 * out, 0.6); }
      }
      // The 0.8 s: ridges lit (at 1, 3, 5 m out, as high as the pleats stand), sparks rising off the crease.
      if (t >= FO_LINE && t < FO_FOLD) {
        const k = seg(t, FO_LINE + 0.05, FO_FOLD), amp = 0.32 * easeOut(k);
        for (const d of [1, 3, 5]) e.AXC.ax(FO_C.clone().addScaledVector(FO_FAR, d).setY(0.06 + amp), X, FO.half * 2 + 0.6, 0.3 + 0.3 * k, 0.5 + 0.5 * k, 0.3 + 0.9 * k);
        // The page's rim lit: the reach of the fold, plain to see while it counts down.
        const rim = 0.35 + 0.5 * k, far = FO_C.clone().addScaledVector(FO_FAR, FO.depth);
        floorLine(e, far.clone().addScaledVector(X, -FO.half), far.clone().addScaledVector(X, FO.half), 0.22, rim, 0.3 + 0.6 * k);
        for (const sg of [-1, 1]) floorLine(e, FO_C.clone().addScaledVector(X, sg * FO.half), far.clone().addScaledVector(X, sg * FO.half), 0.22, rim, 0.3 + 0.6 * k);
        st.acc += dt;
        while (st.acc > UB.spark) { st.acc -= UB.spark; const p = FO_C.clone().addScaledVector(X, rand(-FO.half, FO.half)).setY(0.1), v = rand(1.6, 2.8), sz = rand(0.12, 0.22);
          e.live(rand(0.4, 0.6), (q) => e.G.bb(p.clone().setY(0.1 + v * q * 0.5), sz, sz, 0.9 * tail(q, 0.4), 0.6 * (1 - q))); }
      }
      // The turn: the blade of light on the free edge, the band standing on the crease.
      if (t >= FO_FOLD && t < FO_LAND + 0.05) {
        const k = seg(t, FO_FOLD, FO_LAND), th = Math.PI * easeIn(k), al = V(0, Math.sin(th), -Math.cos(th));
        e.AXC.ax(FO_C.clone().addScaledVector(al, FO.depth).setY(Math.max(0.1, FO.depth * Math.sin(th))), X, FO.half * 2 + 1, 1.0, 1, 1.4);
        e.AXC.ax(FO_C.clone().setY(0.7), X, FO.half * 2, 2.6, 0.8, 0.8);
      }
      // Landing: the burst of darts from where he lands.
      if (t >= FO_LAND && t < FO_LAND + 0.6) {
        const q = (t - FO_LAND) / 0.6, tt = t - FO_LAND;
        for (const b of st.bd) { const p = FO_M.clone().setY(1.0).addScaledVector(b.v, tt).add(V(0, -2.2 * tt * tt, 0)), d = b.v.clone().add(V(0, -4.4 * tt, 0));
          fd.put(p, d, { roll: b.r * tt * 4, s: 0.7 * DART_SCALE * tail(q, 0.5) }); }
      }
      fd.end();
      if (ev(FO_LAND)) {
        e.pop(FO_M.clone().setY(1.0), 3.8, 0.34, { hot: 1.8, a: 1 }); e.pop(FO_M.clone().setY(1.0), 6, 0.45, { hot: 0.5, a: 0.5 });
        for (const sg of [-1, 1]) e.pop(FO_C.clone().addScaledVector(X, sg * FO.half).setY(0.5), 1.8, 0.3, { hot: 1.2, a: 0.8 });
        // The wave: a crease of light rolling from the crease over the near side.
        e.live(0.4, (k) => floorLine(e, FO_C.clone().addScaledVector(X, -FO.half).setZ(FO_C.z + FO.depth * easeOut(k)), FO_C.clone().addScaledVector(X, FO.half).setZ(FO_C.z + FO.depth * easeOut(k)), 0.5, tail(k, 0.3), 1.2 * (1 - k)));
        for (let i = 0; i < 30; i++) e.scrap(FO_C.clone().addScaledVector(X, rand(-FO.half, FO.half)).setZ(FO_C.z + rand(0, FO.depth)).setY(0.1), V(rand(-1.5, 1.5), rand(2.5, 5.5), rand(-1, 1.5)), { size: rand(0.2, 0.34), life: rand(1.0, 1.5) });
        K.hop(0.28);
      }
    },
  };
};
const FO_NOW = "Сейчас в игре: простой рисунок (makeFold): линия сгиба поперёк прицела и затенённая дальняя сторона, заполняется за 0,8 с; перенос врага ничем не отмечен.";
const FO_TIME = "100 энергии · замах 0,4 с (движение ×0) · сгиб через точку до 6 м, длина 14 м · через 0,8 с враги до 6 м за линией — зеркально на её ближнюю сторону: 30 урона, [stun] 1 с; в стену — удар о стену.";
const ultTake = (style, o) => mk({
  slot: "X", loop: 3.2, now: FO_NOW, time: FO_TIME, stageOpts: { gates: false, walls: false },
  cam: { pos: [0, 13.5, 12.5], look: [0, 0, -1] },
  make: style.make, clear: (e, st) => { style.clear(e, st); K.foe.scale.setScalar(1); }, home: foHome, play: style.play, ...o,
});

// ---------- the takes ----------
const PARTS_PAPER = "Бумага — стандартные материалы двух сторон (персик снаружи, крем изнутри), меши в пулах, вершины пересчитываются в кадре; свет — инстанс-квады (по одному вызову на вид); клочки — один инстанс-набор.";
const creaseA = creaseTake(SHEET, {
  name: "Crease · A «Лист» — утверждён", short: "Crease A", key: "ПКМ · Crease · вариант A",
  neu: "Замах 0,55 с: ладони расходятся — между ними из сложенной полоски раскрывается лист бумаги (1,6 × 1 м), его средний сгиб загорается. Полёт: лист стоит поперёк полёта, согнутый по середине неглубоким углом, сгиб светится; по полу за ним остаётся светлая линия сгиба, остывающая на 3 м. Через врата лист захлопывается по сгибу у кольца и раскрывается из второго, шов света у обоих. Попадание: лист обхватывает тело, тот отлетает на 3,5 м, и лист рвётся с него вспышкой и клочками. Удар о стену: вспышка и вертикальный сгиб света на камне, клочки назад. Промах: лист теряет ход, падает плашмя, проезжает и исчезает.",
  parts: "Лист: 8×4 граней на выстрел (пул 3). " + PARTS_PAPER, cost: "Лёгкий: ни одного нового меша или материала на выстрел.",
  summary: "Лист бумаги поперёк полёта, сгиб светится; обхватывает и рвётся о цель",
});
const creaseB = creaseTake(RIDGE, {
  name: "Crease · B «Складка пола»", short: "Crease B", key: "ПКМ · Crease · вариант B",
  neu: "Замах 0,55 с: у её ног поперёк прицела проводится линия сгиба, и пол по ней поднимается складкой. Полёт: складка-гребень (1,6 м шириной, 0,6 м высотой) бежит по полу, гребень — линия света; каждые 0,6 м за ней остаётся прижатый сгиб поперёк пути, гаснет за 0,4 с. В кольцо врат гребень ныряет, как в воду, и поднимается из второго. Попадание: складка подбрасывает и отшвыривает тело, хлопает плашмя вспышкой вдоль гребня, бумага рвётся вверх. Удар о стену — как в A. Промах: складка ложится обратно, её сгиб тает на полу.",
  parts: "Складка: 10×2 граней на выстрел (пул 3). " + PARTS_PAPER, cost: "Лёгкий, как A.",
  summary: "Пол складывается гребнем и бежит; подбрасывает цель и хлопает плашмя",
});
const slipA = slipTake(packet, {
  name: "Slip · A «Пакет»", short: "Slip A", key: "Пробел · Slip · вариант A",
  neu: "Замах 0,3 с: вокруг неё с пола поднимаются четыре клапана и смыкаются над ней пирамидкой («водяная бомбочка»), она оседает внутрь. Прыжок: пакетик за 0,1 с перелетает дугой в точку, за ним нить сгиба. Прибытие: клапаны раскрываются наружу за 0,3 с (это её неуязвимые 0,3 с после), она поднимается из них, рёбра квадрата горят; потом раскрытый квадрат складывается в пол. Второй прыжок — к вратам Журавля: кольцо вспыхивает сгибом.",
  parts: "Клапаны: 4 треугольника; нить — полоса-шейдер. " + PARTS_PAPER, cost: "Самый лёгкий.",
  summary: "Складывается в бумажный пакетик, перелетает и раскрывается",
});
const slipB = slipTake(seamSlip, {
  name: "Slip · B «Шов»", short: "Slip B", key: "Пробел · Slip · вариант B",
  neu: "Замах 0,3 с: на ней раскрывается вертикальный шов света, и она складывается в него — сплющивается в лист. Прыжок: бумажная карточка в её рост скользит по полу к точке за 0,1 с, оставляя на полу линию сгиба. Прибытие: в точке шов, она разворачивается из него обратно за 0,3 с (неуязвимые кадры), шов закрывается; линия на полу гаснет. Второй прыжок — к вратам Журавля: кольцо вспыхивает сгибом.",
  parts: "Карточка: 1 лист; шов — квад света. " + PARTS_PAPER, cost: "Самый лёгкий.",
  summary: "Складывается в шов, скользит карточкой по полу и разворачивается",
});
const pleatA = pleatTake(screen, {
  name: "Pleat / Return to Sender · A «Ширма»", short: "Pleat A", key: "Q · Pleat, Shift+Q · Return to Sender · вариант A",
  neu: "Нажатие: из её руки за 0,18 с раскрывается ширма из шести бумажных створок (1,5 м высотой) дугой по передней кромке складки; линии сгибов створок светятся. Вражеский снаряд, долетев до ширмы, складывается в неё: короткий сгиб света на створке, вспышка. Через 2 с ширма захлопывается. EX: сгибы горят ярче всё время (видно, что вернётся), ширма захлопывается рывком — и каждый проглоченный снаряд вылетает обратно из своей точки её бумажным дротиком с линией сгиба, в того, кто стрелял (как попадание дротика).",
  parts: "Ширма: 12 треугольников. Дротики возврата — пул дротиков ЛКМ. " + PARTS_PAPER, cost: "Лёгкий.",
  summary: "Ширма из створок ловит снаряды; EX — возвращает их дротиками",
});
const pleatB = pleatTake(fan, {
  name: "Pleat / Return to Sender · B «Веер» — утверждён", short: "Pleat B", key: "Q · Pleat, Shift+Q · Return to Sender · вариант B",
  neu: "Нажатие: перед ней раскрывается полукругом бумажный веер в 14 складок (радиус 2 м), наклонённый к врагу; рёбра светятся. Снаряд, долетев до веера, складывается в него: свет бежит по складке к оси веера. Через 2 с веер захлопывается в планку. EX: рёбра ярче, веер захлопывается рывком — и проглоченное вылетает обратно её дротиками, каждый из своей точки.",
  parts: "Веер: 14 треугольников. Дротики возврата — пул дротиков ЛКМ. " + PARTS_PAPER, cost: "Лёгкий.",
  summary: "Веер ловит снаряды, свет бежит к оси; EX — возвращает их дротиками",
});
const frogA = frogTake(hopper, {
  name: "Paper Frog · A «Лягушка»", short: "Frog A", key: "E · Paper Frog · вариант A",
  neu: "Замах 0,3 с: в руке зелёный квадрат складывается в лягушку. Бросок: лягушка тремя прыжками скачет в середину круга (0,45 с), круг мягко светится зелёным, ровно разгораясь к сроку. Лягушка сидит и перед самым сроком подбирается. В 0,9 с она прыгает на врага и складывается в него: зелёная вспышка, зелёные клочки. Сам [frog] — только тег над полосой здоровья. Сломан (20 урона — два её дротика): лягушка выпрыгивает из него и рассыпается в воздухе.",
  parts: "Лягушка: 1 модель (зелёная бумага), круг — один диск пола, зелёные клочки — свой инстанс-набор. " + PARTS_PAPER, cost: "Лёгкий.",
  summary: "Бумажная лягушка скачет в круг и прыгает на врага; сломана — выпрыгивает",
});
const frogB = frogTake(pattern, {
  name: "Paper Frog · B «Узор сгибов»", short: "Frog B", key: "E · Paper Frog · вариант B",
  neu: "Замах 0,3 с: в руке зелёный огонёк. Бросок: огонёк дугой в точку, и на полу зелёным светом чертится узор сгибов лягушки — тремя шагами, отсчитывающими 0,9 с: квадрат, через 0,3 с его диагонали, через 0,6 с внутренний ромб. В 0,9 с узор вспыхивает, четыре угла квадрата за 0,12 с складываются вверх над врагом и хлопают: зелёная вспышка, клочки. Сломан: зелёная вспышка и клочки рвутся с него.",
  parts: "Узор — инстанс-линии пола (зелёные), углы — 4 треугольника зелёной бумаги, клочки — свой набор. " + PARTS_PAPER, cost: "Лёгкий.",
  summary: "Узор сгибов чертится в три шага-отсчёта; углы складываются над врагом",
});
const craneA = craneTake(envelope, {
  name: "Crane · A «Конверт»", short: "Crane A", key: "R · Crane · вариант A",
  neu: "Журавль раскладывается у неё в руках и улетает в точку, взмахи частые, за ним нить сгиба. Долетел: под ним и там, где она стояла, на полу ложится квадрат бумаги, сложенный, как обратная сторона конверта; четыре клапана откидываются наружу за 0,3 с, и под ними — провал в полу (тёмное дно, терракотовые стенки, персиковый край). Рёбра квадрата горят ровно. Враг входит в кольцо журавля и выходит из её кольца: шов света у обоих и вспышка сгиба на полу. Время вышло: журавль рвётся в клочки, клапаны складываются обратно, квадрат уходит в пол.",
  parts: "Журавль: 1 модель; врата: 4 треугольника и диск-провал на каждые; кольцо цвета команды — как сейчас. " + PARTS_PAPER, cost: "Лёгкий.",
  summary: "Врата — конверты, клапаны откидываются над провалом",
});
const craneB = craneTake(crown, {
  name: "Crane · B «Корона»", short: "Crane B", key: "R · Crane · вариант B",
  neu: "Журавль — как в A. Долетел: от него вниз к его вратам — сгиб света; пол в каждом кольце разрезан на восемь лепестков, они поднимаются вверх и наружу короной вокруг провала. Между вратами по полу — тонкая пунктирная линия сгиба, ровная, пока врата открыты («кратчайший путь — тот, что она сложила»). Проход — шов света у обоих колец. Время вышло: журавль рвётся, лепестки ложатся обратно плашмя, кольцо сжимается.",
  parts: "Журавль: 1 модель; врата: 8 треугольников и диск-провал на каждые; линия — инстанс-квады. " + PARTS_PAPER, cost: "Лёгкий.",
  summary: "Врата — бумажные короны над провалом, пунктир сгиба между ними",
});
const ultA = ultTake(pageTake(false), {
  name: "Fold Over · A «Страница»", short: "X · A", key: "X · Fold Over · вариант A",
  neu: "Замах 0,4 с: она поднимает руки, от точки в обе стороны по полу проводится линия сгиба, 14 м. 0,8 с: на дальней стороне за 0,25 с от линии разворачивается огромный лист (14 × 6 м) — враг стоит на нём, линия разгорается к сроку. Сгиб: лист за 0,22 с переворачивается через линию, как страница, ускоряясь, и несёт врага по дуге на зеркальное место; хлопок: вспышка по всей линии, удар в цель, клочки по всей длине сгиба. Лист втягивается обратно в линию.",
  parts: "Страница: 14×6 граней, один лист. " + PARTS_PAPER, cost: "Лёгкий: 1 лист.",
  summary: "Дальняя сторона — страница, переворачивается через сгиб вместе с врагом",
});
const ultB = ultTake(imprint, {
  name: "Fold Over · B «Оттиск»", short: "X · B", key: "X · Fold Over · вариант B",
  neu: "Замах — линия сгиба, как в A. 0,8 с: дальняя сторона затенена её персиковым с линиями складок через метр; на ближней стороне, там, где враг окажется, из пола, как в открытке-раскладушке, поднимается бумажный силуэт его роста — встаёт ровно к сроку; от врага к силуэту через линию — пунктир. Сгиб: враг складывается в плоскость, шов на месте, и разворачивается из силуэта на той стороне; силуэт рвётся в клочки, хлопок по линии.",
  parts: "Силуэт: 1 лист; затенение — один квад пола. " + PARTS_PAPER, cost: "Самый лёгкий.",
  summary: "Силуэт-раскладушка встаёт на месте приземления; враг перескладывается в него",
});
const ultC = ultTake(pageTake(true), {
  name: "Fold Over · C «Гармошка»", short: "X · C", key: "X · Fold Over · вариант C",
  neu: "Как A, но лист на дальней стороне за 0,8 с собирается гармошкой: складки через метр параллельно линии поднимаются всё выше (отсчёт срока видно по высоте) и приподнимают врага. Сгиб: гармошка переворачивается через линию вместе с ним, и на ближней стороне складки с хлопком распрямляются плашмя — это и есть удар. Затем лист втягивается в линию.",
  parts: "Страница: 14×12 граней, один лист. " + PARTS_PAPER, cost: "Лёгкий: 1 лист.",
  summary: "Дальняя сторона собирается гармошкой; переворачивается и хлопает плашмя",
});

// ---------- the reworked takes (the owner's picks: Crease A and Pleat B approved; Slip, Frog, Crane, X redone) ----------
const flockDarts = slipTake(flockSlip("dart"), {
  name: "Slip · «Стая дротиков»", short: "Slip · дротики", key: "Пробел · Slip · стая дротиков",
  neu: "Замах 0,3 с: она рассыпается сверху вниз — из головы, плеч, рук вылетают маленькие бумажные дротики (16) и кружат вокруг неё; к концу замаха её нет, есть вихрь. Прыжок: стая потоком, дугами в обе стороны, за 0,14 с перелетает в точку, у каждого дротика короткая линия сгиба за хвостом. Прибытие: стая кружит над точкой и ныряет в неё, она собирается снизу вверх — это и есть её 0,3 с неуязвимости после; последний дротик — мягкая вспышка. Второй прыжок — к вратам Журавля, кольцо вспыхивает сгибом.",
  parts: "Стая: один инстанс-набор дротиков (16) из геометрии дротика ЛКМ; следы — квады света. " + PARTS_PAPER, cost: "Лёгкий: один вызов на стаю.",
  summary: "Рассыпается стаей дротиков, стая перелетает и собирает её снизу вверх",
});
const flockCranes = slipTake(flockSlip("crane"), {
  name: "Slip · «Стая журавликов»", short: "Slip · журавлики", key: "Пробел · Slip · стая журавликов",
  neu: "То же, что «Стая дротиков», но стая — маленькие журавлики (16), машут крыльями; рифмуется с её R (Журавль). Дротик острее и быстрее читается в бою; журавлики мягче и узнаваемее как оригами, но на мелком масштабе камеры их взмахи видны хуже.",
  parts: "Стая: два инстанс-набора журавликов (крылья вверх и вниз — взмах), 16 штук. " + PARTS_PAPER, cost: "Лёгкий: два вызова на стаю.",
  summary: "Рассыпается стаей журавликов, стая перелетает и собирает её",
});
const FROG_TURN = " В 0,9 с враг сам становится бумажной лягушкой (зелёная, его роста в длину): его сминает вниз, из него раскрывается лягушка, и она не ходит, а прыгает — короткими прыжками, медленно (здесь 0,9 м/с против его 2,4: в игре у [frog] сейчас замедления нет, число нужно утвердить). Сломан (20 урона — два её дротика): лягушка разворачивается плашмя, он встаёт из неё, зелёные клочки — и идёт дальше обычным шагом.";
const frogHop = frogTake(hopper, {
  name: "Paper Frog · A «Лягушка» (превращение)", short: "Frog A", key: "E · Paper Frog · вариант A",
  neu: "Замах 0,3 с: в руке зелёный квадрат складывается в маленькую лягушку. Бросок: она тремя прыжками скачет в середину круга, круг мягко светится зелёным, разгораясь к сроку; перед сроком лягушка подбирается и прыгает на врага." + FROG_TURN,
  parts: "Лягушка-метка и лягушка-враг — две модели зелёной бумаги; круг — диск пола; клочки — свой набор. В игре враг-лягушка — это вид статуса (как метки статусов, statusLooks), не новый юнит. " + PARTS_PAPER, cost: "Лёгкий.",
  summary: "Враг сам становится бумажной лягушкой и медленно скачет",
});
const frogPat = frogTake(pattern, {
  name: "Paper Frog · B «Узор сгибов» (превращение)", short: "Frog B", key: "E · Paper Frog · вариант B",
  neu: "Замах 0,3 с: в руке зелёный огонёк. Бросок: на полу зелёным светом чертится узор сгибов лягушки в три шага-отсчёта (квадрат, диагонали, ромб); в 0,9 с четыре угла складываются над врагом и хлопают." + FROG_TURN,
  parts: "Узор — линии пола, углы — 4 треугольника, враг-лягушка — модель зелёной бумаги. " + PARTS_PAPER, cost: "Лёгкий.",
  summary: "Узор сгибов складывается над врагом — и он скачет лягушкой",
});
const HOOP_NOTE = " Врата в игре — круг на полу, входят в них с любой стороны; обруч — только картинка над кругом, поэтому кольцо на полу остаётся (оно и есть граница входа).";
const hoopCam = craneTake(portal("cam"), {
  name: "Crane · A «Обруч» (к камере)", short: "Crane A", key: "R · Crane · вариант A",
  neu: "Журавль улетает в точку, как раньше. Долетел: над каждым кольцом раскрывается вертикальный обруч в рост (Ø 2,2 м) — от точки в воздухе до полного за 0,3 с. Обод — 12 её дротиков нос к хвосту, бегут по кругу; навстречу им быстрее бегут искры; внутри медленно вращается спираль её цветов (тёмная середина, терракота, персиковый край). Оба обруча повёрнуты к камере — читаются всегда. Проход врага: вспышка в обоих обручах и шов. Время вышло: обручи расширяются и гаснут, журавль рвётся." + HOOP_NOTE,
  parts: "Обручи: инстанс-набор дротиков (24 на двоих), искры — квады света, спираль — один диск-шейдер на обруч. " + PARTS_PAPER, cost: "Лёгкий; шейдер спирали — один, прогрев в warm.ts.",
  summary: "Вертикальные обручи из бегущих дротиков и искр, повёрнуты к камере",
});
const hoopFace = craneTake(portal("pair"), {
  name: "Crane · B «Обруч» (друг к другу)", short: "Crane B", key: "R · Crane · вариант B",
  neu: "То же, но два обруча смотрят друг на друга, как две двери одного прохода: видно, что они связаны. Цена — с камеры обруч часто виден под углом, тоньше." + HOOP_NOTE,
  parts: "Как A.", cost: "Как A.",
  summary: "Обручи смотрят друг на друга — две двери одного прохода",
});
const ultLit = ultTake(brightPage(), {
  name: "Fold Over · C «Гармошка» (яркая)", short: "X · C", key: "X · Fold Over · вариант C",
  neu: "Гармошка C, вся в свете. Замах 0,4 с: столб света на ней, восемь дротиков спиралью поднимаются вокруг; линия сгиба проводится двумя дротиками, летящими по её концам в обе стороны. 0,8 с: складки гармошки поднимаются, их гребни горят всё ярче (отсчёт), с линии сгиба вверх летят искры. Сгиб: по свободному краю переворачивающегося листа — лезвие света, на линии стоит полоса света. Удар: большая вспышка на враге, вспышки на концах линии, волна света катится по ближней стороне, из точки удара веером вылетают 14 дротиков, буря клочков по всей стороне, тряска сильнее обычной.",
  parts: "Страница: 14×12 граней; дротики — один инстанс-набор (24); свет — квады. " + PARTS_PAPER, cost: "Средний для ульты: один лист, один набор дротиков, до ~60 квадов света в пике.",
  summary: "Гармошка со столбом света, горящими гребнями и взрывом дротиков",
});

// ---------- the order on the page: the approved dart first, then the rest of the kit, the dart's B and C last ----------
const T = K.kits.fold.takes;
const { dart, fold: dartB, pleat: dartC } = T;
for (const k of Object.keys(T)) delete T[k];
void [creaseB, slipA, slipB, pleatA, frogA, frogB, craneA, craneB, ultA, ultB, ultC, dartB, dartC];
Object.assign(T, { dart, creaseA, flockDarts, flockCranes, pleatB, frogHop, frogPat, hoopCam, hoopFace, ultLit });
K.kits.fold.note = "Язык Сенбы утверждён по Paper Dart (A «Дротик», уже в игре). Утверждены Crease A «Лист» и Pleat B «Веер» — идут в игру следующими. Переделано по выбору: Slip — она рассыпается стаей (дротики или журавлики) и собирается в точке; Frog — враг сам становится бумажной лягушкой и медленно скачет (скорость не утверждена: в игре у статуса нет замедления); Crane — вертикальные обручи из бегущих дротиков и искр (кольцо на полу остаётся); X — гармошка C с ярким сопровождением. Номера и время — из данных.";
})();
