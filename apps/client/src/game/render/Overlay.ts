// DOM layer over the canvas: health bars, cast bars, status tags, floating numbers, off-screen arrow.
// Updated every frame through direct DOM writes (no React state in the hot path).
//
// Status tag: one short word in the status's colour with its countdown under it, in the place of the unit's name
// while it lasts. Which status gets the slot is decided in statusTags.ts.
//
// Second press: while a button of a champion can be pressed again (secondPressOf: a leap's second leap, a smoke cut
// short), its icon hangs over the bar with a ring that runs out with the window, and, over the viewer's own champion,
// the key it is pressed with. Every kind with a second press is drawn by this one marker.

import * as THREE from "three";
import { getChampion, healthBlocks, rules } from "@smash/content";
import { abilityBlocked, abilityOf, bloodMax, castProgress, centerIncome, magazineOf, melodySpec, possessedBy, secondPressOf, statusStrength, tonesOf, type ChampionUnit, type CompanionUnit, type MatchState, type Unit } from "@smash/sim";
import { keyLabel } from "../../i18n/content.ts";
import { t } from "../../i18n/t.ts";
import { crowded, separateBars, type BarAnchor } from "./barLayout.ts";
import { BlockBar } from "./blockBar.ts";
import { denialIcon } from "./denial.ts";
import { amountScale, damageText, mergeTarget, type Tally } from "./floatMerge.ts";
import { unitTag } from "./statusTags.ts";
import { INTERRUPT, drawsWindUp, privateCast } from "./telegraph.ts";

/**
 * Whether the pip at `index` stands for one of a drum's hot rounds. Pips go out from the last to the first, so pip 0
 * is the last round fired: the hot ones are those that hit for more than the drum's average.
 */
export function hotRound(mag: { rounds: number; damage?: readonly number[] }, index: number): boolean {
  const heat = mag.damage;
  if (!heat) return false;
  const mean = heat.reduce((sum, d) => sum + d, 0) / heat.length;
  return (heat[mag.rounds - 1 - index] ?? 0) > mean;
}

/** The status tag of one unit: what is in the DOM now, so a frame writes only what changed. */
interface TagSlot {
  el: HTMLElement;
  word: HTMLElement;
  fill: HTMLElement;
  /** Key and text of the tag shown, "" for none. */
  shown: string;
}

/** The second-press marker of one champion: what is in the DOM now, so a frame writes only what changed. */
interface AgainSlot {
  el: HTMLElement;
  icon: HTMLElement;
  /** The key, over the viewer's own champion only: an enemy's key means nothing to the viewer. */
  key?: HTMLElement;
  /** Slot and icon shown, "" for none. */
  shown: string;
}

/** Between a host's bar and what is shown over it of the champion inside (px). */
const RIDING_GAP = 10;
/** The last part of a second press's window, in seconds, in which its ring turns warm: about to close. */
export const AGAIN_CLOSING = 0.4;

interface Bar extends BarAnchor {
  ally?: boolean;
  el: HTMLElement;
  priority: number;
  link: HTMLElement;
  /** Re-measure only on a change of contents. All visible bars are measured in one batch. */
  measure: boolean;
  compact: boolean;
  /** The health, in equal blocks (healthBlocks); a champion's also shows its shield after the health. */
  health: BlockBar;
  /** A champion's energy, in parts of one command's cost; its element is lit while it charges on the dais and when it is full. */
  energy?: BlockBar;
  energyEl?: HTMLElement;
  cast?: HTMLElement;
  castFill?: HTMLElement;
  /** Seconds left of the red flash of a wind-up cut short (INTERRUPT). */
  cut?: number;
  /** The unit's name; a status tag takes its place while there is one. */
  name?: HTMLElement;
  tag?: TagSlot;
  /** The rounds of a champion's drum (ProjectileAbility.magazine), one pip each, and how many are lit now. */
  ammo?: HTMLElement[];
  ammoShown?: number;
  /** A second press open (secondPressOf): the button's icon over the bar, a ring running out with its window. */
  again?: AgainSlot;
  /** Its champion is inside a body by its own lunge (possessedBy). */
  riding?: boolean;
  /** A refused press (pressDenied): the button's icon and why, beside the bar, for a moment. The viewer's own only. */
  deny?: { el: HTMLElement; icon: HTMLElement; text: HTMLElement; t: number };
}

interface Float extends Tally {
  el: HTMLElement;
  x: number;
  y: number;
  z: number;
  /** When it last grew (a merged blow): it pops again from there. */
  pop: number;
}

const FLOAT_LIFE = 0.9;

/** Sizes a number by its amount: the `.ft` font times amountScale, through `--k` (a font size, so the text stays sharp). */
function sizeByAmount(f: Float): void {
  f.el.style.setProperty("--k", amountScale(f.amount).toFixed(3));
}
/** How long a refused press stays beside the bar, and the last part of it, in which it fades. */
const DENY_LIFE = 0.9;
const DENY_FADE = 0.3;

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export class Overlay {
  private readonly bars = new Map<number, Bar>();
  private readonly visible: Bar[] = [];
  private readonly orbBar: Bar;
  private readonly floats: Float[] = [];
  /** An enemy's doubles (the `double` companion command), by unit id: the champion each passes for. */
  private readonly doubles = new Map<number, number>();
  private readonly edge: HTMLElement;
  /** A round counts down: the titles show. */
  private counting = false;
  private readonly v = new THREE.Vector3();

  constructor(
    private readonly root: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.Camera,
    private readonly teamFight = false,
  ) {
    root.replaceChildren();
    root.classList.remove("counting");
    this.orbBar = this.makeBar("hb orb", t("Orb"), false, false);
    this.edge = document.createElement("div");
    this.edge.className = "edge";
    root.appendChild(this.edge);
  }

  /**
   * `full`: a champion's bar, with a shield and a cast bar. `tag`: a unit's bar, with a status tag. `energy`: with the
   * energy under the health: the viewer's team only. How much energy an enemy has is not shown anywhere.
   */
  private makeBar(cls: string, name: string | null, full: boolean, tag: boolean, energy = false): Bar {
    const el = document.createElement("div");
    el.className = cls;
    el.innerHTML =
      (tag ? `<div class="tag" hidden><span></span><div><i></i></div></div>` : "") +
      (name ? `<b></b>` : "") +
      `<div class="tr"></div>` +
      (energy ? `<div class="en"></div>` : "") +
      (full ? `<div class="cast"><i></i></div>` : "");
    this.root.appendChild(el);
    const q = (s: string) => el.querySelector<HTMLElement>(s) ?? undefined;
    const link = document.createElement("div");
    link.className = "bar-link";
    link.hidden = true;
    this.root.prepend(link);
    const bar: Bar = {
      el, link, priority: full ? 1 : name ? 2 : 3, measure: true, compact: false,
      x: 0, y: 0, dx: 0, dy: 0, width: 0, height: 0,
      health: new BlockBar(q(".tr")!, full), energyEl: q(".en"), cast: q(".cast"), castFill: q(".cast i"), name: q("b"),
    };
    if (bar.energyEl) bar.energy = new BlockBar(bar.energyEl, false);
    if (bar.name) bar.name.textContent = name;
    if (tag) bar.tag = { el: q(".tag")!, word: q(".tag span")!, fill: q(".tag i")!, shown: "" };
    return bar;
  }

  /**
   * `viewer`: the viewer's own champion, whose second press also names its key. `title`: what its player earned on it
   * (ADR 0070), over the name while a round counts down and never in the fight, where it would only be in the way.
   */
  addChampion(u: ChampionUnit, name: string, ally: boolean, viewer = false, title = ""): void {
    const bar = this.makeBar(`hb ${ally ? "me" : "foe"}`, name, true, true, ally);
    if (title) {
      const el = document.createElement("div");
      el.className = "title-over";
      el.textContent = title;
      bar.el.appendChild(el);
    }
    // An enemy double always shares the enemy treatment. Only the viewer gets the team-fight marker.
    if (viewer && this.teamFight) bar.el.classList.add("viewer");
    if (viewer) bar.priority = 0;
    bar.ally = ally;
    this.bars.set(u.id, bar);
    const again = document.createElement("div");
    again.className = "again";
    again.hidden = true;
    again.innerHTML = `<div class="ic"></div>${viewer ? "<kbd></kbd>" : ""}`;
    bar.el.appendChild(again);
    bar.again = { el: again, icon: again.querySelector<HTMLElement>(".ic")!, key: again.querySelector<HTMLElement>("kbd") ?? undefined, shown: "" };
    // A drum is counted by everyone: its rounds sit over the health bar, for the enemy as for its owner.
    const mag = magazineOf(u.champion);
    const primary = getChampion(u.champion).abilities.primary;
    const tones = melodySpec(u.champion)?.tones;
    const blood = bloodMax(u.champion) || undefined;
    const count = mag?.rounds ?? tones ?? blood ?? (primary?.kind === "projectile" ? primary.needle?.limit : undefined);
    if (count) {
      const row = document.createElement("div");
      // The tones of a tune (ProjectileAbility.melody) are notes, not rounds: a full chord is on its way.
      row.className = tones ? "ammo tones" : blood ? "ammo blood" : "ammo";
      // A drum that runs hotter as it empties: the pips of its hardest rounds are marked, so few pips left reads as danger.
      row.innerHTML = Array.from({ length: count }, (_, i) => `<i${mag && hotRound(mag, i) ? ' class="hot"' : ""}></i>`).join("");
      bar.el.insertBefore(row, bar.el.querySelector(".tr"));
      bar.ammo = [...row.querySelectorAll<HTMLElement>("i")];
    }
  }

  /**
   * An enemy's double: the bar of the champion it passes for, with that champion's name, and (in `update`) its health,
   * its status tag and its wind-up, so that nothing over the two heads tells them apart.
   */
  addDouble(c: CompanionUnit, owner: ChampionUnit, name: string): void {
    this.addChampion({ ...owner, id: c.id }, name, false);
    this.doubles.set(c.id, owner.id);
  }

  addCompanion(c: CompanionUnit, ally: boolean): void {
    this.bars.set(c.id, this.makeBar(`hb pet ${ally ? "me" : "foe"}`, null, false, true));
  }

  /** A wind-up with a cast bar was cut short: the bar turns red where it stopped and fades (INTERRUPT). */
  castCut(unitId: number): void {
    const bar = this.bars.get(unitId);
    if (bar?.cast) bar.cut = INTERRUPT.time;
  }

  /**
   * A press the viewer made that was refused: the button's icon (`iconHtml`, an <img> or an inline <svg>) and `text`
   * (the seconds left on its cooldown, or why) beside the champion's bar. A new refusal replaces the one shown.
   */
  deny(unitId: number, iconHtml: string, text: string): void {
    const bar = this.bars.get(unitId);
    if (!bar) return;
    if (!bar.deny) {
      const el = document.createElement("div");
      el.className = "deny";
      el.innerHTML = `<div class="ic"></div><span></span>`;
      bar.el.appendChild(el);
      bar.deny = { el, icon: el.querySelector<HTMLElement>(".ic")!, text: el.querySelector<HTMLElement>("span")!, t: DENY_LIFE };
    }
    const d = bar.deny;
    d.icon.innerHTML = iconHtml;
    d.text.textContent = text;
    d.t = 0;
    d.el.style.opacity = "1";
    d.el.style.display = "";
    // Restart the little shake on every refusal, the same button mashed included.
    d.el.classList.remove("pop");
    void d.el.offsetWidth;
    d.el.classList.add("pop");
  }

  /** The unit's status tag, in the place of its name. The word and colour are written only when they change; the countdown every frame. */
  private drawTag(state: MatchState, bar: Bar, slot: TagSlot, u: Unit): void {
    const tag = unitTag(state, u);
    const shown = tag ? `${tag.key}|${tag.text}` : "";
    if (shown !== slot.shown) {
      bar.measure = true;
      slot.el.hidden = !tag;
      if (tag) {
        slot.word.textContent = tag.text;
        slot.el.style.setProperty("--c", tag.color);
      }
      slot.shown = shown;
    }
    if (tag) slot.fill.style.transform = `scaleX(${tag.left.toFixed(3)})`;
  }

  /** The second-press marker: the icon and key written when the button changes, the ring every frame. */
  private drawAgain(slot: AgainSlot, u: ChampionUnit): void {
    const sp = secondPressOf(u);
    const a = sp ? abilityOf(u, sp.slot) : undefined;
    const shown = sp && a ? `${sp.slot}|${a.icon}` : "";
    if (shown !== slot.shown) {
      slot.el.hidden = !shown;
      if (sp && a) {
        slot.icon.innerHTML = denialIcon(a);
        if (slot.key) slot.key.textContent = keyLabel(sp.slot);
      }
      slot.shown = shown;
    }
    if (!sp) return;
    slot.el.style.setProperty("--left", (sp.window > 0 ? Math.max(0, Math.min(1, sp.left / sp.window)) : 0).toFixed(3));
    // Not open yet, or open but held back (a stun, a silence): dim, as a press now would not be taken.
    slot.el.classList.toggle("shut", !sp.open || (!!a && abilityBlocked(u, sp.slot, a)));
    slot.el.classList.toggle("closing", !slot.el.classList.contains("shut") && sp.left < AGAIN_CLOSING);
  }

  toScreen(x: number, y: number, z: number, r = this.canvas.getBoundingClientRect()): ScreenPoint {
    this.v.set(x, y, z).project(this.camera);
    return { x: ((this.v.x + 1) / 2) * r.width, y: ((1 - this.v.y) / 2) * r.height, visible: this.v.z < 1 && this.v.z > -1 };
  }

  /** Whether a text floated up at a spot is shown (Frenzy shows only those on what he sees); all, when unset. */
  floatShown: ((x: number, z: number) => boolean) | null = null;

  floatText(x: number, y: number, z: number, text: string, color: string, big = false): Float {
    const el = document.createElement("div");
    el.className = `ft${big ? " big" : ""}`;
    if (this.floatShown && !this.floatShown(x, z)) el.style.display = "none";
    el.textContent = text;
    el.style.color = color;
    this.root.appendChild(el);
    const f: Float = { el, x, y, z, t: 0, pop: 0, amount: 0 };
    this.floats.push(f);
    return f;
  }

  /**
   * A damage number, drawn bigger the more it took (amountScale). Under a `key` (who hit whom), a blow landing within
   * MERGE_WINDOW of the last number under the same key adds to it instead of showing a number of its own: two quills
   * of one volley read 8, not 4 and 4, and the number grows to the size of 8.
   */
  floatDamage(key: string | undefined, x: number, y: number, z: number, amount: number, color: string): void {
    const f = key === undefined ? undefined : mergeTarget(this.floats, key);
    if (f) {
      f.amount += amount;
      f.el.textContent = damageText(f.amount);
      sizeByAmount(f);
      f.pop = f.t;
      return;
    }
    const made = this.floatText(x, y, z, damageText(amount), color);
    made.key = key;
    made.amount = amount;
    sizeByAmount(made);
  }

  /** A heal number ("+12"), drawn bigger the more it brought back, as a damage number is. */
  floatHeal(x: number, y: number, z: number, amount: number, color: string): void {
    const made = this.floatText(x, y, z, `+${Math.max(1, Math.round(amount))}`, color);
    made.amount = amount;
    sizeByAmount(made);
  }

  private place(bar: Bar, show: boolean, x: number, y: number, z: number, rect: DOMRect): boolean {
    const s = this.toScreen(x, y, z, rect);
    if (!show || !s.visible || s.x < 0 || s.y < 0 || s.x > rect.width || s.y > rect.height) {
      bar.el.style.display = "none";
      bar.link.hidden = true;
      bar.dx = bar.dy = 0;
      bar.compact = false;
      return false;
    }
    bar.el.style.display = "";
    bar.x = s.x;
    bar.y = s.y;
    this.visible.push(bar);
    return true;
  }

  private arrange(rect: DOMRect): void {
    // Viewer, other champions (including doubles), orb, companions. Never sort by the
    // underlying unit kind or the layout could give an enemy double away.
    this.visible.sort((a, b) => a.priority - b.priority);
    for (const bar of this.visible) {
      if (!bar.name) continue;
      bar.compact = this.teamFight && bar.priority === 1 && crowded(bar, this.visible, bar.compact);
      const hide = bar.compact || !!bar.tag?.shown;
      if (bar.name.hidden !== hide) {
        bar.name.hidden = hide;
        bar.measure = true;
      }
    }
    for (const bar of this.visible) {
      if (!bar.measure) continue;
      bar.width = Math.max(bar.el.offsetWidth, bar.tag?.el.offsetWidth ?? 0) + (bar.health.shielded ? 32 : 0);
      bar.height = bar.el.offsetHeight + (bar.again?.shown ? bar.again.el.offsetHeight + 14 : 0);
      bar.measure = false;
    }
    separateBars(this.visible, rect.width, rect.height);
    for (const bar of this.visible) {
      const x = bar.x + bar.dx;
      const y = bar.y + bar.dy;
      bar.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
      // A light leader behind the plates keeps the owner clear in a pile-up.
      const length = Math.hypot(bar.dx, bar.dy);
      bar.link.hidden = length < 13;
      if (length >= 13) {
        bar.link.style.transform = `translate(${x}px,${y - 1}px) rotate(${Math.atan2(-bar.dy, -bar.dx)}rad) scaleX(${length})`;
      }
    }
  }

  update(
    state: MatchState,
    dt: number,
    show: boolean,
    pose: (u: { id: number; x: number; z: number }) => { x: number; z: number },
    height: (id: number) => number,
    arrowTarget: Unit | undefined,
    hidden: ReadonlySet<number>,
  ): void {
    // Projection runs before renderer.render(), including the first frame after camera.lookAt().
    this.camera.updateMatrixWorld();
    const rect = this.canvas.getBoundingClientRect();
    if (this.counting !== (state.phase === "countdown")) {
      this.counting = !this.counting;
      this.root.classList.toggle("counting", this.counting);
    }
    this.visible.length = 0;
    for (const bar of this.bars.values()) {
      const d = bar.deny;
      if (!d || d.t >= DENY_LIFE) continue;
      d.t += dt;
      d.el.style.opacity = String(Math.min(1, (DENY_LIFE - d.t) / DENY_FADE));
      if (d.t >= DENY_LIFE) d.el.style.display = "none";
    }
    for (const at of state.units) {
      const bar = this.bars.get(at.id);
      if (!bar) continue;
      // Inside a body by its own lunge: of its bar only the second press (the way out) and its charges are shown, over the
      // bar of whoever it is in.
      const host = at.kind === "champion" && !at.dead ? possessedBy(state, at) : undefined;
      const body = host ?? at;
      const p = pose(body);
      if (bar.riding !== !!host) {
        bar.riding = !!host;
        bar.el.classList.toggle("riding", bar.riding);
        bar.measure = true;
      }
      if (!this.place(bar, show && !at.dead && !hidden.has(body.id), p.x, height(body.id), p.z, rect)) continue;
      if (host) bar.y -= (this.bars.get(host.id)?.height ?? 0) + RIDING_GAP;
      // An enemy's double stands where it stands and reads as the champion it passes for.
      const twin = this.doubles.get(at.id);
      const u = twin === undefined ? at : (state.units.find((o) => o.id === twin) ?? at);
      // A shield is a white stretch after the health. What of it does not fit in the bar (a shield on full health)
      // gets a block of its own after the last one, and the others get narrower with it.
      // A champion's heal cap: the faint stretch after the health is what a heal could still bring back.
      const shield = u.kind === "champion" ? statusStrength(u, "shield") : 0;
      if (bar.health.shielded !== (shield > 0)) bar.measure = true;
      bar.health.update(u.hp, shield, u.maxHp, healthBlocks(u.maxHp), u.kind === "champion" ? u.healCap : u.hp);
      if (bar.tag) this.drawTag(state, bar, bar.tag, u);
      if (u.kind !== "champion") continue;
      if (bar.again) {
        const previous = bar.again.shown;
        this.drawAgain(bar.again, u);
        if (bar.again.shown !== previous) bar.measure = true;
      }
      if (bar.energy && bar.energyEl) {
        bar.energy.update(u.energy, 0, rules.energy.max, rules.energy.max / rules.energy.commandCost);
        const charged = u.energy >= rules.energy.max;
        bar.energyEl.classList.toggle("full", charged);
        bar.energyEl.classList.toggle("charging", !charged && centerIncome(state, u) > 0);
      }
      const ammo = u.sewing?.pins.length ?? (melodySpec(u.champion) ? tonesOf(u) : bloodMax(u.champion) ? u.blood.charges : u.ammo);
      if (bar.ammo && bar.ammoShown !== ammo) {
        bar.ammo.forEach((pip, i) => pip.classList.toggle("on", i < ammo));
        bar.ammoShown = ammo;
        bar.ammo[0]?.parentElement?.classList.toggle("full", ammo >= bar.ammo.length);
      }
      if (bar.cast && bar.castFill) {
        // A basic attack has no cast bar (as in Battlerite): it is read off the champion. Its EX has one.
        const a = u.cast ? abilityOf(u, u.cast.slot) : undefined;
        const shown = !!u.cast && !!a && (bar.ally || !privateCast(a)) && drawsWindUp(getChampion(u.champion), u.cast.slot, a);
        bar.cut = Math.max(0, (bar.cut ?? 0) - dt);
        const cut = !shown && bar.cut > 0;
        bar.cast.style.visibility = shown || cut ? "visible" : "hidden";
        bar.cast.classList.toggle("cut", cut);
        bar.cast.style.opacity = cut ? String(bar.cut / INTERRUPT.time) : "";
        if (shown) bar.castFill.style.width = `${castProgress(state, u) * 100}%`;
      }
    }
    const orb = state.orb;
    if (this.place(this.orbBar, show && orb.alive, orb.x, 2.5, orb.z, rect)) this.orbBar.health.update(orb.hp, 0, orb.maxHp, 1);
    this.arrange(rect);

    // Arrow at the screen edge pointing to an off-screen enemy.
    let arrow = false;
    if (show && arrowTarget && !arrowTarget.dead) {
      const s = this.toScreen(arrowTarget.x, 1, arrowTarget.z, rect);
      const W = rect.width;
      const H = rect.height;
      if (!s.visible || s.x < 24 || s.x > W - 24 || s.y < 24 || s.y > H - 24) {
        arrow = true;
        const dx = s.x - W / 2;
        const dy = s.y - H / 2;
        const k = Math.min((W / 2 - 30) / Math.max(1e-3, Math.abs(dx)), (H / 2 - 30) / Math.max(1e-3, Math.abs(dy)));
        this.edge.style.transform = `translate(${W / 2 + dx * k}px,${H / 2 + dy * k}px) translate(-50%,-50%) rotate(${Math.atan2(dy, dx)}rad)`;
      }
    }
    this.edge.style.display = arrow ? "" : "none";

    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]!;
      f.t += dt;
      const s = this.toScreen(f.x, f.y + f.t * 1.6, f.z, rect);
      f.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%) scale(${f.t - f.pop < 0.08 ? 1.3 : 1})`;
      f.el.style.opacity = String(Math.max(0, 1 - (f.t / FLOAT_LIFE) ** 2));
      if (f.t > FLOAT_LIFE) {
        f.el.remove();
        this.floats.splice(i, 1);
      }
    }
  }

  clearFloats(): void {
    for (const f of this.floats) f.el.remove();
    this.floats.length = 0;
  }

  dispose(): void {
    this.root.replaceChildren();
  }
}
