// The database's side of the match history (ADR 0068): the migrations, run on a Postgres of their own (PGlite), with
// Supabase's roles and auth schema stood in for. Who may do what, a match written once, and what a profile reads.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const MIGRATIONS = join(import.meta.dirname, "..", "supabase", "migrations");
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, is_anonymous boolean not null default false);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  -- As on a project where new tables are exposed by default: the migration has to close them itself.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANN, BOB, CAT] = [id(1), id(2), id(3)];

interface P { name: string; account?: string; team: 0 | 1; champion: string; won: boolean | null; bot?: boolean; left?: boolean }
const match = (players: P[], over: object = {}) => ({
  arena: "classic", teamSize: players.length / 2, vs: "players", difficulty: null, quick: false, finished: true, winner: 0, score: [3, 1], seconds: 200, ...over,
  players: players.map((p, slot) => ({ slot, account: null, bot: false, left: false, stats: { damage: 10 }, ...p })),
});
const duel = (won: boolean, name = "Ann", champion = "pyra") =>
  match([{ name, account: ANN, team: 0, champion, won }, { name: "Bob", account: BOB, team: 1, champion: "grakk", won: !won }], { winner: won ? 0 : 1, score: won ? [3, 1] : [2, 3] });

interface Profile {
  champions: object[];
  rivals: object[];
  recent: { id: string; score: number[]; won: boolean | null; players: object[] }[];
}

describe("the match history's database", () => {
  let db: PGlite;
  const as = async <T>(role: string, sub: string, sql: string, params: unknown[] = []): Promise<T[]> => {
    await db.exec(`select set_config('request.sub', '${sub}', false); set role ${role};`);
    try {
      return (await db.query<T>(sql, params)).rows;
    } finally {
      await db.exec("reset role;");
    }
  };
  let next = 100;
  const record = (m: object, mid = id(next++)) => as("service_role", "", "select public.record_match($1, $2)", [mid, m]);
  const profile = async (who: string) => (await as<{ p: Profile }>("authenticated", who, "select public.my_profile() as p"))[0]!.p;

  // One database for the file (starting one takes a second), emptied before each test.
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE);
    for (const file of readdirSync(MIGRATIONS).sort()) await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  });

  beforeEach(async () => {
    await db.exec("truncate auth.users, public.matches cascade");
    await db.query("insert into auth.users values ($1), ($2), ($3)", [ANN, BOB, CAT]);
  });

  it("a player with no matches has an empty profile", async () => {
    expect(await profile(ANN)).toEqual({ champions: [], rivals: [], recent: [] });
  });

  it("reads a match from its own side", async () => {
    await record(duel(true));
    const [ann, bob] = [await profile(ANN), await profile(BOB)];
    expect(ann.champions).toEqual([{ champion: "pyra", vs: "players", won: 1, lost: 0 }]);
    expect(ann.rivals).toEqual([{ name: "Bob", beat: 1, lostTo: 0, wonWith: 0, lostWith: 0 }]);
    expect(ann.recent[0]).toMatchObject({ arena: "classic", size: 1, vs: "players", score: [3, 1], won: true, left: false, champion: "pyra" });
    expect(ann.recent[0]!.players).toEqual([
      { name: "Ann", champion: "pyra", bot: false, left: false, me: true, ally: true },
      { name: "Bob", champion: "grakk", bot: false, left: false, me: false, ally: false },
    ]);
    expect(bob.recent[0]).toMatchObject({ score: [1, 3], won: false, champion: "grakk" });
    expect(bob.rivals).toEqual([{ name: "Ann", beat: 0, lostTo: 1, wonWith: 0, lostWith: 0 }]);
    expect((await profile(CAT)).recent).toEqual([]);
  });

  it("keeps a match sent twice once", async () => {
    await record(duel(true), id(50));
    await record(duel(true), id(50));
    expect((await profile(ANN)).champions).toEqual([{ champion: "pyra", vs: "players", won: 1, lost: 0 }]);
  });

  it("counts by champion and by opponents, with and against each player, under their last name", async () => {
    await record(duel(true));
    await record(duel(false, "Anna", "lune"));
    await record(duel(true, "Anna"));
    await record(match([
      { name: "Anna", account: ANN, team: 0, champion: "pyra", won: false },
      { name: "Cat", team: 1, champion: "lune", won: true, account: CAT },
      { name: "Bob", account: BOB, team: 0, champion: "grakk", won: false },
      { name: "Guest", team: 1, champion: "krom", won: true },
    ], { winner: 1 }));
    await record(match([{ name: "Anna", account: ANN, team: 0, champion: "pyra", won: true }, { name: "", bot: true, team: 1, champion: "krom", won: false }], { vs: "bots", difficulty: "hard" }));
    await db.exec("update public.matches m set ended_at = now() - make_interval(days => (200 - right(m.id::text, 3)::int))");
    const ann = await profile(ANN);
    expect(ann.champions).toEqual([
      { champion: "pyra", vs: "players", won: 2, lost: 1 },
      { champion: "lune", vs: "players", won: 0, lost: 1 },
      { champion: "pyra", vs: "bots", won: 1, lost: 0 },
    ]);
    expect(ann.rivals).toEqual([
      { name: "Bob", beat: 2, lostTo: 1, wonWith: 0, lostWith: 1 },
      { name: "Cat", beat: 0, lostTo: 1, wonWith: 0, lostWith: 0 },
    ]);
    expect((await profile(BOB)).rivals[0]).toMatchObject({ name: "Anna", beat: 1, lostTo: 2, wonWith: 0, lostWith: 1 });
    expect(ann.recent).toHaveLength(5);
  });

  it("a match neither won nor lost is listed and not counted", async () => {
    await record(match([
      { name: "Ann", account: ANN, team: 0, champion: "pyra", won: null },
      { name: "C", team: 1, champion: "krom", won: true },
      { name: "Bob", account: BOB, team: 0, champion: "grakk", won: false, left: true },
      { name: "D", team: 1, champion: "lune", won: true },
    ], { finished: false, winner: 1 }));
    const ann = await profile(ANN);
    expect([ann.champions, ann.rivals]).toEqual([[], []]);
    expect(ann.recent[0]).toMatchObject({ won: null, finished: false });
  });

  it("an account deleted leaves the match to the others, and one deleted before the end does not lose it", async () => {
    await record(duel(true));
    await db.query("delete from auth.users where id = $1", [BOB]);
    await record(duel(true));
    const ann = await profile(ANN);
    expect(ann.recent.map((m) => m.players.length)).toEqual([2, 2]);
    expect(ann.rivals).toEqual([]);
  });

  describe("signing in to an account one already has", () => {
    const offer = async (who: string) => (await as<{ c: string }>("authenticated", who, "select public.offer_history() as c"))[0]!.c;
    const take = async (who: string, code: string) => (await as<{ t: boolean }>("authenticated", who, "select public.take_history($1) as t", [code]))[0]!.t;
    beforeEach(() => db.query("update auth.users set is_anonymous = true where id = $1", [ANN]));

    it("brings the guest's matches, once, and the guest goes", async () => {
      await record(duel(true));
      const code = await offer(ANN);
      expect(await take(CAT, code)).toBe(true);
      expect((await profile(CAT)).champions).toEqual([{ champion: "pyra", vs: "players", won: 1, lost: 0 }]);
      expect((await profile(BOB)).rivals).toHaveLength(1);
      expect((await db.query("select 1 from auth.users where id = $1", [ANN])).rows).toEqual([]);
      expect(await take(BOB, code)).toBe(false);
    });

    it("keeps one seat in a match the two played in together", async () => {
      await record(duel(true));
      await take(BOB, await offer(ANN));
      const bob = await profile(BOB);
      expect(bob.champions).toEqual([{ champion: "grakk", vs: "players", won: 0, lost: 1 }]);
      expect(bob.rivals).toEqual([]);
    });

    it("only a guest gives its history away, and only by its last code, for a while", async () => {
      await record(duel(true));
      await expect(offer(BOB)).rejects.toThrow(/only an anonymous account/);
      const old = await offer(ANN);
      const code = await offer(ANN);
      expect(await take(CAT, old)).toBe(false);
      expect(await take(ANN, code)).toBe(false);
      await db.exec("update public.history_offers set made_at = now() - interval '16 minutes'");
      expect(await take(CAT, code)).toBe(false);
      expect((await profile(ANN)).recent).toHaveLength(1);
      await expect(as("authenticated", CAT, "select * from public.history_offers")).rejects.toThrow(/permission denied/);
      await expect(as("anon", "", "select public.take_history($1)", [code])).rejects.toThrow(/permission denied/);
    });
  });

  it("sums what an account played of each champion, without the matches it left, for the server alone", async () => {
    await record(duel(true));
    await record(duel(false));
    await record(match([{ name: "Ann", account: ANN, team: 0, champion: "pyra", won: true }, { name: "", bot: true, team: 1, champion: "krom", won: false }], { vs: "bots", score: [3, 0] }));
    await record(match([{ name: "Ann", account: ANN, team: 0, champion: "pyra", won: false, left: true }, { name: "Bob", account: BOB, team: 1, champion: "grakk", won: true }], { finished: false, winner: 1, score: [1, 1] }));
    const played = async (who: string) => (await as<{ p: object[] }>("service_role", "", "select public.champions_played($1) as p", [who]))[0]!.p;
    expect(await played(ANN)).toHaveLength(2);
    expect(await played(ANN)).toEqual(expect.arrayContaining([{ champion: "pyra", vs: "players", rounds: 9, wins: 1 }, { champion: "pyra", vs: "bots", rounds: 3, wins: 1 }]));
    expect(await played(BOB)).toEqual([{ champion: "grakk", vs: "players", rounds: 11, wins: 2 }]);
    expect(await played(CAT)).toEqual([]);
    await expect(as("authenticated", ANN, "select public.champions_played($1)", [BOB])).rejects.toThrow(/permission denied/);
  });

  it("sums what every account played, under its last name, for the server alone", async () => {
    await record(duel(true));
    await record(duel(false, "Anna", "lune"));
    await record(match([{ name: "Cat", account: CAT, team: 0, champion: "pyra", won: false, left: true }, { name: "Guest", team: 1, champion: "krom", won: true }], { finished: false }));
    await db.exec("update public.matches m set ended_at = now() - make_interval(days => (900 - right(m.id::text, 3)::int))");
    const all = (await as<{ p: { account: string; name: string; played: object[] }[] }>("service_role", "", "select public.everyone_played() as p"))[0]!.p;
    // Cat left the only match they played: nothing to show.
    expect(all.map((a) => [a.account, a.name]).sort()).toEqual([[ANN, "Anna"], [BOB, "Bob"]]);
    expect(all.find((a) => a.account === ANN)!.played).toEqual(expect.arrayContaining([{ champion: "pyra", vs: "players", rounds: 4, wins: 1 }, { champion: "lune", vs: "players", rounds: 5, wins: 0 }]));
    expect(all.find((a) => a.account === BOB)!.played).toEqual([{ champion: "grakk", vs: "players", rounds: 9, wins: 1 }]);
    for (const role of ["anon", "authenticated"]) await expect(as(role, ANN, "select public.everyone_played()")).rejects.toThrow(/permission denied/);
  });

  it("players write nothing, and read nothing but their own profile", async () => {
    await record(duel(true));
    for (const role of ["anon", "authenticated"]) {
      await expect(as(role, ANN, "select * from public.matches")).rejects.toThrow(/permission denied/);
      await expect(as(role, ANN, "select * from public.match_players")).rejects.toThrow(/permission denied/);
      await expect(as(role, ANN, "select public.record_match($1, $2)", [id(9), duel(true)])).rejects.toThrow(/permission denied/);
    }
    await expect(as("anon", ANN, "select public.my_profile()")).rejects.toThrow(/permission denied/);
  });
});
