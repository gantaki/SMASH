/** A champion's text in a translation: its role and blurb, and every description of its kit by ability id (an EX version and a mouth's spit included). Names stay as they are. */
export interface ChampionText {
  role: string;
  blurb: string;
  abilities: Readonly<Record<string, string>>;
}
