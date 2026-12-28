// How a Russian description says the game's terms and words (docs/WRITING.md "Russian"). i18n.test.ts reads a
// translated description through these: a term in Russian stands for the English term it translates, so the test can
// hold the translation to the same terms as the English. A Russian word is declined to fit its sentence, so a term has
// several forms; a new form goes in here (a companion's, in its champion's file: ChampionText.terms).

import type { ShoveWord } from "@smash/content";

/**
 * The mechanics, said in Russian: every form a description may use, lower case, each standing for its English term.
 * An English term listed here is never left in English in a Russian description.
 */
export const RU_TERMS: Readonly<Record<string, string>> = {
  отбрасывание: "Knockback",
  отбрасывания: "Knockback",
  отбрасыванию: "Knockback",
  отбрасыванием: "Knockback",
  отбрасывании: "Knockback",
  отбрасывает: "Knockback",
  отбрасывают: "Knockback",
  "удар о стену": "Wall slam",
  "удара о стену": "Wall slam",
  "удару о стену": "Wall slam",
  "ударом о стену": "Wall slam",
  "ударе о стену": "Wall slam",
  неудержимость: "Unstoppable",
  неудержимости: "Unstoppable",
  неудержим: "Unstoppable",
  неудержима: "Unstoppable",
  неудержимы: "Unstoppable",
  неудержимым: "Unstoppable",
  неудержимой: "Unstoppable",
  "в воздухе": "Airborne",
  "в полёте": "Airborne",
  бесплотность: "Immaterial",
  бесплотности: "Immaterial",
  бесплотен: "Immaterial",
  бесплотна: "Immaterial",
  бесплотны: "Immaterial",
  бесплотным: "Immaterial",
  бесплотной: "Immaterial",
};

/** The word of a weak shove (rich.ts: SHOVE_WORDS), declined. */
export const RU_SHOVE_WORDS: Readonly<Record<string, ShoveWord>> = {
  слабый: "weak",
  слабое: "weak",
  слабым: "weak",
  слабую: "weak",
  слабая: "weak",
};

/**
 * Words a Russian description does not use (docs/WRITING.md "Voice"): a story about the button instead of what it does.
 * The Russian of rich.ts's NARRATIVE_WORDS, and the bubble words a literal translation brings in.
 */
export const RU_NARRATIVE_WORDS: readonly RegExp[] = [
  /оказыва(е|ю)тся|оказал(ось|ся|ась|ись)/i,
  /(^|[^а-яё])вдруг/i,
  /словно/i,
  /будто/i,
  /(^|[^а-яё])как бы(?![а-яё])/i,
  /лоп(ает|аю|ну|нув)/i,
  /волшебн/i,
  /хлоп/i,
  /(^|[^а-яё])вуаля/i,
  /!/,
];
