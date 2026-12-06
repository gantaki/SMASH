// @smash/server: the hosted service of the online game (ADR 0050).
// - `/nostr`: the signaling relay WebRTC rooms find each other through (relay.ts); this is what the game uses today.
// - `/health`: the platform's health check.
// - any other path: the lobby (create/join by code, pick champion, ready), kept for M2's authoritative server.

import { randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { champions, type ChampionId } from "@smash/content";
import {
  DEFAULT_SERVER_PORT,
  PROTOCOL_VERSION,
  decode,
  encode,
  isRoomCode,
  type ClientMessage,
  type LobbyState,
  type PlayerId,
  type ServerMessage,
} from "@smash/protocol";
import { RELAY_LIMITS, RelayHub } from "./relay.ts";
import { RoomRegistry } from "./rooms.ts";

/** The path the signaling relay answers on (the client's SIGNAL_RELAY_PATH). */
const RELAY_PATH = "/nostr";
/** A connection that has not answered a ping within this many milliseconds is dropped. */
const HEARTBEAT_MS = 30_000;

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
const rooms = new RoomRegistry((n) => randomInt(n));
const sockets = new Map<PlayerId, WebSocket>();
const names = new Map<PlayerId, string>();

const send = (ws: WebSocket, msg: ServerMessage) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(encode(msg));
};

const broadcast = (lobby: LobbyState | null) => {
  if (!lobby) return;
  for (const p of lobby.players) {
    const ws = sockets.get(p.id);
    if (ws) send(ws, { t: "lobby", lobby });
  }
};

const isChampion = (v: unknown): v is ChampionId => typeof v === "string" && v in champions;

const relay = new RelayHub(() => Math.floor(Date.now() / 1000));
const relayWss = new WebSocketServer({ noServer: true, maxPayload: RELAY_LIMITS.maxMessageChars * 4 });
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

const http = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  if (path === "/health") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(
      JSON.stringify({
        ok: true,
        relay: { connections: relay.connectionCount, subscriptions: relay.subscriptionCount },
        lobby: { rooms: rooms.roomCount },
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
  const target = path === RELAY_PATH ? relayWss : wss;
  target.handleUpgrade(req, socket, head, (ws) => target.emit("connection", ws, req));
});

// Dead connections (a phone that lost its signal) are found by ping, so the relay does not keep their subscriptions.
const alive = new WeakSet<WebSocket>();
const watch = (ws: WebSocket) => {
  alive.add(ws);
  ws.on("pong", () => alive.add(ws));
};
const heartbeat = setInterval(() => {
  for (const server of [relayWss, wss]) {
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

wss.on("connection", (ws) => {
  watch(ws);
  const id = randomUUID();
  sockets.set(id, ws);
  names.set(id, "Player");
  send(ws, { t: "welcome", playerId: id });

  ws.on("message", (data) => {
    const msg = decode<ClientMessage>(String(data));
    if (!msg) return send(ws, { t: "error", code: "bad_message", message: "Unreadable message" });

    switch (msg.t) {
      case "hello":
        if (msg.version !== PROTOCOL_VERSION) {
          return send(ws, { t: "error", code: "bad_version", message: `Server speaks protocol v${PROTOCOL_VERSION}` });
        }
        names.set(id, String(msg.name ?? "Player").slice(0, 24) || "Player");
        return;
      case "create":
        return broadcast(rooms.create(id, names.get(id)!));
      case "join": {
        const code = String(msg.code ?? "").toUpperCase();
        const res = isRoomCode(code) ? rooms.join(code, id, names.get(id)!) : "room_not_found";
        if (typeof res === "string") return send(ws, { t: "error", code: res, message: `Cannot join ${code}` });
        return broadcast(res);
      }
      case "pick": {
        if (!isChampion(msg.champion)) return send(ws, { t: "error", code: "bad_message", message: "Unknown champion" });
        const lobby = rooms.pick(id, msg.champion);
        return lobby ? broadcast(lobby) : send(ws, { t: "error", code: "not_in_room", message: "Join a room first" });
      }
      case "ready": {
        const lobby = rooms.setReady(id, msg.ready === true);
        return lobby ? broadcast(lobby) : send(ws, { t: "error", code: "not_in_room", message: "Join a room first" });
      }
      case "leave":
        return broadcast(rooms.leave(id));
      default:
        return send(ws, { t: "error", code: "bad_message", message: "Unknown message type" });
    }
  });

  ws.on("close", () => {
    broadcast(rooms.leave(id));
    sockets.delete(id);
    names.delete(id);
  });
});

http.listen(port, () => console.log(`SMASH server listening on :${port} (relay at ${RELAY_PATH})`));

// Fly stops a machine with SIGINT or SIGTERM: close the sockets so clients reconnect at once instead of timing out.
const shutdown = () => {
  clearInterval(heartbeat);
  for (const server of [relayWss, wss]) for (const ws of server.clients) ws.close(1001, "server restarting");
  http.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
