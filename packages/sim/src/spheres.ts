// Spheres of blood (GroundAoeAbility.spheres: Varga's Blood Rite): out of each enemy champion the blast struck, to friends
// drawn by lot, healing each as it arrives.

import { abilityById } from "@smash/content";
import { heal } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { championById, champions, onField, type ChampionUnit } from "./state.ts";

/** There to be flown to: on the field, or inside a body of its own choosing (its player is in the fight all the same). */
const reachable = (u: ChampionUnit): boolean => !u.dead && (onField(u) || u.possess?.phase === "in");

/** The blast `abilityId` of `owner`'s struck `from`: its spheres set out. */
export function spillSpheres(ctx: Ctx, owner: ChampionUnit, from: ChampionUnit, abilityId: string): void {
  const a = abilityById(abilityId);
  if (a?.kind !== "groundAoe" || !a.spheres) return;
  const { count, radius } = a.spheres;
  const near = champions(ctx.state).filter((u) => u.team === owner.team && reachable(u) && Math.hypot(u.x - from.x, u.z - from.z) < radius + u.radius);
  if (!near.length) return;
  for (let i = 0; i < count; i++) {
    const to = near[Math.min(near.length - 1, Math.floor(ctx.rng.next() * near.length))]!;
    ctx.state.spheres.push({ id: ctx.state.nextId++, owner: owner.id, team: owner.team, to: to.id, x: from.x, z: from.z, abilityId: a.id });
  }
  ctx.events.push({ t: "spheres", owner: owner.id, from: from.id, x: from.x, z: from.z, abilityId: a.id });
}

export function updateSpheres(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.spheres.length - 1; i >= 0; i--) {
    const s = state.spheres[i]!;
    const a = abilityById(s.abilityId);
    const to = championById(state, s.to);
    if (a?.kind !== "groundAoe" || !a.spheres || !to || !reachable(to) || state.phase !== "fight") {
      state.spheres.splice(i, 1);
      continue;
    }
    const dx = to.x - s.x;
    const dz = to.z - s.z;
    const d = Math.hypot(dx, dz);
    const step = Math.min(d, a.spheres.speed * dt);
    if (d > 1e-6) {
      s.x += (dx / d) * step;
      s.z += (dz / d) * step;
    }
    if (d - step > to.radius) continue;
    heal(ctx, to, a.spheres.heal, championById(state, s.owner) ?? to, "ultimate");
    state.spheres.splice(i, 1);
    ctx.events.push({ t: "sphereHome", unit: to.id, x: to.x, z: to.z });
  }
}
