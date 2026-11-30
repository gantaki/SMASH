// In-match HUD: round wins and clock, the two teams' frames (portrait, health, an ally's energy), ability slots,
// centre message. A champion's own health and energy are read over its head (Overlay.ts), as in Battlerite: there is
// no bar at the bottom of the screen. Plain DOM, updated every frame.

import { ABILITY_SLOTS, STATUSES, getChampion, healthBlocks, richToPlain, rules, type AbilitySlot, type StatusId } from "@smash/content";
import { abilityBlocker, centerIncome, statusStrength, type ChampionUnit, type MatchState } from "@smash/sim";
import { ABILITY_ART, TILES } from "../ui/art.ts";
import { BlockBar } from "./render/blockBar.ts";
import { ABILITY_ICONS, CHAMPION_EMBLEMS, EX_KEY_LABEL, KEY_LABELS } from "../ui/icons.ts";

/**
 * Motes of light around the ultimate's slot while it is ready: where each starts (% of the box around the slot), how
 * far it drifts sideways (px), how big it is (px), how long one rise takes and how late it starts (s).
 */
const MOTES: readonly [x: number, y: number, dx: number, size: number, time: number, delay: number][] = [
  [8, 78, -6, 7, 1.9, 0],
  [26, 96, 4, 6, 2.3, 0.7],
  [50, 100, -3, 8, 2.1, 1.3],
  [74, 96, 5, 6, 2.5, 0.3],
  [92, 78, 6, 7, 2, 1],
  [2, 40, -5, 6, 2.4, 1.6],
  [98, 40, 5, 6, 2.2, 0.5],
  [38, 4, -4, 5, 2.6, 1.9],
  [64, 4, 4, 5, 2.4, 1.1],
];
/** Sparks thrown out of the slot the moment the bar fills, and how long they live (ms; `spark` in styles.css). */
const BURST_SPARKS = 14;
const BURST_MS = 700;

interface SlotView {
  el: HTMLElement;
  text: HTMLElement;
  last: string;
  /** The status striking the slot through right now (its colour is on the element), or null. */
  blocker: StatusId | null;
}

/** One champion's frame at the side of the screen: what is in the DOM now, so a frame writes only what changed. */
interface Frame {
  id: number;
  el: HTMLElement;
  health: BlockBar;
  /** Allies only: the enemy's bar is not the viewer's to plan with at a glance (it is over their head). */
  energy: BlockBar | null;
  num: HTMLElement;
  shown: string;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class Hud {
  private readonly frames: Frame[] = [];
  private readonly slots = new Map<AbilitySlot, SlotView>();
  private readonly q: <T extends HTMLElement = HTMLElement>(s: string) => T;
  private messageTime = 0;
  private lastClock = "";
  private lastScore = "";
  private wasFull = false;
  /** Fired once each time the energy bar fills up. */
  onEnergyFull: (() => void) | null = null;

  constructor(
    private readonly root: HTMLElement,
    me: ChampionUnit,
    enemy: ChampionUnit,
    private readonly training: boolean,
    private readonly online = false,
    /** Every champion of the match: each gets a frame, the viewer's team on the left (the viewer first), the other on the right. */
    champs: readonly ChampionUnit[] = [me, enemy],
  ) {
    const champ = getChampion(me.champion);
    const frameHtml = (u: ChampionUnit): string => {
      const c = getChampion(u.champion);
      const ally = u.team === me.team;
      const tile = TILES[u.champion];
      const face = tile ? `<img src="${tile}" alt="" draggable="false">` : `<svg viewBox="0 0 48 48" aria-hidden="true">${CHAMPION_EMBLEMS[u.champion] ?? ""}</svg>`;
      const name = esc(c.name) + (u.controller === "bot" ? " · bot" : "");
      return `<div class="frame${u.id === me.id ? " you" : ""}" data-unit="${u.id}">
        <b>${name}</b><div class="face">${face}</div>
        <div class="fhp"><div class="blks"></div><span></span></div>${ally ? `<div class="fen"><div class="blks"></div></div>` : ""}</div>`;
    };
    const team = (mine: boolean): string =>
      champs
        // The training dummy gets no frame: the range's own panel stands on that side and shows what it takes.
        .filter((u) => (u.team === me.team) === mine && u.controller !== "dummy")
        .sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id))
        .map(frameHtml)
        .join("");
    const slotHtml = ABILITY_SLOTS.filter((s) => champ.abilities[s])
      .map((s) => {
        const a = champ.abilities[s]!;
        const art = ABILITY_ART[a.icon];
        const icon = art ? `<img src="${art}" alt="" draggable="false">` : `<svg viewBox="0 0 24 24">${ABILITY_ICONS[a.icon] ?? ""}</svg>`;
        const tier = s === "ultimate" ? " ult" : s === "companion" ? " pet" : "";
        // A slot with an EX version carries its mark; it lights up when the EX can be paid for.
        const ex = a.ex ? `<b class="exm">EX</b>` : "";
        const exTitle = a.ex ? `&#10;${EX_KEY_LABEL} + ${KEY_LABELS[s]}: ${a.ex.name} (${a.ex.energyCost} energy): ${richToPlain(a.ex.description)}` : "";
        return `<div class="slot${tier}" data-slot="${s}" style="--c:${a.color}" title="${a.name}: ${richToPlain(a.description)}${exTitle}">
          ${icon}<i class="cdv"></i><span class="cdt"></span>${ex}<kbd>${KEY_LABELS[s]}</kbd></div>`;
      })
      .join("");
    const hint = online
      ? `${EX_KEY_LABEL} + key EX · C cancel wind-up · Esc or P menu · M sound · Enter chat · <span class="net-ping">P2P</span>`
      : `${EX_KEY_LABEL} + key EX · C cancel wind-up · Esc or P pause · M sound · Enter chat`;
    root.innerHTML = `
      <div class="top">
        <div class="side me"><span class="pips" data-team="${me.team}"></span></div>
        <div class="mid"><div class="rnd"></div><div class="clock">0:00</div></div>
        <div class="side foe"><span class="pips" data-team="${enemy.team}"></span></div>
      </div>
      <div class="team me">${team(true)}</div>
      <div class="team foe">${team(false)}</div>
      <div class="msg"></div>
      <div class="dock">
        <div class="slots">${slotHtml}</div>
        <div class="hint">${hint}</div>
      </div>`;
    this.q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
    for (const el of root.querySelectorAll<HTMLElement>(".frame")) {
      const en = el.querySelector<HTMLElement>(".fen .blks");
      this.frames.push({
        id: Number(el.dataset.unit),
        el,
        health: new BlockBar(el.querySelector<HTMLElement>(".fhp .blks")!, true),
        energy: en ? new BlockBar(en, false) : null,
        num: el.querySelector<HTMLElement>(".fhp span")!,
        shown: "",
      });
    }
    for (const el of root.querySelectorAll<HTMLElement>(".slot")) {
      this.slots.set(el.dataset.slot as AbilitySlot, { el, text: el.querySelector<HTMLElement>(".cdt")!, last: "", blocker: null });
    }
    const motes = document.createElement("span");
    motes.className = "motes";
    motes.innerHTML = MOTES.map(([x, y, dx, size, time, delay]) => `<i style="--x:${x}%;--y:${y}%;--dx:${dx}px;--s:${size}px;--t:${time}s;--dl:${delay}s"></i>`).join("");
    this.slots.get("ultimate")?.el.append(motes);
  }

  /** The bar has just filled: a ring of light and a burst of sparks out of the ultimate's slot. */
  private burst(): void {
    const slot = this.slots.get("ultimate")?.el;
    if (!slot || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const burst = document.createElement("span");
    burst.className = "burst";
    // Presentation-only randomness: no two bursts look the same.
    burst.innerHTML = Array.from({ length: BURST_SPARKS }, (_, i) => {
      const angle = (i + Math.random() * 0.7) * (360 / BURST_SPARKS);
      return `<i style="--a:${angle.toFixed(1)}deg;--d:${(26 + Math.random() * 22).toFixed(0)}px;--s:${(6 + Math.random() * 5).toFixed(1)}px;--dl:${(Math.random() * 0.08).toFixed(2)}s"></i>`;
    }).join("");
    slot.append(burst);
    setTimeout(() => burst.remove(), BURST_MS);
  }

  setPing(ms: number | null): void {
    if (!this.online) return;
    const el = this.root.querySelector<HTMLElement>(".net-ping");
    if (el) el.textContent = ms === null ? "P2P" : `P2P · ${ms} ms`;
  }

  message(text: string, seconds: number, big = false): void {
    const m = this.q(".msg");
    m.textContent = text;
    m.classList.toggle("small", !big);
    m.classList.add("show");
    this.messageTime = seconds;
  }


  /** `exHeld`: the EX modifier is down, so the slots that would play their EX version show it. */
  update(state: MatchState, me: ChampionUnit, dt: number, exHeld = false): void {
    const champ = getChampion(me.champion);
    // The frames: the same bars as over the units (Overlay.ts), with the health as a number. A fallen champion's
    // frame goes dark. An enemy's health is shown here even while the fog hides the enemy: the frame says how the
    // round stands, not where anyone is.
    for (const f of this.frames) {
      const u = state.units.find((x) => x.id === f.id);
      if (u?.kind !== "champion") continue;
      f.health.update(u.hp, statusStrength(u, "shield"), u.maxHp, healthBlocks(u.maxHp));
      const shown = u.dead ? "" : String(Math.ceil(u.hp));
      if (shown !== f.shown) {
        f.num.textContent = shown;
        f.shown = shown;
      }
      f.el.classList.toggle("dead", u.dead);
      if (!f.energy) continue;
      f.energy.update(u.energy, 0, rules.energy.max, rules.energy.max / rules.energy.commandCost);
      const charged = u.energy >= rules.energy.max;
      f.el.classList.toggle("full", charged);
      // Charging on the dais (rules.energy.center): the bar is lit a little for as long as it lasts.
      f.el.classList.toggle("charging", !charged && !u.dead && centerIncome(state, u) > 0);
    }
    const full = me.energy >= rules.energy.max;
    if (full && !this.wasFull) {
      this.burst();
      this.onEnergyFull?.();
    }
    this.wasFull = full;

    const pet = state.units.find((u) => u.id === me.companion);
    for (const [slot, view] of this.slots) {
      const a = champ.abilities[slot]!;
      let p: number;
      let text = "";
      const cd = me.cooldowns[slot];
      const paid = !a.energyCost || me.energy >= a.energyCost;
      if (a.kind === "companionCommand" && pet?.kind === "companion" && pet.respawn > 0) {
        // The companion was killed: the slot counts down until it can be summoned again.
        p = pet.respawn / rules.companion.respawn;
        text = String(Math.ceil(pet.respawn));
      } else if (cd > 0) {
        p = cd / (a.cooldown * state.tuning.cooldown || 1);
        if (a.cooldown >= 1) text = cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd));
      } else {
        // Off cooldown: an ability that costs energy fills up as the energy comes in.
        p = a.energyCost ? 1 - me.energy / a.energyCost : 0;
      }
      view.el.style.setProperty("--p", Math.max(0, Math.min(1, p)).toFixed(3));
      view.el.classList.toggle("ready", slot === "ultimate" && full);
      view.el.classList.toggle("broke", !paid);
      view.el.classList.toggle("casting", me.cast?.slot === slot);
      // A status forbids the button (a silence, a disarm, a ground, a stance): struck through in that status's colour,
      // so a press that does nothing is explained before it is made.
      const blocker = me.dead ? null : abilityBlocker(me, slot, a);
      view.el.classList.toggle("blocked", !!blocker);
      if (blocker !== view.blocker) {
        if (blocker) view.el.style.setProperty("--bar", STATUSES[blocker].color);
        view.blocker = blocker;
      }
      const exReady = !!a.ex && cd <= 0 && me.energy >= (a.ex.energyCost ?? 0);
      view.el.classList.toggle("ex-ready", exReady);
      view.el.classList.toggle("ex-armed", exReady && exHeld);
      view.el.classList.toggle("ex-short", !!a.ex && exHeld && !exReady);
      if (view.last !== text) {
        view.text.textContent = text;
        view.last = text;
      }
    }

    const t = Math.floor(state.roundTime);
    const clock = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    if (clock !== this.lastClock) {
      this.q(".clock").textContent = clock;
      this.q(".clock").classList.toggle("danger", state.suddenDeath.active);
      this.lastClock = clock;
    }
    const score = `${state.score[0]}:${state.score[1]}:${state.round}`;
    if (score !== this.lastScore) {
      this.lastScore = score;
      this.q(".rnd").textContent = this.training ? "Training" : `Round ${state.round}`;
      for (const el of this.root.querySelectorAll<HTMLElement>(".pips")) {
        const won = state.score[Number(el.dataset.team) as 0 | 1];
        el.innerHTML = this.training
          ? ""
          : Array.from({ length: rules.roundsToWin }, (_, i) => `<i class="pip${i < won ? " on" : ""}"></i>`).join("");
      }
    }
    if (this.messageTime > 0) {
      this.messageTime -= dt;
      if (this.messageTime <= 0) this.q(".msg").classList.remove("show");
    }
  }

  dispose(): void {
    this.root.replaceChildren();
  }
}
