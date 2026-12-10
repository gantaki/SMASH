// Chanchu (id gulp): a toad swallower. Cobalt blue with black blotches, a cream belly, nickel (ART_STYLE.md §3); his
// Spitball flies with a pale core (content: gulp.ts, visual.core #f2fbff, glow SPIT #aeeaff), the Tongue pink (core
// #ff9aa8, glow #d9506a), the Bog in mud (#7c6a4a). His signature #4d7dff is still a placeholder (docs/champions/
// chanchu.md, "Open").
//
// Why his effects are matter, not light: his cobalt sits between Grakk's navy and the ally cyan, and an additive cobalt
// glow is Lune's moonlight (blue-violet, so it does not go pink on the warm floor). ART_STYLE.md tells the last seven
// champions apart "by value and by what they are made of more than by hue", so every take here is a substance lit as a
// body (normal blend, a highlight, a shade in his cobalt), with additive light only for the moment of a hit. And not
// Rosmar's seawater (pale cyan drops with a dark rim, wet floor drying to puddles, render/vfx/haul/water.ts).
//
// Three takes of his language, played on his core loop, as the buttons are used in a fight: two Spitballs at the enemy
// (a hit and its fading slow), the Tongue (out to the enemy, a 4 m drag back toward him, his heal), and Open Wide (the
// enemy shoots two bolts into the open mouth, both are swallowed and, as it shuts after 1 s, spat back as a fan, his own
// now). The Tongue is the same in all three (a pink, wet, lit tongue from his mouth to its tip, the one accent his
// kit allows): the takes differ in what is on it, around it and what it leaves.
// A: «Слюна» (viscous spit: a glob that stretches and strings, splats that stick to a body and drip, his spit coats
// what he spits back), B: «Пузыри» (spit bubbles: a frothy shot that pops, a fizz of small bubbles for the slow, what he
// spits back flies in a bubble: his Tadpole's and the `bubble` status's language), C: «Пруд» (the toad brings his pond:
// where his spit flies or lands the floor ripples like water, a wake under what he drags, the open mouth draws ripples in).
(() => {
const { THREE, V, rand, TAU, easeOut, clamp01 } = K;
const UP = V(0, 1, 0);
const BODY = "#3a5fc4";
// His light, for the few additive touches (a hit's flash, the heal): cream belly over cobalt.
const PAL = { hot: "#f6f2e6", yel: "#d9e2ff", main: "#7d9dff", deep: "#2a48b0", dark: "#0e1a48" };
// Substances, each lit as a body: body (lit side), shade (away from the light), rim (the edge, for a read on the pale
// floor), spec (the wet highlight).
const GOO = { body: "#eef1fb", shade: "#8fa4e0", rim: "#3556b8", spec: "#ffffff" };
// Take A's spit (the owner's calls of 10 December 2026: «Слюна», then its shade «Кобальт» and its style «Желе»; the
// switches stay, to look at the rest of the kit in another pair).
// A shade is the four tones of the spit (and `yolk`, the seed of the frogspawn style); a style is how it is rendered
// and how it moves: trans (how much of the floor shows through its middle), glossP/glossK (the highlight: sharp and
// wet, or soft and creamy), speck (small bubbles caught in it), yolk (a dark seed in each glob, frogspawn), wob/wobF
// (how much and how fast its outline quivers), strand (the strings' width), splat (the blots' size), drip (how long
// a glob stays stuck to a body).
const TINTS = {
  milk: { name: "Молоко", body: "#eef1fb", shade: "#8fa4e0", rim: "#3556b8", spec: "#ffffff", yolk: "#14205a" },
  cobalt: { name: "Кобальт", body: "#a9c0ff", shade: "#4468d8", rim: "#1c338f", spec: "#f4f7ff", yolk: "#0b1440" },
  glass: { name: "Стекло", body: "#e4eeff", shade: "#b4c8f4", rim: "#4d7dff", spec: "#ffffff", yolk: "#16246a" },
  cream: { name: "Сливки (брюхо)", body: "#f7efd9", shade: "#c8b996", rim: "#3556b8", spec: "#fffdf6", yolk: "#1a2a66" },
  rose: { name: "Розоватая (язык)", body: "#fbe7ec", shade: "#d99fb1", rim: "#8a3d5b", spec: "#ffffff", yolk: "#3a1424" },
  silt: { name: "Ил", body: "#c3cedf", shade: "#66789a", rim: "#26314e", spec: "#f3f6fb", yolk: "#101828" },
  // The Tadpole's own bubble in the game (companions.ts `tadpole` colour, Units.ts: a flat sphere at 24%).
  bubble: { name: "Пузырь Головастика", body: "#aeeaff", shade: "#7fc9ee", rim: "#3d8fc7", spec: "#ffffff", yolk: "#2b469c" },
};
const STYLES = {
  gloss: { name: "Глянец", trans: 0.08, glossP: 18, glossK: 1.1, speck: 0, yolk: 0, wob: 1, wobF: 1, strand: 1, splat: 1, drip: 1 },
  jelly: { name: "Желе", trans: 0.6, glossP: 40, glossK: 1.25, speck: 0.8, yolk: 0, wob: 1.25, wobF: 1.7, strand: 0.8, splat: 0.9, drip: 0.9 },
  thick: { name: "Густая", trans: 0, glossP: 5, glossK: 0.3, speck: 0, yolk: 0, wob: 2.4, wobF: 0.5, strand: 1.7, splat: 1.4, drip: 1.6, flat: 0.6 },
  spawn: { name: "Икра", trans: 0.55, glossP: 32, glossK: 1.15, speck: 0, yolk: 1, wob: 0.6, wobF: 1, strand: 0.9, splat: 0.9, drip: 1 },
  // As the Tadpole's bubble is drawn in the game: flat, unlit, see-through, no highlight (plain: 1 in every shader).
  tadpole: { name: "Головастик", trans: 0, glossP: 10, glossK: 0, speck: 0, yolk: 0, wob: 0.35, wobF: 0.8, strand: 0.8, splat: 0.6, drip: 0.8, plain: 1 },
};
const LOOK = { tint: "bubble", style: "tadpole", cycle: false, near: false };
// Take A's cameras: the usual one, and a close one on the enemy, where the spit lands and sticks.
const CAM_A = { pos: [6.4, 4.8, 6.4], look: [-0.4, 0.5, 0.5] }, CAM_NEAR = { pos: [2.9, 2.1, -0.4], look: [0.2, 1.0, -3.0] };
try { const v = JSON.parse(localStorage.getItem("gulp.look3") || "{}"); if (TINTS[v.tint]) LOOK.tint = v.tint; if (STYLES[v.style]) LOOK.style = v.style; } catch {}
const ST = () => STYLES[LOOK.style];
// The uniforms every material of the spit shares: setting them changes every glob, blot and string at once.
// uPlain is one uniform for every material (the Tadpole's flat look is a switch of the whole kit at once).
const PLAIN = { value: 0 };
const styleU = (o = STYLES.gloss, yolk = "#14205a") => ({ uPlain: PLAIN, uFlat: { value: o.flat ?? 0 }, uTrans: { value: o.trans }, uGlossP: { value: o.glossP }, uGlossK: { value: o.glossK }, uSpeck: { value: o.speck }, uYolk: { value: o.yolk }, uWob: { value: o.wob }, uWobF: { value: o.wobF }, uYolkCol: { value: new THREE.Color(yolk) } });
const GOO_U = { uBody: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uRim: { value: new THREE.Color() }, uSpec: { value: new THREE.Color() }, ...styleU() };
function applyLook() {
  const t = TINTS[LOOK.tint], o = ST();
  GOO_U.uBody.value.set(t.body); GOO_U.uShade.value.set(t.shade); GOO_U.uRim.value.set(t.rim); GOO_U.uSpec.value.set(t.spec); GOO_U.uYolkCol.value.set(t.yolk);
  for (const k of ["trans", "glossP", "glossK", "speck", "yolk", "wob", "wobF"]) GOO_U["u" + k[0].toUpperCase() + k.slice(1)].value = o[k];
  GOO_U.uFlat.value = o.flat ?? 0; PLAIN.value = o.plain ?? 0;
  try { localStorage.setItem("gulp.look3", JSON.stringify({ tint: LOOK.tint, style: LOOK.style })); } catch {}
}
applyLook();
const TONGUE = { body: "#ff8fa3", shade: "#c24763", rim: "#7a1f36", spec: "#fff0f2" };
const BUBBLE = { body: "#f6f2e6", shade: "#bccbf5", rim: "#2f55c9", spec: "#ffffff" };
const POND = { body: "#7f9ff0", shade: "#3352b8", rim: "#182c74", spec: "#fdfaf0" };
// Ripples on the floor: a pale crest and the dark trough inside it (normal blend).
const RIPPLE = { light: "#fbf7ea", dark: "#1f3a99" };
// The enemy's bolt, a stand-in: warm, nobody's palette, so his own reads against it.
const FOE_PAL = { hot: "#fff1d6", yel: "#ffd08a", main: "#ff9a4a", deep: "#b4471a", dark: "#2a1008" };
const RGB = { hot: K.rgb(PAL.hot), main: K.rgb(PAL.main), deep: K.rgb(PAL.deep), goo: K.rgb(GOO.body), gooDeep: K.rgb(GOO.rim) };

// His numbers (packages/content/src/champions/gulp.ts).
const SPIT = { cast: 0.3, spd: 30, range: 10 };
const TNG = { cast: 0.45, spd: 36, range: 10, drag: 4, dragDur: 0.3, back: 0.16 };
const MAW = { dur: 1, half: (60 * Math.PI) / 180, reach: 2, fan: (10 * Math.PI) / 180 };
const FOE_SHOT = { spd: 22 };
// The stand-in for a squat toad, wider than he is tall: the page's figure scaled.
const SQUAT = [1.35, 0.72, 1.35];
const HIT_R = 0.5, SHOT_Y = 1.05;

const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
// 1 until `from`, then easing out to 0 at 1.
const tail = (k, from = 0.5) => 1 - smooth((k - from) / (1 - from));
const fwdOf = (f) => V(Math.sin(f), 0, Math.cos(f));
const C = (h) => new THREE.Color(h);

// ---------- instanced quads ----------
const { PALU, NOISE, END } = K.GLSL;
const VARY = `varying vec2 vUv; varying float vA; varying float vT; varying float vS; varying float vE; varying vec2 vLt;`;
// One vertex shader for a quad along its instance's z axis, turned to face the camera, or (z axis of length 0) a
// billboard sized by its x and y. vLt: the screen's light (from the upper left) in the quad's own frame, so a lit body
// keeps its highlight up and to the left whichever way it flies.
const QUAD_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b;
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; vec3 ax=M[2].xyz; float L=length(ax); float W=length(M[0].xyz);
  vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec2 Ls=normalize(vec2(-0.55,0.8)); vec3 p;
  if(L<1e-6){ float H=length(M[1].xyz); vE=W/max(H,1e-4); p=c+R*(uv.x-0.5)*W+U*(uv.y-0.5)*H; vLt=Ls; }
  else { vec3 d=ax/L; vec3 side=normalize(cross(d,normalize(cameraPosition-c))); vE=W/max(L,1e-4);
    p=c+d*(uv.y-0.5)*L+side*(uv.x-0.5)*W;
    vec2 sv=(viewMatrix*vec4(side,0.0)).xy, dv=(viewMatrix*vec4(d,0.0)).xy;
    sv/=max(length(sv),1e-4); dv/=max(length(dv),1e-4); vLt=vec2(dot(Ls,sv),dot(Ls,dv)); }
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`;
// Lying on the floor: centre, size (x), turned by vS.
const LIE_VERT = `${VARY}
void main(){ vUv=uv; vA=instanceColor.r; vT=instanceColor.g; vS=instanceColor.b; vE=1.0; vLt=vec2(-0.55,0.8);
  mat4 M=modelMatrix*instanceMatrix; vec3 c=M[3].xyz; float S=length(M[0].xyz);
  vec2 q=(uv-0.5)*S; float cs=cos(vS), sn=sin(vS); q=vec2(cs*q.x-sn*q.y,sn*q.x+cs*q.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(c+vec3(q.x,0.0,q.y),1.0); }`;
const BODYU = `${PALU} uniform vec3 uBody,uShade,uRim,uSpec,uYolkCol; uniform float uTime,uTrans,uGlossP,uGlossK,uSpeck,uYolk,uWob,uWobF,uFlat,uPlain;`;
// Small bubbles caught in the spit (uSpeck), a few per glob, fixed to it (vT its seed): never flickering.
const SPECK = `float specks(vec2 q,float seed){ vec2 g=q*3.0+seed*7.13; vec2 id=floor(g); vec2 f=fract(g)-0.5; float h=fract(sin(dot(id,vec2(12.9898,78.233)))*43758.5453);
  vec2 o=vec2(h-0.5,fract(h*13.7)-0.5)*0.5; float d=length(f-o); return (smoothstep(0.14,0.09,d)-smoothstep(0.07,0.03,d)*0.6)*step(0.5,h); }`;
// A lit, wet body: a sphere seen in its quad, its outline wobbling by vS (0 a bead, 1 a glob of goo), a shade in his
// cobalt, a rim for the read on the pale floor, one wet highlight. Normal blend. vT: its seed.
const BLOB_FRAG = `${BODYU} ${VARY} ${NOISE} ${SPECK}
void main(){ vec2 q=(vUv-0.5)*2.0; float ang=atan(q.y,q.x);
  float wob=1.0-0.16*vS*uWob*(noise(vec3(cos(ang)*1.4+vT*5.0,sin(ang)*1.4,uTime*2.6*uWobF+vT))-0.5)*2.0;
  float r=length(q)/wob; if(r>1.0) discard;
  vec3 n=vec3(q/wob,sqrt(max(0.0,1.0-r*r)));
  vec3 L=normalize(vec3(vLt,0.7)); float dif=clamp(dot(n,L)*0.75+0.35,0.0,1.0);
  vec3 c=mix(uShade,uBody,mix(smoothstep(0.15,0.95,dif),0.55+0.45*smoothstep(0.0,0.9,dif),uFlat));
  float edge=smoothstep(0.55,1.0,r);
  c=mix(c,uRim,smoothstep(0.72,1.0,r)*0.75*(1.0-0.45*uTrans));
  // Jelly: the light gathers at the rim, the middle lets the floor through.
  c=mix(c,uSpec,uTrans*smoothstep(0.7,0.97,r)*0.3);
  c=mix(c,mix(uSpec,uRim,0.25),specks(q,vT)*uSpeck*smoothstep(0.92,0.45,r));
  // Frogspawn: a dark seed in the jelly, a glint on it.
  vec2 yq=(q-vec2(0.06,-0.08))/0.36; float yd=length(yq); float yolk=smoothstep(1.0,0.78,yd)*uYolk;
  c=mix(c,uYolkCol,yolk*0.95); c=mix(c,uSpec,yolk*exp(-dot(yq-vec2(-0.35,0.4),yq-vec2(-0.35,0.4))*14.0)*0.7);
  float sp=pow(clamp(dot(reflect(-L,n),vec3(0.0,0.0,1.0)),0.0,1.0),uGlossP);
  c=mix(c,uSpec,clamp(sp*uGlossK,0.0,1.0));
  float a=vA*smoothstep(1.0,0.86,r)*mix(0.96,mix(0.32,0.97,edge*edge),uTrans);
  a=max(a,vA*clamp(yolk+sp*uGlossK,0.0,0.97));
  // The Tadpole's look: flat, see-through, a slightly firmer edge so a drop still reads.
  c=mix(c,mix(uBody,uShade,0.35*smoothstep(0.82,1.0,r)),uPlain); a=mix(a,vA*smoothstep(1.0,0.9,r)*(0.6+0.3*smoothstep(0.8,1.0,r)),uPlain);
  gl_FragColor=vec4(c,a);
  ${END}`;
// A splat of goo lying on the floor: an uneven blob, domed, glossy while wet (vT), going as vA does.
const SPLAT_FRAG = `${BODYU} ${VARY} ${NOISE} ${SPECK}
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q); float ang=atan(q.y,q.x);
  float e=0.72+0.26*(noise(vec3(cos(ang)*1.7,sin(ang)*1.7,vS*3.1))-0.5)*2.0;
  float d=r/e; float a=smoothstep(1.0,0.84,d)*vA; if(a<0.01) discard;
  float h=sqrt(max(0.0,1.0-d*d));
  vec3 c=mix(uRim,uShade,smoothstep(0.0,0.35,h)); c=mix(c,uBody,smoothstep(0.3,0.85,h));
  c=mix(c,uSpec,specks(q*1.3,vS)*uSpeck*0.7*smoothstep(0.9,0.4,d));
  float yolk=smoothstep(0.34,0.24,length(q-vec2(0.05,-0.04)))*uYolk; c=mix(c,uYolkCol,yolk*0.9);
  vec2 hp=q-vec2(-0.28,0.32)*e; float hl=exp(-dot(hp,hp)*(10.0+uGlossP*0.6))*min(1.0,uGlossK)*vT; c=mix(c,uSpec,hl*0.9);
  float tr=mix(0.92,mix(0.4,0.92,1.0-h),uTrans); float fa=max(a*tr,a*yolk*0.9);
  c=mix(c,uBody,uPlain); fa=mix(fa,a*0.3,uPlain); gl_FragColor=vec4(c,fa);
  ${END}`;
// A bubble: clear inside, a thin rim in his cobalt with a pale band inside it, a crescent of light and a glint.
const BUBBLE_FRAG = `${BODYU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q); if(r>1.0) discard;
  float rim=smoothstep(0.7,0.96,r)*smoothstep(1.0,0.955,r);
  vec3 c=mix(uShade,uRim,smoothstep(0.86,0.99,r));
  vec2 h=q-vec2(-0.36,0.42); float hl=exp(-dot(h,h)*26.0);
  vec2 dq=q/max(r,1e-3); float cres=exp(-pow((r-0.8)/0.07,2.0))*smoothstep(0.2,0.9,dot(dq,normalize(vec2(-0.6,0.8))));
  float lo=exp(-pow((r-0.82)/0.08,2.0))*smoothstep(0.3,0.9,dot(dq,normalize(vec2(0.5,-0.85))))*0.5;
  float a=(rim*0.85+0.07+hl*0.95+cres*0.55+lo*0.4)*vA;
  vec3 col=mix(c,uSpec,clamp(hl*1.3+cres+lo*0.6,0.0,1.0));
  gl_FragColor=vec4(col,clamp(a,0.0,1.0));
  ${END}`;
// Ripples on the floor: a pale crest and its dark trough, two weaker rings behind the first. vT: the first ring's
// radius (of the unit quad's half), vA: its alpha. vE unused. With uHalf < 3.14 only an arc round local +y is drawn.
const RIPPLE_FRAG = `${PALU} uniform vec3 uLight,uTrough; uniform float uHalf,uTime,uN,uWs; ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q);
  float mask=uHalf<3.0?smoothstep(uHalf,uHalf-0.25,abs(atan(q.x,q.y))):1.0;
  float la=0.0, da=0.0;
  for(int i=0;i<3;i++){ float fi=float(i); if(fi>=uN) break; float ri=vT-fi*0.17; if(ri<0.03) continue; float w=(0.018+0.028*ri)*uWs; float amp=1.0-fi*0.32;
    float wob=(noise(vec3(q*3.0,vS+fi))-0.5)*0.025;
    la+=exp(-pow((r-ri+wob)/w,2.0))*amp; da+=exp(-pow((r-ri+wob+w*1.7)/(w*1.2),2.0))*amp; }
  la*=vA*mask; da*=vA*mask*0.5;
  float a=clamp(la*0.85+da,0.0,1.0); if(a<0.004) discard;
  gl_FragColor=vec4(mix(uTrough,uLight,la/(la+da+1e-4)),a);
  ${END}`;
// Additive: a soft glow with a hot heart (vT how hot), an ember along its flight, a thin ring.
const GLOW_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float v=(exp(-r2*4.5)*0.6+exp(-r2*26.0)*(0.4+vT))*smoothstep(1.0,0.75,sqrt(r2))*vA;
  gl_FragColor=vec4(palCol(v*1.25+vT*0.35)*v*uGain,1.0);
  ${END}`;
const STREAK_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r2=dot(q,q);
  float halo=exp(-r2*3.2)*smoothstep(1.0,0.6,sqrt(r2)); float thread=exp(-(q.x*q.x*50.0+q.y*q.y*2.5));
  float v=(halo*0.4+thread*(0.8+vT))*vA;
  gl_FragColor=vec4(palCol(v*1.4+vT*0.4)*v*uGain,1.0);
  ${END}`;
const RING_FRAG = `uniform float uGain; ${PALU} ${VARY} ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.0; float r=length(q);
  float v=exp(-pow((r-0.86)/max(vS,0.01),2.0))*vA;
  gl_FragColor=vec4(palCol(v*1.2+vT*0.4)*v*uGain,1.0);
  ${END}`;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion(), _s = V(), _d = V(), ZZ = V(0, 0, 1);
const bodyUniforms = (p) => p === GOO ? GOO_U : ({ uBody: { value: C(p.body) }, uShade: { value: C(p.shade) }, uRim: { value: C(p.rim) }, uSpec: { value: C(p.spec) }, ...styleU() });
function quads(vert, frag, max, { additive = false, gain = 1, order = 5, pal = PAL, extra = {} } = {}) {
  const m = K.mat(vert, frag, extra, { additive, side: THREE.DoubleSide, pal });
  m.uniforms.uGain.value = gain; K.timed(m);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = order; K.hold(mesh);
  const s = {
    n: 0, mesh,
    begin() { s.n = 0; },
    // Along an axis: centre, direction, length, width.
    ax(c, dir, len, w, a = 1, t = 0, ph = 0) {
      if (s.n >= max || len < 0.005 || a < 0.004) return;
      _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize()); _m.compose(c, _q, _s.set(w, 1, len));
      mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, ph); s.n++;
    },
    // Facing the camera: point, width, height (default: round).
    bb(c, w, a = 1, t = 0, ph = 0, h = w) {
      if (s.n >= max || w < 0.005 || a < 0.004) return;
      _m.compose(c, _q0, _s.set(w, h, 0)); mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, ph); s.n++;
    },
    // Lying on the floor: point, size, alpha, a number, the turn.
    lie(c, size, a = 1, t = 0, rot = 0) {
      if (s.n >= max || size < 0.005 || a < 0.004) return;
      _m.compose(c, _q0, _s.set(size, size, size)); mesh.setMatrixAt(s.n, _m); mesh.instanceColor.setXYZ(s.n, a, t, rot); s.n++;
    },
    end() { mesh.count = s.n; mesh.visible = s.n > 0; if (s.n) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; },
  };
  return s;
}

// ---------- strips: the tongue, strings of spit ----------
// From uA to uB, facing the camera, sagging uSag in the middle, uWave a lash across, uNeck pinching the middle (1: it
// snaps), uTaper narrowing it toward uA.
const STRIP_VERT = `uniform vec3 uA,uB; uniform float uW,uSag,uNeck,uWave,uPh,uTaper; varying vec2 vUv; varying float vW;
void main(){ vUv=uv; float u=uv.y; vec3 c=mix(uA,uB,u); float bell=sin(3.14159*u); c.y-=uSag*bell;
  vec3 d=uB-uA; d=length(d)>1e-4?normalize(d):vec3(0.0,0.0,1.0); vec3 side=normalize(cross(d,normalize(cameraPosition-c)));
  c+=side*sin(u*7.0+uPh)*uWave*bell;
  float w=uW*(1.0-uNeck*pow(bell,0.5))*mix(1.0-uTaper,1.0,u); vW=w/max(uW,1e-4);
  gl_Position=projectionMatrix*viewMatrix*vec4(c+side*(uv.x-0.5)*max(w,0.0),1.0); }`;
// A wet tube lit across its width: rim, shade, body, a highlight along its upper edge. Normal blend.
const TUBE_FRAG = `${BODYU} uniform float uAlpha; varying vec2 vUv; varying float vW;
void main(){ float x=(vUv.x-0.5)*2.0; float n=sqrt(max(0.0,1.0-x*x));
  vec3 c=mix(uRim,uShade,smoothstep(0.0,0.5,n)); c=mix(c,uBody,smoothstep(0.4,0.95,n));
  c=mix(c,uSpec,exp(-pow((x+0.38)*(3.0+uGlossP*0.12),2.0))*0.8*min(1.0,uGlossK));
  float a=uAlpha*smoothstep(1.0,0.8,abs(x))*smoothstep(0.03,0.2,vW)*mix(1.0,0.45+0.55*abs(x),uTrans);
  c=mix(c,mix(uBody,uShade,0.4*smoothstep(0.6,1.0,abs(x))),uPlain); a=mix(a,uAlpha*smoothstep(1.0,0.8,abs(x))*smoothstep(0.03,0.2,vW)*0.95,uPlain);
  if(a<0.01) discard; gl_FragColor=vec4(c,a);
  ${END}`;
function strip(pal, w, { order = 6 } = {}) {
  const m = K.timed(K.mat(STRIP_VERT, TUBE_FRAG, { ...bodyUniforms(pal), uAlpha: { value: 1 }, uA: { value: V() }, uB: { value: V() }, uW: { value: w }, uSag: { value: 0 }, uNeck: { value: 0 }, uWave: { value: 0 }, uPh: { value: 0 }, uTaper: { value: 0 } }, { additive: false, side: THREE.DoubleSide }));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 24), m); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false;
  return K.hold(mesh);
}
const setStrip = (s, a, b, o = {}) => { const u = s.material.uniforms; u.uA.value.copy(a); u.uB.value.copy(b); u.uAlpha.value = o.alpha ?? 1;
  u.uSag.value = o.sag ?? 0; u.uNeck.value = o.neck ?? 0; u.uWave.value = o.wave ?? 0; u.uPh.value = o.ph ?? 0; u.uTaper.value = o.taper ?? 0; if (o.w) u.uW.value = o.w; s.visible = true; };

// ======================================================================================================
// The engine: the stage, shots, the tongue, the open mouth, and everything short-lived. A style draws one take through
// its hooks: spitCast(e, k, dt), spitFly(e, s, head, d, dt), spitHit(e, s), tongueCast(e, k, dt), tongueOut(e, tip,
// dir, k, dt), tongueHit(e, tip, dir), tongueDrag(e, tip, dir, k, dt), heal(e, p), mawOpen(e), mawFrame(e, k, dt),
// swallow(e, p, dir), backFly(e, s, head, d, dt), backHit(e, s), make(e), clear(e).
// ======================================================================================================
function engine(style) {
  const e = { style };
  e.G = quads(QUAD_VERT, GLOW_FRAG, 120, { additive: true, gain: 1.2, order: 9 });
  e.EG = quads(QUAD_VERT, GLOW_FRAG, 40, { additive: true, gain: 1.3, order: 9, pal: FOE_PAL });
  e.EST = quads(QUAD_VERT, STREAK_FRAG, 40, { additive: true, gain: 1.4, order: 9, pal: FOE_PAL });
  e.ST = quads(QUAD_VERT, STREAK_FRAG, 160, { additive: true, gain: 1.0, order: 8 });
  e.RG = quads(QUAD_VERT, RING_FRAG, 40, { additive: true, gain: 1.0, order: 8 });
  e.GOO = quads(QUAD_VERT, BLOB_FRAG, 220, { order: 7, extra: bodyUniforms(GOO) });
  e.TNG = quads(QUAD_VERT, BLOB_FRAG, 24, { order: 7, extra: bodyUniforms(TONGUE) });
  e.PND = quads(QUAD_VERT, BLOB_FRAG, 200, { order: 7, extra: bodyUniforms(POND) });
  e.BUB = quads(QUAD_VERT, BUBBLE_FRAG, 260, { order: 7, extra: bodyUniforms(BUBBLE) });
  e.SPL = quads(LIE_VERT, SPLAT_FRAG, 120, { order: 1, extra: bodyUniforms(GOO) });
  e.RIP = quads(LIE_VERT, RIPPLE_FRAG, 160, { order: 2, extra: { uLight: { value: C(RIPPLE.light) }, uTrough: { value: C(RIPPLE.dark) }, uHalf: { value: 9 }, uN: { value: 3 }, uWs: { value: 1 } } });
  e.ARC = quads(LIE_VERT, RIPPLE_FRAG, 40, { order: 2, extra: { uLight: { value: C(RIPPLE.light) }, uTrough: { value: C(RIPPLE.dark) }, uHalf: { value: MAW.half }, uN: { value: 2 }, uWs: { value: 0.45 } } });
  const all = [e.G, e.EG, e.EST, e.ST, e.RG, e.GOO, e.TNG, e.PND, e.BUB, e.SPL, e.RIP, e.ARC];
  e.tongue = strip(TONGUE, 0.2, { order: 6 });
  e.strands = Array.from({ length: 6 }, () => strip(GOO, 0.05, { order: 6 }));
  let lives = [], shots = [];
  e.live = (life, f, delay = 0, done) => lives.push({ life, age: -delay, f, done });
  e.later = (d, fn) => e.live(0.0001, () => {}, d, fn);
  e.takeStrand = () => { const s = e.strands.find((x) => !x.userData.busy); if (s) { s.userData.busy = true; s.visible = true; } return s; };
  e.giveStrand = (s) => { if (s) { s.userData.busy = false; s.visible = false; } };

  // The toad: his mouth (the stand-in is squat), his forward.
  e.fwd = () => fwdOf(K.hero.rotation.y);
  e.mouth = () => K.hero.position.clone().addScaledVector(e.fwd(), 0.6).setY(1.1);
  e.chest = (fig) => V(fig.position.x, SHOT_Y + fig.position.y, fig.position.z);

  // Short-lived things the styles share.
  e.pop = (p, size, life, { hot = 1, a = 1, delay = 0, foe = false } = {}) => { p = p.clone(); e.live(life, (k) => (foe ? e.EG : e.G).bb(p, size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))), a * tail(k, 0) ** 1.2, hot * (1 - k)), delay); };
  e.ring = (p, r0, r1, life, { w = 0.05, a = 0.9, hot = 0.2, delay = 0 } = {}) => { p = p.clone();
    e.live(life, (k) => { const r = r0 + (r1 - r0) * easeOut(k); e.RG.bb(p, (r * 2) / 0.86, a * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), hot, w / r); }, delay); };
  // A ripple on the floor at p growing to r over life (pale crest, dark trough).
  e.ripple = (p, r, life, { a = 1, delay = 0, r0 = 0.05 } = {}) => { const at = V(p.x, 0.035, p.z), seed = rand(0, 9);
    e.live(life, (k) => e.RIP.lie(at, r * 2, a * tail(k, 0.25) * Math.min(1, k * 8), (r0 / r) + (1 - r0 / r) * easeOut(k) * 0.92, seed), delay); };
  // A blob of a substance flung from p with v: it falls; where it meets the floor, `land(at)`.
  e.fling = (q, p, v, size, { life = 1.6, wob = 0.5, land, delay = 0, grav = 11 } = {}) => { p = p.clone(); v = v.clone(); let done = false; const seed = rand(0, 9);
    e.live(life, (k, age, dt) => { if (done) return; v.y -= grav * dt; p.addScaledVector(v, dt);
      if (p.y <= 0.04) { done = true; land?.(p.clone().setY(0.03)); return; }
      const sp = v.length(); q.ax(p, v, size * (1 + Math.min(1.2, sp * 0.06)), size, 1, seed, wob); }, delay); };
  // A splat of goo on the floor that is glossy, then dries and goes.
  e.splat = (at, size, { life = 1.2, delay = 0 } = {}) => { const s = size * rand(0.85, 1.15) * (e.style === gooTake ? ST().splat : 1), seed = rand(0, 9), rot = rand(0, TAU);
    e.live(life, (k) => e.SPL.lie(at, s * (0.6 + 0.4 * easeOut(Math.min(1, k * 7))), tail(k, 0.5), 1 - k * 0.7, seed + rot), delay); };
  // A bubble that rises a little and wobbles, then pops (pop(p) where it does).
  e.bubble = (p, v, size, life, { delay = 0, popAt = true, follow = null } = {}) => { p = p.clone(); v = v.clone(); const ph = rand(0, TAU), off = follow ? p.clone().sub(follow()) : null;
    e.live(life, (k, age, dt) => { v.multiplyScalar(Math.exp(-3 * dt)); if (off) { off.addScaledVector(v, dt); p.copy(follow()).add(off); } else p.addScaledVector(v, dt);
      const s = size * Math.min(1, k * 8) * (1 + 0.06 * Math.sin(age * 14 + ph)); e.BUB.bb(p, s * 2, 1, 0, 0, s * 2 * (1 - 0.06 * Math.sin(age * 14 + ph))); }, delay,
      popAt ? () => e.burst(p, size) : null); };
  // A bubble popping: a thin ring of light and a few clear droplets flung off.
  e.burst = (p, size) => { e.ring(p, size * 0.8, size * 1.8, 0.14, { w: Math.max(0.012, size * 0.12), a: 0.5, hot: 0.3 });
    for (let i = 0; i < 3 + Math.round(size * 8); i++) { const v = V(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1.5, 3) * (0.5 + size * 2)); e.fling(e.GOO, p, v, Math.max(0.025, size * 0.16), { life: 0.35, wob: 0, grav: 6 }); } };
  // Heal motes rising round a body.
  // His heal: a soft ring of his light opening on the floor round him, motes rising.
  e.healRing = (fig) => { K.wave(fig.position.x, fig.position.z, 0.5, 1.25, 0.45, 0.12, 0.65); };
  e.healMotes = (fig, n = 14) => { for (let i = 0; i < n; i++) { const a = rand(0, TAU), r = rand(0.5, 0.9), p = fig.position;
    K.P.emit(p.x + Math.cos(a) * r, rand(0.3, 1.2), p.z + Math.sin(a) * r, { col: RGB.hot, col2: RGB.main, size: 0.16, life: 0.7, vy: rand(1.2, 2.2), drag: 1.5 }); } };

  // ---------- shots ----------
  // A straight shot: from, dir, len, spd; fly(s, head, d, dt) each frame, end(s) where it stops.
  const _h = V();
  e.shoot = (o) => shots.push({ ...o, t: 0, acc: 0, last: 0 });
  const stepShots = (dt) => {
    for (const s of shots) {
      s.t += dt; const d = s.t * s.spd;
      if (d < s.len) { s.fly(s, _h.copy(s.from).addScaledVector(s.dir, d), d, dt); continue; }
      if (!s.done) { s.done = true; s.hit = s.from.clone().addScaledVector(s.dir, s.len); s.end(s); }
    }
    shots = shots.filter((s) => !s.done);
  };
  const aimAt = (from, fig) => { const to = e.chest(fig), d = to.clone().sub(from); d.y = 0; const L = d.length(); d.normalize(); return { dir: d, len: Math.max(0.2, L - HIT_R) }; };

  // The Spitball: cast at the mouth, fly at 30 m/s.
  e.spitball = () => {
    e.live(SPIT.cast, (k, age, dt) => { K.face(K.hero, K.foe.position); style.spitCast(e, k, dt); }, 0, () => {
      const from = e.mouth().setY(SHOT_Y + 0.05), { dir, len } = aimAt(from, K.foe);
      style.spitRelease?.(e, from, dir);
      e.shoot({ from, dir, len: Math.min(len, SPIT.range), spd: SPIT.spd, fly: (s, h, d, dt) => style.spitFly(e, s, h, d, dt), end: (s) => { K.hop(0.07); style.spitHit(e, s); } });
    });
  };

  // The Tongue: a wind-up, out at 36 m/s to the enemy, a 4 m drag toward him, back into the mouth; his heal on its hit.
  e.tng = null;
  e.tongueGo = () => {
    e.live(TNG.cast, (k, age, dt) => { K.face(K.hero, K.foe.position); style.tongueCast(e, k, dt); }, 0, () => {
      const from = e.mouth(), { dir, len } = aimAt(from, K.foe);
      e.tng = { phase: "out", t: 0, from, dir, len, tip: from.clone() };
    });
  };
  const stepTongue = (dt) => {
    const g = e.tng; if (!g) { e.tongue.visible = false; return; }
    g.t += dt; const m = e.mouth();
    if (g.phase === "out") {
      const d = Math.min(g.len, g.t * TNG.spd); g.tip.copy(m).addScaledVector(g.dir, d).setY(1.12 - 0.08 * (d / g.len));
      style.tongueOut(e, g.tip, g.dir, d / g.len, dt);
      if (d >= g.len) { g.phase = "drag"; g.t = 0; g.off = g.tip.clone().sub(K.foe.position); K.pushDir(g.dir.clone().negate(), TNG.drag, TNG.dragDur); style.tongueHit(e, g.tip.clone(), g.dir); }
    } else if (g.phase === "drag") {
      g.tip.copy(K.foe.position).add(g.off);
      style.tongueDrag(e, g.tip, g.dir, Math.min(1, g.t / TNG.dragDur), dt);
      if (g.t >= TNG.dragDur) { g.phase = "back"; g.t = 0; g.from2 = g.tip.clone(); }
    } else {
      const k = Math.min(1, g.t / TNG.back); g.tip.copy(g.from2).lerp(m, easeOut(k));
      if (k >= 1) { e.tng = null; e.tongue.visible = false; style.heal(e, m); return; }
    }
    // The tongue: narrow at the lips, its tip a round wet blob.
    setStrip(e.tongue, m, g.tip, { w: 0.2, taper: 0.4, wave: g.phase === "out" ? 0.04 : 0, ph: g.t * 30, sag: g.phase === "drag" ? 0.08 : 0 });
    e.TNG.bb(g.tip, 0.26, 1, 1.3, 0.25);
  };

  // Open Wide: 1 s; two enemy bolts are swallowed as they cross its reach and spat back as a fan as it shuts.
  e.maw = null; e.held = [];
  // The arc the game already draws while the mouth is open (Fx.ts, a team telegraph): here for context only.
  const arcGeo = new THREE.RingGeometry(0.62, MAW.reach, 40, 1, Math.PI / 2 - MAW.half, MAW.half * 2).rotateX(-Math.PI / 2);
  const arcTel = K.hold(new THREE.Mesh(arcGeo, new THREE.MeshBasicMaterial({ color: 0x39d0ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })));
  arcTel.visible = false; arcTel.renderOrder = 0;
  e.mawGo = () => {
    K.face(K.hero, K.foe.position);
    e.maw = { t: 0 }; e.held = []; style.mawOpen?.(e);
    e.live(MAW.dur, (k, age, dt) => { K.face(K.hero, K.foe.position); style.mawFrame(e, k, dt);
      arcTel.visible = true; arcTel.position.set(K.hero.position.x, 0.03, K.hero.position.z); arcTel.rotation.y = K.hero.rotation.y + Math.PI; }, 0, () => {
      e.maw = null; arcTel.visible = false; style.mawShut?.(e);
      const from = e.mouth().setY(SHOT_Y + 0.05), { dir, len } = aimAt(from, K.foe), n = e.held.length;
      e.held.forEach((h, i) => {
        const a = (i - (n - 1) / 2) * MAW.fan, d = dir.clone().applyAxisAngle(UP, a);
        e.shoot({ from: from.clone(), dir: d, len: len / Math.cos(a), spd: FOE_SHOT.spd, fly: (s, hd, dd, dt) => style.backFly(e, s, hd, dd, dt), end: (s) => { K.hop(0.1); style.backHit(e, s); } });
      });
      e.held = [];
    });
  };
  // An enemy bolt (a stand-in, warm, nobody's): flies at him; inside the open mouth's reach it is swallowed.
  e.foeBolt = () => {
    K.face(K.foe, K.hero.position);
    const from = K.hand(K.foe, SHOT_Y + 0.05), to = e.mouth(), dir = to.clone().sub(from).setY(0).normalize();
    const len = Math.hypot(to.x - from.x, to.z - from.z) - (MAW.reach - 0.42);
    e.pop(from, 0.6, 0.12, { foe: true, a: 0.8 });
    e.shoot({ from, dir, len, spd: FOE_SHOT.spd,
      fly: (s, h) => { e.EST.ax(h.clone().addScaledVector(s.dir, -0.25), s.dir, 0.7, 0.22, 1, 0.6); e.EG.bb(h, 0.55, 0.9, 0.7); },
      end: (s) => { const p = s.hit.clone(); e.held.push({ p }); style.swallow(e, p, s.dir); } });
  };
  // A swallowed bolt drawn into the mouth over `dur`, shrinking: step(p, k) draws what wraps it.
  e.suck = (p0, dur, step, done) => { const p = p0.clone(); e.live(dur, (k) => { p.copy(p0).lerp(e.mouth(), easeOut(k)); const s = 1 - 0.7 * k; e.EG.bb(p, 0.5 * s, 0.9, 0.7); step(p, k, s); }, 0, done); };

  e.reset = () => { style.clear?.(e); arcTel.visible = false; for (const l of lives) l.done?.(); lives = []; shots = []; e.tng = null; e.maw = null; e.held = []; e.tongue.visible = false; for (const s of e.strands) e.giveStrand(s); for (const q of all) { q.begin(); q.end(); } };
  e.step = (t, dt) => {
    for (const q of all) q.begin();
    stepShots(dt);
    stepTongue(dt);
    e.during?.(t, dt); // a take's own drawing, after the wipe (gulp_kit.js)
    for (let i = lives.length - 1; i >= 0; i--) {
      const l = lives[i]; l.age += dt; if (l.age < 0) continue;
      const k = l.age / l.life; if (k >= 1) { lives.splice(i, 1); l.done?.(); continue; }
      l.f(k, l.age, dt);
    }
    for (const q of all) q.end();
  };
  style.make?.(e);
  return e;
}

// ======================================================================================================
// Take A: «Слюна». His spit is viscous: a milky glob with a cobalt shade that wobbles as it flies and strings from his
// lips, splats on a body and sticks there for its slow, dripping, and leaves glossy blots on the floor that dry. What
// he swallows comes back coated in it, the enemy's own fire showing through the goo.
// ======================================================================================================
const gooTake = {
  spitCast(e, k) {
    // A glob swelling at his lips.
    const m = e.mouth(), s = 0.08 + 0.16 * easeOut(k);
    e.GOO.bb(m.clone().addScaledVector(UP, -0.04 * k), s, Math.min(1, k * 5), 2.1, 1);
  },
  spitRelease(e, from, dir) {
    // A string of spit from his lips to the glob, stretching, then snapping; the two ends spring back.
    const st = e.takeStrand(); if (!st) return; const a0 = from.clone();
    e.live(0.2, (k) => { const m = e.mouth(); const b = a0.clone().addScaledVector(dir, Math.min(0.9, k * 6)); const neck = clamp01((k - 0.35) / 0.4);
      setStrip(st, m, b, { w: 0.06 * ST().strand, sag: 0.1 * Math.min(1, k * 3), neck, alpha: k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25 }); }, 0, () => e.giveStrand(st));
  },
  spitFly(e, s, head, d, dt) {
    // The glob, stretched along its flight, two smaller drops following it on a thread; now and then a drop falls off.
    e.GOO.ax(head, s.dir, 0.56, 0.36, 1, 1.7, 0.9);
    e.GOO.ax(head.clone().addScaledVector(s.dir, -0.4), s.dir, 0.19, 0.13, 1, 2.9, 0.6);
    e.GOO.ax(head.clone().addScaledVector(s.dir, -0.62), s.dir, 0.12, 0.08, 1, 4.1, 0.4);
    while (s.last + 1.6 < d) { s.last += 1.6; e.fling(e.GOO, s.from.clone().addScaledVector(s.dir, s.last), V(rand(-0.4, 0.4), -0.5, rand(-0.4, 0.4)).addScaledVector(s.dir, 3), rand(0.05, 0.07), { land: (at) => e.splat(at, 0.3, { life: 1.1 }) }); }
  },
  spitHit(e, s) {
    // The glob flattens on the body and sticks for its slow (0.3 s, fading), slides down and drips; flecks fly back and
    // to the sides and land as glossy blots.
    const h = s.hit.clone().addScaledVector(s.dir, -0.15), off = h.clone().sub(K.foe.position), seed = rand(0, 9);
    e.pop(h, 0.7, 0.12, { a: 0.55 });
    const stuck = 0.55 * ST().drip;
    e.live(stuck, (k) => { const p = K.foe.position.clone().add(off); p.y -= 0.22 * easeOut(k);
      const sp = easeOut(Math.min(1, k * 6)); e.GOO.bb(p, 0.26 + 0.2 * sp, tail(k, 0.55), seed, 1, (0.3 + 0.12 * sp) * (1 + 0.25 * k)); });
    e.later(0.25 * ST().drip, () => e.fling(e.GOO, K.foe.position.clone().add(off).setY(0.8), V(0, -0.5, 0), 0.06, { land: (at) => e.splat(at, 0.2) }));
    for (let i = 0; i < 6; i++) { const v = V(rand(-1, 1), rand(0.3, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(2.2, 4)).addScaledVector(s.dir, -rand(0.5, 2));
      e.fling(e.GOO, h, v, rand(0.06, 0.1), { land: (at) => e.splat(at, rand(0.26, 0.42)) }); }
  },
  tongueCast(e, k) {
    // A drop of spit forming at his lips and falling: the mouth is about to open.
    if (k > 0.2 && !e._drip) { e._drip = true; e.fling(e.GOO, e.mouth().addScaledVector(UP, -0.05), V(0, -0.2, 0), 0.06, { land: (at) => e.splat(at, 0.18) }); }
    if (k > 0.98) e._drip = false;
  },
  tongueOut(e, tip, dir, k) {
    // A wet sheen: a drop of spit at the tip, flicked off as it goes.
    e.GOO.bb(tip.clone().addScaledVector(dir, 0.06).addScaledVector(UP, 0.03), 0.12, 1, 5.5, 0.6);
  },
  tongueHit(e, tip, dir) {
    // It sticks: a splat of goo round the tip on the body, strings of spit between the tongue and the body as it pulls.
    e.pop(tip, 0.8, 0.12, { a: 0.5 });
    for (let i = 0; i < 5; i++) e.fling(e.GOO, tip, V(rand(-1, 1), rand(0.4, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(1.8, 3)), rand(0.05, 0.08), { land: (at) => e.splat(at, 0.22) });
    const strands = [e.takeStrand(), e.takeStrand()];
    e._stick = { strands, off: tip.clone().sub(K.foe.position) };
  },
  tongueDrag(e, tip, dir, k) {
    const s = e._stick; if (!s) return; const body = K.foe.position.clone().add(s.off).addScaledVector(dir, 0.18);
    e.GOO.bb(body, 0.36, 1, 7.2, 1, 0.3);
    // Two strings hanging between the tongue and the mouth, sagging as it pulls; a drip off them.
    const m = e.mouth();
    s.strands.forEach((st, i) => { if (!st) return; const a = m.clone().addScaledVector(UP, -0.04 - 0.05 * i), b = tip.clone().lerp(m, 0.15 + 0.25 * i).addScaledVector(UP, -0.03);
      setStrip(st, a, b, { w: (0.04 - 0.01 * i) * ST().strand, sag: 0.18 + 0.1 * i, neck: k > 0.85 ? (k - 0.85) / 0.15 : 0 }); });
    if (k >= 0.99 && s.strands) { s.strands.forEach((st) => e.giveStrand(st)); s.strands = null; e.fling(e.GOO, tip, V(0, -0.5, 0), 0.07, { land: (at) => e.splat(at, 0.24) }); e._stick = null; }
  },
  heal(e, m) {
    // The tongue back in, he swallows: a gulp at the throat, a soft ring round him, motes rising.
    e.healRing(K.hero);
    e.healMotes(K.hero, 14);
  },
  mawFrame(e, k, dt) {
    // Air drawn into the open mouth from the whole arc: pale streaks rushing in. Strings of spit across the lips.
    const m = e.mouth(), f = K.hero.rotation.y;
    e._acc = (e._acc ?? 0) + 28 * dt;
    while (e._acc >= 1) { e._acc -= 1; const a = f + rand(-MAW.half, MAW.half), r = MAW.reach + rand(0.2, 0.8), p = V(K.hero.position.x + Math.sin(a) * r, rand(0.6, 1.5), K.hero.position.z + Math.cos(a) * r);
      const v = m.clone().sub(p), L = v.length(), dur = rand(0.14, 0.22), q = p.clone(); v.normalize();
      const goo = Math.random() < 0.35, sz = rand(0.04, 0.07);
      e.live(dur, (kk) => { q.copy(p).addScaledVector(v, L * easeOut(kk)); if (goo) e.GOO.ax(q, v, sz * 2.2, sz, Math.min(1, kk * 6), 3, 0.3); else e.ST.ax(q, v, 0.45 * (1 - kk * 0.5), 0.08, 0.7 * Math.sin(Math.PI * kk), 0.3); }); }
    const fade = Math.min(1, k * 8) * tail(k, 0.85);
    const base = e.mouth();
    if (!e._lips) e._lips = [e.takeStrand(), e.takeStrand()];
    e._lips.forEach((st, i) => { if (!st) return; const side = V(Math.cos(f), 0, -Math.sin(f)).multiplyScalar(i ? 0.14 : -0.12);
      setStrip(st, base.clone().add(side).addScaledVector(UP, 0.14), base.clone().add(side).addScaledVector(UP, -0.14), { w: 0.03 * ST().strand, sag: 0, wave: 0.02, ph: k * 9 + i, alpha: fade }); });
  },
  mawShut(e) { if (e._lips) { e._lips.forEach((st) => e.giveStrand(st)); e._lips = null; } },
  swallow(e, p) {
    // The bolt is caught in goo and drawn in; a gulp at the lips.
    const seed = rand(0, 9);
    e.suck(p, 0.12, (q, k, s) => e.GOO.bb(q, 0.5 * s, 0.85, seed, 1), () => e.ring(e.mouth(), 0.15, 0.5, 0.18, { w: 0.04, a: 0.4 }));
  },
  backFly(e, s, head, d) {
    // His now: a big glob of his spit, the enemy's fire glowing inside it.
    e.GOO.ax(head, s.dir, 0.6, 0.42, 1, 3.3, 1);
    e.EG.bb(head, 0.42, 0.8, 0.5);
    e.GOO.ax(head.clone().addScaledVector(s.dir, -0.45), s.dir, 0.18, 0.12, 1, 6.1, 0.6);
    while (s.last + 1.2 < d) { s.last += 1.2; e.fling(e.GOO, s.from.clone().addScaledVector(s.dir, s.last), V(rand(-0.4, 0.4), -0.5, rand(-0.4, 0.4)).addScaledVector(s.dir, 3), 0.06, { land: (at) => e.splat(at, 0.24) }); }
  },
  backHit(e, s) {
    // The goo bursts on the body and the fire inside goes off.
    e.pop(s.hit, 0.8, 0.18, { foe: true, a: 0.6 });
    this.spitHit(e, s);
  },
  clear(e) { e._stick = null; e._lips = null; e._drip = false; },
};

// ======================================================================================================
// Take B: «Пузыри». His spit is froth: a shot of bubbles, one big and a few small round it, shedding a trail of tiny
// ones that drift and pop. A hit pops it (a thin ring, clear droplets) and leaves a fizz of small bubbles clinging to
// the body for its slow. What he swallows comes back inside a bubble, as his Tadpole rides in one and the `bubble`
// status closes on a foe.
// ======================================================================================================
const bubbleTake = {
  spitCast(e, k) {
    // A bubble blown at his lips.
    const m = e.mouth().addScaledVector(e.fwd(), 0.1 * k), s = 0.08 + 0.22 * easeOut(k);
    e.BUB.bb(m, s * 2, Math.min(1, k * 5));
  },
  spitRelease(e, from) { e.ring(from, 0.08, 0.3, 0.12, { w: 0.02, a: 0.5 }); },
  spitFly(e, s, head, d) {
    // One big bubble, three small ones round it, and a trail of tiny ones left hanging to pop.
    e.BUB.bb(head, 0.56);
    const side = V(s.dir.z, 0, -s.dir.x);
    for (let i = 0; i < 3; i++) { const a = d * 2.2 + (i * TAU) / 3; e.BUB.bb(head.clone().addScaledVector(side, Math.cos(a) * 0.3).addScaledVector(UP, Math.sin(a) * 0.24).addScaledVector(s.dir, -0.18 - 0.08 * i), 0.18 - 0.03 * i); }
    while (s.last + 0.5 < d) { s.last += 0.5; e.bubble(s.from.clone().addScaledVector(s.dir, s.last).add(V(rand(-0.15, 0.15), rand(-0.1, 0.15), rand(-0.15, 0.15))), V(rand(-0.3, 0.3), rand(0.2, 0.5), rand(-0.3, 0.3)), rand(0.03, 0.06), rand(0.25, 0.5)); }
  },
  spitHit(e, s, big = 1) {
    // It pops: a ring and droplets; a fizz of small bubbles clings to the body for its slow and pops one by one.
    const h = s.hit.clone().addScaledVector(s.dir, -0.15);
    e.burst(h, 0.28 * big); e.pop(h, 0.6 * big, 0.12, { a: 0.5 });
    for (let i = 0; i < 4; i++) e.bubble(h.clone().add(V(rand(-0.2, 0.2), rand(-0.2, 0.2), rand(-0.2, 0.2))), V(rand(-1.5, 1.5), rand(0.3, 1.2), rand(-1.5, 1.5)), rand(0.06, 0.1) * big, rand(0.2, 0.35));
    const fol = () => K.foe.position;
    for (let i = 0; i < 6; i++) { const a = rand(0, TAU), r = rand(0.38, 0.5);
      e.bubble(V(K.foe.position.x + Math.cos(a) * r, rand(0.4, 1.4), K.foe.position.z + Math.sin(a) * r), V(0, rand(0.15, 0.4), 0), rand(0.04, 0.075), 0.3 + i * 0.06, { follow: fol }); }
  },
  tongueCast(e, k) {
    // Froth gathering at the corners of his mouth.
    if (Math.random() < 0.35) { const m = e.mouth(), f = K.hero.rotation.y, side = V(Math.cos(f), 0, -Math.sin(f)).multiplyScalar(rand(-0.18, 0.18));
      e.bubble(m.clone().add(side).addScaledVector(UP, rand(-0.06, 0.04)), V(0, rand(0.05, 0.2), 0), rand(0.03, 0.05), rand(0.3, 0.5)); }
  },
  tongueOut(e, tip, dir, k) {
    // Froth on the tongue: small bubbles left along it, which hang a moment and pop.
    if (Math.random() < 0.7) e.bubble(tip.clone().add(V(rand(-0.08, 0.08), rand(0, 0.1), rand(-0.08, 0.08))), V(0, rand(0.05, 0.25), 0), rand(0.03, 0.06), rand(0.25, 0.45));
  },
  tongueHit(e, tip) {
    // A burst of foam where it strikes: bubbles of every size popping round the tip.
    e.pop(tip, 0.6, 0.12, { a: 0.45 });
    for (let i = 0; i < 8; i++) e.bubble(tip.clone().add(V(rand(-0.25, 0.25), rand(-0.15, 0.25), rand(-0.25, 0.25))), V(rand(-1, 1), rand(0, 1), rand(-1, 1)), rand(0.04, 0.12), rand(0.12, 0.4));
  },
  tongueDrag(e, tip) {
    if (Math.random() < 0.5) e.bubble(tip.clone().add(V(rand(-0.15, 0.15), rand(-0.1, 0.2), rand(-0.15, 0.15))), V(0, 0.3, 0), rand(0.04, 0.08), rand(0.2, 0.4));
  },
  heal(e, m) {
    // A bubble comes back in with the tongue and pops in his throat: a soft ring round him, motes rising.
    e.burst(m, 0.18);
    e.healRing(K.hero);
    e.healMotes(K.hero, 14);
  },
  mawFrame(e, k, dt) {
    // Bubbles drift in from the whole arc into the open mouth and vanish into it.
    const m = e.mouth(), f = K.hero.rotation.y;
    e._acc = (e._acc ?? 0) + 18 * dt;
    while (e._acc >= 1) { e._acc -= 1; const a = f + rand(-MAW.half, MAW.half), r = MAW.reach + rand(0.1, 0.6), p = V(K.hero.position.x + Math.sin(a) * r, rand(0.6, 1.5), K.hero.position.z + Math.cos(a) * r);
      const dur = rand(0.25, 0.4), sz = rand(0.04, 0.09), q = p.clone();
      e.live(dur, (kk) => { q.copy(p).lerp(e.mouth(), kk * kk); e.BUB.bb(q, sz * 2 * (1 - 0.6 * kk * kk), Math.min(1, kk * 6)); }); }
  },
  swallow(e, p) {
    // A bubble closes on the bolt and is drawn in; it pops at his lips.
    e.suck(p, 0.12, (q, k, s) => e.BUB.bb(q, 0.7 * s), () => e.burst(e.mouth(), 0.15));
  },
  backFly(e, s, head, d) {
    // His now: the enemy's fire inside a big bubble, small ones trailing.
    e.EG.bb(head, 0.42, 0.85, 0.5);
    e.BUB.bb(head, 0.8);
    while (s.last + 0.45 < d) { s.last += 0.45; e.bubble(s.from.clone().addScaledVector(s.dir, s.last).add(V(rand(-0.2, 0.2), rand(-0.1, 0.2), rand(-0.2, 0.2))), V(rand(-0.3, 0.3), rand(0.2, 0.5), rand(-0.3, 0.3)), rand(0.03, 0.07), rand(0.25, 0.5)); }
  },
  backHit(e, s) {
    e.pop(s.hit, 0.8, 0.18, { foe: true, a: 0.6 });
    this.spitHit(e, s, 1.5);
  },
  clear(e) { e._acc = 0; },
};

// ======================================================================================================
// Take C: «Пруд». The toad brings his pond with him: the floor answers his spit as water would. His Spitball is a
// bead of pond water, and the floor ripples under its flight; where it lands, a crown of beads, rings round the feet
// that keep coming for its slow. The Tongue drips into the floor, and what it drags leaves a wake. The open mouth draws
// the water in: arcs of ripples closing on him from the edge of its reach.
// ======================================================================================================
const pondTake = {
  spitCast(e, k, dt) {
    // Beads drawn up into a drop at his lips; a ring under him.
    const m = e.mouth(), s = 0.08 + 0.14 * easeOut(k);
    e.PND.bb(m, s, Math.min(1, k * 5), 1.1, 0.25);
    if (k < 0.05) e.ripple(K.hero.position.clone().addScaledVector(e.fwd(), 0.5), 0.5, 0.45, { a: 0.6 });
  },
  spitFly(e, s, head, d) {
    // A bead of pond water; the floor ripples under its path.
    e.PND.ax(head, s.dir, 0.4, 0.28, 1, 0.8, 0.25);
    while (s.last + 1 < d) { s.last += 1; e.ripple(s.from.clone().addScaledVector(s.dir, s.last), 0.55, 0.55, { a: 0.7 }); }
  },
  spitHit(e, s, big = 1) {
    // A splash: a crown of beads thrown up that rain back (each a small ring where it falls), and rings round the feet,
    // coming again while the slow holds.
    const h = s.hit.clone().addScaledVector(s.dir, -0.15);
    e.pop(h, 0.6 * big, 0.12, { a: 0.5 });
    for (let i = 0; i < 8 * big; i++) { const a = rand(0, TAU), v = V(Math.cos(a) * rand(1, 2.5), rand(2, 3.8), Math.sin(a) * rand(1, 2.5)).addScaledVector(s.dir, -1);
      e.fling(e.PND, h, v, rand(0.05, 0.08), { wob: 0, land: (at) => e.ripple(at, 0.32, 0.4, { a: 0.7 }) }); }
    const at = () => K.foe.position;
    e.ripple(at(), 1.2 * big, 0.6, { a: 1 });
    for (let i = 1; i <= 2; i++) e.later(i * 0.15, () => e.ripple(at(), 0.9 * big, 0.55, { a: 0.8 }));
  },
  tongueCast(e, k) { if (k < 0.04) e.ripple(K.hero.position.clone().addScaledVector(e.fwd(), 0.6), 0.6, 0.45, { a: 0.6 }); },
  tongueOut(e, tip, dir, k) {
    // Drips off the tongue, each a ring where it meets the floor.
    if (Math.random() < 0.3) e.fling(e.PND, tip, V(rand(-0.3, 0.3), -0.5, rand(-0.3, 0.3)), 0.05, { wob: 0, land: (at) => e.ripple(at, 0.3, 0.4, { a: 0.6 }) });
  },
  tongueHit(e, tip, dir) {
    e.pop(tip, 0.6, 0.12, { a: 0.45 });
    for (let i = 0; i < 5; i++) e.fling(e.PND, tip, V(rand(-1, 1), rand(1.5, 3), rand(-1, 1)), rand(0.05, 0.07), { wob: 0, land: (at) => e.ripple(at, 0.3, 0.4, { a: 0.7 }) });
    e.ripple(K.foe.position, 1.1, 0.55);
    e._wake = K.foe.position.clone();
  },
  tongueDrag(e, tip, dir) {
    // A wake on the floor behind what is dragged: a ring every 0.5 m it is pulled.
    if (!e._wake) return; const f = K.foe.position;
    if (e._wake.distanceTo(f) >= 0.5) { e._wake.copy(f); e.ripple(f.clone().addScaledVector(dir, 0.3), 0.8, 0.6, { a: 0.85 }); }
  },
  heal(e, m) {
    // The pond comes to him: rings closing in round his feet, motes rising.
    const p = K.hero.position.clone(), seed = rand(0, 9);
    for (let i = 0; i < 2; i++) e.live(0.45, (k) => e.RIP.lie(V(p.x, 0.035, p.z), 2.6, Math.sin(Math.PI * k) * 0.9, 0.95 - 0.6 * k, seed + i), i * 0.12);
    e.healMotes(K.hero, 14);
  },
  mawFrame(e, k, dt) {
    // The water drawn in: arcs of ripples over the open mouth's reach, closing on him.
    const f = K.hero.rotation.y;
    e._acc = (e._acc ?? 0) + 6 * dt;
    while (e._acc >= 1) { e._acc -= 1; const p = K.hero.position.clone(), seed = rand(0, 9), R = MAW.reach + 0.6;
      e.live(0.5, (kk) => e.ARC.lie(V(p.x, 0.035, p.z), R * 2, Math.sin(Math.PI * kk) * 0.95 * tail(k, 0.9), 0.95 - 0.7 * kk, -f + seed * 0)); }
  },
  swallow(e, p) {
    // The bolt drops into the pond at his lips: a drop closes on it, a ring at his feet.
    e.suck(p, 0.12, (q, k, s) => e.PND.bb(q, 0.42 * s, 0.85, 2.2, 0.3), () => e.ripple(K.hero.position.clone().addScaledVector(e.fwd(), 0.4), 0.8, 0.5));
  },
  backFly(e, s, head, d) {
    // His now: the enemy's fire inside a bead of his water, ripples under its path.
    e.PND.ax(head, s.dir, 0.56, 0.4, 1, 3.1, 0.3);
    e.EG.bb(head, 0.4, 0.8, 0.5);
    while (s.last + 0.9 < d) { s.last += 0.9; e.ripple(s.from.clone().addScaledVector(s.dir, s.last), 0.7, 0.55, { a: 0.75 }); }
  },
  backHit(e, s) {
    e.pop(s.hit, 0.8, 0.18, { foe: true, a: 0.6 });
    this.spitHit(e, s, 1.4);
  },
  clear(e) { e._acc = 0; e._wake = null; },
};

// ---------- the stage: him and the enemy; the loop ----------
const FOE_AT = V(0.6, 0, -4);
const LOOP = 5.6;
const T = { spit1: 0.15, spit2: 0.8, tongue: 1.7, maw: 3.2, bolt1: 3.4, bolt2: 3.55 };
const place = () => {
  K.hero.scale.set(...SQUAT);
  K.foe.position.copy(FOE_AT); K.face(K.foe, K.HOME); K.face(K.hero, FOE_AT); K.ally.visible = false;
};
const NOW = "Сейчас в игре: Spitball и снаряды Spit Out — общее ядро снаряда (projectileCore) в бледно-голубом SPIT, попадание — общие частицы. Tongue — то же ядро, только розовое: языка от рта до кончика нет. Open Wide — дуга-телеграф команды; проглоченное — горстка частиц в его цветах (swallow), выплюнутые снаряды летят в своём прежнем виде. Лечение — только цифра.";
const TIME = "Spitball: замах 0,3 с, 30 м/с, 10 м, 10 урона и замедление 40%, угасающее за 0,3 с (выстрел каждые 0,65 с). Tongue: замах 0,45 с, 36 м/с, 10 м, 12 урона, тянет на 4 м к нему за 0,3 с, лечит его на 12. Open Wide: 1 с, дуга ±60°, досягаемость 2 м; на закрытии всё проглоченное летит обратно веером через 10°.";
const take = (style, o) => (() => {
  let e;
  const self = {
    how: "code", slot: "ЛКМ·ПКМ·Q", key: "ЛКМ Spitball + ПКМ Tongue + Q Open Wide · вариант " + o.letter, loop: LOOP, time: TIME, now: NOW,
    cam: { pos: [6.4, 4.8, 6.4], look: [-0.4, 0.5, 0.5] },
    ...o,
    init() { place(); e = engine(style); },
    restart() { e.reset(); place(); o.onRestart?.(); },
    frame(t, dt, ev) {
      if (ev(T.spit1) || ev(T.spit2)) e.spitball();
      if (ev(T.tongue)) e.tongueGo();
      if (ev(T.maw)) e.mawGo();
      if (ev(T.bolt1) || ev(T.bolt2)) e.foeBolt();
      if (t > T.maw + MAW.dur + 0.2) K.face(K.foe, K.hero.position);
      e.step(t, dt);
    },
  };
  return self;
})();

let TAKE_A = null;
const lookName = () => `${TINTS[LOOK.tint].name} + ${STYLES[LOOK.style].name}`;
// ---------- the panel under the stage: take A's shade and style, switched live ----------
const panel = (() => {
  const stage = document.getElementById("stage"); if (!stage) return null;
  const box = document.createElement("div"); box.className = "bar"; box.hidden = true;
  const seg = (id, label, items) => `<div class="grp"><span class="lbl">${label}</span><div class="seg" data-look="${id}" role="group" aria-label="${label}">${Object.entries(items).map(([k, v]) => `<button data-v="${k}">${v.name}</button>`).join("")}</div></div>`;
  box.innerHTML = seg("tint", "Оттенок", TINTS) + seg("style", "Стиль", STYLES) +
    `<div class="grp"><div class="seg" data-look="cycle" role="group" aria-label="Перебор"><button data-v="cycle">Оттенки по кругу</button><button data-v="near">Крупно</button></div></div><span class="lbl" data-look="name"></span>`;
  stage.after(box);
  box.addEventListener("click", (ev) => { const b = ev.target.closest("button"), g = b?.closest("[data-look]"); if (!b || !g) return;
    const k = g.dataset.look; if (k === "cycle") { if (b.dataset.v === "near") LOOK.near = !LOOK.near; else LOOK.cycle = !LOOK.cycle; } else { LOOK[k] = b.dataset.v; if (k === "tint") LOOK.cycle = false; }
    applyLook(); syncPanel(); });
  // Every take of his in the spit's language shows the switches (not B and C).
  setInterval(() => { const sk = window.__kit?.ui.skill ?? ""; const on = sk.startsWith("gulp.") && sk !== "gulp.bubbles" && sk !== "gulp.pond"; if (box.hidden === on) box.hidden = !on; }, 250);
  return box;
})();
function syncPanel() {
  if (TAKE_A) TAKE_A.name = "A «Слюна» · " + lookName();
  if (!panel) return;
  for (const g of panel.querySelectorAll("[data-look]")) { const k = g.dataset.look;
    if (k === "name") { g.textContent = "Сейчас: " + lookName(); continue; }
    for (const b of g.querySelectorAll("button")) b.setAttribute("aria-pressed", String(k === "cycle" ? LOOK[b.dataset.v] : LOOK[k] === b.dataset.v)); }
  if (TAKE_A) TAKE_A.cam = LOOK.near ? CAM_NEAR : CAM_A;
}

K.kit("gulp", {
  name: "Chanchu", body: BODY, pal: PAL,
  note: "Выбран вариант A «Слюна» (10 декабря 2026); открыты его оттенок и стиль — под сценой переключатели, они меняют всё сразу: сгусток в полёте, прилипший к телу, капли, кляксы на полу, нитки слюны. Оттенки: Молоко (молочная с кобальтовой тенью — как было), Кобальт (слюна в его синем), Стекло (почти прозрачная, кобальтовый край), Сливки (цвет его брюха; рядом с воском Тенебры — проверить), Розоватая (тронута цветом языка), Ил (серо-синяя, мутная). Стили: Глянец (плотная, острый мокрый блик — как было), Желе (сквозь середину видно пол, свет собирается по краю, внутри пузырьки, дрожит быстрее), Густая (непрозрачная, мягкий кремовый блик, тянется толстыми нитками, большие кляксы, дольше держится на теле), Икра (прозрачное желе с тёмным зёрнышком в каждом сгустке и капле — как лягушачья икра). «Оттенки по кругу» меняет оттенок на каждом круге. Выбор запоминается в этом браузере; назови мне пару из строки «Сейчас». B и C оставлены для сравнения. Цикл одинаковый во всех трёх: два Spitball по врагу (попадание и короткое замедление), Tongue (до врага, тянет его на 4 м, он лечится), Open Wide (враг стреляет двумя снарядами в открытый рот, оба проглочены и на закрытии через 1 с летят обратно веером — уже его). Язык во всех трёх один: розовый, мокрый, освещённый, от рта до кончика (единственный акцент кита); варианты отличаются тем, что на нём, вокруг и что остаётся. Почему не свет: его кобальт стоит между тёмно-синим Гракка и союзным голубым, а аддитивное кобальтовое свечение — это лунный свет Луны. Поэтому все три варианта — вещество, освещённое как тело (обычное смешивание, блик, тень в его кобальте), а свет — только вспышка в момент попадания. И не морская вода Росмара (бледно-голубые капли с тёмным краем, мокрый пол). Его основной цвет #4d7dff пока заглушка.",
  takes: {
    goo: TAKE_A = take(gooTake, {
      letter: "A", name: "A «Слюна»", short: "A · Слюна ✓",
      onRestart() { if (!LOOK.cycle) return; const ks = Object.keys(TINTS); LOOK.tint = ks[(ks.indexOf(LOOK.tint) + 1) % ks.length]; applyLook(); syncPanel(); },
      neu: "Его плевок — вязкая слюна: молочный сгусток с кобальтовой тенью и мокрым бликом. Замах: сгусток набухает на губах. Выстрел: от губ к сгустку тянется нитка слюны и рвётся, концы отскакивают. Полёт: сгусток вытянут и колышется, за ним на нитке две капли поменьше; по пути с него падают капли и ложатся на пол блестящими кляксами, которые подсыхают и исчезают. Попадание: сгусток расплющивается на теле и прилипает на время замедления, сползает вниз и капает; брызги разлетаются назад и в стороны и ложатся кляксами. Tongue: с губ срывается капля; на кончике языка — капля слюны; при попадании язык прилипает (клякса вокруг кончика на теле), пока тянет — две нитки слюны провисают между языком и ртом и рвутся в конце. Лечение: глоток — мягкое кольцо вокруг него и искорки вверх. Open Wide: в рот со всей дуги втягивается воздух — бледные штрихи; между губами — нитки слюны. Проглоченный снаряд обволакивает слюна, и его втягивает в рот. Обратно летит большой сгусток его слюны, а внутри светится огонь врага; на враге сгусток лопается, огонь вспыхивает.",
      parts: "Сгустки, капли: инстанс-квады с освещённой «каплей» (сфера в квадрате, колышущийся край, тень в кобальте, блик), обычное смешивание; кляксы на полу: инстанс-квады; нитки слюны и язык: полоса-шейдер «трубка» (провис, перетяжка, разрыв); штрихи втягивания и вспышки: аддитивные квады.",
      cost: "Лёгкий: каждая часть — один инстанс-вызов; нитки и язык — полосы из пула (6 + 1); ничего не создаётся на попадание.",
      summary: "Выбран; оттенок и стиль — переключателями. Вязкая слюна: сгусток тянется ниткой, прилипает к телу на время замедления и капает, кляксы на полу; обратно — снаряд врага в его слюне",
    }),
    bubbles: take(bubbleTake, {
      letter: "B", name: "B «Пузыри»", short: "B · Пузыри",
      neu: "Его плевок — пена: пузыри, прозрачные внутри, с тонким кобальтовым краем, светлой полосой и бликом. Замах: на губах надувается пузырь. Полёт: один большой пузырь и три маленьких кружат вокруг; позади остаётся след крошечных пузырьков, они висят и лопаются. Попадание: пузырь лопается — тонкое кольцо и прозрачные брызги; на теле остаётся шипение мелких пузырьков на время замедления, они поднимаются и лопаются по одному. Tongue: пена в уголках рта; на языке остаются пузырьки; где кончик бьёт — взрыв пены, пузыри всех размеров лопаются. Лечение: пузырь возвращается с языком и лопается во рту — кольцо вокруг него и искорки. Open Wide: со всей дуги в рот затягивает пузыри. Проглоченный снаряд закрывает пузырь и втягивает в рот. Обратно снаряд врага летит внутри большого пузыря (как его Головастик в пузыре и статус bubble), за ним мелкие; на враге пузырь лопается, огонь вспыхивает. Связывает весь кит: Головастик, bubble, Big Gulp раздувается.",
      parts: "Пузыри: инстанс-квады (прозрачное тело, край, серп блика), обычное смешивание; брызги: те же освещённые капли; кольца лопанья и вспышки: аддитивные квады; язык — полоса «трубка».",
      cost: "Лёгкий: пузыри всех видов — один инстанс-вызов (до 260); ничего не создаётся на попадание. Пузырей в кадре много — проверить, не рябит ли на игровой камере.",
      summary: "Пена: снаряд из пузырей лопается кольцом и брызгами, шипение на теле на время замедления; обратно — снаряд врага в пузыре",
    }),
    pond: take(pondTake, {
      letter: "C", name: "C «Пруд»", short: "C · Пруд",
      neu: "Жаба приносит свой пруд: пол отвечает на его плевок, как вода. Рябь — светлый гребень и тёмная ложбинка за ним, два слабых кольца следом. Замах: капли собираются в каплю на губах, под ним кольцо. Полёт: капля прудовой воды (кобальтово-голубая, с бликом), под её путём каждые 1 м по полу расходится рябь. Попадание: всплеск — корона капель взлетает и падает обратно, каждая оставляет маленькое кольцо; вокруг ног кольца расходятся ещё два раза, пока держится замедление (будто враг стоит в воде). Tongue: с языка капает в пол — кольца; при попадании всплеск; за тем, кого он тянет, по полу остаётся кильватер — кольцо каждые 0,5 м. Лечение: пруд приходит к нему — кольца сходятся к его ногам, искорки вверх. Open Wide: вода втягивается в рот — дуги ряби по всей досягаемости (±60°, 2 м) сходятся к нему. Проглоченный снаряд закрывает капля, под ним кольцо. Обратно снаряд врага летит внутри капли его воды, под путём рябь; на враге всплеск.",
      parts: "Рябь и дуги: инстанс-квады на полу (гребень + ложбинка, обычное смешивание); капли: освещённые капли (инстансы); вспышки: аддитивные квады; язык — полоса «трубка».",
      cost: "Лёгкий: рябь — два инстанс-вызова (до 160 + 40 колец), капли — один. Рябь на полу видна всем издалека: у врага его плевок «звучит» по полу — проверить, не шумно ли в бою 3×3.",
      summary: "Пол отвечает как вода: рябь под полётом, корона капель и кольца у ног на время замедления, кильватер за притянутым, дуги ряби в открытый рот",
    }),
  },
});
syncPanel();
// What gulp_kit.js (the rest of his kit, in the spit's language) builds on.
K.gulpLib = { engine, gooTake, quads, strip, setStrip, bodyUniforms, styleU, GOO_U, LOOK, ST, applyLook, syncPanel, PAL, GOO, TONGUE, FOE_PAL, RGB, SQUAT, SHOT_Y, HIT_R,
  SPIT, TNG, MAW, FOE_SHOT, tail, smooth, fwdOf, C, QUAD_VERT, LIE_VERT, BLOB_FRAG, BODYU, SPECK, VARY, CAM_NEAR, TUBE_FRAG };
})();
