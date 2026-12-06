# ADR 0043: The tests' ground

Status: accepted (December 2026, with the Stone Arena's new layout).

## Context

The sim's tests are scenarios: two champions stood somewhere, a button pressed, what happens checked. They were all
played on the default arena, the Stone Arena, and many leaned on its layout without saying so: a wall 8 m east of the
middle to be slammed into, a crate 4 m out to be hooked, nothing between (0, 0) and (0, 4.5) for a shot to cross,
spawns 24 m apart. When the Stone Arena was laid out again (21 m, hedges and columns instead of the walls beside the
middle, no crates on the dais), 188 tests about kits failed, none of them because a kit had changed.

The arenas are level design: they will keep changing. A kit's tests should not.

## Decision

1. **A kit's tests are played on a frozen ground**, `testGround` (`packages/content/src/testGround.ts`): the Stone
   Arena as it stood until December 2026, its 18 m circle and its spawns. It is a layout like the lab: not in
   `arenas`, so no menu offers it, no look draws it and no translation names it.
2. **A match is on it only when its config asks**: `MatchConfig.testGround`. The sim reads the ground through
   `groundOf` / `groundIdOf` (`floor.ts`), so the wall, the spawns, the obstacles, the shards and the surfaces all come
   from it; `LayoutId` has `"test"` beside the arenas and `"lab"`. No client and no server sets it.
3. **Tests about an arena name the arena** (`arenas.test.ts`, the arena-by-arena checks of `objectives.test.ts`,
   `spawnZone.test.ts`) and are played on it; every other sim test sets `testGround: true`.
4. The test ground is never changed to suit an arena. A test that needs something it lacks places it itself.

## Consequences

- The Stone Arena (or any arena) can be redrawn without touching the tests of a kit; its own tests say what it must
  keep (point symmetry, clear spawns, room between structures, every kind of cover, a bare dais).
- One more layout to keep: it is data only, and frozen.
- A test that passes on the test ground says nothing about how a kit plays on the arenas; that is what a bot batch and
  playing are for (`docs/OPEN_QUESTIONS.md`).
