// Test data only, imported by the sim's tests. Kinds and mechanics that no champion plays right now stay in the game and
// are tested with these specs: the Gravity Well (`gravityWell`) and Drift (a scurry the companion's well carries on,
// `companionCarry`), Lune's last numbers for them; a Flight (`hover`) of her first numbers, which her own has since
// outgrown; and Trill's first kit, each at its last numbers: a Note that flies on through friends (`allyCooldown`
// without `stopsOnAlly`), the Encore (`encore`), a round Allegro with Presto (a team purge), the Fermata dome
// (`slowDome`) and the Da Capo undo (`rewind`); Phalena's first E, Eyespots (a fear shot); Grakk's Counter, the counter
// most stance tests stand on, and Lune's first Repulse (a nova that turns shots, `deflect`). Lent into a champion's slot
// with `lend`, any of them can be played.
import { getChampion, withEx, type Ability, type AbilitySlot, type BuffAbility } from "@smash/content";

export const flight = {
  kind: "hover",
  id: "test.flight",
  name: "Flight",
  description: "",
  icon: "float",
  cooldown: 7,
  duration: 1.5,
  moveMultiplier: 1.25,
  color: "#b9a4ff",
} satisfies Ability;

export const drift = {
  kind: "scurry",
  id: "test.drift",
  name: "Drift",
  description: "",
  icon: "float",
  cooldown: 7,
  recovery: 0.1,
  minRange: 2.5,
  maxRange: 6,
  duration: 0.32,
  companionCarry: 4,
  self: [{ id: "unstoppable", duration: 0.55 }],
  color: "#b9a4ff",
} satisfies Ability;

export const gravityWell = {
  kind: "gravityWell",
  id: "test.gravityWell",
  name: "Gravity Well",
  description: "",
  icon: "well",
  cooldown: 9.5,
  distance: 2.6,
  radius: 1.8,
  duration: 2,
  color: "#8f73ff",
} satisfies Ability;

/** Grakk's Counter at its last numbers, before Shield Wall took his Q: the counter that sends the Hound. */
export const grakkCounter = {
  kind: "counter",
  id: "test.grakkCounter",
  name: "Counter",
  description: "",
  icon: "counter",
  cooldown: 9.5,
  castTime: 0.1,
  castMoveMultiplier: 0,
  duration: 1,
  moveMultiplier: 0,
  punishRange: 8,
  punish: { damage: 12, status: [{ id: "stun", duration: 0.75 }] },
  empowerDuration: 0,
  sendsCompanion: true,
  color: "#e0a030",
} satisfies Ability;

/** Lune's first Repulse, before it became a burst at a point: a nova round her, a shield, and shots turned away. */
export const novaRepulse = {
  kind: "nova",
  id: "test.novaRepulse",
  name: "Repulse",
  description: "",
  icon: "surge",
  cooldown: 9.5,
  recovery: 0.15,
  radius: 4,
  onHit: { damage: 4, knockback: { distance: 2.5, duration: 0.3 } },
  self: [{ id: "shield", duration: 2.5, amount: 20 }],
  deflect: { radius: 3.5, duration: 0.4 },
  cratePush: 10,
  color: "#8f73ff",
} satisfies Ability;

/** Puts `ability` in a champion's slot; returns what puts its own back. */
export function lend(champion: string, slot: AbilitySlot, ability: Ability): () => void {
  const kit = getChampion(champion).abilities as Partial<Record<AbilitySlot, Ability>>;
  const own = kit[slot];
  kit[slot] = ability;
  return () => void (kit[slot] = own);
}

// ---------- Trill's first kit ----------

const VIOLET = "#9b5cff";
const LILAC = "#d9c4ff";
const ROSIN = "#f3e2a8";

/** A note that flies on through an ally, taking half a second off their running cooldowns. */
export const passNote = {
  kind: "projectile",
  id: "test.passNote",
  name: "Note",
  description: "",
  icon: "note",
  cooldown: 0.25,
  castTime: 0.3,
  castMoveMultiplier: 0.2,
  speed: 30,
  range: 11,
  radius: 0.4,
  onHit: { damage: 9 },
  allyCooldown: 0.5,
  throughCompanion: { kind: "ring" },
  visual: { core: ROSIN, glow: VIOLET, size: 0.14 },
  cratePush: 1,
  color: VIOLET,
} satisfies Ability;

/** A shot allies catch: the first ally it reaches gets their last-used button back; an enemy takes a blow. */
export const encoreShot = {
  kind: "encore",
  id: "test.encore",
  name: "Encore",
  description: "",
  icon: "encore",
  cooldown: 11,
  castTime: 0.3,
  castMoveMultiplier: 0.6,
  speed: 32,
  range: 12,
  radius: 0.4,
  emptyCooldown: 3,
  onEnemy: { onHit: { damage: 12, status: [{ id: "slow", amount: 0.3, duration: 1, fading: true }] }, cooldown: 5 },
  visual: { core: "#ffffff", glow: ROSIN, size: 0.2 },
  color: ROSIN,
} satisfies Ability;

/** A purge round the caster for its whole side, with haste and a shield; its EX, Presto, adds tempo. */
export const roundAllegro = withEx<BuffAbility>(
  {
    kind: "buff",
    id: "test.allegro",
    name: "Allegro",
    description: "",
    icon: "allegro",
    cooldown: 9.5,
    radius: 5,
    status: [
      { id: "haste", amount: 0.3, duration: 2 },
      { id: "shield", amount: 20, duration: 2 },
    ],
    cleanse: true,
    color: LILAC,
  },
  {
    id: "test.allegro.ex",
    name: "Presto",
    description: "",
    status: [
      { id: "haste", amount: 0.3, duration: 2 },
      { id: "shield", amount: 20, duration: 2 },
      { id: "tempo", amount: 0.3, duration: 3 },
    ],
  },
);

/** A dome at a point: enemy shots inside fly slower, enemy champions inside get lento. */
export const fermata = {
  kind: "slowDome",
  id: "test.fermata",
  name: "Fermata",
  description: "",
  icon: "fermata",
  cooldown: 10,
  castTime: 0.3,
  castMoveMultiplier: 0.6,
  maxRange: 8,
  radius: 3.5,
  duration: 3.5,
  shotSpeed: 0.35,
  tickInterval: 0.5,
  status: [{ id: "lento", amount: 0.5, duration: 0.75 }],
  color: "#5c7a99",
} satisfies Ability;

/** The undo: the caster and allies near go back to where they stood, and the health they had, two seconds ago. */
export const daCapo = {
  kind: "rewind",
  id: "test.daCapo",
  name: "Da Capo",
  description: "",
  icon: "daCapo",
  cooldown: 0,
  energyCost: 100,
  castTime: 0.4,
  castMoveMultiplier: 0,
  radius: 7,
  seconds: 2,
  sampleInterval: 0.1,
  color: ROSIN,
} satisfies Ability;

/** How much health its side has to get back before a bot presses the undo (BotProfile.rewindWorth), as Trill's was. */
export const DA_CAPO_WORTH = 45;

// ---------- Phalena's first E ----------

/** A dust shot that passes through her ally: the enemy it hits takes a blow and runs from her. */
export const eyespots = {
  kind: "projectile",
  id: "test.eyespots",
  name: "Eyespots",
  description: "",
  icon: "eyespots",
  cooldown: 10,
  castTime: 0.35,
  castMoveMultiplier: 0.1,
  speed: 34,
  range: 9,
  radius: 0.35,
  onHit: { damage: 12, status: [{ id: "fear", duration: 1.1 }] },
  visual: { core: "#f2f7b8", glow: "#d4e35a", size: 0.22 },
  cratePush: 1,
  color: "#d4e35a",
} satisfies Ability;
