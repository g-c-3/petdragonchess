// Challenger signals on the game screen (DECISIONS.md 52). Challenger page only.
(() => {
  const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
  const css = document.createElement('style');
  css.textContent = `
    #ch-note{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:50;box-sizing:border-box;
      max-width:92%;width:max-content;padding:.7rem 1.2rem;border-radius:999px;background:rgba(27,20,48,.9);color:#fff;
      border:2px solid #f5c542;font-weight:700;font-size:1.15rem;text-align:center;pointer-events:none;
      box-shadow:0 4px 18px rgba(0,0,0,.5);opacity:0;visibility:hidden;
      transition:opacity .5s ease-in-out,visibility 0s linear .5s}
    #ch-note.ch-show{opacity:1;visibility:visible;transition:opacity .45s ease-in-out,visibility 0s}
    #board [data-sq].ch-lit::after{content:"";position:absolute;inset:0;box-sizing:border-box;border:4px solid #f5c542;z-index:3;pointer-events:none}
    #board [data-sq].ch-lit-del::after{border-color:#ff4d5e}
    #board [data-sq].ch-lit-add::after{border-color:#3ddc84;box-shadow:inset 0 0 .9rem #3ddc84}
    .ch-line .move-san,.ch-line .move-num{color:#f5c542;font-size:.8rem}
    .ch-pulse{animation:ch-pulse .8s ease-in-out 3}
    @keyframes ch-pulse{50%{box-shadow:0 0 0 4px #f5c542}}`;
  document.head.appendChild(css);

  let history = null, lines = [], timer = 0, steps = new Map();
  // The caption fades in (.45 s), holds for ms, and fades out (.5 s).
  function note(text, ms = 2250) {
    let el = document.getElementById('ch-note');
    if (!el) { el = document.createElement('div'); el.id = 'ch-note'; const board = document.getElementById('board');
      board.parentElement.style.position = 'relative';
      board.parentElement.appendChild(el);
    }
    el.textContent = text;
    void el.offsetWidth; // a new element starts from the faded state
    el.classList.add('ch-show');
    clearTimeout(timer);
    timer = setTimeout(() => { el.classList.remove('ch-show'); }, ms);
  }

  // The page redraws the board on every move and tap, so the light is put back.
  let lit = {}; // square -> del, add or swap
  const kindOf = m => !m.to ? 'del' : !m.from ? 'add' : 'swap';
  const litOf = marks => Object.fromEntries(marks.map(m => [m.sq, kindOf(m)]));
  function light() {
    for (const [sq, kind] of Object.entries(lit)) {
      document.querySelector(`#board [data-sq="${sq}"]`)?.classList.add('ch-lit', 'ch-lit-' + kind);
    }
  }

  // Mutation animation on the changed squares (DECISIONS.md 54, 57): removed pieces shake and shrink,
  // added pieces drop in, swapped pieces glide to each other's square.
  const T = 1400;
  const squareEl = sq => document.querySelector(`#board [data-sq="${sq}"]`);
  function makePiece(code) {
    const el = document.createElement('div');
    el.className = 'piece piece-' + code[0];
    if (_cdashIsSvgShape(_cdashActiveShape)) el.innerHTML = _cdashPieceSvg(code[0], code[1], _cdashActiveShape) || '';
    else el.textContent = PIECES[code[0] + code[1].toUpperCase()];
    return el;
  }
  function animate(marks) {
    const done = new Set();
    for (const m of marks) {
      const sq = squareEl(m.sq);
      if (!sq || done.has(m.sq)) continue;
      const kind = kindOf(m);
      if (kind === 'del') {
        const ghost = makePiece(m.from);
        ghost.style.zIndex = 4;
        sq.appendChild(ghost);
        const out = ghost.animate([
          { transform: 'translateX(0) scale(1)', opacity: 1, offset: 0 },
          { transform: 'translateX(-7%) scale(1)', offset: .08 }, { transform: 'translateX(7%) scale(1)', offset: .16 },
          { transform: 'translateX(-7%) scale(1)', offset: .24 }, { transform: 'translateX(7%) scale(1)', offset: .32 },
          { transform: 'translateX(0) scale(1)', opacity: 1, offset: .4 },
          { transform: 'translateX(0) scale(0)', opacity: 0, offset: 1 },
        ], { duration: T, easing: 'ease-in', fill: 'forwards' });
        out.onfinish = () => ghost.remove();
      } else if (kind === 'add') {
        sq.querySelector('.piece')?.animate([
          { transform: 'translateY(-90%) scale(2)', opacity: 0, offset: 0 },
          { transform: 'translateY(0) scale(1)', opacity: 1, offset: .55, easing: 'ease-in' },
          { transform: 'translateY(0) scale(1.15)', offset: .7 },
          { transform: 'translateY(0) scale(1)', opacity: 1, offset: 1 },
        ], { duration: T });
      } else {
        const mate = marks.find(o => o !== m && o.from === m.to && o.to === m.from);
        const mine = sq.querySelector('.piece');
        if (mate && squareEl(mate.sq) && mine) {
          const other = squareEl(mate.sq), theirs = other.querySelector('.piece');
          const a = sq.getBoundingClientRect(), b = other.getBoundingClientRect();
          const glide = (el, dx, dy) => {
            el.style.zIndex = 6;
            el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }],
              { duration: T * .9, easing: 'ease-in-out' });
          };
          glide(mine, b.left - a.left, b.top - a.top);
          if (theirs) glide(theirs, a.left - b.left, a.top - b.top);
          done.add(mate.sq);
        } else {
          mine?.animate([{ transform: 'scale(1.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: T * .6 });
        }
      }
    }
  }
  const pageRenderBoard = window.renderBoard;
  window.renderBoard = function (...args) {
    const out = pageRenderBoard.apply(this, args);
    light();
    return out;
  };

  // Replay: a mutation snapshot plays its animation again, and the autoplay waits for it (DECISIONS.md 59).
  const clearLit = () => document.querySelectorAll('#board .ch-lit').forEach(e =>
    e.classList.remove('ch-lit', 'ch-lit-del', 'ch-lit-add', 'ch-lit-swap'));
  function tick() { // the page's own autoplay step
    const next = viewIndex + 1;
    if (next > snapCount()) { stopPlay(); returnToLive(); return; }
    if (next === snapCount()) { showSnapshot(next); stopPlay(); returnToLive(); return; }
    showSnapshot(next);
  }
  const pageShowSnapshot = window.showSnapshot;
  window.showSnapshot = function (idx, ...args) {
    const out = pageShowSnapshot.call(this, idx, ...args);
    clearLit();
    lit = {};
    const step = history === moveHistory ? steps.get(idx) : null;
    if (!step) return out;
    lit = litOf(step.marks);
    light();
    animate(step.marks);
    note(step.text, 3000);
    if (isPlaying) {
      clearInterval(playTimer);
      playTimer = setTimeout(() => { playTimer = setInterval(tick, PLAY_INTERVAL); tick(); }, 1500);
    }
    return out;
  };

  const pageUpdateMoveList = window.updateMoveList;
  window.updateMoveList = function (...args) {
    const out = pageUpdateMoveList.apply(this, args);
    if (history !== moveHistory) return out;
    const list = document.getElementById('move-list');
    const pairs = [...list.querySelectorAll('.move-pair')];
    for (const l of lines) {
      const line = document.createElement('div');
      line.className = 'move-pair ch-line';
      for (const [cls, text] of [['move-num', '⚡'], ['move-san', l.text], ['move-san', l.text]]) {
        line.appendChild(Object.assign(document.createElement('span'), { className: cls, textContent: text }));
      }
      list.insertBefore(line, pairs[Math.ceil(l.at / 2)] || null);
    }
    list.scrollTop = list.scrollHeight;
    return out;
  };

  addEventListener('challenger', ({ detail }) => {
    if (history !== moveHistory) { history = moveHistory; lines = []; steps = new Map(); }
    if (detail.type === 'warn') {
      note('⚡ Mutation after next move');
      const panel = document.getElementById('status-text').closest('.panel-card');
      panel.classList.remove('ch-pulse');
      void panel.offsetWidth;
      panel.classList.add('ch-pulse');
      return;
    }
    const { kind, types } = detail.event;
    const names = types.map(t => NAMES[t.toLowerCase()] || t);
    const short = kind === 'add' ? `+ ${names[0]}` : kind === 'del' ? `− ${names[0]}` : names.join(' ⇄ ');
    const text = '⚡ ' + (kind === 'add' ? `Added: ${names[0]}` : kind === 'del' ? `Removed: ${names[0]}`
      : `Swapped: ${names.join(' and ')}`);
    steps.set(detail.snap, { marks: detail.marks, text });
    if (detail.type === 'side') {
      note(text, 2 * 1500); // the large caption stays for both steps
      lit = litOf(detail.marks);
      light();
      animate(detail.marks);
      return;
    }
    lines.push({ at: moveHistory.length, text: short });
    window.updateMoveList();
    lit = litOf(detail.marks);
    light();
    animate(detail.marks);
    setTimeout(() => { lit = {}; if (viewIndex === -1) window.renderBoard(); }, 3500);
  });
})();
