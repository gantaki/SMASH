// @smash/server: the authoritative game server (ADR 0051), hosted on Fly.io.
// - `/play`: the game. A WebSocket per player for the room and the match's control; the match itself on WebRTC data
//   channels over one UDP port (peer.ts), or on the WebSocket where UDP does not get through (game.ts).
// - `/nostr`: the signaling relay of the P2P rooms (relay.ts, ADR 0050), still the fallback way to play.
// - `/health`: the platform's health check, and what the server is doing.

import { randomInt } from "node:crypto";
import { lookup } from "node:dns/promises";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { DEFAULT_SERVER_PORT, PLAY_PATH } from "@smash/protocol";
import { GameServer } from "./game.ts";
import { ServerPeer, closeAllPeers, type UdpConfig } from "./peer.ts";
import { RELAY_LIMITS, RelayHub } from "./relay.ts";

/** The path the signaling relay answers on (the client's SIGNAL_RELAY_PATH). */
const RELAY_PATH = "/nostr";
/** A connection that has not answered a ping within this many milliseconds is dropped. */
const HEARTBEAT_MS = 30_000;
/** The match loop's beat: twice a tick, so a due tick waits at most half a tick. */
const LOOP_MS = 1000 / 120;
/** The default UDP port of the data channels (WebRTC's usual one; fly.toml opens it). */
const DEFAULT_UDP_PORT = 3478;

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);

/**
 * Where the UDP port is bound and the address players reach it at. On Fly.io a UDP service must be bound to the
 * address of `fly-global-services`, and players reach it at the app's dedicated IPv4, which `PUBLIC_IP` names (or the
 * app's own name resolves to). Elsewhere (a dev machine) every local address, as is.
 */
async function udpConfig(): Promise<UdpConfig | null> {
  if (process.env.UDP === "off") return null;
  const udpPort = Number(process.env.UDP_PORT ?? DEFAULT_UDP_PORT);
  if (!process.env.FLY_APP_NAME) return { port: udpPort, bindAddress: process.env.UDP_BIND, publicAddress: process.env.PUBLIC_IP };
  try {
    const bind = process.env.UDP_BIND ?? (await lookup("fly-global-services", { family: 4 })).address;
    const pub = process.env.PUBLIC_IP ?? (await lookup(`${process.env.FLY_APP_NAME}.fly.dev`, { family: 4 })).address;
    return { port: udpPort, bindAddress: bind, publicAddress: pub };
  } catch (err) {
    console.warn("UDP is off: could not resolve its addresses", err);
    return null;
  }
}

const udp = await udpConfig();
console.log(udp ? `UDP data channels on ${udp.bindAddress ?? "*"}:${udp.port}, announced as ${udp.publicAddress ?? "local addresses"}` : "UDP data channels off: matches go over the WebSocket");

let loop: ReturnType<typeof setInterval> | null = null;
let lastBeat = 0;
const game = new GameServer({
  randomInt: (n) => randomInt(Math.max(1, Math.min(n, 2 ** 48 - 1))),
  random: () => randomInt(2 ** 30) / 2 ** 30,
  makePeer: udp ? (id, signals) => new ServerPeer(id, udp, signals) : undefined,
  // The loop beats only while matches run: an idle server does nothing, and the platform can suspend it.
  onMatchesChanged: (count) => {
    if (count > 0 && !loop) {
      lastBeat = performance.now();
      loop = setInterval(beat, LOOP_MS);
    } else if (count === 0 && loop) {
      clearInterval(loop);
      loop = null;
    }
  },
});

function beat(): void {
  const now = performance.now();
  game.advance((now - lastBeat) / 1000);
  lastBeat = now;
}

const relay = new RelayHub(() => Math.floor(Date.now() / 1000));
const relayWss = new WebSocketServer({ noServer: true, maxPayload: RELAY_LIMITS.maxMessageChars * 4 });
const playWss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

const http = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  if (path === "/health") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" });
    res.end(
      JSON.stringify({
        ok: true,
        game: game.stats(),
        udp: udp ? { port: udp.port, public: udp.publicAddress ?? null } : null,
        relay: { connections: relay.connectionCount, subscriptions: relay.subscriptionCount },
        machine: process.env.FLY_MACHINE_ID ?? null,
        region: process.env.FLY_REGION ?? null,
      }),
    );
    return;
  }
  if (path === RELAY_PATH) {
    // NIP-11: a browser or a relay client asking what this relay is.
    res.writeHead(200, { "content-type": "application/nostr+json", "access-control-allow-origin": "*" });
    res.end(JSON.stringify({ name: "SMASH signaling", description: "Ephemeral events only", supported_nips: [1, 11] }));
    return;
  }
  res.writeHead(200, { "content-type": "text/plain" });
  res.end("SMASH server\n");
});

http.on("upgrade", (req, socket, head) => {
  const path = (req.url ?? "/").split("?")[0];
  const target = path === RELAY_PATH ? relayWss : path === PLAY_PATH ? playWss : null;
  if (!target) return socket.destroy();
  target.handleUpgrade(req, socket, head, (ws) => target.emit("connection", ws, req));
});

// Dead connections (a phone that lost its signal) are found by ping, so they do not hold a room or subscriptions.
const alive = new WeakSet<WebSocket>();
const watch = (ws: WebSocket) => {
  alive.add(ws);
  ws.on("pong", () => alive.add(ws));
};
const heartbeat = setInterval(() => {
  for (const server of [relayWss, playWss]) {
    for (const ws of server.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }
}, HEARTBEAT_MS);

relayWss.on("connection", (ws) => {
  watch(ws);
  const client = {
    send: (data: string) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(data);
    },
  };
  relay.open(client);
  ws.on("message", (data, isBinary) => {
    if (!isBinary) relay.receive(client, String(data));
  });
  ws.on("close", () => relay.close(client));
  ws.on("error", () => ws.terminate());
});

playWss.on("connection", (ws) => {
  watch(ws);
  // Small messages (commands, snapshots) go out at once, not gathered up by Nagle's algorithm.
  (ws as unknown as { _socket?: { setNoDelay?: (on: boolean) => void } })._socket?.setNoDelay?.(true);
  const player = game.connect({
    send: (text) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(text);
    },
    bufferedAmount: () => ws.bufferedAmount,
    close: () => ws.close(),
  });
  ws.on("message", (data, isBinary) => {
    if (!isBinary) player.receive(String(data));
  });
  ws.on("close", () => player.close());
  ws.on("error", () => ws.terminate());
});

http.listen(port, () => console.log(`SMASH server listening on :${port} (game at ${PLAY_PATH}, relay at ${RELAY_PATH})`));

// Fly stops a machine with SIGINT or SIGTERM: close the sockets so clients see it at once instead of timing out.
const shutdown = () => {
  clearInterval(heartbeat);
  if (loop) clearInterval(loop);
  for (const server of [relayWss, playWss]) for (const ws of server.clients) ws.close(1001, "server restarting");
  http.close(() => {
    closeAllPeers();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
