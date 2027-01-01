// What a button says about itself, outside React: its cost, and its description as HTML in the classes RichText.tsx
// draws (the HUD is plain DOM, game/Hud.ts). The menu's panel, its kit sheet (KitSheet.tsx) and the fight's card over a slot read the same.

import { STATUSES, exBaseOf, parseRich, rules, worksWith, type Ability, type AbilitySlot, type Champion } from "@smash/content";
import { DETAILS_KEY_LABEL, EX_KEY_LABEL } from "./icons.ts";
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
 * What the data says better than a sentence, for the details: how fast the champion walks through the wind-up, and how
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

/** What a description had no room for, drawn while Alt is held: the facts of the data, then the lines, a rule each. */
function detailsHtml(a: Ability): string {
  const facts = abilityFacts(a);
  const lines = abilityDetails(a).map((d) => `<li>${richHtml(d)}</li>`);
  if (!facts.length && !lines.length) return "";
  return `<div class="tip-full">${facts.length ? `<p class="ks-facts">${esc(facts.join(" · "))}</p>` : ""}${lines.length ? `<ul class="ks-more">${lines.join("")}</ul>` : ""}</div>`;
}

const costHtml = (a: Ability): string => {
  const cost = abilityCost(a);
  return cost ? `<span class="ab-cost">${cost}</span>` : "";
};

/**
 * The card over a slot the pointer rests on: the button's name, its key and cost, what it does, and under it its EX
 * version with the keys that play it. The details of both are in it, shown while Alt is held (`.tip.full`, Hud.ts); the
 * note at its foot says so, for as long as they are not.
 */
export function abilityTipHtml(a: Ability, key: string, links: readonly string[] = []): string {
  const ex = a.ex
    ? `<div class="tip-ex"><div class="tip-head"><b class="exm">EX</b><b class="ab-name">${esc(a.ex.name)}</b><kbd>${a.ex.shiftOnly ? "" : "F / "}${EX_KEY_LABEL} + ${key}</kbd>${costHtml(a.ex)}</div>` +
      `<p>${richHtml(abilityDescription(a.ex))}</p>${detailsHtml(a.ex)}</div>`
    : "";
  const details = detailsHtml(a);
  const more = details || (a.ex && detailsHtml(a.ex)) ? `<p class="tip-more"><kbd>${DETAILS_KEY_LABEL}</kbd> ${esc(t("more"))}</p>` : "";
  return `<div class="tip-head"><b class="ab-name">${esc(a.name)}</b><kbd>${key}</kbd>${costHtml(a)}</div><p>${richHtml(abilityDescription(a))}</p>${details}${worksWithHtml(links)}${ex}${more}`;
}
