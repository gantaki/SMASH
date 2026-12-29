import * as THREE from "three";
import { TAU } from "../gfx.ts";
import { SKY_CROP } from "./SkyCloth.ts";
import { weather } from "./ArenaSky.ts";
import { arenaTexture, hash } from "../arenaLook.ts";
import { StaticSet } from "../kit/StaticSet.ts";

// A second skyline below the parapet. Its height, rather than distance to the
// camera, controls the mist so that zooming never changes the colour of a roof.
export function lowerWorld(id: "thunder" | "forge", radius: number, sides: number,
  time: { value: number }, mist: THREE.Texture): THREE.Group {
  const set = new StaticSet();
  const temple = id === "thunder";
  const repeat = (name: Parameters<typeof arenaTexture>[0]) => arenaTexture(name, THREE.RepeatWrapping);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time, mist: { value: mist },
      horizon: { value: arenaTexture(`${id}-sky`) },
      wallMap: { value: repeat(temple ? "masonry" : "iron-plate") },
      trimMap: { value: repeat(temple ? "timber" : "bronze") },
      surfaceMap: { value: repeat(temple ? "roof-tiles" : "steel") },
      ...(temple && {
        grainMap: { value: repeat("stone-grain") },
        leafMap: { value: repeat("hedge") },
      }),
    },
    vertexColors: true,
    defines: { [id.toUpperCase()]: 1 },
    vertexShader: `
      ${SKY_CROP}
      varying vec3 p, tint, skyCoord;
      varying vec2 tex;
      void main() {
        tex = uv;
        p = position;
        tint = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        skyCoord = vec3(.5 * crop() * gl_Position.xy, gl_Position.w);
      }`,
    fragmentShader: `
      uniform sampler2D mist, horizon, wallMap, trimMap, surfaceMap, grainMap, leafMap;
      uniform float time;
      varying vec3 p, tint, skyCoord;
      varying vec2 tex;

      // Match the panorama's crop, moving weather and colour in linear space.
      void main() {
        vec2 v = .5 + skyCoord.xy / skyCoord.z;
        vec3 paint = texture2D(horizon,v).rgb;
        float light = dot(paint,vec3(.213,.715,.072));
        {
          ${weather[id]}
        }
        vec3 backdrop = gl_FragColor.rgb;
        vec3 face = normalize(cross(dFdx(p),dFdy(p)));
        vec3 axis = abs(face);
        vec2 plane = axis.y > max(axis.x,axis.z) ? p.xz : vec2(axis.x > axis.z ? p.z : p.x,p.y);
        float cloud = texture2D(mist,p.xz*.033 + p.y*.019 + vec2(.018,-.009)*time).r;
        float key = max(0.,dot(face,normalize(vec3(-.63,.74,.32))));
        vec3 c;
        float fade;
        #ifdef THUNDER
          float shadow = .46 + .67*key;
          if (tex.y < -3.) {
            float leaves = texture2D(leafMap,plane*.27).g;
            c = tint * (.32 + 3.2*leaves);
            c += vec3(.012,.009,.024);
          } else if (tex.x < -1.) {
            // Roof UVs follow each slope from the ridge to the eave.
            vec3 tile = texture2D(surfaceMap,tex).rgb;
            c = tint * clamp(tile.r*4.7,.18,1.85);
          } else if (tex.y < -1.) {
            vec2 rock = vec2(p.x+p.z*.71,p.y*.54);
            float fissure = texture2D(mist,rock*.24).r;
            vec3 grit = texture2D(grainMap,rock*.24).rgb;
            c = tint * grit * (1.1 + 2.2*smoothstep(.38,.7,fissure));
          } else if (tint.r > .94) {
            c = vec3(1.,.45,.095);
          } else if (tint.b > tint.r) {
            c = tint * texture2D(wallMap,plane*.38).rgb * vec3(2.,2.65,3.35);
          } else {
            c = tint * clamp(texture2D(trimMap,plane*.44).r*5.,.28,1.6);
          }
          if (tint.r < .94) c *= shadow;
          // Light spills down the entry stairs from the two gate lanterns.
          float along = abs(p.z);
          float across = abs(p.x);
          vec2 d = vec2(along - ${radius.toFixed(3)} - 1.,across - 2.28);
          c += vec3(.29,.091,.021)*exp(-.13*dot(d,d) - .068*p.y*p.y);
          float lamp = mod(along - ${radius.toFixed(3)} - 4.7 + 1.5,3.) - 1.5;
          float stairHeight = p.y + (along - ${radius.toFixed(3)} - 2.)*.73;
          float spill = lamp*lamp + pow(abs(across - 1.64),2.) + .41*stairHeight*stairHeight;
          if (along > ${radius.toFixed(3)} + 3. && along < ${radius.toFixed(3)} + 15.)
            c += vec3(.23,.072,.014)*exp(-1.5*spill);
          c += vec3(.011,.009,.014)*max(0.,face.y)*smoothstep(.33,.73,cloud);
          c *= .58+.42*smoothstep(1.1,3.6,length(p.xz)-${radius.toFixed(3)});
          float fog = smoothstep(4.,21.,-p.y + 5.*(cloud-.5));
          c = mix(c,vec3(.073,.083,.148),.035 + .36*fog);
          fade = smoothstep(7.,22.,-p.y + 6.*(cloud-.5));
        #else
          float heat = texture2D(mist,vec2(p.x+p.z,p.y+time*3.)*.09).r;
          if (tint.r > .95) {
            c = mix(vec3(.4,.025,.002),vec3(1.,.39,.045),smoothstep(.24,.77,heat));
          } else {
            vec3 plate = texture2D(wallMap,plane*.29).rgb;
            vec3 metal = texture2D(trimMap,plane*.51).rgb;
            float wear = texture2D(surfaceMap,plane*.36).r;
            c = tint * (tint.r > .14 ? metal*vec3(1.7,3.,5.) : plate*vec3(7.,9.,9.));
            c *= (.47 + .92*key)*(.64 + 1.4*wear);
            c += vec3(.31,.097,.025)*pow(key,6.)*wear;
            c += vec3(.075,.013,.002)*(.27+.73*cloud)*(1.-face.y);
            // Heat reflected along the grating and the riveted lip of each furnace.
            float grate = length(vec2(length(p.xz)-${(radius / Math.cos(Math.PI/sides) + 13).toFixed(3)},p.y+4.));
            c += vec3(.21,.052,.004)*exp(-.22*grate*grate)*(.48+heat);
          }
          fade = smoothstep(8.,21.,-p.y + 5.*(cloud-.5));
        #endif
        gl_FragColor = vec4(mix(c,backdrop,fade),1.);
        #include <colorspace_fragment>
      }`,
  });
  const cube = new THREE.BoxGeometry();
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number) =>
    set.place(material, cube, { x, y, z, sx, sy, sz }, { color, cast: false });
  const column = (x: number, y: number, z: number, top: number, base: number, height: number, color: number) =>
    set.place(material, new THREE.CylinderGeometry(top, base, height, 8), { x, y, z }, { color, cast: false });

  // Square hip roof with an upward sweep at each corner.
  function roof(y: number, width: number, rise: number, color: number) {
    const corner = (a: number) => new THREE.Vector3(width*Math.sin(a), -rise/2, width*Math.cos(a));
    // Split each face at its midpoint to lift only the eaves' tips.
    const points: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = corner((i+.5)*TAU/4);
      const b = corner((i+1.5)*TAU/4);
      const middle = a.clone().lerp(b, .5);
      a.y += .42;
      b.y += .42;
      points.push(...a.toArray(), ...middle.toArray(), 0, rise/2, 0,
        ...middle.toArray(), ...b.toArray(), 0, rise/2, 0);
    }
    const tile = new THREE.BufferGeometry();
    tile.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    const uv = [];
    for (let i = 0; i < 4; i++) uv.push(-5, 1, -4, 1, -4, 0, -4, 1, -3, 1, -4, 0);
    tile.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    tile.computeVertexNormals();
    set.place(material, tile, {y}, {color, cast: false});
  }

  function peak(x: number, z: number, h: number) {
    const rock = new THREE.CylinderGeometry(1.35, 3.6, h, 8, 5);
    const pos = rock.getAttribute("position");
    const uv = rock.getAttribute("uv");
    for (let i = 0; i < pos.count; i++) {
      uv.setY(i, -2);
      const u = pos.getX(i), v = pos.getZ(i), y = pos.getY(i);
      const taper = .75 + .52*hash(Math.round(u*12+v*7+y*4)+x);
      pos.setXYZ(i, u*taper+.12*y, y+u*.68+v*.37, v*taper);
    }
    set.place(material, rock, {x, y: -28+h/2, z}, {color: 0x414361, cast: false});
    if (h < 16 || x > 7) return;
    // Wind-bent maples on the ledges echo the vermilion branches in the painting.
    const ledge = x + .06*h;
    const top = h - 28;
    const lean = Math.sign(x);
    set.place(material, new THREE.CylinderGeometry(.11, .28, 3.8, 6),
      { x: ledge, y: top + .59, z, rz: -.34*lean }, {color: 0x412631, cast: false});
    for (const s of [-1, 1]) {
      set.place(material, new THREE.CylinderGeometry(.065, .14, 2.35, 5),
        { x: ledge + .41*lean + .86*s, y: top + 1.72, z, rz: -1.12*s }, {color: 0x371e28, cast: false});
    }
    for (let j = 0; j < 9; j++) {
      const angle = j * 2.4;
      const size = .65 + hash(x*7+j)*.57;
      set.place(material, leaves, {
        x: ledge + .6*lean + Math.sin(angle)*1.48, z: z + Math.cos(angle)*.89,
        y: top + 2.68 - j*.12, sx: size*1.28, sy: .4, sz: size*.96, ry: angle,
      }, {color: j < 3 ? 0x983025 : 0x631821, cast: false});
    }
  }

  function shrine() {
    box(0, -8.45, 0, 6.5, .45, 5.6, 0x686078);
    column(0, -18, 0, 3.4, 5.6, 18, 0x45415b);
    for (let j = 0; j < 2; j++) {
      const y = -9+j*3.35, w = 5.1-j*.9;
      box(0, y, 0, w, 2.9, w, 0x692e37);
      box(0, y+.25, 0, w+.04, 1, w+.04, 0xd48a52);
      for (const s of [-1, 1]) for (let k=-2; k<=2; k++) {
        box(s*w/2, y, k*w/4, .27, 2.9, .24, 0x512638);
        box(k*w/4, y, s*w/2, .24, 2.9, .27, 0x512638);
      }
      box(0, y+1, 0, w+.74, .28, w+.74, 0xb97748);
      roof(y+1.94, w+1.65, 2.05, 0x344262);
      roof(y+1.79, w+1.73, 2.05, 0xb67c49);
    }
    column(0, -2.16, 0, .06, .24, 1.5, 0xd89848);
    column(0, -2.44, 0, .42, .42, .21, 0xe0ab66);
  }

  function furnaceTower() {
    const iron = 0x43303a, gold = 0xa76337;
    column(0, -15, 0, 3.4, 4.1, 21, iron);
    for (let j = 0; j < 8; j++) {
      const a = (j+.5)*TAU/8;
      column(3.45*Math.sin(a), -13.6, 3.45*Math.cos(a), .32, .48, 18, 0x241a21);
      column(3.45*Math.sin(a), -3.99, 3.45*Math.cos(a), .24, .32, .32, gold);
    }
    for (const y of [-16, -11, -6]) column(0, y, 0, 4, 4, .52, gold);
    column(0, -4.5, 0, 3.85, 3.85, .8, 0x241f29);
    column(0, -4.06, 0, 2.94, 2.94, .14, 0xff8214);
    for (let j=-2; j<=2; j++) box(j, -3.87, 0, .45, .32, 5.9-j*j*.52, iron);
    for (const s of [-1, 1]) {
      box(s*1.32, -14, -3.26, .76, 18, .62, 0xff8012);
      box(s*2.05, -14, -3.21, .55, 19, .94, iron);
    }
    box(0, -5.3, -6, 1.24, .76, 6.4, iron);
    box(0, -4.9, -6, .75, .09, 6.4, 0xff8012);
    // Overlapping strands break up the lip as the lava falls into the smoke.
    for (const s of [-1, 0, 1]) {
      const flow = new THREE.CylinderGeometry(.25, .09, 21, 7, 8);
      const pos = flow.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const t = 10.5 - pos.getY(i);
        pos.setX(i, pos.getX(i) + .052*Math.sin(t*2+s) + s*t*.017);
        pos.setZ(i, pos.getZ(i) - .64*(1-Math.exp(-t)));
      }
      set.place(material, flow, {x: .23*s, y: -15.42, z: -9.15}, {color: 0xff8012, cast: false});
    }
  }

  // Negative V marks the leaf and rock surfaces in the welded mesh.
  const leaves = new THREE.IcosahedronGeometry(1, 1);
  const leafUV = leaves.getAttribute("uv");
  const leafPos = leaves.getAttribute("position");
  for (let i = 0; i < leafUV.count; i++) {
    leafUV.setY(i, -4);
    const v = new THREE.Vector3().fromBufferAttribute(leafPos, i);
    const scale = .65 + .75 * hash(Math.round(37*v.x + 11*v.y + 97*v.z));
    leafPos.setXYZ(i, v.x * scale, v.y * scale, v.z * scale);
  }

  // Carry the masonry and iron supports down into the moving cloud layer.
  const reach = (radius + (temple ? .68 : -.35)) / Math.cos(Math.PI / sides);
  const base = new THREE.CylinderGeometry(reach, reach - 1.4, 24, sides, 1, true, -Math.PI / sides);
  set.place(material, base, {y: -14}, {color: temple ? 0x393446 : 0x35232a, cast: false});

  const link = new THREE.TorusGeometry(.46, .145, 5, 10).scale(1, 1.52, 1);
  for (let i = 0; i < sides; i++) {
    const a = (temple ? i : i + .5) * TAU / sides;
    const edge = temple ? radius : radius / Math.cos(Math.PI / sides);
    set.base = new THREE.Matrix4().makeRotationY(a).setPosition(edge*Math.sin(a), 0, edge*Math.cos(a));
    if (temple) {
      for (const s of [-1, 1]) {
        box(s*4.6, -14, .68, 1.2, 21, 1.18, 0x403a49);
        box(s*4.6, -5.1, .68, 1.54, .25, 1.54, 0x865137);
      }
      const drop = hash(i) * 1.3;
      if (i === 0 || i === sides / 2) {
        // The landing ends at 2.05 m. The last tread sits flush with the far terrace.
        const count = 20;
        const run = 12 / count;
        for (let k = 0; k < count; k++) {
          const y = -(8.225 + drop) * (k + 1) / count;
          const z = 2 + run * (k + .5);
          box(0, y - .39, z, 3.58, .78, run + .02, 0x797587);
          box(0, y, z - run / 2, 3.54, .07, .11, 0xc0a486);
          for (const s of [-1, 1]) {
            const x = s * 1.64;
            box(x, y - .08, z, .29, .5, run + .03, 0x653234);
            if (k < 2) continue;
            box(x, y + .53, z, .18, .94, .19, 0x982e22);
            set.place(material, cube, { x, y: y + .9, z, sx: .29, sy: .17, sz: .8,
              rx: Math.atan((8.225 + drop) / 12) }, { color: 0xc34427, cast: false });
            if (k % 5 === 4) {
              box(x, y + .53, z, .39, 1.32, .39, 0x84221d);
              box(x, y + 1.2, z, .45, .16, .45, 0xe8aa55);
              box(x, y + 1.42, z, .31, .29, .31, 0xffbc5b);
              box(x, y + 1.59, z, .48, .1, .48, 0x473b41);
            }
          }
        }
      }
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
        const h = 11+hash(i*23+s*7+k)*11;
        peak(s*(4+k*2.5), 5+k*3, h);
      }
      set.base.multiply(new THREE.Matrix4().makeTranslation(0, -drop, 16.5));
      if (i % 2 === 0) shrine();
    } else {
      column(0, -13.5, -.63, 1.14, 1.78, 22, 0x39242a);
      column(0, -3.9, -.63, 1.27, 1.27, .38, 0x79422c);
      for (const s of [-1, 1]) for (let j = 0; j < 11; j++) {
        const t = j/10;
        set.place(material, link, {x: s*(.85+t), y: -1.65-4*t-1.7*Math.sin(Math.PI*t), z: j*1.09,
          rx: Math.PI/2+Math.atan(.37+.49*Math.cos(Math.PI*t)), ry: j%2*Math.PI/2},
          {color: 0x714233, cast: false});
      }
      set.base.multiply(new THREE.Matrix4().makeTranslation(0, 0, 13));
      furnaceTower();
    }
  }
  const group = set.build();
  group.name = "LowerWorld";
  return group;
}
