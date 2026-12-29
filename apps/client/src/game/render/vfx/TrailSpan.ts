import type { Projectile } from "@smash/sim";

/** Visible length on the current leg of a shot. Travel in the sim includes earlier legs,
 * even across portals. Never rebuild a tracer through the skipped space. */
export class TrailSpan {
  private x = 0;
  private z = 0;
  private dx = 0;
  private dz = 0;
  private started = false;
  distance = 0;

  update(p: Pick<Projectile, "vx" | "vz" | "dist"> & { disc?: Pick<NonNullable<Projectile["disc"]>, "phase"> }, x: number, z: number, dt: number): void {
    const speed = Math.hypot(p.vx, p.vz);
    const stopped = speed < 0.01 || p.disc?.phase === "pause" || p.disc?.phase === "locked";
    const dx = stopped ? 0 : p.vx / speed;
    const dz = stopped ? 0 : p.vz / speed;
    const step = Math.hypot(x - this.x, z - this.z);
    const along = (x - this.x) * dx + (z - this.z) * dz;
    if (stopped) this.distance = 0;
    else if (!this.started) this.distance = Math.min(Math.max(0, p.dist), speed * Math.min(dt, 1 / 30));
    else if (this.dx * dx + this.dz * dz < 0.9 || along < step * 0.75 || step > Math.max(1, speed * dt * 2)) {
      this.distance = 0;
    } else {
      this.distance += along;
    }
    this.x = x;
    this.z = z;
    this.dx = dx;
    this.dz = dz;
    this.started = true;
  }
}
