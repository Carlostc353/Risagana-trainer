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
| `--logo-red` `--logo-blue` `--logo-yellow` | `#D42A3F` `#1B50B8` `#EFA90A` | り, さ and the rays of the logo, and nothing else | never text |

Type sizes: 84 romaji, 36 kana in Settings and りさ先生, 32 Settings title, 30 interval numbers, 22 actions, 20 face labels and the stats sentences, 18 secondary. Nothing below 18.

The same file holds the line widths (`--line-user`, `--line-model`, `--line-outline`, `--line-tally`, `--line-circle`), the grain opacities, the 44 px hit area (`--hit`), the focus outline and the motion times below. A value used by one window only (a position, a cell size) is a local variable at the top of that window's CSS.

Font: `renderer/fonts/ZenKurenaido.woff2`, already subset to the characters the app uses. Load it with `@font-face` and remove Google Fonts from the HTML and the CSP (`font-src 'self'`). If a new character is ever shown, the subset must be regenerated.

## Paper and pencil
- Paper grain: two full-window `feTurbulence` layers, one dark (opacity .34, baseFrequency .65), one light (opacity .22, baseFrequency .5). See the prototype for the color matrices. Static, never animated.
- Pencil line: SVG path, round caps and joins, through a filter that displaces the edge slightly and knocks grain out of the line. Give the filter `filterUnits="userSpaceOnUse"` with a region covering the whole drawing area. With the default bounding-box region, a perfectly straight line disappears.
- Line widths, in the 109-unit character box: user 2.5, model 8.5, model outline 10 at 38% graphite.
- The drawing surface is SVG, not canvas. This also fixes the blurry line on high-density screens.
- The CSP blocks `style="..."` attributes in HTML. The prototype uses them because it runs elsewhere. In the app, write classes.
- Faces, the 正 and the red circles go through one lighter filter, `#pencil-face`, applied to the whole element with CSS (`filter: url(#pencil-face)`).
- The cursor over the drawing area is a graphite pencil, `src/pencil-graphite.png` and `@2x`, with its tip as the hot spot. It is a real file because the CSP refuses `data:` images.
- A line drawn for a long time without lifting is kept as several paths of 300 points each, so every new point redraws little.

## Popup
The popup is one sheet. `data-view` on `#sheet` says which screen it is (`draw`, `compare`, `end`, `thanks`), and each part lists the screens it belongs to in `data-in`. Nothing is created or removed between screens.

- A popup from the timer is shown without taking the keyboard (`showInactive`), so what is being typed elsewhere never reaches it. A click on the sheet gives it the keyboard. A round asked for from the tray, or by starting the app again, comes with the keyboard.
- The timer never replaces an open popup. The next one comes a full interval after the popup is closed.
- Page zoom is fixed at 100%: the sheets have a fixed size. Text grows with the Windows display scaling.

### Draw
- Romaji top left, 84 px. "hiragana" or "katakana" under it, 18 px.
- 正 top right, 58 px: five strokes for the five characters of a round. Finished characters are solid, the rest at 20% opacity. Give it an accessible name such as "Character 3 of 5".
- Close button in the top right corner, 44 x 44 hit area.
- The whole middle of the sheet accepts drawing. No frame around it.
- Bottom: "Erase" on the left, "Show me" with the waiting face on the right.
- The empty top strip is the window drag region. Buttons and the drawing area are `no-drag`.

### Compare
- Same sheet, nothing moves. The model is written underneath the user's drawing, stroke by stroke, in order.
- Bottom: "Missed it" under the uneasy face, "Skip" in the middle, "Got it" under the laughing face.
- Any of the three moves on to the next character at once.
- The answer buttons sit where "Show me" was, so they only take the first click of a series: a double-click on "Show me" shows the answer and answers nothing. The same holds for "Five more", "Close" and "Write it again".

### End of a round
- 正 complete and large, the whole logo large (the laughing face, the yellow rays, り and さ), then: "That's five, four of them right." and "またね, back in 10 minutes." Use the real numbers. If nothing was judged, say "That's five." If none was right: "That's five, none of them right yet."
- "Five more" and "Close". No countdown bar, no disabled buttons. If untouched, close after 20 seconds, and cancel that when the pointer enters the window, a button gets the focus or a key is pressed.

### Dedication
- A fixed round whose five characters are あ り が と う.
- The end screen is different: the user's own five drawings in a vertical column reading ありがとう, りさ先生 to its right, written vertically, and the laughing face with its yellow rays. Here the laugh lets out ありがとう in place of りさ. One action: "Write it again".
- If a character was left blank, draw its model strokes in graphite so the word is always complete.
- Opens from a tray item labelled "りさ先生へ", and is the first round after a fresh install: a new install opens it as soon as the app starts. It counts as shown when it opens, not when it is finished.
- The tray item replaces a practice round that is on the sheet, and "Practice now" replaces the dedication.
- It never touches stats or history.
- Its end screen keeps the close button and does not close by itself. りさ先生 starts 64 px from the top, clear of that button. (The picture has no close button there.)

### Compound characters (きゃ, リョ)
Two glyphs in the same drawing area: the first at `translate(-9 8) scale(.82)`, the small one at `translate(46 8) scale(.82)`. Stroke order runs through both.

## Settings
- The sheet is 480 x 700. On a screen too short for it, the window is as tall as fits and the page scrolls.
- Title: "Circle what you want to practice". Tabs: Hiragana, Katakana. It opens on the script that has something circled.
- Rows are chosen by their first character: あ か さ た な は ま や ら わ ん, then が ざ だ ば ぱ, then きゃ しゃ ちゃ and so on. Chosen ones get a hand-drawn red circle and full graphite; the others are soft graphite. Each is a real toggle button with `aria-pressed` and a name such as "ka row". The circles are drawn by `loopPath()` in `settings.js` in three slightly different hands, so neighbours do not look stamped.
- Saving with nothing circled says "Circle at least one row first." on a line that is always reserved, so nothing jumps.
- "Ask me every 2 5 10 20 min", same red circle.
- "Pencil sound On Off" on the next line, in the same style: real radio buttons, and the chosen word gets the red circle, a little wider than the one around a number. On by default. Both lines are 46 px tall.
- One sentence of stats, for example "18 of 30 practiced, 72% right." and "さ, ぬ and き need more work." Before there is data: "Nothing practiced yet." Only characters missed at least once are named, three at most. With skips only, the sentence has no "right" part.
- "Start over" asks for confirmation in place: "Erase all progress? Yes / No". No gets the keyboard and Escape answers No.
- Credit line at the bottom: "Stroke order: KanjiVG, Ulrich Apel, CC BY-SA 3.0". The picture has neither the credit line nor the sound line. To fit them on a sheet of 700 px, the gaps between the parts are a few pixels tighter than in the picture. Nothing was taken away.
- "Save" with the laughing face.

## Motion
| Moment | What moves | Timing |
|---|---|---|
| Show me | model strokes draw themselves in order | 300 ms each, one after another, `cubic-bezier(.45,0,.3,1)` |
| End of a round | the logo tells its story, in this order: the face laughs once, the three yellow rays burst out, り is written, さ is written | 500, about 290, 400 and 520 ms: 1.6 s in all |
| Dedication | the face laughs, the rays burst out, and the user's own ありがとう is written, one character after another | 2.5 s in all, 380 ms a character |
| Circle a group | the red circle is drawn and the kana darkens with it | 220 ms, `cubic-bezier(.23,1,.32,1)` |
| Take a circle away | the same, backwards | 120 ms |

- The answer buttons work while the model is still being written. Never make the user wait.
- With `prefers-reduced-motion: reduce`, everything appears finished.
- The logo is the face **and** what it lets out. Where the face laughs large, りさ (or ありがとう) comes out of it. Never animate the large face alone. The small faces on buttons stay still and alone.
- The times and curves are tokens: `--write-time`, `--laugh-time`, `--ray-time`, `--logo-stroke`, `--thanks-glyph-time`, `--circle-time`, `--uncircle-time` and their `-ease`.
- The circle is a CSS transition, so a second click in the middle of it turns back from where it is. Nothing is animated while Settings opens.

## Sound
The pencil is heard on the paper while the user draws. Nothing else in the app makes a sound.

- `renderer/pencil-sound.js` makes it on the spot from shaped noise. There is no recording and no audio file, so the CSP stays as it is.
- It follows the hand: a fast stroke is louder and brighter, a slow one soft and dark, a hand that stops is silent, and the tip lands with a small tap.
- Only the user's own strokes sound. The model writing itself, the buttons and the faces are silent.
- The pencil is an HB, which is what the file gives with no changes. Two others, to pass to `new PencilSound(context, pencil)` if it is ever changed:

| Pencil | `low` | `bite` | `dark` | `bright` | `grit` |
|---|---|---|---|---|---|
| 2H, hard and thin | 1100 | 3800 | 3400 | 9500 | 1.2 |
| HB, the one in use | 700 | 2600 | 2400 | 7200 | 1.5 |
| 6B, soft and dark | 380 | 1500 | 1500 | 4800 | 1.9 |

- The audio (`AudioContext`) is made when the first line is drawn, not before. With the sound off in Settings it is never made.
- After 3 seconds without drawing the audio is suspended. The next line wakes it.
- If the audio cannot be made (no device, or any error), drawing works the same, in silence, and it is not tried again on that sheet.
- The setting is `pencilSound` in the save file. It is on unless the user turned it off, also in a save from before it existed. The popup reads it at the start of every round.

## Accessibility
Visible keyboard focus: a hand-drawn graphite underline or a 2 px graphite outline with a 4 px offset. Enter shows the answer, then 1 is Missed it, 2 is Skip, 3 is Got it. Escape closes the popup. The buttons declare these keys with `aria-keyshortcuts`, and the picture of the model names its character ("How か is written").

Every control is at least 44 x 44 px. Windows contrast themes (forced colors) keep both sheets legible.

## Verification
This replaces any instruction to check 375, 768 and 1440 px, mobile, or dark mode.
- Run the real app with Playwright's Electron support (`_electron.launch`), because the pages need `window.api` and do not work in a plain browser.
- Capture draw, compare, end, dedication and Settings at their real window sizes, at 100% and 150% Windows scaling, and compare them with `docs/design/`.
- Try: きゃ, a drawing with one perfectly straight line, no drawing at all, all groups chosen, one group chosen, zero stats.
- `node tools/shots.js <out-folder> [scale] [scenario ...]` does all of this on a temporary data folder and fails on any console problem. Its scenarios also cover a double-click on every answer, a popup that must not take the keyboard, a save file with odd values, a short screen, and the pencil sound. The app runs muted there: the sound is measured inside the page, not played.
