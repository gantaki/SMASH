// The wind-up gathers (docs/VFX_GUIDE.md §0 "The wind-up gathers", ADR 0062): the standard every wind-up follows,
// drawn on a neutral palette, against what the game draws now (Units.ts: a plain sphere that grows in a straight line
// and trembles). Each champion later puts its own object on this curve; here it is a calm ball of light.
(() => {
const { THREE, V, rand, TAU, clamp01, easeOut } = K;

// The curve: kept in step with apps/client/src/game/render/vfx/gather.ts.
const G = { start: 0.3, grow: 1.5, dim: 0.4, coreFrom: 0.45, pullFrom: 0.3, light: 0.45, lightUpTo: 0.3, heavyFrom: 0.9, ready: 0.15, swell: 0.15, readyFrom: 0.45, fade: 0.2, spread: 0.4 };
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const weight = (total) => G.light + (1 - G.light) * clamp01((total - G.lightUpTo) / (G.heavyFrom - G.lightUpTo));
function look(k, total) {
  const p = clamp01(k), left = (1 - p) * total;
  const ready = total >= G.readyFrom ? smooth(1 - left / G.ready) : 0;
  return { size: weight(total) * (G.start + (1 - G.start) * p ** G.grow) * (1 + G.swell * ready), glow: G.dim + (1 - G.dim) * p, core: smooth((p - G.coreFrom) / (1 - G.coreFrom)), pull: G.pullFrom + (1 - G.pullFrom) * p, ready };
}
function fadeOut(from, t) { const u = clamp01(t / G.fade), left = (1 - u) * (1 - u); return { size: from.size * (1 + G.spread * u), glow: from.glow * left, core: from.core * left, pull: 0, ready: 0 }; }

/** The radius of a heavy shot in flight (m): what a full gather grows to. */
const FULL = 0.42;
const SPEED = 40;

// A soft ring for the last moment's swell.
const ringTex = K.canvasTex(128, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
  r.addColorStop(0, "rgba(255,255,255,0)"); r.addColorStop(0.55, "rgba(255,255,255,.9)"); r.addColorStop(0.75, "rgba(255,255,255,.25)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});

/** One caster's gather: the ball, its halo, its ring, the sparks drawn in, and the shot it becomes. */
function caster(fig) {
  const c = {
    fig,
    ball: K.hold(K.orb({ tail: 1, steps: 22, gain: 1, flow: 1.6, rough: 0.6, core: 0 })),
    // A soft deep-coloured backing (normal blend) so the light keeps its colour on a pale floor; no edge.
    back: K.hold(K.sprite(K.pal.deep, false)),
    halo: K.hold(K.sprite(K.pal.main)),
    ring: K.hold(K.sprite(K.pal.main, true, ringTex)),
    shot: K.hold(K.orb({ tail: 2.6, steps: 20, gain: 0.8, flow: 5, rough: 0.6, core: 0.3 })),
    trail: K.hold(K.ribbon(0.5, 0.7, 1.0, { rough: 0.4, headSoft: 0.5 })),
    acc: 0, flying: null, last: null, cut: -1,
  };
  c.shot.rotation.y = Math.PI; // its tail streams back toward the caster (it flies toward -z)
  hide(c);
  return c;
}
function hide(c) { c.back.visible = c.ball.visible = c.halo.visible = c.ring.visible = c.shot.visible = c.trail.visible = false; }

/** Draw a gather of look `L` at the caster's hand. */
function draw(c, L, dt) {
  const hand = K.hand(c.fig, 1.35), r = FULL * L.size;
  c.back.visible = c.ball.visible = c.halo.visible = true;
  c.back.position.copy(hand); c.back.scale.setScalar(r * 3.4); c.back.material.opacity = 0.25 + 0.3 * L.glow; c.back.renderOrder = 4;
  c.ball.position.copy(hand); c.ball.scale.setScalar(r);
  const u = c.ball.material.uniforms; u.uGain.value = 0.22 + 0.5 * L.glow; u.uCoreW.value = 0.45 * L.core;
  c.halo.position.copy(hand); c.halo.scale.setScalar(r * (3.2 + 0.8 * L.ready)); c.halo.material.opacity = 0.08 + 0.17 * L.glow;
  c.ring.visible = L.ready > 0.01;
  if (c.ring.visible) { c.ring.position.copy(hand); c.ring.scale.setScalar(r * 2 * (3.0 - 1.6 * L.ready)); c.ring.material.opacity = 0.6 * L.ready; }
  // Sparks drawn in from about a metre, more of them and faster as it fills.
  c.acc += dt * 70 * L.pull;
  while (c.acc >= 1) {
    c.acc -= 1;
    const a = rand(0, TAU), d = rand(0.9, 1.3), y = rand(-0.45, 0.55), life = 0.36 - 0.14 * L.pull;
    const px = hand.x + Math.cos(a) * d, pz = hand.z + Math.sin(a) * d;
    K.P.emit(px, hand.y + y, pz, { spd: d / life, dx: -Math.cos(a), dz: -Math.sin(a), cone: 0.05, vy: -y / life, col: K.P0, col2: K.WHITE, life, size: 0.14 + 0.1 * L.pull });
  }
  c.last = L;
}

/** The release: a flash at the hand, and what grew is what flies. */
function release(c, to) {
  const hand = K.hand(c.fig, 1.35), r = FULL * (c.last?.size ?? 1);
  c.back.visible = c.ball.visible = c.halo.visible = c.ring.visible = false;
  K.flare(hand.x, hand.y, hand.z, r * 6, 0.18, K.pal.hot);
  K.P.emit(hand.x, hand.y, hand.z, { n: 14, spd: 7, dx: 0, dz: -1, cone: 0.5, col: K.WHITE, col2: K.P0, life: 0.22, size: 0.22, drag: 4 });
  c.flying = { from: hand.clone(), to: to.clone(), t: 0, r };
  c.shot.visible = c.trail.visible = true; c.shot.scale.setScalar(r);
}
function fly(c, dt, onHit) {
  const f = c.flying; if (!f) return;
  f.t += dt;
  const len = f.from.distanceTo(f.to), d = Math.min(len, f.t * SPEED), dir = f.to.clone().sub(f.from).normalize();
  const p = f.from.clone().addScaledVector(dir, d);
  c.shot.position.copy(p);
  K.aim(c.trail, p, dir, Math.min(d, 2.6));
  if (d >= len) { c.shot.visible = c.trail.visible = false; c.flying = null; onHit?.(p, f.r); }
}
function hit(p, r) {
  K.flare(p.x, p.y, p.z, r * 7, 0.22, K.pal.hot);
  K.P.emit(p.x, p.y, p.z, { n: 18, spd: 6, up: 0.4, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.24, drag: 3 });
  K.wave(p.x, p.z, 0.2, 1.4 * r / FULL, 0.3, 0.18, 0.8);
  K.hop(0.15);
}

/** A take: one caster winding up `W` seconds from `at`, then shooting at the foe. */
function standard(W, { at = 0.35, loop = 2.0, cutAt = -1 } = {}) {
  return {
    loop, wide: false,
    init() { this.c = caster(K.hero); },
    restart() { hide(this.c); this.c.flying = null; this.c.cut = -1; },
    frame(t, dt) {
      const c = this.c, k = (t - at) / W;
      if (cutAt > 0 && t >= cutAt) {
        // Cut short: a blow knocks the wind-up out of the hand; it puffs out in 0.2 s.
        if (c.cut < 0) { c.cut = t; c.from = c.last; const h = K.hero.position; K.flare(h.x, 1.2, h.z, 1.4, 0.2, "#ffffff"); }
        const s = t - c.cut;
        if (s < G.fade) draw(c, fadeOut(c.from, s), 0); else hide(c);
        return;
      }
      if (k >= 0 && k < 1) draw(c, look(k, W), dt);
      else if (k >= 1 && !c.flying && c.ball.visible) release(c, V(K.FOE.x, 1.2, K.FOE.z + 0.3));
      fly(c, dt, hit);
    },
  };
}

// What the game draws now (Units.ts): a plain sphere at the hand, 0.12 → 0.46 m in a straight line, trembling at 40 Hz,
// sparks at random; the shot that flies is a different thing.
function current(W, { at = 0.35 } = {}) {
  return {
    loop: 2.0,
    init() {
      this.s = K.hold(new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: K.pal.main, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })));
      this.c = caster(K.hero);
    },
    restart() { this.s.visible = false; hide(this.c); this.c.flying = null; },
    frame(t, dt) {
      const k = (t - at) / W, hand = K.hand(K.hero, 1.35);
      this.s.visible = k >= 0 && k < 1;
      if (this.s.visible) {
        this.s.position.copy(hand); this.s.scale.setScalar(0.12 + 0.34 * k + Math.sin(K.time * 40) * 0.02);
        if (Math.random() < dt * 60) { const a = Math.random() * TAU; K.P.emit(hand.x + Math.cos(a) * 0.9, hand.y + rand(-0.3, 0.5), hand.z + Math.sin(a) * 0.9, { spd: 3.2, dx: -Math.cos(a), dz: -Math.sin(a), cone: 0, col: K.P0, col2: K.P1, life: 0.22, size: 0.3 }); }
      }
      if (k >= 1 && !this.c.flying && !this.fired) { this.fired = true; this.c.last = { size: 0.5 }; release(this.c, V(K.FOE.x, 1.2, K.FOE.z + 0.3)); }
      if (k < 1) this.fired = false;
      fly(this.c, dt, hit);
    },
  };
}

const TIMES = (W, move) => `Замах ${String(W).replace(".", ",")} с · размер в конце ×${weight(W).toFixed(2).replace(".", ",")}${W >= G.readyFrom ? " · «готов» последние 0,15 с" : " · без «готов»: весь замах — сигнал"} · ${move}`;

K.kit("gather", {
  name: "Замах (стандарт)", body: "#7a7590",
  pal: { hot: "#f6f2ff", main: "#a596ff", deep: "#5a44d8", dark: "#171236" },
  note: "Стандарт замаха для всей игры (ADR 0062, VFX_GUIDE §0 «The wind-up gathers»). То, что умение выпустит, собирается в руке: растёт от трети размера, ярче, белое ядро загорается последним, искры стягиваются внутрь. Последние 0,15 с — один «вздох»: шар набухает на 15%, вокруг сходится мягкое кольцо — это сигнал врагу уворачиваться. Чем длиннее замах, тем больше то, что собирается. Летит то же, что выросло. Сбитый замах гаснет за 0,2 с. Здесь нейтральная палитра и простой шар света; у каждого героя на эту кривую ляжет свой предмет (топор, луна, лист бумаги). Поза (рука назад) — в игре, у заглушки её нет.",
  takes: {
    now: {
      name: "Как сейчас в игре", short: "Сейчас", slot: "было", key: "общее свечение замаха (Units.ts)", how: "code",
      now: "Одна и та же сфера на каждый замах любой кнопки: растёт линейно от 0,12 до 0,46 м, дрожит с частотой 40 Гц (это мерцание, запрещённое правилами), искры случайные. Выстрел, который улетает, — другой объект.",
      neu: "Для сравнения: замах 0,75 с, как будущий ПКМ.",
      time: "Замах 0,75 с", parts: "сфера, частицы", cost: "—", summary: "Что рисует игра сейчас: сфера растёт линейно и дрожит.",
      ...current(0.75),
    },
    lmb: {
      name: "ЛКМ · короткий замах", short: "ЛКМ 0,3 с", slot: "стандарт", key: "основная атака", how: "code",
      now: "Та же сфера, что и на ПКМ.", neu: "Маленький сгусток: короткий замах собирает меньше (×0,45). «Вздоха» нет — весь замах уже сигнал. Два выстрела за цикл.",
      time: TIMES(0.3, "скорость ×0,2"), parts: "orb, ореол, искры, след", cost: "Дёшево: один орб на героя.", summary: "Маленький сгусток, без «вздоха».",
      loop: 1.6,
      init() { this.c = caster(K.hero); },
      restart() { hide(this.c); this.c.flying = null; },
      frame(t, dt) {
        const c = this.c;
        for (const at of [0.25, 0.95]) { const k = (t - at) / 0.3; if (k >= 0 && k < 1) draw(c, look(k, 0.3), dt); else if (k >= 1 && k < 1.2 && c.ball.visible) release(c, V(K.FOE.x, 1.2, K.FOE.z + 0.3)); }
        fly(c, dt, hit);
      },
    },
    rmb: {
      name: "ПКМ · тяжёлый выстрел", short: "ПКМ 0,75 с", slot: "стандарт", key: "ПКМ (ADR 0062)", how: "code",
      now: "Та же сфера, что и на ЛКМ.", neu: "Сгусток растёт от трети, медленно, потом быстро; ядро загорается во второй половине; искр всё больше. Последние 0,15 с — «вздох» и сходящееся кольцо. Вылетает тот же шар с хвостом.",
      time: TIMES(0.75, "скорость ×0,3"), parts: "orb, ореол, кольцо, искры, след", cost: "Дёшево: один орб и два спрайта на героя.", summary: "Полный стандарт: рост, ядро, «вздох» с кольцом, вылетает то же.",
      ...standard(0.75),
    },
    heavy: {
      name: "Тяжёлый · стоя", short: "1,0 с", slot: "стандарт", key: "ПКМ без контроля (24–30 урона)", how: "code",
      now: "Та же сфера.", neu: "Самый большой сгусток (×1,0): то, что вылетит, видно целиком ещё в руке.",
      time: TIMES(1.0, "стоя"), parts: "orb, ореол, кольцо, искры, след", cost: "Дёшево.", summary: "Самый большой сгусток: виден целиком ещё в руке.",
      ...standard(1.0, { loop: 2.2 }),
    },
    cut: {
      name: "Сбитый замах", short: "Сбит", slot: "стандарт", key: "стан, толчок, немота посреди замаха", how: "code",
      now: "Сфера просто исчезает.", neu: "Удар выбивает замах на 2/3: сгусток чуть расходится и гаснет за 0,2 с, вместе с красной вспышкой телеграфа (её видит стреляющий, здесь её нет).",
      time: "Замах 0,75 с, сбит на 0,5 с · гаснет 0,2 с", parts: "orb, ореол", cost: "—", summary: "Сбитый замах расходится и гаснет за 0,2 с.",
      ...standard(0.75, { cutAt: 0.85, loop: 1.6 }),
    },
    row: {
      name: "Три рядом", short: "Сравнение", slot: "стандарт", key: "ЛКМ 0,3 · ПКМ 0,75 · тяжёлый 1,0", how: "code",
      now: "Все три выглядят одинаково.", neu: "Три героя начинают одновременно: видно, что размер говорит о весе удара, а «вздох» у каждого приходит в свой момент — за 0,15 с до выстрела.",
      time: "Замахи 0,3 / 0,75 / 1,0 с", parts: "три набора", cost: "—", summary: "Размер = вес удара; «вздох» за 0,15 с до выстрела.",
      loop: 2.4, wide: true,
      init() {
        const xs = [-3.2, 0, 3.2];
        this.figs = xs.map((x, i) => { const f = i === 1 ? K.hero : K.hold(K.figure(0x7a7590, 0x39d0ff)); f.position.set(x, 0, 4); f.rotation.y = Math.PI; return f; });
        this.cs = this.figs.map((f) => caster(f));
        this.W = [0.3, 0.75, 1.0];
      },
      restart() { this.figs.forEach((f, i) => { f.position.set([-3.2, 0, 3.2][i], 0, 4); f.rotation.y = Math.PI; }); this.cs.forEach((c) => { hide(c); c.flying = null; }); },
      frame(t, dt) {
        K.foe.visible = false;
        this.cs.forEach((c, i) => {
          const W = this.W[i], k = (t - 0.3) / W;
          if (k >= 0 && k < 1) draw(c, look(k, W), dt);
          else if (k >= 1 && !c.flying && c.ball.visible) release(c, V(c.fig.position.x, 1.35, -6));
          fly(c, dt, (p, r) => K.flare(p.x, p.y, p.z, r * 5, 0.2, K.pal.hot));
        });
      },
    },
  },
});
})();
