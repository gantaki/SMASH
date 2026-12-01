// Grakk: cold steel, deep navy, polished gold. Gold light, steel-white edges, navy smoke. Every effect is a blow:
// short, heavy, with a gold crescent or a shock ring and sparks thrown along the blow.
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01 } = K;
const STEEL = [0.86, 0.9, 0.96];
const GOLD = "#ffc93c";

// A stand-in for his axe: a haft and a bearded blade, polished steel with a gold edge glow.
function axeMesh() {
  const g = new THREE.Group();
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 8), K.stdMat("#5a3b22"));
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20, 1, false, -0.9, 1.8).rotateZ(Math.PI / 2), K.stdMat("#dfe6f0", { metalness: 0.8, roughness: 0.3, emissive: GOLD, emissiveIntensity: 0.25 }));
  blade.position.set(0, 0.45, 0.16);
  g.add(haft, blade); return g;
}
// A crouching hound stand-in.
function houndMesh() {
  const g = new THREE.Group(), m = K.stdMat("#8a6a3a");
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.7, 4, 10).rotateX(Math.PI / 2), m); body.position.y = 0.5;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), m); head.position.set(0, 0.72, 0.55);
  g.add(body, head); return g;
}
// Counter's ward: the front half of a dome, hexagonal plates of gold, bright at their seams and at the rim; uHit
// lights every plate at once when a blow lands on it.
const WARD_FRAG = `uniform float uA,uHit,uSeed; ${K.GLSL.PALU} varying vec3 vN; varying vec3 vV; varying vec2 vUv; ${K.GLSL.NOISE}
vec2 hexd(vec2 p){ p.x*=1.1547; p.y+=mod(floor(p.x),2.0)*0.5; vec2 f=abs(fract(p)-0.5); return vec2(abs(max(f.x*1.5+f.y,f.y*2.0)-1.0), floor(p.x)+floor(p.y)*7.0); }
void main(){ float rim=1.0-abs(dot(normalize(vN),normalize(vV)));
  vec2 h=hexd(vec2(vUv.x*26.0,vUv.y*9.0)); float seam=exp(-h.x*h.x*90.0);
  float plate=0.25+0.35*noise(vec3(h.y*1.7,uSeed,0.0));
  float foot=smoothstep(0.0,0.12,vUv.y);
  float g=(pow(rim,3.0)*0.8+seam*(0.35+0.6*rim)+plate*0.12+uHit*(0.5+seam))*uA*foot;
  gl_FragColor=vec4(palCol(g*1.1)*g,1.0);
  ${K.GLSL.END}`;
const FRES = `varying vec3 vN; varying vec3 vV; varying vec2 vUv; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vUv=uv; gl_Position=projectionMatrix*mv; }`;
function ward(r) {
  const m = K.timed(K.mat(FRES, WARD_FRAG, { uA: { value: 0 }, uHit: { value: 0 } }, { side: THREE.DoubleSide }));
  // phi from pi/2 to 3pi/2 is the half facing -z (his front); theta to just past the equator.
  const s = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 20, Math.PI, Math.PI, 0, Math.PI * 0.55), m); s.renderOrder = 5; return s;
}
const sparks = (x, y, z, n, dx, dz, spd = 8, cone = 0.6) => K.P.emit(x, y, z, { n, spd, dx, dz, cone, up: 0.4, vy: 1.5, col: [1, 1, 0.95], col2: K.P1, life: 0.35, size: 0.26, drag: 3, grav: 6 });

K.kit("grakk", {
  name: "Grakk", body: "#3c4a6a",
  pal: { hot: "#fff3c4", main: "#ffc93c", deep: "#d9730d", dark: "#141d33" },
  note: "Язык Грака — удар: короткий, тяжёлый, золотой серп или ударное кольцо и искры по направлению удара. Сталь — белые кромки, золото — свет, тёмно-синий — дым и тень. Его Spine-эффекты (Cleave, Axe Throw, Leap, Counter, Whirlwind, укус Гончей) одобрены и остаются; код добавляет то, чего Spine не может: объём, путь, длину, слэм в стену.",
  takes: {
    cleave: {
      name: "Cleave · усиленный", short: "Cleave", slot: "ЛКМ", key: "ЛКМ · основная атака", how: "hybrid", loop: 2.2,
      now: "Spine-серп и Spine-попадание; усиление после Counter видно только по цифрам урона.",
      neu: "Spine-серп остаётся. Код добавляет только состояние: пока Cleave усилен (3 с после Counter), по лезвию топора течёт золото и капает искрами, а удар оставляет на полу горячий золотой серп и короткую трещину. Два удара: обычный и усиленный, видна разница.",
      time: "Замах 0,28 с · 3,2 м · 25° · усиление 3 с",
      parts: "slash (пол), искры, свечение на руке", cost: "Дёшево: один плоский шейдер на удар, частицы.",
      summary: "Spine остаётся; код: горящее золото на топоре, пока Cleave усилен, и горячий серп на полу.",
      init() { this.n = 0; },
      frame(t, dt, ev) {
        const h = K.hero, f = K.hero.rotation.y, hand = K.hand(h, 1.15);
        const emp = t > 1.0;
        if (emp && dt > 0) { if (Math.random() < 0.6) K.P.emit(hand.x, hand.y + 0.3, hand.z, { spd: 0.3, vy: -0.6, col: K.WHITE, col2: K.P0, life: 0.35, size: 0.22, grav: 3 }); K.glow(hand.x, hand.y, hand.z, 6); }
        for (const at of [0.35, 1.45]) {
          const strong = at > 1;
          if (ev(at)) {
            K.slash(h.position.x, h.position.z, f, { r: 3.2, inner: strong ? 0.35 : 0.5, arc: 0.55, dur: strong ? 0.38 : 0.24, a: strong ? 1.15 : 0.75, trail: 0.45 });
            const tip = V(h.position.x + Math.sin(f) * 2.6, 1.1, h.position.z + Math.cos(f) * 2.6);
            sparks(tip.x, tip.y, tip.z, strong ? 26 : 10, Math.sin(f), Math.cos(f), strong ? 10 : 7);
            if (strong) { K.scorch(tip.x, tip.z, 1.0, 0.9, { crack: 1, warm: 0.6, char: 0.3 }); K.flash(tip.x, 1, tip.z, 50, 0.3); K.hop(0.2); }
          }
        }
      },
    },
    axe: {
      name: "Axe Throw · Hooked Axe", short: "Axe Throw", slot: "ПКМ", key: "ПКМ (Shift — EX)", how: "hybrid", loop: 3.6, wide: true,
      now: "Spine-бросок и Spine-попадание; в полёте летит модель топора без следа.",
      neu: "Топор вращается в полёте, за кромкой — золотой серп-след (лента, закрученная вокруг оси вращения), искры с кромки. Каждый второй бросок — EX Hooked Axe: после попадания от топора к руке Грака натягивается золотая цепь-луч и тянет врага на 2,5 м; в момент рывка — вспышка у руки.",
      time: "Замах 0,35 с · 18 м/с · 10 м · EX: подтяг 2,5 м за 0,22 с",
      parts: "лента-след, луч (цепь), искры, волна", cost: "Дёшево: две ленты и частицы.",
      summary: "След-серп за вращающимся топором; EX — золотая цепь, натянутая к руке на рывке.",
      init() { this.axe = K.hold(axeMesh()); this.axe.visible = false; this.trail = K.hold(K.ribbon(0.7, 0.8, 1.1, { rough: 0.5, headSoft: 0.6 })); this.chain = K.hold(K.beam(0.12, 0, 1.2, { hot: 1.4 })); this.chain.visible = false; this.n = 0; },
      restart() { this.n++; },
      frame(t, dt, ev) {
        const cast = 0.35, sp = 18, dist = 9.4, ex = this.n % 2 === 1;
        const hand = K.hand(K.hero, 1.2), foeAt = V(0, 1.1, K.foe.position.z);
        if (t < cast) K.glow(hand.x, hand.y, hand.z, 8 * t / cast);
        const d = (t - cast) * sp, fly = d >= 0 && d < dist;
        this.axe.visible = this.trail.visible = fly;
        if (fly) {
          const p = V(hand.x * (1 - d / dist), 1.15, hand.z - d);
          this.axe.position.copy(p); this.axe.rotation.set(-d * 2.2, 0, Math.PI / 2);
          K.aim(this.trail, p, V(0, 0, -1), Math.min(d, 2.4), d);
          if (dt > 0) K.P.emit(p.x, p.y + 0.3 * Math.sin(d * 2.2), p.z, { spd: 0.6, col: [1, 1, 0.95], col2: K.P1, life: 0.25, size: 0.22, jit: 0.3 });
          K.glow(p.x, p.y, p.z, 8);
        }
        const hitT = cast + dist / sp;
        if (ev(hitT)) { K.flare(foeAt.x, foeAt.y, foeAt.z, 2.2, 0.15); sparks(foeAt.x, foeAt.y, foeAt.z, 18, 0, -1, 7, 0.9); K.wave(foeAt.x, K.foe.position.z, 0.2, 1.1, 0.3, 0.2, 0.8); K.hop(0.15); this.pullT = ex ? 0 : -1; }
        // EX: the chain from his hand to the hooked foe, drawn taut and dragging.
        const pt = this.pullT ?? -1;
        this.chain.visible = ex && pt >= 0 && pt < 0.55;
        if (this.chain.visible) {
          this.pullT += dt;
          if (pt < 0.22 && pt + dt >= 0) { /* dragged */ }
          if (pt === 0) { K.pushDir(V(0, 0, 1), 2.5, 0.22); K.flash(hand.x, hand.y, hand.z, 40, 0.25); K.flare(hand.x, hand.y, hand.z, 1.6, 0.15); }
          const f = V(K.foe.position.x, 1.1, K.foe.position.z), dd = f.clone().sub(hand);
          K.aim(this.chain, f, dd, dd.length(), 0); this.chain.material.uniforms.uFade.value = pt < 0.25 ? 1 : 1 - (pt - 0.25) / 0.3;
          if (dt > 0) { const q = Math.random(); const pp = hand.clone().lerp(f, q); K.P.emit(pp.x, pp.y, pp.z, { spd: 0.4, col: K.WHITE, col2: K.P0, life: 0.2, size: 0.18 }); }
        }
      },
    },
    leap: {
      name: "Leap", slot: "Пробел", key: "Пробел · рывок", how: "hybrid", loop: 2.6, wide: true,
      now: "Spine-приземление; сам прыжок без следа, только модель по дуге.",
      neu: "Толчок: пыль и короткое кольцо у ног. В полёте за ним тянется широкая золотая лента по дуге (длина — сколько он пролетел), стальные искры сыплются вниз. Тень-кольцо на месте приземления растёт всю фазу полёта. Приземление: Spine-удар остаётся, код добавляет трещины на 2,4 м, остывающие за 1 с, пыль кольцом и тёмно-синий дым.",
      time: "До 8 м · полёт 0,55 с · удар 2,4 м",
      parts: "лента по дуге, трещины (scorch), кольцо, пыль", cost: "Средне: лента и один пол-шейдер, обломки.",
      summary: "Золотая лента по дуге прыжка, трещины и пыль на приземлении (Spine-удар остаётся).",
      init() { this.trail = K.hold(K.ribbon(1.0, 0.5, 1.0, { rough: 0.6, headSoft: 1 })); this.trail.visible = false; this.A = V(-3, 0, 4); this.B = V(2.5, 0, -1.4); },
      frame(t, dt, ev) {
        const go = 0.4, dur = 0.55, A = this.A, B = this.B, h = K.hero;
        K.foe.position.set(3.4, 0, -2.6);
        const k = clamp01((t - go) / dur);
        const p = A.clone().lerp(B, k); p.y = 3.2 * 4 * k * (1 - k);
        h.position.copy(t < go ? A : p.clone().setY(p.y)); K.face(h, B);
        if (ev(go)) { K.wave(A.x, A.z, 0.3, 1.6, 0.3, 0.2, 0.7); K.dustRing(A.x, A.z, 0.6, 7, { op: 0.3, speed: 2 }); }
        const flying = t >= go && t < go + dur;
        this.trail.visible = t >= go && t < go + dur + 0.25;
        if (this.trail.visible) {
          const kk = Math.min(k, 1), head = A.clone().lerp(B, kk); head.y = 3.2 * 4 * kk * (1 - kk) + 1;
          const back = A.clone().lerp(B, Math.max(0, kk - 0.08)); back.y = 3.2 * 4 * Math.max(0, kk - 0.08) * (1 - Math.max(0, kk - 0.08)) + 1;
          K.aim(this.trail, head, head.clone().sub(back), A.distanceTo(B) * kk * 0.9, kk * 8);
          this.trail.material.uniforms.uFade.value = flying ? 1 : 1 - (t - go - dur) / 0.25;
          if (flying && dt > 0) K.P.emit(head.x, head.y, head.z, { n: 2, spd: 1, vy: -2, col: [1, 1, 0.95], col2: K.P0, life: 0.4, size: 0.25, grav: 8 });
        }
        if (flying) { const r = 2.4 * (0.3 + 0.7 * k); if (dt > 0 && Math.random() < 0.6) { const a = rand(0, TAU); K.P.emit(B.x + Math.cos(a) * r, 0.08, B.z + Math.sin(a) * r, { spd: 0, col: K.P0, col2: K.P1, life: 0.25, size: 0.25 }); } }
        if (ev(go + dur)) {
          K.flash(B.x, 1, B.z, 90, 0.4); K.flare(B.x, 0.6, B.z, 3.5, 0.18);
          K.scorch(B.x, B.z, 2.4, 1.1, { crack: 1, warm: 0.8, char: 0.45 });
          K.wave(B.x, B.z, 0.4, 2.8, 0.35, 0.3, 1);
          K.dustRing(B.x, B.z, 1.2, 12, { op: 0.35, speed: 4 }); K.debris(B.x, B.z, 8, { mat: K.rockMat("#6e6458", GOLD, 0.6), size: [0.1, 0.22] });
          for (let i = 0; i < 4; i++) K.smoke(B.x + rand(-0.6, 0.6), 0.6, B.z + rand(-0.6, 0.6), V(rand(-1, 1), 1.4, rand(-1, 1)), 1.1, 0.8, 2, 0.35, "#2a3352", 0.05);
          K.P.emit(B.x, 0.3, B.z, { n: 40, spd: 8, up: 0.6, col: [1, 1, 0.95], col2: K.P1, life: 0.45, size: 0.26, drag: 2.5 });
          K.push(B, 1, 0.2); K.hop(0.3);
        }
      },
    },
    counter: {
      name: "Counter", slot: "Q", key: "Q · стойка", how: "hybrid", loop: 2.8,
      now: "Spine-стойка у ног и Spine-удар по атакующему.",
      neu: "Стойка 1 с: перед Гракком встаёт полусфера-щит из золотых пластин (видно, с какой стороны он ловит), по ободу медленно бегут блики, у ног кольцо. Вражеский выстрел упирается в щит: пластины вспыхивают, щит лопается золотым кольцом, а к атакующему летит золотой клин-разрез — и там Spine-удар с оглушением. Его топор загорается (Cleave усилен).",
      time: "Стойка 1 с · ответ до 8 м · оглушение 0,75 с",
      parts: "shell (пластины), луч, волна, искры", cost: "Дёшево: одна сфера-оболочка.",
      summary: "Золотой щит из пластин на время стойки; при срабатывании — вспышка пластин и золотой разрез к атакующему.",
      init() { this.shell = K.hold(ward(1.5)); this.cut = K.hold(K.beam(0.5, 0.2, 1.4)); this.cut.visible = false; },
      frame(t, dt, ev) {
        const h = K.hero, on = t >= 0.2 && t < 1.2, u = this.shell.material.uniforms;
        const trig = 0.85;
        this.shell.position.set(h.position.x, 0.0, h.position.z + 0.2);
        this.shell.visible = t >= 0.2 && t < trig + 0.25;
        u.uA.value = t < trig ? Math.min(1, (t - 0.2) / 0.12) * 0.75 : 0.9 * (1 - (t - trig) / 0.25); u.uHit.value = t < trig ? 0 : 1 - (t - trig) / 0.25;
        this.shell.scale.set(1, 1.25, 0.8).multiplyScalar(t < trig ? 1 : 1 + (t - trig) * 1.2);
        if (ev(0.2)) { K.wave(h.position.x, h.position.z, 0.3, 1.5, 0.3, 0.2, 0.8); K.flare(h.position.x, 1, h.position.z, 2, 0.15); }
        if (on && dt > 0 && t < trig) K.glow(h.position.x, 1.2, h.position.z - 0.8, 10);
        // An enemy shot flying in.
        const shotT0 = 0.45, sp = 16, from = V(0, 1.15, K.foe.position.z), to = V(0, 1.15, h.position.z - 1.3);
        const d = (t - shotT0) * sp, L = from.distanceTo(to);
        if (d >= 0 && d < L && dt > 0) { const p = from.clone().lerp(to, d / L); K.P.emit(p.x, p.y, p.z, { n: 2, spd: 0.2, col: [1, 0.5, 0.45], col2: [0.5, 0.1, 0.1], life: 0.18, size: 0.3 }); }
        if (ev(trig)) {
          K.flash(h.position.x, 1.2, h.position.z - 1, 80, 0.35); K.flare(0, 1.15, h.position.z - 1.3, 3, 0.18);
          K.wave(h.position.x, h.position.z, 0.8, 3, 0.35, 0.3, 1);
          sparks(0, 1.15, h.position.z - 1.3, 30, 0, -1, 9, 1.4);
          this.cutT = 0; this.cut.visible = true;
        }
        if (this.cut.visible) {
          this.cutT += dt; const k = clamp01(this.cutT / 0.12), a = V(0, 1.15, h.position.z - 1), b = V(0, 1.15, K.foe.position.z + 0.3);
          const head = a.clone().lerp(b, k); K.aim(this.cut, head, b.clone().sub(a), a.distanceTo(head)); this.cut.material.uniforms.uFade.value = this.cutT < 0.12 ? 1 : Math.max(0, 1 - (this.cutT - 0.12) / 0.3);
          if (this.cutT > 0.12 && this.cutT - dt <= 0.12) { const f = K.foe.position; K.flare(f.x, 1.2, f.z, 2.6, 0.16); sparks(f.x, 1.2, f.z, 20, 0, -1, 7, 1); K.hop(0.25); this.stun = 0.75; }
          if (this.cutT > 0.45) this.cut.visible = false;
        }
        // Stunned: small gold motes circling the head; the empowered axe burns.
        if ((this.stun ?? 0) > 0 && dt > 0) { this.stun -= dt; const f = K.foe.position, a = K.time * 7; for (const q of [a, a + TAU / 3, a + 2 * TAU / 3]) K.P.emit(f.x + Math.cos(q) * 0.4, 2.15, f.z + Math.sin(q) * 0.4, { spd: 0, col: K.WHITE, col2: K.P0, life: 0.12, size: 0.22 }); }
        if (t > trig && dt > 0) { const hand = K.hand(h, 1.15); if (Math.random() < 0.5) K.P.emit(hand.x, hand.y + 0.3, hand.z, { spd: 0.3, vy: -0.5, col: K.WHITE, col2: K.P0, life: 0.35, size: 0.22, grav: 3 }); K.glow(hand.x, hand.y, hand.z, 6); }
      },
    },
    bash: {
      name: "Shield Bash", slot: "E", key: "E · контроль", how: "code", loop: 2.4,
      now: "Ничего своего: общий конус-телеграф и частицы.",
      neu: "Короткий замах: щит наливается бледным золотом. Удар — широкий плотный порыв-конус на 3,1 м (80°) вперёд: не серп, а стена воздуха, которая толкает; стальные искры летят веером, на полу короткий клин света. Враг отлетает на 3 м; если врезается в стену — вспышка, трещины в стене и звёзды оглушения.",
      time: "Замах 0,25 с · 3,1 м · 40° в каждую сторону · отбрасывание 3 м",
      parts: "gust (конус), волна, искры, вспышка слэма", cost: "Дёшево: один плоский шейдер.",
      summary: "Плотный золотой порыв-конус от щита, искры веером; слэм в стену — вспышка и трещины.",
      init() {
        this.wall = K.hold(new THREE.Mesh(K.blockGeo(5, 1.8, 0.7, 2), K.stdMat("#8f877a"))); this.wall.position.set(0, 0.9, -5.6);
        this.crack = K.hold(new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.6), K.mat(K.GLSL.LOCAL_VERT, `uniform float uA,uSeed; ${K.GLSL.PALU} varying vec2 vUv; ${K.GLSL.NOISE}
          void main(){ vec2 p=vUv-0.5; float r=length(p)*2.0; float a=atan(p.y,p.x); float n=fbm(vec3(a*2.0,r*1.5,uSeed));
          float c=(1.0-smoothstep(0.0,0.04,abs(n-0.5)))*smoothstep(1.0,0.1,r); float v=(c+exp(-r*r*8.0)*0.6)*uA;
          gl_FragColor=vec4(palCol(v*1.2)*smoothstep(0.02,0.2,v),1.0);
          ${K.GLSL.END}`, { uA: { value: 0 } })));
        this.crack.position.set(0, 1.0, -5.24);
      },
      frame(t, dt, ev) {
        const h = K.hero, cast = 0.25, hand = K.hand(h, 1.1);
        K.foe.position.z = t < cast + 0.05 ? -2.0 : K.foe.position.z;
        if (t < 0.02) K.foe.position.set(0, 0, -2.0);
        if (t < cast) { const k = t / cast; K.glow(hand.x, hand.y, hand.z, 14 * k, "#fff0b0"); if (dt > 0) K.P.emit(hand.x, hand.y, hand.z, { spd: 0.6, col: [1, 1, 0.9], col2: K.P0, life: 0.2, size: 0.25 * (0.5 + k), jit: 0.3 }); }
        if (ev(cast)) {
          K.gust(h.position.x, h.position.z, h.rotation.y, { r: 3.4, arc: 0.72, dur: 0.3, len: 0.3, a: 1.4 });
          K.gust(h.position.x, h.position.z, h.rotation.y, { r: 2.4, arc: 0.6, dur: 0.22, len: 0.5, a: 0.9 });
          K.flare(hand.x, hand.y, hand.z - 0.4, 2.4, 0.14, "#fff0b0"); K.flash(hand.x, 1.2, hand.z - 1, 60, 0.25);
          for (const s of [-0.5, 0, 0.5]) sparks(hand.x, 1.1, hand.z - 0.5, 8, Math.sin(s), -Math.cos(s), 9, 0.4);
          K.pushDir(V(0, 0, -1), 3, 0.18); K.hop(0.2);
        }
        if (ev(cast + 0.18)) {
          const f = K.foe.position; K.flash(f.x, 1.2, f.z, 120, 0.4); K.flare(f.x, 1.1, f.z - 0.3, 3.2, 0.2);
          this.cT = 0; K.debris(f.x, f.z - 0.5, 6, { mat: K.stdMat("#8f877a"), size: [0.08, 0.16], up: [3, 6], trail: false });
          K.dustRing(f.x, f.z, 0.5, 6, { op: 0.3, speed: 2 }); this.stun = 1;
        }
        if (this.cT !== undefined) { this.cT += dt; this.crack.material.uniforms.uA.value = this.cT < 0.1 ? 1.4 : Math.max(0, 1.4 * (1 - (this.cT - 0.1) / 0.9)); }
        if ((this.stun ?? 0) > 0 && dt > 0) { this.stun -= dt; const f = K.foe.position, a = K.time * 7; for (const q of [a, a + TAU / 3, a + 2 * TAU / 3]) K.P.emit(f.x + Math.cos(q) * 0.4, 2.15, f.z + Math.sin(q) * 0.4, { spd: 0, col: K.WHITE, col2: K.P0, life: 0.12, size: 0.22 }); }
      },
      restart() { this.cT = undefined; this.stun = 0; this.crack.material.uniforms.uA.value = 0; },
    },
    hound: {
      name: "Hound", slot: "R", key: "R · компаньон", how: "hybrid", loop: 3.4, wide: true,
      now: "Модель гончей; Spine-укус и Spine-прижатие.",
      neu: "Посыл: золотой след-лента за прыжком гончей к цели и пыль на толчке. Прижатие: Spine остаётся; код добавляет золотой ошейник-кольцо на полу вокруг жертвы на всё время корня (0,8 с) и знак «раскрыт» — тонкий золотой столб света над целью 3 с, видно сквозь дым.",
      time: "Прыжок до 11 м · корень 0,8 с · раскрыт 3 с · укусы 3 с",
      parts: "лента, кольцо (runes), столб, частицы", cost: "Дёшево.",
      summary: "Золотой след прыжка гончей; кольцо-ошейник корня и столб «раскрыт» над жертвой.",
      init() { this.dog = K.hold(houndMesh()); this.trail = K.hold(K.ribbon(0.6, 0.6, 1, { rough: 0.6, headSoft: 0.5 })); this.ring = K.hold(K.runes(1.0, { n: 10 })); this.col = K.hold(K.pillar(0.35, 4, { rise: 0.8 })); this.A = V(-1.6, 0, 3); },
      frame(t, dt, ev) {
        const go = 0.3, B = V(0, 0, K.foe.position.z + 0.6), L = this.A.distanceTo(B), sp = 11, arrive = go + L / sp;
        const k = clamp01((t - go) / (arrive - go)); const p = this.A.clone().lerp(B, k); p.y = 1.2 * 4 * k * (1 - k);
        this.dog.position.copy(t < go ? this.A : p); K.face(this.dog, B);
        this.trail.visible = t >= go && t < arrive + 0.2;
        if (this.trail.visible) { const head = p.clone(); head.y += 0.6; K.aim(this.trail, head, B.clone().sub(this.A), Math.min(L * k, 3), k * L); this.trail.material.uniforms.uFade.value = t < arrive ? 1 : 1 - (t - arrive) / 0.2; }
        if (ev(go)) K.dustRing(this.A.x, this.A.z, 0.4, 6, { op: 0.28, speed: 2 });
        if (ev(arrive)) { const f = K.foe.position; K.flare(f.x, 0.9, f.z, 2.4, 0.15); K.flash(f.x, 1, f.z, 50, 0.3); K.wave(f.x, f.z, 0.3, 1.4, 0.3, 0.2, 0.8); K.P.emit(f.x, 0.8, f.z, { n: 16, spd: 5, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.24, drag: 3 }); K.hop(0.1); }
        const s = t - arrive, f = K.foe.position;
        this.ring.visible = s >= 0 && s < 0.8 + 0.2; this.ring.position.set(f.x, 0.05, f.z);
        if (this.ring.visible) { const u = this.ring.material.uniforms; u.uA.value = s < 0.8 ? 1 : 1 - (s - 0.8) / 0.2; u.uRot.value = s * 0.8; this.ring.scale.setScalar(1.1 - 0.2 * Math.min(1, s / 0.15)); }
        this.col.visible = s >= 0 && s < 3; this.col.position.set(f.x, 0, f.z);
        if (this.col.visible) this.col.material.uniforms.uA.value = 0.5 * Math.min(1, s / 0.2) * (s > 2.6 ? (3 - s) / 0.4 : 1);
        if (s > 0 && dt > 0 && Math.floor(s) !== Math.floor(s - dt) && s < 3) { K.flare(f.x, 0.9, f.z + 0.3, 1.2, 0.1); K.P.emit(f.x, 0.9, f.z + 0.3, { n: 6, spd: 3, col: K.WHITE, col2: K.P1, life: 0.2, size: 0.2 }); }
      },
    },
    whirl: {
      name: "Whirlwind", slot: "X", key: "X · ультимейт", how: "hybrid", loop: 3.4, wide: true,
      now: "Spine-петля вихря, Spine-тик на каждом ударе, Spine-конец.",
      neu: "Spine-петля остаётся. Код даёт вихрю объём: низкая стена золотого ветра по радиусу 3,2 м (кольцо-завеса из марша, без огня — гладкая), по полу закручиваются серпы-полосы, со стены срываются стальные искры по касательной. На каждом тике (0,3 с) кольцо на полу вспыхивает. Конец — завеса раскрывается наружу и гаснет, тёмно-синяя пыль.",
      time: "Канал 2,4 с · тик 0,3 с · радиус 3,2 м",
      parts: "ringWall (гладкий), vortex на полу, искры по касательной, волна на тиках", cost: "Средне-дорого: марш-завеса (36 шагов) на 2,4 с; один на поле.",
      summary: "Объём вихря: гладкая стена золотого ветра на 3,2 м, вихрь на полу, вспышка на каждом тике.",
      init() { this.wall = K.hold(K.ringWall(4, 1.2, { rough: 0.45, rise: 1.4 })); this.floor = K.hold(K.under(K.vortex(3.4, { arms: 5, twist: 2.2, spin: -9, eye: 0.3 }), 0.55)); },
      frame(t, dt, ev) {
        const h = K.hero, s = t - 0.3, on = s >= 0 && s < 2.4;
        h.position.set(Math.sin(Math.max(0, s) * 1.1) * 1.2, 0, 1 + Math.max(0, s) * 0.6 - 0.6); if (on) h.rotation.y += dt * 22;
        K.foe.position.set(1.5, 0, -1.5);
        this.wall.position.copy(h.position); this.floor.position.set(h.position.x, 0.05, h.position.z);
        const life = on ? Math.min(1, s / 0.15) : s >= 2.4 && s < 2.8 ? 1 - (s - 2.4) / 0.4 : 0;
        this.wall.visible = this.floor.visible = life > 0;
        K.setRing(this.wall, 3.0 + (s > 2.4 ? (s - 2.4) * 2 : 0), life, 0.38, 0.45);
        this.floor.material.uniforms.uA.value = 0.26 * life;
        if (on && dt > 0) { for (let i = 0; i < 2; i++) { const a = rand(0, TAU); const x = h.position.x + Math.cos(a) * 3, z = h.position.z + Math.sin(a) * 3; K.P.emit(x, rand(0.3, 1.3), z, { spd: 9, dx: -Math.sin(a), dz: Math.cos(a), cone: 0.15, col: [1, 1, 0.95], col2: K.P1, life: 0.25, size: 0.22, drag: 2 }); } K.glow(h.position.x, 1.2, h.position.z, 16); }
        if (on) for (let i = 0; i < 8; i++) if (ev(0.3 + i * 0.3)) { K.wave(h.position.x, h.position.z, 2.7, 3.3, 0.2, 0.14, 0.45); K.hop(0.08); }
        if (ev(0.3 + 2.4)) { K.wave(h.position.x, h.position.z, 2.8, 4.5, 0.4, 0.3, 1); K.dustRing(h.position.x, h.position.z, 2.6, 12, { tint: "#3a4466", op: 0.3, speed: 3 }); }
      },
    },
  },
});
})();
