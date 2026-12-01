// @smash/sim — deterministic game simulation shared by client and server.
// createMatch(config) → state; step(state, inputs) → events. See docs/GAME_DESIGN.md §5.1.

export * from "./math.ts";
export * from "./rng.ts";
export * from "./tick.ts";
export * from "./events.ts";
export * from "./state.ts";
export { step, trainingCommand, type TrainingCommand } from "./match.ts";
export { canAct, coneOnHit, companionPushOf, isReady, releaseCharge } from "./abilities.ts";
export {
  abilityBlocked,
  abilityBlocker,
  blocked,
  blockerOf,
  canReceive,
  currentSlow,
  damageDealt,
  hasStatus,
  isInvulnerable,
  isMobility,
  isUnstoppable,
  setStatus,
  sightRange,
  stanceAbility,
  statFactor,
  statusOf,
  statusSlot,
  statusSpeedFactor,
  statusStrength,
  statusTime,
  type StatusEndReason,
} from "./status.ts";
export { blocker, clearLine, hitsSolid, obstacleDistance, obstaclePenetration, polylineDistance, reach, resolveSolid, tall, wallBehind } from "./geometry.ts";
export { blocksSight, eyeSees, hiddenInGrass, pointVisibleTo, sightLine, veiledFrom, visibleTo, watchers } from "./vision.ts";
export { arenaOf, arenaShape, caromOn, floorTiles, spawnsOf, spikedWall, tileAt, wallCorners, wallDistance, wallInradius, wallReach, type FloorTile, type WallDistance } from "./floor.ts";
export { daisRadius, labOn, layoutIdOf, padsOf, portalsOf, surfaceAt, surfaceOfTile, tileFlow, type LayoutId } from "./surfaces.ts";
export { centerHold, centerIncome, shardUseful, type CenterHold } from "./objectives.ts";
export { chargeLevel, strikeLines, strikeNumbers, type StrikeLine } from "./strike.ts";
export { ballPath, shotPath, shoveOutcome, shovePays, type PathForecast, type ShoveOutcome } from "./preview.ts";
export { bumperScale, cueSpeed, feedersOf, keepOutOfPockets, pocketAt, pocketRadius, pocketsOf, shoveGrowth } from "./carom.ts";
export { runBotMatch, type BotMatchOptions, type MatchResult } from "./headless.ts";
