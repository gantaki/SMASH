// How long the graphics card takes over a stretch of a frame, where the browser will say (the
// EXT_disjoint_timer_query_webgl2 extension: desktop Chrome and Edge; not Safari, not most phones). The answer comes
// a few frames late. Stretches cannot overlap: `begin` one, `end` it, then the next.

interface Pending {
  name: string;
  query: WebGLQuery;
}

const TIME_ELAPSED = 0x88bf;
const GPU_DISJOINT = 0x8fbb;

export class GpuTimer {
  /** The browser measures the graphics card's time. */
  readonly supported: boolean;
  /** The last finished measure of each stretch, milliseconds. */
  readonly ms = new Map<string, number>();
  private readonly pending: Pending[] = [];
  private open: Pending | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.supported = typeof gl.createQuery === "function" && gl.getExtension("EXT_disjoint_timer_query_webgl2") !== null;
  }

  begin(name: string): void {
    if (!this.supported || this.open) return;
    const query = this.gl.createQuery();
    if (!query) return;
    this.gl.beginQuery(TIME_ELAPSED, query);
    this.open = { name, query };
  }

  end(): void {
    if (!this.open) return;
    this.gl.endQuery(TIME_ELAPSED);
    this.pending.push(this.open);
    this.open = null;
  }

  /** Collects the measures that have come back. Once a frame. */
  poll(): void {
    if (!this.supported) return;
    const { gl } = this;
    // The card was interrupted (another tab, a driver reset): what was being measured means nothing.
    const disjoint = gl.getParameter(GPU_DISJOINT) as boolean;
    while (this.pending.length) {
      const p = this.pending[0]!;
      if (!disjoint && !gl.getQueryParameter(p.query, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!disjoint) this.ms.set(p.name, (gl.getQueryParameter(p.query, gl.QUERY_RESULT) as number) / 1e6);
      gl.deleteQuery(p.query);
      this.pending.shift();
    }
  }

  dispose(): void {
    if (this.open) this.end();
    for (const p of this.pending) this.gl.deleteQuery(p.query);
    this.pending.length = 0;
  }
}
