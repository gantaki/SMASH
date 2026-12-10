// Chanchu's kit in the spit's language (gulp.js, take A «Слюна» in «Кобальт» + «Желе», the owner's calls of 10
// December 2026): everything he does is his spit, a translucent cobalt jelly lit as a body, with small bubbles caught in
// it. Built from what gulp.js hands over in K.gulpLib; the switches under the stage still change every glob here too.
//
// What is new here: a shell of jelly closed round a body (a shield he gives: Hitchhiker, Spit Out on an ally, Big
// Gulp's allies; the Tadpole's ride; the `bubble` it closes on an enemy), quivering, dented where a hit lands, melting
// down at its end or bursting; a sheet of jelly spreading on the floor (Belly Flop's landing, Big Gulp's lick and its
// release); the Bog's pool, mud under his jelly. One take per button, played as it is used.
(() => {
const LIB = K.gulpLib;
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const { engine, gooTake, quads, strip, setStrip, bodyUniforms, GOO_U, PAL, SQUAT, SHOT_Y, tail, fwdOf, QUAD_VERT, BLOB_FRAG, BODYU, SPECK, TNG } = LIB;
const { PALU, NOISE, END, LOCAL_VERT } = K.GLSL;
const UP = V(0, 1, 0);
// The Bog's mud (content: gulp.ts MUD #7c6a4a) under his jelly; the Tadpole's own dark blue (Units.ts draws it so).
const MUD = { base: "#7c6a4a", dark: "#3b2f1f" };
const TAD = { body: "#2c4396", shade: "#101a48", rim: "#070b24", spec: "#d4defc" };
// His numbers (packages/content/src/champions/gulp.ts, companions.ts `tadpole`).
const FLOP = { dur: 0.55, r: 2.4, kb: 3, kbDur: 0.2, hitch: 2, shield: 2, apex: 1.6 };
const SPITOUT = { cast: 0.5, ally: 5, allyDur: 0.4, shield: 2, tadSpd: 16 };
const BOG = { cast: 0.3, r: 3, delay: 0.5, dur: 3.5, slow: 0.3, tick: 0.5 };
const TADP = { spd: 12, ride: 4, bubble: 1.8 };
const GULP = { cast: 0.5, range: 4.5, half: (45 * Math.PI) / 180, hold: 2, swell: 1.4, tick: 0.5, kb: 5, kbDur: 0.3, allyFlight: 0.4, shield: 2 };
const CAM = { pos: [6.4, 4.8, 6.4], look: [-0.4, 0.5, 0.5] };
const later = (e, d, fn) => e.later(d, fn);

// ---------- a shell of jelly round a body ----------
// Quivering by noise (uQ), dented where a hit lands (uDent, uDentK); translucent in its middle, its rim in his cobalt,
// a wet highlight and the specks of the style. It shares GOO_U: the switches change it with the spit.
const SHELL_VERT = `${PALU} uniform float uTime,uQ,uDentK,uSeed; uniform vec3 uDent; varying vec3 vN; varying vec3 vV; varying vec3 vO; ${NOISE}
void main(){ vec3 n=normalize(normal); float q=(noise(n*2.2+vec3(uSeed,uTime*1.6,uSeed))-0.5)*uQ;
  float dent=exp(-pow(acos(clamp(dot(n,normalize(uDent)),-1.0,1.0))/0.6,2.0))*uDentK;
  vec3 p=position*(1.0+q-dent*0.3); vO=n;
  vN=normalize(normalMatrix*n); vec4 mv=modelViewMatrix*vec4(p,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const SHELL_FRAG = `${BODYU} uniform float uA,uSeed,uThick; varying vec3 vN; varying vec3 vV; varying vec3 vO; ${NOISE} ${SPECK}
void main(){ vec3 N=normalize(vN), Vv=normalize(vV); float f=1.0-abs(dot(N,Vv));
  vec3 c=mix(uBody,uShade,0.25+0.2*uThick); c=mix(c,uRim,pow(f,2.2)*0.8);
  vec3 Ld=normalize(vec3(-0.5,0.8,0.6)); float sp=pow(max(dot(reflect(-Ld,N),Vv),0.0),uGlossP)*uGlossK;
  vec2 sq=vec2(atan(vO.z,vO.x)*1.6,vO.y*2.4); c=mix(c,mix(uSpec,uRim,0.25),specks(sq,uSeed)*uSpeck*(1.0-f));
  c=mix(c,uSpec,clamp(sp,0.0,1.0)); c=mix(c,uSpec,pow(f,5.0)*0.3*uTrans);
  float a=(mix(0.9,mix(0.12+0.4*uThick,0.92,pow(f,1.5)),uTrans)+sp)*uA;
  gl_FragColor=vec4(c,clamp(a,0.0,1.0));
  ${END}`;
// ---------- a sheet of jelly on the floor ----------
// An annulus from uIn to uOut (of the unit disc), lobed at its edge, a crest at its front; uArc < 3 keeps a sector
// round local +z (a cone).
const SHEET_FRAG = `${BODYU} uniform float uIn,uOut,uArc,uA,uSeed; varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a=atan(p.x,p.y);
  float lob=(noise(vec3(a*2.5,uSeed,0.0))-0.5)*0.16+(noise(vec3(a*8.0,uSeed+3.0,0.0))-0.5)*0.07;
  float ro=uOut*(1.0+lob), ri=uIn*(1.0+lob*0.7);
  float band=smoothstep(ri-0.01,ri+0.05,r)*smoothstep(ro+0.005,ro-0.035,r);
  float arcM=uArc>3.0?1.0:smoothstep(uArc+0.04,uArc-0.1,abs(a));
  float t=clamp((r-ri)/max(ro-ri,0.01),0.0,1.0); float h=smoothstep(0.0,1.0,t);
  vec3 c=mix(uShade,uBody,0.35+0.65*h); c=mix(c,uRim,smoothstep(0.82,1.0,t)*0.7);
  float hl=exp(-pow((t-0.78)/0.07,2.0))*min(1.0,uGlossK); c=mix(c,uSpec,hl*0.75);
  float al=band*arcM*uA*mix(0.85,mix(0.3,0.9,h),uTrans); if(al<0.005) discard;
  gl_FragColor=vec4(c,clamp(al+hl*band*arcM*uA*0.25,0.0,1.0));
  ${END}`;
// ---------- the Bog: mud under his jelly ----------
// Spreading to uR, drying (uDry); the mud's own patches, a film of jelly turning slowly over it (cobalt where it
// ridges, a highlight on it), a thick rim of jelly round its edge.
const BOG_FRAG = `${BODYU} uniform float uR,uA,uSeed,uDry; uniform vec3 uMud,uMudD; varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float en=(fbm(vec3(p*2.0,uSeed))-0.5)*0.16;
  float R=uR*(1.0-0.2*uDry); float body=smoothstep(R,R-0.05,r+en); if(body<0.01) discard;
  float n=fbm(vec3(p*2.6,uSeed+1.0)); vec3 mud=mix(uMudD,uMud,smoothstep(0.25,0.75,n));
  float ang=uTime*0.06; vec2 q=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*p;
  float m=fbm(vec3(q*2.4,uSeed+uTime*0.08)); float film=smoothstep(0.5,0.62,m); float ridge=smoothstep(0.035,0.0,abs(m-0.56));
  float wet=1.0-uDry;
  vec3 c=mix(mud,uShade,film*0.45*wet); c=mix(c,uBody,ridge*0.5*wet); c=mix(c,uSpec,ridge*0.4*min(1.0,uGlossK)*wet);
  float rr=r+en; c=mix(c,uBody,smoothstep(0.07,0.0,abs(rr-R*0.92))*0.75*wet); c=mix(c,uSpec,smoothstep(0.025,0.0,abs(rr-R*0.895))*0.5*wet);
  c=mix(c,uRim,smoothstep(R*0.86,R,rr)*0.45);
  gl_FragColor=vec4(c,body*uA*0.94);
  ${END}`;

// The jelly parts added to an engine: shells, sheets, the pool, the Tadpole, the game's telegraphs (for context).
function jelly(e) {
  const sphere = new THREE.SphereGeometry(1, 40, 28); sphere.shared = true;
  e.shellMeshes = Array.from({ length: 5 }, () => {
    const m = K.timed(K.mat(SHELL_VERT, SHELL_FRAG, { ...GOO_U, uA: { value: 0 }, uQ: { value: 0.07 }, uDent: { value: V(0, 0, 1) }, uDentK: { value: 0 }, uThick: { value: 0 } }, { additive: false }));
    const mesh = new THREE.Mesh(sphere, m); mesh.renderOrder = 8; mesh.visible = false; return K.hold(mesh);
  });
  e.sheets = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(K.flatGeo(1), K.timed(K.mat(LOCAL_VERT, SHEET_FRAG, { ...GOO_U, uIn: { value: 0 }, uOut: { value: 0 }, uArc: { value: 9 }, uA: { value: 0 } }, { additive: false })));
    m.renderOrder = 2; m.visible = false; return K.hold(m);
  });
  e.bog = K.hold(K.floorMesh(BOG_FRAG, 1, { ...GOO_U, uR: { value: 0 }, uA: { value: 0 }, uDry: { value: 0 }, uMud: { value: new THREE.Color(MUD.base) }, uMudD: { value: new THREE.Color(MUD.dark) } }, { additive: false, order: 1 }));
  e.bog.visible = false;
  e.TADH = quads(QUAD_VERT, BLOB_FRAG, 8, { order: 6, extra: bodyUniforms(TAD) });
  e.tails = [strip(TAD, 0.09, { order: 6 }), strip(TAD, 0.09, { order: 6 })];
  // The game's own telegraphs (Fx.ts, team colour), under the effects: a circle, a cone.
  e.circleTel = K.hold(K.telegraph(0, 0, BOG.r)); e.circleTel.visible = false;
  const coneGeo = new THREE.RingGeometry(0.4, GULP.range, 48, 1, Math.PI / 2 - GULP.half, GULP.half * 2).rotateX(-Math.PI / 2);
  e.coneTel = K.hold(new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0x39d0ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })));
  e.coneTel.visible = false;
  const busy = new Set();
  const takeFrom = (list) => { const m = list.find((x) => !busy.has(x)); if (m) { busy.add(m); m.visible = true; } return m; };
  const give = (m) => { if (m) { busy.delete(m); m.visible = false; } };
  e.jreset = () => { for (const m of [...e.shellMeshes, ...e.sheets, e.bog, e.circleTel, e.coneTel, ...e.tails]) give(m); };

  // The size of a shell round a figure: the squat toad, or a standing champion.
  const fitOf = (fig) => (fig === K.hero ? { r: 0.85, h: 0.8, y: 0.66 } : { r: 0.62, h: 1.08, y: 1.0 });
  // A shell closed round `fig` for `life` s: it springs open, quivers, takes dents; at its end it melts down the body
  // (end "melt": onEnd fires as the last of it sinks in) or bursts into drops (end "burst").
  e.shell = (fig, life, { end = "melt", thick = 0, grow = 1, onEnd, delay = 0 } = {}) => {
    const h = { dent: () => {}, size: 1, alive: true };
    const mesh = takeFrom(e.shellMeshes); if (!mesh) return h;
    mesh.visible = false;
    const u = mesh.material.uniforms; u.uSeed.value = rand(0, 40); u.uThick.value = thick;
    const MELT = 0.35;
    h.dent = (dir, drain = 0.12, k = 1) => { const loc = dir.clone().negate().normalize(); u.uDent.value.copy(loc); u.uDentK.value = k; h.size = Math.max(0.6, h.size - drain); };
    e.live(life, (k, age, dt) => {
      mesh.visible = true;
      const f = fitOf(fig), sc = fig.scale.x / (fig === K.hero ? SQUAT[0] : 1);
      const open = 1 - Math.exp(-age * 9) * Math.cos(age * 17), left = life - age;
      const melt = end === "melt" ? clamp01(1 - left / MELT) : 0;
      u.uDentK.value = Math.max(0, u.uDentK.value - dt * 3.5);
      const s = open * h.size * grow * sc;
      mesh.position.set(fig.position.x, fig.position.y + f.y * sc * (1 - 0.55 * melt), fig.position.z);
      mesh.scale.set(f.r * s * (1 + 0.15 * melt), f.h * s * (1 - 0.7 * melt), f.r * s * (1 + 0.15 * melt));
      u.uA.value = Math.min(1, age * 10) * (1 - melt * melt);
      if (melt > 0 && Math.random() < 0.6) { const a = rand(0, TAU); e.fling(e.GOO, mesh.position.clone().add(V(Math.cos(a) * f.r * 0.8, 0, Math.sin(a) * f.r * 0.8)), V(0, -1, 0), rand(0.05, 0.08), { land: (at) => e.splat(at, 0.25, { life: 0.8 }) }); }
    }, delay, () => {
      give(mesh); h.alive = false;
      if (end === "burst") { const c = mesh.position.clone(), f = fitOf(fig);
        for (let i = 0; i < 12; i++) { const v = V(rand(-1, 1), rand(0, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(2, 3.8)); e.fling(e.GOO, c.clone().addScaledVector(v.clone().normalize(), f.r * 0.8), v, rand(0.06, 0.1), { land: (at) => e.splat(at, rand(0.25, 0.4)) }); }
        e.pop(c, 1.0, 0.14, { a: 0.4 }); }
      onEnd?.(mesh.position.clone());
    });
    return h;
  };
  // A sheet on the floor at p: ring (arc 9) or cone (arc, facing f); step(u, k) drives uIn/uOut/uA.
  e.sheet = (p, R, life, step, { arc = 9, face = 0 } = {}) => {
    const m = takeFrom(e.sheets); if (!m) return;
    const u = m.material.uniforms; u.uSeed.value = rand(0, 40); u.uArc.value = arc;
    m.position.set(p.x, 0.045, p.z); m.scale.setScalar(R); m.rotation.y = face;
    e.live(life, (k) => step(u, k), 0, () => give(m));
  };
  // A champion taken into his mouth: drawn to it, shrinking, in a glob of jelly; hidden at its end.
  e.swallowFig = (fig, dur, done) => {
    const p0 = fig.position.clone(), seed = rand(0, 9);
    e.live(dur, (k) => { const m = e.mouth(), q = easeOut(k); fig.position.copy(p0).lerp(m.clone().setY(0.5), q); const s = 1 - 0.9 * q;
      fig.scale.setScalar(s * (fig === K.hero ? 1 : 1)); e.GOO.bb(fig.position.clone().setY(fig.position.y + 0.9 * s), 1.5 * s + 0.25, 0.9, seed, 1); }, 0,
    () => { fig.visible = false; fig.scale.setScalar(1); e.ring(e.mouth(), 0.15, 0.55, 0.18, { w: 0.04, a: 0.4 }); done?.(); });
  };
  // A champion spat out: a glob in an arc from the mouth to `to` in `dur`; out of it the champion pops up, with a
  // shell if it lands guarded.
  e.spitFig = (fig, to, dur, { apex = 1.2, shield = 0, kb = null } = {}) => {
    const a = e.mouth(), seed = rand(0, 9), p = V();
    e.live(dur, (k, age, dt) => { p.copy(a).lerp(to.clone().setY(0.9), k); p.y += Math.sin(Math.PI * k) * apex;
      e.GOO.bb(p, 0.95, 1, seed, 1); if (Math.random() < 0.4) e.fling(e.GOO, p, V(rand(-0.5, 0.5), -1, rand(-0.5, 0.5)), 0.06, { land: (at) => e.splat(at, 0.24) }); }, 0, () => {
      fig.visible = true; fig.position.set(to.x, 0, to.z); fig.scale.setScalar(1);
      e.live(0.25, (k) => { const s = 1 - Math.exp(-k * 7) * Math.cos(k * 14) * 0.5; fig.scale.set(1 / Math.max(0.6, s), s, 1 / Math.max(0.6, s)); }, 0, () => fig.scale.setScalar(1));
      e.splat(to.clone().setY(0.03), 1.0, { life: 1.4 });
      for (let i = 0; i < 8; i++) { const v = V(rand(-1, 1), rand(0.5, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(2, 3.5)); e.fling(e.GOO, to.clone().setY(0.6), v, rand(0.06, 0.09), { land: (at) => e.splat(at, rand(0.24, 0.36)) }); }
      if (shield) e.shell(fig, shield);
      if (kb) { K.pushDir(kb, GULP.kb - 2, 0.15); K.hop(0.15); }
    });
  };
  // The Tadpole: a dark head and a lashing tail inside a ball of his jelly (`ball` 0 inside a shell: no ball).
  e.tadpole = (i, p, dir, ball = 0.6, t = K.time) => {
    const d = dir.clone().setY(0).normalize(); if (!isFinite(d.x)) d.set(0, 0, 1);
    e.TADH.bb(p, 0.2, 1, 1.5 + i, 0.2, 0.17);
    const tl = e.tails[i]; tl.visible = true;
    setStrip(tl, p.clone().addScaledVector(d, -0.34).addScaledVector(UP, 0.02), p.clone().addScaledVector(d, -0.04), { w: 0.1, taper: 0.85, wave: 0.07, ph: t * 22 + i });
    if (ball) e.GOO.bb(p, ball, 1, 4.4 + i, 0.6);
  };
  e.hideTails = () => { for (const tl of e.tails) tl.visible = false; };
  // A sector telegraph facing f, from his feet.
  e.cone = (on, f = 0) => { e.coneTel.visible = on; if (on) { e.coneTel.position.set(K.hero.position.x, 0.03, K.hero.position.z); e.coneTel.rotation.y = f + Math.PI; } };
  // Jelly flung off a point: n flecks, each a blot where it lands.
  e.flecks = (p, n, { spd = [2, 4], up = [0.3, 1.4], away = null, size = [0.06, 0.1], blot = [0.24, 0.4] } = {}) => {
    for (let i = 0; i < n; i++) { const v = V(rand(-1, 1), rand(...up), rand(-1, 1)).normalize().multiplyScalar(rand(...spd)); if (away) v.addScaledVector(away, rand(1, 3));
      e.fling(e.GOO, p, v, rand(...size), { land: (at) => e.splat(at, rand(...blot)) }); }
  };
  // A glob of his jelly stuck to a body for `life`, sliding down.
  e.stick = (fig, at, life, size = 0.45) => { const off = at.clone().sub(fig.position), seed = rand(0, 9);
    e.live(life, (k) => { const p = fig.position.clone().add(off); p.y -= 0.25 * easeOut(k); e.GOO.bb(p, size * (0.7 + 0.3 * easeOut(Math.min(1, k * 6))), tail(k, 0.55), seed, 1, size * 0.85); }); };
}

// A take played on a script: place() puts the figures, make(e) builds what it keeps, script(e, t, dt, ev) plays it.
const scene = (o) => (() => {
  let e;
  const self = {
    how: "code", cam: CAM, ...o,
    init() { o.place(); e = engine(gooTake); jelly(e); o.make?.(e); },
    restart() { e.reset(); e.jreset(); e.hideTails(); e.TADH.begin(); e.TADH.end(); o.place(); },
    frame(t, dt, ev) { e.hideTails(); e.TADH.begin(); e.during = () => o.script(e, t, dt, ev); e.step(t, dt); e.during = null; e.TADH.end(); },
  };
  return self;
})();
const squat = (s = 1) => K.hero.scale.set(SQUAT[0] * s, SQUAT[1] * s, SQUAT[2] * s);
const NOW_PLAIN = "Сейчас в игре: общие частицы и кольца без его языка.";

// ======================================================================================================
// Belly Flop and Hitchhiker (Space, Shift+Space)
// ======================================================================================================
// A leap of the toad from `from` to `to`: jelly off his feet as he pushes off, drops off his belly in the air, and the
// landing: a sheet of jelly splashed out over the whole radius, breaking into blots, enemies in it shoved away with
// a glob stuck on them. Riders (Hitchhiker) go in his mouth at take-off and come out beside him; all land in shells.
function flop(e, to, { ex = false, riders = [] } = {}) {
  const from = K.hero.position.clone(), dur = FLOP.dur, apex = FLOP.apex + (ex ? 0.2 : 0);
  K.face(K.hero, to);
  e.splat(from.clone().setY(0.03), 0.9, { life: 1.3 });
  e.flecks(from.clone().setY(0.3), 6, { away: from.clone().sub(to).setY(0).normalize().multiplyScalar(0.5), up: [0.6, 1.4] });
  for (const r of riders) e.swallowFig(r, 0.16);
  let drip = 0;
  e.live(dur, (k, age, dt) => {
    K.hero.position.copy(from).lerp(to, k); K.hero.position.y = 4 * apex * k * (1 - k);
    drip += dt; if (drip > 0.09) { drip = 0; e.fling(e.GOO, K.hero.position.clone().setY(K.hero.position.y + 0.25), V(rand(-0.4, 0.4), -1.5, rand(-0.4, 0.4)), rand(0.05, 0.08), { land: (at) => e.splat(at, 0.28) }); }
  }, 0, () => {
    K.hero.position.copy(to).setY(0);
    // The landing: a sheet of jelly out to the radius in 0.16 s, then thinning and breaking into blots.
    e.sheet(to, FLOP.r, 0.6, (u, k) => { const go = easeOut(Math.min(1, k / 0.27)); u.uOut.value = go; u.uIn.value = Math.max(0, (k - 0.2) / 0.8) ** 0.8 * 0.98; u.uA.value = tail(k, 0.45); });
    e.splat(to.clone().setY(0.03), 1.6, { life: 1.6 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + rand(-0.2, 0.2), r = rand(1.5, FLOP.r); e.splat(V(to.x + Math.cos(a) * r, 0.03, to.z + Math.sin(a) * r), rand(0.3, 0.5), { life: 1.4, delay: 0.12 }); }
    e.flecks(to.clone().setY(0.25), 14, { spd: [3, 5.5], up: [0.4, 1.2], size: [0.06, 0.11] });
    e.pop(to.clone().setY(0.4), 1.6, 0.15, { a: 0.35 });
    const f = K.foe.position;
    if (K.foe.visible && Math.hypot(f.x - to.x, f.z - to.z) <= FLOP.r + 0.5) { K.push(to, FLOP.kb, FLOP.kbDur); K.hop(0.15);
      e.stick(K.foe, V(f.x, 1.0, f.z).addScaledVector(V(to.x - f.x, 0, to.z - f.z).normalize(), 0.42), 0.6); }
    if (ex) {
      const side = V(-(to.z - from.z), 0, to.x - from.x).normalize();
      riders.forEach((r, i) => e.spitFig(r, to.clone().addScaledVector(side, 1.3 * (i % 2 ? -1 : 1)), 0.16, { apex: 0.5, shield: FLOP.shield }));
      e.shell(K.hero, FLOP.shield, { delay: 0.02 });
    }
  });
}

// ======================================================================================================
// The takes
// ======================================================================================================
const T = {};
T.flop = scene({
  name: "Belly Flop и Hitchhiker", short: "Belly Flop", slot: "Space", key: "Space Belly Flop + Shift+Space Hitchhiker (EX)", loop: 6.2,
  now: "Сейчас в игре: прыжок и приземление — общее кольцо и частицы в его цветах; щиты Hitchhiker — общий светящийся пузырь.",
  time: "Belly Flop: до 7 м за 0,55 с, в воздухе нематериален; приземление r 2,4 м: 10 урона, отбрасывание на 3 м. Hitchhiker: 8 м, союзники в 2 м едут во рту, все приземляются со щитом 20 на 2 с.",
  neu: "Отталкивается — под ногами клякса, брызги назад. В воздухе с брюха капает (кляксы на полу по пути). Приземление: из-под брюха по полу на весь радиус 2,4 м за 0,16 с разлетается лист желе с гребнем по краю, истончается и рвётся на кляксы; брызги во все стороны. Враг в радиусе отлетает на 3 м с прилипшим сгустком. Hitchhiker: союзник рядом уходит в рот сгустком желе, вылетает рядом с ним при приземлении — и он, и союзник в оболочке из желе (щит 20): она дрожит, пока держится, и в конце стекает вниз.",
  parts: "Лист на полу: диск-шейдер (кольцо с гребнем и лопастями, обычное смешивание, общие униформы слюны); оболочка: сфера-шейдер (прозрачная середина, кобальтовый край, блик, пузырьки, дрожь и вмятины в вершинном шейдере); капли и кляксы — инстансы из ядра.",
  cost: "Лёгкий: лист и оболочки — меши из пула (3 листа, 5 оболочек на всё поле), остальное инстансы.",
  summary: "Лист желе по полу на весь радиус приземления, рвётся на кляксы; EX: союзник во рту, оба в дрожащих оболочках-щитах",
  place() { squat(); K.hero.position.set(0, 0, 4); K.foe.position.set(0.7, 0, -1.4); K.face(K.foe, K.hero.position); K.face(K.hero, K.foe.position); K.ally.visible = false; },
  script(e, t, dt, ev) {
    if (ev(0.25)) flop(e, V(0.1, 0, -0.6));
    if (ev(2.3)) { K.ally.visible = true; K.ally.position.copy(K.hero.position).add(V(1.2, 0, 0.6)); K.face(K.ally, V(-3.4, 0, 1.6)); }
    if (ev(2.9)) flop(e, V(-3.4, 0, 1.6), { ex: true, riders: [K.ally] });
  },
});

T.save = scene({
  name: "Tongue по союзнику и Spit Out", short: "Spit Out", slot: "ПКМ → ЛКМ", key: "ПКМ Tongue по союзнику → ЛКМ Spit Out (рот полон)", loop: 5.4,
  now: "Сейчас в игре: язык — розовое ядро снаряда, проглатывание — горстка частиц; союзник выплюнут без эффекта, щит — общий светящийся пузырь.",
  time: "Tongue: замах 0,45 с, 36 м/с; союзник в 1,2 м от кончика проглочен и лечится на 15. Spit Out: замах 0,5 с (стоя), союзник приземляется в 5 м впереди за 0,4 с со щитом 15 на 2 с.",
  neu: "Спасти друга: союзника бьют, язык долетает до него, на нём клякса и вспышка лечения; язык несёт его в рот — он сжимается в сгустке желе. Рот полон (щёки — это модель). Spit Out: на губах набухает большой сгусток, союзник вылетает сгустком по дуге на 5 м вперёд, шлёпается (клякса, брызги), выпрыгивает — и стоит в оболочке из желе на время щита, она стекает в конце. Та же оболочка — у союзников после Big Gulp.",
  parts: "Язык — полоса «трубка» ядра; сгустки и кляксы — инстансы; оболочка — сфера-шейдер из пула.",
  cost: "Лёгкий.",
  summary: "Язык уносит союзника в рот сгустком желе; выплюнутый, он шлёпается в 5 м и стоит в дрожащей оболочке-щите",
  place() { squat(); K.hero.position.set(0, 0, 4); K.ally.visible = true; K.ally.position.set(-2.4, 0, -2.0); K.foe.position.set(-1.0, 0, -3.8); K.face(K.foe, K.ally.position); K.face(K.ally, K.hero.position); K.face(K.hero, K.ally.position); },
  make(e) { e.tg = null; },
  script(e, t, dt, ev) {
    const ally = K.ally;
    if (ev(0.1) || ev(0.5)) e.pop(V(ally.position.x, 1.2, ally.position.z).addScaledVector(K.dirTo(ally.position, K.foe.position), 0.35), 0.7, 0.14, { foe: true, a: 0.7 });
    if (ev(0.35)) { K.face(K.hero, ally.position); e.live(TNG.cast, (k, a, d) => gooTake.tongueCast(e, k, d), 0, () => { e.tg = { phase: "out", t: 0 }; }); }
    const g = e.tg;
    if (g) {
      g.t += dt; const m = e.mouth(), target = V(ally.position.x, 1.1, ally.position.z), dir = target.clone().sub(m).setY(0).normalize(), len = m.distanceTo(target) - 0.35;
      if (g.phase === "out") { const d = Math.min(len, g.t * TNG.spd); g.tip = m.clone().addScaledVector(dir, d); gooTake.tongueOut(e, g.tip, dir);
        if (d >= len) { g.phase = "carry"; g.t = 0; g.from = ally.position.clone(); e.healRing(ally); e.healMotes(ally, 12); e.stick(ally, g.tip.clone(), 0.3, 0.4); } }
      else if (g.phase === "carry") { const k = Math.min(1, g.t / 0.24), q = easeOut(k);
        ally.position.copy(g.from).lerp(m.clone().setY(0.3), q); ally.scale.setScalar(Math.max(0.05, 1 - 0.95 * q));
        g.tip = V(ally.position.x, 1.1 * (1 - q) + 1.1 * q, ally.position.z).lerp(m, q * 0.3);
        e.GOO.bb(g.tip, 0.4 + 0.8 * (1 - q), 1, 2.2, 1);
        if (k >= 1) { ally.visible = false; ally.scale.setScalar(1); e.tg = null; e.ring(m, 0.15, 0.55, 0.18, { w: 0.04, a: 0.4 }); } }
      if (e.tg) { setStrip(e.tongue, m, g.tip, { w: 0.2, taper: 0.4, wave: g.phase === "out" ? 0.04 : 0, ph: g.t * 30 }); e.TNG.bb(g.tip, 0.26, 1, 1.3, 0.25); }
    }
    const aim = V(4.1, 0, 1.6);
    if (ev(2.0)) { K.face(K.hero, aim); e.live(SPITOUT.cast, (k) => { e.GOO.bb(e.mouth().addScaledVector(e.fwd(), 0.15 * k), 0.15 + 0.6 * easeOut(k), Math.min(1, k * 5), 3.3, 1); }, 0, () => {
      e.spitFig(ally, K.hero.position.clone().addScaledVector(K.dirTo(K.hero.position, aim), SPITOUT.ally), SPITOUT.allyDur, { apex: 1.3, shield: SPITOUT.shield }); }); }
  },
});

T.bog = scene({
  name: "Bog", short: "Bog", slot: "E", key: "E · контроль", loop: 5.6,
  now: "Сейчас в игре: круг-телеграф команды, затем зона — плоский диск и частицы цвета грязи (MUD #7c6a4a).",
  time: "Замах 0,3 с, до 8 м, r 3 м, открывается через 0,5 с, держится 3,5 с; замедление 30% и ground (нельзя рывок, прыжок, блинк), накладываются каждые 0,5 с.",
  neu: "Он выплёвывает большой сгусток высокой дугой в точку; пока идут 0,5 с задержки (под ним круг-телеграф игры), сгусток шлёпается и расплывается — это и есть отсчёт. Болото: грязь под плёнкой его желе — плёнка медленно поворачивается, на гребнях кобальт и блик, по краю толстый ободок желе; из глубины поднимаются и лопаются пузыри. Враг в болоте увяз: на ногах колышется желе, за ногами тянутся нитки к полу и рвутся на каждом тике (раз в 0,5 с) — видно, что он прилип и не выпрыгнет. В конце болото подсыхает и уходит, остаются кляксы.",
  parts: "Болото: диск-шейдер (грязь, плёнка желе, ободок; обычное смешивание, общие униформы слюны); пузыри, сгусток, кляксы — инстансы; нитки у ног — полосы «трубка».",
  cost: "Лёгкий: один диск на болото, нитки из пула.",
  summary: "Сгусток дугой, расплывается за задержку; болото — грязь под кобальтовым желе, пузыри; враг увяз: желе на ногах, нитки к полу",
  place() { squat(); K.hero.position.set(0, 0, 4); K.foe.position.set(-3.6, 0, -2.6); K.face(K.foe, V(5, 0, -2.6)); K.face(K.hero, V(0.3, 0, -2.6)); K.ally.visible = false; },
  make(e) { e.bogOn = null; },
  script(e, t, dt, ev) {
    const C0 = V(0.3, 0, -2.6), inBog = e.bogOn && t >= e.bogOn.t0 && t < e.bogOn.t1 && Math.hypot(K.foe.position.x - C0.x, K.foe.position.z - C0.z) < BOG.r;
    // The enemy walks across; in the bog, 30% slower.
    K.foe.position.x += 1.5 * (inBog ? 1 - BOG.slow : 1) * dt; K.face(K.foe, V(9, 0, -2.6));
    if (ev(0.2)) { K.face(K.hero, C0); e.live(BOG.cast, (k) => e.GOO.bb(e.mouth().addScaledVector(e.fwd(), 0.1 * k), 0.12 + 0.4 * easeOut(k), Math.min(1, k * 5), 2.7, 1), 0, () => {
      const a = e.mouth(), p = V(), prev = a.clone(), seed = rand(0, 9);
      e.circleTel.visible = true; e.circleTel.position.set(C0.x, 0.035, C0.z);
      e.live(BOG.delay, (k) => e.circleTel.setFill(k), 0, () => { e.circleTel.visible = false; });
      // A high lob, then the glob spreads into the bog: the spread is the delay.
      e.live(0.28, (k) => { prev.copy(p); p.copy(a).lerp(C0.clone().setY(0.2), k); p.y += Math.sin(Math.PI * k) * 2.2; const v = p.clone().sub(prev); e.GOO.ax(p, v.lengthSq() > 1e-6 ? v : UP, 0.62, 0.48, 1, seed, 1);
        if (Math.random() < 0.4) e.fling(e.GOO, p, V(rand(-0.3, 0.3), -1, rand(-0.3, 0.3)), 0.06, { land: (at) => e.splat(at, 0.26) }); }, 0, () => {
        e.splat(C0.clone().setY(0.03), 1.4, { life: 0.4 }); e.flecks(C0.clone().setY(0.3), 10, { spd: [2, 4] });
        const u = e.bog.material.uniforms; e.bog.visible = true; e.bog.position.set(C0.x, 0.03, C0.z); e.bog.scale.setScalar(BOG.r); u.uSeed.value = rand(0, 40); u.uDry.value = 0;
        e.bogOn = { t0: t + 0.22, t1: t + 0.22 + BOG.dur };
        e.live(0.22 + BOG.dur + 0.5, (k, age) => { u.uR.value = easeOut(Math.min(1, age / 0.22)) * (1 - 0.04 * Math.sin(age * 2));
          const dry = clamp01((age - 0.22 - BOG.dur) / 0.5); u.uDry.value = dry; u.uA.value = 1 - dry * dry; }, 0, () => { e.bog.visible = false; });
      }); }); }
    // Life in the bog: bubbles rising and popping; an enemy stuck in it.
    if (e.bogOn && t >= e.bogOn.t0 && t < e.bogOn.t1) {
      if (Math.random() < dt * 5) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * (BOG.r - 0.5), at = V(C0.x + Math.cos(a) * r, 0.06, C0.z + Math.sin(a) * r), sz = rand(0.12, 0.26), seed = rand(0, 9);
        e.live(rand(0.35, 0.6), (k) => e.GOO.bb(at.clone().setY(0.04 + sz * 0.4 * k), sz * 2 * easeOut(k), 1, seed, 0.4, sz * 1.6 * easeOut(k)), 0, () => { e.ring(at.clone().setY(0.1), sz * 0.6, sz * 1.6, 0.14, { w: 0.02, a: 0.35 }); e.flecks(at, 2, { spd: [0.6, 1.2], up: [1, 2], size: [0.03, 0.05], blot: [0.1, 0.16] }); }); }
      if (inBog) {
        const f = K.foe.position;
        for (let i = 0; i < 2; i++) e.GOO.bb(V(f.x + (i ? 0.16 : -0.16), 0.16, f.z + 0.05), 0.42, 1, 6 + i, 1, 0.3);
        // Strings from the feet back to the floor, snapping on each tick and caught again.
        const ph = ((t - e.bogOn.t0) % BOG.tick) / BOG.tick;
        if (!e.feet) e.feet = [e.takeStrand(), e.takeStrand()];
        e.feet.forEach((st, i) => { if (!st) return; const foot = V(f.x + (i ? 0.16 : -0.16), 0.12, f.z); const anchor = foot.clone().add(V(-0.25 - 0.9 * ph, -0.1, (i ? 0.1 : -0.1)));
          setStrip(st, foot, anchor, { w: 0.05, sag: 0.04, neck: ph > 0.8 ? (ph - 0.8) / 0.2 : 0, alpha: 1 }); });
      } else if (e.feet) { e.feet.forEach((st) => e.giveStrand(st)); e.feet = null; }
    }
  },
});

// The Tadpole beside him (where the companion follows: behind, to one side).
const tadHome = () => K.hero.position.clone().addScaledVector(fwdOf(K.hero.rotation.y + (140 * Math.PI) / 180), 1.4).setY(1.3 + 0.08 * Math.sin(K.time * 3));
T.tadRide = scene({
  name: "Tadpole: едет на союзнике", short: "Tadpole", slot: "R", key: "R · компаньон: Головастик", loop: 5.8,
  now: "Сейчас в игре: модель головастика в пузыре слюны (Units.ts); пузырь вокруг носителя — его же простой пузырь; удар по пузырю и конец езды — общие частицы.",
  time: "Летит к своему чемпиону, ближайшему к курсору, 12 м/с (до 10 м), едет 4 с; 40 здоровья пузыря принимают весь урон носителя; езда до конца — половина оставшегося лечит носителя (до 20).",
  neu: "Головастик — тёмно-синий, с хвостом, внутри шарика его желе. Команда: шарик летит к союзнику, роняя капли, и на нём раскрывается в оболочку вокруг тела — головастик плавает внутри по кругу. Каждый удар по носителю принимает оболочка: вмятина там, куда пришлось, брызги наружу, оболочка становится меньше (здоровье пузыря). Езда до конца: оболочка стекает по телу и впитывается — кольцо лечения и искорки; головастик возвращается к нему. Лопнувшая оболочка (если её сбили) разлетается кляксами — это в Spit Out на враге.",
  parts: "Оболочка — сфера-шейдер с вмятиной в вершинном шейдере; головастик — освещённая капля в его тёмно-синем + хвост-полоса с волной; шарик и капли — инстансы.",
  cost: "Лёгкий.",
  summary: "Головастик в шарике желе; на союзнике — оболочка, удары оставляют вмятины и брызги, в конце стекает и лечит",
  place() { squat(); K.hero.position.set(0, 0, 4); K.ally.visible = true; K.ally.position.set(-2.4, 0, 0.4); K.foe.position.set(1.8, 0, -4.2); K.face(K.foe, K.ally.position); K.face(K.ally, K.foe.position); K.face(K.hero, K.ally.position); },
  make(e) { e.tad = null; },
  script(e, t, dt, ev) {
    const ally = K.ally, ride0 = 0.3 + 4 / TADP.spd + 0.02;
    if (t < 0.3 || !e.tad) { if (t < 0.3) e.tadpole(0, tadHome(), K.dirTo(K.hero.position, ally.position)); }
    if (ev(0.3)) { const a = tadHome(), prev = a.clone(), p = V(); e.tad = { phase: "fly" };
      const to = () => V(ally.position.x, 1.1, ally.position.z), dur = a.distanceTo(to()) / TADP.spd;
      e.live(dur, (k) => { prev.copy(p); p.copy(a).lerp(to(), k); p.y += Math.sin(Math.PI * k) * 0.4; e.tadpole(0, p, p.clone().sub(prev).lengthSq() > 1e-6 ? p.clone().sub(prev) : V(-1, 0, 0));
        if (Math.random() < 0.3) e.fling(e.GOO, p, V(0, -1, 0), 0.05, { land: (at) => e.splat(at, 0.2) }); }, 0, () => {
        e.tad.phase = "ride"; e.tad.t0 = t; e.flecks(to(), 5, { spd: [1, 2] });
        e.tad.shell = e.shell(ally, TADP.ride, { onEnd: () => { e.healRing(ally); e.healMotes(ally, 16); e.tad.phase = "home"; e.tad.th = 0; e.tad.from = V(ally.position.x, 1.1, ally.position.z); } });
      }); }
    const g = e.tad;
    if (g?.phase === "ride") { const a = (t - ride0) * 2.4, p = V(ally.position.x + Math.cos(a) * 0.38, 1.0 + 0.2 * Math.sin(a * 1.7), ally.position.z + Math.sin(a) * 0.38);
      e.tadpole(0, p, V(-Math.sin(a), 0, Math.cos(a)), 0); }
    if (g?.phase === "home") { g.th += dt; const k = Math.min(1, g.th / 0.45), p = g.from.clone().lerp(tadHome(), easeOut(k)); e.tadpole(0, p, tadHome().sub(g.from)); if (k >= 1) g.phase = "idle"; }
    if (g?.phase === "idle") e.tadpole(0, tadHome(), K.dirTo(K.hero.position, ally.position));
    // The enemy shoots the host: the shell takes it.
    if (ev(1.4) || ev(2.3) || ev(3.1)) { K.face(K.foe, ally.position); const from = K.hand(K.foe, SHOT_Y + 0.05), to = V(ally.position.x, SHOT_Y + 0.05, ally.position.z), dir = to.clone().sub(from).setY(0).normalize();
      e.pop(from, 0.6, 0.12, { foe: true, a: 0.8 });
      e.shoot({ from, dir, len: Math.hypot(to.x - from.x, to.z - from.z) - 0.65, spd: 22,
        fly: (s, h) => { e.EST.ax(h.clone().addScaledVector(s.dir, -0.25), s.dir, 0.7, 0.22, 1, 0.6); e.EG.bb(h, 0.55, 0.9, 0.7); },
        end: (s) => { g?.shell?.dent(s.dir); e.pop(s.hit, 0.6, 0.12, { foe: true, a: 0.6 }); e.flecks(s.hit, 6, { away: s.dir.clone().multiplyScalar(-0.6), spd: [1.5, 3] }); } }); }
  },
});

T.tadSpit = scene({
  name: "Tadpole: выплюнут во врага", short: "Tadpole → враг", slot: "R → ЛКМ", key: "Головастик во рту → ЛКМ Spit Out во врага", loop: 3.9,
  now: "Сейчас в игре: выплюнутый головастик — ядро снаряда; bubble на враге — общая светящаяся оболочка статуса.",
  time: "Spit Out: замах 0,5 с; головастик летит 16 м/с до 9 м; на враге bubble 1,8 с (окаменение: ни шагу, ни умения) и щит из его оставшегося здоровья, до 20.",
  neu: "Головастик во рту — из губ торчит и бьётся хвостик. Spit Out: на губах набухает сгусток с ним внутри, летит шариком желе, роняя капли. На враге желе захлопывается — оболочка гуще, чем щит союзнику (меньше видно насквозь), головастик плавает внутри вокруг пленника 1,8 с. В конце оболочка лопается кляксами во все стороны, головастик растворяется в каплях — он потрачен.",
  parts: "Оболочка — та же сфера-шейдер, плотнее (uThick); головастик и шарик — инстансы и хвост-полоса.",
  cost: "Лёгкий.",
  summary: "Головастик шариком желе; на враге желе захлопывается плотной оболочкой на 1,8 с и лопается кляксами",
  place() { squat(); K.hero.position.set(0, 0, 4); K.foe.position.set(0.5, 0, -3.2); K.face(K.foe, K.hero.position); K.face(K.hero, K.foe.position); K.ally.visible = false; },
  make(e) { e.tad = null; },
  script(e, t, dt, ev) {
    const m = e.mouth();
    // Its tail sticking out of his lips, lashing.
    if (t < 0.2) { const tl = e.tails[0]; tl.visible = true; setStrip(tl, m.clone().addScaledVector(e.fwd(), 0.22).addScaledVector(UP, -0.02), m.clone().addScaledVector(e.fwd(), -0.02), { w: 0.09, taper: 0.85, wave: 0.08, ph: K.time * 24 }); }
    if (ev(0.2)) { K.face(K.hero, K.foe.position); e.tad = { phase: "cast" };
      e.live(SPITOUT.cast, (k) => { const p = e.mouth().addScaledVector(e.fwd(), 0.12 * k); e.tadpole(0, p, e.fwd(), 0); e.GOO.bb(p, 0.2 + 0.4 * easeOut(k), Math.min(1, k * 5), 4.4, 0.6); }, 0, () => {
        const a = e.mouth(), to = V(K.foe.position.x, SHOT_Y, K.foe.position.z), dir = to.clone().sub(a).setY(0).normalize(), len = Math.hypot(to.x - a.x, to.z - a.z) - 0.6;
        e.shoot({ from: a.setY(SHOT_Y), dir, len, spd: SPITOUT.tadSpd, fly: (s, h) => { e.tadpole(0, h, s.dir); if (Math.random() < 0.3) e.fling(e.GOO, h, V(0, -1, 0), 0.05, { land: (at) => e.splat(at, 0.2) }); },
          end: (s) => { K.hop(0.08); e.flecks(s.hit, 6, { away: s.dir.clone().multiplyScalar(-0.4), spd: [1.5, 3] }); e.tad = { phase: "bubble", t0: t };
            e.tad.shell = e.shell(K.foe, TADP.bubble, { end: "burst", thick: 1, grow: 1.08, onEnd: (c) => { e.tad.phase = "gone"; for (let i = 0; i < 4; i++) e.fling(e.GOO, c, V(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)).multiplyScalar(2), 0.07, { land: (at) => e.splat(at, 0.3) }); } }); } }); }); }
    const g = e.tad;
    if (g?.phase === "bubble") { const a = (t - g.t0) * 2.6, f = K.foe.position; e.tadpole(0, V(f.x + Math.cos(a) * 0.42, 1.1 + 0.25 * Math.sin(a * 1.5), f.z + Math.sin(a) * 0.42), V(-Math.sin(a), 0, Math.cos(a)), 0); }
  },
});

T.gulp = scene({
  name: "Big Gulp", short: "Big Gulp", slot: "X", key: "X · ультимейт", loop: 6.0,
  now: "Сейчас в игре: конус-телеграф, горсть частиц при проглатывании и при выплёвывании, общий пузырь щита у союзников.",
  time: "Замах 0,5 с (стоя), конус 4,5 м ±45°; держит до 2 с, раздут ×1,4, идёт медленнее; врагам 7 урона каждые 0,5 с, союзникам regen 10/с. Выплёвывает всё вперёд наугад в конусе: враги отброшены на 5 м (удар об стену — оглушение), союзники приземляются в 2,25–4,5 м за 0,4 с со щитом 20 на 2 с.",
  neu: "Замах: на губах растёт огромный сгусток, между губами нитки (под ним конус-телеграф игры). Глоток: по полу на весь конус выстреливает язык-лист желе и за мгновение втягивается обратно, унося всех, кто в нём, — каждый сжимается в сгустке и исчезает во рту. Пока держит: он раздут, вокруг него дрожит толстая оболочка желе; на каждом тике (0,5 с) она вздрагивает, у рта кольцо глотка, от него поднимаются искорки (союзнику внутри — лечение). Выплёвывает: конус брызг и лист желе снова по полу, враг вылетает сгустком и отлетает на 5 м, шлёпаясь с кляксой; союзник — сгустком по дуге, и стоит в оболочке-щите.",
  parts: "Лист-конус: тот же диск-шейдер листа с сектором; оболочки — сфера-шейдер; сгустки, нитки, кляксы — инстансы и полосы.",
  cost: "Лёгкий: всё из пулов; на ультимейт одновременно до трёх оболочек.",
  summary: "Лист желе по конусу втягивает всех в рот; раздутый в дрожащей оболочке; выплёвывает конусом брызг: враги летят, союзники в оболочках",
  place() { squat(); K.hero.position.set(0, 0, 3.4); K.hero.rotation.y = Math.PI; K.foe.position.set(0.9, 0, 0.6); K.ally.visible = true; K.ally.position.set(-1.1, 0, 1.0); K.face(K.foe, K.hero.position); K.face(K.ally, K.hero.position); },
  make(e) { e.gl = null; },
  script(e, t, dt, ev) {
    const f = Math.PI, fwd = fwdOf(f);
    if (ev(0.2)) { K.hero.rotation.y = f;
      e.live(GULP.cast, (k) => { e.cone(true, f); const m = e.mouth(); e.GOO.bb(m.clone().addScaledVector(fwd, 0.15 * k), 0.2 + 0.7 * easeOut(k), Math.min(1, k * 5), 3.9, 1);
        if (!e.lips) e.lips = [e.takeStrand(), e.takeStrand()];
        e.lips.forEach((st, i) => { if (!st) return; const side = V(Math.cos(f), 0, -Math.sin(f)).multiplyScalar(i ? 0.18 : -0.16); setStrip(st, m.clone().add(side).addScaledVector(UP, 0.16), m.clone().add(side).addScaledVector(UP, -0.16), { w: 0.035, wave: 0.02, ph: k * 9 + i }); }); }, 0, () => {
        e.cone(false); e.lips?.forEach((st) => e.giveStrand(st)); e.lips = null;
        // The lick: a sheet out over the cone and back in, carrying everyone in it.
        e.sheet(K.hero.position, GULP.range, 0.32, (u, k) => { u.uIn.value = 0.08; u.uOut.value = k < 0.4 ? easeOut(k / 0.4) : 1 - easeOut((k - 0.4) / 0.6); u.uA.value = 1; }, { arc: GULP.half, face: f });
        later(e, 0.14, () => { e.swallowFig(K.foe, 0.18); e.swallowFig(K.ally, 0.18); });
        later(e, 0.34, () => { e.gl = { t0: t + 0.34 };
          e.live(0.2, (k) => squat(1 + (GULP.swell - 1) * easeOut(k)));
          e.gl.shell = e.shell(K.hero, GULP.hold, { thick: 0.6, grow: 0.86, end: "burst" });
          for (let i = 1; i <= 4; i++) later(e, i * GULP.tick, () => { e.ring(e.mouth(), 0.2, 0.7, 0.2, { w: 0.05, a: 0.45 }); e.healMotes(K.hero, 6); e.gl.shell.dent(V(rand(-1, 1), -0.2, rand(-1, 1)), 0, 0.6); });
          later(e, GULP.hold, () => { e.live(0.2, (k) => squat(GULP.swell - (GULP.swell - 1) * easeOut(k)));
            const m = e.mouth();
            e.sheet(K.hero.position, GULP.range, 0.55, (u, k) => { u.uOut.value = easeOut(Math.min(1, k / 0.3)); u.uIn.value = Math.max(0.08, (k - 0.2) / 0.8 * 0.98); u.uA.value = tail(k, 0.5); }, { arc: GULP.half, face: f });
            for (let i = 0; i < 18; i++) { const a = f + rand(-GULP.half, GULP.half), v = V(Math.sin(a), 0, Math.cos(a)).multiplyScalar(rand(4, 8)); v.y = rand(1, 3); e.fling(e.GOO, m, v, rand(0.06, 0.11), { land: (at) => e.splat(at, rand(0.26, 0.42)) }); }
            // At random inside the cone, each in its own slice: the enemy thrown, the ally set down guarded.
            const af = f + 0.45, aa = f - 0.4, df = V(Math.sin(af), 0, Math.cos(af)), da = V(Math.sin(aa), 0, Math.cos(aa));
            e.spitFig(K.foe, K.hero.position.clone().addScaledVector(df, 3.2), 0.18, { apex: 0.4, kb: df });
            e.spitFig(K.ally, K.hero.position.clone().addScaledVector(da, 3.4), GULP.allyFlight, { apex: 1.4, shield: GULP.shield });
          });
        });
      }); }
  },
});

// Into his kit: his chosen take first, then a take per button, then the takes not chosen.
const kit = K.kits.gulp, old = kit.takes;
kit.takes = { goo: old.goo, ...T, bubbles: old.bubbles, pond: old.pond };
kit.note = "Язык Чанчу утверждён: вариант A «Слюна», оттенок «Кобальт», стиль «Желе» (10 декабря 2026) — полупрозрачное кобальтовое желе, освещённое как тело, с пузырьками внутри. Здесь в нём весь кит, по вкладке на кнопку: Belly Flop и Hitchhiker, Spit Out (союзник через Tongue), Bog, Tadpole (на союзнике и выплюнутый во врага), Big Gulp; первая вкладка — основной цикл (Spitball, Tongue, Open Wide). Новое: оболочка из желе вокруг тела — щит, который он даёт (Hitchhiker, Spit Out, союзники после Big Gulp), езда Головастика, bubble на враге; она дрожит, на ударе прогибается вмятиной и брызгает, в конце стекает вниз или лопается кляксами. Лист желе по полу — приземление Belly Flop, глоток и выплёвывание Big Gulp. Болото — грязь под плёнкой его желе. Переключатели оттенка и стиля под сценой всё ещё работают на всех вкладках — можно посмотреть кит в другой паре. Телеграфы игры (круг, конус, дуга) нарисованы для контекста, их рисует игра. B «Пузыри» и C «Пруд» оставлены для сравнения.";
})();
