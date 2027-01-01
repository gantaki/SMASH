// This browser's account (ADR 0068, ADR 0069): made by itself the first time the player goes into a room or a quick
// match, kept in the browser, shown to the game server as a token so it knows whose the match is. Signing in with
// Google or Discord keeps it beyond this browser. Nothing here is ever waited for by the game: without an account, or
// with its service out of reach, everything plays and only the record is missing.

import { loadName, saveName } from "../net/playerName.ts";
import { readProfile, type Profile } from "./profile.ts";

/** The ways to sign in the game knows; the account service says which are on (`providers`). */
export const PROVIDERS = ["google", "discord"] as const;
export type Provider = (typeof PROVIDERS)[number];

export interface AuthUser {
  is_anonymous?: boolean;
  app_metadata?: { providers?: string[] };
  user_metadata?: Record<string, unknown>;
}

export interface AuthSession {
  access_token: string;
  user: AuthUser;
}

type SessionAnswer = Promise<{ data: { session: AuthSession | null }; error: unknown }>;
type Started = Promise<{ error: unknown }>;
interface OAuthRequest {
  provider: Provider;
  options: { redirectTo: string };
}

/** What of Supabase's auth client is used: its real one (`authClient`), or a test's. */
export interface AuthClient {
  getSession(): SessionAnswer;
  signInAnonymously(): SessionAnswer;
  /** Both send the page to the provider; it comes back to `redirectTo` with a code or an error (`finishSignIn`). */
  signInWithOAuth(request: OAuthRequest): Started;
  linkIdentity(request: OAuthRequest): Started;
  exchangeCodeForSession(code: string): SessionAnswer;
  updateUser(change: { data: Record<string, unknown> }): Started;
  signOut(options: { scope: "local" }): Started;
}

export interface AccountService {
  /** The Supabase project's address. */
  url: string;
  /** Its publishable key: meant to be seen; what it opens is decided by the database (supabase/migrations). */
  key: string;
}

/** The page, as signing in needs it: its address, and what this tab remembers on the way to a provider and back. */
export interface Page {
  href(): string;
  /** Takes the sign-in's answer off the address. */
  clean(): void;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
}

/** The player's name in this browser: an account signed in to brings its own. */
export interface NameStore {
  load(): string;
  save(name: string): void;
}

/** The account service of the production build: the Supabase project SMASH. */
const HOSTED: AccountService = { url: "https://jphbepptgznpozeqddho.supabase.co", key: "sb_publishable_YGffu4XSi6-dLaL9NRu1Zw_2869bANJ" };

/** VITE_SUPABASE_URL and VITE_SUPABASE_KEY win; else the hosted one in a production build, none in development. */
export function accountService(env: { url?: string; key?: string; production: boolean }, hosted: AccountService | null = HOSTED): AccountService | null {
  if (env.url && env.key) return { url: env.url.replace(/\/+$/, ""), key: env.key };
  return env.production ? hosted : null;
}

const STORAGE_KEY = "smash.account";
/** What this tab went to a provider for, until it is back. */
const PENDING_KEY = "smash.signIn";
/** The player's name on the account. The provider writes the person's own name there too, which the game never reads. */
const NAME_FIELD = "smash_name";
const TAKE_TRIES = 3;

/** Loaded when it is first needed: a player who only practises never fetches it. */
async function authClient({ url, key }: AccountService): Promise<AuthClient> {
  const { AuthClient } = await import("@supabase/auth-js");
  return new AuthClient({ url: `${url}/auth/v1`, headers: { apikey: key }, storageKey: STORAGE_KEY, autoRefreshToken: false, detectSessionInUrl: false, flowType: "pkce" });
}

const browserPage: Page = {
  href: () => location.href,
  clean: () => history.replaceState(null, "", location.pathname),
  storage: {
    getItem: (k) => sessionStorage.getItem(k),
    setItem: (k, v) => sessionStorage.setItem(k, v),
    removeItem: (k) => sessionStorage.removeItem(k),
  },
};

interface Pending {
  provider: Provider;
  /** The code of this browser's history, to be taken by the account signed in to. */
  offer?: string;
}

/** How the last sign-in ended. `taken`: that Google or Discord account already belongs to another profile. */
export type SignInOutcome = "done" | "failed" | "taken";

/** Who this browser is: a guest (an account of this browser alone, or none yet), or signed in with these. */
export interface Identity {
  signedIn: Provider[];
}

export class Account {
  private client: Promise<AuthClient> | null = null;
  /** An account being made: whoever asks meanwhile gets the same one. */
  private making: Promise<string | null> | null = null;
  /** How the sign-in this page came back from ended, for the profile to say; null when it came back from none. */
  outcome: SignInOutcome | null = null;

  constructor(
    private readonly service: AccountService,
    private readonly load: (s: AccountService) => Promise<AuthClient> = authClient,
    private readonly request: typeof fetch = (...args) => fetch(...args),
    private readonly page: Page = browserPage,
    private readonly name: NameStore = { load: loadName, save: saveName },
  ) {}

  /** The account's access token, fresh; null without an account (`create`: one is made) or with its service unreachable. */
  async token(create: boolean): Promise<string | null> {
    try {
      const client = await this.auth();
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
    return readProfile(token && (await this.rpc("my_profile", token)));
  }

  /** The ways to sign in that the service has on; none when it cannot say. */
  async providers(): Promise<Provider[]> {
    try {
      const res = await this.request(`${this.service.url}/auth/v1/settings`, { headers: { apikey: this.service.key } });
      const on = ((await res.json()) as { external?: Record<string, unknown> }).external ?? {};
      return PROVIDERS.filter((p) => on[p] === true);
    } catch {
      return [];
    }
  }

  async identity(): Promise<Identity> {
    try {
      const { data } = await (await this.auth()).getSession();
      return { signedIn: signedInWith(data.session) };
    } catch {
      return { signedIn: [] };
    }
  }

  /**
   * Goes to the provider. This browser's account gets the sign-in added to it, so its history stays where it is; a
   * browser with none signs in. Throws when the way there does not open.
   */
  async signIn(provider: Provider): Promise<void> {
    const client = await this.auth();
    const { data, error } = await client.getSession();
    // This browser has an account that cannot be reached now: signing in past it would leave its matches behind.
    if (error) throw error;
    await this.leave(client, { provider }, data.session !== null);
  }

  /**
   * At the start of the page: if it came back from a provider, finishes the sign-in. True when it is on its way out
   * again: the sign-in belongs to an account the player already has, so the page goes to sign in to that one, with
   * this browser's history handed over to it. `gaveUp`: the page has opened without waiting any longer, and must not be
   * taken away from the player, nor renamed under them.
   */
  async finishSignIn(gaveUp: () => boolean = () => false): Promise<boolean> {
    const pending = this.takePending();
    if (!pending) return false;
    const url = new URL(this.page.href());
    // An error comes in the query, in the fragment or in both.
    const answer = (key: string) => url.searchParams.get(key) ?? new URLSearchParams(url.hash.slice(1)).get(key);
    const [code, error] = [answer("code"), answer("error_code") ?? answer("error")];
    // The player came back by themselves (the browser's Back): nothing was answered.
    if (!code && !error) return false;
    this.page.clean();
    try {
      const client = await this.auth();
      // The sign-in is another account's, or its email is (the same person's other provider): signing in goes to that one.
      if (error === "identity_already_exists" || error === "email_exists") {
        const { data, error: unreachable } = await client.getSession();
        if (unreachable) throw unreachable;
        if (data.session?.user.is_anonymous !== true) {
          this.outcome = "taken";
          return false;
        }
        const offer = await this.rpc("offer_history", data.session.access_token);
        if (gaveUp()) throw new Error("too late");
        await this.leave(client, { provider: pending.provider, ...(typeof offer === "string" ? { offer } : {}) }, false);
        return true;
      }
      if (!code) throw new Error(String(error));
      const { data, error: refused } = await client.exchangeCodeForSession(code);
      if (!data.session) throw refused;
      this.outcome = "done";
      if (pending.offer) await this.takeHistory(pending.offer, data.session.access_token);
      if (gaveUp()) return false;
      const kept = data.session.user.user_metadata?.[NAME_FIELD];
      if (typeof kept === "string" && kept) this.name.save(kept);
      else await this.rememberName(this.name.load());
    } catch {
      this.outcome ??= "failed";
    }
    return false;
  }

  /** The player's name goes with a signed-in account to their other browsers. */
  async rememberName(name: string): Promise<void> {
    try {
      const client = await this.auth();
      const { data } = await client.getSession();
      if (signedInWith(data.session).length > 0) await client.updateUser({ data: { [NAME_FIELD]: name } });
    } catch {
      // The name is still this browser's.
    }
  }

  /** This browser forgets the account; the account stays for the next sign-in. Throws when it is not forgotten. */
  async signOut(): Promise<void> {
    const { error } = await (await this.auth()).signOut({ scope: "local" });
    if (error) throw error;
  }

  private auth(): Promise<AuthClient> {
    return (this.client ??= this.load(this.service));
  }

  private async leave(client: AuthClient, pending: Pending, link: boolean): Promise<void> {
    this.page.storage.setItem(PENDING_KEY, JSON.stringify(pending));
    const request = { provider: pending.provider, options: { redirectTo: `${new URL(this.page.href()).origin}/` } };
    const { error } = await (link ? client.linkIdentity(request) : client.signInWithOAuth(request));
    if (!error) return;
    this.page.storage.removeItem(PENDING_KEY);
    throw error;
  }

  private takePending(): Pending | null {
    try {
      const raw = this.page.storage.getItem(PENDING_KEY);
      this.page.storage.removeItem(PENDING_KEY);
      const pending = JSON.parse(raw ?? "null") as Pending | null;
      return pending && PROVIDERS.includes(pending.provider) ? pending : null;
    } catch {
      return null;
    }
  }

  private async takeHistory(code: string, token: string): Promise<void> {
    for (let i = 0; i < TAKE_TRIES; i++) {
      try {
        await this.rpc("take_history", token, { code });
        return;
      } catch {
        // Once more; after the last, this browser's guest matches stay behind and the sign-in stands.
      }
    }
  }

  private async rpc(name: string, token: string, args: object = {}): Promise<unknown> {
    const res = await this.request(`${this.service.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: this.service.key, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    return res.json();
  }
}

/** The ways this session's account can be signed in to; none for a guest. */
function signedInWith(session: AuthSession | null): Provider[] {
  if (!session || session.user.is_anonymous) return [];
  const linked = session.user.app_metadata?.providers ?? [];
  return PROVIDERS.filter((p) => linked.includes(p));
}

const service = accountService({
  url: import.meta.env?.VITE_SUPABASE_URL as string | undefined,
  key: import.meta.env?.VITE_SUPABASE_KEY as string | undefined,
  production: import.meta.env?.PROD === true,
});

/** This browser's account, or null in a build without accounts (the interface then shows nothing of them). */
export const account: Account | null = service && new Account(service);
