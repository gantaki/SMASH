# Champion art

Champion portraits and ability icons, served at `/art/portraits/<championId>.webp` and `/art/abilities/<iconId>.webp`.
Ids are registered in `apps/client/src/ui/art.ts`; the menu and the HUD fall back to the line icons in `ui/icons.ts`
for anything not listed there.

| Kind | File | Format |
|---|---|---|
| Portrait | `portraits/<championId>.webp` | 1024×1536, transparent background, waist-up cutout cropped by the bottom edge only |
| Small portrait | `portraits-small/<championId>.webp` | 400×600, the portrait scaled down by `pnpm portraits:small`; the match loading screen's line-up |
| Select tile | `tiles/<championId>.webp` | 512×512, opaque, head-and-shoulders close-up on the palette's background |
| Ability icon | `abilities/<iconId>.webp` | 192×192, opaque, shown at 52–72 px |
| Interface icon | `ui/<name>.webp` | 160×160, transparent, trimmed to the object (the `mode-*` icons of the play bar) |
| Cursor | `ui/cursors/aim.png`, `aim@2x.png` | 56×56 and 112×112, transparent, the point of aim in the middle; drawn in code, not generated: `node tools/art/cursors.ts` (source: `art-source/ui/cursors/aim.svg`) |

`<iconId>` is the ability's `icon` field in `packages/content`, so two abilities that share an icon id share the art.

**What the art should look like** (line, palettes, proportions, portrait and icon rules) is decided in
`docs/ART_STYLE.md`. This file is only the recipe for producing it.

## Where it comes from

AI-generated with the **OpenAI Images** API (`gpt-image-2.6-sunburst`, quality `high`); Hystrix's set and the latest
portraits with the image tool of the `agy` CLI, the same prompts and references written to a `prompt.md` it is told
to follow, the cutout drawn on flat chroma-key green (#00FF00) and keyed out. They are placeholders of
usable quality until M3 brings final-style characters: replace any of them freely, but keep the set in one style.

One style is kept with reference images, not with prompt wording alone. Every image goes through `/v1/images/edits`
with references attached:

- a new **portrait** gets an existing portrait as the style guide;
- a **select tile** gets its own champion's portrait ("draw the same character again … as a close-up");
- a new **icon** gets an existing icon as the style guide, plus its own champion's portrait when the icon shows that
  champion's gear (Grakk's axe and shield).

A reference of another champion carries that champion's palette with it, so the prompt always states the new
champion's palette as strict and names what is forbidden ("no fire, no orange, no red").

## Mode icons

`ui/mode-bot.webp` (Vs bot: a clockwork gladiator's head, brass and iron, amber eyes, a wind-up key) was generated
through `/v1/images/edits` with the other three mode icons side by side as the style reference, `background:
transparent`, "Draw ONE new icon in exactly the same hand-inked style … Exactly one object, centred, large, nothing
around it". Alpha below 16/255 set to zero, trimmed, fitted into 160×160, WebP quality 90. 2v2 keeps the crossed
swords (`mode-duel.webp`).

## Logo

`ui/logo.webp` was generated through `/v1/images/edits` with a crop of the chosen interface mockup as its reference and
`background: transparent`: "the single word SMASH in heavy, slanted, hand-brushed capital letters, bone-white fill
(#f7ebd9) with a thick black ink outline and a small solid black offset shadow, rough dry-brush edges, and one
fire-orange (#ff7a2b) brush swoosh underlining the word". Alpha below 16/255 set to zero, cropped to the letters,
760 px wide, WebP quality 90.

The loading screen cuts the logo in two by colour (`docs/ART_STYLE.md` §7, Loading): `ui/logo-plain.webp`, the letters
with the orange swoosh, its outline and its shadow taken out, and `ui/logo-swoosh.webp`, exactly what was taken out, on
the same canvas, so that the two laid over each other are the logo. Cut from `logo.webp`: orange pixels, grown by
16 px (and 10 px further down for the shadow), minus everything within 5 px of the bone letters. Its background,
`ui/loading-bg.webp`, was generated through `/v1/images/edits` from the chosen loading mockup: "Draw ONLY its
background, with nothing on top: the dark arena floor seen from above, its stone rings, flagstones and the ring of
carved runes … No text, no letters, no logo. Darker toward the edges." WebP quality 72.

## Prompts

Style line, used in every prompt:

> Hand-drawn character illustration for a fantasy gladiator-arena hero brawler: bold black ink outlines with lively,
> variable line weight, angular brush-pen strokes, cross-hatching and dry-brush ink in the shadows, flat saturated
> colour fills with hard-edged cel shading and very few soft gradients, slight paper grain, the visible energy of a
> hand-inked comic or concept-art drawing. Slightly exaggerated heroic proportions, crisp readable silhouette. No
> text, no letters, no signature, no logo, no frame, no border, no watermark.

**Portrait** = "The first reference is the style guide: match its hand-inked line work, hatching, flat cel colouring
and framing exactly", the style line, then:

1. "Character portrait, waist-up, three-quarter view turned slightly to the left, looking at the viewer", and who the
   character is: a written design of the character (age, build, face and expression, each piece of what they wear and
   carry), with "an original champion with the bold, instantly readable archetype design of a MOBA or arena-brawler
   hero". The design comes first and the placeholder model in `apps/client/src/game/render/Units.ts` is made to match
   it, not the other way round (`docs/ART_STYLE.md` §4). Add "Do not copy its character, outfit or colours" about the
   style reference.
2. "Their personal palette, used for everything they wear: …" with the palette from the design guide, and the
   colours that must not appear.
3. "Transparent background, the character is a clean cutout with nothing behind it. The figure is cropped by the
   bottom edge of the image only: leave an empty transparent margin at the left, right and top edges."

**Select tile** = "The reference image shows the character. Draw the same character again, in exactly the same
hand-inked style, same face, hair, headgear, outfit and colours, as a close-up for a character-select tile.", the
style line, then "Square close-up bust portrait: head and shoulders only, three-quarter view turned slightly to the
left, looking at the viewer. The face is large, about half the height of the image; the headgear may be cropped by
the top edge. No weapons or hands in frame. Background: opaque, flat <palette background>, with one big simple darker
angular shape behind the head."

**Icon** = "Use the reference image only as a guide to the drawing style … Do not include its subject, its glow
shapes or its background. Square ability icon, hand-drawn in ink, as simple and bold as an emblem or a sticker.",
then the rules as a list, word for word:

> - Exactly ONE object, centred and large, filling about 80% of the frame, with a solid, closed silhouette and a thick
>   black brush-pen outline of lively, uneven weight. The silhouette alone must tell what it is.
> - Inside the silhouette: three or four large flat colour shapes with hard-edged cel shading, one highlight, and a
>   few confident ink hatch strokes on the shadow side, so it reads as a hand-inked drawing and not as a vector logo.
>   No small details, no texture noise.
> - At most three colours plus black ink.
> - NOTHING around the object: no burst or starburst shape behind it, no glow, no halo, no speed lines, no sparks, no
>   particles, no dust, no debris, no extra arcs or swooshes unless the subject line asks for one.
> - Background: one single flat solid colour, completely plain and empty, edge to edge.

then `Subject: <one object, its direction, and "Nothing else.">` and the colour line:

- Pyra: "Colours: ember orange, flame yellow and crimson, with black ink. Background: flat deep wine-maroon
  (#3a0d14)."
- Grakk: "Colours: cold light steel, deep navy blue and gold, with black ink. Background: flat dark slate-navy
  (#141d33). No fire, no orange, no red."
- Krom: "Colours: moss green, weathered sandstone grey-beige and bronze, with black ink. Background: flat dark moss
  green (#16241a). No fire, no orange, no red, no blue, no purple, no gold-yellow."
- Lune: "Colours: lilac, moon-white and silver, with black ink. Background: flat dark indigo (#1a1730). No fire, no
  orange, no red, no gold, no yellow, no green, no brown."
- Hystrix: "Colours: bone white, venom magenta (#e455c8) and blackened iron grey, with black ink. Background: flat dark
  forest umber (#1e1712). No orange, no red, no yellow, no gold, no green, no blue." The trap icon gets his portrait
  as a second reference (the trap on his belt). His set was drawn for his first, marksman kit; three of its icons
  serve the bruiser kit under new ids (`spray`, the fan of quills; `needle`; `tumble`, the curled-up porcupine);
  the great spike (`impaler`) and `trap` have no ability right now (his `longshot` was replaced by Tala's). Bristle
  (`bristle`, a half-dome of raised quills on a fur base), the Hoglet and the ultimate's ring of quills (`quillburst`:
  sixteen quills pointing outward, bound by an iron band) were drawn on 30 November 2026 with his portrait as the
  second reference. A ring of quills drawn round a ball of fur in the middle reads as a daisy, or, with thin quills, as
  a burr too close to `tumble`; the iron band is what makes it a weapon.

- Gochu: "Colours: chili-coral pink, creamy noodle-white and black cast iron, with black ink. Background: flat deep
  plum (#2b1020). No orange, no yellow, no gold, no green, no blue." Broth Steam (`steam`) is a billowing column of
  stacked cloud lobes: a single curl of steam reads as a worm at 52 px.
- Tala: "Colours: patina verdigris green, sun-bleached canvas cream and polished brass, with black ink. Background:
  flat dark verdigris (#0f2a26). No red, no orange, no fire, no blue, no purple, no pink, no silver steel." Her
  portrait was drawn with Lune's as the style reference and the design written out in full (a brass automaton in the
  shape of a woman, the drum of a revolver as her corset); her tile from her own portrait. Her icons (30 November
  2026) used Lune's `shard` as the style guide and her portrait as the second reference for her gear: the revolver
  (`bullet`), the scoped rifle (`longshot`), the twin barrels with one backward arrow (`kickback`), the wind-up key
  with one turning arc (`overwind`). "Sawn-off shotgun" in a prompt is refused by the image API's moderation; "the
  stubby twin barrels of a steampunk brass hand-cannon" is not.

- Phalena: "Colours: ash grey, soot black, pewter, with ONE glowing accent of foxfire sulphur-lime (#d4e35a), with black
  ink. Background: flat dark soot-olive (#191b10). No orange, no red, no fire, no purple, no lilac, no blue, no pink,
  no brass, no gold, no brown." Her portrait is the B concept of two (`art-source/characters/hush/`, drawn with Lune's
  portrait as the style reference and the design written out in full: a giant upright night moth, four arms, the
  lantern at the chest), her tile drawn from it; the Lantern Moth's icon (background: bright foxfire lime, #cfe35a) is
  the same concept's companion. Her other five (1 December 2026) used Lune's `shard` (Vigil: Pyra's `meteor`) as the
  style guide and her portrait as the second reference: a fat comet of dust with a tail of three puffs (`mothdust`; a
  round head on a thin tail reads as something else entirely), one closed eye with lashes and no fur around it
  (`lullaby`; drawn in fur it reads as a hat), a moth in flight over a dotted trail of dust (`flit`), one wing spread
  like a fan with one gust arc (`wingbeat`), and her pewter lantern with a moth's shadow in the light (`vigil`).

- The seven drafts of December 2026 (Chanchu, Trill, Tenebra, Jana, Senba, Atrax, Rosmar): each portrait is the owner's pick of
  two concepts (`art-source/characters/<id>/concept_{a,b}_portrait.webp`: Chanchu A, Trill A, Tenebra B, Jana B, Senba B,
  Atrax B, Rosmar A), drawn with Lune's portrait as the style reference (and Phalena's as a second one for the creatures) and
  the design written out in full; a first Chanchu A raised one finger and read as a rude gesture ("with all four fingers
  spread wide open, palm to the viewer" fixed it). Each tile was drawn from its own portrait by the tile prompt, with
  the background of `docs/ART_STYLE.md` §3 named as hex.
- Their fifty icons (seven a kit, and Chanchu's Spit Out) were drawn in one pass with the prompts above, each with two
  references: the style guide of its tier (Lune's `shard` for a plain icon, Phalena's `lanternMoth` for a companion,
  Pyra's `meteor` for an ultimate) and its own champion's portrait, "only for the look and colours of their gear; do
  not draw the character unless the subject says so". Colour lines: Chanchu "cobalt blue, pale cream and nickel grey …
  Background: flat deep cobalt blue (#17307a)"; Trill "royal violet, ivory cream and rose gold … (#3b1a6e)"; Tenebra
  "tallow ivory, oxblood wine and dark tin grey … (#3d3420)"; Jana "black, white and chrome silver … (#2a2a31)"; Senba
  "peach-salmon paper, cream paper and charcoal ink grey. Everything is folded paper: flat facets and sharp creases …
  (#5a2a22)"; Atrax "tawny sand, bone white and soot black … (#4a3a1c)"; Rosmar "slate blue-grey, ivory and rusted iron
  brown … (#24384a)". What had to be said twice:
  - **A companion's bright background.** With the plain icons' head ("do not include its … background") all seven
    companions came out on their champion's dark colour. A head of their own fixed it: "match … above all its BACKGROUND
    TREATMENT: one flat, bright, light colour edge to edge", then the colour as hex and "It is NOT dark, NOT navy, NOT
    brown, NOT charcoal". Trill's Fork needed the colour in its subject line as well.
  - **Sunburst rays that are not Grakk's.** "Ivory and pale tallow yellow" and "sand yellow" both came out as his bright
    yellow; "pale ivory (#f5ecd2) and dusky rose (#d98a9a); no yellow at all" (Tenebra) and "tawny sand (#e0bd7c) and pale
    bone white; no bright yellow" (Atrax) did not.
  - Tenebra's Jinx was asked for as two crossed pins tied with thread and came out as a pair of shears tied shut, which
    says the button better and was kept.
  - **A thing on R is not a character** (`docs/ART_STYLE.md` §6). The companion prompt gave Trill's Fork and Tenebra's
    Snuffer a face and wings; the owner had them redrawn. For a thing the prompt is its own: "Square icon of the THING a
    hero's ability puts on the arena. It is an object, not a creature and not a character: NO face, NO eyes, NO mouth,
    NO arms, NO legs, NO clothes on it. One object, centred, filling about 85% of the frame, with a thick black ink
    outline, drawn with weight and presence", on the same bright flat background. Rosmar's Anchor came out plain the
    first time.
  - Atrax's Pounce was first a jumping spider in a leap; he is a man in a spider's mask, so it is "a masked assassin
    leaping, seen from the side … A man, not a spider".
  - Atrax's rework (5 December 2026) drew three in the same way and removed `snag`, `kite` and `ricochet`: Silk Spray
    (`silkspray`, a fan of five sticky strands out of one point, each ending in a glob; Lune's `shard` as the style
    guide), the Web (`web`, an orb web between two stakes, the thing prompt on bright sand #fbd28c; Phalena's
    `lanternMoth`) and Frenzy (`frenzy`, his mask snarling, eight eyes blood red #c8322f, on the ultimate's sunburst;
    Pyra's `meteor`), each with his portrait as the second reference.
  - On 6 December 2026 the Web gave way to the Grapple Stake (`stake`, the thing prompt on the same bright sand
    #fbd28c: a tall stake upright, a black lacquered shaft banded with iron and wrapped in bone-white silk, a faceted
    iron foot driven into cracked flagstones, a flat hexagonal steel top with bone hooks curling down; the Web's icon as
    the style reference, his portrait as the second), and `web` was removed.

A motion ability names its single trail in the subject and marks it "(asked for)": "ONE clean crescent swing arc
behind the blade (asked for)". Without that the model either drops the trail or adds three. Grakk's Axe Throw
(`axethrow`) is the axe inside ONE circular spin trail: a full ring, so it does not share Cleave's crescent outline.

**Companion icon** (R: what the kit puts on the field; for a creature, and for a thing see the note on the seven drafts below) replaces the icon rules with: "Square icon of a hero's COMPANION creature … It is a character
portrait, livelier and more colourful than a normal ability icon. The creature's head and shoulders, centred, filling
about 85% of the frame, looking at the viewer, full of character, with a thick black ink outline. Full colour: four
or five saturated colours plus black ink and one highlight. Background: one flat, BRIGHT, saturated colour filling
the whole square: <colour>. Plain, nothing else in it." Pyra: bright violet-purple. Grakk: bright gold-yellow.
Krom: bright spring green. Lune: bright periwinkle blue. Tala (the Ticker, drawn from its model in `Units.ts`: a brass
bomb shell, a patina band with the eyes, a fuse light, a key in its back, four iron legs): bright canvas cream
(#f2e6c4). Hystrix (the Hoglet; the Owl, his first companion, with the Owl's model
reference `art-source/characters/owl/reference.png` as a second reference): tawny ochre (#d9a441).

**Ultimate icon** (R): "Square icon of a hero's ULTIMATE ability … It must look much heavier, brighter and more
powerful than a normal ability icon. One big object, centred, filling about 85% of the frame, with a solid closed
silhouette and an extra-thick black ink outline. Full, rich colour: four or five saturated colours plus black ink and
a white-hot highlight. Background: BRIGHT and saturated, filling the whole square: a bold hand-inked sunburst of wide
alternating rays behind the object, in <colours>. The background is clearly lighter than the object's outline, never
dark. No small clutter … The sunburst rays are the only thing besides the object." Pyra: hot yellow and bright
orange rays. Grakk: bright gold and pale yellow rays. Krom: bright lime green and pale yellow-green rays. Lune: bright
lilac and pale silver-white rays. Hystrix: hot venom magenta and pale pink rays. Tala (the drum of her revolver, end-on,
six white-hot slugs): bright patina mint green and pale cream rays. Phalena (her lantern): bright foxfire sulphur-lime and
pale cream-yellow rays. Saying "twelve wide straight rays with hard inked edges, flat colour, no gradient, no vignette,
exactly like the reference's sunburst" keeps the model from fading the rays into a soft glow.

**Interface icon**: the plain icon rules with "Three or four flat colours plus black ink" and, instead of the
background line, "Transparent background: the object is a clean cutout with nothing behind it and an empty margin on
all four sides."

## Arena

Drawings an arena's look uses as textures (`apps/client/src/game/render/arenaLook.ts`; what they should look like:
`docs/ART_STYLE.md` §8), served at `/art/arena/<id>.webp`. `arenaLook.test.ts` fails if one a look names is missing.

The `arena/<id>-sky.webp` files contain two kinds of scenery. Classic, Frost and Quay use top-down
paintings on horizontal planes below the playing surface. Their scale and elevation in `ArenaSky.ts`
control the parallax. The remaining arenas use panoramas. The temple banner seams and bell cords
in `SkyCloth.ts` use positions in the Thunder painting. Quay pennants attach to the mill roof masts.

When replacing a floor drawing, measure the ring just outside the dais in source pixels, with y down.
Set `paving.centre` in `arenaLook.ts` and use a crop `span` with the ring's width-to-height ratio. Keep the
crop inside the image. In the lab, check the innermost seam against the socket and set `labCentre` if it
differs. The Press uses the midpoint between its iron bands. The Quay lays cobbles in circular geometry.
For `dais.webp`, measure the socket surround inside each cell and update `INLAY_CENTRES` in `Floor.ts`.
The socket, rune band and gameplay markings all stay at their world coordinates.

| File | What | Format |
|---|---|---|
| `arena/<id>-sky.webp` | Terrain for Classic, Frost and Quay | 1254×1254, opaque WebP |
| `arena/<id>-sky.webp` | Panoramas for Thunder, Forge and Press | Thunder 2048×1024, others 1254×624 |
| `arena/roses.webp` | Rose foliage on the garden arches | 512×512, opaque WebP |
| `arena/glacial-ice.webp` | Veins and highlights on the faceted ice spires | 512×512, opaque WebP |
| `arena/oak.webp` | Wheel paddles, beams and timber rims, grain along v | 512×512, opaque WebP |
| `arena/bronze.webp` | Worn gear teeth, rivets and fittings | 512×512, opaque WebP |
| `arena/companions.webp` | Shared equipment, fabric, ceramic, fur and quill drawings for six summons, indexed by `TILE` in `kit/CompanionModels.ts` | 1024×1024 WebP, 4×4 grid, 256 px cells |
| `arena/lab.webp` | Ice, water and mud above hot stone, conveyor slats and grass. The arrows follow the sim | 1152×768 WebP, 384 px cells composited into the training floor |
| `arena/dais.webp` | Inner stonework in two rows of three. Classic, Forge, Frost above Quay, Press, Thunder | 1536×1024 WebP, 512 px cells composited into the floor canvas |
| `arena/fixtures.webp` | Socket and jump pad above drum skin and coals. Arrows, clocks and lightning remain separate | 512×512 WebP, four 256 px cells sampled by `fixtureFace` |
| `arena/floor-thunder.webp` | Slate paving and gold inlay for Thunder Court | 1024×1024, opaque WebP |
| `arena/floor-garden.webp` | The Stone Arena's paving, the whole floor from above | 2048×2048, opaque, WebP quality 82, laid from wall to wall (44 m) |
| `arena/floor-forge.webp` | The Forge's floor: dark slate laid as a radial star, three bands of riveted iron | 2048×2048, opaque, WebP quality 82; laid over the hexagon out to its corners (48.5 m) |
| `arena/floor-frost.webp` | The Frost Gates' floor: lake ice over old paving, blown snow toward the edges | 2048×2048, opaque, WebP quality 84, laid over the octagon out to its corners (36.8 m) |
| `arena/floor-press.webp` | The Press's floor: small flagstones in staggered courses, crossed by bands of riveted iron plate | 2048×2048, opaque, WebP quality 82; laid over the hall out to its corners |
| `arena/basalt.webp` | Basalt blocks bound with two riveted iron straps (the Forge's anvil walls), repeats both ways | 512×512, opaque |
| `arena/ice-wall.webp` | Sawn blocks of frosted ice (the Frost Gates' walls), repeats both ways | 512×512, opaque |
| `arena/quay-atlas.webp` | The Mill Quay's houses: four fronts across the top (512 px each), a town gate (not used) and a timbered gable under them | 2048×1024, opaque, WebP quality 88; cells are named in `render/sets/Quay.ts`, with what stands out of each front (`RELIEF`) |
| `arena/roof-tiles.webp`, `arena/cobbles.webp` | Clay roof tiles; street setts in courses. Repeat both ways | 512×512, opaque |
| `arena/ripples.webp` | The water's ripples: white brush strokes on black, a mask the shader reads twice (`render/Water.ts`) | 256×256, greyscale |
| `arena/tree.webp` | A garden tree seen from above and a little from the front, isolated | 512×512, transparent |
| `arena/masonry.webp` | Dressed stone blocks of a sight-cutting wall, repeats both ways | 512×512, opaque; five courses to a tile, a tile is 2.4 m |
| `arena/ivy-curtain.webp` | Ivy hanging from the top edge, repeats sideways (mirrored at each seam) | 1152×768, transparent |
| `arena/ivy-drape.webp` | One cascade of ivy, isolated | 768×1152, transparent |
| `arena/ivy-clump.webp` | A mat of ivy seen from above, isolated (lies on a wall's coping; stood up, it hides a curtain's end) | 768×768, transparent |
| `arena/hedge.webp` | The clipped face of a box hedge (the Stone Arena's hedges, `render/Hedge.ts`): small leaves in rounded tufts, repeats both ways | 512×512, opaque, WebP quality 86; a tile is 1.6 m |
| `arena/fence-iron.webp` | One section of wrought-iron fence, rails running off both sides at the same heights (mirrored at each seam) | 512×512, transparent |
| `arena/planks.webp` | Six horizontal boards with nails (a wooden barrier's face, a stall's counter), repeats both ways | 512×512, opaque, WebP quality 86; a tile is 1.3 m, the barrier's height |
| `arena/timber.webp` | Dark timber grain running top to bottom (posts, beams, a brazier's pedestal), repeats up and down, mirrored across | 512×512, opaque; a tile is 1.1 m |
| `arena/crate.webp` | One face of a crate: a frame of boards, a diagonal brace, planks behind, drawn whole to the edges | 512×512, opaque; laid once on each face of a crate |
| `arena/stone-block.webp` | One dressed stone block, light neutral grey, bevelled edges, drawn whole to the edges (the rim's blocks and corner piers, a fence's plinth, a jump pad), tinted to each wall's stone | 512×512, opaque |
| `arena/iron-plate.webp` | Riveted plates of blackened iron in offset rows (a spiked beam, the Forge's and the Press's pillar plinths and beams), repeats both ways | 512×512, opaque |
| `arena/steel.webp` | Worn steel plates with riveted joints across (the cap of an anvil wall), repeats both ways | 512×512, opaque; a tile is 2.4 m |
| `arena/snow.webp` | Packed snow from above, soft drifts outlined in pale blue-grey (snow on the Frost Gates' rim, its ice walls and its patches of snowed-over stone), repeats both ways | 512×512, opaque; a tile is 1.6 m on a wall |
| `arena/stone-grain.webp` | The weathered surface of carved stone, no joints: fine pits, hairline cracks, pale lichen (statues, copings, a column's plinth and urn, the Mill Quay's kerbs and pale stone), repeats both ways | 512×512, opaque; a tile is 1.4 m |
| `arena/awning.webp` | A market awning's canvas: four stripes, faded ochre and moss green, creased and stained (the Mill Quay's stalls), repeats both ways | 512×512, opaque |

Generated with `/v1/images/generations` (`gpt-image-2.6-sunburst`, quality `high`, `background: transparent` for the
cutouts), no reference image: the look is held by a texture style line used in every prompt:

> Hand-drawn game texture for a fantasy gladiator-arena brawler seen from a high camera: bold warm-dark ink outlines
> (#2e1519) with lively, variable line weight, angular brush-pen strokes, flat colour fills with hard-edged cel shading
> in two or three tones, a few confident hatch strokes on the shadow side, very few soft gradients, slight paper
> grain. Muted, greyed colours. No text, no letters, no signature, no frame, no border, no watermark.

then the subject. What each subject has to say, or the result cannot be used:

- **Flat**: "drawn straight on, completely flat and orthographic, no perspective, no wall, no ground, no shadow"
  (for the floor: "seen from directly above, a flat orthographic top-down map texture, completely flat even light").
- **The colours, as hex**: ivy and the hedge "deep moss (#3d5733), mid green (#5c7a44), light sage highlights (#8aa860); thin brown
  woody stems (#4a3626)"; iron "blackened iron (#33291f) with a dull warm-grey highlight (#7a6a58)"; masonry
  "#8f897f, #9a9388 and #827c73"; paving "greyed warm beige weathered sandstone, desaturated … #a39683, #978a77 and
  #8b7f6d; setts and slate a little darker and greyer (#7d756b, #6c665f)".
- **How it meets its edges**: the curtain "runs off the top, left and right edges … evenly covered so the picture
  can be repeated side by side"; the drape and the clump "isolated: empty transparent margin"; the fence "top rail
  and bottom rail both running off the left and right edges at exactly the same heights … symmetric left to right";
  the masonry "continues off every edge so the texture repeats".
  The Forge's floor: "charcoal blue-grey slate … #77726f, #6b6767 and #5f5c60; the iron bands darker (#443e3c) with
  dull rust-brown edges (#6e4d3a) and round rivets" and "Completely unlit cold stone and iron: no glow, no lava, no
  fire, no embers, no red, no orange" (orange on the floor is a rift's; the fire is drawn by the game). The Frost
  Gates' floor: "pale blue-white ice … #d3e8f3, #bddbed and #a8cee6 … Under the ice, very faint, the concentric rings
  and radial joints of an old stone paving show through", "Light, cold and calm: nothing dark, nothing saturated".
- **Big shapes**: "big readable leaves, not tiny noise", "bars are thick and readable, not hair-thin".
- **Wood, iron, a block, snow** (December 2026; two takes each, the one that repeats cleaner kept): the boards "Horizontal
  planks stacked edge to edge, exactly six planks from the top of the image to the bottom … the top edge of the image
  and the bottom edge of the image fall exactly on such a gap, so the picture repeats seamlessly top to bottom";
  timber "strong wood grain lines running straight from the top edge to the bottom edge … No boards, no gaps, no
  nails, no edges of the post"; the crate and the block "the front face of ONE wooden crate / dressed stone block …
  fills the whole image edge to edge, a square", the crate "a thick frame of four boards runs along all four edges of
  the image … one diagonal brace board from the bottom-left corner to the top-right corner", the block "light neutral
  grey stone, almost no colour (#bdb9b3, #aeaaa4, #a09b95)" so one drawing is tinted to every wall's stone; iron
  "blackened iron (#4f4744, #433c3a, #5c5452) … rust (#6e4d3a)", steel "worn light steel grey (#a19c99, #938e8b,
  #b0aba7) … butt joints running straight from the top edge to the bottom edge"; snow "snow white (#f4f8fb), pale cold
  blue-grey shade (#d9e4ee, #c3d3e2), ink lines #8aa0b6, nothing darker". Wood colours "weathered warm brown
  (#8f6e4f, #7d5f43, #9c7c5b)"; the model draws them more orange than asked, so the boards, the timber and the crate
  are taken to 72% of their colour when saved (luminance kept).
- **Carved stone, canvas, the Press's floor** (December 2026): carved stone "the weathered surface of an old carved
  stone statue … No blocks, no joints, no carving, no edges: only the surface … light neutral grey-green stone, little
  colour (#b4b2a6, #a5a397, #c0beb3)", light so it is tinted to every pale stone it stands for; the awning "Exactly
  four broad vertical stripes of equal width … faded ochre (#cfa95e), moss green (#6f7a4c)"; the Press's floor "Worn
  rectangular flagstones laid in straight courses … the flagstones are VERY SMALL in the picture: about forty
  flagstones side by side across each row" (asked for less, the model draws them a metre and a half long or more),
  "Every so often a straight band of riveted iron floor plate crosses the whole floor", and the Forge's "Completely
  unlit cold stone and iron" line.
- **A house front** (through `/v1/images/edits`, the chosen mockup of the arena as the reference "ONLY for the look of
  its houses, roofs, stone and cobbles"): "the front wall of ONE old half-timbered town house, drawn straight on …
  No roof, no sky, no ground, no neighbours: the wall alone fills the whole image edge to edge, a plain rectangle. Two
  storeys. Along the very bottom runs a course of dressed grey stone, about one eighth of the image tall", then the
  ground floor, the plaster's colour as hex, the windows and "The windows glow warm from inside (#ffcf7a)". The
  horizontal beam between the storeys has to sit at half height: the model juts the upper half out over the lower.
  After a front is redrawn, measure its windows again into `RELIEF` (shares of the front), or the sills and shutters
  stand beside them.
- **The ripples mask** (no reference): "A seamless tileable black-and-white mask for stylized cartoon water seen from
  directly above. Pure black background. On it, white hand-inked brush strokes only: short curved wavelet lines … all
  running roughly left to right … hard edges, no grey, no gradients".
- **The floor's scale and centre**: "Many concentric rings of paving, perfectly circular and centred exactly on the
  centre of the square image; the rings continue past all four edges (the picture is cropped inside the arena: no
  outer rim, no wall) … About fourteen ring courses from the centre to the edge of the image, so the stones are SMALL
  in the picture: each flagstone is only about one twentieth of the image width." Without the last sentence the
  flagstones come out four meters across. And "Low contrast and calm: a quiet stage for a fight, nothing bright, no
  objects, no characters, no runes, no symbols."

Post-processing: cutouts are resized, their fully transparent pixels given the ink colour (#2e1519, so a mip level
never fringes pale) and saved as WebP quality 88–90 with alpha quality 95; opaque ones as WebP quality 82–86.

## Arena stills

`arena-thumbs/<arenaId>.webp` (480×270, WebP) shows the arena in the menu pickers (`ARENA_THUMBS` in
`apps/client/src/ui/art.ts`, checked by `art.test.ts`). Capture the rendered arena from above in 16:9 with the UI
hidden, showing the full boundary and its surroundings. Refresh the still when the look changes.

## Post-processing

- Portraits: alpha below 16/255 set to zero (the model leaves a faint haze around a cutout), saved as WebP quality 90 with alpha. No drop shadow is added in the client either: a soft dark halo around an inked cutout reads as a bad key.
- Small portraits: never drawn, always made from the portrait: `pnpm portraits:small` (`tools/art/small-portraits.ts`, ffmpeg) scales each to 400×600 (Lanczos), WebP quality 82 with alpha, and writes the hash of the portrait it was made from to `portraits-small/made-from.json`. Run it after adding or redrawing a portrait (`[champion ...]` for some, `--force` for all again): `art.test.ts` fails on a missing one or one made from an older portrait. The full portrait is 300–650 KB, too heavy to fetch all fifteen with the title screen; the small ones are about 1.2 MB together.
- Select tiles: downscaled 1024 → 512 px (Lanczos), WebP quality 88. A tile is redrawn whenever its champion's portrait is (Krom's and Lune's were, on 30 November 2026, after their portraits had been redesigned without them).
- Krom's and Lune's portraits were redrawn again on 11 December 2026, each through `/v1/images/edits` with its own old
  portrait as the only reference ("Draw the same character again … Change only his face and expression" / "Change her
  expression, bearing and pose"), `background: transparent`, then their tiles from the new portraits. Krom: "calm,
  still and unhurried, like an old mountain: NOT smiling, NO grin, NO teeth showing, mouth closed in a level, firm line
  hidden in his beard" read as sad (half-lowered lids, brows raised at the inner ends), so he was drawn once more as "a calm, confident GIANT … Head held HIGH … Eyes fully OPEN, steady and direct … Brows LEVEL and LOW, … NOT raised at the inner ends, NOT furrowed … NOT smiling … but NOT sad, NOT tired, NOT gloomy, NOT angry" (of three takes, two came out scowling); Lune: "a moon goddess: serious, dominant, imperious and utterly calm. NO smile … Her chin is
  raised and she looks DOWN at the viewer through half-lowered lids … Her pale silver eyes glow faintly". Saying what
  must stay, piece by piece, kept the outfits as they were, so the models did not need to change.
- Icons: downscaled 1024 → 192 px (Lanczos), WebP quality 90.
- Interface icons: alpha cleaned as for portraits, cropped to the object, padded to a square, 160 px.
