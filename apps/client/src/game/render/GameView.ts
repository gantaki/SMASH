// Presentation of one match: owns the Three.js scene and turns sim state + events into pictures and sound.
// It never mutates sim state (architecture rule 4).

import * as THREE from "three";
import { OBSTACLES, STATUSES, abilityById, arena, exBaseOf, getChampion, rules, type Ability, type AbilitySlot } from "@smash/content";
import { drawsWindUp, isBasicAttack, privateCast } from "./telegraph.ts";
import { showsDamageNumber } from "./damageNumbers.ts";
import {
  abilityOf,
  pointVisibleTo,
  veiledFrom,
  seenBy,
  hasStatus,
  immaterialPhase, spotlightOpacity, spotlightBlink,
  championOfSlot,
  onField,
  companionOf,
  champions,
  kitAbility,
  teamOfSlot,
  obstaclePenetration,
  arenaOutline,
  arenaShape,
  wallDistance,
  isAirborne,
  isDouble,
  surfaceAt,
  EFFIGY,
  effigyAbilityOf,
  isEffigy,
  spiritOn,
  statusOf, type ChampionUnit,
  type CompanionUnit,
  type MatchState,
  type Projectile,
  type SimEvent,
  type Unit,
  outsideZone,
} from "@smash/sim";
import { placeSound, type SoundFocus } from "../../audio/mix.ts";
import { arpeggioCue, chordCues, toneCue } from "../../audio/tune.ts";
import { soundFocus } from "./soundFocus.ts";
import type { AudioEngine, PlayOptions } from "../../audio/AudioEngine.ts";
import { MatchVoice } from "../../audio/voice/MatchVoice.ts";
import type { VoiceDirector } from "../../audio/voice/VoiceDirector.ts";
import { Fog } from "./Fog.ts";
import { Fx } from "./Fx.ts";
import { prepareHystrixQuills } from "./vfx/quill/parts.ts";
import { Silk } from "./vfx/nagi/silk.ts";
import { jawTrapModel } from "./trap.ts";
import { GOLD, ALLY, FOE, G, basic, clamp, discard, rand, releaseOwned, rgb, texturesOf, type RGB } from "./gfx.ts";
import { addInk, ENV_INK, inkMaterial, setInkAmbient, setInkViewport, setStageTone, setWind } from "./toon.ts";
import { resetZone, setVoid, voidIsOn } from "./zone.ts";
import { Hazards } from "./Hazards.ts";
import { ORB_HOVER, ORB_SPARK, orbBurst } from "./OrbGlow.ts";
import { ObjectivesView } from "./Objectives.ts";
import { SpawnZoneView } from "./SpawnZone.ts";
import { Overlay } from "./Overlay.ts";
import { Particles } from "./Particles.ts";
import { RAGDOLL, blowOf, impulseFor, type Blow, type Impulse, type RagdollWorld } from "./Ragdoll.ts";
import { SpineFx } from "./SpineFx.ts";
import { codeOn, shellOn } from "./vfx/codeEffects.ts";
import { flameNova } from "./vfx/light.ts";
import { compileInSlices, drawOnce, drawnInSoftware, finishPrograms, keepPrograms } from "./programs.ts";
import { warmEffects, warmHidden } from "./vfx/warm.ts";
import { keptPrograms, stageRatio, stageRenderer } from "./stage.ts";
import { ReachPreview } from "./ReachPreview.ts";
import { coreScale } from "./vfx/spineManifest.ts";
import { ChampionView, CompanionView, fainterLook, type Pose, type VeilLook } from "./Units.ts";
import { anchorLine } from "./anchorLay.ts";
import { MATCH_LOAD_MAX_S } from "../matchLoading.ts";
import { characterModelStatus, loadCharacters, preloadMatchCharacters, propModel, propsOf } from "./characters.ts";
import { loadsSettled } from "./loadTracker.ts";
import { settings } from "../../settings/settings.ts";
import { lookOf, type ArenaLook } from "./arenaLook.ts";
import { Bloom } from "./post/Bloom.ts";
import { GpuTimer } from "./post/GpuTimer.ts";
import { PerfMeter } from "./post/PerfMeter.ts";
import { WADE_KNEE } from "./Water.ts";
import { World } from "./World.ts";
import { turnedView } from "./turnedView.ts";
import { FREE_CAM, ZOOM_CAM, keptLookPoint, panLookPoint, wheelZoom, zoomFloor, zoomHidesOverlay, zoomPose } from "./zoomCam.ts";
import { bigHitShake, CameraKick, DEFAULT_FEEL, kickAmount, LOW_HEALTH, type ViewFeel } from "./feel.ts";
import { denialIcon, denialSound, denialText } from "./denial.ts";
import { keyLabel } from "../../i18n/content.ts";
import { fixed, t } from "../../i18n/t.ts";
import { earnedTitle } from "../../ui/titles.ts";
import { StatusScreen } from "./StatusScreen.ts";
import { NO_FRAME, NO_ZONE, followZone, zoneFrame, type ZoneScreen } from "./screenLooks.ts";
import { HEDGE_HEIGHT } from "./Hedge.ts";
import { buildStake, STAKE_TOP } from "./StakeModel.ts";
import { FrenzySight } from "./FrenzySight.ts";
import { flourish } from "./vfx/Flourish.ts";
import { CombatLight, combatLook } from "./vfx/CombatLight.ts";
import { cameraWeight, strongestContacts, strongestKick } from "./impactMotion.ts";
import { bumpBurst, impactSurface, projectileDebris, slamBurst, wake } from "./vfx/impacts.ts";
import { groundCrack } from "./vfx/groundCrack.ts";

const DEG = Math.PI / 180;
/** The gameplay camera; how it follows, leans and kicks is `ViewFeel` (feel.ts). */
// Pitched 66° as Battlerite's top-down camera (game data), the same 28.85 m from the point it looks at.
const CAMERA = { fov: 45, height: 26.36, back: 11.73 };
/** How high a champion's bar (its health, energy, name or status) floats over the top of its model, metres. */
const CHAMPION_BAR_HEIGHT = 3.45;
const TELEPORT_DISTANCE = 3;
/**
 * Online guest: when a snapshot corrects the prediction, units glide to where they really are instead of jumping.
 * The leftover error shrinks by e (about 63%) every this many seconds.
 */
const CORRECTION_SMOOTH_TIME = 0.1;
/** Below this many meters a leftover correction is dropped. */
const CORRECTION_EPSILON = 0.001;
/** How tall obstacles are, for ragdolls flying over or into them (matches the meshes in World.ts). */
const OBSTACLE_HEIGHT = { stone: 3.3, wood: 1.4, crate: 1.1, wall: 1.7, concrete: 3.2, hedge: HEDGE_HEIGHT, bumper: 1.2, spikes: 1.3, furrow: 0, stake: STAKE_TOP } as const;
const RIM = { height: 1.2, thickness: 1, standsGap: 7.2 } as const;

const DUST: [RGB, RGB] = [rgb("#f2d18c"), rgb("#66482a")];
/** The ring a jump pad's landing throws out: the dust's own tone, not a side's colour. */
const DUST_RING = 0xe8cf9a;
/** A disc's share of a blow (discShare) is heard from this much damage. */
const DISC_SHARE_HEARD = 3;
/** The cracks a jump pad's landing leaves, and a powder barrel's blast: this much of the reach of each (groundCrack.ts). */
const PAD_CRACK = 0.9;
const BLAST_CRACK = 0.75;
const WOOD: [RGB, RGB] = [rgb("#c0803f"), rgb("#593314")];
const STONE: [RGB, RGB] = [rgb("#d9b48a"), rgb("#4a2f1c")];
/** Sparks and flakes off Atrax's stake (the `stake` obstacle): iron struck, driven in, broken. */
const IRON_SPARK: [RGB, RGB] = [rgb("#fff1cf"), rgb("#8a8378")];
const IRON_BITS: [RGB, RGB] = [rgb("#6c6a66"), rgb("#1c1b1d")];
/** Wading: how fast a model steps down into the water (1/s), spray a second (how far up the leg: WADE_KNEE, Water.ts). */
const WADE_EASE = 12;
const WADE_SPRAY = 14;
/** A unit's ring lies this far over the floor; a wading unit's is kept there, over the water. */
const WADE_RING = 0.03;
const SPRAY: [RGB, RGB] = [rgb("#eef6f2"), rgb("#8fb8b4")];
const SPARK: [RGB, RGB] = [rgb("#fff2d9"), rgb("#b33319")];
/** A double popping: a burst of feathers, white and blue-black. */
const FEATHERS: [RGB, RGB] = [rgb("#f4f8ff"), rgb("#27304a")];
/** Size of a held wind-up effect when the wind-up starts and when it is full (`vfx.cast`). */
const CAST_GROW: [number, number] = [0.6, 1.3];
/** Size of a projectile's hit effect where it goes through a target and flies on (`vfx.hit`). */
const PIERCE_HIT = 0.7;
const GOLDEN: [RGB, RGB] = [rgb("#fff299"), rgb("#e6800d")];
/** A shard's colour, by what it gives (as in Objectives.ts). */
const SHARD_COLOR = { health: 0x2fd46a, energy: 0xffb21f } as const;
/** A fallen champion's essence: the amber of its ball's halo (ShardOrb.ts). */
const ESSENCE_COLOR = 0xffc94a;
/** The other team's essence: grey, as its ball (ShardOrb.ts "essenceFoe"). */
const ESSENCE_FOE_COLOR = 0x8c8c8c;

export interface ViewCallbacks {
  message(text: string, seconds: number, big?: boolean): void;
}

/** A dead champion this close to sudden death's void's drawn edge, or past it, melts into it. */
const VOID_DEATH_PAD = 0.5;
const VOID_SPARK: [RGB, RGB] = [
  [0.88, 0.85, 1],
  [0.29, 0.16, 0.82],
];

/** Compiles in sudden death's void, or out of it, and puts it back as it was (compileInSlices `under`). */
function inVoid(on: boolean): () => () => void {
  return () => {
    const was = voidIsOn();
    setVoid(on);
    return () => setVoid(was);
  };
}

/** A shot whose landings are heard as the tones of a tune (`tone`, `chainHit`), with no plain hit under them. */
const playsTones = (a: Ability | undefined): boolean => a?.kind === "projectile" && (!!a.melody || !!a.jump?.chain);

export class GameView {
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 220);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  /** The effects' warm-up (vfx/warm.ts): never drawn, kept so their shader programs stay compiled. */
  private warm: THREE.Object3D | null = null;
  /** `fx` with its plain visuals (rings, discs, flashes, booms, scorches) doing nothing: for events a module claims. */
  private get mutedFx(): Fx {
    return (this.mutedFxCache ??= new Proxy(this.fx, {
      get: (t, k) => {
        if (typeof k === "string" && MUTED_FX.has(k)) return () => {};
        const v = Reflect.get(t, k) as unknown;
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
    }));
  }
  private mutedFxCache: Fx | null = null;
  /** Programs the renderer keeps (keepPrograms): the session's, for every view on it (stage.ts). */
  private readonly keptPrograms: WeakSet<object>;
  /** The arena's sky light: the toon materials' ambient (setInkAmbient) is set from it before each frame. */
  private readonly hemi: THREE.HemisphereLight;
  /** How the arena is toned down under the champions (its look's `tone`), shared like the ambient. */
  private readonly stageTone: ArenaLook["tone"];
  /** The scene's hidden objects are to be warmed after the next frame (warmHidden). */
  private hiddenWarm = true;
  /**
   * prepare() has run to its end. The fight can start before (the loading screen's maximum, Game.load): the check of
   * the warm-up (tools/perf/cast_programs.cjs) waits for this, not for the fight.
   */
  prepared = false;
  /** What takes away the views built only to be warmed (warmAside), held until they have been drawn once; null: at once. */
  private asides: (() => void)[] | null = null;
  /** The scene's programs are compiled: no frame is drawn before (the first would compile them all at once). */
  private sceneCompiled = false;
  /**
   * Behind the loading screen (it hides the canvas) no frame is drawn until every warm-up has compiled: a frame drawing
   * one thing whose program is not ready holds the page until the GPU is through all it was handed before it.
   */
  private compilingAll = false;
  /** Shader compiles started for this match (the warm-ups): the loading screen before a fight waits for them all. */
  private readonly compiling: Promise<unknown>[] = [];
  /** The Spine sheets loaded (or failed); their warm-up is one of `compiling` from then on. */
  private readonly spineIn: Promise<unknown>;
  /** The glTF models loaded and swapped in for the placeholders (or failed). */
  readonly modelsReady: Promise<void>;
  /** Frames drawn so far, and who waits for the next one. */
  private framesDrawn = 0;
  private frameWaiters: (() => void)[] = [];
  private readonly particles = new Particles();
  private readonly world: World;
  private readonly fx: Fx;
  private readonly combatLight: CombatLight;
  private readonly hazards: Hazards;
  private readonly objectives: ObjectivesView;
  private readonly spawnZone: SpawnZoneView;
  private readonly fog: Fog;
  /** Enemy units the fog of war hides from the viewer right now. */
  private readonly hidden = new Set<number>();
  private readonly lastVisible = new Map<number, { x: number; z: number }>();
  /** Atrax's Frenzy on the viewer's own champion: the screen dark but for the enemy champions (FrenzySight.ts). */
  private readonly frenzy = new FrenzySight();
  /** The units whose bars are hidden while it is on (the fog's and everything it does not show). */
  private readonly frenzyHidden = new Set<number>();
  private readonly overlay: Overlay;
  /** Spine effects (BoneGyre exports), played by the ids in ability data (`vfx`). */
  private readonly spine: SpineFx;
  /** Projectiles in flight, as last drawn: which way each goes and how big it is, for the effect where it lands. */
  private readonly flights = new Map<number, { hit: string | undefined; dx: number; dz: number; size: number }>();
  private readonly champs = new Map<number, ChampionView>();
  private readonly pets = new Map<number, CompanionView>();
  /**
   * The doubles of a champion (the `double` companion command), by unit id: each is drawn with its champion's own
   * model. For the other team it is that champion to the eye; its own team sees it see-through, as a veiled ally.
   */
  private readonly doubles = new Map<number, ChampionView>();
  private readonly placeholders = new Map<number, string>();
  private readonly prev = new Map<number, Pose>();
  /** Online guest: how far each unit is still drawn from its simulated spot after a correction (see correct()). */
  private readonly drift = new Map<number, { x: number; z: number }>();
  /** What a button covers, on the floor while the pointer rests on its slot (ReachPreview.ts). */
  private readonly reachPreview: ReachPreview;
  private readonly camTarget = { x: 0, z: 7 };
  private readonly raycaster = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hitPoint = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private shake = 0;
  private lastImpactFlash = -Infinity;
  private readonly wakeAt = new Map<number, number>();
  /** How the camera answers the fight (feel.ts); the training range's panel changes it live. */
  private feel: ViewFeel = { ...DEFAULT_FEEL };
  /** Basic attacks drawn on the floor too (setBasicTelegraphs): only the training range turns it on. */
  private basicTelegraphs = false;
  /** The viewer's own hits knock the camera, and it springs back. */
  private readonly kick = new CameraKick();
  /** Close-up on the viewer's champion (zoomCam.ts): where the wheel asked for, and where the camera is now. */
  private zoomGoal = 0;
  private zoom = 0;
  /**
   * Free look (zoomCam.ts): the viewer's champion is down, so the camera is the viewer's to move round the arena, with
   * the movement keys (`pan`: a world direction, set every frame by Game) or a drag, and to take further out.
   */
  private free = false;
  private readonly pan = { x: 0, z: 0 };
  private alpha = 1;
  /** Heard phases of each fan, until its last disc is gone. */
  private readonly discSounds = new Map<number, Set<string>>();
  /** trapEnd no longer has its trap in the snapshot, but trapSet carries the owner. */
  private readonly trapOwners = new Map<number, number>();
  /** Count is zero once the impact has played, until the last quill is gone. */
  private readonly quillContacts = new Map<number, { tick: number; count: number; x: number; z: number; owner?: number; focus?: SoundFocus }>();
  /** Escalating chime pitch as Efua chains Cowries onto a Spirit host. */
  private readonly cowrieFeed = new Map<number, { count: number; until: number }>();
  /** Wind-up cues still playing, by unit id: cut short if the cast is cancelled or interrupted. */
  private readonly castSounds = new Map<number, () => void>();
  /**
   * The counter's held sound (`counter_stance`), by unit id: every counter's, the same one, faded out the moment the
   * stance ends, however it ends (answered, broken, run out, a death). docs/MECHANICS.md "Counters and stances".
   */
  private readonly counterSounds = new Map<number, () => void>();
  /** The last direct hit each champion took: where it came from and how hard. Launches the ragdoll on death. */
  private readonly lastHit = new Map<number, Blow>();
  private readonly contacts = new Map<number, Extract<SimEvent, { t: "damage" }>>();
  /** Seconds to the next beat of the viewer's heart (`beatHeart`). */
  private heart = 0;
  /**
   * Each living champion's speed as of the last tick seen: a body keeps some of it when it dies. Taken here, before a
   * tick, because the state a death is handled with may be ticks later (a guest's snapshot, several ticks in one frame), when
   * the dead champion stands still.
   */
  private readonly motion = new Map<number, { vx: number; vz: number }>();
  /** Each dead champion's death as handled (blow and spot), for a view rebuilt while its body flew. */
  private readonly deaths = new Map<number, { impulse: Impulse; at: Pose }>();
  /** What the player's settings add (settings/settings.ts): none of it exists while its setting is off. */
  private bloom: Bloom | null = null;
  private perf: PerfMeter | null = null;
  /** What a status on the viewer's champion does to the picture (screenLooks.ts), while its setting is on. */
  private statusScreen: StatusScreen | null = null;
  /** Sudden death's look on the screen, and whether a tick of its damage landed on the viewer since the last frame. */
  private zoneScreen: ZoneScreen = { ...NO_ZONE };
  private zoneHit = false;
  private readonly scratch = new THREE.Vector3();
  private readonly scratchSide = new THREE.Vector3();
  private readonly scratchSize = new THREE.Vector2();
  private timer: GpuTimer | null = null;
  private readonly unsubscribe: () => void;
  /** Where the point the camera looks at may go, on an arena whose look keeps the camera to it (`cameraKeep`). */
  private readonly cameraKeep: { x: number; z0: number; z1: number } | null;
  /** Team 1 sees the arena turned half round, its own side at the bottom (turnedView.ts). */
  readonly turned: boolean;
  /** How deep each unit is drawn in the water it stands in right now (a canal's `depth`), eased so it steps down a bank. */
  private readonly wading = new Map<number, number>();
  /** Latest state seen, for ragdoll collisions against obstacles. */
  private latest: MatchState;
  private disposed = false;
  /** Orbiting camera with no HUD: used behind the menu. */
  orbit = false;
  /**
   * Whether a frame is put on the canvas. The warm-up of the arenas (arenaWarmup.ts) builds and prepares its views
   * without drawing once the title screen no longer hides the canvas: the menu's demo draws on it.
   */
  drawn = true;
  /** Playback rate for positional sounds (lowered while a death slows time). */
  private soundRate = 1;
  /** Updated on events as well as renders, so a snapshot or teleport never uses the previous frame's position. */
  private listener: ChampionUnit;
  /** The champions' voice lines (audio/voice/); none behind the menu. */
  private voice: MatchVoice | null = null;
  private readonly voiceDirector: VoiceDirector | null;
  private readonly viewerTeam: 0 | 1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    overlayRoot: HTMLElement,
    state: MatchState,
    /** The player slot the match is watched from: its champion is "me", its team the allies. */
    private readonly viewerSlot: number,
    private readonly audio: AudioEngine | null,
    private readonly cb: ViewCallbacks,
    voice: VoiceDirector | null = null,
    /** A view of the arenas' warm-up (arenaWarmup.ts): its models load without taking the match's place. */
    private readonly warmup = false,
    /** Online: each slot's mastery of its champion, for the titles (ADR 0070). */
    levels?: readonly (number | null)[],
  ) {
    const heroes = state.config.players.map((p) => p.champion);
    const pets = state.units.filter((u) => u.kind === "companion").map((u) => u.def);
    const ready = warmup ? loadCharacters(heroes, pets) : preloadMatchCharacters(heroes, pets).ready;
    const viewerTeam = teamOfSlot(viewerSlot);
    this.viewerTeam = viewerTeam;
    // The session's renderer (stage.ts): what an earlier view compiled and uploaded is ready for this one.
    this.renderer = stageRenderer(canvas);
    this.keptPrograms = keptPrograms(this.renderer);

    const scene = this.scene;
    // The light is the arena's own (arenaLook.ts): warm dusk on the Stone Arena, firelight in the Forge, cold day on ice.
    const look = lookOf(state);
    const shape = arenaOutline(state);
    const keep = look.cameraKeep;
    this.turned = turnedView(viewerTeam, look);
    this.cameraKeep = keep && shape.kind === "rect" ? { x: Math.max(0, shape.halfWidth - keep.side), z0: Math.min(0, -(shape.halfDepth - keep.far)), z1: Math.max(0, shape.halfDepth - keep.near) } : null;
    const air = look.ambience;
    scene.background = new THREE.Color(air.background);
    scene.fog = new THREE.Fog(air.background, 40, 78);
    const hemi = new THREE.HemisphereLight(air.sky, air.ground, air.skyIntensity);
    scene.add(hemi);
    this.hemi = hemi;
    setInkAmbient(hemi);
    this.stageTone = look.tone;
    setStageTone(look.tone);
    const sun = new THREE.DirectionalLight(air.sun, air.sunIntensity);
    if (look.scene === "thunder") sun.position.set(-20, 33, -13);
    else sun.position.set(-14, 30, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 1, far: 80 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    this.latest = state;
    this.world = new World(state, this.particles, this.turned, this.reducedMotion);
    this.fog = new Fog(arenaOutline(state), this.renderer, state.units.filter((u) => u.team === this.viewerTeam).length);
    this.fx = new Fx(this.particles, viewerTeam);
    this.combatLight = new CombatLight(this.fx.kit, this.reducedMotion);
    this.fx.hidden = this.hidden;
    this.fx.fistOf = (id, at, up, out) => this.champs.get(id)?.fist(at, up, out) ?? false;
    this.fx.focus = id => this.hidden.has(id) ? undefined : (this.champs.get(id) ?? this.doubles.get(id))?.castFocus;
    this.fx.seenAt = (s, id, x, z) => {
      const u = s.units.find((o) => o.id === id);
      return !this.fogOn(s) || !u || u.team === this.viewerTeam || (!veiledFrom(s, this.viewerTeam, u) && pointVisibleTo(s, this.viewerTeam, { x, z }));
    };
    this.hazards = new Hazards(this.particles, state, this.reducedMotion);
    this.objectives = new ObjectivesView(viewerTeam, this.turned, this.reducedMotion);
    this.spawnZone = new SpawnZoneView(viewerTeam, this.particles);
    scene.add(this.world.group, this.fog.group, this.hazards.group, this.objectives.group, this.spawnZone.group, this.fx.group, this.particles.points);
    this.compiling.push(this.fog.compile(this.keptPrograms, this.alive));
    // Every code effect's shaders compiled in the background now, and kept for the session: a cast must not compile
    // (or recompile) a shader mid-frame (vfx/warm.ts).
    const warm = warmEffects(this.renderer, scene, this.camera, this.fx.warmCtx(state), this.alive, [this.fx.warmViews(state)]);
    this.warm = warm.root;
    this.compiling.push(warm.compiled);
    const me = championOfSlot(state, viewerSlot);
    this.listener = me;
    for (const trap of state.traps) this.trapOwners.set(trap.id, trap.owner);
    const teamFight = champions(state).some(u => u.team === viewerTeam && u.id !== me.id && u.controller !== "dummy");
    this.overlay = new Overlay(overlayRoot, canvas, this.camera, teamFight);
    this.overlay.floatShown = (x, z) => this.frenzy.shows(x, z);

    for (const u of state.units) {
      const ally = u.team === viewerTeam;
      // (A double is its champion's model over again.)
      const id = u.kind === "champion" ? u.champion : isDouble(state, u) ? (state.units.find((o) => o.id === u.owner) as ChampionUnit).champion : u.def;
      if (characterModelStatus(id) === "waiting") this.placeholders.set(u.id, id);
      if (u.kind === "champion") {
        this.addUnitView(u);
        const bot = u.controller === "bot" ? ` · ${t("bot")}` : "";
        this.overlay.addChampion(u, getChampion(u.champion).name + bot, ally, u.id === me.id, earnedTitle(u.champion, levels?.[u.slot]));
      } else if (isDouble(state, u)) {
        // A double has the bar of the champion it passes for, for the other team; its own team sees a ghost, no bar.
        const view = this.addUnitView(u) as ChampionView;
        const owner = state.units.find((o) => o.id === u.owner) as ChampionUnit;
        if (!ally) this.overlay.addDouble(u, owner, view.champion.name + (owner.controller === "bot" ? ` · ${t("bot")}` : ""));
      } else {
        this.addUnitView(u);
        this.overlay.addCompanion(u, ally);
      }
    }
    this.modelsReady = ready.then(() => {
      if (this.disposed) return;
      for (const u of this.latest.units) {
        const view = u.kind === "champion" ? this.champs.get(u.id) : (this.doubles.get(u.id) ?? this.pets.get(u.id));
        if (view) this.upgradePlaceholder(u, view);
      }
      this.warmCompanions();
      this.warmProps();
      if (heroes.includes("quill")) {
        const q = prepareHystrixQuills(this.fx.kit);
        if (q) this.warmAside(q, "[quill prop warm-up]", () => q.dispose());
        for (const view of [...this.champs.values(), ...this.doubles.values()]) {
          if (!view.prepareQuillModel()) continue;
          this.hiddenWarm = true;
          void this.compileWithVoid(view.root, "[quill veil warm-up]", {
            under: () => {
              const was = view.veil;
              view.setVeil("ghost");
              return () => view.setVeil(was);
            },
          });
        }
      }
      if (heroes.includes("nagi")) {
        const needles = Silk.needleWarmup();
        if (needles) this.warmAside(needles, "[Zari needle warm-up]", () => discard(this.scene, needles));
      }
      if (heroes.includes("borza")) {
        const trap = jawTrapModel(1);
        if (trap.fitted) {
          if (trap.iron.map) this.renderer.initTexture(trap.iron.map);
          this.warmAside(trap.group, "[trap warm-up]", () => discard(this.scene, trap.group));
        } else discard(this.scene, trap.group);
      }
    });

    this.spine = new SpineFx(scene);
    // A champion's module lays a Spine effect over its own code effect (FxCtx.spine).
    this.fx.playSpine = (id, x, z, dx, dz) => this.spine.play(id, this.camera, x, z, dx, dz);
    // A channel's own effect turns around the champion for as long as the channel lasts.
    this.fx.onChannel = (id, x, z, a) => this.spine.hold(a.vfx?.loop, id, this.camera, x, z);
    // A wind-up's own effect is held along the aim and grows as the wind-up fills.
    this.fx.onCast = (id, x, z, dx, dz, a, k) => this.spine.hold(a.vfx?.cast, id, this.camera, x, z, dx, dz, CAST_GROW[0] + (CAST_GROW[1] - CAST_GROW[0]) * k);
    // A projectile's own trail is held on it, turned along its flight and sized to its core.
    this.fx.onProjectile = (p, x, z, dx, dz) => {
      const vfx = this.shotVfx(p);
      this.flights.set(p.id, { hit: vfx.hit, dx, dz, size: p.visual.size });
      return this.spine.hold(vfx.loop, p.id, this.camera, x, z, dx, dz, coreScale(vfx.loop, p.visual.size));
    };
    this.spineIn = this.spine
      .load()
      .catch((err) => console.warn("Spine effects failed to load; falling back to particles", err))
      // What loaded compiles and uploads now, not on the first effect played.
      .then(() => {
        if (!this.disposed) this.compiling.push(this.spine.warm(this.renderer, this.camera, scene, this.alive));
      });

    this.applySettings();
    this.unsubscribe = settings.subscribe(() => this.applySettings());
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.snapshot(state);
    this.reachPreview = new ReachPreview(me.champion);
    scene.add(this.reachPreview.root);
    this.camTarget.x = me.x;
    this.camTarget.z = me.z + (viewerTeam === 0 ? -3 : 3);
    // The champions' lines load with the match; they are spoken from `begin`, when the fight starts.
    this.voiceDirector = voice && audio ? voice : null;
    this.voiceDirector?.preload([...new Set(champions(state).map((u) => u.champion))]);
    // The announcer calls the first round as the fight starts: its lines load with the match too (none on the range).
    if (state.config.mode !== "training") this.voiceDirector?.preloadAnnouncer();
    // The scene's programs compiled before its first frame is drawn, one at a time where the GPU cannot compile in
    // the background (programs.ts compileInSlices): that frame would compile them all at once, and freeze the page.
    this.compiling.push(warmHidden(this.renderer, scene, this.camera, this.keptPrograms, { alive: this.alive }).then(() => (this.sceneCompiled = true)));
  }

  /** Whether the view is still there: a compile in slices stops once it is gone. */
  private readonly alive = (): boolean => !this.disposed;

  /**
   * Gets everything the fight can show ready before it starts (docs/PERFORMANCE.md §1): the champions' models in
   * place of their placeholders, the Spine sheets, every texture three.js is fetching, each warm-up's shaders
   * compiled, and a last pass over the whole scene (hidden things included) once all of that is in. Draw frames
   * meanwhile (`render`): the first frames build what the fight shows from the start. `onProgress` gets 0..1.
   * Files are waited for MATCH_LOAD_MAX_S at most: one that is stuck must not keep the rest from being compiled. What
   * is compiled and drawn after them is waited for to its end; it is Game.load that gives up on it, if anybody does.
   * `drawAll`: everything is drawn once at the end (drawOnce), by default wherever there is a GPU to ready for it.
   */
  async prepare(onProgress: (share: number) => void = () => {}, drawAll = !drawnInSoftware(this.renderer)): Promise<void> {
    const drawing = drawAll && this.drawn && !this.warmup;
    if (drawing) this.asides = [];
    this.compilingAll = !this.warmup;
    const files: Promise<unknown>[] = [this.modelsReady, this.world.ready, this.spineIn, loadsSettled()];
    const total = files.length + 4;
    let done = 0;
    const tick = () => onProgress(Math.min(1, ++done / total));
    // What came in meanwhile (a model, a picture) may have started loading more.
    const filesIn = Promise.all(files.map((p) => p.then(tick))).then(loadsSettled);
    await Promise.race([filesIn, new Promise((r) => setTimeout(r, MATCH_LOAD_MAX_S * 1000))]);
    await this.nextFrames(2);
    tick();
    // Every warm-up, those that the files and the frames above started included.
    for (let seen = -1; seen !== this.compiling.length; ) {
      seen = this.compiling.length;
      await Promise.all(this.compiling);
    }
    tick();
    if (this.disposed) return;
    // The whole scene once more, with everything in: every program and every texture the fight starts with.
    this.hiddenWarm = false;
    await warmHidden(this.renderer, this.scene, this.camera, this.keptPrograms, { alive: this.alive });
    if (this.disposed) return;
    // Frenzy's passes drawn once over the frame (FrenzySight.ts): their programs, and the red one for every champion's
    // model, compiled now and not on the frame it is cast. Before the void's: a handful of programs that a fight can
    // need before its sudden death, and the void's warm-up is the longest step, the one the loading screen's maximum
    // cuts short on a slow machine (what is left then finishes in the fight).
    if (this.drawn) {
      this.frenzy.warm(this.renderer, this.camera, [...this.champs.values(), ...this.doubles.values()]);
      keepPrograms(this.renderer, this.keptPrograms);
    }
    // Sudden death's void switches every toon program to its variant that cuts (zone.ts): the whole scene's and the
    // effects' compiled now as well, so that switch compiles nothing.
    const under = inVoid(true);
    const voided = [warmHidden(this.renderer, this.scene, this.camera, this.keptPrograms, { under, alive: this.alive })];
    if (this.warm) voided.push(compileInSlices(this.renderer, this.warm, this.camera, this.scene, this.keptPrograms, { under, alive: this.alive }).catch((e: unknown) => console.warn("[void warm-up]", e)));
    await Promise.all(voided);
    tick();
    if (this.disposed) return;
    // Every program checked and its uniforms looked up now, not on the frame that first draws with it (vfx/warm.ts).
    finishPrograms(this.renderer);
    this.compilingAll = false;
    // And everything drawn once, out of the void and in it; the champions see-through as well (veiled, or melting in the
    // void). Not for the title screen's round of the arenas: that is many times over what one match shows.
    if (drawing) {
      const views = [...this.champs.values(), ...this.doubles.values()];
      const veiled = (on: boolean) => (): (() => void) => {
        const outOfVoid = inVoid(on)();
        const back = views.map((v) => {
          const was = v.veil;
          v.setVeil("ghost");
          return () => v.setVeil(was);
        });
        return () => {
          for (const f of back) f();
          outOfVoid();
        };
      };
      const everything = [this.scene, ...(this.warm ? [this.warm] : [])];
      const bodies = views.map((v) => v.root);
      for (const [roots, under] of [[everything, inVoid(false)], [everything, inVoid(true)], [bodies, veiled(false)], [bodies, veiled(true)]] as const) {
        await drawOnce(this.renderer, this.scene, roots, this.camera, this.keptPrograms, { under, alive: this.alive });
      }
      const asides = this.asides ?? [];
      this.asides = null;
      for (const go of asides) go();
      if (this.disposed) return;
    }
    await this.nextFrames(1);
    this.prepared = true;
    tick();
  }

  /** The fight starts: the champions speak from now on. */
  begin(): void {
    // (Begun before the warm-up is over, on a machine too slow for the loading screen's maximum: it is drawn all the same.)
    this.compilingAll = false;
    if (this.voice || !this.voiceDirector || this.disposed) return;
    this.voice = new MatchVoice(
      this.voiceDirector,
      this.latest,
      this.viewerSlot,
      (x, z) => this.placeSound(x, z),
      (s, id) => {
        const u = s.units.find((o) => o.id === id);
        return !!u && this.unseen(s, u);
      },
    );
  }

  /** Resolves after `n` more frames are drawn; at once in a hidden tab, which draws none and must not hold the match. */
  private nextFrames(n: number): Promise<void> {
    if (document.hidden) return Promise.resolve();
    const until = this.framesDrawn + n;
    return new Promise((resolve) => {
      const wait = () => (this.disposed || this.framesDrawn >= until ? resolve() : this.frameWaiters.push(wait));
      wait();
    });
  }

  /** Builds and adds the view of a champion or companion (its model, or the placeholder while models load). */
  private addUnitView(u: ChampionUnit | CompanionUnit): ChampionView | CompanionView {
    const ally = u.team === this.viewerTeam;
    // A double is its champion's model over again.
    const twin = u.kind === "companion" && isDouble(this.latest, u) ? (this.latest.units.find((o) => o.id === u.owner) as ChampionUnit) : null;
    if (u.kind === "champion" || twin) {
      const view = new ChampionView(twin ?? (u as ChampionUnit), ally, this.particles, this.reducedMotion);
      (twin ? this.doubles : this.champs).set(u.id, view);
      if (twin) view.root.visible = false;
      this.scene.add(view.root);
      // Its see-through (veiled) look is another program for each of its materials: compiled and kept now, not the
      // first time it is veiled in the fight (docs/PERFORMANCE.md §1). Veiled only while a slice compiles.
      this.compileWithVoid(view.root, "[veil warm-up]", {
        // A placeholder replaced by its model is not compiled any further.
        alive: () => (twin ? this.doubles : this.champs).get(u.id) === view,
        under: () => {
          const was = view.veil;
          view.setVeil("ghost");
          return () => view.setVeil(was);
        },
      });
      return view;
    }
    if (u.kind !== "companion") throw new Error("unreachable");
    if (isEffigy(u)) {
      // An effigy is a unit of the companion kind that is not its owner's companion: its own wax doll.
      const doll = new CompanionView(u, ally, false, this.particles, EFFIGY);
      this.pets.set(u.id, doll);
      this.scene.add(doll.root);
      return doll;
    }
    const owner = this.latest.units.find((o) => o.id === u.owner) as ChampionUnit;
    const def = getChampion(owner.champion).companion!;
    // A companion whose body is a code effect (the Wisp) is drawn in its owner's colours.
    const body = codeOn(def.vfx?.code, "companion") ? this.palette(owner, this.latest) : undefined;
    const view = new CompanionView(u, ally, def.flying, this.particles, def.id, def.command.kind === "chase" ? def.command.fuse : undefined, body);
    this.pets.set(u.id, view);
    this.scene.add(view.root);
    return view;
  }

  private upgradePlaceholder(u: Unit, view: ChampionView | CompanionView): ChampionView | CompanionView {
    const modelId = this.placeholders.get(u.id);
    if (modelId === undefined) return view;
    const status = characterModelStatus(modelId);
    if (status === "waiting") return view;
    if (status === "ready" && view instanceof ChampionView && (u.dead || view.ragdollCenter)) return view;
    this.placeholders.delete(u.id);
    if (status === "unavailable") return view;
    view.dispose();
    discard(this.scene, view.root);
    this.hiddenWarm = true;
    return this.addUnitView(u);
  }

  /**
   * Builds each champion's companion once, never drawn, so its model's programs compile and stay now and not when it
   * is first summoned in the fight (docs/PERFORMANCE.md §1). Again once the models are in: the placeholder's materials
   * are not the model's.
   */
  private warmCompanions(): void {
    for (const u of this.latest.units) {
      if (u.kind !== "champion") continue;
      const def = getChampion(u.champion).companion;
      // (A double is its champion's model, built and warmed with the champion's views.)
      if (!def || def.command.kind === "double") continue;
      // The view reads only the side and the radius of its unit.
      const stub = { team: u.team, radius: 0.5 } as CompanionUnit;
      const body = codeOn(def.vfx?.code, "companion") ? this.palette(u, this.latest) : undefined;
      const view = new CompanionView(stub, u.team === this.viewerTeam, def.flying, this.particles, def.id, def.command.kind === "chase" ? def.command.fuse : undefined, body);
      this.warmAside(view.root, "[companion warm-up]", () => view.dispose());
      // Atrax's planted obstacle uses a different ink pass from his airborne companion.
      if (def.id === "stake") {
        const stake = buildStake();
        addInk(stake.group, inkMaterial(ENV_INK), true);
        this.warmAside(stake.group, "[planted stake warm-up]", () => discard(this.scene, stake.group));
      }
      // An effigy its kit raises, the same way.
      if (!effigyAbilityOf(u.champion)) continue;
      const doll = new CompanionView(stub, u.team === this.viewerTeam, false, this.particles, EFFIGY);
      this.warmAside(doll.root, "[effigy warm-up]", () => doll.dispose());
    }
  }

  /**
   * Each champion's props (a thrown weapon drawn as the one in hand: Grakk's axe, Rosmar's harpoon), which the scene
   * holds only while one flies: their pictures are uploaded and their programs compiled now, not on the first throw
   * of the fight (docs/PERFORMANCE.md §1). Once the models are in: a prop has no placeholder.
   */
  private warmProps(): void {
    for (const id of propsOf(this.latest.config.players.map((p) => p.champion))) {
      const prop = propModel(id, 1);
      if (!prop) continue;
      const textures = new Set<THREE.Texture>();
      prop.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        for (const mat of m ? (Array.isArray(m) ? m : [m]) : []) texturesOf(mat, textures);
      });
      for (const t of textures) this.renderer.initTexture(t);
      // Its geometry and materials are the model's, shared for the session: the copy has nothing of its own to free.
      this.warmAside(prop, "[prop warm-up]", () => {});
    }
  }

  /**
   * Compiles the programs of `root` (in this scene's light) and keeps them, and the same again in sudden death's void
   * variant (zone.ts): the void must not compile anything when it comes. `under`: what else the programs are compiled
   * for (a champion's veil), set for each slice and put back after it, as the void is; `alive`: whether `root` is still
   * worth compiling (its view not replaced).
   */
  private compileWithVoid(root: THREE.Object3D, label: string, opts: { under?: () => () => void; alive?: () => boolean } = {}): Promise<unknown> {
    const alive = (): boolean => this.alive() && (opts.alive?.() ?? true);
    const passes = [false, true].map((on) => {
      const under = (): (() => void) => {
        const outOfVoid = inVoid(on)();
        const back = opts.under?.();
        return () => {
          back?.();
          outOfVoid();
        };
      };
      return compileInSlices(this.renderer, root, this.camera, this.scene, this.keptPrograms, { under, alive }).catch((e: unknown) => console.warn(label, e));
    });
    this.compiling.push(...passes);
    return Promise.all(passes);
  }

  /**
   * Compiles (compileWithVoid) a view built only to be warmed, hidden in the scene, and takes it away once its
   * compiles are done: they go on over many frames (compileInSlices), each slice compiling what it has then. Behind a
   * loading screen it stays until everything has been drawn once (`prepare`).
   */
  private warmAside(root: THREE.Object3D, label: string, dispose: () => void): void {
    root.visible = false;
    this.scene.add(root);
    void this.compileWithVoid(root, label).then(() => {
      const go = (): void => {
        this.scene.remove(root);
        dispose();
      };
      if (this.asides) this.asides.push(go);
      else go();
    });
  }

  dispose(): void {
    this.disposed = true;
    this.reachPreview.dispose();
    // The zone's uniforms and the void's variants are module-wide: the next match must not start in this one's void.
    resetZone();
    // Whoever waits for a frame is let go: prepare() ends, and sees the view is gone.
    for (const fn of this.frameWaiters.splice(0)) fn();
    this.unsubscribe();
    this.bloom?.dispose();
    this.perf?.dispose();
    this.timer?.dispose();
    this.statusScreen?.dispose();
    this.frenzy.dispose();
    this.voice?.dispose();
    this.resizeObserver.disconnect();
    this.overlay.dispose();
    this.particles.dispose();
    this.fog.dispose();
    // What this view made goes; the renderer is the session's (stage.ts) and keeps its programs and shared textures.
    // The effects' warm-up kit was never in the scene, and an effect holds what it made for its next cast (a meteor's
    // rock) off the scene between casts: both are reached through what owns them.
    releaseOwned({ scene: this.scene, warm: this.warm, fx: this.fx });
  }

  /**
   * The picture as it is now, on a canvas of its own: the menu fades it out over the next demo, which draws on the
   * same canvas (App.tsx). Drawn again and copied at once, before the browser may clear the canvas.
   */
  still(): HTMLCanvasElement {
    const copy = document.createElement("canvas");
    copy.width = this.canvas.width;
    copy.height = this.canvas.height;
    this.present();
    copy.getContext("2d")?.drawImage(this.canvas, 0, 0);
    return copy;
  }

  private resize(): void {
    const ratio = stageRatio(window.devicePixelRatio, settings.get().economy);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    // Setting a canvas's size clears and reallocates its picture, even to the same size: the session's canvas is
    // already sized when a view comes in after another.
    const size = this.renderer.getSize(this.scratchSize);
    if (size.x !== w || size.y !== h) this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.particles.setViewport(h * ratio, this.camera.fov);
    setInkViewport(w, h, this.renderer.getPixelRatio());
    this.bloom?.setSize();
  }

  /** Remembers where everything is before a tick, for render interpolation. */
  snapshot(state: MatchState): void {
    this.prev.clear();
    for (const u of state.units) {
      this.prev.set(u.id, { x: u.x, z: u.z, face: u.face });
      if (u.kind === "champion" && !u.dead) this.motion.set(u.id, { vx: u.vx, vz: u.vz });
    }
    for (const p of state.projectiles) this.prev.set(p.id, { x: p.x, z: p.z, face: 0 });
    for (const s of state.spheres) this.prev.set(s.id, { x: s.x, z: s.z, face: 0 });
    for (const o of state.obstacles) if (o.kind === "crate") this.prev.set(o.id, { x: o.x, z: o.z, face: 0 });
  }

  private pose = (e: { id: number; x: number; z: number; face?: number }): Pose => {
    const p = this.prev.get(e.id);
    const face = e.face ?? 0;
    if (!p || Math.hypot(e.x - p.x, e.z - p.z) > TELEPORT_DISTANCE) return { x: e.x, z: e.z, face };
    const a = this.alpha;
    let d = (face - p.face) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    const off = this.drift.get(e.id);
    return { x: p.x + (e.x - p.x) * a + (off?.x ?? 0), z: p.z + (e.z - p.z) * a + (off?.z ?? 0), face: p.face + d * a };
  };

  /**
   * A champion's pose, turned to face what it holds on its line (Rosmar's Anchor, hooked and then swung round him): he
   * hauls on it through the latch and turns with it as it goes round, a spin as fast as the swing.
   */
  private heldPose(state: MatchState, u: ChampionUnit): Pose {
    const p = this.pose(u);
    // Perched on something: drawn crouched on its top, where the sim holds him (perch.ts topOf), at its drawn height.
    const on = u.perch?.kind === "obstacle" ? state.obstacles.find((o) => o.id === u.perch!.id) : undefined;
    const champ = this.champs.get(u.id);
    if (champ) champ.perchTop = on ? OBSTACLE_HEIGHT[on.kind] : null;
    // A leap coming down on a stake (the sim's `leap.onto`): the sim sets him beside it; drawn, it ends on its top.
    const L = u.leap;
    const onto = L?.onto !== undefined ? state.obstacles.find((o) => o.id === L.onto && o.alive) : undefined;
    if (champ) champ.leapTop = onto ? OBSTACLE_HEIGHT[onto.kind] : null;
    if (L && onto) {
      const k = Math.min(1, L.t / L.duration);
      return { ...p, x: p.x + (onto.x - L.x1) * k, z: p.z + (onto.z - L.z1) * k };
    }
    const pet = u.yank ? state.units.find((c) => c.id === u.yank!.pet) : undefined;
    if (!pet || pet.dead) return p;
    const q = this.pose(pet);
    return Math.hypot(q.x - p.x, q.z - p.z) > 0.3 ? { ...p, face: Math.atan2(q.x - p.x, q.z - p.z) } : p;
  }

  /**
   * Online guest: a snapshot replaced the predicted state `before` with `after`. Units, crates and projectiles that
   * moved by a small amount keep being drawn where they were and glide to their new spot over a few frames. Larger
   * moves are real teleports (a blink, a new round) and are shown as they are.
   */
  correct(before: MatchState, after: MatchState): void {
    const glide = (prev: { id: number; x: number; z: number }, next: { id: number; x: number; z: number }) => {
      const dx = prev.x - next.x;
      const dz = prev.z - next.z;
      if (!dx && !dz) return;
      const d = this.drift.get(next.id) ?? { x: 0, z: 0 };
      d.x += dx;
      d.z += dz;
      if (Math.hypot(d.x, d.z) > TELEPORT_DISTANCE) {
        this.drift.delete(next.id);
        return;
      }
      this.drift.set(next.id, d);
      // Keep the render interpolation in the corrected frame, so the drawn position does not move this frame.
      const p = this.prev.get(next.id);
      if (p) {
        p.x -= dx;
        p.z -= dz;
      }
    };
    const glideList = <T extends { id: number; x: number; z: number }>(
      prevList: readonly T[],
      nextList: readonly T[],
      match: (a: T, b: T) => boolean,
    ) => {
      const byId = new Map(prevList.map((item) => [item.id, item]));
      for (const next of nextList) {
        const prev = byId.get(next.id);
        if (prev && match(prev, next)) glide(prev, next);
      }
    };
    glideList(before.units, after.units, (a, b) => a.kind === b.kind);
    glideList(
      before.obstacles,
      after.obstacles,
      (a, b) => a.kind === "crate" && b.kind === "crate" && a.alive && b.alive,
    );
    glideList(
      before.projectiles,
      after.projectiles,
      (a, b) => a.owner === b.owner && a.abilityId === b.abilityId,
    );
    glideList(before.spheres, after.spheres, (a, b) => a.to === b.to);
  }

  private decayDrift(realDt: number): void {
    const k = Math.exp(-realDt / CORRECTION_SMOOTH_TIME);
    for (const [id, d] of this.drift) {
      d.x *= k;
      d.z *= k;
      if (Math.hypot(d.x, d.z) < CORRECTION_EPSILON) this.drift.delete(id);
    }
  }

  private setFov(fov: number): void {
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.particles.setViewport((this.canvas.clientHeight || window.innerHeight) * this.renderer.getPixelRatio(), fov);
  }

  /** Sounds that start now play at this rate (lower while a death slows time). */
  setTimeSoundRate(rate: number): void {
    this.soundRate = rate;
  }

  /** What a ragdoll can bump into: obstacles (up to their height), the arena wall, the far cliff. */
  private readonly ragdollWorld: RagdollWorld = {
    collide: (x, y, z, radius) => {
      if (y < 0) return null;
      for (const o of this.latest.obstacles) {
        if (y > OBSTACLE_HEIGHT[o.kind]) continue;
        const pen = obstaclePenetration(o, x, z, radius);
        if (pen) return pen;
      }
      // A body thrown high enough clears the low wall and goes down the chasm.
      const w = wallDistance(arenaShape(this.latest), x, z);
      const inside = w.distance > -RIM.thickness / 2;
      const walled = inside && y < RIM.height;
      // How far in from the wall's line a body's centre stays: its radius against the wall, or past the chasm the cliff.
      const min = walled ? radius : radius - RIM.standsGap;
      return w.distance < min && (inside || w.distance < radius - RIM.standsGap) ? { nx: w.nx, nz: w.nz, depth: min - w.distance } : null;
    },
    // The floor is there under the Press's moving walls too: it ends at the wall the arena is built with.
    ground: (x, z) => wallDistance(arenaOutline(this.latest), x, z).distance >= 0,
    impact: (x, y, z, speed, kind) => {
      const k = Math.min(1, speed / (RAGDOLL.slamSpeed * 3));
      this.particles.emit(x, Math.max(0.2, y), z, { n: Math.round(8 + 18 * k), spd: 2 + 3 * k, up: 0.8, col: DUST[0], col2: DUST[1], life: 0.5, size: 0.45, drag: 3, grav: 4, jit: 0.4 });
      if (kind === "wall") {
        this.fx.wave(x, z, 1.2, 0xffd28a, 0.25);
        this.sound("slam", x, z, 0.45 + 0.4 * k);
        this.shakeAt(x, z, 0.25 * k);
      } else this.sound("heavy_hit", x, z, 0.3 + 0.4 * k);
    },
  };

  /** Shows on the floor what the viewer's button with this ability id covers, or nothing (Hud.onPreview). */
  previewReach(abilityId: string | null): void {
    this.reachPreview.show(abilityId);
  }

  /** A mouse wheel turn over the arena: zooms toward the viewer's champion, or, in free look, round where the camera is. */
  wheel(deltaY: number, deltaMode: number): void {
    if (this.orbit) return;
    this.zoomGoal = wheelZoom(this.zoomGoal, deltaY, deltaMode, this.zoomFloorNow());
  }

  /** The viewer's champion is down and the camera is the viewer's own (free look). */
  get freeLook(): boolean {
    return this.free;
  }

  /** The movement keys held, as a world direction (MatchInput.moveDir): in free look they move the camera. */
  setPan(dir: { x: number; z: number }): void {
    this.pan.x = dir.x;
    this.pan.z = dir.z;
  }

  /** A drag over the arena in free look, from one screen point to the next: the ground under the pointer stays under it. */
  dragLook(fromX: number, fromY: number, toX: number, toY: number): void {
    if (!this.free) return;
    const a = this.aimAt(fromX, fromY);
    const b = a && this.aimAt(toX, toY);
    if (!a || !b) return;
    const next = this.panLook(a.x - b.x, a.z - b.z);
    this.camTarget.x = next.x;
    this.camTarget.z = next.z;
  }

  /** In free look, further out than the gameplay camera; never on an arena that keeps the camera to its scene. */
  private zoomFloorNow(): number {
    return zoomFloor(this.free && !this.cameraKeep);
  }

  /** The free look's point moved by dx, dz: kept to the arena (on an arena that keeps the camera, to its limits). */
  private panLook(dx: number, dz: number): { x: number; z: number } {
    const keep = this.cameraKeep;
    if (keep) return panLookPoint(this.camTarget, dx, dz, (x, z) => Math.min(keep.x - Math.abs(x), z - keep.z0, keep.z1 - z), 0);
    return panLookPoint(this.camTarget, dx, dz, (x, z) => wallDistance(arenaOutline(this.latest), x, z).distance);
  }

  /** Ground point under a screen position, for aiming. */
  aimAt(clientX: number, clientY: number): { x: number; z: number } | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.ray.intersectPlane(this.ground, this.hitPoint) ? { x: this.hitPoint.x, z: this.hitPoint.z } : null;
  }

  // ---------- frame ----------

  /** `dt` is scaled game time (slow motion slows effects too); `realDt` is wall-clock time (the fog, the close-up). */
  render(state: MatchState, alpha: number, dt: number, time: number, aim: { x: number; z: number }, realDt = dt): void {
    this.alpha = alpha;
    this.latest = state;
    const me = championOfSlot(state, this.viewerSlot);
    this.listener = me;
    this.voice?.update();
    this.flushQuills(state);
    for (const salvo of this.discSounds.keys()) {
      if (!state.projectiles.some(p => p.salvo === salvo)) this.discSounds.delete(salvo);
    }
    this.decayDrift(realDt);
    const mePose = this.pose(me);

    // Fog of war: lifted behind the menu and between rounds.
    const fogTeam = !this.orbit && (state.phase === "fight" || state.phase === "countdown") ? this.viewerTeam : null;
    for (const u of state.units) {
      // A death is forgotten once the champion is up again, seen or not: a later one must not reuse its blow.
      if (!u.dead) this.deaths.delete(u.id);
      const twin = u.kind === "companion" ? this.doubles.get(u.id) : undefined;
      const current = u.kind === "champion" ? this.champs.get(u.id) : (twin ?? this.pets.get(u.id));
      if (!current) continue;
      const view = this.upgradePlaceholder(u, current);
      // Inside another unit (a champion swallowed by a mouth): not drawn at all, for either side, and no bar over it.
      // (A rider on its host is drawn: its bubble round the host is its whole look.)
      if (u.kind === "champion" && (u.inside >= 0 || spotlightOpacity(u) === 0) && !u.dead) {
        this.hidden.add(u.id);
        if (view instanceof ChampionView) view.clearCombatEffects();
        this.lastVisible.delete(u.id);
        view.root.visible = false;
        continue;
      }
      // What the viewer's own champion sees: its side's sight, and what it smells by itself (Frenzy: `seenBy`).
      const hide = fogTeam !== null && !u.dead && !seenBy(state, me, u);
      if (hide) {
        this.hidden.add(u.id);
        if (view instanceof ChampionView) view.clearCombatEffects();
        const last = this.lastVisible.get(u.id);
        if (last) this.fog.lastSeen(last.x, last.z, u.radius);
        this.lastVisible.delete(u.id);
        view.root.visible = false;
        continue;
      }
      this.hidden.delete(u.id);
      if (u.kind === "champion") {
        const champ = view as ChampionView;
        view.root.visible = true;
        champ.ensureRagdoll(u, this.scene, this.ragdollWorld, this.pose(u), this.deaths.get(u.id));
        // Dead in sudden death's void (or lying where it has come since): the body melts into it.
        if (u.dead && Math.hypot(u.x, u.z) > this.hazards.voidDrawn - VOID_DEATH_PAD) champ.meltIntoVoid();
        const visible = this.presentedChampion(u);
        champ.setVeil(spotlightBlink(u) ? "none" : this.veilLook(visible), spotlightOpacity(u));
        const thrown = companionOf(state, u);
        champ.stowed = !!thrown && onField(thrown);
        if (u.champion === "hush") champ.gustTime = state.gusts.find(g => g.owner === u.id)?.time ?? 0;
        champ.shellDrawn = !!shellOn(state, u);
        champ.presence = this.fx.presence(u.id);
        champ.update(visible, this.heldPose(state, u), time, dt);
        if (this.counterSounds.has(u.id) && (u.dead || (!hasStatus(u, "counter") && !u.fakeOut))) this.endCounterSound(u.id);
      } else if (twin) this.drawDouble(state, u, twin, time, dt);
      else {
        (view as CompanionView).occupied = state.units.some((t) => t.kind === "champion" && t.inside === u.id && !!t.hide);
        (view as CompanionView).update(u, this.pose(u), time, dt, u.kind === "companion" ? anchorLine(state.units, u, this.pose) : null);
        if (isEffigy(u)) {
          // Its thread, to the champion it stands for: not into the fog, which would give that champion away.
          const victim = u.dead ? undefined : state.units.find((o) => o.id === u.target);
          (view as CompanionView).tether(victim && !victim.dead && !(fogTeam !== null && !seenBy(state, me, victim)) ? this.pose(victim) : null, !!victim && !victim.dead, time);
        }
      }
      if (fogTeam !== null && u.team !== fogTeam && !u.dead && view.root.visible && (u.kind === "champion" || twin)) {
        const { x, z } = view.root.position;
        const last = this.lastVisible.get(u.id);
        if (last) {
          last.x = x;
          last.z = z;
        } else this.lastVisible.set(u.id, { x, z });
      } else this.lastVisible.delete(u.id);
      this.wade(state, u, view.root, dt);
    }
    this.fog.update(state, fogTeam, this.pose, realDt);
    this.world.update(state, time, dt, this.pose);
    this.hazards.update(state, time, dt);
    this.world.setVoid(this.hazards.voidDrawn);
    this.objectives.update(state, time, dt);
    this.spawnZone.update(state, dt, !this.orbit);
    this.fx.viewer = this.orbit ? null : me.id;
    this.fx.sync(state, time, dt, this.pose);
    this.particles.update(dt);
    this.frenzy.update(state, me, !this.orbit && state.phase === "fight", this.viewerTeam, (u) => this.huntedView(u), this.pose, dt);

    // A status on the viewer's own champion, laid over the picture: in the fight, while the champion stands.
    const fighting = !this.orbit && (state.phase === "fight" || state.phase === "countdown");
    this.beatHeart(me, !this.orbit && state.phase === "fight", dt);
    const scr = this.statusScreen ? this.statusScreen.update(fighting && !me.dead ? me.status : null, dt, this.reducedMotion) : NO_FRAME;
    if (this.statusScreen) {
      // Standing outside sudden death's zone, said the same way.
      const sd = state.suddenDeath;
      const r = Math.hypot(me.x, me.z);
      const place = { on: fighting && !me.dead && sd.active, out: outsideZone(state, me.x, me.z) ? Math.max(r - sd.zoneRadius, 1e-3) : r - sd.zoneRadius, inVoid: r > sd.voidRadius };
      this.zoneScreen = followZone(this.zoneScreen, place, this.zoneHit, dt);
      this.statusScreen.setZone(zoneFrame(this.zoneScreen, place));
    }
    this.zoneHit = false;
    let zoomBy = 1;

    // Camera.
    if (this.orbit) {
      // Round an arena that stands free; to and fro before one that is a scene built to be seen from the front.
      const a = this.cameraKeep ? Math.sin(time * 0.12) * 0.55 : time * 0.1;
      this.camera.position.set(Math.sin(a) * 24, 13, Math.cos(a) * 24);
      this.camera.lookAt(0, 1, 0);
    } else {
      // Free look while the viewer's champion is down: the camera starts where it was (over the body) and is the
      // viewer's to move. Up again (the next round, a respawn on the range), it is the champion's camera again, and no
      // further out than the gameplay camera.
      this.free = me.dead;
      const floor = this.zoomFloorNow();
      if (this.zoomGoal < floor) this.zoomGoal = floor;
      // Close-up: follows the wheel, in a fight too; back out of free look, it comes in at the release's pace.
      const zk = Math.min(1, realDt * (this.zoom < floor ? ZOOM_CAM.release : ZOOM_CAM.follow));
      this.zoom += (this.zoomGoal - this.zoom) * zk;
      if (Math.abs(this.zoom - this.zoomGoal) < 1e-3) this.zoom = this.zoomGoal;
      const feel = this.feel;
      // Narrow windows: pull back so the same width of arena stays visible.
      const asp = this.camera.aspect;
      const s = (asp < 1.3 ? Math.pow(1.3 / asp, 0.8) : 1) * feel.distance;
      if (this.free) {
        // The keys move the point looked at, faster the further out the camera is; on wall-clock time, so the death's
        // slow motion does not hold it.
        const out = this.zoom < 0 ? Math.pow(FREE_CAM.outDistance, this.zoom / FREE_CAM.minZoom) : zoomPose(this.zoom, CAMERA.height, CAMERA.back).dy / CAMERA.height;
        const step = FREE_CAM.panSpeed * s * out * realDt;
        const next = this.panLook(this.pan.x * step, this.pan.z * step);
        this.camTarget.x = next.x;
        this.camTarget.z = next.z;
      } else {
        const k = Math.min(1, dt * feel.follow);
        // Zoomed in, the camera centers on the champion instead of looking ahead toward the cursor.
        const ahead = feel.lookAhead * (1 - Math.max(0, this.zoom));
        const ax = clamp((aim.x - mePose.x) * ahead, -feel.lookAheadMax, feel.lookAheadMax);
        const az = clamp((aim.z - mePose.z) * ahead, -feel.lookAheadMax, feel.lookAheadMax);
        // Where the look keeps the camera to its arena, the point looked at stops short of the wall: for the gameplay
        // camera. The close-up stays on the champion, wherever it stands.
        const keep = this.cameraKeep;
        const inZoom = Math.max(0, this.zoom);
        const goalX = keep ? keptLookPoint(mePose.x + ax, -keep.x, keep.x, inZoom) : mePose.x + ax;
        const goalZ = keep ? keptLookPoint(mePose.z + az, keep.z0, keep.z1, inZoom) : mePose.z + az;
        this.camTarget.x += (goalX - this.camTarget.x) * k;
        this.camTarget.z += (goalZ - this.camTarget.z) * k;
      }
      this.shake = Math.max(0, this.shake - dt * feel.shakeDecay);
      const sh = this.reducedMotion ? 0 : this.shake * feel.shake;
      const sx = (Math.random() - 0.5) * sh;
      const sz = (Math.random() - 0.5) * sh;
      // The kick moves the whole view (position and look point together): a jolt, not a tilt.
      this.kick.update(dt, feel.kickReturn, feel.kickDamping);
      const kx = this.reducedMotion ? 0 : this.kick.x;
      const kz = this.reducedMotion ? 0 : this.kick.z;
      const cam = zoomPose(this.zoom, CAMERA.height * s, CAMERA.back * s);
      // A status sways, carries or jolts the whole view (screenLooks.ts), the way the kick does.
      const ox = kx + scr.dx;
      const oz = kz + scr.dz;
      // Turned for team 1 (turnedView.ts): the camera stands on the other side of the point it looks at.
      const back = this.turned ? -cam.dz : cam.dz;
      this.camera.position.set(this.camTarget.x + sx + ox, cam.lookY + cam.dy, this.camTarget.z + back + sz + oz);
      this.camera.lookAt(this.camTarget.x + sx * 0.5 + ox, cam.lookY, this.camTarget.z + sz * 0.5 + oz);
      if (scr.roll) this.camera.rotateZ(scr.roll);
      zoomBy = scr.zoom;
    }
    if (this.camera.zoom !== zoomBy) {
      this.camera.zoom = zoomBy;
      this.camera.updateProjectionMatrix();
    }
    if (this.statusScreen) this.statusScreen.draw(this.blindCircle(mePose));
    const closeUp = !this.orbit && zoomHidesOverlay(this.zoom, state.phase);
    // Nothing is drawn on the floor at the point of aim: the cursor is the sight (game/cursor.ts).
    // While the pointer is on the HUD the aim is down there too: an area cast at a point is shown up the screen,
    // the way the camera looks, where nothing covers it.
    this.reachPreview.root.visible = !this.orbit && !closeUp && (state.phase === "fight" || state.phase === "countdown") && onField(me);
    if (this.reachPreview.showing) this.reachPreview.update(mePose.x, mePose.z, this.camTarget.x - this.camera.position.x, this.camTarget.z - this.camera.position.z);

    // An invisible champion must never leave a moving hole in a bright effect.
    const mask = this.fx.kit.silhouettes;
    mask.begin();
    this.camera.updateMatrixWorld();
    for (const u of state.units) {
      if (this.hidden.has(u.id) || !onField(u)) continue;
      const view = this.champs.get(u.id) ?? this.doubles.get(u.id);
      if (view?.root.visible) mask.add(this.camera, this.canvas.width, this.canvas.height, view.root.position, u.radius);
    }
    this.spine.update(this.camera, dt);
    // The off-screen arrow points at the nearest enemy still standing (or at what passes for one: a double).
    const enemy = state.units
      .filter((u) => (u.kind === "champion" || this.doubles.has(u.id)) && u.team !== this.viewerTeam && !u.dead && !this.hidden.has(u.id))
      .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    this.overlay.update(
      state,
      dt,
      !this.orbit && !closeUp && state.phase !== "matchEnd",
      this.pose,
      (id) => {
        const c = this.champs.get(id) ?? this.doubles.get(id);
        return c ? CHAMPION_BAR_HEIGHT + c.height : (this.pets.get(id)?.barHeight ?? 2);
      },
      enemy,
      this.frenzy.hiddenBars(state, me, (u) => !!this.huntedView(u), this.hidden, this.frenzyHidden),
    );
    this.present();
    // After the first frame (the views of objectives and the like are built in it) and again once the models are in:
    // what the scene holds hidden compiles now, not when it first shows (vfx/warm.ts).
    if (this.hiddenWarm) {
      this.hiddenWarm = false;
      this.compiling.push(warmHidden(this.renderer, this.scene, this.camera, this.keptPrograms, { alive: this.alive }));
    }
    this.framesDrawn++;
    const waiters = this.frameWaiters;
    this.frameWaiters = [];
    for (const fn of waiters) fn();
  }

  /** Pan a mirrored volley once, between the figures the opponent can see. Only impacts
   * identify individual positions. An image left by Switch has no echo and makes no shot. */
  private volleyOrigin(state: MatchState, u: Unit, slot: AbilitySlot, origin: { x: number; z: number }) {
    if (u.kind !== "champion" || u.champion !== "feint" || u.team === this.viewerTeam) return origin;
    const cmd = getChampion(u.champion).companion?.command;
    if (cmd?.kind !== "double" || !cmd.repeats.includes(slot)) return origin;
    const viewer = championOfSlot(state, this.viewerSlot);
    const fog = this.fogOn(state);
    let x = 0, z = 0, count = 0;
    for (const c of state.units) {
      if (c !== u && !(c.kind === "companion" && c.owner === u.id && !c.dead && c.echo > 0)) continue;
      if (fog && !seenBy(state, viewer, c)) continue;
      x += c === u ? origin.x : c.x;
      z += c === u ? origin.z : c.z;
      count++;
    }
    return count ? { x: x / count, z: z / count } : null;
  }

  /** Use the same inputs for the original and every enemy copy, including the fade during Switch. */
  private presentedChampion(u: ChampionUnit): ChampionUnit {
    if (u.team === this.viewerTeam || u.champion !== "feint") return u;
    const hidden = u.cast && privateCast(abilityOf(u, u.cast.slot));
    return hidden || u.fakeOut ? { ...u, cast: hidden ? null : u.cast, fakeOut: null } : u;
  }

  /**
   * A double, drawn with its champion's model: the champion as it is now, standing where the double stands. For the
   * other team everything on it is the champion's (its statuses, the glow of whatever it winds up), so that the two
   * cannot be told apart by looking; its own team sees it see-through, winding up only what it will repeat.
   */
  private drawDouble(state: MatchState, c: CompanionUnit, view: ChampionView, time: number, dt: number): void {
    const owner = state.units.find((o): o is ChampionUnit => o.kind === "champion" && o.id === c.owner);
    view.root.visible = !c.dead && !!owner;
    if (c.dead || !owner) return;
    const own = c.team === this.viewerTeam;
    const cmd = getChampion(owner.champion).companion?.command;
    const repeats = !!owner.cast && c.echo > 0 && cmd?.kind === "double" && cmd.repeats.includes(owner.cast.slot);
    const as: ChampionUnit = {
      ...owner,
      id: c.id,
      x: c.x,
      z: c.z,
      vx: c.vx,
      vz: c.vz,
      face: c.face,
      forced: c.forced,
      status: own ? c.status : owner.status,
      cast: own && !repeats ? null : this.presentedChampion(owner).cast,
      fakeOut: null,
      leap: null,
      dash: null,
      scurry: null,
      roll: null,
      brace: null,
      channel: null,
    };
    // Stepping out of her (the `double` command's `split`), it fades as she does in her immaterial frames.
    view.setVeil(own ? "ghost" : c.mode === "split" ? this.veilLook(this.presentedChampion(owner)) : "none");
    view.update(as, this.pose(c), time, dt);
  }

  /** The view Frenzy draws red for a unit: an enemy champion's, or an enemy double's (what passes for one). */
  private huntedView(u: Unit): ChampionView | undefined {
    if (u.team === this.viewerTeam || u.dead) return undefined;
    return u.kind === "champion" ? this.champs.get(u.id) : this.doubles.get(u.id);
  }

  /** Draws the frame, and what the player's settings lay over it. */
  private present(): void {
    const { renderer, timer } = this;
    if (!this.drawn || !this.sceneCompiled || this.compilingAll) {
      keepPrograms(renderer, this.keptPrograms);
      return;
    }
    // The ambient is shared by every toon material: another view on the renderer may have set it since.
    setInkAmbient(this.hemi);
    setStageTone(this.stageTone);
    setWind(this.reducedMotion ? 0 : this.fx.kit.time);
    // Counted over the whole frame, the bloom's passes included.
    renderer.info.reset();
    timer?.poll();
    timer?.begin("scene");
    renderer.render(this.scene, this.camera);
    this.frenzy.draw(renderer, this.camera, this.scene);
    timer?.end();
    if (this.bloom) {
      timer?.begin("bloom");
      this.bloom.render();
      timer?.end();
    }
    this.perf?.frame(renderer.info, timer, this.bloom ? ["scene", "bloom"] : ["scene"]);
    // Every program compiled so far stays for the session (vfx/warm.ts, stage.ts).
    keepPrograms(renderer, this.keptPrograms);
  }

  /**
   * Where a blind on the viewer leaves the eyes, on the screen: around the champion, as far as the blind lets it see
   * (its meters, measured across the screen at the champion's depth).
   */
  private blindCircle(at: { x: number; z: number }): { x: number; y: number; r: number } | null {
    const meters = this.statusScreen?.blindMeters;
    if (meters == null) return null;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const c = this.scratch.set(at.x, 1, at.z).project(this.camera);
    // The camera's own right, so the radius is measured flat across the screen.
    const side = this.scratchSide.setFromMatrixColumn(this.camera.matrixWorld, 0).multiplyScalar(meters).add({ x: at.x, y: 1, z: at.z } as THREE.Vector3).project(this.camera);
    const x = ((c.x + 1) / 2) * w;
    const y = ((1 - c.y) / 2) * h;
    const r = Math.hypot(((side.x + 1) / 2) * w - x, ((1 - side.y) / 2) * h - y);
    return { x, y, r };
  }

  /** Takes up the player's settings: now, and again whenever one changes. */
  private applySettings(): void {
    const s = settings.get();
    if (this.renderer.getPixelRatio() !== stageRatio(window.devicePixelRatio, s.economy)) this.resize();
    this.world.economy = s.economy;
    if (s.statusScreen && !this.statusScreen) this.statusScreen = new StatusScreen(this.canvas);
    else if (!s.statusScreen && this.statusScreen) {
      this.statusScreen.dispose();
      this.statusScreen = null;
    }
    if (s.bloom && !this.bloom) this.bloom = new Bloom(this.renderer, this.fx.kit.silhouettes);
    else if (!s.bloom && this.bloom) {
      this.bloom.dispose();
      this.bloom = null;
    }
    if (s.perf && !this.perf) {
      this.timer = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
      this.perf = new PerfMeter(this.canvas.parentElement ?? document.body);
    } else if (!s.perf && this.perf) {
      this.perf.dispose();
      this.perf = null;
      this.timer?.dispose();
      this.timer = null;
    }
  }

  /** Whether the fog of war is down: lifted behind the menu and between rounds. */
  private fogOn(state: MatchState): boolean {
    return !this.orbit && (state.phase === "fight" || state.phase === "countdown");
  }

  private unseen(state: MatchState, u: Unit): boolean {
    return this.fogOn(state) && u.kind === "champion" && !u.dead && !seenBy(state, championOfSlot(state, this.viewerSlot), u);
  }

  /**
   * How see-through a champion that is drawn at all is (the fog hides it when it is out of sight): veiled, see-through
   * for its own side and a shimmer for an enemy that makes it out all the same (an Owl); in its immaterial frames (ADR 0047), faded out over a blink's
   * wind-up, see-through on a dash and as it comes back after a blink with frames after it, for both sides. A jump needs
   * nothing: that nothing reaches it is shown by being up in the air (ADR 0067).
   */
  private veilLook(u: ChampionUnit): VeilLook {
    if (u.dead) return "none";
    const veil: VeilLook = !hasStatus(u, "veil") ? "none" : u.team === this.viewerTeam ? "ghost" : "shimmer";
    const phase = immaterialPhase(u);
    const frames: VeilLook = phase === "windup" ? "gone" : phase === "travel" || phase === "after" ? "ghost" : "none";
    return fainterLook(veil, frames);
  }

  /**
   * A double comes apart at (x, z): feathers, a ring, a soft thud (`loud`: 1 for one that was hit). `fx` and `p` are the
   * event's (muted when a champion's module draws the pop itself: its sound stays).
   */
  private popDouble(fx: Pick<Fx, "wave">, p: Pick<Particles, "emit">, x: number, z: number, loud: number, focus: SoundFocus | undefined): void {
    p.emit(x, 1.1, z, { n: Math.round(36 * loud), spd: 4, up: 0.7, vy: 0.6, col: FEATHERS[0], col2: FEATHERS[1], life: 0.6, size: 0.42, drag: 2.5, grav: 2, jit: 0.5 });
    fx.wave(x, z, 1.3, 0xe9eef5, 0.3);
    this.sound(loud < 1 ? "mirror_fade" : "mirror_pop", x, z, loud < 1 ? 0.7 : 1, undefined, focus);
  }

  /**
   * A unit standing in water that has a depth is drawn that much lower, wading, and kicks up spray as it moves. The
   * floor is flat to the rules: this is only where the model stands.
   */
  private wade(state: MatchState, u: Unit, root: THREE.Object3D, dt: number): void {
    // A body thrown by the blow that killed it is the ragdoll's: it is not stood anywhere.
    if (u.dead) {
      this.wading.delete(u.id);
      this.wakeAt.delete(u.id);
      return;
    }
    const p = this.pose(u);
    const depth = isAirborne(state, u) ? 0 : (surfaceAt(state, p.x, p.z).depth ?? 0);
    const before = this.wading.get(u.id) ?? 0;
    if (depth === 0 && before === 0) return;
    const now = Math.abs(depth - before) < 0.005 ? depth : before + (depth - before) * Math.min(1, dt * WADE_EASE);
    this.wading.set(u.id, now);
    root.position.y -= now;
    // Its ring stays on the water, where it can be seen.
    const ring = root.getObjectByName("ground-ring");
    if (ring) ring.position.y = WADE_RING + now;
    if (depth > 0 && dt > 0 && !this.particles.crowded && (u.forced || (u.kind === "champion" && u.dash) || before === 0)) {
      const kit = this.fx.kit;
      if (kit.time >= (this.wakeAt.get(u.id) ?? 0)) {
        this.wakeAt.set(u.id, kit.time + 0.18);
        wake(kit, p.x, WADE_KNEE - depth, p.z);
        this.particles.emit(p.x, WADE_KNEE, p.z, { n: 9, spd: 2.8, vy: 2, col: SPRAY[0], col2: SPRAY[1], life: 0.38, size: 0.24, grav: 10 });
      }
    }
    if (now > depth * 0.6 && depth > 0 && dt > 0 && Math.random() < dt * WADE_SPRAY) {
      this.particles.emit(p.x, WADE_KNEE - now, p.z, { n: 2, spd: 1.1, vy: 1.4, col: SPRAY[0], col2: SPRAY[1], life: 0.35, size: 0.2, grav: 6, jit: u.radius });
    }
  }

  /** Called when a new round starts: drop everything left over from the previous one. */
  reset(state: MatchState): void {
    for (const view of this.champs.values()) view.clearCombatEffects();
    for (const view of this.doubles.values()) view.clearCombatEffects();
    this.fx.clear();
    this.particles.clear();
    this.lastImpactFlash = -Infinity;
    this.combatLight.clear();
    this.wakeAt.clear();
    this.wading.clear();
    this.overlay.clearFloats();
    this.spine.clear();
    this.flights.clear();
    this.quillContacts.clear();
    this.trapOwners.clear();
    for (const trap of state.traps) this.trapOwners.set(trap.id, trap.owner);
    this.cowrieFeed.clear();
    this.discSounds.clear();
    this.prev.clear();
    this.drift.clear();
    this.hidden.clear();
    this.lastVisible.clear();
    this.snapshot(state);
    const me = championOfSlot(state, this.viewerSlot);
    this.listener = me;
    this.camTarget.x = me.x;
    this.camTarget.z = me.z + (this.viewerTeam === 0 ? -3 : 3);
    this.free = false;
    this.shake = 0;
    this.kick.reset();
  }

  // ---------- events ----------

  /**
   * A passage through a portal pair of the layout's own (the `portal` event names the rings' middles): finds what went
   * through, where it now is from the far ring's middle and which way it goes, for the ovals' bend and burst
   * (vfx/Portal.ts). A body is the event's unit; a shot or a crate (unit −1) is the nearest one to the far ring.
   */
  private portalPassage(state: MatchState, e: { unit: number; fromX: number; fromZ: number; toX: number; toZ: number }): boolean {
    let at: { x: number; z: number } | undefined;
    let vx = 0;
    let vz = 0;
    if (e.unit >= 0) {
      const u = state.units.find((x) => x.id === e.unit);
      if (u) {
        at = u;
        const f = u.forced as { vx?: number; vz?: number } | null;
        // A champion's own walk (its measured velocity takes in the jump through the pair); a companion's, as measured.
        const walk = u.kind === "champion" ? { x: u.mvx, z: u.mvz } : { x: u.vx, z: u.vz };
        vx = f?.vx ?? walk.x;
        vz = f?.vz ?? walk.z;
      }
    } else {
      let best = Infinity;
      const near = (o: { x: number; z: number; vx: number; vz: number }): void => {
        const d = Math.hypot(o.x - e.toX, o.z - e.toZ);
        if (d >= best) return;
        best = d;
        at = o;
        vx = o.vx;
        vz = o.vz;
      };
      for (const p of state.projectiles) near(p);
      for (const o of state.obstacles) if (o.kind === "crate" && o.alive) near(o);
    }
    const ox = at ? at.x - e.toX : 0;
    const oz = at ? at.z - e.toZ : 0;
    // Which way it goes: its own motion, or else in from the edge of the ring it crossed.
    let d = Math.hypot(vx, vz);
    if (d < 0.1) {
      vx = -ox;
      vz = -oz;
      d = Math.hypot(vx, vz);
    }
    if (d < 0.01) {
      vx = 0;
      vz = this.turned ? 1 : -1;
      d = 1;
    }
    return this.world.portalPassage(state, { x: e.fromX, z: e.fromZ }, { x: e.toX, z: e.toZ }, ox, oz, vx / d, vz / d, e.unit < 0);
  }

  /** The counter's held sound stops: its stance is over. */
  private endCounterSound(unit: number): void {
    this.counterSounds.get(unit)?.();
    this.counterSounds.delete(unit);
  }

  /** A close fan often lands across two simulation ticks. Play once, even if late quills hit another body. */
  private flushQuills(state: MatchState): void {
    for (const [salvo, hit] of this.quillContacts) {
      const flying = state.projectiles.some(p => p.salvo === salvo);
      if (hit.count && (!flying || state.tick - hit.tick >= 2)) {
        this.sound("spine_hit", hit.x, hit.z, 0.52 + 0.13 * Math.min(5, hit.count), hit.owner, hit.focus);
        hit.count = 0;
      }
      if (!flying) this.quillContacts.delete(salvo);
    }
  }

  /** The low thud under a heavy blow, louder the more it took: a 45 is heard as more than an 18 whatever its own sound is. */
  private weigh(x: number, z: number, damage: number, source: number, focus: SoundFocus | undefined): void {
    if (!(damage >= this.feel.bigHit)) return;
    const k = Math.min(1, 0.55 + (damage - this.feel.bigHit) * 0.018);
    this.sound("blow_low", x, z, k, source, focus, 1.06 - 0.12 * k);
  }

  /** The viewer's own heart while it is nearly dead (`LOW_HEALTH`): faster and louder the less is left. Nobody else hears it. */
  private beatHeart(me: ChampionUnit, fighting: boolean, dt: number): void {
    const left = me.hp / me.maxHp;
    if (!fighting || me.dead || left > LOW_HEALTH) {
      this.heart = 0;
      return;
    }
    this.heart -= dt;
    if (this.heart > 0) return;
    const k = 1 - left / LOW_HEALTH;
    this.heart = 1 - 0.38 * k;
    this.sound("heartbeat", undefined, undefined, 0.6 + 0.4 * k, me.id);
  }

  private sound(id: string | undefined, x?: number, z?: number, volume = 1, emitter?: number, focus?: SoundFocus, rate = 1): (() => void) | null {
    if (!id || !this.audio) return null;
    if (x === undefined || z === undefined) return this.audio.play(id, { volume, emitter, focus, ...(rate !== 1 ? { rate } : {}) });
    const at = this.placeSound(x, z);
    return this.audio.play(id, { volume: volume * at.volume, pan: at.pan, rate: this.soundRate * rate, emitter, focus });
  }

  /** The hero listens at ground level. Turning the view only flips left and right. */
  private placeSound(x: number, z: number): Required<Pick<PlayOptions, "volume" | "pan">> {
    return placeSound(this.listener, x, z, this.turned);
  }

  /** The training range's panel: changes how the camera answers the fight, from now on. */
  /** The training range's switch: draw basic attacks' wind-ups and the flash of their reach on the floor. */
  setBasicTelegraphs(on: boolean): void {
    this.basicTelegraphs = on;
    this.fx.basicTelegraphs = on;
  }

  setFeel(feel: Partial<ViewFeel>): void {
    this.feel = { ...this.feel, ...feel };
  }

  /**
   * The viewer's own big blow lands: the picture jolts the way the blow went (a small one leaves it still, kickAmount).
   * Only a blow with a direction (not a burn, a zone or a slam: the slam shakes the camera on its own) on a unit.
   */
  private hitKick(e: Extract<SimEvent, { t: "damage" }>): void {
    if (e.dot || e.targetKind === "orb" || e.amount + e.absorbed <= 0) return;
    const blow = blowOf(e, 0);
    if (!blow || (blow.dx === 0 && blow.dz === 0)) return;
    // The camera steps against the blow, so what is on screen jumps with it.
    const amount = kickAmount(this.feel, cameraWeight(e));
    if (amount <= 0) return;
    const a = amount * -this.feel.kickDirection;
    this.kick.hit(blow.dx, blow.dz, a, this.feel.kickMax);
  }

  /** The wave opens back into the arena. Keep simultaneous impacts from stacking flashes. */
  private beginImpact(x: number, z: number, dx: number, dz: number, hard: boolean): boolean {
    const kit = this.fx.kit;
    const d = Math.hypot(dx, dz);
    if (this.reducedMotion || kit.time - this.lastImpactFlash < 0.09) {
      kit.wave(x, z, 0.4, hard ? 2.1 : 1.35, hard ? 0.32 : 0.22, hard ? 0xffd28a : 0xffad57,
        0.75, true, 0.08, d > 0.01 ? Math.atan2(dx, dz) : undefined);
      return false;
    }
    this.lastImpactFlash = kit.time;
    const distance = Math.hypot(x - this.camTarget.x, z - this.camTarget.z);
    const amount = (hard ? 0.24 : 0.09) * this.feel.shake * clamp(1 - distance / 20, 0, 1);
    if (d > 0.01) this.kick.hit(-dx / d, -dz / d, amount, this.feel.kickMax);
    return true;
  }

  private shakeAt(x: number, z: number, amount: number): void {
    const d = Math.hypot(x - this.camTarget.x, z - this.camTarget.z);
    this.shake = Math.max(this.shake, amount * clamp(1 - d / 20, 0, 1));
  }

  /** The effects of a projectile in flight: its ability's, or for a companion's shot the companion's own. */
  private shotVfx(p: Projectile): { loop: string | undefined; hit: string | undefined } {
    if (p.abilityId) {
      const a = abilityById(p.abilityId);
      const vfx = a?.vfx;
      // The last shot of a volley carries the volley's last blow (ProjectileAbility.burst.last). Compared by what
      // it does, not by reference: a projectile that came over the network is a copy.
      const last =
        a?.kind === "projectile" &&
        !!a.burst?.last &&
        p.onHit.damage === a.burst.last.damage &&
        !!p.onHit.knockback === !!a.burst.last.knockback &&
        (p.onHit.damage !== a.onHit.damage || !!p.onHit.knockback !== !!a.onHit.knockback);
      return { loop: vfx?.loop, hit: (last && vfx?.lastHit) || vfx?.hit };
    }
    const owner = this.latest.units.find((u) => u.id === p.credit);
    const pet = owner?.kind === "champion" ? getChampion(owner.champion).companion?.vfx : undefined;
    return { loop: pet?.shot, hit: pet?.shotHit };
  }

  /** The signature colour of a unit's champion (a companion's owner's), for effects drawn in its palette. */
  private hexOf(unit: Unit | undefined, state: MatchState, fallback: THREE.ColorRepresentation): THREE.ColorRepresentation {
    const owner = unit?.kind === "companion" ? state.units.find((u) => u.id === unit.owner) : unit;
    return owner?.kind === "champion" ? getChampion(owner.champion).color : fallback;
  }

  /** Whether a companion's roll command is drawn by a code effect (the Boulder's). */
  private rollsInCode(c: Unit | undefined, state: MatchState): boolean {
    if (c?.kind !== "companion") return false;
    const owner = state.units.find((u) => u.id === c.owner);
    return owner?.kind === "champion" && codeOn(getChampion(owner.champion).companion?.vfx?.code, "roll");
  }

  private palette(unit: Unit | undefined, state: MatchState): [RGB, RGB] {
    const owner = unit?.kind === "companion" ? state.units.find((u) => u.id === unit.owner) : unit;
    if (owner?.kind !== "champion") return SPARK;
    const c = this.champs.get(owner.id)?.champion;
    return c ? [rgb(c.particles[0]), rgb(c.particles[1])] : SPARK;
  }

  /**
   * The viewer's presses that were refused (pressDenied), from the live fight only: a reason-specific sound and the
   * button's icon beside the champion's bar with the seconds left on it. Not part of handle(), which also takes, online,
   * the host's snapshots (the guest has its own, predicted).
   */
  denied(events: readonly SimEvent[], state: MatchState): void {
    const me = championOfSlot(state, this.viewerSlot);
    for (const e of events) {
      if (e.t !== "pressDenied" || e.unit !== me.id) continue;
      const a = kitAbility(me, e.slot, e.ex);
      if (!a) continue;
      this.sound(denialSound(e.reason));
      this.overlay.deny(me.id, denialIcon(a), denialText(e.reason, e.time));
    }
  }

  handle(events: readonly SimEvent[], state: MatchState): void {
    const { fx: fx0, particles: p0, overlay } = this;
    const me = championOfSlot(state, this.viewerSlot);
    this.listener = me;
    const unit = (id: number) => state.units.find((u) => u.id === id);
    const teamHex = (team: 0 | 1) => (team === this.viewerTeam ? ALLY : FOE);
    // Voice lines keep their pitch in a death's slow motion: they are not played through `sound`.
    this.voice?.handle(events, state);
    /** Units slammed into a wall in this batch: the sim pushes the slam right before the stun it causes. */
    const slammed = new Set<number>();
    const kick = strongestKick(events, me.id);
    const contacts = strongestContacts(events, this.contacts);
    /** Quills stuck in a body driven in by a slam or a bump: a venom flare, bigger with every quill, and the count. */
    const quillsDriven = (fx: Pick<typeof fx0, "wave">, p: Pick<typeof p0, "emit">, x: number, z: number, stacks: number, focus: SoundFocus | undefined): void => {
      if (stacks <= 0) return;
      this.sound("spine_pin", x, z, 0.6 + 0.1 * stacks, undefined, focus);
      fx.wave(x, z, 1.3 + 0.35 * stacks, 0xe455c8, 0.32, true);
      p.emit(x, 1.2, z, { n: 10 + 8 * stacks, spd: 5, up: 0.6, col: rgb("#f4f0dc"), col2: rgb("#e455c8"), life: 0.45, size: 0.4, drag: 3 });
      overlay.floatText(x, 3.6, z, `quills ×${stacks}`, "#e455c8", true);
    };
    for (const e of events) {
      const focus = (id: number | undefined) => soundFocus(me, id === undefined ? undefined : unit(id), e);
      // An event a champion's module draws itself (vfx/kits.ts): the plain particles, rings and flashes below are
      // left out for it; its sound, shake, floating text and Spine effects stay.
      // An attack let go by a champion the viewer does not see (by the state now) stays the plain drawing's: the
      // modules draw nothing on a hidden body, and the attack's area must still show to whoever it can hit.
      const actor = e.t === "abilityFire" ? unit(e.unit) : undefined;
      const claimed = fx0.claims(e, state) && !(actor && this.unseen(state, actor));
      fx0.kitEvent(e, state);
      const fx = claimed ? this.mutedFx : fx0;
      const p = claimed ? MUTED_PARTICLES : p0;
      switch (e.t) {
        case "countdown":
          this.cb.message(String(e.n), 0.7, true);
          this.sound("countdown_tick");
          break;
        case "phase":
          if (e.phase === "fight") {
            this.cb.message(t("Fight!"), 0.8, true);
            this.sound("round_start");
          } else if (e.phase === "countdown") {
            // The round's title over the countdown is the HUD's (Hud.roundTitle). What broke comes back up.
            this.reset(state);
            this.world.rebuild(state);
          }
          break;
        case "roundEnd": {
          // A round won or lost gets its title and card from the HUD (Hud.roundEnd); a draw only says so.
          if (e.winner === -1) this.cb.message(t("Draw: the round is replayed"), 2.2, true);
          else this.sound(e.winner === this.viewerTeam ? "round_win" : "round_lose");
          break;
        }
        case "castStart": {
          // The cue starts with the key press; the release sound follows when the wind-up ends.
          const a = abilityById(e.abilityId);
          const u = unit(e.unit);
          if (privateCast(a) && u?.team !== this.viewerTeam) break;
          const at = u && this.volleyOrigin(state, u, e.slot, u);
          const stop = at && this.sound(a?.sfx?.cast, at.x, at.z, 1, e.unit, focus(e.unit));
          if (stop) this.castSounds.set(e.unit, stop);
          break;
        }
        case "castCancel": {
          const a = abilityById(e.abilityId);
          if (privateCast(a) && unit(e.unit)?.team !== this.viewerTeam) break;
          this.champs.get(e.unit)?.cancelCast(e.abilityId);
          this.castSounds.get(e.unit)?.();
          this.castSounds.delete(e.unit);
          const u = unit(e.unit);
          if (u && e.reason === "interrupted") {
            // Cut short: the telegraph and the cast bar turn red and fade (telegraph.ts INTERRUPT).
            this.champs.get(e.unit)?.react("interrupt");
            this.fx.interrupted(e.unit);
            if (u.kind === "champion" && a && drawsWindUp(getChampion(u.champion), e.slot, a)) overlay.castCut(e.unit);
          }
          if (!u || e.reason !== "cancelled") break;
          p.emit(u.x, 1.3, u.z, { n: 14, spd: 1.6, vy: 1.2, col: [0.8, 0.8, 0.85], col2: [0.25, 0.25, 0.3], life: 0.35, size: 0.4, jit: 0.5 });
          this.sound("cast_cancel", u.x, u.z, 1, undefined, focus(u.id));
          if (u.id === me.id) overlay.floatText(u.x, 2.9, u.z, t("cancel"), "#d9d2c5");
          break;
        }
        case "abilityFire": {
          const a = abilityById(e.abilityId);
          const u = unit(e.unit);
          if (!a || !u) break;
          // A command can be issued mid-draw. Its release must leave the draw's stop handle intact.
          if (a.kind !== "companionCommand") {
            if (a.kind === "projectile" && a.charge) this.castSounds.get(e.unit)?.();
            this.castSounds.delete(e.unit);
          }
          // What a champion with doubles does in secret is not shown to the other team: a fake-out is a stance nobody
          // sees, and a switch is two that look alike trading places.
          if (privateCast(a) && u.team !== this.viewerTeam) break;
          const col = this.palette(u, state);
          this.champs.get(e.unit)?.attack(a, e.slot);
          const drum = a.kind === "projectile" && !a.unload ? a.magazine : undefined;
          let cue = a.sfx?.fire;
          if (drum && cue === "brass_1" && e.ammoBefore !== undefined) cue = `brass_${drum.rounds - e.ammoBefore + 1}`;
          if (e.fullDraw && a.id === "borza.windlass") cue = "hunt_full";
          if (e.empowered && a.id === "latch.fang") cue = "fang_heavy";
          const level = a.kind === "buff" && a.spendsMagazine && e.ammoBefore !== undefined ? 0.58 + 0.07 * e.ammoBefore : 1;
          const at = this.volleyOrigin(state, u, e.slot, e);
          const fired = at && this.sound(cue, at.x, at.z, level, e.unit, focus(e.unit));
          // Her charged hammer goes into the floor: the weight of a landing under the swing.
          if (at && e.empowered && a.id === "solara.spark") this.sound("sun_land", at.x, at.z, 0.9, e.unit, focus(e.unit));
          if (fired && (a.kind === "counter" || a.kind === "fakeOut")) {
            this.endCounterSound(e.unit);
            this.counterSounds.set(e.unit, fired);
          }
          const face = Math.atan2(e.aimX - e.x, e.aimZ - e.z);
          const dx = Math.sin(face);
          const dz = Math.cos(face);
          // Her doubles make the same move: for the other team every one of them, whatever she does; for her own, the
          // ones that repeat the shot, which throw it from where they stand.
          const twinCmd = u.kind === "champion" ? getChampion(u.champion).companion?.command : undefined;
          // The flash of a swing's reach on the floor: not for a basic attack (telegraph.ts drawsWindUp), unless the
          // training range's switch shows them.
          const reach = this.basicTelegraphs || u.kind !== "champion" || !isBasicAttack(getChampion(u.champion), e.slot, a);
          if (twinCmd?.kind === "double") {
            for (const [id, view] of this.doubles) {
              const c = unit(id);
              if (c?.kind !== "companion" || c.owner !== u.id || c.dead || this.hidden.has(id)) continue;
              const repeats = c.echo > 0 && twinCmd.repeats.includes(e.slot) && a.kind === "projectile";
              if (repeats || c.team !== this.viewerTeam) view.attack(a, e.slot);
              if (!repeats) continue;
              const fa = Math.atan2(e.aimX - c.x, e.aimZ - c.z);
              // Its own release effect too, as the champion's below: a release only she had would tell her apart.
              this.spine.play(a.vfx?.fire, this.camera, c.x, c.z, Math.sin(fa), Math.cos(fa));
              p.emit(c.x + Math.sin(fa) * 0.9, 1.15, c.z + Math.cos(fa) * 0.9, { n: 10, spd: 3.5, dx: Math.sin(fa), dz: Math.cos(fa), cone: 0.45, col: col[0], col2: col[1], life: 0.3, size: 0.4 });
            }
          }
          if (a.kind === "cone") {
            if (reach) fx.cone(e.x, e.z, face, a.range, a.halfAngleDeg * DEG, e.empowered ? 0xfff0a0 : a.color, e.empowered ? 0.75 : 0.55);
            // The swing itself: its own effect, or a sprinkle of sparks along the arc.
            if (!this.spine.play(a.vfx?.fire, this.camera, e.x, e.z, dx, dz, { empowered: e.empowered })) {
              const half = a.halfAngleDeg * DEG;
              for (let i = 0; i < 14; i++) {
                const ang = face + rand(-half, half);
                p.emit(e.x + Math.sin(ang) * a.range * 0.8, 1, e.z + Math.cos(ang) * a.range * 0.8, { spd: 2.4, col: col[0], col2: col[1], life: 0.32, size: 0.34 });
              }
            }
          } else if (a.kind === "projectile" && a.visual.shape === "bullet") {
            // A gunshot: the ability's own muzzle flash, or a short hard flash and a puff of powder smoke, bigger for
            // a rifle or a slug.
            const big = !!a.visual.heavy;
            if (!this.spine.play(a.vfx?.fire, this.camera, e.x, e.z, dx, dz)) {
              p.emit(e.x + dx * 0.95, 1.15, e.z + dz * 0.95, { n: big ? 9 : 4, spd: big ? 9 : 7, dx, dz, cone: 0.3, col: SPARK[0], col2: col[1], life: big ? 0.14 : 0.09, size: big ? 0.34 : 0.22 });
              p.emit(e.x + dx * 0.9, 1.15, e.z + dz * 0.9, { n: big ? 4 : 1, spd: 0.8, up: 0.6, col: DUST[0], col2: DUST[1], life: big ? 0.5 : 0.3, size: big ? 0.42 : 0.26, jit: 0.15 });
            }
          } else if (a.kind === "projectile") {
            // Muzzle flash: the ability's own release effect, or sparks.
            if (!this.spine.play(a.vfx?.fire, this.camera, e.x, e.z, dx, dz))
              p.emit(e.x + dx * 0.9, 1.15, e.z + dz * 0.9, { n: a.visual.heavy ? 22 : 10, spd: a.visual.heavy ? 5 : 3.5, dx, dz, cone: 0.45, col: col[0], col2: col[1], life: 0.3, size: a.visual.heavy ? 0.6 : 0.4 });
          } else if (a.kind === "bristle") {
            // Quills up on the side he has turned to the aim.
            const half = a.halfAngleDeg * DEG;
            if (reach) fx.cone(e.x, e.z, face, 2.4, half, a.color, 0.4);
            for (let i = 0; i < 14; i++) {
              const ang = face + rand(-half, half);
              p.emit(e.x + Math.sin(ang) * 0.6, 1.2, e.z + Math.cos(ang) * 0.6, { spd: 2.5, dx: Math.sin(ang), dz: Math.cos(ang), cone: 0.05, col: col[0], col2: col[1], life: 0.3, size: 0.3 });
            }
          } else if (a.kind === "roll") {
            // Curling up: dust kicked out from under him as he starts to spin.
            fx.wave(e.x, e.z, 1.5, a.color, 0.3, true);
            p.emit(e.x, 0.3, e.z, { n: 20, spd: 3, up: 0.5, col: DUST[0], col2: DUST[1], life: 0.45, size: 0.45, jit: 0.5 });
          } else if (a.kind === "counter") {
            if (!this.spine.play(a.vfx?.fire, this.camera, e.x, e.z, dx, dz)) fx.wave(e.x, e.z, 1.8, a.color, 0.3);
          } else if (a.kind === "channel") {
            fx.wave(e.x, e.z, a.radius, a.color, 0.4, true);
          } else if (a.kind === "recoil") {
            // Both barrels: the cone flashes, and its own blast goes off over it; or powder smoke and sparks fly out of
            // it.
            const half = a.cone.halfAngleDeg * DEG;
            if (reach) fx.cone(e.x, e.z, face, a.cone.range, half, a.color, 0.7);
            if (!this.spine.play(a.vfx?.fire, this.camera, e.x, e.z, dx, dz)) {
              for (let i = 0; i < 22; i++) {
                const ang = face + rand(-half, half);
                p.emit(e.x + Math.sin(ang) * 0.9, 1.15, e.z + Math.cos(ang) * 0.9, { spd: rand(5, 11), dx: Math.sin(ang), dz: Math.cos(ang), cone: 0.08, col: col[0], col2: SPARK[1], life: 0.3, size: 0.4 });
              }
              p.emit(e.x + dx * 0.9, 1.1, e.z + dz * 0.9, { n: 16, spd: 2.2, up: 0.6, col: DUST[0], col2: DUST[1], life: 0.55, size: 0.6, jit: 0.4 });
            }
          } else if (a.kind === "scurry") {
            fx.wave(e.x, e.z, 1.5, a.color, 0.28, true);
            p.emit(e.x, 0.6, e.z, { n: 18, spd: 4, dx: -dx, dz: -dz, cone: 0.8, col: col[0], col2: col[1], life: 0.35, size: 0.4 });
          } else if (a.kind === "heave") {
            // The sweep of the grab: its cone flashes, as a melee swing's does.
            if (reach) fx.cone(e.x, e.z, face, a.range, a.halfAngleDeg * DEG, a.color, 0.55);
          }
          if (a.kind === "groundAoe" && a.falling === true && !a.leaveZone) fx.meteor.flare(e.x, e.z, col);
          // EX versions also spend energy. Give them a compact release, reserving the wide announcement
          // for ultimates. The local cue is independent of a kit claiming the rest of the cast.
          const ex = exBaseOf(a.id);
          if ((ex || e.slot === "q") && u.kind === "champion" && !this.unseen(state, u)) {
            this.champs.get(e.unit)?.releaseMark.play(a.color, !!ex);
          }
          if ((ex || e.empowered) && u.kind === "champion" && !this.unseen(state, u)) {
            const look = combatLook(u.champion);
            if (look) this.combatLight.power(e.x, e.z, face, look);
          }
          if (a.energyCost) {
            if (e.slot === "ultimate" && !claimed && u.kind === "champion" && !this.unseen(state, u)) {
              flourish(fx0.kit, u.champion, e.x, 0.14, e.z, 3.1, face, 0.45, false, this.reducedMotion);
            }
            this.shakeAt(e.x, e.z, 0.25);
            if (!a.castTime) this.sound(a.sfx?.cast, e.x, e.z, 1, e.unit, focus(e.unit));
          }
          break;
        }
        case "burstShot": {
          // The later shots of a volley: the same release, a little quieter.
          const a = abilityById(e.abilityId);
          const u = unit(e.unit);
          if (!a || !u || a.kind !== "projectile") break;
          const col = this.palette(u, state);
          this.champs.get(e.unit)?.burstShot(a);
          const cue = a.id === "lune.moonshard" ? (e.shot === 3 ? "shard_3" : "shard_2") : a.sfx?.fire;
          this.sound(cue, u.x, u.z, a.id === "lune.moonshard" ? 0.82 : 0.7, e.unit, focus(e.unit));
          const face = Math.atan2(e.aimX - u.x, e.aimZ - u.z);
          const dx = Math.sin(face);
          const dz = Math.cos(face);
          if (!this.spine.play(a.vfx?.fire, this.camera, u.x, u.z, dx, dz))
            p.emit(u.x + dx * 0.9, 1.15, u.z + dz * 0.9, { n: 8, spd: 3.5, dx, dz, cone: 0.45, col: col[0], col2: col[1], life: 0.25, size: 0.35 });
          break;
        }
        case "magazineFull": {
          // Only the owner hears the quiet idle top-up. Never locate an unseen player by the latch.
          const u = unit(e.unit);
          if (u && !u.dead && (!e.idle || e.unit === me.id) && !this.unseen(state, u))
            this.sound("drum_ready", u.x, u.z, e.idle ? 0.53 : 1, e.unit, focus(e.unit));
          break;
        }
        case "discPhase":
          // Singularity's five discs can arrive on different ticks. Group by the original
          // salvo across snapshots, leaving independent discs and other players alone.
          if (e.salvo !== undefined) {
            let heard = this.discSounds.get(e.salvo);
            if (!heard) this.discSounds.set(e.salvo, (heard = new Set()));
            if (heard.has(e.phase)) break;
            heard.add(e.phase);
          }
          this.sound(abilityById(e.abilityId)?.sfx?.[e.phase], e.x, e.z, 1, e.owner, focus(e.owner));
          break;
        case "projectileEnd": {
          const a = e.abilityId ? abilityById(e.abilityId) : undefined;
          const shooter = e.owner === undefined ? undefined : unit(e.owner);
          const owner = shooter ?? state.units.find((u) => u.kind === "champion" && u.team === e.team);
          const col = this.palette(owner, state);
          const flight = this.flights.get(e.id);
          this.flights.delete(e.id);
          if (e.reason === "hit") {
            // A shot with a hit effect of its own plays it along its flight, at the size of its core. A shot that
            // was never drawn (it hit on the tick it was fired) is taken to come from whoever threw it.
            const from = (a && state.units.find((u) => u.team === e.team && abilityOwner(u, a.id))) || owner;
            const fdx = flight ? flight.dx : from ? e.x - from.x : 0;
            const fdz = flight ? flight.dz : from ? e.z - from.z : 0;
            const fd = Math.hypot(fdx, fdz);
            // A sentry may hit on its spawn tick, before the view ever records a flight.
            const master = shooter?.kind === "companion" ? unit(shooter.owner) : undefined;
            const returned = fx0.returnedShot(e, state);
            const hit = flight ? flight.hit : a?.vfx?.hit ??
              (master?.kind === "champion" ? getChampion(master.champion).companion?.vfx?.shotHit : undefined);
            // A shot whose blast is a code effect (the Fireball and its shards): a ball of fire that cools, cracks.
            const blast = !returned && codeOn(a?.vfx?.code, "hit");
            // The guard already shows the stop. Keep the area effect, with a smaller airborne core.
            if (blast) fx.fireShots.blast(e.x, e.z, flight?.size ?? (a?.kind === "projectile" ? a.visual.size : 0.4), col, e.shielded);
            const played = !!returned || !!e.shielded || blast || (fd > 0 && this.spine.play(hit, this.camera, e.x, e.z, fdx / fd, fdz / fd, { scale: coreScale(hit, flight?.size) }));
            if (a?.kind === "projectile" && a.visual.shape === "bullet") {
              // A bullet strikes: its own effect, or sparks thrown back off what it hit; never a ball of light. A rifle
              // shot or a slug hits harder.
              if (!played) {
                const nx = fd > 0 ? -fdx / fd : 0;
                const nz = fd > 0 ? -fdz / fd : 0;
                p.emit(e.x, 1.1, e.z, { n: e.heavy ? 16 : 6, spd: e.heavy ? 6 : 4.5, dx: nx, dz: nz, cone: 0.9, col: SPARK[0], col2: col[1], life: e.heavy ? 0.3 : 0.2, size: e.heavy ? 0.36 : 0.24 });
                if (e.heavy) fx.wave(e.x, e.z, 1.1, a.color, 0.2);
              }
            } else if (!played && shooter?.kind === "companion" && shooter.def === "wisp" && !claimed) {
              flourish(fx0.kit, "pyra", e.x, 1.1, e.z, .84, Math.atan2(fdx, fdz), .23);
            } else if (!played) fx.boom(e.x, e.z, e.heavy ? 1.7 : 0.75, col, a?.color ?? 0xffa050);
            if (e.quillHit) {
              const { salvo, target } = e.quillHit;
              const victim = unit(target);
              if (target === -1 || (victim && !this.unseen(state, victim))) {
                const group = this.quillContacts.get(salvo);
                if (!group) this.quillContacts.set(salvo, { tick: state.tick, count: 1, x: e.x, z: e.z, owner: e.owner, focus: focus(e.owner) });
                else if (group.count) group.count++;
              }
            } else if (!a?.sfx?.championHit && !playsTones(a) && a?.id !== "quill.quillSpray" && a?.id !== "lune.moonshard" && a?.id !== "latch.dragline" && a?.kind !== "bristle") {
              this.sound(a?.sfx?.hit ?? "fire_hit", e.x, e.z, e.heavy ? 1 : 0.8, e.owner, focus(e.owner));
            }
          } else if (e.reason === "split") {
            this.sound(a?.sfx?.split, e.x, e.z, 1, e.owner, focus(e.owner));
          } else if (e.reason === "swallowed" && e.well !== undefined) {
            // A mouth reports its own swallow, including the contents.
            p.emit(e.x, 0.9, e.z, { n: 10, spd: 1.2, vy: -2.5, col: col[0], col2: rgb("#5b3fb3"), life: 0.35, size: 0.3, drag: 2 });
            this.sound("pleat_in", e.x, e.z, 0.85, undefined, focus(e.owner));
          } else if (e.reason === "blocked" || e.reason === "expired") {
            if (e.reason === "blocked") {
              projectileDebris(p, lookOf(state), e.x, e.z, e.obstacle ?? "rim", flight, false, this.reducedMotion);
            } else {
              p.emit(e.x, 1.1, e.z, { n: 4, dx: flight?.dx, dz: flight?.dz, spd: 1.45, vy: 0.2,
                col: col[1], life: 0.15, size: 0.19, drag: 4 });
            }
            // Wood and raised walls already report their own hit or break. A wall never confirms a catch.
            if (e.reason === "blocked" && a?.id !== "latch.dragline" && !(e.obstacle && OBSTACLES[e.obstacle].breaks))
              this.sound("stone_hit", e.x, e.z, 0.55, e.owner, focus(e.owner));
          }
          break;
        }
        case "groundSpawn": {
          // The sound was already played by abilityFire.
          const a = abilityById(e.abilityId);
          fx.wave(e.x, e.z, e.radius, a?.color ?? 0xff7a2b, 0.3);
          // The area's own warning, drawn over the marker for exactly as long as the delay lasts.
          if (a?.kind === "groundAoe") this.spine.play(a.vfx?.mark, this.camera, e.x, e.z, 1, 0, { seconds: a.delay });
          break;
        }
        case "groundBurst": {
          const a = abilityById(e.abilityId);
          const g = e.owner !== undefined ? unit(e.owner) : state.units.find((u) => u.kind === "champion" && abilityOwner(u, e.abilityId));
          const col = this.palette(g, state);
          const quills = a?.kind === "groundAoe" && a.falling === "quills";
          // A falling ultimate shakes the ground; an ordinary blast only shakes the view through its damage (bigHitShake).
          if (e.falling && !quills) this.shakeAt(e.x, e.z, 0.85);
          this.sound(a?.sfx?.hit, e.x, e.z, 1, e.owner, focus(g?.id));
          if (e.resonant) this.sound(e.abilityId === "efua.maskCircle" ? "mask_resonate" : "jinx_chime", e.x, e.z, 0.85, e.owner, focus(g?.id));
          if (quills && !fx0.kitCode(a.id)) {
            // Quill Rain lands: a spray of bone splinters and a ring, no rock.
            fx.wave(e.x, e.z, e.radius, a.color, 0.3, true);
            p.emit(e.x, 0.3, e.z, { n: 26, spd: 5, up: 0.6, col: col[0], col2: rgb("#f4f0dc"), life: 0.4, size: 0.3, jit: e.radius * 0.8 });
            break;
          }
          if (a?.kind === "groundAoe" && !fx0.kitCode(a.id)) {
            // Ultimates with an effect of their own (vfx/).
            if (e.falling && !a.leaveZone) {
              fx.meteor.impact(e.id, e.x, e.z, e.radius, col);
              this.spine.play(a.vfx?.hit, this.camera, e.x, e.z, 1, 0);
              break;
            }
            if (e.falling) {
              fx.ramen.land(e.id, e.x, e.z, e.radius, col, a.color);
              break;
            }
            if (a.drag) {
              fx.maelstrom.burst(e.id, e.x, e.z, e.radius, col, a.color);
              break;
            }
          }
          if (!this.spine.play(a?.vfx?.hit, this.camera, e.x, e.z, 1, 0)) fx.boom(e.x, e.z, e.radius, col, a?.color ?? 0xffa050);
          if (e.falling) p.emit(e.x, 0.5, e.z, { n: 70, spd: 9, up: 1.2, vy: 2, col: col[0], col2: col[1], life: 0.9, size: 0.65, drag: 1.5, grav: 7, jit: 2 });
          break;
        }
        case "faultLine": {
          // The ground splits along the line: dust and stone chips all the way, and a jolt.
          const a = abilityById(e.abilityId);
          if (codeOn(a?.vfx?.code, "fault")) fx.faultLine.play(e.x0, e.z0, e.x1, e.z1, this.palette(unit(e.unit), state));
          else {
            const len = Math.hypot(e.x1 - e.x0, e.z1 - e.z0);
            const steps = Math.max(1, Math.round(len / 0.8));
            for (let i = 0; i <= steps; i++) {
              const k = i / steps;
              p.emit(e.x0 + (e.x1 - e.x0) * k, 0.25, e.z0 + (e.z1 - e.z0) * k, { n: 4, spd: 2.5, up: 0.8, col: DUST[0], col2: DUST[1], life: 0.5, size: 0.45, jit: 0.4 });
            }
          }
          break;
        }
        case "kindle": {
          // A shot catches fire crossing its owner's wall.
          fx.firewall.kindle(e.x, e.z);
          break;
        }
        case "companionCharged": {
          p.emit(e.x, 1.6, e.z, { n: 22, spd: 3.5, up: 0.5, col: rgb("#fff0c0"), col2: rgb("#ff5a1f"), life: 0.45, size: 0.36 });
          break;
        }
        case "deflect": {
          // A shot turned away: a lilac spark where it was bent.
          p.emit(e.x, 1, e.z, { n: 12, spd: 4, up: 0.4, col: rgb("#f1ecff"), col2: rgb("#8f73ff"), life: 0.3, size: 0.3 });
          this.sound("shield_block", e.x, e.z, 0.6, undefined, focus(e.unit));
          break;
        }
        case "possessIn":
        case "possessOut": {
          // Into a body and out of it: a burst of blood where it happened, and her own sounds.
          if (this.fogOn(state) && !pointVisibleTo(state, this.viewerTeam, e)) break;
          const u = unit(e.unit);
          const a = u?.kind === "champion" ? getChampion(u.champion).abilities.mobility : undefined;
          if (e.t === "possessOut" && u?.kind === "champion" && u.champion === "varga" && u.possess?.phase !== "out")
            this.champs.get(e.unit)?.emergeFromPossession();
          fx.wave(e.x, e.z, 1.6, a?.color ?? "#d84a62", 0.3, true);
          p.emit(e.x, 1.1, e.z, { n: 22, spd: 4, vy: 1.4, col: rgb("#ffd9d4"), col2: rgb("#d84a62"), life: 0.4, size: 0.3 });
          this.sound(e.t === "possessIn" ? a?.sfx?.hit : "mask_shroud", e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "bloodPaid": {
          const u = unit(e.unit);
          if (!u || e.health <= 0 || this.unseen(state, u)) break;
          // Her own health, given up: said in her colour, not as a blow.
          overlay.floatText(e.x, 2.9, e.z, `−${Math.round(e.health)}`, "#f0788c");
          p.emit(e.x, 1.2, e.z, { n: 10, spd: 1.6, vy: -0.4, col: rgb("#f0405c"), col2: rgb("#8e1f38"), life: 0.5, size: 0.24, jit: 0.3 });
          break;
        }
        case "pactTurn": {
          const from = unit(e.unit), to = unit(e.to);
          if (!from || !to || this.unseen(state, to)) break;
          const d = Math.hypot(to.x - from.x, to.z - from.z) || 1;
          p.emit(from.x, 1.2, from.z, { n: 9, spd: Math.min(22, d / 0.25), dx: (to.x - from.x) / d, dz: (to.z - from.z) / d, cone: 0.12, col: rgb("#ffb0b8"), col2: rgb("#c23a78"), life: 0.25, size: 0.3 });
          break;
        }
        case "batHome": {
          p.emit(e.x, 1.4, e.z, { n: 16, spd: 2, vy: 1, col: rgb("#f0405c"), col2: rgb("#ffd9d4"), life: 0.5, size: 0.28, jit: 0.3 });
          this.sound("sun_heal", e.x, e.z, 0.7, e.to, focus(e.to));
          break;
        }
        case "vein":
        case "veinDrip": {
          // The vein takes hold, or a hit runs down it: drops from her to whoever it holds, and the green of a heal is theirs.
          // (Tied to an enemy, a hit draws the other way: out of them, to her.)
          const source = e.t === "veinDrip" && e.from !== null ? e.from : e.unit;
          const from = source === -1 ? state.orb : unit(source), to = e.to === -1 ? state.orb : unit(e.to);
          const seen = unit(e.to === -1 ? e.unit : e.to);
          if (!from || !to || !seen || this.unseen(state, seen)) break;
          const d = Math.hypot(to.x - from.x, to.z - from.z);
          if (d > 0.5) p.emit(from.x, 1.2, from.z, { n: e.t === "vein" ? 16 : 10, spd: d / 0.25, dx: (to.x - from.x) / d, dz: (to.z - from.z) / d, cone: 0.06, col: rgb("#ffb0b8"), col2: rgb("#d84a62"), life: 0.25, size: 0.34 });
          p.emit(to.x, 1.3, to.z, { n: 8, spd: 1.6, vy: 1, col: rgb("#f0405c"), col2: rgb("#ffd9d4"), life: 0.45, size: 0.28, jit: 0.3 });
          if (e.t === "vein") this.sound(abilityById(e.abilityId)?.sfx?.hit, to.x, to.z, 0.8, seen.id, focus(seen.id));
          break;
        }
        case "batBite": {
          // A snap ahead of it: a fan of red, and a strike's sound when it met somebody.
          const c = unit(e.unit);
          if (!c || this.unseen(state, c)) break;
          this.pets.get(e.unit)?.attack();
          p.emit(e.x, 1.5, e.z, { n: e.hit ? 20 : 10, spd: e.range * 5, dx: Math.sin(e.face), dz: Math.cos(e.face), cone: 0.75, col: rgb("#ffd9d4"), col2: rgb("#d84a62"), life: 0.2, size: 0.36 });
          this.sound(e.hit ? "hunt_bleed" : "gaff_sweep", e.x, e.z, e.hit ? 0.9 : 0.5, e.owner, focus(e.owner));
          break;
        }
        case "spheres": {
          // Blood torn out of whoever the rite struck: it sets out for her side.
          if (this.fogOn(state) && !pointVisibleTo(state, this.viewerTeam, e)) break;
          p.emit(e.x, 1.2, e.z, { n: 26, spd: 4, vy: 1.4, col: rgb("#f0405c"), col2: rgb("#8e1f38"), life: 0.45, size: 0.34 });
          break;
        }
        case "sphereHome": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          p.emit(e.x, 1.3, e.z, { n: 10, spd: 1.8, vy: 1, col: rgb("#f0405c"), col2: rgb("#ffd9d4"), life: 0.5, size: 0.28, jit: 0.3 });
          this.sound("sun_heal", e.x, e.z, 0.5, u.id, focus(u.id));
          break;
        }
        case "companionToss":
        case "jarIn": {
          // Fixed at the jar. No sound follows an invisible owner.
          if (!this.fogOn(state) || pointVisibleTo(state, this.viewerTeam, e))
            this.sound("jar_lid", e.x, e.z, 0.82, e.unit, focus(e.t === "jarIn" ? e.jar : e.unit));
          break;
        }
        case "companionSpill": {
          // The jar breaks: shards and a splash of brine.
          fx.wave(e.x, e.z, 2.5, 0xff5c8a, 0.35, true);
          p.emit(e.x, 0.6, e.z, { n: 30, spd: 5, up: 1, col: rgb("#ff8fb3"), col2: rgb("#b8144a"), life: 0.6, size: 0.4, grav: 6 });
          const c = unit(e.unit);
          this.sound(c?.kind === "companion" && c.def === "kimchiJar" ? "brine" : "wood_break", e.x, e.z, 0.8, undefined, focus(e.unit));
          break;
        }
        case "passThrough": {
          const who = unit(e.unit);
          if (who && !this.unseen(state, who)) this.sound(e.who === "foe" ? "sun_touch" : "sun_guard", e.x, e.z, 1, who.id, focus(who.id));
          break;
        }
        case "companionCarry": {
          p.emit(e.x, 0.6, e.z, { n: 14, spd: 2, up: 0.4, col: rgb("#f1ecff"), col2: rgb("#8f73ff"), life: 0.4, size: 0.34 });
          break;
        }
        case "zoneSpawn": {
          const a = abilityById(e.abilityId);
          fx.wave(e.x, e.z, e.radius, a?.color ?? 0xff5c8a, 0.3);
          break;
        }
        case "damage": {
          // Blows from one attacker on one target landing together (the quills of one volley) read as one number,
          // their sum. A burn's tick, a zone, a slam (dot) keeps a number of its own.
          const tally = e.dot ? undefined : `${e.source}>${e.target}`;
          // Dual-purpose shots end on either side. Damage also catches the second target of a bouncing chord.
          // Only their confirmed hits make a sound. Never locate a target hidden from the viewer.
          const hitAbility = !e.dot && e.abilityId ? abilityById(e.abilityId) : undefined;
          const threads = hitAbility?.kind === "groundAoe" && (hitAbility.unravel || hitAbility.seam || hitAbility.embroidery);
          const cue = threads ? hitAbility.sfx?.hit : e.targetKind === "champion" ? hitAbility?.sfx?.championHit : undefined;
          if (cue) {
            const target = unit(e.target);
            if (e.targetKind === "orb" || (target && !this.unseen(state, target))) {
              this.sound(cue, e.x, e.z, 1, e.source, focus(e.source));
            }
          }
          if (e.targetKind === "orb") {
            this.world.flashOrb();
            overlay.floatDamage(tally, e.x, 2.1, e.z, e.amount, "#ffe7a3");
            break;
          }
          const mine = e.target === me.id;
          const byMe = e.source === me.id;
          // A tick of sudden death's damage on the viewer: the screen's red kick (screenLooks.ts, zoneFrame).
          if (mine && e.source === -1 && e.dot && outsideZone(state, me.x, me.z)) this.zoneHit = true;
          if (kick === e) this.hitKick(e);
          // Numbers only for the viewer's own blows and the ones it takes (damageNumbers.ts).
          const viewer = this.orbit ? null : me.id;
          if (e.targetKind === "companion") {
            this.pets.get(e.target)?.flash();
            const pet = unit(e.target);
            const ownPet = pet?.team === this.viewerTeam;
            const petOwner = pet && pet.kind !== "champion" ? pet.owner : undefined;
            if (showsDamageNumber(e, viewer, petOwner)) overlay.floatDamage(tally, e.x + rand(-0.2, 0.2), 1.9, e.z, e.amount, ownPet ? "#ff9d8f" : "#ffe2b8");
            break;
          }
          // Remember the blow by where it physically came from (a companion's bite comes from the companion,
          // not from its owner, who only gets the credit).
          const blow = blowOf(e, state.tick / rules.tickRate);
          if (blow) this.lastHit.set(e.target, { ...blow, from: e.source });
          // A burn ticking on a veiled champion must not show where it is.
          const hurtUnit = unit(e.target);
          if (hurtUnit && this.unseen(state, hurtUnit)) break;
          const damaged = this.champs.get(e.target);
          if (damaged && hurtUnit && contacts.get(e.target) === e) {
            const contact = damaged.hits.resolve(e, state.tick / rules.tickRate);
            if (contact) {
              const priority = mine || byMe || (e.x - me.x) ** 2 + (e.z - me.z) ** 2 <= 25;
              p0.contact(e.x, e.z, priority);
              damaged.flash(contact);
              damaged.react(contact, blow?.dx, blow?.dz);
              const source = unit(e.source);
              if (source?.kind === "champion" && !this.unseen(state, source)) {
                this.combatLight.hit(e, hurtUnit.radius, blow, combatLook(source.champion), contact, priority);
              }
            }
          } else if (e.dot && e.amount > 0 && !contacts.has(e.target)) damaged?.flash("tick");
          if (hurtUnit?.kind === "champion" && e.abilityId === "efua.cowrie" && spiritOn(state, hurtUnit)?.owner === e.source) {
            const cur = this.cowrieFeed.get(hurtUnit.id);
            const count = cur && state.roundTime <= cur.until ? Math.min(4, cur.count + 1) : 1;
            this.cowrieFeed.set(hurtUnit.id, { count, until: state.roundTime + 2.2 });
            this.sound("mask_feed", e.x, e.z, 0.85, e.source, focus(e.source), 1 + (count - 1) * 0.12);
          }
          const numbered = showsDamageNumber(e, viewer);
          if (e.absorbed > 0) {
            if (numbered) overlay.floatText(e.x, 2.4, e.z, "shield", "#ffd28a");
            this.sound("shield_block", e.x, e.z, 1, undefined, focus(e.target));
          }
          if (e.reduced > 0 && !e.dot) {
            // Part of the blow was turned (a guard, a bristling back): chips fly off where it landed.
            p.emit(e.x, 1.2, e.z, { n: 8, spd: 4, up: 0.5, col: rgb("#f4f0dc"), col2: rgb("#8a8272"), life: 0.25, size: 0.28, drag: 3 });
            this.sound("shield_block", e.x, e.z, 0.5, undefined, focus(e.target));
          }
          if (e.amount > 0) {
            const color = mine ? "#ff7b6b" : byMe ? "#fff4d6" : "#ffcf9e";
            if (numbered) overlay.floatDamage(tally, e.x + rand(-0.3, 0.3), 2.5, e.z, e.amount, color);
            if (mine && !e.dot) this.sound("hurt");
            if (!e.dot) this.weigh(e.x, e.z, cameraWeight(e), e.source, focus(e.source));
          }
          // Only a big blow shakes the view, the viewer's own or one the viewer takes: a basic attack does not.
          if ((mine || byMe) && !e.dot) this.shake = Math.max(this.shake, bigHitShake(this.feel, cameraWeight(e)));
          break;
        }
        case "meleeHit": {
          const a = abilityById(e.abilityId);
          const s = unit(e.source);
          const t = unit(e.target);
          if (!s || !t) break;
          const dx = t.x - s.x;
          const dz = t.z - s.z;
          const d = Math.hypot(dx, dz) || 1;
          if (!this.spine.play(a?.vfx?.hit, this.camera, t.x, t.z, dx / d, dz / d, { empowered: e.empowered }) && !claimed && !this.unseen(state, t)) {
            const look = s.kind === "champion" ? combatLook(s.champion) : undefined;
            if (look) this.combatLight.spray(t.x, t.z, Math.atan2(dx, dz), look, false);
            else p.emit(t.x, 1.1, t.z, { n: 14, spd: 4, dx: dx / d, dz: dz / d, cone: 0.6, col: SPARK[0], col2: SPARK[1], life: 0.3, size: 0.36 });
          }
          this.sound(a?.sfx?.hit, t.x, t.z, 1, e.source, focus(e.source));
          break;
        }
        case "stitch": {
          const target = unit(e.target ?? e.unit);
          if (!target || this.unseen(state, target)) break;
          if (target.team !== this.viewerTeam && this.fogOn(state) && !pointVisibleTo(state, this.viewerTeam, e)) break;
          this.sound(`silk_${e.phase}`, e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "barbs":
        case "lighten": {
          if (e.refresh) break;
          const target = unit(e.unit);
          if (!target || this.unseen(state, target)) break;
          // Chime on the first stack, a full volley and the cap, skipping intermediate pool ticks.
          if (e.t === "lighten" && e.stacks !== 1 && e.stacks !== 3 && e.stacks !== 5) break;
          const cue = e.t === "barbs" ? `barb_${e.stacks}` : `moonlight_${(e.stacks + 1) / 2}`;
          this.sound(cue, target.x, target.z, 0.7 + 0.06 * e.stacks, e.source, focus(e.source));
          break;
        }
        case "statusEnd": {
          const u = unit(e.unit);
          if (u?.kind === "champion" && !u.dead && !this.unseen(state, u)) {
            if (e.reason === "cleansed") this.combatLight.support("cleanse", u.id, u.x, u.z);
            if (e.status === "shield" && e.reason === "broken") this.combatLight.shieldBreak(u.x, u.z);
          }
          if (u && e.status === "doom" && e.reason === "cleansed" && !this.unseen(state, u))
            this.sound("hex_fade", u.x, u.z, 0.75, u.id, focus(u.id));
          if (u?.kind === "champion" && u.champion === "wick" && e.status === "block" && e.reason === "expired" && !this.unseen(state, u))
            this.sound("seal_cool", u.x, u.z, 0.7, u.id, focus(u.id));
          // Grakk's shield is down and what it stopped stands round him: the metal rings once.
          if (u?.kind === "champion" && u.champion === "grakk" && e.status === "block" && statusOf(u, "shield")?.slot === "q" && !this.unseen(state, u))
            this.sound("shield_punish", u.x, u.z, 0.9, u.id, focus(u.id));
          if (u && e.status === "tied" && e.reason === "snapped" && !this.unseen(state, u))
            this.sound("cable_snap", u.x, u.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "status": {
          const u = unit(e.unit);
          if (!u) break;
          // A status on a champion the viewer does not see must not give away where it is (the veil's own cloud does, on purpose).
          if (e.status !== "veil" && this.unseen(state, u)) break;
          // The word itself ("ROOT", "MUTE") is the tag over the health bar (statusTags.ts), with its countdown.
          if (u.kind === "champion" && (e.status === "haste" || e.status === "empowered" || e.status === "surge"))
            this.combatLight.support("buff", u.id, u.x, u.z);
          if (e.status === "doom") this.sound("hex_lit", u.x, u.z, 0.85, u.id, focus(e.source));
          if (e.status === "stun") this.sound(slammed.has(u.id) ? "stun_wall" : "stun", u.x, u.z, 0.8, undefined, focus(e.unit));
          // A brace drawn in code (Stoneskin) raises its own slabs, from the next frame on.
          if (e.status === "brace" && !(u.kind === "champion" && u.brace && codeOn(abilityOf(u, u.brace.slot)?.vfx?.code, "brace"))) {
            fx.wave(u.x, u.z, 1.6, 0xcfd6c2, 0.3, true);
            p.emit(u.x, 1, u.z, { n: 26, spd: 2.5, up: 0.4, col: STONE[0], col2: STONE[1], life: 0.5, size: 0.45, drag: 3, jit: 0.5 });
          }
          if (e.status === "veil") {
            // Broth steam: a thick cloud where the veil began. It stays visible, so the enemy knows where it started.
            p.emit(u.x, 0.6, u.z, { n: 60, spd: 2.2, vy: 1.4, col: rgb("#fff4f6"), col2: rgb("#c9a7b4"), life: 1.6, size: 1.1, drag: 2.5, jit: 1.2 });
            fx.disc(u.x, u.z, 2, 0xffe3ec, 1.2, 0.35);
          }
          if (e.status === "hover") {
            fx.wave(u.x, u.z, 1.4, 0xb9a4ff, 0.35);
            p.emit(u.x, 0.3, u.z, { n: 24, spd: 1.5, vy: 2.5, col: rgb("#e6dcff"), col2: rgb("#5b3fb3"), life: 0.6, size: 0.4, jit: 0.6 });
          }
          break;
        }
        case "discShare": {
          // The disc takes its share of a blow: a soft tick, not for the drops of a burn.
          const disc = unit(e.unit);
          if (e.amount < DISC_SHARE_HEARD || disc?.kind !== "companion" || this.unseen(state, disc)) break;
          this.sound("disc_cost", e.x, e.z, 0.6, disc.owner, focus(disc.id));
          break;
        }
        case "heal": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          const healer = unit(e.source);
          if (healer?.kind === "champion" && healer.champion === "solara" && e.amount > 0)
            this.sound("sun_heal", e.x, e.z, 1, healer.id, focus(healer.id));
          if (u.kind === "champion") this.combatLight.heal(u.id, e.x, e.z, e.amount, u.hp - e.amount <= 0.25 * u.maxHp);
          overlay.floatHeal(e.x + rand(-0.3, 0.3), 2.5, e.z, e.amount, "#9dff9a");
          break;
        }
        case "buff": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          const a = abilityById(e.abilityId);
          const color = a ? parseInt(a.color.slice(1), 16) : GOLD;
          // The fire sound already played on abilityFire. The buff's own effect around its caster, or a wave; a buff
          // the cursor put on one friend (BuffAbility.target) shows on that friend.
          const on = e.target !== undefined ? unit(e.target) : undefined;
          const bx = on?.x ?? e.x;
          const bz = on?.z ?? e.z;
          if (!this.spine.play(a?.vfx?.fire, this.camera, bx, bz, 1, 0)) fx.wave(bx, bz, Math.max(1.4, e.radius), color, 0.35);
          break;
        }
        case "counterBroken": {
          // A directed shove broke the counter: its shell goes out, and the blow lands as it was.
          const u = unit(e.unit);
          if (!u) break;
          this.champs.get(u.id)?.counterBroken();
          // Every counter's own crack (the same for all), in place of its held sound.
          this.endCounterSound(u.id);
          this.sound("counter_break", u.x, u.z, 1, undefined, focus(u.id));
          if (!this.unseen(state, u)) overlay.floatText(u.x, 2.8, u.z, t("Broken!"), STATUSES.counter.color, true);
          break;
        }
        case "unveil": {
          const u = unit(e.unit);
          // Out of sight behind a wall the veil can end unseen: the puff must not show where.
          if (u && !this.unseen(state, u)) p.emit(u.x, 1, u.z, { n: 18, spd: 2, vy: 1, col: rgb("#fff4f6"), col2: rgb("#c9a7b4"), life: 0.5, size: 0.6, drag: 3, jit: 0.6 });
          break;
        }
        case "counter": {
          const u = unit(e.unit);
          if (!u) break;
          this.endCounterSound(u.id);
          if (this.unseen(state, u)) break;
          this.champs.get(u.id)?.counterAnswered();
          overlay.floatText(u.x, 2.8, u.z, t("Countered!"), "#ffe066", true);
          // The stance's own answer, turned to whoever struck it; or a burst of gold.
          const stance = u.kind === "champion" ? Object.values(getChampion(u.champion).abilities).find((a) => a.kind === "counter") : undefined;
          const by = unit(e.attacker);
          const cdx = by ? by.x - u.x : 1;
          const cdz = by ? by.z - u.z : 0;
          const cd = Math.hypot(cdx, cdz) || 1;
          if (by && !this.unseen(state, by)) this.combatLight.counter(u.x, u.z, Math.atan2(cdx, cdz));
          if (!this.spine.play(stance?.vfx?.hit, this.camera, u.x, u.z, cdx / cd, cdz / cd)) {
            p.emit(u.x, 1.1, u.z, { n: 17, spd: 7, up: 0.5, col: GOLDEN[0], col2: GOLDEN[1], life: 0.5, size: 0.45, drag: 3 });
            fx.wave(u.x, u.z, 2.6, GOLD, 0.3, true);
            fx.disc(u.x, u.z, 1.6, GOLD, 0.25, 0.5);
          }
          this.sound("counter_trigger", u.x, u.z, 1, undefined, focus(u.id));
          break;
        }
        case "slam": {
          slammed.add(e.unit);
          fx.colosseum.slam(e.x, e.z);
          const victim = unit(e.unit);
          if (victim) this.champs.get(e.unit)?.react("wall", victim.x - e.x, victim.z - e.z);
          const kind = e.into.kind === "wall" ? "rim" : e.into.kind === "obstacle" ? state.obstacles.find((o) => o.id === e.into.id)?.kind : undefined;
          const cover = e.into.kind === "unit" ? unit(e.into.id) : undefined;
          const anchor = cover?.kind === "companion" && cover.def === "anchor";
          const iron = kind === "spikes" || kind === "stake";
          if (!claimed && victim && (!this.fogOn(state) || seenBy(state, me, victim))) {
            const flash = this.beginImpact(e.x, e.z, victim.x - e.x, victim.z - e.z, true);
            slamBurst(fx.kit, e.x, e.z, victim.x - e.x, victim.z - e.z, impactSurface(lookOf(state), kind), flash);
          } else if (claimed) {
            fx.wave(e.x, e.z, 1.7, 0xffd28a, 0.3, true);
          }
          this.shakeAt(e.x, e.z, 0.5 + 0.08 * e.stacks);
          overlay.floatText(e.x, 3, e.z, t("Wall slam!"), "#ffd28a", true);
          this.sound(anchor ? "anchor_clang" : iron ? "iron_contact" : "wall_contact", e.x, e.z, 1, e.unit, focus(e.unit));
          quillsDriven(fx, p, e.x, e.z, e.stacks, focus(e.unit));
          break;
        }
        case "stakeDrive":
          // Driven into the stone: a ring of dust and chips thrown out low round its foot, cracks in the floor, a thud.
          p.emit(e.x, 0.15, e.z, { n: 34, spd: 3.4, up: 0.5, col: DUST[0], col2: DUST[1], life: 0.6, size: 0.5, drag: 2.5, grav: 4, jit: 0.5 });
          p.emit(e.x, 0.2, e.z, { n: 12, spd: 4, up: 1.1, col: STONE[0], col2: STONE[1], life: 0.5, size: 0.22, grav: 9, jit: 0.3 });
          fx.wave(e.x, e.z, 1.6, 0xd9b48a, 0.35, true);
          fx.scorch(e.x, e.z, 0.75, 2.5);
          this.shakeAt(e.x, e.z, 0.2);
          this.sound("web_plant", e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        case "bump": {
          const victim = unit(e.unit);
          if (victim) this.champs.get(e.unit)?.react("wood", victim.x - e.x, victim.z - e.z);
          if (victim && (!this.fogOn(state) || seenBy(state, me, victim))) {
            const flash = this.beginImpact(e.x, e.z, victim.x - e.x, victim.z - e.z, false);
            bumpBurst(fx.kit, e.x, e.z, victim.x - e.x, victim.z - e.z, flash);
          }
          this.shakeAt(e.x, e.z, 0.18);
          this.sound("wood_contact", e.x, e.z, 1, e.unit, focus(e.unit));
          // Hystrix's quills are driven in by wood too.
          quillsDriven(fx, p, e.x, e.z, e.stacks, focus(e.unit));
          break;
        }
        case "blink": {
          const u = unit(e.unit);
          const col = this.palette(u, state);
          const hex = u?.kind === "champion" ? getChampion(u.champion).color : 0xff7a2b;
          const a = u?.kind === "champion" ? Object.values(getChampion(u.champion).abilities).find((x) => x.kind === "blink") : undefined;
          if (a?.kind === "blink" && a.spotlight) break; // Both ends are drawn by their zones.
          const jx = e.toX - e.fromX;
          const jz = e.toZ - e.fromZ;
          const jd = Math.hypot(jx, jz) || 1;
          const puff = (x: number, z: number) => p.emit(x, 1, z, { n: 30, spd: 3, up: 0.6, vy: 0.5, col: col[0], col2: col[1], life: 0.45, size: 0.5, drag: 2, jit: 0.7 });
          // Fog of war: each end is drawn only where the viewer sees it, as the champion would be (a veil hides both);
          // the braid between them only when both are seen, or it would point into the fog.
          const seenFrom = !this.fogOn(state) || !u || u.team === this.viewerTeam || (!veiledFrom(state, this.viewerTeam, u) && pointVisibleTo(state, this.viewerTeam, { x: e.fromX, z: e.fromZ }));
          const seenTo = !u || !this.unseen(state, u);
          // Each end has its own effect: where the champion left, and where it arrives.
          if (seenFrom && !this.spine.play(a?.vfx?.fire, this.camera, e.fromX, e.fromZ, jx / jd, jz / jd)) {
            puff(e.fromX, e.fromZ);
            fx.wave(e.fromX, e.fromZ, 1.2, hex, 0.25);
          }
          if (seenTo && !this.spine.play(a?.vfx?.hit, this.camera, e.toX, e.toZ, jx / jd, jz / jd)) {
            puff(e.toX, e.toZ);
            fx.wave(e.toX, e.toZ, 1.8, hex, 0.32, true);
          }
          // A hybrid: the code effect it names is drawn along the jump, beside the Spine flashes at its ends.
          if (seenFrom && seenTo && codeOn(a?.vfx?.code, "blink")) {
            fx.blinkTrail.play(e.fromX, e.fromZ, e.toX, e.toZ, col);
          }
          if (e.swapped && (seenFrom || seenTo)) {
            this.sound(e.abilityId === "efua.shroud" ? "mask_swap" : "pleat_return", seenTo ? e.toX : e.fromX, seenTo ? e.toZ : e.fromZ, 0.75, e.unit, focus(e.unit));
          }
          break;
        }
        case "leapLand": {
          const a = abilityById(e.abilityId);
          // A landing that hurts nobody (Trill's Flutter) comes down softly: a ring, no blast, no scorch, no shake.
          if (a?.kind === "leap" && a.landing.onHit.damage <= 0) {
            fx.wave(e.x, e.z, e.radius, a.color, 0.35);
            p.emit(e.x, 0.3, e.z, { n: 12, spd: 2.2, up: 0.6, col: DUST[0], col2: DUST[1], life: 0.35, size: 0.4, jit: 0.4 });
            this.sound(a.sfx?.hit, e.x, e.z, 1, e.unit, focus(e.unit));
            break;
          }
          if (!claimed && !surfaceAt(state, e.x, e.z).depth) {
            groundCrack(fx.kit, e.x, e.z, Math.min(1.65, e.radius * 0.6), "ring");
          }
          if (!this.spine.play(a?.vfx?.hit, this.camera, e.x, e.z, 1, 0)) fx.boom(e.x, e.z, e.radius, this.palette(unit(e.unit), state), a?.color ?? GOLD);
          this.sound(a?.sfx?.hit, e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "nova": {
          const a = abilityById(e.abilityId);
          const col = this.palette(unit(e.unit), state);
          // A blast drawn by a code effect: a ring of flames rushing out (Flame Shield, the blast Flash Fire arrives in).
          if (codeOn(a?.vfx?.code, "nova")) flameNova(fx.kit, e.x, e.z, e.radius, col);
          // A brace's burst drawn in code (Stoneskin): its slabs fly out.
          else if (a?.kind === "brace" && codeOn(a.vfx?.code, "brace")) fx.stoneskin.burst(e.unit, e.x, e.z, e.radius, col, this.hexOf(unit(e.unit), state, a.color));
          // A blast a blink arrives in has no Spine effect of its own: its `fire` is the puff where the blink left from.
          else if (!this.spine.play(a?.kind === "blink" ? undefined : a?.vfx?.fire, this.camera, e.x, e.z, 1, 0)) {
            fx.wave(e.x, e.z, e.radius, a?.color ?? 0xff7a2b, 0.38, true);
            fx.disc(e.x, e.z, e.radius, a?.color ?? 0xff7a2b, 0.32, 0.5);
            p.emit(e.x, 1, e.z, { n: 50, spd: 8, col: col[0], col2: col[1], life: 0.5, size: 0.52, drag: 3 });
          }
          // A brace bursts a second after it was raised: its sound belongs here, not to the key press.
          // So does the blast a blink arrives in.
          // A full Vigil emits a finale nova. A cancellation also emits channelEnd, but never this event.
          if (a?.kind === "brace" || a?.kind === "blink" || (a?.kind === "channel" && a.finale))
            this.sound(a.sfx?.hit, e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "smash": {
          // A blow into the ground: the circle it landed on, dust thrown up from it, a thud.
          const a = abilityById(e.abilityId);
          if (e.empowered) {
            const caster = unit(e.unit);
            if (caster?.kind === "champion" && !this.unseen(state, caster)) {
              const look = combatLook(caster.champion);
              if (look) this.combatLight.power(e.x, e.z, Math.atan2(e.x - caster.x, e.z - caster.z), look);
            }
          }
          if (codeOn(a?.vfx?.code, "smash")) {
            // A charged blow closes stone round the feet of each foe it rooted, for as long as the root holds.
            const caster = unit(e.unit);
            const root = e.empowered && a?.kind === "smash" ? a.empoweredOnHit?.status?.find((s) => s.id === "root") : undefined;
            const rooted = root && caster ? state.units.filter((o) => o.team !== caster.team && onField(o) && hasStatus(o, "root") && Math.hypot(o.x - e.x, o.z - e.z) <= e.radius + o.radius) : [];
            fx.maul.play(e.x, e.z, e.radius, this.palette(caster, state), this.hexOf(caster, state, a?.color ?? 0x8fc46b), e.empowered, rooted, root?.duration ?? 0, state);
          }
          else {
            fx.disc(e.x, e.z, e.radius, a?.color ?? 0x8fc46b, 0.26, 0.5);
            fx.wave(e.x, e.z, e.radius, a?.color ?? 0x8fc46b, 0.3);
            p.emit(e.x, 0.2, e.z, { n: 18, spd: 3.2, up: 1.2, col: DUST[0], col2: DUST[1], life: 0.5, size: 0.48, grav: 6, jit: e.radius * 0.6 });
          }
          const ground = (e.empowered && a?.sfx?.chargedGround) || a?.sfx?.ground;
          this.sound(ground ?? "ground_slam", e.x, e.z, ground ? 1 : 0.45, e.unit, focus(e.unit));
          break;
        }
        case "channelTick": {
          const a = abilityById(e.abilityId);
          if (!this.spine.play(a?.vfx?.tick, this.camera, e.x, e.z, 1, 0)) fx.disc(e.x, e.z, e.radius, a?.color ?? GOLD, 0.2, 0.22);
          this.sound(a?.sfx?.tick, e.x, e.z, 0.7, e.unit, focus(e.unit));
          break;
        }
        case "channelEnd": {
          // The spin stops: its blades fly apart.
          const u = unit(e.unit);
          if (u?.kind !== "champion") break;
          const a = Object.values(getChampion(u.champion).abilities).find((x) => x.kind === "channel");
          this.spine.play(a?.vfx?.end, this.camera, u.x, u.z, 1, 0);
          break;
        }
        case "death": {
          const u = unit(e.unit);
          if (!u) break;
          const look = u.kind === "champion" ? combatLook(u.champion) : undefined;
          if (!this.fogOn(state) || seenBy(state, me, u)) {
            if (look) this.combatLight.spray(u.x, u.z, u.face, look, true);
            fx.wave(u.x, u.z, 2.35, look?.tint ?? teamHex(u.team), 0.42, true);
          }
          this.sound("death", u.x, u.z, 1, undefined, focus(u.id));
          // The viewer's own kill has a sound of its own: in a team fight, who did it is worth hearing.
          if (u.kind === "champion" && this.lastHit.get(u.id)?.from === me.id) this.sound("killing_blow", u.x, u.z);
          this.shakeAt(u.x, u.z, 0.3);
          // The blow that just landed throws the body. Without one (burn, zone, rift, or a hit from a while ago
          // followed by damage over time) it crumples.
          // The body also goes on the way it was moving (cut down at a run, or slammed into spikes by a shove).
          const impulse = impulseFor(this.lastHit.get(u.id), state.tick / rules.tickRate, this.motion.get(u.id));
          this.lastHit.delete(u.id);
          const at = { x: u.x, z: u.z, face: u.face };
          this.deaths.set(u.id, { impulse, at });
          this.champs.get(u.id)?.startRagdoll(this.scene, impulse, this.ragdollWorld, at);
          break;
        }
        case "respawn": {
          const u = unit(e.unit);
          if (u) fx.wave(u.x, u.z, 1.6, teamHex(u.team), 0.35);
          break;
        }
        case "companionDeath": {
          const c = unit(e.unit);
          if (!c) break;
          const col = this.palette(c, state);
          p.emit(c.x, this.pets.get(c.id)?.centerHeight ?? 1, c.z, { n: 44, spd: 5, up: 0.8, col: col[0], col2: [0.3, 0.1, 0.05], life: 0.7, size: 0.45, drag: 2, grav: 3, jit: 0.4 });
          this.sound("companion_death", c.x, c.z, 1, undefined, focus(c.id));
          const own = c.kind === "companion" && c.owner === me.id;
          const wait = c.kind === "companion" ? c.respawn : 0;
          this.cb.message(!own ? (c.team === me.team ? t("Ally companion down") : t("Enemy companion down"))
            : wait > 0 ? t("Your companion is back in {{n}} s", { n: Math.ceil(wait) }) : t("Your companion is down"), 1.4);
          break;
        }
        case "companionSummon": {
          const c = unit(e.unit);
          // (A double steps out beside its champion without a flourish: which of the two came second is not marked.)
          if (!c || this.doubles.has(c.id)) break;
          if (c.kind !== "companion" || !fx0.seenAt?.(state, c.id, e.x, e.z)) break;
          const owner = unit(c.owner);
          if (this.rollsInCode(c, state)) fx.boulder.summon(e.x, e.z, this.palette(c, state), this.hexOf(c, state, 0x8fc46b));
          else if (!claimed && owner?.kind === "champion")
            flourish(fx0.kit, owner.champion, e.x, 0.14, e.z, 1.65, c.face, 0.4, false, this.reducedMotion, teamHex(c.team));
          break;
        }
        case "companionLeave": {
          const c = unit(e.unit);
          if (!c) break;
          const owner = c.kind === "companion" ? unit(c.owner) : undefined;
          if (owner?.kind === "champion" && !this.hidden.has(c.id)) {
            // (A link that snapped is heard, whatever the kit plays when its companion is called back.)
            if (e.snapped) this.sound("thread_snap", e.x, e.z, 1, owner.id, focus(owner.id));
            else this.sound(getChampion(owner.champion).abilities.companion?.sfx?.recall, e.x, e.z, 1, owner.id, focus(owner.id));
          }
          if (this.doubles.has(c.id)) {
            // A double whose time is up comes apart like one that was hit, quietly.
            if (!this.hidden.has(c.id)) this.popDouble(fx, p, e.x, e.z, 0.5, focus(c.id));
            break;
          }
          if (!claimed && owner?.kind === "champion" && fx0.seenAt?.(state, c.id, e.x, e.z))
            flourish(fx0.kit, owner.champion, e.x, 0.38, e.z, 1.45, c.face, 0.32, true, this.reducedMotion);
          break;
        }
        case "companionBounce":
          this.pets.get(e.unit)?.knock();
          if (this.rollsInCode(unit(e.unit), state)) fx.boulder.bounce(e.x, e.z, this.palette(unit(e.unit), state), this.hexOf(unit(e.unit), state, 0x8fc46b));
          else p.emit(e.x, 0.6, e.z, { n: 16, spd: 3.5, up: 0.6, col: DUST[0], col2: DUST[1], life: 0.4, size: 0.45, jit: 0.4 });
          this.sound("crate_bump", e.x, e.z, 0.9, undefined, focus(e.unit));
          break;
        case "companionCover": {
          // Curled up at its post.
          fx.wave(e.x, e.z, 1.2, 0xf4f0dc, 0.3, true);
          p.emit(e.x, 0.4, e.z, { n: 14, spd: 2.5, up: 0.5, col: DUST[0], col2: DUST[1], life: 0.4, size: 0.4, jit: 0.4 });
          const c = unit(e.unit);
          const owner = c?.kind === "companion" ? unit(c.owner) : undefined;
          if (owner?.kind === "champion" && owner.champion === "grakk") {
            if (c && !this.unseen(state, c)) this.sound("standard_plant", e.x, e.z, 1, owner.id, focus(owner.id));
          } else if (c?.kind === "companion" && (c.def === "kimchiJar" || c.def === "hoglet" || c.def === "shuttle")) {
            const cue = c.def === "kimchiJar" ? "jar_land" : c.def === "hoglet" ? "spine_roll" : "silk_pin";
            if (!this.fogOn(state) || c.team === this.viewerTeam || pointVisibleTo(state, this.viewerTeam, e))
              this.sound(cue, e.x, e.z, 0.8, c.owner, focus(c.owner));
          } else this.sound("crate_bump", e.x, e.z, 0.6, undefined, focus(e.unit));
          break;
        }
        case "companionPush": {
          // Knocked on by its owner: sparks where the blow met it, dust kicked back.
          this.pets.get(e.unit)?.knock();
          p.emit(e.x, 0.8, e.z, { n: 22, spd: 4.5, dx: e.dx, dz: e.dz, cone: 0.5, col: SPARK[0], col2: SPARK[1], life: 0.35, size: 0.42 });
          p.emit(e.x, 0.3, e.z, { n: 12, spd: 2.5, up: 0.8, col: DUST[0], col2: DUST[1], life: 0.45, size: 0.45, jit: 0.4 });
          this.sound("stone_break", e.x, e.z, 0.6, undefined, focus(e.unit));
          break;
        }
        case "companionWell": {
          const c = unit(e.unit);
          const col = this.palette(c, state);
          fx.wave(e.x, e.z, e.radius, 0xb9a4ff, 0.5, true);
          p.emit(e.x, 1.8, e.z, { n: 40, spd: 5, col: col[0], col2: col[1], life: 0.5, size: 0.45, drag: 3 });
          this.sound("moon_well", e.x, e.z, 0.8, e.unit, focus(e.unit));
          break;
        }
        case "companionWhistle": {
          // Locate the whistle at the caller. The new destination is private.
          const c = unit(e.unit);
          const u = c?.kind === "companion" ? unit(c.owner) : undefined;
          const soundId = c?.kind === "companion" && c.def === "spirit" ? "mask_pull" : "hunt_redirect";
          if (u && !this.unseen(state, u)) this.sound(soundId, u.x, u.z, 1, u.id, focus(u.id));
          break;
        }
        case "streak": {
          const t = unit(e.target);
          if (t && !this.unseen(state, t)) this.sound("hunt_mark", e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "bleedStep": {
          const u = unit(e.unit);
          if (u && !this.unseen(state, u)) this.sound("hunt_bleed", u.x, u.z, 0.75, u.id, focus(u.id));
          break;
        }
        case "trapSet":
          this.trapOwners.set(e.id, e.owner);
          break;
        case "trapEnd":
          if (e.sprung && (!this.fogOn(state) || pointVisibleTo(state, this.viewerTeam, e)))
            this.sound(abilityById(e.abilityId)?.sfx?.hit, e.x, e.z, 1, undefined, focus(this.trapOwners.get(e.id)));
          this.trapOwners.delete(e.id);
          break;
        case "companionCommand": {
          const c = unit(e.unit);
          // (Where a double is headed is its own team's to know.)
          if (claimed || c?.kind !== "companion" || (this.doubles.has(c.id) && c.team !== this.viewerTeam)) break;
          const owner = unit(c.owner);
          if (owner?.kind === "champion" && fx0.seenAt?.(state, c.id, e.x, e.z))
            flourish(fx0.kit, owner.champion, e.x, 0.095, e.z, 1.16, Math.atan2(e.x - c.x, e.z - c.z), 0.36, true, this.reducedMotion, teamHex(c.team));
          break;
        }
        case "doublePop": {
          // A double was hit (or spent by a fake-out): a burst of feathers where it stood. No number: it had no health.
          if (this.hidden.has(e.unit)) break;
          this.popDouble(fx, p, e.x, e.z, 1, focus(e.unit));
          const c = unit(e.unit);
          if (c && e.by >= 0) overlay.floatText(e.x, 2.6, e.z, t("pop"), c.team === this.viewerTeam ? "#ff9d8f" : "#ffe2b8");
          break;
        }
        case "doublePlace": {
          // One more of him, standing: his own team sees it come (a ghost steps out); the other team sees him.
          const c = unit(e.unit);
          if (c && c.team === this.viewerTeam) fx.wave(e.x, e.z, 1.1, ALLY, 0.3);
          break;
        }
        case "swap": {
          // Two that look alike trade places: his own team sees the trade, the other sees nothing happen.
          const u = unit(e.unit);
          if (!u || u.team !== this.viewerTeam) break;
          fx.wave(e.x, e.z, 1.2, ALLY, 0.25);
          fx.wave(e.toX, e.toZ, 1.6, ALLY, 0.3, true);
          p.emit(e.toX, 1, e.toZ, { n: 16, spd: 2.5, up: 0.6, col: FEATHERS[0], col2: FEATHERS[1], life: 0.4, size: 0.4, jit: 0.5 });
          break;
        }
        case "fakeOut": {
          // The one that was hit pops (with a double out, its own pop says so); he stands somewhere else.
          const u = unit(e.unit);
          if (!u) break;
          if (e.double < 0) this.popDouble(fx, p, e.x, e.z, 1, focus(e.unit));
          this.endCounterSound(u.id);
          this.sound(abilityById(e.abilityId)?.sfx?.hit, e.x, e.z, 1, e.unit, focus(e.unit));
          if (u.team === this.viewerTeam) overlay.floatText(e.toX, 2.9, e.toZ, t("Fake out!"), "#e9eef5", true);
          break;
        }
        case "mirrors": {
          // The hall: its ring flashes once, and every one of them steps out in the same puff.
          const a = abilityById(e.abilityId);
          fx.wave(e.x, e.z, e.radius, a?.color ?? 0xe9eef5, 0.5, true);
          for (const id of e.units) {
            const c = unit(id);
            if (!c || this.hidden.has(id)) continue;
            p.emit(c.x, 1, c.z, { n: 14, spd: 2.5, up: 0.6, col: FEATHERS[0], col2: FEATHERS[1], life: 0.4, size: 0.4, jit: 0.5 });
          }
          break;
        }
        case "companionArmed": {
          // A mine wakes: a tick, and a ring out to how far it will reach.
          const c = unit(e.unit);
          fx.wave(e.x, e.z, e.acquireRadius, c ? teamHex(c.team) : 0xffffff, 0.3);
          this.sound("countdown_tick", e.x, e.z, 0.7, undefined, focus(e.unit));
          break;
        }
        case "companionChase": {
          const c = unit(e.unit);
          if (!c) break;
          p.emit(c.x, 0.9, c.z, { n: 10, spd: 2.5, vy: 2, col: SPARK[0], col2: SPARK[1], life: 0.3, size: 0.3 });
          this.sound("countdown_tick", c.x, c.z, 1, undefined, focus(c.id));
          break;
        }
        case "swallow": {
          // A mouth took something in: a gulp of motes drawn in to it, in its champion's colours.
          const u = unit(e.unit);
          if (!u || u.kind !== "champion" || this.unseen(state, u)) break;
          const c = getChampion(u.champion);
          p.emit(u.x, 1.3, u.z, { n: e.what === "gulp" ? 40 : 16, spd: 3, vy: 0.5, col: rgb(c.particles[0]), col2: rgb(c.particles[1]), life: 0.35, size: 0.3, jit: 0.4 });
          const cue = e.what === "shots" ? "gulp_shot" : e.what === "gulp" ? "gulp_chomp" : e.what === "crate" || e.what === "orb" ? "gulp_crate" : "gulp_carry";
          this.sound(cue, u.x, u.z, 1, u.id, focus(u.id));
          break;
        }
        case "spit": {
          // ...and let it out: spat along the aim, or dropped, coughed up or left where its champion stands.
          const u = unit(e.unit);
          if (!u || u.kind !== "champion" || this.unseen(state, u)) break;
          const c = getChampion(u.champion);
          p.emit(e.x, 1.2, e.z, { n: e.what === "gulp" ? 36 : 14, spd: e.how === "spit" ? 5 : 2, vy: 0.8, col: rgb(c.particles[0]), col2: rgb(c.particles[1]), life: 0.4, size: 0.32, jit: 0.3 });
          if (e.how === "out") break;
          const cue = e.how === "cough" ? "gulp_cough" : e.how === "drop" ? "gulp_drop" : e.what === "shots" ? "gulp_spray" : "gulp_eject";
          this.sound(cue, e.x, e.z, 1, u.id, focus(u.id));
          break;
        }
        case "shieldBlock": {
          // A raised shield stopped a hit: sparks off its face, toward whoever struck it.
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          const by = unit(e.attacker);
          const bdx = by ? by.x - u.x : Math.sin(u.face);
          const bdz = by ? by.z - u.z : Math.cos(u.face);
          const bd = Math.hypot(bdx, bdz) || 1;
          this.combatLight.block(u.id, u.x, u.z, Math.atan2(bdx, bdz), u.radius);
          const sx = u.x + (bdx / bd) * 0.9;
          const sz = u.z + (bdz / bd) * 0.9;
          p.emit(sx, 1.2, sz, { n: e.blow ? 26 : 12, spd: 5, dx: bdx / bd, dz: bdz / bd, cone: 0.6, col: GOLDEN[0], col2: GOLDEN[1], life: 0.3, size: 0.3, drag: 3 });
          if (e.blow) overlay.floatText(u.x, 2.8, u.z, t("Blocked!"), "#ffe066", true);
          if (u.kind === "champion" && u.champion === "grakk") {
            this.champs.get(u.id)?.react("guard", -bdx, -bdz);
            this.sound("shield_stop", sx, sz, e.blow ? 1 : 0.75, u.id, focus(u.id));
          } else if (u.kind === "champion" && u.champion === "wick") {
            this.champs.get(u.id)?.react("guard", -bdx, -bdz);
            this.sound(getChampion(u.champion).abilities.q?.sfx?.hit, sx, sz, 0.9, u.id, focus(u.id));
          } else this.sound(e.blow ? "counter_trigger" : "shield_bash", u.x, u.z, e.blow ? 1 : 0.6, undefined, focus(u.id));
          break;
        }
        case "mawBlock": {
          // An open mouth swallowed a blow: a ring on it, as a parry that caught one.
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          fx.wave(u.x, u.z, 1.4, 0xaeeaff, 0.25);
          this.sound("gulp_chomp", u.x, u.z, 0.8, u.id, focus(u.id));
          break;
        }
        case "puff": {
          // Moth dust where Phalena blinked from: a grey cloud that hangs a moment, foxfire motes in it. Always drawn, like
          // the veil's cloud: it says where she left from, not where she went (she may be in the fog by now).
          p.emit(e.x, 0.8, e.z, { n: 50, spd: 2.4, vy: 0.8, col: rgb("#d8d5cc"), col2: rgb("#4a4843"), life: 1.2, size: 0.9, drag: 2.5, jit: e.radius * 0.6 });
          p.emit(e.x, 1, e.z, { n: 18, spd: 1.5, vy: 0.4, col: rgb("#f2f7b8"), col2: rgb("#8a9a20"), life: 1, size: 0.22, jit: e.radius * 0.7 });
          fx.disc(e.x, e.z, e.radius, 0xd8d5cc, 0.8, 0.3);
          break;
        }
        case "companionFeed": {
          // Dust through the lantern: it flares up. Not where the viewer cannot see it: it would give the lantern away.
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          p.emit(e.x, 1.6, e.z, { n: 12, spd: 2, vy: 0.6, col: rgb("#f2f7b8"), col2: rgb("#d4e35a"), life: 0.4, size: 0.3 });
          break;
        }
        case "companionBlow": {
          // Blown on by a wingbeat: a gust of dust the way it goes.
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          p.emit(e.x, 1.6, e.z, { n: 18, spd: 5, dx: e.dx, dz: e.dz, cone: 0.5, col: rgb("#d8d5cc"), col2: rgb("#4a4843"), life: 0.45, size: 0.4 });
          break;
        }
        case "tone": {
          // A note of a tune landed: its tone, higher with every one in a row. Never where the viewer does not see the target.
          const target = e.target === -1 ? undefined : unit(e.target);
          if (target && this.unseen(state, target)) break;
          this.sound(toneCue(e.hits), e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "melodyEnd": {
          const u = unit(e.unit);
          if (u && !this.unseen(state, u)) this.sound("trill_mute", e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "chord":
          // Over the shot's own voice: one more for each tone it plays.
          for (const cue of chordCues(e.tones)) this.sound(cue, e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        case "chainHit": {
          const target = e.target === -1 ? undefined : unit(e.target);
          if (target && this.unseen(state, target)) break;
          const a = abilityById(e.abilityId);
          const hits = a?.kind === "projectile" ? (a.jump?.chain?.hits ?? 1) : 1;
          this.sound(arpeggioCue(e.hit, hits), e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "shotJump": {
          const to = unit(e.to);
          if (e.ally && to && !this.unseen(state, to))
            this.sound(abilityById(e.abilityId)?.sfx?.allyHit, to.x, to.z, 1, to.id, focus(to.id));
          break;
        }
        case "throughAlly": {
          // Dust through a friend: motes settle on them. Not on a friend the viewer cannot see (fog, a veil).
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          if (e.abilityId) this.sound(abilityById(e.abilityId)?.sfx?.allyHit, e.x, e.z, 1, u.id, focus(u.id));
          p.emit(e.x, 1.4, e.z, { n: 10, spd: 1.2, vy: -0.3, col: rgb("#f2f7b8"), col2: rgb("#7dffa0"), life: 0.6, size: 0.25, jit: 0.4 });
          break;
        }
        case "companionKick":
          // Kicked on: sparks the way it goes, dust where it lay.
          p.emit(e.x, 0.6, e.z, { n: 20, spd: 6, dx: e.dx, dz: e.dz, cone: 0.4, col: SPARK[0], col2: SPARK[1], life: 0.3, size: 0.4 });
          p.emit(e.x, 0.3, e.z, { n: 10, spd: 2.5, up: 0.8, col: DUST[0], col2: DUST[1], life: 0.4, size: 0.45, jit: 0.4 });
          this.sound("crate_bump", e.x, e.z, 0.9);
          break;
        case "companionBlast": {
          // The mine's own blast (its command's effect), or a boom and a spray of fire.
          const c = unit(e.unit);
          const owner = c?.kind === "companion" ? state.units.find((o) => o.kind === "champion" && o.id === c.owner) : undefined;
          const blast = owner?.kind === "champion" ? getChampion(owner.champion).companion?.vfx?.command : undefined;
          if (!this.spine.play(blast, this.camera, e.x, e.z, 1, 0)) {
            fx.boom(e.x, e.z, e.radius, [rgb("#ffe9a8"), rgb("#c0582b")], 0xffb347);
            p.emit(e.x, 0.6, e.z, { n: 60, spd: 9, up: 1, vy: 2.5, col: rgb("#ffd36b"), col2: rgb("#4a2a12"), life: 0.8, size: 0.6, drag: 1.5, grav: 6, jit: 1 });
          }
          // Springs and cogs, thrown up and falling back: what a Spine effect laid on the floor cannot do.
          p.emit(e.x, 0.6, e.z, { n: 14, spd: 6, up: 1.4, vy: 4, col: rgb("#d9b358"), col2: rgb("#2f9d7a"), life: 1, size: 0.28, grav: 9, jit: 0.6 });
          this.shakeAt(e.x, e.z, 0.6);
          this.sound("fire_explosion", e.x, e.z, 0.85, undefined, focus(e.unit));
          break;
        }
        case "companionSpirit": {
          if (e.host < 0) break;
          const host = unit(e.host);
          const c = unit(e.unit);
          if (!host || c?.kind !== "companion" || this.unseen(state, host)) break;
          this.sound(host.team === c.team ? "mask_ally" : "mask_foe", host.x, host.z, host.team === c.team ? 0.65 : 0.75, c.owner, focus(c.owner));
          break;
        }
        case "companionAttack": {
          const c = unit(e.unit);
          if (c?.kind === "companion" && c.def === "spirit") {
            this.pets.get(e.unit)?.attack(e.heavy);
            if (!this.fogOn(state) || c.team === this.viewerTeam || pointVisibleTo(state, this.viewerTeam, e)) {
              this.sound("mask_strike", e.x, e.z, 0.9, c.owner, focus(c.owner));
              this.sound("heavy_hit", e.x, e.z, 0.7, c.owner, focus(c.owner));
            }
            break;
          }
          if (c?.kind === "companion" && c.def === "anchor") {
            this.pets.get(e.unit)?.attack(e.heavy);
            if (!this.fogOn(state) || c.team === this.viewerTeam || pointVisibleTo(state, this.viewerTeam, e))
              this.sound("anchor_clang", e.x, e.z, 1, c.owner, focus(c.owner));
            break;
          }
          const hound = c?.kind === "companion" && c.def === "hound";
          if (hound && (!this.fogOn(state) || c.team === this.viewerTeam || pointVisibleTo(state, this.viewerTeam, e)))
            this.sound(e.heavy ? "hunt_pounce" : "hound_bite", e.x, e.z, e.heavy ? 1 : 0.6, c.id, focus(c.id));
          const view = this.pets.get(e.unit);
          if (!c || !view) break;
          view.attack(e.heavy);
          if (this.rollsInCode(c, state)) {
            fx.boulder.bounce(e.x, e.z, this.palette(c, state), this.hexOf(c, state, 0x8fc46b));
            this.sound("stone_hit", e.x, e.z, e.heavy ? 1 : 0.6, c.id, focus(c.id));
          } else if (c.kind === "companion" && c.def === "wisp") {
            if (!claimed && fx0.seenAt?.(state, c.id, e.x, e.z))
              flourish(fx0.kit, "pyra", e.x, 1.8, e.z, .72, c.face, .23, false, this.reducedMotion);
            this.sound("wisp_shot", c.x, c.z, 1, undefined, focus(c.id));
          } else {
            // The companion's own bite or pounce effect, along its lunge; or sparks.
            const owner = c.kind === "companion" ? state.units.find((o) => o.kind === "champion" && o.id === c.owner) : undefined;
            const vfx = owner?.kind === "champion" ? getChampion(owner.champion).companion?.vfx : undefined;
            const bdx = e.x - c.x;
            const bdz = e.z - c.z;
            const bd = Math.hypot(bdx, bdz);
            if (!(bd > 0 && this.spine.play(e.heavy ? vfx?.command : vfx?.attack, this.camera, e.x, e.z, bdx / bd, bdz / bd))) {
              p.emit(e.x, 1, e.z, { n: e.heavy ? 24 : 10, spd: e.heavy ? 4 : 2.5, col: SPARK[0], col2: SPARK[1], life: 0.35, size: e.heavy ? 0.45 : 0.32, jit: 0.3 });
              if (e.heavy) fx.wave(e.x, e.z, 1.4, 0xffffff, 0.28, true);
            }
            if (!hound) this.sound("hound_bite", e.x, e.z, e.heavy ? 1 : 0.6, c.id, focus(c.id));
          }
          break;
        }
        case "projectilePierce": {
          // Through and out the other side: a spray of sparks, and the shot flies on.
          // The shot's own hit, smaller, along its flight; or sparks and a small wave.
          const a = e.abilityId ? abilityById(e.abilityId) : undefined;
          const flight = this.flights.get(e.id);
          if (e.obstacle) {
            projectileDebris(p, lookOf(state), e.x, e.z, e.obstacle, flight, true, this.reducedMotion);
          } else if (!(flight && this.spine.play(flight.hit, this.camera, e.x, e.z, flight.dx, flight.dz, { scale: PIERCE_HIT * coreScale(flight.hit, flight.size) }))) {
            p.emit(e.x, 1.1, e.z, { n: 12, spd: 5, up: 0.5, col: SPARK[0], col2: SPARK[1], life: 0.25, size: 0.3 });
            fx.wave(e.x, e.z, 0.8, a?.color ?? 0xffffff, 0.18);
          }
          if (!e.obstacle && !a?.sfx?.championHit) this.sound(a?.sfx?.hit ?? "blade_hit", e.x, e.z, 0.7, e.owner, focus(e.owner));
          break;
        }
        case "companionInteract": {
          const c = unit(e.unit);
          const col = this.palette(c, state);
          if (e.kind === "split") fx.boom(e.x, e.z, 1.3, col, 0xff6a2a);
          else if (e.kind === "nudge") {
            // A bullet off its shell: a ping and a few sparks; the mine skitters on.
            p.emit(e.x, 0.5, e.z, { n: 6, spd: 4, up: 0.8, col: SPARK[0], col2: SPARK[1], life: 0.2, size: 0.26 });
            this.sound("blade_hit", e.x, e.z, 0.5, undefined, focus(e.unit));
          } else if (e.kind === "detonate") {
            // The blast that follows says the rest.
            p.emit(e.x, 0.5, e.z, { n: 10, spd: 5, up: 1, col: SPARK[0], col2: SPARK[1], life: 0.2, size: 0.3 });
          } else {
            fx.wave(e.x, e.z, 1.5, GOLD, 0.3, true);
            p.emit(e.x, 1, e.z, { n: 22, spd: 4, col: col[0], col2: col[1], life: 0.4, size: 0.4 });
            this.sound("hook_hit", e.x, e.z, 1, undefined, focus(e.unit));
          }
          break;
        }
        case "energy": {
          const u = unit(e.unit);
          if (u) overlay.floatText(u.x, 3, u.z, t("+{{n}} energy", { n: e.amount }), "#ffe066");
          break;
        }
        case "obstacleHit": {
          this.world.obstacleHit(e.id);
          const stone = e.kind === "stone" || e.kind === "wall" || e.kind === "concrete";
          if (e.kind === "stake") {
            // Iron struck: a spray of sparks off the shaft, and a clang.
            p.emit(e.x, 1.2, e.z, { n: 10, spd: 4, up: 0.6, col: IRON_SPARK[0], col2: IRON_SPARK[1], life: 0.3, size: 0.18, grav: 6, jit: 0.4 });
            this.sound("shield_block", e.x, e.z, 0.5);
            break;
          }
          const hit = impactSurface(lookOf(state), e.kind);
          p.emit(e.x, e.kind === "stone" || e.kind === "concrete" ? 1.5 : 0.9, e.z, { n: 9, spd: hit.speed * 0.3, up: 0.8, col: hit.hot, col2: hit.cold, life: 0.45, size: 0.35, grav: 6, jit: 1.2 });
          this.sound(stone ? "stone_hit" : "wood_hit", e.x, e.z);
          break;
        }
        case "obstacleVoid":
        case "shardVoid":
        case "essenceVoid":
          // Eaten by the void (zone.ts; a shard at its touch): a few sparks of the void's light where it stood.
          p.emit(e.x, 0.6, e.z, { n: 14, spd: 0.6, vy: 1.2, col: VOID_SPARK[0], col2: VOID_SPARK[1], life: 1.2, size: 0.16, jit: 0.8 });
          break;
        case "obstacleBreak": {
          if (e.kind === "stake") {
            // Broken: iron flakes and splinters of the shaft thrown off its whole height.
            for (const y of [0.4, 1.1, 1.8]) p.emit(e.x, y, e.z, { n: 14, spd: 4, up: 0.7, vy: 1, col: IRON_BITS[0], col2: IRON_BITS[1], life: 0.8, size: 0.3, grav: 9, jit: 0.4 });
            fx.wave(e.x, e.z, 1.6, 0x8c8a86, 0.35, true);
            this.shakeAt(e.x, e.z, 0.2);
            this.sound("stone_break", e.x, e.z, 0.6);
            break;
          }
          if (e.kind === "stone" || e.kind === "wall" || e.kind === "concrete") {
            for (const y of e.kind === "wall" ? [0.5, 1.2] : [0.6, 1.6, 2.8]) {
              p.emit(e.x, y, e.z, { n: 34, spd: 5, up: 0.7, vy: 1, col: STONE[0], col2: STONE[1], life: 1, size: 0.6, grav: 9, drag: 1, jit: 1.6 });
            }
            fx.wave(e.x, e.z, 3, 0xd9b48a, 0.4, true);
            this.shakeAt(e.x, e.z, e.kind === "wall" ? 0.3 : 0.5);
            this.sound("stone_break", e.x, e.z);
            break;
          }
          const crate = e.kind === "crate";
          p.emit(e.x, 0.8, e.z, { n: crate ? 40 : 64, spd: 6, up: 1, vy: 2, col: WOOD[0], col2: WOOD[1], life: 0.9, size: 0.5, grav: 8, drag: 1, jit: crate ? 1 : 3 });
          fx.wave(e.x, e.z, crate ? 1.6 : 2.4, 0xc89050, 0.35, true);
          this.shakeAt(e.x, e.z, crate ? 0.2 : 0.35);
          this.sound("wood_break", e.x, e.z, crate ? 0.7 : 1);
          break;
        }
        case "wallRaise": {
          const o = state.obstacles.find((x) => x.id === e.id);
          const a = o ? abilityById(o.source) : undefined;
          const owner = o ? unit(o.owner) : undefined;
          // A wall drawn in code (Raise Wall): the seam, the cracks at its foot, the dust. A ring's walls come up with the ring's own effect.
          if (o && codeOn(a?.vfx?.code, "wall")) fx.raiseWall.raise(o.id, { x: o.x, z: o.z, ux: Math.cos(o.rot), uz: Math.sin(o.rot), halfWidth: o.halfWidth }, this.palette(owner, state), this.hexOf(owner, state, a?.color ?? 0x8fc46b));
          else if (!codeOn(a?.vfx?.code, "ring")) p.emit(e.x, 0.3, e.z, { n: 30, spd: 3, up: 0.9, col: DUST[0], col2: DUST[1], life: 0.6, size: 0.5, drag: 2, grav: 4, jit: 1.2 });
          break;
        }
        case "wallExpire":
          if (e.kind === "stake") {
            // Its time up, he has pulled it back on its line: a puff of dust where it stood.
            p.emit(e.x, 0.2, e.z, { n: 16, spd: 1.6, up: 0.6, col: DUST[0], col2: DUST[1], life: 0.6, size: 0.4, drag: 2, grav: 3, jit: 0.4 });
            this.sound("web_retract", e.x, e.z, 0.7);
            break;
          }
          // A wall drawn in code crumbles in its own effect (RaiseWall.retain).
          if (!fx.raiseWall.has(e.id)) p.emit(e.x, 0.8, e.z, { n: 26, spd: 2, up: 0.3, col: STONE[0], col2: STONE[1], life: 0.7, size: 0.45, grav: 7, jit: 1.2 });
          this.sound("stone_hit", e.x, e.z, 0.5);
          break;
        case "wellOpen": {
          const a = abilityById(e.abilityId);
          fx.wave(e.x, e.z, e.radius, a?.color ?? 0x8f73ff, 0.45, true);
          p.emit(e.x, 0.4, e.z, { n: 30, spd: 2.5, vy: -0.5, col: rgb("#e6dcff"), col2: rgb("#5b3fb3"), life: 0.7, size: 0.4, jit: e.radius * 0.6 });
          break;
        }
        case "ringRaise": {
          const a = abilityById(e.abilityId);
          if (!codeOn(a?.vfx?.code, "ring")) fx.wave(e.x, e.z, e.radius, a?.color ?? 0x8fc46b, 0.5, true);
          const owner = state.units.find((u) => u.kind === "champion" && abilityOwner(u, e.abilityId));
          if (codeOn(a?.vfx?.code, "ring")) fx.colosseum.raise(e.x, e.z, e.radius, this.palette(owner, state), owner?.kind === "champion" ? getChampion(owner.champion).color : (a?.color ?? 0x8fc46b));
          this.shakeAt(e.x, e.z, 0.5);
          break;
        }
        case "rollGo": {
          if (e.abilityId === "quill.tumble") this.sound("spine_roll", e.x, e.z, 1, e.unit, focus(e.unit));
          const dx = e.toX - e.x;
          const dz = e.toZ - e.z;
          const d = Math.hypot(dx, dz) || 1;
          p.emit(e.x, 0.4, e.z, { n: 22, spd: 5, dx: -dx / d, dz: -dz / d, cone: 0.6, col: DUST[0], col2: DUST[1], life: 0.4, size: 0.5 });
          break;
        }
        case "rollHit": {
          const t = unit(e.target);
          if (!t) break;
          const a = abilityById(e.abilityId);
          if (codeOn(a?.vfx?.code, "dash")) fx.ram.hit(t.x, t.z, this.palette(unit(e.unit), state), this.hexOf(unit(e.unit), state, a?.color ?? 0x8fc46b));
          else p.emit(t.x, 1.1, t.z, { n: 24, spd: 5, up: 0.5, col: SPARK[0], col2: SPARK[1], life: 0.35, size: 0.45 });
          this.sound(a?.sfx?.hit, t.x, t.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "rollEnd":
          p.emit(e.x, 0.3, e.z, { n: 12, spd: 2.5, up: 0.4, col: DUST[0], col2: DUST[1], life: 0.35, size: 0.4, jit: 0.4 });
          break;
        case "retaliate": {
          // The answer to a hit in the quills: the volley flies the way the back is turned.
          const a = abilityById(e.abilityId);
          const u = unit(e.unit);
          if (!u) break;
          const col = this.palette(u, state);
          const dx = e.aimX - e.x;
          const dz = e.aimZ - e.z;
          p.emit(e.x + dx * 0.9, 1.15, e.z + dz * 0.9, { n: 14, spd: 5, dx, dz, cone: 0.5, col: col[0], col2: col[1], life: 0.25, size: 0.35 });
          this.sound(a?.id === "quill.bristle.ex" ? "spine_long" : a?.sfx?.hit, e.x, e.z, 0.8, e.unit, focus(e.unit));
          break;
        }
        case "heaveGrab": {
          // Caught and lifted: a ring of dust under them, and a jolt.
          const t = unit(e.target);
          if (!t) break;
          fx.wave(t.x, t.z, 1.6, abilityById(e.abilityId)?.color ?? GOLD, 0.3, true);
          p.emit(t.x, 0.4, t.z, { n: 18, spd: 3, up: 0.9, col: DUST[0], col2: DUST[1], life: 0.4, size: 0.45, jit: 0.4 });
          this.sound("heave_grip", t.x, t.z, 1, e.unit, focus(e.unit));
          this.shakeAt(t.x, t.z, 0.25);
          break;
        }
        case "companionFling": {
          // Ripped out of the floor on its owner's line (Rosmar's Anchor): he slings it (his companion button's clip),
          // and the ground it lay in bursts.
          const owner = unit(e.owner);
          const a = owner?.kind === "champion" ? getChampion(owner.champion).abilities.companion : undefined;
          if (a) this.champs.get(e.owner)?.attack(a);
          const col = this.palette(owner, state);
          p.emit(e.x, 0.4, e.z, { n: 22, spd: 5, up: 0.8, col: col[0], col2: col[1], life: 0.4, size: 0.4, drag: 3 });
          fx.wave(e.x, e.z, 1.2, owner ? teamHex(owner.team) : 0xffffff, 0.3, true);
          this.sound(a?.sfx?.fire, e.x, e.z, 1, e.owner, focus(e.owner));
          this.shakeAt(e.x, e.z, 0.25);
          break;
        }
        case "heaveThrow": {
          // Thrown: a burst the way it goes, from over his head.
          const u = unit(e.unit);
          const col = this.palette(u, state);
          const a = abilityById(e.abilityId);
          if (a) this.champs.get(e.unit)?.hurl(a);
          p.emit(e.x + e.dx * 0.8, 2.4, e.z + e.dz * 0.8, { n: 26, spd: 7, dx: e.dx, dz: e.dz, cone: 0.35, col: col[0], col2: col[1], life: 0.35, size: 0.45 });
          this.sound(a?.sfx?.hit, e.x, e.z, 1, e.unit, focus(e.unit));
          this.shakeAt(e.x, e.z, 0.35);
          break;
        }
        case "dashHit": {
          const t = unit(e.target);
          if (!t) break;
          const a = abilityById(e.abilityId);
          const source = unit(e.unit);
          const look = source?.kind === "champion" ? combatLook(source.champion) : undefined;
          if (!claimed && !this.unseen(state, t)) {
            if (look && source) this.combatLight.spray(t.x, t.z, source.face, look, false);
            else p.emit(t.x, 1.1, t.z, { n: 24, spd: 5, up: 0.5, col: SPARK[0], col2: SPARK[1], life: 0.35, size: 0.45 });
          }
          this.sound(a?.sfx?.hit, t.x, t.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "crateBump":
          p.emit(e.x, 0.4, e.z, { n: 10, spd: 2.5, col: DUST[0], col2: DUST[1], life: 0.4, size: 0.4, jit: 0.6 });
          this.sound("crate_bump", e.x, e.z);
          break;
        case "crateHit":
          p.emit(e.x, 1, e.z, { n: 22, spd: 4, col: DUST[0], col2: DUST[1], life: 0.4, size: 0.45, jit: 0.4 });
          this.shakeAt(e.x, e.z, 0.3);
          this.sound("heavy_hit", e.x, e.z);
          break;
        case "orbSpawn":
          this.cb.message(t("Orb at centre"), 1.6);
          this.sound("orb_spawn", 0, 0);
          break;
        case "orbShove":
          p.emit(e.x, ORB_HOVER, e.z, { n: 14, spd: 2.5, ...ORB_SPARK, life: 0.5, size: [0.14, 0.35], jit: 0.6 });
          this.sound("stone_hit", e.x, e.z, 0.8);
          break;
        case "orbHit":
          this.world.orbRam();
          p.emit(e.x, 1, e.z, { n: 26, spd: 4.5, ...ORB_SPARK, life: 0.45, size: [0.18, 0.45], jit: 0.4 });
          this.shakeAt(e.x, e.z, 0.35);
          this.sound("heavy_hit", e.x, e.z);
          break;
        case "orbBreak": {
          orbBurst(fx.kit, e.x, e.z, this.reducedMotion);
          this.shakeAt(e.x, e.z, 0.38);
          this.sound("orb_break", e.x, e.z);
          const u = unit(e.by);
          if (!u) break;
          overlay.floatHeal(u.x, 2.9, u.z, e.heal, "#7dffa0");
          this.cb.message(u.id === me.id ? t("Orb · +{{heal}} health · +{{energy}} energy", { heal: e.heal, energy: e.energy })
            : u.team === me.team ? t("Ally took the orb") : t("The opponent took the orb"), 1.8);
          break;
        }
        case "suddenDeath":
          this.cb.message(t("Sudden death!"), 2.2, true);
          this.sound("sudden_death");
          this.shake = Math.max(this.shake, 0.5);
          break;
        case "drum":
          this.world.obstacleHit(e.id);
          if (e.answer) this.sound("ground_slam", e.x, 0, 0.85);
          else {
            this.sound("shield_block", e.x, 0, 0.75);
            this.sound("drum_charge", -e.x, 0);
          }
          break;
        case "pressWarn":
          // The Press's walls about to close in (PressWalls.ts marks the floor).
          this.sound("press_warn");
          break;
        case "pressMove":
          // Both walls lurch in at once: felt wherever the camera is.
          this.sound("press_move");
          this.shake = Math.max(this.shake, 0.35);
          break;
        case "riftWarn": {
          const r = state.rifts.find((x) => x.id === e.id);
          const mid = r?.points[Math.floor(r.points.length / 2)];
          if (mid) this.sound("rift_warn", mid.x, mid.z, 0.7);
          break;
        }
        case "riftErupt": {
          this.hazards.erupt(e.id);
          const r = state.rifts.find((x) => x.id === e.id);
          const mid = r?.points[Math.floor(r.points.length / 2)];
          if (!mid) break;
          this.sound("rift_erupt", mid.x, mid.z);
          // A rift erupts every few seconds for the whole match: a nudge, not a jolt.
          this.shakeAt(mid.x, mid.z, 0.18);
          break;
        }
        case "shardSpawn":
          fx.wave(e.x, e.z, 1.1, SHARD_COLOR[e.kind], 0.3, true);
          break;
        case "shardTake": {
          const col = SHARD_COLOR[e.kind];
          p.emit(e.x, 0.8, e.z, { n: 18, spd: 2.2, vy: 3, col: rgb("#ffffff"), col2: rgb(col), life: 0.45, size: 0.4, drag: 2, jit: 0.5 });
          fx.wave(e.x, e.z, 1.3, col, 0.3, true);
          this.sound(e.kind === "health" ? "health_take" : "shard_take", e.x, e.z, 1, e.unit, focus(e.unit));
          const u = unit(e.unit);
          if (u && !this.hidden.has(u.id)) {
            if (e.kind === "health") overlay.floatHeal(u.x, 2.9, u.z, e.amount, "#7dffa0");
            else {
              const gain = e.amount < 0.1 ? `<${fixed(0.1, 1)}` : fixed(e.amount, Number.isInteger(e.amount) ? 0 : 1);
              overlay.floatText(u.x, 2.9, u.z, `+${gain}`, "#ffd35a", u.id === me.id);
            }
          }
          break;
        }
        case "essenceDrop": {
          // The fallen's light gathers where it fell: a ring in the essence's amber, wider the more it holds; grey for
          // the other team's, as its ball.
          const full = e.energy / rules.energy.max;
          const ours = e.team === this.viewerTeam;
          fx.wave(e.x, e.z, 1.2 + full, ours ? ESSENCE_COLOR : ESSENCE_FOE_COLOR, 0.4, true);
          p.emit(e.x, 0.6, e.z, { n: 10 + Math.round(full * 10), spd: 0.8, vy: 1.6, col: rgb(ours ? "#fff8d8" : "#e4e4e4"), col2: rgb(ours ? "#ffc94a" : "#8c8c8c"), life: 0.7, size: 0.3, drag: 2, jit: 0.6 });
          break;
        }
        case "essenceTake": {
          p.emit(e.x, 0.9, e.z, { n: 22, spd: 2.4, vy: 3.2, col: rgb("#ffffff"), col2: rgb("#ffc94a"), life: 0.5, size: 0.45, drag: 2, jit: 0.6 });
          fx.wave(e.x, e.z, 1.6, ESSENCE_COLOR, 0.35, true);
          this.sound("essence_take", e.x, e.z, 1, e.unit, focus(e.unit));
          const u = unit(e.unit);
          if (u && !this.hidden.has(u.id)) {
            // Both side by side, health to the left, so the two numbers do not run into each other.
            const apart = e.health > 0 && e.energy > 0 ? 0.8 : 0;
            if (e.health > 0) overlay.floatHeal(u.x - apart, 2.9, u.z, e.health, "#7dffa0");
            if (e.energy > 0) overlay.floatText(u.x + apart, 2.9, u.z, `+${Math.round(e.energy)}`, "#ffd35a", u.id === me.id);
          }
          break;
        }
        // ---------- the mechanics lab ----------
        case "bumper":
          fx.wave(e.x, e.z, 1.4, 0xff5fa8, 0.25, true);
          p.emit(e.x, 0.9, e.z, { n: 14, spd: 4, col: rgb("#ffd1ea"), col2: rgb("#d1407a"), life: 0.35, size: 0.4 });
          this.world.obstacleHit(e.id);
          this.sound("shield_block", e.x, e.z, 0.9, undefined, focus(e.unit));
          break;
        case "portal": {
          this.sound("blink", e.toX, e.toZ, e.unit >= 0 ? 0.8 : 0.4, undefined, focus(e.unit));
          // Arena portals have their own ovals. Senba lights her paper hoops on passage.
          if (this.portalPassage(state, e)) break;
          const col: [RGB, RGB] = [rgb("#e3d4ff"), rgb("#7c4ddb")];
          for (const [x, z] of [
            [e.fromX, e.fromZ],
            [e.toX, e.toZ],
          ] as const) {
            p.emit(x, 1, z, { n: 22, spd: 2.5, up: 0.6, vy: 0.6, col: col[0], col2: col[1], life: 0.45, size: 0.45, drag: 2, jit: 0.6 });
            fx.wave(x, z, 1.3, 0x9b74ef, 0.3, true);
          }
          break;
        }
        // ---------- Senba (the fold module claims the gate and fan transitions) ----------
        case "gateOpen": {
          const owner = unit(state.gates.find((g) => g.id === e.id)?.owner ?? -1);
          const col = this.palette(owner, state);
          for (const [x, z] of [
            [e.ax, e.az],
            [e.bx, e.bz],
          ] as const) {
            fx.wave(x, z, e.radius * 1.3, this.hexOf(owner, state, 0xffb6a3), 0.4, true);
            p.emit(x, 0.4, z, { n: 16, spd: 2, up: 0.8, vy: 1.5, col: col[0], col2: col[1], life: 0.5, size: 0.3, jit: e.radius * 0.6 });
          }
          this.sound("crane_open", e.ax, e.az, 0.8, undefined, focus(owner?.id));
          break;
        }
        case "gateClose":
          for (const [x, z] of [
            [e.ax, e.az],
            [e.bx, e.bz],
          ] as const) {
            fx.wave(x, z, 1.2, 0xfff4ec, 0.3);
            p.emit(x, 0.3, z, { n: 10, spd: 1.5, up: 0.6, vy: 1, col: rgb("#fff4ec"), col2: rgb("#c9655a"), life: 0.4, size: 0.26, jit: 0.6 });
          }
          break;
        case "wellPass": {
          // Through the fold and out of her far gate: a puff of paper where it comes out.
          fx.wave(e.x, e.z, 1.2, this.hexOf(unit(e.unit), state, 0xffb6a3), 0.25, true);
          p.emit(e.x, 1, e.z, { n: 9, spd: 6, dx: e.dx, dz: e.dz, cone: 0.24, col: rgb("#fff4ec"), col2: rgb("#c9655a"), life: 0.27, size: 0.23, drag: 2 });
          this.sound("pleat_out", e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "wellReturn": {
          // The fold opens again: what it swallowed comes back out.
          fx.wave(e.x, e.z, 2, this.hexOf(unit(e.unit), state, 0xffb6a3), 0.35, true);
          this.sound("pleat_return", e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "foldBurst": {
          // The far side flashes as it folds over; scraps fly up along the crease.
          const a = abilityById(e.abilityId);
          const col = this.palette(unit(e.unit), state);
          fx.slab(e.x, e.z, Math.atan2(e.nx, e.nz), e.halfLength * 2, e.depth, a?.color ?? 0xc9655a, 0.4, 0.55);
          fx.slab(e.x, e.z, Math.atan2(-e.nx, -e.nz), e.halfLength * 2, e.depth, 0xfff4ec, 0.3, 0.22);
          for (let i = -4; i <= 4; i++) {
            const k = (i / 4) * e.halfLength;
            p.emit(e.x + e.ux * k, 0.3, e.z + e.uz * k, { n: 6, spd: 2.5, up: 1, vy: 2, col: col[0], col2: col[1], life: 0.5, size: 0.3, jit: 0.4 });
          }
          this.shakeAt(e.x, e.z, 0.5);
          this.sound(a?.sfx?.hit, e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "foldMove": {
          const col: [RGB, RGB] = [rgb("#fff4ec"), rgb("#c9655a")];
          for (const [x, z] of [
            [e.fromX, e.fromZ],
            [e.toX, e.toZ],
          ] as const) {
            p.emit(x, 1, z, { n: 18, spd: 2.5, up: 0.6, vy: 0.6, col: col[0], col2: col[1], life: 0.45, size: 0.4, drag: 2, jit: 0.6 });
          }
          fx.wave(e.toX, e.toZ, 1.4, 0xc9655a, 0.3, true);
          break;
        }
        case "pad":
          fx.wave(e.x, e.z, 1.5, DUST_RING, 0.3, true);
          p.emit(e.x, 0.3, e.z, { n: 22, spd: 2, vy: 5, col: DUST[0], col2: DUST[1], life: 0.5, size: 0.45, jit: 0.6 });
          this.sound("leap", e.x, e.z, 1, undefined, focus(e.unit));
          break;
        case "padLand":
          // Down off a jump pad: its shove all round, the dust it raises and the floor cracked under it.
          fx.wave(e.x, e.z, e.radius, DUST_RING, 0.35, true);
          p.emit(e.x, 0.3, e.z, { n: 26, spd: 4, up: 0.6, col: DUST[0], col2: DUST[1], life: 0.45, size: 0.5, jit: 0.5 });
          groundCrack(fx.kit, e.x, e.z, e.radius * PAD_CRACK, "ring");
          this.shakeAt(e.x, e.z, 0.4);
          this.sound("ground_slam", e.x, e.z, 0.7, undefined, focus(e.unit));
          break;
        case "barrelLit":
          p.emit(e.x, 1.2, e.z, { n: 16, spd: 2, vy: 2, col: rgb("#ffe08a"), col2: rgb("#ff5a1f"), life: 0.4, size: 0.35 });
          this.sound("fire_charge", e.x, e.z, 0.7);
          break;
        // ---------- Tenebra's hexes (the wick module claims the wax, sound and text stay here) ----------
        case "fizzle": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          // The button that was pressed goes up in a green puff, and the word says why nothing happened.
          p.emit(u.x, 1.6, u.z, { n: 26, spd: 3, up: 0.6, col: HEX_GREEN[0], col2: HEX_GREEN[1], life: 0.5, size: 0.4, drag: 2.5, jit: 0.5 });
          fx.wave(u.x, u.z, 1.3, 0x9dff00, 0.3);
          overlay.floatText(u.x, 2.8, u.z, t("Jinxed!"), "#9dff00", true);
          this.sound("cast_cancel", u.x, u.z, 1, undefined, focus(u.id));
          break;
        }
        case "doomWarning": {
          const u = unit(e.unit);
          // A later event in this snapshot may already have snuffed or replaced the candle.
          const doom = u?.status.doom;
          if (!u || u.dead || !doom || doom.source !== e.source || doom.time > 0.6 || this.unseen(state, u)) break;
          this.sound("hex_warn", u.x, u.z, 1, e.unit, focus(e.source));
          p.emit(u.x, 2.9, u.z, { n: 9, spd: 1.8, vy: 1.3, col: FLAME[0], col2: WAX[0], life: 0.32, size: 0.22 });
          break;
        }
        case "doomFed": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          p.emit(u.x, 2.9, u.z, { n: 10, spd: 1.6, up: 0.8, col: WAX[0], col2: WAX[1], life: 0.4, size: 0.3, jit: 0.25 });
          this.sound("hex_feed", u.x, u.z, 0.74, e.unit, focus(e.source));
          overlay.floatText(u.x, 3.1, u.z, `+${e.fed}`, "#ffb347");
          break;
        }
        case "doomBurst": {
          const u = unit(e.unit);
          if (u && this.unseen(state, u)) break;
          if (e.outlived) {
            // Outlived (invulnerable, in a jump or immaterial: ADR 0047, 0067): the candle only goes out, a thread
            // of wax smoke over where it hung, and a soft hiss instead of the blast.
            p.emit(e.x, 2.8, e.z, { n: 14, spd: 1.2, up: 0.9, vy: 0.8, col: WAX[0], col2: WAX[1], life: 0.6, size: 0.35, drag: 2, jit: 0.25 });
            this.sound("hex_fade", e.x, e.z, 0.75, e.unit, focus(e.source));
            break;
          }
          // The candle goes off over the head (the health it drains back to the witch is the heal event's to show).
          p.emit(e.x, 2.6, e.z, { n: 46, spd: 6, up: 0.5, col: WAX[0], col2: FLAME[1], life: 0.55, size: 0.5, drag: 2.5, grav: 4, jit: 0.4 });
          fx.wave(e.x, e.z, 1.6, 0xffb347, 0.3, true);
          this.sound(e.snuffed ? "hex_snuff" : "hex_burst", e.x, e.z, 1, e.unit, focus(e.source));
          this.shakeAt(e.x, e.z, 0.25);
          break;
        }
        case "melt": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          // Into wax: it runs down into the floor.
          p.emit(e.x, 0.9, e.z, { n: 24, spd: 1.5, vy: -2, col: WAX[0], col2: WAX[1], life: 0.4, size: 0.4, jit: 0.5 });
          fx.wave(e.x, e.z, 1.1, 0xf3e3b3, 0.3);
          break;
        }
        case "rise": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          const a = abilityById(e.abilityId);
          fx.wave(e.x, e.z, e.radius, a?.color ?? 0xf3e3b3, 0.38, true);
          fx.disc(e.x, e.z, e.radius, a?.color ?? 0xf3e3b3, 0.3, 0.3);
          p.emit(e.x, 0.3, e.z, { n: 34, spd: 4, up: 1, vy: 2, col: WAX[0], col2: WAX[1], life: 0.5, size: 0.42, drag: 2, grav: 5 });
          this.sound("wax_rise", e.x, e.z, 0.8, undefined, focus(e.unit));
          break;
        }
        case "companionCircle":
          // Her Votives set down in the middle: a puff of wax (the glyph round them is traced by their view).
          p.emit(e.x, 0.2, e.z, { n: 12, spd: 1.6, up: 1, vy: 1.5, col: WAX[0], col2: WAX[1], life: 0.4, size: 0.3, grav: 4 });
          break;
        case "circleBreak": {
          // The line snaps round whoever stepped over it.
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            p.emit(e.x + Math.cos(a) * e.radius, 0.2, e.z + Math.sin(a) * e.radius, { n: 3, spd: 2.5, up: 1, vy: 2, col: WAX[0], col2: WAX[1], life: 0.45, size: 0.34, grav: 5 });
          }
          const t = unit(e.target);
          if (t && !this.unseen(state, t)) fx.wave(t.x, t.z, 1.4, 0xffd23f, 0.3, true);
          this.sound("stun", e.x, e.z, 1, undefined, focus(e.unit));
          break;
        }
        case "effigy": {
          const c = unit(e.unit);
          const col = this.palette(c, state);
          if (e.phase === "link") {
            // It took somebody (or let go): a ripple through the wax, nothing more.
            fx.wave(e.x, e.z, 0.9, teamHex(c?.team ?? 0), 0.25, true);
            break;
          }
          const h = e.phase === "rise" ? 0.3 : 0.9;
          p.emit(e.x, h, e.z, { n: e.phase === "break" ? 46 : 28, spd: e.phase === "break" ? 5 : 3, up: 0.8, vy: e.phase === "rise" ? 2.5 : 0.5, col: col[0], col2: col[1], life: 0.55, size: 0.45, drag: 2, grav: e.phase === "rise" ? 0 : 5, jit: 0.4 });
          if (e.phase === "rise") fx.wave(e.x, e.z, 1.2, teamHex(c?.team ?? 0), 0.35, true);
          if (e.phase === "break") this.sound("wax_crack", e.x, e.z, 1, undefined, focus(e.unit));
          break;
        }
        case "explosion":
          fx.boom(e.x, e.z, e.radius, [rgb("#ffd36b"), rgb("#c0392b")], 0xff7a2b);
          groundCrack(fx.kit, e.x, e.z, e.radius * BLAST_CRACK, "burst");
          p.emit(e.x, 0.8, e.z, { n: 80, spd: 10, up: 1, vy: 2.5, col: rgb("#ffd36b"), col2: rgb("#5a1a0a"), life: 0.9, size: 0.7, drag: 1.5, grav: 6, jit: 1 });
          this.shakeAt(e.x, e.z, 0.8);
          this.sound("fire_explosion", e.x, e.z);
          break;
        // ---------- a line that reels its caster in, a perch, a landing (placeholders: plain rings and dust) ----------
        case "tether": {
          // The thread from him to where it stuck, for the moment he is reeled in along it.
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          const a = abilityById(e.abilityId);
          this.sound("web_taut", e.x, e.z, 1, u.id, focus(u.id));
          fx.strand(u.x, u.z, e.x, e.z, a?.color ?? 0xf0dcae, 0.3);
          fx.wave(e.x, e.z, 0.7, a?.color ?? 0xf0dcae, 0.25);
          break;
        }
        case "perch": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          fx.wave(e.x, e.z, 1.1, 0xf0dcae, 0.3, true);
          this.sound("web_hang", e.x, e.z, 1, u.id, focus(u.id));
          break;
        }
        case "touchDown": {
          // A landing: dust from under him, and a ring in his colour (it is what makes the next bite the heavy one).
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          p.emit(e.x, 0.3, e.z, { n: 14, spd: 2.6, up: 0.4, col: DUST[0], col2: DUST[1], life: 0.4, size: 0.4, jit: 0.4 });
          fx.wave(e.x, e.z, 1.3, abilityById(e.abilityId)?.color ?? 0xf0dcae, 0.28);
          this.sound("web_land", e.x, e.z, 1, u.id, focus(u.id));
          break;
        }
        case "vault": {
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          const col = this.palette(u, state);
          p.emit(e.x, 1, e.z, { n: 16, spd: 3, up: 0.8, col: col[0], col2: col[1], life: 0.35, size: 0.35 });
          this.sound("web_vault", e.x, e.z, 0.8, u.id, focus(u.id));
          break;
        }
        case "encore": {
          // A button given back: light on whoever got it and the word over them; their own side reads which button.
          const u = unit(e.unit);
          if (!u || this.unseen(state, u)) break;
          const a = e.abilityId ? abilityById(e.abilityId) : undefined;
          const color = a?.color ?? "#f3e2a8";
          const col = this.palette(unit(e.by), state);
          if (e.slot) {
            fx.wave(u.x, u.z, 1.4, color, 0.45, true);
            p.emit(u.x, 1.4, u.z, { n: 28, spd: 3, vy: 1.8, col: rgb(color), col2: col[1], life: 0.55, size: 0.34, jit: 0.4 });
            overlay.floatText(u.x, 3.1, u.z, u.team === this.viewerTeam ? `Encore: ${keyLabel(e.slot)}` : "Encore!", color, true);
          } else {
            p.emit(u.x, 1.4, u.z, { n: 8, spd: 1.5, vy: 0.8, col: rgb(color), col2: col[1], life: 0.4, size: 0.26, jit: 0.3 });
            if (u.team === this.viewerTeam) overlay.floatText(u.x, 3.1, u.z, t("nothing to give back"), "#d9d2c5");
          }
          break;
        }
        case "domeSpawn": {
          const a = abilityById(e.abilityId);
          fx.wave(e.x, e.z, e.radius, a?.color ?? 0x5c7a99, 0.45, true);
          this.sound("orb_spawn", e.x, e.z, 0.5, undefined, focus(state.domes.find(d => d.id === e.id)?.owner));
          break;
        }
        case "companionStand": {
          // The Fork lands and starts to hum: a ring out to how far the hum reaches. Not where the viewer cannot see it.
          const c = unit(e.unit);
          if (!c || this.unseen(state, c)) break;
          const col = this.palette(c, state);
          fx.wave(e.x, e.z, e.radius, teamHex(c.team), 0.4);
          p.emit(e.x, 0.3, e.z, { n: 10, spd: 2.2, up: 0.7, col: DUST[0], col2: DUST[1], life: 0.35, size: 0.4, jit: 0.3 });
          p.emit(e.x, 1.3, e.z, { n: 8, spd: 1.2, vy: 0.8, col: col[0], col2: col[1], life: 0.5, size: 0.26 });
          const owner = c.kind === "companion" ? unit(c.owner) : undefined;
          const cue = owner?.kind === "champion" && owner.champion === "solara" ? "sun_touch" : "fork_ring";
          this.sound(cue, e.x, e.z, 0.6, owner?.id, focus(owner?.id));
          break;
        }
        case "companionPulse": {
          // Rung: the pulse goes out to its whole reach, in its side's colour (it is a shove). Always drawn: a danger.
          const c = unit(e.unit);
          const col = this.palette(c, state);
          const hex = c ? teamHex(c.team) : 0xffffff;
          fx.wave(e.x, e.z, e.radius, hex, 0.3, true);
          fx.disc(e.x, e.z, e.radius, hex, 0.25, 0.3);
          p.emit(e.x, 1.3, e.z, { n: 30, spd: 7, up: 0.2, col: col[0], col2: col[1], life: 0.35, size: 0.34, drag: 2 });
          this.shakeAt(e.x, e.z, 0.15);
          this.sound("fork_ring", e.x, e.z, 1, e.unit, focus(e.unit));
          break;
        }
        case "rewind": {
          // Taken back: a wisp where it was, a ring and light where it stands again, and what it got back over its head.
          const u = unit(e.target);
          if (!u || this.unseen(state, u)) break;
          const a = abilityById(e.abilityId);
          const color = a?.color ?? "#f3e2a8";
          const col = this.palette(unit(e.unit), state);
          p.emit(e.fromX, 1.2, e.fromZ, { n: 20, spd: 1.6, vy: 1, col: col[0], col2: col[1], life: 0.5, size: 0.4, jit: 0.5 });
          fx.wave(e.toX, e.toZ, 1.5, color, 0.45, true);
          p.emit(e.toX, 1.2, e.toZ, { n: 30, spd: 2.6, vy: 1.8, col: rgb(color), col2: col[1], life: 0.6, size: 0.36, jit: 0.4 });
          if (e.health >= 1) overlay.floatHeal(e.toX, 2.9, e.toZ, e.health, "#9dff9a");
          break;
        }
        default:
          break;
      }
    }
  }
}

/** Tenebra's fallback palette: wax, its flame, and the green of a jinx. */
const WAX: [RGB, RGB] = [rgb("#f3e3b3"), rgb("#8a6f4a")];
const FLAME: [RGB, RGB] = [rgb("#ffd27a"), rgb("#b3421a")];
const HEX_GREEN: [RGB, RGB] = [rgb("#d8ff7a"), rgb("#3a6b00")];

/** Fx's plain visuals, left out for an event a champion's module draws itself. */
const MUTED_FX = new Set(["wave", "disc", "cone", "boom", "light", "scorch", "strand", "slab"]);
/** Particles that drop what they are given, for an event a champion's module draws itself. */
const MUTED_PARTICLES = { emit() {} } as unknown as Particles;

/** Does this champion own the ability with the given id? */
function abilityOwner(u: Unit, abilityId: string): boolean {
  return u.kind === "champion" && abilityId.startsWith(`${u.champion}.`);
}
