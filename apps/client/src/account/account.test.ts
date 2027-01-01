import { describe, expect, it, vi } from "vitest";
import { Account, accountService, type AuthClient, type AuthSession, type AuthUser } from "./account.ts";
import { readProfile, recordsAgainst, total, winRate } from "./profile.ts";

const SERVICE = { url: "https://x.supabase.co", key: "pub" };
type Answer = { data: { session: AuthSession | null }; error: unknown };
const session = (access_token: string, user: AuthUser = { is_anonymous: true }): Answer => ({ data: { session: { access_token, user } }, error: null });
const none: Answer = { data: { session: null }, error: null };
const google: AuthUser = { is_anonymous: false, app_metadata: { providers: ["google"] } };

const client = (over: Partial<AuthClient> = {}) => ({
  getSession: vi.fn(async () => none),
  signInAnonymously: vi.fn(async () => session("new")),
  signInWithOAuth: vi.fn(async () => ({ error: null as unknown })),
  linkIdentity: vi.fn(async () => ({ error: null as unknown })),
  exchangeCodeForSession: vi.fn(async (_code: string) => session("in", google)),
  updateUser: vi.fn(async (_change: object) => ({ error: null as unknown })),
  signOut: vi.fn(async () => ({ error: null as unknown })),
  ...over,
});

describe("the browser's account", () => {
  it("is off in development unless the address names a service, and in production without a hosted one", () => {
    const hosted = { url: "https://h.supabase.co", key: "h" };
    expect(accountService({ production: false }, hosted)).toBeNull();
    expect(accountService({ production: true }, hosted)).toBe(hosted);
    expect(accountService({ production: true }, null)).toBeNull();
    expect(accountService({ url: "https://x.supabase.co/", key: "pub", production: false }, hosted)).toEqual(SERVICE);
  });

  it("makes an account only when asked to, and one for everyone asking at once", async () => {
    const auth = client();
    const account = new Account(SERVICE, async () => auth);
    expect(await account.token(false)).toBeNull();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(await Promise.all([account.token(true), account.token(true)])).toEqual(["new", "new"]);
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it("keeps the account it has, also when it cannot be refreshed", async () => {
    const kept = client({ getSession: vi.fn(async () => session("kept")) });
    expect(await new Account(SERVICE, async () => kept).token(true)).toBe("kept");
    const offline = client({ getSession: vi.fn(async () => ({ ...none, error: new Error("offline") })) });
    expect(await new Account(SERVICE, async () => offline).token(true)).toBeNull();
    expect(offline.signInAnonymously).not.toHaveBeenCalled();
  });

  it("is no account, not an error, when its library does not load; the next time it is tried again", async () => {
    const load = vi.fn<() => Promise<AuthClient>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(client());
    const account = new Account(SERVICE, load);
    expect(await account.token(true)).toBeNull();
    expect(await account.token(true)).toBe("new");
  });

  it("reads the profile with its token, an empty one without an account, and says when it cannot", async () => {
    const answer = vi.fn(async () => Response.json({ champions: [{ champion: "pyra", vs: "players", won: 2, lost: 1 }] }));
    const has = client({ getSession: vi.fn(async () => session("kept")) });
    const profile = await new Account(SERVICE, async () => has, answer as never).profile();
    expect(profile.champions).toEqual([{ champion: "pyra", vs: "players", won: 2, lost: 1 }]);
    expect(answer).toHaveBeenCalledWith("https://x.supabase.co/rest/v1/rpc/my_profile", expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer kept" }) }));
    expect((await new Account(SERVICE, async () => client(), answer as never).profile()).recent).toEqual([]);
    await expect(new Account(SERVICE, async () => has, (async () => new Response("", { status: 500 })) as never).profile()).rejects.toThrow("500");
  });
});

describe("signing in", () => {
  /** A browser tab at `address`, with what it remembers, and the calls it makes to the database. */
  const tab = (auth: ReturnType<typeof client>, address = "https://game.test/", store: Record<string, string> = {}, name = "Ann") => {
    const state = { address, store, name };
    const rpc = vi.fn(async (url: string, init: { body: string; headers: Record<string, string> }) => {
      const fn = url.split("/").at(-1)!;
      calls.push([fn, init.headers.authorization, JSON.parse(init.body)]);
      return Response.json(fn === "offer_history" ? "CODE" : true);
    });
    const calls: unknown[] = [];
    const account = new Account(
      SERVICE,
      async () => auth,
      rpc as never,
      {
        href: () => state.address,
        clean: () => void (state.address = "https://game.test/"),
        storage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => void (store[k] = v), removeItem: (k) => void delete store[k] },
      },
      { load: () => state.name, save: (n) => void (state.name = n) },
    );
    return { account, state, calls };
  };
  const back = { redirectTo: "https://game.test/" };
  const pending = (p: object) => ({ "smash.signIn": JSON.stringify(p) });

  it("adds the sign-in to this browser's account, and signs a browser without one in", async () => {
    const guest = client({ getSession: vi.fn(async () => session("guest")) });
    const has = tab(guest, "https://game.test/r/ABCD?bloom=1");
    await has.account.signIn("google");
    expect(guest.linkIdentity).toHaveBeenCalledWith({ provider: "google", options: back });
    expect(guest.signInWithOAuth).not.toHaveBeenCalled();
    const fresh = client();
    await tab(fresh).account.signIn("discord");
    expect(fresh.signInWithOAuth).toHaveBeenCalledWith({ provider: "discord", options: back });
  });

  it("says when the way to the provider does not open, and waits for no answer then", async () => {
    const { account, state } = tab(client({ signInWithOAuth: vi.fn(async () => ({ error: new Error("off") as unknown })) }));
    await expect(account.signIn("google")).rejects.toThrow("off");
    expect(state.store).toEqual({});
  });

  it("does not sign in past an account it cannot reach now: its matches would be left behind", async () => {
    const auth = client({ getSession: vi.fn(async () => ({ ...none, error: new Error("offline") })) });
    await expect(tab(auth).account.signIn("google")).rejects.toThrow("offline");
    expect(auth.signInWithOAuth).not.toHaveBeenCalled();
    const back = tab(auth, "https://game.test/?error_code=identity_already_exists", pending({ provider: "google" }));
    expect(await back.account.finishSignIn()).toBe(false);
    expect(back.account.outcome).toBe("failed");
  });

  it("goes on to the account with the same email too", async () => {
    const auth = client({ getSession: vi.fn(async () => session("guest")) });
    const { account } = tab(auth, "https://game.test/?error_code=email_exists", pending({ provider: "discord" }));
    expect(await account.finishSignIn()).toBe(true);
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({ provider: "discord", options: back });
  });

  it("does not take away or rename a page that has opened without waiting for it", async () => {
    const auth = client({ getSession: vi.fn(async () => session("guest")) });
    const away = tab(auth, "https://game.test/?error_code=identity_already_exists", pending({ provider: "google" }));
    expect(await away.account.finishSignIn(() => true)).toBe(false);
    expect(auth.signInWithOAuth).not.toHaveBeenCalled();
    const named = client({ exchangeCodeForSession: vi.fn(async () => session("in", { ...google, user_metadata: { smash_name: "Ann" } })) });
    const late = tab(named, "https://game.test/?code=abc", pending({ provider: "google", offer: "CODE" }), "Player123");
    expect(await late.account.finishSignIn(() => true)).toBe(false);
    expect(late.state.name).toBe("Player123");
    // Signed in all the same: the guest's matches are brought along.
    expect(late.calls).toEqual([["take_history", "Bearer in", { code: "CODE" }]]);
  });

  it("finishes the sign-in it went for, and puts the player's name on the account", async () => {
    const auth = client({ getSession: vi.fn(async () => session("in", google)) });
    const { account, state } = tab(auth, "https://game.test/?code=abc", pending({ provider: "google" }));
    expect(await account.finishSignIn()).toBe(false);
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(account.outcome).toBe("done");
    expect(state).toMatchObject({ address: "https://game.test/", store: {}, name: "Ann" });
    expect(auth.updateUser).toHaveBeenCalledWith({ data: { smash_name: "Ann" } });
    expect(await account.identity()).toEqual({ signedIn: ["google"] });
  });

  it("goes on to the account the player already has, and brings this browser's matches and that account's name", async () => {
    const auth = client({ getSession: vi.fn(async () => session("guest")) });
    const there = tab(auth, "https://game.test/?error=server_error&error_code=identity_already_exists#error_code=identity_already_exists", pending({ provider: "google" }), "Player123");
    expect(await there.account.finishSignIn()).toBe(true);
    expect(there.calls).toEqual([["offer_history", "Bearer guest", {}]]);
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({ provider: "google", options: back });
    // The same tab, back again.
    vi.mocked(auth.exchangeCodeForSession).mockResolvedValue(session("mine", { ...google, user_metadata: { smash_name: "Ann", full_name: "Ann Real" } }));
    const home = tab(auth, "https://game.test/?code=xyz", there.state.store, "Player123");
    expect(await home.account.finishSignIn()).toBe(false);
    expect(home.calls).toEqual([["take_history", "Bearer mine", { code: "CODE" }]]);
    expect(home.state.name).toBe("Ann");
    expect(home.account.outcome).toBe("done");
  });

  it("does not leave a signed-in profile for another one", async () => {
    const auth = client({ getSession: vi.fn(async () => session("in", google)) });
    const { account, calls } = tab(auth, "https://game.test/#error_code=identity_already_exists", pending({ provider: "discord" }));
    expect(await account.finishSignIn()).toBe(false);
    expect([account.outcome, calls]).toEqual(["taken", []]);
  });

  it("stays a guest when the player says no at the provider, or the code is refused", async () => {
    const no = tab(client(), "https://game.test/?error=access_denied", pending({ provider: "google" }));
    await no.account.finishSignIn();
    expect(no.account.outcome).toBe("failed");
    const refused = tab(client({ exchangeCodeForSession: vi.fn(async () => ({ ...none, error: new Error("old") })) }), "https://game.test/?code=old", pending({ provider: "google" }));
    await refused.account.finishSignIn();
    expect(refused.account.outcome).toBe("failed");
  });

  it("leaves alone a page that went nowhere, and one that came back without an answer", async () => {
    const auth = client();
    const other = tab(auth, "https://game.test/?code=abc");
    await other.account.finishSignIn();
    const undone = tab(auth, "https://game.test/", pending({ provider: "google" }));
    await undone.account.finishSignIn();
    expect([other.account.outcome, undone.account.outcome, other.state.address]).toEqual([null, null, "https://game.test/?code=abc"]);
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("offers the ways to sign in that the service has on", async () => {
    const answer = async () => Response.json({ external: { google: true, discord: false, email: true } });
    expect(await new Account(SERVICE, async () => client(), answer as never).providers()).toEqual(["google"]);
    expect(await new Account(SERVICE, async () => client(), (async () => Promise.reject(new Error("offline"))) as never).providers()).toEqual([]);
  });

  it("says when signing out did not work", async () => {
    await expect(tab(client()).account.signOut()).resolves.toBeUndefined();
    await expect(tab(client({ signOut: vi.fn(async () => ({ error: new Error("offline") as unknown })) })).account.signOut()).rejects.toThrow("offline");
  });

  it("a guest's name is not sent anywhere", async () => {
    const auth = client({ getSession: vi.fn(async () => session("guest")) });
    await tab(auth).account.rememberName("Bob");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});

describe("the profile", () => {
  it("leaves out a champion this build does not have, and keeps its matches", () => {
    const p = readProfile({
      champions: [{ champion: "gone", vs: "players", won: 9, lost: 9 }, { champion: "pyra", vs: "bots", won: 1, lost: 0 }],
      recent: [{ id: "m", endedAt: "2027-01-01T00:00:00Z", arena: "gone", size: 1, vs: "players", won: null, score: [1, 2], players: [{ name: "A", champion: "gone", me: true, ally: true }] }],
    });
    expect(p.champions.map((c) => c.champion)).toEqual(["pyra"]);
    expect(p.recent[0]).toMatchObject({ arena: null, won: null, score: [1, 2], endedAt: Date.UTC(2027, 0, 1), players: [{ champion: null, me: true }] });
    expect(readProfile("nonsense")).toEqual({ champions: [], rivals: [], recent: [] });
  });

  it("counts wins against one kind of opponent, most played first", () => {
    const p = readProfile({ champions: [
      { champion: "lune", vs: "players", won: 1, lost: 1 },
      { champion: "pyra", vs: "players", won: 2, lost: 4 },
      { champion: "pyra", vs: "bots", won: 30, lost: 0 },
    ] });
    const records = recordsAgainst(p, "players");
    expect(records.map((r) => r.champion)).toEqual(["pyra", "lune"]);
    expect(total(records)).toEqual({ won: 3, lost: 5 });
    expect(winRate(total(records))).toBe(38);
    expect(winRate({ won: 0, lost: 0 })).toBeNull();
  });
});
