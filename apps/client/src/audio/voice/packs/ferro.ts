import type { VoicePack } from "../packs.ts";

// The core speaks. The armour is replaceable. Local synthesis in tools/ferro/sound.py.
export const ferroVoice: VoicePack = {
  champion: "ferro",
  tts: { voice: "Ferro · induction", voiceId: "cmu_us_rms", model: "flite-induction-v1", local: true },
  calls: {
    "ferro.disc": "primary", "ferro.polarity": "secondary",
    "ferro.disassemble": "mobility", "ferro.disassemble.ex": "mobilityEx",
    "ferro.plating": "guard", "ferro.flux": "control",
  },
  lines: {
    select: ["I am the core. The rest is iron.", "All pieces accounted for.", "Field stable. Release the clamps."],
    intro: ["Let them try to take me apart.", "I can feel the iron in these walls.", "Hold still. Just for a moment."],
    primary: ["Orbit.", "Spin.", "Cut."],
    secondary: ["Reverse.", "Draw them in.", "Switch poles."],
    mobility: ["Scatter.", "Reform.", "Over here."],
    mobilityEx: ["Echo.", "Leave a trace.", "Remember."],
    guard: ["Seal.", "Lock plates.", "Iron skin."],
    control: ["Stay.", "Grounded.", "Hold fast."],
    companion: ["Anchor here.", "Core away.", "New orbit."],
    ultimate: ["All return!", "Collapse!", "Come to me!"],
    kill: ["Spare parts.", "Nothing left to hold.", "You came back."],
    death: ["Field lost.", "Let go.", "Core dark."],
    victory: ["Every piece returns.", "Still in one piece.", "The field holds."],
  },
};
