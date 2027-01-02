// Finished Challenger and Pet Dragon games and their statistics, kept on the phone (DECISIONS.md 69, spec 16).
// Opened from the New Game card. Aborted and unfinished games are not kept.
const KEY = 'pd_challenger_history_v1';
const KEEP = 200; // oldest games drop off
const OWN_MOVES = 4; // own moves needed before the engine takes over for a game to count
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
const KINDS = { add: 'Added', del: 'Removed', swap: 'Swapped' };

export function games() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list : [];
  } catch (error) { return []; }
}

// The level a side used on most of its moves; a tie goes to the lower one.
function mostPlayed(levels) {
  const count = new Map();
  for (const l of levels) count.set(l, (count.get(l) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}

// plies: [from, to, promo, by the person (1 or 0), level of that engine move].
export function summary(rec, game) {
  const mine = game.color === 'w' ? 0 : 1;
  let own = 0, handed = false, counted = true;
  const theirs = [], assist = [];
  rec.plies.forEach((p, i) => {
    const playerSide = i % 2 === mine;
    const person = p[3] === undefined ? playerSide : p[3] === 1;
    if (!playerSide) theirs.push(p[4] ?? game.level);
    else if (person) own++;
    else {
      if (!handed && own < OWN_MOVES) counted = false;
      handed = true;
      assist.push(p[4] ?? game.level);
    }
  });
  return {
    at: game.at,
    time: game.time, // seconds, for the share card of a replay
    color: game.color,
    result: game.winner === null ? 'draw' : game.winner === game.color ? 'win' : 'loss',
    reason: game.reason,
    moves: Math.ceil(rec.plies.length / 2),
    level: mostPlayed(theirs) ?? game.level,
    assist: mostPlayed(assist),
    counted: counted && !rec.retry,
    player: rec.name || 'Slayer',
    minutes: rec.minutes || 0,
    states: rec.states,
    retry: rec.retry || undefined, // the game this one was retried from (DECISIONS.md 112)
    events: rec.events.map(e => [e.event.kind, e.event.types.map(t => t.toLowerCase())]),
    mode: rec.mode || 'ch',
    start: rec.mode !== 'ch' ? rec.startFen : undefined, // the opening of a Pet Dragon game, for the replay
    seed: game.seed || null,
    plies: rec.plies, // kept for replaying the game
    record: rec.events,
  };
}

export function archive(rec) {
  if (!rec.plies.length || gameOverReasonText === 'Aborted') return;
  const list = games();
  const time = _gameStartTime === null ? undefined : Math.floor((Date.now() - _gameStartTime) / 1000);
  list.push(summary(rec, { time, at: Date.now(), color: playerColor, level: selectedDifficulty,
    winner: gameOverWinner, reason: gameOverReasonText, seed: window.pdGameSeed && window.pdGameSeed() }));
  while (list.length > KEEP) list.shift();
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (error) { /* storage full: this game is not kept */ }
}

// A finished Two Players game: listed, replayed and shared, never part of the Single Player figures (DECISIONS.md 106).
export function archiveTwo(game) {
  const list = games();
  list.push({ ...game, two: true, counted: false });
  while (list.length > KEEP) list.shift();
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (error) { /* storage full: this game is not kept */ }
}

export function stats(list) {
  const counted = list.filter(g => g.counted);
  const tally = some => ({ win: some.filter(g => g.result === 'win').length,
    draw: some.filter(g => g.result === 'draw').length, loss: some.filter(g => g.result === 'loss').length });
  let streak = 0, best = 0;
  for (const g of counted) {
    streak = g.result === 'win' ? streak + 1 : 0;
    best = Math.max(best, streak);
  }
  const kinds = { add: 0, del: 0, swap: 0 };
  const each = new Map();
  for (const g of counted) {
    for (const [kind, types] of g.events) {
      kinds[kind]++;
      const name = `${KINDS[kind]} ${types.map(t => NAMES[t] || t).sort().join(' and ')}`;
      each.set(name, (each.get(name) || 0) + 1);
    }
  }
  return {
    played: counted.length, ...tally(counted), streak, best,
    length: counted.length ? Math.round(counted.reduce((n, g) => n + g.moves, 0) / counted.length) : 0,
    kinds,
    common: [...each].sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    levels: [...new Set(counted.map(g => g.level))].sort((a, b) => a - b)
      .map(l => ({ level: l, ...tally(counted.filter(g => g.level === l)) })),
  };
}

const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text ?? '' });
const button = (cls, text, onclick) => Object.assign(el('button', cls, text), { type: 'button', onclick });
const levelName = l => DIFFICULTY_PRESETS[l]?.name || '';
const isCode = c => typeof c === 'string' && /^[A-Z0-9]{8}$/.test(c);
const shown = c => c.slice(0, 4) + '-' + c.slice(4);

// Copies the code; the page is on its own origin, so the clipboard call is tried first, then the old way.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (error) { /* fall back */ }
  const box = Object.assign(document.createElement('textarea'), { value: text });
  box.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.append(box);
  box.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (error) { /* not allowed */ }
  box.remove();
  return ok;
}

let who = 'all', period = 'all'; // the list's filters
let picked = []; // first and last day chosen on the calendar (DECISIONS.md 109)
let search = null; // the text being searched for in the players' names; null while the search is shut (114)
const namesOf = g => g.two ? Object.values(g.names || { w: 'White', b: 'Black' }) : [g.player || 'Slayer'];
const GLASS = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>';
let tab = 'ch'; // the mode shown: 'ch' Challenger, 'pd' Pet Dragon, 'cm' Champion
const TAB_NAMES = { ch: 'Challenger', pd: 'Pet Dragon', cm: 'Champion' };

const dayStart = at => new Date(at).setHours(0, 0, 0, 0);
const nextDay = at => { const d = new Date(at); d.setDate(d.getDate() + 1); return d.getTime(); };
const dayName = at => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short',
  ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });

// A box over the list. It closes only on a tap that began outside it; Back closes it too.
function popup(panel, box, cls) {
  const veil = el('div', cls);
  veil.id = 'ch-pop';
  let began = false;
  veil.onpointerdown = e => { began = e.target === veil; };
  veil.onclick = e => { if (began && e.target === veil) veil.remove(); };
  veil.append(box);
  panel.append(veil);
  return veil;
}

// Deleting needs the word typed, in any capitals (DECISIONS.md 111).
function confirmDelete(panel, what, remove) {
  const box = el('div', 'ch-cal-box');
  const input = Object.assign(el('input', 'ch-del-word'), { type: 'text', autocomplete: 'off', spellcheck: false,
    placeholder: 'delete', ariaLabel: 'Type delete to confirm' });
  input.setAttribute('autocapitalize', 'off');
  const typed = () => input.value.trim().toLowerCase() === 'delete';
  const go = button('ch-h-btn ch-h-act ch-del-go', 'Delete', () => { if (typed()) remove(); });
  go.disabled = true;
  input.oninput = () => { go.disabled = !typed(); };
  input.onkeydown = e => { if (e.key === 'Enter' && typed()) remove(); };
  const row = el('div', 'ch-h-pair');
  box.append(el('p', 'ch-cal-ask', `Delete all ${what} games?`),
    el('p', 'ch-del-text', 'This cannot be undone. Type delete to confirm.'), input, row);
  const veil = popup(panel, box, 'ch-pop-high'); // high up, clear of the keyboard
  row.append(button('ch-h-btn ch-h-act', 'Cancel', () => veil.remove()), go);
}

// The app's own calendar for one date or two (DECISIONS.md 109). Days with a game are highlighted.
function calendar(panel, kind, played) {
  const today = dayStart(Date.now());
  let first = null;
  const month = new Date(period === kind ? picked[0] : today);
  month.setDate(1);
  const box = el('div', 'ch-cal-box');
  let veil;
  const choose = at => {
    if (kind === 'range' && first === null) { first = at; paint(); return; }
    picked = kind === 'range' ? [Math.min(first, at), Math.max(first, at)] : [at, at];
    period = kind;
    draw(panel);
  };
  function paint() {
    const y = month.getFullYear(), m = month.getMonth();
    const turn = by => () => { month.setMonth(month.getMonth() + by); paint(); };
    const back = button('ch-h-btn ch-cal-turn', '‹', turn(-1)), on = button('ch-h-btn ch-cal-turn', '›', turn(1));
    back.ariaLabel = 'Earlier month';
    on.ariaLabel = 'Later month';
    on.disabled = new Date(y, m + 1, 1).getTime() > today;
    const head = el('div', 'ch-cal-head');
    head.append(back, el('strong', '', month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), on);
    const grid = el('div', 'ch-cal-grid');
    for (const d of 'SMTWTFS') grid.append(el('span', 'ch-cal-week', d));
    for (let i = 0; i < new Date(y, m, 1).getDay(); i++) grid.append(el('span'));
    const marked = first !== null ? [first, first] : period === kind ? picked : [];
    for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) {
      const at = new Date(y, m, d).getTime();
      const cls = at === marked[0] || at === marked[1] ? ' ch-cal-on' : at > marked[0] && at < marked[1] ? ' ch-cal-in' : '';
      const cell = button('ch-cal-day' + cls + (played.has(at) ? ' ch-cal-has' : '') + (at === today ? ' ch-cal-today' : ''), d,
        () => choose(at));
      cell.disabled = at > today;
      grid.append(cell);
    }
    const ask = kind === 'day' ? 'Pick a date' : first === null ? 'Pick the first date' : `${dayName(first)} to … pick the second date`;
    box.replaceChildren(el('p', 'ch-cal-ask', ask), head, grid, button('ch-h-btn ch-cal-cancel', 'Cancel', () => veil.remove()));
  }
  paint();
  veil = popup(panel, box);
}

function draw(panel) {
  const list = games().filter(g => (g.mode || 'ch') === tab);
  const s = stats(list.filter(g => !g.two));
  const challenger = tab === 'ch';
  const head = el('div', 'ch-h-head');
  const glass = button('ch-h-btn ch-h-glass' + (search === null ? '' : ' ch-h-on'), '', () => {
    search = search === null ? '' : null;
    draw(panel);
    panel.querySelector('.ch-h-search')?.focus();
  });
  glass.innerHTML = GLASS;
  glass.ariaLabel = 'Search by player name';
  const ends = el('div', 'ch-h-ends');
  if (list.length) ends.append(glass);
  ends.append(button('ch-h-btn', 'Close', () => { panel.hidden = true; }));
  head.append(el('strong', '', 'History & stats'), ends);
  const tabs = el('div', 'ch-h-tabs');
  for (const [id, label] of Object.entries(TAB_NAMES)) {
    tabs.append(button('ch-h-btn ch-h-tab' + (id === tab ? ' ch-h-on' : ''), label, () => { tab = id; draw(panel); }));
  }
  const box = Object.assign(el('input', 'ch-h-search'), { type: 'search', placeholder: 'Player name', autocomplete: 'off',
    maxLength: 12, value: search ?? '', ariaLabel: 'Player name' });
  box.enterKeyHint = 'search';
  box.onkeydown = e => { if (e.key === 'Enter') box.blur(); };
  // While searching, the figures make way so the games found are in view above the keyboard.
  const searching = search !== null;
  const body = searching ? [head, box, tabs] : [head, tabs];
  if (!list.length) {
    body.push(el('p', 'ch-h-empty', `No finished ${TAB_NAMES[tab]} games yet.`));
    panel.replaceChildren(...body);
    return;
  }
  const grid = el('div', 'ch-h-grid');
  for (const [label, value] of [['Played', s.played], ['Won', s.win], ['Drawn', s.draw], ['Lost', s.loss],
    ['Win streak', s.streak], ['Best streak', s.best], ['Average moves', s.length]]) {
    const cell = el('div', 'ch-h-cell');
    cell.append(el('b', '', value), el('span', '', label));
    grid.append(cell);
  }
  if (!searching) body.push(grid);
  if (challenger && !searching) body.push(el('p', '', `Mutations: ${s.kinds.add} added · ${s.kinds.del} removed · ${s.kinds.swap} swapped`));
  if (challenger && s.common && !searching) body.push(el('p', '', `Most common: ${s.common}`));
  if (s.levels.length && !searching) {
    body.push(el('h4', '', 'By level (won · drawn · lost)'));
    for (const l of s.levels) body.push(el('p', '', `${levelName(l.level)}: ${l.win} · ${l.draw} · ${l.loss}`));
  }
  // One list, newest first, each game tagged; it can be narrowed by players and by when (DECISIONS.md 108, 109).
  const chip = (label, on, tap) => button('ch-h-btn ch-h-chip' + (on ? ' ch-h-on' : ''), label, tap);
  const players = el('div', 'ch-h-filter ch-h-three ch-h-players');
  for (const [id, label] of [['all', 'All games'], ['one', 'Single Player'], ['two', 'Two Players']]) {
    players.append(chip(label, id === who, () => { who = id; draw(panel); }));
  }
  const times = el('div', 'ch-h-filter ch-h-three');
  const played = new Set(list.filter(g => who === 'all' || (who === 'two') === !!g.two).map(g => dayStart(g.at)));
  const one = period === 'day' ? dayName(picked[0]) : 'One date';
  // Within a year the third-width button shows day and month only, so the two dates fit.
  const brief = at => picked[1] - picked[0] < 364 * 864e5
    ? new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : dayName(at);
  const both = period === 'range' ? `${brief(picked[0])} – ${brief(picked[1])}` : 'Two dates';
  times.append(chip('All time', period === 'all', () => { period = 'all'; draw(panel); }),
    chip(one, period === 'day', () => calendar(panel, 'day', played)),
    chip(both, period === 'range', () => calendar(panel, 'range', played)));
  body.push(players, times);
  const results = el('div', 'ch-h-list');
  body.push(results);
  const byDate = period !== 'all';
  const from = byDate ? picked[0] : 0;
  const to = byDate ? nextDay(picked[1]) : Infinity;
  const matching = [...list].reverse().filter(g => (who === 'all' || (who === 'two') === !!g.two) && g.at >= from && g.at < to);
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const pair = (cls, ...parts) => { const d = el('div', cls); d.append(...parts); return d; };
  const card = g => {
    const row = el('div', 'ch-h-game');
    row.dataset.at = g.at;
    const when = new Date(g.at).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    // Colours sit beside the typed names (DECISIONS.md 111). A side not named by the result or the reason
    // follows the reason, so both players stay on the card.
    let title = g.title, why = g.reason;
    if (g.two && g.names) {
      const colour = c => c === 'w' ? 'White' : 'Black';
      const full = c => g.names[c] === colour(c) ? g.names[c] : `${g.names[c]} (${colour(c)})`;
      const named = ['w', 'b'].some(c => g.names[c] !== colour(c));
      if (g.winner) {
        const loser = g.winner === 'w' ? 'b' : 'w';
        title = `${full(g.winner)} wins`;
        if (why === `${g.names[loser]} resigned`) why = `${full(loser)} resigned`;
        else if (named) why = `${why} against ${full(loser)}`;
      } else if (named) why = `${why}, ${full('w')} vs ${full('b')}`;
    }
    const result = g.two ? el('b', 'ch-h-draw', title)
      : el('b', 'ch-h-' + g.result, { win: 'Won', draw: 'Draw', loss: 'Lost' }[g.result]);
    const reason = el('span', 'ch-h-reason', why);
    const lead = g.two ? result : pair('ch-h-lead', result, reason);
    row.append(pair('ch-h-top', lead, el('span', 'ch-h-when', when)));
    const facts = el('div', 'ch-h-facts');
    if (g.two) facts.append(reason);
    for (const fact of [
      ...(g.two ? [] : [g.player || 'Slayer', levelName(g.level), g.color === 'w' ? 'White' : 'Black']),
      count(g.moves, 'move'),
      ...(challenger ? [count(g.events.length, 'mutation')] : []),
    ]) facts.append(el('span', '', fact));
    row.append(facts);
    if (!g.two) {
      const notes = [g.assist === null ? '' : `Engine played your side (${levelName(g.assist)})`, g.counted ? '' : 'Not counted'];
      if (notes.some(Boolean)) row.append(el('div', 'ch-h-note', notes.filter(Boolean).join(' · ')));
    }
    if (!g.two && isCode(g.seed)) {
      const code = pair('ch-h-code', el('span', '', 'Code'), el('b', '', shown(g.seed)));
      const copy = button('ch-h-btn ch-h-act', 'Copy', async () => {
        copy.textContent = await copyText(shown(g.seed)) ? 'Copied' : 'Not copied';
        setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
      });
      const again = button('ch-h-btn ch-h-act', 'Play this code', () => {
        panel.hidden = true;
        window.pdPlayCode(g);
      });
      if (window.pdSavedGame(challenger ? 'ch' : 'pd')) { // one unfinished game per mode (DECISIONS.md 89)
        again.disabled = true;
        again.textContent = 'Finish your current game first';
      }
      row.append(code, pair('ch-h-pair', copy, again));
    }
    const tags = el('div', 'ch-h-tags');
    tags.append(el('span', 'ch-h-tag' + (g.two ? ' ch-h-tag2' : ''), g.two ? 'Two Players' : 'Single Player'));
    if (g.retry) {
      // A tap on the tag goes to the game this one was retried from, if it is still kept.
      if (list.some(o => o.at === g.retry.of)) tags.append(button('ch-h-tag ch-h-retried', 'Retried ›', () => showGame(panel, g.retry.of)));
      else tags.append(el('span', 'ch-h-tag ch-h-gone', 'Retried · original removed'));
    }
    const foot = pair('ch-h-pair ch-h-foot', tags);
    if (Array.isArray(g.plies) && g.plies.length && (challenger || g.start)) {
      foot.append(button('ch-h-btn ch-h-act', 'Replay', () => { panel.hidden = true; window.pdReplayGame(g); }));
    }
    row.append(foot);
    return row;
  };
  const fill = () => {
    const wanted = (search || '').trim().toLocaleLowerCase();
    const found = wanted ? matching.filter(g => namesOf(g).some(n => n.toLocaleLowerCase().includes(wanted))) : matching;
    results.replaceChildren(...(found.length ? found.map(card) : [el('p', 'ch-h-empty', 'No games match these choices.')]));
  };
  box.oninput = () => { search = box.value; fill(); }; // only the list is redrawn, so the keyboard stays
  fill();
  const clear = button('ch-h-btn ch-h-clear', 'Clear history', () => confirmDelete(panel, TAB_NAMES[tab], () => {
    try { // only the games of the mode shown
      const rest = games().filter(g => (g.mode || 'ch') !== tab);
      if (rest.length) localStorage.setItem(KEY, JSON.stringify(rest)); else localStorage.removeItem(KEY);
    } catch (error) { /* storage unavailable */ }
    draw(panel);
  }));
  body.push(clear);
  panel.replaceChildren(...body);
}

function showGame(panel, at) {
  who = 'all';
  period = 'all';
  search = null;
  draw(panel);
  const row = panel.querySelector(`.ch-h-game[data-at="${at}"]`);
  row?.scrollIntoView({ block: 'center' });
  row?.classList.add('ch-h-found');
}

addEventListener('DOMContentLoaded', () => {
  const pick = document.querySelector('#setup-overlay .ch-pick');
  if (!pick) return;
  const css = el('style');
  css.textContent = `
    .ch-h-open{display:block;width:100%;margin-top:.7rem}
    .ch-h-btn{font:inherit;color:inherit;font-size:.85rem;padding:.5rem .9rem;border-radius:12px;cursor:pointer;
      border:2px solid rgba(245,166,35,.45);background:rgba(255,255,255,.06);-webkit-tap-highlight-color:transparent}
    #ch-history{position:fixed;inset:0;z-index:2000;overflow-y:auto;background:#1b1430;color:#fff;font-size:.85rem;
      padding:calc(1rem + env(safe-area-inset-top,0px)) 1rem calc(1rem + env(safe-area-inset-bottom,0px))}
    #ch-history[hidden]{display:none}
    #ch-history>*{max-width:32rem;margin-left:auto;margin-right:auto}
    #ch-history p{margin-top:.5rem;margin-bottom:.5rem}
    #ch-history h4{margin-top:1rem;margin-bottom:.4rem;color:#f5c542}
    .ch-h-head{display:flex;justify-content:space-between;align-items:center;font-size:1.1rem}
    .ch-h-ends,.ch-h-tags{display:flex;gap:.4rem;align-items:center;flex-wrap:wrap}
    #ch-history .ch-h-glass{display:flex;align-items:center;padding:.5rem .65rem}
    #ch-history input.ch-h-search{display:block;width:100%;box-sizing:border-box;margin-top:.6rem;font:inherit;font-size:16px;color:#fff;
      background:rgba(255,255,255,.08);border:2px solid rgba(245,166,35,.45);border-radius:22px;padding:.55rem 1rem;animation:ch-h-open .25s ease}
    @keyframes ch-h-open{from{width:2.6rem;opacity:0}}
    #ch-history .ch-h-foot>button{align-self:center}
    #ch-history button.ch-h-retried{cursor:pointer;font:inherit;font-size:.75rem;color:#1b1430;background:#f5c542;border:1px solid #f5c542;padding:.3rem .7rem}
    #ch-history .ch-h-gone{opacity:.6}
    #ch-history .ch-h-found{animation:ch-h-flash 2s ease}
    @keyframes ch-h-flash{0%,60%{box-shadow:0 0 0 3px #f5c542}100%{box-shadow:0 0 0 3px transparent}}
    .ch-h-filter{display:grid;gap:.4rem;margin-top:.4rem}
    .ch-h-three{grid-template-columns:repeat(3,1fr)}#ch-history .ch-h-players{margin-top:.9rem}
    #ch-history .ch-h-chip{opacity:.6;padding:.45rem .2rem;font-size:.8rem}#ch-history .ch-h-filter .ch-h-on{opacity:1}
    .ch-h-filter+.ch-h-game,.ch-h-filter+.ch-h-empty{margin-top:.9rem}
    #ch-pop.ch-pop-high{align-items:flex-start;padding-top:calc(12vh + env(safe-area-inset-top,0px))}
    #ch-history .ch-del-text{margin:0 0 .6rem;text-align:center}
    .ch-del-word{width:100%;box-sizing:border-box;font:inherit;font-size:1rem;color:inherit;text-align:center;padding:.6rem;
      border-radius:12px;border:2px solid rgba(255,255,255,.25);background:rgba(0,0,0,.3);user-select:text;-webkit-user-select:text}
    #ch-history .ch-del-go:not(:disabled){border-color:#ff6b78;background:rgba(255,107,120,.22)}
    .ch-h-empty{text-align:center;opacity:.75}
    .ch-h-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:.4rem;margin-top:.8rem}
    .ch-h-cell{display:flex;flex-direction:column;align-items:center;text-align:center;padding:.5rem .2rem;
      border-radius:10px;background:rgba(255,255,255,.07);font-size:.7rem}
    .ch-h-cell b{font-size:1.2rem}
    .ch-h-game{padding:.75rem;margin-bottom:.6rem;border-radius:14px;background:rgba(255,255,255,.05);
      border:1px solid rgba(255,255,255,.09);line-height:1.4}
    .ch-h-top{display:flex;justify-content:space-between;align-items:baseline;gap:.6rem}
    .ch-h-top b{font-size:1.05rem;min-width:0;overflow-wrap:anywhere}
    .ch-h-when{flex:none;font-size:.72rem;opacity:.65}
    .ch-h-reason{opacity:.85}
    .ch-h-lead{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:.5rem;min-width:0}
    .ch-h-facts{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem;margin-top:.35rem}
    .ch-h-facts span:not(.ch-h-reason){font-size:.72rem;padding:.15rem .55rem;border-radius:8px;background:rgba(255,255,255,.08)}
    .ch-h-note{margin-top:.35rem;font-size:.75rem;opacity:.7}
    .ch-h-code{display:flex;justify-content:center;align-items:baseline;gap:.5rem;margin-top:.6rem;padding:.4rem;
      border-radius:10px;background:rgba(0,0,0,.25)}
    .ch-h-code b{letter-spacing:.08em;font-size:.95rem}
    .ch-h-pair{display:grid;grid-template-columns:1fr 1fr;gap:.5rem;margin-top:.5rem}
    .ch-h-foot{padding-top:.6rem;margin-top:.6rem;border-top:1px solid rgba(255,255,255,.09)}
    #ch-history .ch-h-act{padding:.45rem .5rem;font-size:.82rem}
    .ch-h-tag{display:flex;align-items:center;justify-content:center;font-size:.82rem;padding:.45rem .5rem;border-radius:12px;
      border:2px solid rgba(122,162,255,.5);background:rgba(122,162,255,.18);color:#b9ccff}
    .ch-h-tag2{border-color:rgba(245,166,35,.6);background:rgba(245,166,35,.18);color:#ffd48a}
    #ch-history .ch-h-btn:disabled{opacity:.55}
    #ch-pop{position:fixed;inset:0;max-width:none;z-index:1;display:flex;align-items:center;justify-content:center;
      padding:1rem;background:rgba(8,5,18,.75)}
    .ch-cal-box{width:100%;max-width:20rem;max-height:100%;overflow-y:auto;padding:.9rem;border-radius:18px;
      background:#241b42;border:2px solid rgba(245,166,35,.45)}
    #ch-history .ch-cal-ask{margin:0 0 .6rem;text-align:center;color:#f5c542;font-weight:600}
    .ch-cal-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:.5rem}
    #ch-history .ch-cal-turn{min-width:2.6rem;font-size:1.2rem;line-height:1;padding:.35rem}
    .ch-cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:.2rem;text-align:center}
    .ch-cal-week{font-size:.7rem;opacity:.55}
    .ch-cal-day{position:relative;aspect-ratio:1;font:inherit;color:inherit;padding:0;border:2px solid transparent;
      border-radius:10px;background:none;-webkit-tap-highlight-color:transparent}
    .ch-cal-day:disabled{opacity:.25}
    .ch-cal-today{border-color:rgba(255,255,255,.4)}
    .ch-cal-has{background:rgba(61,220,132,.28);border-color:#3ddc84;font-weight:700}
    .ch-cal-in{background:rgba(245,166,35,.22)}
    .ch-cal-on{background:#f5a623;color:#1b1430;font-weight:700}
    #ch-history .ch-cal-cancel{display:block;margin:.7rem auto 0}
    .ch-h-tabs{display:flex;gap:.5rem;margin-top:.8rem}
    #ch-history .ch-h-tab{flex:1;opacity:.6}
    #ch-history .ch-h-on{opacity:1;border-color:#f5a623;background:rgba(245,166,35,.16)}
    .ch-h-win{color:#3ddc84}.ch-h-loss{color:#ff6b78}.ch-h-draw{color:#f5c542}
    #ch-history .ch-h-clear{display:block;margin-top:1rem}`;
  document.head.append(css);
  const panel = el('div');
  panel.id = 'ch-history';
  panel.hidden = true;
  document.body.append(panel);
  pick.append(button('ch-h-btn ch-h-open', 'History & stats', () => { tab = games().at(-1)?.mode || 'ch'; draw(panel); panel.hidden = false; })); // opens on the mode played last
});
