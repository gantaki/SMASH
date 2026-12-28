/** Linear amplitude gains. The music and voice buses bypass the effects trim and EQ. */
export const fromDb = (db: number): number => 10 ** (db / 20);

export const EFFECTS_MIX = {
  gain: fromDb(-3),
  shelfHz: 3400,
  shelfDb: -3.5,
  room: fromDb(-14),
  debris: fromDb(-2),
} as const;

const SOURCE_GAIN = {
  local: 1,
  ally: fromDb(-2.5),
  enemy: fromDb(-5),
  ultimate: 1,
} as const;
export type SoundFocus = keyof typeof SOURCE_GAIN;

export function sourceGain(focus?: SoundFocus): number {
  return focus ? SOURCE_GAIN[focus] : 1;
}

/** Flat through 12 m. Smoothstep in amplitude has zero slope both at the shoulder and at silence. */
export function distanceGain(metres: number): number {
  if (metres <= 12) return 1;
  if (metres >= 30) return 0;
  const t = (30 - metres) / 18;
  return t * t * (3 - 2 * t);
}

export function placeSound(listener: { x: number; z: number }, x: number, z: number, turned: boolean) {
  const dx = x - listener.x;
  const side = turned ? -dx : dx;
  return {
    volume: distanceGain(Math.hypot(dx, z - listener.z)),
    pan: Math.min(0.8, Math.max(-0.8, side / 16)),
  };
}
