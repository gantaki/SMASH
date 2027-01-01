import type { AbilitySlot, ChampionId } from "@smash/content";
import { tKey } from "../i18n/t.ts";

// These are situational plays, not guaranteed hit chains. Names, art and keys come from the kit.
type Move = Exclude<AbilitySlot, "ultimate" | "companion">;
export type HeroRole = "melee" | "ranged" | "support";
interface Playbook {
  epithet: string;
  group: HeroRole;
  weakness: string;
  pair: [Move, Move, string];
  advanced: [Move, Move, string];
}

export const playbooks: Record<Exclude<ChampionId, "dummy">, Playbook> = {
  pyra: {
    epithet: tKey("The Wildfire"),
    group: "ranged",
    weakness: tKey("Little health once Blink is spent."),
    pair: ["e", "secondary", tKey("Fire through the wall to make the burn stronger.")],
    advanced: ["e", "secondary", tKey("Place Wisp in Firewall. Fire through both to split the shot.")],
  },
  grakk: {
    epithet: tKey("The Shield of the Fallen"),
    group: "melee",
    weakness: tKey("His shield leaves his back exposed."),
    pair: ["secondary", "e", tKey("Slow with the axe, then stun with the shield up close.")],
    advanced: ["mobility", "primary", tKey("Leap to the Standard. Chop nearby to recharge the axe faster.")],
  },
  cairn: {
    epithet: tKey("The Stonefather"),
    group: "melee",
    weakness: tKey("A missed charge leaves him far from his target."),
    pair: ["e", "mobility", tKey("Raise a wall behind the enemy and ram them into it.")],
    advanced: ["primary", "mobility", tKey("Bat the stopped Boulder at a foe, then charge after it.")],
  },
  lune: {
    epithet: tKey("The Weightless"),
    group: "ranged",
    weakness: tKey("Low health makes it risky to trade hits."),
    pair: ["primary", "secondary", tKey("Land the shards first. Each stack makes the wave push farther.")],
    advanced: ["primary", "secondary", tKey("Orbit shards around the Moon. Push after they hit.")],
  },
  gochu: {
    epithet: tKey("The Boiling Claw"),
    group: "melee",
    weakness: tKey("A direct hit breaks his cover in the steam."),
    pair: ["q", "primary", tKey("Hide in the steam and open with a stronger pinch.")],
    advanced: ["e", "primary", tKey("Throw the jar to stun a nearby foe, then pinch.")],
  },
  quill: {
    epithet: tKey("The Thousand Spines"),
    group: "melee",
    weakness: tKey("His fan loses damage as the target moves away."),
    pair: ["primary", "secondary", tKey("Stick quills in a foe, then pin them against a nearby wall.")],
    advanced: ["mobility", "secondary", tKey("Roll into the Hoglet, then pin the foe against a wall.")],
  },
  tally: {
    epithet: tKey("The Brass Gunslinger"),
    group: "ranged",
    weakness: tKey("An empty drum leaves her without a quick shot."),
    pair: ["e", "mobility", tKey("Catch a foe with the lasso. Jump back to pull the wire tight.")],
    advanced: ["secondary", "primary", tKey("Shoot through the mine, then use a quick shot.")],
  },
  hush: {
    epithet: tKey("The Lantern Bearer"),
    group: "support",
    weakness: tKey("Any damage wakes a sleeping enemy."),
    pair: ["e", "secondary", tKey("Sleep a foe. Hold Shift and aim the blast to throw them into a wall.")],
    advanced: ["primary", "e", tKey("Fire through the moth to boost healing. Sleep the pursuer.")],
  },
  feint: {
    epithet: tKey("The False Reflection"),
    group: "ranged",
    weakness: tKey("Her copy stands still and can be caught in area attacks."),
    pair: ["e", "secondary", tKey("Lure a foe toward you, then push them back toward a wall.")],
    advanced: ["primary", "mobility", tKey("Fire from both sides. Swap with the double to escape.")],
  },
  gulp: {
    epithet: tKey("The Bottomless Maw"),
    group: "support",
    weakness: tKey("With his mouth full he has to spit before shooting again."),
    pair: ["e", "secondary", tKey("Slow a foe in the bog and pull them in with the tongue.")],
    advanced: ["secondary", "primary", tKey("Grab the Tadpole with your tongue. Spit it to trap a foe.")],
  },
  wick: {
    epithet: tKey("The Dying Light"),
    group: "ranged",
    weakness: tKey("The candle takes time to burst. A cleanse can spoil it."),
    pair: ["secondary", "primary", tKey("Light a candle and feed it with wax for a bigger burst.")],
    advanced: ["secondary", "primary", tKey("Curse the closed ring with a candle, then feed it wax.")],
  },
  latch: {
    epithet: tKey("The Silk Reaper"),
    group: "melee",
    weakness: tKey("His second leap deals no damage and gives no heavy strike."),
    pair: ["mobility", "primary", tKey("Land beside a foe and follow with the heavy Fang.")],
    advanced: ["secondary", "mobility", tKey("Grapple onto the stake. Leap off it to stun.")],
  },
  fold: {
    epithet: tKey("The Thousand Cranes"),
    group: "ranged",
    weakness: tKey("Her fold catches shots but leaves her open to melee hits."),
    pair: ["e", "secondary", tKey("Turn a foe into a frog and drive them into a wall with the wave.")],
    advanced: ["q", "primary", tKey("Catch shots in the fold, then fire a dart through the gates.")],
  },
  trill: {
    epithet: tKey("The Fiddler of Fate"),
    group: "support",
    weakness: tKey("An ally in the way takes the note meant for an enemy."),
    pair: ["primary", "secondary", tKey("Land three notes in a row, then play them as one full chord.")],
    advanced: ["e", "primary", tKey("Slow cooldowns near the Fork. Shoot through it to push.")],
  },
  haul: {
    epithet: tKey("The Big Mustache"),
    group: "melee",
    weakness: tKey("If the harpoon misses, his gaff has very little reach."),
    pair: ["e", "secondary", tKey("Stop escapes with the rope, then pull the foe in.")],
    advanced: ["secondary", "mobility", tKey("Harpoon the Anchor. Swing it at a foe, then slide after them.")],
  },
  borza: {
    epithet: tKey("The Wild Hunt"),
    group: "ranged",
    weakness: tKey("Switching targets breaks her hit streak."),
    pair: ["primary", "q", tKey("Mark prey with repeated hits. Use the speed boost nearby to extend it.")],
    advanced: ["primary", "q", tKey("Hit the Hound’s prey to mark it. Chase to keep the mark.")],
  },
  ferro: {
    epithet: tKey("The Fluxcore"),
    group: "ranged",
    weakness: tKey("Enemies can dodge the heavy disc by moving as it turns."),
    pair: ["e", "secondary", tKey("Magnetise a foe in the field to draw the heavy disc back to them.")],
    advanced: ["e", "primary", tKey("Place the Core to one side. Magnetise a foe and throw a disc.")],
  },
  solara: {
    epithet: tKey("The Unsetting Sun"),
    group: "support",
    weakness: tKey("While her hammer lies where she threw it, she cannot swing."),
    pair: ["mobility", "primary", tKey("Dash through the enemy, then bring the charged hammer down to stun them.")],
    advanced: ["mobility", "primary", tKey("Throw the hammer past the enemy and dash through it: the dash comes back, and the next blow stuns.")],
  },
  efua: {
    epithet: tKey("The Dread Masquerade"),
    group: "ranged",
    weakness: tKey("She stands still for over a second to cast Masquerade."),
    pair: ["e", "secondary", tKey("Slow the enemy in the circle, then follow up with Spirit Rush.")],
    advanced: ["primary", "q", tKey("Hit the Spirit’s host, then use Dread for a longer fear.")],
  },
  varga: {
    epithet: tKey("The Crimson Debt"),
    group: "support",
    weakness: tKey("Step aside from her orbs: without hits her heal is weak and costs her health."),
    pair: ["secondary", "primary", tKey("Tie a friend with Vein, then land orbs: each one feeds them.")],
    advanced: ["mobility", "secondary", tKey("Tie the foe with Vein, then lunge into the Bat and bite them: every bite heals you.")],
  },
  nagi: {
    epithet: tKey("The Scarlet Seamstress"),
    group: "ranged",
    weakness: tKey("Without planted needles her recall has nothing to pull."),
    pair: ["primary", "secondary", tKey("Plant a needle behind the foe and pull it back through them.")],
    advanced: ["primary", "secondary", tKey("Split a needle through the Shuttle. Recall both through a foe.")],
  },
};
