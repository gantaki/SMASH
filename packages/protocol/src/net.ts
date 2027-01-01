// Transport-agnostic online gameplay & P2P room messages (1v1, or the two players together against two bots).
// Shared by the authoritative server (ADR 0051) and the P2P rooms (`?p2p=1`).

import { ABILITY_SLOTS, BOT_DIFFICULTIES, type AbilitySlot, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "./index.ts";

/** Send an authoritative snapshot every N simulation ticks (20 Hz at 60 Hz sim). */
export const NET_SNAPSHOT_EVERY_TICKS = 3;

/** Monotonically increasing within a room, independent of the simulation seed. */
export const isMatchId = (id: unknown): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0;

export interface OnlineMatchConfig {
  matchId: number;
  seed: number;
  /** Simulation slot order. Even slots play team 0 and odd slots play team 1. */
  champions: readonly ChampionId[];
  /** Display names frozen at match start in slot order. Bots have no name. */
  playerNames?: readonly (string | null)[];
  /** Each player's mastery of the champion it plays (ADR 0070), frozen at match start; null: a bot, or not known. */
  levels?: readonly (number | null)[];
  arena?: ArenaId;
  /** The P2P rooms' mode: in co-op the odd slots are bots. The server's rooms say `bots` instead. */
  mode?: OnlineMode;
  /** The slots played by bots (the server's rooms, ADR 0058). Given, it takes the place of `mode`'s rule. */
  bots?: readonly number[];
  difficulty?: BotDifficulty;
}

export function generateRoomCode(randomInt: (n: number) => number): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]!;
  }
  return code;
}

export interface NetInput {
  matchId: number;
  seq: number;
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  press: AbilitySlot[];
  holdPrimary: boolean;
  cancel: boolean;
  /** Those of `press` made with the EX modifier held: they ask for the EX versions. */
  ex: AbilitySlot[];
  /** Slots whose key is down (a charge's distance: ChargeSpec). Left out by an older client: nothing held. */
  held: AbilitySlot[];
}

export interface NetSnapshot<TState = unknown, TEvent = unknown> {
  matchId: number;
  tick: number;
  /** The tick of the snapshot this one is a delta from, or -1 for a full snapshot. */
  base: number;
  /** Last consumed command and remaining buffer per player slot. Locally simulated slots have no entry. */
  inputAcks: ({ seq: number; queueDepth: number } | null)[];
  state: TState;
  events: TEvent[];
  /**
   * The tick each of `events` happened on, where they may come again (the server's snapshots, ADR 0063): every event
   * since the snapshot a delta builds on rides until the player has applied a later one, so it plays only those after
   * the newest snapshot it had. Absent: each event comes once.
   */
  eventTicks?: number[];
}

/**
 * What a room plays: "duel" is the two players against each other; "coop" is the two of them on one team against two
 * bots (2v2). The host's pick is the one played.
 */
export type OnlineMode = "duel" | "coop";
export const ONLINE_MODES: readonly OnlineMode[] = ["duel", "coop"];
export const isOnlineMode = (v: unknown): v is OnlineMode => typeof v === "string" && (ONLINE_MODES as readonly string[]).includes(v);
export const isBotDifficulty = (v: unknown): v is BotDifficulty => typeof v === "string" && (BOT_DIFFICULTIES as readonly string[]).includes(v);

export type PeerControlMessage =
  /** `mode`: the room's mode as the sender would host it; only the host's counts. */
  | { t: "hello"; name: string; champion: ChampionId; ready: boolean; wantsHost: boolean; mode?: OnlineMode }
  | { t: "state"; name: string; champion: ChampionId; ready: boolean; mode?: OnlineMode }
  | ({ t: "matchStart" } & OnlineMatchConfig)
  | { t: "rematch"; matchId: number; ready?: boolean; champion?: ChampionId }
  /**
   * The loading screen before a fight (ADR 0028): the guest says it has loaded everything ("loaded"); the host starts
   * the fight once both have, or once it has waited long enough, and says so ("go"). The first snapshot for this match also confirms the start.
   */
  | { t: "loaded"; matchId: number }
  | { t: "go"; matchId: number }
  /** The guest missed a snapshot and cannot apply the deltas after it: the host sends a full one. */
  | { t: "resync"; matchId: number }
  | { t: "leave" };

export interface PingPacket {
  id: number;
  sentAt: number;
}

/** Deterministic host/guest role resolution between the two peers of a room. */
export function resolvePeerRole(
  selfId: string,
  selfWantsHost: boolean,
  peerId: string,
  peerWantsHost: boolean,
): "host" | "guest" {
  if (selfWantsHost !== peerWantsHost) return selfWantsHost ? "host" : "guest";
  return selfId < peerId ? "host" : "guest";
}

const VALID_SLOTS = new Set<string>(ABILITY_SLOTS);

/** Validates and clamps an untrusted NetInput payload from the network. */
export function sanitizeNetInput(raw: unknown): NetInput | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!isMatchId(r.matchId)) return null;
  const seq = r.seq;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 1) return null;

  const moveXRaw = typeof r.moveX === "number" && Number.isFinite(r.moveX) ? r.moveX : 0;
  const moveZRaw = typeof r.moveZ === "number" && Number.isFinite(r.moveZ) ? r.moveZ : 0;
  const len = Math.hypot(moveXRaw, moveZRaw);
  const moveX = len > 1 ? moveXRaw / len : moveXRaw;
  const moveZ = len > 1 ? moveZRaw / len : moveZRaw;

  const aimX = typeof r.aimX === "number" && Number.isFinite(r.aimX) ? r.aimX : 0;
  const aimZ = typeof r.aimZ === "number" && Number.isFinite(r.aimZ) ? r.aimZ : 0;

  const press: AbilitySlot[] = [];
  if (Array.isArray(r.press)) {
    for (const s of r.press) {
      if (typeof s === "string" && VALID_SLOTS.has(s)) {
        press.push(s as AbilitySlot);
        if (press.length >= 4) break;
      }
    }
  }

  // Only what was pressed can have been pressed with the modifier.
  const ex: AbilitySlot[] = [];
  if (Array.isArray(r.ex)) for (const s of r.ex) if (typeof s === "string" && press.includes(s as AbilitySlot) && !ex.includes(s as AbilitySlot)) ex.push(s as AbilitySlot);

  const held: AbilitySlot[] = [];
  if (Array.isArray(r.held)) for (const s of r.held) if (typeof s === "string" && VALID_SLOTS.has(s) && !held.includes(s as AbilitySlot)) held.push(s as AbilitySlot);

  return {
    matchId: r.matchId,
    seq,
    moveX,
    moveZ,
    aimX,
    aimZ,
    press,
    holdPrimary: r.holdPrimary === true,
    cancel: r.cancel === true,
    ex,
    held,
  };
}
