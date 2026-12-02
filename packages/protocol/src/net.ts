// Transport-agnostic online gameplay & P2P room messages (1v1, or the two players together against two bots).
// Shared across WebRTC P2P now and the WebSocket room server later.

import { ABILITY_SLOTS, BOT_DIFFICULTIES, type AbilitySlot, type BotDifficulty, type ChampionId } from "@smash/content";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "./index.ts";

/** Send an authoritative snapshot every N simulation ticks (20 Hz at 60 Hz sim). */
export const NET_SNAPSHOT_EVERY_TICKS = 3;

export function generateRoomCode(randomInt: (n: number) => number): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]!;
  }
  return code;
}

export interface NetInput {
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
  tick: number;
  ackSeq: number;
  state: TState;
  events: TEvent[];
  /** Buffered guest inputs still waiting on the host, for gentle guest clock sync. */
  queueDepth?: number;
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
  /**
   * `arena`: the host's pick (GAME_DESIGN §2.7); a guest that does not know it plays the stone arena.
   * `mode` "coop": the two players against `bots` (two champions) at `difficulty`; a duel when left out.
   */
  | {
      t: "matchStart";
      seed: number;
      hostChampion: ChampionId;
      guestChampion: ChampionId;
      arena?: string;
      mode?: OnlineMode;
      bots?: ChampionId[];
      difficulty?: BotDifficulty;
    }
  | { t: "rematch"; ready?: boolean; champion?: ChampionId }
  /**
   * The loading screen before a fight (ADR 0028): the guest says it has loaded everything ("loaded"); the host starts
   * the fight once both have, or once it has waited long enough, and says so ("go"). A host that never says "go" (an
   * older client) has started the fight when its first snapshot arrives.
   */
  | { t: "loaded" }
  | { t: "go" }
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
  const seq = r.seq;
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1) return null;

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
