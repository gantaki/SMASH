import type { VoicePack } from "../packs.ts";

// Rosmar: a huge old walrus whaler, loud, rough and hearty, a sea dog who roars across the deck and laughs in a storm.
// Whoever he fights is a catch to be hauled in, gutted and salted, and he enjoys every minute of it. Big and boisterous
// everywhere: he bellows his orders, roars on his ultimate and his wins, laughs at a slam. He never pleads: nearly dead
// he is furious and defiant, dying he roars at his bad luck. No cartoon pirate words ("arr", "matey").
// Square brackets are delivery tags for the speech model. Unlike Pyra's, this bass voice may shout: it stays a big man.
// Contractions the transcript spells another way ('em, ye) fail the words check: write them out.
export const haulVoice: VoicePack = {
  champion: "haul",
  // Fjalar, a gruff, booming Scottish bass from the voice library (a whaler from Dundee). No `maxPitch`: like the male
  // announcer's, a voice this low is misread by the tool's pitch measure.
  // Stability 0 is eleven_v3's "Creative": it follows the delivery tags furthest (the default reads them flat).
  tts: { voice: "Fjalar - Gruff Scottish Dwarf Warrior", voiceId: "TLS15X9bCEDl1vGoUK57", model: "eleven_v3", settings: { stability: 0 } },
  // The barks are sped up to fit their moment.
  tempo: { ultimate: 1.1, companion: 1.1 },
  cries: ["ultimate"],
  // The harpoon landing is his moment; the grunts are his heavy blows: the Gaff's hooking thrust, the harpoon thrown,
  // the catch thrown off Heave-Ho. (The Anchor has its order, `companion`.)
  signature: ["haul.harpoon", "haul.harpoon.ex"],
  efforts: [{ ability: "haul.gaff", charged: true }, "haul.harpoon", "haul.harpoon.ex", "haul.heaveHo"],
  lines: {
    select: ["[shouting, gleeful] Fetch me the big hook!", "[roaring] The tide's coming in, lads!", "[booming laugh] Ha! Fresh catch!"],
    intro: ["[shouting, menacing] Come here, wee fish!", "[booming, laughing] Don't wriggle! It's worse if you wriggle!", "[roaring] Plenty of room in the hold!"],
    // The loudest moment of his fight, and always the same cry (`cries`): three takes, screamed at the top of his lungs.
    ultimate: ["[screaming at the top of his lungs, furious] HEAVE-HO!!!", "[screaming, savage] HEAVE-HO!!!", "[screaming battle cry] HEAVE-HO!!!"],
    energyFull: ["[excited, shouting] Ready to haul!", "[roaring, eager] Time to land something BIG!", "[menacing, shouting] A storm's coming!"],
    kill: ["[roaring laugh] Too small! Throw it back!", "[triumphant, shouting] Gutted and salted!", "[booming] Into the hold!"],
    death: ["[anguished roar] The line snapped!", "[pained shout] The one that got away!", "[furious, choking] Blast this cold water!"],
    victory: ["[roaring, triumphant] A GOOD HAUL, LADS!", "[laughing heartily] Ha ha! Net's full! Home we go!", "[triumphant shout] Weigh them and salt them!"],
    slam: ["[shouting, gleeful] Ran aground!", "[booming laugh] Mind your head!", "[roaring] Rocks ahead!"],
    companion: ["[shouting] Drop anchor!", "[shouting] Stand clear!", "[shouting] Look out below!"],
    lowHealth: ["[growling, defiant] I've seen worse storms!", "[roaring, defiant] Plenty of fat left!", "[furious growl] I've still got my hook!"],
    signature: ["[roaring, gleeful] Fish on!", "[gleeful shout] Hooked!", "[shouting, gleeful] Come to papa!"],
    // Wordless: the letters only tell the model how to sound.
    hurt: ["[pained grunt] Oof!", "[angry roar of pain] Argh!", "[winded growl] Hngh!"],
    effort: ["[heaving grunt] Hup!", "[straining growl] Hrrgh!", "[sharp exhale] Hah!"],
  },
};
