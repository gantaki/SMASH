// What a round is fought over besides the orb: the edge of the dais, lit in the colour of the team that is charging
// its energy on it, and the shards away from the middle. Presentation only: who holds the dais is the sim's
// `centerHold`, the shards are `state.shards`.

import * as THREE from "three";
import { rules, type ShardKind } from "@smash/content";
import { centerHold, daisRadius, type MatchState } from "@smash/sim";
import { ALLY, FOE, G, basic, canvasTexture, discard } from "./gfx.ts";
import { ShardOrb, haloTexture, type OrbStyle } from "./ShardOrb.ts";

const IDLE = 0xe8c98a;
const CONTESTED = 0xfff2d6;
/**
 * A shard is a small orb with a sign on it that says what it gives, as in Battlerite: a white plus on green for
 * health, a lightning bolt on amber for energy. It lies flat on the floor, exactly where it is taken: drawn standing
 * or floating, the tilted camera would show it a step away from the spot that has to be walked onto. `body`: the orb's own colours, light to dark; `glow`: the light it
 * throws on the floor; `ink`: its outline.
 */
const SHARD: Record<ShardKind, { body: [string, string]; glow: number; ink: string }> = {
  health: { body: ["#b6ffc9", "#19b455"], glow: 0x2fd46a, ink: "#0d3d20" },
  energy: { body: ["#fff0b0", "#f28c0f"], glow: 0xffb21f, ink: "#5a2d05" },
};
/** The orb's diameter on the field, meters, and how far over the floor it is laid (clear of the floor's own marks). */
const ORB_SIZE = 1.3;
const ORB_LIFT = 0.07;

const orbTextures = new Map<ShardKind, THREE.CanvasTexture>();
/** The orb as a picture: a lit disc in an ink ring with its sign in white, the top of the sign toward -z. Drawn once a kind. */
function orbTexture(kind: ShardKind): THREE.CanvasTexture {
  let t = orbTextures.get(kind);
  if (t) return t;
  const look = SHARD[kind];
  t = canvasTexture(160, 160, (g, w) => {
    const c = w / 2;
    const r = w * 0.36;
    // A soft halo, so the orb reads against any floor.
    const halo = g.createRadialGradient(c, c, r * 0.9, c, c, w / 2);
    halo.addColorStop(0, `${look.body[1]}aa`);
    halo.addColorStop(1, `${look.body[1]}00`);
    g.fillStyle = halo;
    g.fillRect(0, 0, w, w);
    const body = g.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.1, c, c, r);
    body.addColorStop(0, look.body[0]);
    body.addColorStop(1, look.body[1]);
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.fillStyle = body;
    g.fill();
    g.lineWidth = w * 0.045;
    g.strokeStyle = look.ink;
    g.stroke();
    // The sign: white with an ink edge, big enough to read at the game camera's distance.
    g.lineJoin = "round";
    g.lineWidth = w * 0.05;
    g.fillStyle = "#ffffff";
    g.beginPath();
    if (kind === "health") {
      const a = r * 0.62;
      const b = r * 0.2;
      for (const [x, y] of [[-b, -a], [b, -a], [b, -b], [a, -b], [a, b], [b, b], [b, a], [-b, a], [-b, b], [-a, b], [-a, -b], [-b, -b]] as const) g.lineTo(c + x, c + y);
    } else {
      for (const [x, y] of [[0.16, -0.72], [-0.38, 0.1], [-0.04, 0.1], [-0.2, 0.74], [0.4, -0.14], [0.06, -0.14]] as const) g.lineTo(c + x * r, c + y * r);
    }
    g.closePath();
    g.stroke();
    g.fill();
  });
  orbTextures.set(kind, t);
  return t;
}
const RING_LIFT = 0.035;
/** Width of the dais's edge line, meters. */
const EDGE = 0.14;

interface ShardView {
  id: number;
  group: THREE.Group;
  orb: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  mark: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  ball: ShardOrb | null;
  /** 0 = away, 1 = out: eased, so a shard grows in and shrinks out instead of popping. */
  shown: number;
}

export class ObjectivesView {
  /** Preview knobs (dev): how a shard is drawn, the ball's diameter and its height over the floor, meters. */
  static style: "decal" | OrbStyle = "decal";
  static ballSize = 0.5;
  static ballHeight = 0.8;
  private builtStyle = "";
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
    for (const v of this.shards) {
      v.ball?.dispose();
      discard(this.group, v.group);
    }
    const style = ObjectivesView.style;
    this.builtStyle = `${style}|${ObjectivesView.ballSize}`;
    this.shards = state.shards.map((s) => {
      const look = SHARD[s.kind];
      const group = new THREE.Group();
      group.position.set(s.x, 0, s.z);
      const orb = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ map: orbTexture(s.kind), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
      orb.position.y = ORB_LIFT;
      // The sign stands upright on the viewer's screen: team 0 looks toward -z, team 1 toward +z.
      orb.rotation.y = this.viewerTeam === 0 ? 0 : Math.PI;
      const glow = new THREE.Mesh(G.circle, basic(look.glow, 0.3, true));
      glow.position.y = RING_LIFT;
      // Where it lies and how close one has to come, also while it is away: the spot is learned once.
      const mark = new THREE.Mesh(G.ring, basic(look.glow, 0.25));
      mark.scale.setScalar(rules.shards.radius);
      mark.position.y = RING_LIFT;
      group.add(mark, glow, orb);
      let ball: ShardOrb | null = null;
      if (style !== "decal") {
        orb.visible = false;
        // A soft pool of the ball's light on the floor in place of the flat disc.
        glow.material.map = haloTexture(`#${look.glow.toString(16).padStart(6, "0")}`);
        glow.material.color.set(0xffffff);
        glow.material.needsUpdate = true;
        ball = new ShardOrb(s.kind, style, ObjectivesView.ballSize / 2);
        group.add(ball.group);
      }
      this.group.add(group);
      return { id: s.id, group, orb, glow, mark, ball, shown: s.alive ? 1 : 0 };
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
    if (this.shards.length !== state.shards.length || this.shards.some((v, i) => v.id !== state.shards[i]!.id) || this.builtStyle !== `${ObjectivesView.style}|${ObjectivesView.ballSize}`) this.buildShards(state);
    this.shards.forEach((v, i) => {
      const s = state.shards[i]!;
      v.shown += ((s.alive ? 1 : 0) - v.shown) * (1 - Math.exp(-dt * 12));
      const out = v.shown;
      v.orb.visible = !v.ball && out > 0.02;
      v.glow.visible = out > 0.02;
      const bob = Math.sin(time * 2.4 + i * 1.7);
      v.ball?.update(time, out, ObjectivesView.ballHeight + 0.06 * Math.sin(time * 1.6 + i * 1.7), bob);
      // A slow breath, so that it reads as something to take and not as a mark on the floor.
      v.orb.scale.setScalar((ORB_SIZE / 2) * out * (1 + 0.06 * bob));
      const pool = v.ball ? 1.6 : 1.1;
      v.glow.scale.setScalar(rules.shards.radius * (pool + 0.12 * bob) * out);
      v.glow.material.opacity = v.ball ? 0.55 + 0.1 * bob : 0.26 + 0.08 * bob;
      v.mark.material.opacity = v.ball ? 0.1 + 0.18 * out : 0.14 + 0.3 * out;
    });
  }
}
