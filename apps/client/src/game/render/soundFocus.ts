import { championList } from "@smash/content";
import type { ChampionUnit, CompanionUnit, SimEvent, Unit } from "@smash/sim";
import type { SoundFocus } from "../../audio/mix.ts";

const ultimates = new Set(championList.flatMap(({ abilities }) => {
  const a = abilities.ultimate;
  return a ? [a.id, ...(a.ex ? [a.ex.id] : [])] : [];
}));

/** Follow the ability, including its delayed hits, returns and ticks. A sound file can serve several slots. */
export function soundFocus(
  listener: Pick<Unit, "id" | "team">,
  source: Pick<ChampionUnit, "kind" | "id" | "team"> | Pick<CompanionUnit, "kind" | "owner" | "team"> | undefined,
  event: SimEvent,
): SoundFocus | undefined {
  if ((event.t === "abilityFire" || event.t === "castStart") && event.slot === "ultimate") return "ultimate";
  if ("abilityId" in event && event.abilityId && ultimates.has(event.abilityId)) return "ultimate";
  if (event.t === "effigy") return "ultimate";
  if (!source) return undefined;
  if ((source.kind === "companion" ? source.owner : source.id) === listener.id) return "local";
  return source.team === listener.team ? "ally" : "enemy";
}
