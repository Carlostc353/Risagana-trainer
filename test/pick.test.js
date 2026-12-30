'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const GROUPS = require('../src/hiragana');
const { Store, buildPool } = require('../src/store');

const PICKS = 500;

// A store with one group enabled and a history left over from other groups.
// Saving is switched off: these tests pick thousands of times.
function storeWith(group) {
  const store = new Store(path.join(__dirname, 'no-such-folder', 'hiragana-data.json'));
  store._save = () => {};
  store.data.settings.enabledGroups = [group];
  store.data.history = ['ro', 'na'];
  return store;
}

for (const group of Object.keys(GROUPS)) {
  const pool = buildPool([group]);
  const size = Object.keys(pool).length;

  test(`${group} alone (${size}): every pick is from the group, with no immediate repeat`, () => {
    const store = storeWith(group);
    let previous = null;
    for (let i = 0; i < PICKS; i++) {
      const picked = store.pickCharacter();
      assert.ok(Object.hasOwn(pool, picked.romaji), `pick ${i}: "${picked.romaji}" is not in ${group}`);
      assert.equal(picked.character, pool[picked.romaji]);
      assert.equal(picked.script, group.startsWith('kata_') ? 'katakana' : 'hiragana');
      if (size >= 2) assert.notEqual(picked.romaji, previous, `pick ${i}: "${previous}" twice in a row`);
      previous = picked.romaji;
    }
  });
}

test('a five-character group does not repeat the same order forever', () => {
  const store = storeWith('row_k');
  const picks = [];
  for (let i = 0; i < PICKS; i++) picks.push(store.pickCharacter().romaji);
  const sameCycle = picks.every((romaji, i) => i < 5 || romaji === picks[i - 5]);
  assert.equal(sameCycle, false);
});
