// The network readout of an online fight (the "Network stats" setting): the ping, the snapshots a second and their
// size, what is late or held back, and whether the sim keeps 60 ticks a second. For telling a thin link, a lossy one
// and a slow machine apart when a match lags; it is not shown unless asked for.

import { TICK_DT } from "@smash/sim";

const TICK_RATE = Math.round(1 / TICK_DT);

/** Running totals since the match started (each line's rate is their change over the window), and a few values now. */
export interface NetSample {
  role: "host" | "guest";
  pingMs: number | null;
  snapsOut: number;
  snapBytesOut: number;
  snapsIn: number;
  snapBytesIn: number;
  /** Bytes of snapshots waiting to go, now. */
  snapBuffered: number;
  /** Host: ticks that held back a snapshot because the link was busy. */
  heldTicks: number;
  /** Host: the guest's commands waiting, now, and the ticks that found none. */
  inputQueue: number;
  inputStarved: number;
  /** Guest: the longest wait between two snapshots in this window, in milliseconds. */
  worstGapMs: number;
  /** Guest: commands sent and not yet confirmed by a snapshot, now (about a round trip of ticks). */
  pending: number;
  /** Guest: snapshots that could not be applied (one before them was missed), and requests for a full one. */
  missed: number;
  resyncs: number;
  ticks: number;
  droppedTicks: number;
}

/** The numbers are counted over this long, and the text rewritten as often. */
const WINDOW_S = 1;

const rate = (cur: number, prev: number, seconds: number) => (cur - prev) / seconds;
const kb = (bytes: number) => (bytes / 1024).toFixed(1);

/** The readout's lines for one window of `seconds`, from the samples at its start and its end. */
export function netLines(prev: NetSample, cur: NetSample, seconds: number): string[] {
  const ping = cur.pingMs === null ? "ping …" : `ping ${Math.round(cur.pingMs)} ms`;
  const sim = `sim ${Math.round(rate(cur.ticks, prev.ticks, seconds))}/${TICK_RATE} ticks/s · dropped ${Math.round(rate(cur.droppedTicks, prev.droppedTicks, seconds))}/s`;
  if (cur.role === "host") {
    return [
      `host · ${ping}`,
      `snapshots out ${rate(cur.snapsOut, prev.snapsOut, seconds).toFixed(1)}/s · ${kb(rate(cur.snapBytesOut, prev.snapBytesOut, seconds))} KB/s · waiting ${kb(cur.snapBuffered)} KB`,
      `held ${Math.round(rate(cur.heldTicks, prev.heldTicks, seconds))} ticks/s · guest input queue ${cur.inputQueue} · late ${Math.round(rate(cur.inputStarved, prev.inputStarved, seconds))} ticks/s`,
      sim,
    ];
  }
  return [
    `guest · ${ping}`,
    `snapshots in ${rate(cur.snapsIn, prev.snapsIn, seconds).toFixed(1)}/s · ${kb(rate(cur.snapBytesIn, prev.snapBytesIn, seconds))} KB/s · worst gap ${Math.round(cur.worstGapMs)} ms`,
    `unconfirmed inputs ${cur.pending} · missed ${cur.missed - prev.missed} · full asked ${cur.resyncs - prev.resyncs}`,
    sim,
  ];
}

export class NetMeter {
  private readonly el: HTMLDivElement;
  private prev: NetSample | null = null;
  private prevAt = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement("div");
    this.el.className = "netstats";
    this.el.textContent = "…";
    parent.append(this.el);
  }

  /** Once a frame. True when a window closed and the text was rewritten: what is "worst in the window" starts again. */
  update(nowMs: number, sample: NetSample): boolean {
    if (!this.prev) {
      this.prev = sample;
      this.prevAt = nowMs;
      return false;
    }
    const seconds = (nowMs - this.prevAt) / 1000;
    if (seconds < WINDOW_S) return false;
    this.el.textContent = netLines(this.prev, sample, seconds).join("\n");
    this.prev = sample;
    this.prevAt = nowMs;
    return true;
  }

  dispose(): void {
    this.el.remove();
  }
}
