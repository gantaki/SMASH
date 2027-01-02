import type { CompanionDef } from "./types.ts";

export const wisp: CompanionDef = {
  id: "wisp",
  name: "Wisp",
  // Through her Firewall it is charged (companions.ts reads the wall it stands in).
  links: ["e"],
  hp: 30,
  radius: 0.45,
  moveSpeed: 7,
  commandSpeed: 13,
  flying: true,
  follow: { angleDeg: 137, distance: 1.7 },
  attack: {
    kind: "ranged",
    projectile: {
      speed: 18,
      range: 6,
      radius: 0.24,
      onHit: { damage: 4 },
      // A spark through her Firewall burns a little.
      kindled: { onHit: { damage: 4, status: [{ id: "burn", duration: 2, amount: 2 }] } },
      visual: { core: "#ffe8b0", glow: "#ff7a2b", size: 0.15 },
      cratePush: 1,
    },
  },
  // It looks as far as its sparks fly.
  command: { kind: "sentry", maxRange: 11, duration: 6, interval: 0.8, range: 6 },
  // Sent through her Firewall: a spark every 0.7 s instead of 0.8, harder and faster (5 → 7.1 damage a second).
  charged: {
    interval: 0.7,
    projectile: {
      speed: 26,
      range: 10,
      radius: 0.24,
      onHit: { damage: 5 },
      kindled: { onHit: { damage: 5, status: [{ id: "burn", duration: 2, amount: 2 }] } },
      visual: { core: "#fff4d0", glow: "#ff5a1f", size: 0.18 },
      cratePush: 1,
    },
  },
  color: "#ff8a3a",
  // Its sparks are small Fire Bolts.
  // Its body and its sparks in flight in code; where a spark lands, the Fire Bolt's Spine hit.
  vfx: { shotHit: "pyra_bolt_hit", code: "pyra_wisp" },
};

export const hound: CompanionDef = {
  id: "hound",
  name: "Hound",
  // Its bites count toward her Bolt's run (CompanionDef.streak): the Hound on a target is how PREY comes sooner and stays.
  streak: true,
  links: ["primary"],
  hp: 35,
  radius: 0.5,
  moveSpeed: 5.5,
  commandSpeed: 10,
  flying: false,
  follow: { angleDeg: 137, distance: 1.7 },
  attack: { kind: "melee", interval: 1, damage: 4, leash: 14, chaseSpeed: 6.15 },
  command: {
    kind: "pounce",
    maxRange: 12,
    // A dog that comes out of nowhere: whoever it lands on runs for a moment, from the huntress (a fear is its champion's).
    onHit: { damage: 4, status: [{ id: "fear", duration: 0.8 }] },
    // The run-up: 1 more for every meter it ran, to 14 in all. Sent from afar it hits hard; set on someone at her feet, little.
    runUp: { perMeter: 1, max: 14 },
    // Her whistle: R again while it is out, within 5 s of the command, and it breaks off and runs to the new point.
    whistle: { window: 5 },
    // 4 s: a summon on a long cooldown has to stay a while to be worth the bar.
    engageTime: 4,
    searchRange: 5,
    searchEngageTime: 4,
  },
  color: "#c8632c",
  // Spine bite and pin; in code the flow of air behind its run, the collar of the hold and the column over its quarry.
  vfx: { attack: "grakk_hound_bite", command: "grakk_hound_pin", code: "grakk_hound" },
};

/**
 * Grakk's legion standard: a pole with his legion's colours, planted in the floor. It stands as solid cover (a wall to
 * slam into), guards and quickens its own side round it; his Cleave within its ring brings his axe back sooner, and
 * his Leap reaches it from further.
 */
export const standard: CompanionDef = {
  id: "standard",
  vfx: { code: "grakk_standard" },
  name: "Standard",
  hp: 60,
  radius: 0.45,
  // It never walks: a summoned Standard is thrown and then stands.
  moveSpeed: 6.5,
  // Thrown, not walked: down in under a fifth of a second.
  commandSpeed: 20,
  flying: false,
  follow: { angleDeg: 0, distance: 0.9 },
  attack: { kind: "none" },
  command: {
    kind: "post",
    // Set down beside him, not thrown at them: the ring is what reaches.
    maxRange: 3,
    coverTime: 5,
    thrown: true,
    // Put on again every half second, for a little longer than that: step out of the ring and it is soon over.
    aura: {
      radius: 5,
      interval: 0.5,
      status: [{ id: "guard", amount: 0.2, duration: 0.75 }, { id: "haste", amount: 0.2, duration: 0.75 }],
    },
  },
  // Iron-shod oak driven into the floor: a body thrown into it is slammed.
  cover: { body: "hard" },
  color: "#ffc93c",
};

export const boulder: CompanionDef = {
  id: "boulder",
  name: "Boulder",
  hp: 55,
  radius: 0.7,
  moveSpeed: 16,
  // Its rolling speed (a summoned Boulder only rolls and lies: it never walks at `moveSpeed`).
  commandSpeed: 20,
  flying: false,
  follow: { angleDeg: 20, distance: 1.6 },
  attack: { kind: "none" },
  command: {
    kind: "roll",
    windup: 0.2,
    minRange: 4,
    maxRange: 11,
    // R held for 0.8 s from the press: the full 11 m; a tap rolls 4 m.
    charge: { time: 0.8 },
    bounces: 2,
    bounceExtra: 3,
    onHit: { damage: 12, knockback: { distance: 4, duration: 0.2 } },
    cratePush: 9,
    // 5 s: time to knock it on more than once.
    coverTime: 5,
    // At 20 m/s a dead stop reads as a glitch: the last 2 m it slows to a quarter of its speed and rolls to rest.
    settle: { distance: 2, minShare: 0.25 },
  },
  cover: { body: "hard" },
  color: "#8fb86a",
  // Rings, a scrape and dust round its model as it rolls, bounces and curls up (render/vfx/Boulder.ts).
  vfx: { code: "cairn_boulder" },
};

export const moon: CompanionDef = {
  id: "moon",
  name: "Moon",
  // Her shots inside its pull curve toward it, including Ebb and Undertow.
  links: ["primary", "secondary"],
  hp: 35,
  radius: 0.5,
  moveSpeed: 14,
  commandSpeed: 14,
  flying: true,
  follow: { angleDeg: 137, distance: 1.7 },
  attack: { kind: "none" },
  // Her shots inside its pull curve toward it (340° a second): round cover, at what it holds. Her Moonshards are caught
  // in orbit (the owner's call): a ring of shards round it, 1.8 m out so that it reaches whoever the pull
  // holds at its middle (0.8 m off it), that she feeds by shooting into it.
  // 3.5 s: a summon on a long cooldown has to stay a while to be worth the bar.
  command: { kind: "well", maxRange: 10, duration: 3.5, radius: 4, unitPull: 1.5, cratePull: 7, bendDeg: 340, orbit: { slot: "primary", radius: 1.8, speed: 16, maxShots: 9, trapEnemies: true } },
  color: "#b9a4ff",
  // A half-lit moon over its body; its pull drawn as tide flowing inward on the floor (render/vfx/lune/Moon.ts).
  vfx: { code: "lune_moon" },
};

export const kimchiJar: CompanionDef = {
  id: "kimchiJar",
  name: "Kimchi Jar",
  hp: 50,
  radius: 0.65,
  moveSpeed: 6.5,
  commandSpeed: 14.5,
  flying: false,
  follow: { angleDeg: 25, distance: 1.5 },
  attack: { kind: "none" },
  // The pot he escaped from, turned round (ADR 0059): a place to hide in, and a thing to throw.
  command: {
    kind: "jar",
    maxRange: 8,
    coverTime: 4,
    // Broken by anybody, it spills: the brine is his, on whoever broke it.
    spill: {
      radius: 2.5,
      duration: 3,
      tickInterval: 0.5,
      onTick: { damage: 0, status: [{ id: "burn", duration: 1.5, amount: 3 }, { id: "slow", duration: 0.6, amount: 0.3 }] },
      color: "#ff5c8a",
    },
    // In by Side Scuttle, out by Space again (no sooner than half a second) into Broth Steam, its cooldown or not.
    hide: { minTime: 0.5, heal: 4, interval: 0.5, brokenStun: 1, outSlot: "q" },
    // Pinch Toss throws it over him: the first enemy is stunned and it breaks, so it does on a wall. A thinner trail
    // of hot brine than his scuttle's, with the same slow and burn.
    toss: {
      distance: 7,
      speed: 18,
      onHit: { damage: 12, status: [{ id: "stun", duration: 0.6 }] },
      cratePush: 9,
      trail: {
        every: 1.4,
        zone: {
          radius: 0.8,
          duration: 3,
          tickInterval: 0.5,
          onTick: { damage: 0, status: [{ id: "slow", duration: 0.6, amount: 0.25 }, { id: "burn", duration: 1.5, amount: 3 }] },
          color: "#ff5c8a",
        },
      },
    },
  },
  // Fired clay: a wall his kit brings, and Pinch Toss is built on throwing into it.
  cover: { body: "hard" },
  // In code (apps/client/src/game/render/vfx/gochu/jar.ts): its throw, the fizz while it stands and while he is in it,
  // its toss and the trail it lays, shards and brine.
  vfx: { code: "gochu_jar" },
  color: "#ff5c8a",
};

/** No champion right now (it was Hystrix's): the sentry that sees through veils is kept, and tested. */
export const owl: CompanionDef = {
  id: "owl",
  name: "Owl",
  hp: 40,
  radius: 0.45,
  moveSpeed: 7,
  commandSpeed: 13,
  flying: true,
  follow: { angleDeg: 137, distance: 1.7 },
  attack: {
    kind: "ranged",
    projectile: {
      speed: 12,
      range: 9,
      radius: 0.22,
      onHit: { damage: 3, status: [{ id: "slow", amount: 0.2, duration: 0.5, fading: true }] },
      visual: { core: "#f4f0dc", glow: "#e455c8", size: 0.13 },
      cratePush: 1,
    },
  },
  command: { kind: "sentry", maxRange: 11, duration: 7, interval: 1, range: 8 },
  revealRange: 6,
  color: "#c9b48a",
};

export const hoglet: CompanionDef = {
  id: "hoglet",
  name: "Hoglet",
  hp: 40,
  radius: 0.65,
  moveSpeed: 6.5,
  commandSpeed: 14,
  flying: false,
  follow: { angleDeg: 25, distance: 1.5 },
  attack: { kind: "none" },
  // Tumbled into, it goes off ahead of the roll as a spiked ball, faster than the roll that sent it.
  command: {
    kind: "post",
    maxRange: 9,
    coverTime: 5,
    launch: { distance: 8, speed: 24, onHit: { damage: 10, knockback: { distance: 3.5, duration: 0.25 }, barbs: 1 }, cratePush: 9 },
  },
  // The companion has its own spike bonus, independent of wall tuning.
  cover: { body: "hard", spiked: true, spikeDamage: 10 },
  color: "#c9b48a",
  // Its light (the dust it runs in, the ring it lies on as cover, its echo) is drawn by Hystrix's module.
  vfx: { code: "quill_hoglet" },
};

/**
 * Tala's clockwork mine: thrown, it lies for half a second, then runs at whoever is near and goes off.
 * Small and fragile on purpose: shooting it before it wakes is the answer to it.
 */
export const ticker: CompanionDef = {
  id: "ticker",
  name: "Ticker",
  hp: 30,
  radius: 0.4,
  // Running at its prey: as fast as the fastest champions walk. Them it does not catch; the slower ones it gains on
  // by a step a second, so what it mostly does is make its prey keep walking until the fuse is out.
  moveSpeed: 6.5,
  // Thrown, not walked: it is in the air for less than half a second.
  commandSpeed: 20,
  flying: false,
  follow: { angleDeg: 0, distance: 0.9 },
  attack: { kind: "none" },
  command: {
    kind: "chase",
    maxRange: 9,
    armTime: 0.5,
    acquireRadius: 3,
    fuse: 3,
    radius: 2.2,
    // 16: one blast is all a command buys.
    onHit: { damage: 16, knockback: { distance: 3, duration: 0.2 } },
    structureDamage: 40,
    cratePush: 10,
    // Kicked on by the Kickback: straight ahead, faster than a walk, and it goes off on the first foe in its way.
    kick: { distance: 6, speed: 22 },
  },
  color: "#d9b358",
  // Its blast: the command's own blow (Spine); in code its fuse ring, sparks, and the blast's cogs and smoke.
  vfx: { command: "tally_ticker_blast", code: "tally_ticker" },
};

/**
 * Phalena's Lantern Moth: a fat little moth whose belly is the lantern. It hangs where it is sent and heals whoever of its
 * side stands in its light; her dust feeds it, a little stronger with every shot that passes through. It has no blow
 * of its own and is the one thing on the field that heals: kill it, and her duel has no heal left.
 */
export const lanternMoth: CompanionDef = {
  id: "lanternMoth",
  name: "Lantern Moth",
  hp: 40,
  radius: 0.4,
  moveSpeed: 7,
  // Flown to its point: quick enough to be where she wants the light by the time a fight needs it.
  commandSpeed: 12,
  flying: true,
  follow: { angleDeg: 150, distance: 1.5 },
  attack: { kind: "none" },
  command: {
    kind: "lantern",
    maxRange: 10,
    duration: 6,
    radius: 3.5,
    // Put on again every half second, for a little longer than that: step out of the light and it is soon over.
    interval: 0.5,
    linger: 0.75,
    // 3 health a second as it comes; four Mothdust through it make it 7 (about the most the heal cap lets through).
    light: { base: 3, max: 7 },
    feed: { light: 1, heal: 5 },
  },
  color: "#d4e35a",
  // Its light (a cone from the bulb, a pool with drifting dust, flaring when fed) is drawn around its model.
  vfx: { code: "hush_lantern" },
};

/**
 * Jana's Double: a copy of her. She splits into it and herself, a step to either side of where she stood, and it stands
 * there turned to her aim, and throws what she throws. To the other team it is her, with her health bar. Anything that
 * hurts it pops it: its health is a formality (the `double` command in types.ts).
 */
export const double: CompanionDef = {
  id: "double",
  name: "Double",
  // It repeats Quick Feather and Pincer; Switch trades places with it, Fake Out makes her it, Lure walks the enemy to it.
  links: ["primary", "secondary", "mobility", "q", "e"],
  hp: 1,
  // Her own body's hit radius. 10 m/s is the pace it is sent at once it is out (a split is a step of its own: `split`).
  radius: 0.7,
  moveSpeed: 10,
  commandSpeed: 10,
  flying: false,
  follow: { angleDeg: 90, distance: 1.5 },
  attack: { kind: "none" },
  // One Double from the command; five more units for a Switch's still image and the Hall of Mirrors' four copies.
  // Summoned, she splits in two where she stands: she and it step 4 m to either side of the spot
  // in 0.2 s (8 m between them), her side drawn by lot. Until then the two ran up to 8 m apart toward and away from the cursor, at 10 m/s:
  // hard to steer, and it threw her across the arena.
  command: { kind: "double", maxRange: 8, duration: 4, repeats: ["primary", "secondary"], damage: 0.5, spares: 5, split: { distance: 4, time: 0.2 } },
  color: "#e9eef5",
};

/**
 * Chanchu's Tadpole: a tadpole in a bubble of spit. It rides on whoever of his side he sends it to, and what would hurt
 * its host bursts on the bubble instead: its 30 health are the shield. He can take it off its host with his tongue and
 * spit it at an enemy, where the bubble closes on them. No blow of its own.
 */
export const tadpole: CompanionDef = {
  id: "tadpole",
  name: "Tadpole",
  // The Tongue takes it off its host; spat, it bubbles an enemy or rides an ally.
  links: ["primary", "secondary"],
  hp: 30,
  radius: 0.45,
  moveSpeed: 7,
  // A bubble drifting over the floor to its host: there within a second from anywhere in its reach.
  commandSpeed: 12,
  flying: true,
  follow: { angleDeg: 140, distance: 1.4 },
  attack: { kind: "none" },
  // A ride that ran its whole time gives half the health it has left back to the host as health.
  command: { kind: "ride", maxRange: 10, duration: 4, bubble: { duration: 1.8, maxShield: 20 }, leftoverHeal: 0.5 },
  color: "#aeeaff",
};

/**
 * Tenebra's Votives: a cluster of votive candles, called up beside her. Sent, it flies to its point, sets down
 * on the floor and draws a glyph of light round itself; once the circle has closed, the first enemy champion to cross
 * its line is stunned, and the circle breaks. It blocks nothing and has no blow of its own: what it does is make standing still, or leaving, a decision.
 * Her Hex Candle shot at it is stamped on everyone the circle holds, and she rises from her Melt beside it.
 */
export const votive: CompanionDef = {
  id: "votive",
  name: "Votives",
  hp: 30,
  radius: 0.4,
  moveSpeed: 7,
  // Flown to its point: there before a walk of the same length is half done.
  commandSpeed: 14,
  flying: true,
  follow: { angleDeg: 150, distance: 1.5 },
  attack: { kind: "none" },
  command: {
    kind: "circle",
    maxRange: 10,
    radius: 2.8,
    // Drawn filling: whoever walks out while it closes is free (a champion walks further than its radius in that time).
    closeTime: 0.6,
    duration: 3,
    // A touch that holds: the stun is earned by the enemy's own step over the line, and her candle on them goes off
    // with it (the owner's call; 1 s of stun from the lab).
    onCross: { damage: 0, status: [{ id: "stun", duration: 1 }], snuffsDoom: true },
  },
  color: "#f3e3b3",
};

/**
 * Atrax's Grapple Stake (the owner's call): a tall iron post on a silk line,
 * thrown in an arc and driven into the floor. What stands on the field is the stake, an obstacle (OBSTACLES `stake`):
 * iron, so a body thrown into it is slammed, it stops shots, and it is a wall to perch on and leap off, for him and for
 * any other line or leap that asks for one. The thrown stake is gone as it goes in: a man's tool, not a creature.
 */
export const stake: CompanionDef = {
  id: "stake",
  name: "Grapple Stake",
  // The Dragline pulls him up onto it, and a Pounce from it is off a wall (perch.ts: it is tall).
  links: ["secondary", "mobility"],
  hp: 30,
  radius: 0.35,
  moveSpeed: 7,
  // Thrown: over in about half a second at its longest.
  commandSpeed: 18,
  flying: false,
  follow: { angleDeg: 150, distance: 1.2 },
  attack: { kind: "none" },
  // A post a body is slammed into, cover for little more than a body: 50 health, a few shots bring it down; one at a time.
  command: { kind: "stake", maxRange: 9, duration: 5, radius: 0.4, hp: 50, maxActive: 1 },
  color: "#8c8a86",
};

/**
 * Senba's Crane: a paper crane that arrives with Senba and hangs there, a gate under it and a second where she
 * stood when she sent it. It has no blow of its own and is the weak point of her kit: 30 health, and killed, both
 * gates close.
 */
export const crane: CompanionDef = {
  id: "crane",
  name: "Crane",
  // Her darts and her Crease fly through its gates; her Pleat sends what it swallows out of the one under it.
  links: ["primary", "secondary", "q"],
  hp: 30,
  radius: 0.4,
  moveSpeed: 7,
  commandSpeed: 14,
  flying: true,
  follow: { angleDeg: 160, distance: 1.2 },
  attack: { kind: "none" },
  command: { kind: "gate", maxRange: 11, duration: 5, radius: 1.1 },
  color: "#ffb6a3",
};

/**
 * Trill's tuning fork: thrown, it stands where it lands and hums. His side inside its hum plays faster (`tempo`), and
 * a Note of his that passes through, or his Flutter coming down beside it, rings it: a pulse that throws back whoever
 * of the other team stands near. It has
 * no blow of its own until he rings it, and it is fragile: shooting it down is the answer to it.
 */
export const tuningFork: CompanionDef = {
  id: "tuningFork",
  name: "Fork",
  hp: 35,
  radius: 0.4,
  // It stands where it was thrown: it never walks.
  moveSpeed: 0,
  // Thrown, not walked: in the air for under half a second.
  commandSpeed: 20,
  flying: false,
  follow: { angleDeg: 0, distance: 0.9 },
  attack: { kind: "none" },
  command: {
    kind: "fork",
    maxRange: 9,
    duration: 6,
    // Put on again every half second, for a little longer than that: step out of the hum and it is soon over.
    aura: { radius: 4, interval: 0.5, status: [{ id: "tempo", amount: 0.3, duration: 0.75 }] },
    // His kit's shove beside Sforzando: rung by a Note or by Flutter coming down beside it, and never twice in a row.
    pulse: { radius: 3, onHit: { damage: 8, knockback: { distance: 3, duration: 0.2 } }, cooldown: 1.5, cratePush: 7 },
  },
  // Its throw, its hum's rings of tempo, its pulse (render/vfx/trill/Fork.ts); its model and shake are Units.ts's.
  vfx: { code: "trill_fork" },
  color: "#c9a8ff",
};

/**
 * Rosmar's Anchor: an iron anchor on a length of chain. Thrown along the ground, it stuns the first enemy it hits and lies
 * there as solid cover: something to stand behind, the thing his Harpoon hooks and
 * swings round him, and the thing an enemy he drags or throws is slammed into.
 */
export const anchor: CompanionDef = {
  id: "anchor",
  name: "Anchor",
  hp: 60,
  radius: 0.6,
  // It never walks: a summoned Anchor is thrown and then lies.
  moveSpeed: 6.5,
  // Thrown, not walked: 9 m in under half a second.
  commandSpeed: 20,
  flying: false,
  follow: { angleDeg: 0, distance: 0.9 },
  attack: { kind: "none" },
  // Spun overhead, then thrown along the ground: it ends in the first enemy it hits, and lies there.
  command: {
    kind: "roll",
    windup: 0.3,
    minRange: 3,
    maxRange: 9,
    bounces: 0,
    bounceExtra: 0,
    onHit: { damage: 14, status: [{ id: "stun", duration: 0.8 }], knockback: { distance: 3, duration: 0.2 } },
    // Crates in its way are flung off its line, and it goes on through: only an enemy or something that stands ends it.
    cratePush: 9,
    cratesAside: true,
    coverTime: 6,
    stopsOnHit: true,
  },
  // Iron: while it lies it is as hard as the arena's own walls.
  cover: { body: "hard" },
  // Whirled on his chain, a groove scored behind it as it goes, a clang on whom it strikes, a dent where it lies
  // (vfx/haul/AnchorThrow.ts).
  vfx: { code: "haul_anchor" },
  color: "#8fb3c9",
};

/**
 * Efua's Spirit: a mask on a flying length of cloth. Sent to a point, it sits on whoever it lands on or whoever touches
 * it, friend, foe or herself, and otherwise hangs there. Hanging, it is a second place her kit starts from: her Dread
 * bursts round it too, and her Spirit Rush leaves from it. Sitting, it changes its host: an enemy is weakened and
 * fears her longer, an ally runs faster and fills the energy bar. 40 health, and it can be struck wherever it is.
 */
/** How far Efua and her Spirit can be from each other, and from where the link shows that it is about to snap. */
export const SPIRIT_LEASH = { range: 15, strain: 11 } as const;

export const spirit: CompanionDef = {
  id: "spirit",
  name: "Spirit",
  // Her Cowrie on the enemy it sits on keeps it out longer (the command's `feed`); Rush, Shroud, Q and E say so by their data.
  links: ["primary"],
  hp: 40,
  radius: 0.4,
  moveSpeed: 7,
  // Flown to its point quickly, but still dodgeable on reaction.
  commandSpeed: 20,
  flying: true,
  revealRange: 5,
  follow: { angleDeg: 150, distance: 1.2 },
  attack: { kind: "none" },
  command: {
    kind: "spirit",
    maxRange: 11,
    // Waiting on the floor; on somebody's back its time begins anew (`sit.duration`).
    duration: 5,
    // On its host's back: the host's own shots and blows leave from in front of it, so striking it off is for the
    // host's ally, or for what the host does round its own feet.
    sit: { radius: 1.5, reach: 3, behind: 0.6, duration: 3 },
    // Put on again every quarter second, for a little longer than that: once it is off its host, so are they.
    interval: 0.25,
    enemy: { status: [{ id: "weaken", amount: 0.3, duration: 0.4 }], fearLonger: 0.3 },
    ally: { status: [{ id: "haste", amount: 0.25, duration: 0.4 }, { id: "surge", amount: 5, duration: 0.4 }] },
    // Aimed fire holds the hex: half a second a hit (a shell comes every 0.8 s, so it runs out all the
    // same) and cuts Spirit Rush's cooldown. On her own side it is
    // held by a hit on anything at all, the orb and a companion too, for the half second alone.
    feed: { slot: "primary", seconds: 0.5, cutCooldown: { slot: "secondary", seconds: 0.5 } },
    // Second press of R while sitting on an enemy: telegraphed wind-up, then yanks the host toward the cursor and leaves.
    yank: { windup: 0.5, onHit: { damage: 14, knockback: { distance: 5, duration: 0.25 } } },
    leash: SPIRIT_LEASH,
  },
  vfx: { code: "efua_spirit" },
  color: "#19d3da",
};

/**
 * Varga's Bat: it drinks from an enemy and carries the blood to whoever she points at. A third of its worth is the
 * bites, the rest the heal, and that has to get home: small, in plain sight, and shot down in three hits on the way.
 */
export const bat: CompanionDef = {
  id: "bat",
  name: "Bat",
  hp: 30,
  radius: 0.4,
  moveSpeed: 12,
  commandSpeed: 15,
  flying: true,
  follow: { angleDeg: 90, distance: 0.8 },
  attack: { kind: "none" },
  // (Its bites drip into her Vein: nothing in the data says so.)
  links: ["secondary"],
  command: { kind: "bat", maxRange: 11, patrol: { radius: 4.5, orbit: 3, speed: 9, time: 5 }, hunt: 4, chaseSpeed: 11, interval: 0.7, bites: 3, bite: { damage: 5 }, heal: 6 },
  color: "#d84a62",
};
