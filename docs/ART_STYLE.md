# Art Style Guide

The approved look for champions, portraits, ability icons and the arena. What a champion *is* (kit, slot roles, stats) is in
[`GAME_DESIGN.md`](GAME_DESIGN.md) §5 and [`champions/`](champions/); how the files are produced is in [`assets/art/README.md`](../assets/art/README.md).

## 1. Principles

1. **Hand-drawn, inked.** Everything looks drawn with a brush pen and coloured flat: not painted, not rendered, not vector.
2. **One palette per champion.** A champion's colours belong to that champion alone, everywhere they appear.
3. **Silhouette first.** A portrait is recognised by its outline; an icon is recognised by its outline at 52 px.
4. **Heroic exaggeration.** Nobody is drawn with realistic proportions.
5. **Less.** When in doubt, remove an element. Noise is the usual failure, emptiness almost never is.
6. **Camera first.** In the game everything must read from the game camera (about 60° down) at gameplay zoom.

## 2. Line and colour

| | Do | Don't |
|---|---|---|
| Line | Bold black ink outline with a lively, uneven weight; angular brush-pen strokes | Thin uniform outlines; no outline; clean vector curves |
| Shading | Hard-edged cel shading in flat shapes; hatching and dry-brush ink on the shadow side | Soft airbrush gradients, painterly blending, 3D-render lighting |
| Colour | Saturated flat fills from the champion's palette; one highlight colour | Rainbow accents; colours borrowed from another champion |
| Surface | A little paper grain | Photo textures, glossy plastic, glow bloom |

## 3. Palettes

A palette is **two or three colours plus one metal**, and a dark flat **icon background**. The champion's clothes and
gear, the 3D model, the ability icons, the select tile and the signature `color` in content (telegraphs, VFX, UI
accents) all come from it.

| Champion | Colours | Metal | Icon and tile background | Signature `color` |
|---|---|---|---|---|
| Pyra | crimson, ember orange, flame yellow; violet lining | dark copper | deep wine-maroon `#3a0d14` | `#ff7a2b` |
| Grakk | cold steel, deep navy blue | polished gold | dark slate-navy `#141d33` | `#ffc93c` |
| Krom | moss green, weathered sandstone grey | bronze | dark moss `#16241a` | `#8fc46b` |
| Lune | lilac, deep indigo; moon-white hair | silver | dark indigo `#1a1730` | `#b9a4ff` |
| Gochu | chili-coral pink, creamy noodle-white | black cast iron | deep plum `#2b1020` | `#ff5c8a` |
| Hystrix | umber-brown fur, bone-white quills with venom-magenta tips | blackened iron | dark forest umber `#1e1712` | `#e455c8` |
| Tala | patina green, sun-bleached canvas | brass | dark verdigris `#0f2a26` | `#40d9a0` |
| Phalena | ash grey, soot charcoal; foxfire sulphur-lime (lantern light, eye-spots) | pewter | dark soot-olive `#191b10` | `#d4e35a` |
| Chanchu | cobalt blue with black blotches, cream belly | nickel | deep cobalt `#17307a` | `#4d7dff` |
| Trill | royal violet velvet, ivory cream; glossy black chitin | rose gold | deep violet `#3b1a6e` | `#9b5cff` |
| Tenebra | tallow ivory wax, oxblood wine cloth; pale ivory flames | old dark tin | dark tallow brown `#3d3420` | `#f3e3b3` |
| Jana | black and white in bold blocks, a deep-violet sheen on the black | chrome (a mirror) | dark charcoal `#2a2a31` | `#e9eef5` |
| Senba | peach-salmon paper, cream paper, charcoal ink grey | none: black lacquer clasps | dark terracotta `#5a2a22` | `#ffb6a3` |
| Atrax | tawny sand fur with soot-black bands, bone white; pale silk | none: bone hooks | dark ochre brown `#4a3a1c` | `#c7a36a` |
| Rosmar | storm slate blue-grey hide, ivory tusks, tar-black oilskin; hemp rope | rusted iron | dark slate blue `#24384a` | `#8fb3c9` |
| Borza | dark spruce green, russet fox-red, cream white; antler-ivory and bone | blackened silver | dark russet brown `#43200f` | `#f5913e` |
| Solara | ivory enamel, royal blue cloth, saffron mantle | yellow gold | dark navy `#102451` | `#ffcd44` |
| Zari | ivory porcelain, black lacquer and raspberry satin | gold joints and stitches | aubergine `#300e26` | `#f23877` |
| Efua | bright turquoise cloth, sunflower-yellow pattern | none: black ebony and white cowrie | dark teal `#0b2f33` for abilities, sunflower `#fdc802` for the select tile | `#19d3da` |

Rules for a new palette:

- No two champions share a dominant hue, a metal or an icon background. If the new palette sits next to an existing
  one on the colour wheel, pick another.
- Reserved, not available as a champion's glow colour: ally cyan `#39d0ff`, enemy red `#ff4d3d`.
- The palette is decided before any art is made and is written into the table above.
- Borza's fox orange breaks the first rule, and is open: her signature `color` sits next to Pyra's ember orange on
  the wheel (her coat's spruce green is her largest colour, but it sits on Tala's patina, and her cream and ivory on
  Tenebra's and Jana's). The fox was in the art the owner chose (her cap, the Hound's coat) before the palette was
  written in. Until it is settled, check her telegraphs and shots beside Pyra's.
- Tala's patina green is the closest call in the table: it sits between Krom's moss and the ally cyan, her brass is
  next to Grakk's gold, and her icon background next to Krom's. It was taken because the gap it sits in is the widest
  one left on the wheel. Her slot icons were checked at 52 px beside Krom's and hold: her background reads teal, his
  moss, and brass and patina are nothing like his sandstone. Her telegraphs next to an ally ring are still to check.
- **The seven rows from Chanchu to Rosmar came with their portraits** (December 2026: the owner's pick of two concepts each,
  `art-source/characters/<id>/concept_{a,b}_portrait.webp`), after the wheel was full. They are told apart by value and
  by what they are made of more than by hue, and several break the rule above knowingly, to be looked at on screen
  before any icon is drawn: Trill's violet and the violet sheen on Jana sit beside Lune's lilac; Chanchu's cobalt sits
  between Grakk's navy and the ally cyan; Tenebra's ivory and Jana's white are both near-white signature colours (one
  warm, one cold); Tenebra's oxblood cloth is next to Pyra's crimson; Atrax's tawny fur is next to Hystrix's umber. Their
  tile backgrounds are a notch lighter than the first eight's, each the dark tone of its champion's own colour, so that
  none repeats an older one. Senba and Atrax carry no metal.
- Phalena's foxfire sits in the last gap on the wheel, between Grakk's gold and Krom's moss. It is the only saturated
  colour she has (the rest is ash and soot, the dullest palette in the table), so it carries her on its own: check
  her telegraphs beside Krom's. Her pewter is dull and dark, next to Lune's bright silver. Her plain icons hold
  beside Krom's (soot-olive reads near black, his moss green), but her two bright tiers do not by colour alone: her
  foxfire sunburst and companion ground sit next to his lime sunburst and spring green, and only the objects tell them
  apart.

## 4. Characters

- **Anyone can be a champion**: humans, beasts, constructs, spirits. A non-human champion exaggerates whatever makes
  it that creature.
- **Proportions are pushed.** Women are drawn as glamorous heroines: adult, with a pronounced feminine figure and a
  deep neckline. Men get the same treatment in their own key: broad, heavy, scarred.
- **Expression carries the character**: a smirk, a grin, a glare. No neutral faces.
- **In the game** a champion is a stylized 3D model with a strong silhouette from above, a team-coloured ring under
  its feet and a facing arrow.
- **The art is the design; the placeholder model follows it.** A champion is designed as a character first (who they
  are, what they wear, what they carry), with the clarity of a MOBA or arena-brawler hero: one archetype readable at
  a glance, one or two oversized signature pieces (Krom's crenellated helmet and pauldrons, Lune's crescent and
  floating hair). The primitive model in `apps/client/src/game/render/Units.ts` is then given the same gear and the
  palette's colours; it is never the reference for the art.

## 5. Portraits

Two per champion, the same character in the same outfit:

| | Cutout (`portraits/`) | Select tile (`tiles/`) |
|---|---|---|
| Used | Main menu, beside the champion's name | Champion picker |
| Framing | Waist-up, three-quarter view turned slightly left, looking at the viewer; weapon and hands in frame | Head and shoulders, same angle; the face is about half the height; headgear may be cropped by the top edge; no weapons or hands |
| Background | Transparent; cropped by the bottom edge only, empty margin on the other three | The palette's flat background colour with one big darker angular shape behind the head |
| Size | 1024×1536 | 512×512 |

## 6. Ability icons

An icon is an **emblem of one object**, not a small illustration of the ability going off. There are three tiers, and
the tier must be readable before the picture is.

| Tier | Slots | Background | Colour | Shape in the UI |
|---|---|---|---|---|
| **Plain** | LMB, RMB, Space, Q | The palette's dark flat background, empty | Three colours plus ink | Square |
| **Companion** | E | One flat **bright** colour, empty (Pyra: violet; Grakk: gold-yellow, but the Hound's `paw` is on bright fox orange `#f5913e`, the huntress's, who takes it; Krom: spring green; Lune: periwinkle blue; Gochu: coral-rose; Hystrix: tawny ochre; Tala: canvas cream; Phalena: bright foxfire lime; Chanchu: azure blue; Trill: peach; Tenebra: dusky rose; Jana: silver-white; Senba: light peach; Atrax: warm sand; Rosmar: sea-slate blue) | Full colour, four or five | **Round** |
| **Ultimate** | R | **Bright sunburst** of wide inked rays in the palette's hot colours | Full colour plus a white-hot highlight | **Bigger square in a gold frame** |

Rules for every tier:

- **Exactly one object**, centred, about 80% of the frame (85% for the two heavy tiers), with a solid closed
  silhouette and a thick ink outline.
- Inside the silhouette: three or four large flat shapes, one highlight, a few hatch strokes. No small details.
- **Nothing around the object.** No glow, no halo, no speed lines, no sparks, no dust, no debris. The ultimate's
  sunburst is its background, not an effect, and it is the only one.
- **One trail is allowed when motion is the meaning** of the ability (a swing arc, a leap arc, a spin). One, and it
  is part of the silhouette.
- The **companion** icon shows what the kit's R puts on the field (`GAME_DESIGN.md` §5 "R"), large. A creature is a
  portrait: its head and shoulders, looking at the viewer, with an expression. A thing (a totem, a fork, an anchor, a
  snuffer) is drawn as the object itself, with weight and presence: no face, eyes, mouth or limbs are added to make a
  character of it.
- The **ultimate** must be the loudest thing in the row. If it does not win a squint test against the other six,
  redraw it.
- The four plain icons of one kit share a palette and a background, so they differ in **silhouette**: a dart, a ball,
  chevrons, a ring, a shield. Two icons of one kit never share an outline.
- An icon that shows the champion's gear shows the same gear as the portrait.
- Judge every icon at 52 px next to the rest of its kit, not at full size.

## 7. Interface

Controls are drawn the same way as the art: flat, outlined, a little heavy. The look was chosen in December 2026 from
four generated directions (inked plates, taken; arena banners, a comic page and a woodcut poster, left): the interface
is a set of inked plates on dark umber, and the champion art is the loudest thing on every screen.

- **Outline**: a solid ink border (`--outline`, 2.5 px) on every button, tile and plate.
- **Depth is an offset, not a blur**: a solid ink shadow straight below the element (3–7 px). No soft drop shadows,
  no glow, no glass blur. A pressed button moves down into its shadow; a selected one rises out of it.
- **Fill**: flat. The main button has one hard-edged highlight band across its upper half; nothing has a gradient.
- **Colours**: dark umber plate (`--plate`) for idle controls, bone (`--ink`) for the selected mode, gold for a
  selected option, fire orange for the one main action on a screen. Champion colours appear only on things that
  belong to a champion (their tile ring, their kit).
- **Icons** on controls are drawn emblems on a transparent background, one object each, following §6 (plain tier).
  An idle control shows its icon desaturated; hover and selection bring the colour back.
- **Panels** (`.panel`): the same plate at a larger size: a near-opaque umber fill, the ink outline, a 7 px solid ink
  shadow below, and a thin bone rule 10 px inside the edge (`outline` with a negative offset). No backdrop blur and no
  soft shadow: a dimmed screen behind a panel is enough.
- **Type**: three faces, each with one job. **Knewave** (`--title`) for titles only: the champion's name in the menu,
  Fight, Paused, Victory and Defeat, the main button of the pause and end screens; it carries a solid ink drop below
  (`text-shadow: 0 4px 0 var(--outline)`). Knewave has Latin letters only: Russian titles are set in
  Shantell Sans 800 italic, the closest Cyrillic face to it (`assets/fonts/README.md`). **Russo One** for numbers and short labels (stats, the score, the round
  chips, the HUD). **Rubik** for everything that is read (descriptions, table cells, buttons that are not the main
  action). Small labels over numbers are uppercase with a little tracking (`HEALTH`, `DAMAGE`).
- **Logo**: the brushed wordmark `assets/art/ui/logo.webp` (bone letters, ink outline, one fire-orange swoosh), top
  left of the menu and of the end screen. It is drawn art, not a font: generated like the rest (`assets/art/README.md`).
- **Team colour** marks a side, never fills a block of text: the edge of a row, a round chip, the score's digits.
  Numbers in a table stay bone; a name may take its team's colour where nothing else says the side.
- **Gold** marks the one best thing on a screen: the selected option, the MVP badge (with its crown) and the MVP's
  score.

### Screens

- **Main menu**: logo, the champion tiles, the champion's localized epithet, name (title face), blurb, the kit row (no stats for
  now). Melee, Ranged and Support have small headings without dividers. Use at most six portraits per row,
  wrapping within each group. **Random** belongs to no role: a plate across the whole width under the last group,
  gold when picked; picking it moves none of the tiles. The faces shrink with the window's height so that the column
  fits without scrolling. Match the colours of mechanics in ability text, tooltips and the kit sheet.
  All tiles stay selectable. Show cooldown with a clock beside the skill name. Use the arena's gold
  energy plates above the buttons, including the EX price while Shift is held.
  **Try** and **Combos** stack beside the name and share its height. Try opens the training range.
  Combos swaps the blurb and kit for the weakness and two inked plates. Show two ability icons
  for the first play and three for the second, with gold arrows and keys. Both views share the same
  space so the tiles stay still. Random hides the actions. Keep the cutout portrait on
  the right over the arena; the player's name as the first plate of the top bar. At the
  bottom the play area (540 px): an unboxed status line in small Russo One capitals (a green dot, players online, queue for the selected format on the right), then one plate holding the format as a segmented switch (gold pill for the picked one),
  the arena chip (a strip of the accepted arenas' stills and their count) and the **Quick match** button, fire,
  full width, 72 px, its label in the title face, no subtitle. While it searches the plate turns to the clock: a
  spinning ring, "Searching · 2v2" in fire, the time in Russo One, Cancel. Under the plate two doors, **Rooms** and
  **Practice**: umber plates with the mode's drawn icon, a label in Russo One capitals and a line under it, an arrow.
  Every control is drawn like the champion tiles: rounded, ink outline, the hard-edged highlight band, a solid ink
  shadow. Chosen in December 2026 from mockups (variant A of three: one main button over two doors).
- **Sheets** (Rooms, Practice): a panel over the menu's right side, the kit staying in sight; a round arrow in front
  of its title leads back, Esc too. No cross: a sheet is a place one came into, not a window to dismiss. Practice
  stands in the play bar's place and the two doors go while it is open (they lead out of the bar, and beside an open
  sheet they only pull the eye): tabs (bone for the open one), format, skull pips, the arena as a card with its
  still, and the main button.
- **Rooms**: the list is the screen. In the sheet's head, after the title and the count of open rooms: the way in by
  a code (a field and its button) and the one fire button, **Create room**. The form that makes a room is a window of
  its own over the sheet (name, format, against, arena, a private switch; Cancel and Create), so the format's strip
  is on the screen once at a time: with the form beside the list, the list's filters and the form's settings were the
  same gold strips twice and read as one control. The filters are drawn as what they are, not as settings: a line of
  quiet chips over the list (`.levels.quiet`: no plate, the picked one bone on ink, never gold), each group opening
  with its own "any" ("Any format", "Any opponent"), "Hide full" at the right end; they are there only while a room
  is. Each room is a row: the arena's still, the name over the arena and the host, the format and the opponents as
  chips, the seats as tiles in team colours with their count, and one button: **Join** in fire, **Watch** as a plain
  plate for a full room (another action, another button), a "Playing" chip for one in a match; a row nobody can sit
  in steps back. No room yet: the doors' icon, a line and the same Create button in the middle of the sheet.
- **Room lobby**: a labelled arrow, **Leave**, in front of the room's name in the title face, its code as a gold key
  chip, Copy link on the right. Under the head, what the room plays: for the host the controls on a plate of their
  own (format, against, the bots' difficulty, the arena); for everyone else the same as a line to read (the arena's
  still, the format and opponents as chips, the arena's name, who the host is), never as greyed controls. Then the
  two teams side by side with VS between them, each a column of seat rows (the team colour down the left edge, the
  champion's tile, the name, a tag: Picking, Ready, Away, Bot; a long name gives way, "you" and "host" never do); an
  open seat is dashed with "Sit here". The spectators a dashed band under them; one main button; the chat on the
  right.
- **A status's popup** (`ui/RichText.tsx`, the menu's kit panel): a status in a description carries a dotted rule
  in its colour; pointed at or focused, a small inked plate stands over it (under it where there is no room), a tip
  toward the word: the status's colour down its left edge, its tag as over a health bar, its kind in small capitals
  (control, debuff, buff, stance) and what it does in a line (`StatusDef.description`). Only in the menu: in a fight
  the pointer aims.
- **Cursor** (`game/cursor.ts`, drawn by `tools/art/cursors.ts`): one drawn crosshair for every champion, over the
  fight and its HUD, 56 px with the point of aim in its middle: four blades pointing in, the interface's ink outline
  (a little heavier than a button's, to hold on fire and ice), bone fill lit from the upper left. Nothing in the
  middle, so that what is aimed at is seen between the points; no team colour in it (cyan and red say whose a thing
  is) and no glow. It is the only sight: nothing is drawn on the floor under it.
- **Match found** (`ui/MatchFound.tsx`): the menu dimmed, "Match found" in the title face in gold, the two teams'
  tiles (the viewer's own ringed gold) with VS between them, the arena's still with its name, and the seconds left.
- **Arena stills** (`assets/art/arena-thumbs/<id>.webp`, 480 × 270): what the pickers show of an arena, taken from
  its demo fight from above (`assets/art/README.md`).
- **Loading** (`ui/LoadingScreen.tsx`, the same markup in `index.html`): the arena floor from above, all but dark
  (`ui/loading-bg.webp`), the logo in the middle, and the logo's own fire swoosh is the progress bar: the letters
  (`ui/logo-plain.webp`) over the swoosh alone (`ui/logo-swoosh.webp`, the same 760 × 347 canvas), drawn dark where it
  is still to load and painted fire from left to right as the menu loads, so that at 100 % it is the menu's logo.
  "LOADING" under it in Russo One capitals with the ink drop, and one tip at the bottom (`loadingTips`, numbers from
  the rules, in the descriptions' markup).
- **Pause** (`ui/PauseMenu.tsx`): one narrow panel centred over the dimmed fight: the title with a short rule under it,
  then the buttons stacked full width: **Resume** (the main action), Sound, Settings, Leave match; a bone keycap hint
  under them (`Esc` resume). No portrait: the player is in the middle of a fight and the panel stays small.
- **Between rounds** (`game/Hud.ts`, chosen in December 2026 from mockups: a centred card over a quieter one at the
  MVP's frame): the round's title in the title face (gold won, enemy red lost), and under it one inked plate, the side's
  colour down its left edge: the portrait in a ring of that colour, the name in Russo One with the gold MVP badge, and
  three numbers under small uppercase labels (damage, protection, control). Over the countdown's digits the round's number in Russo One
  capitals and, at a match point, the title face in the colour of the side it belongs to (fire for the final round).
- **End of the match** (`ui/EndScreen.tsx`): the arena all but dark behind it; the viewer's cutout portrait standing
  at the left edge, a small back-to-menu button above it; on the right the result (title face, gold for a victory, enemy red for a defeat),
  the series score lettered like the title, no plate (each side's digit in its colour, inked strokes), one chip a round
  after a gold **Match** chip (won cyan, lost red, a replayed draw umber; the picked one lifted and ringed in gold, the
  board shows that round or the whole match). Six tabs select Overview, Combat, Resources, Accuracy, Actions or Ultimate;
  the selected one has a thin gold edge. The board is the one of Tab in a fight: one inked panel, a darker head with a
  card a champion (face, name, kills and deaths, player, title; the viewer's a shade lighter), then a row a figure, the
  teams' bars mirrored out from its name in the champions' own colours with ink numbers (the viewer's at full colour, the others'
  worn down toward umber), the sums in Russo One, gold for
  the team ahead. Accuracy's bars are muted places filled from the middle. It is as tall in every view. A pressed
  champion stays lit and the others dim. Under it **Change champion** (opens the champion picker in the board's place)
  and a wide fire **Rematch** showing the next pick (a question mark for Random), then online readiness.
  Below 860 px the portrait goes and the column centres; on a phone a row's name and sums stand over its bars.
- **Not used**: banners, ribbons and laurels behind titles, parchment or stone textures, slanted panels. They were in
  the other directions; a title is its lettering and the ink below it.
- **Motion**: nothing cuts. A champion swap moves the old portrait out before the new one comes in and cross-fades the arena (never through black);
  durations stay under half a second, and `prefers-reduced-motion` turns them off.

## 8. Arena

The arena frames the fight. `render/World.ts` draws obstacles and the orb, `render/Floor.ts` handles paving and
walls, and `render/sets/Scenery.ts` builds the surroundings. Each look in `render/arenaLook.ts` uses drawings from
`assets/art/arena/` (see the Arena section in `assets/art/README.md`). See the [arena visual audit](ARENA_VISUAL_AUDIT.md)
for the model and effect passes, including the distinction between live assets and loading fallbacks.

The centre carving is drawn at half opacity, with a baked shade that deepens under the rune band.
The clock and team ownership colours go on top at full strength. Edge shading belongs to the paving,
below the playable surface markings. The Quay uses cool cobbles between its pale kerbs.

- **A look per arena** ([ADR 0024](adr/0024-arena-looks.md)). The layout (`packages/content`) says what stands where
  and what it does; the look says what it is drawn as, and changes nothing in a fight. Each is drawn after a
  Battlerite arena: big readable shapes, hand-painted detail in a narrow range of values.
  - **Stone Arena, an overgrown garden court** (Orman Temple, Dragon Garden): a painted paving of ring courses.
    The crop centres the setts around the rune band. In the lab the exposed inner stone frames the orb socket.
    Its sight-cutting walls are old masonry under ivy (`render/IvyWall.ts`), its hedges clipped box in planters of
    the same masonry, their top edges cut back and their tops the lighter tone (`render/Hedge.ts`), its columns the
    same masonry in courses on an octagonal plinth, an urn of ivy on the capital in place of a brazier
    (`render/GardenColumn.ts`), and on the arena wall a low stone plinth with stone piers, wrought-iron panels and
    lanterns (`render/Rim.ts`). Flowering arches frame a garden valley with drifting petals and haze.
  - **The Forge, a foundry under the ground** (Blackstone Arena by day, Mount Araz's fire grates): a radial floor of
    dark slate banded with iron, the rifts in iron-bound troughs painted into it, anvil walls of basalt bound in iron
    with a row of teeth on a steel cap and a seam of embers at the foot (`render/ArenaWalls.ts`), a toothed wall
    with a brazier on each corner, embers rising. Chains and smoking crucibles hang over rivers of molten metal.
  - **The Frost Gates, a frozen court** (Blackstone by night, under ice): lake ice over old paving, walls of sawn ice
    under snow with icicles, the arena wall under snow with a glowing ice crystal on each corner, cold light, blue
    fire in the braziers and falling snow. Faceted glacier spurs overlook floes and the aurora reflected in the fjord.
  - **The Mill Quay, a street in an old town** (`render/sets/Quay.ts`, [ADR 0025](adr/0025-streets-and-scenery.md)):
    cobbles in courses and in rings round the yard, masonry banks, half-timbered houses standing out of the far canal,
    a dead-end court between buildings at each end, and a low wall with lanterns on the near side.
    Two oak waterwheels turn behind the far bank. Pennants fly above their awnings. The canals wind between
    the roofs of the lower town.
  - **The Press** sits inside a brass and iron machine hall. Four gears flank the moving walls and turn with
    the mechanism. Steam drifts up from the pipes beyond the playable floor.
  - **Thunder Court** is a lantern-lit mountaintop temple. Maple leaves drift across layers of low cloud.
    Banners ripple and bell cords swing. The two drums keep their bright bands for the bounce and reply cues.
- **Shape is geometry, surface is a drawing.** What gives a building its silhouette and its shadows is modelled, in
  simple shapes: an upper storey that juts out, corner posts, sills and shutters, an awning, a sign on a bracket, a
  roof's fascia and barge boards, a dormer, a chimney; a gate's buttresses and battlements; a wall's buttresses. A
  front that is only a picture on a box looks flat from every camera but the one it was drawn for. What is flat on
  the real thing stays a drawing: plaster, beams between posts, glass, planks, joints of masonry.
- **Drawn detail is a drawing.** Where a surface needs more than a flat tone (paving, masonry, ironwork, leaves,
  boards, timber, a crate, riveted iron, steel plate, snow, carved stone, an awning's canvas), it gets a hand-inked drawing as its texture, in the
  champions' line and flat cel fills, never a photo texture, never noise and never a pattern painted on a canvas in
  code. A drawing that repeats is laid in meters (`masonryBox` in `render/ArenaWalls.ts`, `timberBox`,
  `cylinderInMetres` and, for any other shape, `laidInMetres` in `render/kit/drawn.ts`), the grain of wood along the post or beam; one drawn whole (a crate's face, one
  dressed block of the rim) is laid once on each face. Where it replaces a flat tone, it is tinted to keep that tone
  (`underDrawing`), so the arena's values do not move; in a welded scene whose parts each have their own colour (a
  house's beams, a statue's stone, a yard's grass), the part keeps its colour as a vertex tint over one shared drawing
  (`drawnPaint`, `underDrawingPart`), so the scene still welds into one mesh per drawing. The drawing carries its own ink line, so a card of ivy or iron gets no outline hull; solid blocks keep
  theirs. Leaves and ironwork are flat cards cut out by alpha (hard edges, no blending), cel-shaded like the rest.

- **Same look.** Every solid part is cel-shaded with the champions' toon material and lined with the same ink
  (`addInk` with `smooth`, so a block's outline stays closed at its corners). The line is a little heavier than a
  champion's (`ENV_INK`): at the champions' weight it all but vanishes on a big block seen from the game camera. The
  champions still read first, by colour.
- **Quiet palette.** Greyed stone (warm grey-beige), dark umber wood, iron. Low saturation and a narrow range of
  values, so a champion's palette is the loudest colour on screen. No champion's dominant hue, and never the reserved
  ally cyan or enemy red. The only saturated colours are fire (braziers, lanterns, rifts, an anvil wall's seam of
  embers, the glow far below in the chasm; blue fire and blue crystals on the Frost Gates) and the blue of the orb (a crystal in rune rings, `assets/props/orb.glb`), which is an objective and is lined
  like a champion. **Ivy is the one exception to "no champion's hue"**: it is green, and so is Krom. It is kept
  darker and greyer than his moss (`IVY_TINT` in `render/Ivy.ts`), and it grows on walls and the fence, where nobody
  stands, never on the floor a champion is read against. The Stone Arena's hedges are the same green, as quiet
  (`LEAF_SIDE`, `LEAF_TOP` in `render/Hedge.ts`), and stand in stone planters, never on the bare paving.
- **The stage is toned down under the champions.** Whatever the drawings and colours, everything the arena is built
  of (floor, walls, rim, scenery, a scene's houses) is laid down a little greyer and a little darker than drawn: the
  look's `tone` (each arena sets its own saturation and value in `render/arenaLook.ts`), applied in the stage's
  toon material (`toon()` in `render/toon.ts`). What is read against the arena keeps its colour: the champions and
  their companions, effects, the orb, the powder barrels and bumpers, the training stake (`toon(…, stage = false)`).
- **Lit tops are the lightest face.** From the game camera most of what shows is tops: a wall's cap is its light
  face, its sides step down into shadow. A dark top on a light floor reads as a hole.
- **The floor is for gameplay.** Telegraphs, rifts, surfaces and shadows are drawn on it, so the paving stays
  quiet. The plain slabs: tile seams as a soft ink line, a little paper grain, no pattern, no speckle. A painted
  paving (a look's drawing of the whole floor from above, laid under the layout's surfaces and the dais): stones of
  about a champion's size in ring courses, joints as a soft ink line, one narrow range of greyed values, greyed
  further and darkened toward the wall when it is laid (`paintPaving` in `render/Floor.ts`), nothing on it brighter
  or more saturated than a champion. A rift's crack is the darkest mark on the floor either way, and a rift's warning is sparks out of the crack, not a shape laid on the floor: where it burns is shown by the iron frame it runs in. A dark floor (the
  Forge's slate) is lifted with a wash when it is laid (`pavingWash`): champions and their shadows are read against
  the floor, so it stays a middle value in every arena, and the dais is its lightest part.
- **Keep the clock clear.** Each arena takes one drawing from `dais.webp`. Clip it inside the inner rail
  of the rune band. The socket sits flush with the floor so even the lowest attack marks remain visible.
  `fixtures.webp` carries only the surfaces beneath the moving indicators. Draw pad arrows and drum bolts separately.
- **Light stays local.** `paintFootprints` bakes contact shadows and the warm or icy spill of permanent cover
  into the paving before painting channels, surfaces and objectives. Keep destructible and moving objects out
  of it. The Quay weights lantern reflections at the water vertices and breaks them up with its two ripple samples.
  The garden's ivy, leaf fall and cloud shade share one vertex animation clock, held still for reduced motion.
- **The edge reads.** The wall is darker than the paving, so the edge of the arena is clear at a glance (on ice it
  is the other way round: a wall under snow, lighter than the floor, with the dark of its stone and the chasm behind
  it). A fence keeps that: its plinth is the dark band, the piers and their lit caps mark the line, and the iron is seen through.
  Nothing on the wall is tall enough, from the game camera, to stand in front of a champion on the floor.
- **The background recedes.** Classic, Frost and Quay use top-down paintings projected onto a lower surface
  by the game camera. Use these for scenery with visible ground, including streets, ponds and ice.
  The background moves with the camera and the foundation shades the surface below. Reserve screen-space
  panoramas for distant scenery. Keep movement slow and local to the scenery. Check the silhouette of a champion at the wall from the play camera, especially near wheels and arches.
  Batch repeated mechanisms and use the shared scenery clock for wind, mist and fabric. Reduced motion freezes it.
- **Damage is shown as wear**: worn parts darken toward the palette's dark tone (and wood sags), never by turning
  a champion's or a team colour.

## 9. Checklist for a new champion

1. Palette chosen, checked against the table in §3, added to it.
2. Cutout portrait, then the select tile from it, then `pnpm portraits:small` for the loading screen's copy.
3. Six icons: four plain ones on the palette's background, the companion's portrait, the ultimate on its sunburst. Laid out in a row at 52 px, every silhouette is different and the ultimate is the loudest.
4. Model colours in `Units.ts` and the signature `color` in content match the palette.
5. Files registered in `apps/client/src/ui/art.ts`; looked at in the menu and in the HUD.
6. Set the colour, number of rays, speed and lift in `render/vfx/CombatLight.ts`. Check the hit, EX release
   and death against pale paving. Keep the blue shield ripple and green healing lights consistent across heroes.
