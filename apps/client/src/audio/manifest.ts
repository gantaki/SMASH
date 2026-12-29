// Sound manifest: id → file and mix settings. Ids are referenced from ability data (`sfx`) and from the event mapper.
// Files live in assets/sfx/ and are served at /sfx/<id>.mp3 (Vite publicDir = repo-level assets/).
//
// Mix tiers (manifest volume, as a rule of thumb): UI and ticks 0.3-0.4, frequent combat hits 0.35-0.5,
// ability casts 0.5-0.7, big impacts and cues 0.7-1. Files themselves sit near the same loudness, so the tier
// is what keeps a click from being as loud as a meteor.

import { asset } from "../asset.ts";

/**
 * "sfx": world and UI sounds. "cue": round-flow stingers and the knockout; they play on their own bus and duck "sfx"
 * (and the music) while they ring. A ducking sound must not sit on "sfx" itself, or it would duck itself.
 * "voice": the champions' lines (audio/voice/); their sounds are not listed here, each voice pack registers its own.
 */
export type SoundBus = "sfx" | "cue" | "voice";

export interface SoundDef {
  /** First file; variants add `<id>_2.mp3`, `<id>_3.mp3`, ... */
  files: readonly string[];
  volume: number;
  /** random playback-rate spread, e.g. 0.08 = ±8% */
  variance?: number;
  /** minimum ms between two plays of this id by the same emitter */
  throttleMs?: number;
  bus: SoundBus;
  /** While this sound rings, the "sfx" bus drops to this gain (0..1). */
  duck?: number;
  /** How much of it rings on in the arena (0..1, the share sent to the engine's one reverb): what is big sounds big. Dry when left out. */
  room?: number;
}

const files = (id: string, variants: number): string[] =>
  Array.from({ length: variants }, (_, i) => asset(`/sfx/${id}${i === 0 ? "" : `_${i + 1}`}.mp3`));

const s = (id: string, volume: number, variance?: number, throttleMs?: number, variants = 1): SoundDef => ({
  files: files(id, variants),
  volume,
  bus: "sfx",
  ...(variance !== undefined ? { variance } : {}),
  ...(throttleMs !== undefined ? { throttleMs } : {}),
});

/** A sound with the arena round it: an ultimate, a body into a wall. */
const big = (id: string, volume: number, room: number, variance?: number, throttleMs?: number): SoundDef => ({ ...s(id, volume, variance, throttleMs), room });

/** A round-flow stinger: no pitch variance, own bus, ducks the world under it. */
const cue = (id: string, volume: number, duck: number): SoundDef => ({ files: files(id, 1), volume, bus: "cue", duck });

export const SOUNDS: Record<string, SoundDef> = {
  // tools/sfx/signature.py: an ultimate's own voice, and the weight laid under heavy blows.
  needlefall: big("needlefall", 0.85, 0.3, 0.02),
  masquerade: big("masquerade", 0.8, 0.35, 0.02),
  drumfire: big("drumfire", 0.72, 0.25, 0.04, 40),
  second_dawn: big("second_dawn", 0.85, 0.4, 0.02),
  frenzy: big("frenzy", 0.7, 0.2, 0.03),
  effigy: big("effigy", 0.75, 0.25, 0.03),
  quillburst: big("quillburst", 0.8, 0.25, 0.03),
  ramen_boil: big("ramen_boil", 0.8, 0.25, 0.03),
  wolf_pack: big("wolf_pack", 0.72, 0.2, 0.03),
  /** Under a blow of 18 damage and more, the heavier the louder (GameView `weigh`). */
  blow_low: { ...s("blow_low", 0.7, 0.05, 70, 3), room: 0.15 },
  /** The viewer's own blow that takes an enemy down, over the knockout everyone hears. */
  killing_blow: { ...cue("killing_blow", 0.75, 0.55), room: 0.3 },
  /** The viewer's own heart at a quarter of health and under (GameView `beatHeart`). */
  heartbeat: s("heartbeat", 0.55),
  // Efua: attacks, the spirit link, and the escalating response to consecutive Cowries.
  mask_draw: s("mask_draw", 0.25, 0.03, 80),
  mask_shell: s("mask_shell", 0.41, 0.03, 55, 3),
  mask_hit: s("mask_hit", 0.42, 0.03, 55, 3),
  mask_feed: s("mask_feed", 0.36, 0, 55),
  mask_wind: s("mask_wind", 0.33, 0.03, 80),
  mask_rush: s("mask_rush", 0.53, 0.03, 80),
  mask_strike: s("mask_strike", 0.64, 0.03, 80),
  mask_shroud: s("mask_shroud", 0.48, 0.03, 80),
  mask_swap: s("mask_swap", 0.44, 0.03, 80),
  mask_dread: s("mask_dread", 0.56, 0.03, 80),
  mask_terror: s("mask_terror", 0.65, 0.03, 80),
  mask_lift: s("mask_lift", 0.32, 0.03, 80),
  mask_circle: s("mask_circle", 0.47, 0.03, 80),
  mask_crush: s("mask_crush", 0.62, 0.03, 80),
  mask_resonate: s("mask_resonate", 0.42, 0, 80),
  mask_send: s("mask_send", 0.48, 0.03, 80),
  mask_ally: s("mask_ally", 0.49, 0, 80),
  mask_foe: s("mask_foe", 0.51, 0, 80),
  mask_pull: s("mask_pull", 0.47, 0.03, 80),
  // Menu confirmations, pickup types and The Press's moving walls.
  ui_select: s("ui_select", 0.28, 0, 65),
  ui_start: s("ui_start", 0.4, 0, 120),
  energy_short: s("energy_short", 0.37, 0, 160),
  blocked: s("blocked", 0.36, 0, 160),
  health_take: s("health_take", 0.46, 0.02, 45),
  essence_take: s("essence_take", 0.51, 0.02, 55),
  press_warn: s("press_warn", 0.63, 0, 160),
  press_move: big("press_move", 0.76, 0.22, 0.025, 120),
  // Impact, cast and material layers.
  maul: s("maul", 0.67, 0.035, 75, 3),
  maul_charged: { ...s("maul_charged", 0.83, 0.02, 85), room: 0.25 },
  maul_lift: s("maul_lift", 0.46, 0.02),
  rock_wall: s("rock_wall", 0.63, 0.04),
  fault: s("fault", 0.65, 0.025),
  colosseum: { ...s("colosseum", 0.81, 0.02), room: 0.4 },
  stone_guard: s("stone_guard", 0.51, 0.04),
  ember_draw: s("ember_draw", 0.32, 0.03),
  ember_bolt: s("ember_bolt", 0.5, 0.035, 55, 3),
  inferno_draw: s("inferno_draw", 0.47, 0.015),
  inferno: s("inferno", 0.67, 0.03),
  flame_front: s("flame_front", 0.61, 0.035),
  wisp_call: s("wisp_call", 0.55, 0.01),
  wisp_split: s("wisp_split", 0.62, 0.01, 70),
  brass_1: s("brass_1", 0.38, 0.01, 40),
  brass_2: s("brass_2", 0.39, 0.01, 40),
  brass_3: s("brass_3", 0.4, 0.01, 40),
  brass_4: s("brass_4", 0.41, 0.01, 40),
  brass_5: s("brass_5", 0.42, 0.01, 40),
  brass_6: s("brass_6", 0.49, 0.01, 40),
  brass_hit: s("brass_hit", 0.37, 0.06, 70, 3),
  drum_ready: s("drum_ready", 0.46, 0.01, 110),
  drum_empty: s("drum_empty", 0.41, 0.03, 180),
  long_draw: s("long_draw", 0.46, 0.01),
  long_report: s("long_report", 0.68, 0.03, 90),
  fan_report: s("fan_report", 0.56, 0.04, 70),
  kickback: s("kickback", 0.65, 0.04),
  cable_throw: s("cable_throw", 0.54, 0.035),
  cable_catch: s("cable_catch", 0.45, 0.02, 65),
  cable_snap: s("cable_snap", 0.6, 0.035, 70),
  wall_contact: { ...s("wall_contact", 0.83, 0.03, 80), room: 0.3 },
  wood_contact: s("wood_contact", 0.57, 0.04, 85, 3),
  iron_contact: { ...s("iron_contact", 0.78, 0.03, 80, 3), room: 0.3 },

  // Short procedural one-shots. Keep the pitched notes in tune.
  // Chanchu, Atrax and Borza
  pond_pop: s("pond_pop", 0.38, 0.024, 47, 3),
  fang_cut: s("fang_cut", 0.38, 0.024, 47, 3),
  hunt_bolt: s("hunt_bolt", 0.38, 0.024, 47, 3),
  pond_hit: s("pond_hit", 0.39, 0.033, 72, 3),
  pond_lash: s("pond_lash", 0.39, 0.033, 72),
  pond_bog: s("pond_bog", 0.39, 0.033, 72),
  pond_tadpole: s("pond_tadpole", 0.39, 0.033, 72),
  pond_spring: s("pond_spring", 0.39, 0.033, 72),
  pond_flop: s("pond_flop", 0.49, 0.025, 98),
  gulp_inhale: s("gulp_inhale", 0.49, 0.025, 98),
  gulp_chomp: s("gulp_chomp", 0.49, 0.025, 98),
  gulp_eject: s("gulp_eject", 0.49, 0.025, 98),
  gulp_breath: s("gulp_breath", 0.33, 0.032, 95),
  gulp_shot: s("gulp_shot", 0.33, 0.032, 95),
  gulp_drop: s("gulp_drop", 0.33, 0.032, 95),
  gulp_crate: s("gulp_crate", 0.42, 0.027, 83),
  gulp_carry: s("gulp_carry", 0.42, 0.027, 83),
  gulp_spray: s("gulp_spray", 0.42, 0.027, 83),
  gulp_cough: s("gulp_cough", 0.42, 0.027, 83),
  fang_hit: s("fang_hit", 0.39, 0.035, 55, 3),
  web_fly: s("web_fly", 0.39, 0.035, 55),
  web_draw: s("web_draw", 0.39, 0.035, 55),
  web_spray: s("web_spray", 0.39, 0.035, 55),
  web_taut: s("web_taut", 0.39, 0.035, 55),
  fang_heavy: s("fang_heavy", 0.51, 0.025, 84),
  web_plant: s("web_plant", 0.51, 0.025, 84),
  web_hang: s("web_hang", 0.43, 0.03, 88),
  web_land: s("web_land", 0.43, 0.03, 88),
  web_vault: s("web_vault", 0.43, 0.03, 88),
  web_retract: s("web_retract", 0.43, 0.03, 88),
  hunt_draw: s("hunt_draw", 0.29, 0.025, 55),
  hunt_tension: s("hunt_tension", 0.29, 0.025, 55),
  hunt_hit: s("hunt_hit", 0.4, 0.038, 57, 3),
  hunt_loose: s("hunt_loose", 0.4, 0.038, 57),
  hunt_barb: s("hunt_barb", 0.4, 0.038, 57),
  hunt_bound: s("hunt_bound", 0.4, 0.038, 57),
  hunt_chase: s("hunt_chase", 0.4, 0.038, 57),
  hunt_set: s("hunt_set", 0.4, 0.038, 57),
  hunt_snap: s("hunt_snap", 0.4, 0.038, 57),
  hunt_full: s("hunt_full", 0.52, 0.024, 85),
  hunt_pounce: s("hunt_pounce", 0.52, 0.024, 85),
  hunt_horn: s("hunt_horn", 0.52, 0.024, 85),
  hunt_whistle: s("hunt_whistle", 0.36, 0, 80),
  hunt_redirect: s("hunt_redirect", 0.36, 0, 80),
  hunt_mark: s("hunt_mark", 0.36, 0, 80),
  hunt_bleed: s("hunt_bleed", 0.24, 0.024, 112),

  // Rosmar, Senba, Tenebra and Jana
  gaff_sweep: s("gaff_sweep", 0.39, 0.032, 50, 3),
  feather_flick: s("feather_flick", 0.39, 0.032, 50, 3),
  wax_drop: s("wax_drop", 0.39, 0.032, 50, 3),
  paper_dart: s("paper_dart", 0.39, 0.032, 50, 3),
  rope_draw: s("rope_draw", 0.32, 0.027, 80),
  paper_fold: s("paper_fold", 0.32, 0.027, 80),
  feather_draw: s("feather_draw", 0.32, 0.027, 80),
  wick_light: s("wick_light", 0.32, 0.027, 80),
  gaff_thud: s("gaff_thud", 0.46, 0.04, 64, 3),
  rope_cast: s("rope_cast", 0.46, 0.04, 64),
  rope_taut: s("rope_taut", 0.46, 0.04, 64),
  coil_throw: s("coil_throw", 0.46, 0.04, 64),
  coil_bind: s("coil_bind", 0.46, 0.04, 64),
  anchor_chain: s("anchor_chain", 0.38, 0.03, 100),
  scoop: s("scoop", 0.38, 0.03, 100),
  heave_grip: s("heave_grip", 0.56, 0.023, 95),
  heave_toss: s("heave_toss", 0.56, 0.023, 95),
  anchor_clang: s("anchor_clang", 0.56, 0.023, 95),
  paper_cut: s("paper_cut", 0.4, 0.035, 65, 3),
  paper_crease: s("paper_crease", 0.4, 0.035, 65),
  paper_tear: s("paper_tear", 0.4, 0.035, 65),
  paper_hop: s("paper_hop", 0.4, 0.035, 65),
  crane_wing: s("crane_wing", 0.4, 0.035, 65),
  crane_open: s("crane_open", 0.39, 0.02, 85),
  pleat_in: s("pleat_in", 0.39, 0.02, 85),
  pleat_out: s("pleat_out", 0.39, 0.02, 85),
  pleat_return: s("pleat_return", 0.51, 0.015, 110),
  fold_mark: s("fold_mark", 0.51, 0.015, 110),
  fold_crush: { ...s("fold_crush", 0.62, 0.018, 125), room: 0.35 },
  wax_spat: s("wax_spat", 0.39, 0.03, 75, 3),
  hex_cast: s("hex_cast", 0.39, 0.03, 75),
  wax_crack: s("wax_crack", 0.39, 0.03, 75),
  wax_rise: s("wax_rise", 0.39, 0.03, 75),
  seal_stop: s("seal_stop", 0.39, 0.03, 75),
  jinx_chime: s("jinx_chime", 0.39, 0.03, 75),
  votives: s("votives", 0.39, 0.03, 75),
  hex_feed: s("hex_feed", 0.36, 0.018, 90),
  hex_lit: s("hex_lit", 0.36, 0.018, 90),
  hex_fade: s("hex_fade", 0.36, 0.018, 90),
  seal_cool: s("seal_cool", 0.36, 0.018, 90),
  hex_warn: s("hex_warn", 0.52, 0, 50),
  hex_snuff: s("hex_snuff", 0.52, 0, 50),
  hex_burst: s("hex_burst", 0.52, 0, 50),
  feather_hit: s("feather_hit", 0.4, 0.032, 70, 3),
  feather_pincer: s("feather_pincer", 0.4, 0.032, 70),
  feather_lure: s("feather_lure", 0.4, 0.032, 70),
  mirror_split: s("mirror_split", 0.4, 0.032, 70),
  mirror_pop: s("mirror_pop", 0.47, 0.038, 78),
  mirror_fade: s("mirror_fade", 0.26, 0.035, 155),
  mirror_hall: { ...s("mirror_hall", 0.56, 0.013, 130), room: 0.35 },

  // Hystrix, Lune, Gochu and Zari
  spine_fan: s("spine_fan", 0.4, 0.035, 55, 3),
  claw: s("claw", 0.4, 0.035, 55, 3),
  porcelain: s("porcelain", 0.4, 0.035, 55, 3),
  spine_draw: s("spine_draw", 0.34, 0.04, 80),
  spine_hit: s("spine_hit", 0.45, 0.04, 60, 3),
  spine_pin: s("spine_pin", 0.5, 0.025, 100),
  spine_rain: s("spine_rain", 0.5, 0.025, 100),
  spine_long: s("spine_long", 0.5, 0.025, 100),
  spine_roll: s("spine_roll", 0.5, 0.025, 100),
  hoglet: s("hoglet", 0.4, 0.04, 110),
  barb_1: s("barb_1", 0.31, 0, 85),
  barb_2: s("barb_2", 0.31, 0, 85),
  barb_3: s("barb_3", 0.31, 0, 85),
  barb_4: s("barb_4", 0.31, 0, 85),
  barb_5: s("barb_5", 0.31, 0, 85),
  shard_1: s("shard_1", 0.38, 0, 38),
  shard_2: s("shard_2", 0.38, 0, 38),
  shard_3: s("shard_3", 0.38, 0, 38),
  moonlight_1: s("moonlight_1", 0.33, 0, 120),
  moonlight_2: s("moonlight_2", 0.33, 0, 120),
  moonlight_3: s("moonlight_3", 0.33, 0, 120),
  moon_draw: s("moon_draw", 0.36, 0, 85),
  moon_mark: s("moon_mark", 0.36, 0, 85),
  moon_push: s("moon_push", 0.51, 0, 85, 3),
  moon_ebb: s("moon_ebb", 0.51, 0, 85),
  moon_well: s("moon_well", 0.51, 0, 85),
  moon_collapse: { ...s("moon_collapse", 0.62, 0, 120), room: 0.45 },
  claw_catch: s("claw_catch", 0.48, 0.033, 75),
  claw_grab: s("claw_grab", 0.48, 0.033, 75),
  broth_cast: s("broth_cast", 0.48, 0.033, 75),
  jar_land: s("jar_land", 0.48, 0.033, 75),
  brine: s("brine", 0.48, 0.033, 75, 3),
  jar_lid: s("jar_lid", 0.4, 0.04, 80),
  sizzle: s("sizzle", 0.4, 0.04, 80),
  silk_wind: s("silk_wind", 0.32, 0.03, 65),
  silk_out: s("silk_out", 0.32, 0.03, 65),
  silk_back: s("silk_back", 0.32, 0.03, 65),
  silk_second: s("silk_second", 0.45, 0, 100),
  silk_close: s("silk_close", 0.45, 0, 100),
  silk_step: s("silk_step", 0.45, 0, 100),
  silk_pin: s("silk_pin", 0.4, 0.013, 75),
  silk_pull: s("silk_pull", 0.61, 0, 140),

  // Phalena, Solara, Grakk and Trill
  moth_draw: s("moth_draw", 0.31, 0.04, 85),
  bow: s("bow", 0.31, 0.04, 85),
  strap: s("strap", 0.31, 0.04, 85),
  moth_dust: s("moth_dust", 0.41, 0.025, 60, 3),
  moth_touch: s("moth_touch", 0.37, 0.04, 90, 3),
  pollen: s("pollen", 0.48, 0, 100),
  lantern: s("lantern", 0.48, 0, 100),
  lull: s("lull", 0.48, 0, 100),
  wing_snap: s("wing_snap", 0.56, 0.04, 70),
  vigil_sleep: s("vigil_sleep", 0.57, 0, 180),
  sun_sweep: s("sun_sweep", 0.41, 0.035, 55, 3),
  sun_touch: s("sun_touch", 0.42, 0.02, 80, 3),
  sun_flare: s("sun_flare", 0.42, 0.02, 80),
  sun_gather: s("sun_gather", 0.36, 0, 125),
  sun_bloom: s("sun_bloom", 0.45, 0, 110),
  sun_guard: s("sun_guard", 0.45, 0, 110),
  sun_disc: s("sun_disc", 0.45, 0, 110),
  sun_return: s("sun_return", 0.45, 0, 110),
  sun_heal: s("sun_heal", 0.39, 0, 150),
  disc_cost: s("disc_cost", 0.5, 0, 95),
  life_cost: s("life_cost", 0.5, 0, 95),
  sun_land: s("sun_land", 0.57, 0, 90),
  axe_cut: s("axe_cut", 0.47, 0.035, 60, 3),
  axe_bite: s("axe_bite", 0.51, 0.04, 80, 3),
  shield_drive: s("shield_drive", 0.51, 0.04, 80),
  shield_stop: s("shield_stop", 0.51, 0.04, 80),
  shield_punish: s("shield_punish", 0.61, 0.023, 95),
  standard_plant: { ...s("standard_plant", 0.61, 0.023, 95), room: 0.25 },
  standard_unfurl: s("standard_unfurl", 0.37, 0.045, 100),
  tempo_up: s("tempo_up", 0.39, 0, 85, 3),
  tempo_down: s("tempo_down", 0.39, 0, 85, 3),
  tacet: s("tacet", 0.47, 0, 75),
  fork_cast: s("fork_cast", 0.47, 0, 75),
  ritardando: { ...s("ritardando", 0.56, 0, 95), room: 0.35 },
  fork_ring: { ...s("fork_ring", 0.56, 0, 95), room: 0.3 },
  sforzando: s("sforzando", 0.56, 0, 95),
  vigil_pulse: s("vigil_pulse", 0.46, 0, 55),
  flit: s("flit", 0.52, 0.045, 55),
  flight: s("flight", 0.52, 0, 55),
  ember_step: s("ember_step", 0.52, 0.045, 55),
  switch: s("switch", 0.52, 0.045, 55),
  brace: s("brace", 0.52, 0.045, 55),
  scuttle: s("scuttle", 0.52, 0.045, 55),
  steam: s("steam", 0.43, 0.045, 55),
  overwind: s("overwind", 0.52, 0.045, 55),
  paper_slip: s("paper_slip", 0.52, 0.045, 55),
  pleat: s("pleat", 0.52, 0.045, 55),
  gulp_open: s("gulp_open", 0.52, 0.045, 55),
  wax_seal: s("wax_seal", 0.52, 0.045, 55),
  melt: s("melt", 0.52, 0.045, 55),
  belly_slide: s("belly_slide", 0.52, 0.045, 55),
  blubber: s("blubber", 0.52, 0.045, 55),
  flutter: s("flutter", 0.52, 0, 55),
  allegro: s("allegro", 0.46, 0, 55),
  // The shot is a dull pluck, quieter than any other: what is heard of a note is the tone it lands with (audio/tune.ts).
  trill_note: s("trill_note", 0.26, 0, 55, 3),
  trill_tone_1: s("trill_tone_1", 0.56),
  trill_tone_2: s("trill_tone_2", 0.56),
  trill_tone_3: s("trill_tone_3", 0.56),
  trill_tone_4: s("trill_tone_4", 0.52),
  trill_tone_5: s("trill_tone_5", 0.54),
  trill_mute: s("trill_mute", 0.4, 0, 120),
  // One low voice; every tone held adds one of the others over it.
  aria: s("aria", 0.5, 0, 55),
  aria_voice_1: { ...s("aria_voice_1", 0.44), room: 0.25 },
  aria_voice_2: { ...s("aria_voice_2", 0.42), room: 0.25 },
  aria_voice_3: { ...s("aria_voice_3", 0.4), room: 0.25 },
  pluck: s("pluck", 0.43, 0.045, 55),
  thread_pull: s("thread_pull", 0.52, 0.045, 55),
  thread_snap: s("thread_snap", 0.39, 0.045, 80, 3),

  // Ferro. Five simultaneous discs share the lock, return and catch transients.
  ferro_disc: s("ferro_disc", 0.43, 0.024, 45, 3),
  ferro_hit: s("ferro_hit", 0.44, 0.1, 50, 3),
  ferro_wind: s("ferro_wind", 0.4, 0.02, 90),
  ferro_heavy: s("ferro_heavy", 0.62, 0.04, 90),
  ferro_slam: s("ferro_slam", 0.72, 0.05, 88),
  ferro_split: s("ferro_split", 0.41, 0.04, 80),
  ferro_blink: s("ferro_blink", 0.64, 0.03, 80),
  ferro_echo: s("ferro_echo", 0.68, 0.02, 80),
  ferro_armor: s("ferro_armor", 0.62, 0.03, 90),
  ferro_flux: s("ferro_flux", 0.63, 0.03, 90),
  ferro_core: s("ferro_core", 0.66, 0.02, 90),
  ferro_recall: s("ferro_recall", 0.51, 0.04, 90),
  ferro_charge: s("ferro_charge", 0.53, 0.01, 90),
  ferro_fan: s("ferro_fan", 0.72, 0.03, 100),
  ferro_collapse: { ...s("ferro_collapse", 0.83, 0.02, 160), room: 0.35 },
  ferro_lock: s("ferro_lock", 0.47, 0, 150),
  ferro_catch: s("ferro_catch", 0.38, 0.05, 110, 3),
  ferro_return: s("ferro_return", 0.5, 0.035, 100),
  // Wind-ups: quiet cues that start on the key press, so an attack is never silent until it lands.
  windup_fire: s("windup_fire", 0.3, 0.08),
  windup_swing: s("windup_swing", 0.32, 0.08, undefined, 3),
  windup_bash: s("windup_bash", 0.4, 0.05, undefined, 3),
  cast_cancel: s("cast_cancel", 0.45, 0.05, undefined, 3),
  // Pyra
  fire_bolt: s("fire_bolt", 0.4, 0.08, 50),
  fire_hit: s("fire_hit", 0.45, 0.1, 50, 3),
  fire_charge: s("fire_charge", 0.55, 0.04),
  fireball: s("fireball", 0.7, 0.04),
  fire_explosion: { ...s("fire_explosion", 0.8, 0.06, 60), room: 0.25 },
  blink: s("blink", 0.7, 0.04),
  aoe_mark: s("aoe_mark", 0.55, 0.04),
  nova: s("nova", 0.8, 0.04),
  meteor_fall: s("meteor_fall", 0.85),
  meteor_impact: { ...s("meteor_impact", 1), room: 0.45 },
  ult_cast: { ...s("ult_cast", 0.9), room: 0.3 },
  // Grakk
  cleave: s("cleave", 0.4, 0.08, 60),
  blade_hit: s("blade_hit", 0.45, 0.1, 50),
  hook_windup: s("hook_windup", 0.5, 0.04),
  hook_throw: s("hook_throw", 0.65, 0.04),
  hook_hit: s("hook_hit", 0.75, 0.04),
  leap: s("leap", 0.6, 0.04),
  drum_charge: s("drum_charge", 0.57),
  ground_slam: { ...s("ground_slam", 0.85, 0.04), room: 0.3 },
  shield_bash: s("shield_bash", 0.75, 0.04, undefined, 3),
  heavy_hit: s("heavy_hit", 0.7, 0.05, 60, 5),
  // Every counter's signal, the same for all (docs/MECHANICS.md "Counters and stances"): held while it is up (cut when
  // it ends), answered, broken through.
  counter_stance: s("counter_stance", 0.6),
  counter_trigger: { ...s("counter_trigger", 0.9), room: 0.2 },
  counter_break: s("counter_break", 1),
  whirlwind: s("whirlwind", 0.8),
  // Companions
  wisp_shot: s("wisp_shot", 0.3, 0.1, 80, 3),
  hound_bite: s("hound_bite", 0.45, 0.08, 80),
  companion_command: s("companion_command", 0.5, 0.04),
  companion_death: s("companion_death", 0.65),
  // Combat / system
  hurt: s("hurt", 0.45, 0.06, 70, 5),
  death: { ...s("death", 0.7, 0.03), bus: "cue", duck: 0.6 },
  slam: { ...s("slam", 0.85, 0.05), room: 0.3 },
  stun: s("stun", 0.55, 0.05, 120),
  /** The stun a slam puts on: replaces `stun` when the unit hit a wall in the same batch; `slam` still plays with it. */
  stun_wall: s("stun_wall", 0.7, 0.04, 120),
  shield_block: s("shield_block", 0.5, 0.05, 60, 5),
  wood_hit: s("wood_hit", 0.45, 0.1, 60, 3),
  wood_break: s("wood_break", 0.8, 0.05),
  crate_bump: s("crate_bump", 0.45, 0.1, 120, 3),
  // Raised walls and the orb taking hits
  stone_hit: s("stone_hit", 0.45, 0.1, 60, 3),
  stone_break: { ...s("stone_break", 0.85, 0.05, 80), room: 0.25 },
  orb_spawn: s("orb_spawn", 0.7),
  orb_break: { ...s("orb_break", 0.85), room: 0.4 },
  countdown_tick: cue("countdown_tick", 0.35, 0.8),
  round_start: cue("round_start", 0.6, 0.5),
  round_win: cue("round_win", 0.55, 0.4),
  round_lose: cue("round_lose", 0.55, 0.4),
  sudden_death: cue("sudden_death", 0.85, 0.5),
  rift_warn: s("rift_warn", 0.5, 0.06, 150),
  rift_erupt: { ...s("rift_erupt", 0.8, 0.06, 100), room: 0.25 },
  /** Power and a full energy bar have separate, fixed-pitch cues. */
  power_ready: s("power_ready", 0.52, 0, 180),
  energy_full: s("energy_full", 0.6),
  /** Energy shard. Health and dropped essence have their own cues. */
  shard_take: s("shard_take", 0.46, 0, 45, 3),
  ui_click: s("ui_click", 0.245, 0.008, 30, 5),
  /** A button on cooldown. Throttled so repeated presses do not stack. */
  denied: s("denied", 0.34, 0, 145),
};

export const SOUND_IDS: readonly string[] = Object.keys(SOUNDS);

// ---------- music ----------
// Looping tracks, served at /music/<id>.ogg (assets/music/; OGG because MP3 leaves a gap at the loop point): the battle
// tracks, one picked at random per match, and the main menu's own track.

export interface MusicDef {
  file: string;
  volume: number;
}

const m = (id: string, volume: number): MusicDef => ({ file: asset(`/music/${id}.ogg`), volume });

/** Files are loudness-matched to -16 LUFS by tools/sfx/import-music.mjs, so one volume fits all. */
export const MUSIC: Record<string, MusicDef> = {
  breakneck_reel: m("breakneck_reel", 0.35),
  riot_in_the_rafters: m("riot_in_the_rafters", 0.35),
  last_dance_at_dawn: m("last_dance_at_dawn", 0.35),
  main_theme_battle: m("main_theme_battle", 0.35),
  natural_and_coherent: m("natural_and_coherent", 0.35),
  half_time_pulse: m("half_time_pulse", 0.35),
  main_menu: m("main_menu", 0.35),
};

/** Plays under the main menu, never in a match. */
export const MENU_MUSIC = "main_menu";

/** The battle tracks: every track but the menu's. */
export const MUSIC_IDS: readonly string[] = Object.keys(MUSIC).filter((id) => id !== MENU_MUSIC);

/** Music bus levels (0..1 of the track volume) and fade times, seconds. */
export const MUSIC_MIX = {
  /** While a round cue rings. */
  cueDuck: 0.68,
  /** While the game is paused. */
  paused: 0.3,
  fadeIn: 1.5,
  fadeOut: 1.2,
} as const;
