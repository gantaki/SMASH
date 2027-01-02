// Loss bench: one real duel on the server's own code (ServerMatch, ServerPeer with its SCTP settings and data channels,
// the input packets as game.ts reads them), a headless player on node-datachannel running the client's GuestSession,
// and a UDP proxy between them that adds delay, jitter and loss. Measures what the player sees: how late its snapshots
// are, the stalls between them, how far its own champion is corrected, and what the server plays without a command.
//
//   tsx bench/lossbench.ts --loss 0.02 --rtt 120 --jitter 10 --seconds 60 [--burst 1] [--size 1] [--packed 1] [--way both|up|down]
//
// It plays whatever the tree it runs in does: run it on main for "before" and on a branch for "after". Before ADR
// 0063 that is a reliable, ordered snap channel and commands as JSON objects; after it, an unreliable, unordered snap
// channel whose deltas build on the snapshot the player confirmed, and compact input packets carrying that tick.

import dgram from "node:dgram";
import { inflateRawSync } from "node:zlib";
import nodeDataChannel from "node-datachannel";
import { playableChampions, type ChampionId } from "@smash/content";
import { GuestSession, isFinalSnapshot, snapshotJson, type GameSnapshot } from "@smash/netcode";
import * as protocol from "@smash/protocol";
import { SERVER_CHANNELS, type OnlineMatchConfig, type NetInput } from "@smash/protocol";
import { championOfSlot, emptyInput, type PlayerInput } from "@smash/sim";
import { ServerMatch, type MatchPlayerLink } from "../src/match.ts";
import { ServerPeer } from "../src/peer.ts";

const { PeerConnection } = nodeDataChannel;

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : def;
}
const LOSS = Number(arg("loss", "0.01"));
const BURST = Number(arg("burst", "1")); // mean length of a run of lost packets (Gilbert model); 1 = independent
const RTT = Number(arg("rtt", "120"));
const JITTER = Number(arg("jitter", "10"));
const SECONDS = Number(arg("seconds", "60"));
/** The player unpacks its snapshots, as a browser does (ADR 0072); 0: it is sent plain JSON. */
const PACKED = arg("packed", "1") === "1";
/** Champions a side: the player and bots. The bigger the fight, the more packets a snapshot takes. */
const SIZE = Number(arg("size", "1"));
const SERVER_PORT = Number(arg("port", "3478"));
const WAY = arg("way", "both") as "both" | "up" | "down";
const PROXY_PORT = SERVER_PORT + 1000;
/** libjuice leaves loopback out of its candidates: a real interface address. */
const HOST = arg("host", "192.0.2.2");

// ---- UDP proxy: delay (no reordering), jitter, loss, each way ----
class Lossy {
  private bad = false;
  dropped = 0;
  passed = 0;
  bytes = 0;
  sizes: number[] = [];
  private last = 0;
  drop(): boolean {
    // Gilbert model: stationary loss LOSS, runs of mean length BURST.
    const pBadToGood = 1 / BURST;
    const pGoodToBad = (LOSS * pBadToGood) / Math.max(1e-9, 1 - LOSS);
    this.bad = this.bad ? Math.random() >= pBadToGood : Math.random() < pGoodToBad;
    return this.bad;
  }
  delay(now: number): number {
    const at = Math.max(this.last, now + RTT / 2 + Math.random() * JITTER);
    this.last = at;
    return at - now;
  }
}
const down = new Lossy(); // server -> player
const up = new Lossy(); // player -> server
const proxy = dgram.createSocket("udp4");
let playerAddr: { address: string; port: number } | null = null;
proxy.on("message", (msg, rinfo) => {
  const fromServer = rinfo.port === SERVER_PORT;
  const way = fromServer ? down : up;
  if (!fromServer) playerAddr = { address: rinfo.address, port: rinfo.port };
  const to = fromServer ? playerAddr : { address: HOST, port: SERVER_PORT };
  if (!to) return;
  const lossy = WAY === "both" || (WAY === "down") === fromServer;
  if (live && lossy && way.drop()) {
    way.dropped++;
    return;
  }
  way.passed++;
  if (live) {
    way.bytes += msg.length;
    way.sizes.push(msg.length);
  }
  setTimeout(() => proxy.send(msg, to.port, to.address), way.delay(performance.now()));
});
await new Promise<void>((r) => proxy.bind(PROXY_PORT, HOST, () => r()));
let live = false;
let liveAt = 0; // loss starts once the match runs, so the handshake always gets through

// ---- the server's side: its own ServerPeer (peer.ts) ----
const ACKED = typeof (protocol as Record<string, unknown>).unpackInputs === "function";
const cpc = new PeerConnection("player", { iceServers: [], bindAddress: HOST, disableAutoNegotiation: true });
let match: ServerMatch;
const speer = new ServerPeer("bench", { port: SERVER_PORT, bindAddress: HOST }, {
  // Signaling in-process. The server's candidate is pointed at the proxy; the player's are not given to the server,
  // which learns the proxy's address from the checks (peer-reflexive), so every packet goes through the proxy.
  signal(msg) {
    if (msg.sdp) {
      cpc.setRemoteDescription(msg.sdp, "offer");
      cpc.setLocalDescription();
    }
    if (msg.candidate && msg.candidate.includes(HOST)) {
      cpc.addRemoteCandidate(msg.candidate.replace(` ${SERVER_PORT} typ host`, ` ${PROXY_PORT} typ host`), msg.mid ?? "0");
    }
  },
  input(text) {
    const msg = JSON.parse(text) as Record<string, unknown>;
    if (msg.t !== "in" || !match) return;
    if (ACKED) {
      const packet = (protocol as unknown as { unpackInputs(raw: unknown): { matchId: unknown; ack: number | null; inputs: unknown[] } | null }).unpackInputs(msg);
      if (!packet) return;
      for (const input of packet.inputs) match.pushInput("p0", input);
      if (packet.ack !== null) (match as unknown as { ack(id: string, matchId: number, tick: number): void }).ack("p0", 1, packet.ack);
    } else if (Array.isArray(msg.inputs)) {
      for (const input of msg.inputs.slice(-8)) match.pushInput("p0", input);
    }
  },
  openChanged() {},
});
cpc.onLocalDescription((sdp, type) => {
  if (type === "answer") speer.signal({ sdp, packed: PACKED });
});

// ---- the player's side, its channels as the browser makes them (serverLink.ts) ----
const snapOptions = ACKED ? { unordered: true, maxRetransmits: 0 } : {};
const cInput = cpc.createDataChannel(SERVER_CHANNELS.input.label, { negotiated: true, id: SERVER_CHANNELS.input.id, unordered: true, maxRetransmits: 0 });
const cSnap = cpc.createDataChannel(SERVER_CHANNELS.snap.label, { negotiated: true, id: SERVER_CHANNELS.snap.id, ...snapOptions });

await new Promise<void>((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("data channels did not open")), 10_000);
  const check = () => {
    if (speer.isOpen && cInput.isOpen() && cSnap.isOpen()) {
      clearTimeout(t);
      resolve();
    }
  };
  for (const dc of [cInput, cSnap]) dc.onOpen(check);
  setInterval(check, 50).unref();
});

// ---- the match ----
const ids = playableChampions.map((c) => c.id as ChampionId);
const cfg: OnlineMatchConfig = { matchId: 1, seed: 7, champions: ids.slice(0, SIZE * 2), bots: Array.from({ length: SIZE * 2 - 1 }, (_, i) => i + 1), difficulty: "hard" };

let snapSizes: number[] = [];
/** When the server sent each snapshot (same process, same clock): what the player's lateness is measured from. */
const sendTimes = new Map<number, number>();
const lateness: number[] = [];
let lastSendAt = 0;
const excessGaps: number[] = [];

const link: MatchPlayerLink = {
  sendSnapshot(snap: GameSnapshot) {
    sendTimes.set(snap.tick, performance.now());
    const json = snapshotJson(snap);
    if (live) snapSizes.push(json.length);
    // The final snapshot goes over the WebSocket (game.ts): reliably, half a round trip later.
    if (isFinalSnapshot(snap)) setTimeout(() => arrived(json), RTT / 2);
    else speer.sendSnap(json);
  },
  canSendSnapshot: () => speer.canSendSnap(),
  sendGo() {},
  sendHold() {},
};
match = new ServerMatch(cfg, new Map([["p0", { slot: 0, link }]]));

// ---- the player's client: prediction, inputs at 60 Hz with the last four, snapshots ----
const guest = new GuestSession(cfg, 0);
let lastUseful = 0;
const gaps: number[] = [];
let missed = 0;
let resyncs = 0;
let corrections: number[] = [];

function arrived(m: string): void {
  const snap = JSON.parse(m) as GameSnapshot;
  const before = (({ x, z }) => ({ x, z }))(championOfSlot(guest.state, 0));
  const r = guest.applySnapshot(snap);
  if (!r) {
    if (guest.needsFull) {
      missed++;
      resyncs++;
      // The resync goes over the WebSocket: half a round trip to the server.
      setTimeout(() => match.resync("p0", 1), RTT / 2);
    }
    return;
  }
  const after = championOfSlot(guest.state, 0);
  if (live) corrections.push(Math.hypot(after.x - before.x, after.z - before.z));
  const now = performance.now();
  const sentAt = sendTimes.get(snap.tick) ?? now;
  if (live) lateness.push(now - sentAt - RTT / 2);
  const excess = now - lastUseful - (sentAt - lastSendAt);
  lastSendAt = sentAt;
  if (live && lastUseful) {
    gaps.push(now - lastUseful);
    excessGaps.push(excess);
    if (excess > 300) bigGaps.push({ at: Math.round((now - liveAt) / 100) / 10, gap: Math.round(now - lastUseful) });
  }
  lastUseful = now;
}
cSnap.onMessage((m) => {
  arrived(typeof m === "string" ? m : inflateRawSync(m as Buffer).toString());
});

const recent: NetInput[] = [];
let tickNo = 0;
function scriptedInput(): PlayerInput {
  const t = tickNo / 60;
  const me = championOfSlot(guest.state, 0);
  const foe = championOfSlot(guest.state, 1);
  const angle = Math.floor(t / 0.7) * 2.1;
  const input = emptyInput();
  input.move = { x: Math.sin(angle), z: Math.cos(angle) };
  input.aim = { x: foe.x, z: foe.z };
  if (tickNo % 30 === 0) input.press = ["primary"];
  if (tickNo % 240 === 120) input.press = ["secondary"];
  void me;
  return input;
}

// Server loop as index.ts runs it, and the player's at 60 Hz.
let lastBeat = performance.now();
const queueHist = [0, 0, 0, 0, 0, 0, 0];
const inputSizes: number[] = [];
const serverLoop = setInterval(() => {
  const now = performance.now();
  match.advance((now - lastBeat) / 1000);
  lastBeat = now;
  if (live) {
    const qd = (match as unknown as { host: { inputStats(s: number): { queue: number } | null } }).host.inputStats(0)?.queue ?? 0;
    queueHist[Math.min(qd, 6)]!++;
  }
}, 1000 / 120);
match.loaded("p0", 1);

// The player's clock, scaled as Game.ts scales it (GuestSession.clockScale keeps the server's queue near two commands).
let clientTime = 0;
let clientTicks = 0;
let lastFrame = performance.now();
const bigGaps: { at: number; gap: number }[] = [];
let maxBuffered = 0;
let bufferedSamples = 0;
let bufferedBusy = 0;
const clientLoop = setInterval(() => {
  const now = performance.now();
  clientTime += ((now - lastFrame) / 1000) * guest.clockScale;
  lastFrame = now;
  if (live) {
    const b = (speer as unknown as { snap: { bufferedAmount(): number } }).snap.bufferedAmount();
    maxBuffered = Math.max(maxBuffered, b);
    bufferedSamples++;
    if (b > 0) bufferedBusy++;
  }
  const due = Math.floor(clientTime * 60);
  while (clientTicks < due) {
    clientTicks++;
    tickNo++;
    const net = guest.stepLocal(scriptedInput());
    recent.push(net);
    if (recent.length > 4) recent.shift();
    const ackTick = (guest as unknown as { ackTick?: number }).ackTick ?? -1;
    const inText = JSON.stringify(ACKED
      ? (protocol as unknown as { packInputs(i: NetInput[], a: number): unknown }).packInputs(recent, ackTick)
      : { t: "in", inputs: recent });
    if (live) inputSizes.push(inText.length);
    cInput.sendMessage(inText);
  }
}, 4);

// Warm up 3 s without loss, then measure.
await new Promise((r) => setTimeout(r, 3000));
live = true;
liveAt = performance.now();
const starvedAtStart = match.inputStarved;
gaps.length = 0;
excessGaps.length = 0;
lateness.length = 0;
snapSizes = [];
corrections = [];
await new Promise((r) => setTimeout(r, SECONDS * 1000));
live = false;
clearInterval(serverLoop);
clearInterval(clientLoop);

const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : 0;
};
const perMin = (n: number) => +(n / (SECONDS / 60)).toFixed(1);
const over = (ms: number) => excessGaps.filter((g) => g > ms).length;
const pkts = down.sizes;
const result = {
  snapshots: ACKED ? "unreliable, deltas on the confirmed one" : "reliable, ordered", way: WAY, loss: LOSS, burst: BURST, rtt: RTT, jitter: JITTER, seconds: SECONDS,
  snapshotsUsed: gaps.length + 1,
  gapP50: Math.round(q(gaps, 0.5)), gapP99: Math.round(q(gaps, 0.99)), gapMax: Math.round(Math.max(0, ...gaps)),
  stallsOver100PerMin: perMin(over(100)), stallsOver200PerMin: perMin(over(200)), stallsOver300PerMin: perMin(over(300)),
  latenessP50: Math.round(q(lateness, 0.5)), latenessP95: Math.round(q(lateness, 0.95)), latenessP99: Math.round(q(lateness, 0.99)), latenessMax: Math.round(Math.max(0, ...lateness)),
  lateOver100Pct: +((lateness.filter((l) => l > 100).length / Math.max(1, lateness.length)) * 100).toFixed(1),
  lateOver200PerMin: perMin(lateness.filter((l) => l > 200).length), lateOver400PerMin: perMin(lateness.filter((l) => l > 400).length),
  snapshotsNeverArrivedPct: +((1 - (gaps.length + 1) / Math.max(1, snapSizes.length)) * 100).toFixed(1),
  pacedTicksPerMin: perMin((match as unknown as { pacedTicks?: number }).pacedTicks ?? 0),
  missed, resyncs,
  snapJsonBytes: { mean: Math.round(snapSizes.reduce((a, b) => a + b, 0) / Math.max(1, snapSizes.length)), p50: q(snapSizes, 0.5), p95: q(snapSizes, 0.95), max: Math.max(0, ...snapSizes) },
  snapsOver1100Bytes: +((snapSizes.filter((s) => s > 1100).length / Math.max(1, snapSizes.length)) * 100).toFixed(1),
  downPacketBytes: { p50: q(pkts, 0.5), p95: q(pkts, 0.95), max: Math.max(0, ...pkts) },
  downKbps: Math.round((down.bytes * 8) / SECONDS / 1000),
  upKbps: Math.round((up.bytes * 8) / SECONDS / 1000),
  upPacketBytes: { p50: q(up.sizes, 0.5), p95: q(up.sizes, 0.95), max: Math.max(0, ...up.sizes) },
  upPacketsPerS: Math.round(up.sizes.length / SECONDS),
  inputJsonBytes: { p50: q(inputSizes, 0.5), p95: q(inputSizes, 0.95) },
  downLossMeasured: +(down.dropped / Math.max(1, down.dropped + down.passed)).toFixed(4),
  serverInputStarvedPerMin: perMin(match.inputStarved - starvedAtStart),
  serverDroppedTicks: match.droppedTicks,
  correctionP99m: +q(corrections, 0.99).toFixed(3),
  snapBufferMaxBytes: maxBuffered, snapBufferBusyPct: +((bufferedBusy / Math.max(1, bufferedSamples)) * 100).toFixed(1),
  bigGaps: bigGaps.slice(0, 12),
  serverQueueDepthPct: queueHist.map((n) => +((n / Math.max(1, queueHist.reduce((a, b) => a + b, 0))) * 100).toFixed(1)),
  clockScaleEnd: guest.clockScale,
};
console.log(JSON.stringify(result));
for (const dc of [cInput, cSnap]) dc.close();
speer.close();
cpc.close();
proxy.close();
nodeDataChannel.cleanup();
process.exit(0);
