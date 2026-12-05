// The layers of a dock button (styles.css, `.slot`): every part laid over a slot names one of the slot's layers in
// its z-index, so a part added later cannot cover the key by its place in the markup or by a number of its own.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule of the sheet, media queries opened up: its selectors and its body. */
function rules(text: string): { selectors: string[]; body: string }[] {
  const out: { selectors: string[]; body: string }[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const head = m[1]!.replace(/@media[^{]*$/, "").trim();
    // The head of a rule nested in a media query starts after the query's own brace.
    const selectors = head.split(",").map((sel) => sel.trim().split("{").pop()!.trim()).filter(Boolean);
    out.push({ selectors, body: m[2]! });
  }
  return out;
}

const all = rules(css);
/** The slot's own layers, in order, as `.slot` declares them. */
const slotRule = all.find((r) => r.selectors.includes(".slot") && /--z-/.test(r.body))!;
const LAYERS = [...slotRule.body.matchAll(/--z-([a-z]+):\s*(\d+)/g)].map((m) => ({ name: m[1]!, z: Number(m[2]) }));

/** A part of a slot itself: `.slot img`, `.slot .cdv`, `.slot.blocked::before`, not a part of a part (`.slot .burst i`). */
const PART = /^\.slot(?:\.[\w-]+)*(?:::(?:before|after)| (?:\.[\w-]+|[a-z]+)(?:\.[\w-]+)*)$/;

describe("the layers of a dock button", () => {
  it("are declared on the slot, in order, and the slot keeps them to itself", () => {
    expect(LAYERS.map((l) => l.name)).toEqual(["art", "light", "veil", "ring", "count", "label"]);
    expect(LAYERS.map((l) => l.z)).toEqual(LAYERS.map((_, i) => i));
    expect(slotRule.body).toMatch(/isolation:\s*isolate/);
  });

  it("every part placed over a slot names one of them, never a number", () => {
    // A part's rules may be split (a shared rule places it, its own names its layer): read them together.
    const placed = new Set(all.filter((r) => /position:\s*absolute/.test(r.body)).flatMap((r) => r.selectors.filter((sel) => PART.test(sel))));
    expect(placed.size).toBeGreaterThan(5);
    for (const sel of placed) {
      const z = all.filter((r) => r.selectors.includes(sel)).map((r) => /z-index:\s*([^;]+);/.exec(r.body)?.[1]?.trim()).find(Boolean);
      expect(z, sel).toMatch(new RegExp(`^var\\(--z-(${LAYERS.map((l) => l.name).join("|")})\\)$`));
    }
    // And no rule of a part sets a number of its own somewhere else (a hover, a state).
    for (const r of all) if (r.selectors.some((sel) => PART.test(sel)) && /z-index/.test(r.body)) expect(r.body, r.selectors.join(", ")).toMatch(/z-index:\s*var\(--z-/);
  });

  it("the key, the energy plates and the EX mark are on top, and nothing else is", () => {
    const layerOf = (sel: string) => /z-index:\s*var\(--z-([a-z]+)\)/.exec(all.find((r) => r.selectors.includes(sel) && /z-index/.test(r.body))?.body ?? "")?.[1];
    for (const sel of [".slot kbd", ".slot .cost", ".slot .exm"]) expect(layerOf(sel), sel).toBe("label");
    const top = all.filter((r) => /z-index:\s*var\(--z-label\)/.test(r.body)).flatMap((r) => r.selectors);
    expect(top.sort()).toEqual([".slot .cost", ".slot .exm", ".slot kbd"]);
  });
});
