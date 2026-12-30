'use strict';

// Visual checks (DESIGN.md, "Verification"). Runs the real app with Playwright
// against a throwaway data folder and saves screenshots of each screen.
// It never reads or writes the real progress.
//
//   node tools/shots.js <out-folder> [scale] [scenario ...]
//
// scale is the Windows display scaling to imitate: 1 for 100%, 1.5 for 150%.
// With no scenario named, all of them run.

const { _electron } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Starts the app on an empty temporary data folder, or on the save given.
async function launch(scale, save) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'risagana-shots-'));
  if (save) fs.writeFileSync(path.join(dataDir, 'hiragana-data.json'), JSON.stringify(save), 'utf8');

  const app = await _electron.launch({
    executablePath: require('electron'),
    // Muted: the pencil sound is measured inside the page, not played.
    args: [ROOT, `--force-device-scale-factor=${scale}`, '--mute-audio'],
    env: { ...process.env, RISAGANA_DATA_DIR: dataDir }
  });

  const used = await app.evaluate(({ app }) => app.getPath('userData'));
  if (path.resolve(used) !== path.resolve(dataDir)) {
    await app.close();
    throw new Error(`The app is using ${used}, not the temporary folder. Stopping.`);
  }

  const problems = [];
  const watch = (page) => {
    page.on('console', (msg) => { if (msg.type() === 'error' || msg.type() === 'warning') problems.push(`${msg.type()}: ${msg.text()}`); });
    page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
  };

  return {
    app,
    dataDir,
    problems,
    // name: one of app.windows in main.js. value: what it is called with.
    async open(name, value) {
      const [page] = await Promise.all([
        app.waitForEvent('window'),
        app.evaluate(({ app }, [which, with_]) => app.windows[which](with_), [name, value])
      ]);
      watch(page);
      await page.waitForLoadState('load');
      return page;
    },
    // The window the app opened by itself when it started.
    async opened() {
      const page = await app.firstWindow();
      watch(page);
      await page.waitForLoadState('load');
      return page;
    },
    // What the main process knows about the popup window.
    popupWindow() {
      return app.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop());
        return win ? { visible: win.isVisible(), focused: win.isFocused(), zoom: win.webContents.getZoomFactor() } : null;
      });
    },
    // Makes the next picks return this romaji, so a screenshot can be compared
    // with its picture in docs/design.
    async alwaysPick(romaji) {
      await app.evaluate(({ app }, wanted) => {
        const store = app.store;
        const pick = store.pickCharacter.bind(store);
        store.pickCharacter = () => {
          for (let i = 0; i < 500; i++) {
            const picked = pick();
            if (picked.romaji === wanted) return picked;
          }
          throw new Error(`"${wanted}" is not in the enabled groups`);
        };
      }, romaji);
    },
    async close() {
      await app.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  };
}

function saveWith(enabledGroups, stats = {}) {
  return { stats, settings: { interval: 10, enabledGroups }, history: [] };
}

// Draws on the popup with the mouse. strokes: lists of [x, y] points in the
// units of the drawing area, where the character box runs from 0 to 109.
async function draw(popup, strokes) {
  for (const points of strokes) {
    const onScreen = await popup.evaluate((pts) => {
      const matrix = document.getElementById('pad').getScreenCTM();
      return pts.map(([x, y]) => { const p = new DOMPoint(x, y).matrixTransform(matrix); return [p.x, p.y]; });
    }, points);
    await popup.mouse.move(onScreen[0][0], onScreen[0][1]);
    await popup.mouse.down();
    for (const [x, y] of onScreen.slice(1)) await popup.mouse.move(x, y, { steps: 4 });
    await popup.mouse.up();
  }
}

// The window goes away while the key is still being pressed, so the press
// itself may report a closed page. Only the closing matters.
function pressAndClose(popup, key) {
  return Promise.all([popup.waitForEvent('close'), popup.keyboard.press(key).catch(() => {})]);
}

// Answers a whole round with the keyboard. keys: one of 1, 2, 3 per character.
async function playRound(popup, keys) {
  for (const key of keys) {
    await popup.waitForSelector('[data-view="draw"]');
    await popup.keyboard.press('Enter');
    await popup.keyboard.press(key);
  }
  await popup.waitForSelector('[data-view="end"]');
}

// The model of one character of the dedication as mouse strokes, a little off,
// as if copied by hand.
function handwriting(popup, index) {
  return popup.evaluate(async (i) => {
    const round = await window.api.getDedication();
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    return round[i].strokes.flat().map((d, stroke) => {
      path.setAttribute('d', d);
      const length = path.getTotalLength();
      const points = [];
      for (let at = 0; at <= length; at += 5) {
        const p = path.getPointAtLength(at);
        points.push([p.x * 0.94 + 4 + Math.sin(at / 9 + stroke) * 1.2, p.y * 0.96 + 3 + Math.cos(at / 7 + stroke) * 1.2]);
      }
      return points;
    });
  }, index);
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function readSave(session) {
  return JSON.parse(fs.readFileSync(path.join(session.dataDir, 'hiragana-data.json'), 'utf8'));
}

// A hand-drawn き, a little off the model on purpose.
const KI = [
  [[31, 36], [45, 35], [58, 31], [67, 27]],
  [[36, 52], [50, 50], [64, 46], [75, 42]],
  [[41, 15], [47, 28], [58, 46], [72, 61], [66, 63], [60, 60]],
  [[35, 81], [44, 88], [56, 90], [69, 87]]
];

const WRITTEN = 2400; // long enough for the longest model to finish writing

const SCENARIOS = {
  // The third character of a round, drawn and then compared. These two match
  // docs/design/1-draw.png and 2-compare.png.
  async ki(run, shot) {
    const session = await run(saveWith(['row_k']));
    await session.alwaysPick('ki');
    const popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    for (let i = 0; i < 2; i++) {
      await popup.keyboard.press('Enter');
      await popup.keyboard.press('3');
      await popup.waitForSelector('[data-view="draw"]');
    }
    check(await popup.getAttribute('#tally', 'aria-label') === 'Character 3 of 5', 'the tally should say character 3 of 5');
    await draw(popup, KI);
    await shot(popup, 'draw');
    await popup.keyboard.press('Enter');
    await popup.waitForTimeout(450);
    await shot(popup, 'compare-writing');
    await popup.waitForTimeout(WRITTEN);
    await shot(popup, 'compare');
  },

  // Two glyphs in one drawing area, and no drawing at all.
  async compound(run, shot) {
    const session = await run(saveWith(['compound_k']));
    await session.alwaysPick('kya');
    const popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await shot(popup, 'empty-draw');
    await popup.click('#show');
    await popup.waitForTimeout(WRITTEN);
    await shot(popup, 'compound-compare');
    check(await popup.locator('#model-line > g').count() === 2, 'きゃ should have two glyph groups');
    check(await popup.locator('#model-line path').count() === 7, 'きゃ should have 4 + 3 strokes');
  },

  // A perfectly straight line must not disappear in the pencil filter.
  async straight(run, shot) {
    const session = await run(saveWith(['kata_row_n']));
    await session.alwaysPick('kata_ni');
    const popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await draw(popup, [[[30, 35], [80, 35]], [[20, 80], [90, 80]], [[55, 5], [55, 105]], [[100, 100]]]);
    await shot(popup, 'straight-draw');
    await popup.keyboard.press('Enter');
    await popup.waitForTimeout(WRITTEN);
    await shot(popup, 'straight-compare');
  },

  // With reduced motion the model appears finished at once.
  async reduced(run, shot) {
    const session = await run(saveWith(['row_k']));
    await session.alwaysPick('ki');
    const popup = await session.open('showPopup');
    await popup.emulateMedia({ reducedMotion: 'reduce' });
    await popup.waitForSelector('#romaji:not(:empty)');
    await popup.keyboard.press('Enter');
    await popup.waitForTimeout(60);
    await shot(popup, 'reduced-compare');
  },

  // A whole round with the keyboard: got it, missed it, skip, erase, close.
  async round(run, shot) {
    const session = await run(saveWith(['row_a']));
    const popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');

    await popup.keyboard.press('1');
    check(await popup.isVisible('#draw-actions'), '1 must do nothing before the answer is shown');

    await draw(popup, [[[30, 30], [70, 70]]]);
    await popup.click('#erase');
    check(await popup.locator('#ink path').count() === 0, 'Erase should clear the drawing');
    await draw(popup, [[[30, 30], [70, 70]]]);
    await popup.keyboard.press('Enter');
    check(await popup.locator('#ink path').count() === 1, 'the drawing must stay while it is compared');
    check(await popup.isVisible('#judge-actions'), 'Enter should show the answer');

    for (const key of ['3', '1', '2', '3']) {
      await popup.keyboard.press(key);
      await popup.waitForSelector('[data-view="draw"]');
      check(await popup.locator('#ink path').count() === 0, 'a new character starts with a clean sheet');
      await popup.keyboard.press('Enter');
    }
    await shot(popup, 'last-character');
    await popup.keyboard.press('2');
    await popup.waitForSelector('[data-view="end"]');
    check(await popup.textContent('#end-score') === "That's five, two of them right.", 'the end screen should count two right out of got, missed, skip, got, skip');
    await pressAndClose(popup, 'Escape');

    const stats = Object.values(readSave(session).stats);
    const sum = (key) => stats.reduce((total, s) => total + s[key], 0);
    check(sum('shown') === 5 && sum('correct') === 2 && sum('incorrect') === 1,
      `a round of got, missed, skip, got, skip should save 5 shown, 2 correct, 1 incorrect, not ${sum('shown')}, ${sum('correct')}, ${sum('incorrect')}`);
  },

  // Keyboard focus must be visible on every control.
  async focus(run, shot) {
    const session = await run(saveWith(['row_k']));
    const popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    const order = [];
    for (let i = 0; i < 3; i++) {
      await popup.keyboard.press('Tab');
      order.push(await popup.evaluate(() => document.activeElement.id));
    }
    check(order.join(' ') === 'close erase show', `Tab should go close, erase, show, not ${order.join(' ')}`);
    await shot(popup, 'focus-show');
    await popup.keyboard.press('Enter');
    check(await popup.isVisible('#judge-actions'), 'Enter on Show me should show the answer');
    await popup.keyboard.press('Tab');
    await popup.keyboard.press('Tab');
    await shot(popup, 'focus-skip');
  },

  // The end of a round, with the real numbers. Matches docs/design/3-end.png.
  async end(run, shot) {
    const session = await run(saveWith(['row_k']));
    const popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await playRound(popup, ['3', '3', '1', '3', '3']);
    check(await popup.textContent('#end-score') === "That's five, four of them right.", 'four right');
    check((await popup.textContent('.end-words')).includes('back in 10 minutes.'), 'the interval of the save is 10 minutes');
    check(await popup.getAttribute('#tally', 'aria-label') === 'Five characters done', 'the tally is complete');
    await shot(popup, 'end-laughing');
    await popup.waitForTimeout(1700);
    await shot(popup, 'end');

    // Five more starts a new round on the same sheet.
    await popup.click('#more');
    await popup.waitForSelector('[data-view="draw"]');
    check(await popup.getAttribute('#tally', 'aria-label') === 'Character 1 of 5', 'Five more starts at the first character');

    await playRound(popup, ['2', '2', '2', '2', '2']);
    check(await popup.textContent('#end-score') === "That's five.", 'nothing judged: just "That\'s five."');
    await shot(popup, 'end-nothing-judged');
    await popup.click('#more');
    await popup.waitForSelector('[data-view="draw"]');
    await playRound(popup, ['1', '1', '2', '1', '1']);
    check(await popup.textContent('#end-score') === "That's five, none of them right yet.", 'none right');
    await popup.click('#more');
    await popup.waitForSelector('[data-view="draw"]');
    await playRound(popup, ['3', '3', '3', '3', '3']);
    check(await popup.textContent('#end-score') === "That's five, all of them right.", 'all right');
    await Promise.all([popup.waitForEvent('close'), popup.click('#done').catch(() => {})]);

    const stats = Object.values(readSave(session).stats);
    const sum = (key) => stats.reduce((total, s) => total + s[key], 0);
    check(sum('shown') === 20 && sum('correct') === 9 && sum('incorrect') === 5, 'four rounds should save 20 shown, 9 correct, 5 incorrect');
  },

  // Left alone, the end screen closes after 20 seconds. Touched, it stays.
  // The windows open on the real screen: if the real pointer crosses the popup
  // during this scenario, it rightly stays open and the scenario fails.
  async autoclose(run) {
    const session = await run(saveWith(['row_k']));
    const popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await playRound(popup, ['3', '3', '3', '3', '3']);
    await popup.keyboard.press('Tab'); // someone is here
    await popup.waitForTimeout(21500);
    check(!popup.isClosed(), 'a touched end screen must stay open');
    await pressAndClose(popup, 'Enter'); // Tab went to the close button

    const again = await session.open('showPopup');
    await again.waitForSelector('#romaji:not(:empty)');
    await playRound(again, ['3', '3', '3', '3', '3']);
    const started = Date.now();
    await again.waitForEvent('close', { timeout: 25000 });
    const waited = Date.now() - started;
    check(waited > 18000 && waited < 23000, `an untouched end screen should close after about 20 s, not ${waited} ms`);
  },

  // The round dedicated to りさ先生. Matches docs/design/5-dedication.png.
  async dedication(run, shot) {
    const before = saveWith(['row_k'], { ka: { shown: 3, correct: 2, incorrect: 1 } });
    before.history = ['ka', 'ki'];
    const session = await run(before);
    const popup = await session.open('showDedication');

    const seen = [];
    const keys = ['3', '1', '2', '3', '3'];
    for (let i = 0; i < 5; i++) {
      await popup.waitForSelector('[data-view="draw"]');
      await popup.waitForSelector('#romaji:not(:empty)');
      seen.push(await popup.textContent('#romaji'));
      if (i !== 3) await draw(popup, await handwriting(popup, i)); // と is left blank
      if (i === 0) await shot(popup, 'dedication-draw');
      await popup.keyboard.press('Enter');
      await popup.keyboard.press(keys[i]);
    }
    await popup.waitForSelector('[data-view="thanks"]');
    check(seen.join(' ') === 'a ri ga to u', `the round should be a ri ga to u, not ${seen.join(' ')}`);
    check(await popup.locator('#thanks-word svg').count() === 5, 'five characters in the word');
    check(await popup.locator('#thanks-word svg:nth-child(4) path').count() === 2, 'a blank と is written with its two model strokes');
    await popup.waitForTimeout(2700);
    await shot(popup, 'dedication');

    // This screen does not close by itself.
    await popup.waitForTimeout(21000);
    check(!popup.isClosed(), 'the last screen of the dedication must stay open');

    // Write it again, this time drawing nothing: the word is still whole.
    await popup.click('#again');
    await popup.waitForSelector('[data-view="draw"]');
    check(await popup.textContent('#romaji') === 'a', 'Write it again starts at あ');
    check(await popup.getAttribute('#tally', 'aria-label') === 'Character 1 of 5', 'and at the first stroke of the tally');
    for (let i = 0; i < 5; i++) {
      await popup.waitForSelector('[data-view="draw"]');
      await popup.keyboard.press('Enter');
      await popup.keyboard.press('2');
    }
    await popup.waitForSelector('[data-view="thanks"]');
    check(await popup.locator('#thanks-word path').count() === 3 + 2 + 5 + 2 + 2, 'all blank: the 14 model strokes of ありがとう');
    await popup.waitForTimeout(2700);
    await shot(popup, 'dedication-blank');
    await pressAndClose(popup, 'Escape');

    const after = readSave(session);
    check(JSON.stringify(after.stats) === JSON.stringify(before.stats), 'the dedication must not touch stats');
    check(JSON.stringify(after.history) === JSON.stringify(before.history), 'the dedication must not touch history');
  },

  // A new install starts with the dedication, once. And the tray can change
  // the round on an open sheet, while the timer cannot.
  async firstrun(run) {
    const session = await run(); // no save at all
    let popup = await session.opened(); // nobody asked: starting the app shows it
    await popup.waitForSelector('#romaji:not(:empty)');
    check(popup.url().includes('round=dedication') && await popup.textContent('#romaji') === 'a', 'a new install opens on the dedication');
    await pressAndClose(popup, 'Escape');

    popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    check(!popup.url().includes('round=dedication'), 'the dedication opens by itself only once');

    await session.app.evaluate(({ app }) => app.windows.showDedication());
    await popup.waitForURL(/round=dedication/);
    await popup.waitForSelector('#romaji:not(:empty)');
    check(await popup.textContent('#romaji') === 'a', 'the tray item puts the dedication on the open sheet');

    await session.app.evaluate(({ app }) => app.windows.showPopup());
    await popup.waitForTimeout(500);
    check(popup.url().includes('round=dedication'), 'the timer must not replace an open round');
    await pressAndClose(popup, 'Escape');

    const save = readSave(session);
    check(save.dedicationShown === true, 'the save remembers that the dedication was shown');
    check(save.history.length === 1 && Object.keys(save.stats).length === 0, 'only the one practice pick was saved');
  },

  // A popup from the timer must not take the keyboard from what the user is
  // typing into. Asking for one (the tray, or starting the app again) does.
  async quiet(run) {
    const session = await run(saveWith(['row_a']));
    let popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await popup.waitForTimeout(300);
    let win = await session.popupWindow();
    check(win.visible && !win.focused, `a popup from the timer is shown without the keyboard: ${JSON.stringify(win)}`);
    await session.app.evaluate(({ app }) => app.windows.showPopup());
    await popup.waitForTimeout(300);
    win = await session.popupWindow();
    check(!win.focused, 'the timer firing again leaves an open popup alone');
    await pressAndClose(popup, 'Escape');

    // Starting the app a second time asks for a round.
    [popup] = await Promise.all([
      session.app.waitForEvent('window'),
      session.app.evaluate(({ app }) => { app.emit('second-instance'); })
    ]);
    await popup.waitForSelector('#romaji:not(:empty)');
    await popup.waitForTimeout(300);
    check((await session.popupWindow()).visible, 'starting the app again shows a round');

    // A zoom level left from an earlier run would cut a sheet of fixed size.
    await session.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1.25));
    await pressAndClose(popup, 'Escape');
    popup = await session.open('practiceNow');
    await popup.waitForSelector('#romaji:not(:empty)');
    check((await session.popupWindow()).zoom === 1, 'the sheet always opens at its own size');
  },

  // The buttons of one screen sit where the buttons of the last one were, so
  // a double-click must not press the button that appears under it.
  async doubleclick(run, shot) {
    const session = await run(saveWith(['row_k']));
    const popup = await session.open('showPopup');
    for (const where of [{ x: 130, y: 30 }, { x: 10, y: 40 }]) { // over "Got it", over "Skip"
      await popup.waitForSelector('[data-view="draw"]');
      await popup.dblclick('#show', { position: where });
      await popup.waitForTimeout(300);
      check(await popup.getAttribute('#sheet', 'data-view') === 'compare', 'a double-click on Show me only shows the answer');
      check(/^How . is written$/.test(await popup.getAttribute('#model', 'aria-label')), 'the model names its character');
      await popup.waitForTimeout(600); // a new click, not the third of a series
      await popup.click('#got');
    }
    let save = readSave(session);
    check(Object.values(save.stats).reduce((sum, s) => sum + s.correct, 0) === 2 && Object.keys(save.stats).length === 2, 'only the two real answers were saved');

    // The fifth answer, clicked twice: the end screen stays.
    for (let i = 0; i < 2; i++) {
      await popup.waitForSelector('[data-view="draw"]');
      await popup.keyboard.press('Enter');
      await popup.keyboard.press('3');
    }
    await popup.waitForSelector('[data-view="draw"]');
    await popup.keyboard.press('Enter');
    await popup.dblclick('#got', { position: { x: 60, y: 80 } }); // where Close appears
    await popup.waitForTimeout(500);
    check(!popup.isClosed() && await popup.getAttribute('#sheet', 'data-view') === 'end', 'a double-click on the last answer does not close the sheet');
    await shot(popup, 'doubleclick-end');
    await popup.waitForTimeout(600);
    await Promise.all([popup.waitForEvent('close'), popup.click('#done').catch(() => {})]);
  },

  // The pencil sounds while the user draws, and only then. It can be turned
  // off, and a computer that cannot make sound draws the same.
  async sound(run, shot) {
    // Counts the AudioContexts the page makes from here on.
    const count = (popup, broken) => popup.evaluate((fails) => {
      window.made = [];
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor(...options) {
          if (fails) throw new Error('no audio device');
          super(...options);
          window.made.push(this);
        }
      };
    }, broken);
    const made = (popup) => popup.evaluate(() => window.made.length);
    const line = [[[30, 30], [80, 35], [40, 60], [85, 70], [35, 85]]];

    // A save from before the setting existed: the sound is on.
    let session = await run(saveWith(['row_k']));
    let popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await count(popup, false);
    await popup.waitForTimeout(300);
    check(await made(popup) === 0, 'no audio exists before the first line');

    await draw(popup, line);
    check(await made(popup) === 1, 'the first line makes the audio');
    // An ear on the pencil: the loudest moment since it was last asked.
    await popup.evaluate(() => {
      const ear = sound.context.createAnalyser();
      sound.out.connect(ear);
      const samples = new Float32Array(ear.fftSize);
      window.loudest = 0;
      setInterval(() => {
        ear.getFloatTimeDomainData(samples);
        window.loudest = Math.max(window.loudest, Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length));
      }, 15);
    });
    const loudest = async () => {
      const value = await popup.evaluate(() => { const was = window.loudest; window.loudest = 0; return was; });
      return Math.round(value * 10000) / 10000;
    };
    await popup.waitForTimeout(400);
    await loudest();
    await draw(popup, line);
    const drawing = await loudest();
    check(drawing > 0.003, `a line being drawn is heard: ${drawing}`);
    await popup.waitForTimeout(400);
    await loudest();
    await popup.waitForTimeout(300);
    const resting = await loudest();
    check(resting < 0.0005, `a pencil that is lifted is silent: ${resting}`);

    // The model writing itself, and the buttons, make no sound.
    await popup.click('#show');
    await popup.waitForTimeout(1200);
    await popup.click('#got');
    await popup.waitForSelector('[data-view="draw"]');
    await popup.hover('#erase');
    await popup.click('#erase');
    const others = await loudest();
    check(others < 0.0005, `the model and the buttons are silent: ${others}`);

    // A few seconds without drawing put the audio to sleep. A line wakes it.
    await popup.waitForTimeout(2200);
    check(await popup.evaluate(() => sound.context.state) === 'suspended', 'the audio sleeps when nobody draws');
    await draw(popup, line);
    await popup.waitForTimeout(100);
    check(await popup.evaluate(() => sound.context.state) === 'running', 'drawing wakes it up');
    check(await loudest() > 0.003, 'and it is heard again');
    check(await made(popup) === 1, 'one audio for the whole sheet');
    check(session.problems.length === 0, `no console problems: ${session.problems.join(' | ')}`);
    await session.close();

    // Off: no audio is ever made.
    session = await run({ ...saveWith(['row_k']), settings: { interval: 10, enabledGroups: ['row_k'], pencilSound: false } });
    popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await count(popup, false);
    await draw(popup, line);
    await draw(popup, line);
    check(await made(popup) === 0, 'with the sound off no AudioContext is made');
    check(await popup.locator('#ink path').count() === 2, 'and the lines are drawn');
    check(session.problems.length === 0, `no console problems: ${session.problems.join(' | ')}`);
    await session.close();

    // A computer that cannot make sound: drawing is the same, in silence.
    session = await run(saveWith(['row_k']));
    popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await count(popup, true);
    await draw(popup, line);
    await draw(popup, line);
    check(await popup.locator('#ink path').count() === 2, 'without audio the lines are drawn the same');
    await popup.keyboard.press('Enter');
    check(await popup.getAttribute('#sheet', 'data-view') === 'compare', 'and the round goes on');
    await popup.close();

    // Settings: on for a save that never said, and Off is kept.
    let settings = await session.open('openSettings');
    await settings.waitForSelector('.sheet.ready');
    check(await settings.isChecked('#sound-on'), 'Pencil sound is on by default');
    const size = await settings.evaluate(() => [innerHeight, document.documentElement.scrollHeight]);
    check(size[1] <= size[0], `the sheet with the new line still fits: ${size}`);
    const hit = await settings.evaluate(() => ['sound-on', 'sound-off'].map(id => { const r = document.querySelector(`label[for="${id}"]`).getBoundingClientRect(); return [r.width, r.height]; }));
    check(hit.every(([w, h]) => w >= 44 && h >= 44), `On and Off are big enough to click: ${hit}`);
    await shot(settings, 'settings-sound-on');
    await settings.click('label[for="sound-off"]');
    await settings.waitForTimeout(400);
    await shot(settings, 'settings-sound-off');
    await Promise.all([settings.waitForEvent('close'), settings.click('#save').catch(() => {})]);
    check(readSave(session).settings.pencilSound === false, 'Save keeps Off');
    settings = await session.open('openSettings');
    await settings.waitForSelector('.sheet.ready');
    check(await settings.isChecked('#sound-off'), 'Off is circled the next time');
    await settings.focus('#sound-off');
    await settings.keyboard.press('ArrowLeft');
    check(await settings.isChecked('#sound-on'), 'the arrow keys choose, as with the minutes');
  },

  // Escape and the close button both close the popup.
  async close(run) {
    const session = await run(saveWith(['row_a']));
    let popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await pressAndClose(popup, 'Escape');
    popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await Promise.all([popup.waitForEvent('close'), popup.click('#close').catch(() => {})]);
  },

  // Settings as in docs/design/4-settings.png: six rows circled, 18 of 30
  // practiced, 72% right, and さ, ぬ and き to work on.
  async settings(run, shot) {
    const practiced = ['i', 'u', 'e', 'o', 'ka', 'ku', 'ke', 'ko', 'shi', 'su', 'ta', 'chi', 'na', 'ga']
      .map(romaji => [romaji, { shown: 2, correct: 2, incorrect: 0 }]);
    const stats = Object.fromEntries([
      ...practiced,                                   // 28 judged, 28 right
      ['a', { shown: 4, correct: 4, incorrect: 0 }],  // 32 judged, 32 right
      ['sa', { shown: 7, correct: 1, incorrect: 5 }], // one skip
      ['nu', { shown: 6, correct: 1, incorrect: 5 }],
      ['ki', { shown: 6, correct: 2, incorrect: 4 }]  // 50 judged, 36 right
    ]);
    const session = await run(saveWith(['row_a', 'row_k', 'row_s', 'row_t', 'row_n', 'dakuten_k'], stats));
    const settings = await session.open('openSettings');
    await settings.waitForSelector('.panel:not([hidden]) .pick');
    const size = await settings.evaluate(() => [innerWidth, innerHeight, document.documentElement.scrollHeight]);
    // At 150% Windows rounds the frame, and the sheet can come out 2 px taller.
    check(size[0] === 480 && size[1] >= 700 && size[1] <= 702, `the sheet should be 480 x 700, not ${size[0]} x ${size[1]}`);
    check(size[2] <= size[1], `the sheet must not scroll at this size: ${size[2]} > ${size[1]}`);
    check(await settings.textContent('#stats-count') === '18 of 30 practiced, 72% right.', 'the progress sentence');
    check(await settings.textContent('#stats-work') === 'さ, ぬ and き need more work.', 'the three to work on');
    check(await settings.locator('.pick').count() === 54, 'one button per group');
    check(await settings.locator('.pick[aria-pressed="true"]').count() === 6, 'six rows are circled');
    check(await settings.getAttribute('.pick[data-group="row_k"]', 'aria-label') === 'ka row', 'a row is named by its romaji');
    check(await settings.isChecked('#every-10'), 'the interval of the save is circled');
    await settings.waitForSelector('.sheet.ready');
    const moving = () => settings.evaluate(() => document.getAnimations().map(a => a.effect.getTiming().duration).join(' '));
    check(await moving() === '', 'nothing moves while Settings opens');
    await shot(settings, 'settings');

    // Circle は: the loop is drawn and the kana darkens with it.
    await settings.click('.pick[data-group="row_h"]');
    check(await moving() === '220 220', `a click draws the circle and darkens the kana in 220 ms, not ${await moving()}`);
    await settings.waitForTimeout(90);
    await shot(settings, 'settings-circling');
    await settings.waitForTimeout(300);

    // With reduced motion the circle is simply there.
    await settings.emulateMedia({ reducedMotion: 'reduce' });
    await settings.click('.pick[data-group="row_m"]');
    check(await moving() === '', 'with reduced motion nothing is animated');
    await settings.emulateMedia({ reducedMotion: 'no-preference' });

    // Taking a circle away is quicker than drawing it.
    await settings.click('.pick[data-group="row_m"]');
    check(await moving() === '120 120', `a circle goes away in 120 ms, not ${await moving()}`);
    await settings.waitForTimeout(200);
    check(await settings.getAttribute('.pick[data-group="row_h"]', 'aria-pressed') === 'true', 'a click circles the row');

    // The other tab, with the keyboard, and a compound circled there.
    await settings.focus('#tab-hiragana');
    await settings.keyboard.press('ArrowRight');
    check(await settings.isVisible('#panel-katakana') && await settings.isHidden('#panel-hiragana'), 'the arrow key shows Katakana');
    await settings.click('.pick[data-group="kata_compound_s"]');
    await settings.click('.pick[data-group="kata_row_nn"]');
    await settings.click('label[for="every-20"]');
    await settings.waitForTimeout(400);
    await shot(settings, 'settings-katakana');

    await Promise.all([settings.waitForEvent('close'), settings.click('#save').catch(() => {})]);
    const saved = readSave(session).settings;
    check(saved.interval === 20, 'Save keeps the interval');
    check(saved.enabledGroups.join(' ') === 'row_a row_k row_s row_t row_n row_h dakuten_k kata_row_nn kata_compound_s', `Save keeps the circled rows, not ${saved.enabledGroups.join(' ')}`);
  },

  // A save file with the odd things a real one can hold: a count in the
  // millions, numbers saved as text, an entry with parts missing, one that is
  // not an entry, a character this version does not know, an interval the app
  // does not offer, and every group circled.
  async oddsave(run, shot) {
    const save = {
      stats: {
        kya: { shown: 1284000, correct: 3, incorrect: 1283000 },
        kata_sho: { shown: 9, correct: 0, incorrect: 9 },
        kata_n: { shown: 2, correct: 0, incorrect: 2 },
        sa: { shown: 3 },
        ka: { shown: '7', correct: '5', incorrect: '2' },
        wi: { shown: 5, correct: 0, incorrect: 5 },
        ku: null
      },
      settings: { interval: 30, enabledGroups: Object.keys(require('../src/hiragana')) },
      history: ['wi', 5, null]
    };
    const session = await run(save);
    const settings = await session.open('openSettings');
    await settings.waitForSelector('.sheet.ready');
    check(await settings.locator('.pick[aria-pressed="true"]').count() === 54, 'every row is circled');
    check(await settings.isChecked('#every-20'), '30 minutes becomes 20, the nearest the app offers');
    check(await settings.textContent('#stats-count') === '5 of 208 practiced, 0% right.', `the progress sentence, not ${await settings.textContent('#stats-count')}`);
    check(await settings.textContent('#stats-work') === 'ショ, ン and きゃ need more work.', `the three to work on, not ${await settings.textContent('#stats-work')}`);
    const work = await settings.evaluate(() => { const r = document.getElementById('stats-work').getBoundingClientRect(); return [r.height, r.right, innerWidth, document.documentElement.scrollHeight, innerHeight]; });
    check(work[1] <= work[2] && work[3] <= work[4], `the longest sentence stays on the sheet: ${work}`);
    await shot(settings, 'settings-odd-save');
    await settings.close();

    const popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    await playRound(popup, '13231');
    await shot(popup, 'end-odd-save');
  },

  // A screen too short for the sheet: the window is as tall as fits, the page
  // scrolls, and Save can be reached.
  async shortscreen(run, shot) {
    const session = await run(saveWith(['row_k']));
    const settings = await session.open('openSettings', 600);
    await settings.waitForSelector('.sheet.ready');
    const size = await settings.evaluate(() => [innerWidth, innerHeight, document.documentElement.scrollHeight, document.documentElement.scrollWidth]);
    check(size[1] < 600 && size[2] > size[1], `the window is shorter than the sheet and the page scrolls: ${size}`);
    check(size[3] <= size[0], `nothing sticks out sideways: ${size}`);
    await shot(settings, 'settings-short');
    await settings.focus('#save');
    await settings.waitForTimeout(200);
    check(await settings.evaluate(() => { const r = document.getElementById('save').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'the keyboard reaches Save');
    await shot(settings, 'settings-short-save');
  },

  // No progress yet, one row circled, then none, then all, then Start over.
  async settingsedges(run, shot) {
    const session = await run(saveWith(['kata_row_nn']));
    const settings = await session.open('openSettings');
    await settings.waitForSelector('.panel:not([hidden]) .pick');
    check(await settings.isVisible('#panel-katakana'), 'with only katakana circled, Settings opens on Katakana');
    check(await settings.textContent('#stats-count') === 'Nothing practiced yet.', 'zero stats');
    await shot(settings, 'settings-one-row');

    // Nothing circled: Save says so and saves nothing.
    await settings.click('.pick[data-group="kata_row_nn"]');
    await settings.click('#save');
    check(await settings.textContent('#pick-note') === 'Circle at least one row first.', 'Save with nothing circled explains itself');
    await settings.waitForTimeout(400);
    await shot(settings, 'settings-none');
    check(readSave(session).settings.enabledGroups.join() === 'kata_row_nn', 'nothing was saved');

    // Everything circled, in both scripts.
    for (const tab of ['#tab-katakana', '#tab-hiragana']) {
      await settings.click(tab);
      for (const pick of await settings.locator('.panel:not([hidden]) .pick').all()) await pick.click();
    }
    check(await settings.textContent('#pick-note') === '', 'the note goes away once something is circled');
    await settings.waitForTimeout(400);
    await shot(settings, 'settings-all');
    await settings.click('#tab-katakana');
    await shot(settings, 'settings-all-katakana');
    await Promise.all([settings.waitForEvent('close'), settings.click('#save').catch(() => {})]);
    check(readSave(session).settings.enabledGroups.length === 54, 'all 54 groups saved');
  },

  // Start over asks in place, and No is the safe answer.
  async startover(run, shot) {
    const stats = { ka: { shown: 4, correct: 1, incorrect: 3 }, ki: { shown: 2, correct: 0, incorrect: 0 } };
    const session = await run(saveWith(['row_k'], stats));
    const settings = await session.open('openSettings');
    await settings.waitForSelector('.panel:not([hidden]) .pick');
    check(await settings.textContent('#stats-count') === '2 of 5 practiced, 25% right.', 'skips are practice but are not judged');
    check(await settings.textContent('#stats-work') === 'か needs more work.', 'one character to work on');
    await settings.click('#start-over');
    check(await settings.evaluate(() => document.activeElement.id) === 'erase-no', 'No gets the keyboard');
    await shot(settings, 'settings-start-over');
    await settings.keyboard.press('Escape');
    check(await settings.isVisible('#start-over') && Object.keys(readSave(session).stats).length === 2, 'Escape answers No');
    await settings.click('#start-over');
    await settings.click('#erase-yes');
    await settings.waitForSelector('#start-over');
    check(await settings.textContent('#stats-count') === 'Nothing practiced yet.', 'Yes erases the progress');
    check(Object.keys(readSave(session).stats).length === 0, 'and the save is empty');
    check(readSave(session).settings.enabledGroups.join() === 'row_k', 'but the settings stay');
  }
};

async function main() {
  const [outArg, scaleArg, ...names] = process.argv.slice(2);
  if (!outArg) throw new Error('Usage: node tools/shots.js <out-folder> [scale] [scenario ...]');
  const out = path.resolve(outArg);
  const scale = Number(scaleArg) || 1;
  fs.mkdirSync(out, { recursive: true });

  const wanted = names.length > 0 ? names : Object.keys(SCENARIOS);
  let failed = false;
  for (const name of wanted) {
    if (!SCENARIOS[name]) throw new Error(`No scenario "${name}". There are: ${Object.keys(SCENARIOS).join(', ')}`);
    let session;
    const run = async (save) => (session = await launch(scale, save));
    const shot = (page, file) => page.screenshot({ path: path.join(out, `${file}@${scale}x.png`) });
    try {
      await SCENARIOS[name](run, shot);
      const problems = session.problems;
      console.log(`${name}: ok${problems.length ? `, ${problems.length} console problem(s)` : ''}`);
      problems.forEach((p) => console.log(`  ${p.slice(0, 200)}`));
      if (problems.length) failed = true;
    } catch (err) {
      failed = true;
      console.log(`${name}: FAILED: ${err.message}`);
    } finally {
      if (session) await session.close();
    }
  }
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; });
