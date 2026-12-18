import type { AbilitySlot, ChampionId } from "@smash/content";
import { tKey } from "../i18n/t.ts";

// Editorial difficulty reflects aiming, timing and managing other entities, not power.
// These are situational plays, not guaranteed hit chains. Names, art and keys come from the kit.
type Move = Exclude<AbilitySlot, "ultimate" | "companion">;
export type HeroRole = "melee" | "ranged" | "support" | "control";
interface Playbook {
  roles: readonly HeroRole[];
  difficulty: 1 | 2 | 3;
  weakness: string;
  pair: [Move, Move, string];
  companion: [Move, string];
}

export const playbooks: Record<Exclude<ChampionId, "dummy">, Playbook> = {
  pyra: {
    roles: ["ranged"],
    difficulty: 1,
    weakness: tKey("Little health once Blink is spent."),
    pair: ["e", "secondary", tKey("Fire through the wall to make the burn stronger.")],
    companion: ["secondary", tKey("Fire through the Wisp to split the ball in three.")],
  },
  grakk: {
    roles: ["melee"],
    difficulty: 1,
    weakness: tKey("His shield leaves his back exposed."),
    pair: ["secondary", "e", tKey("Slow with the axe, then stun with the shield up close.")],
    companion: ["mobility", tKey("Plant the Standard and aim the leap at it for extra reach.")],
  },
  cairn: {
    roles: ["melee", "control"],
    difficulty: 2,
    weakness: tKey("A missed charge leaves him far from his target."),
    pair: ["e", "mobility", tKey("Raise a wall behind the enemy and ram them into it.")],
    companion: ["primary", tKey("Once the Boulder stops, hit it to send it rolling again.")],
  },
  lune: {
    roles: ["ranged", "control"],
    difficulty: 2,
    weakness: tKey("Low health makes it risky to trade hits."),
    pair: ["primary", "secondary", tKey("Land the shards first. Each stack makes the wave push farther.")],
    companion: ["primary", tKey("Send shards into the Moon’s pull to keep them in orbit.")],
  },
  gochu: {
    roles: ["melee"],
    difficulty: 2,
    weakness: tKey("A direct hit breaks his cover in the steam."),
    pair: ["q", "primary", tKey("Hide in the steam and open with a stronger pinch.")],
    companion: ["e", tKey("Grab the jar up close and throw it to stun a foe.")],
  },
  quill: {
    roles: ["melee"],
    difficulty: 1,
    weakness: tKey("His fan loses damage as the target moves away."),
    pair: ["primary", "secondary", tKey("Stick quills in a foe, then pin them against a nearby wall.")],
    companion: ["mobility", tKey("Roll into the curled Hoglet to launch it forward.")],
  },
  tally: {
    roles: ["ranged"],
    difficulty: 2,
    weakness: tKey("An empty drum leaves her without a quick shot."),
    pair: ["e", "mobility", tKey("Catch a foe with the lasso. Jump back to pull the wire tight.")],
    companion: ["secondary", tKey("Fire through the mine to detonate it at range.")],
  },
  hush: {
    roles: ["ranged", "support"],
    difficulty: 2,
    weakness: tKey("Any damage wakes a sleeping enemy."),
    pair: ["e", "secondary", tKey("Sleep a foe. Hold Shift and aim the blast to throw them into a wall.")],
    companion: ["primary", tKey("Shoot through the Lantern Moth to boost its healing.")],
  },
  feint: {
    roles: ["ranged"],
    difficulty: 3,
    weakness: tKey("Her copy stands still and can be caught in area attacks."),
    pair: ["e", "secondary", tKey("Lure a foe toward you, then push them back toward a wall.")],
    companion: ["primary", tKey("Split to either side and fire from both positions.")],
  },
  gulp: {
    roles: ["ranged", "support", "control"],
    difficulty: 3,
    weakness: tKey("With his mouth full he has to spit before shooting again."),
    pair: ["e", "secondary", tKey("Slow a foe in the bog and pull them in with the tongue.")],
    companion: ["secondary", tKey("Catch the Tadpole with the tongue to prepare a bubble shot.")],
  },
  wick: {
    roles: ["ranged", "control"],
    difficulty: 2,
    weakness: tKey("The candle takes time to burst. A cleanse can spoil it."),
    pair: ["secondary", "primary", tKey("Light a candle and feed it with wax for a bigger burst.")],
    companion: ["secondary", tKey("Hit a foe inside the closed ring to curse everyone in it.")],
  },
  latch: {
    roles: ["melee"],
    difficulty: 3,
    weakness: tKey("His second leap deals no damage and gives no heavy strike."),
    pair: ["mobility", "primary", tKey("Land beside a foe and follow with the heavy Fang.")],
    companion: ["secondary", tKey("Plant the stake and grapple to its top for a perch.")],
  },
  fold: {
    roles: ["ranged", "control"],
    difficulty: 3,
    weakness: tKey("Her fold catches shots but leaves her open to melee hits."),
    pair: ["e", "secondary", tKey("Turn a foe into a frog and drive them into a wall with the wave.")],
    companion: ["q", tKey("Open the gates. Shots caught in the fold fly out by the Crane.")],
  },
  trill: {
    roles: ["ranged", "support"],
    difficulty: 2,
    weakness: tKey("An ally in the way takes the note meant for an enemy."),
    pair: ["e", "primary", tKey("Slow enemy cooldowns, then add time with a note.")],
    companion: ["primary", tKey("Shoot through the Fork to push enemies away from it.")],
  },
  haul: {
    roles: ["melee", "control"],
    difficulty: 2,
    weakness: tKey("If the harpoon misses, his gaff has very little reach."),
    pair: ["e", "secondary", tKey("Stop escapes with the rope, then pull the foe in.")],
    companion: ["secondary", tKey("Harpoon the planted Anchor and aim the swing at a foe.")],
  },
  borza: {
    roles: ["ranged"],
    difficulty: 2,
    weakness: tKey("Switching targets breaks her hit streak."),
    pair: ["primary", "q", tKey("Mark prey with repeated hits. Use the speed boost nearby to extend it.")],
    companion: ["primary", tKey("Focus on the Hound’s target. Bites count toward the mark.")],
  },
  ferro: {
    roles: ["ranged", "control"],
    difficulty: 3,
    weakness: tKey("Enemies can dodge the heavy disc by moving as it turns."),
    pair: ["e", "secondary", tKey("Magnetise a foe in the field to draw the heavy disc back to them.")],
    companion: ["primary", tKey("Set the Core to one side so returning discs cross the fight.")],
  },
  solara: {
    roles: ["melee", "support"],
    difficulty: 2,
    weakness: tKey("A charged heal costs health if her disc cannot pay."),
    pair: ["mobility", "primary", tKey("Land among enemies and sweep through them to heal twice.")],
    companion: ["secondary", tKey("Stay near the disc as you charge the heal. It pays first.")],
  },
  efua: {
    roles: ["ranged", "support", "control"],
    difficulty: 3,
    weakness: tKey("She stands still for a full second to cast Masquerade."),
    pair: ["e", "secondary", tKey("Slow the enemy in the circle, then follow up with Spirit Rush.")],
    companion: ["primary", tKey("Hit the enemy carrying the Spirit to keep it there longer.")],
  },
  nagi: {
    roles: ["ranged", "control"],
    difficulty: 3,
    weakness: tKey("Without planted needles her recall has nothing to pull."),
    pair: ["primary", "secondary", tKey("Plant a needle behind the foe and pull it back through them.")],
    companion: ["primary", tKey("Fire through the Shuttle to split one needle into two.")],
  },
};
