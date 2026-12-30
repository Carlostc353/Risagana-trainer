'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Store, dedicationRound, strokesFor } = require('../src/store');

function tempFile(t, contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'risagana-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'hiragana-data.json');
  if (contents !== undefined) fs.writeFileSync(file, JSON.stringify(contents), 'utf8');
  return file;
}

const SAVE = {
  stats: { ka: { shown: 3, correct: 2, incorrect: 1 } },
  settings: { interval: 5, enabledGroups: ['row_k'] },
  history: ['ka', 'ki']
};

test('the dedication round is あ り が と う, each with its strokes', () => {
  const round = dedicationRound();
  assert.deepEqual(round.map(c => c.character), ['あ', 'り', 'が', 'と', 'う']);
  assert.deepEqual(round.map(c => c.romaji), ['a', 'ri', 'ga', 'to', 'u']);
  for (const c of round) {
    assert.equal(c.script, 'hiragana');
    assert.deepEqual(c.strokes, strokesFor(c.character));
    assert.equal(c.strokes.length, 1);
    assert.ok(c.strokes[0].length > 0);
  }
});

test('a fresh install starts with the dedication, once', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  assert.equal(store.needsDedication(), true);

  store.markDedicationShown();
  assert.equal(store.needsDedication(), false);
  assert.equal(new Store(file).needsDedication(), false);
});

test('a save from before the dedication existed does not get it by surprise', (t) => {
  const store = new Store(tempFile(t, SAVE));
  assert.equal(store.needsDedication(), false);
});

test('the dedication never touches stats or history', (t) => {
  const file = tempFile(t, { ...SAVE, dedicationShown: false });
  const store = new Store(file);
  assert.equal(store.needsDedication(), true);

  dedicationRound();
  store.markDedicationShown();

  assert.deepEqual(store.getStats(), SAVE.stats);
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(onDisk.stats, SAVE.stats);
  assert.deepEqual(onDisk.history, SAVE.history);
  assert.equal(onDisk.dedicationShown, true);
});
