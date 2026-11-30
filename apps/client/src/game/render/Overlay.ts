// DOM layer over the canvas: health bars, cast bars, status tags, floating numbers, off-screen arrow.
// Updated every frame through direct DOM writes (no React state in the hot path).
//
// Status tag: one short word in the status's colour with its countdown under it, in the place of the unit's name
// while it lasts. Which status gets the slot is decided in statusTags.ts.

import * as THREE from "three";
import { HEALTH_BLOCK, rules } from "@smash/content";
import { magazineOf, statusStrength, type ChampionUnit, type CompanionUnit, type MatchState, type Unit } from "@smash/sim";
import { unitTag } from "./statusTags.ts";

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

interface Bar {
  el: HTMLElement;
  /** The health track, cut into blocks of HEALTH_BLOCK health for a unit; `maxHp` is the amount the whole track stood for when the cut was made. */
  track: HTMLElement;
  maxHp: number;
  fill: HTMLElement;
  shield?: HTMLElement;
  energy?: HTMLElement;
  cast?: HTMLElement;
  castFill?: HTMLElement;
  /** The unit's name; a status tag takes its place while there is one. */
  name?: HTMLElement;
  tag?: TagSlot;
  /** The rounds of a champion's drum (ProjectileAbility.magazine), one pip each, and how many are lit now. */
  ammo?: HTMLElement[];
  ammoShown?: number;
}

interface Float {
  el: HTMLElement;
  x: number;
  y: number;
  z: number;
  t: number;
}

const FLOAT_LIFE = 0.9;

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export class Overlay {
  private readonly bars = new Map<number, Bar>();
  private readonly orbBar: Bar;
  private readonly floats: Float[] = [];
  private readonly edge: HTMLElement;
  private readonly v = new THREE.Vector3();

  constructor(
    private readonly root: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.Camera,
  ) {
    root.replaceChildren();
    this.orbBar = this.makeBar("hb orb", "Orb", false, false);
    this.edge = document.createElement("div");
    this.edge.className = "edge";
    root.appendChild(this.edge);
  }

  /** `full`: a champion's bar, with a shield, energy and a cast bar. `tag`: a unit's bar, with a status tag. */
  private makeBar(cls: string, name: string | null, full: boolean, tag: boolean): Bar {
    const el = document.createElement("div");
    el.className = cls;
    el.innerHTML =
      (tag ? `<div class="tag" hidden><span></span><div><i></i></div></div>` : "") +
      (name ? `<b></b>` : "") +
      `<div class="tr"><i class="f"></i>${full ? '<i class="s"></i>' : ""}</div>` +
      (full ? `<div class="en"><i></i></div><div class="cast"><i></i></div>` : "");
    this.root.appendChild(el);
    const q = (s: string) => el.querySelector<HTMLElement>(s) ?? undefined;
    const bar: Bar = { el, track: q(".tr")!, maxHp: 0, fill: q(".f")!, shield: q(".s"), energy: q(".en i"), cast: q(".cast"), castFill: q(".cast i"), name: q("b") };
    if (bar.name) bar.name.textContent = name;
    if (tag) bar.tag = { el: q(".tag")!, word: q(".tag span")!, fill: q(".tag i")!, shown: "" };
    return bar;
  }

  addChampion(u: ChampionUnit, name: string, ally: boolean): void {
    const bar = this.makeBar(`hb ${ally ? "me" : "foe"}`, name, true, true);
    this.bars.set(u.id, bar);
    // A drum is counted by everyone: its rounds sit over the health bar, for the enemy as for its owner.
    const mag = magazineOf(u.champion);
    if (mag) {
      const row = document.createElement("div");
      row.className = "ammo";
      // A drum that runs hotter as it empties: the pips of its hardest rounds are marked, so few pips left reads as danger.
      row.innerHTML = Array.from({ length: mag.rounds }, (_, i) => `<i${hotRound(mag, i) ? ' class="hot"' : ""}></i>`).join("");
      bar.el.insertBefore(row, bar.track);
      bar.ammo = [...row.querySelectorAll<HTMLElement>("i")];
    }
  }

  addCompanion(c: CompanionUnit, ally: boolean): void {
    this.bars.set(c.id, this.makeBar(`hb pet ${ally ? "me" : "foe"}`, null, false, true));
  }

  /** The unit's status tag, in the place of its name. The word and colour are written only when they change; the countdown every frame. */
  private drawTag(bar: Bar, slot: TagSlot, u: Unit): void {
    const tag = unitTag(u);
    const shown = tag ? `${tag.key}|${tag.text}` : "";
    if (shown !== slot.shown) {
      slot.el.hidden = !tag;
      if (bar.name) bar.name.hidden = !!tag;
      if (tag) {
        slot.word.textContent = tag.text;
        slot.el.style.setProperty("--c", tag.color);
      }
      slot.shown = shown;
    }
    if (tag) slot.fill.style.width = `${tag.left * 100}%`;
  }

  toScreen(x: number, y: number, z: number): ScreenPoint {
    const r = this.canvas.getBoundingClientRect();
    this.v.set(x, y, z).project(this.camera);
    return { x: ((this.v.x + 1) / 2) * r.width, y: ((1 - this.v.y) / 2) * r.height, visible: this.v.z < 1 && this.v.z > -1 };
  }

  floatText(x: number, y: number, z: number, text: string, color: string, big = false): void {
    const el = document.createElement("div");
    el.className = `ft${big ? " big" : ""}`;
    el.textContent = text;
    el.style.color = color;
    this.root.appendChild(el);
    this.floats.push({ el, x, y, z, t: 0 });
  }

  private place(bar: Bar, show: boolean, x: number, y: number, z: number): boolean {
    const s = this.toScreen(x, y, z);
    const visible = show && s.visible;
    bar.el.style.display = visible ? "" : "none";
    if (visible) bar.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%)`;
    return visible;
  }

  update(
    state: MatchState,
    dt: number,
    show: boolean,
    pose: (u: { id: number; x: number; z: number }) => { x: number; z: number },
    height: (id: number) => number,
    arrowTarget: ChampionUnit | undefined,
    hidden: ReadonlySet<number>,
  ): void {
    for (const u of state.units) {
      const bar = this.bars.get(u.id);
      if (!bar) continue;
      const p = pose(u);
      if (!this.place(bar, show && !u.dead && !hidden.has(u.id), p.x, height(u.id), p.z)) continue;
      // A shield is a white stretch after the health. When the two do not fit in the bar (a shield on full health),
      // the bar stands for health + shield instead of max health, and the blocks get narrower with it.
      const shield = statusStrength(u, "shield");
      const whole = Math.max(u.maxHp, u.hp + shield);
      const hp = (u.hp / whole) * 100;
      bar.fill.style.width = `${hp}%`;
      if (whole !== bar.maxHp) {
        bar.track.style.setProperty("--blk", `${(HEALTH_BLOCK / whole) * 100}%`);
        bar.maxHp = whole;
      }
      if (bar.tag) this.drawTag(bar, bar.tag, u);
      if (u.kind !== "champion") continue;
      if (bar.shield) {
        bar.shield.style.left = `${hp}%`;
        bar.shield.style.width = `${(shield / whole) * 100}%`;
      }
      if (bar.energy) bar.energy.style.width = `${(u.energy / rules.energy.max) * 100}%`;
      if (bar.ammo && bar.ammoShown !== u.ammo) {
        bar.ammo.forEach((pip, i) => pip.classList.toggle("on", i < u.ammo));
        bar.ammoShown = u.ammo;
      }
      if (bar.cast && bar.castFill) {
        bar.cast.style.visibility = u.cast ? "visible" : "hidden";
        if (u.cast) bar.castFill.style.width = `${(1 - u.cast.time / u.cast.total) * 100}%`;
      }
    }
    const orb = state.orb;
    if (this.place(this.orbBar, show && orb.alive, orb.x, 2.5, orb.z)) this.orbBar.fill.style.width = `${(orb.hp / orb.maxHp) * 100}%`;

    // Arrow at the screen edge pointing to an off-screen enemy.
    let arrow = false;
    if (show && arrowTarget && !arrowTarget.dead) {
      const r = this.canvas.getBoundingClientRect();
      const s = this.toScreen(arrowTarget.x, 1, arrowTarget.z);
      const W = r.width;
      const H = r.height;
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
      const s = this.toScreen(f.x, f.y + f.t * 1.6, f.z);
      f.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%) scale(${f.t < 0.08 ? 1.3 : 1})`;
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
