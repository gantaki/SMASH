// Outside the playable boundary. The masonry shares a batch, the hot metal another.
// Rotating parts stay separate and copies share geometry. Use the existing sun for contact shadows.
import * as THREE from "three";
import type { ArenaId, ArenaShape } from "@smash/content";
import type { MatchState } from "@smash/sim";
import { hash } from "../arenaLook.ts";
import { TAU } from "../gfx.ts";
import { StaticSet } from "../kit/StaticSet.ts";
import { toon } from "../toon.ts";
import { cylinderInMetres, drawnPaint, laidInMetres } from "../kit/drawn.ts";
import { quayPennants } from "./SkyCloth.ts";
import { vapour } from "./Vapour.ts";
import { arenaSky } from "./ArenaSky.ts";
import { lowerWorld } from "./LowerWorld.ts";
import { outskirts } from "./Outskirts.ts";
import { noiseTexture } from "../kit/noiseTexture.ts";
import { windblownLeaves } from "./Leaves.ts";

const BOTH = [-1, 1] as const;
const DARK = 0x232433;
const BRASS = 0xb77c37;
const GOLD = 0xe3b762;
const IRON = 0x424753;
const TEAL = 0x285255;

// Metres per tile and the linear gain that keeps the original palette under the ink.
// A local cache lets the moving and stationary pieces use the same textures.
const surfaces = {
  "stone-grain": [1.55, 2.25, 2.4, 2.85],
  "stone-block": [0, 2.15, 2.28, 2.5],
  "ice-wall": [3.5, 2.2, 1.58, 1.13],
  "glacial-ice": [3.3, 1.4, 1.24, 1.03],
  "iron-plate": [2.6, 8, 12, 15],
  "roof-tiles": [2.65, 4, 10, 12],
  steel: [2.3, 3, 3.3, 3.6],
  bronze: [1.9, 2.95, 6.6, 10.5],
  oak: [1.8, 2.45, 10.6, 20],
  basalt: [2.7, 7, 9, 9],
  snow: [2.7, 1.13, 1.06, 1],
  roses: [1.95, .76, 1.25, 1.25],
  hedge: [1.45, 1.1, 1.32, 1.18],
} as const;

type Surface = keyof typeof surfaces;

class Parts {
  private readonly set = new StaticSet();
  private readonly materials = new Map<Surface, THREE.MeshToonMaterial>();
  hot?: THREE.MeshToonMaterial;
  private readonly origin = new THREE.Matrix4();

  constructor(public surface: Surface) {
    this.set.base = this.origin;
  }

  at(x: number, y: number, z: number, yaw = 0): void {
    this.origin.makeRotationY(yaw).setPosition(x, y, z);
  }

  private material(id: Surface): THREE.MeshToonMaterial {
    let m = this.materials.get(id);
    if (!m) {
      m = drawnPaint(id, id === "stone-block" ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping);
      const [, r, g, b] = surfaces[id];
      m.color.setRGB(r, g, b);
      if (id === "glacial-ice") m.emissive.set(0x174057);
      this.materials.set(id, m);
    }
    return m;
  }

  add(geo: THREE.BufferGeometry, colour: number, x: number, y: number, z: number, rz = 0, rx = 0): void {
    const id = colour === BRASS || colour === GOLD ? "bronze" : colour === IRON ? "steel" : this.surface;
    const tile = surfaces[id][0];
    if (colour === HOT) {
      if (!this.hot) {
        this.hot = toon(0xff8328);
        this.hot.emissive.set(0xea4110);
      }
      this.set.place(this.hot, geo, { x, y, z, rz, rx }, { cast: false });
    } else {
      if (geo instanceof THREE.CylinderGeometry && tile) {
        cylinderInMetres(geo, tile);
      } else if (geo instanceof THREE.TorusGeometry) {
        const uv = geo.getAttribute("uv");
        const repeats = Math.round(TAU * geo.parameters.radius / tile);
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * repeats);
      } else if (geo instanceof THREE.BoxGeometry && tile) {
        const { width, height, depth } = geo.parameters;
        const grain = id !== "oak" ? "y" : width > Math.max(height, depth) ? "x" : depth > height ? "z" : "y";
        laidInMetres(geo, tile, grain);
      }
      const cast = id === "glacial-ice" || id === "roses" || id === "stone-block" || id === "roof-tiles";
      this.set.place(this.material(id), geo, { x, y, z, rz, rx }, { color: colour, cast });
    }
    geo.dispose();
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, colour: number, roll = 0): void {
    this.add(new THREE.BoxGeometry(w, h, d), colour, x, y, z, roll);
  }

  post(x: number, y: number, z: number, top: number, foot: number, h: number, colour: number, sides = 8): void {
    this.add(new THREE.CylinderGeometry(top, foot, h, sides), colour, x, y, z);
  }

  vent(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.origin);
  }

  build(rotating = false): THREE.Group {
    const group = this.set.build();
    if (rotating) return group;
    // Bake occlusion underneath overhangs and around the foundation in vertex colour.
    for (const mesh of group.children) {
      if (!(mesh instanceof THREE.Mesh)) continue;
      const ice = mesh.material === this.materials.get("glacial-ice");
      const { position, normal, color } = mesh.geometry.attributes;
      for (let i = 0; i < color.count; i++) {
        const y = position.getY(i);
        const shade = (.6 + .4 * Math.min(1, Math.max(0, (y + 3) / 3))) * (.86 + .14 * normal.getY(i));
        const gain = ice ? shade * (.63 + Math.max(0, y) * .5) : shade;
        color.setXYZ(i, color.getX(i) * gain, color.getY(i) * gain, color.getZ(i) * gain);
      }
    }
    return group;
  }
}

const HOT = 0xff8124;

/** A rose-covered arcade on a projecting sandstone corbel. */
function garden(p: Parts, seed: number): void {
  p.surface = "stone-grain";
  const stone = 0xac9781;
  const trim = 0xdbc6a6;
  p.box(0, -.58, 0, 5.9, .8, 2.3, 0x63554b);
  p.box(0, -.1, 0, 6.3, .24, 2.5, 0x918677);
  for (const s of BOTH) {
    p.box(0, .04, s, 6.28, .15, .18, 0xbab099);
    p.box(0, .02, s*.78, 5.99, .1, .09, BRASS);
  }
  for (let i = -3; i <= 3; i++) {
    p.box(i * .82, .04, 0, .79, .11, 1.42, 0xab9f91);
  }
  p.surface = "hedge";
  for (let i = -3; i <= 3; i++) {
    const k = hash(seed * 71 + i + .3);
    p.post(.78*i, -.9*k, -1.2, .42, .04, 2.45*k, 0x99af88, 6);
    p.add(new THREE.IcosahedronGeometry(.42 + k*.13), k > .5 ? 0xe7edb5 : 0xb4d2a7, i*.84, .15, -1.09);
  }
  p.surface = "stone-grain";
  for (const s of BOTH) {
    const x = 2.27 * s;
    p.post(x, -1.95, 0, .86, .36, 2.4, 0x836652);
    p.box(x, .27, 0, 1.04, .54, 1.04, stone);
    p.post(x, 1.66, 0, .33, .43, 2.52, trim, 12);
    for (const y of [.56, 2.64, 2.83]) p.post(x, y, 0, .48, .49, .14, y === 2.64 ? BRASS : stone);
    p.box(x, 3, 0, 1.05, .24, 1.05, trim);
  }
  p.surface = "stone-block";
  for (let j = -5; j <= 5; j++) {
    const a = j * Math.PI / 11;
    p.box(2.25 * Math.sin(a), 3.11 + 2.25 * Math.cos(a), 0, .67, j ? .52 : .86, .79, j ? stone : GOLD, -a);
  }
  // Merge overlapping clumps into a rambling rose canopy. Keep some voussoirs exposed.
  p.surface = "roses";
  for (let j = 0; j < 16; j++) {
    const a = (j / 15 - .5) * Math.PI;
    const x = Math.sin(a) * 2.28, y = 3.43 + Math.cos(a) * 2.26;
    const k = hash(seed * 8 + j);
    if (k < .16) continue;
    const bush = new THREE.IcosahedronGeometry(.41 + k * .29, 1).scale(1, .82, 1.12);
    const uv = bush.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i)*1.65 + k, uv.getY(i)*.86 + k);
    p.add(bush, k > .48 ? 0xffebe0 : 0xcbd4aa, x, y, .23*Math.sin(j*2.1), -a);
    if (k > .58) p.post(x, y - k * .79, .37, .33, .045, k * 1.97, 0xdfdaaf, 6);
  }
}

/** A basalt crucible with a ribbed fire grate, exhaust stacks and a pair of chains. */
function furnace(p: Parts, vents: THREE.Vector3[]): void {
  p.surface = "iron-plate";
  p.post(0, -.75, 0, 2.28, 1.58, 4.45, DARK);
  for (const y of [-2.46, -.88, .66, 1.43]) p.post(0, y, 0, 2.29, 2.29, .22, y > 1 ? BRASS : IRON);
  p.post(0, 1.6, 0, 1.55, 1.55, .14, HOT, 12);
  for (let j = -2; j <= 2; j++) p.box(j * .57, 1.74, 0, .26, .19, 2.92 - .28 * j * j, DARK);
  for (const s of BOTH) {
    p.post(s * 1.75, 1.53, -.94, .46, .69, 3.5, IRON);
    for (const y of [2.23, 3.12]) p.post(s * 1.75, y, -.94, .58, .58, .2, BRASS);
    vents.push(p.vent(s * 1.75, 3.29, -.94));
    p.post(s * 1.75, 3.29, -.94, .36, .38, .06, HOT);
    for (let k = 0; k < 8; k++) {
      const link = new THREE.TorusGeometry(.28, .085, 4, 9).scale(1, 1.5, 1).rotateY(k % 2 * Math.PI / 2);
      p.add(link, 0x6f5143, s * (1.9 + k * .36), .98 - k * .56, .34, s * .55);
    }
    for (let j = -1; j <= 1; j++) p.box(s * 2.04, .03, j * .38, .13, .84, .19, HOT);
  }
}

/** Glacier fans and icicles outside the parapet. */
function glacier(p: Parts, seed: number): void {
  p.surface = "ice-wall";
  p.post(0, -2.35, 0, 2.41, 1.86, 4.85, 0x47769e, 7);
  p.surface = "snow";
  p.post(0, -.07, 0, 2.16, 2.4, .46, 0xbcd7e4, 7);
  p.surface = "glacial-ice";
  for (let j = -3; j <= 3; j++) {
    const k = hash(19 * seed + j * 2.9);
    const h = (4.6 - Math.abs(j)) * (.64 + k * .5);
    const a = -.24 * j, x = .48 * j, z = k * 1.62 - .96;
    p.post(x, -.6 - k, -1.6 + Math.abs(j)*.23, .31, .01, 1.25+k*1.8, 0xc9faff, 5);
    const r = .37 + k * .35;
    // Break up the profile and give each face its own normal and continuous ice veins.
    const crystal = new THREE.CylinderGeometry(r * .73, r, h, 5, 1, true, k).toNonIndexed();
    const tip = new THREE.ConeGeometry(r*.73, .66 + k*.75, 5, 1, true, k).toNonIndexed();
    tip.translate(0, (h + .66 + k*.75)*.5, 0);
    for (const g of [crystal, tip]) {
      g.computeVertexNormals();
      laidInMetres(g, surfaces["glacial-ice"][0]);
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i)+k, uv.getY(i)+k);
      p.add(g, g === tip ? 0xffffff : j % 2 ? 0xadbedf : 0xc7f6fa, x - Math.sin(a)*h*.45, h*.45*Math.cos(a), z, a);
    }
  }
}

/** A gear lying flat in a drive housing, or an upright paddle wheel with two rims. */
function rotor(mill: boolean): THREE.Group {
  const p = new Parts(mill ? "oak" : "steel");
  const wood = 0x845531;
  const count = mill ? 12 : 18;
  const r = mill ? 2.36 : 2.12;
  for (const z of mill ? [-.55, .55] : [0]) {
    for (const [scale, thickness, colour] of [[1, .19, mill ? wood : BRASS], [.87, .072, mill ? IRON : GOLD]] as const) {
      p.add(new THREE.TorusGeometry(r * scale, thickness, 5, 36), colour, 0, 0, z);
    }
    for (let i = 0; i < 4; i++) p.box(0, 0, z, .26, r * 1.98, .21, mill ? wood : BRASS, i * Math.PI / 4);
  }
  for (let i = 0; i < count; i++) {
    const a = i * TAU / count;
    for (const side of BOTH) {
      const bolt = new THREE.CylinderGeometry(.084, .108, .096, 6);
      p.add(bolt, mill ? GOLD : IRON, Math.sin(a)*r, Math.cos(a)*r, side * (mill ? .755 : .22), 0, Math.PI/2);
    }
    p.box(Math.sin(a)*r, Math.cos(a)*r, 0, mill ? .18 : .44, mill ? .78 : .58, mill ? 1.53 : .42, mill ? 0xa36135 : BRASS, -a);
  }
  for (const [radius, depth, colour] of [[.71, .59, DARK], [.54, 1.42, BRASS], [.34, 1.67, IRON], [.21, 1.75, GOLD]] as const) {
    p.add(new THREE.CylinderGeometry(radius,radius,depth,10), colour, 0, 0, 0, 0, Math.PI / 2);
  }
  return p.build(true);
}

function drive(p: Parts, vents: THREE.Vector3[]): void {
  p.surface = "iron-plate";
  p.box(0, -1.34, 0, 5.84, 1.94, 5.94, DARK);
  p.box(0, -.39, 0, 5.74, .18, 5.84, TEAL);
  for (const s of BOTH) {
    p.box(s*2.7, -.4, 0, .21, .46, 5.93, BRASS);
    p.box(0, -.4, s*2.78, 5.41, .45, .19, BRASS);
    vents.push(p.vent(2*s, 2.1, -2.27));
    p.post(2*s, .8, -2.27, .44, .47, 2.46, TEAL);
    for (const y of [.08, 1.11, 1.96]) p.post(2*s, y, -2.27, .52, .52, .18, BRASS);
    p.post(2*s, 2.08, -2.27, .31, .31, .08, DARK);
  }
}

/** Thick courses, ribs and corbels below the existing playable lip. */
function foundation(p: Parts, id: ArenaId, shape: ArenaShape): void {
  const n = shape.kind === "polygon" ? shape.sides : shape.kind === "rect" ? 4 : 32;
  const base = id === "classic" ? 0x625449 : id === "frost" ? 0x2b4f73 : id === "forge" ? 0x38292b : 0x193235;
  const band = id === "classic" ? 0x96795e : id === "frost" ? 0x70abca : BRASS;
  for (let i = 0; i < n; i++) {
    const a = i*TAU/n;
    const r = shape.kind === "polygon" ? shape.apothem : shape.kind === "circle" ? shape.radius : i%2 ? shape.halfWidth : shape.halfDepth;
    const width = shape.kind === "rect" ? 2*(i%2 ? shape.halfDepth : shape.halfWidth) : 2*r*Math.tan(Math.PI/n);
    p.at(Math.sin(a)*(r-.26), 0, Math.cos(a)*(r-.26), a);
    p.box(0,-1.85,0,width+.18,1.95, .62,base);
    p.box(0,-1.19,0,width+.29,.19,.89,band);
    p.box(0,-2.75,0,width+.08,.22,.7,DARK);
    const count = Math.ceil(width/3.6);
    for (let j=0; j<count; j++) {
      const x = ((j+.5)/count-.5)*width;
      const length = hash(i*81+j*.54)*1.4 + 1.25;
      p.box(x,-1.95,.42,.48,1.65,.42,base);
      p.box(x,-1.65,.65,.3,.29,.08,band,Math.PI/4);
      p.post(x, -2.33-length*.5, 0, .62, .19, length, base, 5);
    }
  }
}

function sluice(p: Parts, side: number): void {
  p.surface = "oak";
  p.box(0, 2.45, -.18, 6.08, 5.35, .4, 0x2e2529);
  p.box(0, 5.18, .46, 6.65, .31, 1.63, 0x542e20);
  p.box(0, 5.34, .46, 6.85, .14, 1.68, BRASS);
  p.surface = "steel";
  p.box(0, .02, .91, 6, .1, 1.91, 0x32505a);
  p.box(0, .1, 1.81, 6.24, .23, .16, IRON);
  p.surface = "roof-tiles";
  p.add(new THREE.BoxGeometry(6.91,.15,1.87), 0x9a5434, 0, 5.49, .5, 0, .16);
  p.surface = "oak";
  p.post(side*3, 6.6, .43, .052, .078, 2.85, 0x70482a);
  p.post(side*3, 8.07, .43, .046, .14, .3, GOLD);
  for (const s of BOTH) {
    p.box(s*3, 2.44, .07, .35, 5.04, 1.1, 0x603622);
    p.box(s*3, .38, .22, .64, .83, 1.26, 0x736050);
    for (const y of [1.16, 4.67]) p.box(s*3, y, .08, .47, .16, 1.16, BRASS);
  }
}

export class Scenery {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly particles = new THREE.Group();
  private readonly rotors: THREE.Object3D[] = [];
  private readonly wheels: THREE.InstancedMesh[] = [];
  private readonly travel = { value: 0 };
  private readonly driveWidth: number;
  private readonly heat?: THREE.MeshToonMaterial;

  constructor(id: ArenaId, shape: ArenaShape, private readonly reduced: boolean) {
    const mist = noiseTexture();
    this.group.add(arenaSky(id, shape, this.time, reduced, mist), this.particles);
    if ((id === "forge" || id === "thunder") && shape.kind === "polygon") {
      this.group.add(lowerWorld(id, shape.apothem, shape.sides, this.time, mist));
    } else if (id !== "forge" && id !== "thunder") {
      this.group.add(outskirts(id, shape, this.time, this.travel, mist));
    }
    this.driveWidth = shape.kind === "rect" ? shape.halfWidth : 0;
    if (!reduced && (id === "classic" || id === "thunder")) this.particles.add(windblownLeaves(this.time, id === "classic"));
    if (id === "thunder") return;

    const parts = new Parts(id === "classic" ? "stone-grain" : id === "frost" ? "ice-wall" : id === "forge" ? "basalt" : "iron-plate");
    if (id !== "quay") foundation(parts, id, shape);
    const vents: THREE.Vector3[] = [];
    if (shape.kind === "rect") {
      const mill = id === "quay";
      // All copies of a moving part share one batch per surface.
      for (const model of rotor(mill).children) {
        if (!(model instanceof THREE.Mesh)) continue;
        const batch = new THREE.InstancedMesh(model.geometry, model.material, mill ? 2 : 4);
        batch.receiveShadow = true;
        batch.castShadow = this.wheels.length === 0;
        batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.wheels.push(batch);
        this.group.add(batch);
      }
      if (mill) this.group.add(quayPennants(this.time, -shape.halfDepth - 1.48));
      for (const side of BOTH) for (const row of BOTH) {
        if (mill && row === 1) continue;
        const wheel = new THREE.Object3D();
        if (mill) {
          // Mounted on the house fronts, clear of the walkable bank and the water lane.
          parts.at(side * 12.65, 0, -shape.halfDepth - 1.91);
          sluice(parts, side);
          wheel.position.set(side * 12.65, 2.52, -shape.halfDepth - 1.07);
          vents.push(parts.vent(-2, .18, 1.05), parts.vent(1.85, .18, 1.05));
        } else {
          const x = side * (shape.halfWidth + 3.02), z = row * shape.halfDepth * .61;
          parts.at(x, 0, z, -side * Math.PI / 2);
          drive(parts, vents);
          wheel.position.set(x, .08, z);
          wheel.rotation.x = -Math.PI / 2;
        }
        this.rotors.push(wheel);
        wheel.updateMatrix();
        for (const batch of this.wheels) batch.setMatrixAt(this.rotors.length - 1, wheel.matrix);
      }
    } else {
      const n = shape.kind === "polygon" ? shape.sides : 10;
      const radius = shape.kind === "polygon" ? shape.apothem : shape.radius;
      for (let i = 0; i < n; i++) {
        const a = (i + (id === "classic" ? .5 : 0)) * TAU / n;
        const r = radius + (id === "classic" ? 1.5 : 2.65);
        parts.at(Math.sin(a)*r, 0, Math.cos(a)*r, a + Math.PI);
        if (id === "classic") garden(parts, i);
        if (id === "forge") furnace(parts, vents);
        if (id === "frost") glacier(parts, i);
      }
    }
    if (id === "press") {
      for (const side of BOTH) {
        parts.at(side * (this.driveWidth + 3.02), 0, 0);
        for (const x of BOTH) {
          parts.box(1.65*x,-1,0,.78,1.1,17,TEAL);
          parts.add(new THREE.CylinderGeometry(.34,.34,17,10),BRASS,1.65*x,-.14,0,0,Math.PI/2);
          for (let i=-3;i<=3;i++) parts.add(new THREE.CylinderGeometry(.45,.45,.28,10),IRON,1.65*x,-.14,i*2.35,0,Math.PI/2);
        }
      }
    }
    this.heat = parts.hot;
    this.group.add(parts.build());
    if (vents.length && !reduced) this.particles.add(vapour(id, vents, this.time));
  }

  update(time: number, press: MatchState["press"], economy = false): void {
    this.particles.visible = !economy;
    if (this.reduced) return;
    this.time.value = time;
    this.travel.value = press ? Math.min(4.5, (this.driveWidth - press.half) * .48) : 0;
    if (this.heat) this.heat.emissiveIntensity = .84 + .22*Math.sin(time*3.7) + .08*Math.cos(time*8.3);
    const turn = press ? time * .18 + (this.driveWidth - press.half) * .48 : time * .37;
    if (!this.wheels.length) return;
    for (const [i, wheel] of this.rotors.entries()) {
      wheel.rotation.z = turn * (press ? Math.sign(wheel.position.x) : 1);
      wheel.updateMatrix();
      for (const batch of this.wheels) batch.setMatrixAt(i, wheel.matrix);
    }
    for (const batch of this.wheels) batch.instanceMatrix.needsUpdate = true;
  }
}
