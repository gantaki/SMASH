import type { BotDifficulty, BotDifficultyConfig, TrainingConfig } from "./types.ts";

export const botDifficulty: Record<BotDifficulty, BotDifficultyConfig> = {
  easy: { reaction: 0.5, aimError: 2, dodge: 0.2, think: 0.5, lead: 0.3, tracking: 0.6, rate: 0.4, primarySlack: 0.8, wit: 0.2 },
  normal: { reaction: 0.3, aimError: 1, dodge: 0.5, think: 0.3, lead: 0.7, tracking: 0.3, rate: 0.8, primarySlack: 0.15, wit: 0.7 },
  hard: { reaction: 0.15, aimError: 0.6, dodge: 0.82, think: 0.16, lead: 0.95, tracking: 0.2, rate: 1.1, primarySlack: 0, wit: 1 },
};

export const BOT_DIFFICULTIES: readonly BotDifficulty[] = ["easy", "normal", "hard"];

export const training: TrainingConfig = {
  respawn: 2.5,
  dummy: {
    regenDelay: 3,
    strafeInterval: 1.4,
    strafeSpeed: 4.2,
    spawn: { x: 0, z: -4 },
    // Between the player's spawn (0, 12) and the dummy, off to the side: clear of the lab's crates and its conveyor.
    allySpawn: { x: 3, z: 6 },
  },
};
