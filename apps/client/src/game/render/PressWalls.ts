// The Press's two moving walls (ADR 0044; the sim's are packages/sim/src/press.ts). On each moving side a block of
// iron grows in from the wall the arena is built with to where the sim says the wall stands now, its face bristling
// with spikes; while a step is warned or under way, the floor it is about to cover is marked. Nothing is rebuilt as
// the walls move: one box and one instanced row of spikes a side, their transforms set each frame, and one quad of
// floor mark a side, all made with the world (so the warm-up has compiled their programs before the fight).

import * as THREE from "three";
import { arenaOf, arenaOutline, type MatchState } from "@smash/sim";
import { rules } from "@smash/content";
import { ICICLE_HEIGHTS, ICICLE_LENGTH, ICICLE_RADIUS, ICICLE_STEP } from "./Floor.ts";
import { spikeRow } from "./kit/spikes.ts";
import { arenaTexture } from "./arenaLook.ts";
import { masonryBox } from "./ArenaWalls.ts";
import type { Particles } from "./Particles.ts";
import { FLOOR_MARK_ORDER, rgb } from "./gfx.ts";
import { IRON_PLATE_MEAN, underDrawing } from "./kit/drawn.ts";
import { ENV_INK, addInk, inkMaterial, toon } from "./toon.ts";

/**
 * The block's riveted iron (iron-plate), a shade lighter than the rim's so its face reads against it, the drawing laid
 * this many meters to a repeat; and how tall it stands.
 */
const BLOCK_IRON = 0x4d4542;
const BLOCK_TILE = 2.4;
const BLOCK_HEIGHT = 1.15;
/** UV.x runs from either wall to its destination. The lit lip stays on that line as the wall
 * advances. Chevrons point inwards and disappear before the remaining strip gets too thin. */
function warningBand(along: number) {
  const strength = { value: 0 };
  const width = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { strength, width, lengthM: { value: along * 2 } },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -4,
    vertexShader: `
      varying vec2 v;
      void main() {
        v = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float strength, width, lengthM;
      varying vec2 v;
      void main() {
        float d = (1. - v.x) * width;
        float aa = max(.01, fwidth(d));
        float lip = 1. - smoothstep(.07 - aa, .07 + aa, d);
        float z = abs(fract((v.y - .5) * lengthM / 2.4 + .5) - .5) * 2.4;
        float arrow = (1. - smoothstep(.09, .09 + aa, abs(d - .32 - .68 * z)))
                    * (1. - smoothstep(.68, .75, z)) * smoothstep(.8, 1.25, width);
        float light = lip + .7 * arrow + .28 * exp(-5. * d);
        vec3 color = mix(vec3(.92,.065,.012), vec3(1.,.62,.14), min(1., light));
        gl_FragColor = vec4(color, strength * min(.95, .33 + .58 * light));
        #include <colorspace_fragment>
      }`,
  });
  return { strength, width, material };
}

const SPARK = rgb("#ffdd89");
const COOL = rgb("#e0450a");
/** A thinnest block, so a wall at rest (inside the rim) still has a matrix three.js can invert. */
const MIN_THICK = 1e-3;

interface Side {
  /** +1 for the wall on the positive side of the axis, -1 for the other. */
  sign: number;
  /** Placed at the wall's face; the block reaches out from it to the rim, the spikes in from it. */
  face: THREE.Group;
  block: THREE.Mesh;
  mark: THREE.Mesh;
}

export class PressWalls {
  readonly group = new THREE.Group();
  private readonly sides: Side[] = [];
  /** How far out the moving walls stand at rest (the outline's side), in the group's frame, where they close along x. */
  private readonly out: number;
  private readonly warning: ReturnType<typeof warningBand>;
  /**
   * The blocks' box, one meter thick and stretched to the block's thickness: the faces that thickness runs across
   * (its top and its ends) have their u laid again as it changes (`lay`), so the iron's drawing does not stretch.
   */
  private readonly blockGeometry: THREE.BoxGeometry;
  private readonly blockUv: Float32Array;
  private laidFor = -1;
  private moving = false;

  /** The walls of the Press, or null on an arena whose walls stand. */
  static of(state: MatchState): PressWalls | null {
    const press = arenaOf(state).press;
    const outline = arenaOutline(state);
    if (!press || outline.kind !== "rect") return null;
    return press.axis === "x" ? new PressWalls(outline.halfWidth, outline.halfDepth, 0) : new PressWalls(outline.halfDepth, outline.halfWidth, -Math.PI / 2);
  }

  /**
   * `out`: how far from the centre the moving walls stand at rest; `along`: half their length. `turn` turns the
   * group's x (the axis they close along) onto the world's axis.
   */
  private constructor(out: number, along: number, turn: number) {
    this.out = out;
    this.group.rotation.y = turn;
    const ink = inkMaterial(ENV_INK);
    const iron = toon(underDrawing(BLOCK_IRON, IRON_PLATE_MEAN), arenaTexture("iron-plate", THREE.RepeatWrapping));
    this.blockGeometry = masonryBox(1, BLOCK_HEIGHT, along * 2, BLOCK_TILE);
    this.blockUv = (this.blockGeometry.getAttribute("uv").array as Float32Array).slice();
    const spike = spikeRow(ICICLE_RADIUS, ICICLE_LENGTH);
    this.warning = warningBand(along);
    const count = Math.max(1, Math.round((along * 2) / ICICLE_STEP));
    // A unit quad lying on the floor, scaled to the band and the wall's length.
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const dummy = new THREE.Object3D();
    for (const sign of [1, -1]) {
      const face = new THREE.Group();
      const block = new THREE.Mesh(this.blockGeometry, iron);
      block.castShadow = block.receiveShadow = true;
      block.position.y = BLOCK_HEIGHT / 2;
      face.add(block);
      const spikes = new THREE.InstancedMesh(spike.geometry, spike.material, count * ICICLE_HEIGHTS.length);
      spikes.castShadow = true;
      let i = 0;
      for (let k = 0; k < count; k++) {
        ICICLE_HEIGHTS.forEach((y, row) => {
          // The upper row sits between the lower one's spikes, as on a spiked rim.
          const z = -along + ((k + 0.5 + (row % 2) * 0.5) * along * 2) / count;
          if (Math.abs(z) > along - ICICLE_STEP * 0.5) return;
          dummy.position.set(-sign * (ICICLE_LENGTH / 2 - 0.05), y + (k % 3) * 0.04, z);
          // The cone's tip (+y) turned to point in, toward the middle.
          dummy.rotation.set(0, 0, (sign * Math.PI) / 2);
          dummy.updateMatrix();
          spikes.setMatrixAt(i++, dummy.matrix);
        });
      }
      spikes.count = i;
      spikes.instanceMatrix.needsUpdate = true;
      face.add(spikes);
      addInk(face, ink, true);
      this.group.add(face);
      const mark = new THREE.Mesh(quad, this.warning.material);
      mark.position.y = 0.012;
      mark.scale.set(MIN_THICK, 1, along * 2);
      mark.renderOrder = FLOOR_MARK_ORDER;
      this.group.add(mark);
      this.sides.push({ sign, face, block, mark });
    }
    this.place(out, out, 0);
  }

  /** The walls where the sim has them, and the floor they are about to cover. */
  update(state: MatchState, particles: Particles): void {
    const p = state.press;
    if (!p) return;
    const moving = p.warn <= 0 && p.half !== p.target;
    if (this.moving && !moving && p.half === p.target && state.suddenDeath.active && !particles.crowded) {
      // A step has stopped. Four short sprays where the side plates meet the two floor rails.
      const alongX = this.group.rotation.y === 0;
      for (const { sign } of this.sides) {
        for (const rail of [-5, 5]) {
          const face = sign * (p.half - 0.15);
          particles.emit(alongX ? face : rail, 0.32, alongX ? rail : face, {
            n: 8, dx: alongX ? -sign : 0, dz: alongX ? 0 : -sign, cone: 0.65, spd: 5,
            up: 0.9, life: 0.34, size: 0.28, grav: 10, col: SPARK, col2: COOL,
          });
        }
      }
    }
    this.moving = moving;
    // Laid in over the warning, held while the wall moves, gone once it stands.
    const k = p.warn > 0 ? 1 - p.warn / rules.press.warn : moving ? 1 : 0;
    this.place(p.half, p.target, k);
  }

  private place(half: number, target: number, mark: number): void {
    const thick = Math.max(MIN_THICK, this.out - half);
    const band = Math.max(MIN_THICK, half - target);
    this.warning.strength.value = mark;
    this.warning.width.value = band;
    this.lay(thick);
    for (const s of this.sides) {
      s.face.position.x = s.sign * half;
      s.block.scale.x = thick;
      s.block.position.x = (s.sign * thick) / 2;
      s.mark.visible = mark > 0 && half > target;
      s.mark.scale.x = -s.sign * band;
      s.mark.position.x = s.sign * (target + band / 2);
    }
  }

  /** Lays the iron's u across the block's thickness again, when it has changed (only while a wall moves). */
  private lay(thick: number): void {
    if (thick === this.laidFor) return;
    this.laidFor = thick;
    const uv = this.blockGeometry.getAttribute("uv") as THREE.BufferAttribute;
    // BoxGeometry's faces: +x, -x, +y, -y, +z, -z, four vertices each; x runs along u on the last four.
    for (let i = 2 * 4; i < 6 * 4; i++) uv.setX(i, this.blockUv[i * 2]! * thick);
    uv.needsUpdate = true;
  }
}
