// The training range's kit table: every number in a champion's kit (its stats, each button, its EX, its companion),
// changed live while you play, to try a balance change before writing it into packages/content.
//
// A dev tool that bends a rule on purpose: it writes into the content objects themselves, in this browser tab, because
// the sim reads its numbers straight from them (getChampion) and there is no per-match copy of a kit to hand it. That
// is safe only where the sim runs here and nowhere else, so the patch is laid on for the offline training range alone:
// every other match (Game's constructor) puts the content back as it was loaded first. The server is another process
// and never sees it.

import { ABILITY_SLOTS, getChampion, playableChampions, type AbilitySlot } from "@smash/content";

/** Changed numbers: champion id → path in its data ("abilities.primary.onHit.damage") → the value to play with. */
export type KitPatch = Record<string, Record<string, number>>;

export interface KitField {
  /** Path from the champion object, as written in the copied changes. */
  path: string;
  /** The path within its group, with a status's id in place of its index ("onHit · slow · duration"). */
  label: string;
  /** The value in content, as loaded. */
  base: number;
  /** The arrow keys' step, from the value's own precision. */
  step: number;
  /** Set when the number is another button's, shared by reference in content: its key ("LMB"). The path is that one's. */
  sharedWith?: string;
}

export interface KitGroup {
  /** "Stats", "LMB · Fire Bolt", "Space EX · Flash Fire", "Wisp (companion)". */
  title: string;
  fields: KitField[];
}

/** What is not balance: looks, sounds, the bot's heuristics, where a companion trails behind. */
const SKIP = new Set(["visual", "vfx", "sfx", "bot", "follow", "particles", "ex"]);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null;

/** Every number under `node`, keyed by its path relative to it ("onHit.status.0.duration"). */
function numbers(node: unknown, prefix = "", out = new Map<string, number>()): Map<string, number> {
  if (!isObj(node)) return out;
  for (const [k, v] of Object.entries(node)) {
    if (SKIP.has(k)) continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "number") out.set(path, v);
    else if (isObj(v)) numbers(v, path, out);
  }
  return out;
}

const get = (root: unknown, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), root);

function set(root: unknown, path: string, value: number): void {
  const keys = path.split(".");
  const last = keys.pop()!;
  const parent = get(root, keys.join("."));
  if (isObj(parent) && typeof parent[last] === "number") parent[last] = value;
}

/** A readable label: array indexes of statuses become their ids. */
function labelOf(root: unknown, rel: string, relRoot: string): string {
  const keys = rel.split(".");
  const parts: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    if (/^\d+$/.test(k)) {
      const el = get(root, [relRoot, ...keys.slice(0, i + 1)].filter(Boolean).join("."));
      parts.push(isObj(el) && typeof el.id === "string" ? el.id : `[${k}]`);
    } else parts.push(k);
  }
  return parts.join(" · ");
}

function stepOf(v: number): number {
  if (Number.isInteger(v)) return Math.abs(v) >= 20 ? 1 : 0.5;
  const decimals = Math.min(3, (String(v).split(".")[1] ?? "").length);
  return 10 ** -decimals;
}

/** Numbers that sit in an object another path reaches first (one kit reusing another button's onHit): path → that path. */
function aliasesOf(c: unknown): Map<string, string> {
  const first = new Map<object, string>();
  const out = new Map<string, string>();
  const walk = (node: unknown, path: string) => {
    if (!isObj(node)) return;
    const seen = first.get(node);
    if (seen !== undefined) {
      for (const rel of numbers(node).keys()) out.set(`${path}.${rel}`, `${seen}.${rel}`);
      return;
    }
    first.set(node, path);
    for (const [k, v] of Object.entries(node)) if (!SKIP.has(k)) walk(v, path ? `${path}.${k}` : k);
  };
  walk(c, "");
  return out;
}

const SLOT_KEYS: Record<AbilitySlot, string> = { primary: "LMB", secondary: "RMB", mobility: "Space", q: "Q", e: "E", companion: "R", ultimate: "X" };

/** Each champion's numbers as loaded, before any patch: what a restore writes back. */
const pristine = new Map<string, Map<string, number>>();
for (const c of playableChampions) pristine.set(c.id, numbers(c));
/** The EX numbers that are the base's own (inherited, not changed by the EX): a change to the base carries over. */
const inherited = new Map<string, Map<string, string>>();
for (const c of playableChampions) {
  const m = new Map<string, string>();
  for (const slot of ABILITY_SLOTS) {
    const a = c.abilities[slot];
    if (!a?.ex) continue;
    const base = numbers(a);
    for (const [rel, v] of numbers(a.ex)) if (base.get(rel) === v) m.set(`abilities.${slot}.${rel}`, `abilities.${slot}.ex.${rel}`);
  }
  inherited.set(c.id, m);
}
// The EX's numbers are not walked by `numbers` (it skips "ex"), so they are added to the snapshot by hand.
for (const c of playableChampions) {
  const snap = pristine.get(c.id)!;
  for (const slot of ABILITY_SLOTS) {
    const ex = c.abilities[slot]?.ex;
    if (ex) for (const [rel, v] of numbers(ex)) snap.set(`abilities.${slot}.ex.${rel}`, v);
  }
}

/** The table of a champion's kit, grouped by button, in the order of the action bar. */
export function kitGroups(championId: string): KitGroup[] {
  const c = getChampion(championId);
  const snap = pristine.get(championId);
  if (!snap) return [];
  const aliases = aliasesOf(c);
  const field = (path: string, rel: string, relRoot: string): KitField => {
    const shared = aliases.get(path);
    const slot = shared?.split(".")[1] as AbilitySlot | undefined;
    return {
      path: shared ?? path,
      label: labelOf(c, rel, relRoot),
      base: snap.get(path)!,
      step: stepOf(snap.get(path)!),
      ...(shared ? { sharedWith: (slot && SLOT_KEYS[slot]) ?? shared } : {}),
    };
  };
  const groups: KitGroup[] = [{ title: "Stats", fields: [...numbers(c.stats).keys()].map((rel) => field(`stats.${rel}`, rel, "stats")) }];
  for (const slot of ABILITY_SLOTS) {
    const a = c.abilities[slot];
    if (!a) continue;
    const root = `abilities.${slot}`;
    groups.push({ title: `${SLOT_KEYS[slot]} · ${a.name}`, fields: [...numbers(a).keys()].map((rel) => field(`${root}.${rel}`, rel, root)) });
    if (a.ex) {
      // Only what the EX changes or adds: the rest follows the base.
      const own = [...numbers(a.ex).keys()].filter((rel) => !inherited.get(championId)!.has(`${root}.${rel}`));
      groups.push({ title: `${SLOT_KEYS[slot]} EX · ${a.ex.name}`, fields: own.map((rel) => field(`${root}.ex.${rel}`, rel, `${root}.ex`)) });
    }
  }
  if (c.companion) {
    groups.push({ title: `${c.companion.name} (companion)`, fields: [...numbers(c.companion).keys()].map((rel) => field(`companion.${rel}`, rel, "companion")) });
  }
  return groups.filter((g) => g.fields.length > 0);
}

/**
 * Puts every kit back as loaded, then lays `patch` over it. A base number the EX inherits carries over to the EX.
 * `applyKitPatch({})` is the restore.
 */
export function applyKitPatch(patch: KitPatch): void {
  for (const [id, snap] of pristine) {
    const c = getChampion(id);
    for (const [path, v] of snap) set(c, path, v);
  }
  for (const [id, changes] of Object.entries(patch)) {
    const snap = pristine.get(id);
    if (!snap) continue;
    const c = getChampion(id);
    const carry = inherited.get(id)!;
    for (const [path, v] of Object.entries(changes)) {
      if (!snap.has(path) || !Number.isFinite(v)) continue;
      set(c, path, v);
      const exPath = carry.get(path);
      if (exPath && !(exPath in changes)) set(c, exPath, v);
    }
  }
}

/** The patch without the entries that equal the loaded value (the patch may hold a value typed back by hand). */
export function kitChanges(patch: KitPatch): KitPatch {
  const out: KitPatch = {};
  for (const [id, changes] of Object.entries(patch)) {
    const snap = pristine.get(id);
    const kept = Object.entries(changes).filter(([path, v]) => snap?.has(path) && Math.abs(v - snap.get(path)!) > 1e-9);
    if (kept.length) out[id] = Object.fromEntries(kept);
  }
  return out;
}

/** The changes as the panel copies them: "abilities.primary.onHit.damage": "11 → 13". */
export function kitChangesText(patch: KitPatch): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const [id, changes] of Object.entries(kitChanges(patch))) {
    const snap = pristine.get(id)!;
    out[id] = Object.fromEntries(Object.entries(changes).map(([path, v]) => [path, `${snap.get(path)} → ${v}`]));
  }
  return out;
}
