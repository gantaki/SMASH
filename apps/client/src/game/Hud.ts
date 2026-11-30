// In-match HUD: score, clock, vitals, ability slots, centre message. Plain DOM, updated every frame.

import { ABILITY_SLOTS, HEALTH_BLOCK, STATUSES, getChampion, richToPlain, rules, type AbilitySlot, type StatusId } from "@smash/content";
import { abilityBlocker, statusStrength, type ChampionUnit, type MatchState } from "@smash/sim";
import { ABILITY_ART } from "../ui/art.ts";
import { ABILITY_ICONS, EX_KEY_LABEL, KEY_LABELS } from "../ui/icons.ts";
import { hotRound } from "./render/Overlay.ts";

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
  /** The rounds of a drum (ProjectileAbility.magazine), one pip each, and how many are lit now. */
  ammo: HTMLElement[];
  ammoShown: number;
  /** The status striking the slot through right now (its colour is on the element), or null. */
  blocker: StatusId | null;
}

export class Hud {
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
    /** Names for the two sides of the scoreboard (2v2); by default the two champions. */
    sides?: [string, string],
  ) {
    const champ = getChampion(me.champion);
    const foe = getChampion(enemy.champion);
    const slotHtml = ABILITY_SLOTS.filter((s) => champ.abilities[s])
      .map((s) => {
        const a = champ.abilities[s]!;
        const art = ABILITY_ART[a.icon];
        const icon = art ? `<img src="${art}" alt="" draggable="false">` : `<svg viewBox="0 0 24 24">${ABILITY_ICONS[a.icon] ?? ""}</svg>`;
        const tier = s === "ultimate" ? " ult" : s === "companion" ? " pet" : "";
        // A slot with an EX version carries its mark; it lights up when the EX can be paid for.
        const ex = a.ex ? `<b class="exm">EX</b>` : "";
        const exTitle = a.ex ? `&#10;${EX_KEY_LABEL} + ${KEY_LABELS[s]}: ${a.ex.name} (${a.ex.energyCost} energy): ${richToPlain(a.ex.description)}` : "";
        // A drum shows its rounds in the slot, as over the champion's head.
        const mag = a.kind === "projectile" ? a.magazine : undefined;
        const ammo = mag ? `<span class="ammo">${Array.from({ length: mag.rounds }, (_, i) => `<i${hotRound(mag, i) ? ' class="hot"' : ""}></i>`).join("")}</span>` : "";
        return `<div class="slot${tier}" data-slot="${s}" style="--c:${a.color}" title="${a.name}: ${richToPlain(a.description)}${exTitle}">
          ${icon}<i class="cdv"></i><span class="cdt"></span>${ammo}${ex}<kbd>${KEY_LABELS[s]}</kbd></div>`;
      })
      .join("");
    const hint = online
      ? `${EX_KEY_LABEL} + key EX · C cancel wind-up · Esc or P menu · M sound · Enter chat · <span class="net-ping">P2P</span>`
      : `${EX_KEY_LABEL} + key EX · C cancel wind-up · Esc or P pause · M sound · Enter chat`;
    root.innerHTML = `
      <div class="top">
        <div class="side me"><b>${sides ? sides[0] : champ.name}</b><span class="pips" data-team="${me.team}"></span></div>
        <div class="mid"><div class="rnd"></div><div class="clock">0:00</div></div>
        <div class="side foe"><span class="pips" data-team="${enemy.team}"></span><b>${sides ? sides[1] : foe.name + (enemy.controller === "bot" ? " · bot" : "")}</b></div>
      </div>
      <div class="msg"></div>
      <div class="dock">
        <div class="vitals">
          <div class="vbar hp"><i></i><em></em><span></span></div>
          <div class="vbar en" style="--parts:${rules.energy.max / rules.energy.commandCost}"><i></i></div>
        </div>
        <div class="slots">${slotHtml}</div>
        <div class="hint">${hint}</div>
      </div>`;
    this.q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
    for (const el of root.querySelectorAll<HTMLElement>(".slot")) {
      this.slots.set(el.dataset.slot as AbilitySlot, { el, text: el.querySelector<HTMLElement>(".cdt")!, last: "", blocker: null, ammo: [...el.querySelectorAll<HTMLElement>(".ammo i")], ammoShown: -1 });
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

  /** The amount (max health, or health + shield) the health bar's blocks were cut for. */
  private cutFor = 0;

  /** `exHeld`: the EX modifier is down, so the slots that would play their EX version show it. */
  update(state: MatchState, me: ChampionUnit, dt: number, exHeld = false): void {
    const champ = getChampion(me.champion);
    // As over the units (Overlay.ts): a shield is a white stretch after the health, and the bar stands for both when they do not fit.
    const shield = statusStrength(me, "shield");
    const whole = Math.max(me.maxHp, me.hp + shield);
    this.q(".vbar.hp i").style.width = `${(me.hp / whole) * 100}%`;
    const sh = this.q(".vbar.hp em");
    sh.style.left = `${(me.hp / whole) * 100}%`;
    sh.style.width = `${(shield / whole) * 100}%`;
    if (whole !== this.cutFor) {
      this.q(".vbar.hp").style.setProperty("--blk", `${(HEALTH_BLOCK / whole) * 100}%`);
      this.cutFor = whole;
    }
    this.q(".vbar.hp span").textContent = `${Math.ceil(me.hp)} / ${me.maxHp}${statusStrength(me, "shield") > 0 ? `  +${Math.ceil(statusStrength(me, "shield"))} shield` : ""}`;
    const full = me.energy >= rules.energy.max;
    this.q(".vbar.en i").style.width = `${(me.energy / rules.energy.max) * 100}%`;
    this.q(".vbar.en").classList.toggle("full", full);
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
      // A buff paid for with the drum cannot start on an empty one: struck through like the basic attack beside it.
      const dry = a.kind === "buff" && !!a.spendsMagazine && me.ammo <= 0;
      const blocker = me.dead ? null : (abilityBlocker(me, slot, a) ?? (dry ? "reload" : null));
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
      if (view.ammo.length && view.ammoShown !== me.ammo) {
        view.ammo.forEach((pip, i) => pip.classList.toggle("on", i < me.ammo));
        view.ammoShown = me.ammo;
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
