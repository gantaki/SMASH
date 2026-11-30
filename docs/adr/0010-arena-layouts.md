# ADR 0010: Arenas as layouts on one floor

Status: accepted. Amended by [ADR 0012](0012-solid-arena-six-buttons.md): the glass hall, the resonator and the glass pane (decision 4's examples) were removed with the destructible floor; a layout now also lists its rifts, and the second arena is the Forge. Amended by [ADR 0018](0018-arena-shapes.md): an arena may give the wall its own shape, spikes and spawns, and a layout its own floor.

## Context

There was one arena, `arena` in `packages/content/src/arena.ts`, read directly by the sim and the client. The training range's mechanics lab (§2.6) already swapped in another layout: per-tile surfaces, its own obstacles, portals and jump pads, behind a `state.training.lab` flag. A second arena (the glass hall, §2.7) needs the same swap in real matches, online included.

## Decisions

1. **The floor's shape is shared**: radius, rings of tiles, the wall, spawns, orb and sudden death stay in `arena`. An arena is a **layout** on that floor (`ArenaLayout`: name, description, surfaces, obstacles, portals, pads) in `packages/content/src/arenas.ts`; the lab is a layout of the same shape (`LayoutConfig`). Tile indices, fog of war, terrain and snapshots are unchanged.
2. **The match chooses**: `MatchConfig.arena?: ArenaId`, `classic` when left out, so every existing caller, test and replay keeps the stone arena. The layout on is derived, not stored: `layoutIdOf(state)` = the lab while the training range has it on, else `config.arena`. Surfaces per tile are painted once per layout at load (`surfaces.ts`); queries stay O(1).
3. **Online**: the host's pick travels in `matchStart` (`arena`, optional and validated with `isArenaId`; a guest that does not know it plays `classic`). The config is also in the first snapshot, as before.
4. **New objective kinds are flags on existing obstacles** where the rules match one: a resonator is a `stone` pillar with `resonator: true` (it blocks like a pillar and rings out when broken); a glass pane is `wood` with `glass: true` (presentation only). A new obstacle kind is added only when the collision or sight rules differ.

## Consequences

- Adding an arena is a content change: a layout in `arenas`, a symmetry test, a batch run (`pnpm sim:batch [n] [difficulty] all <arena>`).
- The orb moves now (`orb.vx/vz`, `rules.orbPush`), on every arena; its spawn point is the centre on every layout. A layout that wants it elsewhere would add an orb position to `ArenaLayout`.
