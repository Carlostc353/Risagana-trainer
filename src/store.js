'use strict';

const fs = require('fs');
const GROUPS = require('./hiragana');
const STROKES = require('./strokes');

const HISTORY_SIZE = 5;
const INTERVALS = [2, 5, 10, 20]; // minutes between popups
const DEFAULT_INTERVAL = 10;

const ROWS = Object.keys(GROUPS).filter(k => k.startsWith('row_'));
const KATA_ROWS = Object.keys(GROUPS).filter(k => k.startsWith('kata_row_'));
const DEFAULT_GROUPS = Object.freeze([...ROWS]);

function defaultData() {
  return {
    stats: {},
    settings: { interval: DEFAULT_INTERVAL, enabledGroups: [...DEFAULT_GROUPS], pencilSound: true },
    history: [],
    // A new install starts with the round dedicated to りさ先生, once.
    dedicationShown: false
  };
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Saves from before the rows know one "basic" group per script. This turns any
// saved list into groups that exist today. Running it twice changes nothing.
function migrateGroups(groups) {
  if (!Array.isArray(groups)) return [...DEFAULT_GROUPS];
  const result = [];
  for (const saved of groups) {
    const keys = saved === 'basic' ? ROWS : saved === 'kata_basic' ? KATA_ROWS : [saved];
    for (const key of keys) {
      if (Object.hasOwn(GROUPS, key) && !result.includes(key)) result.push(key);
    }
  }
  return result.length > 0 ? result : [...DEFAULT_GROUPS];
}

// A save file can hold odd things: an older version wrote it, or someone
// edited it. These two turn what is there into what the app counts on.

// How many times, as a whole number that is not negative.
function count(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Every entry gets its three counts. What is not an entry at all is dropped.
function cleanStats(stats) {
  return Object.fromEntries(Object.entries(stats)
    .filter(([, s]) => isObject(s))
    .map(([romaji, s]) => [romaji, {
      shown: count(s.shown), correct: count(s.correct), incorrect: count(s.incorrect)
    }]));
}

// The interval the app offers that is nearest to the saved one.
function nearestInterval(value) {
  const minutes = typeof value === 'string' ? Number(value) : value;
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return DEFAULT_INTERVAL;
  return INTERVALS.reduce((best, i) => (Math.abs(i - minutes) < Math.abs(best - minutes) ? i : best));
}

function buildPool(enabledGroups) {
  const pool = {};
  for (const k of enabledGroups) {
    const group = GROUPS[k] || {};
    const isKata = k.startsWith('kata_');
    for (const [romaji, char] of Object.entries(group)) {
      pool[isKata ? `kata_${romaji}` : romaji] = char;
    }
  }
  return pool;
}

const ALL_CHARS = buildPool(Object.keys(GROUPS));

// The handwritten strokes of a character: one list of SVG paths per glyph, in
// writing order. きゃ has two glyphs, so it gives two lists.
function strokesFor(character) {
  return [...character].map(glyph => STROKES[glyph] || []);
}

// What Settings shows for each group: the first character of a row stands
// for the whole row, and its romaji names it ("ka row").
function groupList() {
  return Object.entries(GROUPS).map(([key, chars]) => {
    const [romaji, first] = Object.entries(chars)[0];
    const plain = key.replace(/^kata_/, '');
    return {
      key,
      script: key.startsWith('kata_') ? 'katakana' : 'hiragana',
      kind: plain.startsWith('row_') ? 'row' : plain.startsWith('compound_') ? 'compound' : 'dakuten',
      first,
      name: `${romaji} row`
    };
  });
}

// The round dedicated to りさ先生: ありがとう, one character at a time. It has the
// same shape as what pickCharacter() returns, but it is fixed, and nothing
// about it is ever written to stats or history.
const DEDICATION = ['a', 'ri', 'ga', 'to', 'u'];

function dedicationRound() {
  return DEDICATION.map(romaji => {
    const character = ALL_CHARS[romaji];
    return { romaji, character, script: 'hiragana', strokes: strokesFor(character) };
  });
}

// "Judged" means answered with Got it or Missed it. A skip is shown but not
// judged, so it never counts for or against the user.
function judged(s) {
  return s.correct + s.incorrect;
}

function missRate(s) {
  return judged(s) > 0 ? s.incorrect / judged(s) : 0;
}

// How likely a character is to be picked: 10 until it has been judged once,
// then from 1 (never missed) to 10 (always missed).
function pickWeight(s) {
  if (!s || judged(s) === 0) return 10;
  return 1 + missRate(s) * 9;
}

// The numbers Settings shows. accuracy is null until something has been judged.
function summarizeStats(stats, enabledGroups) {
  const enabledChars = buildPool(enabledGroups);
  const all = Object.values(stats);
  const totalJudged = all.reduce((sum, s) => sum + judged(s), 0);
  const totalCorrect = all.reduce((sum, s) => sum + s.correct, 0);

  // The characters that need more work: judged at least twice and missed at
  // least once, the most missed first.
  const worstChars = Object.entries(stats)
    .filter(([romaji, s]) => Object.hasOwn(ALL_CHARS, romaji) && judged(s) >= 2 && s.incorrect > 0)
    .map(([romaji, s]) => ({
      romaji,
      displayRomaji: romaji.replace(/^kata_/, ''),
      character: ALL_CHARS[romaji],
      missRate: missRate(s)
    }))
    .sort((a, b) => b.missRate - a.missRate)
    .slice(0, 5);

  return {
    stats,
    total: Object.keys(enabledChars).length,
    practiced: Object.keys(stats).filter(romaji => Object.hasOwn(enabledChars, romaji)).length,
    accuracy: totalJudged > 0 ? totalCorrect / totalJudged : null,
    worstChars
  };
}

class Store {
  // dataPath: full path of the JSON file that holds the progress.
  constructor(dataPath) {
    this.dataPath = dataPath;
    this.data = this._load();
  }

  // hiragana-data.json -> hiragana-data.<tag>.json, in the same folder.
  _copyPath(tag) {
    return this.dataPath.replace(/\.json$/, '') + `.${tag}.json`;
  }

  _load() {
    if (!fs.existsSync(this.dataPath)) return defaultData();

    // A file that is there but cannot be read (locked, no permission) is not
    // corrupt. The error goes up and nothing is touched.
    const raw = fs.readFileSync(this.dataPath, 'utf8');

    let data;
    try {
      data = JSON.parse(raw);
      if (!isObject(data)) throw new Error('not an object');
    } catch (_) {
      // Unreadable progress: keep a copy of it before starting empty.
      try { fs.copyFileSync(this.dataPath, this._copyPath('corrupt')); } catch (_) {}
      return defaultData();
    }

    // From here on the progress is real. Nothing below may fall back to empty
    // data: the next save would write that emptiness over the file.
    data.stats = isObject(data.stats) ? cleanStats(data.stats) : {};
    if (!Array.isArray(data.history)) {
      data.history = data.lastShown ? [data.lastShown] : [];
      delete data.lastShown;
    }
    data.settings = { ...defaultData().settings, ...(isObject(data.settings) ? data.settings : {}) };
    // A save from before the dedication existed belongs to someone who already
    // uses the app: the dedication does not open by itself for them.
    if (typeof data.dedicationShown !== 'boolean') data.dedicationShown = true;
    data.settings.interval = nearestInterval(data.settings.interval);
    // The pencil sounds unless the user turned it off. A save from before the
    // setting existed gets it on from the defaults above.
    if (typeof data.settings.pencilSound !== 'boolean') data.settings.pencilSound = true;

    const saved = data.settings.enabledGroups;
    data.settings.enabledGroups = migrateGroups(saved);
    if (JSON.stringify(saved) !== JSON.stringify(data.settings.enabledGroups)) {
      this._saveMigrated(data);
    }
    return data;
  }

  // Writes the migrated file only once a copy of the original exists. If the
  // copy or the write fails, the migrated settings stay in memory only.
  _saveMigrated(data) {
    try {
      const backup = this._copyPath('before-rows');
      if (!fs.existsSync(backup)) fs.copyFileSync(this.dataPath, backup);
      this._save(data);
    } catch (_) {}
  }

  _save(data = this.data) {
    fs.writeFileSync(this.dataPath, JSON.stringify(data, null, 2), 'utf8');
  }

  getStats() { return this.data.stats; }
  getSettings() { return this.data.settings; }

  needsDedication() { return this.data.dedicationShown === false; }

  markDedicationShown() {
    this.data.dedicationShown = true;
    this._save();
  }

  recordResult(romaji, correct) {
    if (!this.data.stats[romaji]) {
      this.data.stats[romaji] = { shown: 0, correct: 0, incorrect: 0 };
    }
    const s = this.data.stats[romaji];
    s.shown++;
    if (correct) s.correct++; else s.incorrect++;
    this._save();
  }

  recordSkip(romaji) {
    if (!this.data.stats[romaji]) {
      this.data.stats[romaji] = { shown: 0, correct: 0, incorrect: 0 };
    }
    this.data.stats[romaji].shown++;
    this._save();
  }

  saveSettings(settings) {
    this.data.settings = { ...this.data.settings, ...settings };
    this._save();
  }

  resetStats() {
    this.data.stats = {};
    this.data.history = [];
    this._save();
  }

  pickCharacter() {
    let pool = buildPool(this.data.settings.enabledGroups);
    if (Object.keys(pool).length === 0) pool = buildPool(DEFAULT_GROUPS);
    const chars = Object.keys(pool);

    // Recent characters are left out so they don't repeat. Only history from
    // this pool counts, and never more than half of the pool, so even a group
    // of one always has a candidate.
    const blocked = Math.min(HISTORY_SIZE, Math.floor(chars.length / 2));
    const shownFromPool = this.data.history.filter(romaji => Object.hasOwn(pool, romaji));
    // slice(-0) returns the whole list, not an empty one, so 0 is handled apart.
    const recent = new Set(blocked > 0 ? shownFromPool.slice(-blocked) : []);
    const candidates = chars.filter(romaji => !recent.has(romaji));

    const stats = this.data.stats;
    const weights = candidates.map(romaji => pickWeight(stats[romaji]));

    const total = weights.reduce((a, b) => a + b, 0);
    let rand = Math.random() * total;
    let picked = candidates[candidates.length - 1];
    for (let i = 0; i < candidates.length; i++) {
      rand -= weights[i];
      if (rand <= 0) { picked = candidates[i]; break; }
    }

    this.data.history = [...this.data.history, picked].slice(-HISTORY_SIZE);
    this._save();
    const script = picked.startsWith('kata_') ? 'katakana' : 'hiragana';
    const character = pool[picked];
    return { romaji: picked, character, script, strokes: strokesFor(character) };
  }
}

module.exports = {
  Store, buildPool, DEFAULT_GROUPS, INTERVALS, migrateGroups,
  missRate, pickWeight, summarizeStats, strokesFor, dedicationRound, groupList
};
