// The dragon's fire on the home, information and settings pages, and the title tap on the board (DECISIONS.md 94).
(() => {
  let can = null;
  addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    css.textContent = `.pd-crest::before,.pd-crest::after{display:none!important}
      .pd-crest img{clip-path:none!important}
      #pd-fire{position:fixed;z-index:2200;pointer-events:none}`;
    can = Object.assign(document.createElement('canvas'), { id: 'pd-fire' });
    can.setAttribute('aria-hidden', 'true');
    document.head.append(css);
    window.AndroidBridge?.postMessage('version'); // the reply also says whether device animations are off
    document.body.append(can);
    const x = can.getContext('2d');
    const sprite = (inner, outer) => {
      const s = document.createElement('canvas'); s.width = s.height = 64;
      const c = s.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, inner); g.addColorStop(.4, outer); g.addColorStop(1, 'rgba(120,40,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, 64, 64); return s;
    };
    const flame = sprite('rgba(255,200,90,.55)', 'rgba(230,120,20,.22)');
    const dust = sprite('rgba(255,245,200,1)', 'rgba(255,180,50,.6)');
    const R = Math.random, bits = [];
    const born = fire => {
      const a = R() * 6.283, r = fire ? .2 + R() * .38 : .12 + R() * .62;
      return { fire, x: Math.cos(a) * r, y: Math.sin(a) * r, vx: (R() - .5) * .07, vy: -.02 - R() * .11,
        size: fire ? .16 + R() * .26 : .012 + R() * .035, life: 1.4 + R() * 3, age: 0, sway: R() * 6.283, rate: .6 + R() * 2.2 };
    };
    for (let i = 0; i < 110; i++) { const b = born(i < 40); b.age = R() * b.life; bits.push(b); }
    // Whichever dragon is on the page in front; none on the board.
    const crest = () => {
      const veil = document.querySelector('#pd-veil .pd-flame');
      if (veil) return veil;
      if (document.querySelector('#tp:not([hidden])')) return null; // Two Players covers the home screen
      const data = document.querySelector('#pd-data .pd-crest');
      if (data) return data;
      const info = document.getElementById('pd-info');
      if (info && !info.hidden) return info.querySelector('.pd-crest');
      const home = document.querySelector('#setup-overlay.pd-home:not(.hidden) .pd-title .pd-crest');
      const history = document.getElementById('ch-history');
      return history && !history.hidden ? null : home;
    };
    let last = 0, drawn = '', resting = 0;
    const still = matchMedia('(prefers-reduced-motion: reduce)'); // device animations off: one still picture
    const frame = now => {
      if (now - last < 45) { requestAnimationFrame(frame); return; }
      const dt = Math.min(.08, (now - last) / 1000); last = now;
      const calm = () => { resting = setTimeout(() => { resting = 0; requestAnimationFrame(frame); }, 400); };
      const node = crest(), box = node && node.getBoundingClientRect();
      const off = !box || !box.width || !!document.querySelector('.pd-locked');
      if (can.hidden !== off) can.hidden = off; // the page is only touched when something changes
      if (off) { drawn = ''; calm(); return; }
      const d = box.width, side = Math.round(d * 2.2), dpr = 1;
      if (can.width !== Math.round(side * dpr)) { can.width = can.height = Math.round(side * dpr); can.style.width = can.style.height = side + 'px'; }
      can.style.left = box.left + d / 2 - side / 2 + 'px';
      can.style.top = box.top + d / 2 - side / 2 + 'px';
      const place = `${box.left}|${box.top}|${d}`;
      if ((window.pdStill || still.matches) && drawn === place) { calm(); return; }
      drawn = place;
      requestAnimationFrame(frame);
      x.setTransform(dpr, 0, 0, dpr, side * dpr / 2, side * dpr / 2);
      x.clearRect(-side / 2, -side / 2, side, side);
      x.globalCompositeOperation = 'lighter';
      const t = now / 1000, pulse = .78 + .14 * Math.sin(t * 1.1) + .08 * Math.sin(t * 2.7 + 1);
      bits.forEach((b, i) => {
        b.age += dt;
        if (b.age > b.life) b = bits[i] = born(b.fire);
        b.x += (b.vx + Math.sin(t * b.rate + b.sway) * .05) * dt;
        b.y += b.vy * dt;
        const k = b.age / b.life, s = b.size * d * (b.fire ? 1 + .5 * Math.sin(t * b.rate + b.sway) * .5 : 1);
        x.globalAlpha = Math.max(0, Math.sin(k * Math.PI)) * pulse * (b.fire ? .5 : .9);
        x.drawImage(b.fire ? flame : dust, b.x * d - s, b.y * d - s, s * 2, s * 2);
      });
    };
    requestAnimationFrame(frame);
    // A page change ends the rest at once, so the fire is there with the dragon.
    new MutationObserver(() => {
      if (!resting) return;
      clearTimeout(resting);
      resting = 0;
      last = 0;
      frame(performance.now());
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  });

  // Title tap: the board makes way for the dragon, then returns. Clocks wait, and start half a second after.
  let held = false, want = null;
  addEventListener('load', () => {
    const start = window.startClockForColor, stop = window.stopClock;
    window.startClockForColor = color => { if (!held) start(color); want = color; };
    window.stopClock = () => { want = null; stop(); };
    document.addEventListener('click', async e => {
      const board = document.getElementById('board');
      if (held || !board || !e.target.closest || !e.target.closest('span.logo')) return;
      e.preventDefault(); e.stopPropagation();
      const running = clockInterval !== null, side = want;
      held = true;
      stop();
      want = running ? side : null;
      const r = board.getBoundingClientRect();
      const veil = document.createElement('div');
      veil.style.cssText = 'position:fixed;inset:0;z-index:2050';
      veil.id = 'pd-veil';
      const d = Math.min(r.width, r.height) * .55; // the fire reaches a little past the dragon
      const dragon = Object.assign(document.createElement('div'), { className: 'pd-crest' });
      dragon.classList.add('pd-flame');
      dragon.style.cssText = `position:absolute;left:${r.left + (r.width - d) / 2}px;top:${r.top + (r.height - d) / 2}px;width:${d}px;height:${d}px`;
      const img = Object.assign(document.createElement('img'), { src: 'logo-soft.png', alt: '' });
      img.style.cssText = 'width:100%;height:100%;object-fit:contain';
      dragon.append(img);
      veil.append(dragon);
      document.body.append(veil);
      const fade = (node, frames, ms) => node.animate(frames, { duration: ms, fill: 'forwards' }).finished;
      const off = board.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
      fade(can, [{ opacity: 0 }, { opacity: 1 }], 500);
      await fade(img, [{ opacity: 0 }, { opacity: 1 }], 500);
      await new Promise(done => setTimeout(done, 1200));
      fade(can, [{ opacity: 1 }, { opacity: 0 }], 500);
      await fade(img, [{ opacity: 1 }, { opacity: 0 }], 500);
      off.cancel();
      await fade(board, [{ opacity: 0 }, { opacity: 1 }], 350);
      veil.remove();
      can.getAnimations().forEach(a => a.cancel());
      setTimeout(() => { held = false; if (want) start(want); }, 500);
    }, true);
  });
})();
