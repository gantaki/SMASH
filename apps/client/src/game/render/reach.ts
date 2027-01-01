// What a button covers on the floor, for the preview drawn while the pointer rests on its slot (ReachPreview.ts):
// how far it reaches from the champion, and the area it strikes. Pure: read off the ability's own data, so the floor
// shows the same metres as its description (docs/WRITING.md "Distances").

import type { Ability, Champion, SpitAbility } from "@smash/content";

export interface Reach {
  /** How far from the champion it reaches: a shot's range, a point it can be cast at, a blink, a dash, a leap. */
  reach?: number;
  /**
   * The area it strikes: round the champion (`self`), or round the point it is cast at, drawn at the edge of its reach
   * along the aim (`edge`): how big, as far as it goes.
   */
  area?: { radius: number; at: "self" | "edge" };
  /** A second effect at takeoff while the landing is drawn at maximum reach. */
  departure?: number;
  /** A larger footprint after a full charge or empowerment. */
  outer?: number;
}

/** Kinds whose `radius` is an area round the point they are cast at. */
const AREA_AT_POINT = new Set<Ability["kind"]>(["groundAoe", "trap", "ring", "mirrors", "slowDome", "smash", "gravityWell", "glasshouse"]);
/** Kinds whose `radius` is an area round the champion. */
const AREA_ROUND_SELF = new Set<Ability["kind"]>(["nova", "gust", "brace", "channel", "melt", "buff", "rewind"]);

const num = (o: unknown, key: string): number | undefined => {
  const v = (o as Record<string, unknown> | undefined)?.[key];
  return typeof v === "number" && v > 0 ? v : undefined;
};

/** What `a` (a button of `champ`, or its EX version) covers, or null for a button with no distance to show. */
export function reachOf(a: Ability, champ: Champion): Reach | null {
  const out: Reach = {};
  if (a.kind === "companionCommand") {
    const cmd = champ.companion?.command;
    // A split double is no throw: the two step apart where she stands.
    out.reach = cmd?.kind === "double" && cmd.split ? undefined : num(cmd, "maxRange");
    // What the thing does where it lands: a well's pull, a light, a chase, a circle; a sentry's shots. A gate's
    // radius is its own size, not an area anything is struck in.
    const r = cmd?.kind === "gate" ? undefined : (num(cmd, "radius") ?? (cmd?.kind === "sentry" ? num(cmd, "range") : undefined));
    if (r) out.area = { radius: r, at: "edge" };
  } else {
    // A point it is cast at (smash, a pleat) stands its `distance` ahead; a kick back (recoil) carries her that far.
    const ahead = a.kind === "smash" || a.kind === "gravityWell" || a.kind === "recoil" ? num(a, "distance") : undefined;
    // A buff the cursor puts on a friend (BuffAbility.target) reaches as far as the friend it can pick.
    const pick = a.kind === "buff" ? num(a.target, "range") : undefined;
    out.reach = num(a, "range") ?? num(a, "maxRange") ?? num(a, "punishRange") ?? ahead ?? pick;
    // A leap that is always off a wall (Wallrunner) always reaches its wall's extra metres too (perch.ts: leapReach).
    if (a.kind === "leap" && a.offWall?.always && out.reach) out.reach += a.offWall.reach;
    // Stitch widths describe paths, not circles centered on the endpoint.
    if (a.kind === "groundAoe" && (a.unravel || a.seam || a.embroidery)) return out;
    const r = num(a, "radius");
    const there = a.kind === "gravityWell" ? a.radius
      : a.kind === "leap" ? a.landing.radius
      : a.kind === "blink" ? a.spotlight?.radius ?? a.arrival?.radius ?? (a.departure?.atArrival ? a.departure.radius : undefined)
      : a.kind === "flask" ? a.burst.radius
      : a.kind === "projectile" ? a.splash?.radius : undefined;
    const here = a.kind === "blink" ? a.spotlight?.radius ?? a.takeoff?.radius ?? a.departure?.radius
      : a.kind === "leap" ? a.takeoff?.radius ?? a.takeoffZone?.radius
      : a.kind === "buff" || a.kind === "gravityWell" ? a.blast?.radius : undefined;
    const outer = a.kind === "groundAoe" ? a.allies?.bloom?.radius : a.kind === "smash" ? a.empoweredRadius : a.kind === "glasshouse" ? a.blast.radius : undefined;
    if (outer && r && outer > r) out.outer = outer;
    if (there && out.reach) {
      out.area = { radius: there, at: "edge" };
      if (here) out.departure = here;
    } else if (here) out.area = { radius: here, at: "self" };
    else if (r && AREA_AT_POINT.has(a.kind)) out.area = { radius: r, at: out.reach ? "edge" : "self" };
    else if (r && AREA_ROUND_SELF.has(a.kind)) out.area = { radius: r, at: "self" };
  }
  return out.reach || out.area ? out : null;
}

/**
 * What a full mouth's Spit Out covers, by what it holds: an ally lands its `distance` ahead, the companion flies its
 * `range`. A caught shot flies on with what is left of its own range and a crate slides as far as it goes: neither is a
 * distance known before the fight, so neither is drawn.
 */
export function spitReach(a: SpitAbility, held: "ally" | "companion"): Reach {
  return held === "ally" ? { reach: a.ally.distance } : { reach: a.companion.range };
}

/** The key a preview of `a` is kept under: its id, and for a spit what the mouth holds ("gulp.spitOut:ally"). */
export const previewKey = (id: string, held?: string): string => (held ? `${id}:${held}` : id);
