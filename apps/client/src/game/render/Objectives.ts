// What a round is fought over besides the orb: the edge of the dais, lit in the colour of the team that is charging
// its energy on it, the shards away from the middle, and the essences the fallen leave. Presentation only: who holds
// the dais is the sim's `centerHold`, the shards are `state.shards`, the essences `state.essences`.

import * as THREE from "three";
import { rules, type ShardKind } from "@smash/content";
import { centerHold, daisRadius, essenceRadius, type Essence, type MatchState } from "@smash/sim";
import { ALLY, FOE, FLOOR_MARK_ORDER, G, basic, discard } from "./gfx.ts";
import { LOOK, ShardOrb, haloTexture } from "./ShardOrb.ts";

const IDLE = 0xe8c98a;
const CONTESTED = 0xfff2d6;
/**
 * A shard is a small ball of light hovering over its spot (ShardOrb.ts): green for health, amber for energy. Where it is
 * taken is drawn on the floor under it, since the tilted camera shows a floating ball a little up the screen from its
 * spot: a soft pool of its light, and a faint ring as wide as the pickup radius. `glow`: its colour on the floor.
 */
const SHARD: Record<ShardKind, { glow: string }> = {
  health: { glow: "#2fd46a" },
  energy: { glow: "#ffb21f" },
};
/** The ball's diameter and the height of its centre over the floor, meters; it bobs this much up and down. */
const BALL_SIZE = 0.8;
const BALL_HEIGHT = 1.0;
const BALL_BOB = 0.06;
/** How far the pool of light reaches, in pickup radii. */
const POOL = 1.6;
const RING_LIFT = 0.035;
/** Width of the dais's edge line, meters. */
const EDGE = 0.14;

/**
 * A fallen champion's essence is a shard's ball, amber with a green rim, as much larger than a shard's as its pickup
 * circle is: twice as wide with a full bar in it. It floats higher as it grows, so a large one does not sink into the
 * floor. Its ring on the floor is in its team's colour: only that team takes it. The other team's is drawn without
 * colour, ball, halo and ring, so the viewer reads at a glance that it is not theirs to take.
 */
const ESSENCE_HALO = LOOK.essence.halo;
const ESSENCE_FOE_HALO = LOOK.essenceFoe.halo;
/** The ring under the other team's essence: grey, as its ball. */
const ESSENCE_FOE_RING = 0x9a9a9a;
const ESSENCE_LIFT = 0.55;

interface EssenceView {
  id: number;
  group: THREE.Group;
  ball: ShardOrb;
  glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  mark: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  radius: number;
  /** 0 → 1 as it appears; back to 0 once it is taken or gone, then it is removed. */
  shown: number;
  gone: boolean;
}

interface ShardView {
  id: number;
  group: THREE.Group;
  ball: ShardOrb;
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
  private readonly essences = new Map<number, EssenceView>();

  constructor(private readonly viewerTeam: 0 | 1) {
    this.edge = new THREE.Mesh(new THREE.BufferGeometry(), basic(IDLE, 0.3, true));
    this.edge.position.y = RING_LIFT;
    this.edge.renderOrder = -1;
    this.wash = new THREE.Mesh(G.circle, basic(IDLE, 0, true));
    this.wash.position.y = RING_LIFT - 0.01;
    this.wash.renderOrder = -1;
    this.group.add(this.wash, this.edge);
    // A shard's ball is built only when the shard first appears, mid-fight: one of each kind lies here hidden from the
    // start, so the scene's warm-up compiles its shaders before the fight (vfx/warm.ts warmHidden).
    for (const kind of ["health", "energy"] as const) {
      const sample = new THREE.Group();
      const glow = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ map: haloTexture(SHARD[kind].glow), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
      sample.add(glow, new ShardOrb(kind, BALL_SIZE / 2).group);
      sample.visible = false;
      this.group.add(sample);
    }
    // And an essence's, either team's, whose halos are colours of their own.
    for (const [look, halo] of [["essence", ESSENCE_HALO], ["essenceFoe", ESSENCE_FOE_HALO]] as const) {
      const sample = new THREE.Group();
      const glow = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ map: haloTexture(halo), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
      sample.add(glow, new ShardOrb(look, BALL_SIZE / 2).group);
      sample.visible = false;
      this.group.add(sample);
    }
  }

  private buildEssence(e: Essence): EssenceView {
    const radius = essenceRadius(e);
    const ours = e.team === this.viewerTeam;
    const group = new THREE.Group();
    group.position.set(e.x, 0, e.z);
    const glow = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ map: haloTexture(ours ? ESSENCE_HALO : ESSENCE_FOE_HALO), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
    glow.position.y = RING_LIFT;
    const mark = new THREE.Mesh(G.ring, basic(ours ? ALLY : ESSENCE_FOE_RING, 0));
    mark.scale.setScalar(radius);
    mark.position.y = RING_LIFT;
    const ball = new ShardOrb(ours ? "essence" : "essenceFoe", (BALL_SIZE / 2) * (radius / rules.shards.radius));
    mark.renderOrder = glow.renderOrder = FLOOR_MARK_ORDER;
    group.add(mark, glow, ball.group);
    this.group.add(group);
    const v: EssenceView = { id: e.id, group, ball, glow, mark, radius, shown: 0, gone: false };
    this.essences.set(e.id, v);
    return v;
  }

  private buildShards(state: MatchState): void {
    for (const v of this.shards) discard(this.group, v.group);
    this.shards = state.shards.map((s) => {
      const look = SHARD[s.kind];
      const group = new THREE.Group();
      group.position.set(s.x, 0, s.z);
      const glow = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ map: haloTexture(look.glow), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
      glow.position.y = RING_LIFT;
      // Where it lies and how close one has to come, also while it is away: the spot is learned once.
      const mark = new THREE.Mesh(G.ring, basic(look.glow, 0.25));
      mark.scale.setScalar(rules.shards.radius);
      mark.position.y = RING_LIFT;
      const ball = new ShardOrb(s.kind, BALL_SIZE / 2);
      // The spot is a marking on the floor: over the fog, under the telegraphs.
      mark.renderOrder = glow.renderOrder = FLOOR_MARK_ORDER;
      group.add(mark, glow, ball.group);
      this.group.add(group);
      return { id: s.id, group, ball, glow, mark, shown: s.alive ? 1 : 0 };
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
      v.glow.visible = out > 0.02;
      // A slow breath and a bob, so that it reads as something to take and not as a mark on the floor.
      const bob = Math.sin(time * 2.4 + i * 1.7);
      v.ball.update(time, out, BALL_HEIGHT + BALL_BOB * Math.sin(time * 1.6 + i * 1.7), bob);
      v.glow.scale.setScalar(rules.shards.radius * (POOL + 0.12 * bob) * out);
      v.glow.material.opacity = 0.55 + 0.1 * bob;
      v.mark.material.opacity = 0.1 + 0.18 * out;
    });

    // ---------- essences of the fallen ----------
    for (const v of this.essences.values()) v.gone = true;
    for (const e of state.essences) (this.essences.get(e.id) ?? this.buildEssence(e)).gone = false;
    for (const v of this.essences.values()) {
      v.shown += ((v.gone ? 0 : 1) - v.shown) * (1 - Math.exp(-dt * (v.gone ? 14 : 6)));
      if (v.gone && v.shown < 0.02) {
        discard(this.group, v.group);
        this.essences.delete(v.id);
        continue;
      }
      const out = v.shown;
      const bob = Math.sin(time * 2 + v.id * 1.3);
      const r = (BALL_SIZE / 2) * (v.radius / rules.shards.radius);
      v.ball.update(time, out, Math.max(BALL_HEIGHT, r + ESSENCE_LIFT) + BALL_BOB * Math.sin(time * 1.4 + v.id), bob);
      v.glow.visible = out > 0.02;
      v.glow.scale.setScalar(v.radius * (POOL + 0.12 * bob) * out);
      v.glow.material.opacity = 0.55 + 0.1 * bob;
      v.mark.material.opacity = (0.3 + 0.1 * bob) * out;
    }
  }
}
