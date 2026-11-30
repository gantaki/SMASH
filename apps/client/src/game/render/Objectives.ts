// What a round is fought over besides the orb: the edge of the dais, lit in the colour of the team that is charging
// its energy on it, and the shards away from the middle. Presentation only: who holds the dais is the sim's
// `centerHold`, the shards are `state.shards`.

import * as THREE from "three";
import { rules, type ShardKind } from "@smash/content";
import { centerHold, daisRadius, type MatchState } from "@smash/sim";
import { ALLY, FOE, G, TAU, basic, discard } from "./gfx.ts";
import { toon } from "./toon.ts";

const IDLE = 0xe8c98a;
const CONTESTED = 0xfff2d6;
/** A shard's crystal and the light it throws on the floor. */
const SHARD: Record<ShardKind, { body: number; glow: number }> = {
  health: { body: 0x63e88a, glow: 0x2fd46a },
  energy: { body: 0xffd35a, glow: 0xffb21f },
};
const RING_LIFT = 0.035;
/** Width of the dais's edge line, meters. */
const EDGE = 0.14;

interface ShardView {
  id: number;
  group: THREE.Group;
  crystal: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>;
  glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  mark: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** 0 = away, 1 = out: eased, so a shard grows in and shrinks out instead of popping. */
  shown: number;
}

export class ObjectivesView {
  readonly group = new THREE.Group();
  private readonly edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly wash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private radius = -1;
  private readonly color = new THREE.Color(IDLE);
  private readonly target = new THREE.Color(IDLE);
  private level = 0;
  private shards: ShardView[] = [];

  constructor(private readonly viewerTeam: 0 | 1) {
    this.edge = new THREE.Mesh(new THREE.BufferGeometry(), basic(IDLE, 0.3, true));
    this.edge.position.y = RING_LIFT;
    this.edge.renderOrder = -1;
    this.wash = new THREE.Mesh(G.circle, basic(IDLE, 0, true));
    this.wash.position.y = RING_LIFT - 0.01;
    this.wash.renderOrder = -1;
    this.group.add(this.wash, this.edge);
  }

  private buildShards(state: MatchState): void {
    for (const v of this.shards) discard(this.group, v.group);
    this.shards = state.shards.map((s) => {
      const look = SHARD[s.kind];
      const group = new THREE.Group();
      group.position.set(s.x, 0, s.z);
      const mat = toon(look.body);
      mat.emissive.set(look.glow);
      mat.emissiveIntensity = 0.9;
      const crystal = new THREE.Mesh(G.oct, mat);
      const glow = new THREE.Mesh(G.circle, basic(look.glow, 0.3, true));
      glow.position.y = RING_LIFT;
      // Where it lies and how close one has to come, also while it is away: the spot is learned once.
      const mark = new THREE.Mesh(G.ring, basic(look.body, 0.25));
      mark.scale.setScalar(rules.shards.radius);
      mark.position.y = RING_LIFT;
      group.add(mark, glow, crystal);
      this.group.add(group);
      return { id: s.id, group, crystal, glow, mark, shown: s.alive ? 1 : 0 };
    });
  }

  update(state: MatchState, time: number, dt: number): void {
    // ---------- the dais ----------
    const r = daisRadius(state);
    this.edge.visible = this.wash.visible = r > 0;
    if (r > 0) {
      if (r !== this.radius) {
        this.radius = r;
        this.edge.geometry.dispose();
        this.edge.geometry = new THREE.RingGeometry(r - EDGE, r, 128, 1).rotateX(-Math.PI / 2);
        this.wash.scale.setScalar(r);
      }
      const hold = centerHold(state);
      const live = state.phase === "fight";
      const held = live && hold.team !== -1;
      this.target.set(!live ? IDLE : hold.contested ? CONTESTED : held ? (hold.team === this.viewerTeam ? ALLY : FOE) : IDLE);
      const k = 1 - Math.exp(-dt * 10);
      this.color.lerp(this.target, k);
      this.level += ((held ? 1 : 0) - this.level) * k;
      // Held: a slow breath in the holder's colour. Contested: a quick flicker, nobody's colour.
      const pulse = held ? 0.5 + 0.5 * Math.sin(time * 3.2) : live && hold.contested ? 0.5 + 0.5 * Math.sin(time * 14) : 0;
      this.edge.material.color.copy(this.color);
      this.edge.material.opacity = 0.22 + this.level * (0.45 + 0.25 * pulse) + (live && hold.contested ? 0.25 * pulse : 0);
      this.wash.material.color.copy(this.color);
      this.wash.material.opacity = this.level * (0.035 + 0.025 * pulse);
    }

    // ---------- shards ----------
    if (this.shards.length !== state.shards.length || this.shards.some((v, i) => v.id !== state.shards[i]!.id)) this.buildShards(state);
    this.shards.forEach((v, i) => {
      const s = state.shards[i]!;
      v.shown += ((s.alive ? 1 : 0) - v.shown) * (1 - Math.exp(-dt * 12));
      const out = v.shown;
      v.crystal.visible = v.glow.visible = out > 0.02;
      const bob = Math.sin(time * 2.4 + i * 1.7);
      v.crystal.position.y = 0.75 + 0.1 * bob;
      v.crystal.rotation.y = (time * 1.6 + i) % TAU;
      v.crystal.scale.set(0.32 * out, 0.5 * out, 0.32 * out);
      v.glow.scale.setScalar(rules.shards.radius * (1.1 + 0.12 * bob) * out);
      v.glow.material.opacity = 0.26 + 0.08 * bob;
      v.mark.material.opacity = 0.14 + 0.3 * out;
    });
  }
}
