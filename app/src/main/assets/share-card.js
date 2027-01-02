// Share card (DECISIONS.md 70): "Pet Dragon Chess" with the result on one line, clearer stat fonts, and the game's
// mutations as piece tiles. Two drawings need the same look: the card on screen (showShareCard) and the shared image
// (copyShareText, patched by tools/sync_web.py to call the window.pdShare* functions below).
(() => {
  const GOLD = '#f5c542';
  const KIND = { add: '#50c878', del: '#E94560', swap: GOLD };
  const SIGN = { add: '+', del: '\u2212' };
  const PILL = {
    win: { bg: 'rgba(80,200,120,0.18)', border: 'rgba(80,200,120,0.5)', text: '#50c878' },
    lose: { bg: 'rgba(233,69,96,0.15)', border: 'rgba(233,69,96,0.45)', text: '#E94560' },
    draw: { bg: 'rgba(245,166,35,0.14)', border: 'rgba(245,166,35,0.4)', text: '#F5A623' },
  };
  const MAX_TILES = 18;
  const ROUNDS = { ch: ['Challenger Round', '#ff8a6b'], pd: ['Chaos Round', '#b79bff'], cm: ['Champion Round', '#f3cd8a'] };
  const roundNow = () => ROUNDS[window.chMode ? 'ch' : window.cmMode ? 'cm' : 'pd'];

  // "White won", "Black won", or the draw's own words ("Stalemate \u2014 Draw").
  const resultText = d => d.two || d.badge === 'draw' ? d.cleanOutcome
    : `${(d.badge === 'win') === (d.playerColorLabel === 'White') ? 'White' : 'Black'} won`;

  // The mutations shown, in order, with a "+N" tile when there are more than fit.
  function tiles(d) {
    const chips = (d.mutChips || []).slice(0, MAX_TILES);
    if ((d.mutChips || []).length > MAX_TILES) chips.push({ kind: 'more', n: d.mutChips.length - MAX_TILES });
    return chips;
  }

  // --- the card on screen ---
  const css = document.createElement('style');
  css.textContent = `
    #pd-share-head{display:flex;align-items:center;justify-content:center;gap:14px;padding:2px 24px 4px 0}
    #pd-share-head .share-modal-title{padding-right:0;white-space:nowrap;font-size:clamp(1rem,5.2vw,1.3rem);color:#f3cd8a}
    #pd-share-head .share-modal-title img{display:none}
    #pd-share-head .share-outcome-badge{align-self:flex-start;white-space:nowrap;padding:3px 10px;font-size:clamp(.6rem,2.8vw,.72rem);letter-spacing:.3px}
    .pds-text{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0}
    .pds-round{font:700 clamp(.66rem,3.2vw,.8rem) 'DM Sans',sans-serif;letter-spacing:.22em;text-transform:uppercase;white-space:nowrap}
    .pds-crest{position:relative;flex:none;display:flex;align-items:center;justify-content:center;width:84px;height:84px;border-radius:50%;box-shadow:0 0 22px 3px rgba(243,205,138,.3)}
    .pds-crest::before{content:'';position:absolute;inset:0;border-radius:50%;background:repeating-conic-gradient(#f3cd8a 0 7.5deg,#4b3a82 0 15deg)}
    .pds-crest::after{content:'';position:absolute;inset:6px;border-radius:50%;background:#121214;border:1.5px solid #f3cd8a}
    .pds-crest img{position:relative;z-index:1;height:78px;width:auto;clip-path:circle(36px)}
    .share-stat-val{font-family:'DM Sans',sans-serif;font-weight:500;font-size:1.2rem;letter-spacing:-.01em;
      font-variant-numeric:lining-nums tabular-nums}
    .share-stat-lbl{font-weight:500;letter-spacing:1.2px}
    .pdc-row{display:flex;flex-wrap:wrap;justify-content:center;gap:5px;margin-top:5px}
    .pdc{display:inline-flex;align-items:center;gap:1px}
    .pdc-tile{position:relative;display:flex;align-items:center;justify-content:center;width:36px;height:36px;
      border-radius:9px;background:rgba(255,255,255,.07);border:1.5px solid var(--k);color:#f2f2f2;font-size:26px;line-height:1}
    .pdc-tile svg{width:84%;height:84%}
    .pdc-del .pdc-tile{opacity:.8}
    .pdc-badge{position:absolute;top:-6px;right:-6px;width:14px;height:14px;border-radius:50%;background:var(--k);
      color:#fff;font:700 10px/14px 'DM Sans',sans-serif;text-align:center;font-style:normal}
    .pdc-arrow{color:var(--k);font-size:16px;font-weight:700;width:20px;text-align:center}
    .pdc-more{color:#c8c8dc;font-size:.7rem;align-self:center;padding:0 2px}
    .pdc-code{text-align:center;color:#c8c8dc;font-size:.7rem;letter-spacing:.04em;margin-top:6px}
    .pdc-code b{color:#f2f2f2;letter-spacing:.08em}`;
  document.head.appendChild(css);

  function tileEl(letter, kind, d) {
    const tile = document.createElement('span');
    tile.className = 'pdc-tile';
    const svg = typeof _cdashPieceSvg === 'function' ? _cdashPieceSvg('w', letter.toLowerCase(), d.pieceShape) : null;
    if (svg) tile.innerHTML = svg; else tile.textContent = _UNICODE_PIECES['w' + letter] || '';
    if (SIGN[kind]) {
      const badge = document.createElement('i');
      badge.className = 'pdc-badge';
      badge.textContent = SIGN[kind];
      tile.append(badge);
    }
    return tile;
  }

  const pageShowShare = window.showShareCard;
  window.showShareCard = function (...args) {
    const out = pageShowShare.apply(this, args);
    const d = _shareData;
    if (!d) return out;
    const title = document.getElementById('share-modal-title');
    const badge = document.getElementById('share-outcome-badge');
    if (title.lastChild && title.lastChild.nodeType === 3) title.lastChild.textContent = 'Pet Dragon Chess';
    badge.textContent = resultText(d);
    d.round = d.two ? ROUNDS[d.two] : roundNow();
    let head = document.getElementById('pd-share-head');
    if (!head) {
      head = document.createElement('div');
      head.id = 'pd-share-head';
      title.before(head);
      const crest = document.createElement('span');
      crest.className = 'pds-crest';
      crest.append(Object.assign(document.createElement('img'), { src: 'logo.png', alt: '' }));
      const text = document.createElement('div');
      text.className = 'pds-text';
      text.append(title, Object.assign(document.createElement('div'), { className: 'pds-round' }), badge);
      head.append(crest, text);
    }
    const round = head.querySelector('.pds-round');
    round.textContent = d.round[0];
    round.style.color = d.round[1];
    const label = document.querySelector('#share-modal .share-board-label');
    if (label) label.style.display = d.boardLabel === '' ? 'none' : '';
    const box = document.getElementById('share-mut');
    if (box && d.mutChips) {
      box.querySelectorAll('.ch-mut-list, .pdc-row').forEach(e => e.remove());
      const row = document.createElement('div');
      row.className = 'pdc-row';
      for (const c of tiles(d)) {
        if (c.kind === 'more') {
          const more = document.createElement('span');
          more.className = 'pdc-more';
          more.textContent = `+${c.n}`;
          row.append(more);
          continue;
        }
        const chip = document.createElement('span');
        chip.className = 'pdc pdc-' + c.kind;
        chip.style.setProperty('--k', KIND[c.kind]);
        chip.append(tileEl(c.types[0], c.kind, d));
        if (c.kind === 'swap') {
          const arrow = document.createElement('span');
          arrow.className = 'pdc-arrow';
          arrow.textContent = '\u21C4';
          chip.append(arrow, tileEl(c.types[1], c.kind, d));
        }
        row.append(chip);
      }
      box.append(row);
    }
    if (box) {
      box.querySelectorAll('.pdc-code').forEach(e => e.remove());
      if (d.code) {
        const line = document.createElement('div');
        line.className = 'pdc-code';
        line.append('Game code ', Object.assign(document.createElement('b'), { textContent: d.code }));
        box.append(line);
      }
    }
    return out;
  };

  // --- the shared image (drawn on a canvas 420 design units wide, scaled by S) ---
  const fontsReady = () => Promise.all([
    document.fonts.load('700 40px "Playfair Display"'), document.fonts.load('500 40px "DM Sans"'),
    document.fonts.load('600 40px "DM Sans"'), document.fonts.load('700 40px "DM Sans"')]).catch(() => {});

  const dragon = () => new Promise(done => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = 'logo.png';
  });
  // The dragon in its ring of chessboard squares, as on the home screen.
  function crest(ctx, img, cx, cy, r, S) {
    ctx.save();
    ctx.shadowColor = 'rgba(243,205,138,0.45)'; ctx.shadowBlur = 14 * S;
    ctx.fillStyle = '#4b3a82'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#f3cd8a';
    for (let i = 0; i < 24; i++) {
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, i * Math.PI / 12, i * Math.PI / 12 + Math.PI / 24); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.86, 0, 2 * Math.PI); ctx.fillStyle = '#121214'; ctx.fill();
    ctx.strokeStyle = '#f3cd8a'; ctx.lineWidth = 1.5 * S; ctx.stroke(); ctx.clip();
    if (img) { const h = r * 1.86, w = h * img.width / img.height; ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h); }
    ctx.restore();
  }

  window.pdShareHead = async (ctx, d, logo, m) => {
    const { W, S, PAD, y, TITLE_H, roundRect } = m;
    const [img] = await Promise.all([dragon(), fontsReady()]);
    const name = 'Pet Dragon Chess', result = resultText(d), c = PILL[d.badge] || PILL.draw;
    const [round, colour] = d.round || roundNow();
    const r = TITLE_H / 2 - 3 * S, gap = 14 * S, space = 2 * S;
    const fonts = [`700 ${21 * S}px "Playfair Display", Georgia, serif`, `700 ${11 * S}px "DM Sans", Arial, sans-serif`,
      `600 ${9 * S}px "DM Sans", Arial, sans-serif`];
    const width = (font, text) => { ctx.font = font; return ctx.measureText(text).width; };
    const roundText = round.toUpperCase().split('').join('\u200A\u200A');
    const pw = width(fonts[2], result) + 18 * S;
    const textW = Math.max(width(fonts[0], name), width(fonts[1], roundText), pw);
    const k = Math.min(1, (W - PAD * 2 - 2 * r - gap) / textW);
    const x0 = (W - (2 * r + gap + textW * k)) / 2, cy = y + TITLE_H / 2;
    crest(ctx, img || logo, x0 + r, cy, r, S);
    ctx.save();
    ctx.translate(x0 + 2 * r + gap, cy);
    ctx.scale(k, k);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f3cd8a'; ctx.font = fonts[0]; ctx.fillText(name, 0, -22 * S);
    ctx.fillStyle = colour; ctx.font = fonts[1]; ctx.fillText(roundText, 0, 1 * S);
    const ph = 20 * S, py = 14 * S - space;
    ctx.fillStyle = c.bg; roundRect(0, py, pw, ph, ph / 2); ctx.fill();
    ctx.strokeStyle = c.border; ctx.lineWidth = S; roundRect(0, py, pw, ph, ph / 2); ctx.stroke();
    ctx.fillStyle = c.text; ctx.textAlign = 'center'; ctx.font = fonts[2]; ctx.fillText(result, pw / 2, py + ph / 2 + 0.5 * S);
    ctx.restore();
  };

  const T = 28, GAP = 6, ARROW = 18; // tile size and gaps, design units
  const widthOf = c => c.kind === 'swap' ? 2 * T + ARROW : c.kind === 'more' ? 24 : T;
  function layout(d) {
    const rows = [[]];
    let used = 0;
    for (const c of tiles(d)) {
      const w = widthOf(c);
      if (used && used + GAP + w > 380) { rows.push([]); used = 0; }
      rows[rows.length - 1].push(c);
      used += (used ? GAP : 0) + w;
    }
    return rows[0].length ? rows : [];
  }
  window.pdShareChipsHeight = (d, W, S) => (16 + layout(d).length * (T + GAP) + 4 + (d.code ? 12 : 0)) * S;

  function pieceImage(letter, px, d) {
    if (!_cdashIsSvgShape(d.pieceShape)) return Promise.resolve(null);
    const fn = _CDASH_SHAPES[d.pieceShape].svgSet[letter];
    if (!fn) return Promise.resolve(null);
    const svg = fn(true).replace(/currentColor/g, '#f2f2f2').replace(/width="100%"\s*height="100%"/, `width="${px}" height="${px}"`);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    return new Promise(done => {
      const img = new Image(px, px);
      img.onload = () => { URL.revokeObjectURL(url); done(img); };
      img.onerror = () => { URL.revokeObjectURL(url); done(null); };
      img.src = url;
    });
  }

  window.pdShareChips = async (ctx, d, m) => {
    const { W, S, y, roundRect } = m;
    await fontsReady();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = GOLD;
    ctx.font = `700 ${9 * S}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(d.mutLines[0], W / 2, y + 7 * S);
    const px = Math.ceil(T * S * 0.84), letters = new Set();
    tiles(d).forEach(c => (c.types || []).forEach(t => letters.add(t)));
    const img = {};
    await Promise.all([...letters].map(async t => { img[t] = await pieceImage(t, px, d); }));
    const tile = (x, ty, letter, kind) => {
      const k = KIND[kind], size = T * S;
      ctx.fillStyle = 'rgba(255,255,255,0.07)'; roundRect(x, ty, size, size, 6 * S); ctx.fill();
      ctx.strokeStyle = k; ctx.lineWidth = 1.5 * S; roundRect(x, ty, size, size, 6 * S); ctx.stroke();
      ctx.globalAlpha = kind === 'del' ? 0.8 : 1;
      if (img[letter]) ctx.drawImage(img[letter], x + (size - px) / 2, ty + (size - px) / 2, px, px);
      else {
        ctx.fillStyle = '#f2f2f2'; ctx.font = `${size * 0.72}px Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(_UNICODE_PIECES['w' + letter] || '', x + size / 2, ty + size / 2 + size * 0.03);
      }
      ctx.globalAlpha = 1;
      if (SIGN[kind]) {
        ctx.fillStyle = k; ctx.beginPath(); ctx.arc(x + size - 1 * S, ty + 1 * S, 5.4 * S, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `700 ${8.5 * S}px "DM Sans", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(SIGN[kind], x + size - 1 * S, ty + 1.4 * S);
      }
    };
    const arrow = (cx, cy) => { // two small arrows, one each way
      ctx.strokeStyle = GOLD; ctx.fillStyle = GOLD; ctx.lineWidth = 1.2 * S;
      for (const dir of [1, -1]) {
        const ay = cy + dir * -2.8 * S, a = dir * 5.5 * S;
        ctx.beginPath(); ctx.moveTo(cx - a, ay); ctx.lineTo(cx + a, ay); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + a + dir * 2 * S, ay); ctx.lineTo(cx + a - dir * 0.5 * S, ay - 2 * S); ctx.lineTo(cx + a - dir * 0.5 * S, ay + 2 * S); ctx.fill();
      }
    };
    let ty = y + 17 * S;
    for (const row of layout(d)) {
      const total = row.reduce((n, c) => n + widthOf(c), 0) + GAP * (row.length - 1);
      let x = (W / S - total) / 2 * S;
      for (const c of row) {
        if (c.kind === 'more') {
          ctx.fillStyle = '#c8c8dc'; ctx.font = `500 ${8 * S}px "DM Sans", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(`+${c.n}`, x + 12 * S, ty + T * S / 2);
        } else if (c.kind === 'swap') {
          tile(x, ty, c.types[0], 'swap');
          arrow(x + (T + ARROW / 2) * S, ty + T * S / 2);
          tile(x + (T + ARROW) * S, ty, c.types[1], 'swap');
        } else tile(x, ty, c.types[0], c.kind);
        x += (widthOf(c) + GAP) * S;
      }
      ty += (T + GAP) * S;
    }
    if (d.code) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#c8c8dc';
      ctx.font = `500 ${8.5 * S}px "DM Sans", Arial, sans-serif`;
      ctx.fillText(`Game code ${d.code}`, W / 2, ty + 2 * S);
    }
    return window.pdShareChipsHeight(d, W, S);
  };
})();

// A game's length for the card; games kept before version 1.0.3 did not store it.
window.pdGameTime = seconds => {
  if (seconds === undefined) return '—';
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}h ${String(m).padStart(2, '0')}m ${s}s` : `${m}m ${s}s`;
};

// The card of a Two Players game, from its history record (DECISIONS.md 106, 107). board: 64 squares from a8, the
// final position, or the opening of a Chaos game.
window.pdTwoData = (kept, board) => {
  // Both names on the card; games kept without names say which colour won.
  const pair = ({ names, winner, title }) => !names ? title
    : winner ? `${names[winner]} wins vs ${names[winner === 'w' ? 'b' : 'w']}` : `Draw: ${names.w} and ${names.b}`;
  const words = { add: 'Added', del: 'Removed', swap: 'Swapped' }, counts = { add: 'added', del: 'removed', swap: 'swapped' };
  const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
  const n = kept.events.length;
  const data = {
    two: kept.mode, outcome: kept.title, cleanOutcome: pair(kept), badge: kept.winner ? 'win' : 'draw',
    preset: { emoji: '⚔️', name: '2 Players', tier: 0,
      label: kept.clock ? `${kept.clock} min clock` : kept.clock === 0 ? 'No clock' : 'Two players' },
    moves: kept.moves, gameTime: window.pdGameTime(kept.time), playerColorLabel: 'White',
    startBoard: board.map(p => (p ? { color: p.color, type: p.type } : null)), boardFlipped: kept.color === 'b',
    boardLabel: kept.mode === 'ch' ? '' : kept.mode === 'pd' && kept.start ? undefined : 'THE FINAL POSITION',
  };
  if (kept.mode === 'ch') {
    data.mutChips = kept.events.map(([kind, types]) => ({ kind, types: types.map(t => t.toUpperCase()) }));
    const parts = Object.keys(counts).map(k => [kept.events.filter(e => e[0] === k).length, counts[k]]).filter(p => p[0]);
    const items = kept.events.map(([k, types]) => `${words[k]} ${types.map(t => names[t] || t).join(' and ')}`);
    data.mutLines = n ? [`⚡ ${n} mutation${n === 1 ? '' : 's'}: ${parts.map(p => p.join(' ')).join(' · ')}`,
      items.slice(0, 3).join(' · ') + (n > 3 ? ` · +${n - 3} more` : '')] : ['⚡ No mutations this game'];
  }
  return data;
};
