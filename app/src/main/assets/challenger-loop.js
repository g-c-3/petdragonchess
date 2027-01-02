// Connects the Challenger game loop to the page (DECISIONS.md 52). Challenger page only.
import { ChallengerGame } from './challenger-game.js';
import { createEvalEngine } from './challenger-filter.js';
import { makeRng } from './challenger-mutate.js';

let engine = null;
let game = null;
let key = null;      // the page's moveHistory array: a new array means a new game
let pending = null;  // the running check after a Black move
let warned = false;  // the next check makes an event
let draws = 0;       // gaps drawn after the first, so a saved game can draw them again

// The game code is the seed: 8 letters and digits, short enough to read out and type (DECISIONS.md 72).
// A code typed on the New Game card is used for the next game; a game without one gets a random code.
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0, 1, I, L, O
let wanted = null;   // the typed code waiting for the next game
let seedKey = null;  // the page's moveHistory array the code belongs to
let seedCode = null;
const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), v => CODE_CHARS[v % 32]).join('');
window.pdNormalizeCode = text => {
  const code = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length >= 4 && code.length <= 12 ? code : null;
};
window.pdSetSeed = code => { wanted = code || null; };
window.pdBindSeed = () => { seedKey = moveHistory; seedCode = wanted || makeCode(); wanted = null; };
window.pdGameSeed = () => seedKey === moveHistory ? seedCode : null;
// Pet Dragon: the code decides the opening. The page's opening shuffle draws from this stream while the game starts
// (DECISIONS.md 77); pdOpeningDone ties the code to the new game.
window.pdPrepareOpening = () => {
  const code = wanted || makeCode();
  wanted = null;
  window.pdChaosRandom = makeRng(code, 0, 'opening').next;
  return code;
};
window.pdOpeningDone = code => { window.pdChaosRandom = null; seedKey = moveHistory; seedCode = code; };

// Copies of the page's boards and the squares that differ, for the animations and for a resumed game.
const copy = board => board.map(p => p ? Object.assign({}, p) : null);
const squares = board => Array.from(board, p => p ? p.color + p.type : '');
const diff = (a, b) => squares(b).flatMap((v, i) => v === squares(a)[i] ? []
  : [{ sq: 'abcdefgh'[i % 8] + (8 - (i >> 3)), from: squares(a)[i], to: v }]);

function newGame(seed) {
  game = new ChallengerGame(seed, engine);
  draws = 0;
  const scheduler = game.scheduler;
  const done = scheduler.eventDone.bind(scheduler);
  scheduler.eventDone = () => { draws++; return done(); };
}

// The page's setEngineStatus shows fixed texts only, and sets "Thinking..." again after a move:
// "Mutating..." is held until the check ends.
let holding = false;
const pageSetEngineStatus = window.setEngineStatus;
window.setEngineStatus = function (...args) {
  const out = pageSetEngineStatus.apply(this, args);
  if (holding) document.getElementById('status-text').textContent = 'Mutating...';
  return out;
};
function mutating() {
  holding = true;
  freeze();
  setEngineStatus('thinking');
}

// Both clocks stand still from the warned check until the mutation animation has ended (DECISIONS.md 54, 57).
let frozen = false;
const pageStartClock = window.startClockForColor;
window.startClockForColor = function (...args) {
  if (frozen) return undefined;
  return pageStartClock.apply(this, args);
};
let resumeTimer = 0;
let extraFreeze = 0; // the warning caption's time, added to the wait before the clocks run again
function freeze() {
  clearTimeout(resumeTimer);
  if (frozen) return;
  frozen = true;
  stopClock();
}
function unfreeze() {
  if (!frozen) return;
  frozen = false;
  if (clockEnabled && !customGameOver && viewIndex === -1) startClockForColor(customTurn);
}
function unfreezeAfter(ms) {
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(unfreeze, ms);
}
const STEP = 1500; // one side's change: animation time (DECISIONS.md 57)
const RESUME = 500; // extra wait after the last caption has faded, before the clocks run (DECISIONS.md 59)
const WARN_FREEZE = 2750; // warning caption: fade in, hold, fade out

const pageCheckGameOver = window.checkGameOver;
const pageEngineMove = window.engineMove;
const tell = detail => window.dispatchEvent(new CustomEvent('challenger', { detail }));

// On the main page the loop acts only in Challenger Mode (DECISIONS.md 55).
const active = () => !!window.chMode;

window.checkGameOver = function (...args) {
  const out = pageCheckGameOver.apply(this, args);
  if (active() && !pending && !customGameOver && customTurn === 'w' && moveHistory.length) {
    engineThinking = true; // blocks input until the check is done
    pending = afterBlack(moveHistory).finally(() => {
      pending = null;
      holding = false;
      unfreezeAfter(RESUME + extraFreeze);
      extraFreeze = 0;
      if (!autoPlayEnabled && customTurn === playerColor) engineThinking = false;
      window.updateGameActionBtns(); // Resign was drawn while the board was locked
      window.pdChecked();
    });
  }
  return out;
};

window.engineMove = async function (...args) {
  while (pending) await pending;
  return pageEngineMove.apply(this, args);
};

// The engine-assist switch must not unlock the board during a check or a mutation (DECISIONS.md 63).
const pageToggleAutoPlay = window.toggleAutoPlay;
window.toggleAutoPlay = function (...args) {
  const running = pending;
  const status = document.getElementById('status-text');
  const label = status.textContent;
  const out = pageToggleAutoPlay.apply(this, args);
  if (running) {
    const history = moveHistory;
    engineThinking = true;
    window.updateGameActionBtns();
    setEngineStatus('thinking');
    if (label === 'Mutating...') status.textContent = label; // the mutation is still showing
    // Switched on meanwhile: nothing else may be waiting to make the move.
    running.then(() => { if (autoPlayEnabled && history === moveHistory && !customGameOver) window.engineMove(); });
  }
  return out;
};

// Pieces taken off by mutations are not captures. Each entry holds from its replay snapshot on; a later Add of the
// same type takes it back (DECISIONS.md 64).
let removed = [];
let removedGame = null;
window.pdRemovedPieces = board => {
  if (removedGame !== moveHistory) return [];
  const upTo = board ? boardSnapshots.indexOf(board) : Infinity; // no board: the live position
  const net = {};
  for (const r of removed) {
    const piece = r.color + r.type;
    if (r.snap <= upTo) net[piece] = Math.max(0, (net[piece] || 0) + r.n);
  }
  return Object.entries(net).flatMap(([piece, n]) => Array.from({ length: n }, () => ({ color: piece[0], type: piece[1] })));
};
function noteRemoved(event, snap) {
  if (event.kind === 'swap') return;
  if (removedGame !== moveHistory) { removed = []; removedGame = moveHistory; }
  const type = event.types[0].toLowerCase();
  const n = event.kind === 'del' ? 1 : -1;
  removed.push({ snap, color: 'w', type, n }, { snap: snap + 1, color: 'b', type, n });
}

// A saved game goes back in through these (DECISIONS.md 65).
window.pdLoopState = () => game && key === moveHistory
  ? { seed: game.seed, draws, counter: game.scheduler.counter, events: game.events, bias: game.bias,
      postponed: game.postponed, warned }
  : null;
window.pdLoopRestore = state => {
  key = state ? moveHistory : null; // none yet: the next check makes the game
  engine = engine || createEvalEngine();
  pending = null;
  holding = false;
  warned = false;
  game = null;
  if (!state) return; // no check has run yet: the next one starts the game
  newGame(state.seed);
  seedKey = moveHistory;
  seedCode = state.seed;
  for (let i = 0; i < state.draws; i++) game.scheduler.eventDone();
  draws = state.draws;
  game.scheduler.counter = state.counter;
  game.events = state.events;
  game.bias = state.bias;
  game.postponed = state.postponed;
  warned = state.warned;
};
// A mutation of the saved game, made again without animation: the changes of the live path below.
window.pdRestoreEvent = ev => {
  const before = copy(customBoard);
  const after = boardStateFromFen(ev.fen);
  const half = before.map((p, i) => (p && p.color === 'w') || (after[i] && after[i].color === 'w') ? copy([after[i]])[0] : p);
  const at = boardSnapshots.length;
  customBoard = half;
  lastMove = null;
  challengerLoadPosition(ev.fen);
  customInCheck = isInCheck(customBoard, customTurn);
  for (const board of [half, customBoard]) {
    boardSnapshots.push(copy(board));
    snapshotMoves.push(null);
    snapshotChecks.push({ inCheck: false, turn: 'w' });
  }
  snapshotChecks[snapshotChecks.length - 1] = { inCheck: customInCheck, turn: customTurn };
  noteRemoved(ev.event, at);
  logMutation(ev.event, ev.fen);
  tell({ type: 'restore', event: ev.event, snap: at, marks: [diff(before, half), diff(half, customBoard)] });
};

// One line in the page's move log per mutation, so the log explains the changed board (DECISIONS.md 58).
const LOG_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
function logMutation(event, fen) {
  if (typeof _logNote !== 'function') return;
  const names = event.types.map(t => LOG_NAMES[t.toLowerCase()] || t);
  const what = event.kind === 'add' ? `Added: ${names[0]}` : event.kind === 'del' ? `Removed: ${names[0]}`
    : `Swapped: ${names.join(' and ')}`;
  _logNote(`⚡ Mutation after move ${Math.floor(moveHistory.length / 2)}: ${what}. Position now: ${fen}`);
}

async function afterBlack(history) {
  if (key !== history) {
    key = history;
    engine = engine || createEvalEngine();
    warned = false;
    seedCode = seedKey === history ? seedCode : makeCode();
    seedKey = history;
    newGame(seedCode);
  }
  const current = game;
  const fen = boardStateToFen(customBoard, 'w').split(' ').slice(0, 3)
    .concat('-', halfMoveClock, fullmoveNumber).join(' ');
  let result;
  const pause = warned ? new Promise(r => setTimeout(r, 1200)) : null;
  if (warned) mutating();
  try {
    result = await current.afterBlackMove(fen);
  } catch (error) {
    // The event stays due: retry on a new engine until it is made or the game is left.
    console.warn('Challenger event retry:', error);
    while (!result && history === moveHistory && !customGameOver) {
      await new Promise(r => setTimeout(r, 1000));
      engine.terminate();
      engine = createEvalEngine();
      mutating();
      result = await current.retry(fen, engine).catch(() => null);
    }
  }
  await pause;
  holding = false;
  if (!result || history !== moveHistory || customGameOver) return;
  warned = result.type === 'warn';
  if (warned) { freeze(); extraFreeze = WARN_FREEZE; tell({ type: 'warn' }); } // the clocks stand still while the warning shows
  if (result.postponed) tell({ type: 'wait' });
  if (result.type !== 'event') { setEngineStatus('ready'); return; }
  // A mutation is its own turn: White's change, then Black's (DECISIONS.md 56).
  const before = copy(customBoard);
  if (viewIndex !== -1) navLast(); // leave replay before the board changes
  const after = boardStateFromFen(result.fen);
  const half = before.map((p, i) => (p && p.color === 'w') || (after[i] && after[i].color === 'w') ? copy([after[i]])[0] : p);
  const step = board => {
    boardSnapshots.push(copy(board));
    snapshotMoves.push(null);
    snapshotChecks.push({ inCheck: false, turn: 'w' });
  };
  customBoard = half;
  lastMove = null;
  renderBoard();
  const at = boardSnapshots.length; // index of the first mutation snapshot, for the replay
  tell({ type: 'side', marks: diff(before, half), event: result.event, snap: at });
  await new Promise(r => setTimeout(r, STEP));
  if (history !== moveHistory || customGameOver) return;
  challengerLoadPosition(result.fen);
  customInCheck = isInCheck(customBoard, customTurn);
  step(half);
  step(customBoard);
  snapshotChecks[snapshotChecks.length - 1] = { inCheck: customInCheck, turn: customTurn };
  renderBoard();
  noteRemoved(result.event, at);
  window.pdNoteEvent(result);
  updatePlayerBars();
  updateNavButtons();
  pageCheckGameOver();
  logMutation(result.event, result.fen);
  tell({ type: 'event', event: result.event, marks: diff(half, customBoard), snap: at + 1 });
  await new Promise(r => setTimeout(r, STEP));
  setEngineStatus('ready');
}
