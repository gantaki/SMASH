// Which signaling relays a WebRTC room is announced on (ADR 0050).
//
// Our own relay (apps/server, hosted on Fly.io) comes first: it is near the players, holds nothing and is used by no
// one else, so two friends find each other in well under a second. A few public Nostr relays stay beside it, so a
// room still opens while our machine wakes up or if it is down. Trystero announces on every relay in the list.

/** The relay the production build uses: the Fly.io app `smash-chr4pg` (fly.toml). */
export const HOSTED_SIGNAL_RELAY = "wss://smash-chr4pg.fly.dev/nostr";
/** The path apps/server answers the relay on. */
export const SIGNAL_RELAY_PATH = "/nostr";
/** Public relays kept beside ours. */
export const PUBLIC_RELAY_COUNT = 4;

export interface SignalRelayEnv {
  /** VITE_SIGNAL_RELAYS: comma-separated relay URLs that replace our own (not the public ones). */
  configured?: string;
  /** A production build (Vite's import.meta.env.PROD). */
  production: boolean;
  /** The page's hostname, for the dev server's relay (`pnpm dev` runs apps/server beside the client). */
  hostname: string;
}

const fnv = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Our relays: the configured ones, or the hosted one in a production build, or the dev server's. */
export function ownRelays(env: SignalRelayEnv): string[] {
  if (env.configured !== undefined) {
    return env.configured
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^wss?:\/\//.test(s));
  }
  if (env.production) return [HOSTED_SIGNAL_RELAY];
  return [`ws://${env.hostname}:2567${SIGNAL_RELAY_PATH}`];
}

/**
 * The public relays every client of a build picks alike (two players must share at least one relay): the library's
 * list ordered by a hash of the app id and the URL, so the pick does not lean on the list's order.
 */
export function publicRelays(appId: string, defaults: readonly string[], count = PUBLIC_RELAY_COUNT): string[] {
  return [...defaults]
    .filter((url) => url.startsWith("wss://"))
    .sort((a, b) => fnv(`${appId}|${a}`) - fnv(`${appId}|${b}`) || (a < b ? -1 : 1))
    .slice(0, count);
}

export function signalRelays(appId: string, env: SignalRelayEnv, defaults: readonly string[]): string[] {
  const own = ownRelays(env);
  return [...own, ...publicRelays(appId, defaults).filter((url) => !own.includes(url))];
}
