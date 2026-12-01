// Lune: lilac, deep indigo, moon-white, silver. Moonlight and tide: calm, clean light; crescents, crests of a wave,
// silver motes that hang in the air, pulls drawn by noise flowing inward. Nothing burns, nothing is ragged.
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01 } = K;
const G = K.GLSL;
const SILVER = [0.86, 0.88, 0.97];
const LIGHT = "#e9e4ff"; // the light status
// The ability glow (#8f73ff) for Repulse and Collapse, whose own colour it is. Passed whole: core and yel included.
const GLOW = { hot: "#efeaff", main: "#8f73ff", deep: "#4a2fa0", dark: "#1a1730", yel: "#c8b9ff", core: "#f8f6ff" };
// A shot of somebody else's, drawn neutral (stone white): not Lune's colours and not a team colour.
const NEUTRAL = { hot: "#f2eee6", main: "#cfc7ba", deep: "#7d7466", dark: "#1a1730", yel: "#e2dbcf", core: "#fbf9f4" };
// Trails and floor light: the same lilac with a lower, saturated top, so a long trail stays lilac on the pale floor
// instead of adding up to white. The moon-white heart is kept for heads, lips and flashes.
// Bluer than the signature on purpose: additive violet over the warm sandstone floor drifts to pink (Quill, Gochu).
const SAT = { hot: "#e2e0ff", main: "#958fff", deep: "#3b34a6", dark: "#1a1730", yel: "#b9b4ff", core: "#d8d6ff" };
// The ability glow kept violet in volumes (ring walls, the spiral): a lower top, so stacked light stays violet.
const GLOWS = { hot: "#dedcff", main: "#7d78ff", deep: "#3b34a6", dark: "#1a1730", yel: "#9d98ff", core: "#c6c3ff" };
const setPalU = (m, p) => { const u = m.material.uniforms; u.uCore.value.set(p.core); u.uYel.value.set(p.yel); u.uMid.value.set(p.main); u.uEdge.value.set(p.deep); u.uDark.value.set(p.dark); };
const lunePal = () => K.pal;

// Moon dust: silver motes that hang and rise a little (weightless), not sparks that fall.
const dust = (x, y, z, o = {}) => K.P.emit(x, y, z, { spd: 0.3, vy: 0.35, drag: 2, col: K.WHITE, col2: K.P0, life: 0.7, size: 0.15, jit: 0.2, ...o });
const spray = (x, y, z, n, dx, dz, o = {}) => K.P.emit(x, y, z, { n, spd: 6, dx, dz, cone: 0.7, up: 0.5, vy: 1.5, col: K.WHITE, col2: K.P1, life: 0.45, size: 0.22, drag: 2.5, grav: 5, ...o });

// ---------- parts of her own (written here; core.js lacks them) ----------
// The crest of a moon wave: a curved sheet standing up, its top a bright lip that sags toward the horns (a crescent),
// foam noise running down its face. Local +z is the way it travels; scale.z = -1 turns the horns forward.
const CREST_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const CREST_FRAG = `uniform float uA,uTime,uSeed,uOff; ${G.PALU} varying vec2 vUv; ${G.NOISE}
void main(){ float x=abs(vUv.x-0.5)*2.0; float y=vUv.y;
  float top=0.95-0.6*x*x; float d=y-top;
  float lip=exp(-d*d*120.0);
  float face=smoothstep(top+0.03,top-0.45,y)*smoothstep(0.0,0.35,y);
  float n=fbm(vec3(vUv.x*5.0+uSeed,y*2.6+uOff,uSeed*0.3));
  float horn=smoothstep(1.0,0.78,x);
  float v=(lip*1.0+face*(0.15+0.45*n))*horn*uA;
  gl_FragColor=vec4(palCol(v*1.3)*smoothstep(0.02,0.25,v),1.0);
  ${G.END}`;
function crestMesh(R, span, H) {
  const g = new THREE.PlaneGeometry(1, 1, 24, 8), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const a = (uv.getX(i) - 0.5) * span; p.setXYZ(i, Math.sin(a) * R, uv.getY(i) * H, Math.cos(a) * R - R); }
  const m = K.timed(K.mat(CREST_VERT, CREST_FRAG, { uA: { value: 0 }, uOff: { value: 0 } }, { side: THREE.DoubleSide, pal: SAT }));
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.frustumCulled = false; return mesh;
}
// A tide strip on the floor from local (0,0,0) along +z for uL m: soft, streaked along its length, the streaks flowing
// by uOff (the take adds flow*dt to it: + outward, - back toward the caster). Shown between uK0 and uK1 (fractions).
const TIDE_FRAG = `uniform float uL,uW,uK0,uK1,uA,uOff,uSeed,uTime; ${G.PALU} varying vec3 vL; ${G.NOISE}
void main(){ float s=vL.z/uL; float x=vL.x/uW;
  float reveal=smoothstep(uK0-0.02,uK0+0.08,s)*smoothstep(uK1+0.005,uK1-0.03,s);
  float n=fbm(vec3(x*2.4+uSeed,(vL.z-uOff)*0.5,uSeed*0.7));
  float streak=smoothstep(0.42,0.8,n);
  float soft=exp(-x*x*2.8);
  float v=soft*(0.25+0.85*streak)*reveal*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*smoothstep(0.0,0.5,v),1.0);
  ${G.END}`;
function tideStrip(L, W) {
  const g = new THREE.PlaneGeometry(W * 2, L).rotateX(-Math.PI / 2).translate(0, 0, L / 2);
  const m = new THREE.Mesh(g, K.timed(K.mat(G.LOCAL_VERT, TIDE_FRAG, { uL: { value: L }, uW: { value: W }, uK0: { value: 0 }, uK1: { value: 0 }, uA: { value: 1 }, uOff: { value: 0 } }, { pal: SAT })));
  m.renderOrder = 2; m.position.y = 0.04; return m;
}
// A pull on the floor: radial streaks of noise flowing inward (uOff grows), brighter toward the middle, a faint rim.
const PULL_FRAG = `uniform float uA,uR,uOff,uSeed,uTime; ${G.PALU} varying vec3 vL; ${G.NOISE}
void main(){ vec2 p=vL.xz*uR; float r=length(p); vec2 d=p/max(r,0.001); float rr=r/uR;
  float a=atan(d.y,d.x)+r*0.3; vec2 q=vec2(cos(a),sin(a));
  float n=fbm(vec3(q*2.6+uSeed,(r+uOff)*0.5));
  float streak=smoothstep(0.38,0.78,n);
  float body=smoothstep(1.0,0.8,rr)*smoothstep(0.04,0.2,rr);
  float rim=exp(-pow((rr-0.96)*24.0,2.0))*0.4;
  float v=(streak*(0.35+0.4*(1.0-rr))+0.06)*body*uA+rim*0.5*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*smoothstep(0.0,0.5,v),1.0);
  ${G.END}`;
const pullDisc = (R) => { const m = K.floorMesh(PULL_FRAG, 1, { uA: { value: 0 }, uR: { value: R }, uOff: { value: 0 } }, { pal: SAT }); m.scale.setScalar(R); return m; };
// A halo on the floor under a body: a soft ring with one brighter crescent turning slowly around it.
const HALO_FRAG = `uniform float uA,uRot,uSeed,uTime; ${G.PALU} varying vec3 vL; ${G.NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a=atan(p.y,p.x)+uRot;
  float ring=exp(-pow((r-0.78)*16.0,2.0));
  float cres=exp(-pow((r-0.74)*8.0,2.0))*pow(0.5+0.5*cos(a),3.0);
  float v=(ring*0.5+cres*0.9+exp(-r*r*5.0)*0.18)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.3)*smoothstep(0.0,0.5,v),1.0);
  ${G.END}`;
const halo = (r) => { const m = K.floorMesh(HALO_FRAG, 1, { uA: { value: 0 }, uRot: { value: 0 } }, { pal: SAT }); m.scale.setScalar(r); return m; };
// A dark partner for a ribbon (K.under does the same for floor meshes): the ribbon's own shape in the dark tone,
// normal blend, drawn just before it, so a trail in the air stays lilac over the pale floor instead of going white.
const DARK_RIBBON = `uniform float uTime,uSeed,uFade,uDist,uLen,uRough,uHeadSoft,uUnderOp; ${G.PALU} varying vec2 vUv; ${G.NOISE}
void main(){ float u=1.0-vUv.y; float a=abs(vUv.x-0.5)*2.0;
  float n=fbm(vec3((uDist-u*uLen)*1.6,vUv.x*2.5,uTime*2.2+uSeed));
  float v=(1.0-u)*(1.0-a*a)*1.4+(n-0.5)*uRough;
  float head=uHeadSoft>0.0?smoothstep(0.0,uHeadSoft,u*uLen):1.0;
  gl_FragColor=vec4(uDark,clamp(v,0.0,1.0)*uFade*head*uUnderOp);
  ${G.END}`;
function shadeStrip(strip, op = 0.5) {
  const m = strip.material.clone(); m.uniforms = strip.material.uniforms; m.uniforms.uUnderOp = { value: op };
  m.fragmentShader = DARK_RIBBON; m.blending = THREE.NormalBlending; m.needsUpdate = true;
  const d = new THREE.Mesh(strip.geometry, m); d.frustumCulled = false; d.renderOrder = strip.renderOrder - 1; strip.add(d); return strip;
}
// The Moon's body: a pale ball lit from one side (a half moon from the camera), soft maria, a lilac rim.
const MOON_VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec3 vWN; void main(){ vO=position; vN=normalize(normalMatrix*normal); vWN=normalize(mat3(modelMatrix)*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const MOON_FRAG = `uniform float uA,uSeed,uTime; uniform vec3 uSun; ${G.PALU} varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec3 vWN; ${G.NOISE}
void main(){ vec3 n=normalize(vWN); float lit=smoothstep(-0.2,0.5,dot(n,normalize(uSun)));
  float m=fbm(vO*2.4+uSeed); float cr=smoothstep(0.56,0.7,fbm(vO*5.5+uSeed*1.7));
  vec3 surf=mix(uCore,uYel,smoothstep(0.42,0.62,m)); surf=mix(surf,uMid,cr*0.45);
  float rim=pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.4);
  vec3 c=mix(uDark*1.6+uEdge*0.3,surf,lit)+uMid*rim*0.8;
  gl_FragColor=vec4(c,uA);
  ${G.END}`;
function moonMesh(r) {
  const m = K.timed(K.mat(MOON_VERT, MOON_FRAG, { uA: { value: 1 }, uSun: { value: V(0.85, 0.5, 0.15) } }, { additive: false }));
  m.depthWrite = true;
  const g = new THREE.Group(), ball = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), m); ball.renderOrder = 6;
  const h = K.sprite(K.pal.main); h.scale.setScalar(r * 5); h.material.opacity = 0.45; h.renderOrder = 5;
  g.add(h, ball); g.ball = ball; g.halo = h; return g;
}
const crateMesh = () => new THREE.Mesh(K.blockGeo(0.8, 0.8, 0.8, 3), K.stdMat("#8a6a44"));
const foeFigure = () => K.figure(0x7d6a5c, 0xff4d3d);
// A moonlit point in the air: a faint dark halo (normal blend) so the lilac reads on the pale floor, the lilac glow,
// a small moon-white heart. size: the glow's diameter in m.
function moonGlow(size, { core = 0.3, op = 0.9, shade = 0.5 } = {}) {
  const g = new THREE.Group();
  const d = K.sprite(K.pal.dark, false); d.material.opacity = shade; d.renderOrder = 7;
  const m = K.sprite(SAT.main); m.material.opacity = op; m.renderOrder = 8;
  const c = K.sprite(K.pal.hot); c.renderOrder = 9;
  g.add(d, m, c);
  g.size = (s) => { d.scale.setScalar(s * 1.25); m.scale.setScalar(s); c.scale.setScalar(s * core); };
  g.alpha = (a) => { d.material.opacity = shade * a; m.material.opacity = op * a; c.material.opacity = a; };
  g.size(size); return g;
}

K.kit("lune", {
  name: "Lune", body: "#5a4e86",
  pal: { hot: "#f0eeff", main: "#b9a4ff", deep: "#4b3bb3", dark: "#1a1730", yel: "#cfc8ff" },
  note: "Язык Луны — лунный свет и прилив: спокойный чистый свет без огня и рваных краёв. Серпы и гребни волн, серебряная пыль, которая не падает, а зависает и чуть всплывает (невесомость), притяжение — шум, текущий к центру. Сиреневый — тело света, лунно-белый — ядро и кромка, глубокий индиго — где свет угасает и тёмные подложки. Repulse и Collapse — в цвете своих способностей (#8f73ff), остальные — в её сиреневом.",
  takes: {
    moonshard: {
      name: "Moonshard", short: "Moonshard", slot: "ЛКМ", key: "ЛКМ · основная атака", how: "code", loop: 1.7,
      now: "Общее ядро снаряда (projectileCore): белая точка с сиреневым ореолом, три подряд; попадание — общие частицы. Стаки «light» видны только тегом LIGHT над полоской здоровья.",
      neu: "Замах 0,2 с: в руке собирается лунная пыль. Три осколка — тонкие чёткие лучи-иглы с лунно-белой головой, за каждым зависает серебряная пыль. Каждое попадание — маленькая вспышка и брызги назад, и вокруг врага появляется серебряная искра на орбите: стаки «light» (до 3), видно, сколько их, и снизу всплывает пыль — враг стал легче.",
      time: "Замах 0,2 с · 3 осколка через 0,08 с · 26 м/с · 11 м · light до 3 стаков, 3 с",
      parts: "beam ×3 + спрайт-голова, спрайты-стаки на орбите, частицы", cost: "Очень дёшево: 3 луча и 6 спрайтов, без марша.",
      summary: "Три лучика-иглы с белой головой; каждое попадание — серебряная искра на орбите врага (стаки light).",
      init() {
        this.shots = [0, 1, 2].map(() => { const b = K.hold(K.beam(0.2, 0.5, 0.6, { hot: 0.6 })); const s = K.hold(moonGlow(0.6)); b.visible = s.visible = false; return { b, s }; });
        this.orbs = [0, 1, 2].map(() => { const s = K.hold(moonGlow(0.5, { core: 0.4, shade: 0.4 })); s.visible = false; return s; });
        this.restart();
      },
      restart() { this.stacks = 0; this.orbs.forEach((s) => (s.visible = false)); },
      frame(t, dt, ev) {
        const cast = 0.2, iv = 0.08, sp = 26, h = K.hero, hand = K.hand(h, 1.25), f = K.foe.position;
        if (t < cast) {
          K.glow(hand.x, hand.y, hand.z, 3 * t / cast);
          if (dt > 0) { const a = rand(0, TAU); K.P.emit(hand.x + Math.cos(a) * 0.5, hand.y + rand(-0.2, 0.3), hand.z + Math.sin(a) * 0.5, { spd: 0, pull: 60, px: hand.x, pz: hand.z, drag: 6, col: K.WHITE, col2: K.P0, life: 0.2, size: 0.14 }); }
        }
        const tgt = V(f.x, 1.15, f.z);
        this.shots.forEach((s, i) => {
          const t0 = cast + i * iv, off = (i - 1) * 0.14;
          const from = V(hand.x + off, hand.y, hand.z), L = from.distanceTo(tgt) - 0.95, dir = tgt.clone().sub(from).normalize();
          const d = (t - t0) * sp, fly = d >= 0 && d < L;
          s.b.visible = s.s.visible = fly;
          if (ev(t0)) { K.flare(from.x, from.y, from.z - 0.25, 0.7, 0.1, K.pal.main); K.glow(from.x, from.y, from.z, 4); }
          if (fly) {
            const p = from.clone().addScaledVector(dir, d);
            K.aim(s.b, p, dir, Math.min(d, 1.5)); s.s.position.copy(p);
            if (dt > 0 && Math.random() < 0.7) dust(p.x, p.y, p.z, { life: 0.45, size: 0.12, col: SILVER });
            K.glow(p.x, p.y, p.z, 2.5);
          }
          if (ev(t0 + L / sp)) {
            const q = from.clone().addScaledVector(dir, L);
            K.flare(q.x, q.y, q.z, 1.1, 0.12, K.pal.main); spray(q.x, q.y, q.z, 8, dir.x, dir.z, { spd: 3, grav: 2, life: 0.3, size: 0.16 });
            this.stacks = Math.min(3, this.stacks + 1); K.hop(0.05);
            const o = this.orbs[this.stacks - 1]; o.visible = true; K.flare(f.x, 1.2, f.z, 0.7, 0.15, K.pal.main);
          }
        });
        // The light stacks: one silver spark each on a slow orbit, a faint arc behind it; dust rising from the feet.
        const fadeOut = clamp01((1.7 - t) / 0.3);
        this.orbs.forEach((o, i) => {
          if (!o.visible) return;
          const a = K.time * 1.9 + (i * TAU) / 3, p = V(f.x + Math.cos(a) * 0.65, 1.2 + 0.1 * Math.sin(a), f.z + Math.sin(a) * 0.65);
          o.position.copy(p); o.alpha(fadeOut);
          if (dt > 0 && fadeOut > 0.5) K.P.emit(p.x, p.y, p.z, { spd: 0, col: K.WHITE, col2: K.P0, life: 0.3, size: 0.16 });
        });
        if (this.stacks && dt > 0 && fadeOut > 0.5 && Math.random() < 0.25 * this.stacks) dust(f.x + rand(-0.4, 0.4), 0.15, f.z + rand(-0.4, 0.4), { vy: 0.9, life: 0.8, col: SILVER, size: 0.13 });
      },
    },
    ebb: {
      name: "Ebb · Undertow", short: "Ebb", slot: "ПКМ", key: "ПКМ (Shift — EX)", how: "code", loop: 2.3, wide: true,
      now: "То же общее ядро снаряда, крупнее (heavy, 0,34); попадание — общие частицы, отбрасывание видно только по движению.",
      neu: "Замах 0,35 с двумя руками: свет собирается у ладоней. Выпуск — серп на полу перед Луной. Летит гребень лунной волны: изогнутый лист света высотой ~1,1 м с яркой кромкой-серпом, по его лицу стекает пена, с рогов срываются брызги; за ним по полу — светлый след прилива, полосы которого текут вперёд. Попадание — гребень разбивается брызгами, кольцо, враг уезжает на 3 м. Каждый второй цикл — EX Undertow: гребень развёрнут рогами вперёд (черпает), а после попадания след течёт обратно к Луне, от врага к ней натягивается тугая лента течения и тащит его на 3 м к ней.",
      time: "Замах 0,35 с · 19 м/с · 12 м · отбрасывание 3 м за 0,2 с · EX: подтяг 3 м за 0,2 с",
      parts: "свой лист-гребень, своя полоса прилива (пол), лента течения (EX), slash, волна, частицы", cost: "Дёшево: три плоских шейдера, без марша.",
      summary: "Гребень лунной волны с кромкой-серпом и следом прилива; EX — след течёт назад и тянет врага к Луне.",
      init() {
        this.crest = K.hold(crestMesh(1.3, 1.55, 1.1)); this.crest.visible = false;
        this.wake = K.hold(K.under(tideStrip(12, 0.75), 1.1)); this.wake.visible = false;
        this.cur = K.hold(shadeStrip(K.ribbon(0.5, 0.15, 0.3, { rough: 0.5, pal: SAT }), 0.5)); this.cur.visible = false;
        this.n = 0; this.prep();
      },
      prep() { this.hitT = -1; this.flow = 4; this.wake.material.uniforms.uOff.value = 0; },
      restart() { this.n++; this.prep(); },
      frame(t, dt, ev) {
        const cast = 0.35, sp = 19, ex = this.n % 2 === 1, h = K.hero, hand = K.hand(h, 1.1);
        const from = V(hand.x, 0, hand.z - 0.3), foe0 = V(0, 0, K.FOE.z), dir = foe0.clone().sub(from).setY(0).normalize();
        const L = from.distanceTo(foe0) - 1.2, ang = Math.atan2(dir.x, dir.z);
        if (t < cast) {
          const k = t / cast; K.glow(hand.x, 1.1, hand.z, 4 * k);
          if (dt > 0) for (const sx of [-0.45, 0.45]) { const a = rand(0, TAU); K.P.emit(h.position.x + sx + Math.cos(a) * 0.5, 1.1 + rand(-0.2, 0.3), hand.z + Math.sin(a) * 0.5, { spd: 0, pull: 50, px: h.position.x + sx, pz: hand.z, drag: 6, col: K.WHITE, col2: K.P0, life: 0.22, size: 0.15 }); }
        }
        if (ev(cast)) {
          K.slash(from.x, from.z + 0.6, ang, { r: 1.9, inner: 0.55, arc: 0.75, dur: 0.3, a: 0.6, trail: 0.6, under: 0.55 });
          K.flare(hand.x, 1.0, hand.z - 0.4, 1.3, 0.14, K.pal.main); K.flash(hand.x, 1.2, hand.z - 0.8, 25, 0.3);
          K.wave(from.x, from.z, 0.3, 1.4, 0.3, 0.2, 0.4);
        }
        const d = (t - cast) * sp, hit = cast + L / sp, fly = d >= 0 && t < hit;
        const wk = this.wake, wu = wk.material.uniforms;
        wk.position.set(from.x, 0.04, from.z); wk.rotation.y = ang;
        // The crest in flight.
        this.crest.visible = fly || (t >= hit && t < hit + 0.15);
        if (this.crest.visible) {
          const dd = Math.min(d, L), p = from.clone().addScaledVector(dir, dd), u = this.crest.material.uniforms;
          const after = Math.max(0, t - hit);
          this.crest.position.set(p.x, 0, p.z); this.crest.rotation.y = ang;
          const s = (0.8 + 0.2 * clamp01(dd / 3)) * (1 + after * (ex ? -3 : 3));
          this.crest.scale.set(s, s * (1 - after * 4), ex ? -s : s);
          u.uA.value = 0.6 * Math.min(1, d / 0.6 + 0.3) * (after > 0 ? 1 - after / 0.15 : 1);
          u.uOff.value = (d * 0.25);
          if (fly && dt > 0) for (const sx of [-0.62, 0.62]) { const q = V(p.x + sx * Math.cos(ang), 0.55, p.z - sx * Math.sin(ang)); K.P.emit(q.x, q.y, q.z, { spd: 1.2, dx: -dir.x, dz: -dir.z, cone: 0.6, vy: 1.2, col: K.WHITE, col2: K.P0, life: 0.35, size: 0.16, grav: 4, drag: 1.5 }); }
          if (fly) K.glow(p.x, 0.8, p.z, 5);
        }
        // The wake: its streaks flow outward; on the Undertow they turn and run back to her.
        wk.visible = d >= 0;
        if (wk.visible) {
          const dd = Math.min(d, L) + 0.6, after = Math.max(0, t - hit);
          if (ev(hit) && ex) this.flow = -9;
          this.flow += ((ex && after > 0 ? -9 : 4) - this.flow) * Math.min(1, dt * 8);
          wu.uOff.value += this.flow * dt;
          wu.uK1.value = dd / 12; wu.uK0.value = Math.max(0, dd - 6) / 12;
          wu.uA.value = (ex && after > 0 ? 0.6 : 0.42) * (after > (ex ? 0.45 : 0.15) ? Math.max(0, 1 - (after - (ex ? 0.45 : 0.15)) / 0.45) : 1);
        }
        if (ev(hit)) {
          const f = K.foe.position, q = V(f.x, 0.9, f.z + 0.4);
          K.flare(q.x, q.y, q.z, 1.8, 0.16, K.pal.main); K.flash(q.x, 1.2, q.z, 30, 0.3);
          K.wave(f.x, f.z + 0.3, 0.3, 1.7, 0.35, 0.25, 0.55);
          if (!ex) { spray(q.x, 0.7, q.z, 26, dir.x, dir.z, { spd: 7, up: 0.7, vy: 2.5, grav: 7, life: 0.55 }); K.pushDir(dir, 3, 0.2); K.hop(0.15); }
          else { K.wave(f.x, f.z, 1.6, 0.3, 0.3, 0.22, 0.5); K.pushDir(dir.clone().negate(), 3, 0.2); K.hop(0.08); this.hitT = 0; }
        }
        // Undertow: a taut ribbon of current from the foe back to her hand, its noise running toward her.
        this.cur.visible = ex && this.hitT >= 0 && this.hitT < 0.5;
        if (this.cur.visible) {
          this.hitT += dt;
          const f = V(K.foe.position.x, 0.5, K.foe.position.z), a = V(hand.x, 0.5, hand.z - 0.5), dv = f.clone().sub(a);
          K.aim(this.cur, f, dv, dv.length(), this.hitT * 14);
          this.cur.material.uniforms.uFade.value = this.hitT < 0.25 ? 1 : 1 - (this.hitT - 0.25) / 0.25;
          if (dt > 0 && this.hitT < 0.3) for (let i = 0; i < 2; i++) K.P.emit(f.x + rand(-0.4, 0.4), rand(0.2, 0.8), f.z, { spd: 9, dx: -dir.x, dz: -dir.z, cone: 0.08, col: K.WHITE, col2: K.P0, life: 0.35, size: 0.17, drag: 1 });
        }
      },
    },
    drift: {
      name: "Drift", slot: "Пробел", key: "Пробел · рывок", how: "code", loop: 1.8, wide: true,
      now: "Общий рывок (scurry): кольцо 1,5 м на старте и горсть частиц назад.",
      neu: "Невесомое скольжение на 6 м: Луна чуть отрывается от пола. Старт — мягкое кольцо и серп пыли. По пути — гладкая сиреневая лента на уровне пояса и лунный след на полу; серебряная пыль остаётся висеть в воздухе и медленно всплывает. Пока она неудержима (0,55 с), её обнимает тонкий пузырь лунного света с яркой кромкой — видно, что толкнуть её нельзя. Финиш — мягкое кольцо.",
      time: "До 6 м за 0,32 с · неудержима 0,55 с · сквозь притяжение Луны +4 м",
      parts: "ribbon (rough 0,45) + своя тёмная подложка, своя полоса прилива (пол), shell, волна, частицы", cost: "Дёшево: лента с тёмной подложкой, пол-шейдер и сфера-оболочка.",
      summary: "Невесомое скольжение: гладкая лента, лунный след, зависшая серебряная пыль и пузырь неудержимости.",
      init() {
        this.A = V(-3, 0, 3.4); this.B = V(2.85, 0, 1.75);
        this.trail = K.hold(shadeStrip(K.ribbon(0.7, 0.45, 0.22, { rough: 0.45, headSoft: 0.9, pal: SAT }), 0.55)); this.trail.visible = false;
        this.path = K.hold(K.under(tideStrip(this.A.distanceTo(this.B), 0.5), 1.1)); this.path.visible = false;
        this.path.position.set(this.A.x, 0.04, this.A.z); this.path.rotation.y = K.angleOf(K.dirTo(this.A, this.B));
        this.bub = K.hold(K.shell(0.95, { lick: 0, cells: 0, rise: 0.5 })); this.bub.visible = false;
      },
      frame(t, dt, ev) {
        const go = 0.3, dur = 0.32, A = this.A, B = this.B, h = K.hero;
        K.foe.position.set(4.2, 0, -4);
        const kk = clamp01((t - go) / dur), k = 1 - (1 - kk) ** 2, D = A.distanceTo(B);
        const p = A.clone().lerp(B, k);
        h.position.set(p.x, t >= go ? 0.22 * Math.sin(Math.PI * Math.min(1, (t - go) / (dur + 0.15))) : 0, p.z); K.face(h, B);
        if (ev(go)) { K.wave(A.x, A.z, 0.3, 1.5, 0.32, 0.22, 0.45); K.flare(A.x, 1, A.z, 1.2, 0.14, K.pal.main); }
        const flying = t >= go && t < go + dur;
        this.trail.visible = t >= go && t < go + dur + 0.35;
        if (this.trail.visible) {
          const head = V(h.position.x, 0.95 + h.position.y, h.position.z);
          K.aim(this.trail, head, K.dirTo(A, B), Math.min(D * k, 3.6), D * k);
          this.trail.material.uniforms.uFade.value = flying ? 1 : 1 - (t - go - dur) / 0.35;
        }
        this.path.visible = t >= go && t < go + dur + 0.8;
        if (this.path.visible) { const u = this.path.material.uniforms; u.uK1.value = k; u.uK0.value = 0; u.uOff.value += dt * 2; u.uA.value = 0.55 * (t < go + dur + 0.2 ? 1 : 1 - (t - go - dur - 0.2) / 0.6); }
        if (flying && dt > 0) dust(h.position.x + rand(-0.4, 0.4), rand(0.3, 1.6), h.position.z + rand(-0.4, 0.4), { spd: 0.2, vy: 0.4, drag: 2.5, life: 1.0, size: 0.13, col: SILVER, col2: K.P1 });
        // Unstoppable: a thin bubble of moonlight, bright at its rim.
        const us = t - go; this.bub.visible = us >= 0 && us < 0.65;
        if (this.bub.visible) { this.bub.position.set(h.position.x, 1.0 + h.position.y, h.position.z); this.bub.scale.set(1, 1.25, 1); this.bub.material.uniforms.uA.value = 0.3 * Math.min(1, us / 0.08) * (us > 0.45 ? Math.max(0, 1 - (us - 0.45) / 0.2) : 1); K.glow(h.position.x, 1.2, h.position.z, 3); }
        if (ev(go + dur)) { K.wave(B.x, B.z, 0.2, 1.2, 0.3, 0.2, 0.4); dust(B.x, 0.3, B.z, { n: 10, spd: 2, vy: 0.4, life: 0.6, col: SILVER }); }
      },
    },
    repulse: {
      name: "Repulse", slot: "Q", key: "Q · защита", how: "code", loop: 1.9, cam: { pos: [0, 11.5, 12.5], look: [0, 0.4, 0.6] },
      now: "Общий нова-фолбэк: кольцо и диск 3 м, полсотни частиц; отражённый выстрел — горсть сиреневых искр.",
      neu: "Мгновенно, без замаха: от Луны прокатывается низкая гладкая стена прилива (кольцо-завеса до 3 м), по полу — две волны, серебряная пыль летит наружу. Враг рядом отлетает на 2,5 м. Сразу встаёт низкий купол лунного света радиусом 3,5 м на 0,4 с: чужой выстрел (нейтральный, каменно-белый), долетев до купола, вспыхивает на нём, разворачивается и уходит прочь уже сиреневым.",
      time: "Мгновенно · отбрасывание 3 м → 2,5 м за 0,18 с · отражение 3,5 м, 0,4 с",
      parts: "ringWall (гладкий, 26 шагов), shell-купол, волна, луч выстрела, частицы", cost: "Средне: марш-завеса на 0,4 с (единственный марш) и одна сфера.",
      summary: "Гладкая стена прилива наружу и купол лунного света, о который чужой выстрел разворачивается.",
      init() {
        this.wall = K.hold(K.ringWall(3.6, 0.85, { rough: 0.5, rise: 1.2, steps: 26, pal: GLOWS })); this.wall.visible = false;
        this.dome = K.hold(K.shell(3.5, { lick: 0, cells: 0, rise: 0.4, pal: GLOW })); this.dome.visible = false;
        this.foe2 = K.hold(foeFigure()); this.foe2.position.set(-5.6, 0, -1.6);
        this.shot = K.hold(K.beam(0.2, 0.4, 0.9, { hot: 1.0, pal: NEUTRAL })); this.shotS = K.hold(K.sprite(NEUTRAL.main)); this.shotS.scale.setScalar(0.5); this.shotS.renderOrder = 9;
        // The enemy shot: from the shooter's hand at the hero's chest; where it meets the dome, and which way it leaves.
        K.face(this.foe2, K.HOME); this.S = K.hand(this.foe2, 1.2); const H = V(K.HOME.x, 1.2, K.HOME.z);
        this.dir0 = H.clone().sub(this.S).normalize();
        const rel = this.S.clone().sub(H); rel.y = 0; const dx = V(this.dir0.x, 0, this.dir0.z);
        const a = dx.lengthSq(), b = 2 * rel.dot(dx), c = rel.lengthSq() - 3.5 * 3.5; this.sHit = (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
        this.P = this.S.clone().addScaledVector(this.dir0, this.sHit);
        // It glances off: along the dome's surface and out, not straight back.
        const n = this.P.clone().sub(H).setY(0).normalize(); let tg = V(-n.z, 0, n.x); if (tg.dot(this.dir0) < 0) tg.negate(); this.dir1 = tg.multiplyScalar(0.75).add(n.multiplyScalar(0.65)).setY(0.05).normalize();
        this.restart();
      },
      restart() { K.foe.position.set(0.3, 0, 2.1); setPalU(this.shot, NEUTRAL); this.shotS.material.color.set(NEUTRAL.main); this.bent = false; },
      frame(t, dt, ev) {
        const h = K.hero, go = 0.35, sp = 16, shotT0 = 0.2, tHit = shotT0 + this.sHit / sp;
        K.face(K.foe, h.position);
        // Repulse: a low ring of tide rushing out to 3 m.
        const s = t - go;
        this.wall.visible = s >= 0 && s < 0.4; this.wall.position.set(h.position.x, 0, h.position.z);
        if (this.wall.visible) K.setRing(this.wall, 0.6 + 2.5 * easeOut3(s / 0.22), Math.max(0, 1 - s / 0.4) ** 0.7, 0.35, 0.3);
        if (ev(go)) {
          K.flash(h.position.x, 1.2, h.position.z, 35, 0.3); K.flare(h.position.x, 1.0, h.position.z, 2.0, 0.15, GLOW.main);
          K.wave(h.position.x, h.position.z, 0.4, 3.2, 0.3, 0.3, 0.6, { pal: GLOW }); K.wave(h.position.x, h.position.z, 0.3, 2.2, 0.4, 0.2, 0.35);
          for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; K.P.emit(h.position.x + Math.cos(a) * 0.6, rand(0.3, 1.2), h.position.z + Math.sin(a) * 0.6, { spd: 9, dx: Math.cos(a), dz: Math.sin(a), cone: 0.1, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.18, drag: 3.5 }); }
          K.stain(h.position.x, h.position.z, 3.1, 0.5, 0.18); K.push(h.position, 2.5, 0.18); K.hop(0.15);
        }
        // The dome that turns shots away (3.5 m, 0.4 s).
        this.dome.visible = s >= 0 && s < 0.55; this.dome.position.set(h.position.x, 0, h.position.z); this.dome.scale.set(1, 0.55, 1);
        if (this.dome.visible) { const pulse = this.bent ? Math.max(0, 1 - (t - tHit) / 0.2) : 0; this.dome.material.uniforms.uA.value = (0.13 + 0.3 * pulse) * Math.min(1, s / 0.06) * (s > 0.4 ? Math.max(0, 1 - (s - 0.4) / 0.15) : 1); }
        // The enemy shot, then the same shot turned away.
        const before = t >= shotT0 && t < tHit, after = t >= tHit && t < tHit + 0.5;
        this.shot.visible = this.shotS.visible = before || after;
        if (before) { const d = (t - shotT0) * sp, p = this.S.clone().addScaledVector(this.dir0, d); K.aim(this.shot, p, this.dir0, Math.min(d, 1.4)); this.shotS.position.copy(p); }
        if (ev(tHit)) {
          this.bent = true; setPalU(this.shot, K.pal); this.shotS.material.color.set(K.pal.main);
          const p = this.P; K.flare(p.x, p.y, p.z, 1.6, 0.16, K.pal.main); K.flash(p.x, p.y, p.z, 20, 0.25);
          K.P.emit(p.x, p.y, p.z, { n: 16, spd: 4, up: 0.4, col: K.WHITE, col2: K.P0, life: 0.32, size: 0.2, drag: 2 });
        }
        if (after) { const d = (t - tHit) * sp, p = this.P.clone().addScaledVector(this.dir1, d); K.aim(this.shot, p, this.dir1, Math.min(d, 1.4)); this.shotS.position.copy(p); this.shot.material.uniforms.uFade.value = 1 - (t - tHit) / 0.5; if (dt > 0) dust(p.x, p.y, p.z, { life: 0.3, size: 0.12, col: SILVER }); }
        else this.shot.material.uniforms.uFade.value = 1;
      },
    },
    adrift: {
      name: "Adrift", slot: "E", key: "E · контроль", how: "code", loop: 2.4,
      now: "Общее ядро снаряда (0,24); на враге — общий значок статуса у ног (mote: feet) и тег ADRIFT.",
      neu: "Замах 0,35 с: в руке набухает лунный шарик. Выстрел — мягкий шар света с плавно изгибающимся, как в воде, хвостом-лентой; позади всплывает пыль. Попадание: враг отрывается от пола на ~0,35 м и медленно покачивается на 1 с, вокруг него пузырь лунного света, под ногами — кольцо-ореол с медленно идущим серпом и пыль, поднимающаяся к ногам: видно, что он не стоит, а висит. Конец — пузырь тихо лопается, враг опускается.",
      time: "Замах 0,35 с · 20 м/с · 10 м · adrift 1 с (не ходит, смещения +50%)",
      parts: "ribbon с волной, спрайты, shell-пузырь, свой ореол на полу, частицы", cost: "Дёшево: лента, сфера-оболочка и пол-шейдер.",
      summary: "Мягкий шар с плывущим хвостом; на враге — пузырь, ореол под ногами, он висит над полом 1 с.",
      init() {
        this.tail = K.hold(shadeStrip(K.ribbon(0.45, 0.8, 0.25, { rough: 0.45, pal: SAT }), 0.5)); this.tail.material.uniforms.uWave.value = 0.12; this.tail.material.uniforms.uWaveF.value = 2.6; this.tail.visible = false;
        this.head = K.hold(moonGlow(1.0, { core: 0.35 })); this.head.visible = false;
        this.bub = K.hold(K.shell(1.0, { lick: 0, cells: 0, rise: 0.4 })); this.bub.visible = false;
        this.ring = K.hold(K.under(halo(1.1), 1.0)); this.ring.visible = false;
        this.body = K.hold(foeFigure()); this.body.visible = false;
        this.restart();
      },
      restart() { this.body.visible = false; },
      frame(t, dt, ev) {
        const cast = 0.35, sp = 20, h = K.hero, hand = K.hand(h, 1.25), f = K.foe.position;
        const tgt = V(f.x, 1.15, f.z), dir = tgt.clone().sub(hand).normalize(), L = hand.distanceTo(tgt) - 1.0, hit = cast + L / sp;
        if (t < cast) {
          const k = t / cast; this.head.visible = true; this.head.position.copy(hand); this.head.size(0.3 + 0.6 * k); K.glow(hand.x, hand.y, hand.z, 3 * k);
          if (dt > 0) { const a = rand(0, TAU); K.P.emit(hand.x + Math.cos(a) * 0.45, hand.y + rand(-0.25, 0.25), hand.z + Math.sin(a) * 0.45, { spd: 0, pull: 50, px: hand.x, pz: hand.z, drag: 6, col: K.WHITE, col2: K.P0, life: 0.22, size: 0.13 }); }
        }
        const d = (t - cast) * sp, fly = t >= cast && t < hit;
        this.tail.visible = fly; if (t >= cast) this.head.visible = fly;
        if (fly) {
          const p = hand.clone().addScaledVector(dir, d);
          this.head.position.copy(p); this.head.size(1.0);
          K.aim(this.tail, p, dir, Math.min(d, 2.6), d);
          if (dt > 0) dust(p.x, p.y, p.z, { vy: 0.6, life: 0.6, size: 0.14, col: Math.random() < 0.5 ? SILVER : K.WHITE });
          K.glow(p.x, p.y, p.z, 3.5);
        }
        if (ev(cast)) K.flare(hand.x, hand.y, hand.z - 0.3, 1.1, 0.12, K.pal.main);
        if (ev(hit)) {
          const q = hand.clone().addScaledVector(dir, L);
          K.flare(q.x, q.y, q.z, 1.6, 0.15, K.pal.main); K.flash(q.x, q.y, q.z, 25, 0.3); K.wave(f.x, f.z, 0.3, 1.4, 0.3, 0.2, 0.45); K.stain(f.x, f.z, 0.75, 1.25, 0.22);
          K.P.emit(q.x, q.y, q.z, { n: 14, spd: 3, col: K.WHITE, col2: K.P0, life: 0.35, size: 0.18, drag: 2 });
        }
        // Adrift for 1 s: the body hangs a little above the floor (a stand-in figure, the dummy hidden), in a bubble.
        const s = t - hit, on = s >= 0 && s < 1.0, settle = s >= 1.0 && s < 1.2;
        if (on || settle) {
          K.foe.visible = false; this.body.visible = true;
          const lift = on ? 0.6 * easeOut(s / 0.25) + 0.06 * Math.sin(s * 5) : 0.6 * (1 - easeOut((s - 1) / 0.2));
          this.body.position.set(f.x, lift, f.z); this.body.rotation.set(0, 0, on ? 0.07 * Math.sin(s * 3.2) : 0);
          this.body.children[3].position.y = 0.03 - lift; // the team ring stays on the floor
        } else if (s >= 1.2) { K.foe.visible = true; this.body.visible = false; }
        this.bub.visible = on || (s >= 1 && s < 1.12);
        if (this.bub.visible) {
          this.bub.position.set(f.x, 1.05 + this.body.position.y, f.z); const pop = Math.max(0, s - 1);
          this.bub.scale.set(1 + pop * 3, 1.3 + pop * 3, 1 + pop * 3);
          this.bub.material.uniforms.uA.value = (on ? 0.26 * Math.min(1, s / 0.1) : 0.45 * (1 - pop / 0.12));
        }
        this.ring.visible = s >= 0 && s < 1.15; this.ring.position.set(f.x, 0.05, f.z);
        if (this.ring.visible) { const u = this.ring.material.uniforms; u.uA.value = 0.5 * Math.min(1, s / 0.12) * (s > 0.95 ? Math.max(0, 1 - (s - 0.95) / 0.2) : 1); u.uRot.value = s * 1.6; }
        if (on && dt > 0 && Math.random() < 0.7) { const a = rand(0, TAU); dust(f.x + Math.cos(a) * 0.75, 0.08, f.z + Math.sin(a) * 0.75, { spd: 0, vy: 0.7, drag: 0.5, life: 0.7, size: 0.13, col: SILVER }); }
        if (on) K.glow(f.x, 1.2, f.z, 3);
        if (ev(hit + 1.0)) { K.wave(f.x, f.z, 0.5, 1.6, 0.3, 0.2, 0.4); dust(f.x, 1.2, f.z, { n: 18, spd: 2.5, vy: 0.4, life: 0.6, col: K.WHITE }); }
      },
    },
    moon: {
      name: "Moon", slot: "R", key: "R · компаньон", how: "code", loop: 4.4, wide: true,
      now: "Компаньон-заглушка без своего эффекта; на время притяжения — командное кольцо 5 м и заливка, «дышащая» внутрь; перенос — горсть частиц.",
      neu: "Луна — бледный шар, освещённый сбоку (полумесяц с камеры), с мягкими морями и сиреневой кромкой, в ореоле. Летит к точке с серебряным следом. Прибытие — кольцо на всю зону 5 м. 3 с притяжения: по полу текут к центру полосы шума (прилив тянет), раз в секунду сжимается кольцо, серебряная пыль со всей зоны стягивается к Луне. Ящики срываются и быстро съезжают к ней, с пылью и светлой полосой; враг медленно сползает внутрь. Её осколки, влетев в зону, загибаются к Луне. Конец — мягкое кольцо наружу, Луна возвращается.",
      time: "Полёт 14 м/с, до 11 м · 3 с · радиус 5 м · враги 2,6 м/с, ящики 10 м/с · изгиб выстрелов 90°/с",
      parts: "своё тело Луны (сфера-шейдер) + ореол, свой диск притяжения, волны, лента следа, beam ×3, частицы с притяжением", cost: "Дёшево: сфера, пол-шейдер, частицы; без марша.",
      summary: "Бледная Луна-полумесяц; прилив по полу течёт к ней, пыль, ящики и враг стягиваются, осколки загибаются.",
      init() {
        this.moon = K.hold(moonMesh(0.6));
        this.disc = K.hold(K.under(pullDisc(5), 1.0)); this.disc.visible = false;
        this.trail = K.hold(shadeStrip(K.ribbon(0.5, 0.6, 0.25, { rough: 0.45, headSoft: 0.5, pal: SAT }), 0.5)); this.trail.visible = false;
        this.crates = [V(-4.1, 0, -0.6), V(-1.6, 0, -5.8)].map((p0) => { const m = K.hold(crateMesh()); return { m, p0, v: 0 }; });
        this.shots = [0, 1, 2].map(() => { const b = K.hold(K.beam(0.2, 0.5, 0.8, { hot: 0.6 })); const s = K.hold(moonGlow(0.55)); b.visible = s.visible = false; return { b, s, p: V(), d: V(), age: -1 }; });
        this.M0 = V(-1.2, 1.9, 5.2); this.W = V(-0.4, 2.3, -1.4);
        this.restart();
      },
      restart() { K.foe.position.set(3.6, 0, -3.6); this.crates.forEach((c) => { c.m.position.set(c.p0.x, 0.4, c.p0.z); c.m.rotation.set(0, 0.3, 0); c.v = 0; }); this.shots.forEach((s) => (s.age = -1)); },
      frame(t, dt, ev) {
        const h = K.hero, go = 0.25, W = this.W, fly = this.M0.distanceTo(W) / 14, on0 = go + fly, on1 = on0 + 3, back = on1 + 0.45;
        // The Moon: by her side, then to the point, then home.
        let mp;
        if (t < go) mp = this.M0.clone();
        else if (t < on0) mp = this.M0.clone().lerp(W, easeOut((t - go) / fly));
        else if (t < on1) mp = W.clone();
        else mp = W.clone().lerp(this.M0, easeOut(Math.min(1, (t - on1) / 0.45)));
        mp.y += 0.08 * Math.sin(K.time * 2);
        this.moon.position.copy(mp); this.moon.ball.rotation.y += dt * 0.3;
        if (ev(go)) { K.face(h, W); K.flare(mp.x, mp.y, mp.z, 1.3, 0.14, K.pal.main); }
        this.trail.visible = (t >= go && t < on0 + 0.2) || (t >= on1 && t < back + 0.2);
        if (this.trail.visible) {
          const outb = t < on1, A = outb ? this.M0 : W, B = outb ? W : this.M0, k = outb ? clamp01((t - go) / fly) : clamp01((t - on1) / 0.45);
          K.aim(this.trail, mp, B.clone().sub(A), Math.min(A.distanceTo(B) * easeOut(k), 2.6), k * 8);
          this.trail.material.uniforms.uFade.value = (outb ? t < on0 : t < back) ? 1 : 1 - (t - (outb ? on0 : back)) / 0.2;
        }
        if (ev(on0)) { K.wave(W.x, W.z, 0.4, 5.0, 0.45, 0.3, 0.5); K.flash(W.x, 1.6, W.z, 30, 0.3); K.flare(W.x, W.y, W.z, 2.0, 0.16, K.pal.main); }
        // The pull: the floor's tide flowing inward, rings closing in, dust drawn to the Moon.
        const s = t - on0, on = s >= 0 && s < 3;
        this.disc.visible = s >= 0 && s < 3.3; this.disc.position.set(W.x, 0.04, W.z);
        if (this.disc.visible) { const u = this.disc.material.uniforms; u.uA.value = 0.4 * Math.min(1, s / 0.25) * (s > 2.8 ? Math.max(0, 1 - (s - 2.8) / 0.5) : 1); u.uOff.value += dt * 1.6; }
        if (on) for (let i = 0; i < 3; i++) if (ev(on0 + 0.3 + i)) K.wave(W.x, W.z, 5, 0.8, 1.0, 0.22, 0.3);
        if (on && dt > 0) {
          for (let i = 0; i < 3; i++) { const a = rand(0, TAU), r = rand(3.5, 5); K.P.emit(W.x + Math.cos(a) * r, rand(0.1, 1.6), W.z + Math.sin(a) * r, { spd: 0.3, vy: 0.3, pull: 3.2, px: W.x, pz: W.z, drag: 1.2, col: i ? SILVER : K.WHITE, col2: K.P0, life: 1.1, size: 0.15 }); }
          K.glow(W.x, W.y, W.z, 5);
        } else K.glow(mp.x, mp.y, mp.z, 2.5);
        // The foe slides in slowly; the crates fast.
        if (on) {
          const f = K.foe.position, dv = V(W.x - f.x, 0, W.z - f.z), L = dv.length();
          if (L > 1.3) f.addScaledVector(dv.normalize(), Math.min(L - 1.3, 2.6 * dt));
          if (dt > 0 && Math.random() < 0.3) dust(f.x, 0.1, f.z, { col: SILVER, vy: 0.2, life: 0.4 });
          for (const c of this.crates) {
            const p = c.m.position, cv = V(W.x - p.x, 0, W.z - p.z), cl = cv.length();
            if (cl > 0.95) {
              c.v = Math.min(10, c.v + 30 * dt); const step = Math.min(cl - 0.95, c.v * dt); p.addScaledVector(cv.normalize(), step); c.m.rotation.y += step * 0.4;
              if (dt > 0) { K.P.emit(p.x - cv.x * 0.4, 0.5, p.z - cv.z * 0.4, { n: 2, spd: 0.3, col: K.WHITE, col2: K.P0, life: 0.3, size: 0.18, jit: 0.4 }); if (Math.random() < 0.4) K.smoke(p.x, 0.25, p.z, V(rand(-0.3, 0.3), 0.3, rand(-0.3, 0.3)), 0.6, 0.4, 0.9, 0.3, "#c4b49a"); }
              if (cl - step <= 0.951) { K.dustRing(p.x, p.z, 0.4, 6, { op: 0.3, speed: 1.5, size: [0.5, 1.1] }); K.flare(p.x, 0.6, p.z, 1.0, 0.12, K.pal.main); }
            }
          }
        }
        // Her volley, curving toward the Moon inside its pull (90° a second).
        const vt = on0 + 1.7;
        if (ev(vt - 0.2)) K.face(h, V(-2.6, 0, -6));
        this.shots.forEach((sh, i) => {
          const t0 = vt + i * 0.08;
          if (ev(t0)) { const hand = K.hand(h, 1.25); sh.p.copy(hand); sh.d.copy(V(-2.6, 1.25, -6).sub(hand).normalize()); sh.age = 0; K.flare(hand.x, hand.y, hand.z, 0.7, 0.1, K.pal.main); }
          sh.b.visible = sh.s.visible = sh.age >= 0 && sh.age < 11 / 26;
          if (sh.age >= 0 && dt > 0) {
            sh.age += dt;
            const toW = V(W.x - sh.p.x, 0, W.z - sh.p.z);
            if (toW.length() < 5 && toW.length() > 0.6) {
              const a0 = Math.atan2(sh.d.x, sh.d.z), a1 = Math.atan2(toW.x, toW.z); let da = a1 - a0; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
              const a = a0 + Math.sign(da) * Math.min(Math.abs(da), (Math.PI / 2) * dt); sh.d.set(Math.sin(a), 0, Math.cos(a));
            }
            sh.p.addScaledVector(sh.d, 26 * dt);
            if (sh.b.visible) { K.aim(sh.b, sh.p, sh.d, 1.2); sh.s.position.copy(sh.p); K.P.emit(sh.p.x, sh.p.y, sh.p.z, { spd: 0, col: K.WHITE, col2: K.P0, life: 0.35, size: 0.13 }); }
          }
        });
        if (ev(on1)) { K.wave(W.x, W.z, 0.6, 3.0, 0.4, 0.25, 0.35); dust(W.x, 1.2, W.z, { n: 16, spd: 2, life: 0.6, col: SILVER }); }
      },
    },
    collapse: {
      name: "Collapse", slot: "X", key: "X · ультимейт", how: "code", loop: 2.9, wide: true,
      now: "Код Maelstrom.ts в отвергнутом стиле: водоворот жёсткими полосами с чернильной линией, кольцо воды, брызги; взрыв — водяной столб, корона и капли.",
      neu: "Тот же замысел — прилив стягивает и выбрасывает, — но светом. Замах 0,3 с: с руки в точку уходит луч. 0,9 с стягивания: на полу закручивается к центру спираль лунного света, по краю 3,5 м встаёт и сжимается к ~2,6 м гладкая стена прилива, в центре поднимается столб света (прилив растёт), серебряная пыль со всей зоны летит по спирали внутрь; враги съезжают к центру. Схлопывание: вспышка, столб обрушивается, стена разлетается наружу до 5 м и гаснет, два кольца, капли света взлетают и опадают, по краю расходится лиловый туман; враги отлетают на 4 м.",
      time: "Замах 0,3 с · до 11 м · радиус 3,5 м · стягивание 0,9 с (4,5 м/с) · отбрасывание 4 м за 0,25 с",
      parts: "vortex (+тёмная подложка), ringWall (гладкий, 28 шагов, gain 0,12–0,2), pillar, волны, лунный туман, частицы", cost: "Средне: одна марш-завеса на 1,3 с, спираль и столб; один на поле.",
      summary: "Спираль, стена прилива и растущий столб света стягивают врагов; схлопывание — стена разлетается, капли света опадают.",
      init() {
        this.P = V(0, 0, -1.5);
        this.floor = K.hold(K.under(K.vortex(3.6, { arms: 3, twist: 1.6, spin: 2.2, eye: 0.16, pal: GLOWS }), 1.6)); this.floor.visible = false;
        this.wall = K.hold(K.ringWall(5.4, 1.0, { rough: 0.5, rise: 1.0, steps: 28, pal: GLOWS })); this.wall.visible = false;
        this.col = K.hold(K.pillar(0.55, 5, { rise: 1.4 })); this.col.visible = false;
        this.foe2 = K.hold(foeFigure());
        this.restart();
      },
      restart() { K.foe.position.set(2.2, 0, -3.4); this.foe2.position.set(-2.6, 0, -0.4); this.v2 = null; },
      frame(t, dt, ev) {
        const h = K.hero, P = this.P, cast = 0.3, delay = 0.9, boom = cast + delay, hand = K.hand(h, 1.4);
        K.face(h, P);
        if (t < cast) { K.glow(hand.x, hand.y, hand.z, 4 * t / cast); if (dt > 0) dust(hand.x, hand.y, hand.z, { vy: 0.8, life: 0.4 }); }
        if (ev(cast)) { K.tracer(hand, V(P.x, 0.2, P.z), 0.16, 0.3, { gain: 0.8 }); K.flare(hand.x, hand.y, hand.z, 1.1, 0.12, K.pal.main); K.flare(P.x, 0.4, P.z, 1.8, 0.15, GLOW.main); K.wave(P.x, P.z, 0.3, 3.6, 0.3, 0.25, 0.45, { pal: GLOW }); }
        const s = t - cast, k = clamp01(s / delay), pulling = s >= 0 && s < delay, b = t - boom;
        // The spiral turning inward, tighter and faster.
        this.floor.visible = s >= 0 && b < 0.3; this.floor.position.set(P.x, 0.05, P.z);
        if (this.floor.visible) { this.floor.scale.setScalar(3.6 * (1.05 - 0.12 * k)); this.floor.rotation.y += dt * (0.6 + 2.4 * k); this.floor.material.uniforms.uA.value = 0.4 * Math.min(1, s / 0.15) * (b > 0 ? Math.max(0, 1 - b / 0.3) : 1); }
        // The tide's wall: rises at the rim and closes in; on the collapse it flies out and dies.
        this.wall.visible = s >= 0 && b < 0.4; this.wall.position.set(P.x, 0, P.z);
        if (this.wall.visible) {
          if (b < 0) K.setRing(this.wall, 3.5 - 0.9 * easeOut(k), (0.45 + 0.55 * k) * Math.min(1, s / 0.15), 0.4, 0.12);
          else K.setRing(this.wall, 2.6 + 2.6 * easeOut3(b / 0.35), Math.max(0, 1 - b / 0.4), 0.45 + b, 0.2);
        }
        // The column of light rising at the eye, collapsing into the floor.
        this.col.visible = s >= 0 && b < 0.25; this.col.position.set(P.x, 0, P.z);
        if (this.col.visible) { const u = this.col.material.uniforms; if (b < 0) { this.col.scale.set(1 - 0.3 * k, 0.15 + 0.85 * easeOut(k), 1 - 0.3 * k); u.uA.value = 0.15 + 0.35 * k; } else { this.col.scale.set(0.7 + b * 4, Math.max(0.01, 1 - b / 0.25), 0.7 + b * 4); u.uA.value = 0.6 * (1 - b / 0.25); } }
        if (pulling) {
          K.glow(P.x, 1.5, P.z, 5 + 12 * k);
          if (dt > 0) for (let i = 0; i < 3; i++) { const a = rand(0, TAU), r = 3.5 * rand(0.6, 1.0); K.P.emit(P.x + Math.cos(a) * r, rand(0.15, 1.0), P.z + Math.sin(a) * r, { spd: 3 + 4 * k, dx: -Math.sin(a) - Math.cos(a) * 0.7, dz: Math.cos(a) - Math.sin(a) * 0.7, cone: 0.08, vy: 0.4, col: i ? SILVER : K.WHITE, col2: K.P0, life: 0.45, size: 0.16 }); }
          // Drag 4.5 m/s to the point.
          for (const f of [K.foe.position, this.foe2.position]) { const dv = V(P.x - f.x, 0, P.z - f.z), L = dv.length(); if (L > 0.9) f.addScaledVector(dv.normalize(), Math.min(L - 0.9, 4.5 * dt)); }
        }
        if (ev(boom)) {
          K.flash(P.x, 2, P.z, 70, 0.45); K.flare(P.x, 1.2, P.z, 3.6, 0.22, GLOW.main); K.flare(P.x, 1.0, P.z, 1.6, 0.2);
          K.wave(P.x, P.z, 0.6, 4.6, 0.4, 0.4, 0.6, { pal: GLOW }); K.wave(P.x, P.z, 1.2, 6.0, 0.6, 0.3, 0.35);
          K.P.emit(P.x, 0.8, P.z, { n: 60, spd: 6, up: 1.4, vy: 5, grav: 12, drag: 0.6, col: K.WHITE, col2: K.P0, life: 1.0, size: 0.26, jit: 0.6 });
          K.P.emit(P.x, 0.4, P.z, { n: 40, spd: 10, up: 0.2, col: SILVER, col2: K.P1, life: 0.45, size: 0.22, drag: 2.5, jit: 1.0 });
          for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + rand(-0.2, 0.2); K.smoke(P.x + Math.cos(a) * 1.8, 0.4, P.z + Math.sin(a) * 1.8, V(Math.cos(a) * 4, rand(0.4, 1.0), Math.sin(a) * 4), rand(0.6, 0.9), 0.8, 1.8, 0.4, "#d9d0ff"); }
          K.push(P, 4, 0.25); K.hop(0.3);
          this.v2 = this.foe2.position.clone().sub(P).setY(0).normalize().multiplyScalar(4 / 0.25); this.v2t = 0;
        }
        if (this.v2 && this.v2t < 0.25) { this.v2t += dt; this.foe2.position.addScaledVector(this.v2, dt); }
      },
    },
  },
});
})();
