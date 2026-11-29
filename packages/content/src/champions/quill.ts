import { hoglet } from "../companions.ts";
import type { StatusSpec } from "../statuses.ts";
import type { Champion, FanSpec, ProjectileSpec } from "../types.ts";

const VENOM = "#e455c8";
const BONE = "#f4f0dc";

/** The light snare every short quill carries, like the other basic attacks. */
const SNARE: StatusSpec = { id: "slow", amount: 0.25, duration: 0.6, fading: true };

/** One short quill: what the Quill Spray fans out, and what a hit in the back is answered with. */
const SHORT_QUILL: ProjectileSpec = {
  speed: 22,
  range: 7,
  radius: 0.18,
  onHit: { damage: 4, status: [SNARE] },
  visual: { core: BONE, glow: VENOM, size: 0.065, shape: "quill", length: 0.75 },
  cratePush: 0.5,
};

/** The fan the short quills fly in: five of them, ten degrees apart. */
const SPRAY: FanSpec = { count: 5, spreadDeg: 9 };

/**
 * Porcupine bruiser. Backs into the enemy: at arm's length a fan of quills lands whole, a long quill nails them to
 * whatever is behind them, and a hit in his bristling back takes half and is answered with a volley. Two of his
 * buttons cut damage, none of them stops a shove: he is hard to burn down and as easy to throw as anyone. Weak to
 * being kited (one quill of five reaches at range), to ground strikes (they come from below the quills) and to the abyss.
 */
export const quill: Champion = {
  id: "quill",
  name: "Quill",
  roleRu: "Дикобраз-задира · ближний бой",
  blurbRu: "Пятится на врага спиной: вблизи утыкивает иглами, длинной иглой прибивает к стене, а на удар в спину отвечает залпом.",
  playable: true,
  stats: { hp: 205, moveSpeed: 6, radius: 0.7, weight: 1 },
  color: VENOM,
  particles: ["#f6b3ea", "#7a1a68"],
  companion: hoglet,
  bot: { style: "melee", keepRange: { min: 0, max: 1.7 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "quill.quillSpray",
      name: "Quill Spray",
      nameRu: "Залп игл",
      descriptionRu: "веер из 5 коротких игл на 7 м, по 4 урона и затухающее замедление. Вплотную (до 2,7 м) попадают все пять, до 5,5 м — три, дальше — одна",
      icon: "spray",
      cooldown: 0.45,
      castTime: 0.3,
      castMoveMultiplier: 0.75,
      ...SHORT_QUILL,
      fan: SPRAY,
      color: VENOM,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "blade_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "quill.longQuill",
      name: "Long Quill",
      nameRu: "Длинная игла",
      descriptionRu: "длинная игла на 11 м: 14 урона и отбрасывание на 3 м вдоль полёта. Об стену, ящик или ежонка — прибит: оглушение 1 с",
      icon: "needle",
      cooldown: 5.5,
      castTime: 0.4,
      castMoveMultiplier: 0.5,
      speed: 22,
      range: 11,
      radius: 0.3,
      onHit: { damage: 14, knockback: { distance: 3, duration: 0.2, slamStun: 1 } },
      visual: { core: BONE, glow: VENOM, size: 0.11, heavy: true, shape: "quill", length: 1.5 },
      cratePush: 8,
      color: VENOM,
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "heavy_hit" },
    },
    mobility: {
      kind: "roll",
      id: "quill.tumble",
      name: "Tumble",
      nameRu: "Кувырок",
      descriptionRu: "сворачивается и 0,6 с раскручивается на месте, потом катится до 8 м. Всё это время получает вдвое меньше урона. Первый враг на пути: 12 урона и отбрасывание на 3 м по ходу. Остановиться над дырой — падение",
      icon: "tumble",
      cooldown: 8,
      recovery: 0.1,
      windup: 0.6,
      minRange: 3,
      maxRange: 8,
      duration: 0.4,
      guard: 0.5,
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.2, slamStun: 0.8 } },
      cratePush: 9,
      color: VENOM,
      sfx: { fire: "windup_bash", hit: "shield_bash" },
    },
    q: {
      kind: "bristle",
      id: "quill.bristle",
      name: "Bristle",
      nameRu: "Иглы дыбом",
      descriptionRu: "за 0,3 с поворачивается спиной к курсору и 1,5 с держит иглы дыбом: удары с этой стороны наносят вдвое меньше урона, и на каждый он отвечает Залпом игл (не чаще раза в 0,3 с). Удары по земле проходят. Сам не атакует, поворачивается медленно; C — опустить иглы",
      icon: "bristle",
      cooldown: 9.5,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      duration: 1.5,
      moveMultiplier: 0.6,
      halfAngleDeg: 75,
      reduction: 0.5,
      turnRateDeg: 100,
      retaliate: { interval: 0.3, fan: SPRAY, projectile: SHORT_QUILL },
      color: BONE,
      sfx: { cast: "windup_swing", fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "groundAoe",
      id: "quill.quillBed",
      name: "Quill Bed",
      nameRu: "Иглы в пол",
      descriptionRu: "круг до 9 м: через 0,5 с в пол втыкаются иглы — 10 урона и замедление на 35%. На 3 с остаётся колючая зона: 3 урона каждые 0,5 с и замедление. Пол трескается",
      icon: "caltrops",
      cooldown: 8,
      castTime: 0.25,
      castMoveMultiplier: 0.6,
      maxRange: 9,
      radius: 2.5,
      delay: 0.5,
      onHit: { damage: 10, status: [{ id: "slow", amount: 0.35, duration: 1 }] },
      floorDamage: 30,
      leaveZone: {
        radius: 2.5,
        duration: 3,
        tickInterval: 0.5,
        onTick: { damage: 3, status: [{ id: "slow", amount: 0.35, duration: 0.8 }] },
        color: VENOM,
      },
      color: VENOM,
      sfx: { cast: "windup_swing", fire: "aoe_mark", hit: "ground_slam" },
    },
    companion: {
      kind: "companionCommand",
      id: "quill.hoglet",
      name: "Hoglet",
      nameRu: "Ежонок",
      descriptionRu: "ежонок бежит в точку до 9 м и на 5 с сворачивается колючим клубком: преграда, закрывает от выстрелов. Враг, отброшенный на него, оглушён и получает +15 урона",
      icon: "hoglet",
      cooldown: 6,
      energyCost: 25,
      color: "#c9b48a",
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "projectile",
      id: "quill.quillburst",
      name: "Quillburst",
      nameRu: "Сброс игл",
      descriptionRu: "ульта: 1 с сжимается и дрожит, потом 16 длинных игл разлетаются во все стороны на 10 м: 24 урона и отбрасывание на 4,5 м (об стену — оглушение 1,4 с и +15 урона). В каждого попадает одна игла; до 5 м от него не увернуться",
      icon: "impaler",
      cooldown: 0,
      energyCost: 100,
      castTime: 1,
      castMoveMultiplier: 0.2,
      speed: 24,
      range: 10,
      radius: 0.3,
      fan: { count: 16, spreadDeg: 22.5, onePerTarget: true },
      onHit: { damage: 24, knockback: { distance: 4.5, duration: 0.3, slamStun: 1.4, slamDamage: 15 } },
      // Quills that reach the arena wall barely scratch it: the enemy is nailed to it, not thrown out through a gap they opened.
      structureDamage: 4,
      visual: { core: BONE, glow: VENOM, size: 0.12, heavy: true, shape: "quill", length: 1.65 },
      cratePush: 10,
      color: VENOM,
      sfx: { cast: "ult_cast", fire: "hook_throw", hit: "heavy_hit" },
    },
  },
};
