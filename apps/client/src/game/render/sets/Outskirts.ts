// The lower levels outside four courts. Every district is a single opaque mesh.
// The last course blends into the same painted surface sampled by ArenaSky.
import * as THREE from "three";
import type { ArenaShape } from "@smash/content";
import { ARENA_LOOKS, arenaTexture, hash } from "../arenaLook.ts";
import { TAU } from "../gfx.ts";
import { StaticSet } from "../kit/StaticSet.ts";
import { ground, groundShade, weather } from "./ArenaSky.ts";
import { SKY_CROP } from "./SkyCloth.ts";
import { zoneScenery } from "../zone.ts";

const maps = {
  classic: ["masonry", "hedge", "roses", "bronze"],
  frost: ["glacial-ice", "snow", "glacial-ice", "hedge"],
  press: ["iron-plate", "steel", "bronze", "basalt"],
  quay: ["masonry", "timber", "planks", "bronze"],
} as const;
type District = keyof typeof maps;
type Scalar = { value: number };
const sides = [-1, 1] as const;

// UV carries the surface and movement flags. Texture coordinates are projected
// in metres on the dominant plane, so courses continue over adjoining pieces.
enum Surface { Base, Secondary, Detail, Trim, Light, Water }
const { Base, Secondary, Detail, Trim, Light, Water } = Surface;

function paint(id: District, extent: THREE.Vector2, time: Scalar, travel: Scalar, mist: THREE.Texture) {
  const bed = id === "press" ? null : ground[id];
  const [a, b, c, d] = maps[id].map(name => arenaTexture(name, THREE.RepeatWrapping));
  return zoneScenery(new THREE.ShaderMaterial({
    vertexColors: true,
    defines: { [id.toUpperCase()]: 1 },
    uniforms: {
      time, travel, mist: { value: mist }, horizon: { value: arenaTexture(`${id}-sky`) },
      extent: { value: extent }, haze: { value: new THREE.Color(ARENA_LOOKS[id].ambience.background) },
      baseMap: { value: a }, secondMap: { value: b }, detailMap: { value: c }, trimMap: { value: d },
    },
    vertexShader: `
      ${SKY_CROP}
      uniform float travel;
      varying vec3 point, tint, projected;
      varying float surface;
      void main() {
        point = position;
        point.x -= sign(point.x)*uv.y*travel;
        surface = uv.x;
        zoneAt(point);
        tint = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point,1.);
        projected = vec3(.5*crop()*gl_Position.xy,gl_Position.w);
      }`,
    fragmentShader: `
      uniform sampler2D baseMap, secondMap, detailMap, trimMap, mist, horizon;
      uniform vec2 extent;
      uniform vec3 haze;
      uniform float time;
      varying vec3 point, tint, projected;
      varying float surface;
      void main() {
        vec3 ray = point-cameraPosition;
        ${bed ? `
          float height = point.y + ${(-bed.y).toFixed(2)};
          vec2 groundPoint = point.xz + ray.xz * height / max(.01,-ray.y);
          vec2 v = .5 + groundPoint*vec2(1.,-1.)/${bed.span.toFixed(1)};
          vec2 at = 1.-abs(mod(v,2.)-1.);
        ` : `
          vec2 v = .5+projected.xy/projected.z;
          vec2 at = v;
        `}
        vec3 paint = texture2D(horizon,at).rgb;
        float light = dot(paint,vec3(.213,.715,.072));
        {
          ${weather[id]}
          ${bed ? groundShade : ""}
        }
        vec3 bg = gl_FragColor.rgb;
        vec3 n = normalize(cross(dFdx(point),dFdy(point)));
        vec3 an = abs(n);
        vec2 uv = an.y > max(an.x,an.z) ? point.xz : vec2(an.x>an.z ? point.z : point.x,point.y);
        float sun = max(0.,dot(n,normalize(vec3(-.52,.82,.36))));
        float noise = texture2D(mist,point.xz*.042+vec2(.012,-.016)*time).r;
        vec3 texel;
        if (surface<.5) texel = texture2D(baseMap,uv*.32).rgb;
        else if (surface<1.5) texel = texture2D(secondMap,uv*.4).rgb;
        else if (surface<2.5) texel = texture2D(detailMap,uv*.31).rgb;
        else texel = texture2D(trimMap,uv*.41).rgb;

        vec3 c = tint * (.39+.74*sun);
        #ifdef CLASSIC
          if (surface<.5) c *= texel*vec3(2.25,2.7,3.35);
          else if (surface<2.5) c *= texel*3.6;
          else c *= texel*2.;
          c *= .49+.31*noise;
          if (surface>1.5 && surface<2.5) c *= .61;
        #elif defined(FROST)
          c *= texel*vec3(.94,.89,.84);
          if (surface>.5 && surface<1.5) {
            float shade = .68+.36*noise;
            c *= vec3(.56,.79,.96)*shade;
          }
          if (surface>2.5) c *= vec3(1.1,2.3,4.7);
          if (surface<.5 || (surface>1.5 && surface<2.5)) {
            c += vec3(.01,.13,.19)*(.34+noise)*(1.-an.y);
            c += vec3(.18,.47,.51)*pow(max(0.,dot(reflect(normalize(ray),n),normalize(vec3(-.32,.86,.4)))),16.);
          }
        #elif defined(PRESS)
          if (surface<.5) c *= texel*vec3(6.,8.,9.);
          else if (surface<1.5) c *= texel*2.9;
          else if (surface<2.5) c *= texel*vec3(1.8,2.45,3.5);
          else c *= texel*4.;
          c += vec3(.032,.076,.079)*noise*(1.-sun);
          c *= .58+.42*smoothstep(extent.x,extent.x+6.,abs(point.x)+max(0.,abs(point.z)-extent.y));
          c += vec3(.18,.097,.036)*pow(sun,8.);
        #else
          if (surface<.5) c *= texel*2.3;
          else if (surface<2.5) c *= texel*vec3(4.,5.7,7.);
          else c *= texel*2.;
          c *= .72+.36*noise;
        #endif
        if (surface>4.5) {
          float ripple = texture2D(mist,point.xz*vec2(.26,1.15)+vec2(.09,.25)*time).r;
          c = tint*(.38+.84*noise) + vec3(.11,.28,.32)*smoothstep(.66,.83,ripple);
          #ifdef CLASSIC
            float falling = sin(point.y*23.+time*11.+ripple*4.);
            c += vec3(.13,.19,.2)*smoothstep(.4,.96,falling)*smoothstep(-1.4,-.9,point.y);
          #endif
          #ifdef QUAY
            vec2 pier = abs(point.xz)-vec2(extent.x+13.55,9.2);
            float glow = exp(-.84*pier.y*pier.y-.14*pier.x*pier.x);
            c += vec3(.55,.19,.035)*glow*smoothstep(.31,.68,ripple);
            c *= .48+.52*smoothstep(0.,3.,extent.y-abs(point.z));
          #endif
        } else if (surface>3.5) c = tint*(.8+.25*noise);
        #ifdef PRESS
          float fade = smoothstep(3.,22.,-point.y + (noise-.5)*6.);
          c = mix(c,vec3(.042,.092,.103),.38*fade);
        #else
          float fade = 1.-smoothstep(-.02,1.38,height);
          #ifdef FROST
            c = mix(c,bg,.19+.43*smoothstep(20.,34.,length(point.xz)));
          #else
            c = mix(c,bg,.12);
          #endif
        #endif
        gl_FragColor = vec4(zoneMark(mix(c,bg,fade)),1.);
        #include <colorspace_fragment>
      }`,
  }));
}

class DistrictMesh {
  readonly set = new StaticSet();
  constructor(readonly material: THREE.ShaderMaterial) {}

  origin(x: number, z: number, yaw: number) {
    this.set.base = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  }

  place(g: THREE.BufferGeometry, map: Surface, color: number, x: number, y: number, z: number,
    rx = 0, ry = 0, rz = 0, moving = false) {
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, map, moving ? 1 : 0);
    this.set.place(this.material, g, {x, y, z, rx, ry, rz}, {color, cast: false});
    g.dispose();
  }

  box(map: Surface, color: number, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    this.place(new THREE.BoxGeometry(w,h,d), map, color, x,y,z, 0,yaw);
  }

  post(map: Surface, color: number, x: number, y: number, z: number, r: number, h: number, foot = r, count = 12) {
    this.place(new THREE.CylinderGeometry(r,foot,h,count), map, color, x,y,z);
  }

  rim(map: Surface, color: number, y: number, r: number, tube: number) {
    this.place(new THREE.TorusGeometry(r,tube,6,32), map,color,0,y,0, Math.PI/2);
  }
}

function parterre(m: DistrictMesh, radius: number) {
  const stone = 0xb5a28a;
  for (let i = 0; i < 10; i++) {
    const a = i*TAU/10, r = radius+6.6;
    m.origin(0,0,a);
    // Retaining wall down to the pond, recessed underneath the arcade.
    m.place(new THREE.CylinderGeometry(radius-.42,radius+.15,2.8,8,1,true,-TAU/20,TAU/10),
      Base,0x55453d,0,-3.57,0);
    m.origin(Math.sin(a)*r, Math.cos(a)*r, a);
    m.post(Base, stone, 0,-3.59,0, 3.7,2.52,4.25,16);
    m.rim(Base, 0xd9bd92, -2.32,3.61,.14);
    if (i%2 === 0) {
      // Travertine basins with a spillway and eight falling threads of water.
      m.post(Base, 0x987f69, 0,-2,0, 2.85,.75,2.62,24);
      m.post(Water, 0x347574, 0,-1.59,0, 2.69,.11,2.69,32);
      m.rim(Base, 0xe6cb9f,-1.48,2.8,.19);
      m.post(Base, stone, 0,-1,0,.37,1.25,.77);
      m.post(Base, stone, 0,-.42,0,1.31,.42,.49,20);
      m.post(Water, 0x509c9d,0,-.19,0,1.23,.08,1.23,24);
      m.rim(Trim, 0xc49b5a,-.15,1.27,.075);
      m.post(Trim,0xdda25d,0,.07,0,.14,.62,.31);
      for (let j=0;j<8;j++) {
        const angle = j*TAU/8;
        const arc = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(0,.34,0), new THREE.Vector3(Math.sin(angle)*1.8,1.97,Math.cos(angle)*1.8),
          new THREE.Vector3(Math.sin(angle)*2.1,-1.5,Math.cos(angle)*2.1));
        m.place(new THREE.TubeGeometry(arc,10,.043,4,false),Water,0x93cfcd,0,0,0);
      }
    } else {
      for (const s of sides) {
        m.post(Base,stone,s*1.65,-1.94,0,.92,.83,.72);
        m.post(Secondary,0xbad59a,s*1.65,.3,0,.13,4.7,1.18,9);
        m.post(Secondary,0x95bd83,s*1.65,-.86,0,.77,1.52,1.04,9);
      }
      for (let k=0;k<12;k++) {
        const angle = k*TAU/12;
        m.place(new THREE.IcosahedronGeometry(1,1).scale(1.14,.66,1.14),
          k%3 ? Detail : Secondary,0xe6cbab,2.55*Math.sin(angle),-1.88,2.55*Math.cos(angle));
      }
    }
    // Follow the pond edge, linking the terraces below the playable rim.
    for (let j=0;j<9;j++) {
      const b = a + (.24+.52*j/8)*TAU/10;
      m.origin(Math.sin(b)*r, Math.cos(b)*r, b);
      m.box(Base,stone,0,-3.56,0,1.09,2.36,2.25);
      m.box(Base,0xdec7a4,0,-2.3,0,1.08,.16,2.46);
      m.box(Base,stone,0,-1.63,1.07,1.12,.15,.26);
      m.post(Base,stone,0,-1.91,1.07,.14,.61,.21,6);
    }
  }
}

function iceField(m: DistrictMesh, radius: number, count: number) {
  // Deform the cap and walls with the same radial profile so their seams meet.
  function floe(seed: number, x: number, z: number, rx: number, rz: number, y: number) {
    const profile = (r: number, foot: number, h: number) => {
      const g = new THREE.CylinderGeometry(r,foot,h,8);
      const pos = g.getAttribute("position");
      for (let i=0;i<pos.count;i++) {
        const u = pos.getX(i), v = pos.getZ(i);
        const sector = Math.round(Math.atan2(u,v)*8/TAU);
        const gain = .73+.42*hash(seed*71+(sector+8)%8);
        pos.setXYZ(i,u*rx*gain,pos.getY(i)+.18*v-.13*u,v*rz*gain);
      }
      return g;
    };
    const h = 5.3+y;
    m.place(profile(1,1.19,h), Base,0x6899bb,x,y-h/2,z);
    m.place(profile(.94,1,.29), Secondary,0xc1d5ed,x,y+.145,z);
  }
  // Vary the reach and droop of each bough, with a separate cap of snow.
  function bough(x: number, y: number, z: number, width: number, h: number, seed: number) {
    for (const snow of [false,true]) {
      const g = new THREE.CylinderGeometry(.05,width*(snow ? .88 : 1),h,24,2,true);
      const p = g.getAttribute("position");
      for (let j=0;j<p.count;j++) {
        const branch = j%25%24;
        const f = hash(seed*41+branch);
        const tip = j>=50;
        const gain = tip ? (branch%2 ? .45+.23*f : .91+.38*f) : .85+.22*f;
        const sag = tip && branch%2===0 ? .43*f : 0;
        p.setXYZ(j,p.getX(j)*gain,p.getY(j)-sag,p.getZ(j)*gain);
      }
      m.place(g,snow ? Secondary : Trim,snow ? 0xa3bedb : 0x498294,x,y+(snow ? .24 : 0),z,0,seed);
    }
  }
  for (let i=0;i<count;i++) {
    const a = (i+.5)*TAU/count;
    const r = radius/Math.cos(Math.PI/count)+5.1;
    m.origin(r*Math.sin(a),r*Math.cos(a),a);
    floe(i,0,0,3.6+hash(i+4)*1.45,3.12+hash(i+7),-2.63+hash(i)*.86);
    for (const s of sides) {
      floe(i*19+s,s*5.35,1.9,1.76,2.6,-3.44);
      floe(i*37+s,s*3.4,-3.14,1.43,1.18,-3.53);
    }
    for (let j=-2;j<=2;j++) {
      const k = hash(i*23+j+.2);
      const shard = new THREE.ConeGeometry(.65+k*.52,3.5+k*3,5);
      m.place(shard,Detail,0x88c5ec,j*1.05,-1.63,k*2.5-.86,.28-k*.37,k,-.26*j);
    }
    if (i%2 === 0) continue;
    floe(i+80,1,8,6.1,4.9,-1.24);
    for (let j=-1;j<=1;j++) {
      const scale = j === 0 ? 1.12 : .58+.29*hash(12*i+j);
      const x = j*2.48+.54, z = j === 0 ? 9 : 6.7+hash(i+j+3)*1.6;
      m.post(Trim,0x654e41,x,.4,z,.15,3.64,.32,7);
      for (let tier=0;tier<5;tier++) {
        const w = scale*(2.34-.37*tier), y = scale*(.26+tier*.99);
        bough(x,y,z,w,scale*2.34,i+j*7+tier*19);
      }
    }
  }
}

function machinery(m: DistrictMesh, w: number, d: number) {
  const iron = 0x354952, brass = 0xc88c48;
  for (const side of sides) {
    m.origin(side*w,0,side*Math.PI/2);
    m.box(Base,0x23313b,0,-12,0,d*2,20,1.26);
    for (const row of sides) {
      const x = row*d*.61;
      m.post(Base,iron,x,-12,3.05,2.86,21,3.4);
      for (const y of [-3,-6,-11,-16]) m.post(Detail,brass,x,y,3.05,3.05,.34);
      for (let j=-2;j<=2;j++) {
        m.box(Light,0xffb357,x+j*.74,-4.5,5.9,.31,1.54,.19);
      }
      // Two doglegs feed the drive from risers in the lower factory hall.
      for (const s of sides) {
        const path = new THREE.CatmullRomCurve3([
          new THREE.Vector3(x+s*1.05,-2.7,4.8), new THREE.Vector3(x+s*1.05,-2.7,8),
          new THREE.Vector3(x+s*1.7,-3.4,9.5), new THREE.Vector3(x+s*1.7,-6,10),
          new THREE.Vector3(x+s*1.7,-22,10)]);
        m.place(new THREE.TubeGeometry(path,16,.49,10,false),Secondary,iron,0,0,0);
        for (const y of [-6,-7,-10,-15]) m.post(Detail,brass,x+s*1.7,y,10,.64,.31);
      }
    }
    for (const s of sides) {
      const x = s*3.14;
      m.post(Trim,iron,x,-13,12,2.25,20,2.83);
      const shaft = (z: number, radius: number, length: number, surface: Surface, color: number, moves = false) =>
        m.place(new THREE.CylinderGeometry(radius,radius,length,16),surface,color,x,-1.53,z,Math.PI/2,0,0,moves);
      shaft(10.2,1.31,6.6,Base,iron);
      shaft(5.9,.79,10.6,Secondary,0x99afb5);
      for (const z of [7,8,12,13.42]) shaft(z,1.44,.34,Detail,brass);
      shaft(6.35,1.09,.86,Detail,brass,true);
      shaft(6.35,1.12,.17,Light,0xff9f40,true);
      m.box(Base,iron,x,-3.04,5.2,2.75,.4,11.5);
    }
    // Buttresses beneath the fixed ends of the shaft.
    m.origin(0,side*d,side > 0 ? 0 : Math.PI);
    m.box(Base,iron,0,-12,0,w*2,20,.85);
    for (let j=-2;j<=2;j++) {
      m.box(Trim,iron,j*5,-12,1,2.2,20,2.1);
      for (const y of [-3.8,-8,-12]) m.box(Detail,brass,j*5,y,1,2.49,.26,2.37);
      for (const s of sides) m.box(Light,0xe3a441,j*5+s*.42,-6,2.06,.21,2.64,.14);
    }
  }
}

function harbour(m: DistrictMesh, w: number, d: number) {
  for (const side of sides) {
    m.origin(side*(w+7.2),0,side*Math.PI/2);
    m.box(Base,0x806854,0,-2.06,-.63,2*d,3.2,1.9);
    m.box(Water,0x123d51,0,-2.1,4.56,2*d, .15,8.6);
    for (const s of sides) {
      // The water continues into dark culverts under the two stone bridges.
      const end = s*(d-.61);
      m.box(Base,0x614535,end,-.58,4.6,2.34,.55,9.65);
      m.box(Base,0xa48c73,end,-.23,4.6,2.53,.18,9.68);
      for (const edge of sides) {
        m.box(Base,0xb09373,end+edge*.99,.13,4.6,.29,.64,9.41);
        for (let j=0;j<5;j++) {
          const z = .42+j*2.09;
          m.post(Base,0x957f6b,end+edge*.99,.24,z,.29,1.12);
          m.post(Trim,0xb4894f,end+edge*.99,.83,z,.31,.13);
        }
      }
      for (const z of [.8,4.6,8.4]) m.box(Base,0x665246,end,-1.95,z,2.21,2.6,1);
      const x = s*9.2;
      for (let j=0;j<14;j++) m.box(Detail,0xb68658,x,-1.02,.5+j*.47,2.8,.23,.43);
      for (const a of sides) for (const z of [1,3.7,6.37]) {
        m.post(Secondary,0x664026,x+a*1.34,-1.97,z,.22,3.85);
        m.post(Trim,0xba8741,x+a*1.34,-.29,z,.25,.17);
      }
      m.post(Secondary,0x513022,x,.05,6.35,.11,2.17);
      m.post(Light,0xffbd58,x,1.24,6.35,.33,.64);
      m.post(Trim,0xba8642,x,1.68,6.35,.08,.32,.49);
      // Moored clinker-built skiff with seats and raised gunwales.
      const cx = x - s*3.64;
      for (const end of sides) {
        const line = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(x-s*1.34,-.58,3.7+end*2.67),
          new THREE.Vector3(x-s*2.4,-1.52,3.85+end*2.69),
          new THREE.Vector3(cx,-1.34,4+end*2.96));
        m.place(new THREE.TubeGeometry(line,6,.047,4,false),Detail,0xe2c488,0,0,0);
      }
      m.place(new THREE.CylinderGeometry(1,.52,.87,8).scale(1.25,1,3.3),Secondary,0x936040,cx,-1.73,4);
      m.place(new THREE.CylinderGeometry(1,1,.08,8).scale(1.03,1,2.98),Base,0x322427,cx,-1.26,4);
      for (let j=-1;j<=1;j++) m.box(Detail,0xe7b27a,cx,-1.17,4+j*1.49,1.96,.13,.41);
      for (const a of sides) m.box(Trim,0xb89451,cx+a*.72,-1.03,4,.087,.092,4.4,a*.15);
    }
    for (let j=-4;j<=4;j++) {
      m.post(Base,0x715546,j*4,-2.36,8.96,.8,2.64);
      m.post(Trim,0x896539,j*4,-.97,8.96,.86,.18);
    }
    m.box(Base,0x644438,0,-2.04,9.46,2*d,1.8,1.5);
  }
}

export function outskirts(id: District, shape: ArenaShape, time: Scalar, travel: Scalar, mist: THREE.Texture) {
  const extent = shape.kind === "rect" ? new THREE.Vector2(shape.halfWidth, shape.halfDepth)
    : new THREE.Vector2().setScalar(shape.kind === "circle" ? shape.radius : shape.apothem);
  const m = new DistrictMesh(paint(id,extent,time,travel,mist));
  switch (id) {
    case "classic": parterre(m,extent.x); break;
    case "frost": iceField(m,extent.x,shape.kind === "polygon" ? shape.sides : 8); break;
    case "press": machinery(m,extent.x,extent.y); break;
    case "quay": harbour(m,extent.x,extent.y); break;
  }
  const group = m.set.build();
  group.name = "Outskirts";
  return group;
}
