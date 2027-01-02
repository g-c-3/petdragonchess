// Saves the game in progress and puts it back on the owner's tap (DECISIONS.md 65, 79).
// One unfinished game per mode (Challenger, Pet Dragon, Champion), from before its first move (89), each kept in the page's local storage. The record is the move list, the mutations and
// the state of the loop: the game is played again silently from it. Challenger page only.
import { archive } from './challenger-history.js';
import { chaosIntro } from './chaos-intro.js';

const KEY = 'pd_challenger_save_v1';
const KEY_PD = 'pd_petdragon_save_v1';
const KEY_CM = 'pd_champion_save_v1';
const keyOf = mode => mode === 'pd' ? KEY_PD : mode === 'cm' ? KEY_CM : KEY;
const NAME_KEY = 'pd_player_name_v1';
const ownerName = () => {
  try { return localStorage.getItem(NAME_KEY)?.trim() || 'Slayer'; } catch (error) { return 'Slayer'; }
};
const modeNow = () => window.chMode ? 'ch' : window.cmMode ? 'cm' : 'pd'; // Challenger, Champion (81), Pet Dragon
const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let rec = null;       // the game being recorded: { plies, events, checked }
let recKey = null;    // the page's moveHistory array the record belongs to
let restoring = false;
let replayKey = null;  // the moveHistory array of a game shown from the history
let boardMode = null;  // the mode of the game on the board
let paused = null;     // set while the New Game card is open over an unfinished game (DECISIONS.md 89)
let held = null;       // an engine move that arrived while paused
let hiddenAt = null;   // since when the app has been out of sight with a game running

const read = (mode = 'ch') => {
  try {
    const s = JSON.parse(localStorage.getItem(keyOf(mode)));
    return s && s.v === 1 && Array.isArray(s.plies) && (mode === 'ch' || s.start) ? s : null;
  } catch (error) { return null; }
};
const clear = (mode = 'ch') => {
  rec = null;
  recKey = null;
  try { localStorage.removeItem(keyOf(mode)); } catch (error) { /* storage unavailable: nothing to keep */ }
};

// The whole record is written in one call, so a stop at any moment leaves the old or the new record, never half.
function save() {
  if (restoring || !rec || recKey !== moveHistory || customGameOver) return;
  const mode = rec.mode; // not the mode flags: another card may have been tapped
  const pd = mode !== 'ch'; // Pet Dragon and Champion start from a position of their own
  try {
    localStorage.setItem(keyOf(mode), JSON.stringify({
      v: 1,
      start: pd ? rec.startFen : undefined, // a Pet Dragon game starts from its own opening
      seed: mode === 'cm' ? undefined : window.pdGameSeed(),
      name: rec.name,
      states: rec.states, // Challenger: the mutation schedule after each checked move, for Retry (DECISIONS.md 112)
      retry: rec.retry,
      difficulty: paused ? paused.difficulty : selectedDifficulty,
      playerLevel: riggerPlayerDifficulty, // the engine-assist side's own level (DECISIONS.md 73)
      color: playerColor,
      minutes: paused ? paused.minutes : selectedTimeMinutes,
      plies: rec.plies,
      events: rec.events,
      // Black has moved and its check (warning, mutation) has not finished: it is run again on resume.
      check: !pd && customTurn === 'w' && moveHistory.length > rec.checked,
      loop: window.pdLoopState(),
      clocks: (paused ? paused.clock : clockEnabled) ? [clockPlayerSecs, clockEngineSecs] : null,
      elapsed: _gameStartTime != null ? (paused ? paused.at : hiddenAt ?? Date.now()) - _gameStartTime : 0, // "Game time", time away left out (88, 91)
    }));
  } catch (error) { /* storage full or unavailable: the game goes on unsaved */ }
}

// New Game over an unfinished game no longer ends it (DECISIONS.md 89): the card opens, the clocks stop and the
// engine waits. The game stays as it is on the board, so coming back changes nothing.
const setupOverlay = () => document.getElementById('setup-overlay');
function pause() {
  save();
  paused = { at: Date.now(), difficulty: selectedDifficulty, minutes: selectedTimeMinutes, clock: clockEnabled };
  stopClock();
  _releaseWakeLock();
  showSetupModal();
  setupOverlay().querySelector('.setup-modal').classList.add('ch-picking');
}
function unpause() {
  const p = paused;
  paused = null;
  selectedDifficulty = p.difficulty; // the level screen may have been changed and left without starting
  selectedTimeMinutes = p.minutes;
  clockEnabled = p.clock;
  if (_gameStartTime != null) _gameStartTime += Date.now() - p.at;
  setupOverlay().classList.add('hidden');
  recordStat('game_start');
  _acquireWakeLock();
  updatePlayerBars(); // starts the clock of the side to move
  updateGameActionBtns();
  const move = held;
  held = null;
  if (move) window.applyEngineMove(...move);
  else if (customTurn !== playerColor || autoPlayEnabled) window.engineMove(); // the page's guard stops a second search
}

window.pdIsReplay = () => replayKey === moveHistory;
window.pdHasBoard = () => boardMode !== null;
window.pdCloseCard = () => {
  if (paused && !customGameOver) unpause();
  else { paused = null; setupOverlay().classList.add('hidden'); }
};
// A mode card opens that mode's unfinished game, if there is one. False: the card goes on to the level screen.
window.pdOpenGame = mode => {
  if (paused && customGameOver) paused = null; // it ended while the card was open
  if (paused && boardMode === mode) unpause();
  else if (window.pdSavedGame(mode)) window.pdResumeGame(mode);
  else return false;
  return true;
};

const pageNewGame = window.newGame;
window.newGame = function (...args) {
  if (gameStartFired && !customGameOver && rec && recKey === moveHistory) { pause(); return; }
  return pageNewGame.apply(this, args);
};

const pageApplyEngineMove = window.applyEngineMove;
window.applyEngineMove = function (...args) {
  if (paused) { held = args; return; }
  return pageApplyEngineMove.apply(this, args);
};
const pageEngineTurn = window.engineMove;
window.engineMove = function (...args) {
  return paused ? Promise.resolve() : pageEngineTurn.apply(this, args);
};
const pageClock = window.startClockForColor;
window.startClockForColor = function (...args) {
  if (!paused) pageClock.apply(this, args);
};

// A replayed Two Players game names the sides; the next game gets its own names back.
let ownName = null;
const label = id => document.getElementById(id);
const pageStartGame = window.startGame;
window.startGame = function (...args) {
  showRetry(null);
  if (ownName !== null) {
    label('player-name').textContent = ownName;
    label('engine-name').textContent = modeNow() === 'pd' ? 'Pet Dragon' : 'Nightwing';
    ownName = null;
  }
  paused = null;
  held = null;
  boardMode = modeNow();
  if (!restoring) clear(modeNow()); // a new game replaces the saved game of its own mode
  const code = !restoring && modeNow() === 'pd' ? window.pdPrepareOpening() : null; // a new Pet Dragon game: its opening comes from a code
  if (!restoring && modeNow() === 'cm') window.pdNextFen = STANDARD_FEN; // Champion: normal chess, castling included
  let out;
  try { out = pageStartGame.apply(this, args); } finally { if (code) window.pdChaosRandom = null; }
  const name = asName || ownerName();
  label('player-name').textContent = name;
  // Both modes are recorded for the history (DECISIONS.md 76) and saved for Resume (79).
  rec = { plies: [], events: [], checked: 0, mode: modeNow(), startFen: gameStartFen, name,
    minutes: clockEnabled ? selectedTimeMinutes : 0, states: {}, retry: null };
  recKey = moveHistory;
  if (window.chMode) window.pdBindSeed();
  else if (code) window.pdOpeningDone(code);
  if (!restoring) save(); // unfinished from its first moment
  if (!restoring && rec.mode === 'pd') chaosIntro(); // a new Chaos Round game (DECISIONS.md 96)
  return out;
};

const pageApplyMove = window.applyCustomMove;
window.applyCustomMove = function (from, to, promo, ...rest) {
  const san = pageApplyMove.call(this, from, to, promo, ...rest);
  if (!restoring && rec && recKey === moveHistory) {
    const ply = [from, to, promo || ''];
    if (clockEnabled) ply[5] = [clockPlayerSecs, clockEngineSecs]; // the time left after this move, for Retry
    rec.plies.push(ply);
  }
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
  if (rec && customGameOver) { // a finished game goes to the history and is not resumed
    const done = recKey === moveHistory ? rec : null;
    clear(done?.mode || 'ch'); // the game is over: its saved copy goes, the other mode's stays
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
  const state = window.pdLoopState();
  if (state) rec.states[moveHistory.length] = state;
  save();
};

// The clocks are saved with the game when the app goes to the background, and "Game time" stands still until it is back.
// While the New Game card is open the time is already stopped (pause).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (!paused && !customGameOver && _gameStartTime != null) hiddenAt = Date.now();
    save();
  } else if (hiddenAt !== null) {
    if (!paused && !customGameOver && _gameStartTime != null) _gameStartTime += Date.now() - hiddenAt;
    hiddenAt = null;
  }
});
addEventListener('pagehide', save);

window.pdSavedGame = (mode = 'ch') => {
  const s = read(mode);
  return s && { plies: s.plies.length, color: s.color };
};

// The share card of a replayed game, as it was when the game ended (DECISIONS.md 107).
function shareReplay(g) {
  if (g.two) {
    _shareData = window.pdTwoData(g, g.mode === 'pd' ? boardSnapshots[0] : customBoard);
    return;
  }
  captureShareData(g.result === 'draw' ? 'Draw' : g.result === 'win' ? 'You win' : 'Defeated');
  const code = /^[A-Z0-9]{8}$/.test(g.seed || '') ? `${g.seed.slice(0, 4)}-${g.seed.slice(4)}` : null;
  _shareData.gameTime = window.pdGameTime(g.time);
  // The stored game's code, not that of the game set up to replay it.
  if (g.mode === 'pd') _shareData.boardLabel = code ? `THE GAME STARTED IN THIS UNBELIEVABLE POSITION · CODE ${code}` : undefined;
  else if (!g.mode || g.mode === 'ch') _shareData.code = code;
}

// A finished game from the history is played again silently and opened at its first position, ready for the
// page's own replay buttons (DECISIONS.md 71). Nothing is saved or counted; a saved game in progress stays.
window.pdReplayGame = function (g) {
  if (!g || !Array.isArray(g.plies) || !g.plies.length) return;
  restoring = true;
  try {
    const m = g.mode || 'ch';
    const pd = m !== 'ch';
    if (pd && !g.start) return;
    window.pdSetChallenger(!pd, m === 'cm');
    window.pdNextFen = pd ? g.start : null; // the page starts from the stored opening
    selectedDifficulty = g.level;
    setupColor = g.color === 'w' ? 'white' : 'black';
    selectedTimeMinutes = 0;
    asName = g.player || 'Slayer';
    setupStart();
    clockEnabled = false;
    const snaps = [0]; // the snapshot shown once each number of moves has been made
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
      snaps.push(boardSnapshots.length - 1);
    });
    if (eventAt.has(g.plies.length)) window.pdRestoreEvent(eventAt.get(g.plies.length));
    window.pdLoopRestore(null);
    rec = null;
    recKey = null;
    replayKey = moveHistory;
    // The game is over: no clock, no opponent, only the share button and the replay buttons.
    customGameOver = true;
    gameOverWinner = g.two ? g.winner : g.result === 'draw' ? null : g.result === 'win' ? g.color : (g.color === 'w' ? 'b' : 'w');
    gameOverReasonText = g.reason;
    recordStat('draw'); // clears the page's "game in progress" flag
    stopClock();
    initClocks();
    _releaseWakeLock();
    engineThinking = false;
    setEngineStatus('ready');
    const msg = document.getElementById('game-msg');
    msg.textContent = g.two ? `Replay · ${g.title} · ${g.reason}` : `Replay · ${{ win: 'You won', draw: 'Draw', loss: 'You lost' }[g.result]} · ${g.reason}`;
    msg.className = 'game-msg show ' + (g.result === 'draw' || g.two ? 'draw' : g.result === 'win' ? 'win' : 'lose');
    selectedSq = null;
    legalMoves = [];
    renderBoard();
    updateMoveList();
    updatePlayerBars();
    updateGameActionBtns();
    if (g.two) {
      ownName = label('player-name').textContent;
      const names = g.names || { w: 'White', b: 'Black' }; // the replay is seen from Player 1's side
      label('player-name').textContent = names[g.color];
      label('engine-name').textContent = names[g.color === 'w' ? 'b' : 'w'];
    }
    shareReplay(g); // while the board still shows the last position
    showRetry(g.two ? null : { g, snaps });
    showSnapshot(0);
    updateNavButtons();
  } catch (error) {
    console.warn('Challenger replay failed:', error);
    location.reload(); // back to a clean start; a saved game in progress is untouched
    return;
  } finally {
    restoring = false;
    asName = null;
  }
};

// Retry: a replayed Single Player game goes on from the position shown, as a new game that names the one it
// came from (DECISIONS.md 112). It is written as a saved game and opened the way Resume opens one.
let asName = null; // the name of the game being resumed or replayed
let retrying = null;
const retryButton = Object.assign(document.createElement('button'), { type: 'button', className: 'pd-retry', hidden: true });
const retryCss = document.createElement('style');
retryCss.textContent = `.pd-retry{display:block;margin:6px auto;min-height:40px;padding:8px 22px;border-radius:20px;font:inherit;font-size:14px;
  font-weight:600;color:#1b1430;background:#f5c542;border:1px solid #f5c542;cursor:pointer}
  .pd-retry[hidden]{display:none}.pd-retry:disabled{color:#f6eedc;background:transparent;border-color:rgba(232,184,109,.45);opacity:.7}`;
document.head.append(retryCss);
document.getElementById('game-msg').after(retryButton);
// Moves made at the position on screen; null on the last position, where there is nothing left to play.
const retryPly = () => {
  if (viewIndex === -1 || viewIndex >= boardSnapshots.length - 1) return null;
  const k = retrying.snaps.findLastIndex(s => s <= viewIndex);
  return k >= 0 && k < retrying.g.plies.length ? k : null;
};
function showRetry(next) {
  retrying = next;
  retryButton.hidden = !next;
}
function drawRetry() {
  if (!retrying || replayKey !== moveHistory) return;
  const busy = !!window.pdSavedGame(retrying.g.mode || 'ch'); // one unfinished game per mode (DECISIONS.md 89)
  const ply = retryPly();
  retryButton.disabled = busy || ply === null;
  retryButton.textContent = busy ? 'Finish your current game first' : ply === null ? 'Step back to retry' : 'Retry from here';
}
const pageNav = window.updateNavButtons;
window.updateNavButtons = function (...args) {
  const out = pageNav.apply(this, args);
  drawRetry();
  return out;
};
retryButton.onclick = () => {
  const ply = retrying && retryPly();
  if (ply !== null) window.pdRetry(retrying.g, ply);
};
window.pdRetry = function (g, k) {
  const m = g.mode || 'ch';
  if (window.pdSavedGame(m)) return;
  const plies = g.plies.slice(0, k);
  const states = Object.fromEntries(Object.entries(g.states || {}).filter(([at]) => +at <= k));
  const at = Math.max(-1, ...Object.keys(states).map(Number));
  try {
    localStorage.setItem(keyOf(m), JSON.stringify({
      v: 1, start: m === 'ch' ? undefined : g.start, seed: g.seed || undefined, name: g.player,
      difficulty: g.level, playerLevel: g.level, color: g.color, minutes: g.minutes || 0, plies,
      events: (g.record || []).filter(e => e.at <= k), check: false, states, loop: states[at] || null,
      clocks: k ? plies[k - 1][5] || null : null, elapsed: 0, retry: { of: g.at, ply: k },
    }));
  } catch (error) { return; } // storage full: the replay stays as it is
  window.pdResumeGame(m);
};

// A new game with the code, level and side of a game from the history (DECISIONS.md 72). The history offers it only
// when the mode has no unfinished game (89).
window.pdPlayCode = function (g) {
  window.pdSetChallenger(g.mode !== 'pd', false);
  selectedDifficulty = g.level;
  setupColor = g.color === 'w' ? 'white' : 'black';
  selectedTimeMinutes = 0;
  window.pdSetSeed(g.seed);
  setupStart();
};

window.pdResumeGame = function (mode = 'ch') {
  const s = read(mode);
  if (!s) return;
  const pd = mode !== 'ch';
  restoring = true;
  try {
    window.pdSetChallenger(!pd, mode === 'cm');
    window.pdNextFen = pd ? s.start : null; // the page starts from the saved opening
    selectedDifficulty = s.difficulty;
    setupColor = s.color === 'w' ? 'white' : 'black';
    selectedTimeMinutes = s.minutes;
    asName = s.name || 'Slayer';
    if (mode === 'ch' && s.seed) window.pdSetSeed(s.seed);
    setupStart();
    if (DIFFICULTY_PRESETS[s.playerLevel]) { // a game saved before this version has none: the assist side keeps the engine's level
      const preset = DIFFICULTY_PRESETS[s.playerLevel];
      riggerPlayerDifficulty = s.playerLevel;
      playerEngineSkillLevel = preset.skill;
      playerEngineMoveTime = _moveTimeFor(preset);
    }
    selectedTimeMinutes = s.minutes;
    clockEnabled = s.minutes > 0;
    if (s.elapsed >= 0) _gameStartTime = Date.now() - s.elapsed; // a game saved before has none: it counts from now

    // Play the game again the way the page itself does, without sound, animation or opponent.
    const eventAt = new Map((s.events || []).map(e => [e.at, e]));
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
    window.pdLoopRestore(pd ? null : s.loop);
    if (mode === 'pd' && s.seed) window.pdOpeningDone(s.seed); // the game keeps its code

    rec = { plies: s.plies.slice(), events: (s.events || []).slice(), checked: s.check ? s.plies.length - 1 : s.plies.length,
      mode, startFen: pd ? s.start : undefined, name: s.name || 'Slayer', minutes: s.minutes,
      states: s.states || {}, retry: s.retry || null };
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
    console.warn('Resume failed:', error);
    clear(mode);
    location.reload(); // back to a clean start
    return;
  } finally {
    restoring = false;
    asName = null;
    updatePlayerBars(); // starts the clock of the side to move and saves again
  }
  if (s.check) window.checkGameOver(); // the unfinished check of Black's last move
  if (customTurn !== playerColor && !customGameOver) {
    engineThinking = true;
    setEngineStatus('thinking');
    setTimeout(() => window.engineMove(), 900); // the page's own guard stops a second search

  }
};

// Choosing another difficulty keeps the level (I to IV) the player had, on the New Game card and in the in-game
// picker, in every round (DECISIONS.md 98). The page starts each difficulty at I.
window.setupPickTier = tier => setupPickDifficulty(tier * 4 + selectedDifficulty % 4);
window._riggerPickTier = (side, tier) =>
  _riggerPickLevel(side, tier * 4 + (side === 'eng' ? selectedDifficulty : riggerPlayerDifficulty) % 4);

// Thinking time grows with the level: 0.3 s at level 1 to 6 s at level 20, every round, both sides (DECISIONS.md 100).
window._moveTimeFor = preset => (DIFFICULTY_PRESETS.indexOf(preset) + 1) * 300;

// The Single Player name, changed on the level screen above side, difficulty and clock (DECISIONS.md 113).
const firstStep = document.querySelector('#setup-overlay .setup-modal>.setup-step');
const nameStep = document.createElement('div');
nameStep.className = 'setup-step pd-name';
nameStep.innerHTML = '<label class="setup-step-label" for="pd-name">Your name</label><input id="pd-name" maxlength="12" placeholder="Slayer" autocomplete="off" enterkeyhint="done">';
const nameCss = document.createElement('style');
nameCss.textContent = `#setup-overlay .setup-modal:not(.ch-picking)>.pd-name{display:flex;flex-direction:row;align-items:center;gap:10px}#setup-overlay .pd-name label{flex:none;width:auto;margin:0}
  .pd-name input{flex:1;min-width:0;box-sizing:border-box;text-align:center;font:inherit;font-size:16px;color:#f6eedc;
  background:rgba(255,255,255,.06);border:1px solid rgba(232,184,109,.5);border-radius:14px;padding:5px 12px}`;
document.head.append(nameCss);
// After the card's own listener has put its Back button above the first step, so the name sits under Back.
addEventListener('DOMContentLoaded', () => firstStep.before(nameStep));
const nameBox = nameStep.querySelector('input');
nameBox.value = ownerName() === 'Slayer' ? '' : ownerName();
nameBox.onkeydown = e => { if (e.key === 'Enter') nameBox.blur(); };
nameBox.oninput = () => {
  try { localStorage.setItem(NAME_KEY, nameBox.value.trim()); } catch (error) { /* storage unavailable: the name is not kept */ }
};
