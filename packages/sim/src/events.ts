// Gameplay events emitted by step(). The client turns them into VFX, SFX, floating text and messages.
// They are plain data and carry positions so presentation never has to diff sim state.

import type { AbilitySlot, ObstacleKind, ShardKind, StatusId } from "@smash/content";
import type { Phase, Team } from "./state.ts";
import type { StatusEndReason } from "./status.ts";

/** A status effect (statuses.ts), or "brace", reported when a champion braces (an action, not a status). */
export type StatusKind = StatusId | "brace";

export type { ObstacleKind };

export type ProjectileEndReason = "hit" | "blocked" | "swallowed" | "expired" | "split" | "hook";

export type TargetKind = "champion" | "companion" | "orb";

/**
 * Something solid a body ran into, as an event names it: an obstacle or a unit lying as cover by its id, or the arena
 * wall (`id` -1).
 */
export interface SolidId {
  kind: "obstacle" | "unit" | "wall";
  id: number;
}

/**
 * Why a press was refused (abilities.ts pressDenial): the button is on cooldown (or its companion recovering), the
 * energy is short, a status forbids it (stun, silence, disarm, ground), the drum is empty; "busy" never reaches an
 * event: a press made during the champion's own action waits it out.
 */
export type DenyReason = "cooldown" | "energy" | "blocked" | "reload" | "busy";

/** What a mouth can hold (MouthContent in state.ts). Declared before the event union so that the union stays the last thing in the file. */
export type MouthKind = "shots" | "crate" | "orb" | "ally" | "companion" | "gulp";

export type SimEvent =
  | { t: "phase"; phase: Phase; round: number }
  | { t: "countdown"; n: number }
  /** winner -1: both champions died in the same tick; nobody scores and the round is replayed. */
  | { t: "roundEnd"; winner: 0 | 1 | -1; score: [number, number] }
  | { t: "matchEnd"; winner: 0 | 1; score: [number, number] }
  | { t: "castStart"; unit: number; slot: AbilitySlot; abilityId: string }
  /** A rejected press. A queued input expiring while busy is silent. */
  | { t: "pressDenied"; unit: number; slot: AbilitySlot; ex: boolean; reason: Exclude<DenyReason, "busy">; time: number }
  /** Manual cancel, hostile interruption or death, or a higher-priority replacement (quiet handoff). */
  | { t: "castCancel"; unit: number; slot: AbilitySlot; abilityId: string; reason: "cancelled" | "interrupted" | "replaced"; by?: number }
  | { t: "abilityFire"; unit: number; slot: AbilitySlot; abilityId: string; x: number; z: number; aimX: number; aimZ: number; empowered: boolean; fullDraw?: boolean; ammoBefore?: number }
  /** A real refill, including the quiet top-up after an idle pause. */
  | { t: "magazineFull"; unit: number; idle: boolean }
  /** A later shot of a volley (ProjectileAbility.burst); the first one is the abilityFire. */
  | { t: "burstShot"; shot?: number; unit: number; slot: AbilitySlot; abilityId: string; aimX: number; aimZ: number }
  | { t: "discPhase"; salvo?: number; /** `lie`: a thrown weapon has come to rest (ProjectileSpec.thrown). */ phase: "lock" | "lie" | "return" | "catch"; owner?: number; abilityId: string; x: number; z: number }
  | { t: "projectileSpawn"; id: number; owner: number; abilityId: string | null; x: number; z: number }
  /** A shot was caught in orbit round a companion's well (the `well` command's orbit). */
  | { t: "projectileOrbit"; id: number; unit: number }
  /** A quill fan can land across several ticks. Only confirmed contacts carry the salvo and target. */
  | { t: "projectileEnd"; id: number; shielded?: boolean; well?: number; quillHit?: { salvo: number; target: number }; obstacle?: ObstacleKind; x: number; z: number; reason: ProjectileEndReason; heavy: boolean; owner?: number; abilityId: string | null; team: 0 | 1 }
  /** A piercing projectile went through something at (x, z) (a unit, a crate, a wood barrier) and flies on. */
  | { t: "projectilePierce"; id: number; obstacle?: ObstacleKind; x: number; z: number; owner?: number; abilityId: string | null; team: 0 | 1 }
  | { t: "groundSpawn"; id: number; x: number; z: number; radius: number; abilityId: string }
  | { t: "groundBurst"; owner?: number; id: number; x: number; z: number; radius: number; abilityId: string; falling: boolean; resonant?: boolean }
  | { t: "zoneSpawn"; id: number; x: number; z: number; radius: number; abilityId: string }
  | {
      t: "damage";
      /** Unit id, or -1 for the orb. */
      target: number;
      targetKind: TargetKind;
      /** Champion credited with the damage, or -1 (zone, rifts). */
      source: number;
      /** What the target lost, after damage reduction and a shield. */
      amount: number;
      absorbed: number;
      /** Part of the absorbed damage taken by a prison bubble rather than a shield. */
      bubbleAbsorbed?: number;
      /** Taken off the hit by damage reduction (a guard, a bristling back); 0 for an ordinary hit. */
      reduced: number;
      x: number;
      z: number;
      dot: boolean;
      /**
       * Where the hit physically came from, when it has a direction: the attacker (champion or companion),
       * a point behind a projectile on its path, the centre of a blast. Absent for burn, zone, rifts, slams and bumps.
       * `source` is who gets the credit, which for a companion is its owner standing somewhere else.
       */
      fromX?: number;
      fromZ?: number;
      /** The ability whose hit it was, where the hit knows it (a shot: HurtOptions.ability). For presentation (a voice line). */
      abilityId?: string;
      /** Direct ground or channel impact with separate audio cues. Visual attribution only. */
      impactId?: string;
    }
  | { t: "meleeHit"; source: number; target: number; abilityId: string; empowered: boolean }
  /** A status was put on (or a stronger / longer one replaced it). `source`: champion credited with it, or -1. */
  | { t: "status"; unit: number; status: StatusKind; duration: number; source: number }
  /** A status came off: its time ran out, it was used up (a counter, an empowered strike), broken (a shield) or cleansed. */
  | { t: "statusEnd"; unit: number; status: StatusId; reason: StatusEndReason }
  /** Health restored (regen). `source`: champion credited, or -1. */
  | { t: "heal"; unit: number; source: number; amount: number; x: number; z: number }
  /** A disc (the `sanctuary` command) took its share of a blow on `target`: what it lost for it, and where it stands. */
  | { t: "discShare"; unit: number; target: number; amount: number; x: number; z: number }
  /** A buff ability went off around (x, z); radius 0 = the caster alone. `target`: the one friend it was put on (BuffAbility.target). */
  | { t: "buff"; unit: number; x: number; z: number; radius: number; abilityId: string; target?: number }
  | { t: "counter"; unit: number; attacker: number }
  /** A counter stance (a counter, a fake-out) was broken through by a directed shove: it turned nothing. */
  | { t: "counterBroken"; unit: number; attacker: number }
  /** Quills stuck in the unit (OnHit.barbs): `stacks` of them now. */
  | { t: "barbs"; refresh?: boolean; unit: number; source: number; stacks: number }
  /** Presentation follows the actual pins, including delayed returns and manual seam closure. */
  | { t: "stitch"; unit: number; phase: "pin" | "out" | "back" | "second" | "close" | "pull"; x: number; z: number; target?: number }
  /** A veiled champion is seen again (it started an ability or took a direct hit). */
  | { t: "unveil"; unit: number }
  /**
   * A body slammed into something hard (BODY_IMPACT "slam"): rules.slam. (x, z): the point of contact; `into`: what it
   * was thrown into; `stacks`: quills of the thrower's (status `quills`) the slam drove in, 0 when there were none.
   */
  | { t: "slam"; unit: number; by?: number; into: SolidId; x: number; z: number; stacks: number }
  /**
   * A body shoved into something soft (BODY_IMPACT "bump"): rules.bump, no stun of its own. (x, z): the point of
   * contact; `into`: what it was thrown into; `stacks`: quills of the thrower's the bump drove in, as a slam does (0 when
   * none).
   */
  | { t: "bump"; unit: number; into: SolidId; x: number; z: number; stacks: number }
  | { t: "blink"; abilityId?: string; unit: number; fromX: number; fromZ: number; toX: number; toZ: number; swapped?: boolean }
  | { t: "leapLand"; unit: number; x: number; z: number; radius: number; abilityId: string }
  | { t: "nova"; unit: number; x: number; z: number; radius: number; abilityId: string }
  /** A wind rose round a champion, to blow for `duration` (GustAbility; MatchState.gusts while it lasts). */
  | { t: "gust"; id: number; unit: number; x: number; z: number; radius: number; duration: number; abilityId: string }
  /** A blow into the ground (SmashAbility) landed on the circle around (x, z). */
  /** `empowered`: the charged blow (SmashAbility.empoweredOnHit), drawn heavier. */
  | { t: "smash"; unit: number; x: number; z: number; radius: number; abilityId: string; empowered: boolean }
  | { t: "channelTick"; unit: number; x: number; z: number; radius: number; abilityId: string }
  | { t: "channelEnd"; unit: number; by?: number }
  | { t: "death"; unit: number }
  | { t: "respawn"; unit: number }
  | { t: "companionDeath"; unit: number; killer: number }
  /** A companion appears beside its owner to carry out a command. */
  | { t: "companionSummon"; unit: number; x: number; z: number }
  /** The command is over and the companion leaves the field (unharmed). `snapped`: its link to its owner broke (a spirit's leash). */
  | { t: "companionLeave"; unit: number; x: number; z: number; snapped?: boolean }
  /** A rolling companion bounced off something. */
  | { t: "companionBounce"; unit: number; x: number; z: number }
  /** A companion curled up as cover where it was sent (the `post` command). */
  | { t: "companionCover"; unit: number; x: number; z: number; duration: number }
  /** A companion lying as cover was knocked on by its owner and rolls again, along (dx, dz). */
  | { t: "companionPush"; unit: number; x: number; z: number; dx: number; dz: number }
  /**
   * Champion or companion `unit` came into cloud `id` (GroundAoeAbility.cloud), at (x, z) of `radius`, and got what it
   * gives: an ally (`ally`) its gift for allies, an enemy its on-hit; -1 is the orb, which takes what an enemy does.
   */
  /**
   * A shot that jumps (ProjectileAbility.jump) went on from champion `from`, where it landed, to champion `to` of the
   * other side: an ally (`ally`) healed, or an enemy struck. -1 is the orb, everyone's enemy (it is jumped off and to).
   */
  | { t: "shotJump"; from: number; to: number; ally: boolean; abilityId: string }
  /**
   * A shot that goes on jumping (ChainSpec) landed on `target` (-1 the orb) at (x, z), an ally (`ally`) or not: its
   * landing number `hit`, of champion `unit`'s.
   */
  | { t: "chainHit"; unit: number; target: number; hit: number; ally: boolean; x: number; z: number; abilityId: string }
  /** A shot of champion `unit`'s tune (ProjectileAbility.melody) landed on `target` (-1 the orb): `hits` in a row now. */
  | { t: "tone"; unit: number; target: number; hits: number; x: number; z: number }
  /** Champion `unit`'s tune ended with `tones` held: a shot landed on nobody, or too long passed. */
  | { t: "melodyEnd"; unit: number; tones: number; x: number; z: number }
  /** Champion `unit` fired its chord with `tones` of its tune in it (ProjectileAbility.chord). */
  | { t: "chord"; unit: number; tones: number; x: number; z: number }
  | { t: "cloudTouch"; id: number; unit: number; ally: boolean; x: number; z: number; radius: number; abilityId: string }
  /** A puff of dust where a champion blinked from, or landed (BlinkAbility.departure). */
  | { t: "puff"; unit: number; x: number; z: number; radius: number; abilityId: string; landing?: boolean }
  /** A lantern began to hang and shine where it was sent (the `lantern` command). */
  | { t: "companionLantern"; unit: number; x: number; z: number; radius: number; duration: number }
  /** A hanging lantern was blown on by its owner along (dx, dz) (ConeAbility.blowsCompanion). */
  | { t: "companionBlow"; unit: number; x: number; z: number; dx: number; dz: number }
  /** A lantern was fed by its owner: its light is `light` health a second now. */
  | { t: "companionFeed"; unit: number; x: number; z: number; light: number }
  /** A shot passed through an allied champion and left what it carries for allies on it (ProjectileAbility.throughAlly). */
  | { t: "throughAlly"; unit: number; x: number; z: number; abilityId: string | null }
  /** A companion opened a gravity well. */
  | { t: "companionWell"; unit: number; x: number; z: number; radius: number; duration: number }
  | { t: "companionCommand"; unit: number; x: number; z: number }
  /**
   * A spirit (the `spirit` command) settled at (x, z): on the champion `host`, or hanging there (`host` -1). `rush`:
   * it tore off for its owner's shot (ProjectileAbility.companionCharge) and flies along (dx, dz).
   */
  | { t: "companionSpirit"; unit: number; host: number; x: number; z: number; rush?: { dx: number; dz: number } }
  /** A companion struck `target` (-1: the orb, everyone's enemy) at (x, z); `heavy`: a pounce or a fling, not a bite. */
  | { t: "companionAttack"; unit: number; target: number; heavy: boolean; x: number; z: number }
  /** A dash went through a body (ScurryAbility.through): `who` it was to it; `again`: it gave the dash back. */
  | { t: "passThrough"; unit: number; target: number; who: "foe" | "ally" | "companion" | "weapon"; again: boolean; x: number; z: number; abilityId: string }
  | { t: "companionInteract"; kind: "split" | "pullCaster" | "nudge" | "detonate" | "spill" | "stamp" | "ring" | "fling"; unit: number; x: number; z: number }
  /** A line on its owner's companion (CompanionInteraction `fling`): hooked, swung at the end of the latch, or let go of. */
  | { t: "yank"; unit: number; pet: number; phase: "start" | "rip" | "lost" }
  /** A companion is swung round its owner on his line (fling.ts); `full`: the whole circle (the EX's). */
  | { t: "companionFling"; unit: number; owner: number; full: boolean; x: number; z: number }
  /** A firewall goes up (FirewallAbility): its middle, the unit vector along it and its half length. */
  | { t: "firewallSpawn"; id: number; x: number; z: number; ux: number; uz: number; halfLength: number; abilityId: string }
  /** A shot crossed its owner's field that boosts shots (FirewallAbility.shotBoost): `abilityId` is the field's. */
  | { t: "shotBoost"; id: number; x: number; z: number; abilityId: string }
  /** A shot crossed its owner's firewall and is kindled (ProjectileSpec.kindled). */
  | { t: "kindle"; id: number; x: number; z: number }
  /** A companion touched its owner's firewall and is charged (CompanionDef.charged). */
  | { t: "companionCharged"; unit: number; x: number; z: number }
  /** A companion standing as cover was broken and spilled its zone (the roll command's `spill`: by its owner's side; a jar's: by anybody). */
  | { t: "companionSpill"; unit: number; x: number; z: number }
  /** A champion went into its own jar (the `jar` command's `hide`, ADR 0059). */
  | { t: "jarIn"; unit: number; jar: number; x: number; z: number }
  /**
   * A champion came out of its jar: `out` by its key, `time` the jar's time ran out (both into its `outSlot`'s
   * ability), `broken` the enemy broke it (stunned), `spilled` its own side broke it.
   */
  | { t: "jarOut"; unit: number; jar: number; how: "out" | "time" | "broken" | "spilled"; x: number; z: number }
  /** A jar was thrown over its owner (ConeAbility.tossesCompanion) along (dx, dz). */
  | { t: "companionToss"; unit: number; x: number; z: number; dx: number; dz: number }
  /** Its owner whistled its hunter to a new point (the `pounce` command's `whistle`). */
  | { t: "companionWhistle"; unit: number; x: number; z: number }
  /** A run of hits on one enemy reached its count (ProjectileAbility.streak): its statuses went on `target`. */
  | { t: "streak"; unit: number; target: number; x: number; z: number }
  /** A bleed tick accelerated by walking landed. */
  | { t: "bleedStep"; unit: number }
  /** A champion drew blood (OnHit.drawsBlood): `charges` held now. */
  | { t: "blood"; unit: number; charges: number; x: number; z: number }
  /** Something was paid for in blood (VeinAbility.paysBlood): the charges spent, and the health for those it was short of. */
  | { t: "bloodPaid"; unit: number; charges: number; health: number; x: number; z: number }
  /** A blood pact (status `pact`) on `unit` turned a share of a blow back on `to`, for the champion `by`. */
  | { t: "pactTurn"; unit: number; to: number; by: number; x: number; z: number }
  /** A champion lunged into `host` (PossessAbility), and came out of it again at (x, z). */
  | { t: "possessIn"; unit: number; host: number; x: number; z: number }
  | { t: "possessOut"; unit: number; host: number; x: number; z: number }
  /** A bat looks for prey (`target` -1) or has found it, turns for home to `to`, and gave them `healed` there. */
  | { t: "batHunt"; unit: number; target: number; x: number; z: number }
  | { t: "batCarry"; unit: number; to: number; x: number; z: number }
  | { t: "batHome"; unit: number; to: number; healed: number; x: number; z: number }
  /** A vein took hold of `to` (VeinAbility; -1 the orb), and fed `to` for a hit, out of the enemy `from` if it is tied to one. */
  | { t: "vein"; unit: number; to: number; x: number; z: number; abilityId: string }
  | { t: "veinDrip"; unit: number; to: number; from: number | null; x: number; z: number }
  /** A bat played by its owner bit at what was ahead of it (PossessAbility.intoCompanion), `hit` or not. */
  | { t: "batBite"; unit: number; owner: number; x: number; z: number; face: number; range: number; hit: boolean }
  /** Spheres of blood flew out of `from` (GroundAoeAbility.spheres); one reached `unit`. */
  | { t: "spheres"; owner: number; from: number; x: number; z: number; abilityId: string }
  | { t: "sphereHome"; unit: number; x: number; z: number }
  /** A trap was set (TrapAbility): in plain sight until it arms. */
  | { t: "trapSet"; id: number; owner: number; x: number; z: number; radius: number; abilityId: string }
  /** A trap is gone: `sprung` on someone (an onHit follows), or worn out, or replaced by a newer one. */
  | { t: "trapEnd"; id: number; x: number; z: number; sprung: boolean; abilityId: string }
  /** A fault line's shock (FaultLineAbility): from (x0, z0) to (x1, z1). */
  | { t: "faultLine"; unit: number; x0: number; z0: number; x1: number; z1: number; abilityId: string }
  /** A hit left moonlight on a unit (OnHit.light): `stacks` of `source`'s now on it. */
  | { t: "lighten"; refresh?: boolean; unit: number; source: number; stacks: number }
  /** A scurry carried on through its caster's companion's well (ScurryAbility.companionCarry). */
  | { t: "companionCarry"; unit: number; x: number; z: number }
  /** An enemy shot turned away by a nova's deflect (NovaAbility.deflect). */
  | { t: "deflect"; id: number; unit: number; x: number; z: number }
  /** A furrow opened (its obstacle is alive from now on). */
  | { t: "furrowOpen"; id: number; x: number; z: number }
  | { t: "energy"; unit: number; amount: number }
  | { t: "obstacleHit"; id: number; kind: ObstacleKind; x: number; z: number }
  | { t: "obstacleBreak"; id: number; kind: ObstacleKind; x: number; z: number }
  /** Sudden death's void has passed all of it: it is gone from the fight without breaking (hazards.ts). */
  | { t: "obstacleVoid"; id: number; kind: ObstacleKind; x: number; z: number }
  /** A wall was raised by an ability. */
  | { t: "wallRaise"; id: number; x: number; z: number }
  /** A stake was driven in (the `stake` command): obstacle `id`, a post of `radius`, for `duration` seconds. */
  | { t: "stakeDrive"; id: number; unit: number; x: number; z: number; radius: number; duration: number }
  /** The Press's walls warn of their next step (press.ts): they will close in to `half` meters from the centre. */
  | { t: "pressWarn"; half: number }
  /** The Press's walls start moving in. */
  | { t: "pressMove"; half: number }
  /** A drum was struck, or its partner answered at the end of the warning. */
  | { t: "drum"; id: number; x: number; answer: boolean }
  /** What an ability raised (a wall, a furrow, a stake) was taken down: its time was up, or a newer one replaced it. */
  | { t: "wallExpire"; id: number; kind: ObstacleKind; x: number; z: number }
  /** A gravity well opened at (x, z). */
  | { t: "wellOpen"; id: number; unit: number; x: number; z: number; radius: number; duration: number; abilityId: string }
  /** A ring of walls went up around (x, z). */
  | { t: "ringRaise"; id: number; x: number; z: number; radius: number; duration: number; abilityId: string }
  /** A roll's spin is over and it is on its way to (toX, toZ). */
  | { t: "rollGo"; unit: number; x: number; z: number; toX: number; toZ: number; abilityId: string }
  /** A roll ran into `target` and threw it on. */
  | { t: "rollHit"; unit: number; target: number; abilityId: string }
  /** A roll is over: it arrived, hit someone or something, or was stopped. */
  | { t: "rollEnd"; unit: number; x: number; z: number }
  /** A bristling champion answered a hit in its guarded arc with a volley toward (aimX, aimZ). */
  | { t: "retaliate"; unit: number; x: number; z: number; aimX: number; aimZ: number; abilityId: string }
  /** A mine (the `chase` command) is armed: it lies awake at (x, z) for `fuse` seconds, with this reach. */
  | { t: "companionArmed"; unit: number; x: number; z: number; acquireRadius: number; fuse: number }
  /** A mine picked its prey and runs at it. */
  | { t: "companionChase"; unit: number; target: number }
  /** A mine was kicked on by its owner and flies along (dx, dz). */
  | { t: "companionKick"; unit: number; x: number; z: number; dx: number; dz: number }
  /** A mine blew up at (x, z). */
  | { t: "companionBlast"; unit: number; x: number; z: number; radius: number }
  /** A charge caught `target` and is carrying it along. */
  | { t: "dashHit"; unit: number; target: number; abilityId: string }
  | { t: "crateBump"; id: number; x: number; z: number }
  /** A flying crate rammed `target` (-1: the orb). */
  | { t: "crateHit"; id: number; target: number; x: number; z: number }
  | { t: "orbSpawn" }
  | { t: "orbBreak"; by: number; heal: number; energy: number; x: number; z: number }
  /** The orb was shoved or pulled: it slides off from (x, z) at this velocity. */
  | { t: "orbShove"; x: number; z: number; vx: number; vz: number }
  /** The sliding orb rammed a unit. */
  | { t: "orbHit"; target: number; x: number; z: number }
  /** A shard is out again. */
  | { t: "shardSpawn"; id: number; kind: ShardKind; x: number; z: number }
  /** The health or energy that fit. A gold shard can finish a nearly full bar. */
  | { t: "shardTake"; id: number; kind: ShardKind; unit: number; amount: number; x: number; z: number }
  /** Sudden death's void came to a shard: it is gone, untaken (objectives.ts). */
  | { t: "shardVoid"; id: number; kind: ShardKind; x: number; z: number }
  /** A champion fell with a team-mate standing: its essence lies where it died, holding `energy` (objectives.ts). */
  | { t: "essenceDrop"; id: number; team: Team; from: number; energy: number; x: number; z: number }
  /** A team-mate walked over an essence and took it: what it gave, `health` and `energy` (what fit, not what it held). */
  | { t: "essenceTake"; id: number; team: Team; unit: number; health: number; energy: number; x: number; z: number }
  /** An essence is gone untaken: sudden death's void came to it, or the Press's wall passed over it. */
  | { t: "essenceVoid"; id: number; x: number; z: number }
  | { t: "suddenDeath" }
  | { t: "riftWarn"; id: number }
  | { t: "riftErupt"; id: number }
  // ---------- the mechanics lab (docs/ARENAS.md "Mechanics lab") ----------
  /** A bumper kicked a unit away (it touched it, or was thrown into it). (x, z): the point of contact. */
  | { t: "bumper"; id: number; unit: number; x: number; z: number }
  /** Something went through a portal. `unit`: the unit, or -1 for a crate or a projectile. */
  | { t: "portal"; unit: number; fromX: number; fromZ: number; toX: number; toZ: number }
  /** A jump pad threw a champion toward (toX, toZ). */
  | { t: "pad"; unit: number; x: number; z: number; toX: number; toZ: number }
  /** Down off a jump pad: its shove all round (rules.jumpPad). */
  | { t: "padLand"; unit: number; x: number; z: number; radius: number }
  /** A powder barrel caught: hurt down to rules.barrel.lightAt, it burns until its health is gone. */
  | { t: "barrelLit"; id: number; x: number; z: number }
  /** A powder barrel blew up. */
  | { t: "explosion"; id: number; x: number; z: number; radius: number }
  // ---------- doubles (the `double` companion command) ----------
  // None of these says which unit is the champion and which a double beyond what the state already holds.
  /** A double stands at (x, z) all at once (a still image, a copy of a hall of mirrors): it did not run there. */
  | { t: "doublePlace"; unit: number; x: number; z: number }
  /** A double was popped at (x, z): hit (`by`: the champion credited, or -1), or spent by its champion's fake-out. */
  | { t: "doublePop"; unit: number; x: number; z: number; by: number }
  /** A champion and its double `other` traded places (SwitchAbility): each stands where the other stood. */
  | { t: "swap"; unit: number; other: number; x: number; z: number; toX: number; toZ: number }
  /**
   * A fake-out stance was struck (FakeOutAbility): the champion went from (x, z), where the pop is, to (toX, toZ).
   * `double`: the double it traded with and spent, or -1 (it stepped away under a veil).
   */
  | { t: "fakeOut"; unit: number; attacker: number; double: number; x: number; z: number; toX: number; toZ: number; abilityId: string }
  /** A hall of mirrors stands round (x, z): `units` are on its ring, the champion among its doubles, in the ring's order. */
  | { t: "mirrors"; unit: number; units: number[]; x: number; z: number; radius: number; duration: number; abilityId: string }
  // ---------- a mouth (Champion.mouth, mouth.ts) ----------
  /** A mouth took something in at (x, z): `what` it holds now (a Big Gulp: "gulp"). `target`: the unit swallowed, or -1. */
  | { t: "swallow"; unit: number; what: MouthKind; target: number; x: number; z: number }
  /**
   * A mouth let go of what it held: spat out along the aim ("spit"), dropped when its time ran out ("drop"), coughed
   * up where its champion stands (damage taken, death: "cough"), or left by an ally on its own ("out").
   */
  | { t: "spit"; unit: number; what: MouthKind; how: "spit" | "drop" | "cough" | "out"; x: number; z: number }
  /** An open maw (MawAbility) swallowed a blow that was not a shot: negated, and `attacker` punished. */
  | { t: "mawBlock"; unit: number; attacker: number }
  /** A raised shield (BlockAbility) stopped a direct hit from in front; `blow`: it was not a shot (BlockAbility.punish is for a blow). */
  | { t: "shieldBlock"; unit: number; attacker: number; blow: boolean }
  /** A rider (the `ride` command) settled on `host`. */
  | { t: "companionRide"; unit: number; host: number; x: number; z: number }
  // ---------- Tenebra's hexes ----------
  /** A jinxed champion started an ability and lost it (status `jinx`): the button is on the jinx's cooldown instead. */
  | { t: "fizzle"; unit: number; slot: AbilitySlot; abilityId: string }
  /** A doom on `unit` was fed by the champion that put it on (OnHit.feedsDoom): fed `fed` times, it will deal `amount`. */
  | { t: "doomFed"; unit: number; source: number; fed: number; amount: number }
  /** The candle entered its last 0.6 s. Presentation only. */
  | { t: "doomWarning"; unit: number; source: number }
  /**
   * A doom went off on `unit` at (x, z): its time ran out, or it was `snuffed` early (OnHit.snuffsDoom), having been fed
   * `fed` times (OnHit.feedsDoom: what the view throws back to her grows with it). `outlived`: its bearer was
   * invulnerable or immaterial then (ADR 0047): the candle went out, and it took nothing.
   */
  | { t: "doomBurst"; unit: number; source: number; x: number; z: number; snuffed: boolean; fed: number; outlived?: boolean }
  /** A champion sank into a puddle (MeltAbility) for `duration`. */
  | { t: "melt"; unit: number; x: number; z: number; duration: number; abilityId: string }
  /** A melted champion rose at (x, z), touching what stood within `radius`; `atCompanion`: beside its companion, not where it sank to. */
  | { t: "rise"; unit: number; x: number; z: number; radius: number; atCompanion: boolean; abilityId: string }
  /** A companion began to draw its circle round (x, z) (the `circle` command): closed after `closeTime`, it stands `duration`. */
  | { t: "companionCircle"; unit: number; x: number; z: number; radius: number; closeTime: number; duration: number }
  /** A circle was crossed by `target` and broke. */
  | { t: "circleBreak"; unit: number; target: number; x: number; z: number; radius: number }
  /**
   * An effigy (EffigyAbility): it rose at (x, z) standing for `victim`; it was broken by the victim's side; it ended
   * (its time, or its owner's death); or it took another victim, or let its victim go (`link`, victim -1: nobody).
   */
  | { t: "effigy"; unit: number; victim: number; x: number; z: number; phase: "rise" | "break" | "end" | "link" }
  /**
   * A line (ProjectileAbility.tether) stuck at (x, z) and reels `unit` in: to perch on what it stuck to (`perch`), or
   * to land beside the enemy it hit.
   */
  | { t: "tether"; unit: number; x: number; z: number; perch: boolean; abilityId: string }
  /** A champion reeled in by its line is up on its perch (status `perch`). */
  | { t: "perch"; unit: number; x: number; z: number }
  /**
   * A champion came down: off a perch, out of the pull of its line, from a leap that gives it something for landing
   * (LeapAbility.landed), out of a vault. Its landing statuses are on.
   */
  | { t: "touchDown"; unit: number; x: number; z: number; abilityId: string }
  /** A struck counter vaults its champion to (toX, toZ) (CounterAbility.vault). */
  | { t: "vault"; unit: number; x: number; z: number; toX: number; toZ: number; abilityId: string }
  // ---------- Senba (a first draft) ----------
  /** A gate pair opened (the `gate` command): its companion hangs over the ring at (ax, az); the other is at (bx, bz). */
  | { t: "gateOpen"; id: number; ax: number; az: number; bx: number; bz: number; radius: number }
  /** A gate pair shut: its companion left, was killed, or was sent on to another place. */
  | { t: "gateClose"; id: number; ax: number; az: number; bx: number; bz: number }
  /** A gravity well closed and gave back the shots it had swallowed (GravityWellAbility.returns): `count` of them. */
  | { t: "wellReturn"; id: number; unit: number; x: number; z: number; count: number }
  /** A gravity well that is a gate (GravityWellAbility.throughGate) let a shot it swallowed out at (x, z), its owner's gate. */
  | { t: "wellPass"; dx: number; dz: number; id: number; unit: number; x: number; z: number }
  /** A crease was drawn (FoldOverAbility): through (x, z), along (ux, uz), its far side toward (nx, nz). */
  | { t: "foldSpawn"; id: number; unit: number; x: number; z: number; ux: number; uz: number; nx: number; nz: number; halfLength: number; depth: number; abilityId: string }
  /** The floor beyond a crease folded over. */
  | { t: "foldBurst"; id: number; unit: number; x: number; z: number; ux: number; uz: number; nx: number; nz: number; halfLength: number; depth: number; abilityId: string }
  /** A champion was put at its mirror image across a crease; `slam`: that place was solid, and it was set beside it. */
  | { t: "foldMove"; unit: number; fromX: number; fromZ: number; toX: number; toZ: number; slam: boolean }
  // ---------- Trill: cooldowns given back, a dome for shots, a fork, an undo ----------
  /**
   * A shot only allies catch (EncoreAbility), thrown by champion `by`, was caught at (x, z) for champion `unit`: the
   * ally it reached, or `by` itself when its own fork caught it. `slot` of `unit` is ready again, or null when there
   * was nothing to give back (the thrower's button is then on its shorter cooldown).
   */
  | { t: "encore"; unit: number; by: number; slot: AbilitySlot | null; x: number; z: number; abilityId: string | null }
  /** A dome that slows shots went up (SlowDomeAbility). */
  | { t: "domeSpawn"; id: number; x: number; z: number; radius: number; duration: number; abilityId: string }
  /** A fork landed and stands (the `fork` command): its hum reaches `radius`, its pulse `pulseRadius`. */
  | { t: "companionStand"; unit: number; x: number; z: number; radius: number; pulseRadius: number; duration: number }
  /** A standing fork was rung by its owner's shot: its pulse went off around (x, z). */
  | { t: "companionPulse"; unit: number; x: number; z: number; radius: number }
  /**
   * An undo (RewindAbility) by `unit` took champion `target` back from (fromX, fromZ) to (toX, toZ); `health`: what it
   * got back (0 when it had no less then than now).
   */
  | { t: "rewind"; unit: number; target: number; fromX: number; fromZ: number; toX: number; toZ: number; health: number; abilityId: string }
  /** A grab caught `target` and holds it overhead (HeaveAbility). */
  | { t: "heaveGrab"; unit: number; target: number; abilityId: string }
  /** The catch was thrown from (x, z) along (dx, dz). */
  | { t: "heaveThrow"; unit: number; target: number; x: number; z: number; dx: number; dz: number; abilityId: string };

export type SimEventType = SimEvent["t"];
