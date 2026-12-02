// Quill: umber fur, bone-white quills with venom-magenta tips, blackened iron. Every effect is quills: real objects,
// bone shafts lit by the scene with a glowing venom tip, sharp, fast and many, each leaving a thin magenta trail of
// light. Venom glints, not fire: small hot flares, bone splinters, magenta motes; the floor gets thin arcs and streaks.
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01 } = K;
const BONE = "#f4f0dc";
const BONE_RGB = [0.96, 0.94, 0.86];
// The enemy's shots in the demos: a neutral pale sand, never a team colour.
const NEUTRAL = [0.86, 0.82, 0.74], NEUTRAL2 = [0.32, 0.3, 0.27];
const DEG = Math.PI / 180;
const FAN = 9 * DEG;
// The projectiles of his kit (content: quill.ts): speed, range, length, thickness; tl/w: the trail's length and width.
const SHORT = { sp: 22, range: 7, len: 0.75, r: 0.065, tl: 1.4, w: 1 };
const LONG = { sp: 22, range: 11, len: 1.5, r: 0.11, tl: 2.6, w: 1.8 };
const ECHO = { sp: 24, range: 8, len: 1.1, r: 0.09, tl: 2.0, w: 1.4 };
const BURST = { sp: 24, range: 10, len: 1.65, r: 0.12, tl: 2.6, w: 1.4 };
const ZZ = V(0, 0, 1);

// ---------- the quill: one shared geometry and material for every quill of the kit ----------
// Along +z, from -0.5 (root) to +0.5 (point), radius 1 at its widest (scaled per instance by length and thickness):
// a bone shaft (lit, vertex colours: bone, then a dark iron band) and a venom tip (unlit, glowing, not tone-mapped).
const QG = (() => {
  const prof = [[0.001, -0.5], [0.5, -0.45], [0.9, -0.34], [1, -0.24], [0.84, 0.02], [0.7, 0.14], [0.68, 0.16], [0.64, 0.22]];
  const body = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 8).rotateX(Math.PI / 2);
  const n = prof.length, cnt = body.attributes.position.count, ca = new Float32Array(cnt * 3);
  const bone = K.col(BONE), band = K.col("#33261e");
  for (let i = 0; i < cnt; i++) { const c = i % n >= 6 ? band : bone; ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; }
  body.setAttribute("color", new THREE.BufferAttribute(ca, 3));
  const tip = new THREE.LatheGeometry([[0.64, 0.22], [0.42, 0.33], [0.001, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)), 8).rotateX(Math.PI / 2);
  const trail = new THREE.PlaneGeometry(1, 1, 1, 10);
  body.shared = tip.shared = trail.shared = true;
  return { body, tip, trail };
})();
const QM = {
  body: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.42, emissive: "#4a3a34", emissiveIntensity: 0.3 }),
  tip: new THREE.MeshBasicMaterial({ color: "#ff8ae2", toneMapped: false }),
};
QM.body.shared = QM.tip.shared = true;

// An instanced venom trail: a camera-facing strip from the instance's origin back along its -z for its z-scale (m);
// instanceColor.r is its fade, .g its width. The clean tracer of the core (no noise), so a hundred of them are one draw.
const TRAIL_VERT = `uniform float uW,uTaper; varying vec2 vUv; varying float vF;
void main(){ vUv=uv; vF=instanceColor.r; float wm=instanceColor.g;
  mat4 M=modelMatrix*instanceMatrix; vec3 head=(M*vec4(0.0,0.0,0.0,1.0)).xyz; vec3 ax=(M*vec4(0.0,0.0,1.0,0.0)).xyz;
  float L=length(ax); vec3 d=ax/max(L,1e-4); vec3 c=head+ax*(uv.y-1.0);
  vec3 side=normalize(cross(d,normalize(cameraPosition-c)));
  float w=uW*wm*pow(uv.y,uTaper)+0.003;
  gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.x-0.5)*w,1.0); }`;
const TRAIL_FRAG = `uniform float uGain,uHot; ${K.GLSL.PALU} varying vec2 vUv; varying float vF; ${K.GLSL.NOISE}
void main(){ float u=1.0-vUv.y; float a=abs(vUv.x-0.5)*2.0;
  float core=exp(-a*a*16.0), halo=exp(-a*a*3.0)*0.4; float along=pow(1.0-u,1.5)*smoothstep(0.0,0.06,1.0-u+0.02);
  float v=(core*uHot+halo)*along;
  gl_FragColor=vec4(palCol(v*1.3)*v*uGain*vF,1.0);
  ${K.GLSL.END}`;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(), _d = V();
// A set of quills (and their trails) drawn this frame: begin(), quill(centre, dir, len, r), trail(head, dir, len,
// fade, width), end(). Three draw calls whatever the number.
function quillSet(max, { tw = 0.13, tgain = 1, taper = 0.6 } = {}) {
  const body = new THREE.InstancedMesh(QG.body, QM.body, max), tip = new THREE.InstancedMesh(QG.tip, QM.tip, max);
  const tm = K.mat(TRAIL_VERT, TRAIL_FRAG, { uW: { value: tw }, uTaper: { value: taper }, uHot: { value: 1 } }, { side: THREE.DoubleSide });
  tm.uniforms.uGain.value = tgain;
  const tr = new THREE.InstancedMesh(QG.trail, tm, max);
  tr.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  for (const m of [body, tip, tr]) { m.frustumCulled = false; m.count = 0; K.hold(m); }
  tr.renderOrder = 3;
  const s = {
    n: 0, k: 0, tr,
    begin() { s.n = 0; s.k = 0; },
    quill(c, dir, len, r) {
      if (s.n >= max || len < 0.01) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(c, _q, _s.set(r, r, len));
      body.setMatrixAt(s.n, _m); tip.setMatrixAt(s.n, _m); s.n++;
    },
    trail(head, dir, len, fade = 1, w = 1) {
      if (s.k >= max || len < 0.03 || fade < 0.01) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(head, _q, _s.set(1, 1, len));
      tr.setMatrixAt(s.k, _m); tr.instanceColor.setXYZ(s.k, fade, w, 0); s.k++;
    },
    end() {
      body.count = tip.count = s.n; tr.count = s.k;
      body.instanceMatrix.needsUpdate = tip.instanceMatrix.needsUpdate = tr.instanceMatrix.needsUpdate = tr.instanceColor.needsUpdate = true;
    },
  };
  return s;
}

// ---------- shots and stuck quills ----------
const _a = V(), _b = V();
// A quill in flight: p0 where its point starts, dir, speed, t0; stop: the distance its point travels (to a hit or its
// range). onEnd(s, at) once, where the point stopped. A miss shrinks away; a hit leaves its trail to catch up.
const shot = (o) => ({ ...SHORT, ...o, stop: o.stop ?? o.range ?? SHORT.range, done: false });
function drawShots(list, t, qs) {
  for (const s of list) {
    const d = (t - s.t0) * s.sp; if (d < 0) continue;
    if (d < s.stop) {
      _a.copy(s.p0).addScaledVector(s.dir, d);
      _b.copy(_a).addScaledVector(s.dir, -s.len / 2); qs.quill(_b, s.dir, s.len, s.r);
      _b.copy(_a).addScaledVector(s.dir, -s.len * 0.85); qs.trail(_b, s.dir, Math.min(d, s.tl), 1, s.w);
    } else {
      if (!s.done) { s.done = true; s.onEnd?.(s, s.p0.clone().addScaledVector(s.dir, s.stop)); }
      const k = (t - s.t0 - s.stop / s.sp) / 0.12;
      if (k < 1) {
        _a.copy(s.p0).addScaledVector(s.dir, s.stop);
        _b.copy(_a).addScaledVector(s.dir, -s.len * 0.85); qs.trail(_b, s.dir, Math.min(s.stop, s.tl) * (1 - k), 1 - k, s.w);
        if (!s.hit) { _b.copy(_a).addScaledVector(s.dir, -s.len / 2); qs.quill(_b, s.dir, s.len * (1 - k), s.r * (1 - k)); }
      }
    }
  }
}
// A quill stuck in something: its point at p (or at fig.position + off), along dir; from t1 it sinks in over `fade`.
function drawStuck(list, t, qs) {
  for (const s of list) {
    if (t < (s.t0 ?? 0)) continue;
    let k = 0; if (s.t1 !== undefined && t > s.t1) { k = (t - s.t1) / (s.fade ?? 0.25); if (k >= 1) continue; }
    if (s.fig) _a.copy(s.fig.position).add(s.off); else _a.copy(s.p);
    _b.copy(_a).addScaledVector(s.dir, k * s.len * 0.9 - s.len / 2);
    qs.quill(_b, s.dir, s.len, s.r);
  }
}
// Where a flat shot from p0 along dir first touches a circle of radius R around c (xz), or null.
function hitDist(p0, dir, c, R) {
  const dx = c.x - p0.x, dz = c.z - p0.z, along = dx * dir.x + dz * dir.z; if (along < 0) return null;
  const lat2 = dx * dx + dz * dz - along * along; if (lat2 > R * R) return null;
  return along - Math.sqrt(R * R - lat2);
}
const fanDir = (f, i, n, spread) => { const a = f + (i - (n - 1) / 2) * spread; return V(Math.sin(a), 0, Math.cos(a)); };

// ---------- small accents ----------
// The one lamp in a deeper venom than the signature: at the main tone the pale floor under a hit burns pink-white.
const LAMP = "#a3278c";
const flash = (x, y, z, peak, dur) => K.flash(x, y, z, peak * 0.7, dur, LAMP);
const glow = (x, y, z, i) => K.glow(x, y, z, i * 0.8, LAMP);
const splinters = (x, y, z, n, dx, dz, spd = 6, cone = 0.7) => K.P.emit(x, y, z, { n, spd, dx, dz, cone, up: 0.5, vy: 1.2, col: BONE_RGB, col2: K.P1, life: 0.32, size: 0.18, drag: 3, grav: 7 });
const motes = (x, y, z, n, spd = 1.5, life = 0.45) => K.P.emit(x, y, z, { n, spd, vy: 0.6, col: K.WHITE, col2: K.P1, life, size: 0.2, drag: 2.5 });
function glint(p, dir, big = false) {
  K.flare(p.x, p.y, p.z, big ? 1.9 : 1.0, big ? 0.16 : 0.1);
  splinters(p.x, p.y, p.z, big ? 14 : 5, -dir.x, -dir.z, big ? 6 : 4, 1.1);
  motes(p.x, p.y, p.z, big ? 10 : 3, big ? 3 : 1.6);
  if (big) flash(p.x, p.y, p.z, 45, 0.25);
}
function stunMotes(f) { const a = K.time * 7; for (const q of [a, a + TAU / 3, a + 2 * TAU / 3]) K.P.emit(f.x + Math.cos(q) * 0.4, 2.15, f.z + Math.sin(q) * 0.4, { spd: 0, col: K.WHITE, col2: K.P0, life: 0.12, size: 0.2 }); }

// Directions on a sphere (Fibonacci), from the top down to y = minY.
const fib = (n, minY = -1) => { const out = []; for (let i = 0; i < n; i++) { const y = 1 - ((i + 0.5) / n) * (1 - minY), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996; out.push(V(Math.cos(a) * r, y, Math.sin(a) * r)); } return out; };
const BALL_DIRS = fib(38, -0.55);
const HOG_DIRS = fib(24, -0.25);
const _c = V(), _e = V();
// Spikes standing out of a ball: local dirs turned by quat, from `base` m out of the centre, `len` long.
function spikes(qs, center, quat, dirs, base, len, r, lay) {
  for (const d of dirs) {
    _c.copy(d); if (lay) lay(_c, d); _c.applyQuaternion(quat).normalize();
    _e.copy(d).applyQuaternion(quat).multiplyScalar(base).add(center).addScaledVector(_c, len / 2);
    qs.quill(_e, _c, len, r);
  }
}
const ballMesh = (r, c) => new THREE.Mesh(new THREE.SphereGeometry(r, 22, 16), K.stdMat(c, { roughness: 0.95 }));
// The Hoglet stand-in: a tawny little body with a pale snout; its spikes are drawn by the take's quill set.
function hogletMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 12), K.stdMat("#8a6239", { roughness: 0.95 })); body.position.y = 0.42;
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), K.stdMat("#c9b48a")); snout.position.set(0, 0.38, 0.4);
  g.add(body, snout); g.body = body; g.snout = snout; return g;
}
// Curl 0 (walking: spikes laid back along the body) .. 1 (a spiked ball).
function hogletPose(hog, curl) {
  hog.body.scale.set(1, 0.85 + 0.15 * curl, 1.2 - 0.2 * curl); hog.snout.position.set(0, 0.38, 0.4 - 0.32 * curl); hog.snout.scale.setScalar(1 - 0.7 * curl);
}
const _lay = V(0, 0.45, -1.3);
function hogletSpikes(qs, hog, quat, curl, len = 0.42) {
  const c = _a.set(hog.position.x, hog.position.y + 0.42, hog.position.z);
  spikes(qs, c.clone(), quat, HOG_DIRS, 0.3, len * (0.75 + 0.25 * curl), 0.045, (v, d) => { if (curl < 1) v.lerp(_b.copy(d).add(_lay).normalize(), 1 - curl); });
}

// ---------- floor and wall shaders of his own ----------
const { PALU, NOISE, LOCAL_VERT, END } = K.GLSL;
const OUT = `gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.25)*smoothstep(0.02,0.2,v),1.0);`;
// The guarded arc of a bristle stance (unit disc, local +z the back): thin radial quill-strokes and a rim, the arc
// closing toward its middle as the stance runs out (uK 1..0). uArc = PI and uK > 1 make a full ring (the Hoglet's cover).
const ARC_FRAG = `uniform float uA,uArc,uK,uSp,uIn,uSeed,uTime; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a=atan(p.x,p.y);
  float edge=uArc*uK; float inA=1.0-smoothstep(edge-0.12,edge+0.01,abs(a));
  float band=smoothstep(uIn,uIn+0.3,r)*(1.0-smoothstep(0.88,0.99,r));
  float rim=exp(-pow((r-0.93)*26.0,2.0));
  float f=a/uArc*uSp*0.5; float sp=abs(fract(f+0.5)-0.5)*2.0;
  float len=0.72+0.2*hash(vec3(floor(f+0.5),uSeed,1.0));
  float stroke=exp(-sp*sp*22.0/max(r,0.2))*smoothstep(uIn,uIn+0.2,r)*(1.0-smoothstep(len-0.12,len,r));
  float v=(band*0.16+rim*0.55+stroke*0.5)*inA*uA;
  ${OUT}
  ${END}`;
const arcMesh = (R, half, { sp = 12, inner = 0.3, full = false } = {}) => {
  const m = K.floorMesh(ARC_FRAG, 1, { uA: { value: 0 }, uArc: { value: full ? Math.PI : half }, uK: { value: full ? 1.3 : 1 }, uSp: { value: sp }, uIn: { value: inner } });
  m.scale.setScalar(R); return K.under(m, 0.5);
};
// Quill Rain's warning (unit disc): a rim and a venom stain that build up, and landing spots lighting one by one;
// uLand: the flash of the volley landing.
const RAIN_FRAG = `uniform float uA,uK,uLand,uR,uSeed,uTime; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float disc=1.0-smoothstep(0.93,1.0,r);
  float rim=exp(-pow((r-0.965)*30.0,2.0))*(0.3+0.7*uK);
  float stain=(0.35+0.65*fbm(vec3(p*uR*0.8,uSeed)))*disc*uK*uK*0.32;
  vec2 q=p*uR*1.5; vec2 c=floor(q); vec2 f=fract(q)-0.5; float h=hash(vec3(c,uSeed));
  vec2 o=vec2(hash(vec3(c,uSeed+3.1)),hash(vec3(c,uSeed+7.7)))-0.5; float d=length(f-o*0.55);
  float spot=exp(-d*d*70.0)*smoothstep(h*0.85,h*0.85+0.12,uK)*disc;
  float v=(rim*0.6+stain+spot*0.75)*uA+uLand*disc*(0.45+0.4*fbm(vec3(p*3.0,uSeed+2.0)));
  ${OUT}
  ${END}`;
// Quillburst's floor: uN streaks along the quills' lines, the front at uK of the radius, a tail of 2.5 m behind it.
const STAR_FRAG = `uniform float uA,uK,uN,uR,uSeed,uTime; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float s=length(p); float a=atan(p.x,p.y);
  float f=a/6.2831853*uN; float dm=abs(fract(f+0.5)-0.5)*6.2831853/uN*s*uR;
  float line=exp(-dm*dm*130.0); float dd=uK-s;
  float tail=dd<0.0?exp(-dd*dd*uR*uR*12.0):exp(-dd*uR/2.5);
  float v=line*tail*smoothstep(0.05,0.1,s)*uA+exp(-s*s*uR*uR*0.8)*uA*0.25*(1.0-uK);
  ${OUT}
  ${END}`;
// Venom veins in a wall where a quill is nailed: radial cracks from the puncture, a hot point.
const CRACK_FRAG = `uniform float uA,uSeed; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ vec2 p=(vUv-0.5)*vec2(1.3,1.0); float r=length(p)*2.0; float a=atan(p.y,p.x); float n=fbm(vec3(a*2.2,r*1.3,uSeed));
  float c=(1.0-smoothstep(0.0,0.045+0.03*r,abs(n-0.5)))*smoothstep(1.0,0.15,r); float v=(c*1.2+exp(-r*r*12.0)*0.8)*uA;
  gl_FragColor=vec4(palCol(v*1.2)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
function wallRig(z, w = 5) {
  const wall = K.hold(new THREE.Mesh(K.blockGeo(w, 1.8, 0.7, 3), K.stdMat("#8f877a"))); wall.position.set(0, 0.9, z);
  const crack = K.hold(new THREE.Mesh(new THREE.PlaneGeometry(3.0, 2.0), K.mat(LOCAL_VERT, CRACK_FRAG, { uA: { value: 0 } })));
  crack.position.set(0, 1.1, z + 0.47); crack.renderOrder = 3;
  return { wall, crack, face: z + 0.35 };
}
// A slam into stone: the quill nailed, the wall veined with venom, chips and dust.
function slam(rig, p, dir) {
  rig.crack.position.set(p.x, p.y, rig.face + 0.12); rig.crack.material.uniforms.uA.value = 1.5;
  flash(p.x, p.y, p.z + 0.6, 55, 0.3); K.flare(p.x, p.y, p.z + 0.2, 2.4, 0.18);
  splinters(p.x, p.y, p.z + 0.3, 16, -dir.x, -dir.z, 6, 1.4);
  K.debris(p.x, rig.face + 0.3, 6, { mat: K.stdMat("#8f877a"), size: [0.07, 0.15], up: [3, 6], speed: [2, 5], trail: false });
  K.dustRing(p.x, rig.face + 0.4, 0.4, 5, { op: 0.25, speed: 1.6 });
}

K.kit("quill", {
  name: "Quill", body: "#5b3f29",
  pal: { hot: "#ffe2f6", main: "#e455c8", deep: "#7a1a68", dark: "#1e1712" },
  note: "Язык Квилла — иглы. Это предметы, а не свет: костяное древко, освещённое сценой, тёмный железный поясок и светящийся маджента-кончик; за каждой иглой — тонкий след ядовитого света. Остро, быстро, много. Попадание — блик яда, костяные щепки и маджента-искры, не огонь и не взрыв. На полу — тонкие дуги и штрихи. Все иглы кита — один общий меш с инстансами: 16 или 100 игл стоят три вызова отрисовки.",
  takes: {
    spray: {
      name: "Quill Spray", short: "Quill Spray", slot: "ЛКМ", key: "ЛКМ · основная атака", how: "code", loop: 1.5,
      now: "Пять игл-моделей (костяной корень, тёмный поясок, длинный маджента-кончик) с короткой дымкой частиц; у лапы — вспышка частиц, на попадании — общие искры.",
      neu: "Замах 0,3 с: у лапы набирается маджента-блик и капает яд. Выстрел — веер из пяти игл по 9°, у каждой тонкий ядовитый след ~1,4 м; на полу — короткие штрихи веера. Попавшие иглы дают блик и костяные щепки; одна игла за веер остаётся торчать во враге (стак Quills, видно, как их становится больше). Промахи гаснут на 7 м. Два веера за цикл: на 5,6 м попадают три из пяти.",
      time: "Замах 0,3 с · 22 м/с · 7 м · 5 игл через 9° · КД 0,45 с",
      parts: "игла (инстансы) + инстансный след, gust (пол), блик, щепки", cost: "Дёшево: 3 вызова на все иглы, один плоский шейдер на выстрел, частицы.",
      summary: "Веер из пяти костяных игл с ядовитыми следами; попавшая остаётся торчать во враге.",
      init() { this.qs = quillSet(24); this.restart(); },
      restart() { K.foe.position.set(0, 0, -0.4); this.shots = []; this.stuck = []; },
      frame(t, dt, ev) {
        const h = K.hero, qs = this.qs, f = h.rotation.y; qs.begin();
        for (const at of [0.3, 0.95]) {
          const hand = K.hand(h, 1.15);
          if (t >= at - 0.3 && t < at) {
            const k = (t - (at - 0.3)) / 0.3;
            for (let i = -1; i <= 1; i++) { const d = V(Math.sin(f + i * 0.22) * 0.8, 0.35 - 0.25 * k, Math.cos(f + i * 0.22) * 0.8).normalize(); qs.quill(hand.clone().addScaledVector(d, 0.1 - 0.12 * k), d, 0.6, 0.05); }
            glow(hand.x, hand.y, hand.z, 7 * k);
            if (dt > 0 && Math.random() < 0.5) K.P.emit(hand.x, hand.y, hand.z, { spd: 0.3, vy: -0.8, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.12 + 0.1 * k, grav: 4, jit: 0.2 });
          }
          if (ev(at)) {
            K.flare(hand.x, hand.y, hand.z, 1.0, 0.1); flash(hand.x, hand.y, hand.z, 30, 0.18);
            K.gust(h.position.x, h.position.z, f, { r: 2.4, arc: 0.4, dur: 0.22, len: 0.3, a: 0.5, under: 0.4 });
            const foeC = K.foe.position; let stuck = false;
            const order = [2, 1, 3, 0, 4];
            for (const i of order) {
              const dir = fanDir(f, i, 5, FAN), hd = hitDist(hand, dir, foeC, 0.75), hit = hd !== null && hd < SHORT.range;
              this.shots.push(shot({ p0: hand.clone(), dir, t0: at, stop: hit ? hd : SHORT.range, hit, onEnd: (s, p) => {
                if (!s.hit) { motes(p.x, p.y, p.z, 2, 0.6, 0.25); return; }
                glint(p, dir); K.hop(0.08);
                if (!stuck && this.stuck.length < 5) { stuck = true; this.stuck.push({ fig: K.foe, off: p.clone().sub(K.foe.position).addScaledVector(dir, 0.12), dir, len: 0.6, r: 0.055 }); }
              } }));
            }
          }
        }
        drawShots(this.shots, t, qs); drawStuck(this.stuck, t, qs); qs.end();
      },
    },
    long: {
      name: "Long Quill", short: "Long Quill", slot: "ПКМ", key: "ПКМ · дальний бросок", how: "code", loop: 2.7,
      cam: { pos: [6.8, 6.4, 5.6], look: [0, 0.9, -1.8] },
      now: "Тяжёлая игла-модель с дымкой; при слэме — маджента-вспышка (больше с каждым стаком) и надпись «quills ×N».",
      neu: "Замах 0,4 с: длинная игла отведена назад над лапой, кончик разгорается, с него капает яд. Бросок — толстая игла 1,5 м с ядовитым следом ~2,6 м. Попадание: игла входит в грудь, враг отлетает (3 м) и прибивается к стене — кончик выходит из спины и входит в камень: по стене расходятся светящиеся маджента-жилы, крошка и пыль, оглушение 1 с. Три иглы, торчавшие во враге с прошлых попаданий, вспыхивают и уходят внутрь («забиты»).",
      time: "Замах 0,4 с · 22 м/с · 11 м · отбрасывание 3 м · в стену: оглушение 1 с",
      parts: "игла + след (инстансы), жилы на стене (свой шейдер), блики, обломки, волна", cost: "Дёшево: 3 вызова на иглы, одна плоскость на стене.",
      summary: "Толстая игла с ядовитым следом прибивает врага к стене: маджента-жилы в камне, торчащие иглы забиваются внутрь.",
      init() { this.qs = quillSet(10, { tw: 0.13 }); this.rig = wallRig(-5.6); this.restart(); },
      restart() {
        K.foe.position.set(0, 0, -2.8); this.rig.crack.material.uniforms.uA.value = 0; this.shots = []; this.nail = null; this.slamT = this.hitT = undefined; this.stun = 0;
        this.barbs = [[0.2, 1.3, 0.24, -0.3], [-0.24, 1.0, 0.26, 0.35], [0.06, 1.55, 0.22, 0.05]].map(([x, y, z, s]) => ({ fig: K.foe, off: V(x, y, z), dir: V(s, -0.15, -1).normalize(), len: 0.55, r: 0.055 }));
      },
      frame(t, dt, ev) {
        const h = K.hero, qs = this.qs, cast = 0.4, hand = K.hand(h, 1.2), dir = V(0, 0, -1); qs.begin();
        if (t < cast) {
          const k = t / cast, tip = hand.clone().add(V(0.1, 0.45 + 0.1 * k, 0.1 + 0.35 * easeOut(k)));
          qs.quill(tip.clone().addScaledVector(dir, -0.75), dir, 1.5, 0.11);
          glow(tip.x, tip.y, tip.z, 10 * k);
          if (dt > 0 && Math.random() < 0.3 + 0.5 * k) K.P.emit(tip.x, tip.y, tip.z, { spd: 0.2, vy: -0.6, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.14 + 0.1 * k, grav: 5 });
        }
        if (ev(cast)) {
          K.flare(hand.x, hand.y, hand.z, 1.4, 0.12); flash(hand.x, hand.y, hand.z, 50, 0.22);
          const p0 = V(hand.x, 1.2, hand.z), hd = hitDist(p0, dir, K.foe.position, 0.45);
          this.hitT = cast + hd / LONG.sp; this.slamT = this.hitT + 0.13;
          this.shots.push(shot({ ...LONG, p0, dir, t0: cast, stop: hd, hit: true, onEnd: (s, p) => {
            glint(p, dir, true); K.hop(0.12); K.pushDir(dir, 2.0, 0.13);
            this.nail = { off: p.clone().sub(K.foe.position), drive: 0 };
          } }));
        }
        if (this.slamT !== undefined && this.nail && ev(this.slamT)) {
          const f = K.foe.position, p = V(f.x + this.nail.off.x, 1.2, this.rig.face);
          slam(this.rig, p, dir); this.nail.driveT = t; this.stun = 1;
          K.wave(f.x, f.z, 0.4, 1.6, 0.3, 0.18, 0.7);
          for (const b of this.barbs) { b.t1 = t + 0.05; b.fade = 0.12; const q = K.foe.position.clone().add(b.off); K.flare(q.x, q.y, q.z + 0.1, 1.2, 0.18); motes(q.x, q.y, q.z, 5, 2); }
        }
        if (this.nail && this.nail.driveT !== undefined) this.nail.drive = Math.min(1, (t - this.nail.driveT) / 0.06);
        if (this.nail && t < this.slamT + 1.3) {
          const k = t > this.slamT + 1.15 ? (t - this.slamT - 1.15) / 0.15 : 0;
          const tip = K.foe.position.clone().add(this.nail.off); tip.z += Math.min(0, this.rig.face - 0.15 - tip.z) * this.nail.drive;
          qs.quill(tip.addScaledVector(dir, -0.75 + 1.4 * k), dir, 1.5, 0.11);
        }
        const cu = this.rig.crack.material.uniforms; if (this.slamT !== undefined && t > this.slamT) cu.uA.value = Math.max(0, 1.5 * (1 - (t - this.slamT - 0.1) / 1.0));
        if (this.stun > 0 && dt > 0) { this.stun -= dt; stunMotes(K.foe.position); }
        drawShots(this.shots, t, qs); drawStuck(this.barbs, t, qs); qs.end();
      },
    },
    tumble: {
      name: "Tumble", short: "Tumble", slot: "Пробел", key: "Пробел · рывок", how: "code", loop: 2.7, wide: true,
      now: "Волна и пыль на старте, модель кувыркается вдоль пути (путь — телеграф команды), пыль в конце; Хоглет вылетает моделью без следа.",
      neu: "Раскрутка 0,6 с: Квилл сворачивается в шар, иглы встают венцом, шар крутится всё быстрее; с кончиков по касательной срываются маджента-искры, под ним закручивается тонкий ядовитый вихрь, вокруг — бледная оболочка защиты (−50%). Перекат 8 м за 0,4 с: шар катится, за ним на полу остаётся мягкая ядовитая полоса, остывающая за 0,6 с. Влетает в свернувшегося Хоглета — вспышка, и Хоглет уходит вперёд шипастым шаром (24 м/с) с маджента-лентой; удар по врагу — блик, щепки, отбрасывание 3,5 м.",
      time: "Раскрутка 0,6 с · 8 м за 0,4 с · защита 50% · Хоглет 8 м, 24 м/с, отбрасывание 3,5 м",
      parts: "шар + 38 игл (инстансы), vortex, shell, line (пол), лента за Хоглетом, искры", cost: "Средне-дёшево: 3 вызова на иглы, один вихрь, одна полоса, одна оболочка, одна лента.",
      summary: "Шар с венцом игл раскручивается и катится по ядовитой полосе; сбивает Хоглета, тот улетает шипастым шаром.",
      init() {
        this.qs = quillSet(70, { tw: 0.13 }); this.ball = K.hold(ballMesh(0.55, "#5b3f29")); this.hog = K.hold(hogletMesh());
        this.trail = K.hold(K.ribbon(0.55, 0.6, 0.85, { rough: 0.45, headSoft: 0.5 }));
        this.path = K.hold(K.under(K.line(8, 0.5, { style: 1 }), 0.5)); this.path.position.set(0, 0.04, 4); this.path.rotation.y = Math.PI;
        this.swirl = K.hold(K.under(K.vortex(1.5, { arms: 3, twist: 1.6, spin: 7, eye: 0.3 }), 0.35));
        this.guard = K.hold(K.shell(1.0, { lick: 0, cells: 0, rise: 0 }));
        this.restart();
      },
      restart() { this.ballQ = new THREE.Quaternion(); this.hogQ = new THREE.Quaternion(); K.foe.position.set(0, 0, -6); },
      frame(t, dt, ev) {
        const qs = this.qs, spin0 = 0.25, roll0 = 0.85, roll1 = 1.25, A = K.HOME, R = 0.55; qs.begin();
        const curl = t >= spin0 && t < roll1 + 0.06;
        const bz = t < roll0 ? A.z : A.z - 20 * Math.min(t - roll0, 0.4);
        const bc = V(0, 0.62, bz);
        K.hero.visible = !curl; this.ball.visible = curl;
        if (t >= roll1) K.hero.position.set(0, 0, A.z - 8);
        const k = clamp01((t - spin0) / 0.6);
        if (curl) {
          if (t < roll0) this.ballQ.premultiply(_q.setFromAxisAngle(K.V(0, 1, 0), (4 + 24 * k * k) * dt));
          else this.ballQ.premultiply(_q.setFromAxisAngle(K.V(-1, 0, 0), (20 / R) * dt));
          this.ball.position.copy(bc); this.ball.quaternion.copy(this.ballQ);
          const grow = easeOut(clamp01((t - spin0) / 0.25));
          spikes(qs, bc, this.ballQ, BALL_DIRS, 0.42, 0.75 * grow, 0.06);
          if (dt > 0 && t < roll0) for (let i = 0; i < 2; i++) { const a = rand(0, TAU), x = Math.cos(a) * 1.1, z = Math.sin(a) * 1.1; K.P.emit(bc.x + x, rand(0.3, 1.1), bc.z + z, { spd: 3 + 5 * k, dx: -Math.sin(a), dz: Math.cos(a), cone: 0.1, col: K.WHITE, col2: K.P1, life: 0.25, size: 0.14, drag: 3 }); }
          glow(bc.x, 1, bc.z, 4 + 8 * k);
        }
        // Guard: a pale shell around the ball, spin and roll.
        this.guard.visible = curl; this.guard.position.copy(bc);
        this.guard.material.uniforms.uA.value = curl ? (t < roll0 ? 0.14 * easeOut(k) : 0.24) * (t > roll1 ? 1 - (t - roll1) / 0.06 : 1) : 0;
        const sw = this.swirl.material.uniforms; this.swirl.position.set(0, 0.04, A.z); this.swirl.visible = t >= spin0 && t < roll0 + 0.25;
        sw.uA.value = t < roll0 ? 0.32 * k : 0.32 * (1 - (t - roll0) / 0.25);
        if (ev(roll0)) { K.wave(0, A.z, 0.4, 1.8, 0.3, 0.2, 0.8); K.dustRing(0, A.z, 0.6, 7, { op: 0.28, speed: 2.5 }); flash(0, 0.8, A.z, 30, 0.2); }
        // The path: a soft venom streak revealed under the roll, then cooling.
        const pu = this.path.material.uniforms; this.path.visible = t >= roll0 && t < roll1 + 0.7;
        pu.uK.value = clamp01((A.z - bz) / 8); pu.uCool.value = t > roll1 ? clamp01((t - roll1) / 0.6) : 0; pu.uA.value = 0.24 * (1 - pu.uCool.value);
        if (t >= roll0 && t < roll1 && dt > 0) { K.P.emit(0, 0.1, bz + 0.4, { n: 2, spd: 2, up: 0.6, col: BONE_RGB, col2: K.P1, life: 0.3, size: 0.14, jit: 0.5 }); if (Math.random() < 0.3) K.smoke(rand(-0.3, 0.3), 0.3, bz + 0.5, V(0, 0.6, 1), 0.6, 0.4, 1, 0.22, "#c4b49a"); }
        if (ev(roll1)) { K.dustRing(0, A.z - 8, 0.5, 6, { op: 0.25, speed: 2 }); }
        // The Hoglet, curled as cover in the path; knocked on by the roll.
        const hog = this.hog, launch = roll0 + (A.z - (1.6 + 0.4 + R)) / 20, sp = 24, stopZ = K.FOE.z + 0.45 + 0.4, hitT = launch + (1.6 - stopZ) / sp;
        hogletPose(hog, 1);
        let hz = 1.6; if (t >= launch) hz = t < hitT ? 1.6 - sp * (t - launch) : stopZ + 0.35 * easeOut((t - hitT) / 0.25);
        hog.position.set(0, 0, hz); hog.rotation.y = Math.PI;
        if (t >= launch && t < hitT) this.hogQ.premultiply(_q.setFromAxisAngle(K.V(-1, 0, 0), (sp / 0.4) * dt));
        hog.body.quaternion.copy(this.hogQ);
        hogletSpikes(qs, hog, this.hogQ, 1, 0.45);
        this.trail.visible = t >= launch && t < hitT + 0.2;
        if (this.trail.visible) { const d = Math.min(t, hitT) - launch; K.aim(this.trail, V(0, 0.45, hz), V(0, 0, -1), Math.min(d * sp, 3), d * sp); this.trail.material.uniforms.uFade.value = t < hitT ? 1 : 1 - (t - hitT) / 0.2; if (dt > 0 && t < hitT) splinters(0, 0.45, hz, 1, 0, 1, 2, 1); }
        if (ev(launch)) { const p = V(0, 0.6, 1.6 + 0.4); K.flare(p.x, p.y, p.z, 1.8, 0.14); flash(p.x, p.y, p.z, 50, 0.22); K.wave(0, 1.6, 0.3, 1.3, 0.25, 0.16, 0.7); splinters(p.x, p.y, p.z, 10, 0, -1, 6, 0.8); }
        if (ev(hitT)) { const f = K.foe.position, p = V(f.x, 0.8, f.z + 0.4); glint(p, V(0, 0, -1), true); K.wave(f.x, f.z, 0.3, 1.5, 0.3, 0.18, 0.8); K.pushDir(V(0, 0, -1), 3.5, 0.25); K.hop(0.25); }
        qs.end();
      },
    },
    bristle: {
      name: "Bristle · Barbed Bristle", short: "Bristle", slot: "Q", key: "Q (Shift — EX)", how: "code", loop: 2.5,
      now: "Конус цвета кости на полу и 14 частиц по дуге; иглы на модели встают; ответ — облачко частиц и обычные иглы-модели.",
      neu: "Квилл разворачивается спиной к курсору, на спине встают костяные иглы. На полу — дуга охраны (±75°, 2,4 м): тонкие штрихи-иглы и кромка, дуга сжимается к середине, пока идут 1,5 с. Удар в спину: блик на иглах, короткое кольцо, дуга вспыхивает — и в ответ веер из пяти коротких игл к атакующему (не чаще 0,3 с). Каждый второй цикл — EX Barbed Bristle: иглы на спине длиннее, дуга гуще, а ответ — длинная игла на 11 м (раз в 0,6 с), которая достаёт стрелка на 10 м и отбрасывает его на 3 м.",
      time: "Каст 0,3 с · стойка 1,5 с · ±75° · −50% урона со спины · ответ: веер раз в 0,3 с / EX: длинная игла раз в 0,6 с",
      parts: "иглы на спине и ответ (инстансы), своя дуга на полу (штрихи), волна, блики", cost: "Дёшево: 3 вызова на иглы, один плоский шейдер.",
      summary: "Иглы встают на спине, дуга охраны на полу; удар со спины — веер в ответ, в EX — длинная игла на 11 м.",
      init() { this.qs = quillSet(40); this.arcs = [K.hold(arcMesh(2.4, 75 * DEG, { sp: 12 })), K.hold(arcMesh(2.4, 75 * DEG, { sp: 20, inner: 0.22 }))]; this.n = 0; this.restart(); },
      restart() {
        this.n++; this.ex = this.n % 2 === 0; this.shots = []; this.stuck = []; this.boost = 0;
        K.foe.position.set(0, 0, this.ex ? -6 : -2);
        // Enemy shots at his back: when they land.
        this.incoming = (this.ex ? [0.8] : [0.75, 1.15]).map((hitT) => ({ hitT, from: V(0, 1.15, K.foe.position.z + 0.5), to: V(0, 1.15, K.HOME.z - 0.55), sp: 18 }));
      },
      frame(t, dt, ev) {
        const h = K.hero, qs = this.qs, cast = 0.3, end = cast + 1.5, ex = this.ex; qs.begin();
        const turn = t < cast ? easeOut(t / cast) : t < end ? 1 : 1 - easeOut((t - end) / 0.25);
        h.rotation.y = Math.PI * (1 - turn);
        // The raised quills: three rows across the back (turned to -z), rising from flat to standing out.
        const up = t < cast ? easeOut3(t / cast) : t < end ? 1 : 1 - clamp01((t - end) / 0.2);
        if (up > 0.01) {
          const rows = [[7, 0.15, 0.85], [6, 0.55, 1.2], [4, 0.95, 1.5]], L = ex ? 0.95 : 0.72, r = ex ? 0.06 : 0.05;
          for (const [n, e, y] of rows) for (let i = 0; i < n; i++) {
            const A = Math.PI + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * 70 * DEG);
            const raised = V(Math.sin(A) * Math.cos(e), Math.sin(e), Math.cos(A) * Math.cos(e)), flat = V(Math.sin(A) * 0.25, -1, Math.cos(A) * 0.25).normalize();
            const d = flat.lerp(raised, up).normalize(), base = V(h.position.x + Math.sin(A) * 0.34, y, h.position.z + Math.cos(A) * 0.34);
            qs.quill(base.addScaledVector(d, L * (0.3 + 0.7 * up) / 2), d, L * (0.3 + 0.7 * up), r);
          }
        }
        // The guarded arc on the floor.
        this.boost = Math.max(0, this.boost - dt * 4);
        this.arcs.forEach((m, i) => {
          const on = i === (ex ? 1 : 0); m.visible = on && t > 0.05 && t < end + 0.25; m.position.set(h.position.x, 0.04, h.position.z); m.rotation.y = Math.PI;
          const u = m.material.uniforms; u.uK.value = t < cast ? 1 : t < end ? 1 - 0.85 * (t - cast) / 1.5 : 0.15;
          u.uA.value = (t < cast ? easeOut(t / cast) : t < end ? 1 : 1 - (t - end) / 0.25) * (ex ? 0.62 : 0.48) + this.boost;
        });
        if (ev(cast)) { K.wave(h.position.x, h.position.z, 0.4, 1.3, 0.25, 0.15, 0.6); motes(h.position.x, 1.3, h.position.z - 0.4, 6, 1.5); }
        if (t > cast && t < end) glow(h.position.x, 1.4, h.position.z - 0.7, ex ? 7 : 5);
        // Enemy shots in, answered from the back.
        for (const s of this.incoming) {
          const L = s.from.distanceTo(s.to), t0 = s.hitT - L / s.sp, d = (t - t0) * s.sp;
          if (d >= 0 && d < L && dt > 0) { const p = s.from.clone().lerp(s.to, d / L); K.P.emit(p.x, p.y, p.z, { n: 2, spd: 0.2, col: NEUTRAL, col2: NEUTRAL2, life: 0.16, size: 0.26 }); }
          if (ev(s.hitT)) {
            const back = s.to.clone(); K.flare(back.x, back.y, back.z, 1.6, 0.14); flash(back.x, back.y, back.z, 40, 0.2);
            splinters(back.x, back.y, back.z, 6, 0, -1, 3, 1.5); K.wave(h.position.x, h.position.z, 0.6, 1.6, 0.22, 0.14, 0.6); this.boost = 0.4;
            const p0 = V(0, 1.15, h.position.z - 0.65), foe = K.foe.position;
            if (!ex) {
              let stuck = false;
              for (const i of [2, 1, 3, 0, 4]) {
                const dir = fanDir(Math.PI, i, 5, FAN), hd = hitDist(p0, dir, foe, 0.5), hit = hd !== null && hd < SHORT.range;
                this.shots.push(shot({ p0: p0.clone(), dir, t0: s.hitT + 0.03, stop: hit ? hd : SHORT.range, hit, onEnd: (q, p) => { if (!q.hit) return; glint(p, dir); K.hop(0.06); if (!stuck) { stuck = true; this.stuck.push({ fig: K.foe, off: p.clone().sub(K.foe.position).addScaledVector(dir, 0.12), dir, len: 0.6, r: 0.055 }); } } }));
              }
            } else {
              const dir = V(0, 0, -1), hd = hitDist(p0, dir, foe, 0.3);
              K.flare(p0.x, p0.y, p0.z, 1.4, 0.12);
              this.shots.push(shot({ ...LONG, p0, dir, t0: s.hitT + 0.03, stop: hd, hit: true, onEnd: (q, p) => { glint(p, dir, true); K.hop(0.15); K.pushDir(dir, 3, 0.2); this.stuck.push({ fig: K.foe, off: p.clone().sub(K.foe.position).addScaledVector(dir, 0.2), dir, len: 1.0, r: 0.09 }); } }));
            }
          }
        }
        drawShots(this.shots, t, qs); drawStuck(this.stuck, t, qs); qs.end();
      },
    },
    rain: {
      name: "Quill Rain", short: "Quill Rain", slot: "E", key: "E · контроль", how: "code", loop: 2.9,
      cam: { pos: [0, 9.2, 9.0], look: [0, 1.0, -0.8] },
      now: "Маркер команды; во второй половине задержки на круг падают штрихи-частицы; удар — волна и костяные частицы.",
      neu: "Квилл поворачивается спиной и выстреливает вверх сноп из 12 игл с ядовитыми следами. На круге 2,2 м предупреждение 0,9 с, которое нарастает: кромка разгорается, проступает пятно яда, одна за другой загораются точки, куда лягут иглы, к центру сходятся кольца всё чаще. С середины задержки падают первые иглы и втыкаются в пол; в конце — залп из 24 игл: волна, вспышка, щепки. Вокруг ног врага шесть игл встают клеткой и маджента-кольцо корня (1 с), потом иглы уходят в пол.",
      time: "Каст 0,35 с · до 6,5 м · круг 2,2 м · задержка 0,9 с · корень 1 с",
      parts: "иглы вверх и вниз + следы (инстансы), свой пол-шейдер предупреждения, кольца, runes (корень); маркер команды в игре лежит под ним, в превью скрыт", cost: "Дёшево: 3 вызова на ~50 игл, один плоский шейдер, кольца.",
      summary: "Сноп игл вверх; нарастающее предупреждение (кромка, пятно, точки, кольца к центру); залп игл втыкается в пол, клетка корня.",
      init() {
        this.C = V(0, 0, -1.4); this.qs = quillSet(70, { tw: 0.11, tgain: 0.9 });
        this.zone = K.hold(K.under(K.floorMesh(RAIN_FRAG, 1, { uA: { value: 0 }, uK: { value: 0 }, uLand: { value: 0 }, uR: { value: 2.2 } }), 0.45));
        this.zone.scale.setScalar(2.2); this.zone.position.set(this.C.x, 0.045, this.C.z);
        this.root = K.hold(K.runes(0.95, { n: 8 }));
        this.restart();
      },
      restart() {
        const C = this.C, cast = 0.35, land = cast + 0.9;
        K.foe.position.set(0.5, 0, -1.8); this.shots = []; this.stuck = [];
        const back = V(0, 1.55, K.HOME.z - 0.3);
        for (let i = 0; i < 12; i++) { const dir = V(rand(-0.28, 0.28), 1, rand(-0.5, -0.15)).normalize(); this.shots.push(shot({ p0: back.clone().add(V(rand(-0.2, 0.2), 0, rand(-0.1, 0.1))), dir, sp: 28, t0: cast + i * 0.012, stop: 9, tl: 1.8, hit: false })); }
        const fall = (L, tl, dir) => {
          const top = 7, sp = 30, stop = top / -dir.y + 0.18;
          const p0 = L.clone().addScaledVector(dir, -top / -dir.y);
          this.shots.push(shot({ p0, dir, sp, t0: tl - (top / -dir.y) / sp, stop, tl: 1.6, hit: true, onEnd: (s, p) => {
            this.stuck.push({ p, dir, len: 0.75, r: 0.06, t1: land + 1.0 + rand(0, 0.2), fade: 0.3 });
            if (Math.random() < 0.4) K.P.emit(p.x, 0.15, p.z, { n: 1, spd: 1.5, up: 0.8, col: K.P0, col2: K.P1, life: 0.22, size: 0.1 });
          } }));
        };
        const inCircle = (r = 2.0) => { const a = rand(0, TAU), q = Math.sqrt(Math.random()) * r; return V(C.x + Math.cos(a) * q, 0, C.z + Math.sin(a) * q); };
        const lean = () => V(rand(-0.16, 0.16), -1, rand(-0.05, 0.22)).normalize();
        for (let i = 0; i < 8; i++) fall(inCircle(), cast + 0.9 * 0.45 + 0.9 * 0.5 * (i / 8) ** 0.7, lean());
        for (let i = 0; i < 24; i++) { const L = inCircle(); if (L.distanceTo(K.foe.position) < 0.8) continue; fall(L, land + rand(-0.05, 0.02), lean()); }
        // The cage: six quills around the foe's feet, leaning in.
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3, f = K.foe.position, L = V(f.x + Math.cos(a) * 0.62, 0, f.z + Math.sin(a) * 0.62); fall(L, land + rand(-0.02, 0.01), V(Math.cos(a) * 0.35, -1, Math.sin(a) * 0.35).normalize()); }
      },
      frame(t, dt, ev) {
        const h = K.hero, qs = this.qs, C = this.C, cast = 0.35, land = cast + 0.9; qs.begin();
        // He turns his back to the circle to fire up, and comes round again.
        const turn = t < cast ? easeOut(t / cast) : t < 0.7 ? 1 : 1 - easeOut((t - 0.7) / 0.25);
        h.rotation.y = Math.PI * (1 - turn);
        if (t < cast) { const b = V(0, 1.5, h.position.z - 0.3); glow(b.x, b.y, b.z, 6 * t / cast); }
        if (ev(cast)) { const b = V(0, 1.6, h.position.z - 0.3); K.flare(b.x, b.y, b.z, 1.5, 0.14); flash(b.x, b.y, b.z, 40, 0.2); K.wave(h.position.x, h.position.z, 0.3, 1.2, 0.25, 0.15, 0.55); splinters(b.x, b.y, b.z, 8, 0, 0.2, 3, 1.5); }
        // The warning, building up through the delay.
        const k = clamp01((t - cast) / 0.9), u = this.zone.material.uniforms, warn = t >= cast && t < land;
        this.zone.visible = t >= cast && t < land + 0.6;
        u.uK.value = k; u.uA.value = t < land ? 0.5 : 0.5 * (1 - (t - land) / 0.6); u.uLand.value = t < land ? 0 : 0.08 * Math.max(0, 1 - (t - land) / 0.3) ** 2;
        [0, 0.33, 0.57, 0.73, 0.83].forEach((s, i) => { if (ev(cast + s)) K.wave(C.x, C.z, 2.2, 0.5, 0.32, 0.12, 0.25 + 0.05 * i); });
        if (warn) glow(C.x, 0.8, C.z, 2 + 5 * k);
        if (ev(land)) {
          K.wave(C.x, C.z, 1.2, 2.8, 0.35, 0.2, 0.4); flash(C.x, 1.2, C.z, 28, 0.3); K.hop(0.1);
          K.dustRing(C.x, C.z, 1.6, 9, { op: 0.22, speed: 2 }); K.P.emit(C.x, 0.3, C.z, { n: 10, spd: 3, up: 0.8, col: BONE_RGB, col2: K.P1, life: 0.3, size: 0.12, jit: 2.5 });
          const f = K.foe.position; motes(f.x, 0.4, f.z, 10, 2);
        }
        // Root: a venom ring at the foe's feet for 1 s.
        const s = t - land; this.root.visible = s >= 0 && s < 1.15; this.root.position.set(K.foe.position.x, 0.05, K.foe.position.z);
        if (this.root.visible) { const ru = this.root.material.uniforms; ru.uA.value = 0.42 * (s < 1 ? 1 : 1 - (s - 1) / 0.15); ru.uRot.value = s * 0.4; this.root.scale.setScalar(1.15 - 0.2 * Math.min(1, s / 0.12)); }
        drawShots(this.shots, t, qs); drawStuck(this.stuck, t, qs); qs.end();
      },
    },
    hoglet: {
      name: "Hoglet", short: "Hoglet", slot: "R", key: "R · компаньон", how: "code", loop: 4.0,
      now: "Модель ежонка бежит к точке и сворачивается шаром с шипами; общий маркер пути; своего эффекта нет.",
      neu: "Посыл: ежонок бежит к точке (14 м/с), иглы прижаты к спине, пыль из-под лап и тонкий ядовитый след у земли. На месте он сворачивается: иглы разом встают во все стороны, блик и сходящееся кольцо; под ним держится кольцо укрытия из штрихов-игл на все 5 с. Слэм: враг, отброшенный длинной иглой, врезается в ежонка — блик на шипах со стороны удара, щепки, игла прибивает врага (оглушение 1 с, +15 урона).",
      time: "До 9 м · 14 м/с · укрытие 5 с · слэм +15 урона, оглушение 1 с",
      parts: "ежонок + 24 шипа (инстансы), лента у земли, кольцо-укрытие (дуга на 360°), волна, блики", cost: "Дёшево: 3 вызова на шипы и иглы, одна лента, один плоский шейдер.",
      summary: "Ежонок бежит с прижатыми иглами, сворачивается шипастым шаром, кольцо укрытия; враг, врезавшись в него, прибит.",
      init() {
        this.qs = quillSet(40, { tw: 0.13 }); this.hog = K.hold(hogletMesh());
        this.trail = K.hold(K.ribbon(0.3, 0.6, 0.18, { rough: 0.5, headSoft: 0.8 }));
        this.cover = K.hold(arcMesh(1.25, Math.PI, { sp: 18, inner: 0.45, full: true }));
        this.A = V(1.3, 0, 4.6); this.B = V(0.15, 0, -4.4);
        this.restart();
      },
      restart() { this.q = new THREE.Quaternion(); this.shots = []; this.nail = null; this.stun = 0; this.slamT = undefined; K.foe.position.set(-3.5, 0, -1.6); },
      frame(t, dt, ev) {
        const qs = this.qs, hog = this.hog, A = this.A, B = this.B, go = 0.3, L = A.distanceTo(B), arrive = go + L / 14, curlT = 0.15; qs.begin();
        // Run, then curl.
        const k = clamp01((t - go) / (arrive - go)), p = A.clone().lerp(B, k);
        const running = t >= go && t < arrive;
        hog.position.set(p.x, running ? Math.abs(Math.sin((t - go) * 26)) * 0.06 : 0, p.z); K.face(hog, B);
        const curl = clamp01((t - arrive) / curlT);
        hogletPose(hog, easeOut(curl));
        this.q.setFromAxisAngle(K.V(0, 1, 0), hog.rotation.y);
        hogletSpikes(qs, hog, this.q, easeOut3(curl), 0.42);
        if (ev(go)) { const hand = K.hand(K.hero, 1.2); K.flare(hand.x, hand.y, hand.z, 0.9, 0.12); K.dustRing(A.x, A.z, 0.3, 5, { op: 0.25, speed: 1.6 }); }
        if (running && dt > 0 && Math.random() < 0.4) K.smoke(p.x + rand(-0.2, 0.2), 0.2, p.z + 0.3, V(0, 0.4, 0.6), 0.5, 0.3, 0.8, 0.22, "#c4b49a");
        this.trail.visible = t >= go && t < arrive + 0.25;
        if (this.trail.visible) { const d = Math.min(1, k) * L; K.aim(this.trail, V(p.x, 0.3, p.z), B.clone().sub(A), Math.min(d, 2.2), d); this.trail.material.uniforms.uFade.value = t < arrive ? 1 : 1 - (t - arrive) / 0.25; }
        if (ev(arrive)) { K.flare(B.x, 0.6, B.z, 1.6, 0.14); flash(B.x, 0.8, B.z, 40, 0.2); K.wave(B.x, B.z, 1.6, 0.7, 0.25, 0.14, 0.7); motes(B.x, 0.6, B.z, 8, 2.5); }
        // Cover: a ring of quill-strokes under it for as long as it lies.
        const cs = t - arrive; this.cover.visible = cs > 0; this.cover.position.set(B.x, 0.04, B.z);
        this.cover.material.uniforms.uA.value = cs <= 0 ? 0 : Math.min(1, cs / 0.2) * 0.28 * (t > 3.7 ? 1 - (t - 3.7) / 0.3 : 1) + (this.flashA ?? 0);
        this.flashA = Math.max(0, (this.flashA ?? 0) - dt * 3);
        // A foe walks in front of it; his Long Quill throws them into it.
        const walk = clamp01((t - 0.9) / 0.8); if (this.slamT === undefined || t < this.hitT) K.foe.position.set(-3.5 + 3.5 * easeOut(walk), 0, -1.6);
        const cast = 1.9, hand = K.hand(K.hero, 1.2), dir = V(0, 0, -1);
        if (t >= cast && t < cast + 0.4) { const kk = (t - cast) / 0.4, tip = hand.clone().add(V(0, 0.15 * kk, 0.3 * easeOut(kk))); qs.quill(tip.clone().addScaledVector(dir, -0.75), dir, 1.5, 0.11); glow(tip.x, tip.y, tip.z, 8 * kk); }
        if (ev(cast + 0.4)) {
          const p0 = V(hand.x, 1.2, hand.z), foe = V(0, 0, -1.6), hd = hitDist(p0, dir, foe, 0.45);
          this.hitT = cast + 0.4 + hd / LONG.sp;
          const slamZ = B.z + Math.sqrt(1.3 ** 2 - (B.x - 0) ** 2); this.slamT = this.hitT + (foe.z - slamZ) / 15;
          this.shots.push(shot({ ...LONG, p0, dir, t0: cast + 0.4, stop: hd, hit: true, onEnd: (s, q) => { glint(q, dir, true); K.pushDir(dir, foe.z - slamZ, (foe.z - slamZ) / 15); this.nail = q.clone().sub(K.foe.position); } }));
        }
        if (this.slamT !== undefined && ev(this.slamT)) {
          const f = K.foe.position, c = V(B.x, 0.6, B.z), m = V((f.x + c.x) / 2, 0.8, (f.z + c.z) / 2);
          flash(m.x, m.y + 0.4, m.z, 45, 0.3); K.flare(m.x, m.y, m.z, 2.0, 0.16); splinters(m.x, m.y, m.z, 18, 0, 1, 6, 1.4); motes(m.x, m.y, m.z, 10, 3);
          K.wave(B.x, B.z, 0.5, 1.8, 0.3, 0.18, 0.8); K.hop(0.15); this.stun = 1; this.flashA = 0.4;
        }
        if (this.nail && t < (this.slamT ?? 0) + 1.2) qs.quill(K.foe.position.clone().add(this.nail).addScaledVector(dir, -0.75 + 0.25 * clamp01((t - this.slamT) / 0.06)), dir, 1.5, 0.11);
        if (this.stun > 0 && dt > 0) { this.stun -= dt; stunMotes(K.foe.position); }
        drawShots(this.shots, t, qs); qs.end();
      },
    },
    burst: {
      name: "Quillburst", short: "Quillburst", slot: "X", key: "X · ультимейт", how: "code", loop: 3.6, wide: true,
      now: "Модель сворачивается в шар, оседает и крутится всё быстрее, из шара встаёт венец игл; 16 игл-моделей разлетаются, Хоглет даёт эхо из 8.",
      neu: "Раскрутка 1 с: Квилл — шар с венцом игл, 16 длинных стоят по линиям будущих выстрелов; шар оседает и крутится всё быстрее, под ним ядовитый вихрь, к центру сходятся кольца всё чаще и тянутся маджента-искры, свет нарастает. Залп: 16 длинных игл по кругу (через 22,5°) со следами, на полу 16 светящихся штрихов бегут за иглами, вспышка и кольцо. Свернувшийся Хоглет одновременно даёт эхо — 8 игл. Враг, отброшенный на 4,5 м, прибит к стене: маджента-жилы, оглушение 1,4 с.",
      time: "Раскрутка 1 с · 16 игл, 24 м/с, 10 м · эхо 8 игл, 8 м · отбрасывание 4,5 м · слэм: оглушение 1,4 с, +15",
      parts: "шар + ~70 игл и 24 следа (инстансы), vortex, свой пол-шейдер штрихов, кольца, жилы на стене", cost: "Средне: 3 вызова на все иглы, вихрь и один плоский шейдер на 10 м; ни одного марша.",
      summary: "Шар с венцом игл раскручивается; 16 длинных игл по кругу со штрихами на полу, эхо 8 игл от Хоглета; прибитый к стене враг.",
      init() {
        this.qs = quillSet(110, { tw: 0.12, tgain: 0.6 }); this.qs.tr.material.uniforms.uHot.value = 0.55; this.ball = K.hold(ballMesh(0.55, "#5b3f29")); this.hog = K.hold(hogletMesh());
        this.swirl = K.hold(K.under(K.vortex(2.6, { arms: 4, twist: 1.4, spin: 6, eye: 0.22 }), 0.35));
        this.star = K.hold(K.under(K.floorMesh(STAR_FRAG, 1, { uA: { value: 0 }, uK: { value: 0 }, uN: { value: 16 }, uR: { value: 10.5 } }), 0.4)); this.star.scale.setScalar(10.5);
        this.echo = K.hold(K.under(K.floorMesh(STAR_FRAG, 1, { uA: { value: 0 }, uK: { value: 0 }, uN: { value: 8 }, uR: { value: 8.5 } }), 0.4)); this.echo.scale.setScalar(8.5);
        this.rig = wallRig(-7.4, 6);
        this.H = V(0, 0, 0.5); this.G = V(3.6, 0, 2.2);
        this.restart();
      },
      restart() {
        this.ballQ = new THREE.Quaternion(); this.shots = []; this.stuck = []; this.stun = 0; this.slamT = undefined; this.nail = null;
        K.hero.position.copy(this.H); K.foe.position.set(0, 0, -3); this.rig.crack.material.uniforms.uA.value = 0;
      },
      frame(t, dt, ev) {
        const qs = this.qs, H = this.H, G = this.G, w0 = 0.2, rel = 1.2; qs.begin();
        K.hero.position.copy(H);
        const curl = t >= w0 && t < rel + 0.12, k = clamp01((t - w0) / 1);
        K.hero.visible = !curl; this.ball.visible = curl;
        const bc = V(H.x, 0.62 - 0.12 * easeOut(k), H.z);
        if (curl) {
          this.ballQ.premultiply(_q.setFromAxisAngle(K.V(0, 1, 0), (3 + 30 * k * k) * dt));
          this.ball.position.copy(bc); this.ball.quaternion.copy(this.ballQ);
          const grow = easeOut(clamp01((t - w0) / 0.3)), out = t < rel ? 1 : 0;
          spikes(qs, bc, this.ballQ, BALL_DIRS, 0.42, 0.62 * grow, 0.055);
          // The crown: the sixteen that will fly, flat, standing out further as the spin builds.
          if (out) for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, d = V(Math.sin(a), 0, Math.cos(a)).applyQuaternion(this.ballQ); d.y = 0; d.normalize(); const len = 1.0 + 0.4 * k; qs.quill(bc.clone().setY(0.62).addScaledVector(d, 0.4 + len / 2), d, len * grow, 0.1); }
          if (dt > 0 && t < rel) {
            glow(bc.x, 1, bc.z, 4 + 22 * k * k);
            for (let i = 0; i < 2; i++) { const a = rand(0, TAU), r = 3.2; K.P.emit(H.x + Math.cos(a) * r, rand(0.2, 1.2), H.z + Math.sin(a) * r, { spd: 0.3, pull: 6, px: H.x, pz: H.z, col: K.P0, col2: K.WHITE, life: 0.55, size: 0.15 + 0.1 * k }); }
          }
        }
        const sw = this.swirl.material.uniforms; this.swirl.position.set(H.x, 0.04, H.z); this.swirl.visible = t >= w0 && t < rel + 0.2;
        sw.uA.value = t < rel ? 0.38 * k * k : 0.38 * (1 - (t - rel) / 0.2);
        [0, 0.4, 0.65, 0.8, 0.9].forEach((s, i) => { if (ev(w0 + s)) K.wave(H.x, H.z, 3.4, 0.7, 0.3, 0.16, 0.45 + 0.1 * i); });
        // The Hoglet, curled: its spikes and the echo.
        const hog = this.hog; hog.position.copy(G); hog.rotation.y = -2.2; hogletPose(hog, 1);
        hogletSpikes(qs, hog, new THREE.Quaternion().setFromAxisAngle(K.V(0, 1, 0), hog.rotation.y), 1, 0.45);
        if (ev(rel)) {
          flash(H.x, 1, H.z, 130, 0.45); K.flare(H.x, 1, H.z, 3.6, 0.2); K.wave(H.x, H.z, 0.6, 9, 0.42, 0.3, 0.6);
          K.P.emit(H.x, 0.9, H.z, { n: 40, spd: 7, up: 0.3, col: K.WHITE, col2: K.P1, life: 0.4, size: 0.2, drag: 2.5 });
          K.P.emit(H.x, 0.9, H.z, { n: 20, spd: 5, up: 0.6, col: BONE_RGB, col2: K.P1, life: 0.4, size: 0.16, drag: 2, grav: 5 });
          const foe = K.foe.position;
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * TAU, dir = V(Math.sin(a), 0, Math.cos(a)), p0 = V(H.x, 1.0, H.z).addScaledVector(dir, 1.8);
            const hd = hitDist(p0, dir, foe, 0.3), hit = hd !== null && hd < BURST.range - 1.8;
            this.shots.push(shot({ ...BURST, p0, dir, t0: rel, stop: hit ? hd : BURST.range - 1.8, hit, onEnd: (s, p) => {
              if (!s.hit) return; glint(p, dir, true);
              const dist = this.rig.face + 0.45 - foe.z; K.pushDir(dir, -dist, -dist / 15); K.hop(0.15);
              this.nail = { off: p.clone().sub(K.foe.position), t0: t };
              this.slamT = t + -dist / 15;
            } }));
          }
          K.flare(G.x, 0.6, G.z, 1.8, 0.16); flash(G.x, 0.8, G.z, 50, 0.25);
          for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39, dir = V(Math.sin(a), 0, Math.cos(a)), p0 = V(G.x, 0.7, G.z).addScaledVector(dir, 0.5 + 1.1); this.shots.push(shot({ ...ECHO, p0, dir, t0: rel + 0.03, stop: ECHO.range - 1.6, hit: false })); }
          this.star.rotation.y = 0; this.echo.rotation.y = 0.39;
        }
        const sk = (t - rel) / 0.45; this.star.visible = sk >= 0 && sk < 1.4; this.star.position.set(H.x, 0.045, H.z);
        if (this.star.visible) { const u = this.star.material.uniforms; u.uK.value = Math.min(1, sk); u.uA.value = 0.18 * (sk < 1 ? 1 : 1 - (sk - 1) / 0.4); }
        const ek = (t - rel - 0.03) / 0.35; this.echo.visible = ek >= 0 && ek < 1.4; this.echo.position.set(G.x, 0.045, G.z);
        if (this.echo.visible) { const u = this.echo.material.uniforms; u.uK.value = Math.min(1, ek); u.uA.value = 0.2 * (ek < 1 ? 1 : 1 - (ek - 1) / 0.4); }
        if (this.slamT !== undefined && this.nail && ev(this.slamT)) { const f = K.foe.position; slam(this.rig, V(f.x, 1.1, this.rig.face), V(0, 0, -1)); this.stun = 1.4; K.wave(f.x, f.z, 0.4, 1.6, 0.3, 0.18, 0.7); this.nail.driveT = t; }
        if (this.nail && t < (this.slamT ?? 9) + 1.5) {
          const drive = this.nail.driveT !== undefined ? Math.min(1, (t - this.nail.driveT) / 0.06) : 0, dir = V(0, 0, -1);
          const tip = K.foe.position.clone().add(this.nail.off); tip.z += Math.min(0, this.rig.face - 0.15 - tip.z) * drive; qs.quill(tip.addScaledVector(dir, -0.825), dir, 1.65, 0.12);
        }
        const cu = this.rig.crack.material.uniforms; if (this.slamT !== undefined && t > this.slamT) cu.uA.value = Math.max(0, 1.5 * (1 - (t - this.slamT - 0.1) / 1.3));
        if (this.stun > 0 && dt > 0) { this.stun -= dt; stunMotes(K.foe.position); }
        drawShots(this.shots, t, qs); drawStuck(this.stuck, t, qs); qs.end();
      },
    },
  },
});
})();
