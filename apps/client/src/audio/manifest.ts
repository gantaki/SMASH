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
  /** minimum ms between two plays of this id */
  throttleMs?: number;
  bus: SoundBus;
  /** While this sound rings, the "sfx" bus drops to this gain (0..1). */
  duck?: number;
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

/** A round-flow stinger: no pitch variance, own bus, ducks the world under it. */
const cue = (id: string, volume: number, duck: number): SoundDef => ({ files: files(id, 1), volume, bus: "cue", duck });

export const SOUNDS: Record<string, SoundDef> = {
  // Ferro. Five simultaneous discs share the lock, return and catch transients.
  ferro_disc: s("ferro_disc", 0.43, 0.05, 45),
  ferro_hit: s("ferro_hit", 0.44, 0.1, 50),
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
  ferro_collapse: s("ferro_collapse", 0.83, 0.02, 160),
  ferro_lock: s("ferro_lock", 0.47, 0, 150),
  ferro_catch: s("ferro_catch", 0.38, 0.05, 110),
  ferro_return: s("ferro_return", 0.5, 0.035, 100),
  // Wind-ups: quiet cues that start on the key press, so an attack is never silent until it lands.
  windup_fire: s("windup_fire", 0.3, 0.08),
  windup_swing: s("windup_swing", 0.32, 0.08),
  windup_bash: s("windup_bash", 0.4, 0.05),
  cast_cancel: s("cast_cancel", 0.45, 0.05),
  // Pyra
  fire_bolt: s("fire_bolt", 0.4, 0.08, 50),
  fire_hit: s("fire_hit", 0.45, 0.1, 50),
  fire_charge: s("fire_charge", 0.55, 0.04),
  fireball: s("fireball", 0.7, 0.04),
  fire_explosion: s("fire_explosion", 0.8, 0.06, 60),
  blink: s("blink", 0.7, 0.04),
  aoe_mark: s("aoe_mark", 0.55, 0.04),
  nova: s("nova", 0.8, 0.04),
  meteor_fall: s("meteor_fall", 0.85),
  meteor_impact: s("meteor_impact", 1),
  ult_cast: s("ult_cast", 0.9),
  // Grakk
  cleave: s("cleave", 0.4, 0.08, 60),
  blade_hit: s("blade_hit", 0.45, 0.1, 50),
  hook_windup: s("hook_windup", 0.5, 0.04),
  hook_throw: s("hook_throw", 0.65, 0.04),
  hook_hit: s("hook_hit", 0.75, 0.04),
  leap: s("leap", 0.6, 0.04),
  drum_charge: s("drum_charge", 0.57),
  ground_slam: s("ground_slam", 0.85, 0.04),
  shield_bash: s("shield_bash", 0.75, 0.04),
  heavy_hit: s("heavy_hit", 0.7, 0.05, 60, 5),
  // Every counter's signal, the same for all (docs/MECHANICS.md "Counters and stances"): held while it is up (cut when
  // it ends), answered, broken through.
  counter_stance: s("counter_stance", 0.6),
  counter_trigger: s("counter_trigger", 0.9),
  counter_break: s("counter_break", 1),
  whirlwind: s("whirlwind", 0.8),
  // Companions
  wisp_shot: s("wisp_shot", 0.3, 0.1, 80),
  hound_bite: s("hound_bite", 0.45, 0.08, 80),
  companion_command: s("companion_command", 0.5, 0.04),
  companion_death: s("companion_death", 0.65),
  // Combat / system
  hurt: s("hurt", 0.45, 0.06, 70, 5),
  death: { ...s("death", 0.7, 0.03), bus: "cue", duck: 0.6 },
  slam: s("slam", 0.85, 0.05),
  stun: s("stun", 0.55, 0.05, 120),
  /** The stun a slam puts on: replaces `stun` when the unit hit a wall in the same batch; `slam` still plays with it. */
  stun_wall: s("stun_wall", 0.7, 0.04, 120),
  shield_block: s("shield_block", 0.5, 0.05, 60, 5),
  wood_hit: s("wood_hit", 0.45, 0.1, 60),
  wood_break: s("wood_break", 0.8, 0.05),
  crate_bump: s("crate_bump", 0.45, 0.1, 120),
  // Raised walls and the orb taking hits
  stone_hit: s("stone_hit", 0.45, 0.1, 60),
  stone_break: s("stone_break", 0.85, 0.05, 80),
  orb_spawn: s("orb_spawn", 0.7),
  orb_break: s("orb_break", 0.85),
  countdown_tick: cue("countdown_tick", 0.35, 0.8),
  round_start: cue("round_start", 0.6, 0.5),
  round_win: cue("round_win", 0.55, 0.4),
  round_lose: cue("round_lose", 0.55, 0.4),
  sudden_death: cue("sudden_death", 0.85, 0.5),
  rift_warn: s("rift_warn", 0.5, 0.06, 150),
  rift_erupt: s("rift_erupt", 0.8, 0.06, 100),
  /** The level-up chime of a full energy bar (tools/sfx/synth.mjs): a tone, so no pitch variance. */
  energy_full: s("energy_full", 0.6),
  /** A shard picked up (tools/sfx/synth.mjs). */
  shard_take: s("shard_take", 0.5),
  ui_click: s("ui_click", 0.4, 0.03, 30, 5),
  /** A press refused: a button on cooldown, a short bar, a stun (tools/sfx/synth.mjs). Throttled, so mashing does not stack. */
  denied: s("denied", 0.4, 0, 110),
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
  rock_theme_3: m("rock_theme_3", 0.35),
  metal_energetic: m("metal_energetic", 0.35),
  megasong: m("megasong", 0.35),
  main_theme_battle: m("main_theme_battle", 0.35),
  natural_and_coherent: m("natural_and_coherent", 0.35),
  main_menu: m("main_menu", 0.35),
};

/** Plays under the main menu, never in a match. */
export const MENU_MUSIC = "main_menu";

/** The battle tracks: every track but the menu's. */
export const MUSIC_IDS: readonly string[] = Object.keys(MUSIC).filter((id) => id !== MENU_MUSIC);

/** Music bus levels (0..1 of the track volume) and fade times, seconds. */
export const MUSIC_MIX = {
  /** While a round cue rings. */
  cueDuck: 0.45,
  /** While the game is paused. */
  paused: 0.3,
  fadeIn: 1.5,
  fadeOut: 1.2,
} as const;
