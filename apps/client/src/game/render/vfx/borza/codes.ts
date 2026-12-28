import { abilityById } from "@smash/content";
import type { CodeHook } from "../codeEffects.ts";

export const BORZA_CODES = {
  borza_bolt: { on: ["kit", "flight"], module: "borza/Bolts.ts" },
  borza_windlass: { on: ["kit", "flight"], module: "borza/Bolts.ts" },
  borza_barbed: { on: ["kit", "flight"], module: "borza/Bolts.ts" },
  borza_bound: { on: ["kit"], module: "borza/Hunt.ts" },
  borza_chase: { on: ["kit"], module: "borza/Hunt.ts" },
  borza_snare: { on: ["kit"], module: "borza/Hunt.ts" },
  borza_pack: { on: ["kit", "clock"], module: "borza/Hunt.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export function borzaCode(id: string | null): keyof typeof BORZA_CODES | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return code && Object.hasOwn(BORZA_CODES, code) ? code as keyof typeof BORZA_CODES : undefined;
}
