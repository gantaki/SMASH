// A solid hit gets its colour from the surface and its direction from the point on the victim's edge.
// All fragments share the point cloud. Only hard collisions get the two brief, overlapping glows.
import type { ObstacleKind } from "@smash/content";
import type { ArenaLook } from "../arenaLook.ts";
import { rgb } from "../gfx.ts";
import { tex, type Kit } from "./kit.ts";
import { flareAt } from "./light.ts";

function surface(hot: string, cold: string, flare: number, speed: number) {
  return { hot: rgb(hot), cold: rgb(cold), flare, speed };
}

const STONE = surface("#ffdb94", "#855239", 0xffae52, 11);
const IRON = surface("#fff1a5", "#ff4804", 0xff8126, 26);
const ICE = surface("#f3faff", "#6456db", 0x827aff, 18);
const WOOD = surface("#dc9c59", "#593314", 0xf4a656, 9);
const LEAF = surface("#c4d56e", "#407432", 0xf2da83, 10);
type Surface = ReturnType<typeof surface>;

/** The arena perimeter is distinct from a temporary stone wall raised by a champion. */
export function impactSurface(look: ArenaLook, kind: ObstacleKind | "rim" | undefined): Surface {
  switch (kind) {
    case "stake": return IRON;
    case "wood":
    case "crate": return WOOD;
    case "hedge": return LEAF;
    case "spikes":
    case "rim":
    case "concrete":
      if (look.walls === "ice") return ICE;
      return look.walls === "anvil" || kind === "spikes" ? IRON : STONE;
    default: return STONE;
  }
}

export function slamBurst(kit: Kit, x: number, z: number, nx: number, nz: number, surface: Surface, flash: boolean): void {
  const angle = Math.atan2(nz, nx);
  const y = surface === LEAF ? 1.35 : 2.1;
  for (let i = 0; i < 6; i++) {
    const a = angle + (i - 2.5) * 0.51;
    kit.particles.emit(x, y, z, {
      n: 5, dx: Math.cos(a), dz: Math.sin(a), cone: 0.14, spd: surface.speed, up: 0.16,
      col: surface.hot, col2: surface.cold, life: 0.38, size: 0.48, drag: 2.5, grav: 7, jit: 0.18,
    });
  }
  if (!flash) return;
  const glow = tex().glow;
  flareAt(kit, glow, x, y, z, 4.8, 0.21, surface.flare);
  flareAt(kit, glow, x, y, z, 2.2, 0.13);
}

/** A short wake just above the canal. The bank occludes the part on dry land. */
export function wake(kit: Kit, x: number, y: number, z: number): void {
  kit.wave(x, z, 0.25, 1.15, 0.36, 0xa8e9ea, 0.48, false, y + 0.025);
}
