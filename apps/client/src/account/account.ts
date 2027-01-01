// This browser's account (ADR 0068): made by itself the first time the player goes into a room or a quick match, kept
// in the browser, shown to the game server as a token so it knows whose the match is. Nothing here is ever waited for
// by the game: without an account, or with its service out of reach, everything plays and only the record is missing.

import { readProfile, type Profile } from "./profile.ts";

/** What of Supabase's auth client is used: its real one (`authClient`), or a test's. */
export interface AuthClient {
  getSession(): Promise<{ data: { session: { access_token: string } | null }; error: unknown }>;
  signInAnonymously(): Promise<{ data: { session: { access_token: string } | null }; error: unknown }>;
}

export interface AccountService {
  /** The Supabase project's address. */
  url: string;
  /** Its publishable key: meant to be seen; what it opens is decided by the database (supabase/migrations). */
  key: string;
}

/** The account service of the production build: the Supabase project SMASH. */
const HOSTED: AccountService = { url: "https://jphbepptgznpozeqddho.supabase.co", key: "sb_publishable_YGffu4XSi6-dLaL9NRu1Zw_2869bANJ" };

/** VITE_SUPABASE_URL and VITE_SUPABASE_KEY win; else the hosted one in a production build, none in development. */
export function accountService(env: { url?: string; key?: string; production: boolean }, hosted: AccountService | null = HOSTED): AccountService | null {
  if (env.url && env.key) return { url: env.url.replace(/\/+$/, ""), key: env.key };
  return env.production ? hosted : null;
}

const STORAGE_KEY = "smash.account";

/** Loaded when it is first needed: a player who only practises never fetches it. */
async function authClient({ url, key }: AccountService): Promise<AuthClient> {
  const { AuthClient } = await import("@supabase/auth-js");
  return new AuthClient({ url: `${url}/auth/v1`, headers: { apikey: key }, storageKey: STORAGE_KEY, autoRefreshToken: false, detectSessionInUrl: false });
}

export class Account {
  private client: Promise<AuthClient> | null = null;
  /** An account being made: whoever asks meanwhile gets the same one. */
  private making: Promise<string | null> | null = null;

  constructor(
    private readonly service: AccountService,
    private readonly load: (s: AccountService) => Promise<AuthClient> = authClient,
    private readonly request: typeof fetch = (...args) => fetch(...args),
  ) {}

  /** The account's access token, fresh; null without an account (`create`: one is made) or with its service unreachable. */
  async token(create: boolean): Promise<string | null> {
    try {
      const client = await (this.client ??= this.load(this.service));
      const { data, error } = await client.getSession();
      if (data.session) return data.session.access_token;
      // An account that could not be refreshed is still this browser's: another is not made in its place.
      if (error || !create) return null;
      this.making ??= client
        .signInAnonymously()
        .then((made) => made.data.session?.access_token ?? null)
        .finally(() => (this.making = null));
      return await this.making;
    } catch {
      // The library did not load or the storage is refused: tried afresh next time.
      this.client = null;
      return null;
    }
  }

  /** The player's history; an empty one without an account. Throws when it cannot be read. */
  async profile(): Promise<Profile> {
    const token = await this.token(false);
    if (!token) return readProfile(null);
    const res = await this.request(`${this.service.url}/rest/v1/rpc/my_profile`, {
      method: "POST",
      headers: { apikey: this.service.key, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
    });
    if (!res.ok) throw new Error(`profile: ${res.status}`);
    return readProfile(await res.json());
  }
}

const service = accountService({
  url: import.meta.env?.VITE_SUPABASE_URL as string | undefined,
  key: import.meta.env?.VITE_SUPABASE_KEY as string | undefined,
  production: import.meta.env?.PROD === true,
});

/** This browser's account, or null in a build without accounts (the interface then shows nothing of them). */
export const account: Account | null = service && new Account(service);
