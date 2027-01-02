// @smash/sim — deterministic game simulation shared by client and server.
// createMatch(config) → state; step(state, inputs) → events. See docs/ARCHITECTURE.md "Simulation core".

export * from "./math.ts";
export * from "./rng.ts";
export * from "./tick.ts";
export * from "./events.ts";
export * from "./state.ts";
export { plannedWalk } from "./botWalk.ts";
export { step, trainingCommand, type StepOptions, type TrainingCommand } from "./match.ts";
export { outsideZone } from "./hazards.ts";
export { pressTarget } from "./press.ts";
export { blinkTarget, canAct, canCommand, castChargeShare, castProgress, chargedLength, chargedReach, discRange, coneOnHit, comboLast, companionPushOf, isReady } from "./abilities.ts";
export { chargesLeft, effigyVictim, slotCooldown, smashRadius } from "./abilities.ts";
export {
  abilityBlocked,
  abilityBlocker,
  blocked,
  blockerOf,
  canReceive,
  currentSlow,
  damageDealt,
  hasStatus,
  powerReady,
  seesEnemies,
  overWalls,
  isInvulnerable,
  isMobility,
  lacksWeapon,
  isUnstoppable,
  setStatus,
  sightRange,
  stanceAbility,
  statFactor,
  statusOf,
  isSuppressed,
  statusSlot,
  statusSpeedFactor,
  statusStrength,
  statusTime,
  type StatusEndReason,
} from "./status.ts";
export { immaterialPhase, isImmaterial, type ImmaterialPhase } from "./immaterial.ts";
export { blocker, clearLine, hitsSolid, obstacleDistance, obstaclePenetration, polylineDistance, reach, resolveSolid, tall } from "./geometry.ts";
export { blocksSight, eyeSees, hiddenInGrass, pointVisibleTo, scented, seenBy, sightLine, trapVisibleTo, veiledFrom, visibleTo, watchers } from "./vision.ts";
export { arenaOf, arenaOutline, arenaShape, floorTiles, labFits, spawnsOf, spawnZoneOf, spikedWall, tileAt, wallAlong, wallCorners, wallDistance, wallInradius, wallReach, type FloorTile, type SpawnZone, type WallDistance } from "./floor.ts";
export { daisRadius, flowAt, gateOf, labOn, layoutIdOf, padsOf, portalsOf, surfaceAt, surfaceOfTile, tileFlow, type LayoutId } from "./surfaces.ts";
export { centerHold, centerIncome, essenceRadius, essenceUseful, shardUseful, type CenterHold } from "./objectives.ts";
export { discOf } from "./combat.ts";
export { shoveOutcome, type ShoveOutcome } from "./preview.ts";
export { contactAt, coverContact, coverTraits, type Contact, type Solid, type SolidsQuery } from "./solids.ts";
export { allyLanding, leapAlly, leapReach, leapsOffWall, perchable, recastOpen } from "./perch.ts";
export { seamPath, tripPath, needlePosition, type NeedleFlight } from "./stitch.ts";
export { secondPressOf, type SecondPress } from "./secondPress.ts";
export { createStats, recordStats, scoreOf, summarizeLastRound, summarizeMatch, summarizeRounds, type MatchStats, type PlayerStats, type SummaryRow } from "./stats.ts";
export { runBotMatch, type BotMatchOptions, type MatchResult } from "./headless.ts";
export { bloodMax } from "./blood.ts";
export { possessExit, possessedBy } from "./possess.ts";
export { veinCatch } from "./vein.ts";
export { mouthBlocks, mouthSpec } from "./mouth.ts";
export { melodySpec, tonesOf } from "./melody.ts";
export { rideHost, riderOf } from "./companions.ts";
export { burstingSpirit, hangingSpirit, spiritCommand, spiritEnemyHost, spiritHost, spiritOf, spiritOn } from "./spirit.ts";
export { flightLength, flightPoint, flingOf, planFlight, type FlingSpec } from "./fling.ts";
