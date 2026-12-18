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

  // "White won", "Black won", or the draw's own words ("Stalemate \u2014 Draw").
  const resultText = d => d.badge === 'draw' ? d.cleanOutcome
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
    #pd-share-head{display:flex;align-items:center;justify-content:space-between;gap:.4rem;flex-wrap:nowrap;
      padding-right:clamp(18px,4vw,28px)}
    #pd-share-head .share-modal-title{padding-right:0;white-space:nowrap;font-size:clamp(.8rem,4.4vw,1.05rem)}
    #pd-share-head .share-outcome-badge{align-self:center;white-space:nowrap;padding:3px 9px;
      font-size:clamp(.54rem,2.7vw,.72rem);letter-spacing:.3px}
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
    let head = document.getElementById('pd-share-head');
    if (!head) {
      head = document.createElement('div');
      head.id = 'pd-share-head';
      title.before(head);
      head.append(title, badge);
    }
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

  window.pdShareHead = async (ctx, d, logo, m) => {
    const { W, S, PAD, y, TITLE_H, roundRect } = m;
    await fontsReady();
    const name = 'Pet Dragon Chess', result = resultText(d), c = PILL[d.badge] || PILL.draw;
    const measure = k => {
      ctx.font = `700 ${14 * S * k}px "Playfair Display", Georgia, serif`;
      const tw = ctx.measureText(name).width;
      ctx.font = `600 ${8.5 * S * k}px "DM Sans", Arial, sans-serif`;
      const pw = ctx.measureText(result).width + 18 * S * k;
      const ih = TITLE_H * 0.7 * k, iw = logo ? ih * (logo.width / logo.height) : 0;
      return { tw, pw, ih, iw, total: iw + (iw ? 7 * S * k : 0) + tw + 10 * S * k + pw };
    };
    let k = 1, M = measure(1);
    if (M.total > W - PAD * 2) { k = (W - PAD * 2) / M.total; M = measure(k); }
    let x = (W - M.total) / 2;
    const cy = y + TITLE_H / 2;
    if (logo) { ctx.drawImage(logo, x, cy - M.ih / 2, M.iw, M.ih); x += M.iw + 7 * S * k; }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#e8e8e8';
    ctx.font = `700 ${14 * S * k}px "Playfair Display", Georgia, serif`;
    ctx.fillText(name, x, cy);
    x += M.tw + 10 * S * k;
    const ph = 22 * S * k;
    ctx.fillStyle = c.bg; roundRect(x, cy - ph / 2, M.pw, ph, ph / 2); ctx.fill();
    ctx.strokeStyle = c.border; ctx.lineWidth = S; roundRect(x, cy - ph / 2, M.pw, ph, ph / 2); ctx.stroke();
    ctx.fillStyle = c.text; ctx.textAlign = 'center';
    ctx.font = `600 ${8.5 * S * k}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(result, x + M.pw / 2, cy + 0.5 * S);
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
