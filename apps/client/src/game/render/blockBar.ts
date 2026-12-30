// A bar cut into separate rounded blocks of equal width (health over a unit and on the HUD, energy on the HUD).
// Each block is its own element that clips its fill, so the corners are round on any background; the DOM is written
// only when a number changes.

interface Block {
  el: HTMLElement;
  fill: HTMLElement;
  extra: HTMLElement | null;
  /** The stretch a heal could still bring back (health up to the heal cap); only on a bar with an extra. */
  back: HTMLElement | null;
  fillW: number;
  extraL: number;
  extraW: number;
  backL: number;
  backW: number;
}

/** Widths are compared in tenths of a percent: finer than a pixel on any bar here. */
const q = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 1000);

export class BlockBar {
  private blocks: Block[] = [];
  /** One more block after the rest, for what does not fit in `max` (a shield on full health); hidden while empty. */
  private over: Block | null = null;
  private overGrow = -1;

  get shielded(): boolean {
    return this.root.classList.contains("shielded");
  }

  /** `withExtra`: the bar also shows a second amount after the first (a shield after the health). */
  constructor(
    private readonly root: HTMLElement,
    private readonly withExtra: boolean,
  ) {}

  private make(): Block {
    const el = document.createElement("div");
    el.className = "blk";
    const fill = document.createElement("i");
    fill.className = "f";
    el.append(fill);
    let extra: HTMLElement | null = null;
    let back: HTMLElement | null = null;
    if (this.withExtra) {
      // Under the shield: a shield on a wounded champion covers what could be healed, as it covers the health.
      back = document.createElement("i");
      back.className = "r";
      extra = document.createElement("i");
      extra.className = "s";
      el.append(back, extra);
    }
    this.root.append(el);
    return { el, fill, extra, back, fillW: -1, extraL: -1, extraW: -1, backL: -1, backW: -1 };
  }

  private draw(b: Block, value: number, extra: number, start: number, size: number, cap = value): void {
    const w = q((value - start) / size);
    if (w !== b.fillW) {
      b.fill.style.width = `${w / 10}%`;
      b.fillW = w;
    }
    if (b.back) {
      const bw = Math.max(0, q((cap - start) / size) - w);
      if (w !== b.backL || bw !== b.backW) {
        b.back.style.left = `${w / 10}%`;
        b.back.style.width = `${bw / 10}%`;
        b.backL = w;
        b.backW = bw;
      }
    }
    if (!b.extra) return;
    const l = w;
    const ew = q((value + extra - start) / size) - l;
    if (l !== b.extraL || ew !== b.extraW) {
      b.extra.style.left = `${l / 10}%`;
      b.extra.style.width = `${Math.max(0, ew) / 10}%`;
      b.extraL = l;
      b.extraW = ew;
    }
  }

  /**
   * `value` (and `extra` after it) out of `max`, in `count` equal blocks. `cap`: how far a heal could bring `value`
   * back (a champion's heal cap), drawn as a faint stretch after it; past it the bar is plain empty, lost for the round.
   */
  update(value: number, extra: number, max: number, count: number, cap = value): void {
    if (count !== this.blocks.length) {
      this.root.replaceChildren();
      this.blocks = Array.from({ length: count }, () => this.make());
      this.over = this.withExtra ? this.make() : null;
      if (this.over) this.over.el.classList.add("over");
      this.overGrow = -1;
    }
    const size = max / count;
    this.blocks.forEach((b, i) => this.draw(b, value, extra, i * size, size, Math.min(cap, max)));
    if (!this.over) return;
    this.root.classList.toggle("shielded", extra > 0);
    // What sticks out past `max` gets a block as wide as its share of a block, so the others keep their scale.
    const beyond = Math.max(0, value + extra - max);
    const grow = Math.round((beyond / size) * 1000);
    if (grow !== this.overGrow) {
      this.over.el.hidden = grow === 0;
      this.over.el.style.flexGrow = String(grow / 1000);
      this.overGrow = grow;
    }
    if (grow > 0) this.draw(this.over, value, extra, max, beyond);
  }
}
