'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const GROUPS = require('../src/hiragana');
const { Store, strokesFor } = require('../src/store');

test('every character in hiragana.js has strokes, one list of paths per glyph', () => {
  let checked = 0;
  for (const [group, chars] of Object.entries(GROUPS)) {
    for (const character of Object.values(chars)) {
      const glyphs = [...character];
      const strokes = strokesFor(character);
      assert.equal(strokes.length, glyphs.length, `${group} ${character}: one list per glyph`);
      strokes.forEach((paths, i) => {
        assert.ok(Array.isArray(paths) && paths.length > 0, `${group} ${character}: no strokes for ${glyphs[i]}`);
        for (const d of paths) {
          assert.ok(typeof d === 'string' && d.startsWith('M'), `${group} ${character}: bad path for ${glyphs[i]}`);
        }
      });
      checked++;
    }
  }
  assert.equal(checked, 208);
});

test('a compound character has the strokes of both glyphs, in writing order', () => {
  const [ki, smallYa] = strokesFor('きゃ');
  assert.deepEqual(ki, strokesFor('き')[0]);
  assert.deepEqual(smallYa, strokesFor('ゃ')[0]);
  assert.equal(strokesFor('きゃ').length, 2);
});

test('pickCharacter returns the strokes with the character', () => {
  const store = new Store(path.join(__dirname, 'no-such-folder', 'hiragana-data.json'));
  store._save = () => {};

  store.data.settings.enabledGroups = ['compound_k'];
  const compound = store.pickCharacter();
  assert.deepEqual(compound.strokes, strokesFor(compound.character));
  assert.equal(compound.strokes.length, 2);

  store.data.settings.enabledGroups = ['kata_row_nn'];
  const single = store.pickCharacter();
  assert.equal(single.character, 'ン');
  assert.deepEqual(single.strokes, strokesFor('ン'));
  assert.equal(single.strokes.length, 1);
});
