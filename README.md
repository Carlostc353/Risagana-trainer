# Risagana Trainer

<p align="center">
  <img src="screenshots/demo.gif" width="380" alt="The sheet asks for ki. き is drawn by hand, the app writes the character under the drawing stroke by stroke, Got it is clicked, and the next one, nu, is asked for.">
</p>


https://github.com/user-attachments/assets/60ab49a4-4683-45ca-a4f8-398bc2f511b0


A small Windows app for learning to write hiragana and katakana by hand. Every few minutes a sheet of sketch paper appears in the corner of the screen and asks for five characters. You draw each one, the app writes it under your drawing stroke by stroke, and you say how it went.

## Screenshots

| End of a round | Settings | ありがとう |
|---|---|---|
| ![The tally complete and the face laughing](screenshots/3-end.jpg) | ![Kana rows circled in red pencil](screenshots/4-settings.jpg) | ![ありがとう written with the user's own drawings](screenshots/5-dedication.jpg) |

## How it works

- **Five characters a round.** The 正 in the corner gets one stroke for each.
- **Draw** with the mouse or a pen, anywhere on the sheet. The pencil is heard on the paper as you draw; Settings can turn the sound off.
- **Show me** writes the character under your drawing, in its real stroke order, so you can compare the two.
- **Got it**, **Missed it** or **Skip.** You are the judge. A skip is never counted against you.
- Characters you miss come back more often.
- **Circle what you want to practice**, row by row: あ か さ た な…, then が ざ だ ば ぱ, then きゃ しゃ ちゃ…, for hiragana and for katakana. That is 54 rows and 208 characters.
- A round every 2, 5, 10 or 20 minutes. The sheet arrives without taking the keyboard from what you are typing.
- Between rounds the app waits in the system tray. Its menu has **Practice now**, **Settings**, **りさ先生へ** and **Quit**.
- Your progress is saved on your computer and survives updates.

### Keyboard

Click the sheet first if it arrived on its own.

| Key | What it does |
|---|---|
| Enter | Show me |
| 1 | Missed it |
| 2 | Skip |
| 3 | Got it |
| Escape | Close the sheet |

## Install

Download the latest installer from the [**Releases page**](../../releases/latest):

```
Risagana-Trainer-Setup-x.x.x.exe
```

Run the `.exe` and follow the setup wizard. No Node.js required — everything is bundled.

> **Windows SmartScreen warning:** Because the installer is not code-signed, Windows may show "Windows protected your PC". Click **More info → Run anyway** to proceed. The source code is fully open here for review.

## Run from source

```bash
git clone https://github.com/Carlostc353/Risagana-trainer.git
cd Risagana-trainer
npm install
npm start
```

Requires [Node.js](https://nodejs.org) v18 or later.

To try the app without touching your saved progress, give it another data folder first (PowerShell):

```powershell
$env:RISAGANA_DATA_DIR = "$env:TEMP\risagana-try"; npm start
```

## Tests and visual checks

```bash
npm test
```

runs the tests of the data layer with Node's built-in test runner. They do not need Electron.

```bash
node tools/shots.js <out-folder> [scale] [scenario ...]
```

starts the real app on a temporary data folder, plays every screen and saves a screenshot of each. `scale` is the Windows display scaling to imitate: `1` for 100%, `1.5` for 150%.

## Build the installer locally

```bash
npm run build
```

Produces `dist/Risagana-Trainer-Setup-x.x.x.exe`. Bump the `"version"` field in `package.json` to change the version number.

## Tech

- [Electron](https://www.electronjs.org/) — desktop shell
- Vanilla JS and plain CSS, no frameworks
- [electron-builder](https://www.electron.build/) — packaging & installer

## Credits

- **Stroke order:** the handwritten form of every character comes from [KanjiVG](https://kanjivg.tagaini.net) by Ulrich Apel, used under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The data is in `src/strokes.js`, which stays under that license.
- **Typeface:** [Zen Kurenaido](https://fonts.google.com/specimen/Zen+Kurenaido), under the SIL Open Font License (`renderer/fonts/OFL.txt`).
