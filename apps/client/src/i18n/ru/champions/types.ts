/** A champion's text in a translation: its role and blurb, and every description of its kit by ability id (an EX version and a mouth's spit included). Names stay as they are. */
export interface ChampionText {
  role: string;
  blurb: string;
  abilities: Readonly<Record<string, string>>;
  /**
   * How this kit's own terms are said in the language: its companion, said as the noun it is (Double: двойник), every
   * form the descriptions use, lower case, each standing for the English term (docs/WRITING.md "Russian").
   * The mechanics every kit shares are the language's (ru/terms.ts).
   */
  terms?: Readonly<Record<string, string>>;
}
