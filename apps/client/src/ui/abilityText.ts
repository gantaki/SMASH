// What a button says about itself, outside React: its cost, and its description as HTML in the classes RichText.tsx
// draws (the HUD is plain DOM, game/Hud.ts). The menu's panel and the fight's tooltip and kit sheet read the same.

import { STATUSES, exBaseOf, parseRich, rules, worksWith, type Ability, type AbilitySlot, type Champion } from "@smash/content";
import { EX_KEY_LABEL } from "./icons.ts";
import { abilityDescription, abilityDetails } from "../i18n/content.ts";
import { translationOf } from "../i18n/languages.ts";
import { lang } from "../i18n/locale.ts";
import { t } from "../i18n/t.ts";

/** What a press costs, in words ("25 energy, 10 s cooldown"), or null for a button that costs nothing worth saying. */
export function abilityCost(a: Ability): string | null {
  if (a.energyCost === rules.energy.max) return t("full energy bar");
  // An EX version always costs its quarter of the bar and runs on its button's cooldown: it says only what differs.
  const base = exBaseOf(a.id);
  const parts: string[] = [];
  if (a.energyCost && !base) parts.push(t("{{n}} energy", { n: a.energyCost }));
  if (a.cooldown >= 1 && a.cooldown !== base?.cooldown) parts.push(t("{{n}} s cooldown", { n: a.cooldown }));
  // An EX's own timer (Fanfire), beside a button's cooldown too short to say.
  if (a.exCooldown) parts.push(t("{{n}} s cooldown", { n: a.exCooldown }));
  return parts.length ? parts.join(", ") : null;
}

/**
 * What the data says better than a sentence, for the kit sheet: how fast the champion walks through the wind-up, and how
 * fast the shot flies. Read off the ability, so it never goes stale.
 */
export function abilityFacts(a: Ability): string[] {
  const out: string[] = [];
  const has = a as { castTime?: number; castMoveMultiplier?: number; speed?: number };
  if (has.castTime && has.castMoveMultiplier !== undefined && has.castMoveMultiplier < 1)
    out.push(has.castMoveMultiplier === 0 ? t("stands still in the wind-up") : t("wind-up at {{n}}% speed", { n: Math.round(has.castMoveMultiplier * 100) }));
  if (a.kind === "projectile") out.push(t("shot {{n}} m/s", { n: a.speed }));
  return out;
}

/** Mechanics use the same palette in the menu, the HUD and the kit sheet. Leave ability names neutral. */
export function mechanicTerm(text: string) {
  const name = translationOf(lang.get())?.terms[text.toLowerCase()] ?? text;
  switch (name) {
    case "Knockback":
      return { color: "#ffbf69", description: t("Pushes the target away. Strong pushes interrupt casts and can cause a wall slam.") };
    case "Wall slam":
      return { color: "#ff807b", description: t("A strong push into a hard wall briefly stuns the target. Wood gives way instead.") };
    case "Airborne":
      return { color: "#8fd3ff", description: t("In a jump, from the take-off to the landing: hits, damage and control miss you. Shots fly past.") };
    case "Immaterial":
      return { color: "#c7abff", description: t("Gone for a moment: hits, damage and control miss you. Shots pass through you.") };
    case "Unstoppable":
      return { color: STATUSES.unstoppable.color, status: "unstoppable" as const };
  }
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A description in the markup of packages/content/src/rich.ts, as HTML: the same classes as RichText.tsx. */
export function richHtml(src: string): string {
  return parseRich(src)
    .map((s) => {
      switch (s.kind) {
        case "text":
          return esc(s.text);
        case "value":
          return `<span class="rt-value ${s.tone}">${esc(s.text)}</span>`;
        case "status":
          return `<span class="rt-status" style="--sc:${STATUSES[s.status].color}">${esc(s.text)}</span>`;
        case "term": {
          const term = mechanicTerm(s.text);
          const style = term ? ` style="--sc:${term.color}"` : "";
          return `<span class="rt-term"${style}>${esc(s.text)}</span>`;
        }
      }
    })
    .join("");
}

/**
 * The names of the buttons the one in `slot` works with: for R, those that do something with what it puts on the
 * field; for one of those, R (content's links.ts, read off the data: a description never spells it out).
 */
export const worksWithNames = (c: Champion, slot: AbilitySlot): string[] => worksWith(c, slot).map((s) => c.abilities[s]!.name);

/** "Works with: Harpoon", under a description; nothing for a button linked to nothing. */
export function worksWithHtml(names: readonly string[]): string {
  if (!names.length) return "";
  return `<p class="ab-links">${esc(t("Works with:"))} ${names.map((n) => `<span class="rt-term">${esc(n)}</span>`).join(", ")}</p>`;
}

/** The lines under a description on the kit sheet: what it had no room for. */
function detailsHtml(a: Ability): string {
  const lines = abilityDetails(a).map((d) => `<li>${richHtml(d)}</li>`);
  return lines.length ? `<ul class="ks-more">${lines.join("")}</ul>` : "";
}

const costHtml = (a: Ability): string => {
  const cost = abilityCost(a);
  return cost ? `<span class="ab-cost">${cost}</span>` : "";
};

/**
 * The card over a slot the pointer rests on: the button's name, its key and cost, what it does, and under it its EX
 * version with the keys that play it.
 */
export function abilityTipHtml(a: Ability, key: string, links: readonly string[] = []): string {
  const ex = a.ex
    ? `<div class="tip-ex"><div class="tip-head"><b class="exm">EX</b><b class="ab-name">${esc(a.ex.name)}</b><kbd>${a.ex.shiftOnly ? "" : "F / "}${EX_KEY_LABEL} + ${key}</kbd>${costHtml(a.ex)}</div>` +
      `<p>${richHtml(abilityDescription(a.ex))}</p></div>`
    : "";
  return `<div class="tip-head"><b class="ab-name">${esc(a.name)}</b><kbd>${key}</kbd>${costHtml(a)}</div><p>${richHtml(abilityDescription(a))}</p>${worksWithHtml(links)}${ex}`;
}

/**
 * One row of the kit sheet (Tab): the slot's icon and key, the name, the cost, what it does, and the lines the short
 * description has no room for. A button with an EX
 * version carries both texts; the sheet shows the EX one while Shift is held (`.kit-sheet.ex-on`).
 */
export function kitRowHtml(a: Ability, key: string, icon: string, links: readonly string[] = []): string {
  const cost = (v: Ability): string => {
    const c = abilityCost(v);
    const facts = abilityFacts(v);
    return (c ? ` <span class="ab-cost">· ${c}</span>` : "") + (facts.length ? ` <span class="ks-facts">· ${esc(facts.join(" · "))}</span>` : "");
  };
  const exNote = a.ex ? ` <span class="ab-cost">· EX: ${a.ex.shiftOnly ? "" : "F / "}${EX_KEY_LABEL} + ${key}</span>` : "";
  // On the head's line, not under the text: the sheet is long as it is.
  const worksNote = links.length ? ` <span class="ks-facts">· ${esc(t("Works with:"))} ${links.map(esc).join(", ")}</span>` : "";
  const plain = `<div class="ks-base"><b class="ab-name">${esc(a.name)}</b>${cost(a)}${exNote}${worksNote}<p>${richHtml(abilityDescription(a))}</p>${detailsHtml(a)}</div>`;
  const ex = a.ex
    ? `<div class="ks-ex"><b class="exm">EX</b> <b class="ab-name">${esc(a.ex.name)}</b>${cost(a.ex)}<p>${richHtml(abilityDescription(a.ex))}</p>${detailsHtml(a.ex)}</div>`
    : "";
  return `<div class="ks-row${a.ex ? " has-ex" : ""}" style="--c:${a.color}"><div class="ks-icon">${icon}<kbd>${key}</kbd></div>${plain}${ex}</div>`;
}
