// The network readout of an online fight (the "Network stats" setting): the ping, the snapshots a second and their
// size, what is late or held back, and whether the sim keeps 60 ticks a second. For telling a thin link, a lossy one
// and a slow machine apart when a match lags; it is not shown unless asked for. It keeps a row a second for the whole
// match, and its button copies them as a log to paste into a bug report (it stays over the end screen).

import { TICK_DT } from "@smash/sim";
import { t } from "../i18n/t.ts";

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

/** One row of the log for one window: `at` seconds into the match. */
export function netRow(prev: NetSample, cur: NetSample, seconds: number, at: number): string {
  const ping = cur.pingMs === null ? "-" : String(Math.round(cur.pingMs));
  const sim = `sim ${Math.round(rate(cur.ticks, prev.ticks, seconds))} drop ${Math.round(rate(cur.droppedTicks, prev.droppedTicks, seconds))}`;
  const head = `${String(Math.round(at)).padStart(4)}s ping ${ping}`;
  if (cur.role === "host") {
    return `${head} | out ${rate(cur.snapsOut, prev.snapsOut, seconds).toFixed(1)}/s ${kb(rate(cur.snapBytesOut, prev.snapBytesOut, seconds))}KB/s wait ${kb(cur.snapBuffered)}KB held ${Math.round(rate(cur.heldTicks, prev.heldTicks, seconds))} | input queue ${cur.inputQueue} late ${Math.round(rate(cur.inputStarved, prev.inputStarved, seconds))} | ${sim}`;
  }
  return `${head} | in ${rate(cur.snapsIn, prev.snapsIn, seconds).toFixed(1)}/s ${kb(rate(cur.snapBytesIn, prev.snapBytesIn, seconds))}KB/s gap ${Math.round(cur.worstGapMs)}ms | unconfirmed ${cur.pending} missed ${cur.missed - prev.missed} full ${cur.resyncs - prev.resyncs} | ${sim}`;
}

/** The whole log: a header, a summary of the match, then a row a second. */
export function netLog(first: NetSample, last: NetSample, seconds: number, worstGapMs: number, pings: number[], rows: string[]): string {
  const host = last.role === "host";
  const avgPing = pings.length ? Math.round(pings.reduce((a, b) => a + b, 0) / pings.length) : null;
  const maxPing = pings.length ? Math.round(Math.max(...pings)) : null;
  const per = (cur: number, prev: number) => (seconds > 0 ? rate(cur, prev, seconds) : 0);
  const summary = host
    ? `snapshots out ${per(last.snapsOut, first.snapsOut).toFixed(1)}/s, ${kb(per(last.snapBytesOut, first.snapBytesOut))} KB/s; held ${last.heldTicks - first.heldTicks} ticks; guest input late ${last.inputStarved - first.inputStarved} ticks`
    : `snapshots in ${per(last.snapsIn, first.snapsIn).toFixed(1)}/s, ${kb(per(last.snapBytesIn, first.snapBytesIn))} KB/s; worst gap ${Math.round(worstGapMs)} ms; missed ${last.missed - first.missed}; full asked ${last.resyncs - first.resyncs}`;
  return [
    `SMASH network log · ${last.role} · ${Math.round(seconds)} s`,
    `ping avg ${avgPing ?? "-"} ms, max ${maxPing ?? "-"} ms; ${summary}; sim ${per(last.ticks, first.ticks).toFixed(1)} ticks/s, dropped ${last.droppedTicks - first.droppedTicks}`,
    ...rows,
  ].join("\n");
}

/** A long match keeps its last hour, a row a second. */
const MAX_ROWS = 3600;

export class NetMeter {
  private readonly el: HTMLDivElement;
  private readonly text: HTMLDivElement;
  private readonly copy: HTMLButtonElement;
  private prev: NetSample | null = null;
  private prevAt = 0;
  private first: NetSample | null = null;
  private firstAt = 0;
  private worstGapMs = 0;
  private readonly pings: number[] = [];
  private readonly rows: string[] = [];
  private copiedTimer = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement("div");
    this.el.className = "netstats";
    this.text = document.createElement("div");
    this.text.textContent = "…";
    this.copy = document.createElement("button");
    this.copy.type = "button";
    this.copy.className = "netstats-copy";
    this.copy.textContent = t("Copy log");
    this.copy.addEventListener("click", () => void this.copyLog());
    this.el.append(this.text, this.copy);
    parent.append(this.el);
  }

  /** The log so far (netLog). */
  log(): string {
    if (!this.first || !this.prev) return "SMASH network log: nothing measured yet";
    return netLog(this.first, this.prev, (this.prevAt - this.firstAt) / 1000, this.worstGapMs, this.pings, this.rows);
  }

  private async copyLog(): Promise<void> {
    const text = this.log();
    let done = false;
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch {
      // No clipboard access (an insecure page, a refused permission): the old way, through a selected text area.
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      done = document.execCommand("copy");
      area.remove();
    }
    this.copy.textContent = done ? t("Copied") : t("Could not copy");
    window.clearTimeout(this.copiedTimer);
    this.copiedTimer = window.setTimeout(() => (this.copy.textContent = t("Copy log")), 1500);
  }

  /** Once a frame. True when a window closed and the text was rewritten: what is "worst in the window" starts again. */
  update(nowMs: number, sample: NetSample): boolean {
    if (!this.prev) {
      this.prev = this.first = sample;
      this.prevAt = this.firstAt = nowMs;
      return false;
    }
    const seconds = (nowMs - this.prevAt) / 1000;
    if (seconds < WINDOW_S) return false;
    this.text.textContent = netLines(this.prev, sample, seconds).join("\n");
    this.rows.push(netRow(this.prev, sample, seconds, (nowMs - this.firstAt) / 1000));
    if (this.rows.length > MAX_ROWS) this.rows.shift();
    if (sample.pingMs !== null) this.pings.push(sample.pingMs);
    if (this.pings.length > MAX_ROWS) this.pings.shift();
    this.worstGapMs = Math.max(this.worstGapMs, sample.worstGapMs);
    this.prev = sample;
    this.prevAt = nowMs;
    return true;
  }

  dispose(): void {
    window.clearTimeout(this.copiedTimer);
    this.el.remove();
  }
}
