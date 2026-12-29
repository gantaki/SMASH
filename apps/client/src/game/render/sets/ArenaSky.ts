// Distant horizons fill the screen. Terrain sits below the rim and follows the play camera.
import * as THREE from "three";
import type { ArenaId, ArenaShape } from "@smash/content";
import { SKY_CROP, templeSilk } from "./SkyCloth.ts";
import { ARENA_LOOKS, arenaTexture } from "../arenaLook.ts";

type Clock = { value: number };

// Only the selected painting's effect enters its program. All use the same small tiling noise.
export const weather: Record<ArenaId, string> = {
  classic: `
    float ripple = texture2D(mist, v * vec2(9.,38.) + time * vec2(.06,.09)).r;
    float cloud = texture2D(mist, v * vec2(2.,3.) - time * vec2(.019, .003)).r;
    float pond = smoothstep(.014,.052,paint.g - paint.r) * smoothstep(.014,.05, paint.b);
    vec3 base = .34 * mix(vec3(light), paint, .79) / (1. + light);
    base += pond * vec3(.028,.056,.046) * smoothstep(.50,.74,ripple);
    gl_FragColor = vec4(base * (.80 + .39 * cloud) + vec3(.005,.012,.012), 1.);
  `,
  forge: `
    float heat = texture2D(mist, vec2(v.x * 12., v.y + time * .31)).r;
    float smoke = texture2D(mist, v * 2. - vec2(.008,.053) * time).r;
    float lava = smoothstep(.1,.45,paint.g) * smoothstep(.38,.9,paint.r);
    vec3 iron = .35 * mix(vec3(light), paint, .76);
    vec3 fire = vec3(.43,.106,.008) * (.47 + .85 * heat);
    gl_FragColor = vec4(mix(iron, fire, lava) + vec3(.052,.012,.009) * smoke * smoke, 1.);
  `,
  frost: `
    float wisp = texture2D(mist, v * vec2(2.,4.) - time * vec2(.038,.006)).r;
    float y = .48 + .055 * sin(11. * v.x - time * .39) + .04 * sin(23. * v.x + time * .24);
    float ray = texture2D(mist, vec2(v.x * 7. - time * .056, v.y * .6)).r;
    float aurora = exp(-abs(v.y - y) * 10.) * ray * (1. - smoothstep(.05,.3,paint.r));
    gl_FragColor = vec4(vec3(.255,.31,.38) * paint + vec3(.013,.132,.11) * aurora + vec3(.037,.062,.095) * wisp * wisp, 1.);
  `,
  press: `
    float steam = texture2D(mist, v * vec2(3.,1.6) - vec2(.014,.105) * time).r;
    float vents = smoothstep(.0,.13,paint.g-paint.r+.045);
    float pulse = .55 + .45 * sin(time * 1.8 + 5. * v.x);
    vec3 haze = vec3(.066,.096,.108) * smoothstep(.38,.77,steam);
    gl_FragColor = vec4(.43 * paint + haze * vents * pulse + .005, 1.);
  `,
  quay: `
    float clouds = texture2D(mist, v * vec2(1.9,3.7) - time * vec2(.022,.006)).r;
    float lantern = smoothstep(.25,.68,paint.r-paint.b);
    float water = smoothstep(.026,.09,paint.b - paint.r);
    float wave = texture2D(mist, v * vec2(15.,60.) - time * vec2(.04,.16)).r;
    vec3 base = mix(paint,vec3(light),.24) * .29 + vec3(.028,.056,.08) * water * wave * wave;
    gl_FragColor = vec4(base + vec3(.09,.041,.007) * lantern * clouds + vec3(.011,.014,.038) * clouds, 1.);
  `,
  thunder: `
        // Leave the warm foreground branches, temple roofs and bells above the mist.
        float valley = smoothstep(-.04, .19, paint.b - paint.r + .035) * (1. - smoothstep(.77, .96, v.y));
        float high = texture2D(mist, v * vec2(1.55, 2.3) - time * vec2(.012, .002)).r;
        float low = texture2D(mist, v * vec2(2.45, 4.8) - time * vec2(.039, .006)).r;
        float veil = .43 * smoothstep(.32, .73, high) + .44 * smoothstep(.43, .72, low);
        vec3 base = mix(vec3(light), paint, .76) * vec3(.44, .47, .55) / (1. + .8 * light);
        vec3 haze = mix(vec3(.048, .063, .115), vec3(.23, .24, .34), .55 * high + .45 * low);
        gl_FragColor = vec4(.49 * mix(base, haze, valley * veil) + vec3(.004, .005, .012), 1.);
  `,
};

// The painting spans this many metres at the lower waterline. Far outside it the
// reflection fades into the scene fog, including at shallow menu camera angles.
export const ground = {
  classic: { span: 100, y: -4.6 },
  frost: { span: 94, y: -4.8 },
  quay: { span: 116, y: -3.4 },
};

const terrainVertex = `
  varying vec2 v, groundPoint;
  uniform float span;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    groundPoint = world.xz;
    v = .5 + groundPoint * vec2(1., -1.) / span;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

const panoramaVertex = `
  ${SKY_CROP}
  varying vec2 v;
  void main() {
    v = .5 + (uv - .5) * crop();
    gl_Position = vec4(position.xy, 1., 1.);
  }`;

// A soft cast shadow under the foundation and a deeper contact band. Account
// for the octagon's diagonal sides so its corners do not float above the ice.
export const groundShade = `
  vec2 p = abs(groundPoint - vec2(1.12, -.94));
  float dist = length(p) - extent.x;
  #ifdef CLASSIC
    float ring = abs(length(groundPoint)-extent.x-3.1);
    float edge = 1.-smoothstep(2.2,4.6,ring);
    gl_FragColor.rgb = mix(gl_FragColor.rgb,vec3(.012,.053,.047)+.017*ripple,edge*.83);
    dist = min(dist,abs(length(p)-extent.x-6.6)-1.3);
  #endif
  #ifdef QUAY
    vec2 q = p - extent - vec2(1., 7.);
    dist = max(q.x, q.y);
  #endif
  #ifdef FROST
    float radial = max(max(p.x, p.y), dot(p,vec2(.70710678)));
    dist = radial - extent.x;
    float channel = 1.-smoothstep(1.,6.,abs(dist-4.));
    gl_FragColor.rgb = mix(gl_FragColor.rgb,vec3(.007,.055,.108)+vec3(.008,.047,.046)*wisp,channel*.61);
    // Distance to the nearest crystal plinth in the folded octant.
    vec2 local = vec2(radial, min(min(p.x,p.y), abs(p.x-p.y)*.70710678));
    dist = min(dist, length(local - vec2(extent.x + 2.65,0.)) - 1.84);
  #endif
  gl_FragColor.rgb *= .29 + .71 * smoothstep(-.3, 4.8, dist);
  float farEdge = max(abs(v.x - .5), abs(v.y - .5));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, smoothstep(.43,.69,farEdge));`;

export function arenaSky(id: ArenaId, shape: ArenaShape, time: Clock, reduced: boolean, mist: THREE.Texture): THREE.Mesh {
  const terrain = id === "classic" || id === "frost" || id === "quay" ? ground[id] : null;
  const extent = shape.kind === "rect" ? new THREE.Vector2(shape.halfWidth, shape.halfDepth)
    : new THREE.Vector2().setScalar(shape.kind === "circle" ? shape.radius : shape.apothem);
  const mat = new THREE.ShaderMaterial({
    defines: { [id.toUpperCase()]: 1 },
    uniforms: {
      time,
      sky: { value: arenaTexture(`${id}-sky`) },
      mist: { value: mist },
      extent: { value: extent },
      span: { value: terrain?.span ?? 1 },
      haze: { value: new THREE.Color(ARENA_LOOKS[id].ambience.background) },
    },
    depthWrite: !!terrain,
    vertexShader: terrain ? terrainVertex : panoramaVertex,
    fragmentShader: `
      uniform float time;
      uniform sampler2D sky, mist;
      varying vec2 v;
      ${terrain ? "varying vec2 groundPoint; uniform vec2 extent; uniform vec3 haze;" : ""}
      void main() {
        vec2 at = ${terrain ? "1. - abs(mod(v, 2.) - 1.)" : "v"};
        vec3 paint = texture2D(sky, at).rgb;
        float light = dot(paint, vec3(.213, .715, .072));
        ${weather[id]}
        ${terrain ? groundShade : ""}
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  if (terrain) {
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = terrain.y;
    mesh.scale.setScalar(250);
  } else mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  if (!reduced && id === "thunder") mesh.add(templeSilk(time, mist, weather.thunder));
  return mesh;
}
