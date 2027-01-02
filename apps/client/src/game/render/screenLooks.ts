// What a status on the viewer's own champion does to the whole picture: a vignette in the status's colour, and for a
// few of them a movement of the camera (the sway of a stun, the breath of a sleep, a fear's heartbeat). Decided here, as
// data and pure functions; render/StatusScreen.ts lays it over the canvas and GameView moves the camera by it.
//
// Only what the rest of the picture does not already say is drawn. A slow comes with many hits, a burn
// ticks for seconds: either would tint the screen for the whole fight. A disarm, a ground, a reload show on the buttons
// they lock; stacks, haste, regen and shields show on the model and the health bar; an immunity is the tag over the bar.
// A tempo or a lento shows on the cooldowns it speeds or slows; a perch is its champion's own doing, up on a wall, and so is a frenzy (the buttons it locks say it).
// What is left: being unable to act at all (stun, sleep, fear, a lure, a bubble), being held in place or carried
// (root, adrift), what changes what you can do or see (blind, silence, weaken, a frog, a jinx waiting for the next
// press), a doom counting down, and being hidden in a veil.
//
// Only a blind covers the view, and it covers it to what the blind leaves the eyes (its `amount`, in meters): the rest
// is a light, see-through edge that leaves the middle of the screen, where the fight is, as it was.

import { STATUSES, type StatusId } from "@smash/content";

/** How the camera moves under a status (never under reduced motion). */
export type ScreenMotion = "dizzy" | "breathe" | "heartbeat" | "jolt" | "drift" | "countdown";

export interface ScreenLook {
  /** Opacity of the vignette at the very edge, and where (a share of the half-diagonal) it starts. */
  vignette: number;
  inner: number;
  /** A band rising from the bottom edge instead of (or beside) the vignette: opacity, and its height (share of the screen). */
  edge?: { alpha: number; height: number };
  /** Extra vignette at the moment it is put on, dying out over `kickTime` seconds. */
  kick?: number;
  /** Saturation (1 as it is) and brightness (1 as it is) of the picture under it. */
  saturate?: number;
  brightness?: number;
  motion?: ScreenMotion;
  /** Darkness outside the circle of what the blind leaves the eyes. */
  blind?: boolean;
}

/** One status at a time takes the edge of the screen: these, by the status's rank, then the one that ends soonest. A blind lies over any of them. */
export const SCREEN_LOOKS: Readonly<Partial<Record<StatusId, ScreenLook>>> = {
  stun: { vignette: 0.3, inner: 0.52, kick: 0.35, saturate: 0.85, motion: "dizzy" },
  sleep: { vignette: 0.48, inner: 0.4, saturate: 0.6, brightness: 0.8, motion: "breathe" },
  fear: { vignette: 0.3, inner: 0.48, saturate: 0.8, motion: "heartbeat" },
  root: { vignette: 0.1, inner: 0.6, edge: { alpha: 0.4, height: 0.26 }, motion: "jolt" },
  adrift: { vignette: 0.26, inner: 0.55, motion: "drift" },
  silence: { vignette: 0.22, inner: 0.58, kick: 0.25 },
  weaken: { vignette: 0.2, inner: 0.58, saturate: 0.85 },
  doom: { vignette: 0.14, inner: 0.62, motion: "countdown" },
  veil: { vignette: 0.3, inner: 0.5, saturate: 0.5, brightness: 0.96 },
  // Walked off by somebody else's will: the edge of a fear, without its heartbeat (nothing to run from).
  puppet: { vignette: 0.34, inner: 0.46, saturate: 0.75, motion: "drift" },
  lure: { vignette: 0.3, inner: 0.48, saturate: 0.8, motion: "drift" },
  // Shut in a bubble: a stun's edge, still (the bubble holds, it does not daze).
  bubble: { vignette: 0.3, inner: 0.52, kick: 0.3, saturate: 0.9 },
  // Caught in a net: a stun's edge, still (it holds, it does not daze), until it is cut.
  net: { vignette: 0.3, inner: 0.52, kick: 0.3, saturate: 0.9 },
  frog: { vignette: 0.26, inner: 0.55, kick: 0.3, saturate: 0.85 },
  // It blocks nothing yet: a light edge that says the next press is a trap.
  jinx: { vignette: 0.18, inner: 0.6, kick: 0.2 },
  blind: { vignette: 0, inner: 1, blind: true },
};

/** Seconds a look takes to come in, and to go when its status is over (a blind opens more slowly than it shuts). */
export const SCREEN_FADE_IN = 0.08;
export const SCREEN_FADE_OUT = 0.25;
export const BLIND_FADE_OUT = 0.4;
/** How long the kick at the moment a status is put on takes to die out, in seconds. */
const KICK_TIME = 0.18;
/** Waking from a sleep before its time (a hit woke the unit): a white flash, this strong. */
export const WAKE_FLASH = 0.4;
/** A sleep that ends with more than this many seconds left was broken by a hit, not run out. */
export const WAKE_EARLY = 0.1;

/** A status as the screen needs it: which, how long it has been on, how long it was put on for, its strength. */
export interface ScreenStatus {
  id: StatusId;
  /** Seconds since it was put on (or put on again). */
  elapsed: number;
  /** Seconds it still has. */
  left: number;
  total: number;
  amount: number;
}

interface StatusClock {
  time: number;
  total: number;
  amount: number;
}

/**
 * Which status takes the edge of the screen, and whether a blind lies over it, from a unit's statuses. The edge goes
 * to the highest rank and, among equals, to the one that ends soonest (the rule of the tag over the health bar).
 */
export function pickScreenStatuses(status: Readonly<Partial<Record<StatusId, StatusClock>>>): { edge: ScreenStatus | null; blind: ScreenStatus | null } {
  let edge: ScreenStatus | null = null;
  let blind: ScreenStatus | null = null;
  for (const id of Object.keys(SCREEN_LOOKS) as StatusId[]) {
    const s = status[id];
    if (!s || s.time <= 0) continue;
    const total = Math.max(s.total, s.time);
    const it: ScreenStatus = { id, elapsed: total - s.time, left: s.time, total, amount: s.amount };
    if (SCREEN_LOOKS[id]!.blind) {
      blind = it;
      continue;
    }
    if (edge) {
      const r = STATUSES[id].rank;
      const best = STATUSES[edge.id].rank;
      if (r < best || (r === best && s.time >= edge.left)) continue;
    }
    edge = it;
  }
  return { edge, blind };
}

/** What a look does to the picture at one moment. Camera offsets in meters (on the floor) and radians. */
export interface ScreenFrame {
  /** Vignette: its opacity at the edge, and where it starts (share of the half-diagonal). */
  vignette: number;
  inner: number;
  edge: number;
  edgeHeight: number;
  saturate: number;
  brightness: number;
  /** Turn of the camera about its line of sight. */
  roll: number;
  /** The camera, and the point it looks at, moved together along the floor. */
  dx: number;
  dz: number;
  /** Narrows the view: 1 as it is. */
  zoom: number;
  /** 0 nothing dark, 1 dark all round the circle the blind leaves. */
  blind: number;
}

export const NO_FRAME: Readonly<ScreenFrame> = { vignette: 0, inner: 1, edge: 0, edgeHeight: 0, saturate: 1, brightness: 1, roll: 0, dx: 0, dz: 0, zoom: 1, blind: 0 };

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** A heartbeat: a strong beat and a weaker one after it, every `period` seconds; 1 at the top of the first. */
export function heartbeat(t: number, period: number): number {
  const x = ((t % period) + period) % period;
  return Math.exp(-(x * x) / 0.004) + 0.6 * Math.exp(-((x - 0.17) ** 2) / 0.004);
}

/**
 * The picture under `look` at `s.elapsed` seconds, scaled by `strength` (0 → 1 as it comes in, 1 → 0 as it goes).
 * `still`: no camera movement (reduced motion), the colour stays.
 */
export function screenFrame(look: ScreenLook, s: Pick<ScreenStatus, "elapsed" | "total">, strength: number, still: boolean): ScreenFrame {
  const t = Math.max(0, s.elapsed);
  const f: ScreenFrame = { ...NO_FRAME, vignette: look.vignette, inner: look.inner, saturate: look.saturate ?? 1, brightness: look.brightness ?? 1 };
  if (look.edge) {
    f.edge = look.edge.alpha;
    f.edgeHeight = look.edge.height;
  }
  if (look.kick) f.vignette += look.kick * Math.exp(-t / KICK_TIME);
  if (look.blind) f.blind = 1 - Math.exp(-t / SCREEN_FADE_IN);
  switch (look.motion) {
    case "dizzy": {
      // The head swims: side to side, wider at first, then a gentle sway for as long as it lasts.
      // Kept small: the whole arena tilting under a stun read as seasickness, not as a daze.
      const sway = Math.sin(TAU * 0.8 * t);
      f.roll = (0.7 * Math.exp(-t / 0.35) + 0.25) * DEG * sway;
      f.dx = 0.04 * Math.sin(TAU * 0.8 * t + 0.6);
      break;
    }
    case "breathe": {
      const b = Math.sin((TAU * t) / 2.4);
      f.vignette *= 0.82 + 0.18 * b;
      f.zoom = 1 + 0.012 * b;
      break;
    }
    case "heartbeat": {
      const b = heartbeat(t, 0.75);
      f.vignette += 0.18 * b;
      f.inner -= 0.04 * b;
      f.zoom = 1.025 + 0.012 * b;
      break;
    }
    case "jolt":
      // Caught by the feet: the picture snaps down once and settles.
      f.dz = 0.14 * Math.exp(-t / 0.13) * Math.cos(TAU * 5 * t);
      break;
    case "drift":
      f.dx = 0.09 * Math.sin(TAU * 0.3 * t);
      f.dz = 0.07 * Math.cos(TAU * 0.3 * t);
      f.roll = 0.6 * DEG * Math.sin(TAU * 0.3 * t + 1);
      break;
    case "countdown": {
      // The red closes in as the time runs out, and the heart beats faster.
      const k = s.total > 0 ? Math.min(1, t / s.total) : 1;
      const b = heartbeat(t, 1 - 0.65 * k);
      f.vignette += 0.32 * k * k + 0.12 * b;
      f.inner -= 0.18 * k;
      break;
    }
  }
  const e = Math.max(0, Math.min(1, strength));
  f.vignette *= e;
  f.edge *= e;
  f.blind *= e;
  f.saturate = 1 + (f.saturate - 1) * e;
  f.brightness = 1 + (f.brightness - 1) * e;
  if (still) {
    f.roll = f.dx = f.dz = 0;
    f.zoom = 1;
  } else {
    f.roll *= e;
    f.dx *= e;
    f.dz *= e;
    f.zoom = 1 + (f.zoom - 1) * e;
  }
  return f;
}

// ---------- sudden death ----------
// Standing outside the safe zone is not a status, but the screen says it the same way: the edge of the picture in the
// void's dark blue and the picture drained a little (you are in the limbo too), a red kick on every tick of the zone's
// damage, and inside, close to the edge, a faint warning that grows as the edge comes. Past the void, darker still.

export const ZONE_LOOK = {
  /** Vignette at the edge outside the zone, past the void, and where it starts. */
  vignette: 0.4,
  voidVignette: 0.62,
  inner: 0.44,
  color: "#0a0c1e",
  /** A tick of damage: the red ring, how strong, how long it takes to die out. */
  kick: 0.34,
  kickTime: 0.22,
  kickColor: "#ff2a2a",
  saturate: 0.62,
  brightness: 0.95,
  /** Seconds to come in, and to go once back inside. */
  fadeIn: 0.2,
  fadeOut: 0.35,
  /** Inside the zone, closer than this many metres to its edge: the warning, up to this strong at the edge. */
  warn: 2,
  warnAlpha: 0.16,
} as const;

/** Where the viewer's champion stands, for the zone's look. */
export interface ZonePlace {
  /** Sudden death is on and the champion is alive. */
  on: boolean;
  /** Metres from the zone's edge: > 0 outside, < 0 inside. */
  out: number;
  /** Past the void's edge. */
  inVoid: boolean;
}

/** The zone's look as it follows the champion: how far it has come in, seconds since the last tick of damage. */
export interface ZoneScreen {
  strength: number;
  sinceHit: number;
}

export const NO_ZONE: Readonly<ZoneScreen> = { strength: 0, sinceHit: Infinity };

/** One step of the zone's look: `hit` is a tick of the zone's damage on the champion this frame. */
export function followZone(z: Readonly<ZoneScreen>, place: ZonePlace, hit: boolean, dt: number): ZoneScreen {
  const outside = place.on && place.out > 0;
  const strength = outside ? Math.min(1, z.strength + dt / ZONE_LOOK.fadeIn) : Math.max(0, z.strength - dt / ZONE_LOOK.fadeOut);
  return { strength, sinceHit: hit ? 0 : z.sinceHit + dt };
}

/** What the zone's look lays over the picture: its vignette, the red kick, and the filter. */
export interface ZoneFrame {
  vignette: number;
  kick: number;
  saturate: number;
  brightness: number;
}

export const NO_ZONE_FRAME: Readonly<ZoneFrame> = { vignette: 0, kick: 0, saturate: 1, brightness: 1 };

export function zoneFrame(z: Readonly<ZoneScreen>, place: ZonePlace): ZoneFrame {
  const e = z.strength;
  let vignette = (place.inVoid ? ZONE_LOOK.voidVignette : ZONE_LOOK.vignette) * e;
  // Inside, close to the edge: the warning, as long as the zone is on.
  if (place.on && place.out <= 0) {
    const k = Math.max(0, 1 + place.out / ZONE_LOOK.warn);
    vignette = Math.max(vignette, ZONE_LOOK.warnAlpha * k * k);
  }
  // (Full from the first tick: that one lands the moment the champion steps out, before the edge has come in.)
  const kick = Number.isFinite(z.sinceHit) ? ZONE_LOOK.kick * Math.exp(-z.sinceHit / ZONE_LOOK.kickTime) : 0;
  return { vignette, kick, saturate: 1 + (ZONE_LOOK.saturate - 1) * e, brightness: 1 + (ZONE_LOOK.brightness - 1) * e };
}
