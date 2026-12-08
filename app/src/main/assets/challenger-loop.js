// Connects the Challenger game loop to the page (DECISIONS.md 52). Challenger page only.
import { ChallengerGame } from './challenger-game.js';
import { createEvalEngine } from './challenger-filter.js';

let engine = null;
let game = null;
let key = null;      // the page's moveHistory array: a new array means a new game
let pending = null;  // the running check after a Black move

const pageCheckGameOver = window.checkGameOver;
const pageEngineMove = window.engineMove;
const tell = detail => window.dispatchEvent(new CustomEvent('challenger', { detail }));

window.checkGameOver = function (...args) {
  const out = pageCheckGameOver.apply(this, args);
  if (!pending && !customGameOver && customTurn === 'w' && moveHistory.length) {
    engineThinking = true; // blocks input until the check is done
    pending = afterBlack(moveHistory).finally(() => {
      pending = null;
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
    game = new ChallengerGame(String(Date.now()) + Math.random(), engine);
  }
  const current = game;
  const fen = boardStateToFen(customBoard, 'w').split(' ').slice(0, 3)
    .concat('-', halfMoveClock, fullmoveNumber).join(' ');
  let result;
  try {
    result = await current.afterBlackMove(fen);
  } catch (error) {
    // The event stays due: retry on a new engine until it is made or the game is left.
    console.warn('Challenger event retry:', error);
    while (!result && history === moveHistory && !customGameOver) {
      await new Promise(r => setTimeout(r, 1000));
      engine.terminate();
      engine = createEvalEngine();
      setEngineStatus('thinking', 'Mutating...');
      result = await current.retry(fen, engine).catch(() => null);
    }
  }
  if (!result || history !== moveHistory || customGameOver) return;
  if (result.type === 'warn') tell({ type: 'warn' });
  if (result.type !== 'event') return;
  setEngineStatus('thinking', 'Mutating...');
  challengerLoadPosition(result.fen);
  customInCheck = isInCheck(customBoard, customTurn);
  renderBoard();
  updatePlayerBars();
  pageCheckGameOver();
  setEngineStatus('ready');
  tell({ type: 'event', event: result.event, fen: result.fen });
}
