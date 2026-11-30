// @smash/sim — deterministic game simulation shared by client and server.
// createMatch(config) → state; step(state, inputs) → events. See docs/GAME_DESIGN.md §5.1.

export * from "./math.ts";
export * from "./rng.ts";
export * from "./tick.ts";
export * from "./events.ts";
export * from "./state.ts";
export { step, trainingCommand, type TrainingCommand } from "./match.ts";
export { canAct, coneOnHit, companionPushOf, exAffordable, isReady } from "./abilities.ts";
export {
  abilityBlocked,
  blocked,
  canReceive,
  currentSlow,
  hasStatus,
  isInvulnerable,
  isMobility,
  isUnstoppable,
  setStatus,
  stanceAbility,
  statusOf,
  statusSlot,
  statusSpeedFactor,
  statusStrength,
  statusTime,
  type StatusEndReason,
} from "./status.ts";
export { blocker, clearLine, hitsSolid, obstacleDistance, obstaclePenetration, polylineDistance, reach, resolveSolid, tall, wallBehind } from "./geometry.ts";
export { blocksSight, hiddenInGrass, pointVisibleTo, sightLine, veiledFrom, visibleTo, watchers } from "./vision.ts";
export { floorTiles, tileAt, type FloorTile } from "./floor.ts";
export { labOn, layoutIdOf, padsOf, portalsOf, surfaceAt, surfaceOfTile, tileFlow, type LayoutId } from "./surfaces.ts";
export { shoveOutcome, slamCues, type ShoveOutcome, type SlamCue } from "./preview.ts";
export { runBotMatch, type BotMatchOptions, type MatchResult } from "./headless.ts";
