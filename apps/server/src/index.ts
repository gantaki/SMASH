// @smash/server: the authoritative game server (ADR 0051), hosted on Fly.io.
// - `/play`: the game. A WebSocket per player for the room and the match's control; the match itself on WebRTC data
//   channels over one UDP port (peer.ts), or on the WebSocket where UDP does not get through (game.ts).
// - `/nostr`: the signaling relay of the P2P rooms (relay.ts, ADR 0050), still the fallback way to play.
// - `/health`: the platform's health check, and what the server is doing.
// - `/metrics` on METRICS_PORT (an internal port, not the public one): Prometheus metrics, scraped by Fly.io into its
//   Grafana (fly.toml's [metrics]; the dashboard is tools/grafana/smash-server.json).

import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { createServer } from "node:http";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { WebSocket, WebSocketServer } from "ws";
import { DEFAULT_SERVER_PORT, PLAY_PATH } from "@smash/protocol";
import { supabaseFromEnv } from "./accounts.ts";
import { GameServer } from "./game.ts";
import { Collected, Histogram, METRICS_CONTENT_TYPE, Registry } from "./metrics.ts";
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

// One JSON line per event: Fly's log viewer (`fly logs`) and Grafana's Loki can filter on the fields.
const log = (event: string, fields: Record<string, unknown>) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...fields }));

const accounts = supabaseFromEnv(process.env, { newId: randomUUID, log });
console.log(accounts ? "Accounts on: matches are kept in Supabase" : "Accounts off: no SUPABASE_URL and SUPABASE_SECRET_KEY, no match is kept");

let loop: ReturnType<typeof setInterval> | null = null;
let lastBeat = 0;
const game = new GameServer({
  randomInt: (n) => randomInt(Math.max(1, Math.min(n, 2 ** 48 - 1))),
  random: () => randomInt(2 ** 30) / 2 ** 30,
  makePeer: udp ? (id, signals) => new ServerPeer(id, udp, signals) : undefined,
  now: () => Date.now(),
  schedule: (ms, fn) => {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
  newToken: () => randomBytes(18).toString("base64url"),
  log,
  accounts,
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
  loopSeconds.observe((performance.now() - now) / 1000);
}

const relay = new RelayHub(() => Math.floor(Date.now() / 1000));

// What Grafana shows (tools/grafana/smash-server.json). Totals only grow, so Prometheus can take rates of them.
const metrics = new Registry();
const loopSeconds = metrics.add(
  new Histogram("smash_loop_seconds", "Time one beat of the match loop takes, every match's due ticks together", [
    0.0005, 0.001, 0.002, 0.004, 0.008, 0.016, 0.033, 0.066,
  ]),
);
const EVENT_LOOP_SAMPLE_MS = 10;
const eventLoopDelay = monitorEventLoopDelay({ resolution: EVENT_LOOP_SAMPLE_MS });
eventLoopDelay.enable();
const byPath = (r: Record<"udp" | "tcp", number>) => (["udp", "tcp"] as const).map((path) => [{ path }, r[path]] as const);
metrics.add(new Collected("smash_players", "Players: in a running match over udp or tcp, not in one (lobby), or dropped with their seat held (away)", () => {
  const p = game.playerPaths();
  return [[{ path: "udp" }, p.udp], [{ path: "tcp" }, p.tcp], [{ path: "lobby" }, p.lobby], [{ path: "away" }, p.away]];
}));
metrics.add(new Collected("smash_player_drops_total", "Players whose connection dropped in a room (seat held), came back to it (resumed), or did not in time (expired)", () => {
  const r = game.totals().returns;
  return [[{ outcome: "dropped" }, r.dropped], [{ outcome: "resumed" }, r.resumed], [{ outcome: "expired" }, r.expired]];
}, "counter"));
metrics.add(new Collected("smash_rooms", "Open rooms", () => game.stats().rooms));
metrics.add(new Collected("smash_matches", "Matches in progress", () => game.stats().matches));
metrics.add(new Collected("smash_matches_started_total", "Matches started", () => game.totals().started, "counter"));
metrics.add(new Collected("smash_matches_finished_total", "Matches over: played to the end, or stopped by a player leaving", () => {
  const t = game.totals();
  return [[{ reason: "played" }, t.played], [{ reason: "abandoned" }, t.abandoned]];
}, "counter"));
metrics.add(new Collected("smash_ticks_total", "Simulation ticks run", () => game.totals().ticks, "counter"));
metrics.add(new Collected("smash_dropped_ticks_total", "Ticks of time dropped because the server fell behind", () => game.totals().droppedTicks, "counter"));
metrics.add(new Collected("smash_input_starved_ticks_total", "Ticks run without a fresh command from a player: late or lost packets, or a client sending none (a hidden tab)", () => game.totals().inputStarved, "counter"));
metrics.add(new Collected("smash_snapshot_paced_ticks_total", "Ticks a snapshot due was held back because the player's link was backed up: its confirmations lagged (ADR 0064)", () => game.totals().pacedTicks, "counter"));
metrics.add(new Collected("smash_snapshots_total", "Snapshots sent, by path", () => byPath(game.totals().traffic.snapshots), "counter"));
metrics.add(new Collected("smash_snapshot_bytes_total", "Bytes of snapshots sent, by path", () => byPath(game.totals().traffic.snapshotBytes), "counter"));
metrics.add(new Collected("smash_input_packets_total", "Packets of commands received, by path", () => byPath(game.totals().traffic.inputPackets), "counter"));
metrics.add(new Collected("smash_peer_rtt_seconds", "Round trip of the players on UDP: the mean and the worst", () => {
  const rtts = game.peerRtts();
  if (rtts.length === 0) return [];
  return [[{ stat: "mean" }, rtts.reduce((a, b) => a + b, 0) / rtts.length / 1000], [{ stat: "max" }, Math.max(...rtts) / 1000]];
}));
metrics.add(new Collected("smash_ws_connections", "Open WebSockets, by endpoint", () => [
  [{ endpoint: PLAY_PATH }, playWss.clients.size],
  [{ endpoint: RELAY_PATH }, relayWss.clients.size],
]));
// Reset on every read: Fly's scraper is meant to be its only reader (the port is internal), so each value covers one
// scrape interval. Another reader would take a share of the samples.
metrics.add(new Collected("nodejs_eventloop_delay_seconds", "Event loop delay since the last scrape", () => {
  // The sampler counts its own interval in each delay: what is left over is the loop's.
  const late = (ns: number) => Math.max(0, ns / 1e9 - EVENT_LOOP_SAMPLE_MS / 1000);
  const q = [
    [{ quantile: "0.5" }, late(eventLoopDelay.percentile(50))],
    [{ quantile: "0.99" }, late(eventLoopDelay.percentile(99))],
    [{ quantile: "1" }, late(eventLoopDelay.max)],
  ] as const;
  eventLoopDelay.reset();
  return q;
}));
metrics.add(new Collected("process_resident_memory_bytes", "Resident memory", () => process.memoryUsage().rss));
metrics.add(new Collected("nodejs_heap_used_bytes", "V8 heap in use", () => process.memoryUsage().heapUsed));
metrics.add(new Collected("process_cpu_seconds_total", "CPU time, user and system", () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e6;
}, "counter"));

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
/** Connections the heartbeat gave up on: their close is logged as such. */
const timedOut = new WeakSet<WebSocket>();
const watch = (ws: WebSocket) => {
  alive.add(ws);
  ws.on("pong", () => alive.add(ws));
};
const heartbeat = setInterval(() => {
  for (const server of [relayWss, playWss]) {
    for (const ws of server.clients) {
      if (!alive.has(ws)) {
        timedOut.add(ws);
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
    close: (code) => ws.close(code ?? 1000),
  });
  ws.on("message", (data, isBinary) => {
    if (!isBinary) player.receive(String(data));
  });
  ws.on("close", (code) => player.close({ code, heartbeat: timedOut.has(ws) }));
  ws.on("error", () => ws.terminate());
});

http.listen(port, () => console.log(`SMASH server listening on :${port} (game at ${PLAY_PATH}, relay at ${RELAY_PATH})`));

// Prometheus metrics on a port of their own, which fly.toml does not open to the internet: Fly's scraper reaches it
// over the private network (IPv6), so it listens on every address (Node takes `::` where there is IPv6, as on Fly,
// and 0.0.0.0 where there is not). Off unless METRICS_PORT is set.
const metricsPort = Number(process.env.METRICS_PORT ?? 0);
const metricsHttp = metricsPort
  ? createServer((req, res) => {
      if ((req.url ?? "/").split("?")[0] !== "/metrics") {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "content-type": METRICS_CONTENT_TYPE, "cache-control": "no-store" });
      res.end(metrics.render());
    })
  : null;
metricsHttp?.on("error", (err) => console.warn(`Metrics are off: port ${metricsPort}`, err.message));
metricsHttp?.listen(metricsPort, () => console.log(`Metrics at :${metricsPort}/metrics`));

// Fly stops a machine with SIGINT or SIGTERM: close the sockets so clients see it at once instead of timing out.
const shutdown = () => {
  clearInterval(heartbeat);
  if (loop) clearInterval(loop);
  for (const server of [relayWss, playWss]) for (const ws of server.clients) ws.close(1001, "server restarting");
  metricsHttp?.close();
  http.close(() => {
    closeAllPeers();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
