// Chanchu's kit in the spit's language (gulp.js, take A «Слюна» in «Кобальт» + «Желе», the owner's calls of 10
// December 2026): everything he does is his spit, a translucent cobalt jelly lit as a body, with small bubbles caught in
// it. Built from what gulp.js hands over in K.gulpLib; the switches under the stage still change every glob here too.
//
// The owner's calls of 10 December 2026 on the first pass: nothing lies on the floor where a body lands (no sheet,
// no blots: a landing throws a crown of jelly up into the air and drops that are gone as they touch the floor);
// Big Gulp is a huge tongue that lashes out writhing and wraps everyone in the cone; the Tadpole keeps its look in the
// game for now. What is new here: a shell of jelly closed round a body (the shields he gives), quivering, dented where
// a hit lands, melting down at its end; the crown of a landing; his big tongue; the Bog's pool, mud under his jelly
// (the Bog is a zone on the floor by what it does). One take per button, played as it is used.
(() => {
const LIB = K.gulpLib;
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const { engine, gooTake, setStrip, bodyUniforms, GOO_U, SQUAT, tail, fwdOf, BODYU, SPECK, TNG, TONGUE, TUBE_FRAG } = LIB;
const { PALU, NOISE, END } = K.GLSL;
const UP = V(0, 1, 0);
// The Bog's mud (content: gulp.ts MUD #7c6a4a) under his jelly.
const MUD = { base: "#7c6a4a", light: "#b8a27c" };
// His numbers (packages/content/src/champions/gulp.ts).
const FLOP = { dur: 0.55, r: 2.4, kb: 3, kbDur: 0.2, hitch: 2, shield: 2, apex: 1.6 };
const SPITOUT = { cast: 0.5, ally: 5, allyDur: 0.4, shield: 2, tadSpd: 16 };
const BOG = { cast: 0.3, r: 3, delay: 0.5, dur: 3.5, slow: 0.3, tick: 0.5 };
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
  // Not flat: clouds of denser jelly drifting slowly through it, and pale veins where it folds (fixed to the shell,
  // moving slowly: nothing flickers).
  float cl=smoothstep(0.42,0.7,fbm(vO*2.3+vec3(uSeed,uTime*0.22,uSeed*0.5)));
  float vein=smoothstep(0.07,0.0,abs(fbm(vO*2.6+vec3(uSeed+3.0,-uTime*0.18,1.0))-0.5))*(1.0-f*0.6);
  c=mix(c,uShade,cl*0.5); c=mix(c,uRim,cl*cl*0.2); c=mix(c,mix(uBody,uSpec,0.6),vein*0.35);
  a+=(cl*0.22+vein*0.1)*uA;
  c=mix(c,uBody,uPlain); a=mix(a,(0.24+0.2*uThick)*uA,uPlain); // the Tadpole's bubble in the game: flat, 24%
  gl_FragColor=vec4(c,clamp(a,0.0,1.0));
  ${END}`;
// ---------- the crown of a landing ----------
// An open wall of jelly thrown up round where he lands (no floor under it): flaring outward as it rises, its top lobed
// into points, thin and clear in its middle, a rim in his cobalt and a highlight; uBreak tears it into holes as it
// falls. It fades toward its foot, so nothing reads as lying on the floor.
const CROWN_VERT = `${PALU} uniform float uTime,uSeed,uFlare; varying vec3 vN; varying vec3 vV; varying float vY; varying float vAng; ${NOISE}
void main(){ vec3 p=position; float y=p.y; vAng=atan(p.z,p.x);
  float w=1.0+uFlare*y*y+(noise(vec3(vAng*3.0,y*2.0,uSeed+uTime*2.0))-0.5)*0.12*y; p.xz*=w; vY=y;
  vec3 n=normalize(vec3(position.x,-uFlare*y*0.8,position.z));
  vN=normalize(normalMatrix*n); vec4 mv=modelViewMatrix*vec4(p,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const CROWN_FRAG = `${BODYU} uniform float uA,uSeed,uBreak; varying vec3 vN; varying vec3 vV; varying float vY; varying float vAng; ${NOISE}
void main(){ float top=1.0-0.42*noise(vec3(vAng*4.0,uSeed,0.0))-0.2*noise(vec3(vAng*11.0,uSeed+5.0,0.0));
  if(vY>top) discard;
  if(noise(vec3(vAng*6.0,vY*4.0,uSeed+2.0))<uBreak*(0.6+0.6*vY)) discard;
  vec3 N=normalize(vN), Vv=normalize(vV); float f=1.0-abs(dot(N,Vv));
  vec3 c=mix(uBody,uShade,0.35); c=mix(c,uRim,pow(f,2.0)*0.7);
  float edge=smoothstep(top-0.12,top,vY); c=mix(c,uSpec,edge*0.6*min(1.0,uGlossK));
  vec3 Ld=normalize(vec3(-0.5,0.8,0.6)); float sp=pow(max(dot(reflect(-Ld,N),Vv),0.0),uGlossP)*uGlossK; c=mix(c,uSpec,clamp(sp,0.0,1.0));
  float a=(mix(0.9,mix(0.3,0.85,pow(f,1.2)),uTrans)+edge*0.3+sp)*uA*smoothstep(0.0,0.3,vY);
  c=mix(c,uBody,uPlain); a=mix(a,(0.3+edge*0.15)*uA*smoothstep(0.0,0.3,vY),uPlain);
  gl_FragColor=vec4(c,clamp(a,0.0,1.0));
  ${END}`;
// ---------- his big tongue: a ribbon along any curve ----------
// Each point of the curve carries its tangent and width; the ribbon turns its face to the camera in the shader. Shaded
// as the tongue of the core loop (TUBE_FRAG, his pink), nearly opaque: it is flesh, not spit.
const ROPE_VERT = `attribute vec3 aTan; attribute float aW; varying vec2 vUv; varying float vW;
void main(){ vUv=uv; vW=1.0; vec3 c=position; vec3 s=normalize(cross(normalize(aTan),normalize(cameraPosition-c)));
  gl_Position=projectionMatrix*viewMatrix*vec4(c+s*(uv.x-0.5)*aW,1.0); }`;
// ---------- the Bog: mud under his jelly ----------
// Spreading to uR, drying (uDry); the mud's own patches, a film of jelly turning slowly over it (cobalt where it
// ridges, a highlight on it), a thick rim of jelly round its edge.
const BOG_FRAG = `${BODYU} uniform float uR,uA,uSeed,uDry; uniform vec3 uMud,uMudD; varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); vec2 dir=r>1e-4?p/r:vec2(1.0,0.0);
  // Its outline: lobes round the edge and bays into it (noise on the direction and on the place), no rim drawn.
  float R=max(uR*(1.0-0.25*uDry),1e-3);
  float d=r/R+(fbm(vec3(dir*1.7,uSeed))-0.5)*0.55+(fbm(vec3(p*1.6,uSeed+4.0))-0.5)*0.35;
  float body=smoothstep(0.93,0.885,d); if(body<0.01) discard;
  // Light: his jelly over the floor, with soft patches of pale mud in it, turning slowly.
  float ang=uTime*0.05; vec2 q=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*p;
  float mudP=smoothstep(0.45,0.72,fbm(vec3(p*1.1,uSeed+1.0)));
  vec3 mud=mix(uMudD,uMud,fbm(vec3(p*3.0,uSeed+2.0)));
  float m=fbm(vec3(q*1.9,uSeed+uTime*0.06)); float ridge=smoothstep(0.05,0.0,abs(m-0.55));
  float wet=1.0-uDry;
  vec3 c=mix(uBody,uShade,0.42+0.22*smoothstep(0.4,0.7,m));
  c=mix(c,mud,mudP*0.4);
  c=mix(c,mix(uBody,uSpec,0.5),ridge*0.45*min(1.0,uGlossK)*wet);
  // The edge: a little deeper just inside it and a wet lip, both broken by noise; then it simply fades out.
  float lip=smoothstep(0.1,0.0,abs(d-0.8))*smoothstep(0.35,0.6,fbm(vec3(p*2.4,uSeed+6.0)));
  c=mix(c,uShade,smoothstep(0.7,0.9,d)*0.25); c=mix(c,uSpec,lip*0.35*wet);
  c=mix(c,mix(mud,uBody,0.55),uDry*0.6);
  c=mix(c,mix(mud,uBody,(0.15+0.4*ridge)*wet),uPlain);
  float a=body*uA*mix(0.74,0.88,mudP)*(1.0-0.3*uDry);
  gl_FragColor=vec4(c,a);
  ${END}`;

const smooth01 = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
// A ribbon of up to `max` points: rope.set(points, width(u)) lays it along them (u 0 at the mouth, 1 at the tip).
function rope(max) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(max * 6), tan = new Float32Array(max * 6), w = new Float32Array(max * 2), uv = new Float32Array(max * 4), idx = [];
  for (let i = 0; i < max - 1; i++) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (let i = 0; i < max; i++) { uv[i * 4] = 0; uv[i * 4 + 2] = 1; }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aTan", new THREE.BufferAttribute(tan, 3)); g.setAttribute("aW", new THREE.BufferAttribute(w, 1)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  const u = { ...bodyUniforms(TONGUE), uAlpha: { value: 1 } }; u.uTrans = { value: 0.08 }; u.uSpeck = { value: 0 }; u.uGlossP = { value: 18 }; u.uGlossK = { value: 0.9 };
  const m = new THREE.Mesh(g, K.timed(K.mat(ROPE_VERT, TUBE_FRAG, u, { additive: false, side: THREE.DoubleSide })));
  m.frustumCulled = false; m.renderOrder = 7; m.visible = false; K.hold(m);
  const t = V();
  m.set = (pts, width) => { const n = Math.min(max, pts.length); if (n < 2) { m.visible = false; return; }
    for (let i = 0; i < n; i++) { const p = pts[i]; t.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]); const k = i / (n - 1), wd = width(k);
      for (let j = 0; j < 2; j++) { const o = (2 * i + j) * 3; pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z; tan[o] = t.x; tan[o + 1] = t.y; tan[o + 2] = t.z; w[2 * i + j] = wd; uv[(2 * i + j) * 2 + 1] = k; } }
    for (const a of ["position", "aTan", "aW", "uv"]) g.attributes[a].needsUpdate = true;
    g.setDrawRange(0, (n - 1) * 6); m.visible = true; };
  return m;
}
// The jelly parts added to an engine: shells, crowns, the pool, his big tongue, the game's telegraphs (for context).
function jelly(e) {
  const sphere = new THREE.SphereGeometry(1, 40, 28); sphere.shared = true;
  e.shellMeshes = Array.from({ length: 5 }, () => {
    const m = K.timed(K.mat(SHELL_VERT, SHELL_FRAG, { ...GOO_U, uA: { value: 0 }, uQ: { value: 0.07 }, uDent: { value: V(0, 0, 1) }, uDentK: { value: 0 }, uThick: { value: 0 } }, { additive: false }));
    const mesh = new THREE.Mesh(sphere, m); mesh.renderOrder = 8; mesh.visible = false; return K.hold(mesh);
  });
  const wall = new THREE.CylinderGeometry(1, 1, 1, 72, 10, true).translate(0, 0.5, 0);
  e.crowns = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(wall, K.timed(K.mat(CROWN_VERT, CROWN_FRAG, { ...GOO_U, uA: { value: 0 }, uBreak: { value: 0 }, uFlare: { value: 0.5 } }, { additive: false, side: THREE.DoubleSide })));
    m.renderOrder = 8; m.visible = false; return K.hold(m);
  });
  e.bog = K.hold(K.floorMesh(BOG_FRAG, 1, { ...GOO_U, uR: { value: 0 }, uA: { value: 0 }, uDry: { value: 0 }, uMud: { value: new THREE.Color(MUD.light) }, uMudD: { value: new THREE.Color(MUD.base) } }, { additive: false, order: 1 }));
  e.bog.visible = false;
  e.bigTongue = rope(240);
  // The game's own telegraphs (Fx.ts, team colour), under the effects: a circle, a cone.
  e.circleTel = K.hold(K.telegraph(0, 0, BOG.r)); e.circleTel.visible = false;
  const coneGeo = new THREE.RingGeometry(0.4, GULP.range, 48, 1, Math.PI / 2 - GULP.half, GULP.half * 2).rotateX(-Math.PI / 2);
  e.coneTel = K.hold(new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0x39d0ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })));
  e.coneTel.visible = false;
  const busy = new Set();
  const takeFrom = (list) => { const m = list.find((x) => !busy.has(x)); if (m) { busy.add(m); m.visible = true; } return m; };
  const give = (m) => { if (m) { busy.delete(m); m.visible = false; } };
  e.jreset = () => { for (const m of [...e.shellMeshes, ...e.crowns, e.bog, e.circleTel, e.coneTel, e.bigTongue]) give(m); };

  // The size of a shell round a figure: the squat toad, or a standing champion.
  // Round, never an oval (the owner's call): a sphere that holds the whole body.
  const fitOf = (fig) => (fig === K.hero ? { r: 0.9, h: 0.9, y: 0.62 } : { r: 1.02, h: 1.02, y: 0.95 });
  // A shell closed round `fig` for `life` s: it springs open, quivers, takes dents; at its end it melts down the body
  // (end "melt": onEnd fires as the last of it sinks in) or bursts into drops (end "burst").
  e.shell = (fig, life, { end = "melt", thick = 0, grow = 1, onEnd, delay = 0 } = {}) => {
    const h = { dent: () => {}, size: 1, alive: true };
    const mesh = takeFrom(e.shellMeshes); if (!mesh) return h;
    mesh.visible = false;
    const u = mesh.material.uniforms; u.uSeed.value = rand(0, 40); u.uThick.value = thick;
    const MELT = 0.22;
    h.dent = (dir, drain = 0.12, k = 1) => { const loc = dir.clone().negate().normalize(); u.uDent.value.copy(loc); u.uDentK.value = k; h.size = Math.max(0.6, h.size - drain); };
    e.live(life, (k, age, dt) => {
      mesh.visible = true;
      const f = fitOf(fig), sc = fig.scale.x / (fig === K.hero ? SQUAT[0] : 1);
      const open = 1 - Math.exp(-age * 18) * Math.cos(age * 24), left = life - age;
      const melt = end === "melt" ? clamp01(1 - left / MELT) : 0;
      u.uDentK.value = Math.max(0, u.uDentK.value - dt * 7);
      const s = open * h.size * grow * sc;
      mesh.position.set(fig.position.x, fig.position.y + f.y * sc * (1 - 0.55 * melt), fig.position.z);
      mesh.scale.set(f.r * s * (1 + 0.15 * melt), f.h * s * (1 - 0.7 * melt), f.r * s * (1 + 0.15 * melt));
      u.uA.value = Math.min(1, age * 10) * (1 - melt * melt);
      if (melt > 0 && Math.random() < 0.6) { const a = rand(0, TAU); e.fling(e.GOO, mesh.position.clone().add(V(Math.cos(a) * f.r * 0.8, 0, Math.sin(a) * f.r * 0.8)), V(0, -1, 0), rand(0.05, 0.08)); }
    }, delay, () => {
      give(mesh); h.alive = false;
      if (end === "burst") { const c = mesh.position.clone(), f = fitOf(fig);
        for (let i = 0; i < 12; i++) { const v = V(rand(-1, 1), rand(0, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(2, 3.8)); e.fling(e.GOO, c.clone().addScaledVector(v.clone().normalize(), f.r * 0.8), v, rand(0.06, 0.1)); }
        e.pop(c, 1.0, 0.14, { a: 0.4 }); }
      onEnd?.(mesh.position.clone());
    });
    return h;
  };
  // The crown of a landing at p: a wall of jelly out to R, up and down in `life`, torn as it falls, its drops thrown
  // off its top and gone at the floor.
  e.crown = (p, R, life, { h = 0.9, drops = 16 } = {}) => {
    const m = takeFrom(e.crowns); if (!m) return;
    const u = m.material.uniforms; u.uSeed.value = rand(0, 40); m.position.set(p.x, 0, p.z); m.rotation.y = rand(0, TAU);
    let thrown = false;
    e.live(life, (k) => {
      const r = 0.45 + (R - 0.45) * easeOut(Math.min(1, k / 0.5)) ** 0.8, up = easeOut(Math.min(1, k / 0.28)) * (1 - smooth01((k - 0.3) / 0.45));
      m.scale.set(r, Math.max(0.01, h * up), r); u.uBreak.value = smooth01((k - 0.25) / 0.5) * 0.95; u.uA.value = Math.min(1, k * 12) * tail(k, 0.5);
      if (!thrown && k > 0.3) { thrown = true;
        for (let i = 0; i < drops; i++) { const a = rand(0, TAU), at = V(p.x + Math.cos(a) * r, h * 0.8, p.z + Math.sin(a) * r);
          e.fling(e.GOO, at, V(Math.cos(a) * rand(1.5, 3), rand(1, 2.5), Math.sin(a) * rand(1.5, 3)), rand(0.05, 0.09)); } }
    }, 0, () => give(m));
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
      e.GOO.bb(p, 0.95, 1, seed, 1); if (Math.random() < 0.4) e.fling(e.GOO, p, V(rand(-0.5, 0.5), -1, rand(-0.5, 0.5)), 0.06); }, 0, () => {
      fig.visible = true; fig.position.set(to.x, 0, to.z); fig.scale.setScalar(1);
      e.live(0.16, (k) => { const s = 1 - Math.exp(-k * 7) * Math.cos(k * 14) * 0.5; fig.scale.set(1 / Math.max(0.6, s), s, 1 / Math.max(0.6, s)); }, 0, () => fig.scale.setScalar(1));
      // The glob bursts off the body as it lands: a small crown, drops that are gone at the floor.
      e.crown(to, 0.9, 0.24, { h: 0.7, drops: 8 });
      if (shield) e.shell(fig, shield);
      if (kb) { K.pushDir(kb, GULP.kb - 2, 0.15); K.hop(0.15); }
    });
  };
  // A sector telegraph facing f, from his feet.
  e.cone = (on, f = 0) => { e.coneTel.visible = on; if (on) { e.coneTel.position.set(K.hero.position.x, 0.03, K.hero.position.z); e.coneTel.rotation.y = f + Math.PI; } };
  // Jelly flung off a point: n flecks, gone at the floor (a blot where each lands only if `blot` is given: the Bog).
  e.flecks = (p, n, { spd = [2, 4], up = [0.3, 1.4], away = null, size = [0.06, 0.1], blot = null } = {}) => {
    for (let i = 0; i < n; i++) { const v = V(rand(-1, 1), rand(...up), rand(-1, 1)).normalize().multiplyScalar(rand(...spd)); if (away) v.addScaledVector(away, rand(1, 3));
      e.fling(e.GOO, p, v, rand(...size), blot ? { land: (at) => e.splat(at, rand(...blot)) } : {}); }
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
    restart() { e.reset(); e.jreset(); o.make?.(e); o.place(); },
    frame(t, dt, ev) { e.during = () => o.script(e, t, dt, ev); e.step(t, dt); e.during = null; },
  };
  return self;
})();
const squat = (s = 1) => K.hero.scale.set(SQUAT[0] * s, SQUAT[1] * s, SQUAT[2] * s);

// ======================================================================================================
// Belly Flop and Hitchhiker (Space, Shift+Space)
// ======================================================================================================
// A leap of the toad from `from` to `to`: drops off his feet as he pushes off and off his belly in the air, and the
// landing: he squashes flat and a crown of jelly is thrown up round him out to the whole radius, torn into drops as it
// falls (nothing stays on the floor); enemies in it shoved away with a glob stuck on them. Riders (Hitchhiker) go in
// his mouth at take-off and come out beside him; all land in shells.
function flop(e, to, { ex = false, riders = [] } = {}) {
  const from = K.hero.position.clone(), dur = FLOP.dur, apex = FLOP.apex + (ex ? 0.2 : 0);
  K.face(K.hero, to);
  e.flecks(from.clone().setY(0.3), 6, { away: from.clone().sub(to).setY(0).normalize().multiplyScalar(0.5), up: [0.6, 1.4] });
  for (const r of riders) e.swallowFig(r, 0.16);
  let drip = 0;
  e.live(dur, (k, age, dt) => {
    K.hero.position.copy(from).lerp(to, k); K.hero.position.y = 4 * apex * k * (1 - k);
    drip += dt; if (drip > 0.09) { drip = 0; e.fling(e.GOO, K.hero.position.clone().setY(K.hero.position.y + 0.25), V(rand(-0.4, 0.4), -1.5, rand(-0.4, 0.4)), rand(0.05, 0.08)); }
  }, 0, () => {
    K.hero.position.copy(to).setY(0);
    e.live(0.18, (k) => { const s = 1 - Math.exp(-k * 6) * Math.cos(k * 16) * 0.35; K.hero.scale.set(SQUAT[0] / Math.sqrt(s), SQUAT[1] * s, SQUAT[2] / Math.sqrt(s)); }, 0, () => squat());
    e.crown(to, FLOP.r, 0.34, { h: 1.0, drops: 18 });
    e.flecks(to.clone().setY(0.5), 10, { spd: [3, 5], up: [0.8, 1.6], size: [0.06, 0.1] });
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
  neu: "Отталкивается — брызги назад. В воздухе с брюха капает. Приземление: он сплющивается, и вокруг него из желе вверх выбрасывается венец на весь радиус 2,4 м — прозрачная стенка с зубцами по верху, кобальтовый край, блик; падая, она рвётся на капли, капли исчезают, коснувшись пола. На полу ничего не остаётся. Враг в радиусе отлетает на 3 м с прилипшим сгустком. Hitchhiker: союзник рядом уходит в рот сгустком желе, вылетает рядом с ним при приземлении, и он, и союзник в оболочке из желе (щит 20): она дрожит, пока держится, и в конце стекает вниз.",
  parts: "Венец: открытый цилиндр-шейдер (расходится и раскрывается вверх, зубцы и дыры по шуму, обычное смешивание, общие униформы слюны); оболочка: сфера-шейдер (прозрачная середина, кобальтовый край, блик, пузырьки, дрожь и вмятины в вершинном шейдере); капли — инстансы из ядра.",
  cost: "Лёгкий: венцы и оболочки — меши из пула (4 венца, 5 оболочек на всё поле), остальное инстансы.",
  summary: "Приземление выбрасывает вверх венец желе на весь радиус, он рвётся на капли, на полу ничего; EX: союзник во рту, оба в дрожащих оболочках-щитах",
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
  neu: "Спасти друга: союзника бьют, язык долетает до него, на нём клякса и вспышка лечения; язык несёт его в рот — он сжимается в сгустке желе. Рот полон (щёки — это модель). Spit Out: на губах набухает большой сгусток, союзник вылетает сгустком по дуге на 5 м вперёд, приземляется (маленький венец брызг, на полу ничего), выпрыгивает — и стоит в оболочке из желе на время щита, она стекает в конце. Та же оболочка — у союзников после Big Gulp.",
  parts: "Язык — полоса «трубка» ядра; сгустки и капли — инстансы; оболочка — сфера-шейдер из пула.",
  cost: "Лёгкий.",
  summary: "Язык уносит союзника в рот сгустком желе; выплюнутый, он приземляется в 5 м и стоит в дрожащей оболочке-щите",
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
    const aim = V(3.6, 0, -0.2);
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
  make(e) { e.bogOn = null; e.feet = null; },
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
        if (Math.random() < 0.4) e.fling(e.GOO, p, V(rand(-0.3, 0.3), -1, rand(-0.3, 0.3)), 0.06); }, 0, () => {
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

// Big Gulp's tongue: from his mouth out along the cone's left edge, across behind everyone in it, a coil round each
// body it passes, and its tip curling in at the right edge. `q` pulls the whole of it in toward his mouth (the bodies
// with it), `sq` tightens the coils. Writhing: a wave runs down it, quieter where it holds a body.
const BG = { out: [0.42, 0.24], squeeze: 0.08, reel: 0.24, N: 200, coil: 0.68, turns: 1.4 };
function gulpTongue(e, figs, q, sq, writhe, frac) {
  const f = K.hero.rotation.y, fw = fwdOf(f), lat = V(Math.cos(f), 0, -Math.sin(f)), O = K.hero.position.clone(), M = e.mouth().setY(1.05);
  const P = (th, r, y) => O.clone().addScaledVector(fw, Math.cos(th) * r).addScaledVector(lat, Math.sin(th) * r).setY(y);
  const pull = (p) => M.clone().lerp(p, 1 - q);
  const thOf = (p) => { const d = p.clone().sub(O); return Math.atan2(d.dot(lat), d.dot(fw)); };
  const wp = [M, pull(P(-0.25, 1.4, 0.95)), pull(P(-0.55, 2.8, 0.85)), pull(P(-0.7, 4.3, 0.8))];
  const held = figs.filter((g) => g.visible).sort((a, b) => thOf(a.position) - thOf(b.position));
  for (const g of held) {
    const c = g.position.clone().setY(g.position.y + 0.85), rc = BG.coil * sq * (1 - 0.85 * q), out = Math.atan2(c.z - O.z, c.x - O.x);
    const steps = Math.round(9 * BG.turns);
    for (let i = 0; i <= steps; i++) { const a = out + (i / 9) * TAU; wp.push(c.clone().add(V(Math.cos(a) * rc, 0.1 * Math.sin(i * 0.9), Math.sin(a) * rc))); }
  }
  wp.push(pull(P(0.7, 4.3, 0.8)), pull(P(0.45, 3.5, 0.85)));
  const pts = new THREE.CatmullRomCurve3(wp, false, "centripetal").getSpacedPoints(BG.N - 1);
  const n = V();
  pts.forEach((p, i) => { const u = i / (BG.N - 1), a = pts[Math.min(BG.N - 1, i + 1)], b = pts[Math.max(0, i - 1)];
    n.set(-(a.z - b.z), 0, a.x - b.x).normalize();
    let near = 9; for (const g of held) near = Math.min(near, Math.hypot(p.x - g.position.x, p.z - g.position.z));
    const env = smooth01((near - 0.7) / 0.8) * Math.sqrt(Math.sin(Math.PI * Math.min(1, u * 1.15)));
    p.addScaledVector(n, writhe * env * Math.sin(u * 30 - K.time * 26)); p.y += 0.08 * writhe * env * Math.sin(u * 17 - K.time * 19); });
  const cnt = Math.max(2, Math.ceil(frac * BG.N)), vis = pts.slice(0, cnt);
  e.bigTongue.set(vis, (k) => { const u = k * frac; return 0.42 - 0.16 * u; });
  e.TNG.bb(vis[vis.length - 1], 0.38, 1, 1.9, 0.3);
}

T.gulp = scene({
  name: "Big Gulp", short: "Big Gulp", slot: "X", key: "X · ультимейт", loop: 6.0, cam: { pos: [4.2, 7.2, 7.4], look: [-0.1, 0.4, 1.6] },
  now: "Сейчас в игре: конус-телеграф, горсть частиц при проглатывании и при выплёвывании, общий пузырь щита у союзников.",
  time: "Замах 0,5 с (стоя), конус 4,5 м ±45°; держит до 2 с, раздут ×1,4, идёт медленнее; врагам 7 урона каждые 0,5 с, союзникам regen 10/с. Выплёвывает всё вперёд наугад в конусе: враги отброшены на 5 м (удар об стену — оглушение), союзники приземляются в 2,25–4,5 м за 0,4 с со щитом 20 на 2 с.",
  neu: "Замах: он привстаёт, на губах набухает кончик языка (под ним конус-телеграф игры). В последние 0,25 с замаха огромный розовый язык выхлёстывает из пасти, извиваясь: по левому краю конуса, поперёк за спинами всех, кто в нём, обвивая каждого кольцом, и кончиком загибается у правого края — весь конус обхвачен. Кольца стягиваются, и язык со всеми втягивается в рот, сжимаясь; каждый уменьшается и исчезает в пасти. Пока держит: он раздут, вокруг дрожит толстая оболочка желе, на каждом тике (0,5 с) она вздрагивает, у рта кольцо глотка, искорки (союзнику внутри — лечение). Выплёвывает: конус брызг, враг вылетает сгустком и отлетает на 5 м, союзник — по дуге и стоит в оболочке-щите. На полу ничего не остаётся.",
  parts: "Язык — лента вдоль кривой (точки на процессоре каждый кадр, лента разворачивается к камере в шейдере), закрашена как язык основного цикла; оболочка — сфера-шейдер; брызги и сгустки — инстансы.",
  cost: "Лёгкий: одна лента в 200 точек на время глотка, оболочки из пула.",
  summary: "Огромный язык выхлёстывает, извиваясь, обвивает кольцом каждого в конусе и втягивает всех в рот; раздутый в оболочке; выплёвывает конусом брызг",
  place() { squat(); K.hero.position.set(0, 0, 3.4); K.hero.rotation.y = Math.PI; K.foe.position.set(0.9, 0, 0.6); K.ally.visible = true; K.ally.position.set(-1.1, 0, 1.0); K.face(K.foe, K.hero.position); K.face(K.ally, K.hero.position); },
  make(e) { e.gl = null; },
  script(e, t, dt) {
    const f = Math.PI, fwd = fwdOf(f), t0 = 0.2, [to, tl] = BG.out, ts = to + tl, tr = ts + BG.squeeze, te = tr + BG.reel;
    const figs = [K.foe, K.ally];
    if (t >= to && !e.gl) e.gl = { from: figs.map((g) => g.position.clone()) };
    if (t < t0 || t >= te + 0.05) { e.bigTongue.visible = false; }
    if (t >= t0 && t < t0 + GULP.cast) e.cone(true, f); else e.cone(false);
    // The wind-up: he rears, the tip of his tongue swells at his lips.
    if (t >= t0 && t < to) { const k = (t - t0) / (to - t0); K.hero.rotation.y = f; squat(1); K.hero.scale.y = SQUAT[1] * (1 + 0.14 * easeOut(k));
      e.TNG.bb(e.mouth().addScaledVector(fwd, 0.1 * k), 0.2 + 0.3 * easeOut(k), Math.min(1, k * 5), 1.9, 0.3); }
    // Out, writhing, wrapping each body it passes.
    if (t >= to && t < ts) { const x = (t - to) / tl; squat(1); gulpTongue(e, figs, 0, 1, 0.45, 1 - (1 - x) ** 2.2);
    }
    // The coils tighten.
    if (t >= ts && t < tr) { const x = (t - ts) / BG.squeeze; if (!e.gl.hit) { e.gl.hit = true; K.hop(0.12); for (const g of figs) e.flecks(g.position.clone().setY(0.95), 4, { spd: [1, 2] }); }
      for (const g of figs) g.position.y = 0.12 * easeOut(x);
      gulpTongue(e, figs, 0, 1 - 0.3 * easeOut(x), 0.12, 1); }
    // Reeled in, bodies and all.
    if (t >= tr && t < te) { const x = (t - tr) / BG.reel, q = x ** 1.6, gm = e.mouth().setY(0);
      figs.forEach((g, i) => { if (!g.visible) return; g.position.copy(e.gl.from[i]).lerp(gm, q); g.position.y = 0.12 + 0.35 * q; g.scale.setScalar(Math.max(0.05, 1 - 0.92 * q)); });
      gulpTongue(e, figs, q, 0.7, 0.2 * (1 - q), 1); }
    if (t >= te && e.gl && !e.gl.held) { e.gl.held = true; for (const g of figs) { g.visible = false; g.scale.setScalar(1); }
      e.bigTongue.visible = false; e.ring(e.mouth(), 0.2, 0.8, 0.2, { w: 0.06, a: 0.5 });
      e.live(0.2, (k) => squat(1 + (GULP.swell - 1) * easeOut(k)));
      e.gl.shell = e.shell(K.hero, GULP.hold, { thick: 0.6, grow: 0.86, end: "burst" });
      for (let i = 1; i <= 3; i++) later(e, i * GULP.tick, () => { e.ring(e.mouth(), 0.2, 0.7, 0.2, { w: 0.05, a: 0.45 }); e.healMotes(K.hero, 6); e.gl.shell.dent(V(rand(-1, 1), -0.2, rand(-1, 1)), 0, 0.6); });
      later(e, GULP.hold, () => { e.live(0.2, (k) => squat(GULP.swell - (GULP.swell - 1) * easeOut(k)));
        const m = e.mouth();
        for (let i = 0; i < 22; i++) { const a = f + rand(-GULP.half, GULP.half), v = V(Math.sin(a), 0, Math.cos(a)).multiplyScalar(rand(4, 8)); v.y = rand(1, 3); e.fling(e.GOO, m, v, rand(0.06, 0.11)); }
        // At random inside the cone, each in its own slice: the enemy thrown, the ally set down guarded.
        const af = f + 0.45, aa = f - 0.4, df = V(Math.sin(af), 0, Math.cos(af)), da = V(Math.sin(aa), 0, Math.cos(aa));
        e.spitFig(K.foe, K.hero.position.clone().addScaledVector(df, 3.2), 0.18, { apex: 0.4, kb: df });
        e.spitFig(K.ally, K.hero.position.clone().addScaledVector(da, 3.4), GULP.allyFlight, { apex: 1.4, shield: GULP.shield });
      }); }
  },
});

// The Tadpole as the game draws it now (Units.ts, kind "tadpole"), for the owner's call of 10 December 2026: it looks
// better than the first take in the spit, so the rest of the kit is offered in its look (style «Головастик»). A dark
// blue toy tadpole with a pale belly and two eyes; its bubble a flat sphere (#aeeaff at 24%, unlit), 0.5 m drifting,
// 1.5 m closed round its host, breathing 3%, swelling 0.12 m on each blow while the tadpole flashes.
const TADG = { h: 1.25, small: 0.5, ride: 1.5, spd: 12, dur: 4, flash: 0.15 };
function tadModel() {
  const g = new THREE.Group(), body = new THREE.Group(), sph = new THREE.SphereGeometry(1, 18, 12);
  const mats = [];
  const M = (c) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }); mats.push(m); return m; };
  const add = (m, x, y, z, s) => { const o = new THREE.Mesh(sph, m); o.position.set(x, y, z); o.scale.set(...s); body.add(o); };
  const skin = M(0x2b469c);
  add(skin, 0, 0, 0.06, [0.17, 0.15, 0.2]); add(M(0xd7e4ff), 0, -0.05, 0.08, [0.13, 0.1, 0.15]); add(skin, 0, 0, -0.24, [0.04, 0.1, 0.22]);
  for (const sx of [-1, 1]) add(M(0x16181f), sx * 0.09, 0.07, 0.19, [0.03, 0.035, 0.025]);
  const halo = new THREE.Mesh(sph, new THREE.MeshBasicMaterial({ color: 0xaeeaff, transparent: true, opacity: 0.24, depthWrite: false }));
  halo.renderOrder = 8; g.add(body, halo); K.hold(g);
  g.body = body; g.halo = halo; g.mats = mats; g.size = TADG.small; g.flashT = 0;
  return g;
}
T.tadGame = scene({
  name: "Tadpole (как в игре)", short: "Tadpole · игра", slot: "R", key: "R · компаньон: Головастик (как в игре сейчас)", loop: 6.4,
  now: "Это и есть игра сейчас (Units.ts): модель головастика и плоский пузырь. Нарисовано здесь для сравнения со стилем «Головастик» у остальных умений.",
  time: "Летит к своему чемпиону, ближайшему к курсору, 12 м/с (до 10 м), едет 4 с; 40 здоровья пузыря принимают весь урон носителя; езда до конца — половина оставшегося лечит носителя.",
  neu: "Тёмно-синий головастик с бледным брюшком и глазками в пузыре: пузырь — плоская бледно-голубая сфера, видная насквозь (24%), без света и блика, слегка дышит. Команда: летит к союзнику, на нём пузырь раздувается до 1,5 м и закрывает его целиком, головастик плавает внутри по кругу. Удар по носителю — пузырь вздувается на миг, головастик вспыхивает. Езда до конца — лечение, головастик возвращается к Чанчу.",
  parts: "Модель из сфер (тун в игре), пузырь — MeshBasic сфера, прозрачность 0,24.",
  cost: "Лёгкий.",
  summary: "Как в игре сейчас: головастик в плоском бледно-голубом пузыре, на союзнике пузырь закрывает его целиком, на ударе вздувается",
  place() { squat(); K.hero.position.set(0, 0, 4); K.ally.visible = true; K.ally.position.set(-2.4, 0, 0.4); K.foe.position.set(1.8, 0, -4.2); K.face(K.foe, K.ally.position); K.face(K.ally, K.foe.position); K.face(K.hero, K.ally.position); },
  make(e) { if (!e.tadM) e.tadM = tadModel(); e.tad = { mode: "follow" }; e.tadM.size = TADG.small; e.tadM.halo.scale.setScalar(TADG.small); },
  script(e, t, dt, ev) {
    const m = e.tadM, g = e.tad, ally = K.ally;
    const home = K.hero.position.clone().addScaledVector(fwdOf(K.hero.rotation.y + (140 * Math.PI) / 180), 1.4).setY(TADG.h);
    if (!g.p) g.p = home.clone();
    const host = V(ally.position.x, TADG.h, ally.position.z);
    if (ev(0.3)) g.mode = "go";
    if (g.mode === "follow") g.p.lerp(home, Math.min(1, dt * 6));
    if (g.mode === "go") { const d = host.clone().sub(g.p), l = d.length(), st = TADG.spd * dt; if (l <= st) { g.p.copy(host); g.mode = "ride"; g.t0 = t; } else g.p.addScaledVector(d, st / l); }
    if (g.mode === "ride") { g.p.copy(host); if (t - g.t0 >= TADG.dur) { g.mode = "back"; e.healRing(ally); e.healMotes(ally, 14); } }
    if (g.mode === "back") { const d = home.clone().sub(g.p), l = d.length(), st = 7 * dt; if (l <= st) { g.p.copy(home); g.mode = "follow"; } else g.p.addScaledVector(d, st / l); }
    const riding = g.mode === "ride", time = K.time;
    m.position.set(g.p.x, g.p.y + Math.sin(time * 3) * 0.06, g.p.z);
    const size = riding ? TADG.ride : TADG.small;
    m.flashT = Math.max(0, m.flashT - dt);
    const s = m.halo.scale.x + (size * (1 + Math.sin(time * 5) * 0.03) + (m.flashT > 0 ? 0.12 : 0) - m.halo.scale.x) * Math.min(1, dt * 12);
    m.halo.scale.setScalar(s);
    const a = time * 2.6, r = riding ? TADG.ride * 0.72 : 0;
    m.body.position.set(Math.sin(a) * r, riding ? Math.sin(time * 1.7) * 0.3 : 0, Math.cos(a) * r);
    m.body.rotation.y = (riding ? a + Math.PI / 2 : Math.atan2(K.hero.position.x - g.p.x, K.hero.position.z - g.p.z) * 0 + K.hero.rotation.y) + Math.sin(time * 14) * 0.25;
    const f = (m.flashT / TADG.flash) * 0.9; for (const mt of m.mats) mt.emissive.setRGB(f, f * 0.85, f * 0.7);
    // The enemy shoots the host: the bubble takes it.
    if (ev(1.6) || ev(2.5) || ev(3.3)) { K.face(K.foe, ally.position); const from = K.hand(K.foe, 1.1), to = V(ally.position.x, 1.1, ally.position.z), dir = to.clone().sub(from).setY(0).normalize();
      e.pop(from, 0.6, 0.12, { foe: true, a: 0.8 });
      e.shoot({ from, dir, len: Math.hypot(to.x - from.x, to.z - from.z) - 1.4, spd: 22,
        fly: (sh, h) => { e.EST.ax(h.clone().addScaledVector(sh.dir, -0.25), sh.dir, 0.7, 0.22, 1, 0.6); e.EG.bb(h, 0.55, 0.9, 0.7); },
        end: (sh) => { m.flashT = TADG.flash; e.pop(sh.hit, 0.6, 0.12, { foe: true, a: 0.6 }); } }); }
  },
});

// Into his kit: his chosen take first, then a take per button, then the takes not chosen.
const kit = K.kits.gulp, old = kit.takes;
kit.takes = { goo: old.goo, ...T, bubbles: old.bubbles, pond: old.pond };
kit.note = "Пятый проход (10 декабря 2026): болото светлее и чище — его полупрозрачное кобальтовое желе поверх пола с едва заметными пятнами светлой грязи, медленные светлые разводы на плёнке; без обводки по краю: край неровный (лопасти и заливы по шуму), чуть глубже у самого края и мокрая кромка с разрывами, потом просто тает. Четвёртый проход: «Кобальт» + «Желе»; волны оседают быстрее (венец, раскачивание щита, вмятины, стекание, кольцо лечения, отскок тела); щиты круглые, внутри — медленные облака плотнее и мягкие светлые складки. На полу при приземлениях ничего не остаётся; Big Gulp — огромный извивающийся язык. Вкладки: основной цикл (Spitball, Tongue, Open Wide), Belly Flop и Hitchhiker, Spit Out (союзник через Tongue), Bog, Big Gulp, Tadpole (как в игре). Стиль «Головастик» остался в переключателях. Телеграфы игры нарисованы для контекста. B «Пузыри» и C «Пруд» оставлены для сравнения.";
})();
