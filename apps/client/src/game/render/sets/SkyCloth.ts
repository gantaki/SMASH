// Silk and bell pulls at the depth of the painted skyline. A grid per strip keeps its
// pinned edge in the painting's frame, including when the player changes aspect ratio.
import * as THREE from "three";
import { arenaTexture } from "../arenaLook.ts";
import { zoneScenery } from "../zone.ts";

type Point = [number, number];
interface Strip {
  // Source pixels, top left origin. Corners run across the pole, then down the cloth.
  edge: [Point, Point, Point, Point];
  // A clear sliver of sky behind the moving object, along the indicated side.
  behind: number;
  pull?: boolean;
}

const TEMPLE: Strip[] = [
  { edge: [[246,119],[307,126],[266,283],[330,291]], behind: 65 },
  { edge: [[181,608],[226,597],[199,715],[248,706]], behind: 50 },
  { edge: [[1671,25],[1699,28],[1669,106],[1698,109]], behind: -32 },
  { edge: [[1891,430],[1954,417],[1860,604],[1927,590]], behind: -70 },
  { edge: [[135,248],[157,248],[138,314],[167,314]], behind: 28, pull: true },
  { edge: [[256,359],[268,358],[258,389],[272,389]], behind: 17, pull: true },
  { edge: [[1844,545],[1856,546],[1834,580],[1853,581]], behind: -20, pull: true },
];

export const SKY_CROP = `
  vec2 crop() {
    float a = projectionMatrix[1][1] / projectionMatrix[0][0] * (9. / 16.);
    return min(vec2(a, 1. / a), vec2(1.));
  }`;

export function templeSilk(time: { value: number }, mist: THREE.Texture, weather: string): THREE.Mesh {
  const pos: number[] = [], params: number[] = [], faces: number[] = [];
  // The stationary backing and all the moving strips share a material and a draw call.
  for (const backing of [true, false]) TEMPLE.forEach(({ edge, behind, pull }, index) => {
    const cols = pull || backing ? 1 : 8, rows = pull || backing ? 1 : 18;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const u = i / cols, v = j / rows;
      const [a,b,c,d] = edge;
      const k = pos.length / 3;
      for (const axis of [0, 1] as const) {
        const start = a[axis] + u * (b[axis] - a[axis]);
        const end = c[axis] + u * (d[axis] - c[axis]);
        pos.push(start + v * (end - start));
      }
      pos.push(backing ? behind : 0);
      params.push(u, v, index * 1.73, (c[1] - a[1]) * (pull ? -1 : 1));
      if (i && j) faces.push(k-cols-2, k-cols-1, k, k-cols-2, k, k-1);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("strip", new THREE.Float32BufferAttribute(params, 4));
  geo.setIndex(faces);
  const mat = new THREE.ShaderMaterial({
    uniforms: { sky: { value: arenaTexture("thunder-sky") }, time, mist: { value: mist } },
    side: THREE.DoubleSide, depthWrite: false,
    vertexShader: `
      ${SKY_CROP}
      attribute vec4 strip;
      uniform float time;
      varying vec2 sampleAt, clearAt;
      varying float shade, backing, cord;
      void main() {
        vec2 size = vec2(2048., -1024.);
        vec2 p = position.xy;
        float surfaceZ = 0.;
        float u = strip.x, v = strip.y, lag = strip.z, h = abs(strip.w);
        sampleAt = p / size + vec2(0., 1.);
        backing = position.z / size.x;
        float across = backing > 0. ? 1. - u : u;
        clearAt = sampleAt + vec2(backing * (.14 + 1.03 * across), 0.);
        cord = step(strip.w, 0.);
        float gust = .6 * sin(time * 1.72 - lag) + .4 * sin(time * 2.45 + lag);
        shade = 1.;
        if (backing == 0.) {
          if (cord > .5) {
            // Short pulls have a faster natural swing. The attachment point stays fixed.
            float a = .155 * sin(time * 29. / sqrt(h) + lag) + .062 * gust;
            p += h * v * vec2(sin(a), cos(a) - 1.);
          } else {
            float phase = v * 6. - time * 3.4 + lag + u * 1.8;
            float fold = sin(phase);
            float bend = .092 * gust + .055 * fold;
            float depth = h * v * .085 * cos(phase);
            surfaceZ = depth;
            p.x += h * v * bend + depth * (u - .5);
            p.y -= h * v * bend * bend * .55 + depth * .18;
            shade += v * (.18 * cos(phase) + .07 * sin(u * 14. + phase));
          }
        }
        float w = 1. - surfaceZ / 850.;
        gl_Position = vec4(((p / size + vec2(0., 1.)) * 2. - 1.) / crop() * w, .99999 * w, w);
      }`,
    fragmentShader: `
      uniform sampler2D sky, mist;
      uniform float time;
      varying vec2 sampleAt, clearAt;
      varying float shade, backing, cord;
      void main() {
        vec3 c = texture2D(sky, sampleAt).rgb;
        // Key the embroidered silk and dark red cord so the cut tails keep their shape.
        if (backing != 0.) {
          // Clear the dark contours too, including the antialiased fringe outside the dye.
          vec2 d = vec2(1.8 / 2048., 1.8 / 1024.);
          vec3 nearDye = max(max(texture2D(sky, sampleAt+d).rgb, texture2D(sky, sampleAt-d).rgb),
                             max(texture2D(sky, sampleAt+vec2(d.x,-d.y)).rgb, texture2D(sky, sampleAt+vec2(-d.x,d.y)).rgb));
          if (cord < .5 && c.r < 1.15*c.b && nearDye.r < .12) discard;
          c = texture2D(sky, clearAt, 1.2).rgb;
        } else if (c.r < c.b * mix(1.5, .83, cord) || (cord < .5 && c.r < .08)) discard;
        // Keep the same mist moving behind the cloth when it lifts off the painted silhouette.
        vec3 paint = c;
        vec2 v = sampleAt;
        float light = dot(paint, vec3(.213, .715, .072));
        ${weather}
        gl_FragColor.rgb *= shade;
        #include <colorspace_fragment>
      }`,
  });
  const silk = new THREE.Mesh(geo, mat);
  silk.frustumCulled = false;
  silk.renderOrder = 1001;
  return silk;
}

/** Two forked pennants on the mill roofs. The seam stays attached to each mast. */
export function quayPennants(time: { value: number }, z: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1, 1, 18, 4);
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) + .5, y = p.getY(i);
    const tail = Math.max(0, t - .68) * (1 - 2 * Math.abs(y));
    p.setXYZ(i, -3.35 * t + 2.2 * tail, y * (1.05 - .32 * t), 0);
  }
  const mat = zoneScenery(new THREE.ShaderMaterial({
    uniforms: { time, cloth: { value: arenaTexture("awning", THREE.RepeatWrapping) } },
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float time;
      varying vec2 at;
      varying float shade;
      void main() {
        at = uv;
        float u = uv.x;
        vec3 pos = position;
        float a = 8. * u - time * 3.7 + instanceMatrix[3].x;
        pos.z += .48 * u * sin(a);
        pos.y += u * (.22 * sin(a * .8) - .37 + .12 * cos(time * 1.9));
        shade = .82 + .28 * cos(a);
        vec4 placed = instanceMatrix * vec4(pos, 1.);
        zoneAt(placed.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * placed;
      }`,
    fragmentShader: `
      uniform sampler2D cloth;
      varying vec2 at;
      varying float shade;
      void main() {
        float hem = step(.43,abs(at.y-.5)) + step(.07,at.x) * (1.-step(.105,at.x));
        float thread = texture2D(cloth,at).r;
        vec3 base = mix(vec3(.32,.033,.026), vec3(.61,.31,.077), hem);
        gl_FragColor = vec4(zoneMark(base * shade * (.52 + .55 * thread)),1.);
        #include <colorspace_fragment>
      }`,
  }));
  const flags = new THREE.InstancedMesh(geometry, mat, 2);
  for (const i of [0, 1]) flags.setMatrixAt(i, new THREE.Matrix4().makeTranslation((2*i-1)*15.65, 7.3, z));
  return flags;
}
