// The wind-up gathers (docs/VFX_GUIDE.md §0 "The wind-up gathers", ADR 0062): what an ability will release grows and
// brightens on the champion through its wind-up, and swells once in its last moment, the enemy's cue to step aside.
// One curve for the whole game, so every wind-up is read the same way; each kit draws its own object on it (a ball of
// fire, an axe heating up, a crescent filling to a full moon). Pure numbers: no Three.js here.

/** The curve's numbers. Presentation only: the sim's wind-up lengths are in content. */
export const GATHER = {
  /** Size at the start of the wind-up, as a share of the full size. */
  start: 0.3,
  /** How the size grows: k to this power (slow at first, fast at the end). */
  grow: 1.5,
  /** Brightness at the start of the wind-up. */
  dim: 0.4,
  /** The white-hot core starts to light at this share of the wind-up. */
  coreFrom: 0.45,
  /** Share of the effect's own spark rate and speed at the start of the wind-up. */
  pullFrom: 0.3,
  /** The full size of the shortest wind-ups, as a share of a heavy one's. */
  light: 0.45,
  /** Wind-ups this long or shorter gather the smallest (s). */
  lightUpTo: 0.3,
  /** Wind-ups this long or longer gather the full size (s). */
  heavyFrom: 0.9,
  /** The last seconds of the wind-up: the swell that says "now". */
  ready: 0.15,
  /** How much the swell adds to the size. */
  swell: 0.15,
  /** A wind-up shorter than this has no swell: all of it is the cue. */
  readyFrom: 0.45,
  /** A wind-up cut short puffs out over this long (s): the telegraph's red flash (telegraph.ts INTERRUPT). */
  fade: 0.2,
  /** How far it spreads as it puffs out, as a share of its size. */
  spread: 0.4,
} as const;

export interface GatherLook {
  /** Size, as a share of the effect's full size: weight × growth × swell. */
  size: number;
  /** Brightness, 0..1. */
  glow: number;
  /** The white-hot core, 0..1. */
  core: number;
  /** Share of the effect's own rate and speed of sparks drawn in, 0..1. */
  pull: number;
  /** The last moment's swell and its closing ring, 0..1. */
  ready: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** How big a wind-up of `total` seconds gathers at its end, as a share of a heavy one's (`light` .. 1). */
export function gatherWeight(total: number): number {
  const t = clamp01((total - GATHER.lightUpTo) / (GATHER.heavyFrom - GATHER.lightUpTo));
  return GATHER.light + (1 - GATHER.light) * t;
}

/**
 * The look of a wind-up `k` of the way through (0..1), `total` seconds long. A wind-up held past its time (a charge
 * held on a key) passes k = 1 and stays full.
 */
export function gatherLook(k: number, total: number): GatherLook {
  const p = clamp01(k);
  const left = (1 - p) * total;
  const ready = total >= GATHER.readyFrom ? smooth(1 - left / GATHER.ready) : 0;
  const grown = GATHER.start + (1 - GATHER.start) * p ** GATHER.grow;
  return {
    size: gatherWeight(total) * grown * (1 + GATHER.swell * ready),
    glow: GATHER.dim + (1 - GATHER.dim) * p,
    core: smooth((p - GATHER.coreFrom) / (1 - GATHER.coreFrom)),
    pull: GATHER.pullFrom + (1 - GATHER.pullFrom) * p,
    ready,
  };
}

/** A wind-up cut short, `t` seconds after: it spreads a little and fades out; nothing is drawn in any more. */
export function gatherFade(from: GatherLook, t: number): GatherLook {
  const u = clamp01(t / GATHER.fade);
  const left = (1 - u) * (1 - u);
  return { size: from.size * (1 + GATHER.spread * u), glow: from.glow * left, core: from.core * left, pull: 0, ready: 0 };
}

/** True once a cut-short wind-up has puffed out and its effect can be dropped. */
export const gatherGone = (t: number): boolean => t >= GATHER.fade;
