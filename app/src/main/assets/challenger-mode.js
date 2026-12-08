// Mode screens before the New Game setup, and the Stockfish name in Challenger (DECISIONS.md 54).
(() => {
  const challenger = location.pathname.endsWith('challenger.html');
  const root = document.documentElement;
  const direct = location.hash === '#setup'; // arrived from the other page's mode cards
  if (direct) {
    history.replaceState(null, '', location.pathname);
    root.classList.add('ch-cover'); // plain screen until the card and icons are drawn
  }
  const css = document.createElement('style');
  css.textContent = `
    html.ch-cover{background:#1a1a2e}html.ch-cover body{visibility:hidden}
    #setup-overlay .setup-modal:not(.ch-ready){visibility:hidden}
    .setup-modal.ch-picking>:not(h2):not(:first-child):not(.ch-pick){display:none!important}
    .setup-modal:not(.ch-picking)>.ch-pick{display:none}
    .setup-modal.ch-picking>.ch-chosen{display:none!important}
    .ch-row{position:relative;margin-top:.7rem}
    .ch-card,.ch-info,.ch-chosen button{font:inherit;color:inherit;border:2px solid rgba(245,166,35,.45);
      background:rgba(255,255,255,.06);border-radius:14px;cursor:pointer}
    .ch-card{width:100%;padding:1.1rem 3rem;font-size:1.25rem;font-weight:700}
    .ch-card small{display:block;font-size:.8rem;font-weight:400;opacity:.75}
    .ch-info{position:absolute;right:.6rem;top:50%;transform:translateY(-50%);width:2rem;height:2rem;border-radius:50%}
    .ch-about{margin:.5rem 0 0;padding:.8rem;border-radius:12px;background:rgba(0,0,0,.3);font-size:.85rem;line-height:1.45}
    .ch-chosen{display:flex;justify-content:space-between;align-items:center;margin:.4rem 0;font-weight:700}
    .ch-chosen button{padding:.35rem .8rem;font-size:.8rem}`;
  root.appendChild(css);

  const MODES = [
    ['challenger.html', 'Stockfish', 'Challenger Mode',
      'Standard chess against Stockfish with mutations: every few moves, pieces on both sides are added, removed or swapped. A warning comes one move ahead.'],
    ['index.html', 'Pet Dragon', 'Chaos Mode',
      'Every game starts from one of 2,162,160 positions. The king stays home; the other pieces are placed at random on the first two ranks, mirrored for both sides.'],
  ];
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text || '', type: 'button' });

  // The page names its opponent "Pet Dragon".
  function rename() {
    const name = document.getElementById('engine-name');
    if (name) name.textContent = 'Stockfish';
    document.querySelectorAll('.logo').forEach(logo => logo.childNodes.forEach(n => {
      if (n.textContent.includes('Pet Dragon')) n.textContent = n.textContent.replace('Pet Dragon', 'Stockfish');
    }));
  }

  addEventListener('DOMContentLoaded', () => {
    const modal = document.querySelector('#setup-overlay .setup-modal');
    if (!modal) { root.classList.remove('ch-cover'); return; }
    const here = challenger ? MODES[0] : MODES[1];
    const pick = el('div', 'ch-pick');
    for (const [page, title, mode, about] of MODES) {
      const row = el('div', 'ch-row');
      const card = el('button', 'ch-card', title);
      card.appendChild(el('small', '', mode));
      const info = el('button', 'ch-info', 'i');
      info.setAttribute('aria-label', 'About ' + title);
      const text = el('p', 'ch-about', about);
      text.hidden = true;
      card.onclick = () => {
        if (page === here[0]) modal.classList.remove('ch-picking');
        else { root.classList.add('ch-cover'); location.replace(page + '#setup'); }
      };
      info.onclick = () => { text.hidden = !text.hidden; };
      row.append(card, info);
      pick.append(row, text);
    }
    const chosen = el('div', 'ch-chosen');
    const back = el('button', '', '‹ Mode');
    back.onclick = () => modal.classList.add('ch-picking');
    chosen.append(el('span', '', `${here[1]} · ${here[2]}`), back);
    const side = document.getElementById('setup-btn-white').closest('.setup-step');
    side.before(chosen);
    modal.appendChild(pick);
    if (!direct) modal.classList.add('ch-picking');
    modal.classList.add('ch-ready');
    // The next New Game starts at the mode cards again.
    modal.querySelector('.setup-start-btn').addEventListener('click',
      () => setTimeout(() => modal.classList.add('ch-picking'), 700));
    if (challenger) {
      const pageNames = window._updateBarNames;
      window._updateBarNames = function (...args) { const out = pageNames.apply(this, args); rename(); return out; };
      rename();
    }
  });
  addEventListener('load', () => setTimeout(() => root.classList.remove('ch-cover'), 700));
})();
