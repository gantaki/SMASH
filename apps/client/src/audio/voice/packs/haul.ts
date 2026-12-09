import type { VoicePack } from "../packs.ts";

// Rosmar: an old walrus whaler who has spent his life hauling things out of cold water. Slow, heavy and unhurried, a
// man of few words; whoever he fights is a catch to be landed, weighed and salted. Dry, deadpan humour, never the
// cheerful pirate ("arr", "matey" are out). He never pleads: nearly dead he is stubborn, dying he is annoyed rather
// than afraid. Power is weight and a growl, never a shout.
// Square brackets are delivery tags for the speech model. Contractions the transcript spells another way ('em) fail
// the words check: write them out.
export const haulVoice: VoicePack = {
  champion: "haul",
  // Fjalar, a gruff Scottish bass from the voice library (a whaler from Dundee). No `maxPitch`: like the male
  // announcer's, a voice this low is misread by the tool's pitch measure.
  tts: { voice: "Fjalar - Gruff Scottish Dwarf Warrior", voiceId: "TLS15X9bCEDl1vGoUK57", model: "eleven_v3" },
  // A slow voice: the barks are sped up to fit their moment.
  tempo: { ultimate: 1.1, companion: 1.1 },
  lines: {
    select: ["[low, gruff] Fetch the big hook.", "[low, unhurried] Tide's coming in.", "[gruff, satisfied] Good. Fresh catch."],
    intro: ["[low, gruff] Come here, wee fish.", "[unhurried] Don't wriggle. It's worse if you wriggle.", "[dry] Plenty of room in the hold."],
    ultimate: ["[low, sharp, powerful] Heave-ho!", "[low, growling] Up you come!", "[low, powerful] Over the side!"],
    energyFull: ["[low, gruff] Ready to haul.", "[low, dry] Time to land something big.", "[low] Weather's turning."],
    kill: ["[dry] Too small. Throwing it back.", "[satisfied] Gutted and salted.", "[gruff] Into the hold."],
    death: ["[low, annoyed, fading] Line... snapped.", "[low, wry, strained] The one that got away.", "[low, grunting] Bah. Cold water."],
    victory: ["[satisfied] Good haul today.", "[dry] Net's full. Home we go.", "[gruff, amused] Weigh them. Salt them."],
    slam: ["[dry] Ran aground.", "[gruff] Mind your head.", "[low, amused] Rocks ahead."],
    companion: ["[low, sharp] Drop anchor!", "[low, sharp] Stand clear!", "[low, sharp] Look out below!"],
    lowHealth: ["[low, gruff] Seen worse storms.", "[low, growling] Plenty of fat left.", "[low, menacing] Still got my hook."],
  },
};
