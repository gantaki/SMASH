import { expect, it } from "vitest";
import { netLines, type NetSample } from "./NetMeter.ts";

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
