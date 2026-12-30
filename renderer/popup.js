'use strict';

// One round: five characters, each drawn and then compared with its model,
// and a last screen that says how it went.
//
// The dedication is the same sheet with a fixed round, ありがとう, and its own
// last screen. Nothing about it is saved.

const ROUND_SIZE = 5;
const END_STAYS = 20000;   // the end screen closes by itself after this, if untouched
const SVG = 'http://www.w3.org/2000/svg';

// A compound character (きゃ) has two glyphs. This is where each one sits in
// the drawing area. A single glyph fills the 109-unit box as it is.
const COMPOUND_PLACES = ['translate(-9 8) scale(.82)', 'translate(46 8) scale(.82)'];

const sheet = document.getElementById('sheet');
const romaji = document.getElementById('romaji');
const script = document.getElementById('script');
const tally = document.getElementById('tally');
const model = document.getElementById('model');
const modelOutline = document.getElementById('model-outline');
const modelLine = document.getElementById('model-line');
const pad = document.getElementById('pad');
const ink = document.getElementById('ink');

let index = 0;         // which character of the round, from 0
let answers = [];      // 'got', 'missed' or 'skip', one per character
let current = null;    // { romaji, character, script, strokes }
let view = 'draw';     // 'draw', then 'compare', and 'end' or 'thanks' after the fifth
let busy = false;      // true while an answer is saved and the next one loads
let closeTimer = null;

const dedication = new URLSearchParams(location.search).get('round') === 'dedication';
let fixedRound = null; // dedication only: its five characters
let drawings = [];     // dedication only: what was drawn for each, as path data

// ── Drawing ───────────────────────────────────────────────────────────
// The drawing is a list of SVG paths, one per stroke, in the same units as
// the model. Being vector, it stays sharp at any display scaling.

let stroke = null;     // the stroke being drawn: { points, path }

// A line drawn for a long time without lifting the pencil is kept as several
// paths, each of at most this many points. Every new point redraws the path it
// is on, and one path of thousands of points takes longer than a frame.
const PIECE = 300;

function startPath(from) {
  const path = document.createElementNS(SVG, 'path');
  stroke = { points: [from], path };
  path.setAttribute('d', pathThrough(stroke.points));
  ink.append(path);
}

function pointOf(event) {
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(pad.getScreenCTM().inverse());
  return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
}

// Joins the points through their midpoints, so the line bends smoothly
// instead of showing a corner at every point.
function pathThrough(points) {
  const [first] = points;
  if (points.length === 1) return `M${first[0]} ${first[1]}l0.1 0.1`; // a dot
  let d = `M${first[0]} ${first[1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nextX, nextY] = points[i + 1];
    d += `Q${x} ${y} ${(x + nextX) / 2} ${(y + nextY) / 2}`;
  }
  const last = points[points.length - 1];
  return `${d}L${last[0]} ${last[1]}`;
}

// ── The sound of the pencil ───────────────────────────────────────────
// Only the user's own line sounds: the model, the buttons and the faces are
// silent. The sound is made by pencil-sound.js, with its own pencil (HB).
//
// Nothing of the audio exists until the first line is drawn, and it never
// exists if the sound is off in Settings. If it cannot be made (no audio
// device, or any error), drawing goes on in silence.

const QUIET_AFTER = 3000; // without drawing for this long, the audio is put to sleep

let soundOn = false;      // the setting. Read at the start of every round
let sound = null;         // a PencilSound, from the first line on
let soundFailed = false;
let heard = null;         // where and when the pencil was last heard: { x, y, time }
let sleepTimer = null;

function withSound(action) {
  if (!sound) return;
  try {
    action(sound);
  } catch {
    sound = null;
    soundFailed = true;
  }
}

function soundDown(event) {
  if (!soundOn || soundFailed) return;
  clearTimeout(sleepTimer);
  try {
    if (!sound) sound = new PencilSound();
  } catch {
    soundFailed = true;
    return;
  }
  heard = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  withSound(pencil => pencil.down()); // this also wakes the audio up
}

function soundMove(event) {
  if (!heard) return;
  const distance = Math.hypot(event.clientX - heard.x, event.clientY - heard.y);
  const elapsed = event.timeStamp - heard.time;
  heard = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  withSound(pencil => pencil.move(distance, elapsed));
}

function soundUp() {
  if (!heard) return;
  heard = null;
  withSound(pencil => pencil.up());
  sleepTimer = setTimeout(() => {
    withSound(pencil => pencil.context.suspend().catch(() => {}));
  }, QUIET_AFTER);
}

pad.addEventListener('pointerdown', (event) => {
  if (view !== 'draw' || busy || event.button !== 0) return;
  // Drawing takes the keyboard back from whatever button was clicked last,
  // so Enter shows the answer again.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  pad.setPointerCapture(event.pointerId);
  startPath(pointOf(event));
  soundDown(event);
});

pad.addEventListener('pointermove', (event) => {
  if (!stroke) return;
  // A pen reports more positions than the screen has frames. Use them all.
  const events = event.getCoalescedEvents ? event.getCoalescedEvents() : [];
  for (const e of events.length > 0 ? events : [event]) {
    const point = pointOf(e);
    const last = stroke.points[stroke.points.length - 1];
    if (point[0] === last[0] && point[1] === last[1]) continue;
    stroke.points.push(point);
    if (stroke.points.length === PIECE) {
      stroke.path.setAttribute('d', pathThrough(stroke.points));
      startPath(point); // the line carries on from here
    }
  }
  stroke.path.setAttribute('d', pathThrough(stroke.points));
  soundMove(event);
});

function endStroke() {
  stroke = null;
  soundUp();
}
pad.addEventListener('pointerup', endStroke);
pad.addEventListener('pointercancel', endStroke);

function erase() {
  if (view !== 'draw') return;
  endStroke();
  ink.replaceChildren();
}

// ── The model ─────────────────────────────────────────────────────────
// strokes: one list of SVG paths per glyph, in writing order. Each stroke is
// drawn twice, a graphite outline under a white line. CSS writes them one
// after another, by their --order.

function strokePath(d, order) {
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  path.setAttribute('pathLength', '1');
  path.style.setProperty('--order', order);
  return path;
}

function writeModel(strokes) {
  modelOutline.replaceChildren();
  modelLine.replaceChildren();
  let order = 0;
  strokes.forEach((paths, glyph) => {
    const outline = document.createElementNS(SVG, 'g');
    const line = document.createElementNS(SVG, 'g');
    if (strokes.length > 1 && COMPOUND_PLACES[glyph]) {
      outline.setAttribute('transform', COMPOUND_PLACES[glyph]);
      line.setAttribute('transform', COMPOUND_PLACES[glyph]);
    }
    for (const d of paths) {
      outline.append(strokePath(d, order));
      line.append(strokePath(d, order));
      order++;
    }
    modelOutline.append(outline);
    modelLine.append(line);
  });
}

// ── The round ─────────────────────────────────────────────────────────

// popup.css shows and hides the parts of the sheet by this.
function showView(next) {
  view = next;
  sheet.dataset.view = view;
}

// done: how many strokes of the tally are filled in.
function showTally(done, label) {
  [...tally.children].forEach((mark, i) => mark.classList.toggle('done', i < done));
  tally.setAttribute('aria-label', label);
}

async function nextCharacter() {
  current = dedication ? fixedRound[index] : await window.api.getCharacter();
  ink.replaceChildren();
  modelOutline.replaceChildren();
  modelLine.replaceChildren();
  // Katakana stats use a kata_ prefix. It is never shown.
  romaji.textContent = current.romaji.replace(/^kata_/, '');
  script.textContent = current.script;
  showTally(index, `Character ${index + 1} of ${ROUND_SIZE}`);
  showView('draw');
  busy = false;
}

async function startRound() {
  clearTimeout(closeTimer);
  index = 0;
  answers = [];
  drawings = [];
  busy = true;
  // Asked every round, so a change in Settings is heard in the next one.
  soundOn = (await window.api.getSettings()).pencilSound !== false;
  if (dedication && !fixedRound) fixedRound = await window.api.getDedication();
  await nextCharacter();
}

// The drawing stays where it is, and the model is written underneath it.
function showAnswer() {
  if (view !== 'draw' || busy || !current) return;
  endStroke();
  writeModel(current.strokes);
  // The picture of the answer says which character it is, for a screen reader.
  model.setAttribute('aria-label', `How ${current.character} is written`);
  showView('compare');
}

// answer: 'got', 'missed' or 'skip'. It works while the model is still being
// written: nobody has to wait for the animation.
async function judge(answer) {
  if (view !== 'compare' || busy) return;
  busy = true;
  if (dedication) {
    // Kept for the last screen, and nowhere else.
    drawings.push([...ink.children].map(path => path.getAttribute('d')));
  } else if (answer === 'skip') {
    await window.api.skipCharacter({ romaji: current.romaji });
  } else {
    await window.api.recordResult({ romaji: current.romaji, correct: answer === 'got' });
  }
  answers.push(answer);
  index++;
  if (index < ROUND_SIZE) {
    await nextCharacter();
  } else if (dedication) {
    showThanks();
  } else {
    await showEnd();
  }
}

// ── End of a round ────────────────────────────────────────────────────

const HOW_MANY = ['none', 'one', 'two', 'three', 'four', 'all'];

// A skip is not judged, so it is not counted for or against.
function scoreSentence(given) {
  const right = given.filter(a => a === 'got').length;
  const judged = right + given.filter(a => a === 'missed').length;
  if (judged === 0) return "That's five.";
  if (right === 0) return "That's five, none of them right yet.";
  return `That's five, ${HOW_MANY[right]} of them right.`;
}

async function showEnd() {
  const { interval } = await window.api.getSettings();
  document.getElementById('end-score').textContent = scoreSentence(answers);
  document.getElementById('end-minutes').textContent = interval;
  showTally(ROUND_SIZE, 'Five characters done');
  showView('end');
  busy = false;
  // Left alone, the sheet goes away. Coming back to it keeps it.
  closeTimer = setTimeout(() => window.api.closePopup(), END_STAYS);
}

// ── The dedication ────────────────────────────────────────────────────
// ありがとう, top to bottom, made of the five drawings. This screen does not
// close by itself.

function showThanks() {
  const glyphs = fixedRound.map((character, i) => {
    // A character left blank is written with its model, so the word is whole.
    const own = drawings[i].length > 0 ? drawings[i] : character.strokes.flat();
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 109 109');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(SVG, 'g');
    line.setAttribute('filter', 'url(#pencil-thanks)');
    own.forEach((d, n) => {
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', d);
      // The word is written after the laugh. popup.css times it with these.
      path.setAttribute('pathLength', '1');
      path.style.setProperty('--glyph', i);
      path.style.setProperty('--from', n / own.length);
      path.style.setProperty('--share', 1 / own.length);
      line.append(path);
    });
    svg.append(line);
    return svg;
  });
  document.getElementById('thanks-word').replaceChildren(...glyphs);
  showView('thanks');
  busy = false;
}

function stay() { clearTimeout(closeTimer); }
document.documentElement.addEventListener('mouseenter', stay);
document.addEventListener('focusin', stay);

// ── Controls ──────────────────────────────────────────────────────────

// The buttons of one screen sit where the buttons of the screen before were.
// The second click of a double-click would press one that had just appeared:
// a double-click on "Show me" would answer "Got it" before the model was seen.
// So a button that answers or leaves only takes the first click of a series.
// event.detail counts the clicks; a click from the keyboard has 0.
function onFirstClick(id, action) {
  document.getElementById(id).addEventListener('click', (event) => {
    if (event.detail <= 1) action();
  });
}

document.getElementById('erase').addEventListener('click', erase);
document.getElementById('show').addEventListener('click', showAnswer);
document.getElementById('close').addEventListener('click', () => window.api.closePopup());
onFirstClick('missed', () => judge('missed'));
onFirstClick('skip', () => judge('skip'));
onFirstClick('got', () => judge('got'));
onFirstClick('more', startRound);
onFirstClick('done', () => window.api.closePopup());
onFirstClick('again', startRound);

// Enter shows the answer, then 1 is Missed it, 2 is Skip, 3 is Got it.
// Escape closes. A button that has the keyboard focus keeps its own Enter.
const ANSWER_KEYS = { 1: 'missed', 2: 'skip', 3: 'got' };

document.addEventListener('keydown', (event) => {
  stay();
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === 'Escape') {
    window.api.closePopup();
  } else if (event.key === 'Enter' && view === 'draw' && !(event.target instanceof HTMLButtonElement)) {
    showAnswer();
  } else if (view === 'compare' && ANSWER_KEYS[event.key]) {
    judge(ANSWER_KEYS[event.key]);
  }
});

startRound();
