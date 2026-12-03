// Lays what a status on the viewer's champion (and standing outside sudden death's zone) does to the picture
// (screenLooks.ts) over the canvas: one element with
// CSS gradients, between the canvas and the health bars, and a filter on the canvas while a status pales the picture.
// No shader of its own: nothing compiles in a fight for it, and with no status on it is not drawn at all.
// It also keeps the comings and goings: a look fades in, fades out when its status is over (still moving), and a
// sleep broken by a hit wakes with a flash.

import { STATUSES, type StatusId } from "@smash/content";
import {
  BLIND_FADE_OUT,
  NO_FRAME,
  SCREEN_FADE_IN,
  SCREEN_FADE_OUT,
  SCREEN_LOOKS,
  WAKE_EARLY,
  WAKE_FLASH,
  NO_ZONE_FRAME,
  ZONE_LOOK,
  pickScreenStatuses,
  screenFrame,
  type ScreenFrame,
  type ScreenStatus,
  type ZoneFrame,
} from "./screenLooks.ts";

interface Shown {
  s: ScreenStatus;
  strength: number;
  /** Its status is over: fading out. */
  out: boolean;
}

/** Where the blind leaves the eyes, on the screen: the champion's point and the radius it sees to, in CSS pixels. */
export interface BlindCircle {
  x: number;
  y: number;
  r: number;
}

/** How fast the wake flash dies out, in seconds. */
const FLASH_TIME = 0.15;

const rgba = (hex: string, a: number): string => {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
};

export class StatusScreen {
  private readonly el: HTMLDivElement;
  private edge: Shown | null = null;
  private blind: Shown | null = null;
  private flash = 0;
  private filter = "";
  private background = "";
  private frame: ScreenFrame = { ...NO_FRAME };
  /** Sudden death's look (screenLooks.ts, zoneFrame), under the statuses'. */
  private zone: ZoneFrame = { ...NO_ZONE_FRAME };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.el = document.createElement("div");
    this.el.className = "status-screen";
    this.el.hidden = true;
    canvas.after(this.el);
  }

  /** Nothing on screen, and nothing left fading (a new round, the menu, the setting turned off). */
  clear(): void {
    this.edge = this.blind = null;
    this.flash = 0;
    this.zone = { ...NO_ZONE_FRAME };
    this.paint(NO_FRAME, null, null);
  }

  /**
   * Follows the viewer's statuses (null: dead, or not in a fight) by `dt` seconds of game time, and returns what the
   * camera should do; `draw` then lays the colours over the canvas.
   */
  update(status: Readonly<Partial<Record<StatusId, { time: number; total: number; amount: number }>>> | null, dt: number, still: boolean): ScreenFrame {
    const pick = status ? pickScreenStatuses(status) : { edge: null, blind: null };
    const wasEdge = this.edge;
    this.edge = this.follow(this.edge, pick.edge, dt, SCREEN_FADE_OUT);
    if (wasEdge && !wasEdge.out && this.edge?.out && wasEdge.s.id === "sleep" && wasEdge.s.left > WAKE_EARLY) this.flash = WAKE_FLASH;
    this.blind = this.follow(this.blind, pick.blind, dt, BLIND_FADE_OUT);
    this.flash *= Math.exp(-dt / FLASH_TIME);
    if (this.flash < 0.01) this.flash = 0;
    const f = this.edge ? screenFrame(SCREEN_LOOKS[this.edge.s.id]!, this.edge.s, this.edge.strength, still) : { ...NO_FRAME };
    if (this.blind) f.blind = screenFrame(SCREEN_LOOKS.blind!, this.blind.s, this.blind.strength, still).blind;
    this.frame = f;
    return f;
  }

  /** The blind's strength (meters it still sees), for the caller to turn into a circle on the screen. */
  get blindMeters(): number | null {
    return this.blind ? this.blind.s.amount : null;
  }

  /** Sudden death's look for this frame (GameView follows it: followZone, zoneFrame). */
  setZone(f: ZoneFrame): void {
    this.zone = f;
  }

  draw(circle: BlindCircle | null): void {
    this.paint(this.frame, this.edge ? STATUSES[this.edge.s.id].color : null, circle);
  }

  dispose(): void {
    this.canvas.style.filter = "";
    this.el.remove();
  }

  private follow(cur: Shown | null, next: ScreenStatus | null, dt: number, fadeOut: number): Shown | null {
    if (next) {
      // A new status takes over from the strength the old one had, so the edge never jumps.
      const strength = cur ? cur.strength : 0;
      return { s: next, strength: Math.min(1, strength + dt / SCREEN_FADE_IN), out: false };
    }
    if (!cur) return null;
    const strength = cur.strength - dt / fadeOut;
    if (strength <= 0) return null;
    // Still moving as it goes, from where it was.
    return { s: { ...cur.s, elapsed: cur.s.elapsed + dt, left: 0 }, strength, out: true };
  }

  private paint(f: ScreenFrame, color: string | null, circle: BlindCircle | null): void {
    const layers: string[] = [];
    if (this.flash > 0) layers.push(`linear-gradient(${rgba("#ffffff", this.flash)},${rgba("#ffffff", this.flash)})`);
    if (f.blind > 0 && circle) {
      // Shut fast from wide open: the circle closes in on the champion as it comes.
      const r = circle.r * (1 + 2.5 * (1 - f.blind));
      layers.push(
        `radial-gradient(circle at ${circle.x.toFixed(1)}px ${circle.y.toFixed(1)}px, rgba(0,0,0,0) ${(r * 0.72).toFixed(1)}px, ${rgba("#0a0b10", 0.6 * f.blind)} ${r.toFixed(1)}px, ${rgba("#07080c", 0.94 * f.blind)} ${(r * 1.35).toFixed(1)}px)`,
      );
    }
    if (color && f.vignette > 0.002) layers.push(`radial-gradient(ellipse 72% 72% at 50% 50%, rgba(0,0,0,0) ${(f.inner * 100).toFixed(1)}%, ${rgba(color, f.vignette)} 100%)`);
    if (color && f.edge > 0.002) layers.push(`linear-gradient(to top, ${rgba(color, f.edge)}, rgba(0,0,0,0) ${(f.edgeHeight * 100).toFixed(1)}%)`);
    // Sudden death's, under the statuses': the red of a tick of damage, then the void's dark edge.
    const z = this.zone;
    if (z.kick > 0.002) layers.push(`radial-gradient(ellipse 72% 72% at 50% 50%, rgba(0,0,0,0) ${((ZONE_LOOK.inner + 0.06) * 100).toFixed(1)}%, ${rgba(ZONE_LOOK.kickColor, z.kick)} 100%)`);
    if (z.vignette > 0.002) layers.push(`radial-gradient(ellipse 72% 72% at 50% 50%, rgba(0,0,0,0) ${(ZONE_LOOK.inner * 100).toFixed(1)}%, ${rgba(ZONE_LOOK.color, z.vignette)} 100%)`);
    const background = layers.join(",");
    if (background !== this.background) {
      this.background = background;
      this.el.style.background = background;
      this.el.hidden = !background;
    }
    const saturate = f.saturate * z.saturate;
    const brightness = f.brightness * z.brightness;
    const filter = Math.abs(saturate - 1) > 0.005 || Math.abs(brightness - 1) > 0.005 ? `saturate(${saturate.toFixed(3)}) brightness(${brightness.toFixed(3)})` : "";
    if (filter !== this.filter) {
      this.filter = filter;
      this.canvas.style.filter = filter;
    }
  }
}
