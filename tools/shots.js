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
    args: [ROOT, `--force-device-scale-factor=${scale}`],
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
    async open(name) {
      const [page] = await Promise.all([
        app.waitForEvent('window'),
        app.evaluate(({ app }, which) => app.windows[which](), name)
      ]);
      watch(page);
      await page.waitForLoadState('load');
      return page;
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
    await popup.waitForTimeout(1300);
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
    await popup.waitForTimeout(1300);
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
    await popup.waitForTimeout(1300);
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
    let popup = await session.open('showPopup');
    await popup.waitForSelector('#romaji:not(:empty)');
    check(popup.url().includes('round=dedication') && await popup.textContent('#romaji') === 'a', 'the first popup of a new install is the dedication');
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

  async settings(run, shot) {
    const session = await run(saveWith(['row_k', 'kata_row_s']));
    const settings = await session.open('openSettings');
    await settings.waitForTimeout(400);
    await shot(settings, 'settings');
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
