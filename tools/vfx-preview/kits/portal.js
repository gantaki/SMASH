// The arena's portal pairs (docs/ARENAS.md "Portal pair", the Frost Gates' corner gates): what a ring looks like while
// it waits, and what a passage through it looks like at both ends. Not a champion: the takes are proposals for the
// arena's fixture (Lab.ts draws a plain placeholder now) and the `portal` event (GameView.ts).
//
// The floor is the Frost Gates' paving and its light while a take of this file plays (restored for any other kit).
// Two pairs as on the Frost Gates: violet (north-east ↔ south-west) and amber (north-west ↔ south-east), rings of 1.5 m.
(() => {
const { THREE, V, rand, TAU, clamp01, easeOut } = K;

// ---------- the ice floor and the Frost Gates' light (arenaLook.ts, `frost`) ----------
const FROST = { bg: 0x0a1018, sky: 0xe8f2ff, ground: 0x24364a, skyI: 1.3, sun: 0xe6efff, sunI: 2.3 };
let saved = null, iceFloor = null;
function frost(on) {
  const hemi = K.scene.children.find((o) => o.isHemisphereLight), sun = K.scene.children.find((o) => o.isDirectionalLight);
  if (on && !saved) {
    saved = { bg: K.scene.background.clone(), fog: K.scene.fog.color.clone(), sky: hemi.color.clone(), ground: hemi.groundColor.clone(), skyI: hemi.intensity, sun: sun.color.clone(), sunI: sun.intensity };
    K.scene.background.set(FROST.bg); K.scene.fog.color.set(FROST.bg);
    hemi.color.set(FROST.sky); hemi.groundColor.set(FROST.ground); hemi.intensity = FROST.skyI; sun.color.set(FROST.sun); sun.intensity = FROST.sunI;
    if (!iceFloor) {
      const tex = new THREE.TextureLoader().load(K.tex.iceFloor); tex.colorSpace = THREE.SRGBColorSpace;
      iceFloor = new THREE.Mesh(new THREE.PlaneGeometry(42, 42).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }));
      iceFloor.position.y = 0.004; iceFloor.renderOrder = -1;
    }
    K.scene.add(iceFloor);
  } else if (!on && saved) {
    K.scene.background.copy(saved.bg); K.scene.fog.color.copy(saved.fog);
    hemi.color.copy(saved.sky); hemi.groundColor.copy(saved.ground); hemi.intensity = saved.skyI; sun.color.copy(saved.sun); sun.intensity = saved.sunI;
    K.scene.remove(iceFloor); saved = null;
  }
}
const run0 = K.run;
K.run = (o) => run0({ ...o, onStart: (kid, ...rest) => { frost(kid === "portal"); o.onStart?.(kid, ...rest); } });

// ---------- the two pairs ----------
// Pair colours stay apart from the ice (no blue) and from the teams' cyan and red (telegraphs only).
const PAIRS = [
  K.normPal({ hot: "#f1e8ff", main: "#a97dff", deep: "#5b2fc4", dark: "#120824" }),
  K.normPal({ hot: "#fff0d4", main: "#ffa245", deep: "#c4560f", dark: "#241004" }),
];
const R = 1.5; // the Frost Gates' ring (FROST_GATE_RADIUS)
// Pair 0 in the middle of the close camera; pair 1 out where the game camera sees it.
const SPOTS = [[V(-3.4, 0, -1), V(3.4, 0, -1)], [V(-9.5, 0, -8), V(9.5, 0, 5.5)]];
const GAP = SPOTS[0][1].x - SPOTS[0][0].x;

// ---------- shaders ----------
const { NOISE, PALU, LOCAL_VERT, END } = K.GLSL;
// The hole: a dark well inside the rim and a soft dark collar under it, so the light on top keeps its colour on the
// pale ice instead of burning white. Normal blend, under the light.
const HOLE = `uniform float uR,uA,uTime,uSeed; ${PALU} varying vec3 vL; ${NOISE}
void main(){ float r=length(vL.xz)/uR;
  float inside=smoothstep(1.03,0.94,r);
  float collar=exp(-pow((r-1.0)/0.16,2.0))*0.5;
  vec3 c=mix(uDark,mix(uDark,uEdge,0.45),smoothstep(0.15,1.0,r));
  gl_FragColor=vec4(c,max(inside*(0.93-0.12*r),collar)*uA);
  ${END}`;
// The light: a rim that varies only round itself (its noise turns with it), a soft halo, arms of a spiral drawn
// slowly inward and dying into the deep at the middle, a faint glow far down. uPulse: a passage (brighter, the arms
// faster); uPinch: something going in (the arms wind tighter).
const SWIRL = `uniform float uR,uA,uTime,uSeed,uSpin,uPulse,uPinch,uArms; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz/uR; float r=length(p); float a=atan(p.y,p.x);
  float ar=a+uTime*0.22;
  float rn=noise(vec3(cos(ar)*2.2+uSeed,sin(ar)*2.2,uSeed));
  float rim=exp(-pow((r-1.0)/0.05,2.0))*(0.8+0.45*rn);
  float halo=exp(-pow((r-1.0)/0.2,2.0))*0.22;
  float tw=2.4+uPinch*2.2;
  float s=a*uArms+log(max(r,0.04))*tw*uArms+uTime*uSpin*(1.0+uPulse*1.5);
  float arm=pow(0.5+0.5*sin(s),4.0);
  float aw=a-uTime*0.5;
  float n=fbm(vec3(cos(aw)*1.7+uSeed,sin(aw)*1.7,r*2.6));
  float body=smoothstep(1.0,0.8,r)*smoothstep(0.1,0.62,r);
  float v=rim*1.05+halo*0.55+arm*smoothstep(0.28,0.72,n)*body*(0.6+uPinch*0.4)+exp(-r*r*30.0)*0.12;
  v*=uA*(1.0+uPulse*0.6);
  gl_FragColor=vec4(palCol(v)*smoothstep(0.02,0.22,v),1.0);
  ${END}`;
// A thread of light along a tube (u along it): a bright head running from one end to the other, its trail fading.
const ARC_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const ARC = `uniform float uK,uFade,uLen,uTime,uSeed,uGain; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=vUv.x; float d=(uK-u)*uLen;
  float head=exp(-d*d*1.2); float trail=d>0.0?exp(-d/5.0)*0.45:0.0;
  float v=(head*1.3+trail)*uFade*uGain*smoothstep(0.0,0.04,u)*smoothstep(1.0,0.96,u);
  gl_FragColor=vec4(palCol(v*1.2)*v,1.0);
  ${END}`;

// ---------- one ring ----------
function ring(pos, pal, look) {
  const g = new THREE.Group(); g.position.copy(pos);
  const r = { pos, pal, g, pulse: 0, pinch: 0, look, mats: [], shards: [], spin: rand(0, TAU) };
  if (look === "now") {
    // The placeholder Lab.ts draws now: a band, a dark disc, a turning swirl and a glowing half-torus.
    const basic = (c, o, add) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), basic(pal.main, 0.9)); rim.scale.setScalar(R); rim.position.y = 0.03;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), basic(pal.dark, 0.85)); pool.scale.setScalar(R * 0.8); pool.position.y = 0.025;
    const swirl = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.75, 5, 1, 0, TAU * 0.8).rotateX(-Math.PI / 2), basic(pal.hot, 0.5, true)); swirl.scale.setScalar(R); swirl.position.y = 0.04;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(R * 0.95, 0.09, 8, 32, Math.PI), new THREE.MeshStandardMaterial({ color: pal.main, emissive: pal.main, emissiveIntensity: 0.8 })); arch.position.y = 0.02;
    g.add(rim, pool, swirl, arch); r.swirl = swirl; r.arch = arch;
    return K.hold(g), r;
  }
  const hole = K.floorMesh(HOLE, R * 1.35, { uR: { value: R }, uA: { value: 1 } }, { additive: false, pal, order: 1 }); hole.position.y = 0.02;
  const swirl = K.floorMesh(SWIRL, R * 1.35, { uR: { value: R }, uA: { value: 1 }, uSpin: { value: 0.9 }, uPulse: { value: 0 }, uPinch: { value: 0 }, uArms: { value: 3 } }, { pal, order: 2 }); swirl.position.y = 0.035;
  g.add(hole, swirl); r.swirlMat = swirl.material;
  if (look === "veil") {
    // A low veil of light standing on the rim: the ring reads as a mouth in the floor from any side.
    const veil = K.pillar(R * 0.98, 1.0, { rise: 0.55, pal }); veil.material.uniforms.uA.value = 0.8; g.add(veil); r.veil = veil.material;
  }
  if (look === "shards") {
    // Shards of ice hanging round the rim, turning slowly: the gate's frame, lit as objects, the pair's light in them.
    const geo = new THREE.OctahedronGeometry(1, 0);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.MeshStandardMaterial({ color: "#d9ecf8", roughness: 0.28, metalness: 0.05, emissive: pal.main, emissiveIntensity: 0.4, flatShading: true });
      const s = new THREE.Mesh(geo, m); const sz = rand(0.85, 1.15); s.scale.set(0.17 * sz, 0.55 * sz, 0.17 * sz);
      const glow = K.sprite(pal.main); glow.material.opacity = 0.45; glow.scale.setScalar(1.1); glow.renderOrder = 8;
      const holder = new THREE.Group(); holder.add(s, glow); g.add(holder);
      r.shards.push({ holder, s, m, glow, a: (i / 7) * TAU, ph: rand(0, TAU), tilt: rand(0.15, 0.3), push: 0 });
    }
  }
  if (look === "beacon") {
    // A tall faint column, so a ring is found from across the arena; a passage sends a thread of light to its pair.
    const col = K.pillar(R * 0.5, 3.4, { rise: 0.4, pal }); col.material.uniforms.uA.value = 0.5; g.add(col); r.beacon = col.material;
  }
  K.hold(g);
  return r;
}

function updateRing(r, t, dt) {
  r.pulse = Math.max(0, r.pulse - dt / 0.55); r.pinch = Math.max(0, r.pinch - dt / 0.4);
  if (r.look === "now") { r.swirl.rotation.y = t * 2.2 + r.spin; r.arch.rotation.y = t * 0.6 + r.spin; return; }
  const u = r.swirlMat.uniforms; u.uPulse.value = easeOut(r.pulse); u.uPinch.value = easeOut(r.pinch);
  if (r.veil) r.veil.uniforms.uA.value = 0.8 + 0.7 * r.pulse;
  if (r.beacon) r.beacon.uniforms.uA.value = 0.5 + 0.6 * r.pulse;
  for (const s of r.shards) {
    s.push = Math.max(0, s.push - dt * 2.2);
    const a = s.a + K.time * 0.32, rr = R * 1.02 + 0.35 * Math.sin(Math.PI * Math.min(1, s.push)) * s.push;
    s.holder.position.set(Math.cos(a) * rr, 0.85 + 0.1 * Math.sin(K.time * 1.3 + s.ph), Math.sin(a) * rr);
    s.s.rotation.set(0, -a, s.tilt); s.s.rotation.order = "YXZ";
    s.m.emissiveIntensity = 0.4 + 1.6 * r.pulse; s.glow.material.opacity = 0.45 + 0.5 * r.pulse; s.glow.position.y = -0.05;
  }
  // Motes drawn in: a few specks of the pair's light rise off the floor round the rim and spiral down into the middle.
  r.mote = (r.mote ?? 0) + dt;
  const every = r.look === "shards" ? 0.2 : 0.14;
  while (r.mote > every) {
    r.mote -= every;
    const a = rand(0, TAU), x = r.pos.x + Math.cos(a) * R * rand(0.9, 1.15), z = r.pos.z + Math.sin(a) * R * rand(0.9, 1.15);
    const tang = rand(0.8, 1.3);
    K.P.emit(x, rand(0.1, 0.5), z, { spd: 0, vy: 0.15, col: K.rgb(r.pal.hot), col2: K.rgb(r.pal.main), life: 1.3, size: 0.16, size1: 0.04, pull: 2.2, px: r.pos.x, pz: r.pos.z, drag: 0.6 });
    const p = K.P.list[(K.P.next + K.P.MAX - 1) % K.P.MAX]; p.vx = -Math.sin(a) * tang; p.vz = Math.cos(a) * tang;
  }
}

// ---------- a passage: something goes in at `a`, comes out at `b`, still moving along `dir` ----------
function passage(take, a, b, dir, small = false) {
  const n = small ? 0.6 : 1;
  // In: the ring takes a breath, a ring of its light closes on the middle, specks are sucked down.
  a.pulse = 1; a.pinch = 1;
  if (a.look === "now") {
    for (const e of [a, b]) { K.P.emit(e.pos.x, 1, e.pos.z, { n: 22, spd: 2.5, up: 0.6, vy: 0.6, col: K.rgb(e.pal.hot), col2: K.rgb(e.pal.deep), life: 0.45, size: 0.45, drag: 2, jit: 0.6 }); K.wave(e.pos.x, e.pos.z, 0.2, 1.3, 0.3, 0.3, 1.1, { pal: e.pal }); }
    return;
  }
  K.wave(a.pos.x, a.pos.z, R * 1.3, R * 0.15, 0.32, 0.22, 0.9 * n, { pal: a.pal, y: 0.05 });
  for (let i = 0; i < 14 * n; i++) {
    const ang = rand(0, TAU), x = a.pos.x + Math.cos(ang) * R * 0.95, z = a.pos.z + Math.sin(ang) * R * 0.95;
    K.P.emit(x, rand(0.2, 0.9), z, { spd: 0, vy: -0.6, col: K.rgb(a.pal.hot), col2: K.rgb(a.pal.main), life: 0.4, size: 0.24, pull: 16, px: a.pos.x, pz: a.pos.z, drag: 3 });
  }
  // Out: the far ring answers at once: a ring of light thrown out across the floor, a puff of specks up and along the
  // way the traveller is going.
  b.pulse = 1;
  K.wave(b.pos.x, b.pos.z, R * 0.25, R * 1.75, 0.45, 0.3, 0.8 * n, { pal: b.pal, y: 0.05 });
  K.P.emit(b.pos.x, 0.5, b.pos.z, { n: Math.round(22 * n), spd: 3.2, up: 0.7, vy: 1.4, col: K.rgb(b.pal.hot), col2: K.rgb(b.pal.main), life: 0.55, size: 0.28, drag: 2.4, jit: R * 0.6 });
  K.P.emit(b.pos.x, 0.8, b.pos.z, { n: Math.round(10 * n), spd: 4, dx: dir.x, dz: dir.z, cone: 0.35, vy: 0.4, col: K.rgb(b.pal.hot), col2: K.rgb(b.pal.deep), life: 0.4, size: 0.3, drag: 2.5 });
  for (const s of b.shards) s.push = 1;
  for (const s of a.shards) s.push = 0.4;
  if (take === "beacon") arc(a, b);
}
function arc(a, b) {
  const L = a.pos.distanceTo(b.pos), mid = a.pos.clone().add(b.pos).multiplyScalar(0.5); mid.y = 2.2 + L * 0.12;
  const curve = new THREE.QuadraticBezierCurve3(a.pos.clone().setY(0.6), mid, b.pos.clone().setY(0.6));
  const m = K.mat(ARC_VERT, ARC, { uK: { value: 0 }, uFade: { value: 1 }, uLen: { value: curve.getLength() } }, { pal: a.pal });
  m.uniforms.uGain.value = 1;
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.05, 6), m); tube.renderOrder = 7; tube.frustumCulled = false;
  K.timed(m);
  K.fade(tube, 0.55, (k) => { m.uniforms.uK.value = easeOut(Math.min(1, k / 0.45)) * 1.08; m.uniforms.uFade.value = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5; });
}

// ---------- the scene a take plays ----------
// 0–1.8 s: the hero walks into the left violet ring and out of the right one, still walking.
// 2.4–3.9 s: the foe, shoved, slides into the right ring from the front and out of the left one, sliding on.
// 4.3–5.3 s: the hero shoots back into the right ring; the shot flies on out of the left one.
const WALK = 4.5, X0 = -8, Z = -1;
const T_IN = (SPOTS[0][0].x - R - X0) / WALK; // the hero's centre crosses the rim
const SL = { t0: 2.4, z0: 4, v: 9, dec: 6 };
const SL_IN = (SL.v - Math.sqrt(SL.v * SL.v - 2 * SL.dec * (SL.z0 - (Z + R)))) / SL.dec;
const SHOT = { t0: 4.3, v: 16 };
const SHOT_IN = (6.9 - 0.5 - (SPOTS[0][1].x + R)) / SHOT.v;

function scene(take) {
  let rings, bolt, boltOn = false;
  return {
    init() {
      rings = SPOTS.map((pair, i) => pair.map((p) => ring(p, PAIRS[i], take)));
      bolt = K.hold(K.sprite("#fff3c4")); bolt.scale.setScalar(0.7); bolt.visible = false; bolt.renderOrder = 9;
    },
    restart() { K.foe.visible = false; bolt.visible = false; boltOn = false; },
    frame(t, dt, ev) {
      for (const pair of rings) for (const r of pair) updateRing(r, t, dt);
      const [A, B] = rings[0];
      // The hero.
      const hx = Math.min(X0 + WALK * t + (t >= T_IN ? GAP : 0), X0 + WALK * 1.8 + GAP);
      K.hero.position.set(hx, 0, Z); K.hero.rotation.y = t < 4.1 ? Math.PI / 2 : -Math.PI / 2;
      if (ev(T_IN)) passage(take, A, B, V(1, 0, 0));
      // The foe.
      const tf = t - SL.t0;
      K.foe.visible = tf >= 0 && t < 5.6;
      if (tf >= 0) {
        const tt = Math.min(tf, SL.v / SL.dec), z = SL.z0 - (SL.v * tt - 0.5 * SL.dec * tt * tt);
        K.foe.position.set(tf >= SL_IN ? A.pos.x : B.pos.x, 0, z); K.foe.rotation.y = 0;
      }
      if (ev(SL.t0 + SL_IN)) passage(take, B, A, V(0, 0, -1));
      // The shot.
      const ts = t - SHOT.t0;
      bolt.visible = ts >= 0 && ts < 1.0;
      if (bolt.visible) {
        const x = 6.9 - 0.5 - SHOT.v * ts + (ts >= SHOT_IN ? -GAP : 0);
        bolt.position.set(x, 1.2, Z);
        if (dt > 0) K.P.emit(x + 0.2, 1.2, Z, { spd: 0.3, col: K.rgb("#fff3c4"), col2: K.rgb("#d9730d"), life: 0.22, size: 0.28 });
      }
      if (ev(SHOT.t0 + SHOT_IN)) passage(take, B, A, V(-1, 0, 0), true);
      // The amber pair at the edge of the game camera, used once so its passage is seen too.
      if (ev(1.2)) passage(take, rings[1][0], rings[1][1], V(1, 0, 0.6), true);
    },
  };
}

const TIME = "Кольцо 1,5 м (Frost Gates: четыре ворот, пары СВ↔ЮЗ и СЗ↔ЮВ). Проход мгновенный: кто вошёл центром в кольцо, выходит из парного с тем же смещением и скоростью. Через портал идут бойцы, ящики, бочки и снаряды; прыжок и полёт проходят над ним.";
const NOW = "Сейчас (Lab.ts): плоское кольцо, тёмный диск, вращающийся пятиугольный «завиток» и светящаяся полудуга; проход — горсть искр и кольцо на обоих концах.";
const IN_OUT = "Проход: входное кольцо «вдыхает» (спираль закручивается, кольцо света сходится к центру, искры засасывает вниз), выходное тут же «выдыхает» (волна по льду наружу, клуб искр вверх и по ходу движения).";
K.kit("portal", {
  name: "Порталы", body: "#8a7a6a",
  pal: PAIRS[0],
  note: "Порталы арены (Frost Gates, лаборатория). Не способность: постоянная деталь арены, весь матч на виду, поэтому всё на полу в шейдере, а не частицах — дёшево и без мерцания. Тёмный колодец под светом держит цвет пары на светлом льду (иначе аддитив выгорает в белое). Цвета пар — фиолетовый и янтарный: не синий (тонет во льду) и не голубой/красный (это команды).",
  takes: {
    now: { name: "Сейчас", short: "Сейчас", slot: "для сравнения", key: "что в игре сейчас", how: "code", loop: 6, now: NOW, neu: NOW, time: TIME,
      parts: "Lab.ts: MeshBasic кольца + тороид", cost: "почти ноль", summary: "текущая заглушка", ...scene("now") },
    veil: { name: "Омут", short: "А · Омут", slot: "вариант A", key: "колодец в полу + низкая завеса", how: "code", loop: 6, now: NOW, time: TIME,
      neu: "Тёмный колодец в полу, яркий обод (меняется только по кругу, сам с собой), спиральные рукава медленно уходят внутрь и тонут в глубине. По ободу стоит низкая завеса света (1 м), её шум поднимается вверх — кольцо читается как «пасть» с любой стороны. Пылинки цвета пары поднимаются у края и по спирали уходят в центр. " + IN_OUT,
      parts: "2 шейдера на полу (колодец normal + свет additive), K.pillar завеса, частицы", cost: "лёгкий: 3 меша на кольцо, 12 на арену, без ray-march", summary: "колодец + завеса", ...scene("veil") },
    shards: { name: "Ледяной венец", short: "B · Венец", slot: "вариант B", key: "колодец + парящие осколки льда", how: "code", loop: 6, now: NOW, time: TIME,
      neu: "Тот же колодец, без завесы. Над ободом медленно кружат 7 осколков льда (объекты, освещены сценой, без контура), в них свет пары. При проходе осколки вспыхивают и отскакивают от центра, потом возвращаются. Тематически — «ворота» Frost Gates, на лаборатории тоже уместно.",
      parts: "колодец + 7 осколков (один InstancedMesh в игре) + спрайты свечения", cost: "лёгкий: в игре один InstancedMesh на все 28 осколков", summary: "колодец + кружащие осколки", ...scene("shards") },
    beacon: { name: "Маяк и нить", short: "C · Нить", slot: "вариант C", key: "колодец + столб + дуга к паре", how: "code", loop: 6, now: NOW, time: TIME,
      neu: "Колодец и высокий бледный столб света (3,4 м) — портал виден через всю арену. При проходе от входа к выходу пролетает нить света по дуге: видно, куда делся боец. Минус: на Frost Gates дуга длиной ~33 м через центр, и при частых проходах (снаряды!) это шум. Можно оставить нить только бойцам.",
      parts: "колодец + K.pillar столб + трубка-дуга на проход", cost: "лёгкий; дуга — одна трубка на проход", summary: "колодец + столб + нить к паре", ...scene("beacon") },
  },
});
})();
