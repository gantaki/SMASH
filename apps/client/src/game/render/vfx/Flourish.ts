// A short signature at a release, summon or recall. Open silhouettes leave the centre
// and the floor readable. The small outer accents on orders keep the team's colour.
import type { ChampionId } from "@smash/content";
import type { ColorRepresentation } from "three";
import { combatLook } from "./CombatLight.ts";
import type { Kit } from "./kit.ts";
import { layer, pose } from "./layer.ts";

const plume = 0, fang = 1, plate = 2, thread = 3, curl = 4, prism = 5;
const motifs = {
  pyra: plume, grakk: fang, cairn: plate, lune: curl, gochu: plume,
  quill: fang, tally: plate, hush: curl, feint: prism, gulp: curl,
  wick: plume, latch: thread, fold: prism, trill: curl, haul: curl,
  borza: fang, ferro: plate, solara: prism, nagi: thread, efua: prism, muran: prism,
} satisfies Record<Exclude<ChampionId, "dummy">, number>;

const FAN = /* glsl */ `
uniform float uCount, uMotif, uTurn;
uniform vec3 uTip;
void main() {
  vec2 p = vP.xz;
  float r = length(p);
  float angle = atan(p.x, p.y + .00001) - uTurn;
  float sector = 6.2831853 / uCount;
  float a = mod(angle + .5 * sector, sector) - .5 * sector;
  float t = a / sector;
  float x = r * sin(a), y = r * cos(a);
  float w = .055 + .22 / uCount;
  float d, line;
  if (uMotif < .5) {
    // A tapering flame and its smaller, off-centre tongue.
    float h = sat((y - .34) / .56);
    float s = x - .1 * sin(6. * h + 2. * uAge) * h;
    d = max(abs(s) - w * (1. - h) * 1.3, .34 - y);
    line = abs(s + .026) + abs(y - .49) * .28;
  } else if (uMotif < 1.5) {
    d = max(abs(x + .075 * (y - .6)) + .19 * (y - .93), .39 - y);
    line = abs(x - .014) + .09 * abs(y - .56);
  } else if (uMotif < 2.5) {
    // Bevelled plates separated by narrow expansion joints.
    float j = abs(t + .22 * (r - .63));
    float bevel = .26 * max(0., j - .22);
    d = max(j - .35, abs(r - .63) + bevel - .075);
    d = min(d, max(abs(t + .09) - .19, abs(r - .78) - .024));
    line = abs(r - .663) + j * .076;
  } else if (uMotif < 3.5) {
    float bow = .49 + .19 * pow(1. - 2. * abs(t), 2.);
    d = min(abs(r - bow) - .022, max(abs(x) - .022, abs(y - .61) - .28));
    line = abs(r - bow);
  } else if (uMotif < 4.5) {
    float h = t + .5;
    d = max(abs(r - .5 - h * .28) - .096 * (1. - h), abs(t) - .41);
    line = abs(r - .54 - h * .24);
  } else {
    d = abs(x) + abs(y - .64) * .56 - w;
    line = abs(x + .04) + .16 * abs(y - .6);
  }
  float fill = 1. - smoothstep(-.012, .018, d);
  float edge = soft(d, .033);
  float tip = soft(length(vec2(x, y - .94)), .054);
  float rim = soft(r - (.39 + .05 * uAge), .049) * smoothstep(.08, .31, abs(t));
  float gleam = soft(line, .054) * fill;
  float glow = soft(max(d, 0.), .14);
  vec3 col = mix(uShade, uBody, sat(.55 + .46 * sign(x) + edge));
  col = mix(col, uHot, sat(gleam + .45 * edge));
  col = mix(col, uTip, sat(rim + tip * 2.));
  paint(col, sat(fill * .94 + rim + tip), .23 * glow + .54 * gleam + .34 * edge + tip);
}`;

export function flourish(kit: Kit, id: string, x: number, y: number, z: number, radius: number,
  face: number, duration: number, inward = false, quiet = false, team?: ColorRepresentation): void {
  const look = combatLook(id);
  if (!look) return;
  const m = layer(FAN, ["white", "white", "black"]);
  const u = m.material.uniforms;
  u.uHot!.value.setRGB(...look.hot).lerp(u.uBody!.value, .56);
  u.uBody!.value.copy(look.tint);
  u.uShade!.value.setRGB(...look.deep).multiplyScalar(.22);
  u.uTip = { value: team === undefined ? look.tint : look.tint.clone().set(team) };
  u.uMotif = { value: motifs[id as keyof typeof motifs] };
  u.uCount = { value: look.rays };
  u.uTurn = { value: 0 };
  m.rotation.y = face;
  m.renderOrder = 3;
  const still = quiet || kit.particles.crowded;
  kit.fade(m, [m.material], duration, (k) => {
    const t = inward ? 1 - k : k;
    const spread = still ? .88 : 1 - .67 * (1 - t) ** 3;
    u.uTurn!.value = still ? 0 : .08 * look.speed * t;
    pose(m, x, y, z, radius * spread, t, kit.time, (1 - k * k) * (still ? .72 : 1));
  });
}
