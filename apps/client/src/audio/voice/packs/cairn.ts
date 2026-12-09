import type { VoicePack } from "../packs.ts";

// Krom: an old master mason who has built walls longer than anyone remembers and is slowly turning to stone himself.
// Slow, unhurried and heavy: every line is drawn out, with pauses where a younger man would rush, and he talks in his
// trade (foundations, mortar, rubble). A craftsman's deadpan: the enemy is shoddy work. His strength is weight, not
// volume: he never raises his voice, except once, on the Colosseum, where he roars. Winning he is quietly satisfied;
// nearly dead, patient and stubborn (stone waits); dying, he cracks like a wall settling. No hurry, no chatter, no
// fantasy-dwarf words (no "lad", no ale: that is Rosmar's corner).
// Square brackets are delivery tags for the speech model; the ellipses are his pauses.
export const cairnVoice: VoicePack = {
  champion: "cairn",
  // Mossbeard, an old, creaking Scottish bass from the voice library (a god of the wild, slow as a hillside).
  // No `maxPitch`: a voice this low is misread by the tool's pitch measure.
  // Stability 0 is eleven_v3's "Creative": it follows the delivery tags furthest.
  tts: { voice: "Mossbeard - The God of the Wild", voiceId: "bFrjFL4nlpeYNwNRhXxq", model: "eleven_v3", settings: { stability: 0 } },
  // Only the barks of the fight are sped up to fit their moment; the rest keeps his own slow pace.
  tempo: { ultimate: 1.3, companion: 1.25 },
  // Carrying a foe into the stone he set is what he is for. The grunts are his heavy blows: a charged Maul landing,
  // the Ram and the Landslide, the Fault Line.
  signature: ["cairn.ram", "cairn.ram.ex"],
  efforts: [{ ability: "cairn.maul", charged: true }, "cairn.ram", "cairn.ram.ex", "cairn.faultLine"],
  lines: {
    select: ["[very slow, deep, unhurried] Show me... where the walls go.", "[slow, gravelly, calm] Good ground... We can build on this.", "[deep, slow, patient] Stone remembers... So do I."],
    intro: ["[slow, measured] First... the foundations.", "[slow, deadpan] This arena... needs work.", "[deep, slow, calm] Stand where you like... I will move you."],
    // The one time he raises his voice: roared.
    ultimate: ["[short, explosive roar] WALLS UP!!!", "[short, thunderous roar] ENOUGH!!!", "[explosive roar at full strength] RISE!!!"],
    energyFull: ["[slow, low, satisfied] The mortar... is set.", "[slow, deep] Now... we build something big.", "[slow, calm] Stone enough... for a ring."],
    kill: ["[slow, dry] Poor... foundations.", "[slow, deadpan] Set... in stone.", "[slow, calm] Level. Square. Done."],
    death: ["[deep groan, slow] Cracked... at the base...", "[low, rumbling, fading] Stone... endures...", "[strained, slow] Bad... mortar..."],
    victory: ["[slow, satisfied] Built to last... Unlike them.", "[slow, deep, dry] Clear the rubble... We are finished.", "[slow, calm, pleased] Every stone... where I wanted it."],
    slam: ["[slow, low chuckle] Load-bearing.", "[slow, deep, pleased] Solid... yes?", "[slow, dry] I built that."],
    companion: ["[low, firm] Roll on.", "[low, firm] Make way.", "[low, steady] Away."],
    lowHealth: ["[slow, stubborn] Stone chips... It does not break.", "[slow, deep] I have stood... through worse winters.", "[slow, dry] A crack or two... Still standing."],
    signature: ["[firm, unhurried] Coming through.", "[slow, dry] Moving day.", "[deep, pushing] Back you go."],
    // Wordless: the letters only tell the model how to sound.
    hurt: ["[deep grunt] Hmph!", "[short, low rumble of pain] Rrgh!", "[gravelly grunt] Ungh!"],
    effort: ["[deep heave] Hrah!", "[low straining grunt] Hhnnh!", "[deep exhale] Huff!"],
  },
};
