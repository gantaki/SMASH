// Trill: royal violet velvet, ivory cream, glossy black chitin, rose gold (ART_STYLE.md §3); his Note flies with a
// rosin core in a violet glow (content: trill.ts, visual.core #f3e2a8, glow #9b5cff). His effects are music played
// fast: notes, the stave, sound rings, accents. Beside Jana's cold violet and chrome his violet is warm: the hot tone
// is rosin and ivory, never her blue-white, and his shapes are round and rhythmic where hers are diamonds and glints.
//
// Three takes of the Note (LMB). The owner chose take A («Восьмая»): it is in the game (render/vfx/trill/), and his
// effect language (docs/champions/trill.md, "Effects") is built from it; B and C stay for comparison only. Each take
// plays three shots on a loop, as the button is used: at the enemy (a hit), at a stone wall (a shot that stops on
// something solid) and at a friend (the Note stops on an ally and takes time off their cooldowns: the same shot read
// as a gift, not a blow).
(() => {
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const ZZ = V(0, 0, 1), UP = V(0, 1, 0);
const BODY = "#4b2f7a";
const PAL = { hot: "#fff6ea", yel: "#d9c4ff", main: "#9b5cff", deep: "#4a22a8", dark: "#140a26" };
// The rosin of his bow and the rose gold of his metal: the hot cores and the sparks.
const ROSIN = { hot: "#fffaf0", main: "#f3e2a8", deep: "#c98f6b", dark: "#2a1a10" };
// The hot cores and blooms (e.GR): ivory going to lilac, so nothing round a flash reads as a yellow spark.
const IVORY = { hot: "#fffaf6", main: "#f1e6fb", deep: "#b896e6", dark: "#24163a" };
// The statuses the Note puts on (content: statuses.ts, their colours): lento on an enemy, tempo on a friend. What the
// Note leaves round a body it struck is in the status's colour, so the player reads what happened to its buttons.
const LENTO = { hot: "#dce7f2", yel: "#8eabc8", main: "#5c7a99", deep: "#2f465f", dark: "#0e1620" };
const TEMPO = { hot: "#f4e8ff", yel: "#c99bff", main: "#b06bff", deep: "#6a2fc4", dark: "#1a0b30" };
const PALS = { own: PAL, lento: LENTO, tempo: TEMPO };
// Particle colours, converted once.
const RGB = { hot: K.rgb(PAL.hot), lilac: K.rgb(PAL.yel), main: K.rgb(PAL.main), rosinHot: K.rgb(ROSIN.hot), rosinDeep: K.rgb(ROSIN.deep), dust: K.rgb("#d8c8a6"), dustDeep: K.rgb("#8f7f66"),
  lentoHot: K.rgb(LENTO.hot), lento: K.rgb(LENTO.main), tempoHot: K.rgb(TEMPO.hot), tempo: K.rgb(TEMPO.main) };
// 1 until `from`, then easing out to 0 at 1: how everything here fades (no linear cut at the end of a life).
const tail = (k, from = 0.5) => { const x = clamp01((k - from) / (1 - from)); return 1 - x * x * (3 - 2 * x); };
// The Note (content: trill.ts). hitR is only where the demo's figures are reached.
const NOTE = { cast: 0.3, spd: 30, range: 11, hitR: 0.65 };
const HAND_Y = 1.3;

// ---------- textures: an eighth note and two beamed eighths ----------
// Drawn as his chitin: glossy black-violet with a rosin light along its inner edge and a highlight on the head. The
// glow behind it is a blurred copy of the same shape (additive, tinted). No outline: effects are light.
const SHAPES = [
  (g) => { g.beginPath(); g.ellipse(104, 196, 42, 29, -0.45, 0, TAU); g.fill();
    g.fillRect(134, 50, 14, 148);
    g.beginPath(); g.moveTo(134, 50); g.bezierCurveTo(150, 96, 218, 104, 196, 182); g.bezierCurveTo(194, 134, 168, 118, 148, 112); g.closePath(); g.fill(); },
  (g) => { g.beginPath(); g.ellipse(72, 202, 36, 25, -0.45, 0, TAU); g.fill(); g.beginPath(); g.ellipse(184, 180, 36, 25, -0.45, 0, TAU); g.fill();
    g.fillRect(96, 72, 12, 132); g.fillRect(208, 50, 12, 132);
    g.beginPath(); g.moveTo(96, 72); g.lineTo(220, 48); g.lineTo(220, 80); g.lineTo(96, 104); g.closePath(); g.fill(); },
];
const tinted = (shape, col, blur, shrink) => {
  // The shape's inner edge as a soft line of colour: the shape minus a blurred, shifted copy of itself.
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = col; shape(g);
  g.globalCompositeOperation = "destination-out"; g.filter = `blur(${blur}px)`; g.translate(shrink, -shrink); g.fillStyle = "#000"; shape(g);
  return c;
};
const noteTex = SHAPES.map((shape, i) => K.canvasTex(256, (g, s) => {
  g.save(); g.scale(s / 256, s / 256);
  const gr = g.createLinearGradient(0, 40, 0, 230); gr.addColorStop(0, "#7d52e6"); gr.addColorStop(0.55, "#4a2390"); gr.addColorStop(1, "#22103f");
  g.fillStyle = gr; shape(g);
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = 0.9; g.drawImage(tinted(shape, "#ffd9a8", 5, 4), 0, 0);
  // A highlight across the top of each head.
  g.globalAlpha = 0.85; g.fillStyle = "#fff0d6"; g.filter = "blur(2px)"; g.beginPath();
  if (i === 0) g.ellipse(96, 184, 20, 8, -0.45, 0, TAU); else { g.ellipse(66, 191, 16, 6, -0.45, 0, TAU); g.ellipse(178, 169, 16, 6, -0.45, 0, TAU); }
  g.fill();
  g.restore();
}));
const noteGlowTex = SHAPES.map((shape) => K.canvasTex(256, (g) => { g.filter = "blur(14px)"; g.fillStyle = "#fff"; shape(g); g.filter = "blur(4px)"; shape(g); }));
// Both notes side by side in one 512×256 texture, so each palette draws all its notes in one call (an instance picks
// its cell through the third channel of its scale: 1 the eighth, 2 the pair).
const atlasOf = (cells) => { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d");
  cells.forEach((t, i) => g.drawImage(t.image, i * 256, 0)); const T = new THREE.CanvasTexture(c); T.colorSpace = THREE.SRGBColorSpace; return T; };
const noteAtlas = atlasOf(noteTex), noteGlowAtlas = atlasOf(noteGlowTex);

// ---------- instanced quads ----------
const { PALU, NOISE, END } = K.GLSL;
const VARY = `varying vec2 vUv; varying float vA; varying float vT; varying float vS; varying float vE;`;
// A quad along its instance's z axis, turned about it to face the camera (Jana's): for things that point along a flight.
const AX_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b; vE=1.0;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); vec3 d=ax/max(L,1e-5);
  float W=length(M[0].xyz); vec3 side=normalize(cross(d,normalize(cameraPosition-c)));
  vec3 p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
// The same quad lying flat (in the plane of its axis and the horizontal): an accent that must read from above in
// whatever direction it flies, even straight away from the camera.
const FLAT_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b; vE=1.0;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); vec3 d=ax/max(L,1e-5);
  float W=length(M[0].xyz); vec3 side=normalize(cross(vec3(0.0,1.0,0.0),d));
  vec3 p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
// A quad facing the camera, turned on the screen by vS; its z scale carries one more number (vE: a ring's width).
const BB_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec2 S=vec2(length(M[0].xyz),length(M[1].xyz)); vE=length(M[2].xyz);
  vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec2 q=(uv-0.5)*S; float cs=cos(vS), sn=sin(vS); q=vec2(cs*q.x-sn*q.y,sn*q.x+cs*q.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(c+R*q.x+U*q.y,1.0); }`;
// A soft round glow with a hot heart (vT: how hot).
const GLOW_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float v=(exp(-r2*4.5)*0.65+exp(-r2*26.0)*(0.5+vT))*smoothstep(1.0,0.75,sqrt(r2))*vA;
  gl_FragColor=vec4(palCol(v*1.25+vT*0.35)*v*uGain,1.0);
  ${END}`;
// A ring of sound: a thin bright line (vE its width, in the quad's half-size) and a faint fill inside it.
// uSolid: drawn in normal blend as the palette's own colour (a status's colour must read as that colour on a pale
// floor, where additive light burns to white).
const RING_FRAG = `uniform float uGain,uSolid; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q);
  float d=(r-0.86)/max(vE,0.01); float un=0.65+0.35*noise(vec3(q*2.6,vE*40.0));
  float line=(exp(-d*d)*0.5+exp(-d*d/9.0)*0.3+exp(-d*d/36.0)*0.12)*un; float fill=smoothstep(0.86,0.2,r)*0.03;
  float v=(line+fill)*vA;
  if(uSolid>0.5){ gl_FragColor=vec4(mix(uMid,uYel,line),clamp(line*vA*uGain*1.3,0.0,1.0)); }
  else gl_FragColor=vec4(palCol(v*1.2+vT*0.4)*v*uGain,1.0);
  ${END}`;
// The note as drawn (normal blend); vT flashes it to hot.
const NOTE_FRAG = `uniform sampler2D uMap; uniform float uRemap; ${PALU} ${VARY}
void main(){ vec4 tx=texture2D(uMap,vec2((vUv.x+floor(vE+0.5)-1.0)*0.5,vUv.y)); float a=tx.a*vA; if(a<0.01) discard;
  float L=dot(tx.rgb,vec3(0.3,0.59,0.11));
  vec3 re=mix(uDark,uEdge,smoothstep(0.0,0.22,L)); re=mix(re,uMid,smoothstep(0.2,0.5,L)); re=mix(re,uCore,smoothstep(0.6,0.95,L));
  gl_FragColor=vec4(mix(mix(tx.rgb,re,uRemap),uCore,vT),a);
  ${END}`;
// uSolid (a status's notes): a soft halo of the status's colour in normal blend, since additive light of a pale
// status colour (lento's slate) burns to white on the arena's pale floor.
const NOTE_GLOW_FRAG = `uniform sampler2D uMap; uniform float uGain,uSolid; ${PALU} ${VARY} ${NOISE}
void main(){ float a=texture2D(uMap,vec2((vUv.x+floor(vE+0.5)-1.0)*0.5,vUv.y)).a*vA;
  if(uSolid>0.5) gl_FragColor=vec4(mix(uEdge,uMid,0.55+0.45*a),clamp(a*0.6*uGain,0.0,1.0));
  else gl_FragColor=vec4(palCol(a*1.1+vT*0.6)*a*uGain,1.0);
  ${END}`;
// A halo along the axis with a hot thread through it (Jana's).
const STREAK_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float halo=exp(-r2*3.2)*smoothstep(1.0,0.6,sqrt(r2)); float thread=exp(-(q.x*q.x*60.0+q.y*q.y*2.5));
  float v=(halo*0.45+thread*(0.9+vT))*vA;
  gl_FragColor=vec4(palCol(v*1.5+vT*0.4)*v*uGain,1.0);
  ${END}`;
// An accent mark, >, pointing along the axis: two strokes meeting at the tip, a hot line in a soft glow.
const CHEV_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
void main(){ vec2 q=(vUv-0.5)*2.0;
  float d=min(seg(q,vec2(-0.78,-0.62),vec2(0.0,0.62)),seg(q,vec2(0.78,-0.62),vec2(0.0,0.62)));
  float core=exp(-pow(d/0.05,2.0)), glow=exp(-pow(d/0.17,2.0))*0.45;
  float v=(core*(0.55+0.9*vT)+glow)*vA;
  gl_FragColor=vec4(palCol(v*1.3+vT*0.35)*v*uGain,1.0);
  ${END}`;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion(), _s = V(), _d = V();
function quads(vert, frag, max, { additive = true, gain = 1, order = 3, map = null, pal = PAL, remap = 0, solid = false } = {}) {
  const m = K.mat(vert, frag, { uMap: { value: map }, uRemap: { value: remap }, uSolid: { value: solid ? 1 : 0 } }, { additive: additive && !solid, side: THREE.DoubleSide, pal });
  m.uniforms.uGain.value = gain;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = order; K.hold(mesh);
  const s = {
    n: 0,
    begin() { s.n = 0; },
    // Along an axis: centre, direction, length, width.
    ax(c, dir, len, w, a = 1, t = 0, ph = 0) {
      if (s.n >= max || len < 0.005 || a < 0.004) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(c, _q, _s.set(w, 1, len));
      mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, ph); s.n++;
    },
    // Facing the camera: centre, size, alpha, heat, turn on the screen, one more number.
    bb(c, size, a = 1, t = 0, rot = 0, ex = 1) {
      if (s.n >= max || size < 0.005 || a < 0.004) return;
      _m.compose(c, _q0, _s.set(size, size, ex)); mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, rot); s.n++;
    },
    // Nothing to draw: no draw call and no upload. Only what was written is uploaded.
    end() { mesh.count = s.n; mesh.visible = s.n > 0; if (s.n) { mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; mesh.instanceMatrix.clearUpdateRanges?.(); mesh.instanceMatrix.addUpdateRange?.(0, s.n * 16); mesh.instanceColor.clearUpdateRanges?.(); mesh.instanceColor.addUpdateRange?.(0, s.n * 3); } },
  };
  return s;
}

// ---------- strips that follow a shot ----------
const STRIP_VERT = `uniform vec3 uHead,uDir; uniform float uLen,uW; varying vec2 vUv;
void main(){ vUv=uv; float u=1.0-uv.y; vec3 c=uHead-uDir*u*uLen; vec3 side=normalize(cross(uDir,normalize(cameraPosition-c)));
  gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.x-0.5)*uW,1.0); }`;
// The stave: five lines opening behind the note, each with a slow wave pinned to the path (uDist), so the lines lie
// where they were drawn instead of sliding along with the note.
const STAFF_FRAG = `uniform float uGain,uFade,uDist,uLen; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float x=(vUv.x-0.5)*2.0; float s=uDist-u*uLen;
  float open=0.35+0.65*smoothstep(0.0,0.7,u); float v=0.0;
  for(int i=0;i<5;i++){ float fi=float(i); float y0=(fi-2.0)*0.36*open; float w=0.05*sin(s*2.4+fi*1.7)*u;
    v+=exp(-pow((x-y0-w)/0.06,2.0))*(fi==2.0?1.15:0.85); }
  float along=pow(1.0-u,1.25)*smoothstep(0.0,0.06,u);
  v*=along;
  gl_FragColor=vec4(palCol(v*1.15+0.15)*v*uGain*uFade,1.0);
  ${END}`;
// A string sounding behind the shot: two strands crossing inside an envelope that is pinned at both ends, so the
// string between the shot and its tail swings as a plucked string does. No brightness change: only the strands move.
const STRING_FRAG = `uniform float uGain,uFade,uTime,uAmp,uSeed; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float x=(vUv.x-0.5)*2.0;
  float env=sin(3.14159*clamp(u,0.0,1.0)); float y=env*uAmp*cos(uTime*48.0+uSeed);
  float s1=exp(-pow((x-y)/0.07,2.0)), s2=exp(-pow((x+y)/0.07,2.0))*0.55;
  float lens=exp(-pow(x/(abs(env*uAmp)+0.12),2.0))*0.16*env;
  float v=(s1+s2+lens)*pow(1.0-u,0.7)*smoothstep(0.0,0.05,u);
  gl_FragColor=vec4(palCol(v*1.2+0.1)*v*uGain*uFade,1.0);
  ${END}`;
function strip(frag, w, gain, extra = {}, pal = PAL) {
  const m = K.timed(K.mat(STRIP_VERT, frag, { uHead: { value: V() }, uDir: { value: V(0, 0, -1) }, uLen: { value: 0.01 }, uW: { value: w }, uFade: { value: 1 }, uDist: { value: 0 }, uAmp: { value: 0.6 }, ...extra }, { side: THREE.DoubleSide, pal }));
  m.uniforms.uGain.value = gain;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 2, 32), m); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.visible = false;
  return K.hold(mesh);
}

// ---------- floor and wall: rings of sound, the stave stamped ----------
// Up to four rings travelling together (uK the first one's radius, uGap behind it), in a unit disc; uStaff stamps five
// lines across the middle (no take stamps it any more: the owner asked for no print on a wall).
const SOUND_FRAG = `uniform float uK,uA,uN,uGap,uW,uStaff,uRot,uRA,uSoft; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float v=0.0;
  float ang=atan(p.y,p.x);
  for(int i=0;i<4;i++){ float fi=float(i); if(fi>=uN) break; float rk=uK-fi*uGap; if(rk<=0.01) continue;
    float w=uW*(0.55+0.9*rk)*(1.0+fi*0.45); float d=r-rk;
    float edge=d>0.0?exp(-pow(d/(w*mix(0.45,1.1,uSoft)),2.0)):exp(-pow(d/(w*1.5),2.0))*mix(0.55,0.8,uSoft)+exp(-pow(d/(w*0.35),2.0))*mix(0.45,0.2,uSoft);
    float un=0.62+0.38*noise(vec3(cos(ang)*2.2+fi*3.1,sin(ang)*2.2,fi*1.7+uRot));
    float halo=exp(-pow(d/(w*3.5),2.0))*0.3;
    v+=(edge*0.8+halo)*un*(1.0-fi*0.3)*(1.0-0.45*rk)*smoothstep(1.0,0.8,rk); }
  float st=0.0; for(int i=0;i<5;i++){ float y0=(float(i)-2.0)*0.13; st+=exp(-pow((p.y-y0)/0.022,2.0)); }
  st*=smoothstep(0.85,0.2,abs(p.x))*smoothstep(0.45,0.25,abs(p.y))*uStaff;
  v=(v*uRA+st)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(min(v,0.8)*1.05)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;

// ---------- the engine: shots, and everything short-lived they leave ----------
// A style draws one take: cast(e, s, k), release(e, s), fly(e, s, head, d, dt), end(e, s) for s.kind "foe" | "wall" |
// "ally". The engine aims, finds where a shot ends, draws its trails back in after it ends and runs whatever lives.
function engine(style) {
  const e = { style };
  // One instanced set per kind of part and per palette; a set with nothing to draw this frame is not drawn at all.
  const glow = (pal, gain = 1.5, order = 6) => quads(BB_VERT, GLOW_FRAG, 128, { gain, order, pal });
  e.G = glow(PAL); e.GR = glow(IVORY, 1.6, 7);
  e.GS = { own: e.G, lento: glow(LENTO, 1.9), tempo: glow(TEMPO, 1.6) };
  e.RG = Object.fromEntries(Object.entries(PALS).map(([k, pal]) => [k, quads(BB_VERT, RING_FRAG, 64, { gain: k === "own" ? 1.25 : 1.0, order: 5, pal, solid: k !== "own" })]));
  e.ST = quads(AX_VERT, STREAK_FRAG, 64, { gain: 1.6, order: 4 });
  e.CH = quads(FLAT_VERT, CHEV_FRAG, 96, { gain: 1.15, order: 8 });
  // Notes: his own are drawn as painted; a status's notes take its colours (uRemap: the drawing's light mapped onto
  // the palette, dark to hot).
  e.NB = {}; e.NG = {};
  for (const [k, pal] of Object.entries(PALS)) {
    e.NB[k] = quads(BB_VERT, NOTE_FRAG, 64, { additive: false, order: 9, map: noteAtlas, pal, remap: k === "own" ? 0 : 1 });
    e.NG[k] = quads(BB_VERT, NOTE_GLOW_FRAG, 64, { gain: k === "own" ? 1.25 : 1, order: 8, map: noteGlowAtlas, pal, solid: k !== "own" });
  }
  const all = [e.G, e.GR, e.GS.lento, e.GS.tempo, ...Object.values(e.RG), e.ST, e.CH, ...Object.values(e.NB), ...Object.values(e.NG)];
  let shots = [], lives = [];
  // A pool of strips, made once.
  e.pool = (make, n) => { const items = Array.from({ length: n }, make).map((m) => ({ m, free: true }));
    return { take() { const x = items.find((i) => i.free); if (!x) return null; x.free = false; x.m.visible = true; x.m.material.uniforms.uFade.value = 1; return x.m; },
      give(m) { const x = items.find((i) => i.m === m); if (x) { x.free = true; x.m.visible = false; } } }; };
  // A pool of anything else made once and shown while in use (bands round a body, prints on a wall).
  const objects = (make, n) => { const items = Array.from({ length: n }, () => { const o = K.hold(make()); o.visible = false; return { o, free: true }; });
    return { take() { const x = items.find((i) => i.free); if (!x) return null; x.free = false; x.o.visible = true; return x; }, give(x) { x.free = true; x.o.visible = false; } }; };
  style.make?.(e);

  // Something that lives `life` seconds, drawn each frame by f(k, age, dt); `delay` before it starts.
  e.live = (life, f, delay = 0, done) => lives.push({ life, age: -delay, f, done });
  e.note = (p, size, a = 1, flash = 0, rot = 0, kind = 0, pal = "own") => { e.NG[pal].bb(p, size * 1.9, a * 0.85, flash, rot, kind + 1); e.NB[pal].bb(p, size, a, flash, rot, kind + 1); };
  // A note let go: drifting with v, slowed by drag, falling with g (negative: it rises), turning; it shrinks a little
  // and fades out softly over the second half of its life.
  const _at = V();
  e.loose = (p, v, size, life, { g = -0.5, drag = 3, spin = rand(-2.5, 2.5), kind = Math.random() < 0.5 ? 0 : 1, rot = rand(-0.4, 0.4), sway = 0, floor = false, delay = 0, alpha = 1, pal = "own" } = {}) => {
    p = p.clone(); const ph = rand(0, TAU);
    e.live(life, (k, age, dt) => { v.multiplyScalar(Math.exp(-drag * dt)); v.y -= g * dt; p.addScaledVector(v, dt);
      if (floor && p.y < size * 0.45) { p.y = size * 0.45; v.y = Math.abs(v.y) * 0.35; v.x *= 0.7; v.z *= 0.7; }
      const pop = age < 0.08 ? 0.6 + 0.5 * easeOut(age / 0.08) : 1.1 - 0.1 * Math.min(1, (age - 0.08) / 0.1), out = tail(k, 0.4);
      const sw = sway ? Math.sin(age * 5 + ph) : 0;
      e.note(_at.copy(p).setX(p.x + sw * sway), size * pop * (0.8 + 0.2 * out), alpha * out, Math.max(0, 0.6 - age * 6) * alpha, rot + spin * age + sw * 0.25, kind, pal); }, delay);
  };
  // A ring of sound in the air, facing the camera: from r0 to r1 (m) in life seconds; w its line's width in m.
  e.ring = (p, r0, r1, life, { w = 0.05, a = 0.9, hot = 0.2, delay = 0, ease = easeOut, pal = "own" } = {}) => {
    p = p.clone(); const set = e.RG[pal]; w *= 0.5 * rand(0.8, 1.2); a *= 0.62;
    e.live(life, (k) => { const r = r0 + (r1 - r0) * ease(k); set.bb(p, r * 2 / 0.86, a * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), hot, 0, w / r); }, delay);
  };
  // A glow that blooms and goes.
  e.pop = (p, size, life, { hot = 1, a = 1, rosin = false, delay = 0, pal = "own" } = {}) => {
    p = p.clone(); const set = rosin ? e.GR : e.GS[pal];
    e.live(life, (k) => set.bb(p, size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))), a * tail(k, 0) ** 1.2, hot * (1 - k)), delay);
  };
  // Rings of sound on the floor (takes B and C only; made per use, they are not the chosen take).
  // soft: 0 a sharp front and a soft tail (a shock), 1 soft on both sides (a hum).
  e.floor = (x, z, { r0 = 0.3, r1 = 1.5, n = 1, gap = 0.3, w = 0.09, dur = 0.45, a = 1.2, inward = false, staff = 0, soft = 0 } = {}) => {
    w *= 0.55 * rand(0.8, 1.2); a *= 0.62 * rand(0.85, 1.1);
    const S = Math.max(r0, r1) + (inward ? gap * n : 0) + 0.4;
    const m = K.floorMesh(SOUND_FRAG, 1, { uK: { value: 0 }, uA: { value: 0 }, uN: { value: n }, uGap: { value: (inward ? -gap : gap) / S }, uW: { value: w / S }, uStaff: { value: staff }, uRot: { value: rand(0, 9) }, uRA: { value: 1 }, uSoft: { value: soft } }, { pal: PAL });
    K.under(m, 0.16); m.position.set(x, 0.05, z); m.scale.setScalar(S);
    K.fade(m, dur, (k) => { const u = m.material.uniforms, q = easeOut(k); u.uK.value = (inward ? r1 + (r0 - r1) * q : r0 + (r1 - r0) * q) / S; u.uA.value = a * (k < 0.1 ? k / 0.1 : (1 - (k - 0.1) / 0.9) ** 1.2); });
  };
  // The print on a wall's face where a note struck (n: its outward normal): a ring that runs out in `grow` s and goes,
  // and the stave, which stays for dur. Made once (a pool of three), never per hit.
  const WALL_R = 1.5;
  const prints = objects(() => { const g = new THREE.Group();
    const m = K.floorMesh(SOUND_FRAG, 1, { uK: { value: 0 }, uA: { value: 0 }, uN: { value: 1 }, uGap: { value: 0.2 }, uW: { value: 0.05 }, uStaff: { value: 0 }, uRot: { value: 0 }, uRA: { value: 1 }, uSoft: { value: 0 } }, { pal: PAL });
    K.under(m, 0.2); m.rotation.x = Math.PI / 2; m.position.y = 0; m.scale.setScalar(WALL_R); g.add(m); g.m = m; return g; }, 3);
  e.onWall = (p, n, { r0 = 0.15, r1 = 1.1, rings = 1, gap = 0.25, w = 0.07, dur = 0.5, grow = dur, a = 1.3, staff = 0 } = {}) => {
    const x = prints.take(); if (!x) return; const g = x.o, u = g.m.material.uniforms, S = WALL_R;
    u.uN.value = rings; u.uGap.value = gap / S; u.uW.value = w / S;
    g.position.copy(p).addScaledVector(n, 0.03); g.rotation.y = Math.atan2(n.x, n.z);
    e.live(dur, (k) => { const kr = Math.min(1, (k * dur) / grow); u.uK.value = (r0 + (r1 - r0) * easeOut(kr)) / S; u.uRA.value = (1 - kr) ** 0.8;
      u.uA.value = a * (k < 0.08 ? k / 0.08 : tail(k, 0.08) ** 1.2); u.uStaff.value = staff * (k < 0.1 ? k / 0.1 : 1) * (S / 1.2); }, 0, () => prints.give(x));
  };
  // Motes only in a colour asked for (lilac, slate, lime): the small rosin specks read as yellow sparks, so there are
  // none, and no dust either.
  e.motes = (p, o) => { if (o?.col) K.P.emit(p.x, p.y, p.z, { size: 0.14, life: 0.35, drag: 3, ...o }); };
  e.dust = () => {};
  // Particles at a steady rate (per second, not per frame): the same on any screen's frame rate.
  e.stream = (life, rate, emit, delay = 0) => { let acc = 0; e.live(life, (k, age, dt) => { acc += rate * dt; while (acc >= 1) { acc -= 1; emit(k); } }, delay); };
  // A small burst of magic where a note strikes: quick lilac sparks streaking out that slow and fade and a spray of the
  // particle cloud, s its scale. Light only, no smoke.
  e.blast = (p, s = 1, away = null) => {
    for (let i = 0; i < Math.round(9 * s); i++) {
      const v = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 9) * s); if (away) v.addScaledVector(away, rand(1, 3));
      const q = p.clone(), len = rand(0.22, 0.36) * s, life = rand(0.32, 0.48), heat = rand(0.2, 0.5);
      e.live(life, (k, age, dt) => { v.multiplyScalar(Math.exp(-6 * dt)); q.addScaledVector(v, dt); e.ST.ax(q, v, len * (1 - 0.6 * k), 0.12 * s, tail(k, 0.15) ** 1.5, heat); });
    }
    K.P.emit(p.x, p.y, p.z, { n: Math.round(10 * s), spd: 7 * s, vy: 0.6, up: 0.5, col: RGB.lilac, col2: RGB.main, size: 0.13, life: 0.5, drag: 5 });
  };
  // Along a body, the time the Note moved on its buttons, in the colour of the status: a thin band of the stave round
  // it, sliding down an enemy (lento: its cooldowns weighed down) or up a friend (tempo: hurried along), with motes
  // sinking or rising along its sides. The bands are made once (three for each status), never per hit.
  const bandGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.42, 32, 1, true);
  const bands = Object.fromEntries(["lento", "tempo"].map((k) => [k, objects(() => { const b = new THREE.Mesh(bandGeo,
    K.mat(K.GLSL.LOCAL_VERT, BAND_FRAG, { uA: { value: 0 } }, { side: THREE.DoubleSide, pal: PALS[k], additive: false })); b.material.uniforms.uGain.value = 0.95; b.renderOrder = 5; return b; }, 3)]));
  e.tempo = (fig, up, life = 0.7) => {
    const key = up ? "tempo" : "lento", x = bands[key].take(), y0 = up ? 0.35 : 1.75, y1 = up ? 1.85 : 0.3;
    if (x) { const b = x.o; e.live(life, (k) => { b.position.set(fig.position.x, y0 + (y1 - y0) * easeOut(Math.min(1, k * 1.4)), fig.position.z); b.scale.set(1 - 0.12 * k, 1, 1 - 0.12 * k);
      b.material.uniforms.uA.value = (k < 0.12 ? k / 0.12 : 1) * tail(k, 0.3); }, 0, () => bands[key].give(x)); }
    const c0 = up ? RGB.tempoHot : RGB.lentoHot, c1 = up ? RGB.tempo : RGB.lento;
    e.stream(0.5, 70, () => { const a = rand(0, TAU), r = rand(0.45, 0.6);
      K.P.emit(fig.position.x + Math.cos(a) * r, up ? rand(0.2, 1.2) : rand(0.9, 1.9), fig.position.z + Math.sin(a) * r,
        { spd: 0.2, vy: up ? rand(1.6, 2.4) : rand(-1.6, -0.9), col: c0, col2: c1, size: 0.13, life: rand(0.7, 0.95), drag: 0.6, grav: up ? -0.5 : 1.2 }); });
  };
  e.shake = (fig, dur = 0.3, amp = 0.05) => { const x0 = fig.position.x; e.live(dur, (k, age) => { fig.position.x = x0 + Math.sin(age * 75) * amp * (1 - k); }, 0, () => { fig.position.x = x0; }); };

  // ---------- shots ----------
  const _head = V();
  e.fire = (o) => shots.push({ ...o, done: false, last: 0 });
  const aimAt = (s) => { const h = K.hand(s.fig, HAND_Y); return V(s.target.x - h.x, 0, s.target.z - h.z).normalize(); };
  e.aimDir = aimAt;
  e.reset = () => { for (const s of shots) for (const tr of s.trails ?? []) tr.pool.give(tr.m); shots = []; for (const l of lives) l.done?.(); lives = []; };
  // began: the caller has already begun the frame (e.beginAll) and drawn into the sets itself before stepping.
  e.beginAll = () => { for (const q of all) q.begin(); };
  e.step = (t, dt, began = false) => {
    if (!began) for (const q of all) q.begin();
    for (const s of shots) {
      if (s.done || t < s.t0) continue;
      // A shot may carry its own numbers and style (the kit's other shots: Tacet, Ritardando); the Note's by default.
      const tc = t - s.t0, st = s.style ?? style, CAST = s.cast ?? NOTE.cast;
      if (tc < CAST) { st.cast(e, s, tc / CAST, dt); continue; }
      if (!s.p0) { s.p0 = K.hand(s.fig, s.handY ?? HAND_Y); s.dir = aimAt(s); s.L = Math.min(s.range ?? NOTE.range, s.reach(s.p0, s.dir)); s.tr = s.t0 + CAST; s.trails = []; st.release(e, s); }
      const d = (t - s.tr) * (s.spd ?? NOTE.spd);
      if (s.tEnd === undefined) {
        if (d < s.L) { st.fly(e, s, _head.copy(s.p0).addScaledVector(s.dir, d), d, dt); continue; }
        s.tEnd = t; s.hit = s.p0.clone().addScaledVector(s.dir, s.L); st.end(e, s);
      }
      // Its trails drawn back into where it stopped.
      const k = (t - s.tEnd) / 0.13;
      if (k < 1) for (const tr of s.trails) { K.aim(tr.m, _head.copy(s.hit).addScaledVector(s.dir, -tr.back), s.dir, Math.min(s.L, tr.cap) * (1 - k), s.L); tr.m.material.uniforms.uFade.value = (1 - k) ** 1.3; }
      else { for (const tr of s.trails) tr.pool.give(tr.m); s.done = true; }
    }
    shots = shots.filter((s) => !s.done);
    for (let i = lives.length - 1; i >= 0; i--) {
      const l = lives[i]; l.age += dt; if (l.age < 0) continue;
      const k = l.age / l.life; if (k >= 1) { l.done?.(); lives.splice(i, 1); continue; }
      l.f(k, l.age, dt);
    }
    for (const q of all) q.end();
  };
  // A trail on a shot: drawn by the style in flight, drawn back in by the engine when the shot ends.
  e.trail = (s, pool, cap, back = 0) => { const m = pool.take(); if (m) s.trails.push({ m, pool, cap, back }); return m; };
  return e;
}

// ---------- the stage: a wall, the enemy, a friend ----------
const WALL = { at: V(-3.9, 0, -0.5), w: 3.0, h: 2.3, d: 0.9 };
const FOE_AT = V(1.1, 0, -2.1), ALLY_AT = V(4.3, 0, 1.6);
let wall = null;
const makeWall = () => {
  wall = K.hold(new THREE.Mesh(K.blockGeo(WALL.w, WALL.h, WALL.d, 2), K.stdMat("#a8957a")));
  wall.position.set(WALL.at.x, WALL.h / 2, WALL.at.z);
  wall.rotation.y = Math.atan2(K.HOME.x - WALL.at.x, K.HOME.z - WALL.at.z);
};
const wallNormal = () => V(Math.sin(wall.rotation.y), 0, Math.cos(wall.rotation.y));
// Where a shot from p along dir meets the wall's face (its local +z faces the hero).
const wallReach = (p, dir) => {
  const a = -wall.rotation.y, c = Math.cos(a), s = Math.sin(a);
  const lx = (p.x - WALL.at.x) * c + (p.z - WALL.at.z) * s, lz = -(p.x - WALL.at.x) * s + (p.z - WALL.at.z) * c;
  const dx = dir.x * c + dir.z * s, dz = -dir.x * s + dir.z * c;
  const t1 = (WALL.w / 2 - lx) / dx, t2 = (-WALL.w / 2 - lx) / dx, t3 = (WALL.d / 2 - lz) / dz, t4 = (-WALL.d / 2 - lz) / dz;
  return Math.max(Math.min(t1, t2), Math.min(t3, t4)) - 0.05;
};
const figReach = (fig) => (p, dir) => { const x = fig.position.x - p.x, z = fig.position.z - p.z; return x * dir.x + z * dir.z - NOTE.hitR; };
const place = () => {
  K.foe.position.copy(FOE_AT); K.ally.visible = true; K.ally.position.copy(ALLY_AT); K.ally.bodyMat.color.set("#8a9a9a");
  K.face(K.foe, K.HOME); K.face(K.ally, K.HOME); K.face(K.hero, FOE_AT);
};
const chest = (fig) => fig.position.clone().setY(1.15);
// The loop: a Note at the enemy, one at the wall, one at a friend.
const SHOTS = [{ t0: 0.1, kind: "foe" }, { t0: 1.0, kind: "wall" }, { t0: 1.9, kind: "ally" }];
const LOOP = 2.85;
const fireAll = (e, ev) => {
  for (const o of SHOTS) if (ev(o.t0)) {
    const target = o.kind === "foe" ? K.foe.position.clone() : o.kind === "ally" ? K.ally.position.clone() : V(WALL.at.x, 0, WALL.at.z);
    K.face(K.hero, target);
    const reach = o.kind === "wall" ? wallReach : figReach(o.kind === "foe" ? K.foe : K.ally);
    e.fire({ fig: K.hero, target, t0: o.t0, kind: o.kind, reach });
  }
};

// ======================================================================================================
// Take A: «Восьмая». The Note is a note: an eighth in his chitin, the stave opening behind it.
// ======================================================================================================
// The stave as a band round a body: five thin lines, brighter at the edges the eye sees through (the band's rim).
// Normal blend, in the status's own colour: on a pale floor additive light of a status colour burns to white.
const BAND_FRAG = `uniform float uA,uGain; ${PALU} varying vec3 vL; varying vec2 vUv; ${NOISE}
void main(){ float y=vUv.y; float v=0.0;
  for(int i=0;i<5;i++){ v+=exp(-pow((y-0.1-0.2*float(i))/0.038,2.0)); }
  v*=smoothstep(0.0,0.08,y)*smoothstep(1.0,0.92,y)*uA;
  gl_FragColor=vec4(mix(uMid,uYel,0.35),clamp(v*uGain,0.0,1.0));
  ${END}`;
const eighth = {
  make(e) { e.staff = e.pool(() => strip(STAFF_FRAG, 0.62, 1.25), 4); e.halo = e.pool(() => strip(STREAK_STRIP, 0.5, 0.9), 4); },
  cast(e, s, k, dt) {
    const h = K.hand(s.fig, HAND_Y), ee = easeOut(k);
    e.note(h.clone().addScaledVector(UP, 0.18 * (1 - ee)), 0.78 * (0.35 + 0.65 * ee), Math.min(1, k * 3), 0.5 * (1 - ee), -0.25 * ee);
    e.G.bb(h, 1.3 * ee, 0.5, 0.2);
    // Motes drawn into the hand, 36 a second.
    s.acc = (s.acc ?? 0) + 36 * dt;
    while (s.acc >= 1) { s.acc -= 1; const o = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.6, 0.9)), at = h.clone().add(o), v = o.multiplyScalar(-1 / 0.2), L = v.length();
      e.motes(at, { spd: L, dx: v.x / L, dz: v.z / L, cone: 0, vy: v.y, life: 0.2, drag: 0 }); }
  },
  release(e, s) {
    e.trail(s, e.staff, 2.8, 0.12); e.trail(s, e.halo, 2.0, 0);
    e.pop(s.p0, 1.3, 0.2, { rosin: true, a: 0.85 }); e.ring(s.p0, 0.12, 0.45, 0.2, { w: 0.035, a: 0.7 });
    const side = V(s.dir.z, 0, -s.dir.x);
    for (const sg of [-1, 1]) e.loose(s.p0, side.clone().multiplyScalar(sg * rand(1.5, 2.2)).addScaledVector(s.dir, -0.8).add(V(0, 1.2, 0)), rand(0.15, 0.26), 0.8, { g: -0.2, alpha: rand(0.4, 0.6) });
    e.motes(s.p0, { n: 14, spd: 7, dx: s.dir.x, dz: s.dir.z, cone: 0.4, vy: 0.4, life: 0.45 });
    // Dust of rosin shaken off the Fork as it is thrust out: it drifts down.
    e.motes(s.p0, { n: 12, spd: 2.2, dx: s.dir.x, dz: s.dir.z, cone: 1.2, vy: 0.6, up: 0.3, size: 0.1, life: 0.9, drag: 2, grav: 2.5, jit: 0.3 });
  },
  fly(e, s, head, d) {
    const bob = 0.05 * Math.sin(d * 2.6), rot = -0.2 + 0.2 * Math.sin(d * 1.9);
    e.note(_p.copy(head).addScaledVector(UP, bob), 0.8, 1, 0, rot, 0);
    e.G.bb(head, 1.6, 0.45, 0.15);
    const [st, ha] = s.trails;
    if (st) K.aim(st.m, _p.copy(head).addScaledVector(s.dir, -0.12), s.dir, Math.min(d, st.cap), d);
    if (ha) K.aim(ha.m, head, s.dir, Math.min(d, ha.cap), d);
    while (s.last + 1.5 < d) { s.last += 1.5; e.loose(s.p0.clone().addScaledVector(s.dir, s.last).add(V(0, rand(0, 0.2), 0)), V(rand(-0.5, 0.5), rand(0.8, 1.3), rand(-0.5, 0.5)), rand(0.14, 0.27), 0.9, { g: -0.3, sway: 0.15, alpha: rand(0.35, 0.55) }); }
  },
  end(e, s) {
    const h = s.hit, dir = s.dir;
    if (s.kind === "foe") {
      // His own light where it strikes; what stays round the enemy is lento's.
      e.pop(h, 1.6, 0.22, { rosin: true, a: 0.85 }); e.pop(h, 2.3, 0.4, { hot: 0, a: 0.35, pal: "lento" });
      e.ring(h, 0.2, 1.15, 0.2, { w: 0.06, a: 0.95, pal: "lento" });
      e.blast(h, 1, dir);
      e.tempo(K.foe, false);
      for (let i = 0; i < 7; i++) {
        const v = V(rand(-1, 1), rand(0.4, 1.3), rand(-1, 1)).normalize().multiplyScalar(rand(2.6, 4.6)).addScaledVector(dir, rand(0.5, 2));
        e.loose(h, v, rand(0.3, 0.44), rand(0.9, 1.15), { g: -0.5, drag: 3.6, pal: "lento" });
      }
      e.motes(h, { n: 16, spd: 6, vy: 1, up: 0.6, life: 0.6, grav: 2 });
      K.hop(0.12);
    } else if (s.kind === "wall") {
      const n = wallNormal();
      e.pop(h, 1.8, 0.22, { rosin: true });
      e.onWall(h, n, { r0: 0.2, r1: 1.0, rings: 1, dur: 0.45, grow: 0.3 });
      e.blast(h, 0.8, n);
      for (let i = 0; i < 4; i++) {
        const v = n.clone().multiplyScalar(rand(1.8, 3.2)).add(V(rand(-1.2, 1.2), rand(1.4, 2.6), rand(-1.2, 1.2)));
        e.loose(h, v, rand(0.28, 0.38), rand(1.05, 1.3), { g: 7, drag: 1.2, floor: true, spin: rand(-6, 6) });
      }
      e.motes(h, { n: 10, spd: 5, dx: n.x, dz: n.z, cone: 0.8, vy: 1, life: 0.55, grav: 4 }); e.dust(h, 8);
    } else {
      const c = chest(K.ally);
      e.pop(c, 1.6, 0.45, { hot: 0.1, a: 0.6, pal: "tempo" });
      e.ring(c, 0.95, 0.2, 0.22, { w: 0.05, a: 0.8, pal: "tempo" });
      e.tempo(K.ally, true);
      for (let i = 0; i < 3; i++) e.loose(c.clone().add(V((i - 1) * 0.35, 0.3 + i * 0.12, 0)), V((i - 1) * 0.25, 1.5, 0), 0.32, 1.25, { g: 0, drag: 1.2, spin: 0, rot: -0.15, sway: 0.12, delay: i * 0.07, pal: "tempo" });
    }
  },
};
const _p = V();
// A soft violet halo strip under a trail (a beam with a wide glow, no noise).
const STREAK_STRIP = `uniform float uGain,uFade; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float a=abs(vUv.x-0.5)*2.0;
  float v=exp(-a*a*3.5)*pow(1.0-u,1.6)*smoothstep(0.0,0.08,u)*0.55;
  gl_FragColor=vec4(palCol(v*1.2)*v*uGain*uFade,1.0);
  ${END}`;

// ======================================================================================================
// Take B: «Камертон». The Note is a sound: a rosin core that rings, a string sounding behind it, rings of sound left
// in the air that open behind it as a wake (the faster it flies, the narrower the wake).
// ======================================================================================================
const fork = {
  make(e) { e.str = e.pool(() => strip(STRING_FRAG, 0.55, 1.35, { uAmp: { value: 0.65 } }), 4); },
  cast(e, s, k) {
    const h = K.hand(s.fig, HAND_Y), ee = easeOut(k);
    s.cn = s.cn ?? 0;
    if (k >= s.cn * 0.28) { s.cn++; e.ring(h, 0.7, 0.1, 0.2, { w: 0.035, a: 0.35 + 0.12 * s.cn, hot: 0, ease: (x) => x * x }); }
    e.GR.bb(h, 0.25 + 0.45 * ee, 0.9, 0.6 * ee); e.G.bb(h, 1.1 * ee, 0.45, 0.1);
  },
  release(e, s) {
    e.trail(s, e.str, 3.4, 0);
    e.pop(s.p0, 1.6, 0.16, { rosin: true });
    e.ring(s.p0, 0.12, 0.75, 0.22, { w: 0.04, a: 0.7 }); e.ring(s.p0, 0.12, 0.55, 0.2, { w: 0.03, a: 0.45, delay: 0.06 });
    e.motes(s.p0, { n: 8, spd: 6, dx: s.dir.x, dz: s.dir.z, cone: 0.5, vy: 0.4, life: 0.2 });
  },
  fly(e, s, head, d) {
    e.GR.bb(head, 0.5, 1, 1); e.G.bb(head, 1.35, 0.55, 0.25);
    e.ST.ax(head.clone().addScaledVector(s.dir, -0.45), s.dir, 1.5, 0.45, 0.85, 0.4);
    const [str] = s.trails; if (str) K.aim(str.m, head, s.dir, Math.min(d, str.cap), d);
    while (s.last + 0.9 < d) { s.last += 0.9; e.ring(s.p0.clone().addScaledVector(s.dir, s.last), 0.16, 0.7, 0.3, { w: 0.028, a: 0.42, hot: 0 }); }
  },
  end(e, s) {
    const h = s.hit, dir = s.dir;
    if (s.kind === "foe") {
      const f = K.foe.position, c = chest(K.foe);
      e.pop(h, 1.5, 0.18, { rosin: true, a: 0.85 });
      for (let i = 0; i < 3; i++) e.ring(c, 0.25, 1.2, 0.32, { w: 0.05 - i * 0.01, a: 0.85 - i * 0.2, delay: i * 0.07, hot: 0.3 - i * 0.1 });
      e.floor(f.x, f.z, { r0: 0.4, r1: 1.9, n: 3, gap: 0.32, dur: 0.55 });
      e.shake(K.foe, 0.3, 0.06);
      e.motes(h, { n: 10, spd: 5, vy: 1, up: 0.5, life: 0.3, grav: 2 });
    } else if (s.kind === "wall") {
      const n = wallNormal();
      e.pop(h, 1.6, 0.16, { rosin: true });
      e.onWall(h, n, { r0: 0.15, r1: 1.15, rings: 3, gap: 0.28, dur: 0.55 });
      // The echo: rings coming back off the wall, fainter each time.
      for (let i = 1; i <= 2; i++) e.ring(h.clone().addScaledVector(n, 0.7 * i), 0.2, 0.9 - 0.15 * i, 0.3, { w: 0.04, a: 0.7 - 0.22 * i, delay: 0.06 * i, hot: 0 });
      e.dust(h, 8);
    } else {
      const c = chest(K.ally), a = K.ally.position;
      for (let i = 0; i < 3; i++) e.ring(c, 1.1, 0.2, 0.26, { w: 0.04, a: 0.6, delay: i * 0.07, hot: 0, ease: (x) => x * (2 - x) });
      e.floor(a.x, a.z, { r0: 0.35, r1: 1.4, n: 2, gap: 0.3, inward: true, dur: 0.45, a: 1.0 });
      const p = c.clone(); e.live(0.5, (k, age, dt) => { p.y += 1.4 * dt; e.GR.bb(p, 0.7 * (1 - k), 0.8 * (1 - k), 0.4); e.G.bb(p, 1.4, 0.4 * (1 - k), 0); }, 0.12);
    }
  },
};

// ======================================================================================================
// Take C: «Акцент». The Note is speed: an accent mark (>) with two after it, a white-hot tracer, and staccato dots
// left on its path in time. The wind-up counts it in (three ticks).
// ======================================================================================================
const accent = {
  make(e) { e.beam = e.pool(() => strip(BEAM_STRIP, 0.13, 2.2, {}, ROSIN), 4); e.halo = e.pool(() => strip(STREAK_STRIP, 0.55, 1.0), 4); },
  cast(e, s, k) {
    const h = K.hand(s.fig, HAND_Y), dir = e.aimDir(s), ee = easeOut(k);
    s.cn = s.cn ?? 0;
    if (k >= s.cn * 0.33) { s.cn++; e.ring(h, 0.1, 0.42, 0.14, { w: 0.035, a: 0.35 + 0.25 * s.cn, hot: 0.2 * s.cn }); e.pop(h, 0.5 + 0.15 * s.cn, 0.1, { rosin: true }); }
    e.CH.ax(h.clone().addScaledVector(dir, 0.15), dir, 0.5 * ee, 0.62 * ee, Math.min(1, k * 2), ee);
  },
  release(e, s) {
    e.trail(s, e.beam, 3.0, 0.15); e.trail(s, e.halo, 2.2, 0);
    e.pop(s.p0, 1.2, 0.14, { rosin: true, a: 0.85 }); e.ring(s.p0, 0.1, 0.4, 0.14, { w: 0.03, a: 0.7 });
    e.motes(s.p0, { n: 10, spd: 9, dx: s.dir.x, dz: s.dir.z, cone: 0.25, vy: 0.3, life: 0.2 });
  },
  fly(e, s, head, d) {
    const tip = head;
    e.CH.ax(tip, s.dir, 0.6, 0.85, 1, 1);
    if (d > 0.75) e.CH.ax(tip.clone().addScaledVector(s.dir, -0.75), s.dir, 0.5, 0.66, 0.6, 0.2);
    if (d > 1.45) e.CH.ax(tip.clone().addScaledVector(s.dir, -1.45), s.dir, 0.42, 0.5, 0.35, 0);
    e.G.bb(head, 1.2, 0.35, 0.2);
    const [bm, ha] = s.trails;
    if (bm) K.aim(bm.m, head.clone().addScaledVector(s.dir, -0.15), s.dir, Math.min(d, bm.cap), d);
    if (ha) K.aim(ha.m, head, s.dir, Math.min(d, ha.cap), d);
    // Staccato: a dot left every 1.1 m, at the beat.
    while (s.last + 1.1 < d) { s.last += 1.1; const p = s.p0.clone().addScaledVector(s.dir, s.last);
      e.live(0.45, (k) => { e.GR.bb(p, 0.34 * (k < 0.15 ? 0.7 + 2 * k : 1 - 0.35 * (k - 0.15)), (1 - k) ** 1.2, 1 - k); }); }
  },
  end(e, s) {
    const h = s.hit, dir = s.dir;
    const chev = (from, i, f) => { const p = from.clone(); e.live(f.life, (k, age, dt) => f.draw(p, k, age, dt, i)); };
    if (s.kind === "foe") {
      const f = K.foe.position;
      e.pop(h, 1.6, 0.16, { rosin: true, a: 0.9 }); e.pop(h, 2.2, 0.25, { hot: 0, a: 0.3 });
      e.ring(h, 0.2, 1.3, 0.24, { w: 0.08, a: 1, hot: 0.5 });
      // The accents go on through the enemy and out the back, slowing.
      for (let i = 0; i < 3; i++) { let v = 16 - i * 2;
        chev(h.clone().addScaledVector(dir, -0.42 * i), i, { life: 0.24, draw: (p, k, age, dt) => { v *= Math.exp(-7 * dt); p.addScaledVector(dir, v * dt);
          e.CH.ax(p, dir, (0.55 - 0.08 * i) * (1 - 0.4 * k), (0.78 - 0.12 * i) * (1 + 0.6 * k), (1 - k) ** 1.3 * (1 - 0.25 * i), 1 - k); } }); }
      e.motes(h, { n: 16, spd: 9, dx: dir.x, dz: dir.z, cone: 0.55, vy: 0.8, up: 0.4, life: 0.3, grav: 2 });
      e.floor(f.x, f.z, { r0: 0.4, r1: 1.6, n: 1, dur: 0.4 });
      K.hop(0.14);
    } else if (s.kind === "wall") {
      const n = wallNormal();
      e.pop(h, 1.7, 0.16, { rosin: true });
      e.onWall(h, n, { r0: 0.1, r1: 0.9, rings: 1, w: 0.09, dur: 0.45 });
      // The accents pile into the wall: closing up, squashed flat against it.
      for (let i = 0; i < 3; i++) chev(h, i, { life: 0.2, draw: (p, k) => { const q = easeOut(Math.min(1, k * 1.6));
        e.CH.ax(p.clone().addScaledVector(dir, -(0.05 + 0.42 * i) * (1 - q) - 0.06 * i), dir, (0.55 - 0.08 * i) * (1 - 0.6 * q), (0.78 - 0.1 * i) * (1 + 0.5 * q), (1 - k) * (1 - 0.25 * i), 1 - k); } });
      const r = dir.clone().addScaledVector(n, -2 * dir.dot(n));
      e.motes(h, { n: 14, spd: 8, dx: r.x, dz: r.z, cone: 0.7, vy: 1.2, life: 0.28, grav: 4 }); e.dust(h, 8);
    } else {
      const c = chest(K.ally), a = K.ally.position;
      e.pop(c, 1.4, 0.3, { hot: 0.1, a: 0.5 });
      // The accents fold round the friend and sink in.
      for (let i = 0; i < 3; i++) { const a0 = Math.atan2(h.x - c.x, h.z - c.z) + (i * TAU) / 3;
        chev(c, i, { life: 0.38, draw: (p, k) => { const ang = a0 + k * 4.5, R = 0.85 - 0.6 * easeOut(k), q = V(Math.sin(ang), 0, Math.cos(ang));
          e.CH.ax(c.clone().addScaledVector(q, R).add(V(0, 0.15 * Math.sin(k * 3 + i), 0)), V(Math.cos(ang), 0, -Math.sin(ang)), 0.42 * (1 - 0.4 * k), 0.5 * (1 - 0.4 * k), (k < 0.15 ? k / 0.15 : 1) * (1 - k) ** 1.1, 0.3); } }); }
      e.floor(a.x, a.z, { r0: 0.35, r1: 1.3, inward: true, dur: 0.4, a: 1.0 });
    }
  },
};
// A white-hot line, clean, fading to its tail (core.js's beam, kept here so it can be pooled).
const BEAM_STRIP = `uniform float uGain,uFade; ${PALU} varying vec2 vUv; ${NOISE}
void main(){ float u=1.0-vUv.y; float a=abs(vUv.x-0.5)*2.0;
  float core=exp(-a*a*18.0), halo=exp(-a*a*3.0)*0.45; float along=pow(1.0-u,1.4)*smoothstep(0.0,0.04,u);
  float v=(core*1.6+halo)*along;
  gl_FragColor=vec4(palCol(v*1.35)*v*uGain*uFade,1.0);
  ${END}`;

// ---------- the takes ----------
const NOW = "Сейчас в игре: общее ядро снаряда (projectileCore) — канифольно-светлая точка в фиолетовом ореоле, общее попадание частицами; звуки чужие.";
const TIME = "Замах 0,3 с (движение ×0,1) · 30 м/с · 11 м · r 0,4 м · кд 0,25 с · 10 урона и +0,25 с к кулдаунам врага; в союзника: останавливается, −0,25 с с его кулдаунов.";
const take = (style, o) => (() => {
  let e;
  return {
    how: "code", slot: "ЛКМ", key: "ЛКМ · Note · вариант " + o.letter, loop: LOOP, time: TIME, now: NOW,
    cam: { pos: [0.3, 7.4, 8.9], look: [0.1, 0.7, -0.2] },
    ...o,
    init() { makeWall(); place(); e = engine(style); },
    restart() { e.reset(); place(); },
    frame(t, dt, ev) { fireAll(e, ev); e.step(t, dt); },
  };
})();

// The rest of his kit (trill_kit.js) is built from the same parts.
K.trillLib = { quads, strip, engine, tail, chest, wallNormal, makeWall, VARY, AX_VERT, FLAT_VERT, BB_VERT, GLOW_FRAG, RING_FRAG, NOTE_FRAG, NOTE_GLOW_FRAG,
  STREAK_FRAG, CHEV_FRAG, STRIP_VERT, STAFF_FRAG, STREAK_STRIP, BEAM_STRIP, SOUND_FRAG, BAND_FRAG, SHAPES, tinted,
  PAL, ROSIN, LENTO, TEMPO, PALS, RGB, BODY, NOTE, HAND_Y, eighth };

K.kit("trill", {
  name: "Trill", body: BODY, pal: PAL,
  note: "Язык Трилла утверждён по варианту A: музыка, сыгранная быстро. Ноты (восьмая и пара) из глянцевого чёрно-фиолетового хитина с канифольным светом, нотный стан, кольца звука, маленькие взрывы магии. Его цвета: фиолетовый #9b5cff, глубокий #4a22a8, сирень #d9c4ff, тёплая слоновая кость #fff6ea; канифоль #f3e2a8 → розовое золото #c98f6b для горячих ядер и искр. Рядом с холодным фиолетовым Джаны его фиолетовый тёплый, формы круглые и ритмичные. То, что он делает с кулдаунами, рисуется цветом статуса: время добавлено врагу — lento #5c7a99, время снято с союзника — tempo #b06bff (обычное смешивание: аддитивный бледный цвет на светлом полу выгорает в белый). На полу под телом ничего; всё гаснет плавно. Варианты B и C оставлены для сравнения.",
  takes: {
    eighth: take(eighth, {
      letter: "A", name: "Note · A «Восьмая» (утверждён)", short: "A · Восьмая",
      neu: "Утверждён (стиль и палитра всего кита). Замах: в руке из искр собирается восьмая (глянцевый чёрно-фиолетовый хитин, канифольный свет по краю). Выпуск: вспышка канифоли, тонкое кольцо, две полупрозрачные ноты отлетают назад, вниз осыпается канифольная пыль. Полёт: восьмая покачивается, за ней раскрывается нотный стан; каждые 1,5 м слетает маленькая полупрозрачная нота случайного размера и всплывает. Враг: вспышка канифоли, быстрое кольцо (0,2 с) и мини-взрыв магии; кольцо, ноты, полоса стана по телу (вниз) и оседающие искры в цвете lento (#5c7a99): его кулдауны отяжелели на 0,25 с. Стена: по камню расходится мягкое кольцо звука (0,3 с), отпечатка стана нет, мини-взрыв, ноты отскакивают и падают. Союзник: кольцо, полоса стана по телу (вверх), искры и три ноты в цвете tempo (#b06bff): его кулдауны ускорены. Кругов на полу нет. Всё гаснет плавно, жизни нот и частиц на 0,2–0,4 с дольше.",
      parts: "Ноты: два рисунка (♪, ♫) на холсте 256², инстанс-билборды (тело — обычное смешивание, свечение — аддитивное). Стан: полоса-шейдер на выстрел. Кольца: инстанс-билборды и пол/стена с тёмной подложкой.",
      cost: "Лёгкий: каждая часть одного вида и цвета — один инстанс-вызов (пустые не рисуются); обе ноты в одном атласе 512×256; полосы, отпечатки на стене и следы — в пулах, создаются один раз; частицы — в общем облаке, с постоянной скоростью в секунду. На попадание не создаётся ни одного меша, материала или текстуры: в превью 13 программ, 31 геометрия и 3 текстуры держатся неизменными круг за кругом.",
      summary: "Летит сама нота ♪, за ней раскрывается нотный стан; попадание рассыпает ноты",
    }),
    fork: take(fork, {
      letter: "B", name: "Note · B «Камертон»", short: "B · Камертон",
      neu: "Нота — это звук. Замах: кольца звука сходятся в руку всё чаще, ядро канифоли разгорается. Выпуск: два кольца расходятся от руки. Полёт: горячее канифольное ядро в фиолетовом ореоле; за ним звучит струна — две нити, закреплённые на обоих концах, колеблются, как защипнутая; каждые 0,55 м в воздухе остаётся кольцо звука и расходится — позади получается кильватер-«конус» (чем быстрее, тем уже). Враг: три кольца расходятся от груди одно за другим, три кольца по полу, враг дрожит 0,3 с, как от звука. Стена: три кольца расходятся по камню, эхо — два бледнеющих кольца отлетают от стены назад. Союзник: кольца сходятся в него (звук принят), свет поднимается вверх.",
      parts: "Ядро и ореол: инстанс-билборды; вытянутый ореол по оси; струна: полоса-шейдер (меняется только положение нитей, не яркость); кольца-билборды; пол/стена с тёмной подложкой.",
      cost: "Лёгкий: те же инстанс-вызовы, 1 полоса на выстрел, ~20 колец в полёте одновременно (один вызов).",
      summary: "Летит звук: ядро, звучащая струна, кольца-кильватер; попадание — волны и дрожь",
    }),
    accent: take(accent, {
      letter: "C", name: "Note · C «Акцент»", short: "C · Акцент",
      neu: "Нота — это скорость. Замах — отсчёт: три тика (кольцо и вспышка у руки, всё ярче — «раз-два-три»), между ними из света собирается знак акцента ›. Выпуск: вспышка канифоли и тонкое кольцо. Полёт: три акцента подряд (›››, передний раскалён), белая канифольная трассирующая линия 3 м в фиолетовом ореоле, и стаккато — каждые 1,1 м на пути остаётся точка и гаснет, в ритм. Враг: акценты проходят сквозь него и тормозят за спиной, вспышка и толстое кольцо «sforzando», искры вперёд по выстрелу, подпрыгивание. Стена: акценты влетают в камень, сжимаются и сплющиваются о него, искры отражаются, пыль. Союзник: акценты облетают его по кругу, сужаясь, и уходят внутрь.",
      parts: "Акценты: инстанс-квады вдоль оси (шейдер ›); трасса и ореол: 2 полосы на выстрел; точки и вспышки: билборды.",
      cost: "Лёгкий: те же инстанс-вызовы, 2 полосы на выстрел, ~10 точек на путь.",
      summary: "Летит акцент ›››: трасса, точки-стаккато; попадание — акценты насквозь",
    }),
  },
});
})();
