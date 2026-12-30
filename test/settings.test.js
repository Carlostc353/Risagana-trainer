'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const GROUPS = require('../src/hiragana');
const { groupList, summarizeStats } = require('../src/store');

const firsts = (script, kind) => groupList()
  .filter(g => g.script === script && g.kind === kind)
  .map(g => g.first);

test('Settings gets every group once, in the order of hiragana.js', () => {
  assert.deepEqual(groupList().map(g => g.key), Object.keys(GROUPS));
});

test('a row is shown by its first character', () => {
  assert.deepEqual(firsts('hiragana', 'row'), ['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', 'わ', 'ん']);
  assert.deepEqual(firsts('hiragana', 'dakuten'), ['が', 'ざ', 'だ', 'ば', 'ぱ']);
  assert.deepEqual(firsts('hiragana', 'compound'),
    ['きゃ', 'しゃ', 'ちゃ', 'にゃ', 'ひゃ', 'みゃ', 'りゃ', 'ぎゃ', 'じゃ', 'びゃ', 'ぴゃ']);
  assert.deepEqual(firsts('katakana', 'row'), ['ア', 'カ', 'サ', 'タ', 'ナ', 'ハ', 'マ', 'ヤ', 'ラ', 'ワ', 'ン']);
  assert.deepEqual(firsts('katakana', 'dakuten'), ['ガ', 'ザ', 'ダ', 'バ', 'パ']);
  assert.deepEqual(firsts('katakana', 'compound'),
    ['キャ', 'シャ', 'チャ', 'ニャ', 'ヒャ', 'ミャ', 'リャ', 'ギャ', 'ジャ', 'ビャ', 'ピャ']);
});

test('a row is named by its first romaji, the same in both scripts', () => {
  const name = (key) => groupList().find(g => g.key === key).name;
  assert.equal(name('row_k'), 'ka row');
  assert.equal(name('kata_row_k'), 'ka row');
  assert.equal(name('row_a'), 'a row');
  assert.equal(name('handakuten'), 'pa row');
  assert.equal(name('compound_s'), 'sha row');
});

test('a character that was never missed does not need more work', () => {
  const stats = {
    ka: { shown: 4, correct: 4, incorrect: 0 },
    ki: { shown: 4, correct: 1, incorrect: 3 },
    ku: { shown: 2, correct: 1, incorrect: 1 }
  };
  const { worstChars } = summarizeStats(stats, ['row_k']);
  assert.deepEqual(worstChars.map(c => c.character), ['き', 'く']);
});
