// In-match HUD: round wins and clock, the two teams' frames (portrait, health, an ally's energy), ability slots,
// centre message, and what each button does: a card over the slot the pointer rests on, the whole kit while Tab is
// held, with the match score so far beside each champion's frame. A champion's own health and energy are read over its head (Overlay.ts), as in Battlerite: there is
// no bar at the bottom of the screen. Plain DOM, updated every frame.

import { LOW_HEALTH } from "./render/feel.ts";
import { ABILITY_SLOTS, STATUSES, getChampion, healthBlocks, richToPlain, rules, type AbilitySlot, type StatusId } from "@smash/content";
import { abilityTipHtml, kitRowHtml, worksWithNames } from "../ui/abilityText.ts";
import { isImmaterial, powerReady, abilityBlocked, abilityBlocker, canAct, canCommand, isReady, centerIncome, chargesLeft, championOfTeam, kitAbility, lacksWeapon, melodySpec, mouthBlocks, scoreOf, secondPressOf, slotCooldown, statusStrength, summarizeLastRound, tonesOf, type ChampionUnit, type MatchState, type Team } from "@smash/sim";
import { ABILITY_ART, TILES } from "../ui/art.ts";
import { BlockBar } from "./render/blockBar.ts";
import { unitTag, writeTag } from "./render/statusTags.ts";
import { ABILITY_ICONS, CHAMPION_EMBLEMS, EX_KEY_LABEL } from "../ui/icons.ts";
import { abilityDescription, keyLabel } from "../i18n/content.ts";
import { fixed, t } from "../i18n/t.ts";
import { AGAIN_CLOSING, hotRound } from "./render/Overlay.ts";
import { previewKey } from "./render/reach.ts";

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
const BURST_SPARKS = 22;
const BURST_MS = 900;
/** The slot's card: how far over the slot it stands, and how close to the screen's edge it may come (px). */
const TIP_GAP = 30; // Clear the cost plates above the tallest slot.
/** A wheel that counts in lines: what a line is on the kit sheet, in px. */
const WHEEL_LINE_PX = 18;
const TIP_EDGE = 12;
/**
 * The round card comes in under the round's title once this much game time of the closing delay has run: the death
 * slow motion holds game time nearly still, so the card waits for it to end (render/feel.ts, finalSlowHold).
 */
const CARD_AFTER = 0.12;
const CROWN = `<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 L1 3 L7 8 L12 1 L17 8 L23 3 L22 14 Z"/></svg>`;

interface SlotView {
  el: HTMLElement;
  text: HTMLElement;
  last: string;
  /** The rounds of a drum (ProjectileAbility.magazine), one pip each, and how many are lit now. */
  ammo: HTMLElement[];
  ammoShown: number;
  /** The status striking the slot through right now (its colour is on the element), or null. */
  blocker: StatusId | null;
  /** What a press would cost, as plates over the slot (one per command's cost), and the cost they were cut for. */
  costEl: HTMLElement | null;
  cost: BlockBar | null;
  price: number;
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
  /** An ally's status, or hard control on the viewer's own portrait. */
  tag: HTMLElement | null;
  tagShown: string;
  /** The match score so far beside the frame, shown while Tab is held: score, damage, protection, control. */
  stats: HTMLElement[];
  statsShown: string;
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
  /** The card over a slot the pointer rests on, and the sheet of the whole kit shown while Tab is held. */
  private readonly tip: HTMLElement;
  private readonly cancelHelp: HTMLElement;
  private readonly sheet: HTMLElement;
  private tipSlot: AbilitySlot | null = null;
  /** A team fight (more than one champion a side): the round card names the MVP; in a duel, how close it was. */
  private readonly teams: boolean;
  /** What the round's title and card show now ("" while they are away). */
  private roundEndShown = "";
  /** What the countdown's title shows now ("" while it is away). */
  private roundTitleShown = "";
  /** Fired once each time the energy bar fills up. */
  onEnergyFull: (() => void) | null = null;
  onPowerReady: (() => void) | null = null;
  /** Fired when the pointer comes to rest on a slot or leaves it: what its button covers is drawn on the floor (ReachPreview). */
  onPreview: ((abilityId: string | null) => void) | null = null;
  /** The slot under the pointer, and the preview last asked for (render/reach.ts: previewKey; "" for none). */
  private hovered: AbilitySlot | null = null;
  private previewed = "";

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
    // A sparring bot on the range has a frame, which steps out from under the range's panel (on the same side).
    root.classList.toggle("spar", training && enemy.controller !== "dummy");
    // A team fight (2v2): the scoreboard also shows each team's health as a whole, and a mate's frame its status.
    // (The range's ally dummy is no team-mate: it has no frame.)
    const teams = champs.filter((u) => u.team === me.team && u.controller !== "dummy").length > 1;
    this.teams = teams;
    // The match score so far (stats.ts), beside each frame while Tab is held: the same numbers as the table at the end.
    const statRow = (label: string): string => `<div class="fs-row"><small>${esc(label)}</small><b></b></div>`;
    const statsHtml = `<div class="fst"><div class="fs-score"><b></b><small>${esc(t("Score"))}</small></div>${statRow(t("Damage"))}${statRow(t("Protection"))}${statRow(t("Control"))}</div>`;
    const frameHtml = (u: ChampionUnit): string => {
      const c = getChampion(u.champion);
      const ally = u.team === me.team;
      const tile = TILES[u.champion];
      const face = tile ? `<img src="${tile}" alt="" draggable="false">` : `<svg viewBox="0 0 48 48" aria-hidden="true">${CHAMPION_EMBLEMS[u.champion] ?? ""}</svg>`;
      const name = esc(c.name) + (u.controller === "bot" ? ` · ${t("bot")}` : "");
      return `<div class="frame${u.id === me.id ? " you" : ""}" data-unit="${u.id}">
        <b>${name}</b><div class="face">${face}</div>${ally && (teams || u.id === me.id) ? `<em class="st" hidden></em>` : ""}
        <div class="fhp"><div class="blks"></div><span></span></div>${ally ? `<div class="fen"><div class="blks"></div></div>` : ""}${statsHtml}</div>`;
    };
    const team = (mine: boolean): string =>
      champs
        // The training dummy gets no frame: the range's own panel stands on that side and shows what it takes.
        .filter((u) => (u.team === me.team) === mine && u.controller !== "dummy")
        .sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id))
        .map(frameHtml)
        .join("");
    const kit = ABILITY_SLOTS.filter((s) => champ.abilities[s]);
    const iconOf = (s: AbilitySlot): string => {
      const a = champ.abilities[s]!;
      const art = ABILITY_ART[a.icon];
      return art ? `<img src="${art}" alt="" draggable="false">` : `<svg viewBox="0 0 24 24">${ABILITY_ICONS[a.icon] ?? ""}</svg>`;
    };
    const slotHtml = kit
      .map((s) => {
        const a = champ.abilities[s]!;
        const icon = iconOf(s);
        const tier = s === "ultimate" ? " ult" : s === "companion" ? " pet" : "";
        // The small gold EX mark is visible when available. Shift also reveals unavailable EXs.
        const ex = a.ex ? `<b class="exm">EX</b>` : "";
        // What it does is the card over the slot (abilityTipHtml); a screen reader gets the same in words.
        const exLabel = a.ex ? `. ${a.ex.shiftOnly ? "" : "F / "}${EX_KEY_LABEL} + ${keyLabel(s)}: ${a.ex.name}: ${richToPlain(abilityDescription(a.ex))}` : "";
        // What the button costs is drawn over it as plates of the energy bar (one for a command or an EX, four for the ultimate).
        const cost = a.energyCost || a.ex?.energyCost ? `<span class="cost" hidden></span>` : "";
        // A drum shows its rounds in the slot, as over the champion's head.
        const mag = a.kind === "projectile" ? a.magazine : undefined;
        // A chain shows the swings made toward its last one, the same way: all lit, the next swing is the chain's blow.
        const chain = a.kind === "cone" ? a.combo : undefined;
        // A button with charges (AbilityCommon.uses) shows them the same way: one pip a charge, lit while it is held.
        // A tune (ProjectileAbility.melody) shows the tones held, on the button that makes it and on the one that plays it.
        const tones = a.kind === "projectile" && (a.melody || a.chord) ? melodySpec(me.champion)?.tones : undefined;
        const rounds = mag?.rounds ?? tones ?? (a.kind === "projectile" ? a.needle?.limit : undefined);
        const ammo = rounds
          ? `<span class="ammo${tones ? " tones" : ""}">${Array.from({ length: rounds }, (_, i) => `<i${mag && hotRound(mag, i) ? ' class="hot"' : ""}></i>`).join("")}</span>`
          : chain
            ? `<span class="ammo">${Array.from({ length: chain.every - 1 }, () => `<i class="hot"></i>`).join("")}</span>`
            : a.uses
              ? `<span class="ammo">${Array.from({ length: a.uses }, () => "<i></i>").join("")}</span>`
              : "";
        return `<div class="slot${tier}" data-slot="${s}" style="--c:${a.color}" aria-label="${esc(`${keyLabel(s)}: ${a.name}: ${richToPlain(abilityDescription(a))}${exLabel}`)}">
          ${s === "primary" && (a.kind === "smash" || a.kind === "cone") && a.empoweredOnHit
            ? `<span class="power-field" aria-hidden="true">${MOTES.map(([x, y, dx, , , delay]) =>
              `<i style="--x:${x}%;--y:${y}%;--dx:${dx}px;--delay:-${delay}s"></i>`).join("")}</span>` : ""}
          ${icon}<i class="cdv"></i><i class="agn"></i><span class="cdt"></span>${ammo}${ex}${cost}<kbd>${keyLabel(s)}</kbd></div>`;
      })
      .join("");
    root.innerHTML = `
      <div class="hurt"></div>
      <div class="top">
        ${teams ? `<div class="tsum me" data-team="${me.team}"><i></i><span></span></div>` : ""}
        <div class="side me"><span class="pips" data-team="${me.team}"></span></div>
        <div class="mid"><div class="rnd"></div><div class="clock">0:00</div></div>
        <div class="side foe"><span class="pips" data-team="${enemy.team}"></span></div>
        ${teams ? `<div class="tsum foe" data-team="${enemy.team}"><i></i><span></span></div>` : ""}
      </div>
      <div class="team me">${team(true)}</div>
      <div class="team foe">${team(false)}</div>
      <div class="msg"></div>
      <div class="free-look" hidden>${esc(t("You are down: WASD or a drag looks round the arena, the wheel zooms"))}</div>
      <div class="round-title"><div class="rt-over"></div><div class="rt-big"></div></div>
      <div class="round-end"><div class="re-title"></div><div class="re-card" hidden></div></div>
      <div class="dock">
        <div class="slots">${slotHtml}</div>
        <div class="hint"><span class="cancel-help" hidden>${esc(t("C cancel wind-up"))}</span>${online ? ' <span class="net-ping"></span>' : ""}</div>
      </div>
      <div class="tip" hidden></div>
      <div class="kit-sheet" hidden><h4><span>${esc(champ.name)}</span><span>${esc(t("HP / heal cap"))}</span><span><span class="ks-wheel">${esc(t("Wheel: scroll"))} · </span>${esc(t("{{ex}}: EX versions", { ex: EX_KEY_LABEL }))}</span></h4><div class="ks-cols">${[kit.slice(0, 4), kit.slice(4)].map((half) => `<div>${half.map((s) => kitRowHtml(champ.abilities[s]!, keyLabel(s), iconOf(s), worksWithNames(champ, s))).join("")}</div>`).join("")}</div></div>`;
    this.q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
    this.tip = this.q(".tip");
    this.cancelHelp = this.q(".cancel-help");
    this.sheet = this.q(".kit-sheet");
    for (const el of root.querySelectorAll<HTMLElement>(".frame")) {
      const en = el.querySelector<HTMLElement>(".fen .blks");
      this.frames.push({
        id: Number(el.dataset.unit),
        el,
        health: new BlockBar(el.querySelector<HTMLElement>(".fhp .blks")!, true),
        energy: en ? new BlockBar(en, false) : null,
        num: el.querySelector<HTMLElement>(".fhp span")!,
        shown: "",
        tag: el.querySelector<HTMLElement>(".st"),
        tagShown: "",
        stats: [...el.querySelectorAll<HTMLElement>(".fst b")],
        statsShown: "",
      });
    }
    for (const el of root.querySelectorAll<HTMLElement>(".slot")) {
      const costEl = el.querySelector<HTMLElement>(".cost");
      this.slots.set(el.dataset.slot as AbilitySlot, {
        el,
        text: el.querySelector<HTMLElement>(".cdt")!,
        last: "",
        blocker: null,
        costEl,
        cost: costEl ? new BlockBar(costEl, false) : null,
        price: -1,
        ammo: [...el.querySelectorAll<HTMLElement>(".ammo i")],
        ammoShown: -1,
      });
      // The slots take the pointer (the rest of the HUD lets it through to the arena): resting on one shows its card.
      // A click on a slot is no press: the game counts the mouse buttons over the arena only (Game.onButtons).
      const slot = el.dataset.slot as AbilitySlot;
      const a = champ.abilities[slot]!;
      el.addEventListener("pointerenter", () => {
        this.hovered = slot;
        this.showTip(el, slot, abilityTipHtml(a, keyLabel(slot), worksWithNames(champ, slot)));
      });
      el.addEventListener("pointerleave", () => {
        if (this.hovered === slot) this.hovered = null;
        this.hideTip(slot);
      });
    }
    // A hover that ends without its pointerleave (the window loses focus over a slot) ends here.
    window.addEventListener("blur", this.endHover);
    const motes = document.createElement("span");
    motes.className = "motes";
    motes.innerHTML = MOTES.map(([x, y, dx, size, time, delay]) => `<i style="--x:${x}%;--y:${y}%;--dx:${dx}px;--s:${size}px;--t:${time}s;--dl:${delay}s"></i>`).join("");
    const ult = this.slots.get("ultimate")?.el;
    if (ult) {
      // The Crown (styles.css): the sheen lies over the icon, under the cooldown's veil; the rim runs round the edge,
      // under the key's plate. Where each is drawn is its layer (`--z-*` on `.slot`), not where it sits in the markup.
      const sheen = document.createElement("span");
      sheen.className = "sheen";
      ult.querySelector(".cdv")?.before(sheen);
      const rim = document.createElement("span");
      rim.className = "rim";
      const key = ult.querySelector("kbd");
      if (key) key.before(motes, rim);
      else ult.append(motes, rim);
    }
  }

  private showTip(slot: HTMLElement, id: AbilitySlot, html: string): void {
    if (!this.sheet.hidden) return;
    this.tipSlot = id;
    const tip = this.tip;
    tip.innerHTML = html;
    tip.style.setProperty("--c", slot.style.getPropertyValue("--c"));
    tip.hidden = false;
    // Over the slot, its arrow at the slot's middle, kept on the screen.
    const r = slot.getBoundingClientRect();
    const w = tip.offsetWidth;
    const mid = r.left + r.width / 2;
    const panel = this.training ? document.querySelector(".training") : null;
    const edge = panel?.getBoundingClientRect().left ?? innerWidth;
    const left = Math.max(TIP_EDGE, Math.min(edge - TIP_EDGE - w, mid - w / 2));
    tip.style.left = `${left}px`;
    tip.style.bottom = `${innerHeight - this.q(".slots").getBoundingClientRect().top + TIP_GAP}px`;
    tip.style.setProperty("--ax", `${mid - left}px`);
  }

  private hideTip(id?: AbilitySlot): void {
    if (id && id !== this.tipSlot) return;
    this.tip.hidden = true;
    this.tipSlot = null;
  }

  /** Tab is held: the whole kit, each button's name, cost and what it does (the EX versions while Shift is held too). */
  showKit(on: boolean): void {
    if (this.sheet.hidden !== on) return;
    this.sheet.hidden = !on;
    this.root.classList.toggle("kit-open", on);
    if (!on) return;
    this.hideTip();
    this.sheet.scrollTop = 0;
    this.sheet.classList.toggle("scrolls", this.sheet.scrollHeight > this.sheet.clientHeight + 1);
  }

  /** The wheel turned while the sheet is up scrolls it, wherever the pointer is; returns whether the sheet took it. */
  scrollKit(dy: number, mode: number): boolean {
    if (this.sheet.hidden) return false;
    this.sheet.scrollTop += mode === WheelEvent.DOM_DELTA_LINE ? dy * WHEEL_LINE_PX : dy;
    return true;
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
      return `<i style="--a:${angle.toFixed(1)}deg;--d:${(34 + Math.random() * 22).toFixed(0)}px;--s:${(7 + Math.random() * 5).toFixed(1)}px;--dl:${(Math.random() * 0.08).toFixed(2)}s"></i>`;
    }).join("");
    const flash = document.createElement("span");
    flash.className = "flash";
    slot.append(burst, flash);
    setTimeout(() => {
      burst.remove();
      flash.remove();
    }, BURST_MS);
  }

  /** `path`: what carries the match ("p2p", or the game server over "udp" or "tcp"), shown as a bare tag. */
  setPing(ms: number | null, path: string): void {
    if (!this.online) return;
    const el = this.root.querySelector<HTMLElement>(".net-ping");
    const tag = path.toUpperCase();
    if (el) el.textContent = ms === null ? tag : `${tag} · ${t("{{ms}} ms", { ms })}`;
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
    this.sheet.classList.toggle("ex-on", exHeld);
    // Avoid flashing help on every basic attack. Only label deliberate, cancellable wind-ups (one in the air or gone goes
    // through: ADR 0067).
    const casting = !!me.cast && me.cast.slot !== "primary" && (me.cast.total >= 0.45 || !!me.cast.charge)
      && !me.dead && me.cancelLock <= 0 && !isImmaterial(me) && this.sheet.hidden;
    if (this.cancelHelp.hidden === casting) this.cancelHelp.hidden = !casting;
    // The floor shows what the hovered button covers: the one a press would start (its EX version while the modifier
    // is held, a full mouth's spit).
    const pressed = this.hovered ? kitAbility(me, this.hovered, exHeld) : undefined;
    const preview = pressed ? previewKey(pressed.id, pressed.kind === "spit" ? me.mouth?.content.kind : undefined) : "";
    if (preview !== this.previewed) {
      this.previewed = preview;
      this.onPreview?.(preview || null);
    }
    // The frames: the same bars as over the units (Overlay.ts), with the health as a number. A fallen champion's
    // frame goes dark. An enemy's health is shown here even while the fog hides the enemy: the frame says how the
    // round stands, not where anyone is.
    for (const f of this.frames) {
      const u = state.units.find((x) => x.id === f.id);
      if (u?.kind !== "champion") continue;
      // The dead keep the cap their last blow left (0 + the margin): nothing of it can be healed.
      f.health.update(u.hp, statusStrength(u, "shield"), u.maxHp, healthBlocks(u.maxHp), u.dead ? 0 : u.healCap);
      const shown = u.dead ? "" : this.sheet.hidden ? String(Math.ceil(u.hp)) : `${Math.ceil(u.hp)} / ${Math.ceil(u.healCap)}`;
      if (shown !== f.shown) {
        f.num.textContent = shown;
        f.shown = shown;
      }
      f.el.classList.toggle("dead", u.dead);
      if (!this.sheet.hidden) this.frameStats(state, f);
      if (f.tag) {
        const tag = u.dead ? null : unitTag(state, u, u.id === me.id);
        if (tag) f.tag.style.setProperty("--left", tag.left.toFixed(2));
        const key = tag ? `${tag.text}|${tag.color}` : "";
        if (key !== f.tagShown) {
          f.tag.hidden = !tag;
          if (tag) {
            writeTag(f.tag, tag);
            f.tag.style.color = tag.color;
          } else f.tag.textContent = "";
          f.tagShown = key;
        }
      }
      if (!f.energy) continue;
      f.energy.update(u.energy, 0, rules.energy.max, rules.energy.max / rules.energy.commandCost);
      const charged = u.energy >= rules.energy.max;
      f.el.classList.toggle("full", charged);
      // Charging on the dais (rules.energy.center): the bar is lit a little for as long as it lasts.
      f.el.classList.toggle("charging", !charged && !u.dead && centerIncome(state, u) > 0);
    }
    // Each team's health as a whole, beside its round wins (team fights only: in a duel it is the frame's own bar).
    for (const el of this.root.querySelectorAll<HTMLElement>(".tsum")) {
      let hp = 0;
      let max = 0;
      for (const u of state.units) {
        if (u.kind !== "champion" || u.team !== Number(el.dataset.team)) continue;
        hp += u.dead ? 0 : u.hp;
        max += u.maxHp;
      }
      const share = `${Math.round((hp / (max || 1)) * 100)}%`;
      if (el.dataset.shown !== share) {
        el.dataset.shown = share;
        (el.firstElementChild as HTMLElement).style.width = share;
        el.lastElementChild!.textContent = share;
      }
    }
    // Down in a fight: the camera is the viewer's own (GameView free look), and the line over the slots says how to move it.
    const freeLook = me.dead && state.phase === "fight" && !this.training;
    const fl = this.q(".free-look");
    if (fl.hidden === freeLook) fl.hidden = !freeLook;
    // Nearly dead: the edge of the screen says so, wherever the eyes are.
    this.q(".hurt").classList.toggle("on", state.phase === "fight" && !me.dead && me.hp <= me.maxHp * LOW_HEALTH);
    const full = me.energy >= rules.energy.max;
    if (full && !this.wasFull) {
      this.burst();
      this.onEnergyFull?.();
    }
    this.wasFull = full;

    const pet = state.units.find((u) => u.id === me.companion);
    // A second press open (a leap's second leap, a smoke cut short): its button reads as ready, ringed by the window.
    const again = secondPressOf(me);
    for (const [slot, view] of this.slots) {
      const a = champ.abilities[slot]!;
      let p: number;
      let text = "";
      // An EX with a timer of its own (Fanfire): while Shift is held, the slot counts that down when it is the longer.
      const exTimer = a.ex?.exCooldown ? me.exCooldowns[slot] : 0;
      // A button with a charge left is ready, however long the next one has to come back (AbilityCommon.uses).
      const charges = chargesLeft(me, slot);
      const own = slotCooldown(me, slot);
      const ringed = again?.slot === slot && again.open;
      const shown = !ringed && exHeld && a.ex ? a.ex : a;
      const price = ringed ? 0 : (shown.energyCost ?? 0);
      const exShown = !ringed && exHeld && exTimer > own;
      const cd = exShown ? exTimer : own;
      const cdFull = exShown ? a.ex!.exCooldown! : a.cooldown;
      const paid = me.energy >= price;
      if (a.kind === "companionCommand" && pet?.kind === "companion" && pet.respawn > 0) {
        // The companion was killed: the slot counts down until it can be summoned again.
        p = pet.respawn / rules.companion.respawn;
        text = String(Math.ceil(pet.respawn));
      } else if (cd > 0 && !ringed) {
        // (A button whose second press is open, secondPressOf, shows as ready while it is: the cooldown is behind it.)
        p = cd / (cdFull * state.tuning.cooldown || 1);
        if (cdFull >= 1) text = cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd));
      } else {
        // Off cooldown: an ability that costs energy fills up as the energy comes in.
        p = price ? 1 - me.energy / price : 0;
      }
      view.el.style.setProperty("--p", Math.max(0, Math.min(1, p)).toFixed(3));
      view.el.classList.toggle("queued", me.buffer.some((b) => b.slot === slot));
      view.el.classList.toggle("again", ringed);
      view.el.classList.toggle("closing", ringed && again.left < AGAIN_CLOSING);
      if (ringed) view.el.style.setProperty("--again", (again.window > 0 ? Math.min(1, again.left / again.window) : 0).toFixed(3));
      view.el.classList.toggle("ready", slot === "ultimate" && full);
      view.el.classList.toggle("broke", !paid);
      view.el.classList.toggle("casting", me.cast?.slot === slot);
      // The next blow is the empowered one (after a counter, a landing, a veil, a charge): the slot glows for it.
      const strong = (a.kind === "cone" || a.kind === "smash") && !!a.empoweredOnHit;
      const empowered = strong && !me.dead && powerReady(me);
      if (strong) {
        if (empowered && !view.el.classList.contains("powered") && state.phase === "fight") this.onPowerReady?.();
        view.el.classList.toggle("powered", empowered);
      }
      // A status forbids the button (a silence, a disarm, a ground, a stance): struck through in that status's colour,
      // so a press that does nothing is explained before it is made.
      // A buff paid for with the drum cannot start on an empty one: struck through like the basic attack beside it.
      const dry = a.kind === "buff" && !!a.spendsMagazine && me.ammo <= 0;
      const blocker = me.dead ? null : (abilityBlocker(me, slot, shown) ?? (dry ? "reload" : null));
      // So does a weapon that is out of her hand (Solara's hammer, thrown).
      // A full mouth forbids what would fill it again (and everything, full of a Big Gulp, but the button that lets
      // them out): struck through in the ability's own colour, as no status is behind it.
      const emptyPull = shown.kind === "groundAoe" && !!shown.unravel && !shown.unravel.extras && !me.sewing?.pins.length;
      const stuffed = !me.dead && !blocker && (emptyPull || lacksWeapon(me, slot, shown) || (mouthBlocks(me, shown) && !(me.mouth?.content.kind === "gulp" && me.mouth.content.slot === slot)));
      view.el.classList.toggle("blocked", !!blocker || stuffed);
      if (stuffed) {
        view.el.style.setProperty("--bar", a.color);
        // (The next status that forbids it sets its own colour again.)
        view.blocker = null;
      }
      // While it is full the basic attack's button spits: lit like a button that is being cast.
      if (slot === "primary") view.el.classList.toggle("casting", me.cast?.slot === slot || (!!me.mouth && me.mouth.content.kind !== "gulp"));
      if (blocker !== view.blocker) {
        if (blocker) view.el.style.setProperty("--bar", STATUSES[blocker].color);
        view.blocker = blocker;
      }
      // What a press would cost right now: the button's own cost, or its EX version's while the modifier is held.
      // One plate for each part of the energy bar it takes, filling as the energy comes in; the ultimate's four are
      // the whole bar, so they are also where the player reads their energy among the buttons.
      if (view.cost && view.costEl) {
        if (price !== view.price) {
          view.costEl.hidden = price <= 0;
          view.costEl.style.setProperty("--n", String(Math.max(1, Math.round(price / rules.energy.commandCost))));
          view.price = price;
        }
        if (price > 0) {
          view.cost.update(Math.min(me.energy, price), 0, price, Math.max(1, Math.round(price / rules.energy.commandCost)));
          view.costEl.classList.toggle("paid", me.energy >= price);
        }
      }
      // A fresh R must respect reserved energy, companion recovery and the special split rules.
      // A free redirect or recall already has its own shrinking ring.
      if (slot === "companion") {
        const available = !ringed && own <= 0 && me.inside < 0 && !me.hide && !blocker && !stuffed && canCommand(state, me, price);
        view.el.classList.toggle("command-ready", available);
      }
      const exReady = !!a.ex && !ringed && !me.hide && isReady(me, slot, true) && !abilityBlocked(me, slot, a.ex)
        && !(a.ex.kind === "projectile" && a.ex.magazine && me.ammo <= 0) && canAct({ state }, me, slot);
      view.el.classList.toggle("ex-ready", exReady);
      view.el.classList.toggle("ex-armed", exReady && exHeld);
      view.el.classList.toggle("ex-short", !!a.ex && exHeld && !exReady);
      if (view.last !== text) {
        view.text.textContent = text;
        view.last = text;
      }
      // Rounds in the drum, or swings of a chain (the slot has one or the other).
      const tune = a.kind === "projectile" && (a.melody || a.chord) ? tonesOf(me) : undefined;
      const pips = a.kind === "cone" && a.combo ? me.weapon.chain : (tune ?? charges ?? me.sewing?.pins.length ?? me.ammo);
      // The next swing is a chain's last (ConeAbility.combo): the slot glows, as the weapon does on the model.
      view.el.classList.toggle("primed", empowered || (a.kind === "cone" && !!a.combo && me.weapon.chain === a.combo.every - 1)
        // The chord with every tone in it.
        || (a.kind === "projectile" && !!a.chord && tune === view.ammo.length));
      if (view.ammo.length && view.ammoShown !== pips) {
        view.ammo.forEach((pip, i) => pip.classList.toggle("on", i < pips));
        view.ammo[0]!.parentElement!.classList.toggle("full", pips >= view.ammo.length);
        view.ammoShown = pips;
      }
    }

    const secs = Math.floor(state.roundTime);
    const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
    if (clock !== this.lastClock) {
      this.q(".clock").textContent = clock;
      this.q(".clock").classList.toggle("danger", state.suddenDeath.active);
      this.lastClock = clock;
    }
    // The round just won rings its new pip in gold, through the closing delay and the next countdown.
    const between = state.phase === "roundEnd" || state.phase === "countdown";
    const fresh = between ? (state.stats.rounds[state.stats.rounds.length - 1] ?? -1) : -1;
    const score = `${state.score[0]}:${state.score[1]}:${state.round}:${fresh}`;
    if (score !== this.lastScore) {
      this.lastScore = score;
      this.q(".rnd").textContent = this.training ? t("Training") : t("Round {{n}}", { n: state.round });
      for (const el of this.root.querySelectorAll<HTMLElement>(".pips")) {
        const team = Number(el.dataset.team) as Team;
        const won = state.score[team];
        el.innerHTML = this.training
          ? ""
          : Array.from({ length: rules.roundsToWin }, (_, i) => `<i class="pip${i < won ? " on" : ""}${fresh === team && i === won - 1 ? " new" : ""}"></i>`).join("");
      }
    }
    this.roundEnd(state, me);
    this.roundTitle(state, me);
    if (this.messageTime > 0) {
      this.messageTime -= dt;
      if (this.messageTime <= 0) this.q(".msg").classList.remove("show");
    }
  }

  /**
   * Over the countdown's digits: the round's number, and what is at stake when a side is a round from the match (in
   * its colour), or both are (the final round, in fire).
   */
  private roundTitle(state: MatchState, me: ChampionUnit): void {
    const box = this.q(".round-title");
    if (this.training || state.phase !== "countdown") {
      if (this.roundTitleShown) box.classList.remove("show");
      this.roundTitleShown = "";
      return;
    }
    const point = rules.roundsToWin - 1;
    const mine = state.score[me.team] >= point;
    const theirs = state.score[me.team === 0 ? 1 : 0] >= point;
    const stake = mine && theirs ? "final" : mine ? "ally" : theirs ? "foe" : "";
    const key = `${state.round}:${stake}`;
    if (key === this.roundTitleShown) return;
    this.roundTitleShown = key;
    this.q(".rt-over").textContent = t("Round {{n}}", { n: state.round });
    const big = this.q(".rt-big");
    big.textContent = stake === "final" ? t("Final round") : stake ? t("Match point") : "";
    big.className = `rt-big ${stake}`;
    big.hidden = !stake;
    box.classList.add("show");
  }

  /**
   * The round just decided (docs/GAME_DESIGN.md §2 "Match flow"): its title from the moment it ends, then, once the death slow
   * motion is over, the card under it: the MVP of the side that won it in a team fight, the winner and the health it
   * kept in a duel. A replayed draw keeps its plain message (GameView).
   */
  private roundEnd(state: MatchState, me: ChampionUnit): void {
    const box = this.q(".round-end");
    const winner = state.stats.rounds[state.stats.rounds.length - 1];
    if (this.training || state.phase !== "roundEnd" || winner === undefined || winner === -1) {
      if (this.roundEndShown) box.classList.remove("show");
      this.roundEndShown = "";
      return;
    }
    const card = state.phaseTime <= rules.roundEndDelay - CARD_AFTER;
    const key = `${state.round}:${card}`;
    if (key === this.roundEndShown) return;
    this.roundEndShown = key;
    const won = winner === me.team;
    const title = this.q(".re-title");
    title.textContent = won ? t("Round won") : t("Round lost");
    title.className = `re-title ${won ? "won" : "lost"}`;
    box.classList.add("show");
    const el = this.q(".re-card");
    const html = card ? this.roundCardHtml(state, winner, won) : "";
    el.innerHTML = html;
    el.hidden = !html;
  }

  private roundCardHtml(state: MatchState, winner: Team, won: boolean): string {
    const rows = summarizeLastRound(state);
    if (!rows) return "";
    const stat = (label: string, value: string): string => `<div class="re-st"><small>${esc(label)}</small><b>${value}</b></div>`;
    const plate = (champion: string, badge: boolean, stats: string): string => {
      const c = getChampion(champion);
      const tile = TILES[champion];
      const face = tile ? `<img src="${tile}" alt="" draggable="false">` : `<svg viewBox="0 0 48 48" aria-hidden="true">${CHAMPION_EMBLEMS[champion] ?? ""}</svg>`;
      const mvp = badge ? ` <b class="mvp">${CROWN}MVP</b>` : "";
      return `<div class="re-plate ${won ? "ally" : "foe"}"><div class="re-face">${face}</div><div class="re-who"><div class="re-name">${esc(c.name)}${mvp}</div><div class="re-stats">${stats}</div></div></div>`;
    };
    // The same three numbers as the match score's table, for that round alone. A team fight names its MVP; in a duel
    // the winner is always the best of its side, so the card shows the winner without the badge.
    const u = this.teams ? undefined : championOfTeam(state, winner);
    const row = this.teams ? rows.find((r) => r.mvp) : u && rows.find((r) => r.unit === u.id);
    if (!row) return "";
    const stats =
      stat(t("Damage"), String(Math.round(row.damage))) +
      stat(t("Protection"), String(Math.round(row.protection))) +
      stat(t("Control"), esc(t("{{n}} s", { n: fixed(row.control, 1) })));
    return plate(row.champion, this.teams, stats);
  }

  /** A frame's match score so far (stats.ts), written only when a number changed. */
  private frameStats(state: MatchState, f: Frame): void {
    const p = state.stats.players.find((x) => x.unit === f.id);
    if (!p || f.stats.length < 4) return;
    const values = [String(scoreOf(p)), String(Math.round(p.damage)), String(Math.round(p.protection)), t("{{n}} s", { n: fixed(p.control, 1) })];
    const key = values.join("|");
    if (key === f.statsShown) return;
    f.statsShown = key;
    values.forEach((v, i) => (f.stats[i]!.textContent = v));
  }

  /** The pointer is no longer on any slot. */
  private readonly endHover = (): void => {
    this.hovered = null;
    this.hideTip();
  };

  dispose(): void {
    window.removeEventListener("blur", this.endHover);
    this.root.classList.remove("kit-open", "spar");
    this.root.replaceChildren();
  }
}
