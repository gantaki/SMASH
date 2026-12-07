// Trill: royal violet velvet, ivory cream, glossy black chitin, rose gold (ART_STYLE.md §3); his Note flies with a
// rosin core in a violet glow (content: trill.ts, visual.core #f3e2a8, glow #9b5cff). His effects are music played
// fast: notes, the stave, sound rings, accents. Beside Jana's cold violet and chrome his violet is warm: the hot tone
// is rosin and ivory, never her blue-white, and his shapes are round and rhythmic where hers are diamonds and glints.
//
// Three takes of the Note (LMB) for the owner to choose from. Each plays three shots on a loop, as the button is used:
// at the enemy (a hit), at a stone wall (a shot that stops on something solid) and at a friend (the Note stops on an
// ally and takes time off their cooldowns: the same shot read as a gift, not a blow).
(() => {
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const ZZ = V(0, 0, 1), UP = V(0, 1, 0);
const BODY = "#4b2f7a";
const PAL = { hot: "#fff6ea", yel: "#d9c4ff", main: "#9b5cff", deep: "#4a22a8", dark: "#140a26" };
// The rosin of his bow and the rose gold of his metal: the hot cores and the sparks.
const ROSIN = { hot: "#fffaf0", main: "#f3e2a8", deep: "#c98f6b", dark: "#2a1a10" };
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
const RING_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q);
  float line=exp(-pow((r-0.86)/max(vE,0.01),2.0)); float fill=smoothstep(0.86,0.2,r)*0.08;
  float v=(line+fill)*vA;
  gl_FragColor=vec4(palCol(v*1.2+vT*0.4)*v*uGain,1.0);
  ${END}`;
// The note as drawn (normal blend); vT flashes it to hot.
const NOTE_FRAG = `uniform sampler2D uMap; ${PALU} ${VARY}
void main(){ vec4 tx=texture2D(uMap,vUv); float a=tx.a*vA; if(a<0.01) discard;
  gl_FragColor=vec4(mix(tx.rgb,uCore,vT),a);
  ${END}`;
const NOTE_GLOW_FRAG = `uniform sampler2D uMap; uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ float a=texture2D(uMap,vUv).a*vA;
  gl_FragColor=vec4(palCol(a*1.1+vT*0.6)*a*uGain,1.0);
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
function quads(vert, frag, max, { additive = true, gain = 1, order = 3, map = null, pal = PAL } = {}) {
  const m = K.mat(vert, frag, { uMap: { value: map } }, { additive, side: THREE.DoubleSide, pal });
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
    end() { mesh.count = s.n; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; },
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
// lines across the middle (on a wall: the stave printed where the note struck).
const SOUND_FRAG = `uniform float uK,uA,uN,uGap,uW,uStaff,uRot,uRA; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float v=0.0;
  for(int i=0;i<4;i++){ float fi=float(i); if(fi>=uN) break; float rk=uK-fi*uGap; if(rk<=0.01) continue;
    v+=exp(-pow((r-rk)/uW,2.0))*(1.0-fi*0.22)*smoothstep(1.0,0.8,rk); }
  float st=0.0; for(int i=0;i<5;i++){ float y0=(float(i)-2.0)*0.13; st+=exp(-pow((p.y-y0)/0.022,2.0)); }
  st*=smoothstep(0.85,0.2,abs(p.x))*smoothstep(0.45,0.25,abs(p.y))*uStaff;
  v=(v*uRA+st)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.2)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;

// ---------- the engine: shots, and everything short-lived they leave ----------
// A style draws one take: cast(e, s, k), release(e, s), fly(e, s, head, d, dt), end(e, s) for s.kind "foe" | "wall" |
// "ally". The engine aims, finds where a shot ends, draws its trails back in after it ends and runs whatever lives.
function engine(style) {
  const e = { style };
  e.G = quads(BB_VERT, GLOW_FRAG, 256, { gain: 1.5, order: 6 });
  e.GR = quads(BB_VERT, GLOW_FRAG, 128, { gain: 1.6, order: 7, pal: ROSIN });
  e.RG = quads(BB_VERT, RING_FRAG, 128, { gain: 1.4, order: 5 });
  e.ST = quads(AX_VERT, STREAK_FRAG, 64, { gain: 1.6, order: 4 });
  e.CH = quads(FLAT_VERT, CHEV_FRAG, 96, { gain: 1.15, order: 8 });
  e.NB = [0, 1].map((i) => quads(BB_VERT, NOTE_FRAG, 64, { additive: false, order: 9, map: noteTex[i] }));
  e.NG = [0, 1].map((i) => quads(BB_VERT, NOTE_GLOW_FRAG, 64, { gain: 1.25, order: 8, map: noteGlowTex[i] }));
  const all = [e.G, e.GR, e.RG, e.ST, e.CH, ...e.NB, ...e.NG];
  let shots = [], lives = [];
  // A pool of strips, made once.
  e.pool = (make, n) => { const items = Array.from({ length: n }, make).map((m) => ({ m, free: true }));
    return { take() { const x = items.find((i) => i.free); if (!x) return null; x.free = false; x.m.visible = true; x.m.material.uniforms.uFade.value = 1; return x.m; },
      give(m) { const x = items.find((i) => i.m === m); if (x) { x.free = true; x.m.visible = false; } } }; };
  style.make?.(e);

  // Something that lives `life` seconds, drawn each frame by f(k, age, dt); `delay` before it starts.
  e.live = (life, f, delay = 0, done) => lives.push({ life, age: -delay, f, done });
  e.note = (p, size, a = 1, flash = 0, rot = 0, kind = 0) => { e.NG[kind].bb(p, size * 1.9, a * 0.85, flash, rot); e.NB[kind].bb(p, size, a, flash, rot); };
  // A note let go: drifting with v, slowed by drag, falling with g (negative: it rises), turning, fading at its end.
  e.loose = (p, v, size, life, { g = -0.5, drag = 3, spin = rand(-2.5, 2.5), kind = Math.random() < 0.5 ? 0 : 1, rot = rand(-0.4, 0.4), sway = 0, floor = false, delay = 0, alpha = 1 } = {}) => {
    p = p.clone(); const ph = rand(0, TAU);
    e.live(life, (k, age, dt) => { v.multiplyScalar(Math.exp(-drag * dt)); v.y -= g * dt; p.addScaledVector(v, dt);
      if (floor && p.y < size * 0.45) { p.y = size * 0.45; v.y = Math.abs(v.y) * 0.35; v.x *= 0.7; v.z *= 0.7; }
      const pop = age < 0.08 ? 0.6 + 0.5 * easeOut(age / 0.08) : 1.1 - 0.1 * Math.min(1, (age - 0.08) / 0.1);
      const at = sway ? p.clone().add(V(Math.sin(age * 5 + ph) * sway, 0, 0)) : p;
      e.note(at, size * pop, alpha * (k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35), Math.max(0, 0.6 - age * 6) * alpha, rot + spin * age + (sway ? Math.sin(age * 5 + ph) * 0.25 : 0), kind); }, delay);
  };
  // A ring of sound in the air, facing the camera: from r0 to r1 (m) in life seconds; w its line's width in m.
  e.ring = (p, r0, r1, life, { w = 0.05, a = 0.9, hot = 0.2, delay = 0, ease = easeOut } = {}) => {
    p = p.clone(); e.live(life, (k) => { const r = r0 + (r1 - r0) * ease(k); e.RG.bb(p, r * 2 / 0.86, a * (k < 0.12 ? 0.4 + 5 * k : (1 - (k - 0.12) / 0.88) ** 1.3), hot, 0, w / r); }, delay);
  };
  // A glow that blooms and goes.
  e.pop = (p, size, life, { hot = 1, a = 1, rosin = false, delay = 0 } = {}) => {
    p = p.clone(); const set = rosin ? e.GR : e.G;
    e.live(life, (k) => set.bb(p, size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))), a * (1 - k) ** 1.4, hot * (1 - k)), delay);
  };
  // Rings of sound on the floor (inward: from r1 in to r0), with their dark partner so they do not burn white.
  e.floor = (x, z, { r0 = 0.3, r1 = 1.5, n = 1, gap = 0.3, w = 0.09, dur = 0.45, a = 1.2, inward = false, staff = 0 } = {}) => {
    const S = Math.max(r0, r1) + (inward ? gap * n : 0) + 0.4;
    const m = K.floorMesh(SOUND_FRAG, 1, { uK: { value: 0 }, uA: { value: 0 }, uN: { value: n }, uGap: { value: (inward ? -gap : gap) / S }, uW: { value: w / S }, uStaff: { value: staff }, uRot: { value: 0 }, uRA: { value: 1 } }, { pal: PAL });
    K.under(m, 0.5); m.position.set(x, 0.05, z); m.scale.setScalar(S);
    K.fade(m, dur, (k) => { const u = m.material.uniforms, q = easeOut(k); u.uK.value = (inward ? r1 + (r0 - r1) * q : r0 + (r1 - r0) * q) / S; u.uA.value = a * (k < 0.1 ? k / 0.1 : (1 - (k - 0.1) / 0.9) ** 1.2); });
  };
  // The same on a wall's face, at the point struck (n: its outward normal).
  e.onWall = (p, n, { r0 = 0.15, r1 = 1.1, rings = 1, gap = 0.25, w = 0.07, dur = 0.5, grow = dur, a = 1.3, staff = 0 } = {}) => {
    const S = r1 + 0.4, g = new THREE.Group();
    const m = K.floorMesh(SOUND_FRAG, 1, { uK: { value: 0 }, uA: { value: 0 }, uN: { value: rings }, uGap: { value: gap / S }, uW: { value: w / S }, uStaff: { value: 0 }, uRot: { value: 0 }, uRA: { value: 1 } }, { pal: PAL });
    K.under(m, 0.4); m.rotation.x = Math.PI / 2; m.position.y = 0; m.scale.setScalar(S); g.add(m);
    g.position.copy(p).addScaledVector(n, 0.03); g.rotation.y = Math.atan2(n.x, n.z);
    K.fade(g, dur, (k) => { const u = m.material.uniforms, kr = Math.min(1, (k * dur) / grow); u.uK.value = (r0 + (r1 - r0) * easeOut(kr)) / S; u.uRA.value = (1 - kr) ** 0.8;
      u.uA.value = a * (k < 0.08 ? k / 0.08 : (1 - (k - 0.08) / 0.92) ** 1.3);
      u.uStaff.value = staff * (k < 0.1 ? k / 0.1 : 1) * (S / 1.2); });
  };
  e.motes = (p, o) => K.P.emit(p.x, p.y, p.z, { col: K.rgb(ROSIN.hot), col2: K.rgb(ROSIN.deep), size: 0.14, life: 0.35, drag: 3, ...o });
  e.dust = (p, n = 10) => K.P.emit(p.x, p.y, p.z, { n, spd: 3, vy: 1.2, up: 0.4, col: K.rgb("#d8c8a6"), col2: K.rgb("#8f7f66"), size: 0.22, life: 0.5, drag: 2.5, grav: 3 });
  // A figure shaken for dur seconds (the hit of a sound): small and quick, from where it stands.
  // A small burst of magic where a note strikes: quick sparks streaking out (lilac and rosin), a few slower motes that
  // hang and fade, s its scale. Light only, no smoke.
  e.blast = (p, s = 1, away = null) => {
    for (let i = 0; i < Math.round(9 * s); i++) {
      const v = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 9) * s); if (away) v.addScaledVector(away, rand(1, 3));
      const q = p.clone(), len = rand(0.22, 0.36) * s, life = rand(0.14, 0.24), rosin = Math.random() < 0.4;
      e.live(life, (k, age, dt) => { v.multiplyScalar(Math.exp(-6 * dt)); q.addScaledVector(v, dt); e.ST.ax(q, v, len * (1 - 0.5 * k), 0.12 * s, (1 - k) ** 1.2, rosin ? 0.9 : 0.3); });
    }
    K.P.emit(p.x, p.y, p.z, { n: Math.round(18 * s), spd: 7 * s, vy: 0.6, up: 0.5, col: K.rgb(PAL.hot), col2: K.rgb(PAL.main), size: 0.13, life: 0.3, drag: 5 });
    for (let i = 0; i < Math.round(5 * s); i++) {
      const q = p.clone().add(V(rand(-0.35, 0.35), rand(-0.2, 0.4), rand(-0.35, 0.35)).multiplyScalar(s)), ph = rand(0, TAU), sz = rand(0.14, 0.22);
      e.live(rand(0.35, 0.5), (k, age, dt) => { q.y += 0.5 * dt; e.GR.bb(q, sz * (k < 0.2 ? 0.5 + 2.5 * k : 1), (1 - k) * (0.7 + 0.3 * Math.sin(ph)), 0.6 * (1 - k)); }, rand(0.02, 0.08));
    }
  };
  // Along a body, the time the Note moved on its buttons: a thin band of the stave round it, sliding down (an enemy:
  // its cooldowns weighed down) or up (a friend: hurried along), with motes sinking or rising along its sides.
  e.tempo = (fig, up) => {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.42, 40, 1, true), K.mat(K.GLSL.LOCAL_VERT, BAND_FRAG, { uA: { value: 0 } }, { side: THREE.DoubleSide, pal: up ? ROSIN : PAL }));
    band.renderOrder = 5;
    const y0 = up ? 0.35 : 1.75, y1 = up ? 1.85 : 0.3, dur = 0.5;
    K.fade(band, dur, (k) => { band.position.set(fig.position.x, y0 + (y1 - y0) * easeOut(k), fig.position.z); band.scale.set(1 - 0.12 * k, 1, 1 - 0.12 * k);
      band.material.uniforms.uA.value = (k < 0.15 ? k / 0.15 : 1) * (1 - k) ** 1.1; });
    const c0 = K.rgb(up ? ROSIN.hot : PAL.hot), c1 = K.rgb(up ? ROSIN.deep : PAL.main);
    e.live(0.45, () => { for (let i = 0; i < 2; i++) { const a = rand(0, TAU), r = rand(0.45, 0.6);
      K.P.emit(fig.position.x + Math.cos(a) * r, up ? rand(0.2, 1.2) : rand(0.9, 1.9), fig.position.z + Math.sin(a) * r,
        { spd: 0.2, vy: up ? rand(1.6, 2.4) : rand(-1.8, -1.0), col: c0, col2: c1, size: 0.12, life: rand(0.4, 0.6), drag: 0.5, grav: up ? -0.5 : 1.5 }); } });
  };
  e.shake = (fig, dur = 0.3, amp = 0.05) => { const x0 = fig.position.x; e.live(dur, (k, age) => { fig.position.x = x0 + Math.sin(age * 75) * amp * (1 - k); }, 0, () => { fig.position.x = x0; }); };

  // ---------- shots ----------
  e.fire = (o) => shots.push({ ...o, done: false, last: 0 });
  const aimAt = (s) => { const h = K.hand(s.fig, HAND_Y); return V(s.target.x - h.x, 0, s.target.z - h.z).normalize(); };
  e.aimDir = aimAt;
  e.reset = () => { for (const s of shots) for (const tr of s.trails ?? []) tr.pool.give(tr.m); shots = []; for (const l of lives) l.done?.(); lives = []; };
  e.step = (t, dt) => {
    for (const q of all) q.begin();
    for (const s of shots) {
      if (s.done || t < s.t0) continue;
      const tc = t - s.t0;
      if (tc < NOTE.cast) { style.cast(e, s, tc / NOTE.cast, dt); continue; }
      if (!s.p0) { s.p0 = K.hand(s.fig, HAND_Y); s.dir = aimAt(s); s.L = Math.min(NOTE.range, s.reach(s.p0, s.dir)); s.tr = s.t0 + NOTE.cast; s.trails = []; style.release(e, s); }
      const d = (t - s.tr) * NOTE.spd;
      if (s.tEnd === undefined) {
        if (d < s.L) { style.fly(e, s, s.p0.clone().addScaledVector(s.dir, d), d, dt); continue; }
        s.tEnd = t; s.hit = s.p0.clone().addScaledVector(s.dir, s.L); style.end(e, s);
      }
      // Its trails drawn back into where it stopped.
      const k = (t - s.tEnd) / 0.13;
      if (k < 1) for (const tr of s.trails) { K.aim(tr.m, s.hit.clone().addScaledVector(s.dir, -tr.back), s.dir, Math.min(s.L, tr.cap) * (1 - k), s.L); tr.m.material.uniforms.uFade.value = (1 - k) ** 1.3; }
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
const BAND_FRAG = `uniform float uA; ${PALU} varying vec3 vL; varying vec2 vUv; ${NOISE}
void main(){ float y=vUv.y; float v=0.0;
  for(int i=0;i<5;i++){ v+=exp(-pow((y-0.1-0.2*float(i))/0.035,2.0)); }
  v*=smoothstep(0.0,0.08,y)*smoothstep(1.0,0.92,y)*uA*0.9;
  gl_FragColor=vec4(palCol(v*1.2+0.1)*v,1.0);
  ${END}`;
const eighth = {
  make(e) { e.staff = e.pool(() => strip(STAFF_FRAG, 0.62, 1.25), 4); e.halo = e.pool(() => strip(STREAK_STRIP, 0.5, 0.9), 4); },
  cast(e, s, k) {
    const h = K.hand(s.fig, HAND_Y), ee = easeOut(k);
    e.note(h.clone().addScaledVector(UP, 0.18 * (1 - ee)), 0.78 * (0.35 + 0.65 * ee), Math.min(1, k * 3), 0.5 * (1 - ee), -0.25 * ee);
    e.G.bb(h, 1.3 * ee, 0.5, 0.2);
    if (Math.random() < 0.6) { const o = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.6, 0.9)), at = h.clone().add(o), v = o.multiplyScalar(-1 / 0.2), L = v.length();
      e.motes(at, { spd: L, dx: v.x / L, dz: v.z / L, cone: 0, vy: v.y, life: 0.2, drag: 0 }); }
  },
  release(e, s) {
    e.trail(s, e.staff, 2.8, 0.12); e.trail(s, e.halo, 2.0, 0);
    e.pop(s.p0, 1.3, 0.16, { rosin: true, a: 0.85 }); e.ring(s.p0, 0.12, 0.45, 0.18, { w: 0.035, a: 0.7 });
    const side = V(s.dir.z, 0, -s.dir.x);
    for (const sg of [-1, 1]) e.loose(s.p0, side.clone().multiplyScalar(sg * rand(1.5, 2.2)).addScaledVector(s.dir, -0.8).add(V(0, 1.2, 0)), rand(0.15, 0.26), 0.45, { g: -0.2, alpha: rand(0.4, 0.6) });
    e.motes(s.p0, { n: 14, spd: 7, dx: s.dir.x, dz: s.dir.z, cone: 0.4, vy: 0.4, life: 0.22 });
    // Dust of rosin shaken off the Fork as it is thrust out: it drifts down.
    e.motes(s.p0, { n: 12, spd: 2.2, dx: s.dir.x, dz: s.dir.z, cone: 1.2, vy: 0.6, up: 0.3, size: 0.1, life: 0.6, drag: 2, grav: 2.5, jit: 0.3 });
  },
  fly(e, s, head, d) {
    const bob = 0.05 * Math.sin(d * 2.6), rot = -0.2 + 0.2 * Math.sin(d * 1.9);
    e.note(head.clone().addScaledVector(UP, bob), 0.8, 1, 0, rot, 0);
    e.G.bb(head, 1.6, 0.45, 0.15);
    const [st, ha] = s.trails;
    if (st) K.aim(st.m, head.clone().addScaledVector(s.dir, -0.12), s.dir, Math.min(d, st.cap), d);
    if (ha) K.aim(ha.m, head, s.dir, Math.min(d, ha.cap), d);
    while (s.last + 1.5 < d) { s.last += 1.5; e.loose(s.p0.clone().addScaledVector(s.dir, s.last).add(V(0, rand(0, 0.2), 0)), V(rand(-0.5, 0.5), rand(0.8, 1.3), rand(-0.5, 0.5)), rand(0.14, 0.27), 0.6, { g: -0.3, sway: 0.15, alpha: rand(0.35, 0.55) }); }
  },
  end(e, s) {
    const h = s.hit, dir = s.dir;
    if (s.kind === "foe") {
      const f = K.foe.position;
      e.pop(h, 1.6, 0.18, { rosin: true, a: 0.85 }); e.pop(h, 2.3, 0.3, { hot: 0, a: 0.35 });
      e.ring(h, 0.2, 1.15, 0.2, { w: 0.06, a: 0.9 });
      e.blast(h, 1, dir);
      e.tempo(K.foe, false);
      for (let i = 0; i < 7; i++) {
        const v = V(rand(-1, 1), rand(0.4, 1.3), rand(-1, 1)).normalize().multiplyScalar(rand(2.6, 4.6)).addScaledVector(dir, rand(0.5, 2));
        e.loose(h, v, rand(0.3, 0.44), rand(0.6, 0.85), { g: -0.5, drag: 3.6 });
      }
      e.motes(h, { n: 16, spd: 6, vy: 1, up: 0.6, life: 0.35, grav: 2 });
      K.hop(0.12);
    } else if (s.kind === "wall") {
      const n = wallNormal();
      e.pop(h, 1.8, 0.18, { rosin: true });
      e.onWall(h, n, { r0: 0.2, r1: 0.95, rings: 1, dur: 0.6, grow: 0.22, staff: 1 });
      e.blast(h, 0.8, n);
      for (let i = 0; i < 4; i++) {
        const v = n.clone().multiplyScalar(rand(1.8, 3.2)).add(V(rand(-1.2, 1.2), rand(1.4, 2.6), rand(-1.2, 1.2)));
        e.loose(h, v, rand(0.28, 0.38), rand(0.75, 0.95), { g: 7, drag: 1.2, floor: true, spin: rand(-6, 6) });
      }
      e.motes(h, { n: 10, spd: 5, dx: n.x, dz: n.z, cone: 0.8, vy: 1, life: 0.3, grav: 4 }); e.dust(h, 8);
    } else {
      const c = chest(K.ally), a = K.ally.position;
      e.pop(c, 1.6, 0.35, { hot: 0.1, a: 0.55 });
      e.ring(c, 0.95, 0.2, 0.2, { w: 0.05, a: 0.7 });
      e.tempo(K.ally, true);
      for (let i = 0; i < 3; i++) e.loose(c.clone().add(V((i - 1) * 0.35, 0.3 + i * 0.12, 0)), V((i - 1) * 0.25, 1.5, 0), 0.32, 0.9, { g: 0, drag: 1.2, spin: 0, rot: -0.15, sway: 0.12, delay: i * 0.07 });
    }
  },
};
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

K.kit("trill", {
  name: "Trill", body: BODY, pal: PAL,
  note: "Язык Трилла: музыка, сыгранная быстро. Королевский фиолетовый бархат, слоновая кость, глянцевый чёрный хитин, розовое золото; ядро ноты — канифоль (content: visual.core #f3e2a8, glow #9b5cff). Рядом с холодным фиолетовым и хромом Джаны его фиолетовый тёплый: горячий тон — канифоль и слоновая кость, никогда не её бело-голубой; его формы круглые и ритмичные, у неё — ромбы и блики. Каждый вариант играет три выстрела по кругу: во врага, в каменную стену и в союзника (Note останавливается на союзнике и снимает 0,25 с с его кулдаунов — тот же выстрел, но читается как подарок, а не удар).",
  takes: {
    eighth: take(eighth, {
      letter: "A", name: "Note · A «Восьмая» (выбран)", short: "A · Восьмая",
      neu: "Выбран, доработка 1. Замах: в руке из искр собирается восьмая (глянцевый чёрно-фиолетовый хитин, канифольный свет по краю). Выпуск: вспышка канифоли, тонкое кольцо, две полупрозрачные маленькие ноты отлетают назад, вниз осыпается канифольная пыль. Полёт: восьмая покачивается, за ней раскрывается нотный стан (пять линий, волна привязана к пути); каждые 1,5 м слетает маленькая нота (полупрозрачная, разного размера, не больше прежнего) и всплывает. Враг: вспышка, быстрое кольцо (0,2 с), мини-взрыв магии (искры-штрихи лиловые и канифольные, россыпь частиц, несколько повисших огоньков), семь нот разлетаются вверх; по телу врага вниз сползает полоса нотного стана и оседают лиловые искры: его кулдауны отяжелели на 0,25 с. Стена: стан отпечатывается на камне, кольцо расходится быстрее (0,22 с) и гаснет, стан остаётся; мини-взрыв поменьше, ноты отскакивают и падают. Союзник: кольцо сжимается к нему, по телу вверх поднимается золотая полоса стана и канифольные искры: его кулдауны ускорены; три ноты поднимаются над головой. Кругов на полу под ногами нет.",
      parts: "Ноты: два рисунка (♪, ♫) на холсте 256², инстанс-билборды (тело — обычное смешивание, свечение — аддитивное). Стан: полоса-шейдер на выстрел. Кольца: инстанс-билборды и пол/стена с тёмной подложкой.",
      cost: "Лёгкий: ~9 инстанс-вызовов на всех, 2 полосы на выстрел, ~10 нот и ~25 частиц на попадание. Две текстуры 256².",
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
