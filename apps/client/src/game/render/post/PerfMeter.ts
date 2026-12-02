// The frame-time readout (the "Frame time" setting): frames a second and the time between frames, what the graphics
// card spent on the scene and on the bloom where the browser measures it (GpuTimer.ts), draw calls and triangles.
// For judging what a setting costs on the machine at hand; it is not shown unless asked for.

import type * as THREE from "three";
import type { GpuTimer } from "./GpuTimer.ts";

/** The numbers are averaged over this long, and the text rewritten as often: steady enough to read. */
const WINDOW = 0.5;

export class PerfMeter {
  private readonly el: HTMLDivElement;
  private last = performance.now();
  private elapsed = 0;
  private frames = 0;
  private worst = 0;
  private readonly sum = new Map<string, number>();

  constructor(parent: HTMLElement) {
    this.el = document.createElement("div");
    this.el.className = "perf";
    this.el.textContent = "…";
    parent.append(this.el);
  }

  /** Once a frame, after it has been drawn. `stages`: the stretches the timer measures, in the order to show them. */
  frame(info: THREE.WebGLInfo, timer: GpuTimer | null, stages: readonly string[]): void {
    const now = performance.now();
    const dt = (now - this.last) / 1000;
    this.last = now;
    this.elapsed += dt;
    this.frames++;
    this.worst = Math.max(this.worst, dt);
    for (const s of stages) this.sum.set(s, (this.sum.get(s) ?? 0) + (timer?.ms.get(s) ?? 0));
    if (this.elapsed < WINDOW) return;
    const lines = [`${Math.round(this.frames / this.elapsed)} fps · ${((this.elapsed / this.frames) * 1000).toFixed(1)} ms (worst ${(this.worst * 1000).toFixed(0)})`];
    if (timer?.supported) lines.push(`GPU ms: ${stages.map((s) => `${s} ${((this.sum.get(s) ?? 0) / this.frames).toFixed(2)}`).join(" + ")}`);
    else lines.push("GPU ms: not measured by this browser");
    lines.push(`${info.render.calls} calls · ${Math.round(info.render.triangles / 1000)}k tris`);
    this.el.textContent = lines.join("\n");
    this.elapsed = this.frames = this.worst = 0;
    this.sum.clear();
  }

  dispose(): void {
    this.el.remove();
  }
}
