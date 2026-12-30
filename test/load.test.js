'use strict';

// A save file can hold odd things: an older version wrote it, someone edited
// it by hand, or part of it was damaged. Loading must turn it into something
// the rest of the app can count on, without throwing the progress away.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Store, summarizeStats } = require('../src/store');

function storeWith(t, contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'risagana-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'hiragana-data.json');
  fs.writeFileSync(file, JSON.stringify(contents), 'utf8');
  return new Store(file);
}

const save = (stats, interval = 10) => ({ stats, settings: { interval, enabledGroups: ['row_k'] }, history: [] });

test('a stats entry with parts missing counts them as zero', (t) => {
  const store = storeWith(t, save({ ka: { shown: 3 } }));
  assert.deepEqual(store.getStats().ka, { shown: 3, correct: 0, incorrect: 0 });
});

test('numbers saved as text are read as numbers, not glued together', (t) => {
  const store = storeWith(t, save({ ka: { shown: '7', correct: '5', incorrect: '2' } }));
  assert.deepEqual(store.getStats().ka, { shown: 7, correct: 5, incorrect: 2 });
  assert.equal(summarizeStats(store.getStats(), ['row_k']).accuracy, 5 / 7);
});

test('a count that is not a count becomes zero', (t) => {
  const store = storeWith(t, save({ ka: { shown: 2, correct: -1, incorrect: 'many' } }));
  assert.deepEqual(store.getStats().ka, { shown: 2, correct: 0, incorrect: 0 });
});

test('an entry that is not an entry is dropped, and the rest is kept', (t) => {
  const store = storeWith(t, save({ ka: null, ki: 5, ku: { shown: 4, correct: 1, incorrect: 3 } }));
  assert.deepEqual(store.getStats(), { ku: { shown: 4, correct: 1, incorrect: 3 } });
  assert.doesNotThrow(() => summarizeStats(store.getStats(), ['row_k']));
  assert.doesNotThrow(() => store.pickCharacter());
});

test('an interval the app does not offer becomes the nearest one it does', (t) => {
  assert.equal(storeWith(t, save({}, 30)).getSettings().interval, 20);
  assert.equal(storeWith(t, save({}, 1)).getSettings().interval, 2);
  assert.equal(storeWith(t, save({}, '5')).getSettings().interval, 5);
  assert.equal(storeWith(t, save({}, 10)).getSettings().interval, 10);
});

test('an interval that is not a number of minutes becomes ten', (t) => {
  for (const odd of [null, 'soon', 0, -5, {}]) {
    assert.equal(storeWith(t, save({}, odd)).getSettings().interval, 10);
  }
});

test('a character this version does not know is never listed as needing work', () => {
  const stats = {
    wi: { shown: 5, correct: 1, incorrect: 4 },
    ka: { shown: 4, correct: 1, incorrect: 3 }
  };
  const { worstChars } = summarizeStats(stats, ['row_k']);
  assert.deepEqual(worstChars.map(c => c.character), ['か']);
});
