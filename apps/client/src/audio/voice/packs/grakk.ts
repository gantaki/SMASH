import type { VoicePack } from "../packs.ts";

// Grakk: a veteran of the shield line, scarred and grinning; his company is long gone and the standard he carries is
// what is left of it. A sergeant on a good day: short sentences, a drill-yard bark, warm gallows humour and the easy menace of
// a man who has decided you are not getting away. Loud and alive in a fight, screaming on his Whirlwind. Winning he is
// generous and amused; nearly dead he grins harder; dying, his last thought is the line or the standard. No rage for its own
// sake (that is Rosmar's roar), no cruelty, no boasting about himself.
// Square brackets are delivery tags for the speech model.
export const grakkVoice: VoicePack = {
  champion: "grakk",
  // George, a war-torn American sergeant from the voice library: rough, tired and warm, a man who has shouted orders
  // for twenty years. No `maxPitch`: a voice this low is misread by the tool's pitch measure.
  // Stability 0 is eleven_v3's "Creative": it follows the delivery tags furthest.
  tts: { voice: "George - War-torn Seargant", voiceId: "GLSWsaquVBsIPLPPRi2s", model: "eleven_v3", settings: { stability: 0 } },
  tempo: { ultimate: 1.2, companion: 1.1 },
  // The axe landing is his moment: he has caught up and does not let go. The grunts are his heavy blows: a charged
  // Cleave landing, the axe thrown, the Shield Bash.
  signature: ["grakk.axeThrow", "grakk.axeThrow.ex"],
  efforts: [{ ability: "grakk.cleave", charged: true }, "grakk.axeThrow", "grakk.axeThrow.ex", "grakk.shieldBash"],
  lines: {
    select: ["[confident, grinning] Shield up. Axe ready. Let's move!", "[gruff, eager] Point me at them.", "[amused] Run if you like. I'll be right behind you."],
    intro: ["[shouting, grinning] Go on, then! Run!", "[barking an order] Close the gap! Keep it closed!", "[taunting] Hit me first. See what happens."],
    // The loudest moment of his fight: screamed.
    ultimate: ["[screaming battle cry] NOWHERE TO RUN!!!", "[short, furious scream] GET SOME!!!", "[savage scream] NO ESCAPE!!!"],
    energyFull: ["[eager, rough] Clear a space! I need room!", "[fierce, low] Now we finish it.", "[grinning] Time for a little spin."],
    kill: ["[satisfied, gruff] Should have kept running.", "[barking] Good fight. Done fight.", "[grinning] Told you. I don't let go."],
    death: ["[strained, grim] Hold... the line...", "[low, rueful] Keep... it... flying...", "[gasping, defiant] Not... yet..."],
    victory: ["[laughing, triumphant] Ha! The standard stands! Good fight!", "[shouting, satisfied] That's the job done! Who's buying?", "[triumphant] Every last one. Caught!"],
    slam: ["[shouting, grinning] Meet the wall!", "[short laugh] Shield, then stone!", "[gruff, barking] Stay down there!"],
    companion: ["[barking an order] Plant it!", "[sharp] Form on the standard!", "[sharp] We hold here!"],
    lowHealth: ["[grinning through pain] Still standing. Still swinging.", "[defiant growl] I've bled worse in drills.", "[gruff, scornful] That all? Recruits hit harder."],
    signature: ["[grinning, fierce] Got you now!", "[sharp, amused] Not so fast!", "[gruff, pleased] Nowhere to go."],
    // Wordless: the letters only tell the model how to sound.
    hurt: ["[pained grunt] Ugh!", "[grunt through clenched teeth] Hrgh!", "[winded] Oof!"],
    effort: ["[sharp exhale] Hah!", "[heavy grunt] Hyah!", "[straining grunt] Hngh!"],
  },
};
