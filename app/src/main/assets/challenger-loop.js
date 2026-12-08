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
  setEngineStatus('thinking');
}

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
      if (!autoPlayEnabled && customTurn === playerColor) engineThinking = false;
    });
  }
  return out;
};

window.engineMove = async function (...args) {
  while (pending) await pending;
  return pageEngineMove.apply(this, args);
};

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
  if (warned) tell({ type: 'warn' });
  if (result.type !== 'event') { setEngineStatus('ready'); return; }
  const squares = () => Array.from(customBoard, p => p ? p.color + p.type : '');
  const before = squares();
  if (viewIndex !== -1) navLast(); // leave replay before the board changes
  challengerLoadPosition(result.fen);
  const changed = squares().flatMap((v, i) => v === before[i] ? [] : ['abcdefgh'[i % 8] + (8 - (i >> 3))]);
  customInCheck = isInCheck(customBoard, customTurn);
  // Replay and the history buttons show this move with the changed board (DECISIONS.md 54).
  const last = boardSnapshots.length - 1;
  boardSnapshots[last] = customBoard.map(p => p ? Object.assign({}, p) : null);
  snapshotMoves[last] = null;
  snapshotChecks[last] = { inCheck: customInCheck, turn: customTurn };
  renderBoard();
  updatePlayerBars();
  pageCheckGameOver();
  setEngineStatus('ready');
  tell({ type: 'event', event: result.event, changed });
}
