// The code effects of a whole champion's kit in one module (vfx/<championId>/index.ts), plugged into the view without
// touching Fx.ts or GameView.ts: it sees every sim event and every frame, may draw any projectile of its kit, and
// claims the events it draws, so the view leaves out its plain particles and flashes for them (their sounds, shakes,
// floating text and Spine effects stay). Krom's and Pyra's effects predate this and are wired in Fx.ts by hand.
// docs/VFX_GUIDE.md §9 ("A champion's module") and docs/PERFORMANCE.md.

import type { Vector3 } from "three";
import type { Ability, ChannelAbility } from "@smash/content";
import type { MatchState, Projectile, SimEvent } from "@smash/sim";
import type { RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";

/** What a champion's module is given, every call. */
export interface FxCtx {
  readonly kit: Kit;
  readonly state: MatchState;
  /** Where a unit, projectile or crate is drawn this frame (interpolated between ticks). */
  pos(e: { id: number; x: number; z: number }): { x: number; z: number };
  /** Metres drawn since the most recent sharp turn, stop or portal. */
  trail?(p: Projectile): number;
  /** Current world-space casting socket after animation. Absent in warm-up or fog. */
  focus?(id: number): Readonly<Vector3> | undefined;
  /** Units the fog of war hides from the viewer this frame: what is drawn on a unit is hidden with it. */
  readonly hidden: ReadonlySet<number>;
  /**
   * Whether the viewer sees (x, z) where unit `unitId` is or was, by the state now (fog of war, a veil): for an event
   * that moves a unit (a blink), whose end may lie in fog. `hidden` is the set as of the last frame drawn.
   */
  seen(unitId: number, x: number, z: number): boolean;
  /** Seconds of view time (for shaders' uTime). */
  readonly time: number;
  readonly viewerTeam: 0 | 1;
  /** A unit's champion (a companion's owner's): its two particle colours and its signature colour. */
  palette(unitId: number): { col: [RGB, RGB]; hex: string };
  /**
   * Plays the Spine effect `id` (vfx/spineManifest.ts) once at (x, z), its blow along the unit vector (dx, dz): for an
   * event of the kit that the view plays no Spine effect for itself, so a module lays a BoneGyre effect over its own
   * code effect (a hybrid). The id comes from the ability's `vfx`. False when there is none (or it is not loaded).
   */
  spine(id: string | undefined, x: number, z: number, dx?: number, dz?: number): boolean;
  /**
   * Where the fist of a champion's weapon hand is this frame, as its clip holds it: `at` the middle of the palm, `up`
   * the way a haft held in it points (out on the thumb's side), `out` the way its knuckles do. For a weapon of light a
   * module draws in a hand that carries none. False (and nothing written) when the champion has no such hand on screen.
   */
  fist(unitId: number, at: Vector3, up: Vector3, out: Vector3): boolean;
}

export interface ChampionFx {
  /**
   * Whether this module draws event `e` itself, in place of the view's plain particles, rings and flashes for it.
   * Decide by the event's ability (its `vfx.code`) or unit; claim only what the module really draws.
   */
  claims?(e: SimEvent, c: FxCtx): boolean;
  /** Every sim event of the frame's batch, in order. */
  event?(e: SimEvent, c: FxCtx): void;
  /** Every frame, after the sim has moved: what lasts (channels, statuses, companions, held areas). */
  frame?(c: FxCtx, dt: number): void;
  /**
   * A projectile in flight, every frame (any projectile: check it is one of the kit's). True when the module drew its
   * trail, so the view leaves out its plain sparks. A projectile whose ability's code lists the `flight` hook has no
   * core (projectileCore.ts): the module draws its head too.
   */
  projectile?(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean;
  /** Draws the head instead of the core. Other modules can still attach an effect such as Dragline's thread. */
  head?(p: Projectile, state: MatchState): boolean;
  /** A returned shot keeps its original ability ID. Only the returning kit draws its new flight and impact. */
  returns?(p: Pick<Projectile, "owner" | "abilityId">, state: MatchState): boolean;
  /**
   * How much of champion `unit`'s body is shown this frame: 1 all of it, 0 none (the effect stands in its place for a
   * moment: a flock it has come apart into, a paper frog), undefined when this module has nothing to say. Asked every
   * frame for every champion drawn; presentation only.
   */
  presence?(unit: number, c: FxCtx): number | undefined;
  /** A champion winding up an ability, every frame: drawn at (x, z), aiming (dx, dz), the wind-up `k` (0 to 1) filled. */
  cast?(unit: number, x: number, z: number, dx: number, dz: number, ability: Ability, k: number, c: FxCtx, dt: number): void;
  /** A champion channelling, every frame. */
  channel?(unit: number, x: number, z: number, ability: ChannelAbility, c: FxCtx, dt: number): void;
  /** Drops everything at once (a round ends, the view rewinds). */
  clear(): void;
  /**
   * Builds every effect of the kit once on `kit` (a kit that is never drawn nor updated), with made-up input, so that
   * each shader and texture is compiled and kept before the fight (vfx/warm.ts, docs/PERFORMANCE.md). Every material
   * variant the module can make must appear here.
   */
  warm(kit: Kit, c: FxCtx): void;
}

export type ChampionFxFactory = (kit: Kit) => ChampionFx;
