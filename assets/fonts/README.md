# Fonts

The interface's faces come from Google Fonts (`apps/client/index.html`): Knewave for titles, Russo One for labels and
numbers, Rubik for text (`docs/ART_STYLE.md` §7). One face is served from here:

| File | What | Source |
|---|---|---|
| `title-cyrillic.woff2` | The title face for Cyrillic: Knewave has Latin letters only, so a Russian title falls through to this. Shantell Sans, weight 800, italic, the Cyrillic subset; declared in `styles.css` as `Title Cyrillic`, normal weight and style, for Cyrillic code points only, and named in `--title` after Knewave. Chosen in December 2026 from a sheet of the Cyrillic display faces on Google Fonts: the closest to Knewave's slanted, heavy, hand-drawn letters. | `@fontsource/shantell-sans` (`shantell-sans-cyrillic-800-italic.woff2`), SIL Open Font License 1.1 (`OFL-ShantellSans.txt`) |
