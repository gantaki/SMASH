// A player's commands as they travel to the server (ADR 0063). The input channel carries 60 packets a second, each with
// the last few commands (a lost packet costs nothing). Written as NetInput objects, with the field names and the aim's
// seventeen digits, one packet was about 800 bytes: over 400 kbit/s up, enough for a home link to lose packets and
// for SCTP's congestion control to hold them back. Here a command is a short array of numbers, each to a thousandth.
//
// A command is [moveX, moveZ, aimX, aimZ, flags, press, ex, held], trailing zeros left out:
// - flags: holdPrimary 1, cancel 2.
// - press: the slots pressed, in the order they were pressed (the order is played: match.ts tries them in turn), as
//   the digits of a number in base 8, each digit the slot's index in ABILITY_SLOTS plus one, the first press highest.
// - ex, held: bit masks over ABILITY_SLOTS.

import { ABILITY_SLOTS, type AbilitySlot } from "@smash/content";
import { sanitizeNetInput, type NetInput } from "./net.ts";

/** A command's fractional numbers are kept to this many places (a millimetre of aim; the player predicts with the same). */
export const INPUT_DECIMALS = 3;
const SCALE = 10 ** INPUT_DECIMALS;
/** At most this many commands in one packet (the server plays those it has not had yet). */
export const MAX_COMMANDS_PER_PACKET = 8;
/** A command's array is never longer: anything after its eighth number is ignored. */
const COMMAND_FIELDS = 8;
const MAX_PRESSES = 4;

/** A number as a command carries it: a whole or non-finite one as it is, a fraction to INPUT_DECIMALS places. */
export const roundInputNumber = (v: number): number =>
  Number.isFinite(v) && !Number.isInteger(v) ? Math.round(v * SCALE) / SCALE : v;

export interface InputPacket {
  t: "in";
  /** The match. */
  m: number;
  /** The seq of the last command in `c`; the ones before it are the seqs before it, in order. */
  s: number;
  /** The commands, oldest first. */
  c: number[][];
  /** The tick of the newest snapshot the player has applied, -1 before the first: the server builds deltas on it. */
  a: number;
}

const slotIndex = (slot: AbilitySlot): number => ABILITY_SLOTS.indexOf(slot);

function mask(slots: readonly AbilitySlot[]): number {
  let m = 0;
  for (const slot of slots) {
    const i = slotIndex(slot);
    if (i >= 0) m |= 1 << i;
  }
  return m;
}

function unmask(m: number): AbilitySlot[] {
  const out: AbilitySlot[] = [];
  for (let i = 0; i < ABILITY_SLOTS.length; i++) if (m & (1 << i)) out.push(ABILITY_SLOTS[i]!);
  return out;
}

function packPress(press: readonly AbilitySlot[]): number {
  let n = 0;
  for (const slot of press.slice(0, MAX_PRESSES)) {
    const i = slotIndex(slot);
    if (i >= 0) n = n * 8 + i + 1;
  }
  return n;
}

function unpackPress(n: number): AbilitySlot[] {
  const out: AbilitySlot[] = [];
  for (let rest = n; rest > 0 && out.length < MAX_PRESSES; rest = Math.floor(rest / 8)) {
    const slot = ABILITY_SLOTS[(rest % 8) - 1];
    if (slot) out.unshift(slot);
  }
  return out;
}

/**
 * The movement to INPUT_DECIMALS places, never longer than 1: rounded up, a full-length stick could come out a hair
 * over, and the server would scale it back with seventeen digits the player's prediction does not have.
 */
function roundMove(x: number, z: number): [number, number] {
  const rx = roundInputNumber(x);
  const rz = roundInputNumber(z);
  if (Math.hypot(rx, rz) <= 1 || !Number.isFinite(rx) || !Number.isFinite(rz)) return [rx, rz];
  return [Math.trunc(x * SCALE) / SCALE, Math.trunc(z * SCALE) / SCALE];
}

/** One command as its array. */
export function packCommand(input: NetInput): number[] {
  const out = [
    ...roundMove(input.moveX, input.moveZ),
    roundInputNumber(input.aimX),
    roundInputNumber(input.aimZ),
    (input.holdPrimary ? 1 : 0) | (input.cancel ? 2 : 0),
    packPress(input.press),
    mask(input.ex),
    mask(input.held),
  ];
  while (out.length && out[out.length - 1] === 0) out.pop();
  return out;
}

/**
 * The command exactly as the server will play it: written into its array and read back. The player predicts with this
 * and sends it, so its prediction plays the very numbers the server does (and the packet carries no more digits).
 */
export function canonicalInput(input: NetInput): NetInput {
  return sanitizeNetInput(unpackInputs({ m: input.matchId, s: input.seq, c: [packCommand(input)] })!.inputs[0]) ?? input;
}

/** The packet for `inputs` (consecutive seqs of one match, the latest last). */
export function packInputs(inputs: readonly NetInput[], ack: number): InputPacket {
  const last = inputs[inputs.length - 1]!;
  return { t: "in", m: last.matchId, s: last.seq, c: inputs.map(packCommand), a: ack };
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const whole = (v: unknown): number => {
  const n = num(v);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};

/**
 * The commands of an untrusted packet, as NetInput-shaped objects for `sanitizeNetInput` (which still checks each),
 * oldest first: at most MAX_COMMANDS_PER_PACKET, the latest ones. Null for anything that is not such a packet.
 */
export function unpackInputs(raw: unknown): { matchId: unknown; ack: number | null; inputs: Record<string, unknown>[] } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (!Array.isArray(p.c) || typeof p.s !== "number" || !Number.isSafeInteger(p.s)) return null;
  const commands = p.c.slice(-MAX_COMMANDS_PER_PACKET);
  const ack = typeof p.a === "number" && Number.isSafeInteger(p.a) ? p.a : null;
  const inputs: Record<string, unknown>[] = [];
  commands.forEach((c, i) => {
    const seq = (p.s as number) - (commands.length - 1 - i);
    if (!Array.isArray(c) || seq < 1) return;
    const f = c.slice(0, COMMAND_FIELDS);
    const flags = whole(f[4]);
    const press = unpackPress(whole(f[5]));
    inputs.push({
      matchId: p.m,
      seq,
      moveX: num(f[0]),
      moveZ: num(f[1]),
      aimX: num(f[2]),
      aimZ: num(f[3]),
      holdPrimary: (flags & 1) !== 0,
      cancel: (flags & 2) !== 0,
      press,
      ex: unmask(whole(f[6])),
      held: unmask(whole(f[7])),
    });
  });
  return { matchId: p.m, ack, inputs };
}
