'use strict';

// "Pencil sound: On / Off" is a saved setting. It is on unless the user
// turned it off, also in a save from before the setting existed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Store } = require('../src/store');

function saveFile(t, contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'risagana-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'hiragana-data.json');
  if (contents) fs.writeFileSync(file, JSON.stringify(contents), 'utf8');
  return file;
}

const onDisk = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('a new install has the pencil sound on', (t) => {
  const store = new Store(saveFile(t));
  assert.equal(store.getSettings().pencilSound, true);
});

test('a save from before the setting existed has it on, and keeps the rest', (t) => {
  const old = {
    stats: { ka: { shown: 4, correct: 1, incorrect: 3 } },
    settings: { interval: 5, enabledGroups: ['row_k'] },
    history: ['ka']
  };
  const store = new Store(saveFile(t, old));
  assert.equal(store.getSettings().pencilSound, true);
  assert.equal(store.getSettings().interval, 5);
  assert.deepEqual(store.getSettings().enabledGroups, ['row_k']);
  assert.deepEqual(store.getStats(), old.stats);
});

test('Off is saved and is still off the next time the app starts', (t) => {
  const file = saveFile(t);
  new Store(file).saveSettings({ pencilSound: false });
  assert.equal(onDisk(file).settings.pencilSound, false);
  assert.equal(new Store(file).getSettings().pencilSound, false);
});

test('saving other settings does not turn the sound back on', (t) => {
  const file = saveFile(t);
  const store = new Store(file);
  store.saveSettings({ pencilSound: false });
  store.saveSettings({ interval: 20, enabledGroups: ['row_a'] });
  assert.equal(new Store(file).getSettings().pencilSound, false);
});

test('On again is saved too', (t) => {
  const file = saveFile(t);
  new Store(file).saveSettings({ pencilSound: false });
  new Store(file).saveSettings({ pencilSound: true });
  assert.equal(new Store(file).getSettings().pencilSound, true);
});

test('a saved value that is neither on nor off counts as on', (t) => {
  for (const odd of ['off', 0, null, 'false', {}]) {
    const file = saveFile(t, { stats: {}, settings: { interval: 10, enabledGroups: ['row_k'], pencilSound: odd }, history: [] });
    assert.equal(new Store(file).getSettings().pencilSound, true, `for ${JSON.stringify(odd)}`);
  }
});
