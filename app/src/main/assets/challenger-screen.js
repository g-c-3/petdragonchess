// Challenger signals on the game screen (DECISIONS.md 52). Challenger page only.
(() => {
  const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
  const css = document.createElement('style');
  css.textContent = `
    #ch-note{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:50;box-sizing:border-box;
      max-width:92%;width:max-content;padding:.5rem .9rem;border-radius:999px;background:rgba(27,20,48,.88);color:#fff;
      border:1px solid #f5c542;font-weight:700;font-size:.85rem;text-align:center;pointer-events:none;
      animation:ch-in .25s ease-out}
    #ch-note[hidden]{display:none}
    @keyframes ch-in{from{opacity:0}}
    #board [data-sq].ch-lit::after{content:"";position:absolute;inset:0;box-sizing:border-box;border:4px solid #f5c542;z-index:3;pointer-events:none}
    .ch-line .move-san,.ch-line .move-num{color:#f5c542;font-size:.8rem}
    .ch-pulse{animation:ch-pulse .8s ease-in-out 3}
    @keyframes ch-pulse{50%{box-shadow:0 0 0 4px #f5c542}}`;
  document.head.appendChild(css);

  let history = null, lines = [], timer = 0;
  function note(text) {
    let el = document.getElementById('ch-note');
    if (!el) { el = document.createElement('div'); el.id = 'ch-note'; const board = document.getElementById('board');
      board.parentElement.style.position = 'relative';
      board.parentElement.appendChild(el);
    }
    el.textContent = text;
    el.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  // The page redraws the board on every move and tap, so the light is put back.
  let lit = [];
  function light() {
    for (const sq of lit) document.querySelector(`#board [data-sq="${sq}"]`)?.classList.add('ch-lit');
  }
  const pageRenderBoard = window.renderBoard;
  window.renderBoard = function (...args) {
    const out = pageRenderBoard.apply(this, args);
    light();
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
    if (history !== moveHistory) { history = moveHistory; lines = []; }
    if (detail.type === 'warn') {
      note('⚡ Mutation after next move');
      const panel = document.getElementById('status-text').closest('.panel-card');
      panel.classList.remove('ch-pulse');
      void panel.offsetWidth;
      panel.classList.add('ch-pulse');
      return;
    }
    if (detail.type === 'side') { lit = detail.changed; light(); return; }
    const { kind, types } = detail.event;
    const names = types.map(t => NAMES[t.toLowerCase()] || t);
    const short = kind === 'add' ? `+ ${names[0]}` : kind === 'del' ? `− ${names[0]}` : names.join(' ⇄ ');
    const text = '⚡ ' + (kind === 'add' ? `Added: ${names[0]}` : kind === 'del' ? `Removed: ${names[0]}`
      : `Swapped: ${names.join(' and ')}`);
    note(text);
    lines.push({ at: moveHistory.length, text: short });
    window.updateMoveList();
    lit = detail.changed;
    light();
    setTimeout(() => { lit = []; window.renderBoard(); }, 3500);
  });
})();
