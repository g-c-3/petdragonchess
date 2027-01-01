// Home screen (three rounds), the information screen, and the engine's name on the board (DECISIONS.md 54, 90).
// A card only changes the choice; the engine is swapped when Start Game is tapped. No page is loaded.
(() => {
  const root = document.documentElement;
  const css = document.createElement('style');
  css.textContent = `
    body,body *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
    body input,body textarea{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}
    img{-webkit-user-drag:none}
    .logo{white-space:nowrap;font-size:clamp(.82rem,4vw,1.15rem)!important}
    .ch-card,.ch-chosen button,.pd-round{-webkit-tap-highlight-color:transparent}
    .ch-pick,.setup-modal:not(.ch-picking)>.setup-step,.ch-chosen{animation:ch-fade .35s ease}
    @keyframes ch-fade{from{opacity:0}}
    @media (prefers-reduced-motion:reduce){.ch-pick,.setup-modal>.setup-step,.ch-chosen{animation:none!important}}
    #setup-overlay .setup-modal:not(.ch-ready){visibility:hidden}
    .setup-modal.ch-picking>:not(.ch-pick){display:none!important}
    .setup-modal:not(.ch-picking)>.ch-pick{display:none}
    #setup-overlay.pd-home,#pd-info{background:radial-gradient(115% 52% at 50% 0%,#2e2154 0%,#0c0914 55%,#000 100%);color:#f6eedc}
    #setup-overlay.pd-home{backdrop-filter:none;align-items:stretch}
    #setup-overlay.pd-home .setup-modal{width:100%;max-width:none;height:100%;max-height:none;background:transparent;border:0;border-radius:0;box-shadow:none;
      padding:calc(10px + env(safe-area-inset-top,0px)) 20px calc(16px + env(safe-area-inset-bottom,0px));overflow-y:auto}
    .ch-pick{position:relative;display:flex;flex:1 0 auto;flex-direction:column;gap:clamp(14px,2dvh,18px);width:100%;max-width:26rem;margin:0 auto}
    .pd-title{margin:auto 0 4px;display:flex;flex-direction:column;align-items:center;gap:2px;font-family:'Playfair Display',serif;line-height:1.1}
    .pd-crest{position:relative;display:flex;flex:none;align-items:center;justify-content:center;--d:clamp(84px,calc(22dvh - 54px),150px);width:var(--d);height:var(--d);border-radius:50%;
      margin-bottom:6px;box-shadow:0 0 28px 4px rgba(243,205,138,.28)}
    .pd-crest::before{content:'';position:absolute;inset:0;border-radius:50%;background:repeating-conic-gradient(#f3cd8a 0 7.5deg,#4b3a82 0 15deg)}
    .pd-crest::after{content:'';position:absolute;inset:7%;border-radius:50%;background:#121214;border:1.5px solid #f3cd8a}
    .pd-crest img{position:relative;z-index:1;height:calc(var(--d) * .92);width:auto;clip-path:circle(calc(var(--d) * .42))}
    .pd-word{font-size:clamp(34px,11.5vw,46px);white-space:nowrap;line-height:1.35;margin:-4px 0 -8px;padding:0 2px;background:linear-gradient(180deg,#fff3d6 10%,#f3cd8a 55%,#b9853f);-webkit-background-clip:text;background-clip:text;color:transparent}
    .pd-sub{display:flex;align-items:center;gap:10px;font-size:clamp(18px,5.4vw,22px);letter-spacing:.42em;color:#f6eedc}
    .pd-sub::before,.pd-sub::after{content:'';width:clamp(44px,15vw,66px);height:10px;background:repeating-conic-gradient(#e8b86d 0 25%,transparent 0 50%) 0 0/10px 10px;-webkit-mask:linear-gradient(90deg,transparent,#000);mask:linear-gradient(90deg,transparent,#000)}
    .pd-sub::after{transform:scaleX(-1)}
    .pd-sub span{margin-right:-.42em}
    .pd-round{width:44px;height:44px;padding:0;border:0;border-radius:50%;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer;flex:none}
    .pd-round span{width:32px;height:32px;box-sizing:border-box;border-radius:50%;border:1px solid rgba(232,184,109,.32);display:flex;align-items:center;justify-content:center}
    .pd-round svg{width:17px;height:17px;fill:none;stroke:#cdb48a;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
    .pd-top{position:absolute;top:0;left:-6px;right:-6px;display:flex;justify-content:space-between}
    .pd-locked .pd-gear{visibility:hidden}
    .ch-card{position:relative;flex:none;width:100%;min-height:clamp(116px,17dvh,160px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;
      font-family:'DM Sans',sans-serif;color:#f6eedc;text-align:center;cursor:pointer;border:1px solid var(--edge);border-radius:64px 64px 18px 18px;
      background:linear-gradient(180deg,var(--top),#1b1538 90%);box-shadow:0 14px 30px rgba(0,0,0,.45);transition:transform .2s ease}
    .ch-card:active{transform:scale(.98)}
    .pd-piece{font-size:clamp(34px,5.4dvh,50px);line-height:1.1;color:var(--edge)}
    .pd-name{font-family:'Playfair Display',serif;font-size:clamp(23px,7.4vw,28px)}
    .ch-card small{font-size:14px;color:#e6ddf0}
    .pd-live{position:absolute;top:-11px;left:50%;transform:translateX(-50%);padding:3px 14px;border-radius:12px;border:1px solid #5dff9b;background:#10241c;
      font-size:12px;line-height:16px;font-weight:700;white-space:nowrap;color:#5dff9b}
    .pd-live[hidden]{display:none}
    .ch-pick .ch-h-open{margin:0 0 auto;min-height:52px;border-radius:26px;border:1px solid rgba(232,184,109,.6);background:transparent;color:#f6eedc;font-size:15px}
    .pd-hint{margin:46px 0 -8px;padding:12px 16px;border-radius:4px 16px 16px 16px;background:#f3cd8a;color:#1b1538;font-weight:700;font-size:14px}
    .pd-hint[hidden]{display:none}
    .pd-locked>:not(.pd-top):not(.pd-hint){filter:blur(7px);opacity:.55;pointer-events:none}
    .pd-locked .pd-round{background:#3a2b55;box-shadow:0 0 0 6px rgba(243,205,138,.22),0 0 30px 8px rgba(243,205,138,.55)}
    #pd-info{position:fixed;inset:0;z-index:2100;overflow-y:auto;font-family:'DM Sans',sans-serif;font-size:14px;line-height:1.45;
      padding:calc(10px + env(safe-area-inset-top,0px)) 20px calc(24px + env(safe-area-inset-bottom,0px))}
    #pd-info[hidden]{display:none}
    #pd-info>*{max-width:26rem;margin-left:auto;margin-right:auto}
    #pd-info h2{margin-top:0;margin-bottom:0;display:flex;align-items:center;justify-content:center;font-family:'Playfair Display',serif;font-size:clamp(30px,10.5vw,42px);color:#f3cd8a}
    #pd-info>.pd-round{position:absolute;margin:0}
    #pd-info section{position:relative;margin-top:42px;padding:34px 18px 18px;border:1px solid var(--edge);border-radius:56px 56px 18px 18px;
      background:linear-gradient(180deg,color-mix(in srgb,var(--edge) 20%,transparent),rgba(255,255,255,.035) 45%)}
    .pd-medal{position:absolute;top:-26px;left:50%;transform:translateX(-50%);width:52px;height:52px;box-sizing:border-box;border-radius:50%;display:flex;align-items:center;justify-content:center;
      border:1px solid var(--edge);background:#1b1538;color:var(--edge);font-size:28px;line-height:1}
    #pd-info h3{margin:0;text-align:center;font-family:'Playfair Display',serif;font-size:22px;color:#f6eedc}
    .pd-rule{display:flex;align-items:center;justify-content:center;gap:8px;margin:8px 0 2px;color:var(--edge);font-size:9px}
    .pd-rule::before,.pd-rule::after{content:'';width:54px;height:1px;background:linear-gradient(90deg,transparent,var(--edge))}
    .pd-rule::after{transform:scaleX(-1)}
    #pd-info p{margin:10px 0 0;text-align:justify;hyphens:none;line-height:1.65;color:#e2daef}
    .pd-end{margin-top:22px;text-align:center;color:#e8b86d;letter-spacing:.5em;font-size:18px}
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
    ['Challenger Round', '#ff8a6b', '\u265E', [
      'Every game opens as classical chess, yet the calm never lasts. Once every four to six moves the board is transformed: pieces on both sides are summoned, banished or exchanged.',
      'A warning arrives one move beforehand, so a shrewd player can prepare. Each transformation is weighed for fairness, and small advantages take turns between the two sides.']],
    ['Chaos Round', '#b79bff', '\u265C', [
      'No memorised opening will save you here. Your game begins from one of 2,162,160 arrangements, with Black mirroring White. Each king holds its usual square while the other pieces are scattered across the first two ranks, the bishops always on opposite colours.',
      'A pawn may advance two squares on its first move, even from the first rank. En passant and promotion follow the familiar rules, while castling is possible only when king and rook start on their traditional squares.']],
    ['Champion Round', '#f3cd8a', '\u265B', [
      'Chess in its purest form: the classical starting position and every traditional rule. No surprises and no shuffled pieces, only your judgement against a determined opponent.']],
    ['In every round', '#e8b86d', '\u265D', [
      'Five levels of difficulty, from Easy to Hardest, let you choose the strength of your rival. One unfinished game waits patiently in each round.',
      'Every finished game is preserved in History & stats, ready to be replayed. Challenger and Chaos also accept an optional game code of four to twelve letters or numbers.']],
    ['The engines', '#e8b86d', '\u265A', [
      'Nightwing, crafted in C++ by the maker of this app, commands the Challenger Round and defends the Champion Round, while Pet Dragon, written in Rust, presides over Chaos.',
      'Both live on your device, so the board is ready even without a connection.']],
  ];
  // The app's own dragon in a ring of chessboard squares: the emblem of the title and the information screen.
  const CREST = '<span class="pd-crest" aria-hidden="true"><img src="logo-soft.png" alt=""></span>';
  // The same test champion-engine.js uses to pick its thread count.
  const phoneLine = () => (typeof SharedArrayBuffer !== 'undefined' && (navigator.hardwareConcurrency || 2) > 2
    ? 'Your device is equipped for multi\u2060-\u2060core thinking. Nightwing works on several cores at once, which gives it more thinking power.'
    : 'On your device, Nightwing thinks and plays on a single core. On supported devices, it calls upon several cores.');
  const roundButton = (label, path) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'pd-round' });
    b.setAttribute('aria-label', label);
    b.innerHTML = `<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></span>`;
    return b;
  };
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text || '', type: 'button' });

  // The heading is the app's name in every round; only the player opposite the person carries an engine's name.
  function rename() {
    const name = document.getElementById('engine-name');
    if (name) name.textContent = window.chMode || window.cmMode ? 'Nightwing' : 'Pet Dragon';
    document.querySelectorAll('.logo').forEach(logo => logo.childNodes.forEach(n => {
      if (n.nodeType === 3 && n.textContent.trim() && n.textContent !== ' Pet Dragon Chess') n.textContent = ' Pet Dragon Chess';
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
    const close = roundButton('Back', 'M15 5l-7 7 7 7');
    // Home and this screen turn into each other: the dragon stays put, the first box grows out of the Challenger card.
    const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
    let moving = false, cardHeight = 0;
    const morph = (opening) => {
      const ms = opening ? 460 : 340;
      const run = (node, from, delay = 0) => node.animate(opening ? [from, {}] : [{}, from],
        { duration: ms, delay: opening ? delay : 0, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' });
      const [first, ...rest] = info.querySelectorAll('section');
      const shape = 'round 56px 56px 18px 18px';
      const parts = [run(info, { opacity: 0 }),
        first.animate((opening ? [0, 1] : [1, 0]).map(open => ({ clipPath: `inset(-30px 0 ${open ? 0 : Math.max(0, first.offsetHeight - cardHeight)}px 0 ${shape})` })),
          { duration: ms, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' }),
        run(info.querySelector('h2'), { opacity: 0, transform: 'translateY(22px) scale(.86)' }, 90),
        run(close, { transform: 'rotate(-120deg)' }),
        ...rest.slice(0, 3).map((node, i) => run(node, { opacity: 0, transform: 'translateY(60px)' }, 60 * (i + 1)))];
      // The home screen's words and cards leave early and return late, so the two sets of text never lie on each other.
      for (const node of pick.querySelectorAll('.pd-word,.pd-sub,.ch-card,.ch-h-open')) {
        parts.push(node.animate(opening ? [{}, { opacity: 0 }] : [{ opacity: 0 }, {}],
          { duration: opening ? 90 : ms * 0.45, delay: opening ? 0 : ms * 0.55, fill: 'both' }));
      }
      return { done: Promise.all(parts.map(a => a.finished)), clear: () => parts.forEach(a => a.cancel()) };
    };
    close.onclick = () => {
      if (moving) return;
      if (still()) { info.hidden = true; return; }
      moving = true;
      info.scrollTo({ top: 0 });
      const m = morph(false);
      m.done.then(() => { info.hidden = true; m.clear(); moving = false; });
    };
    info.append(close);
    info.insertAdjacentHTML('beforeend', CREST);
    info.append(el('h2', '', 'How to play'));
    const section = (title, edge, glyph, paragraphs) => {
      const box = el('section', '');
      box.style.setProperty('--edge', edge);
      const medal = el('span', 'pd-medal', glyph + '\uFE0E');
      const rule = el('div', 'pd-rule', '\u25C6');
      medal.setAttribute('aria-hidden', 'true');
      rule.setAttribute('aria-hidden', 'true');
      box.append(medal, el('h3', '', title), rule, ...paragraphs.map(text => el('p', '', text)));
      info.append(box);
    };
    for (const part of INFO) section(...part);
    section('Your device', '#8fe0b0', '\u265F', [phoneLine()]);
    const end = el('div', 'pd-end', '\u265C\uFE0E\u265E\uFE0E\u265D\uFE0E');
    end.setAttribute('aria-hidden', 'true');
    info.append(end);
    document.body.append(info);

    const top = el('div', 'pd-top');
    const about = roundButton('Information', 'M12 11v7M12 6.5v.5');
    top.append(about);
    const gear = roundButton('Your data', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M10.3 3h3.4l.5 2.4 1.7 1 2.3-.8 1.7 3-1.8 1.6v2l1.8 1.6-1.7 3-2.3-.8-1.7 1-.5 2.4h-3.4l-.5-2.4-1.7-1-2.3.8-1.7-3 1.8-1.6v-2L4.1 8.6l1.7-3 2.3.8 1.7-1z');
    gear.classList.add('pd-gear');
    gear.onclick = () => window.pdBackup.open();
    top.append(gear);
    const hint = el('p', 'pd-hint', 'Tap \u24D8 to read the rules before you play.');
    about.onclick = () => {
      try { localStorage.setItem(READ, '1'); } catch (error) { /* not kept: asked again next time */ }
      pick.classList.remove('pd-locked');
      hint.hidden = true;
      // Back and the dragon take the exact places of the ⓘ button and the dragon on the home screen.
      const from = about.getBoundingClientRect();
      const emblem = pick.querySelector('.pd-crest').getBoundingClientRect();
      info.hidden = false;
      info.scrollTop = 0;
      const crest = info.querySelector('.pd-crest');
      close.style.left = from.left + 'px';
      close.style.top = from.top + 'px';
      crest.style.setProperty('--d', emblem.width + 'px');
      crest.style.marginTop = emblem.top - parseFloat(getComputedStyle(info).paddingTop) + 'px';
      crest.style.marginBottom = '0';
      // The first box starts exactly where the Challenger card does; the heading sits between it and the dragon.
      const card = pick.querySelector('.ch-card').getBoundingClientRect();
      const first = info.querySelector('section');
      info.querySelector('h2').style.height = Math.max(44, card.top - emblem.bottom - 26) + 'px';
      first.style.marginTop = '26px';
      cardHeight = card.height;
      if (!still()) { const m = morph(true); m.done.then(m.clear, () => {}); }
    };
    const title = el('h1', 'pd-title');
    title.setAttribute('aria-label', 'Pet Dragon Chess');
    title.innerHTML = CREST + '<span class="pd-word">Pet Dragon</span><span class="pd-sub"><span>CHESS</span></span>';
    pick.append(top, hint, title);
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
        const single = () => {
          if (window.pdOpenGame(key)) return;
          challenger = value === true;
          champion = value === 'cm';
          codeRow.hidden = champion; // Challenger and Chaos take a game code; Champion has nothing random to repeat
          label.textContent = name;
          modal.classList.remove('ch-picking');
        };
        // Chaos and Champion ask for one or two players first (DECISIONS.md 101); loaded when first needed.
        if (key !== 'ch') import('./two-player.js').then(() => window.pdTwo.choose(single, { key, name, sub, glyph }), single);
        else single();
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
      for (const [key, badge] of badges) {
        let two = false;
        try { two = key !== 'ch' && !!localStorage.getItem('pd_two_' + key); } catch (error) { /* storage unavailable */ }
        badge.hidden = !(two || (window.pdSavedGame && window.pdSavedGame(key)));
      }
    };
    const watch = new MutationObserver(refresh);
    window.pdRefreshLive = refresh;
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
    rename();
  });
})();
