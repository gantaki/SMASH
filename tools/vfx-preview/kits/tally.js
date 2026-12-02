// Tally: patina green, sun-bleached canvas, brass. Gunpowder, brass and clockwork: crisp tracers along the real path,
// a short muzzle light, smoke that drifts and lingers, ticks and clicks made visible. Patina is the light (glow,
// rings, tracer halos), powder the hot core of every shot, brass the metal (casings, spring, wire, the Ticker's shell);
// brass is the light of one button only, the Drumfire, as in its approved Spine effect.
(() => {
const { THREE, V, rand, TAU, easeOut, easeOut3, clamp01, rgb } = K;
const PATINA = "#40d9a0", BRASS = "#d9b358", POWDER = "#fff3c4", DEEP = "#14694e", DARK = "#0f2a26";
const POW = rgb(POWDER), BR = rgb(BRASS);
// Brass as light (the Drumfire, the spring, the wire): powder core, brass body, patina where it cools.
const BRASS_PAL = { hot: POWDER, main: BRASS, deep: "#7a6a2c", dark: DARK };
// Wire on the floor: a duller brass, so the knots end in brass and not in white on the pale sand.
const WIRE_PAL = { hot: "#f0dc9a", main: "#b8923e", deep: "#5e4c1e", dark: DARK };
// Powder smoke: a sun-bleached grey-green, normal blend.
const SMOKE = "#6e7f74";

// The muzzle: `off` m in front of the figure, a little to its right, at shot height (the Spine flashes sit there).
const fwdOf = (fig = K.hero) => V(Math.sin(fig.rotation.y), 0, Math.cos(fig.rotation.y));
const muz = (off = 0.9, fig = K.hero) => { const f = fig.rotation.y; return V(fig.position.x + Math.sin(f) * off + Math.cos(f) * 0.2, 1.15, fig.position.z + Math.cos(f) * off - Math.sin(f) * 0.2); };
const sparks = (p, n, dx, dz, spd = 7, cone = 0.6, col2 = K.P1) => K.P.emit(p.x, p.y, p.z, { n, spd, dx, dz, cone, up: 0.3, vy: 1, col: [1, 1, 0.92], col2, life: 0.28, size: 0.22, drag: 3, grav: 5 });
// A puff of powder smoke that drifts up and along `dir`, and lingers.
const puff = (p, dir, op = 0.3, life = 1.4, s0 = 0.4, s1 = 1.6) => K.smoke(p.x + rand(-0.1, 0.1), p.y, p.z + rand(-0.1, 0.1), V(dir.x * rand(0.6, 1.2), rand(0.35, 0.6), dir.z * rand(0.6, 1.2)), life * rand(0.85, 1.15), s0, s1, op, SMOKE);
// Stand-in for a Spine flash (the approved effect stays in the game): a short powder flare.
const spineFlash = (p, size, dur = 0.07) => K.flare(p.x, p.y, p.z, size, dur, POWDER);

// ---------- a bullet: hot head + crisp tracer, flown along the real path; onEnd(point) where it stops ----------
function bullet({ from, dir, dist, speed, len, width, gain = 1.3, pal, head = 0.35, onEnd, glow = 5 }) {
  const b = K.beam(width, 0.25, gain, { pal, hot: 1.6 });
  const s = K.sprite((pal ?? K.pal).hot); s.scale.setScalar(head); s.renderOrder = 9; b.add(s);
  const d0 = dir.clone().normalize(), fly = dist / speed, dur = fly + len / speed + 0.02;
  let done = false;
  K.fade(b, dur, (k) => {
    const t = k * dur, front = t * speed, h = Math.min(front, dist), tail = Math.max(0, front - len);
    const L = h - tail;
    b.visible = L > 0.02;
    const hp = from.clone().addScaledVector(d0, h);
    K.aim(b, hp, d0, Math.max(0.02, L));
    s.position.copy(hp); s.visible = front < dist;
    if (front < dist) K.glow(hp.x, hp.y, hp.z, glow, (pal ?? K.pal).main);
    if (!done && front >= dist) { done = true; onEnd?.(hp); }
  });
  return b;
}

// ---------- local parts (core.js lacks them) ----------
// Smoke left along a shot's path: a camera-facing strip, normal blend, noise pinned to the path and drifting across
// it as it ages; revealed behind the head (uK), then widens, rises and thins.
const STRIP_VERT = `uniform vec3 uP0,uP1; uniform float uW,uRise; varying vec2 vUv;
void main(){ vUv=uv; vec3 c=mix(uP0,uP1,uv.y)+vec3(0.0,uRise*uv.y,0.0); vec3 d=normalize(uP1-uP0);
  vec3 side=normalize(cross(d,normalize(cameraPosition-c))); gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.x-0.5)*uW,1.0); }`;
const SMOKE_FRAG = `uniform float uAge,uLen,uOp,uK,uSeed; uniform vec3 uTint; ${K.GLSL.PALU} varying vec2 vUv; ${K.GLSL.NOISE}
void main(){ float s=vUv.y*uLen; float a=abs(vUv.x-0.5)*2.0;
  float n=fbm(vec3(s*0.7+uSeed,(vUv.x-0.5)*1.4-uAge*0.9,uAge*0.3));
  float body=exp(-a*a*2.2)*smoothstep(0.0,0.6,s)*smoothstep(uLen,uLen-0.5,s)*smoothstep(uK*uLen+0.05,uK*uLen-0.8,s);
  float al=body*smoothstep(0.3,0.75,n+0.1)*uOp;
  gl_FragColor=vec4(uTint,al);
  ${K.GLSL.END}`;
function smokeTrail(a, b, { op = 0.3, w0 = 0.12, w1 = 0.7, rise = 0.5, life = 1.3, speed = 30 } = {}) {
  const L = a.distanceTo(b);
  const m = K.mat(STRIP_VERT, SMOKE_FRAG, { uP0: { value: a.clone() }, uP1: { value: b.clone() }, uW: { value: w0 }, uRise: { value: 0 }, uAge: { value: 0 }, uLen: { value: L }, uOp: { value: 0 }, uK: { value: 0 }, uTint: { value: K.col(SMOKE) } }, { additive: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 24), m); mesh.frustumCulled = false; mesh.renderOrder = 6;
  const reveal = L / speed, dur = reveal + life;
  K.fade(mesh, dur, (k) => { const t = k * dur, u = m.uniforms, age = clamp01((t - reveal * 0.5) / life);
    u.uK.value = clamp01(t / reveal); u.uAge.value = age; u.uW.value = w0 + (w1 - w0) * Math.sqrt(age); u.uRise.value = rise * age;
    u.uOp.value = op * Math.min(1, t / 0.05) * (1 - age) ** 0.8; });
  return mesh;
}

// The drum on the floor around her feet: `count` chambers, uN of them loaded (fractional = the one going in), turned
// by uRot; uFlash a ring when it closes. Seen only while it counts (a reload, a refill, the Drumfire's four slugs).
const DRUM_FRAG = `uniform float uA,uN,uCount,uRot,uFlash; ${K.GLSL.PALU} varying vec3 vL; ${K.GLSL.NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float v=0.0;
  for(int i=0;i<6;i++){ float fi=float(i); if(fi>=uCount) break;
    float ang=fi/uCount*6.2831853+uRot; vec2 c=vec2(sin(ang),cos(ang))*0.6; float d=length(p-c);
    float lit=clamp(uN-fi,0.0,1.0);
    v+=exp(-pow((d-0.12)*30.0,2.0))*0.22;                       // the empty chamber's rim
    v+=smoothstep(0.15,0.07,d)*lit*0.42+exp(-d*d*260.0)*lit*0.32; // a round in it, its primer hot
  }
  float rim=exp(-pow((r-0.86)*34.0,2.0))*0.22+exp(-pow((r-0.3)*44.0,2.0))*0.12;
  v=(v+rim)*uA+uFlash*0.6*exp(-pow((r-0.86)*9.0,2.0));
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.1)*smoothstep(0.02,0.2,v)*0.85,1.0);
  ${K.GLSL.END}`;
const DRUM_R = 1.35; // the drum's scale: chambers at 0.8 m, clear of the team ring under her
function drum(count, pal) { const m = K.floorMesh(DRUM_FRAG, 1, { uA: { value: 0 }, uN: { value: 0 }, uCount: { value: count }, uRot: { value: 0 }, uFlash: { value: 0 } }, { pal }); K.under(m, 0.4); m.scale.setScalar(DRUM_R); m.visible = false; return m; }
const chamberAt = (m, i, count) => { const a = (i / count) * TAU + m.material.uniforms.uRot.value; return V(m.position.x + Math.sin(a) * 0.6 * DRUM_R, 0.15, m.position.z + Math.cos(a) * 0.6 * DRUM_R); };

// The Ticker's fuse on the floor: a ring of 12 dashes around the mine, burnt down to uK, a hot spark where it burns.
const FUSE_FRAG = `uniform float uA,uK,uLit; ${K.GLSL.PALU} varying vec3 vL; ${K.GLSL.NOISE}
void main(){ vec2 p=vL.xz; float r=length(p); float f=fract(atan(p.x,-p.y)/6.2831853+1.0);
  float band=exp(-pow((r-0.8)*26.0,2.0));
  float dash=smoothstep(0.44,0.36,abs(fract(f*12.0)-0.5));
  float left=smoothstep(uK+0.004,uK-0.004,f);
  float spark=exp(-pow((f-uK)*50.0,2.0))*exp(-pow((r-0.8)*14.0,2.0))*uLit;
  float v=(band*dash*(0.18+0.85*left*uLit)+spark*1.4)*uA;
  gl_FragColor=uUnder>0.0?vec4(uDark,clamp(v,0.0,1.0)*uUnder):vec4(palCol(v*1.25)*smoothstep(0.02,0.2,v),1.0);
  ${K.GLSL.END}`;

// A spring of light (Overwind): a tube wound round her, kept up to uK of its length, hot where it lets go.
const FRES_VERT = `varying vec3 vN; varying vec3 vV; varying vec2 vUv; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vUv=uv; gl_Position=projectionMatrix*mv; }`;
const COIL_FRAG = `uniform float uK,uA,uGain; ${K.GLSL.PALU} varying vec3 vN; varying vec3 vV; varying vec2 vUv; ${K.GLSL.NOISE}
void main(){ float along=vUv.x; float keep=smoothstep(uK+0.003,uK-0.003,along); if(keep<=0.0) discard;
  float face=abs(dot(normalize(vN),normalize(vV)));
  float tip=exp(-pow((along-uK)*70.0,2.0));
  float v=((0.3+0.5*pow(face,1.5))*(0.6+0.4*along)+tip*0.9)*uA;
  vec3 c=mix(uMid,uYel,tip*0.7+0.15*pow(face,4.0));
  gl_FragColor=vec4(c*v*keep*uGain,1.0);
  ${K.GLSL.END}`;
class Helix extends THREE.Curve {
  constructor(r, y0, y1, turns) { super(); this.r = r; this.y0 = y0; this.y1 = y1; this.turns = turns; }
  getPoint(t, o = new THREE.Vector3()) { const a = t * this.turns * TAU; return o.set(Math.cos(a) * this.r * (1 - 0.12 * t), this.y0 + (this.y1 - this.y0) * t, Math.sin(a) * this.r * (1 - 0.12 * t)); }
}

// A net of brass wire as a tent: diamond mesh along the cone, knots at the crossings, a weighted hem.
const NETDOME_FRAG = `uniform float uA,uN,uM,uGain; ${K.GLSL.PALU} varying vec2 vUv; ${K.GLSL.NOISE}
void main(){ vec2 q=vec2(vUv.x*uN+vUv.y*uM,vUv.x*uN-vUv.y*uM);
  vec2 d=abs(fract(q+0.5)-0.5); vec2 fw=fwidth(q)*0.9;
  vec2 l=1.0-smoothstep(vec2(0.045)-fw,vec2(0.045)+fw,d);
  float line=max(l.x,l.y), knot=l.x*l.y;
  float hem=exp(-pow(vUv.y*22.0,2.0));
  float v=(line*0.7+knot*0.7+hem*0.55)*smoothstep(0.96,0.72,vUv.y)*uA;
  vec3 c=mix(uMid,uYel,clamp(knot+hem*0.4,0.0,1.0));
  gl_FragColor=vec4(c*v*uGain,1.0);
  ${K.GLSL.END}`;
function netDome() {
  const g = new THREE.CylinderGeometry(0.1, 1.0, 2.0, 40, 1, true).translate(0, 1.0, 0);
  const m = K.mat(`varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`, NETDOME_FRAG, { uA: { value: 1 }, uN: { value: 9 }, uM: { value: 3.5 } }, { side: THREE.DoubleSide, pal: BRASS_PAL });
  m.uniforms.uGain.value = 0.75;
  m.uniforms.uSeed.value = 0;
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; return mesh;
}

// Brass that falls: spent casings and cogs, real meshes under gravity, hot when they leave and cooling.
const CASE_GEO = new THREE.CylinderGeometry(0.028, 0.028, 0.1, 8); CASE_GEO.shared = true;
const COG_GEO = (() => { const s = new THREE.Shape(), n = 8;
  for (let i = 0; i < n * 2; i++) { const a0 = (i / (n * 2)) * TAU, a1 = ((i + 1) / (n * 2)) * TAU, r = i % 2 ? 0.78 : 1;
    if (i === 0) s.moveTo(Math.cos(a0) * r, Math.sin(a0) * r); s.lineTo(Math.cos(a0) * r, Math.sin(a0) * r); s.lineTo(Math.cos(a1) * r, Math.sin(a1) * r); }
  const hole = new THREE.Path(); hole.absarc(0, 0, 0.3, 0, TAU, true); s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.28, bevelEnabled: false }).center(); g.shared = true; return g; })();
function brassBit(geo, p, v, { size = 1, life = 1.1, hot = 0.8, spinK = 14 } = {}) {
  const m = new THREE.Mesh(geo, K.stdMat(BRASS, { metalness: 0.8, roughness: 0.35, emissive: POWDER, emissiveIntensity: hot }));
  m.position.copy(p); m.scale.setScalar(size);
  const spin = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spinK);
  K.fade(m, life, (k, dt = 0) => { v.y -= 16 * dt; m.position.addScaledVector(v, dt);
    if (m.position.y < 0.04 * size + 0.02 && v.y < 0) { m.position.y = 0.04 * size + 0.02; v.set(v.x * 0.45, -v.y * 0.3, v.z * 0.45); spin.multiplyScalar(0.6); }
    m.rotation.x += spin.x * dt; m.rotation.y += spin.y * dt; m.rotation.z += spin.z * dt;
    m.material.emissiveIntensity = hot * Math.max(0, 1 - k * 2.5); m.scale.setScalar(size * Math.min(1, (1 - k) * 6)); });
  return m;
}
const casings = (p, side, n) => { for (let i = 0; i < n; i++) brassBit(CASE_GEO, p.clone().add(V(rand(-0.06, 0.06), 0, rand(-0.06, 0.06))), V(side.x * rand(0.6, 1.8), rand(1.2, 3), side.z * rand(0.6, 1.8)), { life: rand(1, 1.3), hot: 0.7 }); };
// Stun: three patina motes circling the head.
const stunMotes = (f) => { const a = K.time * 7; for (const q of [a, a + TAU / 3, a + 2 * TAU / 3]) K.P.emit(f.x + Math.cos(q) * 0.4, 2.15, f.z + Math.sin(q) * 0.4, { spd: 0, col: POW, col2: K.P0, life: 0.12, size: 0.2 }); };
// A wall to slam into (stone: it does not break).
const wallMesh = (w, x, z, rotY = 0) => { const m = new THREE.Mesh(K.blockGeo(w, 1.8, 0.7, 3), K.stdMat("#8f877a")); m.position.set(x, 0.9, z); m.rotation.y = rotY; return m; };
const slam = (p, along) => { K.flash(p.x, 1.2, p.z, 25, 0.35, POWDER); K.flare(p.x, 1.1, p.z, 2.6, 0.18, POWDER); K.debris(p.x + along.x * 0.3, p.z + along.z * 0.3, 6, { mat: K.stdMat("#8f877a"), size: [0.07, 0.15], up: [3, 6], trail: false }); K.dustRing(p.x, p.z, 0.5, 6, { op: 0.28, speed: 2 }); };

K.kit("tally", {
  name: "Tally", body: "#5d7f6c",
  pal: { hot: POWDER, main: PATINA, deep: DEEP, dark: DARK, yel: "#e2f3c4" },
  note: "Язык Тэлли — порох, латунь, часовая пружина. Патина — свет (свечение, кольца, ореол трассера), порох — горячее ядро каждого выстрела, латунь — металл: гильзы, пружина, проволока сети, корпус Тикера. Светом латунь становится на одной кнопке — Drumfire, как в его одобренном Spine. Так латунь остаётся акцентом-предметом, а не второй темой. Её Spine-вспышки, попадания, Kickback, Overwind, прицел винтовки и взрыв Тикера одобрены и остаются; код рисует то, чего Spine не может: трассер по настоящему пути, свет пули, дым, который висит, гильзы и шестерни под гравитацией, счёт барабана щелчками, сеть и фитиль Тикера.",
  takes: {
    six: {
      name: "Six-Shooter · Fanfire", short: "Six-Shooter", slot: "ЛКМ", key: "ЛКМ (Shift — EX)", how: "hybrid", loop: 2.4,
      cam: { pos: [0, 9.5, 10], look: [0, 0.6, 0.6] },
      now: "Spine-вспышка на каждом выстреле и Spine-попадание; пуля — точка с конусом-трассером; перезарядка видна только по пипсам над полоской здоровья.",
      neu: "Шесть пуль через 0,18 с, каждая жёстче: трассер толще и ярче (3 → 10 урона), ствол между выстрелами греется патиной, дым от выстрелов копится и висит нитью вдоль пути. Пустой барабан: шесть гильз падают из руки (латунь, горячие, под гравитацией), у ног проступает барабан — шесть камор загораются по одной со щелчком, барабан доворачивается на 60° за патрон, на последнем — кольцо. Каждый второй цикл — EX Fanfire: замах 0,25 с, рука наливается порохом; шесть трассеров веером по 6° разом, один удар — отбрасывание. Вспышки у ствола и попадания здесь — заглушки Spine-эффектов.",
      time: "Выстрел каждые 0,18 с · 30 м/с · 9 м · урон 3/4/5/6/8/10 · перезарядка 0,8 с · EX: замах 0,25 с, 6 × 6°, отбрасывание 4,5 → 1,5 м",
      parts: "beam + спрайт (пуля), полоса дыма (свой шейдер), барабан на полу (свой шейдер), гильзы (меши), smoke", cost: "Дёшево: пуля — 2 draw call, полоса дыма — 1, барабан — 2 (с подложкой); без марша.",
      summary: "Трассер по пути, жёстче к шестой пуле; дым висит нитью; перезарядка — гильзы и барабан, щёлкающий по каморе. EX — веер из шести.",
      init() { this.n = 0; this.pushed = false; this.drum = K.hold(drum(6)); this.heat = K.hold(K.sprite(PATINA)); this.heat.renderOrder = 9; this.heat.visible = false; },
      restart() { this.n++; this.hv = 0; this.pushed = false; },
      frame(t, dt, ev) {
        const ex = this.n % 2 === 1, h = K.hero, DMG = [3, 4, 5, 6, 8, 10];
        h.position.set(2.6, 0, 3.6); const aimD = V(-6, 0, -5.4).normalize();
        if (!this.pushed) K.foe.position.copy(h.position).addScaledVector(aimD, ex ? 4 : 8); 
        K.face(h, h.position.clone().add(aimD));
        const fwd = fwdOf(h), side = V(Math.cos(h.rotation.y), 0, -Math.sin(h.rotation.y));
        const m = muz(0.9);
        this.hv = Math.max(0, (this.hv ?? 0) - dt * 0.7);
        let rs;
        if (!ex) {
          const t0 = 0.25;
          for (let i = 0; i < 6; i++) if (ev(t0 + i * 0.18)) {
            const k = DMG[i] / 10, foe = K.foe.position, lat = rand(-0.12, 0.12);
            const tgt = V(foe.x - aimD.x * 0.35 + aimD.z * lat, 1.15, foe.z - aimD.z * 0.35 - aimD.x * lat), dir = tgt.clone().sub(m), dist = dir.length();
            spineFlash(m, 0.5 + 0.8 * k);
            bullet({ from: m, dir, dist, speed: 30, len: 1.1, width: 0.07 + 0.12 * k, gain: 0.9 + 0.7 * k, head: 0.2 + 0.25 * k, glow: 2 + 3 * k,
              onEnd: (p) => { K.flare(p.x, p.y, p.z, 0.6 + 1.2 * k, 0.1, POWDER); sparks(p, Math.round(4 + 10 * k), -fwd.x, -fwd.z, 4 + 4 * k, 0.8); K.hop(0.03 + 0.1 * k); if (i === 5) { K.flash(p.x, 1.2, p.z, 40, 0.2); K.wave(foe.x, foe.z, 0.3, 1.0, 0.25, 0.15, 0.6); } } });
            smokeTrail(m.clone().addScaledVector(fwd, 0.4), tgt, { op: 0.06 + 0.2 * k, w0: 0.08, w1: 0.35 + 0.35 * k, life: 1.1 });
            puff(m, fwd, 0.12 + 0.2 * k, 1.2, 0.25, 0.9 + 0.6 * k);
            this.hv = Math.min(1, this.hv + 0.12 + 0.18 * k);
          }
          rs = t0 + 5 * 0.18 + 0.06;
        } else {
          const cast = 0.2, fire = cast + 0.25;
          if (t >= cast && t < fire) { const q = (t - cast) / 0.25, hp = muz(0.6); K.glow(hp.x, hp.y, hp.z, 10 * q, POWDER); if (dt > 0) K.P.emit(hp.x, hp.y, hp.z, { spd: 0.5, col: POW, col2: K.P0, life: 0.15, size: 0.12 + 0.18 * q, jit: 0.25 }); }
          if (ev(fire)) {
            spineFlash(m, 2.2, 0.1); K.flash(m.x, 1.3, m.z, 25, 0.2);
            K.gust(h.position.x, h.position.z, h.rotation.y, { r: 3, arc: 0.3, dur: 0.22, len: 0.35, a: 0.6, under: 0.4 });
            const foe = K.foe.position; let hit = false;
            for (let i = 0; i < 6; i++) {
              const a = ((i - 2.5) * 6 * Math.PI) / 180, d = fwd.clone().applyAxisAngle(V(0, 1, 0), a);
              const toFoe = V(foe.x - m.x, 0, foe.z - m.z), along = toFoe.dot(d), off = Math.abs(toFoe.x * d.z - toFoe.z * d.x);
              const hits = along > 0 && off < 0.6;
              bullet({ from: m, dir: d, dist: hits ? along - 0.35 : 9, speed: 30, len: 1.1, width: 0.11, gain: 1.4, head: 0.35, glow: 4,
                onEnd: (p) => { if (!hits) return; if (!hit) { hit = true; K.flare(p.x, p.y, p.z, 2.4, 0.14, POWDER); sparks(p, 22, fwd.x, fwd.z, 8, 0.9); const dd = Math.hypot(foe.x - h.position.x, foe.z - h.position.z), kb = 4.5 - (3 * clamp01((dd - 2) / 7)); K.pushDir(fwd, kb, 0.25); this.pushed = true; K.hop(0.2); K.flash(p.x, 1.2, p.z, 60, 0.25); } } });
              if (i % 2 === 0) smokeTrail(m.clone().addScaledVector(d, 0.2), m.clone().addScaledVector(d, hits ? along : 9), { op: 0.18, w0: 0.1, w1: 0.6, life: 1.2 });
            }
            for (let i = 0; i < 4; i++) puff(m, fwd, 0.3, 1.5, 0.4, 1.8);
            this.hv = 1;
          }
          rs = fire + 0.1;
        }
        // The barrel's heat between shots: patina, growing with each round, cooling after.
        this.heat.visible = this.hv > 0.02;
        if (this.heat.visible) { const hp = muz(0.62); this.heat.position.copy(hp); this.heat.scale.setScalar(0.18 + 0.3 * this.hv); this.heat.material.opacity = 0.75 * this.hv; K.glow(hp.x, hp.y, hp.z, 3 * this.hv); }
        // Reload: the casings drop, the drum counts back to six, a chamber a click.
        if (ev(rs)) casings(K.hand(h, 1.0), side, 6);
        const r = t - rs, dm = this.drum, u = dm.material.uniforms;
        dm.visible = r >= 0 && r < 0.8 + 0.35; dm.position.set(h.position.x, 0.05, h.position.z);
        if (dm.visible) {
          const q = clamp01(r / 0.8) * 6, i = Math.min(5, Math.floor(q)), fr = q - Math.floor(q);
          u.uN.value = q; u.uRot.value = -(i + easeOut3(Math.min(1, fr * 2.5))) * (TAU / 6) * (r < 0.8 ? 1 : 0) - (r >= 0.8 ? 6 * TAU / 6 : 0);
          u.uA.value = Math.min(1, r / 0.08) * (r < 0.8 ? 0.75 : 0.75 * Math.max(0, 1 - (r - 0.8) / 0.35));
          u.uFlash.value = r >= 0.8 ? 1.1 * Math.max(0, 1 - (r - 0.8) / 0.25) : 0;
          for (let c = 0; c < 6; c++) if (ev(rs + ((c + 1) * 0.8) / 6 - 0.001)) { const p = chamberAt(dm, c, 6); K.flare(p.x, 0.2, p.z, 0.45, 0.08, POWDER); }
          if (ev(rs + 0.8)) { K.wave(h.position.x, h.position.z, 0.9, 1.5, 0.25, 0.1, 0.5); }
        }
      },
    },
    longshot: {
      name: "Longshot", slot: "ПКМ", key: "ПКМ · винтовка", how: "hybrid", loop: 3.0, wide: true,
      cam: { wide: [0, 16, 13], wideLook: [0, 0.5, 0.5] },
      now: "Spine-блик прицела на замахе, Spine-вспышка, Spine-петля на пуле и Spine-попадание (на пробое ×0,7); пуля — точка с трассером 2,6 м.",
      neu: "Замах 0,8 с: Spine-прицел остаётся (здесь — заглушка-блик). Выстрел: тяжёлый трассер 2,6 м летит 17 м по настоящему пути, свет пули едет с ней; за ним по всему пути остаётся тонкая остывающая линия патины и полоса порохового дыма, которая висит ещё секунду, расползается и поднимается. Пробой ящика: щепки, ящик сдвинут, трассер тоньше (28 → 21); пробой врага: искры насквозь, ещё тоньше (21 → 14); на дальности пуля гаснет.",
      time: "Замах 0,8 с · 30 м/с · 17 м · пробой 2 · 28 → 21 → 14",
      parts: "beam ×2 (трассер, остывающая линия), спрайт, полоса дыма, debris (щепки)", cost: "Дёшево: 4 draw call на выстрел, без марша.",
      summary: "Трассер по всем 17 м, за ним — остывающая линия и висящий дым; тоньше на каждом пробое.",
      init() {
        this.crate = K.hold(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), K.stdMat("#8a6a44")));
        this.bul = K.hold(K.beam(0.2, 0.25, 1.5, { hot: 1.6 })); this.head = K.hold(K.sprite(POWDER)); this.head.renderOrder = 9;
        this.burn = K.hold(K.beam(0.16, 0, 0.55, { hot: 0.35 })); this.restart();
      },
      restart() { this.k = 1; this.cr = 1; this.crate.position.set(-2.5, 0.5, 0.8); this.crate.rotation.set(0, 0.2, 0); },
      frame(t, dt, ev) {
        const h = K.hero; h.position.set(-7.5, 0, 1); K.face(h, V(10, 0, 1));
        K.foe.position.set(3, 0, 0.8);
        const m = muz(1.1), dir = V(1, 0, 0), cast = 0.2, fire = cast + 0.8, sp = 30, R = 17;
        const crateX = -2.5;
        // Wind-up: stand-in for the Spine rifle glint (it stays).
        if (t >= cast && t < fire) { const q = (t - cast) / 0.8; K.glow(m.x, m.y, m.z, 4 + 6 * q); if (dt > 0 && Math.random() < 0.5) K.P.emit(m.x, m.y, m.z, { spd: 0.2, col: POW, col2: K.P0, life: 0.12, size: 0.15 + 0.2 * q }); }
        if (ev(fire)) { spineFlash(m, 2.6, 0.1); K.flash(m.x, 1.3, m.z, 35, 0.2); for (let i = 0; i < 3; i++) puff(m, dir, 0.35, 1.6, 0.4, 1.8); smokeTrail(m.clone().addScaledVector(dir, 0.3), m.clone().addScaledVector(dir, R), { op: 0.5, w0: 0.14, w1: 0.9, rise: 0.6, life: 1.4, speed: sp }); }
        const s = t - fire, front = s * sp, hd = Math.min(front, R), tail = Math.max(0, front - 2.6);
        this.bul.visible = s >= 0 && hd - tail > 0.02; this.head.visible = s >= 0 && front < R;
        this.burn.visible = s >= 0 && s < R / sp + 0.4;
        if (this.burn.visible || this.bul.visible) {
          const hp = m.clone().addScaledVector(dir, hd);
          // Through the crate, then the foe: weaker each time.
          const cD = crateX - m.x - 0.5, fD = K.foe.position.x - m.x - 0.4;
          if (ev(fire + cD / sp)) { const p = m.clone().addScaledVector(dir, cD); K.flare(p.x, p.y, p.z, 1.4, 0.1, POWDER); K.debris(p.x + 0.5, p.z, 9, { mat: K.stdMat("#a98352"), size: [0.04, 0.09], speed: [3, 7], up: [2, 5], trail: false, life: [0.6, 0.9] }); this.k = 0.75; this.cr = 0; }
          if (ev(fire + fD / sp)) { const p = m.clone().addScaledVector(dir, fD); K.flare(p.x, p.y, p.z, 2, 0.12, POWDER); sparks(p.clone().add(V(0.8, 0, 0)), 18, 1, 0, 9, 0.35); K.hop(0.2); K.flash(p.x, 1.2, p.z, 25, 0.2); this.k = 0.5; }
          const u = this.bul.material.uniforms; u.uW.value = 0.2 * this.k; u.uGain.value = 1.5 * (0.5 + 0.5 * this.k);
          K.aim(this.bul, hp, dir, Math.max(0.02, hd - tail)); this.head.position.copy(hp); this.head.scale.setScalar(0.45 * (0.6 + 0.4 * this.k));
          if (front < R) K.glow(hp.x, hp.y, hp.z, 3);
          K.aim(this.burn, hp, dir, Math.max(0.02, hd)); this.burn.material.uniforms.uFade.value = front < R ? 0.55 : 0.55 * Math.max(0, 1 - (s - R / sp) / 0.4);
        }
        if (this.cr !== undefined && this.cr < 0.25) { this.cr += dt; this.crate.position.x += dt * 4 * (1 - this.cr / 0.25); this.crate.rotation.y += dt * 1.5; }
      },
    },
    kickback: {
      name: "Kickback", slot: "Пробел", key: "Пробел · отдача", how: "hybrid", loop: 2.6, wide: true,
      cam: { wide: [0, 13, 11], wideLook: [-0.5, 0.6, 0.5] },
      now: "Spine-залп (вспышка, струи, фронт на 3,4 м) и конус-телеграф; её отлёт на 5 м ничем не отмечен; барабан пополняется молча.",
      neu: "Spine-залп остаётся (здесь — заглушка-конус). Код: пороховой дым, который висит в конусе и плывёт вперёд; её отбрасывает на 5 м — за ней короткая лента патины на уровне пояса и два тёмных следа сапог на полу, пыль у ног; там, где она встала, барабан щёлкает полным разом: шесть камор загораются вместе и кольцо. Враг улетает на 3 м в стену: вспышка, каменная крошка, оглушение 1 с.",
      time: "Замах 0,2 с · конус 3,5 м, 35° · враг 3 м · она 5 м за 0,25 с · оглушение 1 с",
      parts: "ribbon, line ×2 (следы, нормальное смешение), барабан, smoke, debris", cost: "Дёшево: лента и два плоских шейдера.",
      summary: "Висящий пороховой дым в конусе; лента и следы сапог её отлёта; барабан щёлкает полным там, где она встала.",
      init() {
        this.wall = K.hold(wallMesh(4, 5.3, 0.8, Math.PI / 2));
        this.trail = K.hold(K.ribbon(0.8, 0.4, 0.65, { rough: 0.5, headSoft: 0.5 })); this.trail.visible = false;
        this.skids = [-0.18, 0.18].map((o) => { const l = K.hold(K.line(5, 0.12, { style: 1 })); l.material.blending = THREE.NormalBlending; l.material.uniforms.uUnder.value = 0.32; l.rotation.y = -Math.PI / 2; l.userData.o = o; l.visible = false; return l; });
        this.drum = K.hold(drum(6)); this.stun = 0;
      },
      restart() { this.stun = 0; },
      frame(t, dt, ev) {
        const h = K.hero, cast = 0.2, fire = cast + 0.2, A = V(-1, 0, 0.8), B = V(-6, 0, 0.8);
        if (t < fire) h.position.copy(A); K.face(h, V(10, 0, 0.8)); h.rotation.y = Math.PI / 2;
        if (t < fire + 0.01) K.foe.position.set(1.6, 0, 0.8);
        const fwd = V(1, 0, 0), m = muz(0.9);
        if (t >= cast && t < fire) { const q = (t - cast) / 0.2; K.glow(m.x, m.y, m.z, 12 * q, POWDER); if (dt > 0) K.P.emit(m.x, m.y, m.z, { spd: 0.4, col: POW, col2: K.P0, life: 0.15, size: 0.15 + 0.2 * q, jit: 0.3 }); }
        if (ev(fire)) {
          // Stand-in for the Spine blast.
          spineFlash(m, 2.6, 0.12); K.flash(m.x, 1.3, m.z, 45, 0.25);
          K.gust(A.x, A.z, Math.PI / 2, { r: 3.5, arc: 0.62, dur: 0.25, len: 0.3, a: 1.0, under: 0.4 });
          // Powder smoke left hanging in the cone, drifting on.
          for (let i = 0; i < 7; i++) { const a = rand(-0.5, 0.5), r = rand(0.8, 3); K.smoke(A.x + Math.cos(a) * r, rand(0.7, 1.3), A.z + Math.sin(a) * r, V(Math.cos(a) * rand(0.8, 1.8), rand(0.2, 0.5), Math.sin(a) * rand(0.8, 1.8)), rand(1.4, 1.9), 0.6, 2.0, 0.3, SMOKE, rand(0, 0.08)); }
          sparks(m, 26, 1, 0, 11, 0.5);
          K.pushDir(fwd, 2.95, 0.2); K.hop(0.15);
          this.trail.visible = true; for (const l of this.skids) l.visible = true;
        }
        // Thrown back 5 m over 0.25 s.
        const s = t - fire, k = clamp01(s / 0.25), kk = easeOut(k);
        if (s >= 0) h.position.copy(A.clone().lerp(B, kk));
        if (s >= 0 && s < 0.25 && dt > 0) K.P.emit(h.position.x, 0.15, h.position.z, { n: 2, spd: 1.2, up: 0.5, col: [0.75, 0.7, 0.6], col2: [0.4, 0.38, 0.33], life: 0.4, size: 0.35 });
        if (this.trail.visible) {
          const hp = h.position.clone().setY(1.0), L = A.distanceTo(h.position);
          K.aim(this.trail, hp, V(-1, 0, 0), Math.min(L, 3.5), L);
          this.trail.material.uniforms.uFade.value = s < 0.25 ? 1 : Math.max(0, 1 - (s - 0.25) / 0.25);
          if (s > 0.5) this.trail.visible = false;
        }
        for (const l of this.skids) if (l.visible) { l.position.set(A.x - 0.3, 0.035, A.z + l.userData.o); const u = l.material.uniforms; u.uK.value = kk * 0.95; u.uA.value = s < 0.6 ? 1 : Math.max(0, 1 - (s - 0.6) / 1.2); }
        // The drum refilled where she lands: all six at once.
        const dm = this.drum, du = dm.material.uniforms, r = s - 0.25;
        dm.visible = r >= 0 && r < 0.45; dm.position.set(B.x, 0.05, B.z);
        if (dm.visible) { du.uN.value = 6; du.uRot.value = -easeOut3(r / 0.12) * (TAU / 12); du.uA.value = r < 0.15 ? 1 : Math.max(0, 1 - (r - 0.15) / 0.3); du.uFlash.value = Math.max(0, 1.2 * (1 - r / 0.25)); }
        if (ev(fire + 0.25)) { K.flare(B.x, 0.3, B.z, 1.2, 0.1, POWDER); K.dustRing(B.x, B.z, 0.4, 5, { op: 0.25, speed: 1.6 }); }
        // The foe into the wall.
        if (ev(fire + 0.2)) { slam(V(4.6, 0, 0.8), fwd); this.stun = 1; }
        if (this.stun > 0 && dt > 0) { this.stun -= dt; stunMotes(K.foe.position); }
      },
    },
    overwind: {
      name: "Overwind", slot: "Q", key: "Q · ускорение", how: "hybrid", loop: 3.3,
      cam: { pos: [0, 9, 9.5], look: [0, 0.6, -0.2] },
      now: "Spine-раскрутка: дуги вокруг неё, кольцо на 2 м, искры; ускорение видно только по скорости.",
      neu: "Spine-раскрутка на касте остаётся (здесь — заглушка-кольцо). Код: шесть патронов барабана уходят искрами из руки в пружину, и вокруг неё встаёт латунная пружина света — шесть витков, по витку на патрон. Пока длится ускорение, пружина крутится и каждые 0,4 с сбрасывает верхний виток со щелчком (вспышка на конце, кольцо у ног) — счёт виден: сколько витков, столько ещё бежать. За ногами — след из искр патины.",
      time: "Ускорение 35% · 0,4 с за патрон, 2,4 с на полном барабане · снимает замедление и корень",
      parts: "трубка-спираль (свой шейдер), волна, частицы", cost: "Дёшево: одна трубка (240×6 сегментов), 1 draw call.",
      summary: "Латунная пружина в шесть витков вокруг неё, сбрасывает виток каждые 0,4 с ускорения — щелчками видно, сколько осталось.",
      init() {
        this.curve = new Helix(0.68, 0.15, 1.95, 6);
        const g = new THREE.TubeGeometry(this.curve, 300, 0.03, 6, false);
        this.coil = K.hold(new THREE.Mesh(g, K.mat(FRES_VERT, COIL_FRAG, { uK: { value: 1 }, uA: { value: 0 } }, { pal: BRASS_PAL }))); this.coil.renderOrder = 5; this.coil.visible = false;
        this.coil.material.uniforms.uGain.value = 0.9;
      },
      frame(t, dt, ev) {
        const h = K.hero, cast = 0.3, dur = 2.4, s = t - cast, C = V(0, 0, 0), R = 2.6;
        // Before: a walk; hasted: 8.1 m/s around a circle.
        const ang = s < 0 ? 0 : (s < dur ? s * 8.1 / R : dur * 8.1 / R + (s - dur) * 6 / R);
        const prevA = ang - 0.01;
        h.position.set(C.x + Math.sin(ang) * R, 0, C.z + Math.cos(ang) * R);
        h.rotation.y = ang + Math.PI / 2;
        const u = this.coil.material.uniforms;
        if (ev(cast)) {
          K.wave(h.position.x, h.position.z, 0.4, 2.0, 0.35, 0.22, 0.8); K.flare(h.position.x, 1.1, h.position.z, 2, 0.15, POWDER); K.flash(h.position.x, 1.2, h.position.z, 50, 0.3);
          const hand = K.hand(h, 1.1);
          for (let i = 0; i < 6; i++) K.P.emit(hand.x, hand.y, hand.z, { spd: 3, vy: 0.5, col: POW, col2: BR, life: 0.2, size: 0.18, pull: 40, px: h.position.x, pz: h.position.z });
        }
        this.coil.visible = s >= 0.05 && s < dur + 0.2;
        if (this.coil.visible) {
          this.coil.position.set(h.position.x, 0, h.position.z); this.coil.rotation.y += dt * 9;
          const turnsLeft = s < dur ? 6 - Math.floor(s / 0.4) : 0, sub = (s % 0.4) / 0.4;
          const goal = turnsLeft / 6, from = (turnsLeft + 1) / 6;
          u.uK.value = s < 0.4 ? Math.min(1, (s - 0.05) / 0.12) : (sub < 0.2 ? from + (goal - from) * easeOut3(sub / 0.2) : goal);
          u.uA.value = s < dur ? 1 : Math.max(0, 1 - (s - dur) / 0.2);
          const tipT = Math.min(0.999, u.uK.value), tip = this.curve.getPoint(tipT).applyMatrix4(this.coil.matrixWorld);
          if (s < dur) K.glow(tip.x, tip.y, tip.z, 8, BRASS);
          for (let i = 1; i <= 6; i++) if (ev(cast + i * 0.4)) {
            K.flare(tip.x, tip.y, tip.z, 0.9, 0.1, POWDER);
            K.P.emit(tip.x, tip.y, tip.z, { n: 6, spd: 3, vy: 1.5, col: POW, col2: BR, life: 0.3, size: 0.16, grav: 6, drag: 2 });
            K.wave(h.position.x, h.position.z, 0.6, 1.3, 0.22, 0.12, 0.55);
          }
        }
        if (s >= 0 && s < dur && dt > 0) { const back = fwdOf(h).multiplyScalar(-0.3); K.P.emit(h.position.x + back.x, 0.25, h.position.z + back.z, { n: 2, spd: 0.4, col: K.WHITE, col2: K.P1, life: 0.4, size: 0.24, jit: 0.3 }); }
      },
    },
    net: {
      name: "Wire Net", slot: "E", key: "E · контроль", how: "code", loop: 2.4,
      cam: { pos: [0, 9.5, 10], look: [0, 0.6, 0.6] },
      now: "Ничего своего: общий шарик-снаряд (кремовое ядро, латунное свечение) и общее попадание.",
      neu: "Каст 0,15 с: блик латуни в руке. В полёте — свёрнутая сеть: маленький латунный конус из проволоки, крутится вокруг оси полёта, за ним короткий трассер патины. Попадание: сеть раскрывается над врагом и падает шатром — ромбы латунной проволоки, узлы и утяжелённый подол; на полу под ним раскрывается такая же сеть. Корень 1 с: враг дёргается в ней. Конец: сеть провисает, тускнеет и гаснет, с подола сыплются латунные искры.",
      time: "Каст 0,15 с · 26 м/с · 9 м · 4 урона · корень 1 с",
      parts: "шатёр-сеть (свой шейдер на конусе), net (пол), beam, волна", cost: "Дёшево: конус и плоский диск, 3–4 draw call.",
      summary: "Свёрнутая латунная сеть в полёте раскрывается шатром над врагом и сетью на полу на всю секунду корня.",
      init() {
        this.dome = K.hold(netDome()); this.dome.visible = false;
        this.floor = K.hold(K.net(1.2, { spokes: 10, rings: 4, pal: WIRE_PAL })); K.under(this.floor, 0.35); this.floor.visible = false;
        this.trail = K.hold(K.beam(0.1, 0.3, 1.0, { hot: 1.2 })); this.trail.visible = false;
      },
      frame(t, dt, ev) {
        const h = K.hero, cast = 0.2, fire = cast + 0.15, sp = 26;
        h.position.set(2.6, 0, 3.6); K.foe.position.set(-1.9, 0, -0.5); K.face(h, K.foe.position);
        const m = muz(0.8), foe = K.foe.position, back = K.dirTo(foe, h.position), tgt = V(foe.x + back.x * 0.4, 1.15, foe.z + back.z * 0.4), D = m.distanceTo(tgt), dir = tgt.clone().sub(m).normalize();
        const hitT = fire + D / sp, root = 1.0, d = this.dome, du = d.material.uniforms, fl = this.floor, fu = fl.material.uniforms;
        if (t >= cast && t < fire) { K.glow(m.x, m.y, m.z, 6, BRASS); if (dt > 0) K.P.emit(m.x, m.y, m.z, { spd: 0.3, col: POW, col2: BR, life: 0.12, size: 0.16 }); }
        if (ev(fire)) K.flare(m.x, m.y, m.z, 0.9, 0.08, POWDER);
        const s = t - fire, fly = s >= 0 && t < hitT;
        this.trail.visible = fly;
        if (fly) {
          const p = m.clone().addScaledVector(dir, s * sp);
          d.visible = true; d.position.copy(p); d.scale.setScalar(0.22); d.rotation.set(-Math.PI / 2, 0, 0); d.rotateY(s * 30); du.uA.value = 1.3;
          d.position.addScaledVector(dir, -0.2);
          K.aim(this.trail, p.clone().addScaledVector(dir, -0.3), dir, Math.min(0.9, s * sp)); K.glow(p.x, p.y, p.z, 4, BRASS);
        }
        if (ev(hitT)) { K.flare(tgt.x, tgt.y, tgt.z, 1.2, 0.1, POWDER); K.wave(foe.x, foe.z, 0.3, 1.4, 0.25, 0.15, 0.7); K.hop(0.08); K.P.emit(tgt.x, tgt.y, tgt.z, { n: 10, spd: 3, col: POW, col2: BR, life: 0.25, size: 0.18 }); }
        const r = t - hitT;
        if (r >= 0 && r < root + 0.35) {
          const open = easeOut3(r / 0.14), slack = clamp01((r - root) / 0.35);
          d.visible = true; d.rotation.set(0, r * 0.4, 0);
          d.position.set(foe.x, 0.6 * (1 - open), foe.z);
          d.scale.set(0.3 + 0.75 * open + 0.25 * slack, (0.3 + 0.75 * open) * (1 - 0.45 * slack), 0.3 + 0.75 * open + 0.25 * slack);
          du.uA.value = r < 0.12 ? 1.5 : 1.0 * (1 - slack);
          fl.visible = true; fl.position.set(foe.x, 0.04, foe.z); fu.uOpen.value = open; fu.uA.value = 0.7 * (1 - slack);
          // Rooted: a tug in the net.
          K.foe.rotation.y = r < root ? Math.sin(r * 22) * 0.12 : 0;
          if (r < root && dt > 0) K.glow(foe.x, 1.0, foe.z, 4, BRASS);
          if (r > root && dt > 0 && Math.random() < 0.6) { const a = rand(0, TAU); K.P.emit(foe.x + Math.cos(a) * 1.05, 0.1, foe.z + Math.sin(a) * 1.05, { spd: 0.3, vy: 0.4, col: BR, col2: K.P1, life: 0.3, size: 0.14 }); }
        } else if (!fly) { d.visible = false; fl.visible = false; }
      },
    },
    ticker: {
      name: "Ticker", slot: "R", key: "R · компаньон", how: "hybrid", loop: 3.6, wide: true,
      cam: { wide: [3.2, 13, 11], wideLook: [3.2, 0.4, -1.0] },
      now: "Модель мины (латунь, ключ, красный огонёк фитиля), волна в цвет команды при пробуждении, Spine-взрыв, шестерни частицами.",
      neu: "Бросок: мина кувыркается по дуге, за ней след из искр патины; приземление — щелчок и пыль. 0,5 с лежит тихо: фитиль-кольцо на полу тусклое. Проснулась: ключ крутится, кольцо из 12 делений загорается и прогорает (3 с) с искрой на конце, с каждого тика — маленькое кольцо, тики всё чаще; она бежит к врагу, за ней низкая лента патины и искры с ключа. Касание: Spine-взрыв остаётся (здесь — заглушка-вспышка и кольцо 2,2 м); код — латунные шестерни взлетают и падают, тёмно-зелёный дым кольцом висит, на полу след. Красный огонёк модели — почти вражеский красный: код заменяет его кольцом-фитилём.",
      time: "Бросок до 9 м, 20 м/с · лежит 0,5 с · бежит 6,5 м/с к врагу в 3 м · фитиль 3 с · 2,2 м, 12 урона, отбрасывание 3 м",
      parts: "fuse (свой шейдер), ribbon, волна, шестерни (меши), smoke, scorch", cost: "Дёшево: два плоских шейдера, лента, 10 шестерён на 1,2 с.",
      summary: "След броска, фитиль-кольцо из 12 делений прогорает тиками; бег с лентой; взрыв — латунные шестерни и висящий дым.",
      init() {
        const g = new THREE.Group(), brass = K.stdMat(BRASS, { metalness: 0.7, roughness: 0.4 }), pat = K.stdMat("#2f9d7a");
        const shell = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 12), brass); shell.scale.y = 0.85; shell.position.y = 0.36;
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.045, 6, 18).rotateX(Math.PI / 2), pat); band.position.y = 0.36;
        this.key = new THREE.Group(); this.key.position.set(0, 0.4, -0.36);
        for (const sx of [-1, 1]) { const lp = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 10), brass); lp.position.x = sx * 0.07; this.key.add(lp); }
        g.add(shell, band, this.key); this.mine = K.hold(g);
        this.lamp = K.hold(K.sprite(PATINA)); this.lamp.renderOrder = 9;
        this.fuse = K.hold(K.floorMesh(FUSE_FRAG, 1, { uA: { value: 0 }, uK: { value: 1 }, uLit: { value: 0 } })); K.under(this.fuse, 0.4);
        this.trail = K.hold(K.ribbon(0.4, 0.6, 0.55, { rough: 0.5, headSoft: 0.3 })); this.trail.visible = false;
        this.A = V(0.3, 0, 3.4); this.T = V(0.8, 0, -1.2); this.restart();
      },
      restart() { this.blown = false; this.pos = null; this.tickT = 0; this.blowAt = undefined; },
      frame(t, dt, ev) {
        const h = K.hero, go = 0.2, fly = this.A.distanceTo(this.T) / 20, land = go + fly, arm = land + 0.5;
        K.face(h, this.T);
        // The foe walks off once it wakes; the mine runs it down.
        const fs = Math.max(0, t - arm); if (!this.blown) K.foe.position.set(2.8 + fs * 3.4, 0, -3.0 - fs * 3.4);
        let p;
        if (t < go) p = K.hand(h, 0.9);
        else if (t < land) { const k = (t - go) / fly; p = this.A.clone().lerp(this.T, k); p.y = 1.6 * 4 * k * (1 - k); this.mine.rotation.x = k * 9; }
        else { if (!this.pos) this.pos = this.T.clone(); p = this.pos; this.mine.rotation.x = 0; }
        if (ev(go)) K.flare(p.x, 1, p.z, 0.8, 0.08, POWDER);
        if (t >= go && t < land && dt > 0) K.P.emit(p.x, p.y + 0.35, p.z, { spd: 0.3, col: K.WHITE, col2: K.P1, life: 0.35, size: 0.2 });
        if (ev(land)) { K.wave(this.T.x, this.T.z, 0.2, 0.7, 0.2, 0.1, 0.6); K.dustRing(this.T.x, this.T.z, 0.3, 5, { op: 0.25, speed: 1.4 }); }
        this.mine.visible = !this.blown; this.mine.position.copy(p);
        const awake = t >= arm && !this.blown, s = t - arm;
        // The run.
        let vel = V();
        if (awake && dt > 0) {
          const to = K.foe.position.clone().sub(this.pos).setY(0), dd = to.length();
          vel = to.normalize().multiplyScalar(6.5); this.pos.addScaledVector(vel, Math.min(dt, dd / 6.5));
          K.face(this.mine, K.foe.position);
          if (dd < 0.8) this.blowAt = t;
        }
        if (awake) { this.key.rotation.z += dt * 16; const kp = this.mine.localToWorld(V(0, 0.4, -0.45)); if (dt > 0 && Math.random() < 0.6) K.P.emit(kp.x, kp.y, kp.z, { spd: 1, vy: 1, col: POW, col2: BR, life: 0.2, size: 0.12, grav: 4 }); }
        // The fuse: dim while it lies, burning down once awake, ticking quicker.
        const fu = this.fuse.material.uniforms;
        this.fuse.visible = t >= land && !this.blown; this.fuse.position.set(p.x, 0.04, p.z); this.fuse.scale.setScalar(0.85);
        fu.uA.value = t < arm ? 0.5 : 1; fu.uLit.value = t < arm ? 0 : 1; fu.uK.value = t < arm ? 1 : Math.max(0, 1 - s / 3);
        this.lamp.visible = this.fuse.visible; this.lamp.position.set(p.x, 0.85, p.z);
        this.lamp.scale.setScalar(t < arm ? 0.15 : 0.22 + 0.25 * clamp01(s / 3)); this.lamp.material.color.set(t < arm ? DEEP : PATINA); this.lamp.material.opacity = t < arm ? 0.6 : 0.9;
        if (awake) {
          K.glow(p.x, 0.9, p.z, 5);
          this.tickT -= dt;
          if (this.tickT <= 0) { this.tickT = 0.38 - 0.25 * clamp01(s / 3); K.wave(p.x, p.z, 0.35, 1.0, 0.2, 0.08, 0.6); }
        }
        this.trail.visible = awake && s > 0.05;
        if (this.trail.visible) { const dirv = K.foe.position.clone().sub(p).setY(0).normalize(); K.aim(this.trail, p.clone().setY(0.35), dirv, Math.min(1.4, s * 6.5), s * 6.5); }
        // The blast.
        if (this.blowAt !== undefined && !this.blown && t >= this.blowAt) {
          this.blown = true; this.blowAt = undefined; this.trail.visible = false; this.fuse.visible = false; this.lamp.visible = false;
          const b = p.clone();
          K.flare(b.x, 0.6, b.z, 3.2, 0.18, POWDER); K.wave(b.x, b.z, 0.4, 2.2, 0.35, 0.28, 0.55); K.flash(b.x, 1.2, b.z, 45, 0.4, POWDER);
          K.stain(b.x, b.z, 1.4, 1.8, 0.4);
          for (let i = 0; i < 10; i++) { const a = rand(0, TAU), sp = rand(1.5, 4); brassBit(COG_GEO, V(b.x, 0.5, b.z), V(Math.cos(a) * sp, rand(5, 8), Math.sin(a) * sp), { size: rand(0.1, 0.17), life: rand(1.0, 1.3), hot: 0.9, spinK: 12 }); }
          for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; K.smoke(b.x + Math.cos(a) * 0.8, 0.5, b.z + Math.sin(a) * 0.8, V(Math.cos(a) * 1.6, 0.6, Math.sin(a) * 1.6), rand(1.3, 1.7), 0.8, 2.2, 0.35, DARK, rand(0, 0.06)); }
          K.P.emit(b.x, 0.5, b.z, { n: 30, spd: 8, up: 0.6, col: POW, col2: K.P1, life: 0.4, size: 0.24, drag: 3 });
          K.push(b, 3, 0.2); K.hop(0.25);
        }
      },
    },
    drumfire: {
      name: "Drumfire", slot: "X", key: "X · ультимейт", how: "hybrid", loop: 3.4, wide: true,
      cam: { wide: [0, 14, 12], wideLook: [0, 0.5, -1.0] },
      now: "Spine-прицел на замахе; на каждом слаге Spine-вспышка, Spine-петля в полёте, Spine-попадание, на последнем — своё большое; общий сигнал ультимейта.",
      neu: "Spine остаётся весь (вспышки и попадания здесь — заглушки). Код, латунью — это её свет только здесь: у ног барабан из четырёх камор, на каждом слаге одна гаснет и барабан доворачивается на четверть со щелчком. Каждый слаг — тяжёлый латунный трассер 1,8 м по настоящему пути (каждый прицелен заново за бегущим врагом), свет пули с ним; из ствола вылетает горячая гильза; дым копится облаком у ствола и нитями вдоль путей. Четвёртый — отбрасывание 4 м в стену: вспышка, крошка, оглушение 1 с.",
      time: "Замах 0,4 с · 4 слага через 0,35 с · 26 м/с · 15 м · 12 урона, последний 16 и отбрасывание 4 м · оглушение 1 с",
      parts: "beam + спрайт (латунная палитра), барабан на 4, полоса дыма, гильзы, debris", cost: "Дёшево: ≤ 4 пули и 4 полосы дыма разом, без марша.",
      summary: "Латунные трассеры четырёх слагов по пути, барабан на четыре щелчка у ног, гильзы и копящийся дым; последний — в стену.",
      init() { this.drum = K.hold(drum(4, BRASS_PAL)); this.wall = K.hold(wallMesh(5, 0, -9.3)); this.restart(); },
      restart() { this.stun = 0; this.thrown = false; this.slamAt = undefined; },
      frame(t, dt, ev) {
        const h = K.hero, cast = 0.2, f0 = cast + 0.4, iv = 0.35;
        const kbAt = f0 + 3 * iv; // the last slug leaves here
        h.position.set(0, 0, 2.8);
        if (!this.thrown) K.foe.position.set(Math.sin(t * 2.2) * 1.8, 0, -4.6);
        if (t < kbAt + 0.05) K.face(h, K.foe.position);
        const fwd = fwdOf(h), side = V(Math.cos(h.rotation.y), 0, -Math.sin(h.rotation.y)), m = muz(1.1);
        if (t >= cast && t < f0) { const q = (t - cast) / 0.4; K.glow(m.x, m.y, m.z, 4 + 8 * q, BRASS); if (dt > 0 && Math.random() < 0.6) K.P.emit(m.x, m.y, m.z, { spd: 0.3, col: POW, col2: BR, life: 0.12, size: 0.15 + 0.2 * q }); }
        const dm = this.drum, du = dm.material.uniforms; dm.position.set(h.position.x, 0.05, h.position.z);
        dm.visible = t >= cast && t < kbAt + 0.6;
        if (dm.visible) {
          const shots = Math.max(0, Math.min(4, Math.floor((t - f0) / iv) + 1)), since = t - (f0 + (shots - 1) * iv);
          du.uN.value = 4 - shots; du.uRot.value = -(Math.max(0, shots - 1) + (shots > 0 ? easeOut3(since / 0.1) : 0)) * (TAU / 4);
          du.uA.value = 0.8 * Math.min(1, (t - cast) / 0.15) * (t < kbAt + 0.2 ? 1 : Math.max(0, 1 - (t - kbAt - 0.2) / 0.4));
          du.uFlash.value = shots > 0 && since < 0.15 ? 0.4 * (1 - since / 0.15) : 0;
        }
        for (let i = 0; i < 4; i++) if (ev(f0 + i * iv)) {
          const last = i === 3, foe = K.foe.position, tgt = V(foe.x, 1.15, foe.z + 0.35), dir = tgt.clone().sub(m), dist = dir.length();
          spineFlash(m, last ? 2.6 : 2, 0.1); K.flash(m.x, 1.3, m.z, 35, 0.18, BRASS);
          bullet({ from: m, dir, dist, speed: 26, len: 1.8, width: last ? 0.34 : 0.27, gain: 1.4, head: 0.45, pal: BRASS_PAL, glow: 4,
            onEnd: (p) => { K.flare(p.x, p.y, p.z, last ? 3 : 1.8, 0.14, POWDER); sparks(p, last ? 26 : 12, -fwd.x, -fwd.z, 7, 0.9, BR); K.hop(last ? 0.25 : 0.1);
              if (last) { this.thrown = true; const d = dir.clone().setY(0).normalize(); K.pushDir(d, 4, 0.25); K.flash(p.x, 1.2, p.z, 45, 0.3, BRASS); this.slamAt = t + 0.2; this.slamDir = d; } } });
          smokeTrail(m.clone().addScaledVector(dir.clone().normalize(), 0.3), tgt, { op: 0.22, w0: 0.1, w1: 0.6, life: 1.4, speed: 26 });
          for (let j = 0; j < 2; j++) puff(m, fwd, 0.28, 1.8, 0.4, 1.6);
          casings(K.hand(h, 1.1), side, 1);
        }
        if (this.slamAt !== undefined && t >= this.slamAt) { this.slamAt = undefined; const f = K.foe.position; slam(V(f.x, 0, f.z - 0.3), this.slamDir); this.stun = 1; }
        if (this.stun > 0 && dt > 0) { this.stun -= dt; stunMotes(K.foe.position); }
      },
    },
  },
});
})();
