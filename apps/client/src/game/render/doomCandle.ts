// A doom's candle over the head (Units.ts draws it; Tenebra's effects, vfx/wick/, throw wax into it and flare it):
// where it stands above the body, how tall it is when new and when burnt down, its flame (her own, candleFlames.ts)
// drawn this many times the size of hers and what a feed adds to that, and how it grows in when lit (s, and a delay
// for the wax thrown up into it to arrive). Presentation only.

import type { StatusState } from "@smash/sim";

export const DOOM_CANDLE = { y: 2.72, tall: 0.5, stub: 0.1, flame: 0.8, fed: 0.3, grow: 0.25, growDelay: 0.16 };

/** How tall a doom's candle stands (m) with `doom`'s time left. */
export function candleTall(doom: Pick<StatusState, "time" | "total">): number {
  const left = doom.total > 0 ? Math.max(0, Math.min(1, doom.time / doom.total)) : 0;
  return DOOM_CANDLE.stub + (DOOM_CANDLE.tall - DOOM_CANDLE.stub) * left;
}

/** Its flame's size (candleFlames' size: 1 is hers) when fed `fed` times. */
export const candleFlame = (fed: number): number => DOOM_CANDLE.flame + DOOM_CANDLE.fed * fed;
