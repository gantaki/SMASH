// Thunder Court: hit one drum, its partner answers. No damage or team filter.
// Use the round clock so both ends of a snapshot replay sweep the same strip.
import { rules } from "@smash/content";
import { knock, shoveOrb } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { arenaOf } from "./floor.ts";
import { isAirborne, unitById } from "./state.ts";

export function updateEcho(ctx: Ctx): void {
  const { state, dt } = ctx;
  const wave = state.echo;
  if (!wave) return;
  const cfg = rules.echo;
  const age = state.roundTime - wave.at;
  if (age >= cfg.cooldown - 1e-9 || state.obstacles.some((o) => o.kind === "bumper" && !o.alive)) {
    state.echo = null;
    return;
  }
  const t = age - cfg.warn;
  if (t < -1e-9 || t >= cfg.travel + dt - 1e-9) return;
  const reach = arenaOf(state).echo!.reach;
  if (t < dt - 1e-9) {
    const from = state.obstacles.find((o) => o.kind === "bumper" && o.x * wave.dir < 0)!;
    ctx.events.push({ t: "drum", id: from.id, x: from.x, answer: true });
  }
  // Project onto the direction of travel. Cover the whole distance since the previous tick.
  const lo = reach * (2 * Math.max(0, t - dt) / cfg.travel - 1);
  const hi = reach * (2 * Math.min(cfg.travel, Math.max(0, t)) / cfg.travel - 1);
  const crosses = (body: { x: number; z: number; radius: number }) => {
    const pad = body.radius * rules.areaBodyFactor;
    const x = body.x * wave.dir;
    return x >= lo - pad && x <= hi + pad && Math.abs(body.z) <= cfg.halfWidth + pad;
  };
  const source = unitById(state, wave.source) ?? null;
  for (const u of state.units) {
    if (u.dead || isAirborne(state, u) || wave.hit.includes(u.id) || !crosses(u)) continue;
    wave.hit.push(u.id);
    knock(ctx, u, wave.dir, 0, cfg.distance, cfg.duration, source);
  }
  if (!wave.orb && state.orb.alive && crosses(state.orb)) {
    wave.orb = true;
    shoveOrb(ctx, wave.dir, 0, cfg.distance * rules.orbPush.distanceFactor, source);
  }
}
