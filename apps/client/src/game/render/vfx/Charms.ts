// Small, directional projectiles. One surface carries both the head and its wake.
// The local origin stays at the sim's collision centre, even on a point-blank shot.
import { unitById } from "@smash/sim";
import type { ChampionFxFactory } from "./kits.ts";
import { HeldLayers, layer, pose, type Palette } from "./layer.ts";

interface Charm { shape: number; pal: Palette; size: number }
const charms = new Map<string, Charm>([
  ["wick.jinx", { shape: 0, pal: ["#f1ffae", "#a1ec34", "#193016"], size: .60 }],
  ["latch.dragline", { shape: 1, pal: ["#fffbea", "#cfbdfa", "#351c48"], size: .55 }],
]);

const HEAD = /* glsl */ `
uniform float uShape, uLength, uBurst;
void main() {
  vec2 p = vec2(vP.x, vP.z * 2.4 - 1.4);
  if (uBurst > .5) {
    // The curse blinks shut.
    p = vP.xz;
    float r = length(p);
    float a = atan(p.y, p.x + .0001) + uAge * .34;
    float tooth = abs(fract(a * 4. / 6.2831853 + .5) - .5);
    float d = .37 + .38 * uAge;
    float edge = abs(r - d) + tooth * 1.17;
    float chips = 1. - smoothstep(.17, .21, edge);
    float flash = soft(r, .6) * (1. - uAge);
    vec2 q = abs(p) * 1.5;
    float ink = stroke(q.y + .7 * q.x * q.x - .31 * (1. - uAge), .045);
    vec3 col = mix(uBody, uHot, sat(.46 + 3. * (r - d) + ink));
    paint(col, sat(chips + ink + flash), .54 * chips + .58 * ink + .9 * flash);
    return;
  }
  vec2 q = abs(p);
  float d, shine;
  vec3 col;
  if (uShape < .5) {
    // Black slit, two enamel lids, green witchlight.
    d = q.y + .68 * q.x * q.x - .48;
    float pupil = length(p * vec2(2.3, 1.));
    shine = stroke(d + .087, .045) + stroke(pupil - .25, .06);
    float detail = soft(length(p - vec2(.074, .096)), .065);
    col = mix(uShade, uBody, smoothstep(.12,.19,pupil) * (1. - smoothstep(.27,.44,pupil)));
    col = mix(col, uHot, sat(shine + detail));
  } else {
    // Two recurved barbs attached to the existing strand of silk.
    d = min(q.x + .16 * q.y - .139, max(abs(q.x + p.y * .55 - .45) - .097, max(-p.y - .19, q.x - .61)));
    d = max(d, q.y - .84);
    shine = stroke(d + .08, .037);
    col = mix(uBody, uHot, sat(shine + step(0., p.x) * .68));
  }
  float body = 1. - smoothstep(-.016,.022,d);
  float rim = soft(d, .06);
  float h = max(0., -p.y);
  float bend = .13 * sin(5. * h - 14. * uTime) * sat(h);
  float wake = soft(q.x - .36 + .084 * h - bend, .081);
  float stream = soft(p.x + bend, .34);
  float taper = smoothstep(.03,.45,h) * (1. - smoothstep(.0, max(.001,uLength), h));
  float tail = (wake + stream * .62) * taper;
  vec3 base = mix(uBody, uHot, wake * .64);
  float halo = soft(max(0., d), .18) * (1. - body);
  paint(mix(base, col, body), sat(body + .52 * tail + rim * .52),
    .38 * shine * body + .53 * rim + .36 * halo + .56 * tail);
}`;

export const charmFx: ChampionFxFactory = (kit) => {
  function build() {
    const m = layer(HEAD, ["white", "white", "black"]);
    m.material.uniforms.uShape = { value: 0 };
    m.material.uniforms.uLength = { value: 0 };
    m.material.uniforms.uBurst = { value: 0 };
    m.renderOrder = 5;
    return m;
  }
  const hands = new HeldLayers(kit, build);
  const shots = new HeldLayers(kit, build);

  function tint(m: ReturnType<typeof build>, charm: Charm) {
    const u = m.material.uniforms;
    u.uShape!.value = charm.shape;
    u.uHot!.value.set(charm.pal[0]);
    u.uBody!.value.set(charm.pal[1]);
    u.uShade!.value.set(charm.pal[2]);
  }
  function draw(pool: HeldLayers, id: number, charm: Charm, x: number, z: number,
    dx: number, dz: number, size: number, dist: number, height = 1.15) {
    const m = pool.draw(id);
    tint(m, charm);
    m.material.uniforms.uLength!.value = Math.min(kit.particles.crowded ? 1.8 : 3.8, dist / size);
    pose(m, x - dx * 1.4 * size, height, z - dz * 1.4 * size, size, 0, kit.time);
    m.scale.z *= 2.4;
    m.rotation.y = Math.atan2(dx, dz);
  }
  return {
    head: (p) => charms.has(p.abilityId ?? ""),
    claims: (e) => (e.t === "abilityFire" || e.t === "projectileEnd") && charms.has(e.abilityId ?? ""),
    cast(unit, x, z, dx, dz, a, k, c) {
      const charm = charms.get(a.id);
      if (!charm || c.hidden.has(unit)) return;
      const focus = c.focus?.(unit);
      draw(hands, unit, charm, focus?.x ?? x + dx * .93, focus?.z ?? z + dz * .93, dx, dz, charm.size * (.38 + .56 * k), 0, focus?.y);
    },
    projectile(p, x, z, dx, dz, c) {
      const charm = charms.get(p.abilityId ?? "");
      if (!charm) return false;
      draw(shots, p.id, charm, x, z, dx, dz, charm.size, charm.shape === 1 ? 0 : c.trail?.(p) ?? p.dist);
      return true;
    },
    event(e, c) {
      if (e.t !== "projectileEnd" || e.reason !== "hit") return;
      const charm = charms.get(e.abilityId ?? "");
      if (!charm || charm.shape === 1) return; // Silk.stick handles Dragline.
      const m = build();
      tint(m, charm);
      m.material.uniforms.uBurst!.value = 1;
      const owner = e.owner === undefined ? undefined : unitById(c.state, e.owner);
      m.rotation.y = shots.get(e.id)?.rotation.y ?? (owner ? Math.atan2(e.x - owner.x, e.z - owner.z) : 0);
      kit.fade(m, [m.material], .28, (k) => {
        pose(m, e.x, 1.38, e.z, charm.size * (1.6 + .7 * k), k, kit.time, 1 - k * k);
      });
    },
    frame() { hands.endFrame(); shots.endFrame(); },
    clear() { hands.clear(); shots.clear(); },
    warm(k) { k.group.add(build()); },
  };
};
