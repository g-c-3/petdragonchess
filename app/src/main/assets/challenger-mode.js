// Home screen (three rounds), the information screen, and the engine's name on the board (DECISIONS.md 54, 90).
// A card only changes the choice; the engine is swapped when Start Game is tapped. No page is loaded.
(() => {
  const root = document.documentElement;
  const css = document.createElement('style');
  css.textContent = `
    .ch-card,.ch-chosen button,.pd-round{-webkit-tap-highlight-color:transparent}
    .ch-pick,.setup-modal:not(.ch-picking)>.setup-step,.ch-chosen,#pd-info{animation:ch-fade .35s ease}
    @keyframes ch-fade{from{opacity:0}}
    @media (prefers-reduced-motion:reduce){.ch-pick,.setup-modal>.setup-step,.ch-chosen,#pd-info{animation:none!important}}
    #setup-overlay .setup-modal:not(.ch-ready){visibility:hidden}
    .setup-modal.ch-picking>:not(.ch-pick){display:none!important}
    .setup-modal:not(.ch-picking)>.ch-pick{display:none}
    #setup-overlay.pd-home,#pd-info{background:radial-gradient(120% 60% at 50% 0%,#3a2766 0%,#171233 55%,#0c0a1d 100%);color:#f6eedc}
    #setup-overlay.pd-home{backdrop-filter:none;align-items:stretch}
    #setup-overlay.pd-home .setup-modal{width:100%;max-width:none;height:100%;max-height:none;background:transparent;border:0;border-radius:0;box-shadow:none;
      padding:calc(10px + env(safe-area-inset-top,0px)) 20px calc(16px + env(safe-area-inset-bottom,0px));overflow-y:auto}
    .ch-pick{display:flex;flex-direction:column;gap:clamp(14px,2.2dvh,20px);width:100%;max-width:26rem;margin:0 auto}
    .pd-title{margin:0;text-align:center;font-family:'Playfair Display',serif;font-size:clamp(30px,10vw,40px);line-height:1.1;color:#f3cd8a}
    .pd-round{width:44px;height:44px;padding:0;border:0;border-radius:50%;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer;flex:none}
    .pd-round span{width:32px;height:32px;box-sizing:border-box;border-radius:50%;border:1px solid rgba(232,184,109,.32);display:flex;align-items:center;justify-content:center}
    .pd-round svg{width:17px;height:17px;fill:none;stroke:#cdb48a;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
    .pd-top{display:flex;margin-left:-6px}
    .ch-card{position:relative;flex:none;width:100%;min-height:clamp(128px,18.5dvh,158px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;
      font-family:'DM Sans',sans-serif;color:#f6eedc;text-align:center;cursor:pointer;border:1px solid var(--edge);border-radius:64px 64px 18px 18px;
      background:linear-gradient(180deg,var(--top),#1b1538 90%);box-shadow:0 14px 30px rgba(0,0,0,.45);transition:transform .2s ease}
    .ch-card:active{transform:scale(.98)}
    .pd-piece{font-size:clamp(38px,6dvh,50px);line-height:1.1;color:var(--edge)}
    .pd-name{font-family:'Playfair Display',serif;font-size:clamp(23px,7.4vw,28px)}
    .ch-card small{font-size:14px;color:#e6ddf0}
    .pd-live{position:absolute;top:-11px;left:50%;transform:translateX(-50%);padding:3px 14px;border-radius:12px;border:1px solid #5dff9b;background:#10241c;
      font-size:12px;line-height:16px;font-weight:700;white-space:nowrap;color:#5dff9b}
    .pd-live[hidden]{display:none}
    .ch-pick .ch-h-open{margin:0;min-height:52px;border-radius:26px;border:1px solid rgba(232,184,109,.6);background:transparent;color:#f6eedc;font-size:15px}
    .pd-hint{margin:-8px 0 0;padding:12px 16px;border-radius:4px 16px 16px 16px;background:#f3cd8a;color:#1b1538;font-weight:700;font-size:14px}
    .pd-hint[hidden]{display:none}
    .pd-locked>:not(.pd-top):not(.pd-hint){filter:blur(7px);opacity:.55;pointer-events:none}
    .pd-locked .pd-round{background:#3a2b55;box-shadow:0 0 0 6px rgba(243,205,138,.22),0 0 30px 8px rgba(243,205,138,.55)}
    #pd-info{position:fixed;inset:0;z-index:2100;overflow-y:auto;font-family:'DM Sans',sans-serif;font-size:14px;line-height:1.45;
      padding:calc(10px + env(safe-area-inset-top,0px)) 20px calc(24px + env(safe-area-inset-bottom,0px))}
    #pd-info[hidden]{display:none}
    #pd-info>*{max-width:26rem;margin-left:auto;margin-right:auto}
    .pd-head{display:flex;align-items:center;gap:10px;margin-left:-6px}
    .pd-head h2,#pd-info h3{font-family:'Playfair Display',serif;color:#f3cd8a;margin:0}
    .pd-head h2{font-size:28px}
    #pd-info section{margin-top:18px;padding-top:10px;border-top:2px solid var(--edge,#e8b86d)}
    #pd-info h3{font-size:20px;color:#f6eedc}
    #pd-info ul{margin:6px 0 0;padding-left:18px;color:#ded5ea}
    #pd-info li{margin-top:5px}
    .ch-chosen{display:flex;justify-content:space-between;align-items:center;margin:.4rem 0;font-weight:700}
    .ch-chosen button{padding:.35rem .8rem;font-size:.8rem;font-family:inherit;color:inherit;border:2px solid rgba(245,166,35,.45);background:rgba(255,255,255,.06);border-radius:14px;cursor:pointer}
    .ch-code{margin:.6rem 0 0}
    .ch-code[hidden]{display:none}
    .ch-code input{box-sizing:border-box;width:100%;font:inherit;font-size:.9rem;color:inherit;padding:.6rem .8rem;border-radius:12px;
      border:2px solid rgba(245,166,35,.45);background:rgba(255,255,255,.06);letter-spacing:.08em;text-transform:uppercase}
    .ch-code input::placeholder{letter-spacing:0;text-transform:none;opacity:.6}
    .ch-code small{display:block;min-height:1.1em;margin-top:.25rem;color:#ff6b78;font-size:.75rem}`;
  root.appendChild(css);

  // value, saved-game key, name, subtitle, piece, edge colour, top colour
  const MODES = [
    [true, 'ch', 'Challenger Round', 'The board changes as you play', '\u265E', '#ff8a6b', '#7a2e3a'],
    [false, 'pd', 'Chaos Round', 'A new starting position every game', '\u265C', '#b79bff', '#4b2f8f'],
    ['cm', 'cm', 'Champion Round', 'Classic chess, no surprises', '\u265B', '#f3cd8a', '#6d5120'],
  ];
  const READ = 'pd_info_read_v1';
  // A first install has nothing stored; someone updating with games already saved is not locked.
  const unread = () => {
    try {
      return !localStorage.getItem(READ) && !localStorage.getItem('pd_challenger_history_v1') &&
        !(window.pdSavedGame && MODES.some(m => window.pdSavedGame(m[1])));
    } catch (error) { return false; }
  };
  const INFO = [
    ['Challenger Round', '#ff8a6b', ['Starts as standard chess.',
      'Every 4 to 6 moves the board changes: pieces on both sides are added, removed or swapped.',
      'A warning appears one move before each change.',
      'The app checks that a change stays fair, and small advantages take turns between the two sides.']],
    ['Chaos Round', '#b79bff', ['One of 2,162,160 starting positions. Black mirrors White.',
      'Kings start on their usual squares. The other pieces are shuffled over the first two ranks, with bishops on opposite colours.',
      'A pawn may move two squares on its first move, even from the first rank.',
      'En passant and promotion work as usual.',
      'Castling is possible only if the king and rook start on their usual squares.']],
    ['Champion Round', '#e8b86d', ['Standard chess from the usual start, with all the usual rules.',
      'No random changes, only you against the engine.']],
    ['In every round', '#e8b86d', ['Five difficulty levels, from Easy to Hardest.',
      'One unfinished game is kept for each round.',
      'Finished games appear in History & stats, where you can replay them.',
      'Challenger and Chaos accept an optional game code of 4 to 12 letters or numbers.']],
    ['Engines', '#e8b86d', ['Stockfish plays the Challenger Round.', 'Pet Dragon, written in Rust, plays the Chaos Round.',
      'Nightwing, written in C++ by the maker of this app, plays the Champion Round.', 'All run on your phone, so you can play offline.']],
  ];
  // The same test champion-engine.js uses to pick its thread count.
  const phoneLine = () => (typeof SharedArrayBuffer !== 'undefined' && (navigator.hardwareConcurrency || 2) > 2
    ? 'Your phone supports multi-core thinking. Nightwing works on several cores at once, which gives it more thinking power.'
    : 'On your phone, Nightwing thinks and plays on a single core. On supported phones, it uses several cores.');
  const roundButton = (label, path) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'pd-round' });
    b.setAttribute('aria-label', label);
    b.innerHTML = `<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></span>`;
    return b;
  };
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text || '', type: 'button' });

  // The page names its opponent "Pet Dragon".
  function rename() {
    const to = window.chMode ? 'Stockfish' : window.cmMode ? 'Nightwing' : 'Pet Dragon';
    const name = document.getElementById('engine-name');
    if (name) name.textContent = to;
    document.querySelectorAll('.logo').forEach(logo => logo.childNodes.forEach(n => {
      for (const from of ['Pet Dragon', 'Stockfish', 'Nightwing']) {
        if (from !== to && n.textContent.includes(from)) n.textContent = n.textContent.replace(from, to);
      }
    }));
  }

  addEventListener('DOMContentLoaded', () => {
    const modal = document.querySelector('#setup-overlay .setup-modal');
    if (!modal) return;
    let challenger = false; // the choice on the cards: Challenger
    let champion = false;   // or Champion (neither: Pet Dragon)
    const codeRow = Object.assign(document.createElement('div'), { className: 'ch-code', hidden: true });
    const codeBox = Object.assign(document.createElement('input'), { type: 'text', maxLength: 14, placeholder: 'Game code (optional)',
      autocomplete: 'off', autocapitalize: 'characters', spellcheck: false });
    codeBox.setAttribute('aria-label', 'Game code');
    const codeNote = document.createElement('small');
    codeBox.oninput = () => { codeNote.textContent = ''; };
    codeRow.append(codeBox, codeNote);
    const label = el('span', '');
    const pick = el('div', 'ch-pick');
    const info = document.createElement('div');
    info.id = 'pd-info';
    info.hidden = true;
    const head = el('div', 'pd-head');
    const close = roundButton('Back', 'M15 5l-7 7 7 7');
    close.onclick = () => { info.hidden = true; };
    head.append(close, el('h2', '', 'How to play'));
    info.append(head);
    const section = (title, edge, lines) => {
      const box = el('section', '');
      box.style.setProperty('--edge', edge);
      const list = el('ul', '');
      list.append(...lines.map(line => el('li', '', line)));
      box.append(el('h3', '', title), list);
      info.append(box);
    };
    for (const part of INFO) section(...part);
    section('Your phone', '#e8b86d', [phoneLine()]);
    document.body.append(info);

    const top = el('div', 'pd-top');
    const about = roundButton('Information', 'M12 11v7M12 6.5v.5');
    top.append(about);
    const hint = el('p', 'pd-hint', 'Tap \u24D8 to read the rules before you play.');
    about.onclick = () => {
      info.hidden = false;
      info.scrollTop = 0;
      try { localStorage.setItem(READ, '1'); } catch (error) { /* not kept: asked again next time */ }
      pick.classList.remove('pd-locked');
      hint.hidden = true;
    };
    pick.append(top, hint, el('h1', 'pd-title', 'Pet Dragon Chess'));
    const badges = [];
    for (const [value, key, name, sub, glyph, edge, shade] of MODES) {
      const card = el('button', 'ch-card');
      card.style.setProperty('--edge', edge);
      card.style.setProperty('--top', shade);
      const badge = el('span', 'pd-live', '\u25CF LIVE');
      badge.hidden = true;
      badges.push([key, badge]);
      const piece = el('span', 'pd-piece', glyph + '\uFE0E');
      piece.setAttribute('aria-hidden', 'true');
      card.append(badge, piece, el('span', 'pd-name', name), el('small', '', sub));
      card.onclick = () => {
        // An unfinished game of this mode opens instead of a new one (DECISIONS.md 89).
        if (window.pdOpenGame(key)) return;
        challenger = value === true;
        champion = value === 'cm';
        codeRow.hidden = champion; // Challenger and Chaos take a game code; Champion has nothing random to repeat
        label.textContent = name;
        modal.classList.remove('ch-picking');
      };
      pick.append(card);
    }
    const chosen = el('div', 'ch-chosen');
    const back = el('button', '', '‹ Back');
    back.onclick = () => modal.classList.add('ch-picking');
    chosen.append(label, back);
    document.getElementById('setup-btn-white').closest('.setup-step').before(chosen);
    modal.appendChild(pick);
    modal.classList.add('ch-picking', 'ch-ready');
    // Full screen while the rounds are shown; LIVE marks the rounds with an unfinished game.
    const overlay = document.getElementById('setup-overlay');
    const refresh = () => {
      const home = modal.classList.contains('ch-picking');
      if (overlay.classList.contains('pd-home') !== home) overlay.classList.toggle('pd-home', home);
      for (const [key, badge] of badges) badge.hidden = !(window.pdSavedGame && window.pdSavedGame(key));
    };
    const watch = new MutationObserver(refresh);
    watch.observe(overlay, { attributes: true, attributeFilter: ['class'] });
    watch.observe(modal, { attributes: true, attributeFilter: ['class'] });
    refresh();
    const locked = unread();
    pick.classList.toggle('pd-locked', locked);
    hint.hidden = !locked;
    const start = modal.querySelector('.setup-start-btn');
    // Capture on the card: runs before the page's own Start Game handler.
    start.before(codeRow);
    modal.addEventListener('click', e => {
      if (!start.contains(e.target)) return;
      let code = null;
      if (!champion && codeBox.value.trim()) {
        code = window.pdNormalizeCode(codeBox.value);
        if (!code) { // a code that cannot be used keeps the player on this screen
          codeNote.textContent = 'A game code has 4 to 12 letters or digits.';
          e.stopPropagation();
          return;
        }
      }
      window.pdSetSeed(code);
      codeBox.value = '';
      window.pdSetChallenger(challenger, champion);
      setTimeout(() => modal.classList.add('ch-picking'), 700);
    }, true);
    const pageNames = window._updateBarNames;
    window._updateBarNames = function (...args) { const out = pageNames.apply(this, args); rename(); return out; };
  });
})();
