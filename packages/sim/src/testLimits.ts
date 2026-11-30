// Test-only time limits (not part of the package's API).

/**
 * Time limit for a test that plays whole bot matches (runBotMatch). Vitest's default of 5 s is too tight: a hard 2v2
 * to three rounds takes about 4 s on a CI runner, and a slow runner goes over. The matches are deterministic, so
 * the time is the only thing that varies; a match that really never ends is still caught by runBotMatch's own cap.
 */
export const BOT_MATCH_TIMEOUT_MS = 30_000;
