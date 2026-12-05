import { expect, it } from "vitest";
import { netLines, netLog, netRow, type NetSample } from "./NetMeter.ts";

const zero: NetSample = {
  role: "host", pingMs: null, snapsOut: 0, snapBytesOut: 0, snapsIn: 0, snapBytesIn: 0, snapBuffered: 0, heldTicks: 0,
  inputQueue: 0, inputStarved: 0, worstGapMs: 0, pending: 0, missed: 0, resyncs: 0, ticks: 0, droppedTicks: 0,
};

it("reads the host's side as rates over the window", () => {
  const later: NetSample = { ...zero, pingMs: 84.4, snapsOut: 40, snapBytesOut: 2 * 25 * 1024, snapBuffered: 3 * 1024, heldTicks: 6, inputQueue: 2, inputStarved: 4, ticks: 120 };
  expect(netLines(zero, later, 2)).toEqual([
    "host · ping 84 ms",
    "snapshots out 20.0/s · 25.0 KB/s · waiting 3.0 KB",
    "held 3 ticks/s · guest input queue 2 · late 2 ticks/s",
    "sim 60/60 ticks/s · dropped 0/s",
  ]);
});

it("reads the guest's side: what came, the longest wait, what is unconfirmed or missed", () => {
  const start = { ...zero, role: "guest" as const, missed: 1, resyncs: 1 };
  const later: NetSample = { ...start, snapsIn: 19, snapBytesIn: 24 * 1024, worstGapMs: 180, pending: 7, missed: 3, resyncs: 2, ticks: 57, droppedTicks: 3 };
  expect(netLines(start, later, 1)).toEqual([
    "guest · ping …",
    "snapshots in 19.0/s · 24.0 KB/s · worst gap 180 ms",
    "unconfirmed inputs 7 · missed 2 · full asked 1",
    "sim 57/60 ticks/s · dropped 3/s",
  ]);
});

it("writes a row a second and a log with a summary of the match, to paste whole", () => {
  const start = { ...zero, role: "guest" as const };
  const mid: NetSample = { ...start, pingMs: 80, snapsIn: 20, snapBytesIn: 20 * 1024, worstGapMs: 90, pending: 6, ticks: 60 };
  const end: NetSample = { ...mid, pingMs: 120, snapsIn: 30, snapBytesIn: 30 * 1024, worstGapMs: 400, missed: 1, resyncs: 1, ticks: 118, droppedTicks: 2 };
  const rows = [netRow(start, mid, 1, 1), netRow(mid, end, 1, 2)];
  expect(rows).toEqual([
    "   1s ping 80 | in 20.0/s 20.0KB/s gap 90ms | unconfirmed 6 missed 0 full 0 | sim 60 drop 0",
    "   2s ping 120 | in 10.0/s 10.0KB/s gap 400ms | unconfirmed 6 missed 1 full 1 | sim 58 drop 2",
  ]);
  expect(netLog(start, end, 2, 400, [80, 120], rows).split("\n")).toEqual([
    "SMASH network log · guest · 2 s",
    "ping avg 100 ms, max 120 ms; snapshots in 15.0/s, 15.0 KB/s; worst gap 400 ms; missed 1; full asked 1; sim 59.0 ticks/s, dropped 2",
    ...rows,
  ]);
  const host = { ...zero, heldTicks: 5, snapsOut: 20, snapBytesOut: 4096, snapBuffered: 1024, inputQueue: 3, inputStarved: 2, ticks: 60, pingMs: 70 };
  expect(netRow(zero, host, 1, 1)).toBe("   1s ping 70 | out 20.0/s 4.0KB/s wait 1.0KB held 5 | input queue 3 late 2 | sim 60 drop 0");
});
