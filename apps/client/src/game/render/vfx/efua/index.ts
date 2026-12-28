// Efua's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved preview
// tools/vfx-preview/kits/efua.js, «Духи»): her magic is the masks she keeps, seen through, in turquoise fire. Turquoise
// is hers and a blow, sunflower a friend or a gain. Every wind-up says the same thing: a ring of fire closes on what is
// charging and touches it at the blow; the Cowrie, a basic attack, has none.
// parts.ts: smoke, mist, walls, rings. faces.ts: the masks. engine.ts: what plays out, and what the buttons share.
// This file: which event and which unit draws what.

import { abilityById, getChampion, type Ability } from "@smash/content";
import { championById, burstingSpirit, onField, reach, spiritCommand, spiritHost, spiritOf, statusOf, statusStrength, unitById, type ChampionUnit, type CompanionUnit, type Projectile, type SimEvent } from "@smash/sim";
import * as THREE from "three";
import { TAU, rgb } from "../../gfx.ts";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { Engine, SIZE } from "./engine.ts";
import { FLOOR, V, clamp01, easeOut, mix, smooth, ss } from "./parts.ts";

const code = (id?: string | null): string | undefined => {
  const c = id ? abilityById(id)?.vfx?.code : undefined;
  return c?.startsWith("efua_") ? c : undefined;
};
// `puff`: what Shroud leaves behind; its mist is drawn with the blink.
const claimed = new Set<SimEvent["t"]>(["abilityFire", "blink", "puff", "nova", "groundSpawn", "groundBurst", "companionAttack"]);

/** How high the Spirit is drawn: hanging or on its way, and over the shoulder of who it sits on. */
const HANG = 1.75;
const SIT = 1.8;
/** How long it takes from her hand to its full size, and back into her hand once it is dismissed (s). */
const GROW = 0.3;
const RECALL = 0.35;
/** How fast it closes on an enemy it leaps onto from where it hung (a share of what is left, 1/s). */
const LEAP = 16;
/** The longest a mark of Masquerade's lasts: her Mask Circle may put the same `lento` on again (s). */
const MARK = 5;

const SNAP = rgb("#ff6a4d");
const SNAP_DARK = rgb("#7a1410");

/** Two streams of smoke behind the Spirit: chains of points dragged by its head. */
class Tail {
  private readonly p: THREE.Vector3[];
  private readonly o: THREE.Vector3[];
  private fresh = true;

  constructor(private readonly n: number, length: number, private readonly seg = length / n) {
    this.p = Array.from({ length: n + 1 }, () => V());
    this.o = this.p.map(() => V());
  }

  step(x: number, y: number, z: number, dt: number, time: number): void {
    const { p, o, seg } = this;
    const head = p[0]!;
    // Fresh, or somewhere else all at once (a swap): it hangs straight down again.
    if (this.fresh || (head.x - x) ** 2 + (head.z - z) ** 2 > 9) for (let i = 0; i <= this.n; i++) o[i]!.copy(p[i]!.set(x, y - i * seg, z));
    this.fresh = false;
    const h = Math.min(dt, 0.033);
    const v = V();
    if (h > 0) {
      const keep = 0.93 ** (h * 60);
      for (let i = 1; i <= this.n; i++) {
        const q = p[i]!;
        v.copy(q).sub(o[i]!).multiplyScalar(keep);
        o[i]!.copy(q);
        const w = time * 5 - i * 0.55;
        q.add(v);
        q.x += Math.sin(w) * 13.5 * h * h;
        q.y = Math.max(0.12, q.y + 0.8 * h * h);
        q.z += Math.cos(w * 0.8) * 10.5 * h * h;
      }
    }
    head.set(x, y, z);
    for (let r = 0; r < 4; r++) {
      for (let i = 1; i <= this.n; i++) {
        v.copy(p[i]!).sub(p[i - 1]!);
        const l = v.length() || 1;
        if (l > seg) p[i]!.addScaledVector(v, seg / l - 1);
      }
    }
  }

  at(u: number, out: THREE.Vector3): void {
    out.copy(this.p[Math.round(u * this.n)]!);
  }
}

/** What the view remembers of a Spirit it draws. */
interface Seen {
  born: number;
  owner: number;
  x: number;
  y: number;
  z: number;
  size: number;
  mode: CompanionUnit["mode"];
  /** How far from where it is it is still drawn as it leaps onto somebody from where it hung, gone in no time. */
  lag: { x: number; z: number };
  px: number;
  pz: number;
  /** Where the flight it is on (a Rush) began. */
  from: { x: number; z: number };
  /** View time of the last blow it took. */
  hurt: number;
  tails: readonly [Tail, Tail];
}

export const efuaFx: ChampionFxFactory = (kit) => {
  const e = new Engine(kit);
  const spirits = new Map<number, Seen>();
  const shots = new Map<number, { x: number; z: number; seen: boolean }>();
  /** Champions Masquerade caught: whose, and since when. */
  const marks = new Map<number, { source: number; at: number }>();
  /** Spirits whose leash broke: they are gone, not called back. */
  const snapped = new Set<number>();
  /** Efuas winding up a Rush that their Spirit will fly for, this frame: how far, and where they aim. */
  const rushing = new Map<number, { k: number; dx: number; dz: number }>();

  /** The hand her mask lives in: her left, in front of her. */
  const hand = (u: ChampionUnit, c: FxCtx): THREE.Vector3 => {
    const p = c.pos(u);
    const s = Math.sin(u.face);
    const f = Math.cos(u.face);
    return V(p.x + s * 0.4 + f * 0.4, 1.25, p.z + f * 0.4 - s * 0.4);
  };
  const isSpirit = (c: FxCtx, id: number): CompanionUnit | undefined => {
    const pet = unitById(c.state, id);
    return pet?.kind === "companion" && pet.def === "spirit" ? pet : undefined;
  };
  const shown = (u: ChampionUnit | undefined, c: FxCtx): u is ChampionUnit => !!u && onField(u) && !c.hidden.has(u.id);

  /**
   * Smoke from her hand to the Spirit: it sags and waves, and swells as it is pulled tight. `strain` (0 to 1, how near
   * it is to snapping): it straightens, reddens, thins and trembles.
   */
  function leash(a: THREE.Vector3, to: THREE.Vector3, tight: number, strain: number, seed: number): void {
    const dx = to.x - a.x;
    const dz = to.z - a.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.3) return;
    const { time } = e;
    const slack = 1 - Math.max(tight, ss(0, 0.6, strain));
    e.smoke.add(
      40,
      (u, out) => {
        const middle = Math.sin(Math.PI * u);
        const w = slack * middle;
        // A plucked string: standing waves, quicker and wider as it gives out.
        const shake = strain * 0.13 * Math.sin(Math.PI * 5 * u) * Math.sin(time * (38 + 24 * strain)) + strain * strain * 0.07 * Math.sin(Math.PI * 11 * u) * Math.sin(time * 71);
        const s = (Math.sin(u * 9 - time * 5) * 0.26 * w + shake) / l;
        out.set(a.x + dx * u - dz * s, a.y + (to.y - a.y) * u - 0.45 * w + Math.sin(u * 7 - time * 4) * 0.16 * w, a.z + dz * u + dx * s);
      },
      (u) => mix(mix(0.2, 0.5, tight) * (1 + 0.5 * tight * Math.sin(u * 16 + time * 22)), 0.12, strain),
      { a: 0.6 + 0.4 * Math.max(tight, strain), gain: 0.8 - 0.35 * strain, gold: -ss(0, 0.45, strain), seed },
    );
  }

  /** It snaps: both halves whip back to their ends, red, and a spark where it gave. */
  function snap(a: THREE.Vector3, to: THREE.Vector3): void {
    const seed = e.seed();
    e.kit.particles.emit((a.x + to.x) / 2, (a.y + to.y) / 2, (a.z + to.z) / 2, { n: 18, spd: 4, up: 0.6, col: SNAP, col2: SNAP_DARK, life: 0.4, size: 0.24, drag: 2.5 });
    e.act(0.32, (k) => {
      for (const [p, q] of [[a, to], [to, a]] as const) {
        const left = 0.5 * (1 - easeOut(k * 1.2));
        const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        e.smoke.add(
          14,
          (u, out) => {
            const w = (Math.sin(u * 9 + k * 14) * 0.7 * u * k) / l;
            out.lerpVectors(p, q, u * left);
            out.x -= (q.z - p.z) * w;
            out.z += (q.x - p.x) * w;
          },
          (u) => 0.2 * (1 - 0.6 * u) * (1 - k),
          { a: 1 - k * k, gain: 0.6, gold: -1, seed: seed + left },
        );
      }
    });
  }

  function drawSpirit(u: CompanionUnit, c: FxCtx, dt: number): void {
    const { state, time } = c;
    const owner = championById(state, u.owner);
    const p = c.pos(u);
    let s = spirits.get(u.id);
    if (!s) spirits.set(u.id, (s = { born: time, owner: u.owner, x: p.x, y: 1.25, z: p.z, size: SIZE.hand, mode: u.mode, lag: { x: 0, z: 0 }, px: p.x, pz: p.z, from: { x: p.x, z: p.z }, hurt: -9, tails: [new Tail(14, 1.5), new Tail(14, 1.15)] }));
    if (s.mode !== u.mode && u.mode === "rush") s.from = { x: p.x, z: p.z };
    if (s.mode === "hang" && u.mode === "sit") s.lag = { x: s.px - p.x, z: s.pz - p.z };
    s.mode = u.mode;
    s.px = p.x;
    s.pz = p.z;
    const near = Math.exp(-LEAP * dt);
    s.lag.x *= near;
    s.lag.z *= near;
    const seed = u.id * 3.7;
    const host = u.mode === "sit" || u.mode === "yank" ? championById(state, u.target) : undefined;
    const cmd = owner ? spiritCommand(owner) : undefined;
    const yank = u.mode === "yank" && cmd ? clamp01(1 - u.travel / Math.max(cmd.yank.windup, 1e-4)) : 0;
    const rush = rushing.get(u.owner);
    const charge = Math.max(yank, rush?.k ?? 0);
    const flying = u.mode === "rush";
    const heat = Math.max(charge, flying ? 1 : 0, 1 - (time - s.hurt) / 0.25);

    const grown = ss(0, GROW, time - s.born);
    s.size = mix(SIZE.hand, SIZE.spirit, grown) * (1 + 0.35 * smooth(charge) + (flying ? 0.25 : 0));
    s.y += ((host ? SIT : HANG) - s.y) * (1 - Math.exp(-12 * dt));
    // Drawn back before it is thrown.
    const back = rush ? 0.6 * smooth(rush.k) : 0;
    s.x = p.x + s.lag.x - (rush?.dx ?? 0) * back;
    s.z = p.z + s.lag.z - (rush?.dz ?? 0) * back;
    const y = s.y + Math.sin(time * 3 + seed) * (host ? 0.04 : 0.08);
    const yaw = charge > 0 ? TAU * smooth(clamp01(charge * 1.25)) + 0.2 : flying ? clamp01(Math.abs(u.rollX)) * Math.sign(u.rollX) * 0.7 : Math.sin(time * 1.3 + seed) * 0.5;
    e.faces.add("spirit", s.x, y, s.z, s.size, { eyes: 1 + 0.7 * heat, heat: clamp01(heat), yaw, tilt: Math.sin(time * 2.1 + seed) * 0.09, seed });
    if (charge > 0) e.charge(s.x, y, s.z, charge, 1.5, 7, seed);
    s.tails.forEach((t, i) => {
      t.step(s.x + (i ? 0.13 : -0.13) * s.size, y - 0.22 * s.size, s.z - 0.02, dt, time);
      e.smoke.add(14, (q, out) => t.at(q, out), (q) => (0.46 - 0.28 * q) * s.size, { a: 0.85 * grown, seed: seed + i * 5 });
    });
    if (flying) streak(s.x, y, s.z, u.rollX, u.rollZ, Math.min(4, Math.hypot(p.x - s.from.x, p.z - s.from.z)), 0.9, seed);

    if (shown(owner, c)) {
      const q = c.pos(owner);
      const strain = cmd ? clamp01((Math.hypot(p.x - q.x, p.z - q.z) - cmd.leash.strain) / (cmd.leash.range - cmd.leash.strain)) : 0;
      leash(hand(owner, c), V(s.x, y - 0.15, s.z), Math.max(yank, flying ? 0.5 : 0), strain, seed);
    }

    if (u.mode === "hang") {
      e.floors.add(FLOOR.mist, p.x, p.z, u.radius + 0.5, 0.4, 0.45, seed);
      // How near an enemy may come before it is on them: both sides are to see that.
      if (cmd) e.floors.add(FLOOR.sight, p.x, p.z, cmd.sit.reach, 0, 1);
    } else if (shown(host, c)) {
      const h = c.pos(host);
      if (yank > 0) e.floors.add(FLOOR.warn, h.x, h.z, 1.7, yank, ss(0, 0.2, yank), seed);
      else e.floors.add(FLOOR.mist, h.x, h.z, host.radius + 0.4, 0.4, 0.65, seed, host.team === u.team ? 1 : 0);
    }
  }

  /** A streak of smoke behind what flies along (dx, dz). */
  function streak(x: number, y: number, z: number, dx: number, dz: number, length: number, width: number, seed: number): void {
    if (length > 0.2) e.smoke.add(14, (u, out) => void out.set(x - dx * u * length, y + Math.sin(u * 12.6 + e.time * 20) * 0.05, z - dz * u * length), (u) => width * (1 - u), { gain: 1.3, seed });
  }

  /** It goes back into her hand (dismissed), or comes apart (struck down, or she is not there to take it). */
  function lose(id: number, s: Seen, c: FxCtx): void {
    const u = unitById(c.state, id);
    if (c.hidden.has(id)) return;
    const owner = championById(c.state, s.owner);
    const broke = snapped.delete(id);
    if (broke && shown(owner, c)) snap(hand(owner, c), V(s.x, s.y - 0.15, s.z));
    if (broke || !shown(owner, c) || (u?.kind === "companion" && u.hp <= 0)) {
      e.spill(s.x, s.y, s.z, 20, 3.5);
      e.act(0.35, (k) => e.faces.add("spirit", s.x, s.y + 0.6 * k, s.z, s.size * (1 + 0.2 * k), { a: (1 - k) ** 1.5, eyes: 1 - k, yaw: 2 * k, seed: id }));
      return;
    }
    e.act(
      RECALL,
      (k, now) => {
        const o = championById(now.state, s.owner);
        if (!shown(o, now)) return;
        const h = hand(o, now);
        const q = smooth(k);
        e.faces.add("spirit", mix(s.x, h.x, q), mix(s.y, h.y, q) + Math.sin(Math.PI * q) * 0.2, mix(s.z, h.z, q), mix(s.size, SIZE.hand, q), { a: 1 - k ** 6, yaw: TAU * q, seed: id });
      },
      s.owner,
    );
  }

  return {
    claims(ev: SimEvent, c: FxCtx): boolean {
      if (ev.t === "companionAttack" || ev.t === "companionLeave" || ev.t === "companionSummon") return !!isSpirit(c, ev.unit);
      // Damage already releases a mask and a spray at the target.
      if (ev.t === "projectileEnd" && ev.reason === "hit") {
        const k = code(ev.abilityId);
        return k === "efua_cowrie" || k === "efua_rush";
      }
      return "abilityId" in ev && !!code(ev.abilityId) && claimed.has(ev.t);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx): boolean {
      const k = code(p.abilityId);
      if (k !== "efua_cowrie" && k !== "efua_rush") return false;
      let s = shots.get(p.id);
      if (!s) shots.set(p.id, (s = { x, z, seen: true }));
      s.seen = true;
      const seed = p.id * 2.3;
      const flown = Math.hypot(x - s.x, z - s.z);
      if (k === "efua_cowrie") {
        e.faces.add("shell", x, 1.15, z, 0.74, { eyes: 0, yaw: c.time * 14, tilt: c.time * 9, seed });
        streak(x, 1.15, z, dx, dz, Math.min(1.4, flown), 0.44, seed);
        return true;
      }
      // Thrown from her hand: the Spirit itself, or, while it sits on somebody, one of the small ones.
      const owner = championById(c.state, p.owner);
      e.faces.add(owner && spiritOf(c.state, owner) ? "small" : "spirit", x, 1.4, z, SIZE.spirit * 1.25, { eyes: 1.7, heat: 1, yaw: dx * 0.7, seed });
      streak(x, 1.4, z, dx, dz, Math.min(4, flown), 0.9, seed);
      return true;
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx): void {
      const kind = code(a.id);
      const u = championById(c.state, unit);
      if (!kind || !u) return;
      const seed = unit * 5.3;
      if (a.kind === "groundAoe") {
        // Where it will be is told to everyone, seen or not, as the telegraph under it is.
        const at = reach(c.state, u, u.aim, a.maxRange);
        e.circle(at.x, at.z, a.radius, k, 0, seed);
      }
      if (c.hidden.has(unit)) return;
      const h = hand(u, c);
      if (a.kind === "groundAoe") e.charge(h.x, h.y, h.z, k, 0.8, 4, seed);
      else if (a.kind === "blink") e.charge(x, 1.1, z, k, 1.5, 6, seed);
      else if (kind === "efua_masquerade" && a.kind === "nova") e.masque(x, z, a.radius, k, seed);
      else if (a.kind === "nova") {
        e.charge(x, 1.1, z, k, a.radius * 0.48, 6, seed);
        const pet = burstingSpirit(c.state, u);
        if (pet && !c.hidden.has(pet.id)) {
          const q = c.pos(pet);
          e.charge(q.x, pet.mode === "sit" ? SIT : HANG, q.z, k, 1.6, 6, seed + 4);
        }
      } else if (kind === "efua_rush") {
        const pet = spiritOf(c.state, u);
        const host = pet && spiritHost(c.state, pet);
        // Off a friend or from where it hangs it is the Spirit that flies; otherwise the shot is in her hand.
        if (pet && (!host || host.team === u.team)) rushing.set(unit, { k, dx, dz });
        else {
          e.charge(h.x, h.y, h.z, k, 1.15, 7, seed);
          e.faces.add(pet ? "small" : "spirit", h.x - dx * 0.4 * k, h.y, h.z - dz * 0.4 * k, SIZE.hand + 0.45 * k, { eyes: 0.8 + k, heat: k, yaw: TAU * smooth(clamp01(k * 1.25)), seed });
        }
      }
    },

    event(ev: SimEvent, c: FxCtx): void {
      switch (ev.t) {
        case "abilityFire": {
          if (code(ev.abilityId) !== "efua_rush" || c.hidden.has(ev.unit)) break;
          const u = championById(c.state, ev.unit);
          const pet = u && spiritOf(c.state, u);
          const p = pet?.mode === "rush" ? c.pos(pet) : { x: ev.x, z: ev.z };
          if (pet?.mode === "rush" && c.hidden.has(pet.id)) break;
          e.flare(p.x, 1.4, p.z, 2.6, 0.16);
          e.spill(p.x, 1.4, p.z, 16, 4.5);
          break;
        }
        case "blink": {
          const a = ev.abilityId ? abilityById(ev.abilityId) : undefined;
          if (code(ev.abilityId) !== "efua_shroud" || a?.kind !== "blink") break;
          const from = c.seen(ev.unit, ev.fromX, ev.fromZ);
          const to = c.seen(ev.unit, ev.toX, ev.toZ);
          if (from) e.gone(ev.fromX, ev.fromZ, a.departure?.radius ?? 2.8, !!ev.swapped);
          if (to) e.come(ev.toX, ev.toZ, ev.unit);
          if (ev.swapped && from && to) {
            const seed = e.seed();
            e.act(0.4, (k) => e.smoke.add(20, (u, out) => void out.set(mix(ev.fromX, ev.toX, u), 1.5 + 0.25 * Math.sin(u * 9 + k * 8) * Math.sin(Math.PI * u), mix(ev.fromZ, ev.toZ, u)), () => 0.5, { a: 1 - k, gold: 1, seed }));
          }
          break;
        }
        case "nova": {
          if (code(ev.abilityId) === "efua_masquerade") {
            const a = abilityById(ev.abilityId);
            if (a?.kind === "nova" && a.wave) e.masqueBurst(ev.x, ev.z, ev.radius, a.wave.duration);
            break;
          }
          if (code(ev.abilityId) !== "efua_dread") break;
          const ex = ev.abilityId.endsWith(".ex");
          e.front(ev.x, ev.z, ev.radius, 0.48);
          if (ex) e.front(ev.x, ev.z, ev.radius, 0.45, { delay: 0.12 });
          e.loose(ev.x, ev.z, ev.radius - 0.25, ex ? 12 : 8, ex ? SIZE.terror : SIZE.dread, 0.6);
          e.flare(ev.x, 1.1, ev.z, 2.4, 0.14);
          e.spill(ev.x, 1, ev.z, 20, 7);
          break;
        }
        case "groundBurst": {
          if (code(ev.abilityId) !== "efua_circle") break;
          e.circleBurst(ev.x, ev.z, ev.radius, !!ev.resonant);
          // Struck through the Spirit's host: what it gives runs home to her.
          const { owner } = ev;
          if (!ev.resonant || owner === undefined || c.hidden.has(owner)) break;
          const seed = e.seed();
          e.act(
            0.7,
            (k, now) => {
              const o = championById(now.state, owner);
              if (!shown(o, now)) return;
              const h = hand(o, now);
              for (let i = 0; i < 5; i++) {
                const a = i * 1.26;
                e.smoke.add(
                  8,
                  (u, out) => {
                    const q = smooth(clamp01(k * 1.35 - i * 0.05 - u * 0.16));
                    out.set(mix(ev.x + Math.cos(a) * 0.7, h.x, q), mix(1, h.y, q) + Math.sin(Math.PI * q) * (1 + 0.2 * i), mix(ev.z + Math.sin(a) * 0.7, h.z, q));
                  },
                  (u) => 0.34 * (1 - u),
                  { a: Math.sin(Math.PI * clamp01(k * 1.05)) ** 0.5, gain: 1.2, gold: 1, seed: seed + i },
                );
              }
            },
            owner,
          );
          break;
        }
        case "companionAttack":
          if (!isSpirit(c, ev.unit)) break;
          e.front(ev.x, ev.z, 1.7, 0.34);
          e.flare(ev.x, 1.5, ev.z, 2.8, 0.16);
          e.spill(ev.x, 1.1, ev.z, 26, 6);
          break;
        case "companionLeave":
          if (ev.snapped && spirits.has(ev.unit)) snapped.add(ev.unit);
          break;
        case "companionSpirit": {
          if (ev.host < 0 || ev.rush || !isSpirit(c, ev.unit) || c.hidden.has(ev.host)) break;
          const gold = unitById(c.state, ev.host)?.team === unitById(c.state, ev.unit)?.team;
          e.spill(ev.x, 1.6, ev.z, 14, 3, {}, gold);
          e.front(ev.x, ev.z, 1.25, 0.36, { gold });
          break;
        }
        case "damage": {
          const s = spirits.get(ev.target);
          if (s) s.hurt = c.time;
          const kind = code(ev.abilityId);
          if (kind === "efua_masquerade" && championById(c.state, ev.target)) marks.set(ev.target, { source: ev.source, at: c.time });
          if (c.hidden.has(ev.target) || (kind !== "efua_cowrie" && kind !== "efua_rush")) break;
          if (kind === "efua_rush") {
            e.front(ev.x, ev.z, 1.5, 0.3);
            e.flare(ev.x, 1.2, ev.z, 2, 0.13);
            e.spill(ev.x, 1.1, ev.z, 26, 6);
            break;
          }
          // A face looks out for a moment where the shell strikes; what keeps the Spirit out longer feeds it: a hit on
          // its host, or on anything while it sits on her own side.
          const seed = e.seed();
          e.act(0.3, (k) => e.faces.add("small", ev.x, 1.25, ev.z + 0.25, 0.4 + 0.3 * easeOut(k), { a: 1 - k * k, seed }), ev.target);
          e.spill(ev.x, 1.15, ev.z, 12, 4.5);
          const fed = c.state.units.some((u) => u.kind === "companion" && !u.dead && u.def === "spirit" && u.owner === ev.source && u.mode === "sit" && (u.target === ev.target || unitById(c.state, u.target)?.team === u.team));
          if (fed) {
            e.front(ev.x, ev.z, 1.4, 0.34, { gold: true });
            e.spill(ev.x, 1.2, ev.z, 10, 3, { vy: 2 }, true);
          }
          break;
        }
        default:
      }
    },

    frame(c: FxCtx, dt: number): void {
      const { state, time } = c;
      e.time = time;
      for (const g of state.grounds) if (code(g.abilityId) === "efua_circle") e.circle(g.x, g.z, g.radius, 1, clamp01(g.t / Math.max(0.01, g.delay)), g.id * 4.1);

      for (const u of state.units) {
        if (u.kind === "companion" && u.def === "spirit" && !u.dead && !c.hidden.has(u.id)) drawSpirit(u, c, dt);
        if (u.kind !== "champion" || u.champion !== "efua" || !shown(u, c)) continue;
        // Her shield: three of them stay by her.
        if (statusStrength(u, "shield") <= 0 || statusOf(u, "shield")?.source !== u.id) continue;
        const p = c.pos(u);
        const seed = u.id * 7.1;
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + time * 2.5;
          const y = 1.05 + 0.1 * Math.sin(time * 3 + i * 2);
          e.faces.add("small", p.x + Math.cos(a) * 1.05, y, p.z + Math.sin(a) * 1.05, SIZE.ward, { yaw: Math.cos(a), seed: seed + i });
          e.smoke.add(10, (q, out) => void out.set(p.x + Math.cos(a - q * 1.7) * 1.05, y, p.z + Math.sin(a - q * 1.7) * 1.05), (q) => 0.32 * (1 - q), { a: 0.8, seed: seed + i * 2 });
        }
      }

      for (const [id, s] of spirits) {
        const u = unitById(state, id);
        if (u && !u.dead && !c.hidden.has(id)) continue;
        if (!u || u.dead) lose(id, s, c);
        spirits.delete(id);
      }
      // One of them stays over everybody Masquerade caught, while their cooldowns drag.
      for (const [id, m] of marks) {
        const u = championById(state, id);
        const t = time - m.at;
        const held = u && statusOf(u, "lento");
        if (!u || !onField(u) || t > MARK || held?.source !== m.source) {
          marks.delete(id);
          continue;
        }
        if (c.hidden.has(id)) continue;
        const p = c.pos(u);
        const k = easeOut(t / 0.25);
        const a = k * ss(0, 0.3, Math.min(held.time, MARK - t));
        // At the shoulder and a little toward the camera: over the head it is lost behind the head and the health bar.
        e.faces.add("small", p.x + 0.85, mix(2.9, 1.9, k) + 0.05 * Math.sin(time * 3 + id), p.z + 0.25, mix(1.3, SIZE.mark, k), { a, eyes: 1.4, heat: 0.45, tilt: Math.sin(time * 2 + id) * 0.1, yaw: -0.35 + Math.sin(time * 1.6 + id) * 0.4, seed: id });
        e.floors.add(FLOOR.mist, p.x, p.z, u.radius + 0.35, 0.4, 0.5 * a, id);
      }
      for (const [id, s] of shots) {
        if (!s.seen) shots.delete(id);
        s.seen = false;
      }
      e.frame(c, dt);
      rushing.clear();
    },

    clear(): void {
      spirits.clear();
      shots.clear();
      marks.clear();
      snapped.clear();
      rushing.clear();
      e.clear();
    },

    warm(): void {
      // This instance was built on the warm-up's kit: its parts are all there. The flare is the one thing made on use.
      e.flare(0, 1, 0, 1, 0.2);
    },
  };
};
