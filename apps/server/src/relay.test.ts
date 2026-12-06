import { describe, expect, it } from "vitest";
import { RELAY_LIMITS, RelayHub, matches, readFilter, type NostrEvent, type RelayClient } from "./relay.ts";

class FakeClient implements RelayClient {
  readonly got: unknown[][] = [];
  send(data: string): void {
    this.got.push(JSON.parse(data) as unknown[]);
  }
  last(): unknown[] | undefined {
    return this.got.at(-1);
  }
  ofType(type: string): unknown[][] {
    return this.got.filter((m) => m[0] === type);
  }
}

const NOW = 1_800_000_000;

/** An event shaped as trystero's Nostr strategy builds it (protocol.ts: an ephemeral kind, one `x` tag). */
const event = (topic: string, content = "{}", over: Partial<NostrEvent> = {}): NostrEvent => ({
  id: `id-${topic}-${content}`,
  pubkey: "pk",
  created_at: NOW,
  kind: 20001,
  tags: [["x", topic]],
  content,
  sig: "sig",
  ...over,
});

/** A subscription shaped as trystero's flushBatch sends it. */
const req = (subId: string, topics: string[]) =>
  JSON.stringify(["REQ", subId, { kinds: [20001], since: NOW - 60, "#x": topics }]);

const setup = () => {
  let now = NOW;
  const hub = new RelayHub(() => now);
  const a = new FakeClient();
  const b = new FakeClient();
  hub.open(a);
  hub.open(b);
  return { hub, a, b, tick: (s: number) => (now += s) };
};

describe("RelayHub", () => {
  it("answers a subscription at once with EOSE (it stores nothing)", () => {
    const { hub, a } = setup();
    hub.receive(a, req("s1", ["room"]));
    expect(a.last()).toEqual(["EOSE", "s1"]);
  });

  it("passes an event to every subscription on its topic, the sender's own included, and acknowledges it", () => {
    const { hub, a, b } = setup();
    hub.receive(a, req("sa", ["room"]));
    hub.receive(b, req("sb", ["room", "other"]));
    const e = event("room", "offer");
    hub.receive(a, JSON.stringify(["EVENT", e]));
    expect(b.ofType("EVENT")).toEqual([["EVENT", "sb", e]]);
    expect(a.ofType("EVENT")).toEqual([["EVENT", "sa", e]]);
    expect(a.last()).toEqual(["OK", e.id, true, ""]);
  });

  it("does not pass an event to another topic, or to a closed subscription", () => {
    const { hub, a, b } = setup();
    hub.receive(b, req("sb", ["other"]));
    hub.receive(a, JSON.stringify(["EVENT", event("room")]));
    expect(b.ofType("EVENT")).toHaveLength(0);
    hub.receive(b, req("sb2", ["room"]));
    hub.receive(b, JSON.stringify(["CLOSE", "sb2"]));
    hub.receive(a, JSON.stringify(["EVENT", event("room", "again")]));
    expect(b.ofType("EVENT")).toHaveLength(0);
  });

  it("forgets a connection's subscriptions when it closes", () => {
    const { hub, a, b } = setup();
    hub.receive(b, req("sb", ["room"]));
    expect(hub.subscriptionCount).toBe(1);
    hub.close(b);
    expect(hub.subscriptionCount).toBe(0);
    hub.receive(a, JSON.stringify(["EVENT", event("room")]));
    expect(b.ofType("EVENT")).toHaveLength(0);
  });

  it("refuses events that are not ephemeral, with a reason trystero reads as final", () => {
    const { hub, a, b } = setup();
    hub.receive(b, req("sb", ["room"]));
    const e = event("room", "{}", { kind: 1 });
    hub.receive(a, JSON.stringify(["EVENT", e]));
    expect(b.ofType("EVENT")).toHaveLength(0);
    expect(a.last()?.slice(0, 3)).toEqual(["OK", e.id, false]);
    expect(String(a.last()?.[3])).toMatch(/^blocked:/);
  });

  it("rate-limits a connection that floods, and lets it go on after the window", () => {
    const { hub, a, tick } = setup();
    for (let i = 0; i < RELAY_LIMITS.maxEventsPerWindow; i++) {
      hub.receive(a, JSON.stringify(["EVENT", event("room", String(i))]));
    }
    expect(a.last()?.[2]).toBe(true);
    hub.receive(a, JSON.stringify(["EVENT", event("room", "one more")]));
    expect(a.last()?.[2]).toBe(false);
    expect(String(a.last()?.[3])).toMatch(/^rate-limited:/);
    tick(RELAY_LIMITS.eventWindowSeconds);
    hub.receive(a, JSON.stringify(["EVENT", event("room", "later")]));
    expect(a.last()?.[2]).toBe(true);
  });

  it("caps the subscriptions of one connection", () => {
    const { hub, a } = setup();
    for (let i = 0; i < RELAY_LIMITS.maxSubscriptions; i++) hub.receive(a, req(`s${i}`, ["room"]));
    hub.receive(a, req("s-extra", ["room"]));
    expect(a.last()?.[0]).toBe("CLOSED");
    // Replacing an open subscription is not a new one.
    hub.receive(a, req("s0", ["room2"]));
    expect(a.last()).toEqual(["EOSE", "s0"]);
  });

  it("answers garbage with a notice and keeps going", () => {
    const { hub, a, b } = setup();
    hub.receive(a, "not json");
    hub.receive(a, JSON.stringify({ t: "hello" }));
    hub.receive(a, JSON.stringify(["EVENT", { kind: 20001 }]));
    hub.receive(a, JSON.stringify(["REQ", "s", "not a filter"]));
    hub.receive(a, "x".repeat(RELAY_LIMITS.maxMessageChars + 1));
    expect(a.ofType("NOTICE").length).toBe(4);
    expect(a.ofType("CLOSED").length).toBe(1);
    hub.receive(b, req("sb", ["room"]));
    hub.receive(a, JSON.stringify(["EVENT", event("room")]));
    expect(b.ofType("EVENT")).toHaveLength(1);
  });
});

describe("filters", () => {
  it("match on kinds, time and tags together", () => {
    const f = readFilter({ kinds: [20001], since: NOW - 60, "#x": ["room"] })!;
    expect(matches(f, event("room"))).toBe(true);
    expect(matches(f, event("room", "{}", { kind: 20002 }))).toBe(false);
    expect(matches(f, event("room", "{}", { created_at: NOW - 61 }))).toBe(false);
    expect(matches(f, event("other"))).toBe(false);
    expect(matches(readFilter({ authors: ["pk"] })!, event("any"))).toBe(true);
    expect(matches(readFilter({ until: NOW - 1 })!, event("any"))).toBe(false);
  });

  it("are refused when malformed", () => {
    expect(readFilter(null)).toBeNull();
    expect(readFilter([])).toBeNull();
    expect(readFilter({ kinds: ["1"] })).toBeNull();
    expect(readFilter({ "#x": [1] })).toBeNull();
    expect(readFilter({ "#x": Array.from({ length: RELAY_LIMITS.maxFilterValues + 1 }, () => "t") })).toBeNull();
  });
});
