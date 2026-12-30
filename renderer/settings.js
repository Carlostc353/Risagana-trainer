'use strict';

// Settings: which rows of kana to practice, how often to ask, and how it is
// going. Nothing is saved until Save.

const SVG = 'http://www.w3.org/2000/svg';

// A size token of the stylesheet, as a number of pixels.
function px(token) {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(token));
}

// ── The red circle ────────────────────────────────────────────────────
// A loop as a pencil draws it: once around, starting just right of the top,
// a little uneven, and ending just past where it began. There are three
// hands, so that neighbours don't look stamped. CSS draws it (settings.css).

const HANDS = [
  [0, 0, 0, 0],
  [1.2, -1, -1.4, 0.8],
  [-1, 1.2, 1, -1.2]
];
const ROUND = 0.55; // how far the handles of a quarter turn reach

function loopPath(width, height, hand) {
  const [a, b, c, d] = HANDS[hand % HANDS.length];
  const cx = width / 2;
  const cy = height / 2;
  const rx = width / 2 - 2; // room for the line and its wobble
  const ry = height / 2 - 2;
  const top = cy - ry;
  const bottom = cy + ry + c;
  const left = cx - rx + a;
  const right = cx + rx + b;
  return [
    'M', cx + rx * 0.14, top - 1,
    'C', cx - rx * ROUND, top - 1 + d, left, cy - ry * ROUND, left, cy + a,
    'C', left, cy + ry * ROUND, cx - rx * ROUND, bottom, cx + c, bottom,
    'C', cx + rx * ROUND, bottom, right, cy + ry * ROUND, right, cy + b,
    'C', right, cy - ry * ROUND, cx + rx * ROUND, top + 1, cx - rx * 0.06, top + 1.4 + d
  ].map(part => (typeof part === 'number' ? Math.round(part * 10) / 10 : part)).join(' ');
}

function circleMark(width, height, hand) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'circle');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', loopPath(width, height, hand));
  path.setAttribute('pathLength', '1');
  svg.append(path);
  return svg;
}

// ── The rows of kana ──────────────────────────────────────────────────
// group: { key, script, kind, first, name }, from src/hiragana.js by way of
// the main process. Each row is a toggle button showing its first character.

function pickButton(group, chosen, circleSize, hand) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pick';
  button.dataset.group = group.key;
  button.setAttribute('aria-label', group.name);
  button.setAttribute('aria-pressed', String(chosen));
  const kana = document.createElement('span');
  kana.lang = 'ja';
  kana.textContent = group.first;
  button.append(kana, circleMark(...circleSize, hand));
  return button;
}

function fillPanels(groups, chosen) {
  const sizes = {
    row: [px('--circle'), px('--circle')],
    dakuten: [px('--circle'), px('--circle')],
    compound: [px('--circle-wide'), px('--circle-low')]
  };
  for (const script of ['hiragana', 'katakana']) {
    for (const part of document.getElementById(`panel-${script}`).children) {
      const kind = part.dataset.kind;
      groups
        .filter(group => group.script === script && group.kind === kind)
        .forEach((group, i) => part.append(pickButton(group, chosen.has(group.key), sizes[kind], i)));
    }
  }
}

const note = document.getElementById('pick-note');

document.querySelector('.sheet').addEventListener('click', (event) => {
  const pick = event.target.closest('.pick');
  if (!pick) return;
  pick.setAttribute('aria-pressed', String(pick.getAttribute('aria-pressed') !== 'true'));
  note.textContent = '';
});

// ── Hiragana, Katakana ────────────────────────────────────────────────

const tabs = [...document.querySelectorAll('[role="tab"]')];

function showTab(chosen) {
  for (const tab of tabs) {
    const on = tab === chosen;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
  }
}

for (const tab of tabs) {
  tab.addEventListener('click', () => showTab(tab));
  // The arrow keys move between tabs, as in any list of tabs.
  tab.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const other = tabs[(tabs.indexOf(tab) + 1) % tabs.length];
    showTab(other);
    other.focus();
  });
}

// ── Progress ──────────────────────────────────────────────────────────
// "18 of 30 practiced, 72% right." and "さ, ぬ and き need more work."

function showStats({ stats, total, practiced, accuracy, worstChars }) {
  const count = document.getElementById('stats-count');
  const work = document.getElementById('stats-work');
  work.replaceChildren();
  if (Object.keys(stats).length === 0) {
    count.textContent = 'Nothing practiced yet.';
    return;
  }
  // Nothing judged yet (only skips) means there is no "right" to speak of.
  const right = accuracy === null ? '' : `, ${Math.round(accuracy * 100)}% right`;
  count.textContent = `${practiced} of ${total} practiced${right}.`;

  const worst = worstChars.slice(0, 3);
  if (worst.length === 0) return;
  worst.forEach(({ character }, i) => {
    if (i > 0) work.append(i === worst.length - 1 ? ' and ' : ', ');
    const kana = document.createElement('span');
    kana.lang = 'ja';
    kana.textContent = character;
    work.append(kana);
  });
  work.append(worst.length === 1 ? ' needs more work.' : ' need more work.');
}

// ── Start over ────────────────────────────────────────────────────────
// It asks in the same place: "Erase all progress? Yes / No".

const startOver = document.getElementById('start-over');
const confirmBox = document.getElementById('confirm');

function ask(asking) {
  startOver.hidden = asking;
  confirmBox.hidden = !asking;
  // No is the safe answer, so it gets the keyboard.
  (asking ? document.getElementById('erase-no') : startOver).focus();
}

startOver.addEventListener('click', () => ask(true));
document.getElementById('erase-no').addEventListener('click', () => ask(false));
document.getElementById('erase-yes').addEventListener('click', async () => {
  await window.api.resetStats();
  showStats(await window.api.getStats());
  ask(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !confirmBox.hidden) ask(false);
});

// ── Save ──────────────────────────────────────────────────────────────

document.getElementById('save').addEventListener('click', async () => {
  const enabledGroups = [...document.querySelectorAll('.pick[aria-pressed="true"]')]
    .map(pick => pick.dataset.group);
  if (enabledGroups.length === 0) {
    note.textContent = 'Circle at least one row first.';
    return;
  }
  const interval = Number(document.querySelector('input[name="interval"]:checked').value);
  const pencilSound = document.getElementById('sound-on').checked;
  await window.api.saveSettings({ interval, enabledGroups, pencilSound });
  window.close();
});

// ── Start ─────────────────────────────────────────────────────────────

async function start() {
  const [groups, settings, stats] = await Promise.all([
    window.api.getGroups(),
    window.api.getSettings(),
    window.api.getStats()
  ]);
  const chosen = new Set(settings.enabledGroups);
  fillPanels(groups, chosen);

  // The answers of "Ask me every" and "Pencil sound" get the same circle as
  // the kana. Around a word it is wider.
  const number = px('--circle-number');
  const word = px('--circle-word');
  document.querySelectorAll('.choice label').forEach((label, i) => {
    const wide = label.closest('.choice-words') !== null;
    label.append(circleMark(wide ? word : number, number, i));
  });
  const every = document.querySelector(`input[name="interval"][value="${Number(settings.interval)}"]`);
  (every || document.getElementById('every-10')).checked = true;
  // On unless it was turned off.
  document.getElementById(settings.pencilSound === false ? 'sound-off' : 'sound-on').checked = true;

  // Open on the script that has something circled.
  const hiragana = groups.some(group => group.script === 'hiragana' && chosen.has(group.key));
  showTab(tabs[hiragana ? 0 : 1]);
  showStats(stats);

  // From here on, circling is drawn (settings.css). Reading a size first makes
  // the browser settle the sheet as it is, so filling it in is not animated.
  void document.body.offsetWidth;
  document.querySelector('.sheet').classList.add('ready');
}

start();
