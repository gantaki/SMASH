// How a thrown thing is drawn in flight and standing, shared by its model (Units.ts) and the effects that follow it
// (vfx/trill/Fork.ts): presentation only.

/** A thrown stake's arc: how high it goes over its middle, by how far it is thrown (m), at most. */
export const STAKE_ARC = { base: 0.6, perMeter: 0.3, max: 3 };

/** The arc's height (m) over a throw of `total` m. */
export const stakeArcHeight = (total: number): number => Math.min(STAKE_ARC.max, STAKE_ARC.base + STAKE_ARC.perMeter * total);

/**
 * Trill's Fork on the field: the model he holds (`trill_fork`, cut from his own by extract_prop.py), stood on its ball,
 * this tall (half as tall again as in his hand, to read as a thing to shoot at from above). The bead of light sits
 * between its prongs, this share of the way up.
 */
export const FORK_HEIGHT = 1.7;
export const FORK_BEAD = 0.72;
