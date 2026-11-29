// Gameplay events emitted by step(). The client turns them into VFX, SFX, floating text and messages.
// They are plain data and carry positions so presentation never has to diff sim state.

import type { AbilitySlot, StatusId } from "@smash/content";
import type { Phase } from "./state.ts";
import type { StatusEndReason } from "./status.ts";

/** A status effect (statuses.ts), or "brace", reported when a champion braces (an action, not a status). */
export type StatusKind = StatusId | "brace";

export type ObstacleKind = "stone" | "wood" | "concrete" | "crate" | "wall" | "bumper" | "spikes";

export type ProjectileEndReason = "hit" | "blocked" | "swallowed" | "expired" | "split" | "hook";

export type TargetKind = "champion" | "companion" | "orb";

export type SimEvent =
  | { t: "phase"; phase: Phase; round: number }
  | { t: "countdown"; n: number }
  /** winner -1: both champions died in the same tick; nobody scores and the round is replayed. */
  | { t: "roundEnd"; winner: 0 | 1 | -1; score: [number, number] }
  | { t: "matchEnd"; winner: 0 | 1; score: [number, number] }
  | { t: "castStart"; unit: number; slot: AbilitySlot; abilityId: string }
  /** reason "cancelled": the player aborted it; "interrupted": stun, knockback, pull or death. */
  | { t: "castCancel"; unit: number; slot: AbilitySlot; abilityId: string; reason: "cancelled" | "interrupted" }
  | { t: "abilityFire"; unit: number; slot: AbilitySlot; abilityId: string; x: number; z: number; aimX: number; aimZ: number; empowered: boolean }
  /** A later shot of a volley (ProjectileAbility.burst); the first one is the abilityFire. */
  | { t: "burstShot"; unit: number; slot: AbilitySlot; abilityId: string; aimX: number; aimZ: number }
  | { t: "projectileSpawn"; id: number; owner: number; abilityId: string | null; x: number; z: number }
  | { t: "projectileEnd"; id: number; x: number; z: number; reason: ProjectileEndReason; heavy: boolean; abilityId: string | null; team: 0 | 1 }
  /** A piercing projectile went through a unit (it was hit) and flies on. */
  | { t: "projectilePierce"; id: number; x: number; z: number; abilityId: string | null; team: 0 | 1 }
  /** A ricocheting projectile bounced off a wall at (x, z). */
  | { t: "projectileBounce"; id: number; x: number; z: number; abilityId: string | null }
  /** `unit` turned an enemy projectile back: it is its own now. */
  | { t: "reflect"; unit: number; projectile: number; x: number; z: number }
  /** A trap was set: in plain sight until it arms. */
  | { t: "trapSet"; id: number; owner: number; x: number; z: number; radius: number; abilityId: string }
  /** A trap is gone: `sprung` on someone (an onHit follows), or worn out / dropped with its tile / replaced. */
  | { t: "trapEnd"; id: number; x: number; z: number; sprung: boolean; abilityId: string }
  | { t: "groundSpawn"; id: number; x: number; z: number; radius: number; abilityId: string }
  | { t: "groundBurst"; id: number; x: number; z: number; radius: number; abilityId: string; falling: boolean }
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
      /** Taken off the hit by damage reduction (a guard, a bristling back); 0 for an ordinary hit. */
      reduced: number;
      x: number;
      z: number;
      dot: boolean;
      /**
       * Where the hit physically came from, when it has a direction: the attacker (champion or companion),
       * a point behind a projectile on its path, the centre of a blast. Absent for burn, zone, rifts and slams.
       * `source` is who gets the credit, which for a companion is its owner standing somewhere else.
       */
      fromX?: number;
      fromZ?: number;
    }
  | { t: "meleeHit"; source: number; target: number; abilityId: string; empowered: boolean }
  /** A status was put on (or a stronger / longer one replaced it). */
  | { t: "status"; unit: number; status: StatusKind; duration: number }
  /** A status came off: its time ran out, it was used up (a counter, an empowered strike), broken (a shield) or cleansed. */
  | { t: "statusEnd"; unit: number; status: StatusId; reason: StatusEndReason }
  /** Health restored (regen). `source`: champion credited, or -1. */
  | { t: "heal"; unit: number; source: number; amount: number; x: number; z: number }
  /** A buff ability went off around (x, z); radius 0 = the caster alone. */
  | { t: "buff"; unit: number; x: number; z: number; radius: number; abilityId: string }
  | { t: "counter"; unit: number; attacker: number }
  /** A mark stack landed on `unit` (OnHit.mark); `stacks` is how many it carries now. */
  | { t: "mark"; unit: number; source: number; stacks: number }
  /** Quills stuck in the unit (OnHit.barbs): `stacks` of them now. */
  | { t: "barbs"; unit: number; source: number; stacks: number }
  /** `source` spent the marks on `unit` for `amount` extra damage. */
  | { t: "markBurst"; unit: number; source: number; stacks: number; amount: number; x: number; z: number }
  /** A veiled champion is seen again (it started an ability or took a direct hit). */
  | { t: "unveil"; unit: number }
  /** `stacks`: quills of the thrower's (status `quills`) the slam drove in, 0 when there were none. */
  | { t: "slam"; unit: number; x: number; z: number; stacks: number }
  | { t: "blink"; unit: number; fromX: number; fromZ: number; toX: number; toZ: number }
  | { t: "leapLand"; unit: number; x: number; z: number; radius: number; abilityId: string }
  | { t: "nova"; unit: number; x: number; z: number; radius: number; abilityId: string }
  /** A blow into the ground (SmashAbility) landed on the circle around (x, z). */
  | { t: "smash"; unit: number; x: number; z: number; radius: number; abilityId: string }
  | { t: "channelTick"; unit: number; x: number; z: number; radius: number; abilityId: string }
  | { t: "channelEnd"; unit: number }
  | { t: "death"; unit: number }
  | { t: "respawn"; unit: number }
  | { t: "companionDeath"; unit: number; killer: number }
  /** A companion appears beside its owner to carry out a command. */
  | { t: "companionSummon"; unit: number; x: number; z: number }
  /** The command is over and the companion leaves the field (unharmed). */
  | { t: "companionLeave"; unit: number; x: number; z: number }
  /** A rolling companion bounced off something. */
  | { t: "companionBounce"; unit: number; x: number; z: number }
  /** A companion curled up as cover where it was sent (the `post` command). */
  | { t: "companionCover"; unit: number; x: number; z: number; duration: number }
  /** A companion lying as cover was knocked on by its owner and rolls again, along (dx, dz). */
  | { t: "companionPush"; unit: number; x: number; z: number; dx: number; dz: number }
  /** A companion opened a gravity well. */
  | { t: "companionWell"; unit: number; x: number; z: number; radius: number; duration: number }
  | { t: "companionCommand"; unit: number; x: number; z: number }
  | { t: "companionAttack"; unit: number; target: number; heavy: boolean; x: number; z: number }
  | { t: "companionInteract"; kind: "split" | "pullCaster"; unit: number; x: number; z: number }
  | { t: "energy"; unit: number; amount: number }
  | { t: "obstacleHit"; id: number; kind: ObstacleKind; x: number; z: number }
  | { t: "obstacleBreak"; id: number; kind: ObstacleKind; x: number; z: number }
  /** A wall was raised by an ability. */
  | { t: "wallRaise"; id: number; x: number; z: number }
  /** A raised wall's time was up and it crumbled. */
  | { t: "wallExpire"; id: number; x: number; z: number }
  /** A wall was burst by its owner's line ability: everything within `radius` was hit. */
  | { t: "wallShatter"; id: number; x: number; z: number; radius: number; abilityId: string }
  /** A ring of walls went up around (x, z). */
  | { t: "wellOpen"; id: number; unit: number; x: number; z: number; radius: number; duration: number; abilityId: string }
  | { t: "ringRaise"; id: number; x: number; z: number; radius: number; duration: number; abilityId: string }
  | { t: "line"; unit: number; x0: number; z0: number; x1: number; z1: number; halfWidth: number; abilityId: string }
  /** A roll's spin is over and it is on its way to (toX, toZ). */
  | { t: "rollGo"; unit: number; x: number; z: number; toX: number; toZ: number; abilityId: string }
  /** A roll ran into `target` and threw it on. */
  | { t: "rollHit"; unit: number; target: number; abilityId: string }
  /** A roll is over: it arrived, hit someone or something, or was stopped. */
  | { t: "rollEnd"; unit: number; x: number; z: number }
  /** A bristling champion answered a hit in its guarded arc with a volley toward (aimX, aimZ). */
  | { t: "retaliate"; unit: number; x: number; z: number; aimX: number; aimZ: number; abilityId: string }
  /** A charge caught `target` and is carrying it along. */
  | { t: "dashHit"; unit: number; target: number; abilityId: string }
  /** Two things traded places. `target` is a unit id, `obstacle` an obstacle id; the one that does not apply is -1. */
  | { t: "swap"; unit: number; target: number; obstacle: number; ax: number; az: number; bx: number; bz: number }
  | { t: "lift"; unit: number; obstacle: number; x: number; z: number }
  /** A held crate was thrown, or put down (`thrown` false). */
  | { t: "release"; unit: number; obstacle: number; x: number; z: number; thrown: boolean }
  /** The floor under the obstacle is gone and it went down with it. */
  | { t: "obstacleFall"; id: number; x: number; z: number }
  /** Floor tiles (ids = indices into floorTiles) took damage and still hold. */
  | { t: "floorCrack"; tiles: number[] }
  /** Tiles broke: they stay solid for arena.floor.crumbleTime, then drop. */
  | { t: "floorCrumble"; tiles: number[] }
  /** Tiles dropped into the abyss: holes from now on. */
  | { t: "floorDrop"; tiles: number[] }
  | { t: "rimHit"; segment: number; x: number; z: number }
  /** A section of the arena wall is gone. `fell`: the floor under it dropped, rather than it being broken. */
  | { t: "rimBreak"; segment: number; x: number; z: number; fell: boolean }
  /** A unit went into the abyss (a death or companionDeath event follows). `by`: champion who shoved or pulled it there, or -1. */
  | { t: "fall"; unit: number; x: number; z: number; by: number }
  | { t: "crateBump"; id: number; x: number; z: number }
  | { t: "crateHit"; id: number; target: number; x: number; z: number }
  | { t: "orbSpawn" }
  | { t: "orbBreak"; by: number; heal: number; energy: number; x: number; z: number }
  /** The orb was shoved or pulled: it slides off from (x, z) at this velocity. */
  | { t: "orbShove"; x: number; z: number; vx: number; vz: number }
  /** The sliding orb rammed a unit. */
  | { t: "orbHit"; target: number; x: number; z: number }
  /** A crystal resonator broke and rang out (rules.resonator). */
  | { t: "resonator"; id: number; x: number; z: number; radius: number; floorRadius: number }
  | { t: "suddenDeath" }
  | { t: "riftOpen"; id: number }
  | { t: "riftWarn"; id: number }
  | { t: "riftErupt"; id: number }
  // ---------- the mechanics lab (GAME_DESIGN §2.6) ----------
  /** A bumper kicked a unit away (it touched it, or was thrown into it). (x, z): the point of contact. */
  | { t: "bumper"; id: number; unit: number; x: number; z: number }
  /** Something went through a portal. `unit`: the unit, or -1 for a crate or a projectile. */
  | { t: "portal"; unit: number; fromX: number; fromZ: number; toX: number; toZ: number }
  /** A jump pad threw a champion toward (toX, toZ). */
  | { t: "pad"; unit: number; x: number; z: number; toX: number; toZ: number }
  /** A powder barrel was broken: its fuse burns (rules.barrel.fuse). */
  | { t: "barrelLit"; id: number; x: number; z: number }
  /** A powder barrel blew up. */
  | { t: "explosion"; id: number; x: number; z: number; radius: number };

export type SimEventType = SimEvent["t"];
