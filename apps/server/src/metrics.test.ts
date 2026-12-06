import { describe, expect, it } from "vitest";
import { Collected, Histogram, Registry } from "./metrics.ts";

describe("metrics", () => {
  it("render gauges, totals with labels, and histograms in Prometheus's text format", () => {
    const r = new Registry();
    let players = 3;
    r.add(new Collected("smash_players", "Players", () => players));
    r.add(new Collected("smash_bytes_total", "Bytes", () => [[{ path: "udp" }, 10], [{ path: 'a"b' }, 2]], "counter"));
    const h = r.add(new Histogram("smash_loop_seconds", "Loop", [0.001, 0.01]));
    h.observe(0.0005);
    h.observe(0.005);
    h.observe(1);
    players = 4;
    expect(r.render()).toBe(
      [
        "# HELP smash_players Players",
        "# TYPE smash_players gauge",
        "smash_players 4",
        "# HELP smash_bytes_total Bytes",
        "# TYPE smash_bytes_total counter",
        'smash_bytes_total{path="udp"} 10',
        'smash_bytes_total{path="a\\"b"} 2',
        "# HELP smash_loop_seconds Loop",
        "# TYPE smash_loop_seconds histogram",
        'smash_loop_seconds_bucket{le="0.001"} 1',
        'smash_loop_seconds_bucket{le="0.01"} 2',
        'smash_loop_seconds_bucket{le="+Inf"} 3',
        "smash_loop_seconds_sum 1.0055",
        "smash_loop_seconds_count 3",
        "",
      ].join("\n"),
    );
  });
});
