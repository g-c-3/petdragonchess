// Chaos Round opening animation (DECISIONS.md 96): the normal setup is shown, then changes into the new game's
// opening one column at a time, left to right. Only the picture: the game underneath already has its opening.
// ms: still picture (0.2 s of the New Game card closing, then 1 s), delay between columns, one column's change.
// The eight columns take 7 * STEP + SWAP = 3 s (DECISIONS.md 97).
const HOLD = 1200, STEP = 325, SWAP = 725;
const BACK = 'rnbqkbnr';
let run = null; // the animation on screen: { timers, nodes, history, move, started }

const style = document.createElement('style');
style.textContent = `
#board.pd-intro{pointer-events:none}
#board.pd-intro .sq{position:relative}
#board.pd-intro .sq:not(.pd-new)>.piece:not(.pd-old){visibility:hidden}
.pd-old{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.pd-beam{position:absolute;pointer-events:none;z-index:11;mix-blend-mode:screen;
 background:linear-gradient(90deg,transparent,rgba(245,166,35,.55),rgba(255,248,220,.9),rgba(233,69,96,.55),transparent)}
.pd-spark{position:absolute;left:50%;top:50%;width:9%;height:9%;margin:-4.5%;border-radius:50%;pointer-events:none;
 background:#fff7d6;box-shadow:0 0 6px 2px #F5A623,0 0 12px 4px rgba(233,69,96,.7);z-index:12}`;
document.head.append(style);

function finish() {
  const r = run;
  if (!r) return;
  run = null;
  r.timers.forEach(clearTimeout);
  r.watch.disconnect();
  r.nodes.forEach(n => n.remove());
  r.board.classList.remove('pd-intro');
  r.board.querySelectorAll('.pd-new').forEach(n => n.classList.remove('pd-new'));
  if (r.history !== moveHistory) return; // another game has taken the board
  if (_gameStartTime != null) _gameStartTime += Date.now() - r.started; // Game time starts with the game
  if (!customGameOver) window.startClockForColor(customTurn);
  if (r.move) window.applyEngineMove(...r.move);
}

function change(column, cells) {
  const wrap = run.board.parentElement, base = wrap.getBoundingClientRect();
  const top = cells[0].getBoundingClientRect(), end = cells[cells.length - 1].getBoundingClientRect();
  const beam = document.createElement('div');
  beam.className = 'pd-beam';
  beam.style.cssText = `left:${top.left - base.left}px;top:${top.top - base.top}px;width:${top.width}px;height:${end.bottom - top.top}px`;
  wrap.append(beam);
  run.nodes.push(beam);
  beam.animate([{ opacity: 0, transform: 'scaleX(.2)' }, { opacity: 1, transform: 'scaleX(1.15)', offset: .35 },
    { opacity: 0, transform: 'scaleX(.4)' }], { duration: SWAP, fill: 'forwards' });
  for (const sq of [0, 1, 6, 7].map(row => cells[row])) {
    const old = sq.querySelector('.pd-old'), piece = sq.querySelector(':scope>.piece:not(.pd-old)');
    old?.animate([{ opacity: 1, transform: 'none', filter: 'none' },
      { opacity: 0, transform: 'scale(.2) rotate(140deg)', filter: 'brightness(3) blur(3px)' }],
      { duration: SWAP * .5, easing: 'ease-in', fill: 'forwards' });
    sq.classList.add('pd-new');
    piece?.animate([{ opacity: 0, transform: 'scale(1.8)', filter: 'brightness(3) blur(4px)' },
      { opacity: 1, transform: 'scale(.92)', filter: 'brightness(1.8) drop-shadow(0 0 6px #F5A623)', offset: .7 },
      { opacity: 1, transform: 'none', filter: 'brightness(1)' }],
      { duration: SWAP * .7, delay: SWAP * .3, easing: 'ease-out', fill: 'backwards' });
    for (let i = 0; i < 6; i++) {
      const spark = document.createElement('div');
      spark.className = 'pd-spark';
      sq.append(spark);
      run.nodes.push(spark);
      const angle = i * Math.PI / 3 + column, far = sq.clientWidth * (.45 + .2 * (i % 2));
      spark.animate([{ opacity: 0, transform: 'none' }, { opacity: 1, offset: .25 },
        { opacity: 0, transform: `translate(${Math.cos(angle) * far}px,${Math.sin(angle) * far}px) scale(.2)` }],
        { duration: SWAP, delay: SWAP * .15, easing: 'ease-out', fill: 'both' });
    }
  }
}

// Two Players draws its own board and plays the same column change on it.
export const columns = { HOLD, STEP, SWAP, change(wrap, nodes, cells, column) {
  const single = run;
  run = { board: { parentElement: wrap }, nodes };
  change(column, cells);
  run = single;
} };

export function chaosIntro() {
  if (run) { run.history = null; finish(); }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // device animations off
  const board = document.getElementById('board');
  const squares = [...board.children];
  if (squares.length !== 64) return;
  run = { board, timers: [], nodes: [], history: moveHistory, move: null, started: Date.now() };
  window.stopClock();
  for (const sq of squares) {
    const file = sq.dataset.sq.charCodeAt(0) - 97, rank = +sq.dataset.sq[1];
    if (rank > 2 && rank < 7) continue;
    const color = rank <= 2 ? 'w' : 'b', type = rank === 2 || rank === 7 ? 'p' : BACK[file];
    const old = document.createElement('div');
    old.className = `piece piece-${color} pd-old`;
    if (_cdashIsSvgShape(_cdashActiveShape)) old.innerHTML = _cdashPieceSvg(color, type, _cdashActiveShape) || '';
    else old.textContent = PIECES[color + type.toUpperCase()];
    sq.append(old);
    run.nodes.push(old);
  }
  board.classList.add('pd-intro');
  // Anything that redraws the board (flip, another game) ends the animation on the true position.
  run.watch = new MutationObserver(finish);
  run.watch.observe(board, { childList: true });
  for (let column = 0; column < 8; column++) {
    const cells = squares.filter((_, i) => i % 8 === column); // screen order, so left to right on either side
    run.timers.push(setTimeout(change, HOLD + column * STEP, column, cells));
  }
  run.timers.push(setTimeout(finish, HOLD + 7 * STEP + SWAP));
}

// The engine thinks during the animation; its move waits for the end. No clock runs before then.
const pageApply = window.applyEngineMove;
window.applyEngineMove = function (...args) {
  if (run && run.history === moveHistory) { run.move = args; return undefined; }
  return pageApply.apply(this, args);
};
const pageClock = window.startClockForColor;
window.startClockForColor = function (...args) {
  return run && run.history === moveHistory ? undefined : pageClock.apply(this, args);
};
