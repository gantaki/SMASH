// Metrics in Prometheus's text format (ADR 0051): Fly.io scrapes them from the machine (fly.toml's [metrics]) into
// the Grafana every app has at fly-metrics.net; `tools/grafana/smash-server.json` is a dashboard of them. No library:
// gauges and totals read when scraped, and a histogram, are all the server keeps.

type Labels = Record<string, string>;

const labelKey = (labels: Labels): string =>
  Object.keys(labels)
    .sort()
    .map((k) => `${k}="${labels[k]!.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`)
    .join(",");

const sample = (name: string, key: string, value: number): string => `${name}${key ? `{${key}}` : ""} ${formatValue(value)}`;

function formatValue(v: number): string {
  if (Number.isNaN(v)) return "NaN";
  if (v === Infinity) return "+Inf";
  if (v === -Infinity) return "-Inf";
  return String(v);
}

interface Metric {
  render(): string[];
}

/** A gauge (or a counter kept elsewhere, `type: "counter"`) read when scraped. */
export class Collected implements Metric {
  constructor(
    private readonly name: string,
    private readonly help: string,
    private readonly read: () => number | ReadonlyArray<readonly [Labels, number]>,
    private readonly type: "gauge" | "counter" = "gauge",
  ) {}

  render(): string[] {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} ${this.type}`];
    const v = this.read();
    if (typeof v === "number") lines.push(sample(this.name, "", v));
    else for (const [labels, value] of v) lines.push(sample(this.name, labelKey(labels), value));
    return lines;
  }
}

export class Histogram implements Metric {
  private readonly counts: number[];
  private sum = 0;
  private count = 0;

  constructor(private readonly name: string, private readonly help: string, private readonly buckets: readonly number[]) {
    this.counts = buckets.map(() => 0);
  }

  observe(v: number): void {
    if (!Number.isFinite(v)) return;
    this.sum += v;
    this.count++;
    for (let i = 0; i < this.buckets.length; i++) if (v <= this.buckets[i]!) this.counts[i]!++;
  }

  render(): string[] {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} histogram`];
    this.buckets.forEach((le, i) => lines.push(sample(`${this.name}_bucket`, `le="${le}"`, this.counts[i]!)));
    lines.push(sample(`${this.name}_bucket`, `le="+Inf"`, this.count));
    lines.push(sample(`${this.name}_sum`, "", this.sum), sample(`${this.name}_count`, "", this.count));
    return lines;
  }
}

export class Registry {
  private readonly metrics: Metric[] = [];

  add<M extends Metric>(metric: M): M {
    this.metrics.push(metric);
    return metric;
  }

  /** The exposition: what `/metrics` answers. */
  render(): string {
    return this.metrics.flatMap((m) => m.render()).join("\n") + "\n";
  }
}

/** The content type of `Registry.render`. */
export const METRICS_CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8";
