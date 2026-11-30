import type { VoicePack } from "../packs.ts";

// Pyra: a fire mage who keeps her distance and punishes where the enemy stands. Poised, dry, a little superior;
// she never raises her voice except to call the meteor down. Square brackets are delivery tags for the speech model.
export const pyraVoice: VoicePack = {
  champion: "pyra",
  tts: { voice: "Eliza", voiceId: "4qGY1svUBZLI7l8Ei9WW", model: "eleven_v3" },
  lines: {
    select: ["[confident] Let's turn up the heat.", "[amused] Someone is about to get burned.", "[calm, confident] Stand back, and watch."],
    intro: ["[cold, amused] Keep your distance. I insist.", "[confident] I'll make this quick. And bright.", "[teasing] Do try not to stand still."],
    ultimate: ["[shouting] Look up!", "[shouting] The sky is falling!", "[shouting] Burn it all!"],
    energyFull: ["[eager] Oh, this one is going to hurt.", "[low, dangerous] The sky is ready.", "[excited] I'm burning to begin."],
    kill: ["[satisfied] Ashes. As promised.", "[dry, amused] Too slow. And far too flammable.", "[mocking] And that is why you keep moving."],
    death: ["[gasping, in pain] No... not like this!", "[weak, fading] The fire... goes out...", "[weak, in pain] Impossible..."],
    victory: ["[satisfied] Nothing left but smoke.", "[amused] Was that everyone? Pity.", "[smug] I did tell you to keep your distance."],
    slam: ["[sharp, mocking] Mind the wall!", "[commanding] Back off!", "[amused] Walls hurt, don't they?"],
    companion: ["[commanding] Wisp, light them up!", "[fondly] Go on, little spark.", "[sharp] Wisp! There!"],
    lowHealth: ["[strained, breathless] Too close... far too close!", "[defiant, breathless] I am not finished!", "[through gritted teeth] Still burning!"],
  },
};
