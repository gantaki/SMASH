import type { VoicePack } from "../packs.ts";

// Lune: a high priestess of the tides in her fifties, who reads people the way she reads the moon's pull on the sea:
// things that fall wherever she tilts the floor. She speaks like a sermon from the temple steps, slow, rolling and
// sonorous, about tides, weight and falling, with a dry, motherly irony under the grandeur, as if the enemy were a novice
// who has not yet learned which way is down. She never raises her voice, except once: Collapse, cried out at full voice,
// still dark and grand, never shrill. Winning she is serene and gently amused; nearly dead, unshaken (the tide comes
// back); dying, wry and almost courtly. Not Pyra's haughty scorn, not Jana's purr, nothing rushed.
// Square brackets are delivery tags for the speech model.
export const luneVoice: VoicePack = {
  champion: "lune",
  // Elariel X, an ethereal, powerful British voice from the voice library, made for queens and high priestesses.
  // Stability 0 is eleven_v3's "Creative": it follows the delivery tags furthest.
  tts: { voice: "Elariel X - Epic Queen Ethereal", voiceId: "ksryVoNAGZT8GxWCTiVm", model: "eleven_v3", settings: { stability: 0 } },
  tempo: { ultimate: 1.15, companion: 1.2 },
  // The wave that moves a body where she wants it is her whole craft in one hit; she puts her weight into the Ebb, the
  // Undertow and the Repulse.
  signature: ["lune.ebb", "lune.ebb.ex"],
  efforts: ["lune.ebb", "lune.ebb.ex", "lune.repulse"],
  lines: {
    select: ["[warm, grand] The moon is rising.", "[serene, amused] Everything falls. I only choose where.", "[grand, inviting] Come. Let the tide take you."],
    intro: ["[low, serene] Let us see which way you fall.", "[warm, ironic] Feel that? The floor is tilting.", "[amused, unhurried] Light on your feet, I hope. You will be."],
    // The one time she raises her voice: cried out, still low and grand.
    ultimate: ["[short, thundering, commanding cry] KNEEL!!!", "[short, full-voiced, furious cry] COME TO ME!!!", "[short cry, grand fury] FALL!!!"],
    energyFull: ["[pleased, low] The moon is full.", "[serene, ominous] Tonight, everything falls.", "[amused, unhurried] Feel that pull? That is me."],
    kill: ["[serene, satisfied] Out with the tide.", "[dry, amused] As all things fall.", "[low, final] Gravity always wins."],
    death: ["[soft, wistful, fading] Even the moon... sets...", "[low, wry, fading] Well. That fell... badly...", "[breathless, fading] So heavy... suddenly..."],
    victory: ["[warm, amused] Everything falls eventually. You simply fell first.", "[serene, satisfied] The tide went my way. It always does.", "[grand, content] The sea is calm again."],
    slam: ["[dry, amused] Down you go.", "[ironic] Hard landing.", "[serene] The wall caught you."],
    companion: ["[sharp, low command] Rise!", "[crisp, low command] Pull them in!", "[sharp command] Now, pull!"],
    lowHealth: ["[low, serene, defiant] The tide always comes back.", "[low, dry] Waning is not the same as gone.", "[low, defiant] I have moved heavier things than you."],
    signature: ["[low, amused] Tide takes you.", "[serene] Swept away.", "[dry] Mind the current."],
    // Wordless: the letters only tell the model how to sound.
    hurt: ["[low, pained gasp] Ah!", "[low, pained hiss] Sss!", "[low, winded] Hnn!"],
    effort: ["[low, sharp exhale] Haa!", "[low, firm push] Hhah!", "[low, short effort] Hm!"],
  },
};
