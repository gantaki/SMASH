// Whose side of the arena is drawn at the bottom of the screen. As in Battlerite (its camera's FlipCameraForTeam2),
// the viewer's own team always starts at the bottom: team 1 sees the arena turned half round, and its keys, its sound
// and its camera turn with it. An arena that is a scene built to be seen from one side (its look's `cameraKeep`)
// is never turned: from behind it is the back of a set.
import type { ArenaLook } from "./arenaLook.ts";

export const turnedView = (viewerTeam: 0 | 1, look: Pick<ArenaLook, "cameraKeep">): boolean => viewerTeam === 1 && !look.cameraKeep;
