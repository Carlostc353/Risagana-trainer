'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const STROKES = require('../src/strokes');

// The tally of the popup is plain markup, so it is there before any script
// runs. This keeps it equal to the stroke data it was copied from.
test('the 正 tally in popup.html has the strokes of src/strokes.js', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'popup.html'), 'utf8');
  const tally = html.match(/<svg id="tally"[\s\S]*?<\/svg>/);
  assert.ok(tally, 'popup.html has no #tally');
  const paths = [...tally[0].matchAll(/<path d="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(paths, STROKES['正']);
  assert.equal(paths.length, 5);
});
