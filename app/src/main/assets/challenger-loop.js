// Connects the Challenger game loop to the page (DECISIONS.md 52). Challenger page only.
import { ChallengerGame } from './challenger-game.js';
import { createEvalEngine } from './challenger-filter.js';

let engine = null;
let game = null;
let key = null;      // the page's moveHistory array: a new array means a new game
let pending = null;  // the running check after a Black move
let warned = false;  // the next check makes an event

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
const active = () => window.chMode || location.pathname.endsWith('challenger.html');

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
    game = new ChallengerGame(String(Date.now()) + Math.random(), engine);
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
  const copy = board => board.map(p => p ? Object.assign({}, p) : null);
  const squares = board => Array.from(board, p => p ? p.color + p.type : '');
  const before = copy(customBoard);
  if (viewIndex !== -1) navLast(); // leave replay before the board changes
  const after = boardStateFromFen(result.fen);
  const half = before.map((p, i) => (p && p.color === 'w') || (after[i] && after[i].color === 'w') ? copy([after[i]])[0] : p);
  // Changed squares with the piece before and after ('' for empty), for the animations.
  const diff = (a, b) => squares(b).flatMap((v, i) => v === squares(a)[i] ? []
    : [{ sq: 'abcdefgh'[i % 8] + (8 - (i >> 3)), from: squares(a)[i], to: v }]);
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
  updatePlayerBars();
  updateNavButtons();
  pageCheckGameOver();
  logMutation(result.event, result.fen);
  tell({ type: 'event', event: result.event, marks: diff(half, customBoard), snap: at + 1 });
  await new Promise(r => setTimeout(r, STEP));
  setEngineStatus('ready');
}
