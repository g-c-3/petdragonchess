// Saves the Challenger game in progress and puts it back on the owner's tap (DECISIONS.md 65).
// One game, Challenger Mode only, kept in the page's local storage. The record is the move list, the mutations and
// the state of the loop: the game is played again silently from it. Challenger page only.
import { archive } from './challenger-history.js';

const KEY = 'pd_challenger_save_v1';

let rec = null;       // the game being recorded: { plies, events, checked }
let recKey = null;    // the page's moveHistory array the record belongs to
let restoring = false;
let replayKey = null;  // the moveHistory array of a game shown from the history: it has nothing to share

const read = () => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s && s.v === 1 && Array.isArray(s.plies) && s.plies.length ? s : null;
  } catch (error) { return null; }
};
const clear = () => {
  rec = null;
  recKey = null;
  try { localStorage.removeItem(KEY); } catch (error) { /* storage unavailable: nothing to keep */ }
};

// The whole record is written in one call, so a stop at any moment leaves the old or the new record, never half.
function save() {
  if (restoring || !rec || recKey !== moveHistory || !window.chMode || customGameOver || !rec.plies.length) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({
      v: 1,
      difficulty: selectedDifficulty,
      playerLevel: riggerPlayerDifficulty, // the engine-assist side's own level (DECISIONS.md 73)
      color: playerColor,
      minutes: selectedTimeMinutes,
      plies: rec.plies,
      events: rec.events,
      // Black has moved and its check (warning, mutation) has not finished: it is run again on resume.
      check: customTurn === 'w' && moveHistory.length > rec.checked,
      loop: window.pdLoopState(),
      clocks: clockEnabled ? [clockPlayerSecs, clockEngineSecs] : null,
    }));
  } catch (error) { /* storage full or unavailable: the game goes on unsaved */ }
}

const pageStartGame = window.startGame;
window.startGame = function (...args) {
  if (!restoring && window.chMode) clear(); // a new Challenger game replaces the saved one; a Pet Dragon game keeps it
  const code = !restoring && !window.chMode ? window.pdPrepareOpening() : null; // a new Pet Dragon game: its opening comes from a code
  let out;
  try { out = pageStartGame.apply(this, args); } finally { if (code) window.pdChaosRandom = null; }
  // Both modes are recorded for the history (DECISIONS.md 76); only Challenger is saved for Resume.
  rec = { plies: [], events: [], checked: 0, mode: window.chMode ? 'ch' : 'pd', startFen: gameStartFen };
  recKey = moveHistory;
  if (window.chMode) window.pdBindSeed();
  else if (code) window.pdOpeningDone(code);
  return out;
};

const pageApplyMove = window.applyCustomMove;
window.applyCustomMove = function (from, to, promo, ...rest) {
  const san = pageApplyMove.call(this, from, to, promo, ...rest);
  if (!restoring && rec && recKey === moveHistory) rec.plies.push([from, to, promo || '']);
  return san;
};

const pageBars = window.updatePlayerBars;
window.updatePlayerBars = function (...args) {
  const out = pageBars.apply(this, args);
  if (!args.length) save();
  return out;
};

const pageActionBtns = window.updateGameActionBtns;
window.updateGameActionBtns = function (...args) {
  const out = pageActionBtns.apply(this, args);
  if (replayKey === moveHistory) document.getElementById('share-game-btn').style.display = 'none';
  if (rec && customGameOver) { // a finished game goes to the history and is not resumed
    const done = recKey === moveHistory ? rec : null;
    if (done && done.mode === 'pd') { rec = null; recKey = null; } else clear(); // a Pet Dragon game keeps the saved Challenger game
    // The page can call this before it has set the winner (Resign), so the game is kept once it has finished.
    if (done) setTimeout(() => archive(done), 0);
  }
  return out;
};

// The loop reports a mutation made and a Black move whose check has finished.
// Who made the move, and the engine's level for it (kept for the history, DECISIONS.md 69).
const pageLogMove = window._logMove;
window._logMove = function (entry, ...rest) {
  const out = pageLogMove.call(this, entry, ...rest);
  if (!restoring && rec && recKey === moveHistory && rec.plies.length) {
    const ply = rec.plies[rec.plies.length - 1];
    ply[3] = entry.by === 'user' ? 1 : 0;
    ply[4] = entry.side === playerColor ? riggerPlayerDifficulty : selectedDifficulty;
  }
  return out;
};

window.pdNoteEvent = result => {
  if (!rec || recKey !== moveHistory) return;
  rec.events.push({ at: moveHistory.length, fen: result.fen, event: result.event });
  rec.checked = moveHistory.length;
};
window.pdChecked = () => {
  if (!rec || recKey !== moveHistory) return;
  rec.checked = moveHistory.length;
  save();
};

// The clocks are saved with the game when the app goes to the background.
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

window.pdSavedGame = () => {
  const s = read();
  return s && { plies: s.plies.length, color: s.color };
};

// A finished game from the history is played again silently and opened at its first position, ready for the
// page's own replay buttons (DECISIONS.md 71). Nothing is saved or counted; a saved game in progress stays.
window.pdReplayGame = function (g) {
  if (!g || !Array.isArray(g.plies) || !g.plies.length) return;
  restoring = true;
  try {
    const pd = g.mode === 'pd';
    if (pd && !g.start) return;
    window.pdSetChallenger(!pd);
    window.pdNextFen = pd ? g.start : null; // the page starts from the stored opening
    selectedDifficulty = g.level;
    setupColor = g.color === 'w' ? 'white' : 'black';
    selectedTimeMinutes = 0;
    setupStart();
    clockEnabled = false;
    const eventAt = new Map((g.record || []).map(e => [e.at, e]));
    g.plies.forEach(([from, to, promo], i) => {
      if (eventAt.has(i)) window.pdRestoreEvent(eventAt.get(i));
      const mover = customTurn;
      const san = applyCustomMove(from, to, promo || null);
      lastMove = { from, to };
      moveHistory.push(san);
      _logMove({
        moveNumber: fullmoveNumber, side: mover, by: mover === g.color ? 'user' : 'engine', san,
        uci: from + to + (promo || ''), eval: null, depth: null,
      });
      if (customTurn === 'b') fullmoveNumber++;
      customTurn = customTurn === 'w' ? 'b' : 'w';
      recordPosition();
      customInCheck = isInCheck(customBoard, customTurn);
      snapBoard();
    });
    if (eventAt.has(g.plies.length)) window.pdRestoreEvent(eventAt.get(g.plies.length));
    window.pdLoopRestore(null);
    rec = null;
    recKey = null;
    replayKey = moveHistory;
    // The game is over: no clock, no opponent, only the share button and the replay buttons.
    customGameOver = true;
    gameOverWinner = g.result === 'draw' ? null : g.result === 'win' ? g.color : (g.color === 'w' ? 'b' : 'w');
    gameOverReasonText = g.reason;
    recordStat('draw'); // clears the page's "game in progress" flag
    stopClock();
    initClocks();
    _releaseWakeLock();
    engineThinking = false;
    setEngineStatus('ready');
    const msg = document.getElementById('game-msg');
    msg.textContent = `Replay · ${{ win: 'You won', draw: 'Draw', loss: 'You lost' }[g.result]} · ${g.reason}`;
    msg.className = 'game-msg show ' + (g.result === 'draw' ? 'draw' : g.result === 'win' ? 'win' : 'lose');
    selectedSq = null;
    legalMoves = [];
    renderBoard();
    updateMoveList();
    updatePlayerBars();
    updateGameActionBtns();
    showSnapshot(0);
    updateNavButtons();
  } catch (error) {
    console.warn('Challenger replay failed:', error);
    location.reload(); // back to a clean start; a saved game in progress is untouched
    return;
  } finally {
    restoring = false;
  }
};

// A new game with the code, level and side of a game from the history (DECISIONS.md 72). It replaces a saved game
// like any new Challenger game; the history asks first.
window.pdPlayCode = function (g) {
  window.pdSetChallenger(g.mode !== 'pd');
  selectedDifficulty = g.level;
  setupColor = g.color === 'w' ? 'white' : 'black';
  selectedTimeMinutes = 0;
  window.pdSetSeed(g.seed);
  setupStart();
};

window.pdResumeGame = function () {
  const s = read();
  if (!s) return;
  restoring = true;
  try {
    window.pdSetChallenger(true);
    selectedDifficulty = s.difficulty;
    setupColor = s.color === 'w' ? 'white' : 'black';
    selectedTimeMinutes = s.minutes;
    setupStart();
    if (DIFFICULTY_PRESETS[s.playerLevel]) { // a game saved before this version has none: the assist side keeps the engine's level
      const preset = DIFFICULTY_PRESETS[s.playerLevel];
      riggerPlayerDifficulty = s.playerLevel;
      playerEngineSkillLevel = preset.skill;
      playerEngineMoveTime = _moveTimeFor(preset);
    }
    selectedTimeMinutes = s.minutes;
    clockEnabled = s.minutes > 0;

    // Play the game again the way the page itself does, without sound, animation or opponent.
    const eventAt = new Map(s.events.map(e => [e.at, e]));
    s.plies.forEach(([from, to, promo], i) => {
      if (eventAt.has(i)) window.pdRestoreEvent(eventAt.get(i));
      const mover = customTurn;
      const san = applyCustomMove(from, to, promo || null);
      lastMove = { from, to };
      moveHistory.push(san);
      _logMove({
        moveNumber: fullmoveNumber, side: mover, by: mover === s.color ? 'user' : 'engine', san,
        uci: from + to + (promo || ''), eval: null, depth: null,
      });
      if (customTurn === 'b') fullmoveNumber++;
      customTurn = customTurn === 'w' ? 'b' : 'w';
      recordPosition();
      customInCheck = isInCheck(customBoard, customTurn);
      snapBoard();
    });
    if (eventAt.has(s.plies.length)) window.pdRestoreEvent(eventAt.get(s.plies.length));
    window.pdLoopRestore(s.loop);

    rec = { plies: s.plies.slice(), events: s.events.slice(), checked: s.check ? s.plies.length - 1 : s.plies.length };
    recKey = moveHistory;
    stopClock();
    initClocks(); // also hides the clocks of a game without time control
    if (s.clocks && clockEnabled) {
      [clockPlayerSecs, clockEngineSecs] = s.clocks;
      document.getElementById('clock-player').textContent = formatClock(clockPlayerSecs);
      document.getElementById('clock-engine').textContent = formatClock(clockEngineSecs);
    }
    selectedSq = null;
    legalMoves = [];
    renderBoard();
    updateMoveList();
    updateNavButtons();
    updateGameActionBtns();
  } catch (error) {
    console.warn('Challenger resume failed:', error);
    clear();
    location.reload(); // back to a clean start
    return;
  } finally {
    restoring = false;
    updatePlayerBars(); // starts the clock of the side to move and saves again
  }
  if (s.check) window.checkGameOver(); // the unfinished check of Black's last move
  if (customTurn !== playerColor && !customGameOver) {
    engineThinking = true;
    setEngineStatus('thinking');
    setTimeout(() => window.engineMove(), 900); // the page's own guard stops a second search

  }
};
