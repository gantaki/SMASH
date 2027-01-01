// Everything readable on the ground: wind-up telegraphs, AoE markers, projectiles, shockwaves, scorch marks.
// Readability rules (docs/GAME_DESIGN.md §3 "Readability rules"): outline = team colour, fill = ability colour, fill progress = time left.

import { jawTrapModel } from "./trap.ts";
import { DurationArc, showDeployment } from "./vfx/DurationArc.ts";
import { TrailSpan } from "./vfx/TrailSpan.ts";
import { ShotLights, shotLight } from "./vfx/ShotLights.ts";
import { Threads } from "./Threads.ts";
import * as THREE from "three";
import { RiteSign } from "./bloodRite.ts";
import { abilityById, getChampion, rules, type Ability, type ChannelAbility } from "@smash/content";
import { projectileCore, type ProjectileCore } from "./vfx/projectileCore.ts";
import { TICK_DT, abilityOf, allyLanding, championById, companionOf, flightPoint, flingOf, planFlight, smashRadius, blinkTarget, castChargeShare, castProgress, chargedReach, discRange, companionPushOf, hitsSolid, leapReach, effigyVictim, burstingSpirit, onField, possessExit, possessedBy, reach, spiritCommand, spiritEnemyHost, spiritOf, trapVisibleTo, stanceAbility, statusOf, statusStrength, statusTime, type ChampionUnit, type Gate, type GroundEffect, type HazardZone, type MatchState, type Projectile, type Trap } from "@smash/sim";
import { ALLY, FOE, G, TAU, basic, discard, keep, rgb, sector, type RGB } from "./gfx.ts";
import { OUTLINE, arcBand, supportBand, chevron, headFill, headLine, headSize, ringBand, teeth } from "./telegraphShapes.ts";
import { INTERRUPT, LINGER, TELEGRAPH, drawsWindUp, edgeRing, holdFull, hush, clockRadius, isSupportArea, zoneLook, seenByOthers, seesWindUp, soften, telegraphVoice } from "./telegraph.ts";

/** Where a thrown stake will go in: a ring this much wider than the post, filling as it gets there. */
const STAKE_MARK = 0.35;
/** The height a projectile flies at (m): the rim under it is drawn this far down, a creature runs this far down. */
const FLIGHT_Y = 1.15;
/** The ring round a body with somebody inside (m). */
const POSSESSED_RING = 1.25;
/** The arrow of the way out of a body is never shorter than this (m): with the cursor on the host it still says which way. */
const EXIT_MIN = 1.2;
/** How big a sphere of blood is drawn, and how far to its side it swings on its way (m). */
const SPHERE_SIZE = 0.26;
const SPHERE_SWING = 1.4;
/** How high a vein runs, how wide it and the glow round it are, and the ring of one that holds her herself (m). */
const VEIN_Y = 1.15;
const VEIN_WIDTH = 0.09;
const VEIN_GLOW = 0.34;
const VEIN_RING = 1;
/** A line back to where an undo will set a champion down (RewindAbility): how wide it is drawn. */
const REWIND_LINE = 0.35;
import { characterModel, modelAnim, propModel } from "./characters.ts";
import { Animator } from "./animator.ts";
import type { Particles } from "./Particles.ts";
import { Boulder } from "./vfx/Boulder.ts";
import { CHAMPION_FX } from "./vfx/champions.ts";
import type { ChampionFx, FxCtx } from "./vfx/kits.ts";
import { Colosseum } from "./vfx/Colosseum.ts";
import { FaultLine } from "./vfx/FaultLine.ts";
import { Maul } from "./vfx/Maul.ts";
import { RaiseWall } from "./vfx/RaiseWall.ts";
import { Ram } from "./vfx/Ram.ts";
import { Stoneskin } from "./vfx/Stoneskin.ts";
import { BlinkTrail } from "./vfx/BlinkTrail.ts";
import { codeOn } from "./vfx/codeEffects.ts";
import type { SimEvent } from "@smash/sim";
import { FireShots } from "./vfx/FireShots.ts";
import { EnergyPillar } from "./vfx/EnergyPillar.ts";
import { FlameShield } from "./vfx/FlameShield.ts";
import { Firewall } from "./vfx/Firewall.ts";
import { Kit } from "./vfx/kit.ts";
import { Maelstrom } from "./vfx/Maelstrom.ts";
import { Meteor } from "./vfx/Meteor.ts";
import { Ramen } from "./vfx/Ramen.ts";

/** Quill Rain: the quills start to come down at this share of the delay, this many a second per meter of radius. */
const QUILL_FALL_FROM = 0.45;
const QUILL_FALL_RATE = 26;
/** What a delayed area draws falling on it (GroundAoeAbility.falling). */
const groundFalls = (abilityId: string) => {
  const a = abilityById(abilityId);
  return a?.kind === "groundAoe" ? a.falling : undefined;
};

const DEG = Math.PI / 180;

interface Transient {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  t: number;
  dur: number;
  opacity: number;
}

interface ProjectileView {
  trail: TrailSpan;
  sparks: number;
  light: ReturnType<typeof shotLight>;
  returned?: ChampionFx;
  group: THREE.Group;
  /** The boiling ball of light a projectile is, with its halo. A quill has none: the shaft is what is read. */
  core?: ProjectileCore;
  /** Drawn as a quill: turned to the way it flies, with a thinner trail. */
  quill: boolean;
  /** Drawn as a bullet: a bright point with a short tracer behind it, turned to the way it flies; nothing else trails it. */
  bullet?: { glow: THREE.Mesh; streak: THREE.Mesh; length: number };
  /** Drawn as a model cut from its champion's (a thrown axe): this part spins flat as it flies, with no trail. */
  prop?: THREE.Object3D;
  /** A prop that flies point first instead (a harpoon): turned to the way it flies, not spun. */
  propPointFirst?: boolean;
  /** A prop that is an animated creature (Borza's Pack, drawn as her Hound): its clips, run at its speed. */
  runner?: Animator;
  chain?: THREE.Line;
  col: [RGB, RGB];
  heavy: boolean;
}

interface GroundView {
  id: number;
  group: THREE.Group;
  fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  timed: boolean;
  closing: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Ultimates drawn by their own effect (vfx/): the Meteor's rock, the ramen pot, the Maelstrom's whirlpool. */
  look?: "rock" | "pot" | "pool" | "quills";
  /** How loud it is for the viewer (telegraphVoice): the parts set every frame are multiplied by it. */
  voice: number;
  col: [RGB, RGB];
  hex: string;
}

interface CastView {
  group: THREE.Group;
  abilityId: string;
  progress: THREE.Object3D;
  kind: Ability["kind"];
  /** For a telegraph whose length follows the cursor (a charge): the part that is stretched along it. */
  stretch?: THREE.Object3D;
  /** A lane's head (LaneHead). */
  head?: LaneHead;
  /** A fan of shots: the fill of every ray (`progress` is one of them); they grow together. */
  rays?: THREE.Object3D[];
  /**
   * A hall of mirrors: the spot at each place of its ring, in the ring's order (one is hidden where the place is inside
   * something solid), their fills, and the mark on the place its caster will take, shown to its own team only.
   */
  spots?: { spot: THREE.Object3D; fill: THREE.Object3D }[];
  mine?: THREE.Object3D;
  /** A tongue: the circle at its tip, where an ally is swallowed. */
  tip?: THREE.Object3D;
  /** An effigy being raised: the mark on whoever it will stand for, moved to that champion every frame. */
  mark?: THREE.Object3D;
}

/**
 * The head at the end of a lane (telegraphShapes.ts): it rides the end of the path as it grows. A held one (a charge, a
 * drawn shot, a curling roll) is filled, rides the end of how far the hold would go now, and lights up in its ability's
 * colour when the hold is full; a charge's path has chevrons in it.
 */
interface LaneHead {
  root: THREE.Group;
  line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** The head filled as its lane is, while a hold grows. */
  holding: THREE.Mesh;
  /** The head filled in the ability's colour, lit: a full hold. */
  filled: THREE.Mesh;
  /** The head's length: the lane's edges stop this far short of the end. */
  long: number;
  team: THREE.Color;
  lit: THREE.Color;
  chevrons?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
}

/** What a lane is drawn with besides its edges: a head, chevrons (out to `chevrons` metres). */
interface LaneParts {
  head?: boolean;
  chevrons?: number;
}

/** A strip on the ground from a point along a direction: the path of a charge, a roll, a pounce. */
interface StripView {
  group: THREE.Group;
  /** Its head (LaneHead); with one, its length is set by `setLane`. */
  head?: LaneHead;
  /** Scaled along z to the strip's length. */
  stretch: THREE.Group;
  /** Scaled along z from 0 to 1 as the moment comes. */
  fill: THREE.Mesh;
}

/** Run to Ground follows the simulated hound, including missed bites and blocked pursuit. */
interface MaulView {
  group: THREE.Group;
  runner?: Animator;
  bites: number;
  tick: number;
}

interface TimedArea {
  group: THREE.Group;
  timer: DurationArc;
}

interface AreaView {
  group: THREE.Group;
  fill?: THREE.Mesh;
}

/** A companion held on its owner's line: the line to it (unless the ability's code effect draws a chain), the legs of the swing it will make. */
interface YankView {
  group: THREE.Group;
  chain: THREE.Line;
  legs: StripView[];
}

/** A full circle of a swing is drawn in this many legs (a shorter one in its share of them, two at least). */
const YANK_LEGS = 24;

interface TrapView {
  group: THREE.Group;
  edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  iron: THREE.MeshBasicMaterial;
}

interface ZoneView {
  group: THREE.Group;
  fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** How loud it is for the viewer (telegraphVoice). */
  voice: number;
}

/** A gate pair held by a companion (the `gate` command): its two rings and the thread between them. */
interface GateView {
  group: THREE.Group;
  ends: { ring: THREE.Group; rim: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; timer: DurationArc }[];
  link: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
}

/** How wide the crease of a fold-over is drawn, and the size of the arrow across it (presentation). */
const FOLD_CREASE = 0.14;
const FOLD_ARROW = 1.6;

/**
 * A quill-shaped projectile's parts, along +z: a cone with its base at the origin and its point at z = 1 (radius 1),
 * and a short tube around the origin. Scaled to the quill's thickness and length.
 */
const QUILL = {
  cone: new THREE.ConeGeometry(1, 1, 7).rotateX(Math.PI / 2).translate(0, 0, 0.5),
  band: new THREE.CylinderGeometry(1, 1, 1, 7, 1, true).rotateX(Math.PI / 2),
};
/** A thrown prop's turns a second (an axe at 18 m/s turns about twice over 10 m). */
const PROP_SPIN = 3.5;
/** The core a prop is drawn as before its model has loaded (its `size` is the model's length). */
const PROP_CORE = 0.26;

/** Seconds a quill's trail lives: at a quill's speed, about a meter and a half behind it. */
const QUILL_WISP = 0.07;
/** The dark band between a quill's shaft and its tip. */
const QUILL_BAND = 0x2a211a;

/** How far out the guarded arc of a bristle stance is drawn (presentation: the stance has no reach of its own). */
const BRISTLE_ARC = 2.4;

/**
 * Spit Out's wind-up: how wide its strip is, and how long for a thing that has no reach of its own (a crate, a caught
 * shot). A tongue's strip is at least this long, with the cursor on its champion.
 */
const SPIT_WIDTH = 0.8;
const SPIT_REACH = 6;
const TONGUE_MIN_MARK = 1;
const chainMat = keep(new THREE.LineBasicMaterial({ color: 0xd9b25a }));

export class Fx {
  readonly group = new THREE.Group();
  /** Effects drawn in code (vfx/), on one shared kit. */
  readonly kit: Kit;
  readonly meteor: Meteor;
  readonly firewall: Firewall;
  /** Code effects an ability names through `vfx.code` (vfx/codeEffects.ts). */
  readonly blinkTrail: BlinkTrail;
  /** Units the fog of war hides from the viewer this frame (GameView's): what is drawn on a unit is hidden with it. */
  hidden: ReadonlySet<number> = new Set();
  focus?: FxCtx["focus"];
  /** The training range's switch: basic attacks' wind-ups are drawn on the ground too (telegraph.ts drawsWindUp). */
  basicTelegraphs = false;
  /** The viewer's champion (set by GameView), or null: an ally's telegraphs are drawn quieter than its own (telegraphVoice). */
  viewer: number | null = null;
  /** Whether the viewer sees (x, z) as unit `id` would be seen there, by `state` now (set by GameView: fog of war). */
  seenAt?: (state: MatchState, id: number, x: number, z: number) => boolean;
  /** Where a champion's weapon hand is on screen (FxCtx.fist): the view's, which has the models. */
  fistOf?: (id: number, at: THREE.Vector3, up: THREE.Vector3, out: THREE.Vector3) => boolean;
  /** Plays a Spine effect once (set by GameView: its SpineFx and camera), for a module's FxCtx.spine. */
  playSpine?: (id: string | undefined, x: number, z: number, dx: number, dz: number) => boolean;
  readonly fireShots: FireShots;
  readonly flameShield: FlameShield;
  /** A champion of the viewer's team fills its energy bar: a column of the bar's gold around it (vfx/EnergyPillar.ts). */
  readonly energyPillar: EnergyPillar;
  /** Whether each champion of the viewer's team had a full bar last frame: the column plays as it fills, not while it is full. */
  private readonly energyFull = new Map<number, boolean>();
  /** Krom's kit (earth.ts): each drawn for the ability that names it through `vfx.code`. */
  readonly maul: Maul;
  readonly raiseWall: RaiseWall;
  readonly ram: Ram;
  readonly stoneskin: Stoneskin;
  readonly faultLine: FaultLine;
  readonly boulder: Boulder;
  /** The champions' modules of code effects (vfx/kits.ts, vfx/champions.ts). */
  readonly kits: readonly ChampionFx[];
  /** What the modules are given; refreshed every frame (`pos` interpolates as the frame's sync does). */
  private ctx: FxCtx;
  /** Called every frame for each champion that is channelling, with where it is drawn: the view hangs the channel's own effect on it. */
  onChannel: ((unit: number, x: number, z: number, ability: ChannelAbility) => void) | null = null;
  /**
   * Called every frame for each champion winding up an ability, with where it is drawn, its aim (a unit vector) and
   * how far the wind-up has filled (0 to 1): the view hangs the ability's own wind-up effect on it.
   */
  onCast: ((unit: number, x: number, z: number, dx: number, dz: number, ability: Ability, k: number) => void) | null = null;
  /**
   * Called every frame for each projectile in flight, with where it is drawn and its direction (a unit vector).
   * Returns true when the view draws the projectile's trail itself, so the plain sparks are left out.
   */
  onProjectile: ((p: Projectile, x: number, z: number, dx: number, dz: number) => boolean) | null = null;
  readonly maelstrom: Maelstrom;
  readonly colosseum: Colosseum;
  readonly ramen: Ramen;
  private readonly transients: Transient[] = [];
  private readonly shotLights = new ShotLights();
  private readonly projectiles = new Map<number, ProjectileView>();
  private readonly threads = new Map<number, Threads>();
  private readonly grounds = new Map<number, GroundView>();
  private readonly zones = new Map<number, ZoneView>();
  /** Jaw traps (TrapAbility): the iron jaws on the floor, and the ring that fills while they arm. */
  private readonly traps = new Map<number, TrapView>();
  private readonly casts = new Map<number, CastView>();
  /** Telegraphs of wind-ups cut short, turned red and fading (INTERRUPT), with the opacity each mesh had. */
  private readonly cuts: { group: THREE.Group; t: number; base: [THREE.MeshBasicMaterial, number][] }[] = [];
  private readonly leaps = new Map<number, AreaView>();
  /** Bracing champions (the burst to come), Colosseums and gravity wells: areas that last a while. */
  private readonly braces = new Map<number, AreaView>();
  /** Melted champions: the area the rise will touch, filling up as it comes. */
  private readonly melts = new Map<number, AreaView>();
  /** Bristling champions: the arc their quills guard. */
  private readonly bristles = new Map<number, TimedArea>();
  /** Rolls spinning up: the path to come. */
  private readonly rolls = new Map<number, StripView>();
  private readonly arenas = new Map<number, AreaView>();
  private readonly wells = new Map<number, TimedArea>();
  private readonly deployments = new Map<number, TimedArea>();
  /** A mine (the `chase` command): how near is too near while it lies, and how far its blast reaches once it runs. */
  private readonly mines = new Map<number, AreaView>();
  private readonly mineBlasts = new Map<number, AreaView>();
  private readonly sinks = new Map<number, TimedArea>();
  /** Where a commanded companion is about to go: the Boulder's roll, the Hound's pounce. */
  private readonly paths = new Map<number, StripView>();
  private readonly stakeMarks = new Map<number, AreaView>();
  /** Domes that slow shots (SlowDomeAbility), by dome id. */
  private readonly domes = new Map<number, AreaView>();
  /** Champions with somebody inside them (PossessAbility), by the id of whoever is in there: a ring at their feet, closing with the time. */
  private readonly possessed = new Map<number, AreaView>();
  /** The way out of a body, for her own side: where she comes out if she leaves now, by the id of whoever is in there. */
  private readonly exits = new Map<number, StripView>();
  /** The ground a bat patrols, by the bat's id. */
  private readonly patrols = new Map<number, AreaView>();
  /** Spheres of blood on their way to friends (GroundAoeAbility.spheres): each swings out to its own side on the way. */
  private readonly spheres = new Map<number, { group: THREE.Group; from: number; side: number }>();
  /** Veins (VeinAbility), by `<her id>:<whom it holds>`: a line between the two, or a ring round her when it holds herself. */
  private readonly veins = new Map<string, { group: THREE.Group; line?: THREE.Object3D }>();
  /** The sign of a rite being drawn (bloodRite.ts), by the id of its ground effect. */
  private readonly rites = new Map<number, RiteSign>();
  /** Standing forks (the `fork` command), by companion id: the reach of the pulse, and the hum's ring round it. */
  private readonly forks = new Map<number, AreaView>();
  /** An undo being wound up (RewindAbility): a line from each champion it will take back to where it will stand, by champion id. */
  private readonly rewinds = new Map<number, StripView & { end: THREE.Mesh }>();
  private readonly channels = new Map<number, AreaView>();
  /** Gate pairs held by companions, and creases waiting to fold over (Senba). */
  private readonly gates = new Map<number, GateView>();
  private readonly folds = new Map<number, AreaView>();
  /** A catch held overhead (a grab): the path it will be thrown along. */
  private readonly heaves = new Map<number, StripView>();
  /** One pursuing hound per quarry. */
  private readonly mauls = new Map<number, MaulView>();
  /** A companion held on its owner's line before he rips it out (Rosmar's Anchor): the line, and the way it will fly. */
  private readonly yanks = new Map<number, YankView>();

  constructor(
    private readonly particles: Particles,
    private readonly viewerTeam: 0 | 1,
  ) {
    this.kit = new Kit(particles);
    // A hook's chain (and the thread of a line that reels its caster in) is made when its shot is. One that is hidden
    // from the start has its program compiled by the scene's warm-up (vfx/warm.ts warmHidden), not in the middle of
    // a fight (docs/PERFORMANCE.md §1): the hook had no champion until Rosmar, Chanchu and Atrax, and nothing warmed it.
    const warmChain = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3)), chainMat);
    warmChain.visible = false;
    warmChain.frustumCulled = false;
    this.group.add(warmChain, this.shotLights.mesh);
    this.meteor = new Meteor(this.kit);
    this.firewall = new Firewall(this.kit);
    this.blinkTrail = new BlinkTrail(this.kit);
    this.fireShots = new FireShots(this.kit);
    this.flameShield = new FlameShield(this.kit);
    this.energyPillar = new EnergyPillar(this.kit);
    this.maelstrom = new Maelstrom(this.kit);
    this.colosseum = new Colosseum(this.kit);
    this.ramen = new Ramen(this.kit);
    this.maul = new Maul(this.kit);
    this.raiseWall = new RaiseWall(this.kit);
    this.ram = new Ram(this.kit);
    this.stoneskin = new Stoneskin(this.kit);
    this.faultLine = new FaultLine(this.kit);
    this.boulder = new Boulder(this.kit);
    this.kits = CHAMPION_FX.map((f) => f(this.kit));
    this.ctx = this.makeCtx(null, 0, (e) => e);
    this.group.add(this.kit.group);
  }

  private makeCtx(state: MatchState | null, time: number, pos: (e: { id: number; x: number; z: number }) => { x: number; z: number }): FxCtx {
    const self = this;
    return {
      kit: this.kit,
      get state() {
        return state ?? self.lastState!;
      },
      pos,
      hidden: this.hidden,
      trail: p => this.projectiles.get(p.id)?.trail.distance ?? 0,
      focus: this.focus,
      seen: (id, x, z) => this.seenAt?.(state ?? self.lastState!, id, x, z) ?? true,
      time,
      viewerTeam: this.viewerTeam,
      palette: (id) => this.paletteOf(state ?? this.lastState!, id, "#ffffff"),
      spine: (id, x, z, dx = 1, dz = 0) => this.playSpine?.(id, x, z, dx, dz) ?? false,
      fist: (id, at, up, out) => this.fistOf?.(id, at, up, out) ?? false,
    };
  }

  private lastState: MatchState | null = null;

  /** Whether ability `id` is drawn by its champion's module (its `vfx.code` lists the `kit` hook). */
  kitCode(id: string | null | undefined): boolean {
    return !!id && codeOn(abilityById(id)?.vfx?.code, "kit");
  }

  /** How much of champion `unit`'s body is shown (ChampionFx.presence): the least any module says, 1 when none speaks. */
  presence(unit: number): number {
    let p = 1;
    for (const k of this.kits) {
      const q = k.presence?.(unit, this.ctx);
      if (q !== undefined && q < p) p = q;
    }
    return Math.max(0, p);
  }

  /** Whether a champion's module draws event `e` itself: the view then leaves out its plain particles and flashes. */
  claims(e: SimEvent, state: MatchState): boolean {
    this.lastState = state;
    this.ctx = this.makeCtx(state, this.kit.time, this.ctx.pos);
    for (const k of this.kits) if (k.claims?.(e, this.ctx)) return true;
    return false;
  }

  /** A contact can happen before a shot has its first frame. */
  returnedShot(e: Extract<SimEvent, { t: "projectileEnd" }>, state: MatchState): ChampionFx | undefined {
    const view = this.projectiles.get(e.id);
    if (view || e.owner === undefined) return view?.returned;
    const p = { owner: e.owner, abilityId: e.abilityId };
    return this.kits.find(k => k.returns?.(p, state));
  }

  /** A returned projectile must not play the original spell's impact a second time. */
  kitEvent(e: SimEvent, state: MatchState): void {
    this.lastState = state;
    const returned = e.t === "projectileEnd" && e.reason !== "swallowed" ? this.returnedShot(e, state) : undefined;
    if (returned) returned.event?.(e, this.ctx);
    else for (const k of this.kits) k.event?.(e, this.ctx);
  }

  /** The context the warm-up builds the modules' effects with (vfx/warm.ts). */
  warmCtx(state: MatchState): FxCtx {
    return this.makeCtx(state, 0, (e) => e);
  }

  /**
   * One of each thing this class builds only when it first shows, for the champions of the match: the telegraph of every
   * button (its EX version and a full mouth's too) and a trap on the floor. Part of the
   * effects' warm-up (vfx/warm.ts), so the first wind-up of the fight compiles nothing (docs/PERFORMANCE.md §1).
   */
  warmViews(state: MatchState): THREE.Object3D {
    const root = new THREE.Group();
    const add = (make: () => { group: THREE.Object3D } | null): void => {
      try {
        const v = make();
        if (v) root.add(v.group);
      } catch (e) {
        console.warn("[telegraph warm-up]", e);
      }
    };
    for (const u of state.units) {
      if (u.kind !== "champion") continue;
      const def = getChampion(u.champion);
      for (const a of [...Object.values(def.abilities), def.mouth?.spit]) {
        if (!a) continue;
        add(() => this.makeCast(u, a));
        const ex = "ex" in a ? (a.ex as Ability | undefined) : undefined;
        if (ex) add(() => this.makeCast(u, ex));
        if (a.kind === "groundAoe" && a.spheres) add(() => new RiteSign(a.radius, a.color, 1));
        if (a.kind === "vein") for (const self of [false, true]) add(() => this.makeVein(u, a.color, self));
      }
    }
    add(() => this.makeTrap({ id: -1, owner: -1, team: 0, x: 0, z: 0, radius: 1, age: 0, armTime: 1, duration: 1, revealRange: 1, onHit: { damage: 0 }, abilityId: "" }));
    // Their geometry is made for the ability's own metres and kept: it goes up now, not on the first wind-up.
    root.traverse((o) => (o.userData.ownUpload = true));
    return root;
  }

  /** A champion's particle pair and signature colour, for its effects. */
  private paletteOf(state: MatchState, unitId: number, fallback: string): { col: [RGB, RGB]; hex: string } {
    let owner = state.units.find((u) => u.id === unitId);
    // A companion is drawn in its owner's colours.
    if (owner?.kind === "companion") {
      const of = owner.owner;
      owner = state.units.find((u) => u.id === of);
    }
    const champ = owner?.kind === "champion" ? getChampion(owner.champion) : undefined;
    return champ ? { col: [rgb(champ.particles[0]), rgb(champ.particles[1])], hex: champ.color } : { col: [rgb(fallback), rgb("#fff0d6")], hex: fallback };
  }

  private teamColor(team: 0 | 1): number {
    return team === this.viewerTeam ? ALLY : FOE;
  }

  // ---------- transient effects ----------

  private transient(mesh: Transient["mesh"], dur: number): void {
    this.group.add(mesh);
    this.transients.push({ mesh, t: 0, dur, opacity: mesh.material.opacity });
  }

  /** Expanding ring. */
  wave(x: number, z: number, r: number, color: THREE.ColorRepresentation, dur = 0.35, thick = false): void {
    this.kit.wave(x, z, r * 0.3, r, dur, color, 0.85, thick, 0.07);
  }

  /** Filled circle that flashes and fades: shows exactly what area was hit. */
  disc(x: number, z: number, r: number, color: THREE.ColorRepresentation, dur = 0.3, opacity = 0.5): void {
    const m = new THREE.Mesh(G.circle, basic(color, opacity, true));
    m.position.set(x, 0.06, z);
    m.scale.set(r, 1, r);
    this.transient(m, dur);
  }

  /** A rectangle that flashes and fades: `width` across, `length` along `face` from (x, z). */
  slab(x: number, z: number, face: number, width: number, length: number, color: THREE.ColorRepresentation, dur = 0.35, opacity = 0.5): void {
    const m = new THREE.Mesh(G.line, basic(color, opacity, true));
    m.position.set(x, 0.06, z);
    m.rotation.y = face;
    m.scale.set(width, 1, length);
    this.transient(m, dur);
  }

  /** A thin thread in the air between two points that fades: a line reeling somebody in. */
  strand(x0: number, z0: number, x1: number, z1: number, color: THREE.ColorRepresentation, dur = 0.3): void {
    const m = new THREE.Mesh(G.line, basic(color, 0.9, true));
    m.position.set(x0, 1.15, z0);
    m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    m.scale.set(0.07, 1, Math.max(0.01, Math.hypot(x1 - x0, z1 - z0)));
    this.transient(m, dur);
  }

  /** Dark burn mark left on the floor. */
  scorch(x: number, z: number, r: number, dur = 4.5): void {
    const m = new THREE.Mesh(G.circle, basic(0x180b05, 0.4));
    m.position.set(x, 0.021, z);
    m.renderOrder = -1;
    m.scale.set(r, 1, r);
    this.transient(m, dur);
  }

  /** Melee arc flash. */
  cone(x: number, z: number, face: number, range: number, half: number, color: THREE.ColorRepresentation, opacity = 0.55): void {
    this.kit.swing(x, z, face, range, half, color, opacity);
  }

  /** Explosion: debris, hot core, shockwave, area flash. */
  boom(x: number, z: number, r: number, col: readonly [RGB, RGB], ring: THREE.ColorRepresentation = 0xffa050): void {
    const p = this.particles;
    p.emit(x, 0.6, z, { n: Math.round(22 + r * 18), spd: 3 + r * 2.4, up: 0.9, vy: 1, col: col[0], col2: col[1], life: 0.6, size: 0.5 + r * 0.1, drag: 2.5, grav: 5, jit: r * 0.6 });
    p.emit(x, 0.6, z, { n: 4, spd: 0.3, col: [1, 0.85, 0.6], life: 0.16, size: Math.min(5, r * 1.5) });
    this.wave(x, z, r * 1.15, ring, 0.4, r > 1.5);
    if (r > 1.5) {
      this.disc(x, z, r, ring, 0.35, 0.55);
      this.scorch(x, z, r * 0.9);
    }
  }

  // ---------- views synced to sim state ----------

  private makeProjectile(p: Projectile, state: MatchState): ProjectileView {
    const group = new THREE.Group();
    // A shot whose head a code effect draws in flight has no head of the view's own: no core, quill, bullet or prop.
    const returned = this.kits.find(k => k.returns?.(p, state));
    const drawn = !!returned || codeOn(this.shotCode(p, state), "flight") || this.kits.some((k) => k.head?.(p, state));
    const quill = !drawn && p.visual.shape === "quill";
    const bullet = !drawn && p.visual.shape === "bullet";
    // Until the prop's model has loaded it is drawn as a plain core.
    // A creature for a prop (an animated model, not a cut one) runs on the floor on its own clips.
    const creature = !drawn && p.visual.shape === "prop" && p.visual.prop && modelAnim(p.visual.prop) ? characterModel(p.visual.prop) : null;
    const runner = creature?.clips.length ? new Animator(creature.model, creature.clips, modelAnim(p.visual.prop!)!.gait) : undefined;
    if (creature && runner) {
      creature.model.position.y = -FLIGHT_Y;
    }
    const prop = creature && runner ? creature.model : !drawn && p.visual.shape === "prop" && p.visual.prop ? (propModel(p.visual.prop, p.visual.size) ?? undefined) : undefined;
    const coreSize = p.visual.shape === "prop" ? PROP_CORE : p.visual.size;
    // A shot drawn by a code effect in flight has no core: the effect draws its head.
    let tracer: ProjectileView["bullet"];
    const core = quill || bullet || prop || drawn ? undefined : projectileCore(p.visual.core, p.visual.glow, coreSize, p.id);
    const spin = prop ? new THREE.Group().add(prop) : undefined;
    if (spin) group.add(spin);
    else if (quill) {
      // A quill, point first along +z (the view turns the group to the flight), from -len/2 to +len/2: mostly its
      // long tip in the glow colour, then a dark band, and a short bone root behind it (under a third of the length).
      const len = p.visual.length ?? 1;
      const r = p.visual.size * (p.visual.heavy ? 1.42 : 1.23);
      const shaft = new THREE.Mesh(QUILL.cone, basic(p.visual.core));
      shaft.scale.set(r, r, len * 0.83);
      shaft.position.z = -len * 0.33;
      const root = new THREE.Mesh(QUILL.cone, basic(p.visual.core));
      root.scale.set(r, r, len * 0.17);
      root.rotation.y = Math.PI;
      root.position.z = -len * 0.33;
      const band = new THREE.Mesh(QUILL.band, basic(QUILL_BAND));
      band.scale.set(r * 0.95, r * 0.95, len * 0.08);
      band.position.z = -len * 0.16;
      const tip = new THREE.Mesh(QUILL.cone, basic(p.visual.glow));
      tip.scale.set(r * 0.9, r * 0.9, len * 0.65);
      tip.position.z = -len * 0.13;
      group.add(shaft, root, band, tip);
    } else if (bullet) {
      // A bullet, flying along +z (the view turns the group to the flight): a small hot point, and behind it a tracer
      // that tapers to nothing: a soft wide one in the glow colour and a thin bright one inside it.
      const len = p.visual.length ?? 1;
      const r = Math.max(p.visual.size, p.radius * (p.visual.heavy ? 0.37 : 0.24));
      const head = new THREE.Mesh(G.sphere, basic(p.visual.core));
      head.scale.set(r * 1.5, r * 1.5, r * 2.6);
      const glow = new THREE.Mesh(QUILL.cone, basic(p.visual.glow, 0.38, true));
      glow.scale.set(r * 2.35, r * 2.35, len);
      glow.rotation.y = Math.PI;
      const streak = new THREE.Mesh(QUILL.cone, basic(p.visual.core, 0.9, true));
      streak.scale.set(r * 0.7, r * 0.7, len * 0.81);
      streak.rotation.y = Math.PI;
      tracer = { glow, streak, length: len };
      group.add(glow, streak, head);
    } else if (core) group.add(core.group);
    const owner = state.units.find((u) => u.id === p.credit);
    const champ = owner?.kind === "champion" ? getChampion(owner.champion) : undefined;
    // No mark on the floor under a shot in flight, anybody's: a skill-shot is read off the shot itself, not telegraphed
    // (telegraph.ts seenByOthers).
    this.group.add(group);
    const view: ProjectileView = {
      trail: new TrailSpan(),
      sparks: 0,
      light: returned ? undefined : shotLight(p),
      returned,
      group,
      core,
      quill,
      bullet: tracer,
      prop: spin,
      propPointFirst: p.visual.spin === false,
      runner,
      col: champ ? [rgb(champ.particles[0]), rgb(champ.particles[1])] : [rgb(p.visual.glow), rgb(p.visual.glow)],
      heavy: !!p.visual.heavy,
    };
    // (A line that reels its caster in is drawn as a thread back to him, like a hook's chain.)
    if (!returned && (p.hook || p.tether) && !codeOn(this.shotCode(p, state), "chain")) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      view.chain = new THREE.Line(geo, chainMat);
      view.chain.frustumCulled = false;
      this.group.add(view.chain);
    }
    return view;
  }

  private makeGround(g: GroundEffect, state: MatchState): GroundView {
    const a = abilityById(g.abilityId);
    const team = this.teamColor(g.team);
    const color = a?.color ?? "#ff7a2b";
    const group = new THREE.Group();
    const rim = this.rim(g.radius, team, 0.14);
    const edge = rim.userData.edge as GroundView["edge"];
    const owner = championById(state, g.owner);
    const spells = owner && getChampion(owner.champion).abilities;
    const timed = !!spells && [spells.q, spells.e].some(spell => spell?.id === g.abilityId || spell?.ex?.id === g.abilityId);
    if (timed) {
      edge.material.blending = THREE.NormalBlending;
      edge.renderOrder = 5;
    }
    const fill = new THREE.Mesh(G.circle, basic(color, 0.42, true));
    fill.position.y = 0.004;
    // The clock reaches the fixed edge at detonation.
    const closing = new THREE.Mesh(timed ? edgeRing(g.radius, 0.105) : G.hairline, basic(0xffffff, 0, !timed));
    if (timed) closing.renderOrder = 4;
    closing.position.y = 0.018;
    group.add(rim, fill, closing);
    soften(group);
    const voice = this.voiceOf(g.team, g.owner);
    hush(group, voice);
    group.position.set(g.x, 0.03, g.z);
    this.group.add(group);
    // An area drawn by its champion's module has no look of the older effects.
    const look = this.kitCode(g.abilityId) ? undefined : g.falling ? (g.leaveZone ? "pot" : groundFalls(g.abilityId) === "quills" ? "quills" : "rock") : g.drag > 0 ? "pool" : undefined;
    const view: GroundView = { id: g.id, group, fill, edge, timed, closing, look, voice, ...this.paletteOf(state, g.owner, color) };
    return view;
  }

  /** A vein of `u`'s: a line to be stretched along +z from 0 to 1, or a ring when it holds herself. */
  private makeVein(u: ChampionUnit, color: string, self: boolean): { group: THREE.Group; line?: THREE.Object3D } {
    if (self) return this.makeArea(VEIN_RING, u.team, color, true);
    const group = new THREE.Group();
    const line = new THREE.Group();
    const glow = new THREE.Mesh(G.line, basic(color, 0.4));
    glow.scale.x = VEIN_GLOW;
    const core = new THREE.Mesh(G.line, basic(color, 0.95, true));
    core.scale.x = VEIN_WIDTH;
    core.position.y = 0.01;
    line.add(glow, core);
    group.add(line);
    this.group.add(group);
    return { group, line };
  }

  /** A wind-up's telegraph, drawn as telegraph.ts says (lighter than it is made). */
  private makeCast(u: ChampionUnit, a: Ability, quiet = 1): CastView | null {
    const v = this.buildCast(u, a);
    if (v) this.voiced(v, u.team, u.id, quiet);
    return v;
  }

  /** How loud a telegraph of `owner`'s is for the viewer (telegraph.ts telegraphVoice). */
  private voiceOf(team: 0 | 1, owner: number): number {
    return telegraphVoice(team, owner, this.viewerTeam, this.viewer);
  }

  /** A telegraph drawn as telegraph.ts says: lighter than it is made, and an ally's quieter still (`quiet`: quieter yet, a double's copy). */
  private voiced<V extends { group: THREE.Object3D }>(v: V, team: 0 | 1, owner: number, quiet = 1): V {
    soften(v.group);
    hush(v.group, this.voiceOf(team, owner) * quiet);
    return v;
  }

  /** The circle of a burst that is wound up: a rim of `radius` and a fill that grows to it (sync scales `progress`). */
  private burstCast(u: ChampionUnit, a: Ability, radius: number): CastView {
    const group = new THREE.Group();
    // A wave that thins out on its way (Efua's Masquerade) is told quietly: over so wide a circle a full fill outshines
    // the blow, and most of what it covers is hardly struck.
    const quiet = a.kind === "nova" && a.wave?.falloff ? 0.35 : 1;
    const fill = new THREE.Mesh(G.circle, basic(a.color, 0.3 * quiet, true));
    fill.position.y = 0.005;
    const rim = this.rim(radius, this.teamColor(u.team), 0.1 * quiet);
    if ((a.kind === "nova" && a.wave?.falloff) || (a.kind === "buff" && a.blast)) {
      // Keep the team edge distinct from the ornament even when the fill is quiet.
      const edge = rim.userData.edge as GroundView["edge"];
      edge.renderOrder = 5;
      edge.material.blending = THREE.NormalBlending;
      edge.material.opacity = 1;
    }
    group.add(rim, fill);
    this.group.add(group);
    return { group, abilityId: a.id, progress: fill, kind: a.kind };
  }

  private buildCast(u: ChampionUnit, a: Ability): CastView | null {
    const team = this.teamColor(u.team);
    const group = new THREE.Group();
    let progress: THREE.Object3D;
    if (a.kind === "projectile" && a.fan) {
      // A fan (or a ring) of shots: one ray per projectile, each as wide as its hitbox, laid out as the sim lays them.
      const w = Math.max(a.radius * 2, 0.3);
      const rays: THREE.Object3D[] = [];
      const first = -Math.floor(a.fan.count / 2);
      for (let k = 0; k < a.fan.count; k++) {
        const ray = new THREE.Group();
        ray.rotation.y = (first + k) * a.fan.spreadDeg * DEG;
        const base = new THREE.Mesh(G.line, basic(team, 0.16));
        base.scale.set(w, 1, a.range);
        const fill = new THREE.Mesh(G.line, basic(a.color, 0.5, true));
        fill.scale.set(w, 1, 0.01);
        fill.position.y = 0.005;
        const tip = new THREE.Mesh(G.line, basic(team, 0.9));
        tip.scale.set(w, 1, 0.1);
        tip.position.set(0, 0.008, a.range - 0.1);
        ray.add(base, fill, tip);
        group.add(ray);
        rays.push(fill);
      }
      this.group.add(group);
      return { group, abilityId: a.id, progress: rays[0]!, kind: a.kind, rays };
    } else if (a.kind === "bristle" || a.kind === "block") {
      // The side the quills (or the shield) will guard.
      const half = a.halfAngleDeg * DEG;
      const base = new THREE.Mesh(sector(half), basic(team, 0.2));
      base.scale.setScalar(BRISTLE_ARC);
      const fill = new THREE.Mesh(sector(half), basic(a.color, 0.4, true));
      fill.position.y = 0.005;
      group.add(base, fill);
      progress = fill;
    } else if (a.kind === "projectile" && a.tongue) {
      // A tongue ends at the cursor: a strip as wide as its hitbox, stretched to the aim point every frame, and at its
      // tip the circle an ally has to stand in to be swallowed.
      const strip = this.makeStrip(u.team, a.color, Math.max(a.radius * 2, 0.5));
      const tip = new THREE.Mesh(edgeRing(a.tongue.allyRadius), basic(team, 0.8));
      tip.scale.setScalar(a.tongue.allyRadius);
      tip.position.y = 0.01;
      strip.group.add(tip);
      return { group: strip.group, abilityId: a.id, progress: strip.fill, kind: a.kind, stretch: strip.stretch, tip };
    } else if (a.kind === "spit") {
      // What is spat out goes along the aim: a strip, as long as the thing held goes (set every frame).
      const strip = this.makeStrip(u.team, a.color, SPIT_WIDTH, { head: true });
      return { group: strip.group, abilityId: a.id, progress: strip.fill, kind: a.kind, stretch: strip.stretch, head: strip.head };
    } else if (a.kind === "projectile" && a.charge) {
      // A drawn shot: its lane grows with the draw (chargedReach), the head at the end of it.
      const strip = this.makeStrip(u.team, a.color, Math.max(a.radius * 2, 0.5), { head: true });
      return { group: strip.group, abilityId: a.id, progress: strip.fill, kind: a.kind, stretch: strip.stretch, head: strip.head };
    } else if (a.kind === "smash" || (a.kind === "projectile" && a.magneticReturn?.cross)) {
      // Crosscut shows only the spot where the two arcs meet. The group turns with the aim.
      const radius = a.kind === "smash" ? smashRadius(u, a) : a.radius;
      const distance = a.kind === "smash" ? a.distance : discRange(u, a);
      const edge = this.rim(radius, team, 0.14);
      const fill = new THREE.Mesh(G.circle, basic(a.color, 0.45, true));
      fill.position.y = 0.005;
      for (const m of [edge, fill]) m.position.z = distance;
      group.add(edge, fill);
      progress = fill;
    } else if (a.kind === "possess") {
      // The way of the lunge, as wide as the body that makes it.
      const strip = this.makeStrip(u.team, a.color, u.radius * 2, { head: true });
      this.setLane(strip, a.range);
      return { group: strip.group, abilityId: a.id, progress: strip.fill, kind: a.kind, stretch: strip.stretch, head: strip.head };
    } else if (a.kind === "projectile" || a.kind === "encore") {
      // A skill-shot's lane, as wide as its hitbox, to its range, with a head at the end.
      const strip = this.makeStrip(u.team, a.color, Math.max(a.radius * 2, 0.5), { head: true });
      this.setLane(strip, a.range);
      return { group: strip.group, abilityId: a.id, progress: strip.fill, kind: a.kind, stretch: strip.stretch, head: strip.head };
    } else if (a.kind === "cone" || a.kind === "gulp" || a.kind === "heave") {
      // (A Big Gulp takes whoever stands in its cone, as a blow would hit them.)
      // (A grab reaches as a cone does: the sector its catch has to stand in.)
      const half = a.halfAngleDeg * DEG;
      const fill = new THREE.Mesh(sector(half), basic(a.color, 0.45, true));
      fill.position.y = 0.005;
      group.add(this.coneRim(a.range, half, team, 0.14), fill);
      progress = fill;
    } else if (a.kind === "recoil") {
      // The blast in front, and behind the caster the way it will be thrown (along the ground, or over it in an arc:
      // RecoilAbility.arc), as wide as it is, to where it comes to rest.
      const half = a.cone.halfAngleDeg * DEG;
      const base = this.coneRim(a.cone.range, half, team, 0.14);
      const fill = new THREE.Mesh(sector(half), basic(a.color, 0.45, true));
      fill.position.y = 0.005;
      const back = new THREE.Mesh(G.line, basic(team, 0.14));
      back.scale.set(u.radius * 2, 1, a.distance);
      back.rotation.y = Math.PI;
      const rest = new THREE.Mesh(edgeRing(u.radius), basic(team, 0.8));
      rest.scale.setScalar(u.radius);
      rest.position.set(0, 0.008, -a.distance);
      group.add(base, fill, back, rest);
      progress = fill;
    } else if (a.kind === "rewind" || a.kind === "gust") {
      // Who is inside this circle when it fills goes back with her; the wind that will blow round her.
      const fill = new THREE.Mesh(G.ring, basic(a.color, 0.9, true));
      fill.position.y = 0.005;
      group.add(this.rim(a.radius, team, 0.06), fill);
      progress = fill;
    } else if (a.kind === "vein") {
      // As far as the throw reaches, as wide as it takes hold.
      const strip = this.makeStrip(u.team, a.color, a.radius * 2, { head: true });
      this.setLane(strip, a.range);
      return { group: strip.group, abilityId: a.id, progress: strip.fill, kind: a.kind, stretch: strip.stretch, head: strip.head };
    } else if (a.kind === "nova" || (a.kind === "buff" && a.radius > 0)) {
      // A burst round the caster that has a wind-up (Efua's Dread, her Masquerade): its circle, filling.
      return this.burstCast(u, a, a.radius);
    } else if (a.kind === "groundAoe" || a.kind === "slowDome" || a.kind === "trap") {
      const fill = new THREE.Mesh(G.circle, basic(a.color, 0.3, true));
      fill.position.y = 0.005;
      const bloom = a.kind === "groundAoe" && a.allies?.bloom;
      if (u.team !== this.viewerTeam && isSupportArea(a)) {
        // Solar Bloom only affects the caster's side. Keep the cast readable for an interrupt.
        fill.material.opacity = 0.13;
        // The dashed edge follows the actual charge, just like the fill.
        const edge = this.supportEdge(a.radius);
        edge.scale.setScalar(1 / a.radius);
        fill.add(edge);
        group.add(fill);
      } else group.add(this.rim(a.radius, team, 0.1), fill);
      if (bloom && u.team === this.viewerTeam) {
        // A faint outer guide shows where the full charge will reach.
        const outer = new THREE.Mesh(G.fineRing, basic(a.color, 0.52, true));
        outer.scale.setScalar(bloom.radius);
        group.add(outer);
      }
      progress = fill;
    } else if (a.kind === "leap" && a.landing.radius > 0) {
      // Where it will come down, and how far the blow there reaches: it stays under the flight (sync).
      const fill = new THREE.Mesh(G.circle, basic(a.color, 0.35, true));
      fill.position.y = 0.005;
      group.add(this.rim(a.landing.radius, team, 0.1), fill);
      progress = fill;
    } else if (a.kind === "blink") {
      // Where the caster will arrive: a spot its own size, or the reach of the blast it arrives in.
      const r = a.spotlight?.radius ?? a.arrival?.radius ?? u.radius;
      const fill = new THREE.Mesh(G.circle, basic(a.color, a.arrival ? 0.4 : 0.25, true));
      fill.position.y = 0.005;
      group.add(this.rim(r, team, a.arrival ? 0.12 : 0.08), fill);
      progress = fill;
    } else if (a.kind === "ring") {
      // Where the ring of walls will stand.
      const edge = new THREE.Mesh(edgeRing(a.radius + a.halfDepth), basic(team, 0.8));
      edge.scale.setScalar(a.radius + a.halfDepth);
      const fill = new THREE.Mesh(G.ring, basic(a.color, 0.9, true));
      fill.position.y = 0.005;
      group.add(edge, fill);
      progress = fill;
    } else if (a.kind === "dash") {
      // The path of the charge, as wide as the charger: it follows the cursor, so its length is set every frame.
      const strip = this.makeStrip(u.team, a.color, u.radius * 2, { head: true, chevrons: a.maxRange });
      return { group: strip.group, abilityId: a.id, progress: strip.fill, kind: a.kind, stretch: strip.stretch, head: strip.head };
    } else if (a.kind === "firewall" || a.kind === "wall") {
      // Boundary posts stay put while the two halves grow out from the centre.
      const half = a.kind === "wall" ? a.halfWidth : a.halfLength;
      const depth = a.kind === "wall" ? a.halfDepth : a.halfWidth;
      const base = new THREE.Mesh(G.line, basic(team, 0.42));
      base.scale.set(half * 2, 1, depth * 2);
      base.position.z = -depth;
      const fill = new THREE.Mesh(G.line, basic(a.color, 0.8, true));
      fill.scale.set(0.01, 1, depth * 2);
      fill.position.set(0, 0.005, -depth);
      group.add(base, fill);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(G.line, basic(team, 0.99));
        post.scale.set(0.18, 1, depth * 2);
        post.position.set(side * (half - 0.09), 0.012, -depth);
        post.renderOrder = 5;
        group.add(post);
      }
      progress = fill;
    } else if (a.kind === "faultLine") {
      // The line of the shock, as wide as what it hits, and an arrow out to each side: where it throws.
      const strip = this.makeStrip(u.team, a.color, a.hitHalfWidth * 2);
      for (const side of [-1, 1]) {
        const arrow = new THREE.Mesh(G.arrow, basic(a.color, 0.85));
        arrow.scale.setScalar(1.1);
        arrow.rotation.y = (side * Math.PI) / 2;
        arrow.position.set(side * (a.hitHalfWidth + 0.15), 0.012, a.range / 2);
        strip.group.add(arrow);
      }
      return { group: strip.group, abilityId: a.id, progress: strip.fill, kind: a.kind, stretch: strip.stretch };
    } else if (a.kind === "mirrors") {
      // Where the hall will stand: its ring, and a spot the size of a body at every place on it. Which of the spots
      // its caster will take is marked for its own team alone.
      const ring = new THREE.Mesh(edgeRing(a.radius), basic(team, 0.3));
      ring.scale.setScalar(a.radius);
      group.add(ring);
      const spots: NonNullable<CastView["spots"]> = [];
      for (let k = 0; k < a.count; k++) {
        const angle = (k * TAU) / a.count;
        const spot = new THREE.Group();
        spot.position.set(Math.sin(angle) * a.radius, 0, Math.cos(angle) * a.radius);
        const base = new THREE.Mesh(G.circle, basic(team, 0.12));
        base.scale.setScalar(u.radius);
        const edge = new THREE.Mesh(G.ring, basic(team, 0.8));
        edge.scale.setScalar(u.radius);
        edge.position.y = 0.008;
        const fill = new THREE.Mesh(G.circle, basic(a.color, 0.4, true));
        fill.position.y = 0.005;
        spot.add(base, edge, fill);
        group.add(spot);
        spots.push({ spot, fill });
      }
      const mine = new THREE.Mesh(G.band, basic(a.color, 0.9));
      mine.scale.setScalar(u.radius * 1.5);
      mine.position.y = 0.012;
      mine.visible = false;
      group.add(mine);
      this.group.add(group);
      return { group, abilityId: a.id, progress: spots[0]!.fill, kind: a.kind, spots, mine };
    } else if (a.kind === "effigy") {
      // Where the effigy will rise, in front of the caster (the group turns with the aim), and a mark on whoever it
      // will stand for: the mark is put on that champion every frame (sync).
      const edge = this.rim(a.radius, team, 0.14);
      const fill = new THREE.Mesh(G.circle, basic(a.color, 0.5, true));
      fill.position.y = 0.005;
      for (const m of [edge, fill]) m.position.z = a.distance;
      const mark = new THREE.Mesh(G.band, basic(a.color, 0.85, true));
      mark.position.y = 0.012;
      // Its link (EffigyAbility.link): whoever stands inside when it rises, and after, is the one it takes.
      const link = new THREE.Mesh(G.ring, basic(a.color, 0.35, true));
      link.scale.setScalar(a.link);
      link.position.set(0, 0.006, a.distance);
      group.add(edge, fill, mark, link);
      this.group.add(group);
      return { group, abilityId: a.id, progress: fill, kind: a.kind, mark };
    } else if (a.kind === "foldOver") {
      // The crease across the aim and the side that folds over, shaded; the same picture waits out the delay (sync).
      const fold = this.makeFold(u.team, a.color, a.halfLength, a.depth);
      return { group: fold.group, abilityId: a.id, progress: fold.fill!, kind: a.kind };
    } else return null;
    this.group.add(group);
    return { group, abilityId: a.id, progress, kind: a.kind };
  }

  /**
   * A lane of the given width starting at the group's origin and running along +z: a faint floor, two bright edges
   * with a glow under them, and the fill of the moment coming; its length is `stretch.scale.z`, or with a head
   * (`parts`), `setLane`'s.
   */
  private makeStrip(team: 0 | 1, color: THREE.ColorRepresentation, width: number, parts: LaneParts = {}): StripView {
    const tc = this.teamColor(team);
    const group = new THREE.Group();
    const stretch = new THREE.Group();
    const base = new THREE.Mesh(G.line, basic(tc, 0.12));
    base.scale.set(width, 1, 1);
    const fill = new THREE.Mesh(G.line, basic(color, 0.45, true));
    fill.scale.set(width, 1, 0.01);
    fill.position.y = 0.005;
    stretch.add(base, fill, ...this.laneEdges(tc, width, 1));
    group.add(stretch);
    const view: StripView = { group, stretch, fill };
    if (parts.head) view.head = this.laneHead(group, tc, color, width, parts);
    soften(group);
    this.group.add(group);
    return view;
  }

  /**
   * A lane's two edges, `width` apart, along +z from 0 to 1 (scaled to its length): a bright line over a faint glow.
   * (`sides`: [0] for one line down the middle.)
   */
  private laneEdges(tc: THREE.ColorRepresentation, width: number, loud: number, sides: readonly number[] = [-1, 1]): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const sx of sides) {
      const glow = new THREE.Mesh(G.line, basic(tc, 0.32 * loud));
      glow.scale.set(OUTLINE.glow, 1, 1);
      glow.position.set((sx * width) / 2, 0.006, 0);
      const line = new THREE.Mesh(G.line, basic(tc, 0.95 * loud, true));
      line.scale.set(OUTLINE.core, 1, 1);
      line.position.set((sx * width) / 2, 0.009, 0);
      out.push(glow, line);
    }
    return out;
  }

  /** The head of a lane, put in its group (LaneHead). */
  private laneHead(group: THREE.Group, tc: THREE.ColorRepresentation, color: THREE.ColorRepresentation, width: number, parts: LaneParts): LaneHead {
    const root = new THREE.Group();
    const fill = new THREE.Mesh(headFill(width), basic(tc, 0.14));
    const glow = new THREE.Mesh(headLine(width, OUTLINE.glow), basic(tc, 0.32));
    glow.position.y = 0.006;
    const line = new THREE.Mesh(headLine(width, OUTLINE.core), basic(tc, 0.95, true));
    line.position.y = 0.009;
    // (Plain, not added: added light on a pale floor all but vanishes, and a filled head has to read at a glance.)
    const litFill = new THREE.Mesh(headFill(width), basic(color, 0.95));
    litFill.position.y = 0.005;
    litFill.visible = false;
    // A hold's head is filled as its lane is (makeStrip's fill), so the whole arrow reads as one.
    const holding = new THREE.Mesh(headFill(width), basic(color, 0.45, true));
    holding.position.y = 0.005;
    holding.visible = false;
    root.add(fill, holding, litFill, glow, line);
    group.add(root);
    const head: LaneHead = { root, line, glow, fill, holding, filled: litFill, long: headSize(width).long, team: new THREE.Color(tc), lit: new THREE.Color(color) };
    if (parts.chevrons) {
      head.chevrons = [];
      for (let z = OUTLINE.chevronEvery; z < parts.chevrons; z += OUTLINE.chevronEvery) {
        const ch = new THREE.Mesh(chevron(width, OUTLINE.core * 1.2), basic(tc, 0.75, true));
        ch.position.set(0, 0.008, z);
        group.add(ch);
        head.chevrons.push(ch);
      }
    }
    return head;
  }

  /**
   * Every frame, for a lane with a head: it is `length` long now; its head's point is the end of the path and its edges
   * stop at the head's base. A hold (`hold`: given for a held lane, `full` once the hold is full as `holdFull` reads it;
   * undefined for a lane that is not held) is drawn filled, lane and head, and grows with the hold: it shows how far it would go now,
   * never the longest it could go, and its head lights up in its ability's colour when the hold is full. A lane that is
   * not held leaves its fill to the caller.
   */
  private setLane(v: StripView, length: number, hold?: { full: boolean }): void {
    const h = v.head;
    if (!h) {
      v.stretch.scale.z = Math.max(0.01, length);
      return;
    }
    const full = !!hold?.full;
    // A path shorter than the head draws a smaller head.
    const k = Math.min(1, Math.max(0.01, length) / h.long) * (full ? 1.12 : 1);
    const lane = Math.max(0, length - h.long * k);
    v.stretch.scale.z = Math.max(0.01, lane);
    h.root.position.z = lane;
    h.root.scale.setScalar(k);
    const colour = full ? h.lit : h.team;
    h.line.material.color.copy(colour);
    h.glow.material.color.copy(colour);
    if (hold) v.fill.scale.z = 1;
    h.holding.visible = !!hold && !full;
    h.filled.visible = full;
    if (h.chevrons) for (const ch of h.chevrons) ch.visible = ch.position.z < lane - 0.15;
  }

  /** A wind-up's lane (CastView with a stretch): as `setLane`. */
  private setCastLane(v: CastView, length: number, hold?: { full: boolean }): void {
    if (v.stretch) this.setLane({ group: v.group, stretch: v.stretch as THREE.Group, fill: v.progress as THREE.Mesh, head: v.head }, length, hold);
  }

  private makeYank(team: 0 | 1, color: string, width: number): YankView {
    const group = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const chain = new THREE.Line(geo, chainMat);
    chain.frustumCulled = false;
    const legs = Array.from({ length: YANK_LEGS }, () => this.makeStrip(team, color, width));
    // Built in this.group by makeStrip: moved under the view's own group, so pruning it takes them all.
    group.add(chain, ...legs.map((l) => l.group));
    this.group.add(group);
    return { group, chain, legs };
  }

  /**
   * The outline of a circle on the floor (telegraphShapes.ts OUTLINE): a faint floor at `floor`, the bright edge over its
   * glow, and from a radius of a metre up a finer ring inside it and small teeth on the edge pointing in.
   */
  private rim(radius: number, tc: THREE.ColorRepresentation, floor: number): THREE.Group {
    const group = new THREE.Group();
    const base = new THREE.Mesh(G.circle, basic(tc, floor));
    base.scale.setScalar(radius);
    const glowOut = radius - OUTLINE.core / 2 + OUTLINE.glow / 2;
    const glow = new THREE.Mesh(ringBand(glowOut - OUTLINE.glow, glowOut), basic(tc, 0.32));
    glow.position.y = 0.006;
    const edge = new THREE.Mesh(ringBand(radius - OUTLINE.core, radius), basic(tc, 0.95, true));
    edge.position.y = 0.009;
    group.add(base, glow, edge);
    group.userData.edge = edge;
    if (radius >= OUTLINE.plainBelow) {
      const innerOut = radius - OUTLINE.innerAt;
      const inner = new THREE.Mesh(ringBand(innerOut - OUTLINE.inner, innerOut), basic(tc, 0.55));
      inner.position.y = 0.008;
      const tooth = new THREE.Mesh(teeth(radius), basic(tc, 0.95));
      tooth.position.y = 0.008;
      group.add(inner, tooth);
    }
    return group;
  }

  /**
   * The outline of a cone on the floor, pointing +z, `half` radians to each side, `range` metres long: as `rim`, its
   * bright edge over a glow round the arc and down both sides, and a finer arc inside the outer one.
   */
  private coneRim(range: number, half: number, tc: THREE.ColorRepresentation, floor: number): THREE.Group {
    const group = new THREE.Group();
    const base = new THREE.Mesh(sector(half), basic(tc, floor));
    base.scale.setScalar(range);
    const glowOut = range - OUTLINE.core / 2 + OUTLINE.glow / 2;
    const glow = new THREE.Mesh(arcBand(glowOut - OUTLINE.glow, glowOut, half), basic(tc, 0.32));
    glow.position.y = 0.006;
    const edge = new THREE.Mesh(arcBand(range - OUTLINE.core, range, half), basic(tc, 0.95, true));
    edge.position.y = 0.009;
    group.add(base, glow, edge);
    if (range >= OUTLINE.plainBelow) {
      const innerOut = range - OUTLINE.innerAt;
      const inner = new THREE.Mesh(arcBand(innerOut - OUTLINE.inner, innerOut, half), basic(tc, 0.55));
      inner.position.y = 0.008;
      group.add(inner);
    }
    // Its sides, unless it is a whole circle.
    if (half < Math.PI - 1e-3) {
      for (const side of [-1, 1]) {
        const ray = new THREE.Group();
        ray.rotation.y = side * half;
        ray.add(...this.laneEdges(tc, 0, 1, [0]));
        ray.scale.z = range;
        group.add(ray);
      }
    }
    return group;
  }

  private supportEdge(radius: number) {
    return new THREE.Mesh(supportBand(radius), basic(0xffdf91, 0.78));
  }

  private timedWell(radius: number, team: 0 | 1, owner: number, color: string, returns = false): TimedArea {
    const { group } = this.makeArea(radius, team, color, false);
    const timer = new DurationArc(radius - 0.17, 0.115, color);
    group.add(timer);
    if (returns) {
      // Paired outward points at the fold signal that captured shots will come back.
      for (const side of [-1, 1]) {
        const tip = new THREE.Mesh(chevron(0.85, 0.1), basic(0xffce61, 0.94));
        tip.position.set(side * (radius - 0.38), 0.018, 0);
        tip.rotation.y = side * Math.PI / 2;
        group.add(tip);
      }
    }
    hush(group, this.voiceOf(team, owner));
    return { group, timer };
  }

  private makeArea(radius: number, team: 0 | 1, color: string, withFill: boolean, support = false): AreaView {
    const group = new THREE.Group();
    group.add(support ? this.supportEdge(radius) : this.rim(radius, this.teamColor(team), 0.1));
    const view: AreaView = { group };
    if (withFill) {
      view.fill = new THREE.Mesh(G.circle, basic(color, support ? 0.13 : 0.35, true));
      view.fill.position.y = 0.005;
      group.add(view.fill);
    }
    soften(group);
    this.group.add(group);
    return view;
  }

  /**
   * A fold-over's telegraph, its origin on the crease and +z its far side: the crease, the side that folds over
   * (shaded, outlined in the team colour, filling as the moment comes) and an arrow across the line: what stands
   * there is put on this side.
   */
  private makeFold(team: 0 | 1, color: THREE.ColorRepresentation, halfLength: number, depth: number): AreaView {
    const tc = this.teamColor(team);
    const group = new THREE.Group();
    const w = halfLength * 2;
    const base = new THREE.Mesh(G.line, basic(tc, 0.12));
    base.scale.set(w, 1, depth);
    const fill = new THREE.Mesh(G.line, basic(color, 0.34, true));
    fill.scale.set(w, 1, 0.01);
    fill.position.y = 0.005;
    const far = new THREE.Mesh(G.line, basic(tc, 0.8));
    far.scale.set(w, 1, 0.06);
    far.position.set(0, 0.008, depth - 0.06);
    group.add(base, fill, far);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(G.line, basic(tc, 0.8));
      side.scale.set(0.06, 1, depth);
      side.position.set((sx * w) / 2, 0.008, 0);
      group.add(side);
    }
    const crease = new THREE.Mesh(G.line, basic(tc, 0.95));
    crease.scale.set(w, 1, FOLD_CREASE);
    crease.position.set(0, 0.01, -FOLD_CREASE / 2);
    const shaft = new THREE.Mesh(G.line, basic(color, 0.85));
    shaft.scale.set(0.12, 1, depth);
    shaft.position.set(0, 0.012, -depth / 2);
    // (The arrowhead's base is 1.02 from its origin, its point 1.32: gfx.ts.)
    const head = new THREE.Mesh(G.arrow, basic(color, 0.9));
    head.scale.setScalar(FOLD_ARROW);
    head.rotation.y = Math.PI;
    head.position.set(0, 0.012, -depth / 2 + 1.02 * FOLD_ARROW);
    group.add(crease, shaft, head);
    soften(group);
    this.group.add(group);
    return { group, fill };
  }

  /** A gate pair: for each ring a rim in the team colour, a pool and the same time to close; a thread between the two. */
  private makeGate(g: Gate, color: THREE.ColorRepresentation): GateView {
    const tc = this.teamColor(g.team);
    const group = new THREE.Group();
    const ends = [g.a, g.b].map(() => {
      const ring = new THREE.Group();
      const rim = new THREE.Mesh(G.band, basic(tc, 0.9));
      rim.scale.setScalar(g.radius);
      rim.position.y = 0.012;
      const pool = new THREE.Mesh(G.circle, basic(color, 0.3));
      pool.scale.setScalar(g.radius * 0.8);
      const timer = new DurationArc(g.radius * 0.78, 0.105, 0xffefd4);
      ring.add(pool, rim, timer);
      group.add(ring);
      return { ring, rim, pool, timer };
    });
    const link = new THREE.Mesh(G.line, basic(color, 0.22));
    group.add(link);
    this.group.add(group);
    return { group, ends, link };
  }

  /** A lasting area (telegraph.ts LINGER): a fill and a thin edge, both set every frame, nothing that pulses. */
  private makeZone(z: HazardZone): ZoneView {
    const group = new THREE.Group();
    const fill = new THREE.Mesh(G.circle, basic(z.color, 0, true));
    fill.scale.setScalar(z.radius);
    const edge = new THREE.Mesh(edgeRing(z.radius, LINGER.edge), basic(this.teamColor(z.team), 0));
    edge.scale.setScalar(z.radius);
    edge.position.y = 0.008;
    group.add(fill, edge);
    group.position.set(z.x, 0.025, z.z);
    this.group.add(group);
    return { group, fill, edge, voice: this.voiceOf(z.team, z.owner) };
  }

  private makeTrap(t: Trap): TrapView {
    const group = new THREE.Group();
    const edge = new THREE.Mesh(edgeRing(t.radius, LINGER.edge), basic(this.teamColor(t.team), 0));
    edge.scale.setScalar(t.radius);
    edge.position.y = 0.01;
    const fill = new THREE.Mesh(G.circle, basic(this.teamColor(t.team), 0, true));
    const { group: jaws, iron } = jawTrapModel(t.radius);
    group.add(fill, edge, jaws);
    group.position.set(t.x, 0.025, t.z);
    this.group.add(group);
    return { group, edge, fill, iron };
  }

  private prune<V extends { group: THREE.Object3D }>(map: Map<number, V>, alive: Set<number>, extra?: (v: V) => void): void {
    for (const [id, v] of map) {
      if (alive.has(id)) continue;
      discard(this.group, v.group);
      extra?.(v);
      map.delete(id);
    }
  }

  /** A wind-up was cut short (castCancel, interrupted): its telegraph turns red and fades, in place of vanishing. */
  interrupted(unit: number): void {
    const v = this.casts.get(unit);
    if (!v) return;
    this.casts.delete(unit);
    const base: [THREE.MeshBasicMaterial, number][] = [];
    v.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.MeshBasicMaterial;
      m.color.set(INTERRUPT.color);
      base.push([m, m.opacity]);
    });
    this.cuts.push({ group: v.group, t: 0, base });
  }

  sync(state: MatchState, time: number, dt: number, pos: (e: { id: number; x: number; z: number }) => { x: number; z: number }): void {
    for (let i = this.cuts.length - 1; i >= 0; i--) {
      const c = this.cuts[i]!;
      c.t += dt;
      const k = Math.min(1, c.t / INTERRUPT.time);
      for (const [m, o] of c.base) m.opacity = o * (1 - k);
      if (k >= 1) {
        discard(this.group, c.group);
        this.cuts.splice(i, 1);
      }
    }
    // Transients.
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const f = this.transients[i]!;
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.mesh.material.opacity = f.opacity * (1 - k * k);
      if (k >= 1) {
        discard(this.group, f.mesh);
        this.transients.splice(i, 1);
      }
    }
    this.kit.update(dt, time);
    this.ramen.update();
    this.lastState = state;
    this.ctx = this.makeCtx(state, time, pos);

    // Projectiles.
    this.shotLights.reset();
    const seen = new Set<number>();
    for (const p of state.projectiles) {
      seen.add(p.id);
      let v = this.projectiles.get(p.id);
      if (!v) this.projectiles.set(p.id, (v = this.makeProjectile(p, state)));
      const q = pos(p);
      v.trail.update(p, q.x, q.z, dt);
      v.group.position.set(q.x, FLIGHT_Y, q.z);
      const speed = Math.hypot(p.vx, p.vz) || 1;
      // A quill points the way it flies (a bounce or a reflection turns it). A core is a head, longer along its
      // flight; what trails behind it is the view's (a Spine loop) or sparks.
      if (v.bullet) {
        const len = Math.min(v.bullet.length, v.trail.distance);
        v.bullet.glow.scale.z = len;
        v.bullet.streak.scale.z = len * 0.81;
      }
      if (v.quill || v.bullet) v.group.rotation.y = Math.atan2(p.vx, p.vz);
      else if (v.prop) v.prop.rotation.y = v.propPointFirst || v.runner ? Math.atan2(p.vx, p.vz) : -time * PROP_SPIN * Math.PI * 2;
      if (v.runner) {
        v.runner.locomote(Math.hypot(p.vx, p.vz));
        v.runner.update(dt);
      }
      else if (v.core) {
        v.core.group.rotation.y = Math.atan2(p.vx, p.vz);
        v.core.update(time);
      }
      if (v.returned) {
        v.returned.projectile?.(p, q.x, q.z, p.vx / speed, p.vz / speed, this.ctx, dt);
        continue;
      }
      if (v.light && !(p.tongue && this.hidden.has(p.owner))) {
        this.shotLights.add(v.light, p, q.x, q.z, p.vx / speed, p.vz / speed, v.trail.distance);
      }
      let trailed = this.onProjectile?.(p, q.x, q.z, p.vx / speed, p.vz / speed) ?? false;
      for (const k of this.kits) if (k.projectile?.(p, q.x, q.z, p.vx / speed, p.vz / speed, this.ctx, dt)) trailed = true;
      // Pyra's fireball is the `flight` of the older code effects; a champion's module draws its own head.
      const shotCode = this.shotCode(p, state);
      if (codeOn(shotCode, "flight") && !codeOn(shotCode, "kit")) {
        this.fireShots.fly(p.id, q.x, 1.15, q.z, p.vx / speed, p.vz / speed, p.visual.size, !!p.visual.heavy, p.kindled, v.col, dt, v.trail.distance);
        trailed = true;
      }
      // A bullet's trail is its tracer: nothing is left behind it on the way.
      if (dt > 0 && !trailed && !v.prop && !v.bullet && v.trail.distance > 0) {
        v.sparks += Math.min(dt, 1 / 30) * (v.quill ? 60 : v.heavy ? 180 : 90);
        const n = Math.floor(v.sparks);
        v.sparks -= n;
        // A quill leaves a wisp a little longer than itself, not a streak across the floor: the shaft is what is read.
        if (n && v.quill) this.particles.emit(q.x, 1.15, q.z, { n, spd: 0.2, col: v.col[0], col2: v.col[1], life: v.heavy ? QUILL_WISP * 1.3 : QUILL_WISP, size: v.heavy ? 0.16 : 0.11, jit: 0.03 });
        else if (n) this.particles.emit(q.x, 1.15, q.z, { n, spd: 0.5, col: v.col[0], col2: v.col[1], life: v.heavy ? 0.18 : 0.12, size: v.heavy ? 0.44 : 0.28, size1: 0.025, jit: 0.09 });
      }
      if (v.chain) {
        const owner = state.units.find((u) => u.id === p.owner);
        if (owner) {
          const o = pos(owner);
          const a = v.chain.geometry.attributes.position as THREE.BufferAttribute;
          a.setXYZ(0, o.x, 1.25, o.z);
          a.setXYZ(1, q.x, 1.15, q.z);
          a.needsUpdate = true;
        }
      }
    }
    this.prune(this.projectiles, seen, (v) => {
      v.core?.dispose();
      if (v.chain) {
        this.group.remove(v.chain);
        v.chain.geometry.dispose();
      }
    });

    seen.clear();
    for (const u of state.units) {
      // The fog hides the champion, but ground hazards must keep their warnings (docs/ARENAS.md).
      if (u.kind !== "champion" || !u.sewing || u.dead) continue;
      seen.add(u.id);
      let view = this.threads.get(u.id);
      if (!view) {
        view = new Threads(this.teamColor(u.team), this.kit.silhouettes);
        this.threads.set(u.id, view);
        this.group.add(view.group);
      }
      view.sync(state, u, this.hidden, time);
    }
    this.prune(this.threads, seen);

    // Delayed ground effects.
    seen.clear();
    for (const g of state.grounds) {
      seen.add(g.id);
      let v = this.grounds.get(g.id);
      if (!v) this.grounds.set(g.id, (v = this.makeGround(g, state)));
      const k = Math.min(1, g.t / g.delay);
      v.fill.scale.setScalar(Math.max(0.01, g.radius * k));
      const cs = clockRadius(g.radius, k);
      v.closing.scale.set(cs, 1, cs);
      // The growing ring is the only clock unless the ability has its own countdown.
      v.closing.visible = !codeOn(abilityById(g.abilityId)?.vfx?.code, "clock");
      if (v.timed) {
        // Leave the victim visible until the final 150 ms. The edge never moves or washes out.
        const peak = THREE.MathUtils.smoothstep(g.t, Math.max(0, g.delay - 0.15), g.delay);
        v.fill.material.opacity = (0.12 + 0.2 * peak) * v.voice;
        v.edge.material.opacity = (0.8 + 0.18 * peak) * v.voice;
        v.closing.material.opacity = (0.36 + 0.34 * k + 0.25 * peak) * v.voice;
      } else v.closing.material.opacity = (0.25 + 0.65 * k) * TELEGRAPH.alpha * v.voice;
      if (g.drag > 0 && dt > 0 && v.look !== "pool" && !this.kitCode(g.abilityId)) {
        // A whirl: streaks run from the rim to the middle, the way everything inside is being dragged.
        const col = rgb(abilityById(g.abilityId)?.color ?? "#8f73ff");
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = g.radius * (0.55 + 0.45 * Math.random());
          this.particles.emit(g.x + Math.cos(a) * r, 0.25, g.z + Math.sin(a) * r, { spd: g.drag * 1.6, dx: -Math.cos(a), dz: -Math.sin(a), cone: 0, col, col2: rgb("#f1ecff"), life: 0.35, size: 0.4 });
        }
      }
      const rite = abilityById(g.abilityId);
      if (rite?.kind === "groundAoe" && rite.spheres) {
        // The sign of a rite is its clock: the fill under it stays faint.
        let sign = this.rites.get(g.id);
        if (!sign) {
          this.rites.set(g.id, (sign = new RiteSign(g.radius, rite.color, v.voice)));
          this.group.add(sign.group);
        }
        sign.group.position.set(g.x, 0.03, g.z);
        sign.update(k);
        v.fill.material.opacity = 0.1 * v.voice;
      }
      const hex = abilityById(g.abilityId)?.color ?? v.hex;
      if (v.look === "rock") this.meteor.fall(g.id, g.x, g.z, g.radius, g.t, g.delay, dt, v.col);
      else if (v.look === "pot") this.ramen.fall(g.id, g.x, g.z, g.t, g.delay, dt, v.col, hex);
      else if (v.look === "pool") this.maelstrom.swirl(g.id, g.x, g.z, g.radius, g.t, g.delay, dt, v.col, hex);
      else if (v.look === "quills" && dt > 0 && g.t > g.delay * QUILL_FALL_FROM) {
        // The quills come down on the circle in the second half of the delay: thin streaks dropping from above.
        const n = Math.floor(dt * QUILL_FALL_RATE * g.radius + Math.random());
        for (let i = 0; i < n; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * g.radius;
          this.particles.emit(g.x + Math.cos(ang) * r, 5.5, g.z + Math.sin(ang) * r, { spd: 0, vy: -16, col: v.col[0], col2: rgb("#f4f0dc"), life: 0.34, size: 0.16 });
        }
      }
    }
    this.prune(this.grounds, seen);
    this.prune(this.rites, seen);
    this.meteor.retain(seen);
    this.ramen.retainFalls(seen);
    this.maelstrom.retain(seen);

    // Lingering hazard zones (chili sauce trail, boiling ramen broth).
    seen.clear();
    for (const z of state.zones) {
      seen.add(z.id);
      let v = this.zones.get(z.id);
      if (!v) this.zones.set(z.id, (v = this.makeZone(z)));
      // Loud as it lands, then a faint mark (telegraph.ts LINGER); an ally's quieter still.
      const look = zoneLook(z);
      v.edge.material.opacity = look.edge * v.voice;
      // A zone a champion's module draws keeps only its team edge here: the module draws the rest. A trail it draws as
      // one strip keeps none (a dash's; a cone's, which leaves zones only as the trail of the jar it throws): a ring
      // round each of its zones put three telegraphs over one sauce strip.
      const own = this.kitCode(z.abilityId);
      const kind = own ? abilityById(z.abilityId)?.kind : undefined;
      v.edge.visible = kind !== "scurry" && kind !== "cone";
      v.fill.visible = !own;
      if (own) continue;
      v.fill.material.opacity = look.fill * v.voice;
      // The ramen's puddle (a zone left by a ground AoE) simmers with bubbles and steam.
      if (abilityById(z.abilityId)?.kind === "groundAoe") this.ramen.simmer(z.id, z.x, z.z, z.radius, dt, this.paletteOf(state, z.owner, z.color).col);
      if (dt > 0 && Math.random() < dt * (z.radius * 6)) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * z.radius * 0.85;
        this.particles.emit(z.x + Math.cos(a) * r, 0.15, z.z + Math.sin(a) * r, {
          spd: 0.3,
          vy: 1.5,
          col: rgb(z.color),
          col2: rgb("#fff0d6"),
          life: 0.45,
          size: 0.3,
          jit: 0.15,
        });
      }
    }
    this.prune(this.zones, seen);
    this.ramen.retainSimmers(seen);

    // Jaw traps: open on the floor while they arm, where everyone sees them; then hidden from the enemy, who sees one
    // only up close (trapVisibleTo), and faint to its own team.
    seen.clear();
    for (const t of state.traps) {
      seen.add(t.id);
      let v = this.traps.get(t.id);
      if (!v) this.traps.set(t.id, (v = this.makeTrap(t)));
      const arming = t.age < t.armTime;
      v.group.visible = trapVisibleTo(state, this.viewerTeam, t);
      v.fill.scale.setScalar(t.radius * Math.min(1, t.age / Math.max(t.armTime, 1e-3)));
      v.fill.material.opacity = arming ? 0.28 : 0;
      v.edge.material.opacity = arming ? 0.85 : t.team === this.viewerTeam ? 0.35 : 0.7;
      v.iron.opacity = arming || t.team !== this.viewerTeam ? 1 : 0.55;
    }
    this.prune(this.traps, seen);

    // Wind-ups, leap landing markers, channel areas.
    seen.clear();
    const leaping = new Set<number>();
    const channelling = new Set<number>();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead) continue;
      const champ = getChampion(u.champion);
      const p = pos(u);
      if (u.cast) {
        const a = abilityOf(u, u.cast.slot);
        let v = this.casts.get(u.id);
        if (v && v.abilityId !== a?.id) {
          discard(this.group, v.group);
          this.casts.delete(u.id);
          v = undefined;
        }
        if (!v && a && drawsWindUp(champ, u.cast.slot, a, this.basicTelegraphs) && seesWindUp(a, u.team, u.id, this.viewerTeam, this.viewer)) {
          const made = this.makeCast(u, a);
          if (made) this.casts.set(u.id, (v = made));
        }
        if (a) {
          // What a wind-up shows on its caster, whether or not the ground shows it (a basic attack's does not).
          const k = castProgress(state, u);
          const ax = u.aim.x - u.x;
          const az = u.aim.z - u.z;
          const ad = Math.hypot(ax, az);
          if (ad > 0) this.onCast?.(u.id, p.x, p.z, ax / ad, az / ad, a, k);
          if (ad > 0) for (const m of this.kits) m.cast?.(u.id, p.x, p.z, ax / ad, az / ad, a, k, this.ctx, dt);
          // The ball in her hand is on her, hidden by the fog with her; the wind-up's telegraph is not (a danger).
          if (ad > 0 && codeOn(a.vfx?.code, "cast") && !this.hidden.has(u.id)) this.fireShots.gather(u.id, p.x, p.z, ax / ad, az / ad, k, this.paletteOf(state, u.id, a.color).col, dt, this.focus?.(u.id));
        }
        if (v && a) {
          seen.add(u.id);
          const k = castProgress(state, u);
          const ax = u.aim.x - u.x;
          const az = u.aim.z - u.z;
          const ad = Math.hypot(ax, az);
          if (a.kind === "groundAoe" || a.kind === "ring" || a.kind === "slowDome" || a.kind === "trap") {
            const t = reach(state, u, u.aim, a.maxRange);
            v.group.position.set(t.x, 0.04, t.z);
            const bloom = a.kind === "groundAoe" && a.allies?.bloom;
            const fill = bloom ? a.radius + (bloom.radius - a.radius) * k : a.radius * k;
            v.progress.scale.setScalar(Math.max(0.01, fill));
          } else if (a.kind === "leap") {
            // Where it would come down were it to take off now: it follows the cursor (or the ally it goes to). The
            // fill runs through the wind-up and the flight, one clock to the blow.
            const t = allyLanding(state, u, a, u.aim) ?? reach(state, u, u.aim, leapReach(a, false));
            v.group.position.set(t.x, 0.035, t.z);
            v.progress.scale.setScalar(Math.max(0.01, (a.landing.radius * (u.cast.total - Math.max(0, u.cast.time))) / (u.cast.total + a.duration)));
          } else if (a.kind === "blink") {
            // Draw the same legal landing the cast will use, including a blink to the caster's companion.
            const t = blinkTarget(state, u, a);
            v.group.position.set(t.x, 0.04, t.z);
            v.progress.scale.setScalar(Math.max(0.01, (a.spotlight?.radius ?? a.arrival?.radius ?? u.radius) * k));
          } else if (a.kind === "wall" || a.kind === "firewall") {
            const t = reach(state, u, u.aim, a.maxRange);
            v.group.position.set(t.x, 0.04, t.z);
            // A wall faces the point it will stand on (clamped inside the arena), a firewall the aim, as the sim has them.
            v.group.rotation.y = a.kind === "wall" ? Math.atan2(t.x - u.x, t.z - u.z) : Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            v.progress.scale.x = Math.max(0.01, (a.kind === "wall" ? a.halfWidth : a.halfLength) * 2 * k);
          } else if (a.kind === "mirrors") {
            // Round where the cursor was at the press; a place inside something solid has no spot. The place nearest
            // the cursor now is the caster's (the sim's rule: the first in the ring's order wins a tie).
            const t = reach(state, u, u.castAt, a.maxRange);
            v.group.position.set(t.x, 0.04, t.z);
            let best: THREE.Object3D | null = null;
            let bestD = Infinity;
            for (const s of v.spots ?? []) {
              const sx = t.x + s.spot.position.x;
              const sz = t.z + s.spot.position.z;
              s.spot.visible = !hitsSolid(state, sx, sz, u.radius);
              s.fill.scale.setScalar(Math.max(0.01, u.radius * k));
              const d = Math.hypot(sx - u.aim.x, sz - u.aim.z);
              if (s.spot.visible && d < bestD - 1e-6) {
                bestD = d;
                best = s.spot;
              }
            }
            if (v.mine) {
              v.mine.visible = !!best && u.team === this.viewerTeam;
              if (best) v.mine.position.set(best.position.x, 0.012, best.position.z);
            }
          } else if (a.kind === "foldOver") {
            const t = reach(state, u, u.aim, a.maxRange);
            v.group.position.set(t.x, 0.04, t.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            v.progress.scale.z = Math.max(0.01, a.depth * k * 0.25);
          } else if (a.kind === "faultLine") {
            v.group.position.set(p.x, 0.04, p.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            if (v.stretch) v.stretch.scale.z = a.range;
            v.progress.scale.z = Math.max(0.01, k);
          } else if ((a.kind === "projectile" && a.tongue) || a.kind === "spit") {
            v.group.position.set(p.x, 0.04, p.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            // A tongue reaches for the cursor; what is spat goes as far as the thing held does.
            const held = u.mouth?.content.kind;
            const tip = a.kind === "projectile" ? reach(state, u, u.aim, a.range) : u;
            const length = a.kind === "spit" ? (held === "ally" ? a.ally.distance : held === "companion" ? a.companion.range : SPIT_REACH) : Math.max(TONGUE_MIN_MARK, Math.hypot(tip.x - u.x, tip.z - u.z));
            this.setCastLane(v, length);
            if (v.tip) v.tip.position.z = length;
            v.progress.scale.z = Math.max(0.01, k);
          } else if (a.kind === "dash") {
            v.group.position.set(p.x, 0.04, p.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            // Charged, the path grows with the key held, filled; otherwise it reaches for the cursor and fills with the wind-up.
            const t = reach(state, u, u.aim, a.maxRange);
            const share = castChargeShare(state, u);
            // The full charge fires on the next tick. Show the full length on its last visible frame.
            const full = !!a.charge && !u.cast.charge?.released && holdFull(share, a.charge.time);
            const length = chargedReach(a, full ? 1 : share) ?? Math.max(a.minRange, Math.hypot(t.x - u.x, t.z - u.z));
            this.setCastLane(v, length, a.charge ? { full } : undefined);
            if (!a.charge) v.progress.scale.z = Math.max(0.01, k);
          } else if (a.kind === "possess") {
            // As far as the cursor: the lunge ends there if it meets nobody.
            v.group.position.set(p.x, 0.04, p.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            this.setCastLane(v, Math.min(a.range, Math.max(u.radius, ad)));
            v.progress.scale.z = Math.max(0.01, k);
          } else if (a.kind === "vein") {
            v.group.position.set(p.x, 0.04, p.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            v.progress.scale.z = Math.max(0.01, k);
          } else if (a.kind === "projectile" && a.thrown) {
            // It lies where the cursor is: the lane ends there.
            v.group.position.set(p.x, 0.04, p.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            this.setCastLane(v, discRange(u, a));
            v.progress.scale.z = Math.max(0.01, k);
          } else if (a.kind === "projectile" && a.charge) {
            v.group.position.set(p.x, 0.04, p.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            const share = castChargeShare(state, u);
            // Filled, and as long as the shot would go now: it grows with the draw.
            this.setCastLane(v, chargedReach(a, share)!, { full: holdFull(share, a.charge.time) });
          } else if (a.kind === "projectile" && a.companionCharge && spiritOf(state, u) && !["yank", "sit"].includes(spiritOf(state, u)!.mode)) {
            // Her Spirit is what will fly (it hangs, or is on its way): the lane leaves from it, toward the cursor.
            const q = pos(spiritOf(state, u)!);
            v.group.position.set(q.x, 0.04, q.z);
            v.group.rotation.y = Math.atan2(u.aim.x - q.x, u.aim.z - q.z);
            v.progress.scale.z = Math.max(0.01, k);
          } else {
            v.group.position.set(p.x, 0.04, p.z);
            v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
            if (a.kind === "projectile" && a.magneticReturn?.cross) {
              const distance = discRange(u, a);
              for (const part of v.group.children) part.position.z = distance;
              v.progress.scale.setScalar(Math.max(0.01, a.radius * k));
            } else if (a.kind === "projectile" && v.rays) {
              for (const ray of v.rays) ray.scale.z = Math.max(0.01, a.range * k);
            } else if (a.kind === "projectile" || a.kind === "encore") v.progress.scale.z = Math.max(0.01, k);
            else if (a.kind === "rewind" || a.kind === "gust" || a.kind === "nova" || a.kind === "buff") v.progress.scale.setScalar(Math.max(0.01, a.radius * k));
            else if (a.kind === "cone"|| a.kind === "gulp" || a.kind === "heave") v.progress.scale.setScalar(Math.max(0.01, a.range * k));
            else if (a.kind === "recoil") v.progress.scale.setScalar(Math.max(0.01, a.cone.range * k));
            else if (a.kind === "bristle" || a.kind === "block") v.progress.scale.setScalar(Math.max(0.01, BRISTLE_ARC * k));
            else if (a.kind === "smash") v.progress.scale.setScalar(Math.max(0.01, smashRadius(u, a) * k));
            else if (a.kind === "effigy") {
              v.progress.scale.setScalar(Math.max(0.01, a.radius * k));
              // The mark closes in on whoever would be named now (it follows the cursor to the nearest one in sight).
              const victim = effigyVictim(state, u, a);
              if (v.mark) v.mark.visible = !!victim;
              if (v.mark && victim) {
                const vp = pos(victim);
                const rot = v.group.rotation.y;
                const dx = vp.x - p.x;
                const dz = vp.z - p.z;
                v.mark.position.x = dx * Math.cos(rot) - dz * Math.sin(rot);
                v.mark.position.z = dx * Math.sin(rot) + dz * Math.cos(rot);
                v.mark.scale.setScalar(victim.radius * (2.2 - 1.1 * k));
              }
            }
          }
        }
      }
      // Her burst goes off round her Spirit too (NovaAbility.companionBurst): a second circle there, shown to
      // whoever is shown hers.
      const burst = u.cast ? abilityOf(u, u.cast.slot) : undefined;
      const hung = burst?.kind === "nova" && burst.companionBurst ? burstingSpirit(state, u) : undefined;
      if (u.cast && burst?.kind === "nova" && burst.companionBurst && hung && seesWindUp(burst, u.team, u.id, this.viewerTeam, this.viewer)) {
        let w = this.casts.get(hung.id);
        if (w && w.abilityId !== burst.id) {
          discard(this.group, w.group);
          this.casts.delete(hung.id);
          w = undefined;
        }
        if (!w) this.casts.set(hung.id, (w = this.voiced(this.burstCast(u, burst, burst.companionBurst.radius), u.team, u.id)));
        seen.add(hung.id);
        const q = pos(hung);
        w.group.position.set(q.x, 0.04, q.z);
        w.progress.scale.setScalar(Math.max(0.01, burst.companionBurst.radius * castProgress(state, u)));
      }
      // Her doubles throw what she throws (the `double` command): the same line from each of them to her cursor, for
      // as long as he winds the shot up. Drawn to whoever sees her own (telegraph.ts seesWindUp: her alone).
      const twins = champ.companion?.command;
      const shot = u.cast ? abilityOf(u, u.cast.slot) : undefined;
      if (u.cast && shot?.kind === "projectile" && !shot.fan && twins?.kind === "double" && twins.repeats.includes(u.cast.slot) && drawsWindUp(champ, u.cast.slot, shot, this.basicTelegraphs) && seesWindUp(shot, u.team, u.id, this.viewerTeam, this.viewer)) {
        for (const c of state.units) {
          if (c.kind !== "companion" || c.owner !== u.id || c.dead || c.echo <= 0) continue;
          let w = this.casts.get(c.id);
          if (w && w.abilityId !== shot.id) {
            discard(this.group, w.group);
            this.casts.delete(c.id);
            w = undefined;
          }
          if (!w) {
            const made = this.makeCast(u, shot, TELEGRAPH.double);
            if (made) this.casts.set(c.id, (w = made));
          }
          if (!w) continue;
          seen.add(c.id);
          const q = pos(c);
          w.group.position.set(q.x, 0.04, q.z);
          w.group.rotation.y = Math.atan2(u.aim.x - c.x, u.aim.z - c.z);
          // (The fill is a share of the lane, which is scaled to its length already.)
          w.progress.scale.z = Math.max(0.01, castProgress(state, u));
        }
      }
      // A jump pad's flight has no landing blow to telegraph (its landing spot is marked on the floor).
      if (u.leap && !u.leap.pad) {
        const a = abilityOf(u, u.leap.slot);
        // (The second leap of a recast that lands without a blow has nothing to warn of.)
        if (a?.kind === "leap" && a.landing.radius > 0 && !(u.leap.second && !a.recast?.blow)) {
          leaping.add(u.id);
          let v = this.leaps.get(u.id);
          // The wind-up's own marker goes on as the landing's: nothing is built on the frame of the take-off.
          const aimed = v ? undefined : this.casts.get(u.id);
          if (aimed?.kind === "leap" && aimed.abilityId === a.id) {
            this.casts.delete(u.id);
            v = { group: aimed.group, fill: aimed.progress as THREE.Mesh };
            this.leaps.set(u.id, v);
          }
          if (!v) {
            const support = u.team !== this.viewerTeam && isSupportArea(a);
            v = this.voiced(this.makeArea(a.landing.radius, u.team, a.color, true, support), u.team, u.id);
            this.leaps.set(u.id, v);
          }
          v.group.position.set(u.leap.x1, 0.035, u.leap.z1);
          const wound = (a.castTime ?? 0) * state.tuning.castTime;
          v.fill?.scale.setScalar(Math.max(0.01, a.landing.radius * Math.min(1, (wound + u.leap.t) / (wound + u.leap.duration))));
        }
      }
      if (u.channel) {
        const a = abilityOf(u, u.channel.slot);
        if (a?.kind === "channel") {
          channelling.add(u.id);
          let v = this.channels.get(u.id);
          if (!v) this.channels.set(u.id, (v = this.voiced(this.makeArea(a.radius, u.team, a.color, false), u.team, u.id)));
          v.group.position.set(p.x, 0.035, p.z);
          v.group.rotation.y = time * 6;
          this.onChannel?.(u.id, p.x, p.z, a);
          for (const m of this.kits) m.channel?.(u.id, p.x, p.z, a, this.ctx, dt);
        }
      }
    }
    // Efua's Spirit yanking an enemy host (R again): a public directional arrow from the host so everyone sees the throw.
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || c.mode !== "yank") continue;
      const owner = championById(state, c.owner);
      const host = championById(state, c.target);
      const cmd = owner ? spiritCommand(owner) : undefined;
      if (!owner || !host || !onField(host) || !cmd) continue;
      const compAbility = getChampion(owner.champion).abilities.companion;
      const yankId = compAbility?.id ? `${compAbility.id}.yank` : "spirit.yank";
      let v = this.casts.get(c.id);
      if (v && v.abilityId !== yankId) {
        discard(this.group, v.group);
        this.casts.delete(c.id);
        v = undefined;
      }
      if (!v) {
        const strip = this.makeStrip(c.team, compAbility?.color ?? "#19d3da", 0.9, { head: true });
        const created: CastView = { group: strip.group, abilityId: yankId, progress: strip.fill, kind: "companionCommand", stretch: strip.stretch, head: strip.head };
        v = this.voiced(created, c.team, owner.id);
        this.casts.set(c.id, v);
      }
      seen.add(c.id);
      const q = pos(host);
      v.group.position.set(q.x, 0.04, q.z);
      v.group.rotation.y = Math.atan2(c.rollX, c.rollZ);
      this.setCastLane(v, cmd.yank.onHit.knockback?.distance ?? 3.5);
      v.progress.scale.z = Math.max(0.01, 1 - c.travel / Math.max(cmd.yank.windup, 1e-4));
    }
    this.prune(this.casts, seen);
    this.prune(this.leaps, leaping);
    this.prune(this.channels, channelling);

    // The area can remain visible in fog, but the armour belongs to the visible champion.
    const armoured = new Set<number>();
    seen.clear();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || !u.brace) continue;
      const a = abilityOf(u, u.brace.slot);
      if (a?.kind !== "brace") continue;
      seen.add(u.id);
      const p = pos(u);
      if (a.radius > 0) {
        let v = this.braces.get(u.id);
        if (!v) this.braces.set(u.id, (v = this.voiced(this.makeArea(a.radius, u.team, a.color, true), u.team, u.id)));
        v.group.position.set(p.x, 0.035, p.z);
        v.fill?.scale.setScalar(Math.max(0.01, a.radius * (1 - u.brace.time / a.duration)));
      }
      // The slabs and seals are on him, hidden by the fog with him; the area the burst will hit is not (a danger).
      if (codeOn(a.vfx?.code, "brace") && !this.hidden.has(u.id)) {
        const pal = this.paletteOf(state, u.id, a.color);
        armoured.add(u.id);
        const shield = statusOf(u, "shield");
        const shielded = shield?.source === u.id && shield.slot === u.brace.slot && shield.amount > 0;
        this.stoneskin.hold(u.id, p.x, p.z, u.brace.time, a.duration, pal.col, pal.hex, dt, shielded, u.face);
      }
    }
    this.prune(this.braces, seen);
    this.stoneskin.retain(armoured);

    // Melted: the area the rise will touch, filling up as it comes (a puddle is seen, and so is what it is about to do).
    seen.clear();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || !u.melt) continue;
      const a = abilityOf(u, u.melt.slot);
      if (a?.kind !== "melt") continue;
      seen.add(u.id);
      let v = this.melts.get(u.id);
      if (!v) this.melts.set(u.id, (v = this.voiced(this.makeArea(a.radius, u.team, a.color, true), u.team, u.id)));
      const p = pos(u);
      v.group.position.set(p.x, 0.035, p.z);
      v.fill?.scale.setScalar(Math.max(0.01, a.radius * (1 - u.melt.time / a.duration)));
    }
    this.prune(this.melts, seen);

    // A catch held overhead: the path it will be thrown along, turning with the aim and filling as the hold runs out.
    seen.clear();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || !u.heave) continue;
      const a = abilityOf(u, u.heave.slot);
      const kb = a?.kind === "heave" ? a.onHit.knockback : undefined;
      if (a?.kind !== "heave" || !kb) continue;
      seen.add(u.id);
      let v = this.heaves.get(u.id);
      if (!v) this.heaves.set(u.id, (v = this.voiced(this.makeStrip(u.team, a.color, u.radius * 2, { head: true }), u.team, u.id)));
      const p = pos(u);
      v.group.position.set(p.x, 0.04, p.z);
      v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
      this.setLane(v, kb.distance);
      v.fill.scale.z = Math.max(0.01, 1 - u.heave.time / a.hold);
    }
    this.prune(this.heaves, seen);

    // Run to Ground. The sim moves the hound and confirms each bite.
    seen.clear();
    for (const u of state.units) {
      const dog = statusOf(u, "maul")?.hound;
      if (!dog || !onField(u)) continue;
      const p = pos(u);
      let v = this.mauls.get(u.id);
      if (!v) {
        const creature = characterModel("hound");
        if (!creature) continue;
        const group = new THREE.Group().add(creature.model);
        const gait = modelAnim("hound")?.gait;
        const runner = creature.clips.length && gait ? new Animator(creature.model, creature.clips, gait) : undefined;
        this.group.add(group);
        group.position.set(dog.x, 0, dog.z);
        this.mauls.set(u.id, (v = { group, runner, bites: dog.bites, tick: state.tick }));
      }
      seen.add(u.id);
      v.group.visible = !this.hidden.has(u.id);
      v.group.rotation.y = Math.atan2(p.x - dog.x, p.z - dog.z);
      if (state.tick > v.tick) {
        const distance = Math.hypot(dog.x - v.group.position.x, dog.z - v.group.position.z);
        const speed = distance / ((state.tick - v.tick) * TICK_DT);
        v.runner?.locomote(speed);
        if (dog.bites > v.bites) v.runner?.play("bite", speed > 0.5);
      }
      v.tick = state.tick;
      v.bites = dog.bites;
      v.group.position.set(dog.x, 0, dog.z);
      v.runner?.update(dt);
    }
    this.prune(this.mauls, seen);

    // A companion held on its owner's line (Rosmar's Harpoon in his Anchor): the line, and the swing he will give it if
    // the latch ends now, toward his aim, laid out by the sim's own planFlight; it fills as the latch runs out. Once
    // he swings it, the companion itself is the telegraph.
    seen.clear();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || !u.yank || u.yank.spin) continue;
      const spec = flingOf(u, u.yank.slot, u.yank.ex);
      const pet = state.units.find((c) => c.id === u.yank!.pet);
      if (!spec || !pet) continue;
      seen.add(u.id);
      const a = abilityOf(u, u.yank.slot);
      let v = this.yanks.get(u.id);
      if (!v) this.yanks.set(u.id, (v = this.voiced(this.makeYank(u.team, a?.color ?? "#d9b25a", pet.radius * 2), u.team, u.id)));
      const o = pos(u);
      const q = pos(pet);
      v.chain.visible = !codeOn(a?.vfx?.code, "chain");
      const at = v.chain.geometry.attributes.position as THREE.BufferAttribute;
      at.setXYZ(0, o.x, 1.25, o.z);
      at.setXYZ(1, q.x, 0.5, q.z);
      at.needsUpdate = true;
      const f = planFlight({ ...u, x: o.x, z: o.z }, { x: q.x, z: q.z, radius: pet.radius }, spec, u.yank.slot, u.yank.ex, u.aim);
      const k = Math.max(0.01, 1 - u.yank.time / u.yank.total);
      const cuts = Math.min(v.legs.length, Math.max(2, Math.ceil((Math.abs(f.a1 - f.a0) / (2 * Math.PI)) * v.legs.length)));
      const points = Array.from({ length: cuts + 1 }, (_, i) => flightPoint(f, i / cuts));
      v.legs.forEach((leg, i) => {
        const from = points[i];
        const to = points[i + 1];
        leg.group.visible = i < cuts && !!from && !!to;
        if (!leg.group.visible) return;
        leg.group.position.set(from!.x, 0.04, from!.z);
        leg.group.rotation.y = Math.atan2(to!.x - from!.x, to!.z - from!.z);
        leg.stretch.scale.z = Math.max(0.01, Math.hypot(to!.x - from!.x, to!.z - from!.z));
        leg.fill.scale.z = k;
      });
    }
    this.prune(this.yanks, seen);

    // Charges drawn by a code effect (Krom's Ram): the bow wave under the champion, the scrape behind.
    seen.clear();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || !u.dash || this.hidden.has(u.id)) continue;
      const a = abilityOf(u, u.dash.slot);
      if (a?.kind !== "dash" || !codeOn(a.vfx?.code, "dash")) continue;
      const sp = Math.hypot(u.dash.vx, u.dash.vz);
      if (sp < 0.01) continue;
      seen.add(u.id);
      const p = pos(u);
      const pal = this.paletteOf(state, u.id, a.color);
      this.ram.hold(u.id, p.x, p.z, u.dash.vx / sp, u.dash.vz / sp, !!a.unstoppable, pal.col, pal.hex, dt);
    }
    this.ram.retain(seen);

    seen.clear();
    for (const o of state.obstacles) {
      if (o.alive && o.kind === "wall" && codeOn(abilityById(o.source)?.vfx?.code, "wall")) seen.add(o.id);
    }
    this.raiseWall.retain(seen, dt);

    seen.clear();
    for (const o of state.obstacles) {
      if (o.kind !== "furrow" || (!o.alive && !o.opens)) continue;
      const a = abilityById(o.source);
      if (!a || !codeOn(a.vfx?.code, "fault")) continue;
      const pal = this.paletteOf(state, o.owner, a.color);
      this.faultLine.hold(o, pal.col, pal.hex, dt);
      seen.add(o.id);
    }
    this.faultLine.retain(seen);

    // A companion's roll drawn in code (the Boulder's): the scrape it presses, dust and motes.
    seen.clear();
    const resting = new Set<number>();
    for (const c of state.units) {
      if (c.kind === "companion" && !c.dead && c.mode === "cover") resting.add(c.id);
      if (c.kind !== "companion" || c.dead || c.mode !== "roll" || this.hidden.has(c.id)) continue;
      const owner = state.units.find((u) => u.id === c.owner);
      const def = owner?.kind === "champion" ? getChampion(owner.champion).companion : undefined;
      if (!codeOn(def?.vfx?.code, "roll")) continue;
      seen.add(c.id);
      const p = pos(c);
      const pal = this.paletteOf(state, c.owner, def?.color ?? "#8fc46b");
      this.boulder.hold(c.id, p.x, p.z, c.vx, c.vz, pal.col, pal.hex, dt);
    }
    this.boulder.retain(seen, resting);

    // A fixed guarded side, turning with the champion. Only the inner arc counts down.
    // An open maw (MawAbility) is drawn the same way: the arc it swallows from, as far as it reaches.
    seen.clear();
    for (const u of state.units) {
      const maw = u.kind === "champion" && !u.dead && u.inside < 0 && u.maw ? abilityOf(u, u.maw.slot) : undefined;
      // A raised shield (BlockAbility) too: the side it stops, at the bristle's reach.
      const a = u.kind === "champion" && !u.dead ? (stanceAbility(u, "bristle") ?? stanceAbility(u, "block") ?? (maw?.kind === "maw" ? maw : undefined)) : undefined;
      if (!a || u.kind !== "champion" || !onField(u) || this.hidden.has(u.id)) continue;
      const arc = a.kind === "maw" ? a.reach : BRISTLE_ARC;
      seen.add(u.id);
      let v = this.bristles.get(u.id);
      if (!v) {
        const group = new THREE.Group();
        const half = a.halfAngleDeg * DEG;
        const team = this.teamColor(u.team);
        const base = new THREE.Mesh(sector(half), basic(team, 0.13));
        base.scale.setScalar(arc);
        const rim = new THREE.Mesh(arcBand(arc - 0.1, arc, half), basic(team, 0.94));
        const timer = new DurationArc(arc - 0.18, 0.115, a.color, half);
        group.add(base, rim, timer);
        hush(group, this.voiceOf(u.team, u.id));
        this.group.add(group);
        this.bristles.set(u.id, (v = { group, timer }));
      }
      const p = pos(u);
      v.group.position.set(p.x, 0.035, p.z);
      v.group.rotation.y = u.face;
      v.timer.setTime(a.kind === "maw" ? (u.maw?.time ?? 0) : statusTime(u, a.kind), a.duration);
    }
    this.prune(this.bristles, seen);

    // A roll spinning up: the path it will take, following the cursor until it goes.
    seen.clear();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || u.roll?.phase !== "spin") continue;
      const a = abilityOf(u, u.roll.slot);
      if (a?.kind !== "roll") continue;
      seen.add(u.id);
      let v = this.rolls.get(u.id);
      if (!v) this.rolls.set(u.id, (v = this.voiced(this.makeStrip(u.team, a.color, u.radius * 2, { head: true, chevrons: a.maxRange }), u.team, u.id)));
      const p = pos(u);
      const t = reach(state, u, u.aim, a.maxRange);
      v.group.position.set(p.x, 0.04, p.z);
      v.group.rotation.y = Math.atan2(u.aim.x - u.x, u.aim.z - u.z);
      this.setLane(v, Math.max(a.minRange, Math.hypot(t.x - u.x, t.z - u.z)));
      v.fill.scale.z = Math.max(0.01, 1 - u.roll.time / (a.windup * state.tuning.castTime || 1));
    }
    this.prune(this.rolls, seen);

    // Colosseums: the ground inside is marked for as long as slams hit harder there.
    seen.clear();
    for (const z of state.arenas) {
      seen.add(z.id);
      let v = this.arenas.get(z.id);
      const owner = state.units.find((u) => u.id === z.owner);
      const champ = owner?.kind === "champion" ? getChampion(owner.champion) : undefined;
      if (!v) this.arenas.set(z.id, (v = this.voiced(this.makeArea(z.radius, owner?.team ?? 0, champ?.color ?? "#ffffff", false), owner?.team ?? 0, z.owner)));
      v.group.position.set(z.x, 0.035, z.z);
      this.colosseum.hold(z.id, z.x, z.z, z.radius, z.time, dt, this.paletteOf(state, z.owner, "#8fc46b").col, champ?.color ?? "#8fc46b");
    }
    this.prune(this.arenas, seen);
    this.colosseum.retain(seen);

    // Gravity wells: a turning ring as wide as the pull.
    seen.clear();
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || c.mode !== "well") continue;
      const owner = state.units.find((u) => u.id === c.owner);
      const def = owner?.kind === "champion" ? getChampion(owner.champion).companion : undefined;
      if (def?.command.kind !== "well") continue;
      seen.add(c.id);
      let v = this.wells.get(c.id);
      if (!v) this.wells.set(c.id, (v = this.timedWell(def.command.radius, c.team, c.owner, def.color)));
      v.group.position.set(c.x, 0.035, c.z);
      v.timer.setTime(c.modeTime, def.command.duration);
    }
    this.prune(this.wells, seen);

    // Mines: while one lies (waking, or awake with nobody near), the reach within which it will pick its prey, filling
    // up as it wakes; once it runs or flies at somebody, the reach of its blast, carried along with it.
    seen.clear();
    const running = new Set<number>();
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || (c.mode !== "arm" && c.mode !== "chase" && c.mode !== "kicked")) continue;
      const owner = state.units.find((u) => u.id === c.owner);
      const def = owner?.kind === "champion" ? getChampion(owner.champion).companion : undefined;
      const cmd = def?.command;
      if (!def || cmd?.kind !== "chase") continue;
      const q = pos(c);
      if (c.mode === "kicked" || c.target >= 0) {
        running.add(c.id);
        let v = this.mineBlasts.get(c.id);
        if (!v) this.mineBlasts.set(c.id, (v = this.voiced(this.makeArea(cmd.radius, c.team, def.color, false), c.team, c.owner)));
        v.group.position.set(q.x, 0.035, q.z);
      } else {
        seen.add(c.id);
        let v = this.mines.get(c.id);
        if (!v) this.mines.set(c.id, (v = this.voiced(this.makeArea(cmd.acquireRadius, c.team, def.color, true), c.team, c.owner)));
        v.group.position.set(q.x, 0.035, q.z);
        // Ticker already draws the real fuse in dashes once armed.
        const k = c.mode === "arm" ? 1 - Math.max(0, c.modeTime) / cmd.armTime : 1;
        v.fill?.scale.setScalar(Math.max(0.01, cmd.acquireRadius * k));
      }
    }
    this.prune(this.mines, seen);
    this.prune(this.mineBlasts, running);

    // Firewalls: a fissure of fire along their line (vfx/Firewall.ts).
    seen.clear();
    for (const w of state.firewalls) {
      if (w.touched) continue;
      seen.add(w.id);
      this.firewall.burn(w, dt, this.paletteOf(state, w.owner, "#ff6a1a").col);
    }
    this.firewall.retain(seen);

    // The fan draws the pull. The inner arc counts down to the snap, the outer rim stays fixed.
    seen.clear();
    for (const w of state.wells) {
      seen.add(w.id);
      const a = abilityById(w.abilityId);
      let v = this.sinks.get(w.id);
      if (!v) this.sinks.set(w.id, (v = this.timedWell(w.radius, w.team, w.owner, a?.color ?? "#8f73ff", w.returns)));
      v.group.position.set(w.x, 0.035, w.z);
      if (a?.kind === "gravityWell") v.timer.setTime(w.time, a.duration);
    }
    this.prune(this.sinks, seen);

    // The two gate ends share their companion's lifetime.
    seen.clear();
    for (const g of state.gates) {
      seen.add(g.id);
      let v = this.gates.get(g.id);
      if (!v) this.gates.set(g.id, (v = this.makeGate(g, this.paletteOf(state, g.owner, "#ffb6a3").hex)));
      const owner = championById(state, g.owner);
      const holder = owner && companionOf(state, owner);
      const cmd = owner && getChampion(owner.champion).companion?.command;
      [g.a, g.b].forEach((end, i) => {
        const e = v.ends[i]!;
        e.ring.position.set(end.x, 0.03, end.z);
        e.rim.material.opacity = g.open ? 0.95 : 0.35;
        e.pool.material.opacity = g.open ? 0.5 : 0.08;
        e.timer.visible = g.open && holder?.mode === "gate";
        if (holder && cmd?.kind === "gate") e.timer.setTime(holder.modeTime, cmd.duration);
      });
      v.link.position.set(g.a.x, 0.025, g.a.z);
      v.link.rotation.y = Math.atan2(g.b.x - g.a.x, g.b.z - g.a.z);
      v.link.scale.set(0.1, 1, Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z));
      v.link.material.opacity = g.open ? 0.22 : 0.1;
    }
    this.prune(this.gates, seen);

    // Creases waiting to fold over: the wind-up's picture, where it was drawn, filling over the delay.
    seen.clear();
    for (const f of state.folds) {
      seen.add(f.id);
      let v = this.folds.get(f.id);
      if (!v) this.folds.set(f.id, (v = this.voiced(this.makeFold(f.team, abilityById(f.abilityId)?.color ?? "#c9655a", f.halfLength, f.depth), f.team, f.owner)));
      v.group.position.set(f.x, 0.04, f.z);
      v.group.rotation.y = Math.atan2(f.nx, f.nz);
      // (The wind-up filled the first quarter.)
      v.fill?.scale.setZ(Math.max(0.01, f.depth * (0.25 + 0.75 * Math.min(1, f.t / f.delay))));
    }
    this.prune(this.folds, seen);

    // Domes that slow shots (Fermata): the ground under it and a faint shell over it; the fill shrinks as its time runs out.
    seen.clear();
    for (const d of state.domes) {
      seen.add(d.id);
      let v = this.domes.get(d.id);
      if (!v) {
        const color = abilityById(d.abilityId)?.color ?? "#5c7a99";
        v = this.makeArea(d.radius, d.team, color, true);
        const shell = new THREE.Mesh(G.sphere, basic(color, 0.1));
        shell.scale.set(d.radius, d.radius * 0.55, d.radius);
        v.group.add(shell);
        hush(v.group, this.voiceOf(d.team, d.owner));
        this.domes.set(d.id, v);
      }
      v.group.position.set(d.x, 0.035, d.z);
      v.fill?.scale.setScalar(Math.max(0.01, d.radius * Math.min(1, d.time / d.duration)));
    }
    this.prune(this.domes, seen);

    // Somebody inside a body (PossessAbility): a ring of hers round its feet, its fill running out with her time in there.
    seen.clear();
    for (const u of state.units) {
      const host = u.kind === "champion" && !u.dead ? possessedBy(state, u) : undefined;
      if (!host || u.kind !== "champion" || !u.possess || this.hidden.has(host.id)) continue;
      seen.add(u.id);
      let v = this.possessed.get(u.id);
      if (!v) {
        v = this.makeArea(POSSESSED_RING, u.team, getChampion(u.champion).color, true);
        this.possessed.set(u.id, v);
      }
      const q = pos(host);
      v.group.position.set(q.x, 0.04, q.z);
      v.fill?.scale.setScalar(Math.max(0.01, POSSESSED_RING * Math.max(0, u.possess.time / u.possess.total)));
    }
    this.prune(this.possessed, seen);
    // And the way out, from the first moment: an arrow from the host toward the cursor, as far as she would slide. Her own
    // side's alone: the enemy is not told where she will come out.
    seen.clear();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || u.team !== this.viewerTeam) continue;
      const host = possessedBy(state, u);
      // (Not in her bat: there she is the one who flies, and the arrow would be in the way of it all along.)
      const way = host?.kind === "champion" ? possessExit(state, u) : undefined;
      if (!host || !way) continue;
      seen.add(u.id);
      let v = this.exits.get(u.id);
      if (!v) this.exits.set(u.id, (v = this.voiced(this.makeStrip(u.team, getChampion(u.champion).color, u.radius * 1.4, { head: true }), u.team, u.id)));
      const q = pos(host);
      v.group.position.set(q.x + way.x - host.x, 0.05, q.z + way.z - host.z);
      v.group.rotation.y = Math.atan2(way.nx, way.nz);
      this.setLane(v, Math.max(EXIT_MIN, way.run));
      v.fill.scale.z = Math.max(0.01, 1 - u.possess!.time / u.possess!.total);
    }
    this.prune(this.exits, seen);

    // The ground a bat patrols (the `bat` command): whoever comes into it is its prey. The fill runs out with its time.
    seen.clear();
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || c.mode !== "hunt" || c.target >= 0) continue;
      const owner = championById(state, c.owner);
      const cmd = owner ? getChampion(owner.champion).companion?.command : undefined;
      if (!owner || cmd?.kind !== "bat") continue;
      seen.add(c.id);
      let v = this.patrols.get(c.id);
      if (!v) this.patrols.set(c.id, (v = this.voiced(this.makeArea(cmd.patrol.radius, c.team, getChampion(owner.champion).color, true), c.team, owner.id)));
      v.group.position.set(c.tx, 0.035, c.tz);
      v.fill?.scale.setScalar(Math.max(0.01, cmd.patrol.radius * Math.max(0, c.modeTime / cmd.patrol.time)));
    }
    this.prune(this.patrols, seen);

    // Spheres of blood flying to friends: a dark drop in a pale one, swinging out on its way and in again.
    seen.clear();
    for (const f of state.spheres) {
      const to = championById(state, f.to);
      if (!to || (f.team !== this.viewerTeam && !(this.seenAt?.(state, f.owner, f.x, f.z) ?? true))) continue;
      seen.add(f.id);
      const hex = abilityById(f.abilityId)?.color ?? "#d84a62";
      const q = pos(f);
      const end = pos(to);
      const dx = end.x - q.x;
      const dz = end.z - q.z;
      const d = Math.hypot(dx, dz) || 1;
      let v = this.spheres.get(f.id);
      if (!v) {
        const group = new THREE.Group();
        const glow = new THREE.Mesh(G.sphere, basic(hex, 0.55));
        glow.scale.setScalar(SPHERE_SIZE);
        const core = new THREE.Mesh(G.sphere, basic("#ffd9d4", 0.95));
        core.scale.setScalar(SPHERE_SIZE * 0.5);
        group.add(glow, core);
        this.group.add(group);
        this.spheres.set(f.id, (v = { group, from: d, side: ((f.id % 3) - 1) * SPHERE_SWING }));
      }
      const out = Math.sin(Math.PI * Math.min(1, d / v.from)) * v.side;
      v.group.position.set(q.x - (dz / d) * out, FLIGHT_Y + Math.abs(out) * 0.4, q.z + (dx / d) * out);
      const at = v.group.position;
      this.particles.emit(at.x, at.y, at.z, { n: Math.random() < dt * 60 ? 1 : 0, spd: 0.5, vy: -0.4, col: rgb("#f0405c"), col2: rgb("#8e1f38"), life: 0.4, size: 0.28, jit: 0.12 });
    }
    this.prune(this.spheres, seen);

    // Veins: a red line from her to whoever it holds, friend or foe, thinner as its time runs out; on herself, a ring at her feet.
    const held = new Set<string>();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || !u.vein) continue;
      const a = abilityById(u.vein.abilityId);
      if (a?.kind !== "vein") continue;
      for (const id of u.vein.from !== undefined ? [u.vein.from] : u.vein.to) {
        const t = id === -1 ? { id, ...state.orb } : championById(state, id);
        if (!t || this.hidden.has(u.id) || this.hidden.has(id)) continue;
        const key = `${u.id}:${id}`;
        held.add(key);
        let v = this.veins.get(key);
        if (!v) this.veins.set(key, (v = this.makeVein(u, a.color, id === u.id)));
        const p = pos(u);
        const q = id === -1 ? t : pos(t);
        const left = Math.max(0, Math.min(1, u.vein.time / a.time));
        if (v.line) {
          v.group.position.set(p.x, VEIN_Y, p.z);
          v.group.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
          v.line.scale.set(0.35 + 0.65 * left, 1, Math.max(0.01, Math.hypot(q.x - p.x, q.z - p.z)));
        } else {
          v.group.position.set(p.x, 0.05, p.z);
          (v as AreaView).fill?.scale.setScalar(Math.max(0.01, VEIN_RING * left));
        }
      }
    }
    for (const [key, v] of this.veins) {
      if (held.has(key)) continue;
      discard(this.group, v.group);
      this.veins.delete(key);
    }

    // A fork standing: how far its pulse reaches (the shove's warning), filling up again after it was rung, and the
    // wider ring of its hum round it.
    seen.clear();
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || c.mode !== "stand") continue;
      const owner = state.units.find((u) => u.id === c.owner);
      const def = owner?.kind === "champion" ? getChampion(owner.champion).companion : undefined;
      const cmd = def?.command;
      if (!def || cmd?.kind !== "fork") continue;
      seen.add(c.id);
      let v = this.forks.get(c.id);
      if (!v) {
        v = this.makeArea(cmd.pulse.radius, c.team, def.color, true);
        const hum = new THREE.Mesh(G.ring, basic(def.color, 0.45));
        hum.scale.setScalar(cmd.aura.radius);
        hum.position.y = 0.01;
        v.group.add(hum);
        hush(v.group, this.voiceOf(c.team, c.owner));
        this.forks.set(c.id, v);
      }
      const q = pos(c);
      v.group.position.set(q.x, 0.035, q.z);
      v.fill?.scale.setScalar(Math.max(0.01, cmd.pulse.radius * (1 - Math.max(0, c.ringLock) / cmd.pulse.cooldown)));
    }
    this.prune(this.forks, seen);

    // An undo being wound up: a line from each champion it will take back to the spot it will be set down on.
    seen.clear();
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || !u.cast) continue;
      const a = abilityOf(u, u.cast.slot);
      if (a?.kind !== "rewind") continue;
      const k = castProgress(state, u);
      for (const t of state.units) {
        if (t.kind !== "champion" || t.team !== u.team || t.dead || this.hidden.has(t.id)) continue;
        const then = t.past[0];
        if (!then || (t !== u && Math.hypot(t.x - u.x, t.z - u.z) >= a.radius)) continue;
        seen.add(t.id);
        let v = this.rewinds.get(t.id);
        if (!v) {
          const strip = this.makeStrip(t.team, a.color, REWIND_LINE);
          const end = new THREE.Mesh(G.ring, basic(this.teamColor(t.team), 0.9));
          end.scale.setScalar(t.radius);
          strip.group.add(end);
          hush(strip.group, this.voiceOf(u.team, u.id));
          this.rewinds.set(t.id, (v = { ...strip, end }));
        }
        const q = pos(t);
        const d = Math.hypot(then.x - q.x, then.z - q.z);
        v.group.position.set(q.x, 0.04, q.z);
        v.group.rotation.y = Math.atan2(then.x - q.x, then.z - q.z);
        v.stretch.scale.z = Math.max(0.01, d);
        v.fill.scale.z = Math.max(0.01, k);
        v.end.position.set(0, 0.01, d);
      }
    }
    this.prune(this.rewinds, seen);

    // Commanded companions announce where they are going: the Boulder's path while it curls up and while it rolls,
    // the line of the Hound's pounce. (A stake's is a ring where it goes in: below.)
    seen.clear();
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || (c.mode !== "roll" && c.mode !== "go" && c.mode !== "cover")) continue;
      const owner = state.units.find((u) => u.id === c.owner);
      const def = owner?.kind === "champion" ? getChampion(owner.champion).companion : undefined;
      const cmd = def?.command;
      if (def && cmd?.kind !== "double" && c.mode !== "cover" && onField(c) && !this.hidden.has(c.id)) {
        const p = pos(c);
        this.shotLights.wake(c, p.x, p.z, def.color);
      }
      if (!def || (cmd?.kind !== "roll" && cmd?.kind !== "pounce")) continue;
      // Lying as cover: its owner winding up a blow that will knock it on shows where it will roll.
      const winding = c.mode === "cover" && owner?.kind === "champion" && owner.cast ? owner : null;
      const blow = winding ? abilityOf(winding, winding.cast!.slot) : undefined;
      const push = winding && blow ? companionPushOf(state, winding, blow) : null;
      if (c.mode === "cover" && !push) continue;
      seen.add(c.id);
      let v = this.paths.get(c.id);
      if (!v) {
        // A roll that is curled up by holding its key grows its path, with the faint rest of a full roll past it.
        v = this.voiced(this.makeStrip(c.team, def.color, c.radius * 2, { head: true }), c.team, c.owner);
        this.paths.set(c.id, v);
      }
      const q = pos(c);
      v.group.position.set(q.x, 0.04, q.z);
      if (push && winding) {
        v.group.rotation.y = Math.atan2(push.nx, push.nz);
        this.setLane(v, push.distance);
        // (Clamped: a charged wind-up runs on past its time while its key is held.)
        v.fill.scale.z = Math.max(0.01, Math.min(1, winding.cast!.total > 0 ? 1 - winding.cast!.time / winding.cast!.total : 1));
      } else if (cmd.kind === "roll") {
        v.group.rotation.y = Math.atan2(c.rollX, c.rollZ);
        // While it curls up under its owner's held key, the head lights at the full roll; rolling, it shows what is left.
        const curling = !!cmd.charge && !!c.chargeHold;
        const share = curling ? (c.travel - cmd.minRange) / Math.max(1e-6, cmd.maxRange - cmd.minRange) : 0;
        // Curling, the path is filled and as long as the roll would go now (set by setLane).
        this.setLane(v, c.travel, curling ? { full: holdFull(share, cmd.charge!.time) } : undefined);
        if (!curling) v.fill.scale.z = cmd.windup > 0 ? Math.max(0.01, Math.min(1, 1 - Math.max(0, c.modeTime) / cmd.windup)) : 1;
      } else {
        const d = Math.hypot(c.tx - q.x, c.tz - q.z);
        v.group.rotation.y = Math.atan2(c.tx - q.x, c.tz - q.z);
        this.setLane(v, d);
        v.fill.scale.z = 1;
      }
    }
    this.prune(this.paths, seen);

    // A compact lifetime round the foot of a deployed companion. A second push may leave only
    // part of the original cover time. A double's lifetime is private to its team.
    seen.clear();
    for (const c of state.units) {
      if (c.kind !== "companion" || !showDeployment(c, this.viewerTeam, this.hidden)) continue;
      const owner = championById(state, c.owner);
      const def = owner && getChampion(owner.champion).companion;
      if (!def) continue;
      const cmd = def.command;
      const duration = "coverTime" in cmd ? cmd.coverTime : "duration" in cmd ? cmd.duration : 0;
      if (!duration) continue;
      seen.add(c.id);
      let v = this.deployments.get(c.id);
      if (!v) {
        const group = new THREE.Group();
        const r = c.mode === "ride" ? 1.45 : c.radius + 0.42;
        const track = new THREE.Mesh(ringBand(r - 0.16, r + 0.035), basic(0x2a1e28, 0.6));
        const timer = new DurationArc(r, 0.11, def.color);
        group.add(track, timer);
        hush(group, this.voiceOf(c.team, c.owner));
        this.group.add(group);
        this.deployments.set(c.id, (v = { group, timer }));
      }
      const p = pos(c);
      v.group.position.set(p.x, 0.055, p.z);
      v.timer.setTime(c.modeTime, duration);
    }
    this.prune(this.deployments, seen);

    // A thrown stake: a ring on the floor where it will go in, filling as it comes down.
    seen.clear();
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || c.mode !== "go") continue;
      const owner = state.units.find((u) => u.id === c.owner);
      const def = owner?.kind === "champion" ? getChampion(owner.champion).companion : undefined;
      const cmd = def?.command;
      if (!def || cmd?.kind !== "stake") continue;
      seen.add(c.id);
      const r = cmd.radius + STAKE_MARK;
      let v = this.stakeMarks.get(c.id);
      if (!v) this.stakeMarks.set(c.id, (v = this.voiced(this.makeArea(r, c.team, def.color, true), c.team, c.owner)));
      v.group.position.set(c.tx, 0.035, c.tz);
      const q = pos(c);
      const left = Math.hypot(c.tx - q.x, c.tz - q.z);
      v.fill?.scale.setScalar(Math.max(0.01, r * Math.min(1, 1 - left / cmd.maxRange)));
    }
    this.prune(this.stakeMarks, seen);

    // A shield a code effect draws (Flame Shield): its shell around the champion while it holds.
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || statusStrength(u, "shield") <= 0) continue;
      if (!Object.values(getChampion(u.champion).abilities).some((a) => codeOn(a.vfx?.code, "shield"))) continue;
      // Hidden by the fog of war with the champion it is on, as its other statuses are.
      if (this.hidden.has(u.id)) {
        this.flameShield.forget(u.id);
        continue;
      }
      const q = pos(u);
      this.flameShield.hold(u.id, q.x, q.z, this.paletteOf(state, u.id, "#ff7a2b").col, dt);
    }
    // The energy bar filled: the column plays once, around a champion of the viewer's own team (an enemy's energy is
    // shown nowhere). One already full when first seen (a match that starts with free energy) does not play it.
    for (const u of state.units) {
      if (u.kind !== "champion" || u.team !== this.viewerTeam) continue;
      const full = onField(u) && u.energy >= rules.energy.max;
      const was = this.energyFull.get(u.id);
      this.energyFull.set(u.id, full);
      if (full && was === false && !this.hidden.has(u.id)) this.energyPillar.play(() => this.drawnAt(u.id));
    }
    // Code effects not drawn this frame have ended.
    for (const k of this.kits) k.frame?.(this.ctx, dt);
    this.fireShots.endFrame();
    this.flameShield.endFrame();
  }

  /** Where unit `id` is drawn this frame, or null while it is off the field or hidden by the fog of war. */
  private drawnAt(id: number): { x: number; z: number } | null {
    const u = this.lastState?.units.find((v) => v.id === id);
    if (!u || !onField(u) || this.hidden.has(id)) return null;
    return this.ctx.pos(u);
  }

  /** The code effect that draws projectile `p`: its ability's, or for a companion's shot the companion's. */
  private shotCode(p: Projectile, state: MatchState): string | undefined {
    if (p.abilityId) return abilityById(p.abilityId)?.vfx?.code;
    const owner = state.units.find((u) => u.id === p.credit);
    return owner?.kind === "champion" ? getChampion(owner.champion).companion?.vfx?.code : undefined;
  }

  clear(): void {
    this.shotLights.reset();
    const none = new Set<number>();
    for (const f of this.transients) discard(this.group, f.mesh);
    this.transients.length = 0;
    for (const c of this.cuts) discard(this.group, c.group);
    this.cuts.length = 0;
    this.prune(this.projectiles, none, (v) => {
      v.core?.dispose();
      if (v.chain) this.group.remove(v.chain);
    });
    this.prune(this.grounds, none);
    this.prune(this.threads, none);
    this.kit.clear();
    for (const e of [this.meteor, this.firewall, this.fireShots, this.flameShield, this.maelstrom, this.colosseum, this.ramen, this.raiseWall, this.ram, this.stoneskin, this.faultLine, this.boulder, ...this.kits]) e.clear();
    this.prune(this.zones, none);
    this.prune(this.traps, none);
    this.prune(this.casts, none);
    this.prune(this.leaps, none);
    this.prune(this.channels, none);
    this.prune(this.heaves, none);
    this.prune(this.yanks, none);
    this.prune(this.braces, none);
    this.prune(this.melts, none);
    this.prune(this.bristles, none);
    this.prune(this.rolls, none);
    this.prune(this.arenas, none);
    this.prune(this.wells, none);
    this.prune(this.mines, none);
    this.prune(this.mineBlasts, none);
    this.prune(this.sinks, none);
    this.prune(this.paths, none);
    this.prune(this.deployments, none);
    this.prune(this.stakeMarks, none);
    this.prune(this.gates, none);
    this.prune(this.folds, none);
    this.prune(this.domes, none);
    this.prune(this.possessed, none);
    this.prune(this.exits, none);
    this.prune(this.spheres, none);
    this.prune(this.patrols, none);
    this.prune(this.rites, none);
    for (const v of this.veins.values()) discard(this.group, v.group);
    this.veins.clear();
    this.prune(this.forks, none);
    this.prune(this.rewinds, none);
  }
}

