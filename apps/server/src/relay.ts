// A signaling relay for the online game's WebRTC rooms: the subset of the Nostr relay protocol (NIP-01) that
// trystero's Nostr strategy speaks (apps/client/src/net/p2p.ts, ADR 0050).
//
// Peers find each other by publishing short-lived events tagged with a room topic and subscribing to that topic.
// Trystero only sends ephemeral kinds (20000-29999), which a relay passes on and never keeps, so this relay keeps
// nothing: an event goes to the subscriptions open at the moment it arrives, and a REQ is answered at once with EOSE.
// Signatures are not checked: the clients do not trust the relay's word either (the WebRTC handshake does), and a
// relay that only forwards has nothing for a forged event to corrupt.

/** What a connection is to the hub: something to send a JSON line to. */
export interface RelayClient {
  send(data: string): void;
}

export interface NostrEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}

export interface NostrFilter {
  ids?: string[];
  authors?: string[];
  kinds?: number[];
  since?: number;
  until?: number;
  /** `#x`, `#e`, ...: the event must carry a tag of that name with one of these values. */
  [tag: `#${string}`]: string[] | undefined;
}

/** Limits that keep one misbehaving connection from costing the others. */
export const RELAY_LIMITS = {
  /** A message (an EVENT with an SDP offer is a few KB) longer than this is refused unread. */
  maxMessageChars: 64 * 1024,
  /** Open subscriptions per connection (trystero opens one per 250 topics). */
  maxSubscriptions: 32,
  /** Filters in one REQ. */
  maxFilters: 8,
  /** Values in one filter list (topics in `#x`, kinds). */
  maxFilterValues: 500,
  /** Events a connection may publish in a window, and that window in seconds. */
  maxEventsPerWindow: 120,
  eventWindowSeconds: 10,
} as const;

const EPHEMERAL_MIN = 20000;
const EPHEMERAL_MAX = 29999;

export const isEphemeralKind = (kind: number): boolean => kind >= EPHEMERAL_MIN && kind <= EPHEMERAL_MAX;

const isStringList = (v: unknown, max: number): v is string[] =>
  Array.isArray(v) && v.length <= max && v.every((x) => typeof x === "string");

export function isEvent(v: unknown): v is NostrEvent {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.pubkey === "string" &&
    typeof e.sig === "string" &&
    typeof e.content === "string" &&
    Number.isInteger(e.kind) &&
    Number.isFinite(e.created_at) &&
    Array.isArray(e.tags) &&
    e.tags.every((t) => isStringList(t, 16))
  );
}

/** Reads a filter, or null when it is malformed or too large to be worth matching. */
export function readFilter(v: unknown): NostrFilter | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const max = RELAY_LIMITS.maxFilterValues;
  const filter: NostrFilter = {};
  for (const [key, value] of Object.entries(v as Record<string, unknown>)) {
    if (key === "ids" || key === "authors") {
      if (!isStringList(value, max)) return null;
      filter[key] = value;
    } else if (key === "kinds") {
      if (!Array.isArray(value) || value.length > max || !value.every(Number.isInteger)) return null;
      filter.kinds = value as number[];
    } else if (key === "since" || key === "until") {
      if (!Number.isFinite(value)) return null;
      filter[key] = value as number;
    } else if (key.startsWith("#") && key.length === 2) {
      if (!isStringList(value, max)) return null;
      filter[key as `#${string}`] = value;
    }
    // Anything else (limit, search) means nothing to a relay that keeps no events.
  }
  return filter;
}

export function matches(filter: NostrFilter, event: NostrEvent): boolean {
  if (filter.ids && !filter.ids.includes(event.id)) return false;
  if (filter.authors && !filter.authors.includes(event.pubkey)) return false;
  if (filter.kinds && !filter.kinds.includes(event.kind)) return false;
  if (filter.since !== undefined && event.created_at < filter.since) return false;
  if (filter.until !== undefined && event.created_at > filter.until) return false;
  for (const key of Object.keys(filter)) {
    if (!key.startsWith("#")) continue;
    const wanted = filter[key as `#${string}`]!;
    const name = key.slice(1);
    if (!event.tags.some((t) => t[0] === name && t[1] !== undefined && wanted.includes(t[1]))) return false;
  }
  return true;
}

interface Connection {
  subs: Map<string, NostrFilter[]>;
  windowStart: number;
  eventsInWindow: number;
}

/** The relay's state: who is subscribed to what. Transport-free, so it can be tested without sockets. */
export class RelayHub {
  private readonly connections = new Map<RelayClient, Connection>();

  /** `now` is in seconds (the clock of event timestamps). */
  constructor(private readonly now: () => number) {}

  get connectionCount(): number {
    return this.connections.size;
  }

  get subscriptionCount(): number {
    let n = 0;
    for (const c of this.connections.values()) n += c.subs.size;
    return n;
  }

  open(client: RelayClient): void {
    this.connections.set(client, { subs: new Map(), windowStart: this.now(), eventsInWindow: 0 });
  }

  close(client: RelayClient): void {
    this.connections.delete(client);
  }

  /** Handles one message from a connection. */
  receive(client: RelayClient, raw: string): void {
    const conn = this.connections.get(client);
    if (!conn) return;
    if (raw.length > RELAY_LIMITS.maxMessageChars) return notice(client, "message too large");
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return notice(client, "unreadable message");
    }
    if (!Array.isArray(msg) || typeof msg[0] !== "string") return notice(client, "unreadable message");

    switch (msg[0]) {
      case "EVENT":
        return this.publish(client, conn, msg[1]);
      case "REQ":
        return this.subscribe(client, conn, msg[1], msg.slice(2));
      case "CLOSE":
        if (typeof msg[1] === "string") conn.subs.delete(msg[1]);
        return;
      default:
        return notice(client, `unsupported message: ${msg[0].slice(0, 16)}`);
    }
  }

  private publish(client: RelayClient, conn: Connection, event: unknown): void {
    if (!isEvent(event)) return notice(client, "invalid: malformed event");
    const id = event.id;
    if (!isEphemeralKind(event.kind)) {
      return send(client, ["OK", id, false, "blocked: this relay only passes on ephemeral events"]);
    }
    const now = this.now();
    if (now - conn.windowStart >= RELAY_LIMITS.eventWindowSeconds) {
      conn.windowStart = now;
      conn.eventsInWindow = 0;
    }
    if (++conn.eventsInWindow > RELAY_LIMITS.maxEventsPerWindow) {
      return send(client, ["OK", id, false, "rate-limited: slow down"]);
    }
    for (const [other, otherConn] of this.connections) {
      for (const [subId, filters] of otherConn.subs) {
        if (filters.some((f) => matches(f, event))) send(other, ["EVENT", subId, event]);
      }
    }
    send(client, ["OK", id, true, ""]);
  }

  private subscribe(client: RelayClient, conn: Connection, subId: unknown, rawFilters: unknown[]): void {
    if (typeof subId !== "string" || subId.length === 0 || subId.length > 64) {
      return notice(client, "invalid: subscription id");
    }
    if (rawFilters.length === 0 || rawFilters.length > RELAY_LIMITS.maxFilters) {
      return send(client, ["CLOSED", subId, "invalid: filter count"]);
    }
    const filters = rawFilters.map(readFilter);
    if (filters.some((f) => f === null)) return send(client, ["CLOSED", subId, "invalid: malformed filter"]);
    if (!conn.subs.has(subId) && conn.subs.size >= RELAY_LIMITS.maxSubscriptions) {
      return send(client, ["CLOSED", subId, "rate-limited: too many subscriptions"]);
    }
    conn.subs.set(subId, filters as NostrFilter[]);
    // Nothing is stored, so the stored events end here.
    send(client, ["EOSE", subId]);
  }
}

const send = (client: RelayClient, msg: unknown[]) => client.send(JSON.stringify(msg));
const notice = (client: RelayClient, text: string) => send(client, ["NOTICE", text]);
