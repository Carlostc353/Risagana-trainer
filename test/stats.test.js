'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { Store, missRate, pickWeight, summarizeStats } = require('../src/store');

// A store that never touches the disk.
function memoryStore() {
  const store = new Store(path.join(__dirname, 'no-such-folder', 'hiragana-data.json'));
  store._save = () => {};
  return store;
}

test('missRate divides by the answers judged, not by the times shown', () => {
  assert.equal(missRate({ shown: 4, correct: 1, incorrect: 1 }), 0.5);
  assert.equal(missRate({ shown: 2, correct: 0, incorrect: 2 }), 1);
  assert.equal(missRate({ shown: 3, correct: 0, incorrect: 0 }), 0);
});

test('skips do not lower accuracy', () => {
  const stats = { ka: { shown: 4, correct: 1, incorrect: 1 } };
  assert.equal(summarizeStats(stats, ['row_k']).accuracy, 0.5);
});

test('skipping in the app leaves accuracy where it was', () => {
  const store = memoryStore();
  store.recordResult('ka', true);
  store.recordResult('ki', false);
  const before = summarizeStats(store.getStats(), ['row_k']).accuracy;

  store.recordSkip('ka');
  store.recordSkip('ku');
  store.recordSkip('ku');

  assert.equal(before, 0.5);
  assert.equal(summarizeStats(store.getStats(), ['row_k']).accuracy, 0.5);
});

test('with only skips there is no accuracy and nothing needs work', () => {
  const stats = { ka: { shown: 3, correct: 0, incorrect: 0 } };
  const summary = summarizeStats(stats, ['row_k']);
  assert.equal(summary.accuracy, null);
  assert.deepEqual(summary.worstChars, []);
  assert.equal(summary.practiced, 1);
  assert.equal(summary.total, 5);
});

test('with no stats at all there is no accuracy', () => {
  const summary = summarizeStats({}, ['row_k', 'row_w']);
  assert.equal(summary.accuracy, null);
  assert.equal(summary.practiced, 0);
  assert.equal(summary.total, 7);
});

test('the needs-work list wants two judged answers and sorts by miss rate', () => {
  const stats = {
    ka: { shown: 5, correct: 0, incorrect: 1 },        // judged once: not listed
    ki: { shown: 6, correct: 1, incorrect: 1 },        // 50%, four skips ignored
    kata_shi: { shown: 2, correct: 0, incorrect: 2 }   // 100%
  };
  assert.deepEqual(summarizeStats(stats, ['row_k']).worstChars, [
    { romaji: 'kata_shi', displayRomaji: 'shi', character: 'シ', missRate: 1 },
    { romaji: 'ki', displayRomaji: 'ki', character: 'き', missRate: 0.5 }
  ]);
});

test('practiced counts only characters of the enabled groups', () => {
  const stats = {
    ka: { shown: 1, correct: 1, incorrect: 0 },
    a: { shown: 1, correct: 1, incorrect: 0 }
  };
  const summary = summarizeStats(stats, ['row_k']);
  assert.equal(summary.practiced, 1);
  assert.equal(summary.total, 5);
});

test('a character that was only skipped is picked like a new one', () => {
  assert.equal(pickWeight(undefined), 10);
  assert.equal(pickWeight({ shown: 3, correct: 0, incorrect: 0 }), 10);
  assert.equal(pickWeight({ shown: 4, correct: 2, incorrect: 0 }), 1);
  assert.equal(pickWeight({ shown: 4, correct: 1, incorrect: 1 }), 5.5);
  assert.equal(pickWeight({ shown: 2, correct: 0, incorrect: 2 }), 10);
});
