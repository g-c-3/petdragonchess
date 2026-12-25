// Mode screens before the New Game setup, and the Stockfish name in Challenger (DECISIONS.md 54, 55).
// A card only changes the choice; the engine is swapped when Start Game is tapped. No page is loaded.
(() => {
  const root = document.documentElement;
  const css = document.createElement('style');
  css.textContent = `
    .ch-card,.ch-info,.ch-chosen button{-webkit-tap-highlight-color:transparent}
    .ch-pick,.setup-modal:not(.ch-picking)>.setup-step,.ch-chosen{animation:ch-fade .18s ease-out}
    @keyframes ch-fade{from{opacity:0}}
    #setup-overlay .setup-modal:not(.ch-ready){visibility:hidden}
    .setup-modal.ch-picking>:not(h2):not(:first-child):not(.ch-pick){display:none!important}
    .setup-modal:not(.ch-picking)>.ch-pick{display:none}
    .setup-modal.ch-picking>.ch-chosen{display:none!important}
    .ch-row{position:relative;margin-top:.7rem}
    .ch-card,.ch-info,.ch-chosen button{font:inherit;color:inherit;border:2px solid rgba(245,166,35,.45);
      background:rgba(255,255,255,.06);border-radius:14px;cursor:pointer}
    .ch-card{width:100%;padding:1.1rem 3rem;font-size:1.25rem;font-weight:700}
    .ch-card small{display:block;font-size:.8rem;font-weight:400;opacity:.75}
    .ch-resume{border-color:#f5a623}
    .ch-info{position:absolute;right:.6rem;top:50%;transform:translateY(-50%);width:2rem;height:2rem;border-radius:50%}
    .ch-about{margin:.5rem 0 0;padding:.8rem;border-radius:12px;background:rgba(0,0,0,.3);font-size:.85rem;line-height:1.45}
    .ch-chosen{display:flex;justify-content:space-between;align-items:center;margin:.4rem 0;font-weight:700}
    .ch-chosen button{padding:.35rem .8rem;font-size:.8rem}
    .ch-card:disabled{opacity:.55}
    .ch-code{margin:.6rem 0 0}
    .ch-code[hidden]{display:none}
    .ch-code input{box-sizing:border-box;width:100%;font:inherit;font-size:.9rem;color:inherit;padding:.6rem .8rem;border-radius:12px;
      border:2px solid rgba(245,166,35,.45);background:rgba(255,255,255,.06);letter-spacing:.08em;text-transform:uppercase}
    .ch-code input::placeholder{letter-spacing:0;text-transform:none;opacity:.6}
    .ch-code small{display:block;min-height:1.1em;margin-top:.25rem;color:#ff6b78;font-size:.75rem}`;
  root.appendChild(css);

  const MODES = [
    [true, 'Stockfish', 'Challenger Mode',
      'Standard chess against Stockfish with mutations: every few moves, pieces on both sides are added, removed or swapped. A warning comes one move ahead.'],
    [false, 'Pet Dragon', 'Chaos Mode',
      'Every game starts from one of 2,162,160 positions. The king stays home; the other pieces are placed at random on the first two ranks, mirrored for both sides.'],
    ['cm', 'Nightwing', 'Champion Mode',
      'Standard chess from the usual starting position, castling and all, against Nightwing, an engine written by the author of this app. Five difficulty tiers; Hardest is its full strength.'],
  ];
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

  // Temporary (DECISIONS.md 86): can this WebView run engine threads? Shown on the Champion card.
  function showThreadsTest(card) {
    const line = el('small', '', 'Core test running…');
    card.appendChild(line);
    const webView = (/Chrome\/(\d+)/.exec(navigator.userAgent) || [])[1] || '?';
    const header = fetch(location.href, { cache: 'no-store' })
      .then(r => (r.headers.get('document-isolation-policy') ? 'on' : 'off'))
      .catch(() => 'unknown');
    const run = way => new Promise(done => {
      if (typeof SharedArrayBuffer === 'undefined') { done('no shared memory'); return; }
      try {
        const worker = new Worker('./nightwing/probe-worker.js');
        const finish = result => { clearTimeout(timer); worker.terminate(); done(result === 'ok' ? 'WORK' : result); };
        const timer = setTimeout(() => finish('no answer'), 8000);
        worker.onmessage = e => finish(e.data);
        worker.onerror = () => finish('first worker failed');
        worker.postMessage({ start: way });
      } catch (error) { done(error.name); }
    });
    const threads = run('file').then(file => run('memory').then(memory => ({ file, memory })));
    Promise.all([header, threads]).then(([on, result]) => {
      line.textContent = `WebView ${webView} · cores ${navigator.hardwareConcurrency || '?'} · switch ${on}`
        + ` · threads from file: ${result.file} · from memory: ${result.memory}`;
    });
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
    for (const [value, title, mode, about] of MODES) {
      const row = el('div', 'ch-row');
      const card = el('button', 'ch-card', title);
      card.appendChild(el('small', '', mode));
      if (value === 'cm') showThreadsTest(card); // temporary (DECISIONS.md 86)
      const info = el('button', 'ch-info', 'i');
      info.setAttribute('aria-label', 'About ' + title);
      const text = el('p', 'ch-about', about);
      text.hidden = true;
      card.onclick = () => {
        challenger = value === true;
        champion = value === 'cm';
        codeRow.hidden = champion; // Challenger and Pet Dragon take a game code; Champion has nothing random to repeat
        label.textContent = `${title} · ${mode}`;
        modal.classList.remove('ch-picking');
      };
      info.onclick = () => { text.hidden = !text.hidden; };
      row.append(card, info);
      pick.append(row, text);
    }
    // A game in progress comes first (DECISIONS.md 65).
    for (const [id, name] of [['cm', 'Champion Mode'], ['pd', 'Pet Dragon'], ['ch', 'Challenger Mode']]) { // Challenger first, so it ends on top
      const saved = window.pdSavedGame && window.pdSavedGame(id);
      if (!saved) continue;
      const row = el('div', 'ch-row');
      const card = el('button', 'ch-card ch-resume', 'Resume game');
      card.appendChild(el('small', '', `${name} · move ${Math.floor(saved.plies / 2) + 1} · ${saved.color === 'w' ? 'White' : 'Black'}`));
      card.onclick = () => {
        window.pdResumeGame(id);
        setTimeout(() => modal.classList.add('ch-picking'), 700);
      };
      row.append(card);
      pick.prepend(row);
    }
    const chosen = el('div', 'ch-chosen');
    const back = el('button', '', '‹ Mode');
    back.onclick = () => modal.classList.add('ch-picking');
    chosen.append(label, back);
    document.getElementById('setup-btn-white').closest('.setup-step').before(chosen);
    modal.appendChild(pick);
    modal.classList.add('ch-picking', 'ch-ready');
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
