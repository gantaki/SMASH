import { describe, expect, it } from "vitest";
import { defaultRelayUrls } from "trystero";
import { HOSTED_SIGNAL_RELAY, PUBLIC_RELAY_COUNT, ownRelays, publicRelays, signalRelays } from "./signalRelays.ts";

const prod = { production: true, hostname: "smash.example" };

describe("signal relays", () => {
  it("put the hosted relay first in a production build, then public ones", () => {
    const urls = signalRelays("app", prod, defaultRelayUrls);
    expect(urls[0]).toBe(HOSTED_SIGNAL_RELAY);
    expect(urls).toHaveLength(1 + PUBLIC_RELAY_COUNT);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls.slice(1)) expect(defaultRelayUrls).toContain(url);
  });

  it("use the dev server's relay in development", () => {
    expect(ownRelays({ production: false, hostname: "localhost" })).toEqual(["ws://localhost:2567/nostr"]);
  });

  it("take VITE_SIGNAL_RELAYS over our own relay, and an empty one leaves only the public relays", () => {
    expect(ownRelays({ ...prod, configured: " wss://a.example/nostr, junk ,ws://b:1/nostr" })).toEqual([
      "wss://a.example/nostr",
      "ws://b:1/nostr",
    ]);
    expect(signalRelays("app", { ...prod, configured: "" }, defaultRelayUrls)).toHaveLength(PUBLIC_RELAY_COUNT);
  });

  it("pick the same public relays for every client of a build, whatever the list's order", () => {
    const shuffled = [...defaultRelayUrls].reverse();
    expect(publicRelays("app", shuffled)).toEqual(publicRelays("app", defaultRelayUrls));
  });
});
