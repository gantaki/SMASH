// Accounts and the match history (ADR 0068), as the game server uses them: whose token a player showed, and a match
// written down. Both are Supabase's HTTP API. Neither is ever waited for by a fight: a database that does not answer
// costs the record of a match, never the match.

import { isChampionId, masteryXp, type Played } from "@smash/content";
import type { Master, MasteryXp } from "@smash/protocol";
import type { MatchResult } from "./results.ts";

export interface Accounts {
  /** The account an access token belongs to, or null (a bad or expired token, or no answer). */
  verify(token: string): Promise<string | null>;
  /** What the account has of each champion (ADR 0070), or null (no answer: it is then not shown). */
  mastery(account: string): Promise<MasteryXp | null>;
  /** What every account has (ADR 0071), in no order, or null (no answer). */
  everyone(): Promise<(Master & { account: string })[] | null>;
  /** Writes the match down; tries again a few times, then logs that it is lost. */
  record(result: MatchResult): Promise<void>;
}

export interface SupabaseConfig {
  url: string;
  /** The project's secret key: it passes the tables' row security. Never in the client. */
  secretKey: string;
  newId: () => string;
  log: (event: string, fields: Record<string, unknown>) => void;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const REQUEST_TIMEOUT_MS = 8000;
/** The waits between the tries of a write, in milliseconds. */
const RETRY_MS = [1000, 5000, 20_000];
type PlayedRow = Played & { champion: string };

/** The experience of each champion in what was played. One no longer in the game keeps its matches and has no level. */
function xpOf(rows: readonly PlayedRow[]): MasteryXp {
  const xp: Record<string, number> = {};
  for (const row of rows) if (isChampionId(row.champion)) xp[row.champion] = (xp[row.champion] ?? 0) + masteryXp(row);
  return xp;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** From SUPABASE_URL and SUPABASE_SECRET_KEY, or null where they are not set (a dev machine): nothing is kept then. */
export function supabaseFromEnv(env: Record<string, string | undefined>, rest: Omit<SupabaseConfig, "url" | "secretKey">): Accounts | null {
  const url = env.SUPABASE_URL?.replace(/\/+$/, "");
  const secretKey = env.SUPABASE_SECRET_KEY;
  return url && secretKey ? supabaseAccounts({ url, secretKey, ...rest }) : null;
}

export function supabaseAccounts(cfg: SupabaseConfig): Accounts {
  const request = cfg.fetch ?? fetch;
  const sleep = cfg.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  /** One of the database's functions; throws without an answer. */
  const ask = async (name: string, args: object): Promise<unknown> => {
    const res = await request(`${cfg.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: cfg.secretKey, "content-type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  };
  return {
    async verify(token) {
      try {
        const res = await request(`${cfg.url}/auth/v1/user`, {
          headers: { apikey: cfg.secretKey, authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!res.ok) return null;
        const user = (await res.json()) as { id?: unknown };
        return typeof user.id === "string" && UUID.test(user.id) ? user.id : null;
      } catch (err) {
        cfg.log("account_check_failed", { error: String(err) });
        return null;
      }
    },

    async mastery(account) {
      try {
        return xpOf((await ask("champions_played", { account })) as PlayedRow[]);
      } catch (err) {
        cfg.log("mastery_failed", { error: String(err) });
        return null;
      }
    },

    async everyone() {
      try {
        const all = (await ask("everyone_played", {})) as { account: string; name: string; played: PlayedRow[] }[];
        return all.map(({ account, name, played }) => ({ account, name, xp: xpOf(played) }));
      } catch (err) {
        cfg.log("masters_failed", { error: String(err) });
        return null;
      }
    },

    async record(result) {
      // One id for every try: the database keeps the first that arrives.
      const id = cfg.newId();
      for (let attempt = 0; ; attempt++) {
        let error: string;
        let again = true;
        try {
          const res = await request(`${cfg.url}/rest/v1/rpc/record_match`, {
            method: "POST",
            headers: { apikey: cfg.secretKey, "content-type": "application/json" },
            body: JSON.stringify({ id, m: result }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });
          if (res.ok) return cfg.log("match_recorded", { id, finished: result.finished });
          error = `${res.status} ${(await res.text()).slice(0, 300)}`;
          // Refused for what it is: the same words will be refused again.
          again = res.status >= 500 || res.status === 429 || res.status === 408;
        } catch (err) {
          error = String(err);
        }
        const wait = RETRY_MS[attempt];
        if (!again || wait === undefined) return cfg.log("match_record_lost", { id, attempts: attempt + 1, error });
        await sleep(wait);
      }
    },
  };
}
