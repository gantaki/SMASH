// A tune (ProjectileAbility.melody, Trill's Note): his shots that land in a row, on anybody they do something to, each add
// a tone; one that lands on nobody ends it, and so does too long without a hit. His chord (ProjectileAbility.chord, Aria
// and Arpeggio) plays the tones held and spends them.

import { getChampion, type MelodySpec } from "@smash/content";
import type { Ctx } from "./context.ts";
import { abilityOf, unitById, type ChampionUnit, type Projectile } from "./state.ts";

/** The tune a champion's basic attack makes, if it makes one. */
export function melodySpec(championId: string): MelodySpec | undefined {
  const a = getChampion(championId).abilities.primary;
  return a?.kind === "projectile" ? a.melody : undefined;
}

/** The tones a champion holds for its chord. */
export const tonesOf = (u: ChampionUnit): number => Math.min(u.melody.hits, melodySpec(u.champion)?.tones ?? 0);

/** The champion whose tune `p` is a shot of, if it is one (a shot turned by an enemy belongs to neither's). */
function player(ctx: Ctx, p: Projectile): ChampionUnit | undefined {
  const u = unitById(ctx.state, p.credit);
  if (u?.kind !== "champion" || !p.abilityId) return undefined;
  const a = getChampion(u.champion).abilities.primary;
  return a?.kind === "projectile" && a.melody && a.id === p.abilityId ? u : undefined;
}

/** `p` landed on `target` (a unit's id, -1 the orb) at (x, z): a tone more, if it is a shot of a tune. */
export function addTone(ctx: Ctx, p: Projectile, target: number, x: number, z: number): void {
  const u = player(ctx, p);
  if (!u) return;
  p.sounded = true;
  if (u.dead || ctx.state.phase !== "fight") return;
  u.melody.hits += 1;
  u.melody.time = melodySpec(u.champion)!.within;
  ctx.events.push({ t: "tone", unit: u.id, target, hits: u.melody.hits, x, z });
}

/** `p` is gone: if it was a shot of a tune and landed on nobody, the tune ends. */
export function endTone(ctx: Ctx, p: Projectile): void {
  if (p.sounded) return;
  const u = player(ctx, p);
  if (u) loseMelody(ctx, u);
}

export function loseMelody(ctx: Ctx, u: ChampionUnit): void {
  if (u.melody.hits <= 0) return;
  ctx.events.push({ t: "melodyEnd", unit: u.id, tones: tonesOf(u), x: u.x, z: u.z });
  u.melody.hits = u.melody.time = 0;
}

/** The chord is fired: the tones it plays, spent. */
export function playChord(ctx: Ctx, u: ChampionUnit): number {
  const tones = tonesOf(u);
  if (tones > 0) ctx.events.push({ t: "chord", unit: u.id, tones, x: u.x, z: u.z });
  u.melody.hits = u.melody.time = 0;
  return tones;
}

/** Every tick: the time to land the next one runs, but not through the wind-up of the chord that plays it. */
export function updateMelody(ctx: Ctx, u: ChampionUnit): void {
  if (u.melody.hits <= 0) return;
  const a = u.cast ? abilityOf(u, u.cast.slot) : undefined;
  if (a?.kind === "projectile" && a.chord) return;
  u.melody.time -= ctx.dt;
  if (u.melody.time <= 1e-9) loseMelody(ctx, u);
}
