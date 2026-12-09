// How a snapshot is written for the wire (ADR 0061). Most of a snapshot is the units' fractional numbers (positions,
// speeds, timers), which JSON writes with up to seventeen digits; to the ten-thousandth (a tenth of a millimetre, a
// hundred-and-sixtieth of a tick) they take a third of the room, and nothing a player sees or the prediction decides
// tells the difference: the next snapshot puts the server's own values back where they changed.
//
// Only what is sent is rounded: the stream diffs the server's state against the state as it was (not as it was
// written), so a value that creeps is still sent when it changes.

/** Fractional numbers are written to this many places. */
export const SNAPSHOT_DECIMALS = 4;
const SCALE = 10 ** SNAPSHOT_DECIMALS;

const rounded = (_key: string, value: unknown): unknown =>
  typeof value === "number" && Number.isFinite(value) && !Number.isInteger(value) ? Math.round(value * SCALE) / SCALE : value;

/** The snapshot as JSON, its fractional numbers to SNAPSHOT_DECIMALS places. */
export function snapshotJson(snap: unknown): string {
  return JSON.stringify(snap, rounded);
}
