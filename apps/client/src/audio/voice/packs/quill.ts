import type { VoicePack } from "../packs.ts";

// Hystrix: a porcupine with a crown of venom-tipped quills, a villain who spent his life being poked at by things that
// wanted to eat him and learned to savour the moment they regret it. Cunning and silky: he talks low, sly and smug,
// every sentence a jab, purrs a threat and enjoys it, and nothing annoys him more than being touched. A hit in his back
// gets a dark chuckle. On Quillburst he lets it all out in a savage scream. Winning he is smug and needling; nearly dead,
// spiteful and bristling; dying, sour to the last. No pun on pun, no warmth, no pleading.
// Square brackets are delivery tags for the speech model.
export const quillVoice: VoicePack = {
  champion: "quill",
  // Dracon, a feral, dangerous British villain from the voice library: silky, sneering, a rasp in the laugh.
  // No `maxPitch`: a voice this low is misread by the tool's pitch measure.
  // Stability 0 is eleven_v3's "Creative": it follows the delivery tags furthest.
  tts: { voice: "Dracon - Feral, Demonic & Dangerous", voiceId: "A921zklid24OpyVy1Elb", model: "eleven_v3", settings: { stability: 0 } },
  tempo: { ultimate: 1.25, companion: 1.1 },
  // The Long Quill landing is his moment, a souvenir left in them. The grunts are his throws: the Long Quill, the
  // Quill Rain, the Quillburst.
  signature: ["quill.longQuill"],
  efforts: ["quill.longQuill", "quill.quillRain", "quill.quillburst"],
  lines: {
    select: ["[silky, menacing] Go on. Touch me. I insist.", "[low, sly] Look all you like, darling. Don't touch.", "[dark chuckle] Everyone wants a hug. Nobody gets one."],
    intro: ["[whispering, sly] Come closer... a little closer.", "[smug, menacing] Hit my back. I dare you.", "[sneering] You'll be picking quills out for a week."],
    // The loudest moment of his fight: screamed.
    ultimate: ["[short scream, savage glee] ONE EACH!!!", "[screaming, furious] SHARP ENDS OUT!!!", "[short, savage scream] SPIKES OUT!!!"],
    energyFull: ["[low, wicked] Every quill is standing up.", "[sly, purring] I've got one for each of you.", "[menacing whisper] The whole crown is loaded."],
    kill: ["[silky, smug] I did tell you not to touch.", "[smug] Pincushion. Done.", "[sneering] That one stuck."],
    death: ["[hissing, fading] Hands... off...", "[bitter, strained] Should have... curled up...", "[sour, gasping] Keep... the quills..."],
    victory: ["[smug, purring] Pull them out yourselves.", "[dark chuckle] Next time, knock.", "[sneering, delighted] Nobody touched me. Well... nobody twice."],
    slam: ["[wicked laugh] Pinned!", "[sneering] Stuck fast!", "[silky, cruel] Hang there a while."],
    companion: ["[sly] Off you go.", "[sharp, wicked] Dig in!", "[sharp] Curl up there!"],
    lowHealth: ["[low, spiteful] Every hit costs you quills.", "[hissing, defiant] Still plenty of sharp left.", "[sneering, menacing] Go on. Grab me."],
    signature: ["[smug] A little souvenir.", "[sneering] Keep that one.", "[purring, cruel] Ooh. Deep."],
    // Wordless: the letters only tell the model how to sound.
    hurt: ["[sharp hiss of pain] Tsss!", "[snarling grunt] Hngh!", "[sour grunt] Ugh!"],
    effort: ["[spitting grunt] Hyuh!", "[very short snarl] Rrah!", "[very short sharp exhale] Hah!"],
  },
};
