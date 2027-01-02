// Headless cross-kit smoke run: `pnpm sim:smoke [seconds] [new|all|<champion>] [shard k/n]`.
// Bots play 2v2 matches in which the kits meet each other as allies and as enemies, and every match is watched for what
// no single kit's tests see: a throw, a number that is not a number, a unit left inside a holder that is gone, a state
// a champion never gets out of, and a match that does not repeat (played twice, one copy through a JSON round trip, the
// way a snapshot goes to an online guest). It also counts how often the bots used each new mechanic at all.
//
// This is NOT a balance batch: it reads no win rate and tunes nothing. Like `pnpm sim:batch` it is slow and plays whole
// bot matches, so it is run only when the user asks for one (CLAUDE.md rule 6).
//   seconds: simulated seconds a match is played for (90).
//   new: the kits of December 2026 with each other and with the older ones (default); all: every pairing of the roster;
//   a champion id: the matches of `new` that kit is in, and it with every other kit once as an ally and once as an enemy.
//   shard: `2/4` plays every fourth match starting with the second (to run several at once).
import { ARENA_IDS, playableChampions } from "@smash/content";
import { TICK_DT, createMatch, step, type MatchState, type Unit } from "@smash/sim";

const seconds = Number(process.argv[2] ?? 90);
const asked = process.argv[3] ?? "new";
const [shard, shards] = (process.argv[4] ?? "1/1").split("/").map(Number) as [number, number];

/** The kits built side by side in December 2026 (docs/OPEN_QUESTIONS.md): the ones that have met nobody in a playtest. */
const NEW = ["gulp", "trill", "wick", "feint", "fold", "latch", "haul"];
const ids = playableChampions.map((c) => c.id);
const old = ids.filter((id) => !NEW.includes(id));
/** A champion by id or by its name (ids kept the old names when champions were renamed: `tally` is Tala). */
const which = asked === "new" || asked === "all" ? asked : playableChampions.find((c) => c.id === asked || c.name.toLowerCase() === asked.toLowerCase())?.id;
if (!which) throw new Error(`Unknown champion: ${asked} (ids: ${ids.join(", ")})`);

/** The longest a champion may stay in one of these states before it counts as stuck (seconds; far above any kit's own time). */
const STUCK: Record<string, number> = { inside: 8, forced: 4, perch: 4, reel: 2, melt: 3, heave: 3, leap: 3, brace: 4, cast: 6, channel: 6, possess: 6 };
/** Events of the new mechanics: a count at or near zero means the bots never got there, so the run says nothing about it. */
const WATCHED = [
  ...["swallow", "spit", "mawBlock", "companionRide"],
  ...["encore", "domeSpawn", "companionPulse", "rewind"],
  ...["doomBurst", "doomFed", "fizzle", "rise", "circleBreak", "effigy"],
  ...["doublePop", "swap", "fakeOut", "mirrors"],
  ...["gateOpen", "wellReturn", "foldBurst", "foldMove"],
  ...["tether", "perch", "vault", "webSpin", "stick"],
  ...["heaveGrab", "heaveThrow", "slam"],
  // Every counter (rules.counter: raised in 0.1 s, stood still in): answered, broken through.
  ...["counter", "counterBroken"],
  // The Q/E/Space pass: a shield struck (Shield Wall, Wax Seal), a shot through the Pleat to the Crane's gate.
  ...["shieldBlock", "wellPass"],
  // Varga: her vein and what it feeds, a body entered and left, the bat played from inside, a pact, the rite's spheres.
  ...["vein", "veinDrip", "possessIn", "possessOut", "batBite", "batHome", "pactTurn", "sphereHome"],
];
/** Counted off other events or off the state: the Lasso's rope put on and snapped, an enemy sunk in the Bog. */
const DERIVED = ["tied", "tiedSnapped", "bogSink", "intoFoe", "intoFriend", "intoBat", "puppet"];

const problems = new Map<string, string>();
const report = (kind: string, label: string, detail: string) => {
  if (!problems.has(kind)) problems.set(kind, `${label}: ${detail}`);
};
const used: Record<string, number> = {};
const sunk = new Set<string>();

/** The first number in `v` (however deep) that is not finite, as a path; or null. */
function notFinite(v: unknown, path = ""): string | null {
  if (typeof v === "number") return Number.isFinite(v) ? null : path;
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      const bad = notFinite(x, `${path}.${k}`);
      if (bad) return bad;
    }
  }
  return null;
}

const stateOf = (u: Unit): string[] => {
  const s: string[] = [];
  if (u.inside >= 0) s.push("inside");
  if (u.forced) s.push("forced");
  if (u.kind !== "champion") return s;
  for (const k of ["perch", "reel", "melt", "heave", "leap", "brace", "cast", "channel", "possess"] as const) if (u[k]) s.push(k);
  return s;
};

function play(champions: readonly string[], arena: (typeof ARENA_IDS)[number], seed: number): void {
  const label = `${champions.join(" ")} @${arena} #${seed}`;
  const make = (): MatchState => createMatch({ seed, mode: "duel", arena, players: champions.map((champion) => ({ champion, controller: "bot" as const, difficulty: "hard" as const })) });
  const a = make();
  let b = make();
  const held = new Map<string, number>();
  const ticks = Math.round(seconds / TICK_DT);
  try {
    for (let t = 0; t < ticks && a.phase !== "matchEnd"; t++) {
      for (const e of step(a, [])) {
        if (WATCHED.includes(e.t)) used[e.t] = (used[e.t] ?? 0) + 1;
        if (e.t === "status" && e.status === "tied") used.tied = (used.tied ?? 0) + 1;
        if (e.t === "status" && e.status === "puppet") used.puppet = (used.puppet ?? 0) + 1;
        if (e.t === "possessIn") {
          const host = a.units.find((u) => u.id === e.host);
          const into = host?.kind === "companion" ? "intoBat" : host?.team === a.units.find((u) => u.id === e.unit)?.team ? "intoFriend" : "intoFoe";
          used[into] = (used[into] ?? 0) + 1;
        }
        if (e.t === "statusEnd" && e.status === "tied" && e.reason === "snapped") used.tiedSnapped = (used.tiedSnapped ?? 0) + 1;
      }
      for (const z of a.zones) for (const id of z.sunk) sunk.add(`${seed}.${arena}.${z.id}.${id}`);
      step(b, []);
      // Half way, the second copy goes through what a snapshot goes through.
      if (t === Math.round(ticks / 2)) b = JSON.parse(JSON.stringify(b)) as MatchState;
      for (const u of a.units) {
        if (u.inside >= 0) {
          const holder = a.units.find((h) => h.id === u.inside);
          if (!holder || holder.dead) report(`inside a ${holder ? "dead" : "missing"} holder (${u.kind === "champion" ? u.champion : u.def})`, label, `unit ${u.id} at tick ${a.tick}`);
        }
        // Inside by its own lunge and inside at all are the same thing, and a bat is played only by who is in it.
        if (u.kind === "champion" && u.possess?.phase === "in" && u.inside < 0 && !u.dead) report(`possesses nobody (${u.champion})`, label, `unit ${u.id} at tick ${a.tick}`);
        if (u.kind === "companion" && u.mode === "ridden" && !u.dead && !a.units.some((h) => h.inside === u.id)) report(`ridden by nobody (${u.def})`, label, `unit ${u.id} at tick ${a.tick}`);
        const now = stateOf(u);
        for (const k of Object.keys(STUCK)) {
          const key = `${u.id}.${k}`;
          const time = now.includes(k) && !u.dead && a.phase === "fight" ? (held.get(key) ?? 0) + TICK_DT : 0;
          held.set(key, time);
          if (time > STUCK[k]!) report(`stuck in ${k} (${u.kind === "champion" ? u.champion : u.def})`, label, `unit ${u.id}, ${time.toFixed(1)} s at tick ${a.tick}`);
        }
      }
      if (t % 20 === 0) {
        const bad = notFinite(a.units, "units") ?? notFinite(a.projectiles, "projectiles") ?? notFinite(a.orb, "orb");
        if (bad) report(`not a number: ${bad.replace(/\.\d+\./, ".N.")}`, label, `${bad} at tick ${a.tick}`);
      }
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) report("does not repeat through a snapshot", label, "the same match played twice, one copy through a JSON round trip, ended differently");
  } catch (e) {
    const where = (e as Error).stack?.split("\n").slice(0, 3).join(" | ") ?? String(e);
    report(`throw: ${where.slice(0, 160)}`, label, where);
  }
}

/** The matches of the run: four champions each, slots 0 and 2 against 1 and 3. */
const matches: string[][] = [];
const pool = which === "all" ? ids : NEW;
// Every pair of the pool once as allies and once as enemies, the other two places filled in turn from the rest of it.
for (let i = 0; i < pool.length; i++) {
  for (let j = i + 1; j < pool.length; j++) {
    const rest = pool.filter((_, k) => k !== i && k !== j);
    const x = rest[(i + j) % rest.length]!;
    const y = rest[(i + j + 1 + Math.floor(rest.length / 2)) % rest.length]!;
    matches.push([pool[i]!, x, pool[j]!, y], [pool[i]!, pool[j]!, x, y]);
  }
}
// Each kit of the pool beside and against the older ones, and its mirror.
if (which !== "all") {
  for (const [n, c] of NEW.entries()) {
    for (let k = 0; k < old.length; k++) matches.push([c, old[k]!, old[(k + 1 + n) % old.length]!, old[(k + 3 + n) % old.length]!]);
    matches.push([c, c, c, c]);
  }
}
// One kit asked for: with every other once as an ally and once as an enemy, and its mirror.
if (which !== "new" && which !== "all") {
  const others = ids.filter((id) => id !== which);
  for (const [n, o] of others.entries()) {
    const x = others[(n + 5) % others.length]!;
    const y = others[(n + 11) % others.length]!;
    matches.push([which, o, x, y], [which, x, o, y]);
  }
  matches.push([which, which, which, which]);
}
const mine = matches.filter((m, i) => i % shards === shard - 1 && (which === "new" || which === "all" || m.includes(which)));

const started = Date.now();
mine.forEach((m, i) => play(m, ARENA_IDS[i % ARENA_IDS.length]!, 1 + i * shards + shard));
console.log(`${mine.length} matches of ${seconds} s (shard ${shard}/${shards}, ${Math.round((Date.now() - started) / 1000)} s of wall time)`);
used.bogSink = sunk.size;
console.log(`mechanics used: ${[...WATCHED, ...DERIVED].map((t) => `${t} ${used[t] ?? 0}`).join(", ")}`);
console.log(`problems: ${problems.size}`);
for (const [kind, first] of problems) console.log(` - ${kind}\n     first: ${first}`);
