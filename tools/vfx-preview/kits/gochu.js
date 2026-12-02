// Gochu: chili-coral pink, creamy noodle-white, black cast iron, deep plum. Food made magical: chili heat as pink
// light with a cream-white core, broth and sauce as glossy liquid on the floor (normal blend, so it never burns the
// pale floor white), steam as soft normal-blend smoke. His pinch is two jaws closing, never one crescent.
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01 } = K;
const BROTH = "#ff3d73";     // his Crab Ramen's colour (gochu.ts)
const NOODLE = "#ffe6c4";    // creamy noodle-white, for things that are food (noodles, the rice cake)
const STEAM = "#fbeef0";
const JAR_CLAY = "#6b4433";  // glazed onggi earthenware (an object lit by the scene)     // steam: cream with a breath of pink, normal blend
const PL = K.rgb("#ff8fb3"); // his light particle tone
// Trails of heat: the same palette with a pink core instead of near-white, so a long ribbon reads chili, not white.
// The ramen's broth (BROTH in gochu.ts): redder than his signature pink.
const BROTH_PAL = { core: "#ffe9e4", yel: "#ff7f9f", main: BROTH, deep: "#a3103f", dark: "#2b1020" };
const TRAIL_PAL = { core: "#ffd3dd", yel: "#ff8fb3", main: "#ff5c8a", deep: "#b8144a", dark: "#2b1020" };

// ---------- liquids: sauce, broth, brine ----------
// A glossy liquid on the floor (normal blend): a capsule of half-length uLen along local z and radius 1 (scale the
// mesh by the radius), swirling slowly as a whole, deep -> main with cream sheen on its ridges, a hot meniscus, and
// optional noodles (wiggly contour lines), chili flecks, and a reveal along +z (a trail laid down as he runs).
const SAUCE = `uniform float uA,uLen,uNoodle,uNoodleF,uFleck,uStretch,uGlow,uWob,uFlow,uReveal,uOp,uSheen,uSeed,uTime; uniform vec3 uNoodleCol; ${K.GLSL.PALU} varying vec3 vL; ${K.GLSL.NOISE}
void main(){ vec2 p=vL.xz;
  float wv=1.0-0.28*uWob*noise(vec3(p.y*0.9/uStretch,uSeed,4.0));
  float d=length(vec2(p.x/wv,max(abs(p.y)-uLen,0.0)));
  float e=(fbm(vec3(p.x*1.4,p.y*1.4/uStretch,uSeed))-0.5)*uWob; float de=d+e;
  float s=(p.y+uLen+1.0)/(2.0*uLen+2.0);
  float body=smoothstep(1.0,0.78,de)*smoothstep(uReveal+0.03,uReveal-0.05,s)*uA;
  if(body<0.003) discard;
  float ang=uTime*uFlow; vec2 q=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*p; q*=vec2(1.3,1.3/uStretch);
  float n=fbm(vec3(q,uSeed+uTime*0.08));
  float depth=smoothstep(1.0,0.25,de);
  vec3 c=mix(uEdge*0.55,uEdge,smoothstep(0.25,0.6,n));
  c=mix(c,uMid,smoothstep(0.5,0.8,n)*0.85);
  c=mix(c*0.85,c,depth);
  float ridge=pow(1.0-abs(n*2.0-1.0),16.0); c=mix(c,uCore,ridge*0.55*depth*uSheen);
  float fl=smoothstep(0.8,0.86,noise(vec3(q*4.5,uSeed+5.0)))*uFleck; c=mix(c,uDark,fl*0.7);
  float noodle=0.0;
  if(uNoodle>0.0){ float taken=0.0; for(int k=0;k<2;k++){ float fk=float(k); float an=fk*1.9+uSeed;
    vec2 r=mat2(cos(an),-sin(an),sin(an),cos(an))*q;
    float y=r.y*uNoodleF+0.35*sin(r.x*uNoodleF*0.8+fk*3.0)+0.18*sin(r.x*uNoodleF*1.9+fk*5.0)+1.6*noise(vec3(r*1.1,uSeed+fk*7.0));
    float f=abs(fract(y)-0.5), w=fwidth(y);
    float line=1.0-smoothstep(0.15-w,0.15+w,f);
    float mk=smoothstep(0.58,0.7,noise(vec3(q*1.4+fk*11.0,uSeed+2.0)))*(1.0-taken); taken=max(taken,smoothstep(0.46,0.56,noise(vec3(q*1.4,uSeed+2.0))));
    noodle=max(noodle,line*mk*(0.75+0.25*(1.0-f/0.15))); }
    noodle*=uNoodle*smoothstep(0.9,0.65,de); }
  c=mix(c,uNoodleCol,noodle*0.92);
  float rim=exp(-pow((de-0.84)*12.0,2.0)); c=mix(c,uYel,rim*0.45*uGlow);
  c+=uMid*0.18*uGlow*depth;
  gl_FragColor=vec4(c,body*uOp*mix(0.75,1.0,depth));
  ${K.GLSL.END}`;
function sauce(R, { len = 0, noodle = 0, noodleF = 1.6, fleck = 0, stretch = 1, glow = 1, wob = 0.35, flow = 0.06, op = 0.94, sheen = 1, pal } = {}) {
  const L = len / R;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3 + 2 * L).rotateX(-Math.PI / 2),
    K.timed(K.mat(K.GLSL.LOCAL_VERT, SAUCE, { uA: { value: 1 }, uLen: { value: L }, uNoodle: { value: noodle }, uNoodleF: { value: noodleF }, uFleck: { value: fleck }, uStretch: { value: stretch }, uGlow: { value: glow },
      uWob: { value: wob }, uFlow: { value: flow }, uReveal: { value: 1.1 }, uOp: { value: op }, uSheen: { value: sheen }, uNoodleCol: { value: K.col(NOODLE) } }, { additive: false, pal })));
  m.scale.setScalar(R); m.renderOrder = 1; m.position.y = 0.035; return m;
}

// A thin ring of light on the floor at radius uR (m), for the pot's countdown. Additive, with a dark partner.
const RINGF = `uniform float uA,uR,uW; ${K.GLSL.PALU} varying vec3 vL; ${K.GLSL.NOISE}
void main(){ float l=length(vL.xz); float d=(l-uR)/uW; float g=exp(-d*d)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(g,0.0,1.0)*uUnder):vec4(palCol(g*1.1)*g,1.0);
  ${K.GLSL.END}`;
const ringF = (rmax, w) => K.under(K.floorMesh(RINGF, rmax + 0.5, { uA: { value: 0 }, uR: { value: rmax }, uW: { value: w } }), 0.35);

// A bubble: a soft cream ring with a highlight (normal blend sprite).
let bubbleTex = null;
const bubbleTexture = () => bubbleTex ?? (bubbleTex = K.canvasTex(64, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, s * 0.2, s / 2, s / 2, s / 2); r.addColorStop(0, "rgba(255,255,255,0)"); r.addColorStop(0.7, "rgba(255,255,255,.75)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, s, s); g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(s * 0.38, s * 0.36, s * 0.07, 0, TAU); g.fill(); }));
function bubble(x, z, size) {
  const m = new THREE.SpriteMaterial({ map: bubbleTexture(), color: "#ffd9e2", transparent: true, depthWrite: false }); m.shared = false;
  const s = new THREE.Sprite(m); s.position.set(x, 0.12, z); s.renderOrder = 7;
  K.fade(s, rand(0.5, 0.8), (k) => { s.scale.setScalar(size * (0.25 + 0.75 * Math.sqrt(k))); m.opacity = 0.8 * (k < 0.82 ? 1 : (1 - k) / 0.18); s.position.y = 0.1 + 0.12 * k; },
    () => K.P.emit(x, 0.25, z, { n: 3, spd: 1.2, vy: 1.6, col: K.WHITE, col2: K.P0, life: 0.25, size: 0.12, grav: 5 }));
}

// ---------- helpers ----------
// How many to emit this frame for `p` a frame at 60 fps: the same density at any frame rate.
const per = (dt, p) => { const x = p * dt * 60; return Math.floor(x) + (Math.random() < x - Math.floor(x) ? 1 : 0); };
const steam = (x, y, z, s0, s1, { life = 1.3, op = 0.4, v, tint = STEAM, delay = 0 } = {}) =>
  K.smoke(x, y, z, v ?? V(rand(-0.3, 0.3), rand(0.7, 1.3), rand(-0.3, 0.3)), life, s0, s1, op, tint, delay);
// Chili heat licking up a burning body: small flames rising, hot -> main -> deep. rate ~1 per frame at 60 fps.
function burnOn(fig, dt, rate = 1) {
  if (dt <= 0) return; const p = fig.position;
  for (let i_ = per(dt, 0.75 * rate); i_-- > 0;) { const a = rand(0, TAU), r = rand(0.42, 0.58); K.P.emit(p.x + Math.cos(a) * r, p.y + rand(0.3, 1.5), p.z + Math.sin(a) * r, { spd: 0.2, vy: 1.7, col: K.WHITE, col2: K.P1, life: 0.45, size: 0.32, size1: 0.05, drag: 1 }); }
  for (let i_ = per(dt, 0.5 * rate); i_-- > 0;) { const a = rand(0, TAU); K.P.emit(p.x + Math.cos(a) * 0.5, p.y + rand(0.2, 0.9), p.z + Math.sin(a) * 0.5, { spd: 0.1, vy: 1.2, col: PL, col2: K.P1, life: 0.5, size: 0.22, size1: 0.04 }); }
  for (let i_ = per(dt, 0.08 * rate); i_-- > 0;) steam(p.x + rand(-0.3, 0.3), p.y + 1.7, p.z + rand(-0.3, 0.3), 0.35, 1.1, { life: 0.9, op: 0.3 });
}
const chiliSparks = (x, y, z, n, dx, dz, spd = 7, cone = 0.7) => K.P.emit(x, y, z, { n, spd, dx, dz, cone, up: 0.4, vy: 1.2, col: K.WHITE, col2: K.P1, life: 0.32, size: 0.24, drag: 3, grav: 5 });
// Stun: three cream-pink motes circling the head.
function stunMotes(fig, dt) { if (dt <= 0) return; const f = fig.position, a = K.time * 7; for (const q of [a, a + TAU / 3, a + 2 * TAU / 3]) K.P.emit(f.x + Math.cos(q) * 0.4, f.y + 2.15, f.z + Math.sin(q) * 0.4, { spd: 0, col: K.WHITE, col2: K.P0, life: 0.12, size: 0.22 }); }

// The pinch: two jaws closing from both sides of the cone onto its middle, a snap of light where they meet, a sear
// mark on the floor and a puff of steam off the seared spot. strong: the ambush pinch out of Broth Steam.
function pinch(h, { r = 2.75, half = 0.96, strong = false, a = 1, sear = true } = {}) {
  const f = h.rotation.y, x = h.position.x, z = h.position.z, jaw = half / 2, dur = strong ? 0.32 : 0.22;
  const o = { r, inner: strong ? 0.28 : 0.42, arc: jaw, dur, trail: 0.4, a: (strong ? 0.95 : 0.7) * a, under: 0.6 };
  K.slash(x, z, f - jaw, o); K.slash(x, z, f + jaw, { ...o, flip: true });
  const tip = V(x + Math.sin(f) * r * 0.68, 1.0, z + Math.cos(f) * r * 0.68);
  K.after(dur * 0.55, () => {}, () => {
    K.flare(tip.x, tip.y, tip.z, strong ? 1.6 : 1.1, strong ? 0.15 : 0.12);
    chiliSparks(tip.x, tip.y, tip.z, strong ? 26 : 10, Math.sin(f), Math.cos(f), strong ? 9 : 6);
    if (sear) K.scorch(tip.x, tip.z, strong ? 1.0 : 0.6, strong ? 0.9 : 0.55, { crack: strong ? 0.6 : 0, warm: 1, char: 0.25, hot: 0.2 });
    steam(tip.x, 1.2, tip.z, 0.4, strong ? 1.6 : 1.0, { life: 0.9, op: 0.3 });
    if (strong) { K.flash(tip.x, 0.6, tip.z, 18, 0.3); K.wave(tip.x, tip.z, 0.2, 1.4, 0.3, 0.22, 0.8); K.hop(0.18); }
  });
  return tip;
}
// The ambush-ready claw: heat dripping off it and a breath of steam (empowered, 3 s after the veil).
function hotClaw(h, dt) {
  const hand = K.hand(h, 1.1); K.glow(hand.x, hand.y, hand.z, 6);
  for (let i_ = dt > 0 ? per(dt, 0.55) : 0; i_-- > 0;) K.P.emit(hand.x, hand.y + 0.15, hand.z, { spd: 0.3, vy: 0.9, col: K.WHITE, col2: K.P1, life: 0.38, size: 0.22, size1: 0.05, jit: 0.25 });
  for (let i_ = dt > 0 ? per(dt, 0.05) : 0; i_-- > 0;) steam(hand.x, hand.y + 0.3, hand.z, 0.25, 0.8, { life: 0.8, op: 0.25 });
}

// ---------- objects lit by the scene ----------
// The rice cake: a cream cylinder glazed in sauce (emissive coral).
const tteokMesh = () => new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.36, 4, 10).rotateZ(Math.PI / 2), K.stdMat("#ffe0d6", { roughness: 0.3, emissive: "#ff4f79", emissiveIntensity: 0.7 }));
// The kimchi jar (onggi): glazed dark earthenware, a lid, a coral band; origin at its middle.
function jarMesh() {
  const g = new THREE.Group(), H = 1.25;
  const prof = [[0, 0], [0.36, 0], [0.5, 0.12], [0.62, 0.38], [0.64, 0.55], [0.57, 0.8], [0.4, 0.96], [0.31, 1.0], [0.33, 1.06], [0, 1.06]].map(([x, y]) => new THREE.Vector2(x, y * H));
  const clay = K.stdMat(JAR_CLAY, { roughness: 0.3, metalness: 0.08 });
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 28).translate(0, -0.53 * H, 0), clay);
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 8, 0, TAU, 0, Math.PI / 2), clay); lid.scale.y = 0.45; lid.position.y = 0.53 * H;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), clay); knob.position.y = 0.53 * H + 0.17;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.645, 0.035, 8, 40).rotateX(Math.PI / 2), K.stdMat("#b8144a", { emissive: "#ff5c8a", emissiveIntensity: 0.9 })); band.position.y = 0.02 * H;
  g.add(body, lid, knob, band); g.band = band; g.clay = clay; return g;
}
// The ramen pot: black cast iron, broth inside (the sauce shader with noodles), noodles hanging over the rim.
function potMesh(scale = 1.2) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.62, 0], [0.86, 0.14], [0.96, 0.44], [0.93, 0.78], [1.02, 0.86], [0.95, 0.94], [0.86, 0.9]].map(([x, y]) => new THREE.Vector2(x, y));
  const iron = K.stdMat("#2a2024", { metalness: 0.6, roughness: 0.42, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 32), iron));
  for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 8, 16).rotateX(Math.PI / 2), iron); h.position.set(s * 1.08, 0.74, 0); g.add(h); }
  const broth = sauce(0.9, { noodle: 1, noodleF: 6.5, wob: 0.05, glow: 1.2, flow: 0.4, op: 1, pal: BROTH_PAL }); broth.position.y = 0.8; broth.material.depthWrite = false; g.add(broth);
  const nm = K.stdMat(NOODLE, { roughness: 0.5, emissive: "#ff8fb3", emissiveIntensity: 0.15 });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4, pts = [V(0.72, 0.82, 0.1), V(0.95, 1.0, 0.05), V(1.1, 0.75, -0.04), V(1.12, 0.4 + 0.1 * i, 0.03)];
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.045, 5), nm); tube.rotation.y = a; g.add(tube);
  }
  g.scale.setScalar(scale); return g;
}
// Shards of a broken jar: thin curved pieces thrown out and falling, lit by the scene.
function shards(x, y, z, n, dir) {
  const m = K.stdMat(JAR_CLAY, { roughness: 0.3 });
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(rand(0.14, 0.3), 0.04, rand(0.12, 0.24)), i % 4 === 0 ? K.stdMat("#b8144a", { emissive: "#ff5c8a", emissiveIntensity: 0.6 }) : m);
    const a = rand(0, TAU), sp = rand(2.5, 6), v = V(Math.cos(a) * sp + (dir?.x ?? 0) * 3, rand(3, 7), Math.sin(a) * sp + (dir?.z ?? 0) * 3), spin = V(rand(-12, 12), rand(-12, 12), rand(-12, 12));
    s.position.set(x, y, z);
    K.fade(s, rand(0.8, 1.1), (k, dt = 0) => { v.y -= 20 * dt; s.position.addScaledVector(v, dt); if (s.position.y < 0.03) { s.position.y = 0.03; v.set(v.x * 0.4, Math.abs(v.y) * 0.25, v.z * 0.4); spin.multiplyScalar(0.5); }
      s.rotation.x += spin.x * dt; s.rotation.y += spin.y * dt; s.rotation.z += spin.z * dt; s.scale.setScalar(k > 0.8 ? (1 - k) / 0.2 : 1); });
  }
}
// The jar breaks: shards, a splash of brine, and a puddle of brine (2.5 m, 3 s) that fizzes.
function breakJar(jar, dur, dir) {
  const p = jar.position; jar.visible = false;
  shards(p.x, 0.6, p.z, 12, dir);
  K.flare(p.x, 0.7, p.z, 1.8, 0.15); K.flash(p.x, 0.8, p.z, 30, 0.3);
  K.P.emit(p.x, 0.6, p.z, { n: 34, spd: 5, up: 1, vy: 2, col: K.WHITE, col2: K.P1, life: 0.55, size: 0.3, grav: 9, drag: 1 });
  K.P.emit(p.x, 0.5, p.z, { n: 20, spd: 4, up: 0.8, vy: 1.5, col: PL, col2: K.P1, life: 0.6, size: 0.18, grav: 9 });
  K.wave(p.x, p.z, 0.3, 2.5, 0.35, 0.2, 0.45);
  const pool = sauce(2.5, { fleck: 1, wob: 0.45, glow: 0.45, op: 0.62, flow: 0.04, sheen: 0.3 }); pool.position.set(p.x, 0.035, p.z);
  const x = p.x, z = p.z;
  K.fade(pool, dur, (k, dt = 0) => {
    const u = pool.material.uniforms; pool.scale.setScalar(2.5 * (0.3 + 0.7 * easeOut3(k * dur / 0.25))); u.uA.value = k * dur > dur - 0.5 ? (dur - k * dur) / 0.5 : 1;
    for (let i_ = dt > 0 && k < 0.85 ? per(dt, 0.12) : 0; i_-- > 0;) { const a = rand(0, TAU), r = rand(0, 1.9); bubble(x + Math.cos(a) * r, z + Math.sin(a) * r, rand(0.15, 0.28)); }
    for (let i_ = dt > 0 && k < 0.85 ? per(dt, 0.3) : 0; i_-- > 0;) { const a = rand(0, TAU), r = rand(0, 2); K.P.emit(x + Math.cos(a) * r, 0.1, z + Math.sin(a) * r, { spd: 0.1, vy: 0.9, col: K.WHITE, col2: K.P1, life: 0.4, size: 0.14 }); }
  });
  return pool;
}

K.kit("gochu", {
  name: "Gochu", body: "#c94a6a",
  pal: { hot: "#fff1ec", main: "#ff5c8a", deep: "#b8144a", dark: "#2b1020" },
  note: "Язык Гочу — еда, ставшая магией: жар чили как розовый свет с кремово-белым сердцем, соус, бульон и рассол как глянцевая жидкость на полу (обычное смешение — бледный пол не выгорает добела), пар как мягкий дым кремово-розового тона. Его щипок — всегда две клешни, сходящиеся к середине, а не один серп. Чугун котла и глазурь кувшина — предметы, освещённые сценой. Сейчас у Гочу нет ни одного Spine-эффекта: всё ниже — код.",
  takes: {
    claw: {
      name: "Sear Claw · из засады", short: "Sear Claw", slot: "ЛКМ", key: "ЛКМ · основная атака", how: "code", loop: 2.4,
      cam: { pos: [2.2, 7.4, 7.8], look: [0, 0.3, 2.4] },
      now: "Общий конус-вспышка цвета способности (бледно-жёлтый, если усилен) и искры.",
      neu: "Щипок: две клешни-серпа сходятся с краёв конуса (2,75 м, 55° в каждую сторону) к середине; где они встречаются — щелчок света, веер искр чили, ожог-пятно на полу и струйка пара от прижжённого. Второй щипок — из засады (после Broth Steam): клешня заранее капает жаром и парит, клешни шире и горячее, щелчок — вспышка, кольцо и трещинки ожога.",
      time: "Замах 0,21 с · 2,75 м · 55° · из засады: 26 урона, замедление 45% на 1 с",
      parts: "две slash навстречу, scorch, вспышка, пар, искры", cost: "Дёшево: два плоских шейдера (+тёмная подложка) и пятно на щипок.",
      summary: "Две клешни-серпа сходятся к середине, щелчок света и ожог; из засады — горячее, с кольцом и паром.",
      init() {},
      frame(t, dt, ev) {
        const h = K.hero; K.foe.position.x = 0; K.foe.position.z = 1.7;
        if (t > 1.0) hotClaw(h, dt);
        if (ev(0.21)) pinch(h);
        if (ev(1.0)) { for (let i = 0; i < 6; i++) steam(h.position.x + rand(-0.8, 0.8), rand(0.4, 1.2), h.position.z + rand(-0.8, 0.8), 0.6, 1.8, { life: 1.1, op: 0.35, v: V(rand(-1, 1), 0.8, rand(-1, 1)) }); }
        if (ev(1.0 + 0.21 + 0.5)) pinch(h, { strong: true });
      },
    },
    tteok: {
      name: "Spicy Tteokbokki", short: "Tteokbokki", slot: "ПКМ", key: "ПКМ · бросок", how: "code", loop: 4.0, wide: true,
      cam: { wide: [6.5, 6.5, 5.5], wideLook: [0, 0.9, -1.4] },
      now: "Общее ядро снаряда (кремовое с розовым ореолом) и искры; на враге — общие частицы ожога.",
      neu: "В клешне на замахе — рисовая лепёшка в соусе, от неё валит пар. Летит кувыркаясь: кремовая, глазурь светится коралловым, за ней розовая лента жара, отрываются клочья пара и капли соуса. Попадание: брызги соуса (кремовые и розовые капли), пятно соуса на полу, клуб пара. Ожог 3 с: по врагу снизу вверх лижут маленькие языки чили, раз в секунду — вспышка тика.",
      time: "Замах 0,32 с · 19 м/с · 12 м · ожог 3 с (4 в секунду)",
      parts: "модель лепёшки, лента, пар, частицы, пятно соуса (sauce)", cost: "Дёшево: одна лента, один пол-шейдер на попадание, спрайты дыма.",
      summary: "Кувыркающаяся лепёшка в соусе с лентой жара и паром; брызги и пятно соуса, ожог — языки чили по телу.",
      init() { this.burnT = undefined; this.cake = K.hold(tteokMesh()); this.trail = K.hold(K.ribbon(0.5, 0.7, 0.7, { rough: 0.55, headSoft: 0.8, pal: TRAIL_PAL })); this.trail.visible = false; },
      frame(t, dt, ev) {
        const cast = 0.32, sp = 19, h = K.hero, hand = K.hand(h, 1.15), to = V(0, 1.1, K.foe.position.z + 0.3);
        const L = hand.distanceTo(to), d = (t - cast) * sp, fly = d >= 0 && d < L;
        this.cake.visible = t < cast || fly; this.trail.visible = fly || (d >= L && d < L + 2);
        if (t < cast) {
          this.cake.position.copy(hand); this.cake.rotation.set(0, 0, t * 4);
          K.glow(hand.x, hand.y, hand.z, 6 * t / cast);
          for (let i_ = dt > 0 ? per(dt, 0.25) : 0; i_-- > 0;) steam(hand.x, hand.y + 0.2, hand.z, 0.2, 0.7, { life: 0.7, op: 0.3 });
        }
        if (ev(cast)) { K.flare(hand.x, hand.y, hand.z, 1.4, 0.12); chiliSparks(hand.x, hand.y, hand.z, 8, 0, -1, 5); }
        if (fly) {
          const p = hand.clone().lerp(to, d / L); this.cake.position.copy(p); this.cake.rotation.set(-d * 1.6, 0, 0.3);
          K.aim(this.trail, p, to.clone().sub(hand), Math.min(d, 2.6), d); this.trail.material.uniforms.uFade.value = 1;
          K.glow(p.x, p.y, p.z, 8);
          if (dt > 0) {
            for (let i_ = per(dt, 0.5); i_-- > 0;) steam(p.x, p.y + 0.1, p.z + 0.2, 0.2, 0.8, { life: 0.6, op: 0.32, v: V(rand(-0.2, 0.2), 0.9, 0.6) });
            for (let i_ = per(dt, 0.6); i_-- > 0;) K.P.emit(p.x, p.y, p.z, { spd: 0.6, vy: -0.5, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.16, grav: 6, jit: 0.2 });
          }
        } else if (this.trail.visible) { this.trail.material.uniforms.uFade.value = Math.max(0, 1 - (d - L) / 2); }
        const hitT = cast + L / sp, f = K.foe.position;
        if (ev(hitT)) {
          K.flare(to.x, to.y, to.z, 2.4, 0.16); K.flash(to.x, 1.1, to.z, 60, 0.3);
          K.P.emit(to.x, to.y, to.z, { n: 18, spd: 5, up: 0.8, vy: 2, col: K.WHITE, col2: K.P1, life: 0.5, size: 0.24, grav: 9, dx: 0, dz: -1, cone: 1.2 });
          K.P.emit(to.x, to.y, to.z, { n: 10, spd: 4, up: 0.6, vy: 1.5, col: PL, col2: K.P1, life: 0.55, size: 0.16, grav: 9 });
          const sp2 = sauce(1.0, { wob: 0.6, fleck: 0.6, op: 0.9 }); sp2.position.set(f.x + 0.2, 0.035, f.z + 0.5); sp2.rotation.y = rand(0, TAU);
          K.fade(sp2, 2.4, (k) => { sp2.material.uniforms.uA.value = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3; sp2.scale.setScalar(1.0 * (0.4 + 0.6 * easeOut3(k * 8))); });
          for (let i = 0; i < 5; i++) steam(to.x + rand(-0.3, 0.3), to.y, to.z + rand(-0.3, 0.3), 0.6, 2.0, { life: 1.2, op: 0.45, v: V(rand(-0.8, 0.8), 1.1, rand(-0.8, 0.8)) });
          K.hop(0.15); this.burnT = 0;
        }
        if (this.burnT !== undefined && this.burnT < 3) {
          this.burnT += dt; burnOn(K.foe, dt); K.glow(f.x, 1, f.z, 4);
          if (Math.floor(this.burnT) !== Math.floor(this.burnT - dt) && this.burnT < 3) { K.flare(f.x, 1.0, f.z + 0.3, 1.2, 0.12); K.P.emit(f.x, 1, f.z + 0.3, { n: 8, spd: 2.5, vy: 1, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.2 }); }
        }
      },
      restart() { this.burnT = undefined; },
    },
    scuttle: {
      name: "Side Scuttle", slot: "Пробел", key: "Пробел · рывок", how: "code", loop: 4.0, wide: true,
      cam: { wide: [0, 12, 11], wideLook: [0, 0.4, 0.6] },
      now: "Розовое кольцо на старте и струя частиц назад; дорожка — общие зоны-кружки.",
      neu: "Рывок боком, по-крабьи (лицом вперёд, движется вбок): пыль и розовые брызги на толчке, у бёдер — низкая лента-росчерк. Позади ложится дорожка соуса чили (рисуется вслед за ним за 0,28 с): глянцевая розовая полоса с мазками вдоль хода, сливочными бликами и хлопьями перца, кромка светится. 3 с над ней поднимаются маленькие языки жара и пар. Враг, стоящий в соусе, горит, на тиках (0,5 с) — вспышка.",
      time: "Рывок 2,5–6,5 м за 0,28 с · дорожка 3 с, радиус 1,5 м · тик 0,5 с",
      parts: "лента, жидкость (sauce, полоса), частицы жара, пар", cost: "Дёшево: одна полоса пол-шейдера на 3 с, одна лента на 0,4 с.",
      summary: "Рывок боком с лентой у бёдер; за ним — глянцевая полоса соуса чили, над ней жар и пар 3 с.",
      init() {
        this.A = V(-3.3, 0, 2.2); this.B = V(3.2, 0, 2.2);
        const L = this.A.distanceTo(this.B), mid = this.A.clone().lerp(this.B, 0.5);
        this.trailFx = K.hold(sauce(1.15, { len: L / 2, stretch: 2.6, fleck: 1, wob: 0.45, glow: 1.2, op: 0.88 }));
        this.trailFx.position.set(mid.x, 0.035, mid.z); this.trailFx.rotation.y = K.angleOf(this.B.clone().sub(this.A)); this.trailFx.visible = false;
        this.streak = K.hold(K.ribbon(0.7, 0.4, 0.9, { rough: 0.45, headSoft: 0.6, pal: TRAIL_PAL })); this.streak.visible = false;
      },
      frame(t, dt, ev) {
        const go = 0.3, dur = 0.28, life = 3.0, A = this.A, B = this.B, h = K.hero, f = K.foe;
        f.position.x = 0.9; f.position.z = 1.4;
        const k = clamp01((t - go) / dur), ke = easeOut(k);
        h.position.copy(A).lerp(B, ke); h.rotation.y = Math.PI;
        if (ev(go)) { K.dustRing(A.x, A.z, 0.4, 6, { op: 0.3, speed: 2 }); K.wave(A.x, A.z, 0.3, 1.4, 0.28, 0.2, 0.7); K.P.emit(A.x, 0.4, A.z, { n: 14, spd: 4, dx: -1, dz: 0, cone: 0.8, up: 0.5, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.24, grav: 6 }); }
        const s = t - go;
        this.trailFx.visible = s >= 0 && s < life + 0.4;
        if (this.trailFx.visible) { const u = this.trailFx.material.uniforms; u.uReveal.value = 0.08 + 1.0 * ke; u.uA.value = s < life ? 1 : 1 - (s - life) / 0.4; }
        this.streak.visible = s >= 0 && s < dur + 0.18;
        if (this.streak.visible) {
          const head = h.position.clone().setY(0.55), dd = A.distanceTo(h.position);
          K.aim(this.streak, head, V(1, 0, 0), Math.min(dd, 3.2), dd); this.streak.material.uniforms.uFade.value = s < dur ? 1 : 1 - (s - dur) / 0.18;
          if (s < dur && dt > 0) K.P.emit(head.x, 0.3, head.z, { n: per(dt, 2), spd: 1.5, dx: -1, dz: 0, cone: 1, up: 0.5, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.2, grav: 4 });
        }
        if (ev(go + dur)) { K.dustRing(B.x, B.z, 0.3, 5, { op: 0.25, speed: 1.5 }); K.P.emit(B.x, 0.3, B.z, { n: 10, spd: 3, dx: 1, dz: 0, cone: 1, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.2 }); }
        // Heat over the trail while it lasts: flame licks and a few wisps of steam, pinned to the floor.
        if (s >= 0 && s < life && dt > 0) {
          const reach = ke;
          for (let i = per(dt, 2); i-- > 0;) { const q = rand(0, reach), p = A.clone().lerp(B, q); K.P.emit(p.x, 0.08, p.z + rand(-0.8, 0.8), { spd: 0.1, vy: 1.1, col: K.WHITE, col2: K.P1, life: 0.5, size: 0.2, size1: 0.04 }); }
          for (let i_ = per(dt, 0.08); i_-- > 0;) { const p = A.clone().lerp(B, rand(0, reach)); steam(p.x, 0.3, p.z + rand(-0.6, 0.6), 0.4, 1.3, { life: 1.2, op: 0.22 }); }
          const c = A.clone().lerp(B, reach * 0.5); K.glow(c.x, 0.6, c.z, 5);
        }
        // The foe stands in the sauce: burns, a flash on each tick.
        if (s > 0.2 && s < life + 1.5) burnOn(f, dt, s < life ? 1 : 0.5);
        for (let i = 0; i < 6; i++) if (ev(go + 0.2 + i * 0.5)) { K.flare(f.position.x, 0.9, f.position.z + 0.3, 1.1, 0.12); K.P.emit(f.position.x, 0.3, f.position.z, { n: 6, spd: 1.5, vy: 1.5, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.2 }); }
      },
    },
    steam: {
      name: "Broth Steam · Pepper Ambush", short: "Broth Steam", slot: "Q", key: "Q (Shift — EX)", how: "code", loop: 4.8, wide: true,
      cam: { wide: [2.5, 10.5, 9.5], wideLook: [-1.6, 0.6, -0.4] },
      now: "Густое облако частиц там, где началась вуаль, бледно-розовый диск; для своих — полупрозрачный Гочу; при выходе — облачко.",
      neu: "Вуаль: из-под ног вырывается клуб кремово-розового пара (мягкий дым, не частицы) и тёплое кольцо на полу; облако стоит на месте старта — враг видит, откуда он исчез. Гочу — полупрозрачный силуэт (так его видят свои), бежит быстрее, за ним тянется шлейф пара. На выходе пар разлетается кольцом, клешни уже горячие — щипок из засады. Каждый второй цикл — EX Pepper Ambush: в паре кружат хлопья перца, а щипок бросает в лицо облако молотого чили; на голове врага 2,5 с висит тёмно-сливовая пелена с розовыми искрами — ослеплён.",
      time: "Вуаль 2,2 с · ×1,25 скорости · виден с 2,5 м · EX: ослепление 2,5 с (видит на 4 м)",
      parts: "дым (пар), волна, полупрозрачный силуэт, две slash, частицы перца, тёмные спрайты пелены", cost: "Дёшево: только спрайты дыма и частицы; ни одного марша.",
      summary: "Клуб пара на месте старта, полупрозрачный бегун со шлейфом пара; EX — облако чили в лицо и сливовая пелена.",
      init() {
        this.n = 0; this.blind = 0;
        this.ghost = K.hold(K.figure(this.body ?? 0xc94a6a, 0x39d0ff)); this.ghost.visible = false;
        this.ghost.traverse((c) => { if (c.material) { c.material.transparent = true; c.material.opacity = 0.24; c.material.depthWrite = false; } });
        this.haze = [];
        for (let i = 0; i < 5; i++) { const s = K.hold(new THREE.Sprite(new THREE.SpriteMaterial({ map: K.smokeTex, color: "#2b1020", transparent: true, depthWrite: false, opacity: 0 }))); s.renderOrder = 6; s.visible = false; this.haze.push(s); }
      },
      restart() { this.n++; this.blind = 0; },
      frame(t, dt, ev) {
        const ex = this.n % 2 === 1, h = K.hero, f = K.foe, v0 = 0.3, out = 2.1;
        const P0 = V(0, 0, 4), P1 = V(-5.2, 0, 0.6), P2 = V(-1.3, 0, -4.7);
        const k = clamp01((t - 0.38) / (out - 0.38)), u = k;
        const pos = P0.clone().multiplyScalar((1 - u) ** 2).add(P1.clone().multiplyScalar(2 * u * (1 - u))).add(P2.clone().multiplyScalar(u * u));
        const tan = P1.clone().sub(P0).multiplyScalar(2 * (1 - u)).add(P2.clone().sub(P1).multiplyScalar(2 * u));
        h.position.copy(pos);
        if (t < out) h.rotation.y = K.angleOf(tan); else K.face(h, f.position);
        const veiled = t >= v0 && t < out;
        h.visible = !veiled; this.ghost.visible = veiled;
        this.ghost.position.copy(pos); this.ghost.rotation.y = h.rotation.y;
        if (ev(v0)) {
          const x = P0.x, z = P0.z;
          for (let i = 0; i < 14; i++) { const a = rand(0, TAU), r = rand(0.2, 1.3); steam(x + Math.cos(a) * r, rand(0.3, 1.2), z + Math.sin(a) * r, 1.0, rand(2.4, 3.2), { life: rand(1.8, 2.4), op: 0.5, v: V(Math.cos(a) * 1.4, rand(0.7, 1.3), Math.sin(a) * 1.4), delay: rand(0, 0.12) }); }
          K.wave(x, z, 0.3, 2.2, 0.5, 0.22, 0.4); K.flash(x, 1, z, 18, 0.4);
          K.P.emit(x, 0.6, z, { n: 14, spd: 2.5, vy: 1.4, col: K.WHITE, col2: K.P0, life: 0.6, size: 0.22, drag: 2, jit: 0.8 });
          if (ex) K.P.emit(x, 1.0, z, { n: 40, spd: 3, up: 0.6, vy: 1.5, col: K.P0, col2: K.P1, life: 1.2, size: 0.14, drag: 2.5, grav: 1.5, jit: 1.2 });
        }
        if (veiled && dt > 0) {
          for (let i_ = per(dt, 0.55); i_-- > 0;) steam(pos.x + rand(-0.3, 0.3), rand(0.4, 1.4), pos.z + rand(-0.3, 0.3), 0.45, 1.3, { life: 0.9, op: 0.24, v: V(rand(-0.2, 0.2), 0.6, rand(-0.2, 0.2)), tint: ex ? "#f9dde4" : STEAM });
          for (let i_ = ex ? per(dt, 0.4) : 0; i_-- > 0;) K.P.emit(pos.x, rand(0.6, 1.5), pos.z, { spd: 0.4, vy: 0.3, col: K.P0, col2: K.P1, life: 0.6, size: 0.13, grav: 1 });
        }
        if (t > out - 0.6 && t < out + 0.4) hotClaw(h.visible ? h : this.ghost, dt);
        if (ev(out)) { for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; steam(pos.x + Math.cos(a) * 0.4, 1.0, pos.z + Math.sin(a) * 0.4, 0.6, 1.8, { life: 0.8, op: 0.4, v: V(Math.cos(a) * 2.6, 0.5, Math.sin(a) * 2.6) }); } }
        if (ev(out + 0.21)) {
          const tip = pinch(h, ex ? { a: 1.1 } : { strong: true });
          if (ex) {
            const fp = f.position, dx = fp.x - pos.x, dz = fp.z - pos.z, dl = Math.hypot(dx, dz);
            K.P.emit(tip.x, 1.5, tip.z, { n: 40, spd: 6, dx: dx / dl, dz: dz / dl, cone: 0.6, up: 0.2, vy: 0.8, col: PL, col2: K.P1, life: 0.6, size: 0.14, drag: 3, grav: 2 });
            for (let i = 0; i < 6; i++) steam(fp.x + rand(-0.4, 0.4), 1.6 + rand(-0.2, 0.3), fp.z + rand(-0.4, 0.4), 0.6, 1.9, { life: 1.1, op: 0.55, tint: "#ff5c8a", v: V(dx / dl * 1.2 + rand(-0.4, 0.4), 0.3, dz / dl * 1.2 + rand(-0.4, 0.4)) });
            K.flare(fp.x, 1.7, fp.z, 1.6, 0.14); this.blind = 2.5;
          }
        }
        // Blind: a dark plum haze over the eyes, turning slowly, with pink pepper motes; fades in its last half-second.
        const b = this.blind ?? 0;
        for (let i = 0; i < this.haze.length; i++) {
          const s = this.haze[i]; s.visible = b > 0;
          if (!s.visible) continue;
          const a = K.time * 0.9 + (i / this.haze.length) * TAU, fp = f.position;
          s.position.set(fp.x + Math.cos(a) * 0.3, fp.y + 1.74 + 0.04 * Math.sin(a * 2), fp.z + Math.sin(a) * 0.3);
          s.scale.set(1.05, 0.55, 1); s.material.rotation = 0.2 * Math.sin(a); s.material.opacity = 0.9 * Math.min(1, (2.5 - b) / 0.15) * Math.min(1, b / 0.5);
        }
        if (b > 0) { this.blind = Math.max(0, b - dt); for (let i_ = dt > 0 ? per(dt, 0.35) : 0; i_-- > 0;) { const a = rand(0, TAU); K.P.emit(f.position.x + Math.cos(a) * 0.45, 1.75, f.position.z + Math.sin(a) * 0.45, { spd: 0.2, vy: -0.2, col: PL, col2: K.P1, life: 0.5, size: 0.13 }); } }
      },
    },
    toss: {
      name: "Pinch Toss", slot: "E", key: "E · контроль", how: "code", loop: 3.4,
      cam: { pos: [7.2, 6.2, 7.0], look: [0, 1.1, 1.6] },
      now: "Общий конус-вспышка и частицы; бросок через себя — только движение модели.",
      neu: "Замах: обе клешни наливаются жаром. Хват — две клешни сходятся (2,4 м, 40°), вспышка на враге. Враг летит дугой над головой Гочу на 2,5 м назад: за ним короткая розовая лента и искры по дуге. Приземление — пыль и кольцо. Каждый второй цикл позади стоит Кувшин кимчи: враг врезается в него — вспышка, кувшин разлетается черепками, брызги и лужа рассола; оглушение 1 с — кремово-розовые искры над головой.",
      time: "Замах 0,3 с · 2,4 м · 40° · перелёт 2,5 м за 0,25 с · слэм: оглушение 1 с, +10 урона",
      parts: "две slash, лента по дуге, волна, пыль, черепки, лужа рассола (sauce)", cost: "Дёшево: два плоских шейдера, лента; на слэм — лужа и десяток черепков.",
      summary: "Клешни хватают, враг летит дугой через Гочу с лентой жара; в кувшин — черепки, рассол и оглушение.",
      init() { this.n = 0; this.stun = 0; this.jar = K.hold(jarMesh()); this.jar.visible = false; this.arc = K.hold(K.ribbon(0.6, 0.5, 0.75, { rough: 0.5, headSoft: 0.5, pal: TRAIL_PAL })); this.arc.visible = false; },
      restart() { this.n++; this.stun = 0; },
      frame(t, dt, ev) {
        const h = K.hero, f = K.foe, slam = this.n % 2 === 1, cast = 0.3, fly = 0.3, from = -0.8, to = slam ? 3.35 : 3.5;
        h.position.set(0, 0, 1); h.rotation.y = Math.PI;
        this.jar.visible = slam && t < cast + fly; this.jar.position.set(0, 0.66, 4.75); this.jar.rotation.set(0, 0.4, 0);
        if (t < cast) { f.position.set(0, f.position.y, from); const k = t / cast; for (const s of [-1, 1]) { const hp = V(s * 0.45, 1.1, 0.5); K.glow(hp.x, hp.y, hp.z, 7 * k); for (let i_ = dt > 0 ? per(dt, 0.4) : 0; i_-- > 0;) K.P.emit(hp.x, hp.y, hp.z, { spd: 0.4, vy: 0.6, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.2 * (0.5 + k), jit: 0.2 }); } }
        if (ev(cast)) {
          pinch(h, { r: 2.4, half: 0.7, a: 1.1, sear: false });
          K.flare(0, 1.1, from, 1.8, 0.14); chiliSparks(0, 1.1, from, 12, 0, 1, 5, 1.2);
          K.hop(3.0); f.rotation.x = 0;
        }
        const k = clamp01((t - cast) / fly);
        if (t >= cast && t < cast + fly + 0.02) { f.position.z = from + (to - from) * k; f.rotation.x = -Math.sin(Math.PI * k) * 1.1; }
        this.arc.visible = t >= cast && t < cast + fly + 0.22;
        if (this.arc.visible) {
          const kk = Math.min(1, k), head = V(0, f.position.y + 0.95, f.position.z);
          const dir = V(0, 3.0 * Math.PI * Math.cos(Math.PI * kk), to - from);
          K.aim(this.arc, head, dir, Math.min(1.8, 0.2 + kk * 5), kk * 6); this.arc.material.uniforms.uFade.value = t < cast + fly ? 1 : 1 - (t - cast - fly) / 0.22;
          if (t < cast + fly && dt > 0) K.P.emit(head.x, head.y, head.z, { n: per(dt, 2), spd: 0.6, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.2, grav: 3, jit: 0.3 });
        }
        if (ev(cast + fly)) {
          f.rotation.x = 0; const p = f.position;
          K.dustRing(p.x, p.z, 0.5, 8, { op: 0.32, speed: 2.5 }); K.wave(p.x, p.z, 0.3, 1.5, 0.3, 0.18, 0.45);
          K.P.emit(p.x, 0.3, p.z, { n: 12, spd: 4, up: 0.4, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.2, drag: 3 });
          if (slam) { K.flash(0, 1, 4.2, 35, 0.35); K.flare(0, 1.0, 4.1, 2.0, 0.16); breakJar(this.jar, 3.4 - (cast + fly) - 0.05, V(0, 0, 1)); this.stun = 1; K.hop(0.2); }
        }
        if ((this.stun ?? 0) > 0) { this.stun -= dt; stunMotes(f, dt); }
      },
    },
    jar: {
      name: "Kimchi Jar", slot: "R", key: "R · компаньон", how: "code", loop: 6.0, wide: true,
      cam: { wide: [0, 13.5, 11.5], wideLook: [0.6, 0.4, -0.6] },
      now: "Модель кувшина; пыль на старте, искры на попадании; при разбитии — розовое кольцо и частицы.",
      neu: "Кувшин (тёмная глазурь, светящийся коралловый поясок — предмет в свете сцены) на замахе покачивается, поясок разгорается. Катится: ложится набок и вращается, за ним низкая розовая лента и пыль, с крышки летят капли рассола. Сбивает врага: вспышка, искры, отбрасывание 3 м. Отскок от стены: искры, пыль и кольцо. Встаёт укрытием: из-под крышки поднимаются пузырьки брожения. Гочу бросает в него токпокки — кувшин разлетается черепками, брызги и лужа рассола 2,5 м на 3 с: полупрозрачная, с хлопьями перца, пузырится.",
      time: "Замах 0,3 с · 14,5 м/с · 4–12 м · до 2 отскоков (+4 м) · 14 урона, отбрасывание 3 м · укрытие 4 с · рассол 2,5 м, 3 с",
      parts: "модель кувшина, лента, пыль, волна, черепки, лужа (sauce), пузыри-спрайты", cost: "Дёшево: одна лента на 0,7 с, один пол-шейдер лужи, спрайты.",
      summary: "Кувшин катится с лентой и каплями рассола, сбивает, отскакивает от стены, встаёт; разбит — черепки и лужа рассола.",
      init() {
        this.jar = K.hold(jarMesh()); this.spin = new THREE.Group(); this.outer = new THREE.Group();
        this.outer.add(this.spin); this.spin.add(this.jar); K.hold(this.outer);
        this.trail = K.hold(K.ribbon(0.9, 0.5, 0.75, { rough: 0.5, headSoft: 0.6, pal: TRAIL_PAL })); this.trail.visible = false;
        this.wall = K.hold(new THREE.Mesh(K.blockGeo(0.7, 1.8, 5, 3), K.stdMat("#8f877a"))); this.wall.position.set(3.95, 0.9, -2);
        this.cake = K.hold(tteokMesh()); this.cake.visible = false;
        this.ctrail = K.hold(K.ribbon(0.5, 0.7, 0.85, { rough: 0.5, headSoft: 0.8, pal: TRAIL_PAL })); this.ctrail.visible = false;
        const S = (this.S = V(-1.5, 0, 3)), d1 = (this.d1 = V(5.3, 0, -6).normalize());
        this.L1 = (2.95 - S.x) / d1.x; this.C = S.clone().addScaledVector(d1, this.L1);
        this.d2 = V(-d1.x, 0, d1.z); this.L2 = 3.0; this.E = this.C.clone().addScaledVector(this.d2, this.L2);
        const n = V(-d1.z, 0, d1.x); this.F0 = S.clone().addScaledVector(d1, 1.8).addScaledVector(n, -1.1);
      },
      restart() { this.broken = false; },
      frame(t, dt, ev) {
        const wind = 0.3, sp = 14.5, S = this.S, h = K.hero, f = K.foe, jar = this.jar;
        const t1 = wind + this.L1 / sp, t2 = t1 + this.L2 / sp, throwAt = 2.1, cast = 0.32;
        const hitT = wind + 1.8 / sp;
        if (t < hitT) f.position.set(this.F0.x, f.position.y, this.F0.z);
        this.outer.visible = !this.broken;
        jar.band.material.emissiveIntensity = 0.9 + (t < wind ? 1.4 * t / wind : t < t2 ? 1.4 : 0.6);
        // Where it is and how it lies.
        let pos, head, rolled = 0, lying = 0;
        if (t < wind) { pos = S.clone(); head = this.d1; jar.rotation.z = Math.sin(t * 34) * 0.07 * (t / wind); }
        else if (t < t1) { const s = (t - wind) * sp; pos = S.clone().addScaledVector(this.d1, s); head = this.d1; rolled = s; lying = Math.min(1, (t - wind) / 0.08); }
        else if (t < t2) { const s = (t - t1) * sp; pos = this.C.clone().addScaledVector(this.d2, s); head = this.d2; rolled = this.L1 + s; lying = 1; }
        else { pos = this.E.clone(); head = this.d2; lying = 1 - Math.min(1, (t - t2) / 0.14); }
        this.outer.position.set(pos.x, 0.66 - 0.02 * lying + (t >= t2 && t < t2 + 0.14 ? 0.25 * Math.sin(Math.PI * (t - t2) / 0.14) : 0), pos.z);
        this.outer.rotation.y = K.angleOf(head); this.spin.rotation.x = lying >= 1 ? rolled / 0.62 : 0;
        if (t >= wind) jar.rotation.z = (Math.PI / 2) * lying;
        if (ev(wind)) { K.dustRing(S.x, S.z, 0.4, 6, { op: 0.3, speed: 2 }); K.P.emit(S.x, 0.4, S.z, { n: 12, spd: 4, dx: -this.d1.x, dz: -this.d1.z, cone: 0.6, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.22 }); }
        const rolling = t >= wind && t < t2;
        this.trail.visible = t >= wind && t < t2 + 0.25;
        if (this.trail.visible) {
          const dist = Math.min(rolled || this.L1 + this.L2, 3), back = t < t1 ? this.d1 : this.d2;
          K.aim(this.trail, pos.clone().setY(0.25), back, t < t1 ? Math.min(dist, (t - wind) * sp) : Math.min(dist, (t - t1) * sp + 0.2), rolled);
          this.trail.material.uniforms.uFade.value = rolling ? 1 : 1 - (t - t2) / 0.25;
          if (rolling && dt > 0) {
            for (let i_ = per(dt, 0.5); i_-- > 0;) K.smoke(pos.x, 0.2, pos.z, V(rand(-0.5, 0.5), 0.4, rand(-0.5, 0.5)), 0.7, 0.4, 1.0, 0.25, "#c4b49a");
            K.P.emit(pos.x, 1.0, pos.z, { spd: 2, up: 0.5, vy: 2, col: PL, col2: K.P1, life: 0.45, size: 0.14, grav: 9 });
          }
          K.glow(pos.x, 0.8, pos.z, 6);
        }
        // Runs over the foe: knocked 3 m the way it rolls.
        if (ev(hitT)) { const p = f.position; K.flare(p.x, 1.0, p.z, 2.4, 0.15); K.flash(p.x, 1, p.z, 60, 0.3); chiliSparks(p.x, 1.0, p.z, 20, this.d1.x, this.d1.z, 7, 1); K.wave(p.x, p.z, 0.3, 1.4, 0.3, 0.2, 0.8); K.pushDir(this.d1, 3, 0.18); K.hop(0.3); }
        if (ev(t1)) { const c = this.C; K.flare(c.x + 0.5, 0.7, c.z, 2.0, 0.14); K.dustRing(c.x + 0.4, c.z, 0.3, 6, { op: 0.3, speed: 2 }); K.wave(c.x, c.z, 0.2, 1.2, 0.25, 0.18, 0.7); K.P.emit(c.x + 0.6, 0.7, c.z, { n: 16, spd: 6, dx: -1, dz: 0, cone: 1, up: 0.4, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.22, drag: 3 }); }
        if (ev(t2)) { K.dustRing(this.E.x, this.E.z, 0.5, 6, { op: 0.28, speed: 1.6 }); K.wave(this.E.x, this.E.z, 0.3, 1.1, 0.3, 0.18, 0.5); }
        // Standing as cover: fermentation fizz from under the lid.
        for (let i_ = t > t2 + 0.15 && !this.broken && dt > 0 ? per(dt, 0.35) : 0; i_-- > 0;) K.P.emit(pos.x + rand(-0.25, 0.25), 1.15, pos.z + rand(-0.25, 0.25), { spd: 0.1, vy: 0.8, col: K.WHITE, col2: K.P0, life: 0.6, size: 0.12, jit: 0.1 });
        // He throws a tteokbokki through it: the jar breaks into a puddle of brine.
        const hand = K.hand(h, 1.15), jt = V(this.E.x, 0.7, this.E.z);
        if (t >= throwAt - 0.4) K.face(h, this.E);
        const L = hand.distanceTo(jt), d = (t - throwAt - cast) * 19;
        this.cake.visible = (t >= throwAt && t < throwAt + cast) || (d >= 0 && d < L);
        this.ctrail.visible = d >= 0 && d < L + 1.5;
        if (t >= throwAt && t < throwAt + cast) { this.cake.position.copy(hand); }
        if (this.ctrail.visible) {
          const p = hand.clone().lerp(jt, Math.min(1, d / L)); this.cake.position.copy(p); this.cake.rotation.set(-d * 1.6, K.angleOf(jt.clone().sub(hand)), 0);
          K.aim(this.ctrail, p, jt.clone().sub(hand), Math.min(d, 2.4), d); this.ctrail.material.uniforms.uFade.value = d < L ? 1 : 1 - (d - L) / 1.5;
          for (let i_ = d < L && dt > 0 ? per(dt, 0.4) : 0; i_-- > 0;) steam(p.x, p.y, p.z, 0.2, 0.7, { life: 0.5, op: 0.3 });
        }
        if (ev(throwAt + cast + L / 19)) { this.broken = true; this.outer.visible = false; breakJar({ position: this.E.clone(), visible: true }, 3.0); }
      },
    },
    ramen: {
      name: "Crab Ramen", slot: "X", key: "X · ультимейт", how: "code", loop: 5.0, wide: true,
      now: "Старый код-эффект в ink/cel-стиле (отклонён): чугунный котёл с обводкой, полосатый бульон, лужа с пузырями.",
      neu: "Гочу вскидывает клешни: столбик жара вверх. Сверху падает чугунный котёл (предмет в свете сцены, лапша свисает через край), внутри светится бульон с лапшой, за котлом рвётся пар и капли бульона. Пол под ним: растёт тень, по радиусу 3,4 м разгорается тонкое кольцо, второе кольцо сходится к центру — отсчёт 0,8 с. Удар: вспышка, корона брызг бульона и лапши, клубы пара кольцом, волна. Котёл тонет в собственной луже: глянцевый бульон 3,4 м (красный BROTH), в нём пучки волнистой лапши и сливочные блики, медленно кружит, пузыри вздуваются и лопаются, пар поднимается 3,5 с; враг в луже горит.",
      time: "Каст 0,3 с · падение 0,8 с · радиус 3,4 м · лужа 3,5 с, тик 0,5 с · до 11 м",
      parts: "модель котла, жидкость (sauce с лапшой), кольца на полу, пар, пузыри, частицы", cost: "Средне: котёл — 8 мешей на ~2,5 с; отсчёт — 5 плоских мешей на 0,8 с; лужа — один пол-шейдер на 3,5 с; дым и пузыри — спрайты. Без марша.",
      summary: "Чугунный котёл с лапшой падает, кольца отсчитывают задержку; корона брызг и пара, лужа бульона с лапшой и пузырями.",
      init() {
        this.T = V(0, 0, -4.4); this.poolT = undefined;
        this.pot = K.hold(potMesh(1.2)); this.pot.visible = false;
        this.shadow = K.hold(K.floorMesh(`uniform float uA; ${K.GLSL.PALU} varying vec3 vL; void main(){ float l=length(vL.xz); gl_FragColor=vec4(uDark,smoothstep(1.0,0.2,l)*uA);
${K.GLSL.END}`, 1, { uA: { value: 0 } }, { additive: false, order: 1 }));
        this.shadow.position.set(this.T.x, 0.03, this.T.z);
        this.outerRing = K.hold(ringF(3.4, 0.09)); this.outerRing.position.set(this.T.x, 0.05, this.T.z);
        this.innerRing = K.hold(ringF(3.4, 0.12)); this.innerRing.position.set(this.T.x, 0.05, this.T.z);
        this.pool = K.hold(sauce(3.4, { noodle: 1, noodleF: 10, fleck: 0.3, wob: 0.3, glow: 0.9, flow: 0.07, op: 0.95, sheen: 0.6, pal: BROTH_PAL })); this.pool.position.set(this.T.x, 0.035, this.T.z); this.pool.visible = false;
      },
      frame(t, dt, ev) {
        const cast = 0.3, delay = 0.8, land = cast + delay, life = 3.5, T = this.T, h = K.hero, f = K.foe;
        f.position.x = 0.9; f.position.z = -5.4;
        const hand = K.hand(h, 1.5);
        if (t < cast) { K.glow(hand.x, hand.y, hand.z, 10 * t / cast); if (dt > 0) K.P.emit(hand.x, hand.y, hand.z, { spd: 0.5, vy: 5, col: K.WHITE, col2: K.P0, life: 0.35, size: 0.24, jit: 0.3 }); }
        if (ev(cast)) { K.flare(hand.x, hand.y + 0.4, hand.z, 1.8, 0.16); K.P.emit(hand.x, hand.y, hand.z, { n: 16, spd: 1, vy: 9, col: K.WHITE, col2: K.P0, life: 0.4, size: 0.24, jit: 0.3 }); steam(hand.x, 1.8, hand.z, 0.4, 1.2, { life: 0.8, op: 0.3 }); }
        // The fall: from above and toward the camera, accelerating, tumbling a little, steaming and spilling.
        const k = clamp01((t - cast) / delay), falling = t >= cast && t < land;
        const FROM = V(2.2, 10, 2.6);
        this.pot.visible = t >= cast && t < land + 1.6;
        if (falling) {
          const p = T.clone().addScaledVector(FROM, 1 - k * k); this.pot.position.copy(p);
          this.pot.rotation.set(0.5 * (1 - k), k * 1.5, -0.4 * (1 - k));
          if (dt > 0) {
            for (let i_ = per(dt, 0.7); i_-- > 0;) steam(p.x + rand(-0.5, 0.5), p.y + 1.2, p.z + rand(-0.5, 0.5), 0.5, 1.6, { life: 0.7, op: 0.38, v: V(0, 2.5, 0) });
            K.P.emit(p.x + rand(-0.6, 0.6), p.y + 0.9, p.z + rand(-0.6, 0.6), { spd: 0.5, vy: 2, col: K.WHITE, col2: K.P1, life: 0.5, size: 0.2, grav: 4 });
          }
          K.glow(p.x, p.y + 1, p.z, 8);
        }
        this.shadow.visible = this.outerRing.visible = this.innerRing.visible = falling;
        if (falling) {
          this.shadow.scale.setScalar(1.0 + 0.8 * k); this.shadow.material.uniforms.uA.value = 0.15 + 0.4 * k * k;
          this.outerRing.material.uniforms.uA.value = 0.2 + 0.45 * k; this.innerRing.material.uniforms.uR.value = 3.4 * (1 - k) + 0.2; this.innerRing.material.uniforms.uA.value = 0.55;
          K.glow(T.x, 0.5, T.z, 6 * k);
        }
        if (ev(land)) {
          this.pot.position.copy(T); this.pot.rotation.set(0, 1.5, 0);
          K.flash(T.x, 1.2, T.z, 140, 0.5); K.flare(T.x, 1.0, T.z, 5, 0.22);
          K.wave(T.x, T.z, 0.6, 3.8, 0.45, 0.35, 1.0); K.wave(T.x, T.z, 0.3, 2.4, 0.3, 0.25, 0.8);
          K.P.emit(T.x, 1.0, T.z, { n: 70, spd: 9, up: 1.2, vy: 3.5, col: K.WHITE, col2: K.P1, life: 0.9, size: 0.34, drag: 1.5, grav: 10, jit: 1.2 });
          K.P.emit(T.x, 1.0, T.z, { n: 24, spd: 6, up: 1.4, vy: 4, col: K.rgb(NOODLE), col2: PL, life: 0.8, size: 0.2, grav: 10, jit: 1 });
          for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + rand(-0.2, 0.2); steam(T.x + Math.cos(a) * 1.2, 0.6, T.z + Math.sin(a) * 1.2, 1.2, rand(3, 3.8), { life: rand(1.4, 1.9), op: 0.48, v: V(Math.cos(a) * 3, rand(1, 2), Math.sin(a) * 3), delay: rand(0, 0.08) }); }
          K.dustRing(T.x, T.z, 2.8, 10, { op: 0.25, speed: 3 });
          K.hop(0.25); this.poolT = 0; this.pool.visible = true;
        }
        if (t >= land && t < land + 1.6) { const s = (t - land) / 1.4; this.pot.position.y = -1.2 * easeOut(Math.min(1, s)) * Math.min(1, s * 1.5); this.pot.rotation.z = 0.1 * Math.sin(s * 3); }
        // The broth pool: spills out fast, simmers, fades in its last half-second.
        if (this.poolT !== undefined) {
          this.poolT += dt; const s = this.poolT, u = this.pool.material.uniforms;
          this.pool.visible = s < life;
          this.pool.scale.setScalar(3.4 * (0.25 + 0.75 * easeOut3(s / 0.3)));
          u.uA.value = s < life - 0.5 ? 1 : Math.max(0, (life - s) / 0.5);
          if (s < life - 0.3 && dt > 0) {
            for (let i_ = per(dt, 0.22); i_-- > 0;) { const a = rand(0, TAU), r = rand(0.6, 2.9); bubble(T.x + Math.cos(a) * r, T.z + Math.sin(a) * r, rand(0.2, 0.42)); }
            for (let i_ = per(dt, 0.3); i_-- > 0;) { const a = rand(0, TAU), r = rand(0, 2.8); steam(T.x + Math.cos(a) * r, 0.3, T.z + Math.sin(a) * r, 0.7, 2.2, { life: 1.6, op: 0.26, v: V(rand(-0.2, 0.2), 1.1, rand(-0.2, 0.2)) }); }
            K.glow(T.x, 0.8, T.z, 10);
          }
          if (s < life) burnOn(f, dt, 0.8);
          for (let i = 1; i <= 7; i++) if (ev(land + i * 0.5)) { K.P.emit(f.position.x, 0.3, f.position.z, { n: 6, spd: 1.5, vy: 1.6, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.2 }); }
        }
      },
      restart() { this.poolT = undefined; },
    },
  },
});
})();
