// Phalena's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): dust and lantern light, in her palette only
// (parts.ts). Each effect is a file of its own; this module hands them the sim's events and state:
//   Mothdust (Mothdust.ts), Moonpollen and Moonburst (Moonpollen.ts), Lullaby (Lullaby.ts), Flit and its puffs (Flit.ts),
//   Wingbeat's wind (Wingbeat.ts),
//   Eyespots (Eyespots.ts), the Lantern Moth's light (Lantern.ts), Vigil (Vigil.ts).
// The statuses she puts on are drawn on whoever carries them, from the sim's state: sleep, blind, weaken, fear, her
// slows, and regen on her friends in her own colours (not the team's). What is drawn on a unit hides with it in the fog.

import { abilityById, championList, getChampion, type Ability, type Champion, type CompanionDef } from "@smash/content";
import { championById, lanternCharges, statusOf, type ChampionUnit, type CompanionUnit, type MatchState, type SimEvent, type Unit } from "@smash/sim";
import { rgb } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import type { ChampionFx, ChampionFxFactory, FxCtx } from "../kits.ts";
import { HUSH_CODES, type HushCode } from "./codes.ts";
import { Eyespots } from "./Eyespots.ts";
import { Flit } from "./Flit.ts";
import { Lantern } from "./Lantern.ts";
import { Lullaby } from "./Lullaby.ts";
import { Moonpollen } from "./Moonpollen.ts";
import { Mothdust } from "./Mothdust.ts";
import { dustOf, hand, hushPal, pools, regenMotes, wave, wings, type Dust, type Pal, type Pools, type Wings } from "./parts.ts";
import { Vigil } from "./Vigil.ts";
import { Wingbeat } from "./Wingbeat.ts";

/** Her hand's height when she throws (m), when she raises the lantern. */
const HAND_Y = 1.15;
const LANTERN_UP = 1.5;
/** Regen of hers on a friend: motes a second, plus this many for each point of health a second it heals. */
const REGEN = { base: 4, perPoint: 3 };

const isMine = (code: string | undefined): code is HushCode => !!code && Object.hasOwn(HUSH_CODES, code);
const codeOf = (id: string | null | undefined): HushCode | undefined => {
  const c = id ? abilityById(id)?.vfx?.code : undefined;
  return isMine(c) ? c : undefined;
};

/** The champions whose kit names her codes: by champion id, each code's ability (base version). */
const KITS = new Map<string, Map<HushCode, Ability>>();
for (const ch of championList) {
  for (const a of Object.values(ch.abilities)) {
    const code = a?.vfx?.code;
    if (!a || !isMine(code)) continue;
    let m = KITS.get(ch.id);
    if (!m) KITS.set(ch.id, (m = new Map()));
    m.set(code, a);
  }
}
const kitOf = (u: Unit | undefined): Map<HushCode, Ability> | undefined => (u?.kind === "champion" ? KITS.get(u.champion) : undefined);

/** Her look, for one champion: her palette, her dust tints (from Wingbeat's ash), her wing pictures (drawn when first needed). */
interface Look {
  p: Pal;
  d: Dust;
  wings(): Wings;
}

function lookOf(ch: Champion): Look {
  const p = hushPal([rgb(ch.particles[0]), rgb(ch.particles[1])], ch.color);
  const ashHex = KITS.get(ch.id)?.get("hush_wingbeat")?.color ?? ch.color;
  let w: Wings | null = null;
  return { p, d: dustOf(ashHex, p), wings: () => (w ??= wings(p, ashHex)) };
}

class HushFx implements ChampionFx {
  private readonly pools: Pools;
  private readonly mothdust: Mothdust;
  private readonly moonpollen: Moonpollen;
  private readonly lullaby: Lullaby;
  private readonly flit: Flit;
  private readonly wingbeat: Wingbeat;
  private readonly eyespots: Eyespots;
  private readonly lantern: Lantern;
  private readonly vigil: Vigil;
  private readonly looks = new Map<string, Look>();
  private frameNo = 0;
  /** Units seen this frame under a status of hers that keeps a timer (blind, weaken, the Vigil's slow). */
  private readonly blind = new Set<number>();
  private readonly weak = new Set<number>();
  private readonly slow = new Set<number>();

  constructor(private readonly kit: Kit) {
    this.pools = pools(kit);
    this.mothdust = new Mothdust(kit, this.pools);
    this.moonpollen = new Moonpollen(kit, this.pools);
    this.lullaby = new Lullaby(kit, this.pools);
    this.flit = new Flit(kit, this.pools);
    this.wingbeat = new Wingbeat(kit, this.pools);
    this.eyespots = new Eyespots(kit, this.pools);
    this.lantern = new Lantern(kit, this.pools);
    this.vigil = new Vigil(kit, this.pools);
  }

  private look(champion: string): Look {
    let l = this.looks.get(champion);
    if (!l) this.looks.set(champion, (l = lookOf(getChampion(champion))));
    return l;
  }

  /** The look of unit `id`'s champion (a companion's owner's), if it is one of hers. */
  private lookOfUnit(state: MatchState, id: number): Look | undefined {
    const u = state.units.find((x) => x.id === id);
    const owner = u?.kind === "companion" ? state.units.find((x) => x.id === u.owner) : u;
    return owner?.kind === "champion" && KITS.has(owner.champion) ? this.look(owner.champion) : undefined;
  }

  /** Companion `u` is a Lantern Moth drawn by this module: its owner's companion names her code. */
  private lanternDef(state: MatchState, u: Unit | undefined): { def: CompanionDef; owner: ChampionUnit } | undefined {
    if (u?.kind !== "companion") return undefined;
    const owner = state.units.find((x): x is ChampionUnit => x.kind === "champion" && x.id === u.owner);
    const def = owner ? getChampion(owner.champion).companion : undefined;
    return owner && def && isMine(def.vfx?.code) && def.command.kind === "lantern" ? { def, owner } : undefined;
  }

  claims(e: SimEvent, c: FxCtx): boolean {
    switch (e.t) {
      case "abilityFire":
      case "gust":
      case "groundSpawn":
      case "groundBurst":
      case "puff":
      case "throughAlly":
      case "channelTick":
      case "cloudTouch":
        return !!codeOf(e.abilityId);
      case "projectileEnd":
        return !!codeOf(e.abilityId);
      case "blink":
        return !!kitOf(c.state.units.find((u) => u.id === e.unit))?.has("hush_flit");
      case "companionLantern":
      case "companionFeed":
      case "companionBlow":
      case "companionSummon":
      case "companionLeave":
        return !!this.lanternDef(c.state, c.state.units.find((u) => u.id === e.unit));
      default:
        return false;
    }
  }

  event(e: SimEvent, c: FxCtx): void {
    const state = c.state;
    const unit = (id: number): Unit | undefined => state.units.find((u) => u.id === id);
    switch (e.t) {
      case "abilityFire": {
        const code = codeOf(e.abilityId);
        const a = abilityById(e.abilityId);
        const l = code && this.lookOfUnit(state, e.unit);
        if (!code || !a || !l) break;
        const face = Math.atan2(e.aimX - e.x, e.aimZ - e.z);
        const dx = Math.sin(face);
        const dz = Math.cos(face);
        const seen = !c.hidden.has(e.unit);
        const h = hand(e.x, e.z, dx, dz, HAND_Y);
        if (code === "hush_mothdust" && seen) this.mothdust.release(h.x, h.y, h.z, l.p);
        else if (code === "hush_eyespots" && seen) this.eyespots.release(h.x, h.y, h.z, l.p);
        else if (code === "hush_lullaby" && seen) this.pools.glow.flare(h.x, 1.3, h.z, 1, 0.14, l.p.hot);
        else if (code === "hush_vigil" && a.kind === "channel" && seen) this.vigil.open(e.x, e.z, a.radius, h.x, LANTERN_UP, h.z, l.p);
        break;
      }
      case "gust": {
        // A wind: drawn wherever it is (a danger is never hidden by the fog).
        const l = codeOf(e.abilityId) === "hush_wingbeat" ? this.lookOfUnit(state, e.unit) : undefined;
        if (l) this.wingbeat.rise(e.x, e.z, e.radius, l.p, l.d);
        break;
      }
      case "projectileEnd": {
        const code = codeOf(e.abilityId);
        const owner = state.units.find((u) => u.kind === "champion" && u.team === e.team && KITS.has(u.champion));
        const l = owner?.kind === "champion" ? this.look(owner.champion) : undefined;
        if (!code || !l) break;
        if (code === "hush_mothdust") {
          const f = this.mothdust.last(e.id);
          if (e.reason === "hit") this.mothdust.hit(e.x, e.z, f?.dx ?? 0, f?.dz ?? 1, l.p, l.d);
          else this.mothdust.fizzle(e.x, e.z, l.p);
        } else if (code === "hush_eyespots") {
          if (e.reason === "hit") this.eyespots.hit(e.x, e.z, l.p, l.d);
          else this.mothdust.fizzle(e.x, e.z, l.p);
        }
        break;
      }
      case "groundSpawn": {
        if (codeOf(e.abilityId) !== "hush_lullaby") break;
        const g = state.grounds.find((x) => x.id === e.id);
        const a = abilityById(e.abilityId);
        const owner = g ? unit(g.owner) : undefined;
        const l = owner ? this.lookOfUnit(state, owner.id) : undefined;
        if (!l) break;
        // The seed flies from her only where she is seen (by the state now); out of the fog it starts where it lands.
        const from = owner && c.seen(owner.id, owner.x, owner.z) ? c.pos(owner) : { x: e.x, z: e.z };
        this.lullaby.spawn(e.id, e.x, e.z, e.radius, g?.delay ?? (a?.kind === "groundAoe" ? a.delay : 1), from.x, from.z, l.p);
        break;
      }
      case "groundBurst": {
        if (codeOf(e.abilityId) === "hush_moonpollen") {
          const l = e.owner !== undefined ? this.lookOfUnit(state, e.owner) : undefined;
          const ability = abilityById(e.abilityId);
          if (l && ability?.kind === "groundAoe" && ability.spendsLight) this.moonpollen.explode(e.x, e.z, e.radius, l.p);
          else if (l) this.moonpollen.burst(e.x, e.z, e.radius, l.p, l.d);
          break;
        }
        if (codeOf(e.abilityId) !== "hush_lullaby") break;
        const owner = state.units.find((u) => u.kind === "champion" && kitOf(u)?.get("hush_lullaby")?.id === e.abilityId);
        const l = owner?.kind === "champion" ? this.look(owner.champion) : undefined;
        if (l) this.lullaby.burst(e.id, l.d);
        break;
      }
      case "blink": {
        const u = unit(e.unit);
        if (!kitOf(u)?.has("hush_flit") || u?.kind !== "champion") break;
        // By the state now: the hidden set is the last frame's, and her landing may lie in fog.
        this.flit.blink(e.fromX, e.fromZ, e.toX, e.toZ, c.seen(e.unit, e.fromX, e.fromZ), c.seen(e.unit, e.toX, e.toZ), this.look(u.champion).p);
        break;
      }
      case "puff": {
        const a = abilityById(e.abilityId);
        const l = codeOf(e.abilityId) === "hush_flit" ? this.lookOfUnit(state, e.unit) : undefined;
        if (!l) break;
        const blind = a?.kind === "blink" ? a.departure?.status.find((s) => s.id === "blind")?.duration : undefined;
        // Where she left from it is always drawn (she was there to be seen). Where she lands (the puff at her feet now)
        // only where the viewer sees it: the cloud is no danger once it has blinded, and would give her away in the fog.
        if (e.landing && !c.seen(e.unit, e.x, e.z)) break;
        this.flit.puff(e.x, e.z, e.radius, blind ?? 2, l.p, l.d);
        break;
      }
      case "throughAlly": {
        const l = codeOf(e.abilityId) === "hush_mothdust" ? this.shooterLook(state, e.unit, e.abilityId) : undefined;
        const ally = unit(e.unit);
        if (!l || !ally || c.hidden.has(ally.id)) break;
        const q = c.pos(ally);
        this.mothdust.through(q.x, q.z, l.p);
        break;
      }
      case "cloudTouch": {
        if (!e.ally || codeOf(e.abilityId) !== "hush_moonpollen") break;
        const cloud = state.clouds.find((x) => x.id === e.id);
        const l = cloud ? this.lookOfUnit(state, cloud.owner) : undefined;
        const friend = unit(e.unit);
        if (!cloud || !l) break;
        // The friend it gave to, where the viewer sees them.
        const friends = friend && !c.hidden.has(friend.id) ? [c.pos(friend)] : [];
        this.moonpollen.tick(e.x, e.z, e.radius, friends, l.p);
        break;
      }
      case "channelTick": {
        if (codeOf(e.abilityId) !== "hush_vigil") break;
        const me = unit(e.unit);
        const l = this.lookOfUnit(state, e.unit);
        if (!me || !l || c.hidden.has(e.unit)) break;
        const allies: { x: number; z: number }[] = [];
        const foes: { x: number; z: number }[] = [];
        for (const u of state.units) {
          if (u.kind !== "champion" || u.dead || u.id === me.id || c.hidden.has(u.id)) continue;
          const q = c.pos(u);
          if (Math.hypot(q.x - e.x, q.z - e.z) > e.radius) continue;
          (u.team === me.team ? allies : foes).push(q);
        }
        this.vigil.tick(e.x, e.z, e.radius, allies, foes, l.p, l.d);
        break;
      }
      case "status": {
        // The foe a Wingbeat struck: a little dust where it was hit, thrown away from her.
        if (e.status !== "weaken") break;
        const src = unit(e.source);
        const u = unit(e.unit);
        if (!src || !u || !kitOf(src)?.has("hush_wingbeat") || c.hidden.has(u.id)) break;
        const q = c.pos(u);
        const s = c.pos(src);
        const d = Math.hypot(q.x - s.x, q.z - s.z) || 1;
        const l = this.lookOfUnit(state, src.id)!;
        this.wingbeat.hit(q.x, q.z, (q.x - s.x) / d, (q.z - s.z) / d, l.p, l.d);
        break;
      }
      case "companionLantern":
      case "companionFeed":
      case "companionBlow":
      case "companionSummon":
      case "companionLeave": {
        const u = unit(e.unit);
        const ld = this.lanternDef(state, u);
        if (!u || !ld || c.hidden.has(u.id)) break;
        const l = this.look(ld.owner.champion);
        const radius = ld.def.command.kind === "lantern" ? ld.def.command.radius : 0;
        const q = c.pos(u);
        if (e.t === "companionLantern") this.lantern.lit(e.x, e.z, e.radius, l.p);
        else if (e.t === "companionFeed") this.lantern.feed(u.id, q.x, q.z, radius, l.p);
        else if (e.t === "companionBlow") this.wingbeat.blow(q.x, 1.55, q.z, e.dx, e.dz, l.p, l.d);
        else this.lantern.puff(e.x, e.z, e.t === "companionLeave", l.p);
        break;
      }
      default:
        break;
    }
  }

  /** The look of whoever shot a dust through ally `allyId`: a champion of hers on that ally's team with that ability. */
  private shooterLook(state: MatchState, allyId: number, abilityId: string | null): Look | undefined {
    const ally = state.units.find((u) => u.id === allyId);
    const base = abilityId ? abilityById(abilityId) : undefined;
    const shooter = state.units.find((u): u is ChampionUnit => u.kind === "champion" && u.team === ally?.team && !!kitOf(u) && [...kitOf(u)!.values()].some((a) => a.id === abilityId || a.ex?.id === abilityId || a === base));
    return shooter ? this.look(shooter.champion) : undefined;
  }

  projectile(p: Parameters<NonNullable<ChampionFx["projectile"]>>[0], x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
    const code = codeOf(p.abilityId);
    if (code !== "hush_mothdust" && code !== "hush_eyespots") return false;
    const l = this.lookOfUnit(c.state, p.credit);
    if (!l) return false;
    // With `flight` among its hooks the view would draw no core: the module draws the head then.
    const heads = (HUSH_CODES[code].on as readonly string[]).includes("flight");
    if (code === "hush_mothdust") this.mothdust.fly(p.id, x, z, dx, dz, heads, l.p, l.d, this.frameNo, c.time, dt, c.trail?.(p));
    else this.eyespots.fly(p.id, x, z, dx, dz, heads, l.p, l.d, this.frameNo, c.time, dt, c.trail?.(p));
    return true;
  }

  cast(unit: number, x: number, z: number, dx: number, dz: number, ability: Ability, k: number, c: FxCtx, dt: number): void {
    const code = isMine(ability.vfx?.code) ? ability.vfx.code : undefined;
    if (!code || c.hidden.has(unit)) return;
    const l = this.lookOfUnit(c.state, unit);
    if (!l) return;
    const h = c.focus?.(unit) ?? hand(x, z, dx, dz, HAND_Y);
    if (code === "hush_mothdust") this.mothdust.windUp(h.x, h.y, h.z, k, l.p, dt);
    else if (code === "hush_eyespots") this.eyespots.windUp(unit, h.x, h.y, h.z, k, l.p, l.wings(), this.frameNo);
    else if (code === "hush_wingbeat") this.wingbeat.windUp(x, z, dx, dz, k, l.p, l.d, dt);
    else if (code === "hush_flit") this.flit.windUp(x, z, k, l.p, dt);
  }

  channel(unit: number, x: number, z: number, ability: Parameters<NonNullable<ChampionFx["channel"]>>[3], c: FxCtx, dt: number): void {
    if (ability.vfx?.code !== "hush_vigil") return;
    const l = this.lookOfUnit(c.state, unit);
    if (l) this.vigil.hold(unit, x, z, ability.radius, l.p, l.wings(), this.frameNo, dt, championById(c.state, unit)?.channel?.time);
  }

  frame(c: FxCtx, dt: number): void {
    const { state, hidden, time } = c;
    const frame = this.frameNo;
    this.pools.ash.update(dt);
    this.pools.glow.update(dt);
    this.lullaby.frame((id) => {
      const g = state.grounds.find((x) => x.id === id);
      return g ? g.t / g.delay : undefined;
    }, time, dt);
    this.flit.frame(time, dt);
    // Her winds, each while it blows in the sim, round her where she is drawn (a danger: whatever the fog).
    for (const g of state.gusts) {
      if (codeOf(g.abilityId) !== "hush_wingbeat") continue;
      const owner = state.units.find((u) => u.id === g.owner);
      const l = this.lookOfUnit(state, g.owner);
      if (!owner || !l) continue;
      const q = c.pos(owner);
      this.wingbeat.hold(g.id, q.x, q.z, g.radius, g.time / Math.max(1e-6, g.duration), l.p, l.d, frame, dt);
    }
    this.wingbeat.endFrame(frame);
    // Her clouds, each while it hangs in the sim (a danger or a help on the floor: drawn whatever the fog).
    for (const h of state.clouds) {
      if (codeOf(h.abilityId) !== "hush_moonpollen") continue;
      const l = this.lookOfUnit(state, h.owner);
      if (l) this.moonpollen.hold(h.id, h.x, h.z, h.radius, h.time, h.duration, l.p, frame, time, dt);
    }
    this.moonpollen.endFrame(frame);
    this.vigil.frame(frame, hidden, time, dt);
    // The Lantern Moths: each one's light, from its mode and strength in the sim.
    for (const u of state.units) {
      const ld = this.lanternDef(state, u);
      if (!ld || u.kind !== "companion" || hidden.has(u.id)) continue;
      const cmd = ld.def.command;
      if (cmd.kind !== "lantern") continue;
      const q = c.pos(u);
      const k = Math.max(0, Math.min(1, (u.light - cmd.light.base) / Math.max(1e-6, cmd.light.max - cmd.light.base)));
      const look = this.look(ld.owner.champion);
      this.lantern.hold(u.id, q.x, q.z, !u.dead && u.mode === "lantern", !u.dead && u.mode === "go", k, cmd.radius, look.p, frame, time, dt);
      const charges = lanternCharges(u, cmd);
      const blast = charges > 0 ? state.grounds.find((g) => {
        if (g.owner !== ld.owner.id || !lanternCharges(u, cmd, g)) return false;
        const ability = abilityById(g.abilityId);
        return ability?.kind === "groundAoe" && ability.spendsLight;
      }) : undefined;
      this.lantern.chargeMoths(u.id, charges, time, blast);
    }
    // Her statuses, on whoever carries them.
    this.blind.clear();
    this.weak.clear();
    this.slow.clear();
    for (const u of state.units) {
      if (u.dead || hidden.has(u.id)) continue;
      this.statuses(u, c, dt);
    }
    this.flit.retainHaze(this.blind);
    this.wingbeat.retain(this.weak);
    this.vigil.retain(this.slow);
    this.mothdust.endFrame(frame);
    this.eyespots.endFrame(frame);
    this.lullaby.endFrame(frame);
    this.lantern.endFrame(frame);
    this.frameNo++;
  }

  /** The statuses of hers on unit `u`, drawn on it. */
  private statuses(u: ChampionUnit | CompanionUnit, c: FxCtx, dt: number): void {
    const state = c.state;
    const mine = (id: Parameters<typeof statusOf>[1], code: HushCode): { s: NonNullable<ReturnType<typeof statusOf>>; l: Look } | undefined => {
      const s = statusOf(u, id);
      if (!s) return undefined;
      const src = state.units.find((x) => x.id === s.source);
      return kitOf(src)?.has(code) && src?.kind === "champion" ? { s, l: this.look(src.champion) } : undefined;
    };
    const frame = this.frameNo;
    let q: { x: number; z: number } | null = null;
    const at = (): { x: number; z: number } => (q ??= c.pos(u));
    const sleep = mine("sleep", "hush_lullaby");
    if (sleep) this.lullaby.sleeper(u.id, at().x, at().z, 1 - sleep.s.time / Math.max(1e-6, sleep.s.total), sleep.s.time, sleep.l.p, frame, c.time, dt);
    const blind = mine("blind", "hush_flit");
    if (blind) {
      this.blind.add(u.id);
      this.flit.blinded(u.id, at().x, at().z, blind.s.time / Math.max(1e-6, blind.s.total), blind.l.d, dt);
    }
    const weak = mine("weaken", "hush_wingbeat");
    if (weak) {
      this.weak.add(u.id);
      this.wingbeat.weakened(u.id, at().x, at().z, weak.s.time / Math.max(1e-6, weak.s.total), weak.l.p, weak.l.d, dt);
    }
    const fear = mine("fear", "hush_eyespots");
    if (fear) this.eyespots.feared(u.id, at().x, at().z, fear.s.time, fear.l.wings(), frame, dt);
    // Her two slows: Mothdust's fades, the Vigil's holds.
    const slowDust = mine("slow", "hush_mothdust");
    if (slowDust?.s.fading) this.mothdust.slowed(at().x, at().z, slowDust.s.time / Math.max(1e-6, slowDust.s.total), slowDust.l.p, dt);
    const slowVigil = mine("slow", "hush_vigil");
    if (slowVigil && !slowVigil.s.fading) {
      this.slow.add(u.id);
      this.vigil.slowed(u.id, at().x, at().z, slowVigil.l.p, slowVigil.l.d, dt);
    }
    // Regen of hers on a friend (from her dust, her lantern, her Vigil): in her colours.
    if (u.kind === "champion") {
      const regen = statusOf(u, "regen");
      const src = regen ? state.units.find((x) => x.id === regen.source) : undefined;
      if (regen && src?.kind === "champion" && KITS.has(src.champion)) regenMotes(this.kit, this.look(src.champion).p, at().x, at().z, REGEN.base + REGEN.perPoint * regen.amount, dt);
    }
  }

  clear(): void {
    this.pools.ash.clear();
    this.pools.glow.clear();
    this.mothdust.clear();
    this.moonpollen.clear();
    this.lullaby.clear();
    this.flit.clear();
    this.wingbeat.clear();
    this.eyespots.clear();
    this.lantern.clear();
    this.vigil.clear();
  }

  warm(kit: Kit): void {
    void kit;
    for (const id of KITS.keys()) {
      const l = this.look(id);
      const w = l.wings();
      this.pools.ash.warm();
      this.pools.glow.warm();
      this.mothdust.warm(l.p, l.d);
      this.moonpollen.warm(l.p, l.d);
      this.lullaby.warm(l.p, l.d);
      this.flit.warm(l.p, l.d);
      this.wingbeat.warm(l.p, l.d);
      this.eyespots.warm(l.p, l.d, w);
      this.lantern.warm(l.p);
      this.vigil.warm(l.p, l.d, w);
      wave(this.kit, l.p, 0, 0, 0.5, 2, 0.4);
    }
  }
}

export const hushFx: ChampionFxFactory = (kit) => new HushFx(kit);
