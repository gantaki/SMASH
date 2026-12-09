import type { VoicePack } from "../packs.ts";

// Pyra: a fire mage who keeps her distance and punishes where the enemy stands. Sure of herself and always a little
// haughty, also when she is losing: she fights to the end and never pleads, whines or panics. Nearly dead she is
// scornful; dying, she is contemptuous. Power is a low, commanding voice; only her ultimate is shouted, the loudest
// line of the fight, kept as low in the chest as the voice allows.
// Square brackets are delivery tags for the speech model. "shouting" and the like send this voice up to twice its
// pitch (`maxPitch` rejects such a take): ask for "low" and "commanding" where a line has to hit hard.
export const pyraVoice: VoicePack = {
  champion: "pyra",
  // Her spoken lines sit at 180-280 Hz.
  tts: { voice: "Eliza", voiceId: "4qGY1svUBZLI7l8Ei9WW", model: "eleven_v3", maxPitch: 300 },
  tempo: { ultimate: 1.15, companion: 1.1 },
  // A Fireball landing is her moment; she puts her weight into the Fireball and Flash Fire. Pain climbs in this voice
  // too: low, annoyed grunts, never a cry.
  signature: ["pyra.fireball"],
  efforts: ["pyra.fireball", "pyra.blink.ex"],
  lines: {
    select: ["[confident] Let's turn up the heat.", "[amused] Someone is about to get burned.", "[calm, confident] Stand back, and watch."],
    intro: ["[cold, amused] Keep your distance. I insist.", "[confident] I'll make this quick. And bright.", "[teasing] Do try not to stand still."],
    ultimate: ["[fierce shout, low in the chest] TAKE THIS!!!", "[short, furious shout, low in the chest] BURN!!!", "[short, fierce shout, low voice] ASHES!!!"],
    energyFull: ["[eager] Oh, this one is going to hurt.", "[low, dangerous] The sky is ready.", "[excited] I'm burning to begin."],
    kill: ["[satisfied] Ashes. As promised.", "[dry, amused] Too slow. And far too flammable.", "[mocking] And that is why you keep moving."],
    death: ["[low, scornful, strained] You got lucky.", "[low, cold, defiant] This changes nothing.", "[low, venomous, fading] You will burn for this."],
    victory: ["[satisfied] Nothing left but smoke.", "[amused] Was that everyone? Pity.", "[smug] I did tell you to keep your distance."],
    slam: ["[sharp, mocking] Mind the wall!", "[commanding] Back off!", "[amused] Walls hurt, don't they?"],
    companion: ["[low, sharp, commanding] Light them up!", "[low, sharp, commanding] Burn them!", "[low, sharp, commanding] Get them!"],
    lowHealth: ["[low, cold, scornful] Is that all you have?", "[low, dangerous] I am not finished with you.", "[low, haughty, amused] Enjoy it while it lasts."],
    signature: ["[low, amused] Warm enough?", "[low, mocking] Feel that?", "[satisfied] Direct hit."],
    // Wordless: the letters only tell the model how to sound.
    hurt: ["[low, annoyed grunt] Hmph!", "[low, pained hiss] Tch!", "[low, pained] Ngh!"],
    effort: ["[low, sharp exhale] Hah!", "[low, sharp effort] Hup!", "[low, short sharp breath] Hff!"],
  },
};
