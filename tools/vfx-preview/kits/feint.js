// Feint: white and ink, a violet-blue sheen, a magenta glint. Her effects are feathers and tricks of the eye: a real
// feather (a drawing, tex/feint_feather.js) flying in a halo of violet light, glints like a mirror catching the sun,
// diamond sparks (a card, a rhombus), feathers fluttering down where a shot lands. Her doubles throw the same shot
// at half the damage: nothing in an effect may tell the real one from a double, so every throw here is drawn twice,
// by her and by a double, the same.
(() => {
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const ZZ = V(0, 0, 1), UP = V(0, 1, 0);
// Quick Feather (content: feint.ts): wind-up, speed, range; the feather's look in flight.
const CAST = 0.3, SPD = 32, RANGE = 9, FLEN = 1.0, FW = 0.27, SHOT_Y = 1.15, FOE_R = 0.45;
const CASTS = [0.05, 0.8], LOOP = 1.75;

const featherTex = new THREE.TextureLoader().load(K.tex.feintFeather);
featherTex.colorSpace = THREE.SRGBColorSpace;
featherTex.anisotropy = 4;

// A four-pointed star: the glint of a mirror (and of her magenta pin) when she throws and when a shot lands.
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

// ---------- one instanced quad for all her parts ----------
// A quad along its instance's z axis (length = the z column's length), as wide as its x column, turned about that
// axis to face the camera. instanceColor: r alpha, g a tint (a sheen on a feather, heat on a spark).
const AX_VERT = `varying vec2 vUv; varying float vA; varying float vT;
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); vec3 d=ax/max(L,1e-5);
  float W=length(M[0].xyz); vec3 side=normalize(cross(d,normalize(cameraPosition-c)));
  vec3 p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
const { PALU, NOISE, END } = K.GLSL;
// The feather itself, as drawn: normal blend, not tone-mapped, a little brighter than the drawing, its sheen lifting.
const FEATHER_FRAG = `uniform sampler2D uMap; uniform float uBright; ${PALU} varying vec2 vUv; varying float vA; varying float vT;
void main(){ vec4 tx=texture2D(uMap,vec2(1.0-vUv.y,vUv.x)); if(tx.a*vA<0.01) discard;
  vec3 c=tx.rgb*uBright+uMid*vT*tx.a*0.6;
  gl_FragColor=vec4(c,tx.a*vA);
  ${END}`;
// A ghost of the feather, an afterimage: the drawing washed toward the palette's violet, normal blend so it keeps its
// colour on a pale floor (additive, it burned to white pearls).
const GHOST_FRAG = `uniform sampler2D uMap; uniform float uGain; ${PALU} varying vec2 vUv; varying float vA; varying float vT; ${NOISE}
void main(){ vec4 tx=texture2D(uMap,vec2(1.0-vUv.y,vUv.x)); float l=dot(tx.rgb,vec3(0.3,0.5,0.2));
  vec3 c=mix(mix(uEdge,uMid,0.6),uCore,smoothstep(0.55,0.95,l))*uGain;
  gl_FragColor=vec4(c,tx.a*vA*0.75);
  ${END}`;
// A halo along the axis with a hot thread through it.
const GLOW_FRAG = `uniform float uGain; ${PALU} varying vec2 vUv; varying float vA; varying float vT; ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float halo=exp(-r2*3.2)*smoothstep(1.0,0.6,sqrt(r2)); float thread=exp(-(q.x*q.x*60.0+q.y*q.y*2.5));
  float v=(halo*0.45+thread*(0.9+vT))*vA;
  gl_FragColor=vec4(palCol(v*1.5+vT*0.4)*v*uGain,1.0);
  ${END}`;
// A diamond spark: a rhombus with a white-hot heart.
const DIA_FRAG = `uniform float uGain; ${PALU} varying vec2 vUv; varying float vA; varying float vT; ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float d=abs(q.x)+abs(q.y);
  float body=smoothstep(1.0,0.75,d); float heart=exp(-d*d*9.0);
  float v=(body*0.6+heart*1.1)*vA;
  gl_FragColor=vec4(palCol(v*1.3+vT*0.5)*v*uGain,1.0);
  ${END}`;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(), _d = V();
function axSet(frag, max, { additive = true, gain = 1, order = 3, map } = {}) {
  const m = K.mat(AX_VERT, frag, { uMap: { value: map ?? null }, uBright: { value: 1.25 } }, { additive, side: THREE.DoubleSide });
  m.uniforms.uGain.value = gain;
  if (!additive) m.depthWrite = false;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = order; K.hold(mesh);
  const s = {
    n: 0, mat: m,
    begin() { s.n = 0; },
    put(c, dir, len, w, a = 1, tint = 0) {
      if (s.n >= max || len < 0.005 || a < 0.005) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(c, _q, _s.set(w, 1, len));
      mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, tint, 0); s.n++;
    },
    end() { mesh.count = s.n; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; },
  };
  return s;
}

// ---------- small parts ----------
// The glint: a star that pops and turns a little as it goes.
function glint(p, size, dur, tint) {
  const sp = K.sprite(tint ?? "#ffffff", true, starTex); sp.material.toneMapped = false; sp.position.copy(p); sp.renderOrder = 11;
  const rot = rand(-0.3, 0.3);
  return K.fade(sp, dur, (k) => {
    const g = k < 0.2 ? easeOut(k / 0.2) : 1 - 0.35 * (k - 0.2) / 0.8;
    sp.scale.setScalar(size * g); sp.material.opacity = 1 - k * k; sp.material.rotation = rot + k * 0.5;
  });
}
// The floor's flash where a shot lands: a diamond outline opening along the shot, a soft fill.
const DIAMOND_FLOOR = `uniform float uK,uA; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float d=abs(p.x)/0.62+abs(p.y)/1.0;
  float edge=exp(-pow((d-uK)*7.0,2.0)); float fill=smoothstep(uK,uK*0.2,d)*0.3;
  float v=(edge*1.1+fill)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
function floorDiamond(x, z, angle) {
  const m = K.floorMesh(DIAMOND_FLOOR, 1.7, { uK: { value: 0.2 }, uA: { value: 0 } });
  K.under(m, 0.5); m.position.set(x, 0.05, z); m.rotation.y = angle;
  K.fade(m, 0.34, (k) => { const u = m.material.uniforms; u.uK.value = 0.25 + 1.2 * easeOut(k); u.uA.value = 1.5 * (1 - k) ** 1.3; });
}

// ---------- the take: what both versions share ----------
// Every throw: a wind-up at the hand, the release, the feather in flight, the hit. `trail` is what each version draws
// behind the feather (afterimages, or a streak); `peel` what it sheds on the way.
function quickFeather({ name, short, neu, summary, parts, cost, trail }) {
  let F, G, GH, D, throwers, flutter, sparks, ghosts;
  const place = () => {
    K.foe.position.set(0.6, 0, -3.1);
    K.ally.visible = true; K.ally.position.set(-2.9, 0, 2.3); K.ally.bodyMat.color.set("#2a2a33");
    for (const f of [K.hero, K.ally]) K.face(f, K.foe.position);
    K.face(K.foe, K.hero.position);
  };
  const target = () => K.foe.position.clone().setY(SHOT_Y);

  // A feather fluttering down: its axis swings, its width turns (the flat of the feather to the eye and back).
  const flut = (p, v, len, life) => flutter.push({ p: p.clone(), v, len, life, age: 0, roll: rand(0, TAU), rs: rand(7, 12) * (Math.random() < 0.5 ? -1 : 1),
    ph: rand(0, TAU), ws: rand(5, 8), h: V(rand(-1, 1), 0, rand(-1, 1)).normalize() });
  const spark = (p, v, len, w, life, tint = 0.6) => sparks.push({ p: p.clone(), v, len, w, life, age: 0, tint });

  function release(th) {
    const p0 = K.hand(th.fig, 1.35), to = target();
    const dir = to.clone().sub(p0).normalize();
    const flat = Math.hypot(to.x - p0.x, to.z - p0.z), full = to.distanceTo(p0);
    const stop = Math.min(RANGE, full - FOE_R * (full / flat));
    th.shot = { p0, dir, t0: th.cast + CAST, stop, hit: false, last: 0, ang: K.angleOf(dir) };
    glint(p0, 1.3, 0.16);
    K.flare(p0.x, p0.y, p0.z, 1.6, 0.14, K.pal.main);
    for (let i = 0; i < 6; i++) { const v = dir.clone().multiplyScalar(rand(6, 10)).add(V(rand(-2, 2), rand(-1, 2), rand(-2, 2))); spark(p0, v, 0.26, 0.1, rand(0.14, 0.22), 1); }
    K.P.emit(p0.x, p0.y, p0.z, { n: 10, spd: 7, dx: dir.x, dz: dir.z, cone: 0.4, vy: 0.4, col: K.WHITE, col2: K.P0, life: 0.2, size: 0.16, drag: 4 });
  }
  function hit(th, h) {
    const dir = th.shot.dir;
    glint(h, 2.6, 0.26);
    glint(h.clone().add(V(0, 0.05, 0)), 1.2, 0.2, K.pal.magenta);
    K.flare(h.x, h.y, h.z, 3.4, 0.24, K.pal.main);
    for (let i = 0; i < 12; i++) {
      const v = V(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 10)).addScaledVector(dir, rand(-3, 2));
      spark(h, v, rand(0.25, 0.4), rand(0.1, 0.14), rand(0.2, 0.32));
    }
    for (let i = 0; i < 6; i++) flut(h.clone().add(V(rand(-0.2, 0.2), rand(-0.1, 0.2), rand(-0.2, 0.2))), V(rand(-2.5, 2.5), rand(1, 2.6), rand(-2.5, 2.5)).addScaledVector(dir, -1), rand(0.3, 0.42), rand(0.9, 1.2));
    K.P.emit(h.x, h.y, h.z, { n: 18, spd: 5, vy: 1, up: 0.6, col: K.WHITE, col2: K.P1, life: 0.4, size: 0.2, drag: 3, grav: 2 });
    floorDiamond(K.foe.position.x, K.foe.position.z, th.shot.ang);
    // The slow (25%, 0.5 s): a thin violet ring drawing in at the feet.
    K.wave(K.foe.position.x, K.foe.position.z, 1.05, 0.45, 0.5, 0.12, 1.1);
    K.hop(0.12);
  }

  function windUp(th, k) {
    const hand = K.hand(th.fig, 1.35), to = target();
    const fwd = to.clone().sub(hand).normalize();
    const e = easeOut(k);
    const axis = UP.clone().lerp(fwd, e).normalize();
    const c = hand.clone().addScaledVector(UP, 0.28 * (1 - e)).addScaledVector(axis, -FLEN * 0.15);
    F.put(c, axis, FLEN * (0.7 + 0.3 * e), FW, Math.min(1, k * 3), 0.5 * e);
    G.put(c, axis, FLEN * 1.7, 0.5 + 0.4 * e, 0.35 + 0.65 * e, 0.3 * e);
    if (Math.random() < 0.7) {
      const o = V(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.7, 1.0)), at = hand.clone().add(o), v = o.clone().multiplyScalar(-1 / 0.22);
      K.P.emit(at.x, at.y, at.z, { spd: v.length(), dx: v.x / v.length(), dz: v.z / v.length(), cone: 0, vy: v.y, col: K.WHITE, col2: K.P0, life: 0.2, size: 0.15 });
    }
  }

  return {
    name, short, slot: "ЛКМ", key: "ЛКМ · основная атака", how: "code", loop: LOOP,
    cam: { pos: [7.5, 6.2, 4.2], look: [-0.4, 0.9, -0.2] },
    now: "Сейчас в игре: снаряд по умолчанию, белая «игла» (shape quill) с тёмным ореолом. Ни пера, ни бликов, попадание общее для всех.",
    neu,
    time: "Замах 0,3 с · 32 м/с · дальность 9 м · 9 урона + замедление 25% на 0,5 с · перезарядка 0,25 с. Двойник бросает то же самое с 50% урона, выглядит одинаково.",
    parts, cost, summary,
    init() {
      F = axSet(FEATHER_FRAG, 48, { additive: false, order: 5, map: featherTex });
      F.mat.uniforms.uBright.value = 1.3;
      G = axSet(GLOW_FRAG, 64, { gain: 1.7, order: 3 });
      GH = axSet(GHOST_FRAG, 48, { additive: false, gain: 1.25, order: 4, map: featherTex });
      D = axSet(DIA_FRAG, 96, { gain: 2.0, order: 6 });
      flutter = []; sparks = []; ghosts = [];
      throwers = [{ fig: K.hero }, { fig: K.ally }].map((th) => ({ ...th, ...trail.make() }));
      place();
    },
    restart() { place(); for (const th of throwers) { th.cast = null; th.shot = null; trail.idle(th); } },
    frame(t, dt, ev) {
      F.begin(); G.begin(); GH.begin(); D.begin();
      for (const th of throwers) {
        for (const c of CASTS) if (ev(c)) { th.cast = c; th.shot = null; }
        if (th.cast !== null && !th.shot) {
          const k = (t - th.cast) / CAST;
          if (k < 1) windUp(th, k); else release(th);
        }
        const s = th.shot;
        if (!s) { trail.idle(th); continue; }
        const d = (t - s.t0) * SPD;
        if (d < s.stop) {
          const head = s.p0.clone().addScaledVector(s.dir, d), c = head.clone().addScaledVector(s.dir, -FLEN / 2);
          F.put(c, s.dir, FLEN, FW, 1, 0.35 + 0.25 * Math.sin(d * 2.2));
          G.put(head.clone().addScaledVector(s.dir, -FLEN * 0.45), s.dir, FLEN * 2.0, 0.62, 1, 0.5);
          trail.fly(th, s, head, d, dt, { ghost: (p, dir) => ghosts.push({ p, dir, age: 0 }), flut, spark });
        } else {
          const h = s.p0.clone().addScaledVector(s.dir, s.stop);
          if (!s.hit) { s.hit = true; hit(th, h); }
          const k = (t - s.t0 - s.stop / SPD) / 0.12;
          if (k < 1) trail.after(th, s, h, k); else { trail.idle(th); th.shot = null; th.cast = null; }
        }
      }
      // Afterimages, sparks, feathers fluttering down: on their own clock.
      for (let i = ghosts.length - 1; i >= 0; i--) {
        const g = ghosts[i]; g.age += dt; const k = g.age / 0.2; if (k >= 1) { ghosts.splice(i, 1); continue; }
        GH.put(g.p, g.dir, FLEN * (1 + 0.1 * k), FW * (1 + 0.5 * k), (1 - k) ** 1.2);
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]; s.age += dt; const k = s.age / s.life; if (k >= 1) { sparks.splice(i, 1); continue; }
        s.v.multiplyScalar(Math.exp(-4 * dt)); s.v.y -= 6 * dt; s.p.addScaledVector(s.v, dt);
        D.put(s.p, s.v, s.len * (1 - 0.4 * k), s.w * (1 - 0.5 * k), 1 - k * k, s.tint * (1 - k));
      }
      for (let i = flutter.length - 1; i >= 0; i--) {
        const f = flutter[i]; f.age += dt; const k = f.age / f.life; if (k >= 1) { flutter.splice(i, 1); continue; }
        f.v.multiplyScalar(Math.exp(-3.2 * dt)); f.v.y -= 2.2 * dt; f.p.addScaledVector(f.v, dt);
        f.p.x += Math.cos(f.age * f.ws + f.ph) * 0.9 * dt; f.p.z += Math.sin(f.age * f.ws * 0.7 + f.ph) * 0.5 * dt;
        if (f.p.y < 0.06) { f.p.y = 0.06; f.v.set(0, 0, 0); }
        f.roll += f.rs * dt;
        const sw = Math.sin(f.age * f.ws + f.ph) * 0.75, axis = V(f.h.x * Math.cos(sw), Math.sin(sw) * 0.6, f.h.z * Math.cos(sw)).normalize();
        const flat = Math.max(0.22, Math.abs(Math.cos(f.roll))), a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        F.put(f.p, axis, f.len, f.len * 0.25 * flat, a, 0.8 * Math.sin(f.roll) ** 2);
        G.put(f.p, axis, f.len * 1.6, f.len * 0.7, a * 0.45, 0.2);
      }
      F.end(); G.end(); GH.end(); D.end();
    },
  };
}

K.kit("feint", {
  name: "Feint", body: "#2a2a33",
  pal: { hot: "#f6f2ff", main: "#9a7cff", deep: "#4630c4", dark: "#120f24", magenta: "#f76cff" },
  note: "Язык Фейнт: настоящее перо (рисунок из gpt-image) в фиолетовом ореоле, блики-звёзды как зайчик от зеркала, искры-ромбы (карта, обман), перья, слетающие вниз там, где выстрел попал. Яркое, чистое, без огня и дыма. Слева её двойник: он бросает то же самое, и по эффекту их не отличить, это правило набора.",
  takes: {
    deck: quickFeather({
      name: "Quick Feather · «Колода»", short: "ЛКМ · Колода",
      neu: "Замах: перо поднимается в руке и разворачивается к цели, вокруг сходятся искры, ореол растёт. Бросок: звёздный блик и веер искр-ромбов. Полёт: перо в ореоле, за ним веер его же призрачных копий (каждые 0,4 м, живут 0,2 с), как карты из колоды, и тонкий луч. Попадание: большой блик со звездой, вспышка, 12 искр-ромбов, 6 перьев кружатся вниз, на полу раскрывается ромб; тонкое кольцо стягивается к ногам на время замедления.",
      summary: "Перо в ореоле, за ним веер призрачных копий; попадание: звезда, ромбы, перья вниз",
      parts: "Перо, ореол, призраки и искры: четыре инстанс-меша на всех Фейнт и двойников (по одному вызову на вид), один тонкий луч на выстрел, ромб на полу (шейдер), кольцо замедления, звезда (спрайт).",
      cost: "Лёгкий: 4 инстанс-вызова на весь бой, луч на выстрел, ~30 частиц на попадание. Одна текстура пера 512×128 (18 КБ webp) и звезда 256×256 с холста.",
      trail: {
        make: () => ({ beam: K.hold(K.beam(0.055, 0.3, 1.5, { hot: 1.4 })) }),
        idle: (th) => { th.beam.visible = false; },
        fly(th, s, head, d, dt, { ghost }) {
          th.beam.visible = true; K.aim(th.beam, head.clone().addScaledVector(s.dir, -FLEN * 0.6), s.dir, Math.min(d, 1.8)); th.beam.material.uniforms.uFade.value = 1;
          while (s.last + 0.42 < d - FLEN * 0.5) { s.last += 0.42; ghost(s.p0.clone().addScaledVector(s.dir, s.last), s.dir.clone()); }
        },
        after(th, s, h, k) { K.aim(th.beam, h, s.dir, Math.min(s.stop, 1.8) * (1 - k)); th.beam.material.uniforms.uFade.value = 1 - k; },
      },
    }),
    streak: quickFeather({
      name: "Quick Feather · «Хромовый росчерк»", short: "ЛКМ · Росчерк",
      neu: "Замах и бросок те же. Полёт: перо ведёт за собой белый раскалённый росчерк (2,4 м) в широком фиолетовом ореоле, как блик, скользящий по хрому; по пути с него слетают мелкие перья. Попадание то же: звезда, вспышка, искры-ромбы, перья вниз, ромб на полу, кольцо замедления.",
      summary: "Перо ведёт белый росчерк в фиолетовом ореоле, по пути осыпаются мелкие перья",
      parts: "Те же инстанс-меши (перо, ореол, искры), плюс два меша на выстрел: белый луч и ореол-лента с шумом, привязанным к пути.",
      cost: "Лёгкий: как «Колода», на один меш больше на выстрел; лента считает шум (fbm) по всей длине, но она узкая.",
      trail: {
        make: () => ({ core: K.hold(K.beam(0.1, 0.25, 2.4, { hot: 1.7 })), halo: K.hold(K.ribbon(0.42, 0.55, 1.2, { rough: 0.6, headSoft: 0.25 })) }),
        idle: (th) => { th.core.visible = th.halo.visible = false; },
        fly(th, s, head, d, dt, { flut }) {
          const tail = head.clone().addScaledVector(s.dir, -FLEN * 0.55);
          th.core.visible = th.halo.visible = true;
          K.aim(th.core, tail, s.dir, Math.min(d, 2.4)); K.aim(th.halo, head, s.dir, Math.min(d + FLEN, 3.0), d);
          th.core.material.uniforms.uFade.value = th.halo.material.uniforms.uFade.value = 1;
          while (s.last + 1.5 < d) { s.last += 1.5; flut(s.p0.clone().addScaledVector(s.dir, s.last), V(rand(-1.2, 1.2), rand(0.4, 1.2), rand(-1.2, 1.2)).addScaledVector(s.dir, 2), rand(0.22, 0.3), rand(0.6, 0.8)); }
        },
        after(th, s, h, k) {
          K.aim(th.core, h, s.dir, Math.min(s.stop, 2.4) * (1 - k)); K.aim(th.halo, h, s.dir, Math.min(s.stop, 3.0) * (1 - k * 0.6), s.stop);
          th.core.material.uniforms.uFade.value = 1 - k; th.halo.material.uniforms.uFade.value = (1 - k) ** 1.5;
        },
      },
    }),
  },
});
})();
