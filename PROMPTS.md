# Prompts for Claude Code

Run them in order, on the `croquera` branch. Test the app yourself between one and the other.

## 1. Foundations (nothing should look different yet, except Settings)

```
Read CLAUDE.md, PRODUCT.md and DESIGN.md first. The design is approved, so don't brainstorm alternatives. In this step change only data and logic, not the look.

1. Split the "basic" group in src/hiragana.js into one group per row: row_a, row_k, row_s, row_t, row_n, row_h, row_m, row_y, row_r, row_w, row_nn (ん). Do the same for kata_basic, as kata_row_*. Keep every romaji key exactly as it is, because saved stats depend on them.
2. In src/store.js, migrate saved settings: "basic" becomes all row_* groups, "kata_basic" becomes all kata_row_* groups. Update every default and fallback that says "basic". Settings must keep working with the new groups.
3. Accuracy and miss rate must use correct + incorrect as the total, not shown. Today Skip lowers accuracy, and it should not.
4. src/strokes.js is new and already complete: don't edit its data. Make get-character also return the strokes of the character, as one list of paths per glyph (きゃ has two glyphs).
5. Add small tests with Node's built-in test runner for the migration, the accuracy fix, and that every character in hiragana.js has strokes. They must fail before the change and pass after it.

Before you edit, explain the plan to me in plain Spanish, including what a data migration is and what could go wrong with my saved progress. When you finish, launch the app, commit, and tell me exactly what to test by hand.
```

## 2. The redesign

Type this line by hand. A slash command does not run when it is inside pasted text:

`/design-pipeline desde 2 siguiendo las notas de la sección 2 de PROMPTS.md`

### Notes for this run

The direction in DESIGN.md is approved. PRODUCT.md and DESIGN.md win over every skill. For this project:

- Vanilla JS and plain CSS. No Tailwind, GSAP, React or any new runtime dependency.
- docs/design/prototype.dc.html is a working reference for the drawing, the pencil filters, the stroke animation and the ありがとう round. Port its ideas, not its code: it runs on another framework and uses inline styles, which our CSP blocks.
- get-character already returns strokes, one list per glyph. The dedication round gets its strokes the same way, but must never write to stats or history.
- The pencil cursor is blocked today because it uses a data: image. Use a real image file from src/ and don't loosen the CSP.
- The toned paper color is intentional. For design hook findings, fix the real ones. If one contradicts DESIGN.md, leave it and tell me. Don't add ignores without asking.
- For checks, follow the Verification section of DESIGN.md. No mobile, no dark mode. Use a temporary data folder, never my real progress. npm test must stay green.
- Work in this order and commit after each: tokens, font and paper; popup draw and compare; end of a round; dedication and its tray item; Settings.
- After "popup draw and compare", stop, show me screenshots and let me try it before you go on.
- At the end, update CLAUDE.md, README.md (new screenshots and the KanjiVG credit) and tell me what you left out.
- Don't bump the version, tag or push. I'll decide the release.
