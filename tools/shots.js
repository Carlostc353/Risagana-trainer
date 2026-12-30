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

const SCENARIOS = {
  async popup(run, shot) {
    const session = await run(saveWith(['row_k']));
    const popup = await session.open('showPopup');
    await popup.waitForTimeout(400);
    await shot(popup, 'popup');
    return session;
  },
  async settings(run, shot) {
    const session = await run(saveWith(['row_k', 'kata_row_s']));
    const settings = await session.open('openSettings');
    await settings.waitForTimeout(400);
    await shot(settings, 'settings');
    return session;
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
