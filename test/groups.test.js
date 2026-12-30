'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const GROUPS = require('../src/hiragana');
const { Store, buildPool, DEFAULT_GROUPS, migrateGroups } = require('../src/store');

const ROWS = ['row_a', 'row_k', 'row_s', 'row_t', 'row_n', 'row_h', 'row_m', 'row_y', 'row_r', 'row_w', 'row_nn'];
const KATA_ROWS = ROWS.map(k => `kata_${k}`);

// The 46 pairs of the old "basic" groups. Saved stats are keyed by these romaji.
const OLD_ROMAJI = ('a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ' +
  'ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa wo n').split(' ');
const OLD_HIRAGANA = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'];
const OLD_KATAKANA = [...'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン'];

const OLD_SAVE = {
  stats: { ka: { shown: 4, correct: 2, incorrect: 1 }, kata_shi: { shown: 2, correct: 0, incorrect: 2 } },
  settings: { interval: 5, enabledGroups: ['basic', 'dakuten_k'] },
  history: ['ro', 'na']
};

// Makes a temporary folder with a saved file in it and returns the paths the store uses.
function tempSave(t, contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'risagana-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'hiragana-data.json');
  if (contents !== undefined) fs.writeFileSync(file, contents, 'utf8');
  return {
    file,
    backup: path.join(dir, 'hiragana-data.before-rows.json'),
    corrupt: path.join(dir, 'hiragana-data.corrupt.json')
  };
}

test('the split keeps every romaji and kana of the old basic groups', () => {
  assert.equal(GROUPS.basic, undefined);
  assert.equal(GROUPS.kata_basic, undefined);
  assert.deepEqual(Object.keys(GROUPS).filter(k => k.startsWith('row_')), ROWS);
  assert.deepEqual(Object.keys(GROUPS).filter(k => k.startsWith('kata_row_')), KATA_ROWS);

  const hira = buildPool(ROWS);
  assert.deepEqual(Object.keys(hira), OLD_ROMAJI);
  assert.deepEqual(Object.values(hira), OLD_HIRAGANA);

  const kata = buildPool(KATA_ROWS);
  assert.deepEqual(Object.keys(kata), OLD_ROMAJI.map(r => `kata_${r}`));
  assert.deepEqual(Object.values(kata), OLD_KATAKANA);

  assert.equal(Object.keys(buildPool(Object.keys(GROUPS))).length, 208);
});

test('the default is every hiragana row', () => {
  assert.deepEqual([...DEFAULT_GROUPS], ROWS);
});

test('migrateGroups turns "basic" into the hiragana rows', () => {
  assert.deepEqual(migrateGroups(['basic']), ROWS);
});

test('migrateGroups turns "kata_basic" into the katakana rows and keeps other groups', () => {
  assert.deepEqual(migrateGroups(['dakuten_k', 'kata_basic']), ['dakuten_k', ...KATA_ROWS]);
});

test('migrateGroups changes nothing the second time', () => {
  const once = migrateGroups(['basic', 'kata_basic', 'compound_k']);
  assert.deepEqual(migrateGroups(once), once);
});

test('migrateGroups drops unknown and repeated groups', () => {
  assert.deepEqual(migrateGroups(['row_k', 'nope', 'row_k', 'basic']), ['row_k', ...ROWS.filter(k => k !== 'row_k')]);
});

test('migrateGroups falls back to the default when nothing usable is left', () => {
  assert.deepEqual(migrateGroups([]), ROWS);
  assert.deepEqual(migrateGroups(['nope']), ROWS);
  assert.deepEqual(migrateGroups('basic'), ROWS);
  assert.deepEqual(migrateGroups(undefined), ROWS);
});

test('a new install starts with the default groups', (t) => {
  const { file } = tempSave(t);
  const store = new Store(file);
  assert.deepEqual(store.getSettings().enabledGroups, ROWS);
  assert.deepEqual(store.getStats(), {});
});

test('an old save is migrated on disk at once, with a backup, and keeps its progress', (t) => {
  const original = JSON.stringify(OLD_SAVE, null, 2);
  const { file, backup } = tempSave(t, original);

  const store = new Store(file);

  assert.deepEqual(store.getSettings(), { interval: 5, enabledGroups: [...ROWS, 'dakuten_k'], pencilSound: true });
  assert.deepEqual(store.getStats(), OLD_SAVE.stats);

  // No pick and no save were asked for: the file is already migrated.
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(onDisk.settings.enabledGroups, [...ROWS, 'dakuten_k']);
  assert.deepEqual(onDisk.stats, OLD_SAVE.stats);
  assert.deepEqual(onDisk.history, OLD_SAVE.history);

  assert.equal(fs.readFileSync(backup, 'utf8'), original);
});

test('a save that is already migrated is left alone', (t) => {
  const migrated = JSON.stringify({ ...OLD_SAVE, settings: { interval: 5, enabledGroups: ['row_k'] } });
  const { file, backup } = tempSave(t, migrated);

  new Store(file);

  assert.equal(fs.readFileSync(file, 'utf8'), migrated);
  assert.equal(fs.existsSync(backup), false);
});

test('an existing backup is never overwritten', (t) => {
  const { file, backup } = tempSave(t, JSON.stringify(OLD_SAVE));
  fs.writeFileSync(backup, 'the first backup', 'utf8');

  new Store(file);

  assert.equal(fs.readFileSync(backup, 'utf8'), 'the first backup');
});

test('if the backup cannot be written, the original file is not touched and no progress is lost', (t) => {
  const original = JSON.stringify(OLD_SAVE, null, 2);
  const { file, backup } = tempSave(t, original);
  t.mock.method(fs, 'copyFileSync', () => { throw new Error('disk full'); });

  const store = new Store(file);

  assert.deepEqual(store.getStats(), OLD_SAVE.stats);
  assert.deepEqual(store.getSettings().enabledGroups, [...ROWS, 'dakuten_k']);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.equal(fs.existsSync(backup), false);
});

test('odd settings never cost the saved progress', (t) => {
  const noSettings = tempSave(t, JSON.stringify({ stats: OLD_SAVE.stats, history: ['ka'] }));
  const a = new Store(noSettings.file);
  assert.deepEqual(a.getStats(), OLD_SAVE.stats);
  assert.deepEqual(a.getSettings(), { interval: 10, enabledGroups: ROWS, pencilSound: true });

  const textGroups = tempSave(t, JSON.stringify({ ...OLD_SAVE, settings: { interval: 2, enabledGroups: 'basic' } }));
  const b = new Store(textGroups.file);
  assert.deepEqual(b.getStats(), OLD_SAVE.stats);
  assert.deepEqual(b.getSettings(), { interval: 2, enabledGroups: ROWS, pencilSound: true });
});

test('a corrupt file is copied aside before starting empty', (t) => {
  const broken = '{ "stats": { "ka": { "shown": 4, "corr';
  const { file, corrupt } = tempSave(t, broken);

  const store = new Store(file);

  assert.equal(fs.readFileSync(corrupt, 'utf8'), broken);
  assert.deepEqual(store.getStats(), {});
  assert.deepEqual(store.getSettings().enabledGroups, ROWS);
});

test('valid JSON that is not an object counts as corrupt', (t) => {
  const { file, corrupt } = tempSave(t, '[1, 2, 3]');

  const store = new Store(file);

  assert.equal(fs.readFileSync(corrupt, 'utf8'), '[1, 2, 3]');
  assert.deepEqual(store.getStats(), {});
});
