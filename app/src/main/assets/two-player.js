// Two Players (DECISIONS.md 101): the choice page and the Champion and Chaos games for two people facing each other.
// Champion is standard chess by chess.js, Chaos the page's own rules (two-chaos.js); no engine. Colours, sound and glow are the page's own shared settings.
import { Chess } from './lib/chess.js';
import { ChaosGame, chaosOpening } from './two-chaos.js';
import { columns } from './chaos-intro.js';
import { TwoChallenger, mutate } from './two-challenger.js';
import { archiveTwo } from './challenger-history.js';

const SAVES = { cm: 'pd_two_cm', pd: 'pd_two_pd', ch: 'pd_two_ch' }, SETS_KEY = 'pd_two_set', COLOUR_KEY = 'pd_two_colour', TIME_KEY = 'pd_two_minutes';
const SETS = [['two-bands', 'Two bands'], ['single-band', 'Single band'], ['inlaid-bar', 'Inlaid bar'],
  ['twisted-rope', 'Twisted rope'], ['ribbon-cross', 'Ribbon cross']];
const TIMES = [0, 5, 10, 15, 20, 30, 45, 60];
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME = { w: 'White', b: 'Black' };
const NAMES_KEY = 'pd_two_names', SIDE_KEY = 'pd_two_side';
// Names are shown as text in several places: characters with a meaning in a page are left out.
const clean = s => String(s || '').replace(/[<>&"'`\\]/g, '').trim().slice(0, 12);
const other = c => (c === 'w' ? 'b' : 'w');
// Player 1 sits at the bottom of the screen in either colour (DECISIONS.md 108).
const nameOf = color => game.players[color === game.p1 ? 0 : 1];
const flipped = () => game.p1 === 'b';
const onTop = color => color !== game.p1;
const savedNames = () => { try { const n = JSON.parse(read(NAMES_KEY)); return [clean(n[0]), clean(n[1])]; } catch { return ['', '']; } };

const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* not kept */ } };
let set = SETS.some(s => s[0] === read(SETS_KEY)) ? read(SETS_KEY) : 'inlaid-bar';
// The chosen piece colour recolours the light parts of the drawings; black stays black. Classic keeps the drawn ivory.
// Two Players keeps its own choice (Classic at install); the page's colour and sliders do not apply here.
const art = {};
const luminance = (rgb) => rgb.map(v => (v /= 255, v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
// A dark colour is mixed with white until White stays clearly apart from Black.
function lighten(hex) {
  const base = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  let out = base;
  for (let t = 0.05; luminance(out) < 0.4; t += 0.05) out = base.map(v => Math.round(v + (255 - v) * t));
  return '#' + out.map(v => v.toString(16).padStart(2, '0')).join('');
}
const shade = (hex) => (hex && hex.toUpperCase() !== '#E8E8E8' ? lighten(hex) : '');
let hue = PIECE_STYLES[read(COLOUR_KEY)] ? Number(read(COLOUR_KEY)) : 0;
const tint = () => shade(PIECE_STYLES[hue].color);
const recolour = (text, to) => 'data:image/svg+xml,' + encodeURIComponent(to ? text.replaceAll('#fffaf0', to) : text);
function src(color, type, from = set) {
  const file = `two-player/${from}/${color}${type.toUpperCase()}.svg`, to = tint();
  if (!to) return file;
  if (art[file] === undefined) {
    art[file] = '';
    fetch(file).then(r => (r.ok ? r.text() : '')).then(text => { art[file] = text; if (text) draw(); }).catch(() => {});
  }
  return art[file] ? recolour(art[file], to) : file;
}
const img = (color, type) => `<img src="${src(color, type)}" alt="" draggable="false">`;

document.head.insertAdjacentHTML('beforeend', `<style>
#tp{position:fixed;inset:0;z-index:650;background:#1a1a2e;color:#e8e8e8;font-family:'DM Sans',sans-serif;display:flex;flex-direction:column;gap:6px;user-select:none;-webkit-user-select:none}
#tp[hidden]{display:none}#tp button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
.tp-menu{flex:1;overflow-y:auto;display:flex;flex-direction:column;align-items:center;padding:16px 24px 20px;background:radial-gradient(120% 55% at 50% 8%,#3c2c14,#0d0818 55%,#000)}
#tp .tp-back{align-self:flex-start;width:40px;height:40px;border-radius:20px;border:1px solid #6d5120;color:#f3cf8a;font-size:24px;flex:none}
.tp-menu h1{font:400 32px 'Playfair Display',serif;color:#f6e7c8;margin-top:18px;text-align:center}.tp-menu>small{font-size:14px;color:#d6c9ac}
.tp-mid{flex:1;width:100%;max-width:420px;display:flex;flex-direction:column;justify-content:center;gap:18px}
#tp .tp-card{position:relative;border-radius:56px 22px;min-height:142px;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1px solid #7a6030;background:linear-gradient(#2c2112,#17120f);color:#e9dcc0}
#tp .tp-card.one{min-height:214px;border:2px solid #f3cf8a;background:linear-gradient(#7d5c22,#261a3a 92%);box-shadow:0 0 34px rgba(245,166,35,.38);color:#fbf1da}
.tp-card b{font:400 28px 'Playfair Display',serif}.tp-card span{font-size:14px}.tp-card img{width:52px;height:52px}
.tp-sym{font-style:normal;font-size:52px;line-height:1;color:#f3cd8a;text-align:center}
.tp-live{position:absolute;right:26px;top:14px;font-style:normal;font-size:11px;letter-spacing:.08em;color:#fff;background:#e94560;border-radius:10px;padding:3px 9px}
.tp-times{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
#tp .tp-times button{height:46px;border-radius:12px;border:1px solid #5c4a28;background:#1b1622}#tp .tp-times .sel{border-color:#f5a623;background:#4a3714}
#tp .tp-start{height:54px;border-radius:27px;background:#e94560;color:#fff;font-size:17px}
.tp-side{flex:1;min-height:0;position:relative;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;padding:0 8px 8px}
.tp-side.top{transform:rotate(180deg)}
.tp-bar{height:46px;flex:none;border-radius:10px;display:flex;align-items:center;gap:10px;padding:0 12px;background:#16213e;border:1px solid #2a3355;color:#8a90a8}
.tp-bar.on{background:#f5a623;border-color:#f5a623;color:#1a1a2e}.tp-bar b{font-weight:500;font-size:17px}.tp-bar span{flex:1;font-size:13px}.tp-bar time{font:500 24px 'DM Mono',monospace}
.tp-cap{height:30px;flex:none;border-radius:8px;background:#e9e2d4;color:#1a1a2e;display:flex;align-items:center;padding:0 6px;overflow:hidden;font-size:12px}
.tp-cap span{display:flex;flex:none;padding-left:var(--o,15px);margin-right:4px}.tp-cap img{width:28px;height:28px;margin-left:calc(-1 * var(--o,15px));flex:none}
.tp-cap em{margin-left:auto;font:500 13px 'DM Mono',monospace}
.tp-tools{display:flex;align-items:center;justify-content:flex-end;gap:4px;height:36px;flex:none}
#tp .tp-end{height:36px;width:78px;margin-right:auto;border-radius:7px;border:1px solid #4a5175;background:#232b4a;font-size:12px;text-transform:uppercase}
#tp .tp-end.res{border-color:#e94560;color:#ff7189;background:#2e1b35}#tp .tp-end:disabled{opacity:.3}
#tp .tp-tool{width:32px;height:32px;border-radius:16px;border:1px solid #2a3355;background:#16213e;display:grid;place-items:center;padding:0;font-size:15px}
#tp .tp-tool.on{border-color:#f5a623}.tp-tool img:not(.emoji){width:26px;height:26px}
.tp-ask{position:absolute;left:0;right:0;bottom:0;height:48px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 12px;background:#2b0b17;border-top:1.5px solid #ff4d6d;box-shadow:0 -1px 6px rgba(255,61,99,.45),inset 0 10px 22px -12px rgba(255,61,99,.55)}
.tp-ask b{font-weight:500;color:#ffd9df;text-shadow:0 0 8px rgba(255,61,99,.8)}
#tp .tp-ask .yes{width:118px;height:36px;border-radius:18px;background:#ff3d63;color:#fff;box-shadow:0 0 14px rgba(255,61,99,.7)}
#tp .tp-ask .no{justify-self:end;height:36px;padding:0 10px;color:#e9c3ca}
.tp-ask i{position:absolute;left:0;top:-1.5px;height:2px;width:100%;background:#ffc2cd;transform-origin:left;animation:tp-drain 3s linear forwards}
@keyframes tp-drain{to{transform:scaleX(0)}}
#tp .tp-board{position:relative;order:0;margin:0;padding:0;display:grid;flex:none;align-self:center;width:min(100vw,100vh - 260px);aspect-ratio:1;display:grid;grid-template:repeat(8,1fr)/repeat(8,1fr);touch-action:none}
#tp .tp-board .sq{position:relative;width:auto;height:auto;min-width:0;min-height:0;font-size:0;border:0;margin:0}.tp-board .sq::before{content:'';position:absolute;inset:0;background:inherit}
.tp-board img{position:absolute;inset:0;width:100%;height:100%}
#tp .tp-board .piece,#tp .tp-board .pd-old{position:absolute;inset:0;z-index:1;margin:0}#tp .tp-intro .sq:not(.pd-new)>.piece{visibility:hidden}
.tp-board .last::after,.tp-board .sel::after,.tp-board .chk::after{content:'';position:absolute;inset:0;background:rgba(245,200,35,.42)}
.tp-board .sel::after{background:rgba(246,246,105,.7)}.tp-board .chk::after{background:var(--sq-check);opacity:.8}
#tp .tp-board .sq::before{filter:none}#tp .tp-board .dot::before{filter:brightness(.82)}.tp-board u{position:absolute;inset:36%;border-radius:50%;background:rgba(0,0,0,.28);z-index:1}.tp-board img+u{inset:0;background:none;border:3px solid rgba(0,0,0,.3)}
.tp-board img{z-index:1}.tp-board .sq::after{z-index:0}
.tp-veil{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(5,4,14,.72);z-index:5}
.tp-veil.turned{transform:rotate(180deg)}
.tp-sheet{width:min(92vw,340px);background:#16213e;border:1px solid #3a4470;border-radius:18px;padding:14px;text-align:center}
.tp-sheet h2{font:400 22px 'Playfair Display',serif;color:#f6e7c8;margin-bottom:8px}.tp-sheet.turned{transform:rotate(180deg)}
#tp .tp-sheet button{border-radius:10px;border:1px solid #3a4470;min-height:44px;padding:0 14px;margin:3px}
#tp .tp-sheet .opt{display:flex;align-items:center;justify-content:space-between;width:100%;margin:6px 0 0}#tp .tp-sheet .sel{border:2px solid #f5a623}
#tp .tp-sheet.pro button{padding:0 8px}
.tp-sheet .opt img,.tp-sheet.pro img{width:40px;height:40px;vertical-align:middle}.tp-sheet .opt i img{background:#b58863}
.tp-dot{width:18px;height:18px;border-radius:50%;border:2px solid #e9a82a}
#tp .tp-sheet.hues{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.tp-sheet.hues h2{grid-column:1/-1;margin:0}
#tp .tp-sheet.hues button{display:flex;flex-direction:column;align-items:center;gap:2px;margin:0;padding:6px 2px;font-size:12px}.tp-sheet.hues img{width:40px;height:40px;background:#b58863;border-radius:6px}
#tp.tp-covered>.tp-side,#tp.tp-covered>.tp-board{visibility:hidden}
.tp-name{display:flex;flex-direction:column;gap:4px;font-size:13px;color:#d6c9ac}
.tp-name input{height:46px;border-radius:12px;border:1px solid #5c4a28;background:#1b1622;color:#f6e7c8;font:inherit;font-size:17px;padding:0 14px;user-select:text;-webkit-user-select:text}
.tp-pick{display:flex;align-items:center;gap:8px;font-size:14px;color:#d6c9ac}.tp-pick span{flex:1}
#tp .tp-pick button{height:44px;width:84px;border-radius:12px;border:1px solid #5c4a28;background:#1b1622}#tp .tp-pick .sel{border-color:#f5a623;background:#4a3714}
.tp-label{font-size:13px;color:#d6c9ac;margin-bottom:-10px}
.picker-overlay.tp-turned,#share-modal-overlay.tp-turned{transform:rotate(180deg)}
</style>`);

const root = document.createElement('div');
root.id = 'tp';
root.hidden = true;
document.body.append(root);

let game = null;       // { chess, clocks: {w,b}, minutes, over: {title, why} | null }
let screen = null;     // 'choose' | 'time' | 'game'
let round = null;      // the round card that opened the choice page: { key, name, sub, glyph }
let intro = null;      // the Chaos opening animation on screen: { timers, nodes }
let selected = null, ask = null, askTimer = 0, sheet = null, tick = 0, last = 0, single = null;

const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const on = (node, query, fn) => node.querySelectorAll(query).forEach(n => { n.onclick = e => fn(e, n); });
const saveKey = () => SAVES[round.key];
const live = () => !!read(saveKey());

// Time on the game screen, in milliseconds, for the share card.
const spent = () => game.spent + (game.since ? Date.now() - game.since : 0);
const pause = () => { if (game?.since) { game.spent = spent(); game.since = 0; } };

function save() {
  if (!game) return;
  write(saveKey(), game.over ? null : JSON.stringify({ v: 1, fen: round.key === 'pd' ? game.chess.fen : undefined,
    moves: game.chess.history(), times: game.times, ch: game.chess.data?.(), start: game.start, p1: game.p1, players: game.players, spent: spent(), clocks: game.clocks, minutes: game.minutes }));
}
function load() {
  try {
    const s = JSON.parse(read(saveKey()));
    const chaos = round.key === 'pd';
    const chess = s.ch ? new TwoChallenger(s.ch) : chaos ? new ChaosGame(s.fen) : new Chess();
    for (const m of s.ch ? [] : s.moves) chess.move(chaos ? { from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] } : m);
    return { chess, times: s.times || [], clocks: s.clocks, minutes: s.minutes, start: s.start, p1: s.p1 === 'b' ? 'b' : 'w', players: s.players || ['Player 1', 'Player 2'], spent: s.spent || 0, over: null };
  } catch { write(saveKey(), null); return null; }
}

function show(name) {
  root.classList.remove('tp-covered');
  screen = name;
  root.hidden = false;
  root.textContent = '';
}
function close() {
  endIntro();
  clock(false);
  clearAsk();
  save();
  pause();
  if (screen === 'game') window._releaseWakeLock?.();
  screen = null;
  sheet = null;
  document.querySelectorAll('.tp-turned').forEach(n => n.classList.remove('tp-turned'));
  root.hidden = true;
  window.pdRefreshLive?.();
}

// ---------- choice and clock pages ----------
function choose(openSingle, card = round) {
  single = openSingle;
  round = card;
  show('choose');
  const badge = yes => (yes ? '<i class="tp-live">● LIVE</i>' : '');
  const page = $(`<div class="tp-menu"><button class="tp-back" aria-label="Back">‹</button><i class="tp-sym">${round.glyph}\uFE0E</i><h1>${round.name}</h1><small>${round.sub}</small>
    <div class="tp-mid"><button class="tp-card one">${badge(window.pdSavedGame?.(round.key))}${img('w', 'n')}<b>Single Player</b><span>Play against the engine</span></button>
    <button class="tp-card">${badge(live())}<div>${img('w', 'k')}${img('b', 'k')}</div><b>Two Players</b><span>Face each other on one device</span></button></div></div>`);
  root.append(page);
  on(page, '.tp-back', close);
  on(page, '.one', () => { close(); single(); });
  on(page, '.tp-card:not(.one)', () => { const saved = load(); saved ? play(saved) : clockPage(); });
}
function clockPage() {
  show('time');
  let minutes = TIMES.includes(+read(TIME_KEY)) ? +read(TIME_KEY) : 0;
  let p1 = read(SIDE_KEY) === 'b' ? 'b' : 'w';
  const page = $(`<div class="tp-menu"><button class="tp-back" aria-label="Back">‹</button><h1>Two Players</h1><small>Names, colour and clock</small>
    <div class="tp-mid"><label class="tp-name">Player 1 · bottom of the screen<input data-n="0" maxlength="12" placeholder="Player 1" autocomplete="off" enterkeyhint="done"></label>
    <label class="tp-name">Player 2 · top of the screen<input data-n="1" maxlength="12" placeholder="Player 2" autocomplete="off" enterkeyhint="done"></label>
    <div class="tp-pick"><span>Player 1 plays</span><button data-c="w" class="${p1 === 'w' ? 'sel' : ''}">White</button><button data-c="b" class="${p1 === 'b' ? 'sel' : ''}">Black</button></div>
    <small class="tp-label">Clock for each side</small><div class="tp-times">${TIMES.map(m => `<button data-m="${m}" class="${m === minutes ? 'sel' : ''}">${m ? m + ' min' : '∞'}</button>`).join('')}</div>
    <button class="tp-start">Start Game</button></div></div>`);
  root.append(page);
  on(page, '.tp-back', () => choose(single));
  const inputs = [...page.querySelectorAll('input')], names = savedNames();
  inputs.forEach((input, i) => {
    input.value = names[i];
    // A tap empties the box for typing; leaving it empty brings the earlier name back.
    input.onfocus = () => { input.dataset.was = input.value; input.value = ''; };
    input.onblur = () => { if (!clean(input.value)) input.value = input.dataset.was || ''; };
    input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
  });
  on(page, '.tp-pick button', (e, button) => {
    p1 = button.dataset.c;
    page.querySelectorAll('.tp-pick button').forEach(b => b.classList.toggle('sel', b === button));
  });
  on(page, '[data-m]', (e, button) => {
    minutes = +button.dataset.m;
    page.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('sel', b === button));
  });
  on(page, '.tp-start', () => {
    write(TIME_KEY, String(minutes));
    write(SIDE_KEY, p1);
    const typed = inputs.map(input => clean(input.value));
    write(NAMES_KEY, JSON.stringify(typed));
    const players = typed.map((name, i) => name || `Player ${i + 1}`);
    const chess = round.key === 'pd' ? new ChaosGame(chaosOpening()) : round.key === 'ch' ? new TwoChallenger() : new Chess();
    const start = round.key === 'pd' ? chess.fen : new Chess().fen();
    play({ chess, clocks: { w: minutes * 60, b: minutes * 60 }, minutes, start, p1, players, spent: 0, over: null });
    save();
    if (round.key === 'pd') startIntro();
  });
}

// ---------- game ----------
function play(next) {
  game = next;
  game.since = Date.now();
  selected = null;
  show('game');
  root.innerHTML = `<div class="tp-side top" data-c="${other(game.p1)}"></div><div class="tp-board"></div><div class="tp-side" data-c="${game.p1}"></div>`;
  bindBoard(root.querySelector('.tp-board'));
  window._acquireWakeLock?.();
  draw();
  clock(true);
  if (game.chess.due) mutation();
}

// Challenger: board locked and clocks still from the check until the mutation has ended.
async function mutation() {
  const now = game;
  const alive = () => screen === 'game' && game === now && !now.over;
  now.busy = true;
  selected = null;
  clock(false);
  draw();
  await mutate(now.chess, { alive, root, img, flip: flipped(), sound: kind => window.pdSound?.(kind), show: board => { now.view = board; draw(); } });
  now.busy = false;
  now.view = null;
  if (!alive()) return;
  save();
  if (ended('b')) return;
  draw();
  clock(true);
}

// Ends the game if the position is over; `mover` made the last change.
function ended(mover) {
  const { chess } = game;
  if (chess.isCheckmate()) finish(other(chess.turn()), 'by checkmate');
  else if (chess.isDraw()) {
    finish(null, chess.isStalemate() ? 'by stalemate' : chess.isThreefoldRepetition() ? 'by threefold repetition'
      : chess.isInsufficientMaterial() ? 'too few pieces to mate' : 'by the fifty-move rule');
  } else return false;
  return true;
}

const time = s => {
  const t = Math.ceil(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, two = n => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`;
};
function clock(run) {
  // The part of a tenth of a second since the last tick is counted too, so stopping often gains nothing.
  if (tick && !run && game && !game.over) {
    const turn = game.chess.turn();
    game.clocks[turn] = Math.max(0.01, game.clocks[turn] - (performance.now() - last) / 1000);
  }
  clearInterval(tick);
  tick = 0;
  if (!run || covered() || intro || !game || game.busy || game.over || !game.minutes || document.hidden) return;
  last = performance.now();
  let saved = last;
  tick = setInterval(() => {
    const now = performance.now(), turn = game.chess.turn();
    game.clocks[turn] = Math.max(0, game.clocks[turn] - (now - last) / 1000);
    last = now;
    const shown = root.querySelector(`.tp-side[data-c="${turn}"] time`);
    if (shown) shown.textContent = time(game.clocks[turn]);
    if (!game.clocks[turn]) flag(turn);
    else if (now - saved > 2000) { saved = now; save(); }
  }, 100);
}
function flag(loser) {
  const winner = loser === 'w' ? 'b' : 'w';
  const left = game.chess.board().flat().filter(p => p && p.color === winner && p.type !== 'k').map(p => p.type);
  const bare = !left.length || (left.length === 1 && 'nb'.includes(left[0]));
  finish(bare ? null : winner, bare ? 'Time ran out; too few pieces to mate' : 'on time');
}

function finish(winner, why) {
  const title = winner === 'abort' ? 'Game aborted' : winner ? `${nameOf(winner)} wins` : 'Draw';
  game.over = { title, why };
  endIntro();
  clock(false);
  clearAsk();
  selected = null;
  sheet?.remove();
  sheet = null;
  pause();
  save();
  const kept = winner === 'abort' ? null : record(winner, title, why);
  window._releaseWakeLock?.();
  window.playSound?.('gameOver');
  draw();
  const half = turned => `<div class="tp-sheet ${turned}"><h2>${title}</h2><div>${why}</div>${kept ? '<button class="share">Share</button>' : ''}<button class="again">New game</button><button class="look">View board</button></div>`;
  openSheet($(`<div class="tp-veil">${half('turned')}${half('')}</div>`));
  on(sheet, '.share', (e, button) => share(kept, !!button.closest('.turned')));
  on(sheet, '.again', clockPage);
  on(sheet, '.look', closeSheet);
}

// The finished game goes to the history (DECISIONS.md 106). A game saved by an older version may lack what a
// replay needs (a Chaos opening, or earlier mutations): it is then listed without one.
function record(winner, title, why) {
  const { chess } = game;
  const plies = chess.history({ verbose: true }).map(m => [m.from, m.to, m.promotion || m.uci?.[4] || '']);
  if (!plies.length) return null;
  const events = chess.events || [];
  const whole = round.key === 'ch' ? events.length === chess.st.events : round.key !== 'pd' || !!game.start;
  const kept = { at: Date.now(), mode: round.key, title, reason: why, winner, result: winner ? 'decided' : 'draw',
    color: game.p1, names: { w: nameOf('w'), b: nameOf('b') }, level: selectedDifficulty, clock: game.minutes, time: Math.floor(game.spent / 1000), moves: Math.ceil(plies.length / 2), start: round.key === 'ch' ? undefined : game.start,
    events: events.map(e => [e.event.kind, e.event.types.map(t => t.toLowerCase())]), record: events,
    times: game.times, states: chess.marks,
    plies: whole ? plies : undefined };
  archiveTwo(kept);
  return kept;
}

// The page's own share card, filled for two players and turned to the side that asked.
function share(kept, turned) {
  const board = round.key === 'pd' && game.start ? new ChaosGame(game.start).board() : game.chess.board().flat();
  _shareData = window.pdTwoData(kept, board);
  window.showShareCard();
  document.getElementById('share-modal-overlay').classList.toggle('tp-turned', turned);
}

function openSheet(node) { sheet?.remove(); sheet = node; root.append(node); }
function closeSheet() { sheet?.remove(); sheet = null; uncover(); }
// In a timed game the clocks stop and the players' sides and board are hidden while a setting is open, so the
// stopped time cannot be used to study the position (DECISIONS.md 108).
const covered = () => root.classList.contains('tp-covered');
function cover() {
  if (!game?.minutes || game.over) return;
  clock(false);
  root.classList.add('tp-covered');
}
function uncover() {
  if (!covered()) return;
  root.classList.remove('tp-covered');
  clock(true);
}
function clearAsk() {
  clearTimeout(askTimer);
  ask = null;
  root.querySelectorAll('.tp-ask').forEach(n => n.remove());
}

// What the corner button of a side does now.
function corner(color) {
  if (game.over) return { label: 'New game', off: false };
  if (game.chess.history().length < 4) return { label: 'Abort', off: false };
  return { label: 'Resign', off: game.chess.turn() !== color };
}
function askFor(color) {
  const { label } = corner(color);
  if (game.over) return clockPage();
  clearAsk();
  ask = { color, label };
  const bar = $(`<div class="tp-ask"><i></i><b>${label}?</b><button class="yes">Confirm</button><button class="no">Cancel</button></div>`);
  root.querySelector(`.tp-side[data-c="${color}"]`).append(bar);
  askTimer = setTimeout(clearAsk, 3000);
  on(bar, '.no', clearAsk);
  on(bar, '.yes', () => {
    if (label === 'Abort') finish('abort', 'No result');
    else finish(other(color), `${nameOf(color)} resigned`);
  });
}

// The page's own pickers, shared by both sides; turned round when the top side opens one.
function picker(name, color) {
  const id = { palette: 'palette', sound: 'sound', glow: 'glow', info: 'info' }[name];
  ({ palette: window.openPalettePicker, sound: window.openSoundPicker, glow: window.openGlowPicker, info: window.openInfoPicker })[name]?.();
  document.getElementById(`${id}-overlay`)?.classList.toggle('tp-turned', onTop(color));
  if (document.getElementById(`${id}-overlay`)?.classList.contains('show')) cover();
}
function pieces(color) {
  cover();
  openSheet($(`<div class="tp-veil"><div class="tp-sheet ${onTop(color) ? 'turned' : ''}"><h2>Piece style</h2>${SETS.map(([key, label]) =>
    `<button class="opt ${key === set ? 'sel' : ''}" data-set="${key}"><span>${label}</span><i><img src="${src('w', 'k', key)}" alt=""><img src="${src('b', 'n', key)}" alt=""></i></button>`).join('')}</div></div>`));
  on(sheet, '[data-set]', (e, button) => { set = button.dataset.set; write(SETS_KEY, set); closeSheet(); draw(); });
  sheet.onclick = e => { if (e.target === sheet) closeSheet(); };
}

async function colours(color) {
  const file = `two-player/${set}/wN.svg`;
  if (!art[file]) art[file] = await fetch(file).then(r => (r.ok ? r.text() : '')).catch(() => '');
  if (screen !== 'game') return;
  cover();
  openSheet($(`<div class="tp-veil"><div class="tp-sheet hues ${onTop(color) ? 'turned' : ''}"><h2>Piece colour</h2>${PIECE_STYLES.map((style, i) =>
    `<button class="${i === hue ? 'sel' : ''}" data-hue="${i}"><img src="${art[file] ? recolour(art[file], shade(style.color)) : file}" alt=""><span>${style.name}</span></button>`).join('')}</div></div>`));
  on(sheet, '[data-hue]', (e, button) => { hue = Number(button.dataset.hue); write(COLOUR_KEY, String(hue)); closeSheet(); draw(); });
  sheet.onclick = e => { if (e.target === sheet) closeSheet(); };
}

function draw() {
  if (screen !== 'game') return;
  const { chess } = game;
  const history = chess.history({ verbose: true });
  const board = game.view || chess.board().flat();
  const balance = board.reduce((sum, p) => sum + (p ? VALUE[p.type] * (p.color === 'w' ? 1 : -1) : 0), 0);
  for (const side of root.querySelectorAll('.tp-side')) {
    const color = side.dataset.c, mine = chess.turn() === color && !game.over;
    const taken = history.filter(m => m.color === color && m.captured).map(m => m.captured);
    const score = color === 'w' ? balance : -balance;
    const { label, off } = corner(color);
    const held = game.busy && game.minutes; // no settings during a mutation check
    const stacks = [...'pnbrq'].map(type => [type, taken.filter(t => t === type).length]).filter(s => s[1]);
    side.innerHTML = `<div class="tp-bar ${mine ? 'on' : ''}"><b>${nameOf(color)}</b><span>${game.over ? 'Game over' : game.busy ? 'Mutation check' : mine ? (chess.isCheck() ? 'Check! Your turn' : 'Your turn') : 'Waiting'}</span><time>${game.minutes ? time(game.clocks[color]) : '∞'}</time></div>
      <div class="tp-cap">${stacks.map(([type, n]) => `<span>${img(other(color), type).repeat(n)}</span>`).join('') || 'Nothing captured yet'}${score > 0 ? `<em>+${score}</em>` : ''}</div>
      <div class="tp-tools"><button class="tp-end ${label === 'Resign' ? 'res' : ''}" ${off || game.busy ? 'disabled' : ''}>${label}</button>
      <button ${held ? 'disabled' : ''} class="tp-tool" data-t="palette" aria-label="Board colours">🎨</button><button ${held ? 'disabled' : ''} class="tp-tool" data-t="pieces" aria-label="Piece style">${img('w', 'n')}</button>
      <button ${held ? 'disabled' : ''} class="tp-tool" data-t="colour" aria-label="Piece colour"><i class="tp-dot" style="background:${tint() || '#fffaf0'}"></i></button><button ${held ? 'disabled' : ''} class="tp-tool" data-t="sound" aria-label="Sound">${soundOn ? '🔊' : '🔇'}</button>
      <button ${held ? 'disabled' : ''} class="tp-tool ${glowOn ? 'on' : ''}" data-t="glow" aria-label="Glow">✨</button><button ${held ? 'disabled' : ''} class="tp-tool" data-t="info" aria-label="Info">ℹ️</button></div>`;
    on(side, '.tp-end', () => askFor(color));
    on(side, '[data-t]', (e, button) => (button.dataset.t === 'pieces' ? pieces(color) : button.dataset.t === 'colour' ? colours(color) : picker(button.dataset.t, color)));
  }
  ask = null;
  clearTimeout(askTimer);

  const move = history.at(-1);
  const targets = selected ? chess.moves({ square: selected, verbose: true }).map(m => m.to) : [];
  const grid = root.querySelector('.tp-board');
  if (!intro) grid.innerHTML = board.map((_, at) => {
    const i = flipped() ? 63 - at : at, p = board[i]; // Black at the bottom: the board turned half round
    const name = 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));
    const classes = ['sq', (i + Math.floor(i / 8)) % 2 ? 'dark' : 'light'];
    if (move && (move.from === name || move.to === name)) classes.push('last');
    if (selected === name) classes.push('sel');
    if (p && p.type === 'k' && p.color === chess.turn() && chess.isCheck()) classes.push('chk');
    return `<div class="${classes.join(' ')}" data-s="${name}">${p ? img(p.color, p.type) : ''}${targets.includes(name) ? '<u></u>' : ''}</div>`;
  }).join('');
  mirrorGlow();
}

// The normal setup changes into the opening one column at a time, as in Single Player (DECISIONS.md 96, 97).
// No clock runs and no piece moves until it ends.
function startIntro() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const grid = root.querySelector('.tp-board'), cells = [...grid.children];
  intro = { timers: [], nodes: [] };
  clock(false);
  cells.forEach((cell, i) => {
    const row = Math.floor(i / 8);
    if (row > 1 && row < 6) return;
    const type = row === 1 || row === 6 ? 'p' : 'rnbqkbnr'[flipped() ? 7 - i % 8 : i % 8];
    const now = document.createElement('div'), old = document.createElement('div');
    now.className = 'piece';
    now.append(...cell.querySelectorAll('img'));
    old.className = 'pd-old';
    old.innerHTML = img((row < 2) !== flipped() ? 'b' : 'w', type);
    cell.append(now, old);
    intro.nodes.push(old);
  });
  grid.classList.add('tp-intro');
  for (let column = 0; column < 8; column++) {
    intro.timers.push(setTimeout(() => columns.change(grid, intro.nodes, cells.filter((_, i) => i % 8 === column), column),
      columns.HOLD + column * columns.STEP));
  }
  intro.timers.push(setTimeout(() => { endIntro(); clock(true); }, columns.HOLD + 7 * columns.STEP + columns.SWAP));
}
function endIntro() {
  if (!intro) return;
  intro.timers.forEach(clearTimeout);
  intro.nodes.forEach(n => n.remove());
  intro = null;
  root.querySelector('.tp-board')?.classList.remove('tp-intro');
  draw();
}

// Tap a piece then a square, or swipe from one to the other.
function bindBoard(grid) {
  let from = null;
  const square = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-s]')?.dataset.s;
  grid.onpointerdown = e => {
    const name = square(e);
    if (!name || game.over || intro || game.busy) return;
    if (game.chess.get(name)?.color === game.chess.turn()) { from = name; selected = name; draw(); }
    else if (selected) tryMove(selected, name);
  };
  grid.onpointerup = e => {
    const name = square(e);
    if (from && name && name !== from && !game.busy) tryMove(from, name);
    from = null;
  };
}
function tryMove(from, to) {
  const options = game.chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
  if (!options.length) { selected = null; return draw(); }
  if (!options[0].promotion) return apply({ from, to });
  const color = game.chess.turn();
  openSheet($(`<div class="tp-veil"><div class="tp-sheet pro ${onTop(color) ? 'turned' : ''}"><h2>Promote to</h2>${[...'qrbn'].map(t => `<button data-p="${t}">${img(color, t)}</button>`).join('')}</div></div>`));
  on(sheet, '[data-p]', (e, button) => { closeSheet(); apply({ from, to, promotion: button.dataset.p }); });
  // The board acts on the finger landing, so that tap's click arrives on this veil: only a tap begun here closes it.
  let began = false;
  sheet.onpointerdown = e => { began = e.target === sheet; };
  sheet.onclick = e => { if (began && e.target === sheet) { closeSheet(); selected = null; draw(); } };
}
function apply(request) {
  const { chess } = game;
  clock(false);
  const move = chess.move(request);
  // The time left after each move, kept with the game for a later Retry (DECISIONS.md 112).
  if (game.minutes) (game.times ||= [])[chess.history().length - 1] = { w: game.clocks.w, b: game.clocks.b };
  selected = null;
  // A move ends a confirmation: what the button does may have changed.
  clearAsk();
  save();
  window.playSound?.(chess.isCheck() ? 'check' : move.captured ? 'capture' : 'move');
  if (ended(move.color)) return;
  if (chess.due) return mutation();
  draw();
  clock(true);
}

// The glow lights are a class on the page's board; the two-player board wears the same ones.
function mirrorGlow() {
  const page = document.querySelector('.board-wrap:not(.tp-board)'), grid = root.querySelector('.tp-board');
  if (!page || !grid) return;
  grid.className = ['tp-board', ...(grid.classList.contains('tp-intro') ? ['tp-intro'] : []), ...[...page.classList].filter(c => c === 'board-wrap' || c.startsWith('glow'))].join(' ');
}
const wrap = document.querySelector('.board-wrap');
if (wrap) new MutationObserver(mirrorGlow).observe(wrap, { attributes: true, attributeFilter: ['class'] });
// Sound and glow show on both sides' buttons: redraw when a shared picker closes.
for (const id of ['palette-overlay', 'sound-overlay', 'glow-overlay', 'info-overlay']) {
  const node = document.getElementById(id);
  if (node) new MutationObserver(() => {
    if (node.classList.contains('show') || document.querySelector('.picker-overlay.show')) return;
    draw();
    if (!sheet) uncover();
  })
    .observe(node, { attributes: true, attributeFilter: ['class'] });
}
document.addEventListener('visibilitychange', () => {
  if (screen !== 'game') return;
  if (document.hidden) { endIntro(); clock(false); save(); pause(); } else { if (!game.over) game.since = Date.now(); clock(true); }
});

// Back: close what is on top, then step towards the home screen. The game is kept.
function back() {
  if (!screen) return false;
  const card = document.getElementById('share-modal-overlay');
  if (card?.classList.contains('show')) card.classList.remove('show');
  else if (ask || root.querySelector('.tp-ask')) clearAsk();
  else if (sheet) { closeSheet(); selected = null; draw(); }
  else if (screen === 'time') choose(single);
  else close();
  return true;
}

window.pdTwo = { choose, back };
