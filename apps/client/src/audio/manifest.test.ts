import { playableChampions } from "@smash/content";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MENU_MUSIC, MUSIC, MUSIC_IDS, SOUNDS } from "./manifest.ts";

const ASSETS = fileURLToPath(new URL("../../../../assets", import.meta.url));

it("ships every variant, including menu, material, arena and event-only cues", () => {
  for (const [id, sound] of Object.entries(SOUNDS)) {
    expect(sound.files.length, id).toBeGreaterThan(0);
    expect(new Set(sound.files).size, id).toBe(sound.files.length);
    for (const file of sound.files) expect(existsSync(ASSETS + file), file).toBe(true);
  }
});

it("keeps Efua's kit distinct and uses separate pickup and hazard cues", () => {
  for (const id of ["mask_hit", "mask_shell", "wood_hit", "stone_hit", "iron_contact", "shard_take"]) {
    expect(SOUNDS[id]?.files.length, id).toBe(3);
  }
  for (const group of [
    ["ui_click", "ui_select", "ui_start"],
    ["health_take", "shard_take", "essence_take"],
    ["press_warn", "press_move", "rift_warn", "rift_erupt"],
    ["mask_feed", "mask_swap", "mask_pull", "mask_ally", "mask_foe", "mask_resonate", "mask_terror"],
  ]) {
    const files = group.map(id => SOUNDS[id]!.files[0]);
    expect(new Set(files).size).toBe(group.length);
  }
});

describe("music", () => {
  it("has a file for every track", () => {
    for (const def of Object.values(MUSIC)) expect(existsSync(ASSETS + def.file), def.file).toBe(true);
  });

  it("keeps the menu's track out of the battle tracks a match picks from", () => {
    expect(MUSIC[MENU_MUSIC]).toBeDefined();
    expect(MUSIC_IDS).not.toContain(MENU_MUSIC);
    expect(MUSIC_IDS.length).toBeGreaterThan(0);
  });
});

it("ships every sound referenced by a base or EX ability", () => {
  for (const champion of playableChampions) {
    for (const base of Object.values(champion.abilities)) {
      for (const ability of [base, base.ex]) {
        if (!ability?.sfx) continue;
        for (const id of Object.values(ability.sfx)) {
          expect(SOUNDS[id], ability.id + " / " + id).toBeDefined();
          for (const file of SOUNDS[id]!.files) expect(existsSync(ASSETS + file), file).toBe(true);
        }
      }
    }
  }
});

it("ships all six sequential accents, material impacts and feedback outside ability data", () => {
  for (const id of ["drum_empty", "drum_ready", "cable_snap", "wall_contact", "wood_contact", "iron_contact",
    ...Array.from({ length: 6 }, (_, i) => `brass_${i + 1}`)]) {
    expect(SOUNDS[id], id).toBeDefined();
    expect(existsSync(ASSETS + SOUNDS[id]!.files[0]), id).toBe(true);
  }
});

it("ships every take of the four kits, including event-only cues", () => {
  for (const id of ["sun_heal", "life_cost", "disc_cost", "standard_plant", "shield_punish", "fork_ring",
    "moth_dust", "sun_sweep", "axe_cut", "trill_note"]) {
    const files = SOUNDS[id]!.files;
    expect(files.length, id).toBe(["moth_dust", "sun_sweep", "axe_cut", "trill_note"].includes(id) ? 3 : 1);
    for (const file of files) expect(existsSync(ASSETS + file), file).toBe(true);
  }
});

it("ships the stack, flight, jar and thread cues used by combat events", () => {
  for (const id of ["spine_roll", "spine_pin", "barb_1", "barb_2", "barb_3", "barb_4", "barb_5",
    "moonlight_1", "moonlight_2", "moonlight_3", "shard_2", "shard_3", "jar_land", "jar_lid", "brine",
    "silk_pin", "silk_out", "silk_back", "silk_second", "silk_pull", "silk_close"]) {
    expect(SOUNDS[id], id).toBeDefined();
    for (const file of SOUNDS[id]!.files) expect(existsSync(ASSETS + file), file).toBe(true);
  }
});

it("ships four sets of three takes and the event cues for catches, folds, candles and copies", () => {
  for (const id of ["gaff_sweep", "paper_dart", "wax_drop", "feather_flick"]) {
    expect(new Set(SOUNDS[id]!.files).size, id).toBe(3);
  }
  for (const id of ["heave_grip", "anchor_clang", "pleat_in", "pleat_out", "pleat_return", "crane_open",
    "hex_warn", "hex_feed", "hex_burst", "hex_snuff", "hex_fade", "seal_cool", "wax_crack", "mirror_pop", "mirror_fade"]) {
    for (const file of SOUNDS[id]!.files) expect(existsSync(ASSETS + file), file).toBe(true);
  }
});

it("ships all mouth, landing, hunt and magnetic accents including primary variants", () => {
  for (const id of ["pond_pop", "fang_cut", "hunt_bolt", "ferro_disc"]) {
    expect(new Set(SOUNDS[id]!.files).size, id).toBe(3);
  }
  for (const id of ["gulp_shot", "gulp_chomp", "gulp_crate", "gulp_carry", "gulp_spray", "gulp_drop", "gulp_cough",
    "gulp_eject", "fang_heavy", "web_taut", "web_hang", "web_land", "web_plant", "web_retract", "hunt_full",
    "hunt_redirect", "hunt_pounce", "hunt_mark", "hunt_bleed", "ferro_catch", "ferro_lock", "ferro_collapse"]) {
    for (const file of SOUNDS[id]!.files) expect(existsSync(ASSETS + file), file).toBe(true);
  }
});

it("gives no two champions' ultimates the same release", () => {
  const seen = new Map<string, string>();
  for (const { name, abilities } of playableChampions) {
    const cue = abilities.ultimate?.sfx?.fire;
    if (!cue) continue;
    expect(seen.get(cue), `${name} / ${cue}`).toBeUndefined();
    seen.set(cue, name);
  }
});

it("ships the feedback of heavy blows, the viewer's kill and its heart", () => {
  for (const id of ["blow_low", "killing_blow", "heartbeat"]) for (const file of SOUNDS[id]!.files) expect(existsSync(ASSETS + file), file).toBe(true);
});
