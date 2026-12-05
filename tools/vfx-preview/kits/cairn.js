// Cairn: moss green, weathered sandstone grey, bronze. Earth and stone are objects lit by the scene (slabs, shards,
// chips, sandstone dust, normal blend); his own magic is moss-green light that lives in the seams of the stone: in
// cracks, runes, the lips of a furrow, shock rings and motes (additive). Every effect is heavy: the ground answers a
// blow by splitting and heaving, never by burning.
(() => {
const { THREE, V, rand, TAU, clamp01, easeOut, easeOut3 } = K;
const SAND = "#968b76";    // dust: weathered sandstone
const STONE = "#a39a86";   // his walls and slabs
const STONE_D = "#7a7262"; // chips and shards
const MOSS = "#5f8a45";    // moss on the Boulder's back
const PI = Math.PI;
/** Flying chips and rocks at this fraction of the sizes written below: small grit, not boulders. */
const STONE_K = 0.55;

const easeIn = (k) => clamp01(k) ** 2;
const easeBack = (k, s = 1.4) => { k = clamp01(k) - 1; return 1 + (s + 1) * k * k * k + s * k * k; };

// Materials shared by one-shot pieces (made on first use, when Cairn's palette is the active one; never disposed).
let SH = null;
const shared = () => {
  if (!SH) {
    SH = { chip: K.rockMat(STONE_D, K.pal.main, 0.55), shard: K.rockMat(STONE, K.pal.main, 0.9), slab: stoneMat(0.8), plain: K.stdMat(STONE_D) };
    for (const m of Object.values(SH)) m.shared = true;
  }
  return SH;
};
// ---------- his stone: a texture, not geometry ----------
// Weathered sandstone-grey stone with strata, forking cracks and moss at the foot (map), and the same cracks as his
// moss light (emissiveMap, its strength set per take). One tile is TILE m square and repeats; a box gets UVs in
// metres (stoneBox), so a long wall and a thin slab show the stone at the same scale.
const TILE = 2;
const stoneTextures = (() => { let T = null; return () => {
  if (T) return T;
  const S = 256, mk = () => { const c = document.createElement("canvas"); c.width = c.height = S; return c; };
  const base = mk(), glow = mk(), g = base.getContext("2d"), e = glow.getContext("2d");
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const wrap = (f) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) f(dx, dy); }; // draw so the tile repeats seamlessly
  g.fillStyle = STONE; g.fillRect(0, 0, S, S);
  // Mottling: soft lighter and darker blotches.
  for (let i = 0; i < 90; i++) { const x = rnd() * S, y = rnd() * S, r = 6 + rnd() * 26, l = rnd() < 0.5;
    wrap((dx, dy) => { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, l ? "rgba(214,205,184,.22)" : "rgba(92,84,70,.2)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2); }); }
  // Strata: faint wavy bands across.
  for (let i = 0; i < 6; i++) { const y0 = rnd() * S; g.strokeStyle = `rgba(80,72,60,${0.08 + rnd() * 0.08})`; g.lineWidth = 1 + rnd() * 2;
    wrap((dx, dy) => { g.beginPath(); for (let x = -4; x <= S + 4; x += 8) g.lineTo(x + dx, y0 + dy + Math.sin(x * 0.05 + i) * 3); g.stroke(); }); }
  // Cracks: a few forking lines, dark in the map and lit in the glow map.
  e.fillStyle = "#000"; e.fillRect(0, 0, S, S); g.lineCap = e.lineCap = "round"; g.lineJoin = e.lineJoin = "round";
  const crack = (x, y, a, n, w, d) => { const pts = [[x, y]];
    for (let k = 0; k < n; k++) { a += (rnd() - 0.5) * 0.7; x += Math.cos(a) * 7; y += Math.sin(a) * 7; pts.push([x, y]);
      if (d < 2 && rnd() < 0.14) crack(x, y, a + (0.6 + rnd() * 0.5) * (rnd() < 0.5 ? -1 : 1), Math.round(n * 0.4), w * 0.6, d + 1); }
    wrap((dx, dy) => {
      const line = (ctx, lw, col) => { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy))); ctx.stroke(); };
      line(g, w * 2.2, "rgba(235,228,210,.25)"); line(g, w, "rgba(52,48,40,.85)");
      line(e, w * 3, "rgba(255,255,255,.25)"); line(e, w * 0.9, "rgba(255,255,255,1)"); }); };
  for (let i = 0; i < 4; i++) crack(rnd() * S, rnd() * S, rnd() * Math.PI * 2, 9 + Math.round(rnd() * 8), 1.0 + rnd() * 0.9, 0);
  // Moss: clumps of small soft dots, thick along the foot (the bottom of the tile), a few patches higher up.
  const blob = (x, y, rr, c, a) => wrap((dx, dy) => { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rr); gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x + dx - rr, y + dy - rr, rr * 2, rr * 2); });
  const clump = (cx, cy, r, n) => {
    blob(cx, cy, r * 1.1, "84,112,62", 0.38); // the mat
    for (let k = 0; k < n; k++) { const a = rnd() * Math.PI * 2, q = Math.sqrt(rnd()) * r, rr = 2 + rnd() * 3.5;
      blob(cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.55, rr, rnd() < 0.6 ? "98,128,72" : "122,148,88", 0.45); } };
  for (let i = 0; i < 9; i++) clump(rnd() * S, S - 8 - rnd() * 26, 12 + rnd() * 14, 22);
  for (let i = 0; i < 3; i++) clump(rnd() * S, rnd() * S * 0.7, 6 + rnd() * 8, 10);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  return (T = { map: tex(base, true), glow: tex(glow, false) });
}; })();
// His stone as a material: the texture, and the cracks glowing in his light at `glow` (emissiveIntensity, animated).
const stoneMat = (glow = 0.3) => { const T = stoneTextures(); return new THREE.MeshStandardMaterial({ color: "#ffffff", map: T.map, roughness: 0.92, emissive: K.pal.main, emissiveMap: T.glow, emissiveIntensity: glow }); };
// A plain box with its foot at y = 0 and UVs in metres (one tile = TILE m), the foot at the bottom of the tile.
const stoneBox = (w, h, d) => {
  const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const u = ax > 0.5 ? z : ay > 0.5 ? x : x, v = ay > 0.5 ? z : y;
    uv.setXY(i, u / TILE + (ax > 0.5 ? 0.37 : 0), v / TILE);
  }
  return g;
};
// A block of stone with its foot at y = 0.
const footBlock = (w, h, d, seed) => { const g = K.blockGeo(w, h, d, seed).translate(0, h / 2, 0); return g; };
// A flat slab centred on its origin, spanning y from -1 to 1 (heave's convention, like K.rockGeo).
const SHARD_GEO = (() => { let g = null; return () => { if (!g) { g = K.blockGeo(1, 2, 0.45, 7); g.shared = true; } return g; }; })();
const SLAB_GEO = (() => { let g = null; return () => { if (!g) { g = stoneBox(0.62, 1.5, 0.24); g.shared = true; } return g; }; })();

// ---------- shaders of this kit ----------
const { PALU, NOISE, END, LOCAL_VERT } = K.GLSL;
// The ground splitting from a point: radial cracks of moss light revealed out to uK (fraction of uR), a bright front,
// cooling to deep. The dark pass (K.under) keeps the cracks as dark lines in the floor after the light has gone.
const SPLIT = `uniform float uR,uK,uCool,uA,uSeed,uTime,uGain,uWid; ${PALU} varying vec3 vL; ${NOISE}
float hsh(float a,float b){ return hash(vec3(a*1.17+0.31,b*0.73+1.91,uSeed+0.57)); }
// A crack's angle wanders piecewise-linearly with radius: straight runs and sharp kinks, like stone breaking.
float jag(float i,float l){ float s=uR*0.2; float k=floor(l/s), f=fract(l/s); return mix(hsh(i,k),hsh(i,k+1.0),f)-0.5; }
float wrapA(float d){ return d-6.2831853*floor((d+3.14159265)/6.2831853); }
void main(){ vec2 p=vL.xz; float l=length(p); float r=l/uR; float a=atan(p.y,p.x);
  float mpp=max(fwidth(l),1e-4);  // metres per pixel: cracks keep their width in metres, antialiased to a pixel
  float crack=0.0, edge=0.0;
  for(int i=0;i<7;i++){ float fi=float(i);
    float th=(fi+0.3+0.4*hsh(fi,91.0))*6.2831853/7.0, len=uR*(0.72+0.28*hsh(fi,17.0));
    float dm=abs(wrapA(a-th-jag(fi,l)*0.5))*l, in1=step(l,len);
    float w=uWid*mix(0.033,0.007,clamp(l/len,0.0,1.0));
    crack=max(crack,(1.0-smoothstep(w-mpp,w+mpp,dm))*in1); edge=max(edge,(1.0-smoothstep(w,w*3.0+mpp,dm))*in1);
    // One branch forking off it.
    float b=uR*(0.28+0.25*hsh(fi,33.0)), sg=hsh(fi,47.0)>0.5?1.0:-1.0, bl=uR*(0.18+0.2*hsh(fi,59.0));
    float db=abs(wrapA(a-th-jag(fi,b)*0.5-sg*0.85*(l-b)/max(l,0.01)-jag(fi+20.0,l)*0.3))*l;
    float on=step(b,l)*step(l,b+bl), wb=uWid*0.013*(1.0-clamp((l-b)/bl,0.0,1.0));
    crack=max(crack,(1.0-smoothstep(wb-mpp,wb+mpp,db))*on*0.8); edge=max(edge,(1.0-smoothstep(wb,wb*3.0+mpp,db))*on*0.8);
  }
  float mask=smoothstep(0.03,0.18,r); crack*=mask; edge*=mask;
  float rev=smoothstep(uK+0.02,uK-0.07,r);
  float front=exp(-pow((r-uK)*uR*2.6,2.0))*step(r,uK+0.05)*(1.0-uCool);
  float heart=exp(-r*r*9.0)*rev;
  if(uUnder>0.0){ gl_FragColor=vec4(uDark,clamp((edge*rev*0.85+heart*0.3)*uA,0.0,1.0)*uUnder); }
  else { float v=(crack*rev*(1.0-0.85*uCool)*0.7+crack*front*0.45+heart*0.2*(1.0-uCool))*uA*uGain;
    gl_FragColor=vec4(palCol(v)*smoothstep(0.02,0.2,v),1.0); }
  ${END}`;
// A crack along local +z (uL m): one jagged main crack and a thinner one in some stretches, revealed to uK with a
// bright front, cooling; widths in metres, antialiased; the dark pass keeps it as a dark line.
const CRACKLINE = `uniform float uL,uW,uK,uCool,uA,uSeed,uTime,uGain; ${PALU} varying vec3 vL; ${NOISE}
float hsh(float a,float b){ return hash(vec3(a*1.17+0.31,b*0.73+1.91,uSeed+0.57)); }
float jagl(float i,float z,float s){ float k=floor(z/s), f=fract(z/s); return mix(hsh(i,k),hsh(i,k+1.0),f)-0.5; }
void main(){ float z=vL.z, s=z/uL; float mpp=max(fwidth(z),1e-4);
  float d0=abs(vL.x-jagl(0.0,z,0.7)*0.5), d1=abs(vL.x-jagl(1.0,z,0.45)*0.9);
  float on1=step(0.5,hsh(2.0,floor(z/1.3)));
  float w0=0.036*uW*(0.7+0.3*hsh(3.0,floor(z/0.7))), w1=0.015*uW;
  float tip=smoothstep(0.0,0.03,s)*smoothstep(1.0,0.95,s);
  float crack=max(1.0-smoothstep(w0-mpp,w0+mpp,d0),(1.0-smoothstep(w1-mpp,w1+mpp,d1))*on1*0.7)*tip;
  float edge=max(1.0-smoothstep(w0,w0*3.0+mpp,d0),(1.0-smoothstep(w1,w1*3.0+mpp,d1))*on1*0.7)*tip;
  float rev=smoothstep(uK+0.01,uK-0.03,s);
  float front=exp(-pow((s-uK)*uL*1.2,2.0))*(1.0-uCool)*exp(-vL.x*vL.x*40.0)*smoothstep(1.0,0.9,s);
  if(uUnder>0.0) gl_FragColor=vec4(uDark,clamp(edge*rev*0.85*uA+front*0.3,0.0,1.0)*uUnder);
  else { float v=(crack*rev*(1.0-0.8*uCool)*0.75+front*0.25)*uA*uGain; gl_FragColor=vec4(palCol(v)*smoothstep(0.02,0.2,v),1.0); }
  ${END}`;
const crackLine = (L, W = 1, under = 0.6) => K.under(stripMesh(CRACKLINE, L, W, { uCool: { value: 0 } }, { gw: 1.1 }), under);
// A ring of carved runes at uR0 m: three strokes per cell, lit in turn up to uOn (0..1), engraved by the dark pass.
const RUNES = `uniform float uA,uN,uOn,uRot,uR0,uSeed,uTime; ${PALU} varying vec3 vL; ${NOISE}
float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
void main(){ vec2 p=vL.xz; float r=length(p); float a=atan(p.y,p.x)+uRot; float q=fract(a/6.2831853)*uN; float cell=floor(q);
  float cw=6.2831853*uR0/uN; vec2 c=vec2((fract(q)-0.5)*cw,r-uR0);
  float d=1e3; for(int k=0;k<3;k++){ float fk=float(k)+1.13, cc=cell+0.37;
    vec2 A=(vec2(hash(vec3(cc,fk,uSeed+2.1)),hash(vec3(cc,fk+7.0,uSeed+2.1)))-0.5)*vec2(cw*0.5,0.34);
    vec2 B=(vec2(hash(vec3(cc,fk+3.0,uSeed+2.1)),hash(vec3(cc,fk+11.0,uSeed+2.1)))-0.5)*vec2(cw*0.5,0.34); d=min(d,seg(c,A,B)); }
  float glyph=1.0-smoothstep(0.022,0.05,d);
  float rims=exp(-pow((r-uR0-0.3)*36.0,2.0))+exp(-pow((r-uR0+0.3)*36.0,2.0));
  float lit=smoothstep(cell,cell+1.0,uOn*uN);
  float v=(glyph*0.7+rims*0.22)*lit*uA;
  if(uUnder>0.0) gl_FragColor=vec4(uDark,clamp(v*1.3,0.0,1.0)*uUnder); else gl_FragColor=vec4(palCol(v)*smoothstep(0.02,0.2,v),1.0);
  ${END}`;
const runeRing = (r0, n, under = 0.75) => { const m = K.floorMesh(RUNES, r0 + 0.45, { uA: { value: 1 }, uN: { value: n }, uOn: { value: 1 }, uRot: { value: 0 }, uR0: { value: r0 } }); K.under(m, under); m.position.y = 0.05; return m; };
// A furrow along local +z (uL m), uW half-width: a dark trench (dark pass) with lips and a floor of moss light; opens to uK.
const FURROW = `uniform float uL,uW,uK,uA,uSeed,uTime,uGain; ${PALU} varying vec3 vL; ${NOISE}
void main(){ float s=vL.z/uL; float x=vL.x/uW; float ax=abs(x);
  float tip=smoothstep(0.0,0.07,s)*smoothstep(1.0,0.93,s);
  float w=(1.0+(noise(vec3(vL.z*1.6,uSeed,0.0))-0.5)*0.45)*mix(0.25,1.0,tip)*uA;
  float rev=smoothstep(uK+0.02,uK-0.03,s)*step(0.0,s)*step(s,1.0);
  float inside=smoothstep(w+0.06,w-0.14,ax)*rev;
  if(uUnder>0.0){ float depth=inside*(0.55+0.45*smoothstep(w,0.0,ax)); gl_FragColor=vec4(uDark*0.6,clamp(depth*1.15,0.0,1.0)*uUnder); }
  else { float flow=0.55+0.45*fbm(vec3(vL.z*0.9-uTime*0.3,uSeed,uTime*0.12));
    float bed=exp(-x*x*60.0)*inside*flow;
    float lips=exp(-pow((ax-w)*7.0,2.0))*rev*(0.6+0.4*noise(vec3(vL.z*1.3,uSeed+5.0,0.0)));
    float v=(bed*0.22+lips*0.16)*uA*uGain;
    gl_FragColor=vec4(palCol(v)*smoothstep(0.02,0.2,v),1.0); }
  ${END}`;
// A scrape in the ground along local +z, revealed to uK: dark earth, normal blend.
const TRACK = `uniform float uL,uW,uK,uA,uSeed; ${PALU} varying vec3 vL; ${NOISE}
void main(){ float s=vL.z/uL; float x=vL.x/uW; float e=1.0+(noise(vec3(vL.z*1.8,uSeed,0.0))-0.5)*0.5;
  float body=smoothstep(e,e*0.45,abs(x)); float streak=0.55+0.6*noise(vec3(x*3.5,vL.z*0.7,uSeed+3.0));
  float rev=smoothstep(uK+0.01,uK-0.03,s)*smoothstep(-0.01,0.03,s);
  gl_FragColor=vec4(uDark,clamp(body*streak*rev*uA*0.18,0.0,1.0));
  ${END}`;
// The bow wave of a charge: an arc of ground-light ahead and two wake arms trailing back; noise pinned to the ground (uDist).
const PLOW = `uniform float uA,uDist,uSeed,uTime,uWide; ${PALU} varying vec3 vL; ${NOISE}
void main(){ vec2 p=vL.xz/uWide; float d=length(p-vec2(0.0,-0.1)); float fw=smoothstep(-0.25,0.45,(p.y+0.1)/max(d,0.001));
  float arc=exp(-pow((d-0.95)*5.5,2.0))*fw;
  float wx=0.9+max(0.0,0.2-p.y)*0.42; float wake=exp(-pow((abs(p.x)-wx)*4.5,2.0))*smoothstep(0.35,-0.1,p.y)*smoothstep(-2.5,-0.6,p.y);
  float n=noise(vec3(p.x*3.0,(p.y*uWide+uDist)*1.3,uSeed));
  float v=(arc*(0.7+0.45*n)+wake*(0.25+0.7*n)*0.75)*uA;
  if(uUnder>0.0){ gl_FragColor=vec4(uDark,clamp(v,0.0,1.0)*uUnder); }
  else gl_FragColor=vec4(palCol(v*0.85)*smoothstep(0.03,0.25,v),1.0);
  ${END}`;

// A ring growing on the floor, like K.wave, with a dark pass so it stays green on the pale floor.
const RING = `uniform float uK,uWid,uA,uSeed,uTime; ${PALU} varying vec3 vL; ${NOISE}
void main(){ float l=length(vL.xz); float d=(l-uK)/uWid; float n=noise(vec3(vL.xz/max(l,0.001)*2.5,uSeed));
  float g=exp(-d*d)*(0.8+0.3*n)*uA;
  if(uUnder>0.0) gl_FragColor=vec4(uDark,clamp(g,0.0,1.0)*uUnder); else gl_FragColor=vec4(palCol(g*0.75)*g,1.0);
  ${END}`;
function ring(x, z, r0, r1, dur, wid = 0.3, a = 0.8, under = 0.55) {
  const m = K.floorMesh(RING, 1, { uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 } }); K.under(m, under); m.position.set(x, 0.05, z);
  return K.fade(m, dur, (k) => { const r = r0 + (r1 - r0) * easeOut(k), S = r + wid * 2; m.scale.setScalar(S); const u = m.material.uniforms; u.uK.value = r / S; u.uWid.value = wid / S; u.uA.value = a * (1 - k); });
}
const stripGeo = (L, W) => new THREE.PlaneGeometry(W * 2, L).rotateX(-PI / 2).translate(0, 0, L / 2);
const stripMesh = (frag, L, W, uniforms, { additive = true, order = 2, gw = W } = {}) => {
  const m = new THREE.Mesh(stripGeo(L, gw), K.timed(K.mat(LOCAL_VERT, frag, { uL: { value: L }, uW: { value: W }, uK: { value: 0 }, uA: { value: 1 }, ...uniforms }, { additive })));
  m.renderOrder = order; m.position.y = 0.04; return m;
};
const splitMesh = (r, under = 0.5, wid = 1) => { const m = K.floorMesh(SPLIT, r, { uR: { value: r * 0.95 }, uK: { value: 0 }, uCool: { value: 0 }, uA: { value: 1 }, uWid: { value: wid } }); if (under) K.under(m, under); m.position.y = 0.045; return m; };
const setSplit = (m, kk, cool, a) => { const u = m.material.uniforms; u.uK.value = kk; u.uCool.value = clamp01(cool); u.uA.value = Math.max(0, a); };
// A one-shot split: opens in `open` s, cools over `cool` s, the dark cracks fade in the last 30 %.
function split(x, z, r, { dur = 0.9, open = 0.08, cool = 0.45, a = 1, under = 0.65, sx = 1, sz = 1 } = {}) {
  const m = splitMesh(r, under); m.position.set(x, 0.045, z); m.scale.set(sx, 1, sz);
  return K.fade(m, dur, (k) => { const s = k * dur; setSplit(m, Math.min(1.05, s / open), (s - open) / cool, a * (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3)); });
}

// ---------- stone pieces ----------
const O = new THREE.Object3D();
// Shards that heave out of the floor and sink back: one InstancedMesh, one draw. items: {x, z, h, w, yaw, tilt, t0}.
function heave(items, { geo = K.rockGeo, mat, rise = 0.07, hold = 0.12, sink = 0.3 } = {}) {
  const im = new THREE.InstancedMesh(geo, mat ?? shared().shard, items.length); im.frustumCulled = false;
  const last = Math.max(...items.map((i) => i.t0 || 0)), life = rise + hold + sink, tot = last + life;
  return K.fade(im, tot, (k) => {
    const time = k * tot;
    items.forEach((it, i) => {
      const q = time - (it.t0 || 0);
      const up = q <= 0 || q >= life ? 0 : q < rise ? easeOut3(q / rise) : q < rise + hold ? 1 : 1 - easeIn((q - rise - hold) / sink);
      O.position.set(it.x, -1.1 * it.h + up * it.h * 0.95, it.z); O.rotation.set(it.tilt, it.yaw, 0, "YXZ");
      O.scale.set(it.w, it.h, it.w * 0.8); O.updateMatrix(); im.setMatrixAt(i, O.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
  });
}
// Chips and slabs thrown and tumbling under gravity: one InstancedMesh. items: {p: V, v: V, s: number|V, life}.
function fling(items, { geo = K.rockGeo, mat, grav = 20, trail = 0 } = {}) {
  const im = new THREE.InstancedMesh(geo, mat ?? shared().chip, items.length); im.frustumCulled = false;
  const tot = Math.max(...items.map((i) => i.life));
  for (const it of items) { it.r = new THREE.Euler(rand(0, TAU), rand(0, TAU), 0); it.w = V(rand(-9, 9), rand(-9, 9), rand(-9, 9)); it.age = 0; it.sv = typeof it.s === "number" ? V(1, 1, 1).multiplyScalar(it.s * STONE_K) : it.s; it.floor = it.floor ?? it.sv.y * 0.7; }
  return K.fade(im, tot, (k, dt = 0) => {
    items.forEach((it, i) => {
      it.age += dt; const kk = it.age / it.life;
      if (dt > 0 && kk < 1) {
        it.v.y -= grav * dt; it.p.addScaledVector(it.v, dt);
        if (it.p.y < it.floor && it.v.y < 0) { it.p.y = it.floor; it.v.set(it.v.x * 0.45, -it.v.y * 0.25, it.v.z * 0.45); it.w.multiplyScalar(0.5); }
        it.r.x += it.w.x * dt; it.r.y += it.w.y * dt; it.r.z += it.w.z * dt;
        if (trail && kk < 0.4 && Math.random() < trail) K.P.emit(it.p.x, it.p.y, it.p.z, { spd: 0.2, col: K.P0, col2: K.P1, life: 0.22, size: 0.18 });
      }
      const sc = kk >= 1 ? 0 : Math.min(1, (1 - kk) * 5);
      O.position.copy(it.p); O.rotation.copy(it.r); O.scale.copy(it.sv).multiplyScalar(sc); O.updateMatrix(); im.setMatrixAt(i, O.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
  });
}
// n chips burst up from a point (or around a ring of radius r), outward.
function chips(x, y, z, n, { r = 0.3, speed = [2, 5], up = [4, 8], size = [0.08, 0.18], life = [0.7, 1.0], mat, dir, cone = 1, trail = 0.3 } = {}) {
  const items = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.3, 0.3); let dx = Math.cos(a), dz = Math.sin(a);
    if (dir) { dx = dir.x + dx * cone; dz = dir.z + dz * cone; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
    const sp = rand(...speed);
    items.push({ p: V(x + Math.cos(a) * r, y, z + Math.sin(a) * r), v: V(dx * sp, rand(...up), dz * sp), s: rand(...size), life: rand(...life) });
  }
  return fling(items, { mat, trail });
}
// Moss motes: little points of his light.
const motes = (x, y, z, n, o = {}) => K.P.emit(x, y, z, { n, spd: 3, up: 0.4, col: K.WHITE, col2: K.P1, life: 0.4, size: 0.2, drag: 3, ...o });
const stunMotes = (f) => { const a = K.time * 6; for (let j = 0; j < 3; j++) { const q = a + (j * TAU) / 3; K.P.emit(f.x + Math.cos(q) * 0.42, 2.15, f.z + Math.sin(q) * 0.42, { spd: 0, col: K.WHITE, col2: K.P0, life: 0.14, size: 0.2 }); } };
// Sandstone dust along a segment (a wall's foot), pushed out to one or both sides.
function dustLine(a, b, n, { out = null, op = 0.38, speed = 2.2, life = 0.9, size = [0.7, 1.7], y = 0.35 } = {}) {
  const d = b.clone().sub(a), side = V(-d.z, 0, d.x).normalize();
  for (let i = 0; i < n; i++) {
    const p = a.clone().lerp(b, (i + 0.5) / n); const s = out ?? (i % 2 ? 1 : -1);
    K.smoke(p.x + side.x * s * 0.3, y, p.z + side.z * s * 0.3, V(side.x * s * speed * rand(0.7, 1.2), rand(0.4, 1), side.z * s * speed * rand(0.7, 1.2)), life * rand(0.85, 1.15), size[0], size[1], op, SAND, rand(0, 0.05));
  }
}
// The Boulder stand-in: a round rock with moss-lit seams and a cap of moss.
function boulderMesh(mat) {
  const g = new THREE.Group(), body = new THREE.Mesh(K.rockGeo, mat); body.scale.set(0.74, 0.7, 0.78);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10, 0, TAU, 0, PI / 2), K.stdMat(MOSS)); cap.position.set(0, 0.32, -0.1); cap.scale.set(1, 0.7, 1);
  const spin = new THREE.Group(); spin.add(body, cap); spin.position.y = 0.72; g.add(spin); g.spin = spin; return g;
}
// A plain wall stand-in of his stone with faint seams (its foot at y = 0).
const wallMesh = (w, h, d, glow = 0.25) => new THREE.Mesh(stoneBox(w, h, d), stoneMat(glow));

K.kit("cairn", {
  name: "Cairn", body: "#5b6a48",
  pal: { hot: "#f0ffd8", yel: "#cfe8a8", main: "#8fc46b", deep: "#4f6b3a", dark: "#16241a" },
  note: "Язык Кэрна — тяжёлая земля. Камень, пыль и осколки — это предметы, их освещает сцена (песчаник, нормальное смешение); его магия — свет цвета мха, который живёт в швах камня: в трещинах, рунах, краях борозды, ударных кольцах и искрах (аддитивно). Земля отвечает на удар тем, что раскалывается и вздымается, а не горит. Бронза — только у обломков и стен, как металл. Старый Colosseum.ts (чернила и цел-тени) переделан светом; мерцания в конце больше нет — руны гаснут по одной.",
  takes: {
    maul: {
      name: "Maul", slot: "ЛКМ", key: "ЛКМ · основная атака", how: "code", loop: 1.9, cam: { pos: [2.9, 5.4, 8.4], look: [0, 0.4, 2.0] },
      now: "Общий диск цвета мха на месте удара, волна, пыль частицами, тряска камеры. Своего эффекта нет.",
      neu: "Замах 0,32 с: в круге удара камешки отрываются от земли и висят — земля «слышит» удар, в руке собирается мох-свет. Удар: камешки вбиты, земля в круге 1,6 м раскалывается трещинами света мха от центра (за 0,08 с), трещины остывают за полсекунды и остаются тёмными; по краю круга вздымаются и проседают каменные клыки, ударное кольцо, кольцо песчаной пыли, осколки. Пока враг замедлен (0,6 с, гаснет), с его ног сыплется светлая крошка — всё реже. Два удара подряд: прямо и под углом.",
      time: "Замах 0,32 с · круг 1,6 м с центром в 1,9 м · замедление 25 % на 0,6 с, гаснет · перезарядка 0,42 с",
      parts: "split (свой шейдер трещин), heave (клыки, один InstancedMesh), ring, dustRing, fling (осколки), частицы",
      cost: "Дёшево: 2 плоских прохода трещин, 2 инстанс-меша (клыки, осколки), ~10 спрайтов пыли на удар.",
      summary: "Камешки висят в круге на замахе; удар раскалывает землю трещинами мха, по краю вздымаются клыки, пыль кольцом.",
      init() {
        this.peb = K.hold(new THREE.InstancedMesh(K.rockGeo, shared().chip, 7)); this.peb.frustumCulled = false;
        this.pp = [0, 1].map(() => Array.from({ length: 7 }, () => ({ a: rand(0, TAU), r: Math.sqrt(rand(0.05, 1)) * 1.3, s: rand(0.07, 0.13), ph: rand(0, TAU), up: rand(0.25, 0.45) })));
        this.place();
      },
      place() { K.foe.position.set(0, 0, 1.25); },
      restart() { this.place(); },
      frame(t, dt, ev) {
        if (t < 0.05) this.place();
        const h = K.hero, blows = [0.32, 1.06];
        const f = t < 0.7 ? PI : PI - 0.45; h.rotation.y = f;
        const dir = V(Math.sin(f), 0, Math.cos(f)), c = h.position.clone().addScaledVector(dir, 1.9), hand = K.hand(h, 1.4);
        // Wind-up: pebbles lift in the circle.
        let shown = false;
        blows.forEach((b, bi) => {
          const k = (t - (b - 0.32)) / 0.32;
          if (k >= 0 && k < 1) {
            shown = true;
            this.pp[bi].forEach((q, i) => {
              O.position.set(c.x + Math.cos(q.a) * q.r, 0.06 + q.up * easeOut(k * 1.3) + 0.03 * Math.sin(K.time * 5 + q.ph), c.z + Math.sin(q.a) * q.r);
              O.rotation.set(q.ph + K.time * 0.8, q.ph, 0); O.scale.setScalar(q.s * Math.min(1, k * 5)); O.updateMatrix(); this.peb.setMatrixAt(i, O.matrix);
            });
            this.peb.instanceMatrix.needsUpdate = true;
            if (dt > 0 && Math.random() < 0.5) K.P.emit(hand.x, hand.y, hand.z, { spd: 0.4, col: K.WHITE, col2: K.P0, life: 0.2, size: 0.16 + 0.1 * k, jit: 0.25 });
          }
          if (ev(b)) {
            split(c.x, c.z, 1.75, { dur: 0.95, open: 0.08, cool: 0.5, under: 0.55 });
            ring(c.x, c.z, 0.5, 2.0, 0.3, 0.22, 0.55);
            const items = [];
            for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + rand(-0.25, 0.25), r = rand(1.0, 1.55); items.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, h: rand(0.32, 0.5), w: rand(0.16, 0.24), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.3, 0.55), t0: (r - 1) * 0.06 }); }
            heave(items, { rise: 0.06, hold: 0.1, sink: 0.28 });
            K.dustRing(c.x, c.z, 1.1, 10, { tint: SAND, op: 0.36, speed: 3, life: 0.8, size: [0.6, 1.5] });
            chips(c.x, 0.2, c.z, 9, { r: 0.6, speed: [1.5, 3.5], up: [4, 7], size: [0.06, 0.13], life: [0.6, 0.9] });
            K.flare(c.x, 0.3, c.z, 1.0, 0.1, K.pal.main);
            motes(c.x, 0.25, c.z, 16, { spd: 5, up: 0.25, life: 0.35, jit: 0.8, col: K.YEL });
            K.hop(0.15);
          }
        });
        this.peb.visible = shown;
        // Slowed: pale grit falling from the foe's legs, thinning as the slow fades (0.6 s after each blow).
        const last = blows.filter((b) => b <= t).pop();
        if (last !== undefined && dt > 0) {
          const s = t - last, fo = K.foe.position;
          if (s < 0.6 && Math.random() < 1.4 * (1 - s / 0.6)) { const a = rand(0, TAU); K.P.emit(fo.x + Math.cos(a) * 0.38, rand(0.4, 0.9), fo.z + Math.sin(a) * 0.38, { spd: 0, vy: -1.6, col: K.YEL, col2: K.P1, life: 0.35, size: 0.14 }); }
        }
      },
    },
    maulCharged: {
      name: "Maul (charged)", short: "Maul ★", slot: "ЛКМ", key: "ЛКМ · заряженный удар", how: "code", loop: 2.2, cam: { pos: [3.2, 6.2, 9.6], look: [0, 0.4, 1.8] },
      now: "Тот же эффект, что у обычного Maul, только круг шире (2,2 м). Замах тот же 0,4 с — заряженный удар не отличить, пока он не прилетел.",
      neu: "Замах 0,55 с (обычный 0,4): на земле по краю широкого круга одна за другой загораются руны цвета мха — круг виден заранее; камешки в круге отрываются от земли и дрожат, к рукам стягиваются искры света, над головой собирается вспышка. Удар: земля раскалывается трещинами шире и ярче, они остывают дольше (1,3 с); двойное ударное кольцо — быстрое и за ним широкое; по краю круга вздымаются 12 высоких клыков и 5 малых внутри, держатся дольше; столб песчаной пыли в центре и кольцо пыли шире; вдвое больше осколков; у ног врага из земли смыкаются 4 каменных клыка — это [root] 0,6 с, они уходят обратно, когда он кончается.",
      time: "Замах 0,55 с · круг 2,2 м с центром в 2 м · 20 урона · root 0,6 с · заряд раз в 7 с и от Stoneskin",
      parts: "runeRing (руны), split, ring ×2, heave ×3 (клыки, малые клыки, кандалы), dustRing, dust-столб спрайтами, fling (осколки), flare, частицы",
      cost: "Как обычный Maul плюс один проход рун на замахе и два инстанс-меша клыков; раз в 7 с.",
      summary: "Руны по краю широкого круга на замахе; удар — трещины шире, двойное кольцо, высокие клыки, столб пыли, каменные кандалы на ногах врага.",
      init() {
        this.runes = K.hold(runeRing(2.05, 12, 0.7)); this.runes.visible = false;
        this.peb = K.hold(new THREE.InstancedMesh(K.rockGeo, shared().chip, 12)); this.peb.frustumCulled = false;
        this.pp = Array.from({ length: 12 }, () => ({ a: rand(0, TAU), r: Math.sqrt(rand(0.05, 1)) * 1.9, s: rand(0.08, 0.15), ph: rand(0, TAU), up: rand(0.3, 0.6) }));
        this.place();
      },
      place() { K.foe.position.set(0, 0, 1.6); },
      restart() { this.place(); },
      frame(t, dt, ev) {
        if (t < 0.05) this.place();
        const h = K.hero, W = 0.55, blow = W, R = 2.2;
        h.rotation.y = PI;
        const dir = V(0, 0, -1), c = h.position.clone().addScaledVector(dir, 2.0), hand = K.hand(h, 1.6);
        // Wind-up: runes light one by one round the wide circle, pebbles lift and tremble, light gathers overhead.
        const k = t / W;
        const winding = k >= 0 && k < 1;
        this.runes.visible = t < blow + 0.45;
        if (this.runes.visible) {
          const u = this.runes.material.uniforms;
          this.runes.position.set(c.x, 0.05, c.z);
          u.uOn.value = clamp01(k * 1.15);
          u.uRot.value = 0.25 * t;
          u.uA.value = t < blow ? 0.55 + 0.45 * easeIn(k) : 1 - clamp01((t - blow) / 0.45);
        }
        this.peb.visible = winding;
        if (winding) {
          this.pp.forEach((q, i) => {
            const tremble = 0.04 * k * Math.sin(K.time * 23 + q.ph);
            O.position.set(c.x + Math.cos(q.a) * q.r + tremble, 0.06 + q.up * easeOut(k * 1.2) + 0.03 * Math.sin(K.time * 5 + q.ph), c.z + Math.sin(q.a) * q.r);
            O.rotation.set(q.ph + K.time * 1.2, q.ph, 0); O.scale.setScalar(q.s * Math.min(1, k * 4)); O.updateMatrix(); this.peb.setMatrixAt(i, O.matrix);
          });
          this.peb.instanceMatrix.needsUpdate = true;
          // Sparks drawn in toward the maul overhead, more and nearer as it gathers.
          const top = V(hand.x, hand.y + 0.9, hand.z + 0.5);
          if (dt > 0 && Math.random() < 0.4 + 0.6 * k) {
            const a = rand(0, TAU), d = 0.9 - 0.5 * k;
            const p = top.clone().add(V(Math.cos(a) * d, rand(-0.3, 0.3), Math.sin(a) * d));
            const to = top.clone().sub(p), l = Math.hypot(to.x, to.z) || 1;
            K.P.emit(p.x, p.y, p.z, { spd: l * 3.2, dx: to.x / l, dz: to.z / l, cone: 0, vy: to.y * 3.2, col: K.WHITE, col2: K.P0, life: 0.28, size: 0.14 + 0.1 * k });
          }
          if (ev(0.18)) this.glow = K.flare(top.x, top.y, top.z, 0.5, 0.4, K.pal.main);
          if (ev(0.4)) K.flare(top.x, top.y, top.z, 0.8, 0.2, K.pal.hot);
        }
        if (ev(blow)) {
          split(c.x, c.z, R * 1.15, { dur: 1.3, open: 0.06, cool: 0.75, under: 0.6 });
          ring(c.x, c.z, 0.3, R * 1.2, 0.25, 0.3, 0.9, 0.6);
          const outer = [], inner = [];
          for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + rand(-0.15, 0.15), r = rand(R * 0.78, R * 0.98); outer.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, h: rand(0.55, 0.85), w: rand(0.22, 0.32), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.35, 0.6), t0: (r / R - 0.75) * 0.12 }); }
          for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + rand(-0.4, 0.4), r = rand(0.45, 0.9); inner.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, h: rand(0.25, 0.4), w: rand(0.14, 0.2), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.2, 0.4), t0: 0 }); }
          heave(outer, { rise: 0.07, hold: 0.22, sink: 0.38 });
          heave(inner, { rise: 0.05, hold: 0.12, sink: 0.3 });
          // Root: stone fangs close round the foe's feet for the 0.6 s it is held.
          const fo = K.foe.position, cuffs = [];
          for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4, r = 0.42; cuffs.push({ x: fo.x + Math.cos(a) * r, z: fo.z + Math.sin(a) * r, h: 0.42, w: 0.16, yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: -0.45, t0: 0.05 }); }
          heave(cuffs, { rise: 0.08, hold: 0.47, sink: 0.12 });
          K.dustRing(c.x, c.z, 1.6, 16, { tint: SAND, op: 0.4, speed: 3.6, life: 1.0, size: [0.9, 2.2] });
          for (let i = 0; i < 6; i++) K.P.emit(c.x + rand(-0.3, 0.3), 0.3, c.z + rand(-0.3, 0.3), { spd: 0.4, vy: rand(2.5, 4.5), col: K.YEL, col2: K.P1, life: 0.6, size: 0.6, drag: 2 });
          chips(c.x, 0.2, c.z, 18, { r: 0.6, speed: [2, 4.5], up: [5, 9], size: [0.07, 0.16], life: [0.7, 1.0] });
          K.flare(c.x, 0.35, c.z, 2.0, 0.16, K.pal.main);
          K.flare(c.x, 0.3, c.z, 1.1, 0.1, K.pal.hot);
          motes(c.x, 0.25, c.z, 30, { spd: 6.5, up: 0.3, life: 0.45, jit: 1.1, col: K.YEL });
        }
        if (ev(blow + 0.06)) ring(c.x, c.z, 0.6, R * 1.55, 0.5, 0.45, 0.6, 0.5);
      },
    },

    wall: {
      name: "Raise Wall", slot: "ПКМ", key: "ПКМ · стена", how: "code", loop: 3.4, cam: { pos: [3.6, 6.4, 7.4], look: [0, 0.6, -0.5] },
      now: "Стена встаёт из пола за 0,2 с (модель World.ts), пыль частицами и тряска; при истечении — каменная крошка. Самой магии не видно.",
      neu: "Замах 0,35 с: на месте стены от середины к краям бежит шов света мха, из него подпрыгивает крошка. Стена выдавливается из земли с лёгким перехлёстом; швы камня вспыхивают мхом и остывают до тлеющего, у подножия земля трескается (трещины остаются тёмными, пока стена стоит), пыль выдавливается в обе стороны, с верха осыпается земля. Попадание вражеского выстрела: швы вспыхивают, летит крошка. Конец: швы гаснут, стена уходит обратно в землю, пыль у подножия. (Стена стоит 5 с; в превью сжато.)",
      time: "Замах 0,35 с · до 7 м · 3 × 0,8 м, высота 1,7 м · подъём 0,2 с · 5 с · 40 ОЗ",
      parts: "crackLine (шов), split (растянут под стену), камень — текстура (трещины, мох) + светящиеся трещины в emissiveMap на простых коробках, dustLine, fling, частицы",
      cost: "Дёшево: стена — один инстанс-меш из 3 блоков; трещины у подножия — 2 плоских прохода на всё время стены.",
      summary: "Шов света бежит по земле, стена выдавливается со вспышкой мха в швах камня; уходит обратно в землю.",
      init() {
        this.W = V(0, 0, -0.6);
        this.mat = stoneMat(0);
        const geo = stoneBox(1.02, 1.7, 0.8);
        this.blocks = new THREE.InstancedMesh(geo, this.mat, 3);
        [[-1.0, 0.86, 0.03], [0, 1, -0.02], [1.0, 0.88, 0.04]].forEach(([x, sy, yaw], i) => { O.position.set(x, 0, 0); O.rotation.set(0, yaw, 0); O.scale.set(1, sy, i === 1 ? 1.08 : 1); O.updateMatrix(); this.blocks.setMatrixAt(i, O.matrix); });
        this.g = K.hold(new THREE.Group()); this.g.add(this.blocks); this.g.position.copy(this.W);
        this.foot = K.hold(splitMesh(1, 0.5)); this.foot.position.set(this.W.x, 0.045, this.W.z); this.foot.scale.set(2.2, 1, 0.85);
        this.seams = [1, -1].map((s) => { const l = K.hold(crackLine(1.6, 0.8)); l.position.set(this.W.x, 0.05, this.W.z); l.rotation.y = (s * PI) / 2; return l; });
      },
      frame(t, dt, ev) {
        const W = this.W, cast = 0.35, up = cast, gone = 2.6, hand = K.hand(K.hero, 1.3);
        // The wall: out of the ground, standing, back into the ground.
        const y = t < up ? -1.9 : t < gone ? -1.9 + 1.9 * easeBack((t - up) / 0.2, 1.2) : -1.9 * easeIn((t - gone) / 0.35);
        this.g.position.y = y; this.g.visible = y > -1.85;
        let e = 0;
        if (t >= up && t < gone) e = 0.22 + 1.5 * Math.exp(-(t - up) * 5) + (t > 1.5 ? 1.3 * Math.exp(-(t - 1.5) * 9) : 0);
        else if (t >= gone) e = 0.9 * Math.max(0, 1 - (t - gone) / 0.2);
        if (t > gone - 0.25 && t < gone) e = 0.22 * (gone - t) / 0.25 + 0.6 * Math.max(0, 1 - (gone - t) / 0.1);
        this.mat.emissiveIntensity = e;
        // The seam running out from the middle on the wind-up.
        for (const l of this.seams) { const u = l.material.uniforms; l.visible = t < up + 0.3; u.uK.value = easeOut(t / cast); u.uCool.value = clamp01((t - up) / 0.3); u.uA.value = 0.6; }
        if (t < up) { if (dt > 0 && Math.random() < 0.6) { const x = W.x + rand(-1.5, 1.5) * easeOut(t / cast); K.P.emit(x, 0.1, W.z, { spd: 0.3, vy: 2.2, grav: 9, col: K.YEL, col2: K.P1, life: 0.3, size: 0.14 }); } }
        // The ground cracked at its foot: lit on the rise, dark while it stands.
        this.foot.visible = t >= up;
        setSplit(this.foot, (t - up) / 0.1, (t - up - 0.1) / 0.6, t < gone ? 1 : 1 - (t - gone) / 0.4);
        if (ev(up)) {
          dustLine(V(W.x - 1.6, 0, W.z), V(W.x + 1.6, 0, W.z), 12, { speed: 2.6, op: 0.4 });
          const items = []; for (let i = 0; i < 10; i++) items.push({ p: V(W.x + rand(-1.4, 1.4), 1.6, W.z + rand(-0.3, 0.3)), v: V(rand(-0.6, 0.6), rand(1, 3), rand(-1.4, 1.4)), s: rand(0.06, 0.12), life: rand(0.6, 0.9) });
          fling(items, { mat: shared().plain });
          for (let i = 0; i < 6; i++) motes(W.x + rand(-1.4, 1.4), 0.2, W.z + 0.45, 3, { spd: 1.2, vy: 2.2, up: 0, life: 0.5, drag: 2 });
        }
        if (t > up + 0.3 && t < gone && dt > 0 && Math.random() < 0.12) K.P.emit(W.x + rand(-1.4, 1.4), rand(0.2, 1.5), W.z + 0.42, { spd: 0, vy: 0.7, col: K.YEL, col2: K.P1, life: 0.8, size: 0.14 });
        // An enemy shot (a neutral pale bolt, not part of his effect) stopped by the wall.
        const s0 = 1.1, s1 = 1.5;
        if (t >= s0 && t < s1 && dt > 0) { const z = K.foe.position.z + ((W.z - 0.4) - K.foe.position.z) * (t - s0) / (s1 - s0); K.P.emit(0.3, 1.15, z, { n: 2, spd: 0.2, col: [0.95, 0.93, 0.88], col2: [0.5, 0.48, 0.45], life: 0.16, size: 0.28 }); }
        if (ev(s1)) { chips(0.3, 1.2, W.z - 0.45, 7, { r: 0.1, dir: V(0, 0, -1), cone: 0.9, speed: [2, 4], up: [2, 5], size: [0.05, 0.1], trail: 0 }); motes(0.3, 1.5, W.z, 10, { spd: 3, vy: 2, life: 0.35 }); }
        if (ev(gone)) {
          dustLine(V(W.x - 1.6, 0, W.z), V(W.x + 1.6, 0, W.z), 12, { speed: 1.6, op: 0.4, size: [0.8, 1.9] });
          chips(W.x, 0.4, W.z, 8, { r: 1.2, speed: [1, 2.5], up: [2, 4], size: [0.08, 0.15], trail: 0, mat: shared().plain });
        }
      },
    },

    ram: {
      name: "Ram · EX Landslide", short: "Ram", slot: "Пробел", key: "Пробел · рывок (Shift — EX)", how: "code", loop: 2.6, wide: true, cam: { wide: [9, 7, 3], wideLook: [0, 0.5, -0.6] },
      now: "Полоса пути (телеграф), на попадании — частицы-искры и тряска; удар о стену — общая волна. Сам рывок без следа.",
      neu: "Замах 0,22 с: пыль из-под ног назад, у плеча собирается мох-свет. Рывок: под ним бежит носовая волна света по земле — дуга впереди и два «уса» назад (шум приколот к земле), позади — вспаханная тёмная борозда и шлейф песчаной пыли. Захват врага — вспышка и искры; врага несёт перед собой. Слэм в стену: вспышка, трещины света по камню (остаются тёмными), осколки из стены, пыль, кольцо у подножия, оглушение 1 с — искры мха над головой. Каждый второй цикл — EX Landslide: перед ним смыкается таран из каменных плит (неостановим), по пути раскалывается трещина, а следом из земли вздымаются клыки — оползень; на слэме плиты разлетаются.",
      time: "Замах 0,22 с · до 6 м за 0,3 с (20 м/с) · слэм: оглушение 1 с, +10 урона · EX: до 9 м за 0,45 с, неостановим",
      parts: "plow (свой шейдер носовой волны), track (борозда), split на стене, crackLine (EX), heave (EX), fling, дым",
      cost: "Дёшево: 2 плоских прохода волны, борозда, на слэме ~15 спрайтов; EX — ещё линия и инстанс-клыки.",
      summary: "Носовая волна света под рывком, вспаханная борозда и пыль; слэм — трещины мха по камню. EX: каменный таран и оползень клыков следом.",
      init() {
        this.n = 0;
        this.wall = K.hold(wallMesh(4.6, 1.7, 0.8, 0.25));
        this.crack = K.hold(splitMesh(1.0, 0.6)); this.crack.rotation.x = PI / 2;
        this.plow = K.hold(K.under(K.floorMesh(PLOW, 2.6, { uA: { value: 0 }, uDist: { value: 0 }, uWide: { value: 1 } }), 0.6)); this.plow.rotation.y = PI;
        this.track = K.hold(stripMesh(TRACK, 9, 0.55, {}, { additive: false, order: 1 })); this.track.rotation.y = PI; this.track.position.set(0, 0.03, 4);
        this.exLine = K.hold(crackLine(9, 1)); this.exLine.rotation.y = PI; this.exLine.position.set(0, 0.05, 4);
        this.plates = K.hold(new THREE.InstancedMesh(SLAB_GEO(), shared().slab, 5)); this.plates.frustumCulled = false;
        this.place();
      },
      lay() { const ex = this.n % 2 === 1; return ex ? { ex, z0: -1.5, zw: -5.6, foeStop: -4.7, stop: -3.5 } : { ex, z0: 0.6, zw: -2.0, foeStop: -1.1, stop: 0.1 }; },
      place() {
        const L = this.lay();
        this.wall.position.set(0, 0, L.zw); this.crack.position.set(0, 0.95, L.zw + 0.43);
        this.exLine.material.uniforms.uL.value = 4 - L.stop; this.heaved = 0; this.burst = false;
      },
      restart() { this.n++; this.place(); },
      frame(t, dt, ev) {
        const h = K.hero, L = this.lay(), go = 0.22, sp = 20;
        const tc = go + (4 - 1.2 - L.z0) / sp, ts = go + (4 - L.stop) / sp;
        const hz = t < go ? 4 : t < ts ? 4 - sp * (t - go) : L.stop + 0.2 * easeOut((t - ts) / 0.15);
        h.position.set(0, 0, hz);
        K.foe.position.set(0, 0, t < tc ? L.z0 : t < ts ? hz - 1.2 : L.foeStop);
        const charging = t >= go && t < ts, run = 4 - Math.min(hz, 4);
        // Wind-up.
        if (t < go) { if (dt > 0 && Math.random() < 0.7) K.smoke(rand(-0.4, 0.4), 0.2, hz + 0.5, V(rand(-0.6, 0.6), 0.6, rand(1.5, 2.5)), 0.6, 0.4, 1.0, 0.3, SAND); }
        if (ev(0.02)) { ring(0, 4, 0.3, 1.2, 0.22, 0.2, 0.6); if (L.ex) motes(0, 0.3, 4, 16, { spd: 2, vy: 1.5, life: 0.4 }); }
        // The bow wave and the scrape.
        const pu = this.plow.material.uniforms;
        pu.uA.value = charging ? Math.min(1, (t - go) / 0.04) * (L.ex ? 0.8 : 0.65) : t >= ts ? Math.max(0, 1 - (t - ts) / 0.18) : 0;
        pu.uDist.value = run; pu.uWide.value = L.ex ? 1.25 : 1; this.plow.visible = pu.uA.value > 0;
        this.plow.position.set(0, 0.05, hz - 0.2);
        const tu = this.track.material.uniforms; tu.uK.value = run / 9; tu.uA.value = t < 2.0 ? 1 : 1 - (t - 2.0) / 0.6;
        if (charging && dt > 0) {
          for (let i = 0; i < (L.ex ? 2 : 1); i++) K.smoke(rand(-0.6, 0.6), 0.3, hz + 0.7, V(rand(-1.2, 1.2), rand(0.5, 1.1), rand(1, 2)), 0.8, 0.5, L.ex ? 1.8 : 1.4, 0.32, SAND);
          for (const s of [-1, 1]) K.P.emit(s * 0.8, 0.25, hz - 0.6, { spd: 3, dx: s, dz: 0.4, cone: 0.4, up: 0.3, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.18, drag: 3 });
        }
        // EX: a battering ram of stone plates closes in front of him, a crack runs under the path, shards heave up behind.
        this.exLine.visible = this.plates.visible = L.ex;
        if (L.ex) {
          const xu = this.exLine.material.uniforms; xu.uK.value = run / (4 - L.stop); xu.uCool.value = clamp01((t - ts) / 0.6); xu.uA.value = t < 2.0 ? 1 : 1 - (t - 2.0) / 0.6;
          const close = easeOut3(t / go);
          this.plates.visible = !this.burst;
          for (let i = 0; i < 5; i++) {
            const a = (i - 2) * 0.42, r = 0.75 + (1 - close) * 1.4;
            O.position.set(Math.sin(a) * r, -1.3 * (1 - close) + 0.05, hz - Math.cos(a) * r); O.rotation.set(-0.22, a + PI, 0, "YXZ"); O.scale.set(1.1, 0.95, 1.1); O.updateMatrix(); this.plates.setMatrixAt(i, O.matrix);
          }
          this.plates.instanceMatrix.needsUpdate = true;
          if (charging) {
            const step = 0.75, want = Math.floor(run / step);
            const items = [];
            while (this.heaved < want) { this.heaved++; const z = 4 - this.heaved * step; for (const s of [-1, 1]) items.push({ x: s * rand(0.9, 1.25), z: z + rand(-0.2, 0.2), h: rand(0.45, 0.75), w: rand(0.22, 0.32), yaw: s > 0 ? PI / 2 : -PI / 2, tilt: rand(0.35, 0.6), t0: 0.03 }); }
            if (items.length) heave(items, { rise: 0.07, hold: 0.25, sink: 0.4 });
          }
        }
        if (ev(tc)) { const fz = K.foe.position.z; K.flare(0, 1.1, fz + 0.4, 1.8, 0.12); motes(0, 1.1, fz + 0.4, 16, { spd: 5, up: 0.5, life: 0.3 }); K.hop(0.12); }
        if (ev(ts)) {
          const fz = L.foeStop, face = L.zw + 0.43;
          K.flare(0, 1.1, face + 0.2, 2.6, 0.16);
          chips(0, 1.1, face + 0.1, 10, { r: 0.4, dir: V(0, 0, 1), cone: 1.3, speed: [2, 5], up: [3, 6], size: [0.08, 0.17], mat: shared().plain, trail: 0 });
          ring(0, fz, 0.3, 2.0, 0.32, 0.25, 0.9);
          dustLine(V(-2, 0, face + 0.15), V(2, 0, face + 0.15), 8, { out: 1, speed: 1.8, op: 0.38 });
          motes(0, 1.2, face + 0.2, 22, { spd: 6, up: 0.6, life: 0.4 });
          K.hop(0.2);
          if (L.ex) {
            this.burst = true;
            const items = []; for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.42; items.push({ p: V(Math.sin(a) * 0.75, 0.8, L.stop - 0.75), v: V(Math.sin(a) * rand(3, 5) + rand(-1, 1), rand(4, 6), rand(0.5, 2)), s: V(1, 0.9, 1), life: rand(0.8, 1.0), floor: 0.12 }); }
            fling(items, { geo: SLAB_GEO(), mat: shared().slab });
          }
        }
        // The crack in the wall: lit on the slam, dark after.
        const ck = t - ts; this.crack.visible = ck >= 0;
        setSplit(this.crack, ck / 0.06, (ck - 0.06) / 0.5, ck < 1.2 ? 1.2 : 1.2 * (1 - (ck - 1.2) / 0.3));
        if (ck >= 0 && ck < 1 && dt > 0) stunMotes(K.foe.position);
      },
    },

    skin: {
      name: "Stoneskin", slot: "Q", key: "Q · стойка", how: "code", loop: 2.4, cam: { pos: [0, 8.2, 12.6], look: [0, 0.6, 2.4] },
      now: "Общий круг-телеграф, заполняющийся за 1 с; на старте — серая волна и каменные частицы.",
      neu: "Из земли вокруг Кэрна встают семь каменных плит и наклоняются к нему — каменный «курган», сам он сереет, как камень. Под ногами кольцо рун загорается по одной — отсчёт секунды; швы плит наливаются мхом, вверх тянутся редкие искры. Удар врага — крошка и вспышка на плите, ничего больше (урона нет). Через 1 с плиты разлетаются наружу, кольцо удара до 3 м, порыв по полу во все стороны, пыль кольцом, трещины у ног; враг отлетает на 3 м.",
      time: "Стойка 1 с · радиус 3 м · отбрасывание 3 м за 0,18 с · 6 урона",
      parts: "плиты (инстанс-меш), runeRing (отсчёт), ring, split, fling, dustRing",
      cost: "Дёшево: плиты — один инстанс-меш, руны и кольца — плоские шейдеры.",
      summary: "Каменные плиты смыкаются вокруг него, руны отсчитывают секунду; плиты разлетаются ударным кольцом на 3 м.",
      init() {
        this.mat = stoneMat(0.4); this.mat.shared = true; // the burst's flung slabs use it too
        this.slabs = K.hold(new THREE.InstancedMesh(SLAB_GEO(), this.mat, 7)); this.slabs.frustumCulled = false;
        this.ang = Array.from({ length: 7 }, (_, i) => (i / 7) * TAU + rand(-0.15, 0.15));
        this.rn = K.hold(runeRing(1.35, 9));
        this.body = new THREE.Color("#5b6a48"); this.stone = new THREE.Color("#8f887a");
        this.place();
      },
      place() { K.foe.position.set(0.5, 0, 2.15); },
      restart() { this.place(); },
      frame(t, dt, ev) {
        if (t < 0.05) this.place();
        const h = K.hero, p = h.position, on = 0.15, end = 1.15;
        const k = clamp01((t - on) / 0.15);
        // The cairn of slabs.
        this.slabs.visible = t >= on && t < end;
        if (this.slabs.visible) {
          this.ang.forEach((a, i) => { const r = 0.95 - 0.12 * k; O.position.set(p.x + Math.cos(a) * r, -1.5 * (1 - easeOut3(k)), p.z + Math.sin(a) * r); O.rotation.set(-0.3 * k, Math.atan2(Math.cos(a), Math.sin(a)), 0, "YXZ"); O.scale.set(1, 0.95 + 0.1 * (i % 2), 1); O.updateMatrix(); this.slabs.setMatrixAt(i, O.matrix); });
          this.slabs.instanceMatrix.needsUpdate = true;
        }
        const s = t - on;
        this.mat.emissiveIntensity = s < 0 ? 0 : 0.3 + 0.7 * clamp01(s / 1.0) + (t > 0.62 ? 0.9 * Math.exp(-(t - 0.62) * 10) : 0);
        // He turns to stone for the brace.
        const g = t < on ? 0 : t < end ? k : Math.max(0, 1 - (t - end) / 0.2);
        h.bodyMat.color.copy(this.body).lerp(this.stone, g);
        // Runes count the second down.
        this.rn.visible = t >= on && t < end + 0.05; this.rn.position.set(p.x, 0.05, p.z);
        const ru = this.rn.material.uniforms; ru.uOn.value = clamp01(s / 1.0); ru.uA.value = 0.75; ru.uRot.value = 0.3;
        if (ev(on)) { ring(p.x, p.z, 0.4, 1.5, 0.25, 0.2, 0.6); K.dustRing(p.x, p.z, 0.8, 8, { tint: SAND, op: 0.3, speed: 1.6, life: 0.6, size: [0.5, 1.2] }); }
        if (t > on + 0.15 && t < end && dt > 0) { if (Math.random() < 0.35) { const a = rand(0, TAU); K.P.emit(p.x + Math.cos(a) * 0.85, rand(0.3, 1.2), p.z + Math.sin(a) * 0.85, { spd: 0, vy: 1.1, col: K.YEL, col2: K.P1, life: 0.6, size: 0.14 }); } }
        // A blow lands and does nothing.
        if (ev(0.62)) { const dx = K.foe.position.x - p.x, dz = K.foe.position.z - p.z, l = Math.hypot(dx, dz); const hx = p.x + dx / l * 0.85, hz = p.z + dz / l * 0.85; K.flare(hx, 1.0, hz, 1.2, 0.12); chips(hx, 1.0, hz, 6, { r: 0.05, dir: V(dx / l, 0, dz / l), cone: 1, speed: [1.5, 3], up: [2, 4], size: [0.04, 0.08], mat: shared().plain, trail: 0 }); K.hop(0.06); }
        // The burst.
        if (ev(end)) {
          const items = this.ang.map((a) => ({ p: V(p.x + Math.cos(a) * 0.85, 0.75, p.z + Math.sin(a) * 0.85), v: V(Math.cos(a) * rand(6, 8), rand(3.5, 5), Math.sin(a) * rand(6, 8)), s: V(1, 0.95, 1), life: rand(0.75, 0.95), floor: 0.12 }));
          fling(items, { geo: SLAB_GEO(), mat: this.mat });
          ring(p.x, p.z, 0.6, 3.2, 0.32, 0.3, 0.45); ring(p.x, p.z, 0.4, 2.0, 0.22, 0.16, 0.35);
          split(p.x, p.z, 1.4, { dur: 0.8, open: 0.06, cool: 0.35, under: 0.5 });
          K.dustRing(p.x, p.z, 1.6, 14, { tint: SAND, op: 0.34, speed: 4.5, life: 0.8, size: [0.7, 1.7] });
          motes(p.x, 0.6, p.z, 26, { spd: 7, up: 0.3, life: 0.4, drag: 3, col: K.YEL });
          K.push(p, 3, 0.18); K.hop(0.25);
        }
      },
    },

    fault: {
      name: "Fault Line", slot: "E", key: "E · контроль", how: "code", loop: 4.4, cam: { pos: [6.2, 7.4, 8.6], look: [0, 0.3, -0.4] },
      now: "Полоса-телеграф со стрелками в стороны; на ударе — пыль частицами по линии, вспышка, тряска. Борозда — тёмный жёлоб с подсвеченными краями (модель World.ts).",
      neu: "Замах 0,45 с: у ног набирается мох-свет, земля перед ним начинает трескаться. Удар: трещина света бежит по земле на 8 м (за 0,16 с), за её фронтом по обе стороны вздымаются и наклоняются наружу каменные плиты — земля расходится, пыль выталкивается в стороны; врага рядом с линией отбрасывает вбок на 2,5 м. Через 0,25 с раскрывается борозда: тёмный жёлоб шириной 0,8 м, по краям — тонкий свет мха, по дну медленно течёт свет; изредка поднимаются искры. Через 3 с жёлоб сходится и гаснет, пыль.",
      time: "Замах 0,45 с · 8 м · полоса удара 2,4 м · отбрасывание 2,5 м вбок · борозда 0,8 м на 3 с (через 0,25 с)",
      parts: "crackLine (свой шейдер: ломаная трещина, ширина в метрах), heave (плиты вдоль, один инстанс-меш), furrow (свой шейдер: тёмный проход + свет на дне), дым, частицы",
      cost: "Дёшево: трещина — 2 плоских прохода, инстанс-плиты (~24) на 0,7 с, борозда — 2 плоских прохода на 3 с, ~16 спрайтов пыли.",
      summary: "Трещина света на 8 м, плиты вздымаются по краям и раздвигают землю; остаётся тёмная борозда со светом мха на дне.",
      init() {
        this.A = V(0, 0, 3.3); this.L = 8;
        this.crack = K.hold(crackLine(this.L, 1.2)); this.crack.rotation.y = PI; this.crack.position.set(this.A.x, 0.05, this.A.z);
        this.fur = K.hold(K.under(stripMesh(FURROW, this.L, 0.4, {}, { gw: 0.85 }), 0.9)); this.fur.rotation.y = PI; this.fur.position.set(this.A.x, 0.045, this.A.z);
        this.pre = K.hold(splitMesh(0.9, 0.4));
        this.place();
      },
      place() { K.foe.position.set(0.75, 0, -1); },
      restart() { this.place(); },
      frame(t, dt, ev) {
        if (t < 0.05) this.place();
        const h = K.hero, cast = 0.45, run = 0.16, A = this.A, L = this.L, open = cast + 0.25, close = open + 3;
        // Wind-up: light gathers at the feet, the ground starts to give.
        this.pre.visible = t < cast + 0.5; this.pre.position.set(A.x, 0.045, A.z + 0.1);
        setSplit(this.pre, easeOut(t / cast) * 0.9, (t - cast) / 0.4, 1);
        if (t < cast) { if (dt > 0 && Math.random() < 0.5) K.P.emit(A.x + rand(-0.4, 0.4), 0.1, A.z - rand(0, 0.8), { spd: 0.2, vy: 2, grav: 9, col: K.YEL, col2: K.P1, life: 0.3, size: 0.13 }); }
        // The shock along the ground.
        const cu = this.crack.material.uniforms; this.crack.visible = t >= cast && t < cast + 1.2;
        cu.uK.value = easeOut((t - cast) / run); cu.uCool.value = clamp01((t - cast - run) / 0.7); cu.uA.value = 1;
        if (ev(cast)) {
          const items = [];
          for (let s = 0.5; s < L - 0.2; s += rand(0.55, 0.8)) for (const sd of [-1, 1]) items.push({ x: A.x + sd * rand(0.6, 0.85), z: A.z - s + rand(-0.15, 0.15), h: rand(0.4, 0.6), w: rand(0.45, 0.65), yaw: (sd > 0 ? PI / 2 : -PI / 2) + rand(-0.25, 0.25), tilt: rand(0.3, 0.55), t0: (s / L) * run });
          heave(items, { geo: SHARD_GEO(), rise: 0.06, hold: 0.16, sink: 0.34 });
          for (let i = 0; i < 8; i++) { const z = A.z - (i + 0.5) * (L / 8); for (const sd of [-1, 1]) K.smoke(A.x + sd * 0.6, 0.3, z, V(sd * rand(1.8, 2.6), rand(0.4, 1), rand(-0.3, 0.3)), 0.85, 0.6, 1.5, 0.36, SAND, (i / 8) * run); }
          K.after(run, (k, dt2 = 0) => { if (dt2 > 0) motes(A.x, 0.15, A.z - k * L, 4, { spd: 3, up: 0.6, life: 0.3, jit: 0.4 }); });
        }
        if (ev(cast + (Math.abs(K.foe.position.z - A.z) / L) * run)) { K.pushDir(V(1, 0, 0), 2.5, 0.2); K.hop(0.3); const f = K.foe.position; K.flare(f.x, 0.9, f.z, 1.6, 0.12); motes(f.x, 0.9, f.z, 12, { dx: 1, dz: 0, cone: 0.6, spd: 4, life: 0.3 }); }
        // The furrow.
        const fu = this.fur.material.uniforms; this.fur.visible = t >= open && t < close + 0.35;
        fu.uK.value = easeOut((t - open) / 0.12); fu.uA.value = t < close ? 1 : Math.max(0, 1 - (t - close) / 0.35);
        if (t > open && t < close && dt > 0 && Math.random() < 0.3) K.P.emit(A.x + rand(-0.15, 0.15), 0.05, A.z - rand(0.5, L - 0.5), { spd: 0, vy: 0.9, col: K.YEL, col2: K.P1, life: 0.7, size: 0.14 });
        if (ev(close)) dustLine(V(A.x, 0, A.z - 0.3), V(A.x, 0, A.z - L + 0.3), 10, { speed: 0.9, op: 0.3, size: [0.6, 1.3] });
      },
    },

    boulder: {
      name: "Boulder", slot: "R", key: "R · компаньон", how: "code", loop: 3.6, wide: true, cam: { wide: [1.5, 11.5, 10.5], wideLook: [0.8, 0.4, -0.8] },
      now: "Модель Валуна, кувыркается в катке; полоса пути; на старте и в конце — пыль частицами, на попадании — искры и тряска.",
      neu: "Сворачивается 0,3 с: приседает, швы камня наливаются мхом, к нему стягивается кольцо света, вокруг закручивается пыль. Катится 14 м/с: швы горят, с них срываются искры, позади — вдавленная борозда и шлейф пыли. Отскок от стены: вспышка, крошка из стены, кольцо. Попадание: вспышка, искры по ходу, враг отлетает на 3 м. Ложится укрытием: глухой удар, пыль кольцом, швы остывают до тлеющего на 4 с.",
      time: "Сворачивается 0,3 с · 14 м/с · 4–12 м · до 2 отскоков (+4 м каждый) · 14 урона, отбрасывание 3 м · укрытие 4 с",
      parts: "rockMat (швы), track (борозда), ring, fling, дым, частицы",
      cost: "Дёшево: две полосы-борозды, частицы, немного спрайтов пыли.",
      summary: "Валун наливается мхом и катится, оставляя борозду и пыль; отскок от стены, удар, ложится укрытием с тлеющими швами.",
      init() {
        this.mat = K.rockMat("#8d9482", K.pal.main, 0.3);
        this.b = K.hold(boulderMesh(this.mat));
        this.pillar = K.hold(wallMesh(0.8, 1.7, 4.6, 0.2, 5)); this.pillar.position.set(4.2, 0, -1.6);
        const S = V(-1.6, 0, 3.0), T = V(3.4, 0, -2.2), d1 = T.clone().sub(S).normalize(), travel = S.distanceTo(T);
        const s1 = (3.8 - 0.75 - S.x) / d1.x, B = S.clone().addScaledVector(d1, s1), d2 = V(-d1.x, 0, d1.z), s2 = travel - s1 + 4;
        Object.assign(this, { S, d1, d2, B, s1, s2, E: B.clone().addScaledVector(d2, s2), F: B.clone().addScaledVector(d2, 2.7) });
        this.tr = [[S, d1, s1], [B, d2, s2]].map(([p, d]) => { const m = K.hold(stripMesh(TRACK, 9, 0.5, {}, { additive: false, order: 1 })); m.position.set(p.x, 0.03, p.z); m.rotation.y = Math.atan2(d.x, d.z); return m; });
        this.q = new THREE.Quaternion(); this.qq = new THREE.Quaternion();
        this.place();
      },
      place() { K.foe.position.copy(this.F); this.q.identity(); this.hit = false; },
      restart() { this.place(); },
      frame(t, dt, ev) {
        if (t < 0.05) this.place();
        const curl = 0.25, go = curl + 0.3, sp = 14, { S, d1, d2, B, s1, s2 } = this;
        const tb = go + s1 / sp, te = tb + s2 / sp;
        // Where it is.
        let p, dir;
        if (t < go) { p = S; dir = d1; } else if (t < tb) { p = S.clone().addScaledVector(d1, (t - go) * sp); dir = d1; } else if (t < te) { p = B.clone().addScaledVector(d2, (t - tb) * sp); dir = d2; } else { p = this.E; dir = d2; }
        const rolling = t >= go && t < te;
        this.b.position.set(p.x, rolling ? 0.05 + 0.08 * Math.abs(Math.sin((t - go) * 9)) : 0, p.z);
        // Curl: it squats; rolling: it tumbles about the axis across its path; resting: it settles upright.
        const sq = t >= curl && t < go ? easeOut((t - curl) / 0.12) : 0;
        this.b.spin.scale.set(1 + 0.06 * sq, 1 - 0.1 * sq, 1 + 0.06 * sq);
        if (rolling && dt > 0) { const axis = V(dir.z, 0, -dir.x); this.qq.setFromAxisAngle(axis, (sp * dt) / 0.72); this.q.premultiply(this.qq); }
        if (t >= te && dt > 0) this.q.slerp(new THREE.Quaternion(), Math.min(1, dt * 12));
        this.b.spin.quaternion.copy(this.q);
        // Seams: dim, filling on the curl, burning as it rolls, cooling as cover.
        this.mat.emissiveIntensity = t < curl ? 0.3 : t < go ? 0.3 + 1.2 * (t - curl) / 0.3 : t < te ? 1.5 : 0.35 + 1.15 * Math.exp(-(t - te) * 4);
        if (ev(curl)) { ring(S.x, S.z, 1.5, 0.55, 0.3, 0.18, 0.7); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; K.smoke(S.x + Math.cos(a) * 0.9, 0.25, S.z + Math.sin(a) * 0.9, V(-Math.sin(a) * 1.5, 0.5, Math.cos(a) * 1.5), 0.6, 0.5, 1.1, 0.28, SAND); } }
        if (ev(go)) { K.smoke(S.x - d1.x * 0.8, 0.4, S.z - d1.z * 0.8, d1.clone().multiplyScalar(-2.5).setY(0.6), 0.7, 0.6, 1.6, 0.35, SAND); motes(S.x, 0.4, S.z, 10, { dx: -d1.x, dz: -d1.z, cone: 0.5, spd: 4, life: 0.3 }); }
        // The tracks it presses into the ground.
        this.tr[0].material.uniforms.uK.value = Math.min((t - go) * sp, s1) / 9;
        this.tr[1].material.uniforms.uK.value = Math.max(0, Math.min((t - tb) * sp, s2)) / 9;
        for (const m of this.tr) m.material.uniforms.uA.value = t < 3.0 ? 1 : 1 - (t - 3.0) / 0.6;
        if (rolling && dt > 0) {
          if (Math.random() < 0.8) K.smoke(p.x - dir.x * 0.7, 0.3, p.z - dir.z * 0.7, V(rand(-0.7, 0.7), rand(0.4, 0.9), rand(-0.7, 0.7)), 0.7, 0.5, 1.4, 0.3, SAND);
          K.P.emit(p.x, 0.9, p.z, { n: 2, spd: 1.2, vy: 1, col: K.WHITE, col2: K.P1, life: 0.3, size: 0.16, jit: 0.9 });
        }
        if (ev(tb)) {
          const w = V(3.8, 0, B.z); K.flare(w.x - 0.1, 0.8, w.z, 1.8, 0.12);
          chips(w.x - 0.05, 0.9, w.z, 8, { r: 0.2, dir: V(-1, 0, 0), cone: 1, speed: [2, 4], up: [2, 5], size: [0.06, 0.13], mat: shared().plain, trail: 0 });
          ring(B.x, B.z, 0.3, 1.5, 0.25, 0.2, 0.7); motes(w.x - 0.2, 0.8, w.z, 14, { dx: -1, dz: 0, cone: 0.8, spd: 4, life: 0.3 });
          K.smoke(w.x - 0.3, 0.6, w.z, V(-1, 0.8, 0), 0.7, 0.6, 1.5, 0.35, SAND);
        }
        const th = tb + (this.F.distanceTo(B) - 1.25) / sp;
        if (ev(th)) {
          const f = K.foe.position; K.flare(f.x, 1.0, f.z, 2.2, 0.14);
          ring(f.x, f.z, 0.3, 1.6, 0.28, 0.22, 0.85); motes(f.x, 1.0, f.z, 20, { dx: d2.x, dz: d2.z, cone: 0.7, spd: 6, life: 0.35 });
          chips(f.x, 0.6, f.z, 6, { r: 0.3, dir: d2, cone: 1.2, speed: [2, 4], up: [3, 5], size: [0.06, 0.12], trail: 0.3 });
          K.pushDir(d2, 3, 0.18); K.hop(0.3);
        }
        if (ev(te)) {
          const e = this.E; K.dustRing(e.x, e.z, 0.7, 9, { tint: SAND, op: 0.34, speed: 2, life: 0.8, size: [0.6, 1.4] }); ring(e.x, e.z, 0.5, 1.6, 0.3, 0.2, 0.6);
          chips(e.x, 0.2, e.z, 6, { r: 0.6, speed: [1, 2], up: [2, 3.5], size: [0.05, 0.1], mat: shared().plain, trail: 0 });
        }
        if (t > te + 0.3 && dt > 0 && Math.random() < 0.1) K.P.emit(this.E.x + rand(-0.5, 0.5), rand(0.4, 1.2), this.E.z + rand(-0.5, 0.5), { spd: 0, vy: 0.7, col: K.YEL, col2: K.P1, life: 0.7, size: 0.13 });
      },
    },

    colosseum: {
      name: "Colosseum", slot: "X", key: "X · ультимейт", how: "code", loop: 6.3, wide: true,
      cam: { wide: [0, 15, 13], wideLook: [0, 0.4, -0.4] },
      now: "Colosseum.ts в старом стиле (чернила, цел-тени): трещины-декаль, кольцо рун-текстура, которое мерцает перед концом, обломки с обводкой, пыль.",
      neu: "Замах 0,4 с: по кругу 4,5 м по одной загораются руны — круг чертится. Подъём: десять каменных стен выдавливаются из земли волной по кругу, трещины в камне вспыхивают мхом (внутри круга земля цела — только руны); пыль и обломки рвутся в обе стороны, ударное кольцо уходит наружу. Пока стоит (5 с): руны медленно вращаются, у стен поднимаются искры мха. Слэм внутри (×2): враг врезается в стену — двойное кольцо, трещины у подножия, вспышка, и все стены отвечают вспышкой швов. Последняя секунда — руны гаснут по одной (без мерцания), швы остывают. Конец: стены уходят в землю, пыль скатывается наружу.",
      time: "Замах 0,4 с · до 9 м · радиус 4,5 м · 10 стен (толщина 0,8 м, 40 ОЗ) · 5 с · слэм ×2",
      parts: "runeRing (свой шейдер рун), стены — один инстанс-меш простых коробок с текстурой камня (трещины, мох, светящиеся швы), ring, fling, дым, частицы",
      cost: "Средне: стены — 1 инстанс-меш на 10 сегментов (коробки + текстура), руны — 1 плоский проход; на подъёме ~24 спрайта пыли и инстанс-обломки. Без марша.",
      summary: "Руны чертят круг, десять стен из текстурного камня выдавливаются волной; слэм внутри — двойное кольцо и ответ всех стен; руны гаснут по одной.",
      init() {
        this.C = V(0, 0, -0.3); this.R = 4.5;
        this.mat = stoneMat(0);
        const seg = (TAU * this.R) / 10;
        this.walls = K.hold(new THREE.InstancedMesh(stoneBox(seg * 0.97, 1.7, 0.8), this.mat, 10)); this.walls.frustumCulled = false;
        this.ang = Array.from({ length: 10 }, (_, i) => (i / 10) * TAU + 0.31);
        this.rn = K.hold(runeRing(3.6, 20)); this.rn.position.set(this.C.x, 0.05, this.C.z);
        // The foe is shoved into the wall here: from where it stands toward this angle, until it touches the inner face.
        this.slamA = 3.6; const f0 = V(-1.0, 0, -1.2), d = V(Math.cos(this.slamA), 0, Math.sin(this.slamA)).sub(f0.clone().sub(this.C).multiplyScalar(1 / 3.5)).normalize();
        const rel = f0.clone().sub(this.C), b = rel.dot(d), c = rel.lengthSq() - 3.5 * 3.5; const s = -b + Math.sqrt(b * b - c);
        Object.assign(this, { f0, fd: d, fs: s, hit: f0.clone().addScaledVector(d, s) });
        this.place();
      },
      place() { K.hero.position.set(0.6, 0, 2.6); K.face(K.hero, this.C); K.foe.position.copy(this.f0); },
      restart() { this.place(); },
      frame(t, dt, ev) {
        if (t < 0.05) this.place();
        const C = this.C, R = this.R, cast = 0.4, up = cast, dur = 5, down = up + dur, slam = 2.5, hand = K.hand(K.hero, 1.4);
        // Walls: a wave of rising round the ring, standing, sinking.
        this.walls.visible = t >= up && t < down + 0.4;
        if (this.walls.visible) {
          this.ang.forEach((a, i) => {
            const k = (t - up - i * 0.014) / 0.2;
            const y = t < down ? -1.9 + 1.9 * easeBack(k, 1.1) : -1.9 * easeIn((t - down) / 0.35);
            O.position.set(C.x + Math.cos(a) * R, Math.min(0, y), C.z + Math.sin(a) * R); O.rotation.set(0, PI / 2 - a, 0); O.scale.set(1, 1, 1); O.updateMatrix(); this.walls.setMatrixAt(i, O.matrix);
          });
          this.walls.instanceMatrix.needsUpdate = true;
        }
        let e = 0;
        if (t >= up && t < down) e = 0.22 + 1.4 * Math.exp(-(t - up) * 4) + (t > slam ? 1.6 * Math.exp(-(t - slam) * 6) : 0);
        if (t > down - 1 && t < down) e *= Math.max(0, (down - t) / 1);
        this.mat.emissiveIntensity = e;
        // Runes: drawn round on the wind-up, turning while it stands, going out one by one in its last second.
        const ru = this.rn.material.uniforms; this.rn.visible = t < down;
        ru.uOn.value = t < up ? t / cast : t < down - 1 ? 1 : Math.max(0, (down - t) / 1);
        ru.uA.value = t < up ? 0.8 : 0.7; ru.uRot.value = t < up ? 0 : (t - up) * 0.12;
        if (t < up) { if (dt > 0) { const a = rand(0, TAU); K.P.emit(C.x + Math.cos(a) * R, 0.08, C.z + Math.sin(a) * R, { spd: 0.2, vy: 2, grav: 8, col: K.YEL, col2: K.P1, life: 0.3, size: 0.15 }); } }
        if (ev(up)) {
          ring(C.x, C.z, 0.6, R - 0.3, 0.28, 0.3, 0.6); ring(C.x, C.z, R, R + 2, 0.45, 0.35, 0.45);
          for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + rand(-0.1, 0.1); for (const s of [1, -1]) K.smoke(C.x + Math.cos(a) * (R + s * 0.5), 0.5, C.z + Math.sin(a) * (R + s * 0.5), V(Math.cos(a) * 2.6 * s, rand(1, 2.2), Math.sin(a) * 2.6 * s), rand(0.7, 1), 0.8, 1.9, 0.4, SAND, rand(0, 0.12)); }
          const items = []; for (let i = 0; i < 16; i++) { const a = rand(0, TAU), s = Math.random() < 0.5 ? 1 : -1; items.push({ p: V(C.x + Math.cos(a) * R, 1.2, C.z + Math.sin(a) * R), v: V(Math.cos(a) * rand(1.5, 3.5) * s, rand(5, 9), Math.sin(a) * rand(1.5, 3.5) * s), s: rand(0.12, 0.26), life: rand(0.9, 1.2) }); }
          fling(items, { mat: shared().chip, trail: 0.25 });
          K.P.emit(C.x, 0.5, C.z, { n: 50, spd: 2, up: 1.4, vy: 3, col: K.WHITE, col2: K.P1, life: 0.6, size: 0.22, grav: 5, jit: R * 1.6 });
        }
        if (t > up + 0.3 && t < down - 0.3 && dt > 0 && Math.random() < dt * R * 6) { const a = rand(0, TAU), r = R - 0.5; K.P.emit(C.x + Math.cos(a) * r, 0.3, C.z + Math.sin(a) * r, { spd: 0.1, vy: 1.4, col: K.YEL, col2: K.P1, life: 0.9, size: 0.16 }); }
        // A slam inside: twice as hard, and the ring answers.
        const pushT = slam - 0.2;
        if (ev(pushT)) K.pushDir(this.fd, this.fs, 0.2);
        if (ev(slam)) {
          const f = this.hit, n = f.clone().sub(C).normalize(), w = C.clone().addScaledVector(n, R - 0.4);
          K.flare(w.x, 1.0, w.z, 2.4, 0.15);
          ring(f.x, f.z, 0.3, 2.2, 0.3, 0.25, 1.0); K.after(0.09, () => {}, () => ring(f.x, f.z, 0.3, 3.0, 0.36, 0.3, 0.8));
          split(f.x, f.z, 1.8, { dur: 1.1, open: 0.06, cool: 0.5, under: 0.55 });
          chips(w.x, 1.1, w.z, 10, { r: 0.4, dir: n.clone().negate(), cone: 1.2, speed: [2, 4.5], up: [3, 6], size: [0.08, 0.16], mat: shared().plain, trail: 0 });
          motes(w.x, 1.0, w.z, 24, { spd: 6, up: 0.6, life: 0.4 });
          K.smoke(w.x, 0.5, w.z, n.clone().multiplyScalar(-1.5).setY(0.8), 0.8, 0.7, 1.7, 0.38, SAND);
          K.hop(0.25); this.stunT = slam;
        }
        if (t >= slam && t < slam + 1 && dt > 0) stunMotes(K.foe.position);
        if (ev(down)) {
          for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; K.smoke(C.x + Math.cos(a) * (R + 0.3), 0.5, C.z + Math.sin(a) * (R + 0.3), V(Math.cos(a) * 1.8, rand(0.2, 0.7), Math.sin(a) * 1.8), rand(0.8, 1.1), 0.8, 1.9, 0.38, SAND); }
          const items = []; for (let i = 0; i < 10; i++) { const a = rand(0, TAU); items.push({ p: V(C.x + Math.cos(a) * R, 1.0, C.z + Math.sin(a) * R), v: V(Math.cos(a) * rand(0.5, 2), rand(2, 4), Math.sin(a) * rand(0.5, 2)), s: rand(0.1, 0.2), life: rand(0.6, 0.9) }); }
          fling(items, { mat: shared().plain });
        }
      },
    },
  },
});
})();
