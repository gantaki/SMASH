// What changed in the match state since the last snapshot, down to the field of a unit: most of a unit (its champion,
// team, radius, cooldowns at zero) stays put from one snapshot to the next, so sending only what moved is a quarter of
// sending whole top-level fields.
//
// A node is one of: `{ r }` the value replaced whole, `{ o }` an object whose own fields changed (by key), `{ a }` an
// array of the same length whose items changed (by index). An object is patched only when its defined keys are the
// same, in the same order: otherwise it is replaced, so the guest's objects keep the host's key order and iterate in
// the host's order (the sim must decide alike on both). An array whose length changed is replaced.

export type PatchNode = { r: unknown } | { o: Record<string, PatchNode> } | { a: Record<number, PatchNode> };
/** By top-level field of the state. */
export type StatePatch = Record<string, PatchNode>;

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const definedKeys = (o: Record<string, unknown>): string[] => Object.keys(o).filter((k) => o[k] !== undefined);

function sameKeys(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The node that turns `prev` into `next`, or undefined when they are equal. It may hold references into `next`. */
export function diffValue(prev: unknown, next: unknown): PatchNode | undefined {
  if (prev === next) return undefined;
  if (typeof prev === "number" && typeof next === "number" && Number.isNaN(prev) && Number.isNaN(next)) return undefined;
  if (Array.isArray(prev) && Array.isArray(next)) {
    if (prev.length !== next.length) return { r: next };
    let a: Record<number, PatchNode> | null = null;
    for (let i = 0; i < next.length; i++) {
      const d = diffValue(prev[i], next[i]);
      if (d) (a ??= {})[i] = d;
    }
    return a ? { a } : undefined;
  }
  if (isPlainObject(prev) && isPlainObject(next)) {
    const keys = definedKeys(next);
    if (!sameKeys(definedKeys(prev), keys)) return { r: next };
    let o: Record<string, PatchNode> | null = null;
    for (const k of keys) {
      const d = diffValue(prev[k], next[k]);
      if (d) (o ??= {})[k] = d;
    }
    return o ? { o } : undefined;
  }
  return { r: next };
}

/** The value `node` makes of `prev`, built anew along the changed path: `prev` itself is left as it was. */
export function applyNode(prev: unknown, node: PatchNode): unknown {
  if ("o" in node && isPlainObject(prev)) {
    const out: Record<string, unknown> = { ...prev };
    for (const [k, sub] of Object.entries(node.o)) out[k] = applyNode(prev[k], sub);
    return out;
  }
  if ("a" in node && Array.isArray(prev)) {
    const out = prev.slice();
    for (const [i, sub] of Object.entries(node.a)) out[Number(i)] = applyNode(prev[Number(i)], sub);
    return out;
  }
  // `{ r: undefined }` arrives as `{}` once it has been through JSON: an array item that became undefined, which JSON
  // writes as null.
  return "r" in node ? node.r : null;
}

/** The fields of `next` (all but `skip`) that differ from `prev`, as nodes. */
export function diffState(prev: object, next: object, skip: ReadonlySet<string>): StatePatch {
  const out: StatePatch = {};
  const before = prev as Record<string, unknown>;
  for (const [key, value] of Object.entries(next)) {
    if (skip.has(key)) continue;
    const d = diffValue(before[key], value);
    if (d) out[key] = d;
  }
  return out;
}

export function applyStatePatch<T extends object>(prev: T, patch: StatePatch): T {
  const out: Record<string, unknown> = { ...(prev as Record<string, unknown>) };
  for (const [key, node] of Object.entries(patch)) out[key] = applyNode(out[key], node);
  return out as T;
}
