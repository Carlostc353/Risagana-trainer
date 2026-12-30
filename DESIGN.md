# Croquera

## Direction
Approved by the user on 2026-12-30. Do not propose another direction.

A sheet of toned sketch paper. You write in graphite, the answer is written over it in white pencil, and a pencil-drawn face reacts. There are no cards, boxes, panels, shadows or filled buttons.

- Layout family: one full-bleed sheet, elements placed on it like marks on paper.
- Type: Zen Kurenaido for everything, one weight.
- Motion level: 3 of 10. Motion shows how a character is written, or answers a click. Nothing else moves.
- Reference: `docs/design/` has a picture of every screen and `prototype.dc.html`, a working prototype. Where this file and a picture disagree, this file wins.

### Avoid
Cream with orange, gradients, glass blur, rounded cards, pill badges, drop shadows, uppercase labels, arrows or check marks in button text, emoji, green for right and red for wrong, text glow.

## Tokens
Define once in `renderer/tokens.css`, imported by both windows.

| Token | Value | Use | Contrast on paper |
|---|---|---|---|
| `--paper` | `#CDBFA9` | the sheet, also `backgroundColor` of both windows | |
| `--graphite` | `#2B2724` | text, the user's line, faces | 8.2 |
| `--graphite-soft` | `#4F463C` | secondary text, groups that are off | 5.1 |
| `--white-pencil` | `#FFFDF8` | the model character, teeth | 1.8, so never text |
| `--red-pencil` | `#A81F30` | circles around what is chosen | 4.0, so never text |

Type sizes: 84 romaji, 36 kana in Settings, 32 Settings title, 30 interval numbers, 22 actions, 20 face labels, 18 secondary. Nothing below 18.

Font: `renderer/fonts/ZenKurenaido.woff2`, already subset to the characters the app uses. Load it with `@font-face` and remove Google Fonts from the HTML and the CSP (`font-src 'self'`). If a new character is ever shown, the subset must be regenerated.

## Paper and pencil
- Paper grain: two full-window `feTurbulence` layers, one dark (opacity .34, baseFrequency .65), one light (opacity .22, baseFrequency .5). See the prototype for the color matrices. Static, never animated.
- Pencil line: SVG path, round caps and joins, through a filter that displaces the edge slightly and knocks grain out of the line. Give the filter `filterUnits="userSpaceOnUse"` with a region covering the whole drawing area. With the default bounding-box region, a perfectly straight line disappears.
- Line widths, in the 109-unit character box: user 2.5, model 8.5, model outline 10 at 38% graphite.
- The drawing surface is SVG, not canvas. This also fixes the blurry line on high-density screens.
- The CSP blocks `style="..."` attributes in HTML. The prototype uses them because it runs elsewhere. In the app, write classes.

## Popup

### Draw
- Romaji top left, 84 px. "hiragana" or "katakana" under it, 18 px.
- 正 top right, 58 px: five strokes for the five characters of a round. Finished characters are solid, the rest at 20% opacity. Give it an accessible name such as "Character 3 of 5".
- Close button in the top right corner, 44 x 44 hit area. The popup has no way to close today.
- The whole middle of the sheet accepts drawing. No frame around it.
- Bottom: "Erase" on the left, "Show me" with the waiting face on the right.
- The empty top strip is the window drag region. Buttons and the drawing area are `no-drag`.

### Compare
- Same sheet, nothing moves. The model is written underneath the user's drawing, stroke by stroke, in order.
- Bottom: "Missed it" under the uneasy face, "Skip" in the middle, "Got it" under the laughing face.
- Any of the three moves on to the next character at once.

### End of a round
- 正 complete and large, the laughing face large, then: "That's five, four of them right." and "またね, back in 10 minutes." Use the real numbers. If nothing was judged, say "That's five."
- "Five more" and "Close". No countdown bar, no disabled buttons. If untouched, close after 20 seconds, and cancel that when the pointer enters the window.

### Dedication
- A fixed round whose five characters are あ り が と う.
- The end screen is different: the user's own five drawings in a vertical column reading ありがとう, りさ先生 to its right, written vertically, and the laughing face. One action: "Write it again".
- If a character was left blank, draw its model strokes in graphite so the word is always complete.
- Opens from a tray item labelled "りさ先生へ", and is the first round after a fresh install.
- It never touches stats or history.

### Compound characters (きゃ, リョ)
Two glyphs in the same drawing area: the first at `translate(-9 8) scale(.82)`, the small one at `translate(46 8) scale(.82)`. Stroke order runs through both.

## Settings
- Title: "Circle what you want to practice". Tabs: Hiragana, Katakana.
- Rows are chosen by their first character: あ か さ た な は ま や ら わ ん, then が ざ だ ば ぱ, then きゃ しゃ ちゃ and so on. Chosen ones get a hand-drawn red circle. Each is a real toggle button with `aria-pressed` and a name such as "ka row".
- "Ask me every 2 5 10 20 min", same red circle.
- One sentence of stats, for example "18 of 30 practiced, 72% right." and "さ, ぬ and き need more work." Before there is data: "Nothing practiced yet."
- "Start over" asks for confirmation in place: "Erase all progress? Yes / No".
- Credit line at the bottom: "Stroke order: KanjiVG, Ulrich Apel, CC BY-SA 3.0".
- "Save" with the laughing face.

## Motion
| Moment | What moves | Timing |
|---|---|---|
| Show me | model strokes draw themselves in order | 300 ms each, one after another, `cubic-bezier(.45,0,.3,1)` |
| End of a round | the face laughs: a small tilt and hop | 500 ms, twice |
| Circle a group | the red circle is drawn | 220 ms, ease-out |

- The answer buttons work while the model is still being written. Never make the user wait.
- With `prefers-reduced-motion: reduce`, everything appears finished.

## Accessibility
Visible keyboard focus: a hand-drawn graphite underline or a 2 px graphite outline with a 4 px offset. Enter shows the answer, then 1 is Missed it, 2 is Skip, 3 is Got it. Escape closes the popup.

## Verification
This replaces any instruction to check 375, 768 and 1440 px, mobile, or dark mode.
- Run the real app with Playwright's Electron support (`_electron.launch`), because the pages need `window.api` and do not work in a plain browser.
- Capture draw, compare, end, dedication and Settings at their real window sizes, at 100% and 150% Windows scaling, and compare them with `docs/design/`.
- Try: きゃ, a drawing with one perfectly straight line, no drawing at all, all groups chosen, one group chosen, zero stats.
