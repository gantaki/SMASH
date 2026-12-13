import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ferro, type AbilitySlot } from "@smash/content";
import { championOfTeam, createMatch } from "@smash/sim";
import { SOUNDS } from "../manifest.ts";
import { MatchCues } from "./matchCues.ts";
import { ferroVoice } from "./packs/ferro.ts";

it("gives every Ferro ability a release sound and ships every clip it names", () => {
  for (const base of Object.values(ferro.abilities)) {
    for (const a of base.ex ? [base, base.ex] : [base]) {
      expect(a.sfx?.fire).toMatch(/^ferro_/);
      for (const sound of Object.values(a.sfx!)) {
        const def = SOUNDS[sound];
        expect(def?.bus, sound).toBe("sfx");
        for (const path of def!.files) expect(existsSync(join(import.meta.dirname, "../../../../../assets", path)), path).toBe(true);
      }
    }
  }
});

it("plays the matching release line, distinguishing the two blinks", () => {
  const state = createMatch({ testGround: true, seed: 13, mode: "duel", players: [
    { champion: "ferro", controller: "human" }, { champion: "pyra", controller: "human" },
  ] });
  const unit = championOfTeam(state, 0).id;
  const cues = new MatchCues();
  for (const [slot, base] of Object.entries(ferro.abilities)) {
    if (slot === "companion" || slot === "ultimate") continue; // Standard command and ultimate cues.
    for (const a of base.ex ? [base, base.ex] : [base]) {
      const out = cues.read([{ t: "abilityFire", unit, slot: slot as AbilitySlot, abilityId: a.id, x: 0, z: 0, aimX: 1, aimZ: 0, empowered: false }], state);
      const event = ferroVoice.calls![a.id]!;
      expect(ferroVoice.lines[event], a.id).toHaveLength(3);
      expect(out).toContainEqual({ unit, champion: "ferro", event });
    }
  }
  expect(ferroVoice.calls!["ferro.disassemble.ex"]).not.toBe(ferroVoice.calls!["ferro.disassemble"]);
});

it("announces Singularity once even if the audio cooldown expires during its wind-up", () => {
  const state = createMatch({ testGround: true, seed: 13, mode: "duel", players: [
    { champion: "ferro", controller: "human" }, { champion: "pyra", controller: "human" },
  ] });
  const unit = championOfTeam(state, 0).id;
  const cues = new MatchCues();
  const cast = { unit, slot: "ultimate", abilityId: "ferro.singularity" } as const;
  const line = { unit, champion: "ferro", event: "ultimate" };
  expect(cues.read([{ t: "castStart", ...cast }], state)).toContainEqual(line);
  expect(cues.read([{ t: "abilityFire", ...cast, x: 0, z: 0, aimX: 1, aimZ: 0, empowered: false }], state)).not.toContainEqual(line);
});
