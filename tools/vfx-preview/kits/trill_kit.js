// Trill's kit beyond the Note: Aria, Flutter and Sforzando, Allegro, Tacet, the Fork, Ritardando. Built in the language
// the owner approved from the Note's take A (docs/champions/trill.md, "Effects"): drawn notes in his chitin, the stave,
// rings of sound, small bursts of magic; his violet warm with rosin for the hot tones; what he does to a body's
// cooldowns in the status's own colour (lento on an enemy, tempo on a friend), in normal blend. Two takes a button (three
// for the ultimate), told apart mostly by the wind-up and the moment the ability goes off, as the owner asked.
// Every number is the ability's own (packages/content/src/champions/trill.ts, companions.ts tuningFork).
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01 } = K;
const L = K.trillLib;
const { quads, strip, engine, tail, chest, PAL, ROSIN, LENTO, TEMPO, RGB, BB_VERT, AX_VERT, FLAT_VERT, VARY, STREAK_FRAG, RING_FRAG, CHEV_FRAG, STREAK_STRIP, STAFF_FRAG, BAND_FRAG, HAND_Y } = L;
const { PALU, NOISE, END, LOCAL_VERT } = K.GLSL;
const UP = V(0, 1, 0);
// Haste (statuses.ts #c6f36b): what Flutter's landing and Allegro give the legs. Shield (#ffffff): ivory and lilac.
const HASTE = { hot: "#f6ffe0", yel: "#ddf79c", main: "#c6f36b", deep: "#6f9a2a", dark: "#1a2408" };
const SHIELD = { hot: "#ffffff", yel: "#fff6ea", main: "#e3d2ff", deep: "#9b5cff", dark: "#140a26" };
const C2 = { haste: K.rgb(HASTE.main), hasteHot: K.rgb(HASTE.hot), lilac: K.rgb(PAL.yel), violet: K.rgb(PAL.main), deep: K.rgb(PAL.deep), slate: K.rgb(LENTO.main), slateHot: K.rgb(LENTO.hot), rosin: K.rgb(ROSIN.main), gold: K.rgb(ROSIN.deep) };
const lerp = (a, b, k) => a + (b - a) * k;
const arc = (a, b, k, h) => a.clone().lerp(b, k).add(V(0, 4 * h * k * (1 - k), 0));

// ---------- glyphs: every drawn sign of his music in one atlas, painted as his chitin ----------
// 0 an eighth, 1 two beamed, 2 a quarter rest, 3 a fermata, 4 a chord, 5 a sixteenth, 6 a whole note's open head.
const G = { eighth: 0, pair: 1, rest: 2, fermata: 3, chord: 4, sixteenth: 5, head: 6 };
const NG = 7;
const GSHAPES = [
  L.SHAPES[0], L.SHAPES[1],
  (g) => { g.save(); g.strokeStyle = g.fillStyle; g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = 22;
    g.beginPath(); g.moveTo(104, 26); g.lineTo(150, 82); g.lineTo(112, 128); g.lineTo(156, 178); g.stroke();
    g.lineWidth = 17; g.beginPath(); g.moveTo(156, 178); g.bezierCurveTo(104, 156, 84, 204, 126, 236); g.stroke();
    g.beginPath(); g.moveTo(152, 76); g.lineTo(104, 126); g.lineTo(126, 146); g.lineTo(166, 96); g.closePath(); g.fill(); g.restore(); },
  (g) => { g.beginPath(); g.ellipse(128, 160, 104, 96, 0, Math.PI, 0); g.ellipse(128, 166, 86, 72, 0, 0, Math.PI, true); g.closePath(); g.fill();
    g.beginPath(); g.arc(128, 142, 22, 0, TAU); g.fill(); },
  (g) => { for (const y of [214, 168, 122]) { g.beginPath(); g.ellipse(108, y, 34, 24, -0.4, 0, TAU); g.fill(); } g.fillRect(132, 22, 14, 192); },
  (g) => { g.beginPath(); g.ellipse(100, 204, 40, 28, -0.45, 0, TAU); g.fill(); g.fillRect(128, 34, 14, 172);
    for (const dy of [0, 46]) { g.beginPath(); g.moveTo(128, 34 + dy); g.bezierCurveTo(146, 76 + dy, 212, 84 + dy, 194, 148 + dy); g.bezierCurveTo(190, 110 + dy, 162, 98 + dy, 142, 94 + dy); g.closePath(); g.fill(); } },
  (g) => { g.beginPath(); g.ellipse(128, 132, 84, 58, -0.35, 0, TAU); g.ellipse(128, 132, 40, 44, 0.55, 0, TAU); g.fill("evenodd"); },
];
const cellCanvas = (paint) => { const c = document.createElement("canvas"); c.width = 256 * NG; c.height = 256; const g = c.getContext("2d");
  GSHAPES.forEach((shape, i) => { g.save(); g.translate(i * 256, 0); paint(g, shape); g.restore(); });
  const T = new THREE.CanvasTexture(c); T.colorSpace = THREE.SRGBColorSpace; return T; };
const glyphAtlas = cellCanvas((g, shape) => {
  const c = document.createElement("canvas"); c.width = c.height = 256; const q = c.getContext("2d");
  const gr = q.createLinearGradient(0, 30, 0, 236); gr.addColorStop(0, "#7d52e6"); gr.addColorStop(0.55, "#4a2390"); gr.addColorStop(1, "#22103f");
  q.fillStyle = gr; shape(q); q.globalCompositeOperation = "source-atop"; q.globalAlpha = 0.9; q.drawImage(L.tinted(shape, "#ffd9a8", 5, 4), 0, 0);
  g.drawImage(c, 0, 0);
});
const glyphGlowAtlas = cellCanvas((g, shape) => { g.fillStyle = "#fff"; g.filter = "blur(14px)"; shape(g); g.filter = "blur(4px)"; shape(g); g.filter = "none"; });
const GLYPH_FRAG = `uniform sampler2D uMap; uniform float uRemap; ${PALU} ${VARY}
void main(){ vec4 tx=texture2D(uMap,vec2((vUv.x+floor(vE+0.5)-1.0)/${NG}.0,vUv.y)); float a=tx.a*vA; if(a<0.01) discard;
  float L=dot(tx.rgb,vec3(0.3,0.59,0.11));
  vec3 re=mix(uDark,uEdge,smoothstep(0.0,0.22,L)); re=mix(re,uMid,smoothstep(0.2,0.5,L)); re=mix(re,uCore,smoothstep(0.6,0.95,L));
  gl_FragColor=vec4(mix(mix(tx.rgb,re,uRemap),uCore,vT),a);
  ${END}`;
const GLYPH_GLOW_FRAG = `uniform sampler2D uMap; uniform float uGain,uSolid; ${PALU} ${VARY} ${NOISE}
void main(){ float a=texture2D(uMap,vec2((vUv.x+floor(vE+0.5)-1.0)/${NG}.0,vUv.y)).a*vA;
  if(uSolid>0.5) gl_FragColor=vec4(mix(uEdge,uMid,0.55+0.45*a),clamp(a*0.6*uGain,0.0,1.0));
  else gl_FragColor=vec4(palCol(a*1.1+vT*0.6)*a*uGain,1.0);
  ${END}`;

// ---------- floor: the stave bent into a ring ----------
// Up to five circles round uR (all in fractions of the disc), drawn round to uSweep from the angle uRot with a bright
// point at its tip; a soft fill inside (uFill). uSolid: a status's colour in normal blend.
const STAVE_FRAG = `uniform float uA,uR,uGap,uN,uW,uSweep,uRot,uFill,uSolid,uLead; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float a01=fract((atan(p.x,p.y)+uRot)/6.2831853);
  float rev=uSweep>=1.0?1.0:smoothstep(uSweep+0.004,uSweep-0.03,a01);
  float lines=0.0; for(int i=0;i<5;i++){ float fi=float(i); if(fi>=uN) break; float ri=uR+(fi-(uN-1.0)*0.5)*uGap; lines+=exp(-pow((r-ri)/uW,2.0)); }
  float lead=uSweep>=1.0?0.0:exp(-pow((a01-uSweep)*28.0,2.0))*uLead;
  float inner=uR-(uN-1.0)*0.5*uGap; float fill=smoothstep(inner+0.02,inner-0.35,r)*smoothstep(0.0,inner,r+0.15)*uFill;
  float v=(lines*(rev+lead*1.5)+fill*rev)*uA;
  if(uSolid>0.5){ gl_FragColor=vec4(mix(uMid,uYel,0.35+0.4*lead),clamp(v,0.0,1.0)); }
  else gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.2+lead*0.6)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
// A disc of S metres; set() takes metres.
function staveDisc(S, { pal = PAL, solid = false, under = 0.45, order = 2 } = {}) {
  const m = K.floorMesh(STAVE_FRAG, 1, { uA: { value: 0 }, uR: { value: 0.5 }, uGap: { value: 0.03 }, uN: { value: 5 }, uW: { value: 0.01 }, uSweep: { value: 1 }, uRot: { value: 0 }, uFill: { value: 0 }, uSolid: { value: solid ? 1 : 0 }, uLead: { value: 1 } }, { pal, additive: !solid, order });
  if (!solid && under) K.under(m, under);
  m.scale.setScalar(S); m.visible = false; K.hold(m);
  m.set = ({ x, z, r, gap = 0.09, n = 5, w = 0.022, sweep = 1, rot = 0, a = 1, fill = 0, lead = 1 }) => {
    const u = m.material.uniforms; if (x !== undefined) m.position.set(x, solid ? 0.045 : 0.05, z);
    u.uR.value = r / S; u.uGap.value = gap / S; u.uN.value = n; u.uW.value = w / S; u.uSweep.value = sweep; u.uRot.value = rot; u.uA.value = a; u.uFill.value = fill; u.uLead.value = lead; m.visible = a > 0.004; };
  return m;
}

// ---------- the ultimate: a wave of music ----------
// On the floor, under the wave: a crescent front, hot at its crest, light dying behind it, five stave lines streaming
// back from it (their sway pinned to the floor), and energy rushing up into the crest. Local +z is the way it goes.
const WASH_FRAG = `uniform float uA,uDist,uHalf,uTime,uSeed,uBody,uLines; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float x=p.x/uHalf; float front=0.9-0.55*x*x; float b=front-p.y;
  float edge=smoothstep(1.12,0.84,abs(x));
  float crest=exp(-pow(b/0.2,2.0))*1.6+exp(-pow(b/0.07,2.0))*1.2; float body=b>0.0?exp(-b/1.3):0.0; float ahead=b<0.0?exp(-pow(b/0.18,2.0)):0.0;
  float wz=uDist-b;
  // Ripples of sound behind the crest, parallel to it, pinned to the floor (they stay where the wave laid them).
  float rip=pow(0.5+0.5*cos(wz*10.5),10.0)*smoothstep(0.15,0.5,b);
  float lines=0.0; for(int i=0;i<5;i++){ float fi=float(i); float xi=(fi-2.0)*0.36+0.05*sin(wz*1.6+fi*1.3); lines+=exp(-pow((x-xi)/0.03,2.0)); }
  float n=fbm(vec3(x*2.2,(b+uTime*6.0)*0.8,uSeed)); float energy=smoothstep(0.3,0.8,n);
  float v=(crest+ahead*0.6+body*uBody*(0.3+0.9*energy)+rip*body*0.8+lines*body*uLines*1.1)*edge*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.15)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
// Standing on the crest: a curved sheet of sound, five waving lines of light, hot at its foot, energy flowing up and
// out from its middle (a bow wave), soft at its top and ends.
const SHEET_FRAG = `uniform float uA,uDist,uTime,uSeed; ${PALU} varying vec3 vL; varying vec2 vUv; ${NOISE}
void main(){ float x=(vUv.x-0.5)*2.0; float y=vUv.y;
  float edge=smoothstep(1.0,0.78,abs(x)); float top=smoothstep(1.0,0.3,y);
  float lines=0.0; for(int i=0;i<5;i++){ float fi=float(i); float yi=0.14+0.15*fi+0.06*sin(x*4.2+uDist*0.8+fi*1.7)*(0.4+0.6*fi/4.0); lines+=exp(-pow((y-yi)/0.03,2.0))*(1.0-fi*0.12); }
  float n=fbm(vec3(abs(x)*1.7-uTime*1.6,y*2.4-uTime*2.2,uSeed)); float energy=smoothstep(0.32,0.82,n);
  float foot=exp(-y*9.0)*1.1+exp(-y*3.0)*0.7;
  float v=(foot*0.8+lines*0.8+energy*0.5*top)*edge*top*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.1)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
// The stave written out ahead of him on the floor (take B's wind-up), lit where the wave plays it and gone behind it.
const SCORE_FRAG = `uniform float uL,uHalf,uK,uA,uFront; ${PALU} varying vec3 vL; ${NOISE}
void main(){ float x=vL.x/uHalf; float z=vL.z; float s=z/uL;
  float rev=smoothstep(uK+0.01,uK-0.025,s)*smoothstep(0.0,0.015,s);
  float lines=0.0; for(int i=0;i<5;i++){ float xi=(float(i)-2.0)*0.38; lines+=exp(-pow((x-xi)/0.024,2.0)); }
  float edge=smoothstep(1.05,0.92,abs(x));
  float played=uFront>-50.0?smoothstep(uFront-0.3,uFront+0.3,z):1.0; float hot=uFront>-50.0?exp(-pow((z-uFront)/0.7,2.0)):0.0;
  float lead=uK<1.0?exp(-pow((s-uK)*uL/0.45,2.0)):0.0;
  float v=lines*edge*rev*(0.55*played+hot*1.6+lead*1.4)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.2)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
const WAVE = { cast: 0.6, spd: 20, range: 13, half: 2.3 };
// A wave made once: the floor wash and one sheet per beat ([z back from the crest, alpha, height]).
function makeWave({ beats = [[0, 1, 1.5]], body = 1, lines = 0.9 }) {
  const g = new THREE.Group(); g.visible = false; K.hold(g); g.mats = [];
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 4.6, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.05, -1.3),
    K.timed(K.mat(LOCAL_VERT, WASH_FRAG, { uA: { value: 0 }, uDist: { value: 0 }, uHalf: { value: WAVE.half }, uBody: { value: body }, uLines: { value: lines } }, { pal: PAL })));
  wash.renderOrder = 2; K.under(wash, 0.62); g.add(wash); g.mats.push([wash.material, 1]);
  for (const [z0, a, h] of beats) {
    const geo = new THREE.PlaneGeometry(4.8, h, 40, 6).translate(0, h / 2, 0), P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i) / WAVE.half; P.setZ(i, 0.88 - 0.55 * x * x - z0); }
    const m = new THREE.Mesh(geo, K.timed(K.mat(LOCAL_VERT, SHEET_FRAG, { uA: { value: 0 }, uDist: { value: 0 } }, { pal: PAL, side: THREE.DoubleSide })));
    m.renderOrder = 6; K.under(m, 0.4); m.children[0].position.y = 0; g.add(m); g.mats.push([m.material, a]);
  }
  g.set = (pos, dir, dist, a) => { g.visible = a > 0.004; g.position.set(pos.x, 0, pos.z); g.rotation.y = Math.atan2(dir.x, dir.z);
    for (const [m, k] of g.mats) { m.uniforms.uA.value = a * k; m.uniforms.uDist.value = dist; } };
  return g;
}

// ---------- the Fork, a stand-in (the game has its model) ----------
function forkModel() {
  const g = new THREE.Group(), m = K.stdMat("#8f86b0", { metalness: 0.65, roughness: 0.32 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), m); ball.position.y = 0.14;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.8, 10), m); stem.position.y = 0.62;
  const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.042, 8, 18, Math.PI), m); yoke.rotation.z = Math.PI; yoke.position.y = 1.08;
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.62, 8), m); p1.position.set(-0.12, 1.39, 0); const p2 = p1.clone(); p2.position.x = 0.12;
  const prongs = new THREE.Group(); prongs.add(yoke, p1, p2);
  g.add(ball, stem, prongs); g.prongs = prongs; g.visible = false; K.hold(g); return g;
}
const PRONG_Y = 1.42;

// ---------- wings (Flutter): a cricket's forewing, drawn in light ----------
const wingTex = K.canvasTex(256, (g, s) => {
  g.save(); g.scale(s / 256, s / 256);
  const path = () => { g.beginPath(); g.moveTo(8, 128); g.bezierCurveTo(70, 52, 196, 46, 248, 112); g.bezierCurveTo(236, 170, 120, 196, 8, 128); g.closePath(); };
  const gr = g.createLinearGradient(8, 0, 248, 0); gr.addColorStop(0, "rgba(255,255,255,.55)"); gr.addColorStop(0.6, "rgba(255,255,255,.22)"); gr.addColorStop(1, "rgba(255,255,255,.4)");
  path(); g.fillStyle = gr; g.fill();
  g.save(); path(); g.clip(); g.strokeStyle = "rgba(255,255,255,.9)"; g.lineCap = "round";
  for (let i = 0; i < 7; i++) { g.lineWidth = i === 2 ? 4 : 2.2; g.beginPath(); g.moveTo(10, 128); g.bezierCurveTo(80, 120 - 28 + i * 9, 160, 70 + i * 16, 250, 60 + i * 20); g.stroke(); }
  for (let i = 0; i < 9; i++) { g.lineWidth = 1.4; g.beginPath(); g.moveTo(40 + i * 24, 70); g.lineTo(46 + i * 24, 186); g.stroke(); }
  g.restore();
  path(); g.lineWidth = 5; g.strokeStyle = "rgba(255,255,255,.95)"; g.filter = "blur(1.5px)"; g.stroke();
  g.restore();
});
function wings() {
  const g = new THREE.Group(); g.visible = false; K.hold(g);
  const geo = new THREE.PlaneGeometry(1.45, 0.78).rotateX(-Math.PI / 2).translate(0.7, 0, 0);
  const mat = new THREE.MeshBasicMaterial({ map: wingTex, color: "#c9a3ff", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0 });
  const sides = [1, -1].map((sg) => { const piv = new THREE.Group(), w = new THREE.Mesh(geo, mat); w.renderOrder = 7; piv.add(w); piv.position.set(0.12 * sg, 1.35, -0.28); piv.scale.x = sg; g.add(piv); return piv; });
  g.pose = (fig, open, flap, a) => { g.visible = a > 0.01; mat.opacity = a; g.position.copy(fig.position); g.rotation.y = fig.rotation.y;
    for (const piv of sides) { piv.rotation.set(0, 0.95 - 0.65 * open, 0.55 + 0.4 * flap, "YZX"); piv.children[0].scale.setScalar(0.35 + 0.65 * open); } };
  return g;
}

// ---------- the engine's parts, and his own beside them ----------
function mine(e) {
  const solid = { own: false, lento: true, tempo: true };
  e.GB = {}; e.GG = {};
  for (const [k, pal] of Object.entries(L.PALS)) {
    e.GB[k] = quads(BB_VERT, GLYPH_FRAG, 240, { additive: false, order: 9, map: glyphAtlas, pal, remap: k === "own" ? 0 : 1 });
    e.GG[k] = quads(BB_VERT, GLYPH_GLOW_FRAG, 240, { gain: k === "own" ? 1.25 : 1, order: 8, map: glyphGlowAtlas, pal, solid: solid[k] });
  }
  e.RGH = quads(BB_VERT, RING_FRAG, 32, { gain: 1, order: 5, pal: HASTE, solid: true });
  e.STL = quads(AX_VERT, STREAK_FRAG, 64, { gain: 1.1, order: 4, pal: LENTO });
  e.STH = quads(AX_VERT, STREAK_FRAG, 64, { gain: 0.9, order: 4, pal: HASTE });
  e.CHB = quads(FLAT_VERT, CHEV_FRAG, 48, { gain: 1.4, order: 8 });
  e.DOT = quads(BB_VERT, L.GLOW_FRAG, 400, { gain: 1.3, order: 6 });
  e.mine = [...Object.values(e.GB), ...Object.values(e.GG), e.RGH, e.STL, e.STH, e.CHB, e.DOT];
  e.glyph = (p, size, a = 1, flash = 0, rot = 0, cell = 0, pal = "own") => { e.GG[pal].bb(p, size * 1.9, a * 0.85, flash, rot, cell + 1); e.GB[pal].bb(p, size, a, flash, rot, cell + 1); };
  // A sign let go: drifting with v, slowed by drag, falling with g (negative: it rises), turning; `hold` keeps it still
  // first (time stopped) before it moves. It fades out softly over the last part of its life.
  const _at = V();
  e.fling = (p, v, size, life, { cell = Math.random() < 0.5 ? G.eighth : G.pair, pal = "own", g = -0.4, drag = 2.5, spin = rand(-2.5, 2.5), rot = rand(-0.4, 0.4), sway = 0, floor = false, delay = 0, alpha = 1, hold = 0, flash = 0.6, follow = null } = {}) => {
    p = p.clone(); const ph = rand(0, TAU);
    e.live(life, (k, age, dt) => {
      if (age > hold) { v.multiplyScalar(Math.exp(-drag * dt)); v.y -= g * dt; p.addScaledVector(v, dt);
        if (floor && p.y < size * 0.45) { p.y = size * 0.45; v.y = Math.abs(v.y) * 0.3; v.x *= 0.6; v.z *= 0.6; } }
      const pop = age < 0.08 ? 0.6 + 0.5 * easeOut(age / 0.08) : 1.1 - 0.1 * Math.min(1, (age - 0.08) / 0.1), out = tail(k, 0.4);
      const sw = sway ? Math.sin(age * 5 + ph) : 0;
      _at.copy(p).setX(p.x + sw * sway); if (follow) _at.add(follow);
      e.glyph(_at, size * pop * (0.8 + 0.2 * out), alpha * out, Math.max(0, flash - age * 6) * alpha, rot + (age > hold ? spin * (age - hold) : 0) + sw * 0.25, cell, pal);
    }, delay);
  };
  e.hring = (p, r0, r1, life, { w = 0.06, a = 0.9, delay = 0 } = {}) => { p = p.clone(); e.live(life, (k) => { const r = r0 + (r1 - r0) * easeOut(k); e.RGH.bb(p, r * 2 / 0.86, a * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), 0, 0, w / r); }, delay); };
  // Haste on a body: lime motes swirling up its legs, a few streaks blown back, a quick ring at its hips.
  e.haste = (fig, delay = 0) => {
    const P = fig.position;
    e.hring(V(P.x, 0.55, P.z), 0.25, 0.85, 0.3, { w: 0.05, a: 0.8, delay });
    e.stream(0.55, 70, () => { const a = rand(0, TAU), r = rand(0.35, 0.6);
      K.P.emit(P.x + Math.cos(a) * r, rand(0.08, 0.6), P.z + Math.sin(a) * r, { spd: 0.5, vy: rand(1.2, 2.2), col: C2.hasteHot, col2: C2.haste, size: 0.12, life: rand(0.5, 0.8), drag: 1, grav: -0.3 }); }, delay);
    for (let i = 0; i < 6; i++) { const a = rand(0, TAU), q = V(P.x + Math.cos(a) * 0.5, rand(0.15, 0.7), P.z + Math.sin(a) * 0.5), v = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(rand(2, 3.5));
      e.live(0.35, (k, age, dt) => { v.multiplyScalar(Math.exp(-5 * dt)); q.addScaledVector(v, dt); e.STH.ax(q, v, 0.4 * (1 - 0.5 * k), 0.09, tail(k, 0.2), 0.2); }, delay + rand(0, 0.08)); }
  };
  // Signs that hang in the air round a body, still (time stopped on its buttons), then drop.
  e.freeze = (fig, n, { hold = 0.55, pal = "lento", life = 1.25 } = {}) => {
    const c = fig.position;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rand(-0.25, 0.25), r = rand(0.65, 0.9);
      e.fling(V(c.x + Math.cos(a) * r, rand(0.7, 1.9), c.z + Math.sin(a) * r), V(rand(-0.3, 0.3), 0, rand(-0.3, 0.3)), rand(0.24, 0.32), life,
        { pal, hold, g: 9, drag: 0.6, spin: rand(-3, 3), floor: true, flash: 0.9, cell: [G.eighth, G.pair, G.sixteenth][i % 3] }); }
  };
  // A bump for a figure the core does not hop (the second enemy).
  e.bump = (fig, h = 0.14) => e.live(0.3, (k) => { fig.position.y = h * Math.sin(Math.PI * k); }, 0, () => { fig.position.y = 0; });
  // A press that gathers in the hand: motes drawn in, `rate` a second.
  e.gather = (s, h, dt, rate = 36, r = [0.6, 0.95], pal = "rosin") => {
    s.acc = (s.acc ?? 0) + rate * dt;
    while (s.acc >= 1) { s.acc -= 1; const o = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(...r)), at = h.clone().add(o), v = o.multiplyScalar(-1 / 0.2), Ln = v.length();
      const col = pal === "lento" ? { col: C2.slateHot, col2: C2.slate } : {};
      e.motes(at, { spd: Ln, dx: v.x / Ln, dz: v.z / Ln, cone: 0, vy: v.y, life: 0.2, drag: 0, ...col }); }
  };
}

// A take: o.setup(e), o.place(e) every loop, o.play(e, t, dt, ev) every frame.
const take = (o) => (() => {
  let e;
  return {
    how: "code", cam: { pos: [0.3, 7.4, 8.9], look: [0.1, 0.7, -0.2] }, ...o,
    init() { e = engine(o.style ?? {}); mine(e); o.setup?.(e); o.place(e); },
    restart() { e.reset(); o.place(e); },
    frame(t, dt, ev) { e.beginAll(); for (const q of e.mine) q.begin(); o.play(e, t, dt, ev); e.step(t, dt, true); for (const q of e.mine) q.end(); },
  };
})();
const figReach = (fig, r = 0.65) => (p, dir) => { const x = fig.position.x - p.x, z = fig.position.z - p.z; return x * dir.x + z * dir.z - r; };
const hand = (fig = K.hero, y = HAND_Y) => K.hand(fig, y);

// ======================================================================================================
// Aria (RMB): a chord at a point, up to 9 m; 0.3 s wind-up, it bursts 0.35 s later within 2 m. Allies (him too) heal
// 12 and get tempo; enemies take 8 and get lento. The loop puts it on a fight in one spot: an enemy and a friend in it.
// ======================================================================================================
const ARIA = { cast: 0.3, delay: 0.35, r: 2 };
const ARIA_C = V(0.2, 0, -3.1), ARIA_FOE = V(-0.75, 0, -3.6), ARIA_ALLY = V(1.15, 0, -2.6);
const ARIA_T0 = 0.15, ARIA_TR = ARIA_T0 + ARIA.cast, ARIA_TB = ARIA_TR + ARIA.delay;
const ariaPlace = (x) => () => { K.foe.position.copy(ARIA_FOE); K.ally.visible = true; K.ally.position.copy(ARIA_ALLY); K.ally.bodyMat.color.set("#8a9a9a");
  K.face(K.hero, ARIA_C); K.face(K.foe, K.HOME); K.face(K.ally, K.HOME); x.ring && (x.ring.visible = false); x.inner && (x.inner.visible = false); };
// What each body in the circle gets: the status's band and colour, the heal rising off a friend.
function ariaBodies(e) {
  e.tempo(K.ally, true); const ca = chest(K.ally);
  e.ring(ca, 1.0, 0.2, 0.24, { w: 0.05, a: 0.85, pal: "tempo" });
  e.stream(0.6, 55, () => K.P.emit(K.ally.position.x + rand(-0.4, 0.4), rand(0.3, 1.2), K.ally.position.z + rand(-0.4, 0.4), { spd: 0.2, vy: rand(1.4, 2.4), col: C2.rosin, col2: C2.gold, size: 0.15, life: 0.8, drag: 0.8, grav: -0.4 }));
  for (let i = 0; i < 3; i++) e.fling(ca.clone().add(V((i - 1) * 0.35, 0.3 + i * 0.12, 0)), V((i - 1) * 0.25, 1.5, 0), 0.3, 1.2, { g: 0, drag: 1.2, spin: 0, rot: -0.15, sway: 0.12, delay: 0.05 + i * 0.07, pal: "tempo" });
  e.tempo(K.foe, false); const cf = chest(K.foe);
  e.ring(cf, 0.2, 1.1, 0.22, { w: 0.06, a: 0.95, pal: "lento" });
  for (let i = 0; i < 4; i++) e.fling(cf, V(rand(-1, 1), rand(0.6, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(2.4, 3.6)), rand(0.28, 0.36), rand(0.9, 1.1), { g: 3, pal: "lento" });
  K.hop(0.1);
}
const aria = {
  chord: take({
    name: "Aria · A «Аккорд»", short: "Aria A", slot: "ПКМ", key: "ПКМ · Aria · вариант A", loop: 2.5,
    setup(e) { this.ring = staveDisc(2.4); this.h0 = V(); },
    place(e) { ariaPlace(this)(); },
    play(e, t, dt, ev) {
      const h = hand(), C = ARIA_C;
      if (t >= ARIA_T0 && t < ARIA_TR) {
        const k = (t - ARIA_T0) / ARIA.cast, ee = easeOut(k);
        e.glyph(h.clone().add(V(0, 0.2 * (1 - ee), 0)), 0.95 * (0.35 + 0.65 * ee), Math.min(1, k * 3), 0.7 * (1 - ee) + 0.25 * k, -0.15 * ee, G.chord);
        e.G.bb(h, 1.9 * ee, 0.65, 0.35 * ee); e.GR.bb(h, 0.7 * ee, 0.9, 0.9 * ee);
        if (Math.floor(k * 3) !== this.tick) { this.tick = Math.floor(k * 3); e.ring(h, 0.75, 0.12, 0.14, { w: 0.03, a: 0.6, ease: (x) => x * x }); }
        e.gather(this, h, dt, 48);
      }
      // The circle draws itself round from the press to the burst: the count-down, a bright point at its tip.
      if (t >= ARIA_T0 && t < ARIA_TB + 0.65) {
        const kc = clamp01((t - ARIA_T0) / (ARIA_TB - ARIA_T0)), af = t - ARIA_TB;
        const a = af < 0 ? 0.45 + 0.55 * kc : af < 0.06 ? 1 + 1.6 * (af / 0.06) : 2.6 * tail((af - 0.06) / 0.55, 0) ** 1.4;
        this.ring.set({ x: C.x, z: C.z, r: ARIA.r - 0.2, gap: 0.09, n: 5, w: 0.022, sweep: kc, rot: Math.PI, a, fill: af < 0 ? 0.25 * kc : 0.5, lead: af < 0 ? 1 : 0 });
      } else this.ring.visible = false;
      if (ev(ARIA_TR)) { this.h0.copy(h); e.pop(h, 1.6, 0.2, { rosin: true }); e.ring(h, 0.15, 0.6, 0.2, { w: 0.04, a: 0.8 }); e.motes(h, { n: 14, spd: 5, vy: 1.5, up: 0.5, life: 0.45 }); }
      // The chord thrown in an arc: it lands as the circle bursts.
      if (t >= ARIA_TR && t < ARIA_TB) {
        const k = (t - ARIA_TR) / ARIA.delay, p = arc(this.h0, C.clone().setY(0.8), k, 1.3);
        e.glyph(p, 0.95, 1, 0.1, -0.15 + 0.5 * k, G.chord); e.G.bb(p, 1.8, 0.5, 0.2); e.GR.bb(p, 0.45, 0.7, 0.6);
        if (Math.random() < dt * 40) e.motes(p, { n: 2, spd: 0.6, vy: -0.4, life: 0.5, size: 0.1 });
      }
      if (ev(ARIA_TB)) {
        const c = C.clone().setY(0.7);
        e.pop(c, 2.6, 0.28, { rosin: true }); e.pop(c, 4.2, 0.55, { hot: 0, a: 0.3 });
        e.ring(c.clone().setY(1.0), 0.3, 2.5, 0.32, { w: 0.09, a: 1, hot: 0.5 }); e.ring(c.clone().setY(1.0), 0.3, 1.8, 0.3, { w: 0.05, a: 0.6, delay: 0.07 });
        e.floor(C.x, C.z, { r0: 0.3, r1: 2.1, n: 2, gap: 0.4, w: 0.1, dur: 0.5, a: 1.5 });
        e.blast(c, 1.35);
        // The chord comes apart into its three notes, rising; a crown of notes thrown out round the circle.
        for (let i = 0; i < 3; i++) e.fling(c.clone().add(V((i - 1) * 0.3, i * 0.2, 0)), V((i - 1) * 0.6, 3 + i * 0.3, 0), 0.5, 1.15, { cell: G.eighth, g: 1.2, drag: 1.6, spin: (i - 1) * 1.5, flash: 1 });
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + rand(-0.15, 0.15);
          e.fling(c.clone().add(V(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5)), V(Math.cos(a) * rand(3, 4.5), rand(2, 3.5), Math.sin(a) * rand(3, 4.5)), rand(0.24, 0.34), rand(0.85, 1.1), { g: 4, drag: 2.4 }); }
        ariaBodies(e);
      }
    },
    neu: "Замах (0,3 с): в руке из искр собирается аккорд (три ноты на одном штиле), вокруг руки сходятся кольца, канифольное ядро разгорается. С самого нажатия на точке круг (2 м) прорисовывается по часовой — нотный стан, согнутый в кольцо, с яркой точкой на конце: это отсчёт до взрыва. Выпуск: вспышка канифоли, аккорд летит по дуге и падает в центр ровно к взрыву (0,35 с). Взрыв: большая вспышка, кольцо в воздухе, двойная волна по полу, искры; аккорд распадается на три ноты, которые взлетают, вокруг — корона нот. Друг: полоса стана вверх, кольцо и ноты tempo, золотые искры лечения. Враг: полоса вниз, кольцо и ноты lento.",
    summary: "Аккорд летит по дуге в круг, который прорисовывается как отсчёт; взрыв — корона нот",
  }),
  choir: take({
    name: "Aria · B «Хор»", short: "Aria B", slot: "ПКМ", key: "ПКМ · Aria · вариант B", loop: 2.5,
    setup(e) { this.ring = staveDisc(3.8); this.falls = []; },
    place(e) { ariaPlace(this)(); this.falls = []; },
    play(e, t, dt, ev) {
      const h = hand(), C = ARIA_C;
      if (t >= ARIA_T0 && t < ARIA_TR) {
        const k = (t - ARIA_T0) / ARIA.cast, ee = easeOut(k);
        // The Fork held up: a ring of light spinning round the hand, faster as it fills.
        e.G.bb(h, 1.7 * ee, 0.6, 0.3 * ee); e.GR.bb(h, 0.55 * ee, 0.95, ee);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + k * 9, p = h.clone().add(V(Math.cos(a) * 0.45 * (1.2 - 0.4 * ee), Math.sin(a) * 0.45 * (1.2 - 0.4 * ee), 0)); e.GR.bb(p, 0.2, 0.9 * Math.min(1, k * 4), 0.6); }
        e.gather(this, h, dt, 40);
      }
      // The circle closes in from 3.4 m to its own 2 m, five rings gathering, as the voices come down into it.
      if (t >= ARIA_T0 && t < ARIA_TB + 0.6) {
        const kc = clamp01((t - ARIA_T0) / (ARIA_TB - ARIA_T0)), af = t - ARIA_TB;
        const r = af < 0 ? lerp(3.4, 1.82, easeOut3(kc)) : 1.82 + 0.7 * easeOut(af / 0.5);
        const a = af < 0 ? 0.2 + 0.8 * kc : af < 0.05 ? 1 + 1.5 * (af / 0.05) : 2.5 * tail((af - 0.05) / 0.55, 0) ** 1.4;
        this.ring.set({ x: C.x, z: C.z, r, gap: af < 0 ? lerp(0.35, 0.09, kc) : 0.09 + 0.25 * easeOut(af / 0.5), w: 0.024, a, fill: af < 0 ? 0.2 * kc : 0 });
      } else this.ring.visible = false;
      // Five voices: notes coming down into the circle in a spiral, each landing as it bursts.
      for (let i = 0; i < 5; i++) if (ev(ARIA_T0 + 0.04 + i * 0.05)) {
        const a0 = (i / 5) * TAU, t0 = ARIA_T0 + 0.04 + i * 0.05, life = ARIA_TB - t0;
        e.live(life, (k) => { const a = a0 + k * 2.2, r = 1.5 * (1 - 0.55 * k), p = V(C.x + Math.cos(a) * r, lerp(3.6, 0.6, easeOut(k) * 0.4 + k * 0.6), C.z + Math.sin(a) * r);
          e.glyph(p, 0.48, Math.min(1, k * 5), 0.15, 0.2 * Math.sin(k * 6), i % 2 ? G.pair : G.eighth); e.G.bb(p, 1.0, 0.4, 0.1); });
      }
      if (ev(ARIA_TR)) { e.pop(h, 1.5, 0.2, { rosin: true }); e.ring(h, 0.15, 0.7, 0.2, { w: 0.04, a: 0.8 }); e.motes(h, { n: 12, spd: 4, vy: 2.5, up: 0.5, life: 0.5 }); }
      if (ev(ARIA_TB)) {
        const c = C.clone().setY(0.6);
        // The voices sing out: a column of light, rings rising up it, the notes thrown out and up.
        const pil = K.pillar(1.95, 3.4, { rise: 2.5, pal: PAL }); pil.position.set(C.x, 0.02, C.z);
        K.fade(pil, 0.5, (k) => { pil.material.uniforms.uA.value = 1.05 * (k < 0.1 ? k / 0.1 : tail(k, 0.1) ** 1.3); pil.scale.set(1 + 0.12 * k, 0.6 + 0.5 * easeOut(k), 1 + 0.12 * k); });
        for (let i = 0; i < 3; i++) e.live(0.06 * i + 0.01, () => {}, 0, () => K.wave(C.x, C.z, 1.0, 2.3, 0.4, 0.14, 1.4 - 0.3 * i, { y: 0.25 + i * 0.75, pal: PAL }));
        e.pop(c, 2.6, 0.26, { rosin: true }); e.pop(c.clone().setY(1.6), 4.0, 0.5, { hot: 0, a: 0.25 });
        e.floor(C.x, C.z, { r0: 0.4, r1: 2.2, n: 1, w: 0.12, dur: 0.4, a: 1.4 });
        e.blast(c, 1.2);
        for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; e.fling(V(C.x + Math.cos(a) * 0.65, 0.6, C.z + Math.sin(a) * 0.65), V(Math.cos(a) * 1.6, rand(4.5, 6), Math.sin(a) * 1.6), 0.46, 1.2, { cell: i % 2 ? G.pair : G.eighth, g: 6, drag: 1.4, flash: 1 }); }
        for (let i = 0; i < 8; i++) e.fling(c, V(rand(-1, 1), rand(2, 4), rand(-1, 1)).multiplyScalar(1.4), rand(0.2, 0.3), rand(0.8, 1.0), { g: 4 });
        ariaBodies(e);
      }
    },
    neu: "Замах (0,3 с): Камертон поднят — вокруг руки крутится кольцо из канифольных бусин, всё быстрее, сердцевина разгорается. На точке с нажатия пять колец стана сходятся с 3,4 м к краю круга (2 м), а сверху по спирали в круг спускаются пять нот — хор собирается. Взрыв (через 0,35 с после выпуска): столб света в круге, три кольца поднимаются по нему одно за другим, стан разлетается наружу, ноты взмывают вверх и в стороны, искры. Друг и враг получают то же, что в варианте A (tempo вверх и лечение / lento вниз).",
    summary: "Хор: кольца стана сходятся к кругу, ноты спускаются; взрыв — столб света и ноты вверх",
  }),
};
for (const t of Object.values(aria)) Object.assign(t, {
  now: "Сейчас в игре: общий круг вида (кольцо и диск), частицы; иконка временно от Encore.",
  time: "Замах 0,3 с (движение ×0,6) · до 9 м · r 2 м · взрыв через 0,35 с после выпуска (0,65 с от нажатия) · 2 заряда, заряд за 7 с · союзники: +12 здоровья и tempo 30% на 1,5 с; враги: 8 урона и lento 30% на 1,5 с.",
  parts: "Круг: шейдер пола «стан в кольце» (5 линий, прорисовка по углу, точка на конце) с тёмной подложкой. Ноты и аккорд: инстансы из одного атласа знаков 1792×256. Кольца: инстанс-билборды; волна по полу.",
  cost: "Лёгкий: круг — один заранее сделанный меш; знаки, кольца, искры — инстанс-вызовы по одному на вид и цвет. В варианте B столб света делается на каждый взрыв (в игре — пул из двух).",
});

// ======================================================================================================
// Flutter (Space) and Sforzando (Shift+Space): a leap of up to 7 m in 0.5 s, immaterial in the air; landing, haste for
// him and allies within 3 m. Sforzando: 0.1 s wind-up, then enemies within 3 m of where he takes off take 8 and a 4 m
// knockback. The loop: he hops to a friend, the enemy steps in, he Sforzandos away.
// ======================================================================================================
const FL = { dur: 0.5, h: 1.7 };
const FL_S0 = V(-1.6, 0, 3.6), FL_S1 = V(1.3, 0, -1.9), FL_S2 = V(-3.0, 0, 1.0), FL_ALLY = V(3.2, 0, -3.1), FL_FOE = V(0.35, 0, -3.3);
const FL_T1 = 0.15, SF_T = 1.45, SF_CAST = 0.1, SF_T1 = SF_T + SF_CAST;
const flPlace = (x) => () => { K.hero.position.copy(FL_S0); K.face(K.hero, FL_S1); K.ally.visible = true; K.ally.position.copy(FL_ALLY); K.ally.bodyMat.color.set("#8a9a9a");
  K.foe.position.copy(FL_FOE); K.face(K.foe, FL_S1); K.face(K.ally, FL_S1); x.w?.pose(K.hero, 0, 0, 0); x.path = []; };
// Where he is at a moment of the loop, and how far through a leap (null on the ground).
function flAt(t) {
  if (t < FL_T1) return { p: FL_S0, k: null };
  if (t < FL_T1 + FL.dur) { const k = (t - FL_T1) / FL.dur; return { p: arc(FL_S0, FL_S1, k, FL.h), k, from: FL_S0, to: FL_S1 }; }
  if (t < SF_T1) return { p: FL_S1, k: null };
  if (t < SF_T1 + FL.dur) { const k = (t - SF_T1) / FL.dur; return { p: arc(FL_S1, FL_S2, k, FL.h), k, from: FL_S1, to: FL_S2 }; }
  return { p: FL_S2, k: null };
}
function flLand(e, at, withAlly) {
  e.pop(at.clone().setY(0.5), 2.2, 0.22, { rosin: true }); e.ring(at.clone().setY(0.9), 0.2, 1.3, 0.22, { w: 0.05, a: 0.85 });
  e.floor(at.x, at.z, { r0: 0.4, r1: 3.0, n: 2, gap: 0.45, w: 0.09, dur: 0.5, a: 1.3 });
  e.dust(at.clone().setY(0.2), 10);
  e.haste(K.hero, 0.04); if (withAlly) e.haste(K.ally, 0.1);
}
function sfBlast(e, at, chev) {
  const c = at.clone().setY(0.6);
  e.pop(c, 2.5, 0.22, { rosin: true }); e.pop(c, 3.4, 0.4, { hot: 0, a: 0.3 });
  e.floor(at.x, at.z, { r0: 0.3, r1: 3.3, n: 3, gap: 0.35, w: 0.11, dur: 0.45, a: 1.7 });
  e.ring(c.clone().setY(1.0), 0.3, 3.0, 0.28, { w: 0.1, a: 1, hot: 0.7 });
  e.blast(c, 1.5);
  if (chev) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, d = V(Math.sin(a), 0, Math.cos(a));
    e.live(0.32, (k) => { const r = 0.5 + 2.8 * easeOut3(k); e.CHB.ax(V(at.x + d.x * r, 0.25, at.z + d.z * r), d, 0.55 * (1 - 0.3 * k), 0.75 * (1 + 0.3 * k), tail(k, 0.3) ** 1.2, 1 - k); }); }
  // The enemy thrown off: struck, a burst on it, the knockback.
  K.push(at, 4, 0.2); K.hop(0.18);
  const cf = chest(K.foe); e.pop(cf, 1.6, 0.2, { rosin: true }); e.blast(cf, 0.8, K.dirTo(at, K.foe.position));
}
const flutter = {
  wings: take({
    name: "Flutter / Sforzando · A «Крылья»", short: "Flutter A", slot: "Пробел", key: "Пробел · Flutter, Shift+Пробел · Sforzando · вариант A", loop: 3.2,
    cam: { pos: [0.3, 8.6, 9.8], look: [0, 0.6, -0.6] },
    setup(e) { this.w = wings(); },
    place(e) { flPlace(this)(); },
    play(e, t, dt, ev) {
      const at = flAt(t); K.hero.position.copy(at.p); if (at.to) K.face(K.hero, at.to);
      // The wings: snapped open at the take-off, beating in the air, folded and gone after the landing.
      let open = 0, flap = 0, a = 0;
      if (at.k !== null) { open = 1; flap = Math.sin(at.k * 26); a = 0.9; }
      else if (t >= SF_T && t < SF_T1) { const k = (t - SF_T) / SF_CAST; open = easeOut(k); a = 0.95 * k; flap = -0.3 * k; }
      else { const since = t < SF_T ? t - (FL_T1 + FL.dur) : t - (SF_T1 + FL.dur); if (since >= 0 && since < 0.3) { open = 1 - easeOut(since / 0.3); a = 0.9 * (1 - since / 0.3); } }
      this.w.pose(K.hero, open, flap, a);
      if (at.k !== null) { const p = at.p.clone().setY(at.p.y + 1.1);
        e.G.bb(p, 1.6, 0.35, 0.1);
        if (Math.random() < dt * 60) e.motes(p.clone().add(V(rand(-0.4, 0.4), rand(-0.3, 0.3), rand(-0.4, 0.4))), { n: 1, spd: 0.3, vy: -0.6, life: 0.7, size: 0.12, col: C2.lilac, col2: C2.violet });
        if (Math.floor(at.k * 4) !== this.shed) { this.shed = Math.floor(at.k * 4); e.fling(p, V(rand(-0.5, 0.5), 0.6, rand(-0.5, 0.5)), rand(0.18, 0.26), 0.9, { g: 0.5, sway: 0.15, alpha: 0.6 }); }
      }
      if (ev(FL_T1)) { e.pop(FL_S0.clone().setY(0.6), 1.8, 0.2, { rosin: true }); e.floor(FL_S0.x, FL_S0.z, { r0: 0.2, r1: 1.4, n: 1, w: 0.08, dur: 0.35, a: 1.1 }); e.dust(FL_S0.clone().setY(0.2), 8);
        e.motes(FL_S0.clone().setY(1.2), { n: 16, spd: 4, vy: 0.5, up: 0.5, life: 0.5 }); }
      if (ev(FL_T1 + FL.dur)) flLand(e, FL_S1, true);
      // Sforzando: the wings snap open over an accent at his chest, rings closing in at his feet.
      if (t >= SF_T && t < SF_T1) { const k = (t - SF_T) / SF_CAST, c = FL_S1.clone().setY(1.0), d = K.dirTo(FL_S1, K.foe.position);
        e.CH.ax(c.clone().addScaledVector(d, 0.45), d, 0.6 * easeOut(k), 0.8 * easeOut(k), 1, 1); e.G.bb(c, 2.2 * k, 0.6, 0.5 * k); e.GR.bb(c, 0.8 * k, 1, k); }
      if (ev(SF_T)) e.floor(FL_S1.x, FL_S1.z, { r0: 0.4, r1: 2.6, n: 2, gap: 0.4, w: 0.08, dur: 0.12, a: 1.1, inward: true });
      if (ev(SF_T1)) sfBlast(e, FL_S1, true);
      if (ev(SF_T1 + FL.dur)) flLand(e, FL_S2, false);
    },
    neu: "Flutter: на взлёте вспышка канифоли, кольцо по полу и пыль; со спины раскрываются крылья сверчка, нарисованные светом (сирень, прожилки ярче), и бьют в полёте; с него осыпаются искры, каждые четверть прыжка слетает полупрозрачная нота. Приземление: крылья складываются и гаснут за 0,3 с, вспышка, кольцо, двойная волна по полу до 3 м (радиус хасты), пыль; на нём и на друге в 3 м — haste: салатовые искры вихрем по ногам, кольцо у пояса, короткие штрихи назад. Sforzando: замах 0,1 с — крылья рывком раскрываются, у груди загорается акцент ›, кольца по полу сходятся к ногам; взлёт: ударная волна (три кольца до 3 м), кольцо в воздухе, двенадцать акцентов разлетаются по полу наружу, большой взрыв искр; враг получает вспышку и отлетает на 4 м.",
    summary: "Крылья сверчка из света; Sforzando — кольцо акцентов › наружу",
  }),
  trill: take({
    name: "Flutter / Sforzando · B «Трель»", short: "Flutter B", slot: "Пробел", key: "Пробел · Flutter, Shift+Пробел · Sforzando · вариант B", loop: 3.2,
    cam: { pos: [0.3, 8.6, 9.8], look: [0, 0.6, -0.6] },
    setup(e) { this.path = []; this.wave = staveDisc(4); },
    place(e) { flPlace(this)(); this.wave.visible = false; },
    play(e, t, dt, ev) {
      const at = flAt(t); K.hero.position.copy(at.p); if (at.to) K.face(K.hero, at.to);
      // The trill: a line of light that wavers fast along the arc he flies (tr~~~), its waves pinned to the path, fading.
      if (at.k !== null) { const p = at.p.clone().setY(at.p.y + 0.9), prev = this.path[this.path.length - 1];
        const sd = prev ? prev.s + prev.p.distanceTo(p) : 0; this.path.push({ p, s: sd, t, dir: prev ? p.clone().sub(prev.p).normalize() : V(0, 0, -1) });
        e.GR.bb(p, 0.4, 1, 0.8); e.G.bb(p, 1.5, 0.45, 0.2); }
      const keep = [];
      for (const q of this.path) { const age = t - q.t; if (age > 0.55 || age < 0) continue; keep.push(q); }
      this.path = keep;
      for (let i = 1; i < this.path.length; i++) {
        const a0 = this.path[i - 1], a1 = this.path[i], n = Math.max(1, Math.round((a1.s - a0.s) / 0.06));
        for (let j = 0; j < n; j++) { const f = j / n, s = lerp(a0.s, a1.s, f), age = t - lerp(a0.t, a1.t, f), side = V(-a1.dir.z, 0, a1.dir.x).normalize();
          const p = a0.p.clone().lerp(a1.p, f).addScaledVector(side, 0.16 * Math.sin(s * 11)).add(V(0, 0.1 * Math.cos(s * 11), 0));
          e.DOT.bb(p, 0.32, tail(age / 0.55, 0.15) * 0.9, 0.4 * (1 - age / 0.55)); }
      }
      if (ev(FL_T1)) { const c = FL_S0.clone().setY(0.3); e.pop(c.clone().setY(0.8), 1.8, 0.2, { rosin: true }); e.dust(c, 8);
        // Six notes thrown up in a spiral round him.
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; e.fling(c.clone().add(V(Math.cos(a) * 0.5, 0.2 + i * 0.12, Math.sin(a) * 0.5)), V(Math.cos(a + 1.2) * 1.6, 3.2, Math.sin(a + 1.2) * 1.6), 0.3, 0.85, { g: 3, drag: 1.5, delay: i * 0.025 }); } }
      // Landing: notes rain round him inside the 3 m, the ring of the reach on the floor.
      const land = (P, ally) => { flLand(e, P, ally);
        for (let i = 0; i < 10; i++) { const a = rand(0, TAU), r = rand(0.6, 2.8); e.fling(V(P.x + Math.cos(a) * r, rand(2.2, 3.2), P.z + Math.sin(a) * r), V(0, -rand(2, 3.5), 0), rand(0.24, 0.32), rand(0.7, 0.9), { g: 9, drag: 0.5, floor: true, delay: rand(0, 0.12), spin: rand(-4, 4), alpha: 0.85 }); } };
      if (ev(FL_T1 + FL.dur)) land(FL_S1, true);
      // Sforzando: the stave flashes round his feet and closes; the blast throws it out as a wave of five lines.
      if (t >= SF_T && t < SF_T1 + 0.4) { const k = (t - SF_T) / SF_CAST, af = t - SF_T1;
        if (af < 0) this.wave.set({ x: FL_S1.x, z: FL_S1.z, r: lerp(1.6, 0.8, k), gap: 0.1, w: 0.03, a: 0.6 + 0.8 * k });
        else this.wave.set({ x: FL_S1.x, z: FL_S1.z, r: 0.8 + 2.6 * easeOut3(af / 0.4), gap: 0.1 + 0.12 * easeOut(af / 0.4), w: 0.035, a: 1.5 * tail(af / 0.4, 0.2) });
        if (af < 0) { const c = FL_S1.clone().setY(1.0); e.G.bb(c, 2.4 * k, 0.6, 0.5 * k); e.GR.bb(c, 0.9 * k, 1, k); }
      } else this.wave.visible = false;
      if (ev(SF_T1)) { sfBlast(e, FL_S1, false);
        for (let i = 0; i < 3; i++) e.ring(FL_S1.clone().setY(0.5 + i * 0.5), 0.3, 2.4 - i * 0.4, 0.3, { w: 0.07, a: 0.9 - i * 0.2, delay: i * 0.04, hot: 0.4 }); }
      if (ev(SF_T1 + FL.dur)) land(FL_S2, false);
    },
    neu: "Flutter: на взлёте вспышка, пыль и шесть нот, подброшенных спиралью вокруг него. В полёте за ним тянется трель — линия света, быстро вьющаяся по дуге прыжка (tr~~~), волны привязаны к пути; живёт 0,55 с и гаснет; у спины горячее канифольное ядро. Приземление: вспышка, волна по полу до 3 м, haste на нём и на друге, сверху в круг 3 м падает дождь из нот и отскакивает от пола. Sforzando: замах 0,1 с — у ног вспыхивает нотный стан в кольце и сжимается, ядро у груди раскаляется; взлёт: стан ударной волной разлетается наружу до 3,4 м, три кольца в воздухе одно над другим, ударная волна по полу, взрыв искр, враг отлетает на 4 м.",
    summary: "Трель — вьющаяся линия света по дуге; Sforzando — стан ударной волной",
  }),
};
for (const t of Object.values(flutter)) Object.assign(t, {
  now: "Сейчас в игре: общий прыжок вида (кольцо на приземлении, частицы); Sforzando — общая ударная волна.",
  time: "Flutter: до 7 м за 0,5 с, неуязвим в воздухе (кроме первых и последних 0,1 с), кд 6 с; при приземлении haste 25% на 1,5 с ему и союзникам в 3 м; рядом с Камертоном (2 м) звонит в него. Sforzando: замах 0,1 с (движение ×0,7), 25 энергии; враги в 3 м от места взлёта — 8 урона и отбрасывание 4 м.",
  parts: "A: два квада-крыла с текстурой (аддитивные, рисуются от позы фигуры), акценты › — инстансы. B: трель — до 300 точек-билбордов вдоль записанного пути, стан в кольце (шейдер пола). Волны по полу с тёмной подложкой, haste — частицы и штрихи.",
  cost: "Лёгкий: крылья — один материал, два меша, сделаны один раз; трель — один инстанс-вызов; волна стана — один заранее сделанный меш.",
});

// ======================================================================================================
// Allegro (Q): instant, no aim, on the ally nearest the cursor within 8 m (or on him): removes control and debuffs,
// then haste 25% for 1.5 s and a shield of 20 for 2 s. The loop: a friend weighed down (lento), freed and shielded.
// ======================================================================================================
const AL_ALLY = V(2.6, 0, -2.0), AL_T = 0.35, AL_FLY = 0.16, AL_SHIELD = 2.0;
const SHELL_VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vW=position; gl_Position=projectionMatrix*mv; }`;
// A shell of light round a friend: bright at its rim, five lines of the stave round it, opening from its middle (uOpen).
const SHELL_FRAG = `uniform float uA,uOpen,uLines,uGain; ${PALU} varying vec3 vN; varying vec3 vV; varying vec3 vW; ${NOISE}
void main(){ float rim=1.0-abs(dot(normalize(vN),normalize(vV)));
  float y=vW.y; float lines=0.0; for(int i=0;i<5;i++){ float yi=-0.34+0.17*float(i); lines+=exp(-pow((y-yi)/0.02,2.0)); }
  lines*=smoothstep(uOpen+0.05,uOpen-0.1,abs(y)*1.6)*uLines;
  float v=(pow(rim,2.6)*0.85+lines*(0.3+0.7*rim)+0.03)*uA;
  gl_FragColor=vec4(palCol(v*1.25)*v*uGain,1.0);
  ${END}`;
function shell(pal = SHIELD) {
  const m = K.timed(K.mat(SHELL_VERT, SHELL_FRAG, { uA: { value: 0 }, uOpen: { value: 0 }, uLines: { value: 1 } }, { pal }));
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m); s.renderOrder = 5; s.visible = false; K.hold(s); return s;
}
function weighedDown(x) {
  x.band = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.42, 32, 1, true), K.mat(LOCAL_VERT, BAND_FRAG, { uA: { value: 0 } }, { side: THREE.DoubleSide, pal: LENTO, additive: false }));
  x.band.material.uniforms.uGain.value = 0.95; x.band.renderOrder = 5; K.hold(x.band);
}
function alPre(e, x, t, dt) {
  // Before: the friend weighed down, a band of the stave held low round it, slate motes sinking.
  const P = K.ally.position, b = x.band;
  if (t < AL_T + 0.16) { const k = t < AL_T ? Math.min(1, t / 0.1) : 1 - (t - AL_T) / 0.16, s = t < AL_T ? 1 : 1 + 0.9 * easeOut((t - AL_T) / 0.16);
    b.visible = true; b.position.set(P.x, 0.75 + 0.05 * Math.sin(t * 3), P.z); b.scale.set(s, 1, s); b.material.uniforms.uA.value = 0.9 * k;
    if (t < AL_T && Math.random() < dt * 40) K.P.emit(P.x + rand(-0.5, 0.5), rand(1, 1.8), P.z + rand(-0.5, 0.5), { spd: 0.1, vy: -1.2, col: C2.slateHot, col2: C2.slate, size: 0.12, life: 0.7, grav: 1 });
  } else b.visible = false;
}
function alFree(e) {
  // The weight comes off: slate shards flung out, a flash.
  const c = chest(K.ally), P = K.ally.position;
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, q = V(P.x + Math.cos(a) * 0.55, rand(0.55, 0.95), P.z + Math.sin(a) * 0.55), v = V(Math.cos(a), rand(0.2, 0.8), Math.sin(a)).multiplyScalar(rand(4, 6));
    e.live(0.35, (k, age, dt) => { v.multiplyScalar(Math.exp(-5 * dt)); v.y -= 6 * dt; q.addScaledVector(v, dt); e.STL.ax(q, v, 0.3 * (1 - 0.5 * k), 0.12, tail(k, 0.2), 0.3); }); }
  e.pop(c, 2.4, 0.22, { rosin: true }); e.ring(c, 0.2, 1.4, 0.25, { w: 0.07, a: 1, hot: 0.6 });
  e.haste(K.ally, 0.05);
}
const allegro = {
  run: take({
    name: "Allegro · A «Пассаж»", short: "Allegro A", slot: "Q", key: "Q · Allegro · вариант A", loop: 2.9,
    setup(e) { this.sh = shell(); weighedDown(this); },
    place(e) { K.ally.visible = true; K.ally.position.copy(AL_ALLY); K.ally.bodyMat.color.set("#8a9a9a"); K.face(K.hero, AL_ALLY); K.face(K.ally, K.HOME); K.foe.position.set(-3, 0, -5); this.sh.visible = false; },
    play(e, t, dt, ev) {
      alPre(e, this, t, dt);
      const top = K.hero.position.clone().setY(2.15), c = chest(K.ally);
      // The Fork flung up over his head: a flash and a ring there.
      if (ev(AL_T)) { e.pop(top, 2.4, 0.22, { rosin: true }); e.ring(top, 0.2, 1.1, 0.22, { w: 0.06, a: 0.9, hot: 0.5 }); e.motes(top, { n: 16, spd: 4, vy: 2, up: 0.6, life: 0.5 });
        // A run of five notes, fast, from him to the friend on an arc.
        for (let i = 0; i < 5; i++) { const d = i * 0.03, side = (i - 2) * 0.18;
          e.live(AL_FLY, (k) => { const p = arc(top, c, easeOut(k), 0.9 + side); p.x += side * Math.sin(Math.PI * k); e.glyph(p, 0.42, 1, 0.4 * (1 - k), 0.3 * Math.sin(k * 8 + i), i % 2 ? G.sixteenth : G.eighth); e.G.bb(p, 0.9, 0.45, 0.3); }, d,
            () => { e.pop(c.clone().add(V(rand(-0.2, 0.2), rand(-0.1, 0.3), 0)), 1.1, 0.18, { rosin: true }); }); } }
      if (ev(AL_T + AL_FLY)) alFree(e);
      // The shield: a shell of light round the friend, the stave opening round it, three notes circling inside.
      const t0 = AL_T + AL_FLY, age = t - t0;
      if (age >= 0 && age < AL_SHIELD + 0.35) {
        const sh = this.sh, k = age / AL_SHIELD, out = age < AL_SHIELD ? 1 : 1 - (age - AL_SHIELD) / 0.35;
        sh.visible = true; sh.position.set(c.x, 0.95, c.z); const pop = age < 0.12 ? 0.7 + 0.45 * easeOut(age / 0.12) : 1.15 - 0.15 * Math.min(1, (age - 0.12) / 0.15);
        sh.scale.set(0.95 * pop, 1.12 * pop, 0.95 * pop);
        sh.material.uniforms.uA.value = (age < 0.1 ? 1.8 - 0.8 * (age / 0.1) : 1) * out ** 1.4; sh.material.uniforms.uOpen.value = Math.min(1, age / 0.25);
        for (let i = 0; i < 3; i++) { const a = age * 4.2 + (i / 3) * TAU, p = V(c.x + Math.cos(a) * 0.75, 1.0 + 0.25 * Math.sin(a * 1.5 + i), c.z + Math.sin(a) * 0.75);
          e.glyph(p, 0.3, 0.9 * out * Math.min(1, age / 0.15), 0, 0.2 * Math.sin(a), G.eighth); }
      } else this.sh.visible = false;
    },
    neu: "Каст мгновенный, поэтому яркость — в самом нажатии: над его головой вспышка канифоли и кольцо (Камертон вскинут вверх), искры вверх; от него к другу по дуге за 0,16 с проносится пассаж — пять нот (восьмые и шестнадцатые) веером, каждая вспыхивает, долетев. На друге: свинцовая полоса стана (lento, то, что снимается) разлетается осколками, вспышка, кольцо, haste по ногам. Щит 2 с: оболочка света (слоновая кость и сирень, яркий край), по ней от середины раскрываются пять линий стана, внутри кружат три ноты; оболочка вздрагивает при появлении и мягко гаснет в конце.",
    summary: "Пассаж из пяти нот к другу; щит — оболочка со станом и кружащими нотами",
  }),
  gliss: take({
    name: "Allegro · B «Глиссандо»", short: "Allegro B", slot: "Q", key: "Q · Allegro · вариант B", loop: 2.9,
    setup(e) { this.sh = shell(); weighedDown(this); },
    place(e) { K.ally.visible = true; K.ally.position.copy(AL_ALLY); K.ally.bodyMat.color.set("#8a9a9a"); K.face(K.hero, AL_ALLY); K.face(K.ally, K.HOME); K.foe.position.set(-3, 0, -5); this.sh.visible = false; },
    play(e, t, dt, ev) {
      alPre(e, this, t, dt);
      const top = K.hero.position.clone().setY(2.15), c = chest(K.ally);
      if (ev(AL_T)) { e.pop(top, 2.6, 0.2, { rosin: true }); e.ring(top, 0.15, 0.9, 0.2, { w: 0.05, a: 0.9, hot: 0.5 }); }
      // Glissando: a sweep of light from him to the friend, three lines of the stave drawn along it by a hot head.
      const g0 = AL_T, ga = t - g0;
      if (ga >= 0 && ga < 0.5) {
        const head = clamp01(ga / AL_FLY);
        for (let j = 0; j < 46; j++) { const f = j / 45; if (f > head) break; const p = arc(top, c, f, 1.0);
          const age = ga - f * AL_FLY, fade = tail(clamp01(age / 0.38), 0.1);
          for (let l = -1; l <= 1; l++) e.DOT.bb(p.clone().add(V(0, l * 0.2, 0)), l ? 0.16 : 0.24, (l ? 0.55 : 0.9) * fade, 0.2 * fade); }
        if (head < 1) { const p = arc(top, c, head, 1.0); e.GR.bb(p, 0.7, 1, 1); e.G.bb(p, 1.4, 0.6, 0.3); }
      }
      if (ev(AL_T + AL_FLY)) alFree(e);
      // The shield: six open note heads circling fast at its chest, four notes the other way lower down, a soft shell.
      const t0 = AL_T + AL_FLY, age = t - t0;
      if (age >= 0 && age < AL_SHIELD + 0.35) {
        const out = age < AL_SHIELD ? 1 : 1 - (age - AL_SHIELD) / 0.35, inA = Math.min(1, age / 0.12), sh = this.sh;
        sh.visible = true; sh.position.set(c.x, 0.95, c.z); sh.scale.set(0.9, 1.08, 0.9);
        sh.material.uniforms.uA.value = (age < 0.1 ? 1.6 : 0.7) * out ** 1.4; sh.material.uniforms.uOpen.value = 0; sh.material.uniforms.uLines.value = 0;
        const R = 0.95 - 0.15 * Math.min(1, age / 0.2);
        for (let i = 0; i < 6; i++) { const a = age * 5.5 + (i / 6) * TAU; e.glyph(V(c.x + Math.cos(a) * R, 1.2, c.z + Math.sin(a) * R), 0.34, out * inA, age < 0.1 ? 0.8 : 0, a, G.head); }
        for (let i = 0; i < 4; i++) { const a = -age * 3.6 + (i / 4) * TAU; e.glyph(V(c.x + Math.cos(a) * 0.8, 0.55, c.z + Math.sin(a) * 0.8), 0.24, 0.8 * out * inA, 0, 0, i % 2 ? G.pair : G.eighth); }
      } else this.sh.visible = false;
    },
    neu: "Над головой вспышка канифоли (Камертон вскинут), и от него к другу за 0,16 с проводится глиссандо — горячая точка ведёт дугу, за ней остаются три линии стана из света и гаснут за 0,4 с. На друге то же снятие lento осколками, вспышка и haste. Щит 2 с: на уровне груди быстро кружат шесть открытых головок нот, ниже в обратную сторону — четыре ноты; мягкая оболочка с ярким краем без линий.",
    summary: "Глиссандо — дуга света с тремя линиями; щит — хоровод нот",
  }),
};
for (const t of Object.values(allegro)) Object.assign(t, {
  now: "Сейчас в игре: общий бафф вида (кольцо, частицы), щит — общий.",
  time: "Мгновенно, без прицела: на союзника ближе всего к курсору в 8 м или на себя · снимает контроль и дебаффы · haste 25% на 1,5 с и щит 20 на 2 с · кд 9,5 с.",
  parts: "Ноты, осколки, точки дуги — инстансы. Щит: сфера с шейдером (край, линии стана) — один меш на щит, сделан заранее. Полоса lento — цилиндр из пула.",
  cost: "Лёгкий: один меш щита на союзника (в игре — пул), остальное в общих инстанс-вызовах.",
});

// ======================================================================================================
// Tacet (E): a shot, 0.35 s wind-up, 34 m/s, 10 m: 8 damage, slow 40% for 2 s and lento 50% for 3 s. Silence: the
// heavier Note, all lento's.
// ======================================================================================================
const TA = { cast: 0.35, spd: 34, range: 10 };
const TA_FOE = V(0.9, 0, -4.4), TA_T0 = 0.15;
const taPlace = () => { K.foe.position.copy(TA_FOE); K.face(K.foe, K.HOME); K.face(K.hero, TA_FOE); K.ally.visible = false; };
// What every Tacet leaves on the enemy: a ring closing in (the sound shut off), lento's band held, its feet weighed down.
function taHit(e, h, dir) {
  const f = K.foe, c = chest(f);
  e.pop(h, 2.0, 0.22, { rosin: true, a: 0.9 }); e.pop(c, 3.0, 0.5, { hot: 0, a: 0.5, pal: "lento" });
  e.ring(c, 1.8, 0.25, 0.26, { w: 0.07, a: 1, pal: "lento", ease: (x) => x * (2 - x) });
  e.ring(c, 0.25, 1.4, 0.3, { w: 0.06, a: 0.9, pal: "lento", delay: 0.22 });
  e.blast(h, 1.1, dir);
  e.tempo(f, false, 1.2);
  e.stream(1.4, 30, () => { const a = rand(0, TAU); K.P.emit(f.position.x + Math.cos(a) * 0.5, 0.15, f.position.z + Math.sin(a) * 0.5, { spd: 0.6, vy: 0.2, col: C2.slateHot, col2: C2.slate, size: 0.16, life: 0.7, drag: 2, grav: 1 }); }, 0.1);
  K.hop(0.14);
}
const taCastRings = (e, s, h, k) => { if (Math.floor(k * 3) !== s.tick) { s.tick = Math.floor(k * 3); e.ring(h, 0.95, 0.12, 0.13, { w: 0.035, a: 0.5 + 0.2 * s.tick, pal: "lento", ease: (x) => x * x }); } };
const tacetRest = {
  make() {},
  cast(e, s, k, dt) {
    const h = K.hand(s.fig, HAND_Y), ee = easeOut(k), dir = e.aimDir(s);
    // The conductor's cut-off: the sound drawn in and shut. A rest forms in the hand, slate rings closing on it, a white heart.
    e.glyph(h.clone().add(V(0, 0.4 + 0.15 * (1 - ee), 0)).addScaledVector(dir, 0.3), 1.15 * (0.4 + 0.6 * ee), Math.min(1, k * 3), 0.8 * (1 - ee), 0, G.rest, "lento");
    e.GS.lento.bb(h, 2.0 * ee, 0.7, 0.2); e.GR.bb(h, 0.55 * ee, 0.9, ee);
    // A bar of light across the aim, the hand's cut-off, sharpening as the press fills.
    e.ST.ax(h.clone().addScaledVector(dir, 0.3), V(-dir.z, 0, dir.x), 1.3 * ee, 0.22, 0.9 * ee, 0.6 * k);
    taCastRings(e, s, h, k); e.gather(s, h, dt, 44, [0.6, 1.0], "lento");
  },
  release(e, s) {
    e.trail(s, e.taHalo, 2.6, 0); e.trail(s, e.taStaff, 2.6, 0.15);
    e.pop(s.p0, 1.8, 0.2, { rosin: true }); e.pop(s.p0, 2.2, 0.3, { hot: 0, a: 0.5, pal: "lento" }); e.ring(s.p0, 0.15, 0.7, 0.2, { w: 0.05, a: 0.9, pal: "lento" });
    e.motes(s.p0, { n: 14, spd: 8, dx: s.dir.x, dz: s.dir.z, cone: 0.35, vy: 0.4, life: 0.4, col: C2.slateHot, col2: C2.slate });
  },
  fly(e, s, head, d) {
    e.glyph(head, 0.85, 1, 0, 0.12 * Math.sin(d * 2), G.rest, "lento"); e.GS.lento.bb(head, 1.8, 0.55, 0.2); e.GR.bb(head, 0.35, 0.8, 0.6);
    const [ha, st] = s.trails;
    if (ha) K.aim(ha.m, head, s.dir, Math.min(d, ha.cap), d); if (st) K.aim(st.m, head.clone().addScaledVector(s.dir, -0.15), s.dir, Math.min(d, st.cap), d);
  },
  end(e, s) { taHit(e, s.hit, s.dir); e.freeze(K.foe, 6, { hold: 0.6 }); },
};
const tacetFermata = {
  make() {},
  cast(e, s, k, dt) {
    const h = K.hand(s.fig, HAND_Y), ee = easeOut(k);
    // A fermata, the hold, drawn over the hand and filling with light; two beats tick in it.
    e.glyph(h.clone().add(V(0, 0.35, 0)), 1.0 * (0.3 + 0.7 * ee), Math.min(1, k * 2.5), 0.9 * k * k, 0, G.fermata, "lento");
    e.GS.lento.bb(h, 1.8 * ee, 0.6, 0.15); e.GR.bb(h, 0.5 + 0.3 * ee, 0.95, ee);
    if (Math.floor(k * 2) !== s.tick) { s.tick = Math.floor(k * 2); e.pop(h, 1.1 + 0.4 * s.tick, 0.12, { rosin: true }); e.ring(h, 0.1, 0.7, 0.16, { w: 0.04, a: 0.8, pal: "lento" }); }
    e.gather(s, h, dt, 40, [0.6, 1.0], "lento");
  },
  release(e, s) {
    e.trail(s, e.taHalo, 2.2, 0);
    e.pop(s.p0, 1.9, 0.2, { rosin: true }); e.ring(s.p0, 0.15, 0.8, 0.2, { w: 0.05, a: 0.9, pal: "lento" });
    e.motes(s.p0, { n: 12, spd: 7, dx: s.dir.x, dz: s.dir.z, cone: 0.4, vy: 0.4, life: 0.35, col: C2.slateHot, col2: C2.slate });
  },
  fly(e, s, head, d) {
    e.glyph(head, 0.9, 1, 0.1, 0, G.fermata, "lento"); e.GS.lento.bb(head, 1.7, 0.5, 0.2); e.GR.bb(head.clone().add(V(0, -0.08, 0)), 0.3, 0.9, 0.8);
    const [ha] = s.trails; if (ha) K.aim(ha.m, head, s.dir, Math.min(d, ha.cap), d);
    // A wake of slate rings left in the air.
    while (s.last + 1.4 < d) { s.last += 1.4; e.ring(s.p0.clone().addScaledVector(s.dir, s.last), 0.15, 0.6, 0.3, { w: 0.03, a: 0.6, pal: "lento" }); }
  },
  end(e, s) {
    taHit(e, s.hit, s.dir);
    // The fermata settles over the enemy's head and holds there, its time running out as it fades.
    const f = K.foe; e.live(1.3, (k) => { const p = f.position.clone().setY(2.35 - 0.25 * (1 - easeOut(Math.min(1, k * 5)))); e.glyph(p, 0.75 * (k < 0.1 ? 1.3 - 3 * k : 1), tail(k, 0.55), k < 0.1 ? 1 - k * 10 : 0, 0, G.fermata, "lento"); });
    for (let i = 0; i < 6; i++) e.fling(chest(f), V(rand(-1, 1), rand(-0.2, 0.6), rand(-1, 1)).normalize().multiplyScalar(rand(1.6, 2.6)), rand(0.26, 0.34), 1.1, { pal: "lento", g: 6, drag: 2, floor: true });
  },
};
const tacetTake = (style, o) => take({
  ...o, loop: 2.4, slot: "E",
  setup(e) { e.taHalo = e.pool(() => strip(STREAK_STRIP, 0.6, 1.1, {}, LENTO), 3); e.taStaff = e.pool(() => strip(STAFF_FRAG, 0.62, 0.9, {}, LENTO), 3); },
  place() { taPlace(); },
  play(e, t, dt, ev) { if (ev(TA_T0)) e.fire({ fig: K.hero, target: K.foe.position.clone(), t0: TA_T0, kind: "foe", reach: figReach(K.foe), style, cast: TA.cast, spd: TA.spd, range: TA.range }); },
  now: "Сейчас в игре: общее ядро снаряда (белое в серо-синем ореоле) и общее попадание; иконка временно от Fermata.",
  time: "Замах 0,35 с (движение ×0,2) · 34 м/с · 10 м · r 0,4 м · 8 урона, slow 40% на 2 с, lento 50% на 3 с · кд 9 с.",
  parts: "Знаки (пауза, фермата) и ноты — инстансы из атласа знаков в цветах lento (обычное смешивание). След: ореол и стан lento — полосы из пула. Кольца, искры — общие.",
  cost: "Лёгкий: две полосы на выстрел из пула, всё остальное в общих инстанс-вызовах.",
});
const tacet = {
  rest: tacetTake(tacetRest, {
    name: "Tacet · A «Пауза»", short: "Tacet A", key: "E · Tacet · вариант A",
    neu: "Замах (0,35 с) — жест дирижёра «снять»: в руке собирается знак паузы в цветах lento, к руке трижды сходятся свинцовые кольца, сердцевина белеет, поперёк прицела проступает полоса света — взмах руки. Выпуск: вспышка канифоли и lento, кольцо, искры вперёд. Полёт: знак паузы, за ним гаснущий стан и ореол в серо-синем. Попадание: кольцо стягивается в грудь врага (звук отключён), затем снова расходится; вспышка, взрыв искр, полоса стана сползает вниз и держится 1,2 с; шесть нот замирают в воздухе вокруг него (время на кнопках встало) и через 0,6 с падают на пол; у ног 1,4 с оседают тяжёлые искры (slow).",
    summary: "Знак паузы; попадание — звук стягивается, ноты замирают и падают",
  }),
  fermata: tacetTake(tacetFermata, {
    name: "Tacet · B «Фермата»", short: "Tacet B", key: "E · Tacet · вариант B",
    neu: "Замах: над рукой рисуется фермата (дуга с точкой — «держать»), наливается светом; внутри два удара — вспышки и кольца, всё ярче. Выпуск: вспышка, кольцо. Полёт: летит фермата, оставляя в воздухе след из серо-синих колец. Попадание: то же стягивающееся кольцо, вспышка, полоса стана, тяжёлые искры у ног; фермата встаёт над головой врага и держится 1,3 с, плавно угасая (время, которое у него держат); шесть нот осыпаются с него на пол.",
    summary: "Фермата летит и встаёт над головой врага на время lento",
  }),
};

// ======================================================================================================
// The Fork (R): thrown up to 9 m; it stands 6 s. Hum, r 4 m: tempo 30% on him and allies inside. Rung by a Note through
// it or a Flutter landing beside it: a pulse, r 3 m, 8 damage and a 3 m knockback away from it, once per 1.5 s.
// ======================================================================================================
const FK = { spd: 20, hum: 4, pulse: 3, interval: 0.5 };
const FK_AT = V(1.0, 0, -2.6), FK_ALLY = V(3.4, 0, -1.0), FK_FOE = V(-0.7, 0, -4.0), FK_T0 = 0.12, FK_NOTE = 1.35;
const FK_FLY = FK_AT.clone().sub(K.HOME).setY(0).length() / FK.spd, FK_LAND = FK_T0 + FK_FLY;
const fkPlace = (x) => () => { K.foe.position.copy(FK_FOE); K.ally.visible = true; K.ally.position.copy(FK_ALLY); K.ally.bodyMat.color.set("#8a9a9a");
  K.face(K.hero, FK_AT); K.face(K.foe, FK_AT); K.face(K.ally, FK_AT); x.fork.visible = false; x.hum && (x.hum.visible = false); x.reach && (x.reach.visible = false); x.rung = -9; };
function fkThrow(e, x, t, trail) {
  const f = x.fork;
  if (t < FK_T0) { f.visible = false; return; }
  if (t < FK_LAND) { const k = (t - FK_T0) / FK_FLY, p = arc(hand().setY(1.2), FK_AT.clone().setY(0.2), k, 1.6);
    f.visible = true; f.position.copy(p).add(V(0, -0.8, 0)); f.rotation.set(-k * TAU, Math.atan2(FK_AT.x - K.HOME.x, FK_AT.z - K.HOME.z), 0, "YXZ");
    const mid = p.clone(); trail(mid, k); return; }
  f.visible = true; f.position.copy(FK_AT); f.rotation.set(0, 0.4, 0);
  // Ringing: the prongs shiver for a moment.
  const r = t - x.rung; f.prongs.position.x = r >= 0 && r < 0.4 ? 0.03 * Math.sin(r * 90) * (1 - r / 0.4) : 0;
}
function fkLand(e) {
  const c = FK_AT.clone().setY(0.4);
  e.pop(c, 2.0, 0.22, { rosin: true }); e.ring(c.clone().setY(1.2), 0.2, 1.4, 0.25, { w: 0.05, a: 0.9 });
  e.floor(FK_AT.x, FK_AT.z, { r0: 0.3, r1: FK.hum, n: 2, gap: 0.5, w: 0.1, dur: 0.55, a: 1.3 }); e.dust(c.setY(0.2), 10);
  e.tempo(K.ally, true); e.tempo(K.hero, true);
}
// Rung: the prongs flash, rings of sound off them, a strong wave to 3 m, sparks and notes thrown out, the enemy shoved.
function fkPulse(e, x, t) {
  x.rung = t; const top = FK_AT.clone().setY(PRONG_Y), c = FK_AT.clone().setY(0.6);
  e.pop(top, 2.6, 0.24, { rosin: true }); e.pop(c, 4.2, 0.4, { hot: 0, a: 0.4 });
  for (let i = 0; i < 3; i++) e.ring(top, 0.2, 2.0 + i * 0.6, 0.3, { w: 0.07 - i * 0.015, a: 1 - i * 0.22, delay: i * 0.06, hot: 0.5 - i * 0.15 });
  e.floor(FK_AT.x, FK_AT.z, { r0: 0.3, r1: FK.pulse, n: 3, gap: 0.35, w: 0.11, dur: 0.45, a: 1.7 });
  e.blast(top, 1.4);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; e.fling(top, V(Math.cos(a) * rand(3.5, 5), rand(0.5, 2), Math.sin(a) * rand(3.5, 5)), rand(0.26, 0.36), rand(0.8, 1.0), { g: 4, drag: 2.6 }); }
  K.push(FK_AT, 3, 0.2); K.hop(0.15); const cf = chest(K.foe); e.blast(cf, 0.7, K.dirTo(FK_AT, K.foe.position));
  x.onRing?.(e, t);
}
// The Note that rings it: the approved Note, ending at the Fork.
const ringNote = { ...L.eighth, end(e, s) { e.pop(s.hit, 1.4, 0.18, { rosin: true }); s.ring(); } };
const fkFire = (e, x, t, ev) => { if (ev(FK_NOTE)) e.fire({ fig: K.hero, target: FK_AT.clone(), t0: FK_NOTE, kind: "fork", style: ringNote, reach: figReach({ position: FK_AT }, 0.1), ring: () => fkPulse(e, x, e.now) }); };
const fork = {
  hum: take({
    name: "Fork · A «Гул»", short: "Fork A", slot: "R", key: "R · Fork (Камертон) · вариант A", loop: 3.4, style: L.eighth,
    setup(e) { this.fork = forkModel(); this.reach = staveDisc(4.4, { pal: TEMPO, solid: true }); this.hums = Array.from({ length: 3 }, () => staveDisc(4.4, { pal: TEMPO, solid: true })); },
    place(e) { fkPlace(this)(); for (const h of this.hums) h.visible = false; this.humT = []; this.beat = -1; },
    play(e, t, dt, ev) {
      e.now = t;
      fkThrow(e, this, t, (p) => { e.ST.ax(p, p.clone().sub(this.prev ?? p).add(V(0, 0, -0.001)), 0.9, 0.5, 0.8, 0.4); e.G.bb(p, 1.2, 0.4, 0.2); this.prev = p.clone(); if (Math.random() < dt * 50) e.motes(p, { n: 1, spd: 0.4, life: 0.5, size: 0.11 }); });
      if (ev(FK_LAND)) fkLand(e);
      const up = t - FK_LAND;
      if (up >= 0) {
        // Its reach, drawn on the ground: one faint line of tempo at 4 m.
        this.reach.set({ x: FK_AT.x, z: FK_AT.z, r: FK.hum - 0.05, n: 1, w: 0.035, a: 0.75 * Math.min(1, up / 0.2) });
        const top = FK_AT.clone().setY(PRONG_Y - 0.08), rr = t - this.rung, ringing = rr >= 0 && rr < 0.5 ? 1 - rr / 0.5 : 0;
        e.GR.bb(top, 0.32 + 0.35 * ringing, 1, 0.6 + 0.4 * ringing); e.G.bb(top, 1.1 + 1.2 * ringing, 0.55, 0.15);
        // The hum: a soft ring of tempo going out on every beat of its aura (0.5 s), now and then a note rising.
        const beat = Math.floor(up / FK.interval);
        if (beat !== this.beat) { this.beat = beat; this.humT.push(t); if (beat % 2 === 0) e.fling(top, V(rand(-0.4, 0.4), 1.2, rand(-0.4, 0.4)), 0.22, 1.1, { g: -0.2, drag: 1, sway: 0.15, alpha: 0.6, pal: "tempo" }); }
        this.humT = this.humT.filter((t0) => t - t0 < 1.1);
        this.hums.forEach((h, i) => { const t0 = this.humT[i]; if (t0 === undefined) { h.visible = false; return; } const k = (t - t0) / 1.1;
          h.set({ x: FK_AT.x, z: FK_AT.z, r: 0.4 + (FK.hum - 0.45) * easeOut(k), n: 1, w: 0.07, a: 0.9 * (k < 0.1 ? k / 0.1 : tail(k, 0.3)) }); });
      } else { this.reach.visible = false; for (const h of this.hums) h.visible = false; }
      fkFire(e, this, t, ev);
    },
    neu: "Бросок мгновенный: Камертон летит по дуге, переворачиваясь, за ним фиолетовый штрих и искры. Встаёт: вспышка канифоли, кольцо, двойная волна по полу до 4 м — показан радиус гула; на нём и на друге внутри — полоса tempo вверх. Стоит: между зубцами горит бусина света; каждые 0,5 с (такт ауры) от него по полу мягко расходится кольцо цвета tempo до 4 м, край гула отмечен тонкой линией tempo; иногда вверх всплывает нота. Звонок (сюда — нота Note сквозь него): зубцы дрожат, бусина вспыхивает, от зубцов три кольца звука, тройная ударная волна по полу до 3 м, взрыв искр, корона из десяти нот, враг отлетает на 3 м.",
    summary: "Гул — кольца tempo по полу каждые 0,5 с; звонок — ударная волна и корона нот",
  }),
  carousel: take({
    name: "Fork · B «Карусель»", short: "Fork B", slot: "R", key: "R · Fork (Камертон) · вариант B", loop: 3.4, style: L.eighth,
    setup(e) { this.fork = forkModel(); this.hum = staveDisc(5.2, { pal: TEMPO, solid: true }); },
    // The notes riding the ring thrown off as it bursts.
    onRing(e, t) { for (let i = 0; i < 6; i++) { const ang = -(t - FK_LAND) * 0.4 + (i / 6) * TAU + Math.PI / 2, d = V(Math.sin(ang), 0, Math.cos(ang));
      e.fling(V(FK_AT.x + d.x * FK.pulse, 0.3, FK_AT.z + d.z * FK.pulse), d.multiplyScalar(4).add(V(0, 2.5, 0)), 0.34, 0.9, { g: 5, pal: "tempo", cell: i % 2 ? G.pair : G.eighth }); } },
    place(e) { fkPlace(this)(); },
    play(e, t, dt, ev) {
      e.now = t;
      fkThrow(e, this, t, (p, k) => { e.G.bb(p, 1.1, 0.45, 0.2); e.GR.bb(p, 0.35, 0.8, 0.6); if (Math.floor(k * 4) !== this.shed) { this.shed = Math.floor(k * 4); e.fling(p, V(rand(-0.4, 0.4), 0.4, rand(-0.4, 0.4)), 0.22, 0.8, { g: 1, alpha: 0.6 }); } });
      if (ev(FK_LAND)) fkLand(e);
      const up = t - FK_LAND, rr = t - this.rung;
      if (up >= 0) {
        // The hum: its reach drawn as the stave in a ring at 4 m, turning slowly, with notes riding round on it.
        const inA = Math.min(1, up / 0.25);
        let r = FK.hum - 0.2, a = 0.85 * inA, gap = 0.09;
        if (rr >= 0 && rr < 0.08) { r = lerp(FK.hum - 0.2, FK.pulse, rr / 0.08); a = 1; }
        else if (rr >= 0.08 && rr < 0.55) { const k = (rr - 0.08) / 0.47; r = FK.pulse + 1.8 * easeOut(k); gap = 0.09 + 0.2 * easeOut(k); a = 1.2 * tail(k, 0.1); }
        else if (rr >= 0.55) { const k = Math.min(1, (rr - 0.55) / 0.3); a = 0.85 * k; }
        this.hum.set({ x: FK_AT.x, z: FK_AT.z, r, gap, n: 5, w: 0.028, rot: up * 0.4, a, fill: 0 });
        const showNotes = !(rr >= 0 && rr < 0.85);
        for (let i = 0; i < 6; i++) { const ang = -up * 0.4 + (i / 6) * TAU + Math.PI / 2, ln = (i % 5) - 2;
          const R = r + ln * gap, p = V(FK_AT.x + Math.sin(ang) * R, 0.3 + 0.06 * Math.sin(up * 3 + i), FK_AT.z + Math.cos(ang) * R);
          if (showNotes) e.glyph(p, 0.34, 0.9 * inA * (rr >= 0.85 ? Math.min(1, (rr - 0.85) / 0.3) : 1), 0, 0, i % 2 ? G.pair : G.eighth, "tempo"); }
        const top = FK_AT.clone().setY(PRONG_Y - 0.08), ringing = rr >= 0 && rr < 0.5 ? 1 - rr / 0.5 : 0;
        e.GR.bb(top, 0.32 + 0.35 * ringing, 1, 0.6 + 0.4 * ringing); e.G.bb(top, 1.1 + 1.2 * ringing, 0.55, 0.15);
      } else this.hum.visible = false;
      fkFire(e, this, t, ev);
    },
    neu: "Бросок: Камертон летит по дуге, переворачиваясь, в ореоле с канифольной сердцевиной, роняет ноты. Встаёт: вспышка, кольцо, волна по полу до 4 м, tempo на нём и друге. Стоит: край гула (4 м) нарисован как нотный стан в кольце цвета tempo (обычное смешивание, не выгорает), он медленно поворачивается, по нему едут шесть нот — карусель; бусина между зубцами. Звонок: стан рывком сжимается до 3 м (радиус удара) и взрывается наружу, ноты слетают с него, тройная волна по полу, кольца звука от зубцов, взрыв искр, враг отлетает; через полсекунды стан возвращается на 4 м.",
    summary: "Гул — стан-карусель с нотами по краю; звонок — стан сжимается и взрывается",
  }),
};
for (const t of Object.values(fork)) Object.assign(t, {
  now: "Сейчас в игре: модель Камертона (бусина света между зубцами растёт, когда в него можно позвонить), полёт по дуге; гул и звонок — общие кольца вида.",
  time: "Бросок до 9 м (20 м/с), стоит 6 с, 35 здоровья · гул r 4 м: tempo 30% ему и союзникам, обновляется каждые 0,5 с · звонок (Note сквозь него или Flutter рядом, 2 м): r 3 м, 8 урона и отбрасывание 3 м от него, не чаще раза в 1,5 с · кд 13 с, 25 энергии.",
  parts: "Камертон здесь — заглушка из цилиндров (в игре — его модель). Гул: стан в кольце (шейдер пола, обычное смешивание в цвете tempo) — A: три меша колец, B: один. Звонок: волны по полу, кольца, ноты, искры.",
  cost: "Лёгкий: кольца гула сделаны заранее (A — три, B — один), ноты и искры — общие инстансы.",
});

// ======================================================================================================
// Ritardando (X): 100 energy, 0.6 s wind-up (he stands still), a wave 4 m wide (r 2), 20 m/s, 13 m, through every
// enemy: 20 damage, lento 100% for 3 s (their cooldowns stop), a fading slow 30% for 2 s.
// ======================================================================================================
const RT_FOE = V(-0.9, 0, -1.6), RT_FOE2 = V(1.2, 0, -6.2), RT_T0 = 0.15;
function rtHit(e, fig, dir, bump) {
  const c = chest(fig);
  e.pop(c, 2.6, 0.24, { rosin: true }); e.pop(c, 3.6, 0.6, { hot: 0, a: 0.55, pal: "lento" });
  e.ring(c, 2.0, 0.25, 0.3, { w: 0.08, a: 1, pal: "lento", ease: (x) => x * (2 - x) });
  e.ring(c, 0.3, 1.6, 0.35, { w: 0.07, a: 0.9, pal: "lento", delay: 0.25 });
  e.blast(c, 1.3, dir);
  e.tempo(fig, false, 1.4);
  // Its buttons stopped: the notes round it hang still for a while, then drop.
  e.freeze(fig, 8, { hold: 0.85, life: 1.6 });
  e.stream(1.6, 26, () => { const a = rand(0, TAU); K.P.emit(fig.position.x + Math.cos(a) * 0.5, 0.15, fig.position.z + Math.sin(a) * 0.5, { spd: 0.5, vy: 0.2, col: C2.slateHot, col2: C2.slate, size: 0.16, life: 0.7, drag: 2, grav: 1 }); }, 0.15);
  if (bump) e.bump(fig); else K.hop(0.16);
}
// The wave in flight, shared by the three takes: the floor wash and sheets, notes streaming in it, light shed off the
// crest; the enemies struck as the crest passes them.
function rtFly(e, s, head, d, dt, o) {
  const k0 = Math.min(1, d / 1.5);
  s.wave.set(head, s.dir, d, k0 * (1 - 0.15 * (d / s.L)));
  const side = V(-s.dir.z, 0, s.dir.x);
  s.acc = (s.acc ?? 0) + o.notes * dt;
  while (s.acc >= 1) { s.acc -= 1; const x = rand(-1, 1), back = rand(0, 1.2), p = head.clone().setY(rand(0.25, 1.5)).addScaledVector(side, x * WAVE.half * 0.95).addScaledVector(s.dir, 0.9 - 0.55 * x * x - back);
    e.fling(p, s.dir.clone().multiplyScalar(rand(o.vmin, o.vmax)).add(V(0, rand(0, 0.6), 0)), rand(0.22, 0.4), rand(0.4, 0.65), { g: -0.3, drag: 1.2, spin: rand(-3, 3), alpha: rand(0.7, 1), flash: 0.5, cell: [G.eighth, G.pair, G.sixteenth, G.eighth][Math.floor(rand(0, 4))] }); }
  s.mot = (s.mot ?? 0) + 220 * dt;
  while (s.mot >= 1) { s.mot -= 1; const x = rand(-1, 1), p = head.clone().setY(rand(0.1, 1.2)).addScaledVector(side, x * WAVE.half).addScaledVector(s.dir, 0.85 - 0.55 * x * x);
    K.P.emit(p.x, p.y, p.z, { spd: 2, dx: s.dir.x, dz: s.dir.z, cone: 0.6, vy: rand(0.5, 2), col: Math.random() < 0.4 ? C2.rosin : C2.lilac, col2: C2.violet, size: rand(0.12, 0.22), life: rand(0.45, 0.8), drag: 2.5, grav: -0.5 }); }
  for (const [fig, bump] of s.foes) { if (s.hits.has(fig)) continue; const along = (fig.position.x - s.p0.x) * s.dir.x + (fig.position.z - s.p0.z) * s.dir.z;
    if (d + 0.6 >= along) { s.hits.add(fig); rtHit(e, fig, s.dir, bump); } }
  o.fly?.(e, s, head, d, dt);
}
function rtEnd(e, s) {
  // At its 13 m the crest breaks: the notes in it thrown on ahead, the light dying out over 0.35 s.
  const w = s.wave, h = s.hit.clone(), dir = s.dir, side = V(-dir.z, 0, dir.x);
  e.live(0.35, (k) => w.set(h.clone().addScaledVector(dir, 2.5 * easeOut(k)), dir, s.L + 2.5 * k, tail(k, 0) ** 1.3), 0, () => { w.visible = false; });
  for (let i = 0; i < 14; i++) { const x = rand(-1, 1); e.fling(h.clone().setY(rand(0.3, 1.4)).addScaledVector(side, x * 2), dir.clone().multiplyScalar(rand(4, 7)).add(V(0, rand(1, 2.5), 0)), rand(0.26, 0.38), rand(0.6, 0.9), { g: 2, drag: 2 }); }
  for (const sg of [-1, 1]) e.motes(h.clone().addScaledVector(side, sg), { n: 14, spd: 5, dx: dir.x, dz: dir.z, cone: 0.9, vy: 1, up: 0.5, life: 0.6, col: C2.lilac, col2: C2.violet });
}
const rtRelease = (e, s, extra) => {
  const top = s.p0.clone();
  e.pop(top, 3.8, 0.28, { rosin: true }); e.pop(top, 5, 0.5, { hot: 0, a: 0.4 });
  e.ring(top, 0.3, 2.6, 0.32, { w: 0.1, a: 1, hot: 0.6 });
  e.floor(K.hero.position.x, K.hero.position.z, { r0: 0.4, r1: 3.2, n: 3, gap: 0.4, w: 0.12, dur: 0.5, a: 1.6 });
  e.motes(top, { n: 26, spd: 8, dx: s.dir.x, dz: s.dir.z, cone: 0.8, vy: 0.8, up: 0.5, life: 0.5 });
  extra?.();
};
const rtTake = (o) => take({
  ...o, slot: "X", loop: 3.0, wide: true,
  cam: { pos: [0.3, 7.4, 8.9], look: [0.1, 0.7, -0.2], wide: [0, 13, 11.5], wideLook: [0, 0.4, -2.2] },
  setup(e) { this.foe2 = K.hold(K.figure(0x7d6a5c, 0xff4d3d)); this.wave = makeWave(o.waveOpts); o.setupMore?.call(this, e); },
  place(e) { K.foe.position.copy(RT_FOE); this.foe2.position.copy(RT_FOE2); K.face(K.foe, K.HOME); K.face(this.foe2, K.HOME); K.face(K.hero, V(0, 0, -9)); K.ally.visible = false; this.wave.visible = false; o.placeMore?.call(this, e); },
  play(e, t, dt, ev) {
    if (ev(RT_T0)) { const self = this;
      e.fire({ fig: K.hero, target: V(0, 0, -9), t0: RT_T0, kind: "wave", cast: WAVE.cast, spd: WAVE.spd, range: WAVE.range, reach: () => 99, wave: this.wave, foes: [[K.foe, false], [this.foe2, true]], hits: new Set(),
        style: { cast: (e, s, k, dt) => o.cast.call(self, e, s, k, dt), release: (e, s) => { o.release?.call(self, e, s); rtRelease(e, s); }, fly: (e, s, head, d, dt) => rtFly(e, s, head, d, dt, { ...o.flow, fly: o.fly?.bind(self) }), end: (e, s) => { rtEnd(e, s); o.end?.call(self, e, s); } } }); }
    o.always?.call(this, e, t, dt, ev);
  },
  now: "Сейчас в игре: общее тяжёлое ядро снаряда (канифоль в серо-синем ореоле) и общее попадание; иконка временно от Da Capo.",
  time: "100 энергии · замах 0,6 с (стоит на месте) · волна шириной 4 м (r 2 м), 20 м/с, 13 м, проходит сквозь всех врагов без потери · 20 урона, lento 100% на 3 с (кулдауны стоят), затухающий slow 30% на 2 с.",
  cost: "Средний: волна — один меш пола и один–три листа, сделаны один раз и двигаются; ноты в потоке — один инстанс-вызов на палитру (до 240), частицы — общее облако. На попадание ничего не создаётся.",
});
// Wind-up A: the conductor. The stave in a ring spins up round him, notes spiral in to the raised hands, light gathers.
function rtCastConductor(e, s, k, dt) {
  const P = K.hero.position, top = P.clone().setY(2.2), ee = easeOut(k);
  this.disc.set({ x: P.x, z: P.z, r: lerp(2.8, 1.6, ee), gap: 0.11, n: 5, w: 0.028, sweep: Math.min(1, k * 1.6), rot: -k * k * 9, a: 0.5 + 1.0 * k, fill: 0.15 * k });
  e.G.bb(top, 1.2 + 2.4 * ee, 0.75, 0.6 * k); e.GR.bb(top, 0.4 + 0.9 * ee, 1, ee);
  if (Math.floor(k * 4) !== s.tick) { s.tick = Math.floor(k * 4); e.ring(top, 1.6, 0.15, 0.16, { w: 0.05, a: 0.5 + 0.15 * s.tick, ease: (x) => x * x }); }
  s.nacc = (s.nacc ?? 0) + 34 * dt;
  while (s.nacc >= 1) { s.nacc -= 1; const a0 = rand(0, TAU), r0 = rand(2.4, 3.2), y0 = rand(0.3, 1.4), cell = Math.random() < 0.5 ? G.eighth : G.sixteenth;
    e.live(0.32, (q) => { const a = a0 + q * 3, r = r0 * (1 - easeOut(q)), p = V(P.x + Math.cos(a) * r, lerp(y0, 2.2, q * q), P.z + Math.sin(a) * r); e.glyph(p, 0.32 * (1 - 0.4 * q), Math.min(1, q * 5), 0.4 * q, a, cell); }); }
  e.gather(s, top, dt, 60, [0.8, 1.4]);
}
const ritardando = {
  crest: rtTake({
    name: "Ritardando · A «Волна»", short: "X · A", key: "X · Ritardando · вариант A",
    waveOpts: { beats: [[0, 1, 1.6]], body: 1, lines: 0.9 }, flow: { notes: 46, vmin: 18, vmax: 25 },
    setupMore() { this.disc = staveDisc(3.4); },
    placeMore() { this.disc.visible = false; },
    cast: rtCastConductor,
    release() { this.disc.visible = false; },
    neu: "Замах 0,6 с — дирижёр: вокруг него по полу раскручивается нотный стан в кольце, всё быстрее, и сжимается; со всех сторон по спирали к поднятым рукам слетаются ноты; над головой растёт канифольное ядро и фиолетовое сияние, к нему сходятся кольца. Выпуск: большая вспышка, кольцо, тройная волна по полу, искры вперёд. Волна (4 м, 20 м/с): по полу серп — раскалённый гребень, свет гаснет за ним, назад тянутся пять волнистых линий стана, энергия течёт вперёд, в гребень; на гребне стоит изогнутый лист звука высотой 1,6 м — пять волнистых линий света и поднимающаяся энергия, тёмная полупрозрачная подложка; в волне несутся ноты (обгоняют и отстают), с гребня летят искры. Попадание: вспышка, большое кольцо lento стягивается в грудь и снова расходится, взрыв искр, полоса стана вниз 1,4 с, восемь нот замирают вокруг (кулдауны встали) и через 0,85 с падают, тяжёлые искры у ног. На 13 м гребень разбивается: ноты летят дальше, свет гаснет за 0,35 с.",
    summary: "Дирижёр раскручивает стан; волна — серп с листом звука, ноты несутся в ней",
  }),
  river: rtTake({
    name: "Ritardando · B «Поток нот»", short: "X · B", key: "X · Ritardando · вариант B",
    waveOpts: { beats: [[0, 0.9, 0.95]], body: 0.55, lines: 0.7 }, flow: { notes: 130, vmin: 17, vmax: 27 },
    setupMore() {
      const Lr = WAVE.range + 0.5;
      this.score = new THREE.Mesh(new THREE.PlaneGeometry(WAVE.half * 2.1, Lr).rotateX(-Math.PI / 2).translate(0, 0, Lr / 2),
        K.timed(K.mat(LOCAL_VERT, SCORE_FRAG, { uL: { value: Lr }, uHalf: { value: WAVE.half }, uK: { value: 0 }, uA: { value: 0 }, uFront: { value: -99 } }, { pal: PAL })));
      this.score.renderOrder = 2; K.under(this.score, 0.5); this.score.visible = false; K.hold(this.score); this.written = [];
    },
    placeMore() { this.score.visible = false; this.written = []; },
    cast(e, s, k, dt) {
      // The music written out first: the stave unrolls ahead of him, 13 m and the wave's width, notes set on its lines.
      const h = K.hand(K.hero, HAND_Y), ee = easeOut(k), sc = this.score, dir = e.aimDir(s);
      sc.visible = true; sc.position.set(h.x, 0.05, h.z); sc.rotation.y = Math.atan2(dir.x, dir.z);
      sc.material.uniforms.uK.value = easeOut3(k); sc.material.uniforms.uA.value = 0.5 + 0.7 * k; sc.material.uniforms.uFront.value = -99;
      e.G.bb(h, 1.4 + 1.6 * ee, 0.7, 0.4 * k); e.GR.bb(h, 0.4 + 0.6 * ee, 1, ee); e.gather(s, h, dt, 50);
      const reach = easeOut3(k) * (WAVE.range + 0.5);
      while ((this.written.length + 1) * 0.75 < reach) { const z = (this.written.length + 1) * 0.75, line = Math.floor(rand(0, 5)), x = (line - 2) * 0.38 * WAVE.half;
        this.written.push({ p: h.clone().setY(0.32).addScaledVector(dir, z).addScaledVector(V(-dir.z, 0, dir.x), -x), z, cell: [G.eighth, G.pair, G.sixteenth, G.head][Math.floor(rand(0, 4))], born: K.time, played: false }); }
      this.drawWritten(e);
    },
    release() { this.score.material.uniforms.uK.value = 1; },
    fly(e, s, head, d) {
      this.score.material.uniforms.uFront.value = d + 0.6;
      for (const w of this.written) if (!w.played && w.z <= d + 0.8) { w.played = true; e.fling(w.p, s.dir.clone().multiplyScalar(rand(19, 24)).add(V(0, rand(1, 2.2), 0)), 0.36, 0.55, { cell: w.cell, g: 1, drag: 1.4, flash: 1 }); }
      this.drawWritten(e);
    },
    end(e, s) { const sc = this.score; e.live(0.3, (k) => { sc.material.uniforms.uA.value = 1.2 * (1 - k); }, 0, () => { sc.visible = false; }); for (const w of this.written) w.played = true; },
    always(e, t) { if (t < RT_T0) this.score.visible = false; },
    drawWritten(e) { for (const w of this.written) { if (w.played) continue; const age = K.time - w.born; e.glyph(w.p, 0.3, Math.min(1, age / 0.08), Math.max(0, 0.8 - age * 5), -0.2, w.cell); } },
    neu: "Замах 0,6 с — музыка записывается заранее: от его руки вперёд разворачивается нотный стан шириной с волну (4 м) и длиной 13 м, горячая точка ведёт его, и на линии одна за другой встают ноты; это ещё и честное предупреждение, куда пойдёт ульт. В руке растёт сияние. Выпуск: большая вспышка, кольцо, волна по полу. Волна «играет» записанное: где проходит гребень, линии стана вспыхивают и гаснут, а ноты с них срываются и несутся вперёд; поток нот плотный (130 в секунду) — река, несущаяся быстрее и медленнее гребня; на гребне — низкий лист звука (0,95 м) и серп на полу. Попадание: как в A (кольцо lento стягивается, ноты замирают и падают).",
    summary: "Стан записывается вперёд на 13 м, волна его играет — река нот",
  }),
  beats: rtTake({
    name: "Ritardando · C «Такты»", short: "X · C", key: "X · Ritardando · вариант C",
    waveOpts: { beats: [[0, 1, 1.6], [1.25, 0.6, 1.15], [2.5, 0.35, 0.8]], body: 0.8, lines: 0.6 }, flow: { notes: 50, vmin: 18, vmax: 24 },
    cast(e, s, k, dt) {
      // The count-in: three beats, each brighter and wider, accents set on the floor ahead; the fourth is the wave.
      const P = K.hero.position, h = K.hand(K.hero, HAND_Y), dir = e.aimDir(s), ee = easeOut(k);
      e.G.bb(h, 1.3 + 1.8 * ee, 0.7, 0.4 * k); e.GR.bb(h, 0.4 + 0.7 * ee, 1, ee);
      const beat = Math.floor(k * 3);
      if (beat !== s.tick && beat < 3) { s.tick = beat; const c = P.clone().setY(1.0);
        e.ring(c, 0.2, 1.0 + 0.6 * beat, 0.2, { w: 0.06 + 0.02 * beat, a: 0.8 + 0.1 * beat, hot: 0.3 * beat });
        e.pop(h, 1.4 + 0.6 * beat, 0.16, { rosin: true });
        e.floor(P.x, P.z, { r0: 0.3, r1: 1.4 + 0.8 * beat, n: 1, w: 0.1, dur: 0.3, a: 1.1 + 0.2 * beat });
        const at = P.clone().addScaledVector(dir, 1.6 + 1.5 * beat).setY(0.12), b0 = K.time;
        e.live(WAVE.cast - beat * 0.2 + 0.25, (q, age) => { e.CHB.ax(at, dir, 0.9, 1.5 + 0.3 * beat, (age < 0.06 ? age / 0.06 : 1) * tail(q, 0.6), Math.max(0, 1 - age * 4)); }); }
      e.gather(s, h, dt, 44);
    },
    neu: "Замах 0,6 с — отсчёт «раз-два-три»: три удара, каждый ярче и шире: кольцо в воздухе, вспышка в руке, волна по полу, и впереди на полу встаёт большой акцент ›, по одному на удар — три акцента показывают направление; четвёртая доля — выпуск. Волна идёт тактами: три листа звука один за другим через 1,25 м (передний самый яркий и высокий, задние тише и ниже), под ними серп на полу, ноты и искры. Попадание: как в A.",
    summary: "Отсчёт тремя ударами с акцентами ›; волна — три такта-листа подряд",
  }),
};
for (const t of Object.values(ritardando)) t.parts = "Волна: меш пола (серп, гребень, линии стана, энергия — шейдер) с тёмной подложкой и изогнутые листы звука (шейдер: пять волнистых линий, поднимающийся fbm), всё сделано один раз и двигается. Ноты — инстансы из атласа, частицы — общее облако. Попадание: кольца lento, полоса стана, «замёрзшие» ноты в цвете lento.";

// ---------- the order on the page: the approved Note first, then the rest of the kit, Note's B and C last ----------
const T = K.kits.trill.takes;
const { eighth, fork: noteB, accent: noteC } = T;
for (const k of Object.keys(T)) delete T[k];
Object.assign(T, { eighth }, { ariaA: aria.chord, ariaB: aria.choir, flutterA: flutter.wings, flutterB: flutter.trill, allegroA: allegro.run, allegroB: allegro.gliss,
  tacetA: tacet.rest, tacetB: tacet.fermata, forkA: fork.hum, forkB: fork.carousel, ultA: ritardando.crest, ultB: ritardando.river, ultC: ritardando.beats }, { fork: noteB, accent: noteC });
K.kits.trill.note = "Язык Трилла утверждён по Note (вариант A): музыка, сыгранная быстро — ноты из глянцевого чёрно-фиолетового хитина с канифольным светом, нотный стан, кольца звука, маленькие взрывы магии; фиолетовый тёплый, горячие тона — канифоль и слоновая кость. То, что он делает с кулдаунами, — цветом статуса (lento #5c7a99 на враге, tempo #b06bff на друге, обычное смешивание); haste — салатовый #c6f36b, щит — слоновая кость с сиренью. Здесь — остальной кит, по два варианта на кнопку (три на ульт); варианты отличаются прежде всего замахом и моментом срабатывания. Персонажи и Камертон — заглушки. Note B и C — в конце, для сравнения.";
})();
