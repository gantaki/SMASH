// Blood flying back to whoever drew it (ProjectileAbility.siphon: Varga's Siphon): off the enemy it struck, to its caster
// wherever they are by then, healing the friends it passes on the way and the caster as it arrives.

import { abilityById, rules } from "@smash/content";
import { heal, targetPos, type Target } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { championById, champions, onField, seemsChampion, type ChampionUnit } from "./state.ts";

/** A shot of `owner`'s landed on `t`: if it draws blood back, off an enemy champion or the orb, the blood sets out. */
export function startSiphon(ctx: Ctx, owner: ChampionUnit, t: Target, abilityId: string | null): void {
  const a = abilityId ? abilityById(abilityId) : undefined;
  if (a?.kind !== "projectile" || !a.siphon || (t !== "orb" && !seemsChampion(ctx.state, t))) return;
  const at = targetPos(ctx, t);
  const id = ctx.state.nextId++;
  ctx.state.siphons.push({ id, owner: owner.id, team: owner.team, x: at.x, z: at.z, healed: [], abilityId: a.id });
  ctx.events.push({ t: "siphon", id, owner: owner.id, from: t === "orb" ? -1 : t.id, x: at.x, z: at.z, abilityId: a.id });
}

export function updateSiphons(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.siphons.length - 1; i >= 0; i--) {
    const s = state.siphons[i]!;
    const owner = championById(state, s.owner);
    const a = abilityById(s.abilityId);
    if (a?.kind !== "projectile" || !a.siphon || !owner || owner.dead || state.phase !== "fight") {
      state.siphons.splice(i, 1);
      continue;
    }
    const { radius, speed } = a.siphon;
    const dx = owner.x - s.x;
    const dz = owner.z - s.z;
    const d = Math.hypot(dx, dz);
    const step = Math.min(d, speed * dt);
    if (d > 1e-6) {
      s.x += (dx / d) * step;
      s.z += (dz / d) * step;
    }
    for (const u of champions(state)) {
      if (u === owner || u.team !== s.team || !onField(u) || s.healed.includes(u.id) || Math.hypot(u.x - s.x, u.z - s.z) >= radius + u.radius * rules.areaBodyFactor) continue;
      s.healed.push(u.id);
      heal(ctx, u, a.siphon.heal, owner);
    }
    if (d - step > owner.radius) continue;
    // (Inside a body, it reaches them there.)
    heal(ctx, owner, a.siphon.heal, owner);
    state.siphons.splice(i, 1);
    ctx.events.push({ t: "siphonHome", id: s.id, owner: owner.id, x: owner.x, z: owner.z });
  }
}
