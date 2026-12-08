// The arena's portal pairs (docs/ARENAS.md "Portal pair", the Frost Gates' corner gates): Омут, standing. Two takes
// of one look that differ in the rule: where a portal takes what goes into it (the sim's floor ring now, or a threshold
// under the oval). Not a champion: a proposal for the arena's fixture (Lab.ts draws a placeholder now) and the `portal`
// event (GameView.ts).
//
// The floor is the Frost Gates' paving and its light while a take of this file plays (restored for any other kit).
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


// ---------- the standing portal ----------
// An oval standing on the floor, facing the camera, its top leaned back so the camera sees most of its face (a plain
// upright one shows only cos 66° of its height from the game camera). It is as wide as the ring is across.
const RX = R, RY = 1.25, LEAN = (25 * Math.PI) / 180;
// The oval's middle above its foot (along its leaned plane): its rim clears the floor, and what is left of its glow
// below fades out before the ice instead of being cut by it.
const C = RY + 0.12;
// A passage bends the oval: its middle gives way along the traveller's path, from where it crossed, then wobbles back.
const BULGE = { push: 0.09, decay: 6, wobble: 11, unit: 0.5, shot: 0.35 };
const FLASH = { rise: 0.07, fall: 0.43 }; // a passage: up fast, gone in half a second

// ---------- shaders: the oval's face, in its own plane (x across, y up) ----------
const { NOISE, PALU, END } = K.GLSL;
// The bend: the plane (32 × 32 quads) is pushed along its normal round the point crossed. The camera looks almost
// straight at the face, so the push alone hardly shows: LENS also draws the face's pattern and rim pulled into the dent
// (or swelled toward the camera), and SLOPE lights the sides of the bend.
const BEND = `uniform float uRX,uRY,uC,uBulge; uniform vec2 uHit;
float bendAt(vec2 q){ vec2 d=q-uHit; return exp(-dot(d,d)*2.5)*smoothstep(1.35,0.7,length(q)); }`;
const VERT = `${BEND} varying vec3 vL;
void main(){ vec3 p=position; vL=vec3(p.x,p.y-uC,0.0); p.z+=uBulge*bendAt(vL.xy/vec2(uRX,uRY));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`;
// lit(): how the bend's sides take a light from the upper left, from the slope of its height field (negative: the
// side turned away). Drawn on both layers: the light brightens one side, the hole darkens the other.
const LENS = `vec2 lens(vec2 q){ return q-(q-uHit)*bendAt(q)*uBulge*1.7; }
float lit(vec2 q){ return uBulge*dot(q-uHit,normalize(vec2(-0.45,0.9)))*bendAt(q)*9.0; }
float foot(){ return smoothstep(0.0,0.22,vL.y+uC); }`;
// The hole: a dark well inside the rim and a soft dark collar round it, so the light on top keeps the pair's colour
// against the pale ice instead of burning white. Normal blend, under the light.
const HOLE = `uniform float uA,uTime,uSeed,uFlash; ${BEND} ${PALU} varying vec3 vL; ${NOISE} ${LENS}
void main(){ vec2 p=lens(vL.xy/vec2(uRX,uRY)); float r=length(p);
  float inside=smoothstep(1.03,0.94,r);
  float collar=exp(-pow((r-1.0)/0.12,2.0))*0.45;
  vec3 c=mix(uDark,mix(uDark,uEdge,0.45),smoothstep(0.15,1.0,r));
  c*=1.0-0.6*clamp(-lit(vL.xy/vec2(uRX,uRY)),0.0,1.0);
  gl_FragColor=vec4(c,max(clamp(inside*(0.93-0.12*r)*(1.0-0.12*uFlash)+0.25*max(-lit(vL.xy/vec2(uRX,uRY)),0.0),0.0,1.0),collar)*uA*foot());
  ${END}`;
// The light: a rim that varies only round itself, a soft halo, spiral arms turning slowly inward at one steady pace
// and dying into the deep at the middle. uFlash: a passage lights it from the middle out, and the rim with it.
const SWIRL = `uniform float uA,uTime,uSeed,uSpin,uFlash,uArms; ${BEND} ${PALU} varying vec3 vL; ${NOISE} ${LENS}
void main(){ vec2 q=vL.xy/vec2(uRX,uRY); vec2 p=lens(q); float r=length(p); float a=atan(p.y,p.x);
  float ar=a+uTime*0.22;
  float rn=noise(vec3(cos(ar)*2.2+uSeed,sin(ar)*2.2,uSeed));
  float rim=exp(-pow((r-1.0)/0.05,2.0))*(0.8+0.45*rn);
  float halo=exp(-pow((r-1.0)/0.2,2.0))*0.22;
  float s=a*uArms+log(max(r,0.04))*2.4*uArms+uTime*uSpin;
  float arm=pow(0.5+0.5*sin(s),4.0);
  float aw=a-uTime*0.5;
  float n=fbm(vec3(cos(aw)*1.7+uSeed,sin(aw)*1.7,r*2.6));
  float body=smoothstep(1.0,0.8,r)*smoothstep(0.1,0.62,r);
  float v=rim*1.05+halo*0.55+arm*smoothstep(0.28,0.72,n)*body*0.6+exp(-r*r*30.0)*0.12;
  v+=uFlash*(exp(-r*r*3.0)*smoothstep(1.05,0.85,r)*0.2+rim*0.35+halo*0.3);
  v+=max(lit(q),0.0)*smoothstep(1.1,0.8,r)*0.55;
  v*=uA*foot();
  gl_FragColor=vec4(palCol(v)*smoothstep(0.02,0.22,v),1.0);
  ${END}`;
// On the floor: what the sim takes. `ring`: the 1.5 m ring a centre must enter; `line`: the threshold under the oval.
// A soft spill of the pair's light on the ice before it.
const FLOOR = `uniform float uR,uA,uTime,uSeed,uFlash,uLine; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p)/uR;
  float ring=exp(-pow((r-1.0)/0.025,2.0))*0.55*(1.0-uLine);
  float line=exp(-pow(p.y/0.05,2.0))*smoothstep(1.02,0.9,abs(p.x)/uR)*0.8*uLine;
  float spill=exp(-dot(p*vec2(1.0,1.6),p*vec2(1.0,1.6))/(uR*uR)*2.2)*0.22*step(0.0,p.y+0.15);
  float v=(ring+line+spill*(1.0+uFlash*1.5))*uA;
  gl_FragColor=vec4(palCol(v*1.3)*v,1.0);
  ${END}`;

// ---------- one portal ----------
function portal(pos, pal, trigger) {
  const g = new THREE.Group(); g.position.copy(pos);
  const r = { pos, pal, g, flashT: 9, mats: [] };
  const floor = K.floorMesh(FLOOR, R * 1.4, { uR: { value: R }, uA: { value: 1 }, uFlash: { value: 0 }, uLine: { value: trigger === "line" ? 1 : 0 } }, { pal, order: 2 });
  floor.position.y = 0.03; g.add(floor);
  const stand = new THREE.Group(); stand.rotation.x = -LEAN; g.add(stand);
  const plane = () => new THREE.PlaneGeometry(RX * 2.7, RY * 2.7, 32, 32).translate(0, C, 0);
  // One set of uniform objects for both layers: one flash and one bend drive the hole and the light.
  const U = { uRX: { value: RX }, uRY: { value: RY }, uC: { value: C }, uA: { value: 1 }, uFlash: { value: 0 }, uBulge: { value: 0 }, uHit: { value: new THREE.Vector2() } };
  const hole = new THREE.Mesh(plane(), K.timed(K.mat(VERT, HOLE, { ...U }, { additive: false, pal, side: THREE.DoubleSide })));
  const swirl = new THREE.Mesh(plane(), K.timed(K.mat(VERT, SWIRL, { ...U, uSpin: { value: 0.9 }, uArms: { value: 3 } }, { pal, side: THREE.DoubleSide })));
  for (const m of [hole, swirl]) m.frustumCulled = false;
  r.U = U; r.bulgeT = 9; r.bulgeA = 0;
  hole.renderOrder = 5; swirl.renderOrder = 6; swirl.position.z = 0.005;
  stand.add(hole, swirl);
  r.mats = [floor.material, swirl.material]; r.stand = stand;
  r.centre = () => stand.localToWorld(V(0, C, 0));
  K.hold(g);
  return r;
}

function updatePortal(r, t, dt) {
  r.flashT += dt;
  const k = r.flashT < FLASH.rise ? r.flashT / FLASH.rise : Math.max(0, 1 - (r.flashT - FLASH.rise) / FLASH.fall);
  const f = r.flashT < FLASH.rise ? k : k * k;
  for (const m of r.mats) m.uniforms.uFlash.value = f;
  // The bend: pushed in over BULGE.push, then a wobble that dies out in about half a second.
  r.bulgeT += dt;
  const bt = r.bulgeT;
  r.U.uBulge.value = bt < BULGE.push ? r.bulgeA * Math.sin((bt / BULGE.push) * Math.PI / 2) : r.bulgeA * Math.exp(-(bt - BULGE.push) * BULGE.decay) * Math.cos((bt - BULGE.push) * BULGE.wobble);
  // Motes drawn in: specks of the pair's light gather off the rim and drift into the middle of the oval.
  r.mote = (r.mote ?? 0) + dt;
  while (r.mote > 0.16) {
    r.mote -= 0.16;
    const a = rand(0, TAU), q = rand(1.05, 1.3), life = rand(0.9, 1.3);
    const p = r.stand.localToWorld(V(Math.cos(a) * RX * q, C + Math.sin(a) * RY * q, 0.05));
    const c = r.centre(), v = c.sub(p).multiplyScalar(0.85 / life);
    const e = K.P.emit(p.x, p.y, p.z, { spd: 0, col: K.rgb(r.pal.hot), col2: K.rgb(r.pal.main), life, size: 0.15, size1: 0.03, floor: -1 });
    e.vx = v.x; e.vy = v.y; e.vz = v.z; e.life = e.max = life;
  }
}

// ---------- a passage: something goes in at `a`, comes out at `b`, still moving along `dir` ----------
// Both ovals flash for half a second; the far one throws a few specks out along the way the traveller goes. No spin.
// Both bend along the traveller's path from where it crossed: `across` m from the middle, `height` m up.
const NORMAL = V(0, Math.sin(LEAN), Math.cos(LEAN));
function passage(a, b, dir, small = false, across = 0, height = 1) {
  a.flashT = 0; b.flashT = 0;
  const amp = (small ? BULGE.shot : BULGE.unit) * Math.sign(dir.dot(NORMAL) || 1);
  for (const e of [a, b]) { e.bulgeT = 0; e.bulgeA = amp; e.U.uHit.value.set(across / RX, (height / Math.cos(LEAN) - C) / RY); }
  const c = b.centre();
  K.P.emit(c.x, c.y, c.z, { n: small ? 6 : 12, spd: 3.5, dx: dir.x, dz: dir.z, cone: 0.4, vy: 0.3, col: K.rgb(b.pal.hot), col2: K.rgb(b.pal.main), life: 0.4, size: 0.26, drag: 2.5, jit: 0.8 });
}

// ---------- the scene ----------
// 0–2.4 s: the hero walks north, away from the camera, into the left violet portal and comes out of the right one.
// 3.2 s: the foe shoots north into the left one; the shot flies on out of the right one.
// The amber pair, out where the game camera sees it, takes a crate at 1.2 s.
// `ring`: the sim's rule now: a centre entering the 1.5 m floor ring goes through, out at the same offset from the
// other ring's centre. `line`: a gate as a threshold: crossing the line under the oval goes through, out of the
// other's threshold at the same place along it.
const WALK = 4.5, Z0 = 5, ZEND = -6.5;
const SHOT = { t0: 3.2, z0: 5.4, v: 16 };
// Off the middle, so the bend is seen to start where each one crosses.
const HERO_X = -0.5, SHOT_X = 0.6;
function scene(trigger) {
  const enterZ = SPOTS[0][0].z + (trigger === "ring" ? R : 0);
  const T_IN = (Z0 - enterZ) / WALK, S_IN = (SHOT.z0 - enterZ) / SHOT.v;
  let ps, bolt;
  return {
    init() {
      ps = SPOTS.map((pair, i) => pair.map((p) => portal(p, PAIRS[i], trigger)));
      bolt = K.hold(K.sprite("#fff3c4")); bolt.scale.setScalar(0.7); bolt.visible = false; bolt.renderOrder = 9;
      for (const f of [K.hero, K.foe]) f.rotation.y = Math.PI;
    },
    restart() { bolt.visible = false; for (const f of [K.hero, K.foe]) f.rotation.y = Math.PI; },
    frame(t, dt, ev) {
      for (const pair of ps) for (const r of pair) updatePortal(r, t, dt);
      const [A, B] = ps[0];
      // The hero.
      const z = Math.max(Z0 - WALK * t, ZEND);
      K.hero.visible = t < 2.7;
      K.hero.position.set((t < T_IN ? A.pos.x : B.pos.x) + HERO_X, 0, z); K.hero.rotation.y = Math.PI;
      if (ev(T_IN)) passage(A, B, V(0, 0, -1), false, HERO_X, 1);
      // The foe and its shot.
      K.foe.visible = t > 2.8;
      K.foe.position.set(A.pos.x + SHOT_X - 0.5, 0, 6); K.foe.rotation.y = Math.PI;
      const ts = t - SHOT.t0;
      bolt.visible = ts >= 0 && ts < 1.1;
      if (bolt.visible) {
        const bz = SHOT.z0 - SHOT.v * ts, bx = (ts < S_IN ? A.pos.x : B.pos.x) + SHOT_X;
        bolt.position.set(bx, 1.2, bz);
        if (dt > 0) K.P.emit(bx, 1.2, bz + 0.2, { spd: 0.3, col: K.rgb("#fff3c4"), col2: K.rgb("#d9730d"), life: 0.22, size: 0.28 });
      }
      if (ev(SHOT.t0 + S_IN)) passage(A, B, V(0, 0, -1), true, SHOT_X, 1.2);
      if (ev(1.2)) passage(ps[1][0], ps[1][1], V(1, 0, 0), true);
    },
  };
}

const TIME = "Ширина портала = диаметр кольца Frost Gates (3 м), высота 2,5 м, наклон назад 25°, нижний край обода на 0,12 м надо льдом. Вспышка при проходе 0,5 с. Сейчас в симуляции портал — кольцо 1,5 м на полу: кто вошёл центром в кольцо, выходит из парного с тем же смещением и скоростью; бойцы, ящики, бочки и снаряды.";
const PASS = "Проход: обе створки вспыхивают на полсекунды и прогибаются по ходу движения от точки, где прошёл боец или снаряд, потом пружинят обратно; спираль всё время крутится с одной скоростью, у выхода — горсть искр по ходу движения.";
K.kit("portal", {
  name: "Порталы", body: "#8a7a6a",
  pal: PAIRS[0],
  note: "Омут, стоя. Овал стоит на полу лицом к камере и откинут назад на 25°: прямо стоящий виден с игровой камеры сжатым до 40% высоты. Для второй команды камера повёрнута, портал тоже разворачивается к ней. Тёмный колодец под светом держит цвет пары на светлом льду. Вопрос во вкладках не про вид, а про правило: где именно портал забирает.",
  takes: {
    ring: { name: "Стоя · правило кольца", short: "Правило кольца", slot: "как в симуляции сейчас", key: "овал + кольцо 1,5 м на полу", how: "code", loop: 5, time: TIME,
      now: "Портал — кольцо на полу, вид — колодец на полу.",
      neu: "Тот же Омут, но стоя. Правило симуляции не менялось: забирает кольцо 1,5 м на полу (его тонкая линия видна). Поэтому боец исчезает за 1,5 м до овала и появляется за 1,5 м перед парным, а потом проходит сквозь него насквозь. Выстрел так же пропадает в воздухе перед овалом. " + PASS,
      parts: "2 шейдера на овале (колодец + свет), пол: кольцо и отсвет, частицы", cost: "лёгкий: 3 меша на портал", summary: "вид стоя, правило старое: видно расхождение", ...scene("ring") },
    line: { name: "Стоя · правило порога", short: "Правило порога", slot: "если поменять правило", key: "овал + порог под ним", how: "code", loop: 5, time: TIME,
      now: "Портал — кольцо на полу, вид — колодец на полу.",
      neu: "Тот же вид, но портал забирает на пороге — линии шириной 3 м под овалом. Боец исчезает, коснувшись овала, и выходит из обратной стороны парного, шагая дальше; выстрел влетает в овал и вылетает из парного. На Frost Gates ворота стоят лицом к центру, так что брошенный в угол вылетает из противоположного лицом к арене, как и сейчас. " + PASS,
      parts: "то же", cost: "лёгкий", summary: "вид стоя, правило порога: вход в овал", ...scene("line") },
  },
});
})();
