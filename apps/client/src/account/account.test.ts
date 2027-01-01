import { describe, expect, it, vi } from "vitest";
import { Account, accountService, type AuthClient } from "./account.ts";
import { readProfile, recordsAgainst, total, winRate } from "./profile.ts";

const SERVICE = { url: "https://x.supabase.co", key: "pub" };
const session = (access_token: string) => ({ data: { session: { access_token } }, error: null });
const none = { data: { session: null }, error: null };

const client = (over: Partial<AuthClient> = {}) => ({ getSession: vi.fn(async () => none), signInAnonymously: vi.fn(async () => session("new")), ...over });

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
    const kept = client({ getSession: vi.fn(async () => session("kept") as never) });
    expect(await new Account(SERVICE, async () => kept).token(true)).toBe("kept");
    const offline = client({ getSession: vi.fn(async () => ({ data: { session: null }, error: new Error("offline") }) as never) });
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
    const has = client({ getSession: vi.fn(async () => session("kept") as never) });
    const profile = await new Account(SERVICE, async () => has, answer as never).profile();
    expect(profile.champions).toEqual([{ champion: "pyra", vs: "players", won: 2, lost: 1 }]);
    expect(answer).toHaveBeenCalledWith("https://x.supabase.co/rest/v1/rpc/my_profile", expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer kept" }) }));
    expect((await new Account(SERVICE, async () => client(), answer as never).profile()).recent).toEqual([]);
    await expect(new Account(SERVICE, async () => has, (async () => new Response("", { status: 500 })) as never).profile()).rejects.toThrow("500");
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
