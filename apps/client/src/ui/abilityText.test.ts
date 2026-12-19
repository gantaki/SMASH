import { describe, expect, it } from "vitest";
import { STATUSES, championList, richToPlain, rules, type Ability } from "@smash/content";
import { abilityCost, abilityTipHtml, kitRowHtml, richHtml } from "./abilityText.ts";

const stripTags = (html: string): string => html.replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

describe("ability text for the fight (abilityText.ts)", () => {
  it("draws rich text in RichText.tsx's classes and reads as the plain text", () => {
    const src = "A {0.3 s} wind-up: {11 damage}, a {25%} [slow], *Knockback*.";
    const html = richHtml(src);
    expect(html).toContain('<span class="rt-value time">0.3 s</span>');
    expect(html).toContain('<span class="rt-value damage">11 damage</span>');
    expect(html).toContain(`<span class="rt-status" style="--sc:${STATUSES.slow.color}">${STATUSES.slow.label}</span>`);
    expect(html).toMatch(/class="rt-term" style="--sc:#[a-f0-9]{6}">Knockback<\/span>/);
    expect(stripTags(html)).toBe(richToPlain(src));
  });

  it("distinguishes mechanics while leaving named abilities neutral", () => {
    const html = richHtml("*Knockback* *Wall slam* *Immaterial* *Unstoppable* *Maul*");
    expect(new Set(html.match(/--sc:#[a-f0-9]{6}/g)).size).toBe(4);
    expect(html).toContain(`--sc:${STATUSES.unstoppable.color}">Unstoppable`);
    expect(html).toContain('<span class="rt-term">Maul</span>');
  });

  it("escapes what is not markup", () => {
    expect(richHtml("a <b> & c")).toBe("a &#60;b&#62; &#38; c");
  });

  it("says a cost in words", () => {
    const a = { energyCost: 0, cooldown: 0.1 } as Ability;
    expect(abilityCost(a)).toBeNull();
    expect(abilityCost({ ...a, energyCost: 25, cooldown: 10 } as Ability)).toBe("25 energy, 10 s cooldown");
    expect(abilityCost({ ...a, energyCost: rules.energy.max } as Ability)).toBe("full energy bar");
  });

  it("says of an EX only what differs from its button: never its energy, its cooldown only if it has its own", () => {
    for (const c of championList)
      for (const b of Object.values(c.abilities)) {
        if (!b?.ex) continue;
        const cost = abilityCost(b.ex) ?? "";
        expect(cost, b.ex.id).not.toContain("energy");
        if (b.ex.cooldown === b.cooldown && !b.ex.exCooldown) expect(cost, b.ex.id).toBe("");
      }
  });

  it("puts every button of every kit, and its EX, on the card and the sheet's row", () => {
    for (const c of championList) {
      for (const a of Object.values(c.abilities)) {
        if (!a) continue;
        for (const html of [abilityTipHtml(a, "Q"), kitRowHtml(a, "Q", "")]) {
          const text = stripTags(html);
          expect(text, a.id).toContain(a.name);
          expect(text, a.id).toContain(richToPlain(a.description));
          if (a.ex) {
            expect(text, a.id).toContain(a.ex.name);
            expect(text, a.id).toContain(richToPlain(a.ex.description));
            expect(text, a.id).toContain("Shift + Q");
          }
        }
      }
    }
  });
});
