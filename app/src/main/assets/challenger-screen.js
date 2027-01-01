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
    #board [data-sq].ch-lit:nth-child(8n)::after{right:4px}
    #board [data-sq].ch-lit:nth-child(n+57)::after{bottom:4px}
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

  // Warning and mutation sounds (DECISIONS.md 67): own tunes in the wave of the chosen sound style, silent when muted.
  const WAVES = ['sine', 'square', 'sine', 'triangle', 'sine', 'sine', 'triangle', 'sawtooth']; // the page's styles in order
  const TUNES = { // [from Hz, to Hz, start s, length s]
    warn: [[880, 880, 0, .12], [880, 880, .2, .12]], del: [[520, 110, 0, .5]], add: [[330, 990, 0, .45]],
    swap: [[440, 660, 0, .2], [660, 440, .22, .2]],
  };
  window.pdSound = sound; // Two Players plays the same tunes
  function sound(kind) {
    if (!soundOn) return;
    try {
      const ctx = getAudioCtx(), type = WAVES[activeSoundStyle] || 'sine';
      const level = type === 'square' || type === 'sawtooth' ? .1 : .2;
      for (const [from, to, at, length] of TUNES[kind]) {
        const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime + at;
        osc.type = type;
        osc.frequency.setValueAtTime(from, t);
        osc.frequency.exponentialRampToValueAtTime(to, t + length);
        gain.gain.setValueAtTime(level, t);
        gain.gain.exponentialRampToValueAtTime(.001, t + length);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + length);
      }
    } catch (e) { /* no audio device: the game goes on */ }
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
  // Two Players passes its own board and pieces, so both modes move alike.
  window.pdAnimate = animate;
  function animate(marks, sqOf = squareEl, piece = makePiece, pick = '.piece') {
    const done = new Set();
    for (const m of marks) {
      const sq = sqOf(m.sq);
      if (!sq || done.has(m.sq)) continue;
      const kind = kindOf(m);
      if (kind === 'del') {
        const ghost = piece(m.from);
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
        sq.querySelector(pick)?.animate([
          { transform: 'translateY(-90%) scale(2)', opacity: 0, offset: 0 },
          { transform: 'translateY(0) scale(1)', opacity: 1, offset: .55, easing: 'ease-in' },
          { transform: 'translateY(0) scale(1.15)', offset: .7 },
          { transform: 'translateY(0) scale(1)', opacity: 1, offset: 1 },
        ], { duration: T });
      } else {
        const mate = marks.find(o => o !== m && o.from === m.to && o.to === m.from);
        const mine = sq.querySelector(pick);
        if (mate && sqOf(mate.sq) && mine) {
          const other = sqOf(mate.sq), theirs = other.querySelector(pick);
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
    const known = history === moveHistory ? steps.get(idx) : null;
    const from = viewIndex === -1 ? snapCount() : viewIndex;
    // A mutation is one replay step both ways (DECISIONS.md 62, 66): its first snapshot jumps on in the direction of
    // the step and both sides animate together. Moving back, the marks are turned round.
    const mutation = !!(known && known.first);
    const back = mutation && idx < from;
    const target = !mutation ? idx : back ? idx - 1 : idx + 1;
    const out = pageShowSnapshot.call(this, target, ...args);
    clearLit();
    lit = {};
    if (!mutation) return out;
    const second = steps.get(idx + 1);
    let marks = known.marks.concat(second ? second.marks : []);
    if (back) marks = marks.map(m => ({ sq: m.sq, from: m.to, to: m.from }));
    lit = litOf(marks);
    light();
    animate(marks);
    sound(kindOf(marks[0]));
    note(known.text, 1500);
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
      sound('warn');
      const panel = document.getElementById('status-text').closest('.panel-card');
      panel.classList.remove('ch-pulse');
      void panel.offsetWidth;
      panel.classList.add('ch-pulse');
      return;
    }
    if (detail.type === 'wait') { note('⚡ Mutation waits one more move'); return; }
    const { kind, types } = detail.event;
    const names = types.map(t => NAMES[t.toLowerCase()] || t);
    const short = kind === 'add' ? `+ ${names[0]}` : kind === 'del' ? `− ${names[0]}` : names.join(' ⇄ ');
    const text = '⚡ ' + (kind === 'add' ? `Added: ${names[0]}` : kind === 'del' ? `Removed: ${names[0]}`
      : `Swapped: ${names.join(' and ')}`);
    if (detail.type === 'restore') { // a resumed game: the lines and replay marks only
      steps.set(detail.snap, { marks: detail.marks[0], text, first: true });
      steps.set(detail.snap + 1, { marks: detail.marks[1], text, first: false });
      lines.push({ at: moveHistory.length, text: short, kind, names });
      return;
    }
    steps.set(detail.snap, { marks: detail.marks, text, first: detail.type === 'side' });
    if (detail.type === 'side') {
      note(text, 2 * 1500); // the large caption stays for both steps
      lit = litOf(detail.marks);
      light();
      animate(detail.marks);
      sound(detail.event.kind);
      return;
    }
    lines.push({ at: moveHistory.length, text: short, kind, names });
    window.updateMoveList();
    lit = litOf(detail.marks);
    light();
    animate(detail.marks);
    setTimeout(() => { lit = {}; if (viewIndex === -1) window.renderBoard(); }, 3500);
  });

  // Back to the live position the light of a replayed mutation goes out (DECISIONS.md 53, 62).
  const pageReturnToLive = window.returnToLive;
  window.returnToLive = function (...args) {
    lit = {};
    const out = pageReturnToLive.apply(this, args);
    clearLit();
    return out;
  };

  // Share card (DECISIONS.md 60): the final position and a summary of the game's mutations.
  const share = document.createElement('style');
  share.textContent = `#share-mut{display:flex;flex-direction:column;gap:2px;padding:.45rem .6rem;border-radius:.6rem;
    background:rgba(255,255,255,.05);border:1px solid rgba(245,197,66,.35)}
    .ch-mut-head{font-weight:700;font-size:.8rem;color:#f5c542;text-align:center}
    .ch-mut-list{font-size:.7rem;color:#c8c8dc;text-align:center}`;
  document.head.appendChild(share);
  const START_LABEL = 'THE GAME STARTED IN THIS UNBELIEVABLE POSITION';
  const LETTER = { pawn: 'P', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
  function mutationChips() { // the mutations as piece letters, for the share card's tiles (DECISIONS.md 70)
    const own = history === moveHistory ? lines.filter(l => l.kind) : [];
    return own.map(l => ({ kind: l.kind, types: l.names.map(n => LETTER[String(n).toLowerCase()] || 'P') }));
  }
  function mutationLines() {
    const own = history === moveHistory ? lines.filter(l => l.kind) : [];
    if (!own.length) return ['⚡ No mutations this game'];
    const n = own.length, count = k => own.filter(l => l.kind === k).length;
    const parts = [['added', 'add'], ['removed', 'del'], ['swapped', 'swap']]
      .map(([w, k]) => [count(k), w]).filter(([c]) => c).map(([c, w]) => `${c} ${w}`);
    const out = [`⚡ ${n} mutation${n === 1 ? '' : 's'}: ${parts.join(' · ')}`];
    const items = own.map(l => l.kind === 'add' ? `Added ${l.names[0]}` : l.kind === 'del' ? `Removed ${l.names[0]}`
      : `Swapped ${l.names.join(' and ')}`);
    let line = '', used = 0;
    for (const it of items) {
      if (out.length > 4) break;
      if (line && (line + ' · ' + it).length > 56) { out.push(line); line = ''; if (out.length > 4) break; }
      line = line ? line + ' · ' + it : it;
      used++;
    }
    if (out.length <= 4 && line) out.push(line);
    if (used < items.length) out[out.length - 1] += ` · +${items.length - used} more`;
    return out;
  }
  const pageCapture = window.captureShareData;
  window.captureShareData = function (...args) {
    const out = pageCapture.apply(this, args);
    if (window.chMode && _shareData) {
      _shareData.startBoard = customBoard.map(p => p ? { color: p.color, type: p.type } : null);
      _shareData.boardLabel = '';
      _shareData.mutLines = mutationLines();
      _shareData.mutChips = mutationChips();
      const seed = window.pdGameSeed && window.pdGameSeed();
      _shareData.code = /^[A-Z0-9]{8}$/.test(seed || '') ? seed.slice(0, 4) + '-' + seed.slice(4) : null; // DECISIONS.md 73
    }
    if (window.cmMode && _shareData) { // Champion: the start position is the same every game, so the card shows the final one (84)
      _shareData.startBoard = customBoard.map(p => p ? { color: p.color, type: p.type } : null);
      _shareData.boardLabel = 'THE FINAL POSITION';
    } else if (!window.chMode && _shareData) { // Pet Dragon: the game code goes into the line above the board (DECISIONS.md 78)
      const seed = window.pdGameSeed && window.pdGameSeed();
      if (/^[A-Z0-9]{8}$/.test(seed || '')) _shareData.boardLabel = `${START_LABEL} · CODE ${seed.slice(0, 4)}-${seed.slice(4)}`;
    }
    return out;
  };
  const pageShowShare = window.showShareCard;
  window.showShareCard = function (...args) {
    const out = pageShowShare.apply(this, args);
    const label = document.querySelector('#share-modal .share-board-label');
    const d = _shareData;
    let box = document.getElementById('share-mut');
    if (!d || !d.mutLines) {
      if (label) label.textContent = d && d.boardLabel !== undefined ? d.boardLabel : START_LABEL;
      if (box) box.remove();
      return out;
    }
    if (label) label.textContent = d.boardLabel;
    if (!box) { box = document.createElement('div'); box.id = 'share-mut'; document.getElementById('share-stat-row').after(box); }
    box.replaceChildren(...d.mutLines.map((t, i) => {
      const p = document.createElement('div');
      p.className = i ? 'ch-mut-list' : 'ch-mut-head';
      p.textContent = t;
      return p;
    }));
    return out;
  };
})();
