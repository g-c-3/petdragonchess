// Two Players Challenger (DECISIONS.md 101): chess.js plus the mutations of challenger-game.js.
// Captions show twice, one facing each player.
import { Chess } from './lib/chess.js';
import { ChallengerGame } from './challenger-game.js';
import { createEvalEngine } from './challenger-filter.js';

const STEP = 1500, WARN = 2750;
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
const wait = ms => new Promise(r => setTimeout(r, ms));

export class TwoChallenger {
  constructor(saved) {
    const s = saved || {};
    this.base = s.base;
    this.past = s.past || []; // moves before the last mutation: captured pieces and move count
    this.events = s.events || []; // the mutations made, for the history's replay and share card
    this.c = s.base ? new Chess(s.base) : new Chess();
    for (const m of s.moves || []) this.c.move(m);
    this.st = s.st || { seed: Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-'), draws: 0, counter: 0, events: 0, bias: 0, postponed: 0 };
    this.due = !!s.due; // a Black move whose check has not finished
    this.marks = s.marks || {}; // the mutation schedule after each checked move, for a later Retry (112)
    for (const name of ['turn', 'board', 'get', 'moves', 'fen', 'isCheck', 'isCheckmate', 'isDraw', 'isStalemate', 'isThreefoldRepetition', 'isInsufficientMaterial']) {
      this[name] = (...a) => this.c[name](...a);
    }
  }
  move(request) {
    const move = this.c.move(request);
    if (move.color === 'b') this.due = true;
    return move;
  }
  history(options) { return this.past.concat(this.c.history(options)); }
  data() { return { base: this.base, past: this.past, moves: this.c.history(), st: this.st, due: this.due, events: this.events, marks: this.marks }; }

  // Runs the check after a Black move. Nothing is kept if the game is left before it ends.
  async check(alive) {
    const st = this.st, fen = this.fen();
    let engine = createEvalEngine(), draws = st.draws, result = null;
    const game = new ChallengerGame(st.seed, engine), scheduler = game.scheduler;
    for (let i = 0; i < draws; i++) scheduler.eventDone();
    Object.assign(scheduler, { counter: st.counter });
    Object.assign(game, { events: st.events, bias: st.bias, postponed: st.postponed });
    const done = scheduler.eventDone.bind(scheduler);
    scheduler.eventDone = () => { draws++; return done(); };
    try {
      result = await game.afterBlackMove(fen);
    } catch (error) {
      console.warn('Challenger event retry:', error); // the event stays due
      while (!result && alive()) {
        await wait(1000);
        engine.terminate();
        engine = createEvalEngine();
        result = await game.retry(fen, engine).catch(() => null);
      }
    }
    engine.terminate();
    if (!result || !alive()) return null;
    this.st = { seed: st.seed, draws, counter: scheduler.counter, events: game.events, bias: game.bias, postponed: game.postponed };
    this.due = false;
    if (result.type === 'event') {
      this.past = this.history({ verbose: true }).map(({ color, captured, from, to, promotion }) => ({ color, captured, from, to, promotion }));
      this.events = [...this.events, { at: this.past.length, fen: result.fen, event: result.event }];
      this.base = result.fen;
      this.c = new Chess(result.fen);
    }
    this.marks[this.history().length] = this.st;
    return result;
  }
}

const css = document.createElement('style');
css.textContent = `.tp-note{position:absolute;left:50%;z-index:5;pointer-events:none;white-space:nowrap;padding:11px 20px;border-radius:24px;
font-size:16px;font-weight:500;color:#ffe3a6;background:rgba(22,18,40,.94);border:1px solid #f5c542;box-shadow:0 0 22px rgba(245,197,66,.55),0 6px 18px rgba(0,0,0,.5);
transform:translate(-50%,-50%) rotate(var(--turn));animation:tp-note var(--ms) ease both}
@keyframes tp-note{0%,100%{opacity:0;scale:.86}14%,84%{opacity:1;scale:1}}
.tp-board .sq img{position:relative}
.tp-note.hold{animation:tp-hold .25s ease both}@keyframes tp-hold{from{opacity:0;scale:.86}}
.tp-board .tp-lit-del{--lit:#ff4d5e}.tp-board .tp-lit-add{--lit:#3ddc84}.tp-board .tp-lit-swap{--lit:#f5c542}
.tp-board .tp-lit::before{box-shadow:inset 0 0 0 4px var(--lit),inset 0 0 .9rem var(--lit)} /* Single Player's colours (57) */`;
document.head.append(css);

// ms 0: stays until another caption replaces it.
function caption(root, text, ms) {
  root.querySelectorAll('.tp-note').forEach(n => n.remove());
  const grid = root.querySelector('.tp-board');
  // Off the board where the screen leaves room; on short screens over the middle rows.
  const top = grid.offsetTop, height = grid.offsetHeight, bar = root.querySelector('.tp-side.top .tp-bar');
  const room = grid.getBoundingClientRect().top - bar.getBoundingClientRect().bottom >= 48;
  for (const [y, turn] of [[room ? top - 25 : top + height * 0.375, '180deg'], [room ? top + height + 25 : top + height * 0.625, '0deg']]) {
    const note = document.createElement('div');
    note.className = ms ? 'tp-note' : 'tp-note hold';
    note.textContent = text;
    note.style.cssText = `top:${y}px;--turn:${turn};--ms:${ms}ms`;
    root.append(note);
    if (ms) setTimeout(() => note.remove(), ms);
  }
}

// ui: alive(), root, img(color, type), show(board or null), sound(kind)
export async function mutate(model, ui) {
  const before = model.board().flat();
  const slow = setTimeout(() => caption(ui.root, '⚡ Mutating…', 0), 150); // only when a mutation is being chosen
  const result = await model.check(ui.alive);
  clearTimeout(slow);
  ui.root.querySelectorAll('.tp-note.hold').forEach(n => n.remove());
  if (!result || !ui.alive()) return;
  if (result.postponed) { caption(ui.root, '⚡ Mutation waits one more move', WARN); await wait(WARN); return; }
  if (result.type === 'warn') {
    caption(ui.root, '⚡ Mutation after next move', WARN);
    ui.sound('warn');
    await wait(WARN);
  }
  if (result.type !== 'event') return;
  const { kind, types } = result.event;
  const names = types.map(t => NAMES[t.toLowerCase()] || t);
  const after = model.board().flat();
  const half = before.map((p, i) => (p?.color === 'w' || after[i]?.color === 'w') ? after[i] : p);
  caption(ui.root, '⚡ ' + (kind === 'add' ? `Added: ${names[0]}` : kind === 'del' ? `Removed: ${names[0]}` : `Swapped: ${names.join(' and ')}`), 2 * STEP + 600);
  ui.sound(kind);
  let last = before;
  const lit = new Map(); // changed squares stay lit until the captions fade
  for (const next of [half, after]) { // White's change, then Black's (DECISIONS.md 56)
    if (!ui.alive()) return;
    ui.show(next);
    const squares = [...ui.root.querySelectorAll('.tp-board .sq')];
    const cells = ui.flip ? squares.reverse() : squares; // in the model's order, from a8
    const marks = [], code = p => p ? p.color + p.type : null;
    next.forEach((p, i) => {
      const old = last[i];
      if (old?.type === p?.type && old?.color === p?.color) return;
      lit.set(i, !p ? 'del' : !old ? 'add' : 'swap');
      marks.push({ sq: i, from: code(old), to: code(p) });
    });
    for (const [i, kind] of lit) cells[i].classList.add('tp-lit', 'tp-lit-' + kind);
    window.pdAnimate?.(marks, i => cells[i], c => { // Single Player's movements (54, 57)
      const ghost = document.createElement('div');
      ghost.innerHTML = ui.img(c[0], c[1]);
      ghost.style.cssText = 'position:absolute;inset:0';
      ghost.firstElementChild.style.cssText = 'width:100%;height:100%';
      return ghost;
    }, 'img');
    last = next;
    await wait(STEP);
  }
  await wait(600);
}
