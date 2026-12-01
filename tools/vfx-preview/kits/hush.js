// Hush: ash grey, soot charcoal, pewter, and one saturated colour, foxfire sulphur-lime (her lantern, the eye-spots of
// her wings). Every effect is dust and lantern light: soft scale-dust motes drifting, ash-grey puffs (normal blend),
// a pool or cone of foxfire light, wing shapes. Calm and slow; nothing bursts harder than it must. Dust, not earth:
// no rock, no cracks, nothing thrown up from the floor (that is Cairn's moss and stone).
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01 } = K;
// Colours (packages/content/src/champions/hush.ts): FOXFIRE is her signature, PALE and #5a6120 her particles, ASH the
// colour of Wingbeat. Particle colours go through K.rgb (linear, like the core's).
const FOXFIRE = "#d4e35a", PALE_HEX = "#f2f7b8", ASH = "#b9b6ae";
const PALE = K.rgb(PALE_HEX), FOX = K.rgb(FOXFIRE), OLIVE = K.rgb("#5a6120"), ASHC = K.rgb(ASH), SOOTC = K.rgb("#4a4843");
// An explicit `pal` passed to a core part must carry `yel` and `core` too (the core fills them only for K.pal; a
// missing one is read as white): `full` adds them as the core's normPal does.
const full = (p) => ({ yel: "#" + K.col(p.hot).lerp(K.col(p.main), 0.45).getHexString(), core: "#" + K.col(p.hot).lerp(K.col("#ffffff"), 0.35).getHexString(), ...p });
const PAL = full({ hot: PALE_HEX, main: FOXFIRE, deep: "#5a6120", dark: "#191b10" });
// Wingbeat's gust is ash, not foxfire (its `color` in content): a palette of her greys for the parts that take one.
// Additive grey over the pale floor burns white, so these greys are dark: over their soot partner they read as ash.
const ASH_PAL = full({ hot: "#a19e94", main: "#6e6b63", deep: "#36352f", dark: "#77746b" });
// A core floor part (slash, gust, line…) turned into dust: normal blend, its dark pass kept on, so it is drawn in its
// palette's `dark` at `op` of its strength. (Local; core.js could offer it as an option.)
const dustify = (m, op) => { m.material.blending = THREE.NormalBlending; m.material.uniforms.uUnder.value = op; m.renderOrder = 1; return m; };
const DUST_T = "#97948a", SOOT_T = "#2e2f24";

// ---------- small helpers ----------
// A mote of scale dust: pale, dying to olive, drifting.
const motes = (x, y, z, o = {}) => K.P.emit(x, y, z, { spd: 0.5, vy: 0.2, col: PALE, col2: OLIVE, life: 0.6, size: 0.16, drag: 1.5, ...o });
// Ash dust, normal blend (K.smoke tinted grey).
const ash = (x, y, z, v, life, s0, s1, op = 0.3, tint = DUST_T, delay = 0) => K.smoke(x, y, z, v, life, s0, s1, op, tint, delay);
// Regen drawn in her palette on a friend: motes rising off the body.
function regen(fig, rate, dt) {
  if (dt <= 0 || Math.random() > rate * dt * 60) return;
  const a = rand(0, TAU), r = rand(0.3, 0.5), p = fig.position;
  motes(p.x + Math.cos(a) * r, rand(0.2, 1.2), p.z + Math.sin(a) * r, { spd: 0.1, vy: rand(0.7, 1.1), life: 0.9, size: rand(0.1, 0.17), drag: 0.5, col2: FOX });
}
// A dust bolt's head: a foxfire halo, a pale heart. Two sprites.
function dustHead(s) {
  const g = new THREE.Group(), glow = K.sprite(FOXFIRE), core = K.sprite(PALE_HEX);
  glow.scale.setScalar(1.0 * s); core.scale.setScalar(0.38 * s); glow.material.opacity = 0.75; glow.renderOrder = core.renderOrder = 9;
  g.add(glow, core); return g;
}

// ---------- the wings: one drawing, two layers (canvas, drawn once) ----------
// A moth seen from above: forewings and hindwings, an eye-spot on each hindwing. `body` is the ash wing with a soot
// pupil (normal blend); `glow` is the foxfire light in it (additive): the iris ring, a glint, and `fill` of the wing.
function wingTex(layer, { fill = 0, eye = 1, vein = 0 } = {}) {
  return K.canvasTex(512, (g, s) => {
    const cx = s / 2, cy = s * 0.5;
    const wing = (sx, x, y, rx, ry, rot, a) => { g.save(); g.translate(cx + sx * x, cy + y); g.rotate(sx * rot); g.scale(rx, ry);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, a[0]); gr.addColorStop(0.7, a[1]); gr.addColorStop(1, a[2]);
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore(); };
    g.filter = "blur(5px)";
    for (const sx of [-1, 1]) {
      if (layer === "body") {
        wing(sx, 112, -44, 128, 66, -0.42, ["rgba(150,147,138,.9)", "rgba(118,115,107,.75)", "rgba(80,78,72,0)"]);
        wing(sx, 84, 48, 92, 70, 0.45, ["rgba(135,132,124,.9)", "rgba(105,102,95,.75)", "rgba(70,68,62,0)"]);
      } else if (fill > 0) {
        wing(sx, 112, -44, 128, 66, -0.42, [`rgba(242,247,184,${fill})`, `rgba(212,227,90,${fill * 0.7})`, "rgba(90,97,32,0)"]);
        wing(sx, 84, 48, 92, 70, 0.45, [`rgba(242,247,184,${fill * 0.9})`, `rgba(212,227,90,${fill * 0.6})`, "rgba(90,97,32,0)"]);
      }
    }
    g.filter = "blur(2px)";
    for (const sx of [-1, 1]) {
      const ex = cx + sx * 92, ey = cy + 52;
      if (layer === "body") {
        // The soot pupil, soft-edged.
        const gr = g.createRadialGradient(ex, ey, 0, ex, ey, 26); gr.addColorStop(0, "rgba(25,27,16,.95)"); gr.addColorStop(0.6, "rgba(25,27,16,.85)"); gr.addColorStop(1, "rgba(25,27,16,0)");
        g.fillStyle = gr; g.beginPath(); g.arc(ex, ey, 26, 0, TAU); g.fill();
      } else if (eye > 0) {
        // The foxfire iris: a soft ring around the pupil, and a glint.
        const gr = g.createRadialGradient(ex, ey, 0, ex, ey, 44);
        gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.36, "rgba(0,0,0,0)"); gr.addColorStop(0.5, `rgba(212,227,90,${eye})`);
        gr.addColorStop(0.62, `rgba(242,247,184,${eye})`); gr.addColorStop(0.78, `rgba(212,227,90,${eye * 0.6})`); gr.addColorStop(1, "rgba(90,97,32,0)");
        g.fillStyle = gr; g.beginPath(); g.arc(ex, ey, 44, 0, TAU); g.fill();
        const gl = g.createRadialGradient(ex - sx * 6, ey - 8, 0, ex - sx * 6, ey - 8, 8); gl.addColorStop(0, `rgba(250,252,225,${eye})`); gl.addColorStop(1, "rgba(250,252,225,0)");
        g.fillStyle = gl; g.beginPath(); g.arc(ex - sx * 6, ey - 8, 8, 0, TAU); g.fill();
        // A smaller spot on each forewing.
        const fx = cx + sx * 150, fy = cy - 58, f2 = g.createRadialGradient(fx, fy, 0, fx, fy, 18);
        f2.addColorStop(0, `rgba(242,247,184,${eye * 0.7})`); f2.addColorStop(0.5, `rgba(212,227,90,${eye * 0.45})`); f2.addColorStop(1, "rgba(90,97,32,0)");
        g.fillStyle = f2; g.beginPath(); g.arc(fx, fy, 18, 0, TAU); g.fill();
      }
    }
  });
}
const WING_BODY = wingTex("body"), WING_EYES = wingTex("glow", { eye: 1 }), WING_LIGHT = wingTex("glow", { fill: 0.8, eye: 0.7 });
// The same wings laid on the floor, as large as the Vigil: ash (normal blend) under foxfire light (additive). Unit
// square in xz; scale it. The head of the moth is toward -z.
function wingFloor() {
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mk = (map, add, order) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending })); m.renderOrder = order; return m; };
  g.add(mk(WING_BODY, false, 1), mk(WING_LIGHT, true, 3)); g.children[1].position.y = 0.005; return g;
}
const wingSprite = (map, add, op = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xffffff, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: op })); s.renderOrder = add ? 9 : 8; return s; };

// ---------- a pool of lantern light on the floor (Lantern Moth, Vigil, Lullaby) ----------
// Unit disc. uFill: the circle filling from its rim inward (a delay counting down; 1 = full). uK: how strong the light
// is (the lantern fed). Dust shadows drift through it by noise scrolled one way; the rim is a soft line of reach.
const POOL_FRAG = `uniform float uA,uK,uFill,uRim,uBody,uBurst,uSeed,uTime,uGain; ${K.GLSL.PALU} varying vec3 vL; ${K.GLSL.NOISE}
void main(){ vec2 p=vL.xz; float r=length(p);
  float inside=smoothstep(1.0,0.965,r);
  float fe=1.0-uFill; float filled=smoothstep(fe-0.05,fe+0.05,r)*inside;
  float n=fbm(vec3(p*2.4+vec2(uTime*0.07,uTime*0.11),uSeed));
  float fall=exp(-r*r*2.0);
  float body=filled*(0.05+0.3*fall*(0.7+0.6*uK))*(0.4+0.9*smoothstep(0.25,0.75,n))*uBody;
  float front=exp(-pow((r-fe)*20.0,2.0))*step(0.02,fe)*filled*0.6;
  float rim=exp(-pow((r-0.978)*48.0,2.0))*uRim;
  float v=(body+front*0.5+rim*0.32)*uA+uBurst*exp(-r*r*1.6)*(0.7+0.5*n);
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v*2.2,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*v*1.25*uGain,1.0);
  ${K.GLSL.END}`;
function lightPool(r, { rim = 1, under = 0.6, gain = 1 } = {}) {
  const m = K.floorMesh(POOL_FRAG, 1, { uA: { value: 0 }, uK: { value: 0 }, uFill: { value: 1 }, uRim: { value: rim }, uBody: { value: 1 }, uBurst: { value: 0 } }, { pal: PAL });
  m.material.uniforms.uGain.value = gain;
  if (under) K.under(m, under);
  m.scale.setScalar(r); return m;
}

// ---------- a cone of lantern light from a point down to the floor ----------
// Bright where it faces the camera, soft at its silhouette (no rim line), brighter near the lantern; dust drifts down.
const CONE_VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vW=position; vUv=uv; gl_Position=projectionMatrix*mv; }`;
const CONE_FRAG = `uniform float uA,uTime,uSeed; ${K.GLSL.PALU} varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv; ${K.GLSL.NOISE}
void main(){ float f=abs(dot(normalize(vN),normalize(vV))); float h=vUv.y; float a=atan(vW.z,vW.x);
  float n=fbm(vec3(cos(a)*2.0+uSeed,sin(a)*2.0,h*2.5+uTime*0.18));
  float v=pow(f,2.0)*(0.08+0.6*h*h)*(0.7+0.5*n)*uA;
  gl_FragColor=vec4(palCol(v*1.4)*v,1.0);
  ${K.GLSL.END}`;
function lightCone(rTop, rBot, h) {
  const m = K.timed(K.mat(CONE_VERT, CONE_FRAG, { uA: { value: 1 } }, { pal: PAL, side: THREE.DoubleSide }));
  const c = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 40, 1, true).translate(0, -h / 2, 0), m); c.renderOrder = 5; return c;
}

// ---------- the Lantern Moth stand-in ----------
// A fat ash moth, soot eyes, two wings that beat, a foxfire bulb under it (unlit, it is the light) with a halo.
function mothMesh() {
  const g = new THREE.Group(), ashM = K.stdMat("#b9b6ae"), soot = K.stdMat("#2b2a27"), pewter = K.stdMat("#8d9396", { metalness: 0.5, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), ashM); body.scale.set(1, 0.85, 1.1); g.add(body);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), soot); e.position.set(sx * 0.09, 0.05, 0.2); g.add(e); }
  g.wings = [];
  for (const sx of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(sx * 0.14, 0.06, -0.02);
    const f = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), ashM); f.scale.set(0.36, 0.025, 0.22); f.position.set(sx * 0.32, 0, 0.06);
    const h = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), ashM); h.scale.set(0.24, 0.022, 0.18); h.position.set(sx * 0.2, -0.01, -0.16);
    const spot = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), soot); spot.scale.set(0.07, 0.03, 0.06); spot.position.set(sx * 0.22, 0.004, -0.16);
    w.add(f, h, spot); g.add(w); g.wings.push(w);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 16).rotateX(Math.PI / 2), pewter); ring.position.y = -0.14; g.add(ring);
  g.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshBasicMaterial({ color: "#e4ee86" })); g.bulb.position.y = -0.3; g.add(g.bulb);
  g.halo = K.sprite(FOXFIRE); g.halo.position.y = -0.3; g.halo.material.opacity = 0.7; g.halo.material.depthTest = false; g.halo.renderOrder = 11; g.add(g.halo);
  return g;
}

// A flying dust: a head, a short soft tracer, motes and a little ash left in the air behind it.
function flyDust(o, p, dir, d, dt, s = 1) {
  o.head.position.copy(p);
  K.aim(o.beam, p, dir, Math.min(d, 1.8 * s), d);
  if (dt > 0) {
    motes(p.x, p.y, p.z, { n: 2, spd: 0.35, vy: rand(-0.15, 0.2), life: 0.9, size: 0.19 * s, jit: 0.2 });
    o.puffD = (o.puffD ?? 0) + dt;
    if (o.puffD > 0.045) { o.puffD = 0; ash(p.x, p.y - 0.05, p.z, V(rand(-0.2, 0.2), 0.12, rand(-0.2, 0.2)), 0.6, 0.3 * s, 0.85 * s, 0.3); }
  }
}
// A dust lands on a body: a soft flare, motes thrown on along the shot, a small ash puff.
function dustHit(x, y, z, dx, dz, s = 1) {
  K.flare(x, y, z, 1.5 * s, 0.16);
  K.P.emit(x, y, z, { n: Math.round(10 * s), spd: 3, dx, dz, cone: 0.9, col: PALE, col2: OLIVE, life: 0.4, size: 0.18, drag: 3 });
  ash(x, y, z, V(dx * 0.6, 0.3, dz * 0.6), 0.5, 0.35 * s, 0.9 * s, 0.25);
  K.glow(x, y, z, 6);
}

K.kit("hush", {
  name: "Hush", body: "#7a776e",
  pal: PAL,
  note: "Язык Хаш — пыль и свет фонаря. Самая тусклая палитра в игре (пепел, сажа, олово) несёт один насыщенный цвет — лисий огонь, серно-лаймовый #d4e35a: свет фонаря и глазки на крыльях. Пыльца-чешуйки дрейфуют медленно, серые пыльные облачка (обычный блендинг) держат форму, свет лежит мягким пятном или конусом. Тихо и спокойно: ничего не взрывается сильнее, чем нужно. От мха Кэрна отличает жёлтый оттенок, свет фонаря и пыль вместо земли: ни камней, ни трещин, ничего не летит из пола. Голубой из данных Eyespots (#39c6d6) не использован: он читается как союзный циан; глазки — лисий огонь вокруг сажевого зрачка.",
  takes: {
    mothdust: {
      name: "Mothdust · Swarm", short: "Mothdust", slot: "ЛКМ", key: "ЛКМ (Shift — EX)", how: "code", loop: 2.2, wide: true,
      now: "Общее ядро снаряда (бледное с лаймовым ореолом) без следа; через союзника — пара бледных частиц; попадание — общие искры.",
      neu: "Замах: пыльца стягивается к руке, фонарь теплеет. Полёт: маленькая головка лисьего огня, короткий мягкий след и чешуйки пыли, которые остаются висеть в воздухе и оседают, с лёгкой серой дымкой. Пыль проходит сквозь союзника: на нём оседают чешуйки, у ног — мягкое кольцо, и 1,5 с с него поднимаются бледные искорки (реген в её цвете, не в командном). Попадание: мягкая вспышка, пыль по направлению выстрела, серое облачко; замедление — оливковая пыль стекает с врага 0,5 с. Каждый второй повтор — EX Swarm: пять пылинок веером по 8°, каждая чуть порхает; союзник получает реген один раз (2 с).",
      time: "Замах 0,25 с (EX 0,3 с) · 18 м/с · 11 м · реген 4/с 1,5 с · EX: 5 × 8°, реген 6/с 2 с",
      parts: "спрайты (головка), луч-след, частицы, серые дымки", cost: "Дёшево: два спрайта и один луч на пылинку (EX — пять), частицы; ни одного объёма.",
      summary: "Головка лисьего огня, мягкий след и висящая пыльца; на союзнике — оседающие чешуйки и реген её цветом; EX — веер из пяти порхающих пылинок.",
      init() {
        this.n = 0;
        this.d = [];
        for (let i = 0; i < 5; i++) { const head = K.hold(dustHead(i === 2 ? 1.3 : 0.85)), beam = K.hold(K.beam(i === 2 ? 0.3 : 0.2, 0.5, 1.0, { pal: PAL, hot: 1.2 })); head.visible = beam.visible = false; this.d.push({ head, beam }); }
        this.restart(); this.n = 0;
      },
      restart() { this.n++; this.regenT = 0; this.slowT = 0; for (const o of this.d) { o.passed = o.done = false; o.puffD = 0; } },
      frame(t, dt, ev) {
        const ex = this.n % 2 === 1, cast = ex ? 0.3 : 0.25, sp = 18, range = 11;
        const h = K.hero, ally = K.ally; ally.visible = true; ally.position.set(-0.25, 0, -0.4); K.face(ally, V(-1.5, 0, -3));
        const hand = K.hand(h, 1.15), foe = K.foe.position;
        const base = V(foe.x - hand.x, 0, foe.z - hand.z).normalize();
        // Wind-up: dust drawn into the hand.
        if (t < cast) {
          const k = t / cast; K.glow(hand.x, hand.y, hand.z, 5 + 6 * k);
          if (dt > 0) { const a = rand(0, TAU), r = rand(0.5, 0.9); K.P.emit(hand.x + Math.cos(a) * r, hand.y + rand(-0.3, 0.3), hand.z + Math.sin(a) * r, { spd: 0, pull: 30, px: hand.x, pz: hand.z, col: PALE, col2: FOX, life: 0.25, size: 0.13 }); }
        }
        if (ev(cast)) { K.flare(hand.x, hand.y, hand.z, ex ? 1.6 : 1.1, 0.14); }
        const angs = ex ? [-16, -8, 0, 8, 16] : [0];
        const d = (t - cast) * sp;
        const toAlly = V(ally.position.x - hand.x, 0, ally.position.z - hand.z), toFoe = V(foe.x - hand.x, 0, foe.z - hand.z);
        this.d.forEach((o, i) => { if (!ex && i !== 2) { o.head.visible = o.beam.visible = false; } });
        angs.forEach((ag, j) => {
          const o = this.d[ex ? j : 2], a = (ag * Math.PI) / 180;
          const dir = base.clone().applyAxisAngle(V(0, 1, 0), a);
          // Where it stops: the foe if it meets it, else its range.
          const fAlong = toFoe.dot(dir), fSide = Math.abs(toFoe.x * dir.z - toFoe.z * dir.x);
          const hits = fSide < 0.7 + 0.3, stop = hits ? fAlong - 0.5 : range;
          const live = d >= 0 && d < stop && !o.done;
          o.head.visible = o.beam.visible = live;
          if (live) {
            // The swarm's dusts flutter a little across their line, like moths (the sim's path is straight).
            const wob = ex ? Math.sin(d * 2.6 + j * 1.7) * 0.12 : 0;
            const p = hand.clone().addScaledVector(dir, d).add(V(dir.z * wob, Math.sin(d * 3.1 + j) * (ex ? 0.06 : 0), -dir.x * wob));
            flyDust(o, p, dir, d, dt, ex ? 0.8 : 1);
            o.beam.material.uniforms.uFade.value = 1;
            K.glow(p.x, p.y, p.z, ex ? 4 : 5);
            // Through the ally: motes settle on them, a soft ring at their feet, regen for a while.
            const aAlong = toAlly.dot(dir), aSide = Math.abs(toAlly.x * dir.z - toAlly.z * dir.x);
            if (!o.passed && aSide < 0.7 && d >= aAlong) {
              o.passed = true;
              const first = this.regenT <= 0;
              this.regenT = ex ? 2 : 1.5;
              if (first) {
                const q = ally.position; K.wave(q.x, q.z, 0.35, 0.95, 0.4, 0.14, 0.6, { pal: PAL });
                K.P.emit(q.x, 1.7, q.z, { n: 14, spd: 0.8, vy: -0.5, col: PALE, col2: FOX, life: 0.7, size: 0.15, jit: 0.6, drag: 1 });
                K.flare(q.x, 1.2, q.z, 1.3, 0.2);
              }
            }
          }
          if (d >= stop && !o.done) {
            o.done = true; o.head.visible = o.beam.visible = false;
            const p = hand.clone().addScaledVector(dir, stop);
            if (hits) { dustHit(p.x, p.y, p.z, dir.x, dir.z, ex ? 0.8 : 1); K.hop(0.08); this.slowT = 0.5; }
            else { K.P.emit(p.x, p.y, p.z, { n: 6, spd: 0.6, vy: -0.2, col: PALE, col2: OLIVE, life: 0.6, size: 0.14 }); }
          }
        });
        if (this.regenT > 0) { this.regenT -= dt; regen(ally, ex ? 0.55 : 0.4, dt); }
        // The fading slow: olive dust running off the foe.
        if (this.slowT > 0 && dt > 0) { this.slowT -= dt; if (Math.random() < 0.5 * (this.slowT / 0.5) + 0.1) motes(foe.x + rand(-0.35, 0.35), rand(0.8, 1.5), foe.z + rand(-0.35, 0.35), { spd: 0.1, vy: -0.6, grav: 1.5, col: FOX, col2: OLIVE, life: 0.6, size: 0.13 }); }
      },
    },
    lullaby: {
      name: "Lullaby", slot: "ПКМ", key: "ПКМ · зона", how: "code", loop: 3.8, wide: true,
      cam: { wide: [0, 13, 9], wideLook: [0, 0.4, -2.2] },
      now: "Общий маркер зоны: кольцо-волна в цвете способности на спавне, общий взрыв (диск и частицы) по срабатыванию.",
      neu: "Бросок: с её ладони к точке уходит светящаяся пылинка. Задержка 0,9 с — круг «поёт»: мягкое кольцо досягаемости, свет заполняет круг от края к центру (видно, сколько осталось), два кольца сходятся к середине, сверху медленно, по спирали, падает пыльца. Срабатывание — тихо, без удара: свет круга вспыхивает и гаснет, тихое кольцо уходит наружу, пыль поднимается и зависает. Сон 1,8 с: враг клюёт носом, над головой медленно кружат три пылинки и сыплется пыльца.",
      time: "Замах 0,25 с · до 10 м · радиус 2,4 м · задержка 0,9 с · сон 1,8 с",
      parts: "свой пол-шейдер (пятно света с заполнением), волны, спрайт-пылинка, частицы", cost: "Дёшево: один плоский шейдер с тёмной подложкой, частицы.",
      summary: "Круг заполняется светом фонаря от края к центру, кольца сходятся, падает пыльца; сон — тихая вспышка и пылинки над головой.",
      init() {
        this.pool = K.hold(lightPool(2.4, { gain: 0.85 })); this.pool.visible = false; this.seed = K.hold(dustHead(0.9)); this.seed.visible = false;
        // Asleep: a small hush of light under the sleeper, three soft lights turning slowly over its head.
        this.bed = K.hold(lightPool(1.0, { rim: 0.5 })); this.bed.visible = false;
        this.zz = [0, 1, 2].map(() => { const s = K.hold(K.sprite(FOXFIRE)); s.visible = false; s.renderOrder = 9; return s; });
      },
      restart() { this.sleep = 0; },
      frame(t, dt, ev) {
        const cast = 0.25, flyT = 0.18, spawn = cast + flyT, burst = spawn + 0.9, R = 2.4;
        const foe = K.foe.position, C = V(0, 0, -5.4); K.foe.position.set(0, K.foe.position.y, -5.4);
        const hand = K.hand(K.hero, 1.3);
        if (t < cast) K.glow(hand.x, hand.y, hand.z, 6 * t / cast);
        // The thrown mote: a low arc to the point.
        const fk = (t - cast) / flyT; this.seed.visible = fk >= 0 && fk < 1;
        if (this.seed.visible) { const p = hand.clone().lerp(V(C.x, 0.3, C.z), fk); p.y += 2.2 * fk * (1 - fk); this.seed.position.copy(p); if (dt > 0) motes(p.x, p.y, p.z, { spd: 0.2, life: 0.4, size: 0.12 }); K.glow(p.x, p.y, p.z, 6); }
        const u = this.pool.material.uniforms; this.pool.position.set(C.x, 0.04, C.z);
        const s = t - spawn;
        this.pool.visible = s >= 0 && s < 0.9 + 0.8;
        if (this.pool.visible) {
          const fill = clamp01(s / 0.9);
          u.uFill.value = fill; u.uA.value = s < 0.9 ? Math.min(1, s / 0.12) * 0.9 : Math.max(0, 1 - (s - 0.9) / 0.8) * 0.6;
          u.uRim.value = s < 0.9 ? 1 : 0.5; u.uK.value = fill;
          u.uBurst.value = s >= 0.9 ? 0.15 * Math.exp(-(s - 0.9) * 5) : 0;
          // Pollen spiralling down into the circle while it sings.
          if (s < 0.9 && dt > 0) for (let i = 0; i < 2; i++) { const a = rand(0, TAU), r = rand(0.4, R); K.P.emit(C.x + Math.cos(a) * r, rand(1.6, 2.6), C.z + Math.sin(a) * r, { spd: 0.4, vy: -1.1, col: PALE, col2: FOX, life: 0.9, size: 0.13, pull: 0.6, px: C.x, pz: C.z }); }
          if (s < 0.9) K.glow(C.x, 1.4, C.z, 1.5 + 2 * fill);
        }
        if (ev(spawn)) { K.wave(C.x, C.z, 0.3, R, 0.3, 0.16, 0.4, { pal: PAL }); K.flare(C.x, 0.4, C.z, 1.2, 0.15); }
        for (const at of [0.1, 0.45]) if (ev(spawn + at)) K.wave(C.x, C.z, R * 0.95, 0.35, 0.45, 0.12, 0.28, { pal: PAL });
        if (ev(burst)) {
          K.flash(C.x, 1.4, C.z, 8, 0.5); K.wave(C.x, C.z, R * 0.6, R + 0.6, 0.6, 0.2, 0.4, { pal: PAL });
          for (let i = 0; i < 40; i++) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * R; K.P.emit(C.x + Math.cos(a) * r, 0.15, C.z + Math.sin(a) * r, { spd: 0.2, vy: rand(1, 2.4), drag: 2.2, col: PALE, col2: OLIVE, life: rand(1, 1.6), size: rand(0.12, 0.2) }); }
          for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ash(C.x + Math.cos(a) * 1.4, 0.4, C.z + Math.sin(a) * 1.4, V(Math.cos(a) * 0.4, 0.3, Math.sin(a) * 0.4), 1.2, 0.8, 1.8, 0.16); }
          this.sleep = 1.8;
        }
        // Asleep: the head nods, three motes turn slowly over it, pollen sifts down.
        if (this.sleep > 0) {
          this.sleep -= dt; const k = 1 - this.sleep / 1.8;
          const fade = Math.min(1, k * 5) * (this.sleep < 0.3 ? this.sleep / 0.3 : 1);
          K.foe.rotation.x = -0.22 * fade;
          const a = K.time * 1.4;
          this.zz.forEach((z, i) => { const q = a + (i * TAU) / 3; z.visible = true; z.position.set(foe.x + Math.cos(q) * 0.5, 2.25 + 0.08 * Math.sin(q * 2), foe.z + Math.sin(q) * 0.5); z.scale.setScalar(0.42); z.material.opacity = 0.85 * fade; });
          this.bed.visible = true; this.bed.position.set(foe.x, 0.045, foe.z); const bu = this.bed.material.uniforms; bu.uA.value = 0.7 * fade; bu.uK.value = 0.5;
          if (dt > 0 && Math.random() < 0.3) motes(foe.x + rand(-0.4, 0.4), 2.3, foe.z + rand(-0.4, 0.4), { spd: 0.05, vy: -0.45, life: 1, size: 0.12, drag: 0 });
        } else { K.foe.rotation.x = 0; this.bed.visible = false; this.zz.forEach((z) => (z.visible = false)); }
      },
    },
    flit: {
      name: "Flit", slot: "Пробел", key: "Пробел · рывок", how: "code", loop: 2.9, wide: true,
      cam: { wide: [0, 13, 10], wideLook: [1.2, 0.5, 1] },
      now: "Пуф частиц и кольцо на обоих концах; на месте ухода — серое облако частиц с лаймовыми искрами и плоский диск 2,5 м.",
      neu: "Замах 0,2 с: крылья складываются — пыль стягивается к ней, фонарь вспыхивает. Уход: она рассыпается облаком серой пыли на 2,5 м — облако держит форму (серые клубы, обычный блендинг), в глубине тлеет мягкий свет фонаря (один объём), пыльца медленно оседает; облако висит почти всё ослепление и редеет. Путь — короткая цепочка чешуек. Прибытие: мягкое кольцо и горсть пыльцы. Враг в облаке ослеплён 2 с: у головы держится сажевая дымка.",
      time: "Замах 0,2 с · до 7 м · облако 2,5 м · ослепление 2 с (видит на 4 м)",
      parts: "cloud (объём, 22 шага), серые дымки, частицы, волна", cost: "Средне: один марш-объём на ~1,6 с и десяток дымок.",
      summary: "Она рассыпается облаком серой пыли со светом фонаря внутри; враг в нём — с сажевой дымкой у глаз.",
      init() { this.cloud = K.hold(K.cloud({ steps: 22, gain: 0.15, flow: 0.25, dens: 0.6, pal: PAL })); this.cloud.visible = false; this.A = V(0, 0, 4); this.B = V(4.4, 0, -1.2); },
      restart() { this.blind = 0; },
      frame(t, dt, ev) {
        const cast = 0.2, go = cast, A = this.A, B = this.B, h = K.hero, R = 2.5;
        K.foe.position.set(-0.4, K.foe.position.y, 2.1); K.face(K.foe, A);
        h.position.copy(t < go ? A : B); K.face(h, t < go ? K.foe.position : B.clone().add(V(0, 0, -3)));
        if (t < cast) {
          const k = t / cast; K.glow(A.x, 1.2, A.z, 4 + 8 * k);
          if (dt > 0) for (let i = 0; i < 2; i++) { const a = rand(0, TAU), r = rand(0.9, 1.4); K.P.emit(A.x + Math.cos(a) * r, rand(0.5, 1.6), A.z + Math.sin(a) * r, { spd: 0, pull: 25, px: A.x, pz: A.z, col: PALE, col2: FOX, life: 0.2, size: 0.14 }); }
        }
        if (ev(go)) {
          K.flash(A.x, 1.2, A.z, 16, 0.4);
          this.cT = 0;
          for (let i = 0; i < 20; i++) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * R * 0.7; ash(A.x + Math.cos(a) * r, rand(0.4, 1.6), A.z + Math.sin(a) * r, V(Math.cos(a) * 1.2, 0.25, Math.sin(a) * 1.2), rand(1.6, 2.0), rand(1.1, 1.4), rand(2.0, 2.6), 0.42, i % 3 ? "#8a877e" : "#6f6c64", rand(0, 0.05)); }
          K.P.emit(A.x, 1, A.z, { n: 36, spd: 3, up: 0.4, vy: 0.4, drag: 2.4, col: PALE, col2: OLIVE, life: 1.2, size: 0.16, jit: 1.2 });
          // The path: a short string of scales between the two points.
          for (let i = 1; i < 12; i++) { const p = A.clone().lerp(B, i / 12); motes(p.x, 1 + 0.25 * Math.sin(i * 0.9), p.z, { spd: 0.15, vy: -0.1, life: 0.5 + i * 0.02, size: 0.13 }); }
          K.wave(B.x, B.z, 0.3, 1.3, 0.35, 0.18, 0.6, { pal: PAL }); K.flare(B.x, 1.1, B.z, 1.4, 0.18);
          K.P.emit(B.x, 1, B.z, { n: 14, spd: 1.6, vy: 0.3, drag: 2, col: PALE, col2: OLIVE, life: 0.6, size: 0.15, jit: 0.5 });
          this.blind = 2;
        }
        // The cloud: lantern light glowing deep in the dust, swelling, then thinning.
        this.cloud.visible = this.cT !== undefined && this.cT < 1.8;
        if (this.cloud.visible) {
          this.cT += dt; const k = this.cT / 1.8;
          this.cloud.position.set(A.x, 1.0, A.z); this.cloud.scale.setScalar(R * (0.75 + 0.25 * easeOut(this.cT / 0.4)));
          this.cloud.material.uniforms.uA.value = Math.min(1, this.cT / 0.12) * (k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5) * 0.85;
          if (dt > 0 && Math.random() < 0.6) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * R * 0.8; motes(A.x + Math.cos(a) * r, rand(0.6, 1.8), A.z + Math.sin(a) * r, { spd: 0.05, vy: -0.25, life: 1, size: 0.13, drag: 0 }); }
        }
        if (this.cT !== undefined && this.cT > 1.8) this.cT = undefined;
        // Blind: a soot haze at the foe's eyes.
        if (this.blind > 0) {
          this.blind -= dt; this.bd = (this.bd ?? 0) + dt; const f = K.foe.position;
          if (this.bd > 0.14) { this.bd = 0; ash(f.x + rand(-0.3, 0.3), 1.8, f.z + 0.25, V(rand(-0.2, 0.2), 0.05, rand(-0.1, 0.1)), 0.9, 0.8, 1.4, 0.5 * Math.min(1, this.blind / 0.4), "#4a4b40"); }
        }
      },
    },
    wingbeat: {
      name: "Wingbeat", slot: "Q", key: "Q · отталкивание", how: "code", loop: 2.9,
      now: "Общий плоский конус в пепельном цвете способности и частицы.",
      neu: "Замах 0,15 с: крылья отводятся назад — пыль стягивается за спину. Взмах: с её боков вперёд захлопываются два серпа-крыла, и из них в конус 4 м (50° в каждую сторону) бьёт порыв пепельной пыли: серые полосы по полу, клубы пыли летят вперёд, по фронту — тонкая кромка лисьего огня. Враг отлетает на 3,5 м; ослабление 2,5 с — с его плеч тяжело стекает сажевая пыль, тусклые оливковые чешуйки падают к ногам.",
      time: "Замах 0,15 с · конус 4 м, 50° в каждую сторону · отбрасывание 3,5 м за 0,2 с · ослабление 35% 2,5 с",
      parts: "gust ×2 (пепел, кромка лисьего огня), slash ×2 (крылья), серые дымки, частицы", cost: "Дёшево: четыре плоских шейдера на 0,3 с, дымки.",
      summary: "Два крыла-серпа захлопываются, порыв пепельной пыли с кромкой лисьего огня; ослабленный враг — сажевая пыль стекает с плеч.",
      init() {},
      restart() { this.weak = 0; },
      frame(t, dt, ev) {
        const h = K.hero, cast = 0.15, f = h.rotation.y, hp = h.position;
        if (t < cast) K.foe.position.set(0, 0, 1.4);
        if (t < cast) {
          const k = t / cast; K.glow(hp.x, 1.3, hp.z + 0.4, 6 * k);
          if (dt > 0) for (let i = 0; i < 2; i++) { const a = rand(-1.2, 1.2), sx = Math.sign(a) || 1; K.P.emit(hp.x + sx * rand(0.6, 1.1), rand(0.8, 1.6), hp.z + rand(-0.2, 0.4), { spd: 0, pull: 30, px: hp.x, pz: hp.z + 0.5, col: ASHC, col2: SOOTC, life: 0.15, size: 0.15 }); }
        }
        if (ev(cast)) {
          // The wings clap forward from her sides, and the gust: ash is dust, not light, so both are drawn in normal
          // blend (the core parts' dark pass, kept on, in ash grey); only a thin front of foxfire is light.
          dustify(K.slash(hp.x, hp.z, f, { r: 1.9, inner: 0.25, arc: 1.25, dur: 0.2, trail: 0.7, a: 1.2, pal: ASH_PAL, under: 0 }), 0.55);
          dustify(K.slash(hp.x, hp.z, f, { r: 1.9, inner: 0.25, arc: 1.25, dur: 0.2, trail: 0.7, a: 1.2, pal: ASH_PAL, under: 0, flip: true }), 0.55);
          dustify(K.gust(hp.x, hp.z, f, { r: 4.2, arc: 0.95, dur: 0.36, len: 0.5, a: 1.3, pal: ASH_PAL, under: 0 }), 0.6);
          K.gust(hp.x, hp.z, f, { r: 4.0, arc: 0.9, dur: 0.3, len: 0.06, a: 0.32, pal: PAL, under: 0.5 });
          K.flash(hp.x, 1.2, hp.z - 1.2, 14, 0.25);
          for (let i = 0; i < 9; i++) { const a = f + rand(-0.8, 0.8), sp = rand(5, 8); ash(hp.x + Math.sin(a) * 0.8, rand(0.5, 1.4), hp.z + Math.cos(a) * 0.8, V(Math.sin(a) * sp, 0.2, Math.cos(a) * sp), rand(0.5, 0.7), 0.5, 1.4, 0.3, i % 2 ? DUST_T : "#8d8a81"); }
          for (const s of [-0.6, -0.2, 0.2, 0.6]) K.P.emit(hp.x + Math.sin(f + s) * 0.7, 1.1, hp.z + Math.cos(f + s) * 0.7, { n: 6, spd: 9, dx: Math.sin(f + s), dz: Math.cos(f + s), cone: 0.25, col: PALE, col2: ASHC, life: 0.35, size: 0.15, drag: 3 });
          K.pushDir(V(Math.sin(f), 0, Math.cos(f)), 3.5, 0.2); K.hop(0.2);
          const q = K.foe.position; dustHit(q.x, 1.1, q.z, Math.sin(f), Math.cos(f), 0.8);
          this.weak = 2.5;
        }
        // Weakened: soot running off the shoulders, dull olive scales falling to the feet.
        if (this.weak > 0 && dt > 0) {
          this.weak -= dt; this.wd = (this.wd ?? 0) + dt; const q = K.foe.position, fade = Math.min(1, this.weak / 0.4);
          if (this.wd > 0.14) { this.wd = 0; for (const sx of [-1, 1]) ash(q.x + sx * rand(0.15, 0.4), 1.55, q.z + 0.15, V(sx * 0.15, -1.1, 0), 0.8, 0.4, 0.9, 0.5 * fade, SOOT_T); }
          if (Math.random() < 0.35) K.P.emit(q.x + rand(-0.4, 0.4), 1.4, q.z + rand(-0.3, 0.3), { spd: 0, vy: -0.4, grav: 2.5, col: OLIVE, col2: K.rgb("#2b2d18"), life: 0.6, size: 0.14 });
        }
      },
    },
    eyespots: {
      name: "Eyespots", slot: "E", key: "E · контроль", how: "code", loop: 2.7, wide: true,
      cam: { wide: [0, 12, 8.5], wideLook: [0, 0.8, -1.6] },
      now: "Общее ядро снаряда: бледное с бирюзовым ореолом #39c6d6 (почти союзный циан), без следа; общие искры на попадании.",
      neu: "Замах 0,3 с: у руки раскрывается пара маленьких глазков. Полёт: пыльный сгусток крупнее Mothdust, за ним мягкая лента пыли и серая дымка. Попадание: над врагом раскрываются крылья с глазками — пепельные крылья, сажевые зрачки, радужка из лисьего огня — распахиваются за 0,12 с, держатся и тают. Страх 1,1 с: враг пятится прочь, над головой — пара маленьких горящих глазков. Бирюза из данных не используется: она читается как союзный циан.",
      time: "Замах 0,3 с · 20 м/с · 9 м · страх 1,1 с",
      parts: "лента, спрайты (головка, крылья — рисунок на canvas, два слоя), частицы", cost: "Дёшево: лента и четыре спрайта.",
      summary: "Пыльный сгусток раскрывается над врагом крыльями с глазками лисьего огня; испуганный враг пятится с глазками над головой.",
      init() {
        this.head = K.hold(dustHead(1.35)); this.head.visible = false;
        this.trail = K.hold(K.ribbon(0.45, 0.7, 0.75, { rough: 0.6, headSoft: 0.8, pal: PAL })); this.trail.visible = false;
        this.wb = K.hold(wingSprite(WING_BODY, false)); this.wg = K.hold(wingSprite(WING_EYES, true)); this.wb.visible = this.wg.visible = false;
        this.mini = K.hold(wingSprite(WING_EYES, true, 0.8)); this.mini.visible = false;
        this.cast = K.hold(wingSprite(WING_EYES, true, 0.8)); this.cast.visible = false;
      },
      restart() { this.hitT = undefined; this.puffD = 0; },
      frame(t, dt, ev) {
        const cast = 0.3, sp = 20, h = K.hero; if (t < 0.32) K.foe.position.set(0, 0, -4);
        const hand = K.hand(h, 1.2), foe = K.foe.position, to = V(foe.x, 1.2, foe.z), dir = to.clone().sub(hand).setY(0).normalize();
        const stop = hand.distanceTo(to) - 0.5;
        // Wind-up: a small pair of eye-spots opens at her hand.
        this.cast.visible = t < cast;
        if (this.cast.visible) { const k = t / cast; this.cast.position.set(hand.x, hand.y + 0.35, hand.z); this.cast.scale.set(0.9 * easeOut(k * 1.4), 0.45 * easeOut(k * 1.4), 1); this.cast.material.opacity = 0.75; K.glow(hand.x, hand.y, hand.z, 7 * k); }
        const d = (t - cast) * sp, fly = d >= 0 && d < stop;
        this.head.visible = this.trail.visible = fly;
        if (fly) {
          const p = hand.clone().addScaledVector(dir, d); this.head.position.copy(p);
          K.aim(this.trail, p, dir, Math.min(d, 2.4), d);
          if (dt > 0) { motes(p.x, p.y, p.z, { n: 2, spd: 0.4, life: 0.6, size: 0.15, jit: 0.25 }); this.puffD += dt; if (this.puffD > 0.04) { this.puffD = 0; ash(p.x, p.y, p.z, V(0, 0.15, 0), 0.6, 0.35, 0.9, 0.18); } }
          K.glow(p.x, p.y, p.z, 7);
        }
        const hitT = cast + stop / sp;
        if (ev(hitT)) {
          this.hitT = 0; K.flash(foe.x, 1.5, foe.z, 18, 0.4); K.flare(foe.x, 1.3, foe.z + 0.3, 2, 0.16);
          K.P.emit(foe.x, 1.4, foe.z + 0.2, { n: 18, spd: 3.5, up: 0.5, col: PALE, col2: OLIVE, life: 0.5, size: 0.16, drag: 3 });
          ash(foe.x, 1.4, foe.z + 0.3, V(0, 0.4, 0.3), 0.7, 0.6, 1.5, 0.25);
          K.hop(0.12); K.foe.rotation.y = Math.PI; K.pushDir(V(0, 0, -1), 2.2, 1.1);
        }
        // The wings flash open over the foe, hold, and melt; fear makes it back away from her.
        if (this.hitT !== undefined) {
          this.hitT += dt; const s = this.hitT, open = easeOut3(s / 0.12), fade = s < 0.5 ? 1 : Math.max(0, 1 - (s - 0.5) / 0.35);
          const W = 4.2 * (0.25 + 0.75 * open) * (1 + 0.04 * Math.min(1, s / 0.5)), H = W * 0.5;
          this.wb.visible = this.wg.visible = fade > 0;
          for (const w of [this.wb, this.wg]) { w.position.set(foe.x, 2.2, foe.z + 0.2); w.scale.set(W, H * (0.6 + 0.4 * open), 1); }
          this.wb.material.opacity = 0.9 * fade; this.wg.material.opacity = (s < 0.2 ? 1.0 : 0.85) * fade;
          if (s < 0.5) K.glow(foe.x, 2, foe.z + 0.5, 4 * fade);
          const fear = s < 1.1;
          this.mini.visible = fear && s > 0.25;
          if (this.mini.visible) { this.mini.position.set(foe.x, 2.35, foe.z); this.mini.scale.set(0.8, 0.4, 1); this.mini.material.opacity = 0.75 * Math.min(1, (s - 0.25) / 0.15) * (s > 0.9 ? (1.1 - s) / 0.2 : 1); }
          if (!fear) K.foe.rotation.y = 0;
        }
      },
    },
    lantern: {
      name: "Lantern Moth", slot: "R", key: "R · компаньон", how: "code", loop: 5.2,
      cam: { pos: [0, 9.5, 10.5], look: [0, 0.6, 0.6] },
      now: "Модель мотылька, его брюшко светится; пока висит — плоский полупрозрачный диск и кольцо досягаемости 3,5 м; команда — кольцо в цвете команды.",
      neu: "Посыл: мотылёк слетает с плеча к точке, за ним цепочка пыльцы. Повиснув, он зажигает фонарь: сверху вниз падает мягкий конус света, на полу — пятно света 3,5 м, ярче к середине, по нему медленно плывут тени пыли, край — тихая линия досягаемости; в луче оседает пыльца. Хаш и союзник в свете — с них поднимаются искорки (реген в её цвете). Посреди — её Mothdust проходит сквозь мотылька: фонарь вспыхивает и разгорается на ступень (3 → 4/с), пятно светлее. Конец — свет гаснет.",
      time: "Полёт 12 м/с, до 10 м · висит 6 с (здесь укорочено до ~4 с) · свет 3,5 м · реген 3/с, +1 за пыль, до 7",
      parts: "свой пол-шейдер (пятно света), конус света, модель-заглушка, спрайты, частицы", cost: "Дёшево–средне: плоский шейдер с подложкой и открытый конус (две большие прозрачные поверхности) на всё время, частицы.",
      summary: "Мотылёк вешает фонарь: мягкий конус света и пятно 3,5 м с плывущими тенями пыли; пыль сквозь него — фонарь разгорается.",
      init() {
        this.moth = K.hold(mothMesh());
        this.pool = K.hold(lightPool(3.5)); this.pool.visible = false;
        this.cone = K.hold(lightCone(0.18, 3.1, 1.55)); this.cone.visible = false;
        this.sh = { head: K.hold(dustHead(1)), beam: K.hold(K.beam(0.2, 0.5, 0.9, { pal: PAL, hot: 1.2 })) }; this.sh.head.visible = this.sh.beam.visible = false;
        this.P = V(0, 1.85, 0.4);
      },
      restart() { this.fed = false; this.feedT = undefined; },
      frame(t, dt, ev) {
        const h = K.hero, ally = K.ally, P = this.P, go = 0.25, start = V(-1.0, 1.6, 4.9), fly = start.distanceTo(P) / 12, hang = go + fly, end = 4.5;
        h.position.set(0.35, 0, 3.0); K.face(h, V(0.35, 0, -6)); K.foe.position.set(0.35, K.foe.position.y, -6.5);
        ally.visible = true; ally.position.set(-1.9, 0, 1.3); K.face(ally, V(0, 0, -4));
        // The moth: on her shoulder, then flown to its point, bobbing on quick wingbeats.
        const k = clamp01((t - go) / fly), m = this.moth;
        const pos = start.clone().lerp(P, easeOut(k)); pos.y += Math.sin(K.time * 4) * 0.06 + (k > 0 && k < 1 ? 0.5 * Math.sin(Math.PI * k) : 0);
        m.position.copy(pos); m.rotation.y = k < 1 && t > go ? Math.atan2(P.x - start.x, P.z - start.z) : Math.PI;
        const beat = Math.sin(K.time * 26) * 0.55; m.wings[0].rotation.z = -beat; m.wings[1].rotation.z = beat;
        if (t > go && t < hang && dt > 0) motes(pos.x, pos.y - 0.2, pos.z, { spd: 0.2, vy: -0.2, life: 0.6, size: 0.12 });
        // The light: how strong (3 → 4 after the dust) and whether it hangs.
        const on = t >= hang && t < end + 0.5, life = t < hang ? 0 : t < end ? Math.min(1, (t - hang) / 0.3) : Math.max(0, 1 - (t - end) / 0.5);
        const lk = this.fed ? 0.25 : 0;
        this.pool.visible = this.cone.visible = on && life > 0;
        this.pool.position.set(P.x, 0.04, P.z); this.cone.position.set(P.x, P.y - 0.25, P.z);
        const u = this.pool.material.uniforms; u.uA.value = life * (0.65 + 0.3 * lk); u.uK.value = lk; u.uFill.value = 1;
        u.uBurst.value = this.feedT !== undefined ? 0.35 * Math.exp(-this.feedT * 5) * life : 0;
        this.cone.material.uniforms.uA.value = life * (0.55 + 0.3 * lk) + (this.feedT !== undefined ? 0.5 * Math.exp(-this.feedT * 6) : 0);
        const bulb = 1 + 0.3 * lk + (this.feedT !== undefined ? 0.4 * Math.exp(-this.feedT * 6) : 0);
        m.bulb.scale.setScalar(bulb); m.halo.scale.setScalar((0.9 + 1.4 * life) * bulb); m.halo.material.opacity = 0.45 + 0.35 * life;
        K.glow(pos.x, pos.y - 0.3, pos.z, 2 + 2.5 * life * (1 + 0.5 * lk));
        if (ev(hang)) { K.wave(P.x, P.z, 0.4, 3.5, 0.5, 0.25, 0.55, { pal: PAL }); K.flare(P.x, P.y - 0.3, P.z, 1.8, 0.2); }
        if (on && life > 0 && dt > 0) {
          // Pollen settling in the beam; the two friends in it are healed.
          if (Math.random() < 0.7) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * 2.6; motes(P.x + Math.cos(a) * r * 0.5, rand(0.6, 1.6), P.z + Math.sin(a) * r * 0.5, { spd: 0.05, vy: -0.3, life: 1.3, size: rand(0.1, 0.15), drag: 0, col2: FOX }); }
          regen(h, 0.22 * (1 + lk), dt); regen(ally, 0.22 * (1 + lk), dt);
        }
        // Her Mothdust through the moth: it flares up and burns a step brighter.
        const st = 2.1, hand = K.hand(h, 1.15), aim = V(0.35, 1.15, -6.5), dir = aim.clone().sub(hand).normalize(), d = (t - st) * 18, L = hand.distanceTo(aim) - 0.5;
        const sh = this.sh; sh.head.visible = sh.beam.visible = d >= 0 && d < L;
        if (sh.head.visible) flyDust(sh, hand.clone().addScaledVector(dir, d), dir, d, dt);
        const throughD = P.clone().setY(hand.y).sub(hand).dot(dir);
        if (ev(st + throughD / 18)) { this.fed = true; this.feedT = 0; K.flash(P.x, P.y, P.z, 16, 0.4); K.flare(P.x, P.y - 0.3, P.z, 2.4, 0.22); K.P.emit(P.x, P.y - 0.2, P.z, { n: 16, spd: 2, vy: 0.6, col: PALE, col2: FOX, life: 0.5, size: 0.17 }); K.wave(P.x, P.z, 1.5, 3.5, 0.45, 0.2, 0.45, { pal: PAL }); }
        if (this.feedT !== undefined) this.feedT += dt;
        if (ev(st + L / 18)) dustHit(aim.x, aim.y, aim.z + 0.5, 0, -1);
      },
    },
    vigil: {
      name: "Vigil", slot: "X", key: "X · ультимейт", how: "code", loop: 3.6, wide: true,
      now: "Общий круг канала в цвете способности (без заливки) и диск на каждом тике; своего эффекта нет.",
      neu: "Она поднимает фонарь: над ней раскрываются огромные крылья из света фонаря с глазками (спрайт, медленно дышат), от фонаря вверх — мягкий столб света. На полу — пятно света 5 м, по нему плывут тени пыли, край — тихая линия. Пыльца поднимается по всему кругу. Каждый тик (0,5 с) — тихое кольцо-выдох от неё к краю. Союзник в круге — с него идут искорки (реген 10/с), враг — замедлен: на него оседает пепел, оливковая пыль тянется у ног, он идёт медленно. Конец: крылья складываются, свет гаснет, пыльца уходит вверх.",
      time: "Канал 2,5 с · радиус 5 м · тик 0,5 с · реген союзникам 10/с · замедление врагов 30%",
      parts: "свой пол-шейдер (пятно 5 м), спрайт-крылья, pillar, волны, частицы, серые дымки", cost: "Средне: большой плоский шейдер с подложкой, столб и спрайт на 2,5 с; без марша.",
      summary: "Крылья из света фонаря над ней, пятно света 5 м, выдох-кольцо на каждом тике; союзник лечится, враг вязнет в пепле.",
      init() {
        this.pool = K.hold(lightPool(5)); this.pool.visible = false; this.pool.material.uniforms.uBody.value = 0.35;
        this.wings = K.hold(wingFloor()); this.wings.visible = false;
        this.col = K.hold(K.pillar(0.45, 3.2, { rise: 0.5, pal: PAL })); this.col.visible = false;
      },
      restart() { this.sd = 0; },
      frame(t, dt, ev) {
        const h = K.hero, ally = K.ally, s = t - 0.3, D = 2.5, on = s >= 0 && s < D, R = 5;
        h.position.set(0, 0, 0.8); K.face(h, V(0, 0, -4));
        ally.visible = true; ally.position.set(-2.6, 0, 0.2); K.face(ally, V(0, 0, -4));
        // The foe walks in, slowed to 70% inside the circle.
        const fz = -4.6 + 1.2 * clamp01(t / 0.3) + (s > 0 ? Math.min(s, D) * 0.6 * 0.7 * 0.8 : 0) + (s > D ? (s - D) * 0.6 : 0);
        K.foe.position.set(2.2, K.foe.position.y, Math.min(fz, -1)); K.face(K.foe, h.position);
        const life = s < 0 ? 0 : on ? Math.min(1, s / 0.25) : Math.max(0, 1 - (s - D) / 0.45);
        const hp = h.position, hand = K.hand(h, 1.5);
        if (t < 0.3) K.glow(hand.x, hand.y, hand.z, 12 * t);
        if (ev(0.3)) { K.flash(hp.x, 2, hp.z, 18, 0.5); K.flare(hand.x, hand.y + 0.3, hand.z, 2.4, 0.25); K.wave(hp.x, hp.z, 0.5, R, 0.55, 0.3, 0.6, { pal: PAL }); }
        this.pool.visible = this.col.visible = this.wings.visible = life > 0; const wd = this.wings.children[0], wl = this.wings.children[1];
        if (life > 0) {
          const u = this.pool.material.uniforms; this.pool.position.set(hp.x, 0.04, hp.z); u.uA.value = 0.85 * life; u.uK.value = 0.6; u.uFill.value = 1;
          this.col.position.set(hp.x, 0, hp.z); this.col.material.uniforms.uA.value = 0.32 * life;
          // The wings: opened over 0.3 s, breathing slowly as a whole; folded at the end.
          const open = on ? easeOut3(s / 0.3) : Math.max(0, 1 - (s - D) / 0.35);
          const breath = 1 + 0.04 * Math.sin(Math.max(0, s) * 2.4);
          this.wings.position.set(hp.x, 0.05, hp.z - 0.6); this.wings.scale.set(9.4 * open * breath, 1, 9.4 * (0.75 + 0.25 * open));
          wd.material.opacity = 0.6 * life; wl.material.opacity = 0.5 * life;
          K.glow(hp.x, 2.6, hp.z, 4 * life);
          if (dt > 0) for (let i = 0; i < 2; i++) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * R; motes(hp.x + Math.cos(a) * r, 0.15, hp.z + Math.sin(a) * r, { spd: 0.05, vy: rand(0.5, 0.9), life: 1.4, size: rand(0.1, 0.16), drag: 0.3, col2: FOX }); }
        }
        if (on) {
          for (let i = 1; i <= 5; i++) if (ev(0.3 + i * 0.5)) {
            K.wave(hp.x, hp.z, 0.8, R, 0.5, 0.2, 0.28, { pal: PAL });
            const a = ally.position; K.P.emit(a.x, 1, a.z, { n: 8, spd: 0.6, vy: 1, col: PALE, col2: FOX, life: 0.8, size: 0.15, jit: 0.5 });
            const f = K.foe.position; ash(f.x, 1.7, f.z, V(0, -0.5, 0), 0.8, 0.5, 1, 0.3, DUST_T);
          }
          regen(ally, 0.6, dt);
          // Slowed: ash settles on the foe, olive dust drags at its feet.
          this.sd += dt; const f = K.foe.position;
          if (this.sd > 0.12 && dt > 0) { this.sd = 0; ash(f.x + rand(-0.4, 0.4), 0.25, f.z + rand(-0.2, 0.5), V(0, 0.1, 0.3), 0.7, 0.3, 0.7, 0.28, DUST_T); }
          if (dt > 0 && Math.random() < 0.4) K.P.emit(f.x + rand(-0.4, 0.4), rand(1.2, 2), f.z + rand(-0.3, 0.3), { spd: 0, vy: -0.8, grav: 1, col: ASHC, col2: OLIVE, life: 0.6, size: 0.13 });
        }
        if (ev(0.3 + D)) { K.P.emit(hp.x, 1.5, hp.z, { n: 30, spd: 1.2, vy: 1.6, drag: 1, col: PALE, col2: OLIVE, life: 1.1, size: 0.15, jit: 2 }); }
      },
    },
  },
});
})();
