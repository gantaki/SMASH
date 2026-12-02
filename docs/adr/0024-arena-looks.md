# ADR 0024: An arena has a look, and the Forge is laid out again

Status: accepted and built on 1 December 2026. Adds to [ADR 0010](0010-arena-layouts.md) (arena layouts) and uses [ADR 0018](0018-arena-shapes.md) (arena shapes).

## Context

All three arenas were drawn from one kit of flat-coloured boxes: the same ring of blocks on the wall, the same slabs of paving, the same cast-concrete walls. The Frost Gates differed by an ice texture and a grey-blue tint; the Forge by nothing but its rifts. The owner asked for the arenas to be dressed after Battlerite's (floors, fences, walls under ivy), drawn in three.js, and for the Forge to be laid out again, because from above it read as the Stone Arena with different props: the same circle, a ring round the orb, cover on the diagonals.

## Decisions

1. **A look is a row of presentation data per arena** (`apps/client/src/game/render/arenaLook.ts`, `ARENA_LOOKS`, keyed by `ArenaId`). The layout in `packages/content` still says what stands where and what it does; the look says what the renderer draws it as: the paving, what stands on the arena wall, what a sight-cutting wall is built of, a pillar's stone, the light, the stands and the chasm, what drifts in the air. Nothing in a look changes a fight, and the sim never reads one. A new arena needs a row (the type makes it a compile error to leave one out).
2. **Drawn detail is a drawing.** Paving, masonry, ironwork and leaves are hand-inked drawings used as textures (`assets/art/arena/`, generated like the rest of the art; recipe in `assets/art/README.md`), on the cel-shaded materials the arena already used. A floor is one painting of the whole floor seen from above, laid under the layout's surfaces and the dais, so the lab and an arena's own surfaces still paint over it tile by tile. Leaves and ironwork are flat cards cut out by alpha. No photo textures, no normal maps, no new dependency.
3. **Three looks, each after a Battlerite arena** (references: the Steam store's screenshots, Stunlock's dev blog on Dragon Garden, the in-game shots on the Battlerite wiki):
   - **Stone Arena: an overgrown garden court** (Orman Temple's overgrown stone, Dragon Garden's fences and lanterns): ring courses of flagstones, masonry walls under ivy, an iron fence between stone piers with lanterns.
   - **The Forge: a foundry under the ground** (Blackstone Arena by day, Mount Araz's fire grates): a radial floor of dark slate with iron bands, troughs bound in iron, anvil walls of basalt with iron teeth and a seam of embers at their foot, a toothed wall with a brazier on each corner, embers in the air.
   - **The Frost Gates: a frozen court** (Blackstone by night, its blue light, under ice and snow): a sheet of lake ice over old paving, walls of sawn ice with icicles, the wall under snow with an ice crystal on each corner, cold light, blue fire in the braziers, snow in the air.
4. **The Forge is a hexagon with spokes of fire.** Its signature mechanic stays (fire in the floor, erupting in turn; a slam across it into something solid). Its geometry is new: a regular hexagon of 18 m to a side instead of the circle; four troughs running out from the dais like spokes instead of a ring round the orb; an anvil wall along each trough, a pinwheel, instead of a pillar behind each rift; furnace pillars at the troughs' far ends with the shards behind them; spikes deep in the flank pockets; a chevron of barriers before each spawn instead of one across it. `arenas.test.ts` holds that none of its structures stands within 2 m of a Stone Arena structure of the same kind.

## Consequences

- The floor texture of a painted arena is 2048 px (it was 1024), and each look loads its drawings on first use (about 0.4–0.6 MB for a floor, under 0.2 MB each for the rest).
- Ivy and the fence add about 130 small meshes to the Stone Arena; the Forge and the Frost Gates add a few instanced ones. Not measured on a slow machine yet.
- `docs/ART_STYLE.md` §8 changes: the paving is no longer always plain, and ivy is a stated exception to "no champion's hue on the arena" (Cairn is moss green).
- The Forge's new layout has only been played by bots in the test suite (they finish a match on it). It has not been through a bot batch or a playtest: the widths of the spawn parts and the flank pockets, the anvil walls' length and the pillars' place are first guesses.
- Wooden barriers, crates, the spiked walls and the stands are still drawn as they were, the same in every arena.
