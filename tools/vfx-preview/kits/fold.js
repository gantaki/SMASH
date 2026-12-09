// Senba (fold): peach-salmon paper, cream paper, charcoal ink grey, a dark terracotta ground (ART_STYLE.md §3); her
// Paper Dart flies with a cream core in a peach glow (content: fold.ts, visual.core #fff4ec, glow #ffb6a3, a quill
// 0.7 m long). Her effects are paper and folds: flat planes with two sides (peach outside, cream inside), straight
// crease lines, triangles and squares. Never Jana's diamonds and glints, never Trill's round notes and rings.
//
// Three takes of the Paper Dart (LMB), for the owner to choose the language of the kit from. Each plays the button as
// it is used, on a loop: a dart at the enemy, a dart through her gate pair (in at the ring where she stood, out at the
// Crane's ring, on into the enemy: the shot her kit is built on), a dart at a stone wall, and a dart that runs out of
// its 11 m. Paper is an object lit by the arena (MeshStandardMaterial, no ink hull); light is only the creases, the
// flashes and the seam of a gate.
(() => {
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const ZZ = V(0, 0, 1), UP = V(0, 1, 0);
const BODY = "#e9967f";
const PAL = { hot: "#fff4ec", main: "#ffb6a3", deep: "#c9655a", dark: "#5a2a22" };
// The paper itself: its two sides, the crease of a fold, her charcoal.
const PAPER = { front: "#f7a58f", back: "#fff0e2", crease: "#c9655a", ink: "#3b3537" };
const RGB = { hot: K.rgb(PAL.hot), main: K.rgb(PAL.main), deep: K.rgb(PAL.deep), back: K.rgb(PAPER.back) };
// 1 until `from`, then easing out to 0 at 1.
const tail = (k, from = 0.5) => { const x = clamp01((k - from) / (1 - from)); return 1 - x * x * (3 - 2 * x); };
// The Paper Dart (content: fold.ts). hitR is only where the demo's figures are reached.
const DART = { cast: 0.25, spd: 30, range: 11, hitR: 0.65, len: 0.7 };
// The dart is drawn a little larger than its 0.7 m in the data, so it reads as paper from the game's camera.
const DART_SCALE = 1.3;
const HAND_Y = 1.25;
// Her gates (content: the Crane, rings r 1.1 m).
const GATE_R = 1.1;

// ---------- instanced quads (the pattern of Trill's preview: one draw a kind, nothing drawn when empty) ----------
const { PALU, NOISE, END } = K.GLSL;
const VARY = `varying vec2 vUv; varying float vA; varying float vT; varying float vS; varying float vE;`;
// A quad along its instance's z axis, turned about it to face the camera: a seam standing up, a streak.
const AX_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b; vE=1.0;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); vec3 d=ax/max(L,1e-5);
  float W=length(M[0].xyz); vec3 side=normalize(cross(d,normalize(cameraPosition-c)));
  vec3 p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
// The same quad lying in the plane of its axis and the horizontal: a crease on the floor.
const FLAT_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b; vE=1.0;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); vec3 d=ax/max(L,1e-5);
  float W=length(M[0].xyz); vec3 side=normalize(cross(vec3(0.0,1.0,0.0),d));
  vec3 p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
// A quad facing the camera, sized (x, y), turned on the screen by vS.
const BB_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec2 S=vec2(length(M[0].xyz),length(M[1].xyz)); vE=length(M[2].xyz);
  vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec2 q=(uv-0.5)*S; float cs=cos(vS), sn=sin(vS); q=vec2(cs*q.x-sn*q.y,sn*q.x+cs*q.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(c+R*q.x+U*q.y,1.0); }`;
// A soft round glow with a hot heart.
const GLOW_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float v=(exp(-r2*4.5)*0.6+exp(-r2*26.0)*(0.45+vT))*smoothstep(1.0,0.75,sqrt(r2))*vA;
  gl_FragColor=vec4(palCol(v*1.2+vT*0.35)*v*uGain,1.0);
  ${END}`;
// A crease of light along the quad's length: a hot hairline in a narrow glow, pointed at both ends (a fold, not a beam).
const CREASE_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ float x=(vUv.x-0.5)*2.0; float y=(vUv.y-0.5)*2.0;
  float ends=smoothstep(1.0,0.55,abs(y)); float w=mix(1.0,0.35,abs(y));
  float core=exp(-pow(x/(0.1*w),2.0)), halo=exp(-pow(x/(0.42*w),2.0))*0.38;
  float v=(core*(0.75+vT)+halo)*ends*vA;
  gl_FragColor=vec4(palCol(v*1.3+vT*0.4)*v*uGain,1.0);
  ${END}`;
// The dark partner of a crease on the floor (normal blend), so its light does not burn to white on the pale floor.
const CREASE_UNDER_FRAG = `${PALU} ${VARY}
void main(){ float x=(vUv.x-0.5)*2.0; float y=(vUv.y-0.5)*2.0;
  float a=exp(-x*x*3.0)*smoothstep(1.0,0.5,abs(y))*vA;
  gl_FragColor=vec4(uDark,a*0.45);
  ${END}`;
// A soft dark spot on the floor, normal blend: the shadow of a paper thing in the air, so its height reads.
const SHADOW_FRAG = `${PALU} ${VARY}
void main(){ vec2 q=(vUv-0.5)*2.0; q.y*=0.55; float a=exp(-dot(q,q)*3.2)*smoothstep(1.0,0.6,length(q))*vA;
  gl_FragColor=vec4(uDark*0.6,a*0.5);
  ${END}`;
// A square sheet of light (take B): its rim, its two diagonals and its middle fold, a faint fill. Normal blend, so the
// peach reads as peach on the pale floor. vT: how creased (the creases light up as it opens).
const SHEET_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float ax=abs(q.x), ay=abs(q.y);
  float rim=exp(-pow((max(ax,ay)-0.93)/0.05,2.0));
  float dg=min(abs(q.x-q.y),abs(q.x+q.y))*0.7071; float diag=exp(-pow(dg/0.03,2.0))*smoothstep(1.0,0.85,max(ax,ay));
  float mid=exp(-pow(q.x/0.03,2.0))*smoothstep(1.0,0.85,ay);
  float inside=step(max(ax,ay),0.97);
  float line=max(rim,max(diag,mid)*vT);
  vec3 c=mix(uMid,uCore,line*0.85);
  gl_FragColor=vec4(c,clamp((inside*0.2+line*0.95)*vA*uGain,0.0,1.0));
  ${END}`;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion(), _s = V(), _d = V();
function quads(vert, frag, max, { additive = true, gain = 1, order = 3, pal = PAL } = {}) {
  const m = K.mat(vert, frag, {}, { additive, side: THREE.DoubleSide, pal });
  m.uniforms.uGain.value = gain;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = order; K.hold(mesh);
  const s = {
    n: 0,
    begin() { s.n = 0; },
    // Along an axis: centre, direction, length, width.
    ax(c, dir, len, w, a = 1, t = 0) {
      if (s.n >= max || len < 0.005 || a < 0.004) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(c, _q, _s.set(w, 1, len));
      mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, 0); s.n++;
    },
    // Facing the camera: centre, width, height, alpha, heat, turn on the screen.
    bb(c, sx, sy, a = 1, t = 0, rot = 0) {
      if (s.n >= max || sx < 0.003 || a < 0.004) return;
      _m.compose(c, _q0, _s.set(sx, sy, 1)); mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, rot); s.n++;
    },
    end() { mesh.count = s.n; mesh.visible = s.n > 0; if (s.n) { mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; } },
  };
  return s;
}

// ---------- paper ----------
// One pair of materials for everything made of paper: the outside peach (front faces), the inside cream (back faces).
// Lit by the arena as an object, flat-shaded so every fold shows as a plane.
const paperMats = () => [
  new THREE.MeshStandardMaterial({ color: PAPER.front, roughness: 0.92, flatShading: true, side: THREE.FrontSide }),
  new THREE.MeshStandardMaterial({ color: PAPER.back, roughness: 0.95, flatShading: true, side: THREE.BackSide }),
];
// A paper thing drawn twice on one geometry: outside and inside.
const twoSided = (geo, mats) => { const g = new THREE.Group(); for (const m of mats) { const x = new THREE.Mesh(geo, m); x.frustumCulled = false; g.add(x); } return g; };

// The dart: three planes (two wings and the keel), nose along +z, 0.7 m long. f: 0 a flat sheet, 1 folded;
// shut: the wings folded down against the keel (going into a gate); squash: crumpled against what it struck.
const DART_JIT = Array.from({ length: 9 }, () => V(rand(-1, 1), rand(-1, 1), rand(-1, 1)));
function setDart(geo, { f = 1, shut = 0, squash = 0 } = {}) {
  const L = DART.len / 2, span = 0.26 + 0.1 * (1 - f), dih = 0.07 * f, keel = 0.12 * f;
  const N = V(0, 0, L), S = V(0, 0, -L);
  const WL = V(-span * (1 - 0.88 * shut), dih - 0.12 * shut, -L * (f > 0.5 ? 1 : 0.2 + 0.8 * f * 2));
  const WR = V(span * (1 - 0.88 * shut), dih - 0.12 * shut, WL.z);
  const KB = V(0, -keel, -L * 0.88);
  const tri = [N, S, WL, N, WR, S, N, KB, S];
  const p = geo.attributes.position;
  tri.forEach((v, i) => { const z = v.z * (1 - 0.62 * squash) + (squash ? L * 0.62 * squash : 0), j = DART_JIT[i];
    p.setXYZ(i, v.x * (1 - 0.35 * squash) + j.x * 0.07 * squash, v.y + j.y * 0.07 * squash, z + j.z * 0.05 * squash); });
  p.needsUpdate = true; geo.computeVertexNormals();
}
const dartGeo = () => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(27), 3)); setDart(g); return g; };
// A scrap of paper: a small triangle.
const scrapGeo = new THREE.BufferGeometry();
scrapGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.5, 0, -0.42, 0.5, 0, -0.42, 0.08, 0, 0.58]), 3));
scrapGeo.computeVertexNormals();

// ---------- the engine: shots on a path that may pass a gate, and everything short-lived they leave ----------
// A style draws one take: make(e), cast(e, s, k), release(e, s), fly(e, s, d, dt), gate(e, s), end(e, s), after(e, s, k)
// (k over the 0.16 s while the trails are drawn in). s.reason: "foe" | "wall" | "expired".
function engine(style) {
  const e = { style };
  e.G = quads(BB_VERT, GLOW_FRAG, 96, { gain: 1.25, order: 7 });
  e.CR = quads(BB_VERT, CREASE_FRAG, 64, { gain: 1.2, order: 8 });
  e.AXC = quads(AX_VERT, CREASE_FRAG, 32, { gain: 1.15, order: 8 });
  e.FL = quads(FLAT_VERT, CREASE_FRAG, 32, { gain: 0.9, order: 3 });
  e.FLU = quads(FLAT_VERT, CREASE_UNDER_FRAG, 32, { order: 2, additive: false });
  e.SH = quads(FLAT_VERT, SHADOW_FRAG, 32, { additive: false, order: 1 });
  e.SQ = quads(BB_VERT, SHEET_FRAG, 16, { additive: false, order: 6 });
  const all = [e.G, e.CR, e.AXC, e.FL, e.FLU, e.SH, e.SQ];
  // More sets of quads a take draws with, begun and ended with these.
  e.add = (q) => { all.push(q); return q; };
  e.mats = paperMats();
  let shots = [], lives = [];

  // Darts: made once, a pool of six.
  const darts = Array.from({ length: 6 }, () => { const geo = dartGeo(); const o = K.hold(twoSided(geo, e.mats)); o.visible = false; return { o, geo, free: true }; });
  e.takeDart = () => { const x = darts.find((d) => d.free); if (!x) return null; x.free = false; x.o.visible = true; return x; };
  e.giveDart = (x) => { if (x) { x.free = true; x.o.visible = false; } };
  // Place a dart: position, flight direction, its folds, a roll about its axis, a pitch down (a glide), a scale.
  const _r = new THREE.Quaternion(), _dd = V();
  e.putDart = (x, p, dir, o = {}) => {
    setDart(x.geo, o);
    _dd.copy(dir); if (o.pitch) { _dd.y = -Math.tan(o.pitch); _dd.normalize(); }
    x.o.position.copy(p); x.o.quaternion.setFromUnitVectors(ZZ, _dd);
    if (o.roll) x.o.quaternion.multiply(_r.setFromAxisAngle(ZZ, o.roll));
    x.o.scale.setScalar((o.scale ?? 1) * DART_SCALE);
  };

  // Scraps of paper: one instanced pair (outside, inside), flutter as paper does: slow fall, drag, a sway, a spin.
  const SCR = 96, sF = new THREE.InstancedMesh(scrapGeo, e.mats[0], SCR), sB = new THREE.InstancedMesh(scrapGeo, e.mats[1], SCR);
  for (const m of [sF, sB]) { m.frustumCulled = false; m.count = 0; K.hold(m); }
  let scraps = [];
  const _e = new THREE.Euler();
  e.scrap = (p, v, { size = rand(0.15, 0.24), life = rand(0.7, 1.0), spin = 14, grav = 3.2, drag = 4.5 } = {}) => {
    if (scraps.length >= SCR) return;
    scraps.push({ p: p.clone(), v, size, life, age: 0, rot: V(rand(0, TAU), rand(0, TAU), rand(0, TAU)), w: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spin), ph: rand(0, TAU), grav, drag, down: false });
  };
  const stepScraps = (dt) => {
    let n = 0;
    for (const s of scraps) {
      s.age += dt; const k = s.age / s.life; if (k >= 1) continue;
      if (!s.down) {
        s.v.multiplyScalar(Math.exp(-s.drag * dt)); s.v.y -= s.grav * dt;
        const sway = Math.sin(s.age * 9 + s.ph) * 0.9 * dt; s.p.x += sway; s.p.z += sway * 0.6;
        s.p.addScaledVector(s.v, dt); s.rot.addScaledVector(s.w, dt);
        if (s.p.y < 0.03) { s.p.y = 0.03; s.down = true; s.rot.set(0, s.rot.y, 0); }
      }
      _e.set(s.rot.x, s.rot.y, s.rot.z); _q.setFromEuler(_e);
      _m.compose(s.p, _q, _s.setScalar(s.size * (k < 0.06 ? 0.5 + k / 0.12 : 1) * tail(k, 0.55)));
      sF.setMatrixAt(n, _m); sB.setMatrixAt(n, _m); n++;
    }
    scraps = scraps.filter((s) => s.age < s.life);
    for (const m of [sF, sB]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
  };

  // Something that lives `life` seconds, drawn each frame by f(k, age, dt); `delay` before it starts.
  e.live = (life, f, delay = 0, done) => lives.push({ life, age: -delay, f, done });
  // A glow that blooms and goes.
  e.pop = (p, size, life, { hot = 1, a = 1, delay = 0 } = {}) => { p = p.clone();
    e.live(life, (k) => { const s = size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))); e.G.bb(p, s, s, a * tail(k, 0) ** 1.2, hot * (1 - k)); }, delay); };
  // The seam of a gate: where a thing goes in or comes out, the air opens along a standing crease and shuts again.
  e.seam = (p, { life = 0.26, h = 1.9, w = 0.5, a = 1, delay = 0 } = {}) => { p = p.clone().setY(h / 2);
    e.live(life, (k) => { const o = Math.sin(Math.PI * Math.min(1, k / 0.75)); e.AXC.ax(p, UP, h * (0.75 + 0.25 * easeOut(k * 3)), w * o, a * tail(k, 0.4), 0.5 * (1 - k)); }, delay); };
  // A crease on the floor across a ring (side: its direction), flashing as a thing is folded through it.
  e.floorCrease = (p, side, len, { life = 0.3, w = 0.22, a = 1, delay = 0 } = {}) => { p = p.clone().setY(0.05); side = side.clone();
    e.live(life, (k) => { const L = len * (0.4 + 0.6 * easeOut(k * 4)); e.FLU.ax(p, side, L, w * 2.2, 0.5 * tail(k, 0.3)); e.FL.ax(p, side, L, w, a * tail(k, 0.3), 0.4 * (1 - k)); }, delay); };

  // ---------- shots ----------
  e.fire = (o) => shots.push({ ...o, done: false });
  e.reset = () => { for (const s of shots) style.drop?.(e, s); shots = []; for (const l of lives) l.done?.(); lives = []; scraps = []; for (const d of darts) e.giveDart(d); };
  // draw: what the take draws itself this frame, after the sets are begun.
  e.step = (t, dt, draw) => {
    for (const q of all) q.begin();
    draw?.();
    for (const s of shots) {
      if (s.done || t < s.t0) continue;
      const tc = t - s.t0;
      if (tc < DART.cast) { style.cast(e, s, tc / DART.cast, dt); continue; }
      if (!s.segs) { plan(s); s.tr = s.t0 + DART.cast; style.release(e, s); }
      const d = (t - s.tr) * DART.spd;
      if (s.tEnd === undefined) {
        if (s.gateAt !== undefined && !s.passed && d >= s.gateAt) { s.passed = true; style.gate(e, s); }
        if (d < s.D) { style.fly(e, s, d, dt); continue; }
        s.tEnd = t; style.end(e, s);
      }
      const k = (t - s.tEnd) / 0.16;
      if (k < 1) style.after(e, s, k, dt); else { style.drop?.(e, s); s.done = true; }
    }
    shots = shots.filter((s) => !s.done);
    for (let i = lives.length - 1; i >= 0; i--) {
      const l = lives[i]; l.age += dt; if (l.age < 0) continue;
      const k = l.age / l.life; if (k >= 1) { l.done?.(); lives.splice(i, 1); continue; }
      l.f(k, l.age, dt);
    }
    stepScraps(dt);
    for (const q of all) q.end();
  };
  return e;
}

// ---------- the path of a shot: one straight run, or two when it passes the gate pair ----------
// segs: [{ p0, dir, L, d0 }]; D the whole length; gateAt the distance at which it is taken by ring A.
function plan(s) {
  const h = K.hand(s.fig, HAND_Y), dir = V(s.aim.x - h.x, 0, s.aim.z - h.z).normalize();
  let left = s.range ?? DART.range;
  s.dir = dir; s.segs = [];
  if (s.kind === "gate") {
    const a = GATES.a, b = GATES.b, ap = V(a.x - h.x, 0, a.z - h.z), proj = ap.dot(dir), perp2 = ap.lengthSq() - proj * proj;
    const tin = proj - Math.sqrt(Math.max(0, GATE_R * GATE_R - perp2));
    s.segs.push({ p0: h.clone(), dir, L: tin, d0: 0 });
    s.inPt = h.clone().addScaledVector(dir, tin);
    s.outPt = V(b.x + (s.inPt.x - a.x), h.y, b.z + (s.inPt.z - a.z));
    left -= tin; s.gateAt = tin;
    const r = Math.min(left, s.reach(s.outPt, dir));
    s.segs.push({ p0: s.outPt.clone(), dir, L: r, d0: tin });
    s.reason = r < left - 1e-3 ? "foe" : "expired";
  } else {
    const r = Math.min(left, s.reach ? s.reach(h, dir) : left);
    s.segs.push({ p0: h.clone(), dir, L: r, d0: 0 });
    s.reason = r < left - 1e-3 ? s.kind : "expired";
  }
  const last = s.segs[s.segs.length - 1];
  s.D = last.d0 + last.L; s.hit = last.p0.clone().addScaledVector(dir, last.L);
}
// Where the shot is at distance d along its path (clamped), and which run that is.
const _pa = V();
const pathAt = (s, d, out = _pa) => { let g = s.segs[0], i = 0;
  for (let j = 0; j < s.segs.length; j++) if (d >= s.segs[j].d0) { g = s.segs[j]; i = j; }
  if (d < 0) d = 0; return { p: out.copy(g.p0).addScaledVector(s.dir, Math.min(d - g.d0, g.L)), i }; };
// The pieces of the path between dA and dB (a trail): one, or two split at the gate. Each: its head, its length.
const pieces = (s, dA, dB) => { const out = [];
  for (const g of s.segs) { const a = Math.max(dA, g.d0), b = Math.min(dB, g.d0 + g.L); if (b - a > 0.01) out.push({ head: g.p0.clone().addScaledVector(s.dir, b - g.d0), len: b - a, end: b }); }
  return out; };

// ---------- strips that follow a shot (pinned to the path) ----------
const STRIP_VERT = `uniform vec3 uHead,uDir; uniform float uLen,uW; varying vec2 vUv;
void main(){ vUv=uv; float u=1.0-uv.y; vec3 c=uHead-uDir*u*uLen; vec3 side=normalize(cross(uDir,normalize(cameraPosition-c)));
  gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.x-0.5)*uW,1.0); }`;
// Take A: the crease the dart draws in the air: a hairline, hot at the dart and cooling to her terracotta behind it.
const THREAD_FRAG = `uniform float uGain,uFade; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float x=(vUv.x-0.5)*2.0;
  float core=exp(-x*x*90.0), halo=exp(-x*x*7.0)*0.22; float along=pow(1.0-u,1.6)*smoothstep(0.0,0.05,u);
  float v=(core*1.25+halo)*along;
  gl_FragColor=vec4(palCol(v*1.25+0.1*(1.0-u))*v*uGain*uFade,1.0);
  ${END}`;
// Take B: the air folded behind the dart: two panels hinged on the path, a V that opens and shuts again. Its head
// (the first metre) is the dart itself, a narrow wedge of light; creases across it every 0.55 m stay where they were
// drawn (uDist). Normal blend: peach paper-light on the pale floor, a hot hinge.
const VFOLD_VERT = `uniform vec3 uHead,uDir; uniform float uLen,uW,uHeadLen; varying vec2 vUv; varying float vU; varying float vSide; varying float vOpen;
void main(){ vUv=uv; float u=1.0-uv.y; float v=(uv.x-0.5)*2.0; float sd=sign(v); float av=abs(v);
  float d=u*uLen; float hu=clamp(d/uHeadLen,0.0,1.0);
  float back=clamp((d-uHeadLen)/max(uLen-uHeadLen,0.01),0.0,1.0);
  float width=uW*(d<uHeadLen? hu*0.55 : mix(0.55,1.0,smoothstep(0.0,0.35,back))*(1.0-smoothstep(0.55,1.0,back)));
  float ang=d<uHeadLen? 0.35 : mix(0.35,1.1,smoothstep(0.0,0.4,back))*(1.0-0.75*smoothstep(0.6,1.0,back));
  vec3 side=normalize(cross(vec3(0.0,1.0,0.0),uDir));
  vec3 c=uHead-uDir*d+(side*sd*cos(ang)+vec3(0.0,1.0,0.0)*sin(ang))*av*width;
  vU=u; vSide=av; vOpen=back;
  gl_Position=projectionMatrix*viewMatrix*vec4(c,1.0); }`;
const VFOLD_FRAG = `uniform float uGain,uFade,uDist,uLen,uHeadLen; ${PALU} varying vec2 vUv; varying float vU; varying float vSide; varying float vOpen; ${NOISE}
void main(){ float d=vU*uLen; float s=uDist-d;
  float hinge=exp(-pow(vSide/0.07,2.0)); float rim=smoothstep(0.78,0.98,vSide);
  float cr=exp(-pow((fract(s/0.55)-0.5)/0.035,2.0))*step(uHeadLen,d)*0.8;
  float along=d<uHeadLen? 1.0 : pow(1.0-vOpen,1.3);
  float head=d<uHeadLen? 1.0 : 0.0;
  float line=max(hinge*(0.8+0.4*head),max(rim*0.75,cr));
  vec3 c=mix(mix(uMid,uEdge,0.35*(1.0-head)),uCore,clamp(line+head*0.3,0.0,1.0));
  float a=(0.3+head*0.45+line*0.8)*along*uFade*smoothstep(0.0,0.02,vU);
  gl_FragColor=vec4(c,clamp(a*uGain,0.0,1.0));
  ${END}`;
function strip(vert, frag, segs, w, gain, extra = {}, additive = true) {
  const m = K.timed(K.mat(vert, frag, { uHead: { value: V() }, uDir: { value: V(0, 0, -1) }, uLen: { value: 0.01 }, uW: { value: w }, uFade: { value: 1 }, uDist: { value: 0 }, uHeadLen: { value: 1 }, ...extra }, { side: THREE.DoubleSide, pal: PAL, additive }));
  m.uniforms.uGain.value = gain;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, segs[0], segs[1]), m); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false;
  return K.hold(mesh);
}
const stripPool = (make, n) => { const items = Array.from({ length: n }, () => ({ m: make(), free: true }));
  return { take() { const x = items.find((i) => i.free); if (!x) return null; x.free = false; x.m.visible = true; return x.m; },
    give(m) { const x = items.find((i) => i.m === m); if (x) { x.free = true; x.m.visible = false; } } }; };
const aimStrip = (m, head, dir, len, dist, fade = 1) => { const u = m.material.uniforms; u.uHead.value.copy(head); u.uDir.value.copy(dir); u.uLen.value = Math.max(0.01, len); u.uDist.value = dist; u.uFade.value = fade; };

// ======================================================================================================
// Take A: «Дротик». A real paper dart, a crease of light drawn behind it, paper torn where it strikes.
// ======================================================================================================
// What the darts of takes A and C share: folded in the hand, flying with a little roll and its shadow, folding shut
// into a gate and opening out of the other, crumpling into a body, sticking in a wall and dropping, gliding down
// when its range runs out.
const dartLife = {
  cast(e, s, k) {
    if (!s.dart) s.dart = e.takeDart(); if (!s.dart) return;
    const h = K.hand(s.fig, HAND_Y + 0.12 * (1 - k)), dir = K.dirTo(s.fig.position, s.aim), ee = easeOut(k);
    // A sheet appears in the hand and folds into the dart, lifted beside her ear as she throws.
    e.putDart(s.dart, h, dir, { f: Math.min(1, ee * 1.25), scale: 0.55 + 0.45 * ee, roll: (1 - ee) * 1.2 });
    if (k > 0.75) { const kk = (k - 0.75) / 0.25; e.G.bb(h, 0.5, 0.5, 0.35 * kk, 0.2); }
  },
  release(e, s) { e.pop(K.hand(s.fig, HAND_Y), 0.55, 0.16, { hot: 0.8, a: 0.8 }); },
  // The dart at distance d: folding shut just before ring A takes it, opening out of ring B.
  put(e, s, d, dt) {
    if (!s.dart) return;
    const { p } = pathAt(s, d); let shut = 0, scale = 1;
    if (s.gateAt !== undefined) { const before = s.gateAt - d, after = d - s.gateAt;
      if (before >= 0 && before < 0.9) shut = 1 - before / 0.9; else if (after >= 0 && after < 0.9) shut = 1 - after / 0.9;
      scale = 1 - 0.35 * shut; }
    e.putDart(s.dart, p, s.dir, { shut, scale, roll: Math.sin(d * 0.9) * 0.28 });
    e.SH.ax(p.clone().setY(0.03), s.dir, 0.75, 0.42, 0.9);
  },
  gate(e, s) {
    const side = V(-s.dir.z, 0, s.dir.x);
    e.seam(s.inPt); e.seam(s.outPt, { delay: 0.02 });
    e.floorCrease(GATES.a, side, GATE_R * 2); e.floorCrease(GATES.b, side, GATE_R * 2, { delay: 0.02 });
  },
  // Torn paper: scraps thrown along the blow and up, fluttering down.
  // The owner asked for a wider scatter: faster, spread further to the sides and up.
  tear(e, p, dir, n, spd = 6.5) { for (let i = 0; i < n; i++) e.scrap(p, dir.clone().multiplyScalar(rand(0.3, 1) * spd).add(V(rand(-1, 1) * 4, rand(1.2, 4.2), rand(-1, 1) * 4)), { life: rand(0.85, 1.2) }); },
  end(e, s, flat = false) {
    const x = s.dart; s.dart = null; const hp = s.hit.clone(), dir = s.dir.clone();
    if (s.reason === "foe") {
      K.hop(0.1);
      // Crumpled into the body for an instant, then gone in scraps.
      e.live(0.09, (k) => x && e.putDart(x, hp.clone().addScaledVector(dir, 0.15 * k), dir, { squash: easeOut(k * 1.4), scale: 1 - 0.3 * k }), 0, () => e.giveDart(x));
      const c = hp.clone().addScaledVector(dir, 0.25);
      e.pop(c, 1.5, 0.24, { hot: 1.6, a: 1 }); e.pop(c, 2.4, 0.3, { hot: 0.4, a: 0.55 });
      if (!flat) this.tear(e, c, dir, 13);
    } else if (s.reason === "wall") {
      // Its nose stuck in the stone, crumpled; it drops and lies.
      const v = dir.clone().multiplyScalar(-1.2).add(V(rand(-0.4, 0.4), 0.6, rand(-0.4, 0.4))), p = hp.clone(); let roll = 0;
      e.live(0.95, (k, age, dt) => { if (!x) return;
        if (age < 0.14) { e.putDart(x, p, dir, { squash: 0.55 * easeOut(age / 0.06) }); return; }
        if (p.y > 0.06) { v.y -= 9 * dt; p.addScaledVector(v, dt); roll += 7 * dt; } else { p.y = 0.06; v.set(0, 0, 0); }
        e.putDart(x, p, dir, { squash: 0.55, roll, pitch: p.y > 0.06 ? -0.5 : 0, scale: tail(k, 0.6) });
        e.SH.ax(p.clone().setY(0.03), dir, 0.6, 0.36, 0.8 * tail(k, 0.6)); }, 0, () => e.giveDart(x));
      e.pop(hp, 1.1, 0.2, { hot: 1.4, a: 1 }); e.pop(hp, 1.8, 0.26, { hot: 0.3, a: 0.45 });
      if (!flat) this.tear(e, hp, dir.clone().multiplyScalar(-1), 7, 4.5);
    } else {
      // Out of range: it stalls and glides down ahead, nose dipping, then lies on the floor.
      const p0 = hp.clone(), p = V();
      e.live(0.85, (k, age) => { if (!x) return; const g = Math.min(1, age / 0.55);
        p.copy(p0).addScaledVector(dir, 1.8 * easeOut(g)); p.y = p0.y - (p0.y - 0.05) * g ** 1.7;
        e.putDart(x, p, dir, { pitch: g < 1 ? 0.15 + 0.5 * g : 0, roll: Math.sin(age * 9) * 0.25 * (1 - g), scale: tail(k, 0.7) });
        e.SH.ax(p.clone().setY(0.03), dir, 0.75, 0.42, 0.9 * tail(k, 0.7)); }, 0, () => e.giveDart(x));
    }
  },
};

const darted = {
  make(e) { e.threads = stripPool(() => strip(STRIP_VERT, THREAD_FRAG, [1, 24], 0.16, 1.15), 8); },
  cast: (e, s, k) => dartLife.cast(e, s, k),
  release(e, s) { dartLife.release(e, s); s.trails = []; },
  // The crease: 2.6 m of hairline behind the dart, split at the gate (the piece before it is drawn in to ring A).
  thread(e, s, dA, dB, fade = 1) {
    const ps = pieces(s, dA, dB);
    while (s.trails.length < ps.length) { const m = e.threads.take(); if (!m) break; s.trails.push(m); }
    s.trails.forEach((m, i) => { const pc = ps[i]; if (!pc) { m.visible = false; return; } m.visible = true; aimStrip(m, pc.head, s.dir, pc.len, pc.end, fade); });
  },
  fly(e, s, d, dt) { this.thread(e, s, d - 2.6, d); dartLife.put(e, s, d, dt); },
  gate: (e, s) => dartLife.gate(e, s),
  end(e, s) { dartLife.end(e, s); if (s.reason === "foe") { const c = s.hit.clone().addScaledVector(s.dir, 0.25); const r = rand(0.5, 1.2);
    // A paper cut across the body: one crease of light, perpendicular to the blow on the screen.
    e.live(0.22, (k) => e.CR.bb(c, 0.2, 1.6 * (0.6 + 0.4 * easeOut(k * 3)), tail(k, 0.3), 1.0 * (1 - k), r)); } },
  after(e, s, k) { this.thread(e, s, s.D - 2.6 * (1 - k), s.D, (1 - k) ** 1.3); },
  drop(e, s) { for (const m of s.trails ?? []) e.threads.give(m); s.trails = []; if (s.dart) { e.giveDart(s.dart); s.dart = null; } },
};

// ======================================================================================================
// Take B: «Складка». The dart is a fold of light; the air behind it opens like a folded sheet and shuts again.
// ======================================================================================================
const creased = {
  make(e) { e.vfolds = stripPool(() => strip(VFOLD_VERT, VFOLD_FRAG, [8, 40], 0.62, 1, {}, false), 8);
    // In the hand: the same fold, short.
  },
  cast(e, s, k) {
    const h = K.hand(s.fig, HAND_Y + 0.12 * (1 - k)), dir = K.dirTo(s.fig.position, s.aim), ee = easeOut(k);
    // A square of light gathers in the hand, then folds on its diagonal into the wedge.
    const sz = 0.55 * (0.4 + 0.6 * ee);
    if (k < 0.7) e.SQ.bb(h, sz * (1 - 0.85 * clamp01((k - 0.35) / 0.35)), sz, Math.min(1, k * 4), clamp01(k * 2), 0.0);
    else { if (!s.hand) s.hand = e.vfolds.take(); if (s.hand) aimStrip(s.hand, h.clone().addScaledVector(dir, 0.35), dir, 0.75 * clamp01((k - 0.7) / 0.3) + 0.05, 0); s.hand && (s.hand.material.uniforms.uHeadLen.value = 0.7); }
    e.G.bb(h, 0.6, 0.6, 0.3 * ee, 0.2);
  },
  release(e, s) { if (s.hand) { e.vfolds.give(s.hand); s.hand = null; } e.pop(K.hand(s.fig, HAND_Y), 0.6, 0.16, { hot: 0.8, a: 0.8 }); s.trails = []; },
  vfold(e, s, dA, dB, fade = 1) {
    const ps = pieces(s, dA, dB);
    while (s.trails.length < ps.length) { const m = e.vfolds.take(); if (!m) break; m.material.uniforms.uHeadLen.value = 0.75; s.trails.push(m); }
    s.trails.forEach((m, i) => { const pc = ps[i]; if (!pc) { m.visible = false; return; } m.visible = true;
      // The piece behind the gate has no head of its own: the wedge is only where the dart is.
      m.material.uniforms.uHeadLen.value = i === ps.length - 1 && pc.end >= dB - 0.01 && fade >= 1 ? 0.75 : 0.001;
      aimStrip(m, pc.head, s.dir, pc.len, pc.end, fade); });
  },
  fly(e, s, d) { this.vfold(e, s, d - 3.2, d); const { p } = pathAt(s, d); e.G.bb(p, 0.55, 0.55, 0.35, 0.3); },
  gate(e, s) { dartLife.gate(e, s); },
  // A square sheet of light opens where it struck, its creases lit, and folds away.
  sheet(e, p, { size = 1.15, life = 0.36, delay = 0 } = {}) { p = p.clone();
    e.live(life, (k, age) => { const open = easeOut(Math.min(1, age / 0.08)), sz = size * (0.85 + 0.25 * easeOut(k));
      const shut = clamp01((k - 0.6) / 0.4);
      e.SQ.bb(p, sz * open * (1 - shut), sz * (1 - 0.3 * shut), tail(k, 0.55), clamp01(age / 0.1) * (1 - shut), 0); }, delay); },
  end(e, s) {
    const hp = s.hit.clone(), dir = s.dir;
    if (s.reason === "foe") { K.hop(0.1); const c = hp.clone().addScaledVector(dir, 0.3); this.sheet(e, c); e.pop(c, 0.9, 0.18, { hot: 1, a: 0.9 });
      for (let i = 0; i < 6; i++) { const v = dir.clone().multiplyScalar(rand(2, 4)).add(V(rand(-1, 1) * 2, rand(0.5, 2.5), rand(-1, 1) * 2)); e.scrap(c, v, { size: rand(0.11, 0.17), life: rand(0.5, 0.75) }); } }
    else if (s.reason === "wall") { this.sheet(e, hp, { size: 0.9, life: 0.32 }); e.pop(hp, 0.6, 0.16, { hot: 0.8, a: 0.8 }); }
    else { /* out of range: the fold flattens out in place (after) */ }
  },
  after(e, s, k) { this.vfold(e, s, s.D - 3.2 * (1 - k), s.D, (1 - k) ** 1.2); },
  drop(e, s) { for (const m of s.trails ?? []) e.vfolds.give(m); s.trails = []; if (s.hand) { e.vfolds.give(s.hand); s.hand = null; } },
};

// ======================================================================================================
// Take C: «Гармошка». The dart pulls a pleated paper streamer out behind it; where it strikes, the streamer
// folds shut like an accordion into the blow.
// ======================================================================================================
const PLEATS = 12, PLEAT = 0.17, STREAM_W = 0.32;
const pleatGeo = () => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PLEATS * 6 * 3), 3)); return g; };
const _fl = Array.from({ length: PLEATS + 1 }, () => ({ p: V(), i: 0 })), _side = V(), _w0 = V(), _w1 = V();
// Lay the streamer from the dart's tail back along the path: `avail` metres of path for it; `squeeze` 0..1 folds it
// shut (the accordion closing into the hit). Its pleats are taller toward the end (folded tighter there).
function layStreamer(geo, s, dTail, avail, squeeze = 0) {
  const pos = geo.attributes.position; let sum = 0;
  for (let i = 0; i < PLEATS; i++) sum += PLEAT * (1 - 0.4 * i / PLEATS);
  const cBase = Math.min(0.9, Math.max(0.05, avail / sum)) * (1 - squeeze * 0.95);
  _side.set(-s.dir.z, 0, s.dir.x);
  let back = 0;
  for (let i = 0; i <= PLEATS; i++) {
    const r = pathAt(s, dTail - back, _fl[i].p); _fl[i].i = r.i;
    const c = cBase * (1 - 0.4 * i / PLEATS), rise = PLEAT * Math.sqrt(Math.max(0, 1 - c * c));
    _fl[i].p.y += (i % 2 ? 0.5 : -0.5) * rise - 0.05;
    _fl[i].w = STREAM_W * (1 - 0.45 * i / PLEATS);
    if (i < PLEATS) back += PLEAT * c;
  }
  let o = 0;
  for (let i = 0; i < PLEATS; i++) {
    const a = _fl[i], b = _fl[i + 1];
    // A pleat that would span the gate (one fold line before ring A, the next after ring B) is folded away.
    const gone = a.i !== b.i;
    _w0.copy(_side).multiplyScalar(a.w / 2); _w1.copy(_side).multiplyScalar(b.w / 2);
    const q = gone ? [a.p, a.p, a.p, a.p, a.p, a.p] : [a.p.clone().sub(_w0), b.p.clone().add(_w1), a.p.clone().add(_w0), a.p.clone().sub(_w0), b.p.clone().sub(_w1), b.p.clone().add(_w1)];
    for (const v of q) { pos.setXYZ(o++, v.x, v.y, v.z); }
  }
  pos.needsUpdate = true; geo.computeVertexNormals();
}
const pleated = {
  make(e) {
    e.streamers = Array.from({ length: 6 }, () => { const geo = pleatGeo(); const o = K.hold(twoSided(geo, e.mats)); o.visible = false; return { o, geo, free: true }; });
    e.takeStreamer = () => { const x = e.streamers.find((d) => d.free); if (!x) return null; x.free = false; x.o.visible = true; return x; };
    e.giveStreamer = (x) => { if (x) { x.free = true; x.o.visible = false; } };
  },
  cast: (e, s, k) => dartLife.cast(e, s, k),
  release(e, s) { dartLife.release(e, s); s.st = e.takeStreamer(); },
  fly(e, s, d, dt) { dartLife.put(e, s, d, dt); if (s.st) layStreamer(s.st.geo, s, d - DART.len * 0.45, Math.min(d - 0.4, 2.0)); },
  gate: (e, s) => dartLife.gate(e, s),
  end(e, s) {
    dartLife.end(e, s, true);
    const c = s.hit.clone().addScaledVector(s.dir, 0.2);
    if (s.reason === "foe") { e.pop(c, 0.95, 0.2, { hot: 1, a: 0.95 }); for (let i = 0; i < 5; i++) e.scrap(c, s.dir.clone().multiplyScalar(rand(1.5, 3.5)).add(V(rand(-1, 1) * 2, rand(1, 3), rand(-1, 1) * 2)), { size: rand(0.13, 0.2) }); }
    s.sq0 = s.D;
  },
  // The accordion folds shut into where it ended, then is gone.
  after(e, s, k) { if (!s.st) return; const sq = easeOut(k);
    layStreamer(s.st.geo, s, s.D - DART.len * 0.45, Math.min(s.D - 0.4, 2.0) * (1 - sq), sq);
    s.st.o.scale.setScalar(1); if (k > 0.8) s.st.o.visible = false; },
  drop(e, s) { e.giveStreamer(s.st); s.st = null; if (s.dart) { e.giveDart(s.dart); s.dart = null; } },
};

// ---------- the stage: her gate pair (and the Crane over its far ring), the enemy, a wall ----------
const HERO_AT = V(1.7, 0, 3.0), FOE_AT = V(-1.3, 0, -2.9);
const GATES = { a: V(-2.5, 0, 3.15), b: V(3.9, 0, -2.85) };
const WALL = { at: V(5.9, 0, 0.9), w: 3.0, h: 2.3, d: 0.9 };
let wall = null, crane = null;
const makeStage = ({ gates = true, walls = true, stand = true } = {}) => {
  wall = null; crane = null;
  if (walls) {
  wall = K.hold(new THREE.Mesh(K.blockGeo(WALL.w, WALL.h, WALL.d, 2), K.stdMat("#a8957a")));
  wall.position.set(WALL.at.x, WALL.h / 2, WALL.at.z);
  wall.rotation.y = Math.atan2(HERO_AT.x - WALL.at.x, HERO_AT.z - WALL.at.z);
  }
  if (!gates) return;
  // The gates as the game draws them now (Fx.makeGate): a rim in the team colour, a pool in hers, a thread between.
  const g = new THREE.Group();
  for (const c of [GATES.a, GATES.b]) {
    const rim = new THREE.Mesh(new THREE.RingGeometry(GATE_R * 0.9, GATE_R, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x39d0ff, transparent: true, opacity: 0.85, depthWrite: false }));
    const pool = new THREE.Mesh(new THREE.CircleGeometry(GATE_R * 0.8, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAL.main, transparent: true, opacity: 0.28, depthWrite: false }));
    rim.position.set(c.x, 0.025, c.z); pool.position.set(c.x, 0.02, c.z); g.add(rim, pool);
  }
  const ab = GATES.b.clone().sub(GATES.a), L = ab.length();
  const link = new THREE.Mesh(new THREE.PlaneGeometry(0.06, L).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAL.main, transparent: true, opacity: 0.22, depthWrite: false }));
  link.position.set((GATES.a.x + GATES.b.x) / 2, 0.018, (GATES.a.z + GATES.b.z) / 2); link.rotation.y = Math.atan2(ab.x, ab.z); g.add(link);
  K.hold(g);
  if (!stand) return;
  // A stand-in for the Crane: two paper wings and a body hanging over the far ring.
  const m = paperMats(), w = new THREE.BufferGeometry();
  w.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0.35, 0, 0, -0.35, -0.75, 0.15, -0.05, 0, 0, -0.35, 0, 0, 0.35, 0.75, 0.15, -0.05, 0, 0, 0.35, 0, -0.28, -0.05, 0, 0, -0.35]), 3));
  w.computeVertexNormals();
  crane = K.hold(twoSided(w, m)); crane.position.set(GATES.b.x, 2.5, GATES.b.z); crane.rotation.y = 0.6;
};
const figReach = (fig) => (p, dir) => { const x = fig.position.x - p.x, z = fig.position.z - p.z; return x * dir.x + z * dir.z - DART.hitR; };
// Where a shot from p along dir meets the wall's face.
const wallReach = (p, dir) => {
  const a = -wall.rotation.y, c = Math.cos(a), s = Math.sin(a);
  const lx = (p.x - WALL.at.x) * c + (p.z - WALL.at.z) * s, lz = -(p.x - WALL.at.x) * s + (p.z - WALL.at.z) * c;
  const dx = dir.x * c + dir.z * s, dz = -dir.x * s + dir.z * c;
  const t1 = (WALL.w / 2 - lx) / dx, t2 = (-WALL.w / 2 - lx) / dx, t3 = (WALL.d / 2 - lz) / dz, t4 = (-WALL.d / 2 - lz) / dz;
  return Math.max(Math.min(t1, t2), Math.min(t3, t4)) - 0.05;
};
const place = () => { K.hero.position.copy(HERO_AT); K.foe.position.copy(FOE_AT); K.face(K.foe, HERO_AT); K.face(K.hero, FOE_AT); };
// The loop: at the enemy; into ring A, out of ring B into the enemy; at the wall; at nothing (its 11 m run out).
const SHOTS = [
  { t0: 0.1, kind: "foe", aim: () => FOE_AT, reach: () => figReach(K.foe) },
  { t0: 1.05, kind: "gate", aim: () => GATES.a, reach: () => figReach(K.foe) },
  { t0: 2.15, kind: "wall", aim: () => WALL.at, reach: () => wallReach },
  { t0: 3.0, kind: "miss", aim: () => V(0.4, 0, -9.5), reach: null },
];
const LOOP = 4.05;
const fireAll = (e, ev) => {
  for (const o of SHOTS) if (ev(o.t0)) { const aim = o.aim().clone(); K.face(K.hero, aim); e.fire({ fig: K.hero, aim, t0: o.t0, kind: o.kind, reach: o.reach?.() }); }
};

// ---------- the takes ----------
const NOW = "Сейчас в игре: общее ядро снаряда (projectileCore) в форме иглы 0,7 м: кремовое ядро в персиковом ореоле; общее попадание частицами; переход через врата ничем не отмечен (снаряд просто перескакивает); звуки чужие (wisp_shot, blade_hit).";
const TIME = "Замах 0,25 с (движение ×0,1) · 30 м/с · 11 м (через врата дальность продолжает считаться) · r 0,4 м · кд 0,4 с · 10 урона. Врата: кольца r 1,1 м.";
const take = (style, o) => (() => {
  let e;
  return {
    how: "code", slot: "ЛКМ", key: "ЛКМ · Paper Dart · вариант " + o.letter, loop: LOOP, time: TIME, now: NOW,
    cam: { pos: [0.4, 8.2, 9.6], look: [0.2, 0.6, -0.4] },
    ...o,
    init() { makeStage(); place(); e = engine(style); style.make?.(e); },
    restart() { e.reset(); place(); },
    frame(t, dt, ev) { fireAll(e, ev); e.step(t, dt); if (crane) { crane.position.y = 2.5 + Math.sin(K.time * 2.2) * 0.08; crane.rotation.z = Math.sin(K.time * 2.2) * 0.06; } },
  };
})();

K.kit("fold", {
  name: "Senba", body: BODY, pal: PAL,
  note: "Senba складывает пространство: её эффекты — бумага и сгибы. Плоскости с двумя сторонами (снаружи персиковая #f7a58f, изнутри кремовая #fff0e2), прямые линии сгиба, треугольники и квадраты; никаких ромбов и бликов Джаны, никаких круглых нот и колец Трилла. Бумага — предмет, освещённый ареной (без туши); светом нарисованы только сгибы, вспышки и шов врат. Палитра: горячий #fff4ec, основной персик #ffb6a3, сгиб #c9655a, тёмная терракота #5a2a22. Общее у всех вариантов: проход через врата — у кольца, где она стояла, воздух раскрывается вертикальным швом и закрывается, у кольца Журавля — так же; по кольцу пробегает линия сгиба. Сам вид врат (бирюзовый обод, персиковая лужица, нить между ними) — как сейчас в игре, это не часть эффекта.",
  takes: {
    dart: take(darted, {
      letter: "A", name: "Paper Dart · A «Дротик» (утверждён)", short: "A · Дротик",
      neu: "Летит настоящий бумажный дротик. Замах: в руке появляется листок и складывается в дротик (три плоскости: два крыла и киль, снаружи персиковый, изнутри кремовый), вспыхивает. Полёт: дротик чуть покачивается с крыла на крыло, под ним мягкая тень (видно высоту); за ним в воздухе остаётся сгиб — тонкая горячая линия 2,6 м, остывающая к терракоте. Врата: перед кольцом дротик складывает крылья, у кольца раскрывается шов, по кольцу пробегает сгиб; из второго кольца он выходит сложенным и раскрывается. Враг: дротик сминается о тело, вспышка, бумажный надрез (одна линия света поперёк удара), девять клочков бумаги летят по удару и порхают вниз. Стена: дротик втыкается носом и сминается, падает на пол и лежит; три клочка. Промах (11 м кончились): дротик теряет скорость и планирует на пол, клюя носом.",
      parts: "Дротик: 9 вершин, пересчитываются в кадре (сложить, сложить крылья, смять); две стандартные материала (две стороны). Клочки: один инстанс-набор треугольников (две стороны). Сгиб: полоса-шейдер на выстрел. Вспышки, надрез, шов врат, тень: инстанс-квады.",
      cost: "Лёгкий: дротики и полосы в пулах (по 6–8), создаются один раз; клочки — 2 инстанс-вызова на всех; свет — по одному вызову на вид. На выстрел не создаётся ни одного меша, материала или текстуры.",
      summary: "Настоящий бумажный дротик, за ним линия сгиба; попадание рвёт бумагу в клочки",
    }),
    fold: take(creased, {
      letter: "B", name: "Paper Dart · B «Складка»", short: "B · Складка",
      neu: "Дротик — это сгиб света. Замах: в руке собирается квадрат света с горящими сгибами (рамка, диагонали, середина) и складывается по середине в клин. Полёт: голова — узкий клин света с горячим ребром; за ним воздух складывается, как лист: две полупрозрачные персиковые панели на шарнире пути раскрываются буквой V и снова закрываются к хвосту (3,2 м); поперёк панелей через каждые 0,55 м — сгибы, они остаются там, где их провели. Врата: V закрывается в линию и уходит в кольцо, шов и сгиб по кольцу, из второго кольца V раскрывается снова. Враг: на теле раскрывается квадратный лист света, его сгибы вспыхивают, он закрывается и гаснет (0,36 с); шесть мелких клочков. Стена: такой же лист раскрывается у камня. Промах: складка разглаживается и гаснет.",
      parts: "Складка: одна полоса-шейдер на выстрел (вершины раскладывает шейдер, без пересчёта в JS), обычное смешивание. Лист: инстанс-квады. Клочки: тот же инстанс-набор.",
      cost: "Самый лёгкий: 1 полоса на выстрел, всё остальное — инстанс-квады; объектов-бумаги нет.",
      summary: "Сгиб света; воздух за ним раскрывается и закрывается, как сложенный лист",
    }),
    pleat: take(pleated, {
      letter: "C", name: "Paper Dart · C «Гармошка»", short: "C · Гармошка",
      neu: "Дротик тянет за собой бумажную ленту, сложенную гармошкой. Замах и дротик — как в A. Полёт: из хвоста дротика разворачивается лента (12 складок, 2 м): у дротика почти расправлена, к концу складки выше и теснее; свет арены ложится на грани по-разному, поэтому складки читаются полосами персикового и кремового. Через врата лента буквально продета: часть уходит в кольцо, часть уже выходит из второго. Враг: дротик сминается, лента захлопывается гармошкой в точку удара, вспышка, пять клочков. Стена: лента захлопывается о камень, дротик падает. Промах: лента захлопывается, дротик планирует на пол.",
      parts: "Дротик как в A; лента: 72 вершины, пересчитываются в кадре; две стандартные материала (две стороны).",
      cost: "Лёгкий: ленты в пуле (6), создаются один раз; пересчёт ~100 вершин на выстрел в кадре.",
      summary: "Дротик тянет ленту-гармошку; попадание захлопывает её в точку удара",
    }),
  },
});

// What the rest of her kit (fold_kit.js) is built from.
K.foldLib = { quads, engine, paperMats, twoSided, setDart, dartGeo, plan, pathAt, pieces, strip, stripPool, aimStrip, tail, dartLife, darted, makeStage, figReach,
  wallReach, place, fireAll, stage: () => ({ wall, crane }), PAL, PAPER, RGB, BODY, DART, DART_SCALE, HAND_Y, GATE_R, GATES, HERO_AT, FOE_AT, WALL,
  VARY, AX_VERT, FLAT_VERT, BB_VERT, STRIP_VERT, GLOW_FRAG, CREASE_FRAG, CREASE_UNDER_FRAG, SHADOW_FRAG, THREAD_FRAG, ZZ, UP };
})();
