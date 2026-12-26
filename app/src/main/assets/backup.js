// Export and import of the data kept on the device (DECISIONS.md 93). Import adds; it deletes nothing.
(() => {
  const HISTORY = 'pd_challenger_history_v1', VIEW = 'pet_dragon_cdash_v1', KEEP = 200;
  const SAVES = ['pd_challenger_save_v1', 'pd_petdragon_save_v1', 'pd_champion_save_v1'];
  const parse = text => { try { return JSON.parse(text); } catch (error) { return null; } };
  const stored = key => parse(localStorage.getItem(key));
  const object = v => !!v && typeof v === 'object' && !Array.isArray(v);

  function collect() {
    const data = {};
    for (const key of [HISTORY, VIEW, ...SAVES]) {
      const value = stored(key);
      if (value !== null) data[key] = value;
    }
    return { app: 'pet-dragon-chess', v: 1, data };
  }

  // Returns the number of games added, or null when the text is not a backup of this app.
  function apply(text) {
    const file = parse(text);
    if (!file || file.app !== 'pet-dragon-chess' || file.v !== 1 || !object(file.data)) return null;
    const data = file.data;
    const mine = Array.isArray(stored(HISTORY)) ? stored(HISTORY) : [];
    const id = g => g.at + '|' + g.mode;
    const have = new Set(mine.map(id));
    const added = (Array.isArray(data[HISTORY]) ? data[HISTORY] : []).filter(g =>
      object(g) && Number.isFinite(g.at) && Array.isArray(g.plies) && Array.isArray(g.events) && !have.has(id(g)) && have.add(id(g)));
    const all = [...mine, ...added].sort((a, b) => a.at - b.at).slice(-KEEP);
    if (added.length) localStorage.setItem(HISTORY, JSON.stringify(all));
    for (const key of SAVES) {
      const s = data[key];
      if (object(s) && s.v === 1 && Array.isArray(s.plies) && localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(s));
    }
    if (object(data[VIEW])) localStorage.setItem(VIEW, JSON.stringify(data[VIEW]));
    return all.filter(g => added.includes(g)).length;
  }

  let box = null, note = null, upd = null, done = false, avail = null, version = '', updates = false;
  const send = op => window.AndroidBridge && window.AndroidBridge.postMessage(op);
  const button = (text, act) => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick: act });
  // Opens and closes with the information page's timing: the dragon stays put while everything else changes places.
  let moving = false;
  const still = () => window.pdStill || matchMedia('(prefers-reduced-motion:reduce)').matches;
  function morph(opening) {
    const ms = opening ? 460 : 340, easing = 'cubic-bezier(.2,.7,.2,1)';
    const run = (node, from, delay = 0) => node.animate(opening ? [from, {}] : [{}, from],
      { duration: ms, delay: opening ? delay : 0, easing, fill: 'both' });
    const [heading, ...rest] = box.querySelector('.pd-set').children;
    const parts = [run(box, { opacity: 0 }),
      run(heading, { opacity: 0, transform: 'translateY(22px) scale(.86)' }, 90),
      run(box.querySelector('.pd-round'), { transform: 'rotate(-120deg)' }),
      ...rest.map((node, i) => run(node, { opacity: 0, transform: 'translateY(60px)' }, 45 * (i + 1)))];
    for (const node of document.querySelectorAll('.pd-word,.pd-sub,.ch-card,.ch-h-open')) {
      parts.push(node.animate(opening ? [{}, { opacity: 0 }] : [{ opacity: 0 }, {}],
        { duration: opening ? 90 : ms * 0.45, delay: opening ? 0 : ms * 0.55, fill: 'both' }));
    }
    return { done: Promise.all(parts.map(a => a.finished)), clear: () => parts.forEach(a => a.cancel()) };
  }
  function close() {
    if (!box) return false;
    if (moving) return true;
    const end = () => {
      box.remove();
      box = null;
      moving = false;
      if (done) location.reload(); // the page reads its data when it starts
    };
    if (still()) { end(); return true; }
    moving = true;
    box.scrollTo({ top: 0 });
    const m = morph(false);
    m.done.then(() => { end(); m.clear(); });
    return true;
  }

  // The version button: check, offer, show the download in itself.
  function show(text, busy, percent) {
    if (!upd) return;
    upd.textContent = text;
    upd.disabled = !!busy || !updates;
    upd.style.backgroundImage = percent === undefined ? '' : `linear-gradient(90deg,#8a6526 ${percent}%,transparent ${percent}%)`;
  }
  const idle = () => show(avail ? `Update to v${avail}` : version ? `Version ${version}` : 'Version');
  window.pdVersion = (v, on) => { version = v; updates = !!on; idle(); };
  window.pdUpdate = s => {
    if (!upd) return;
    note.textContent = '';
    if (s.state === 'checking') show('Checking\u2026', true);
    else if (s.state === 'available') { avail = s.latest; idle(); }
    else if (s.state === 'uptodate') { avail = null; show(`Version ${version} \u00b7 up to date`); }
    else if (s.state === 'downloading') show(`Downloading ${s.percent}%`, true, s.percent);
    else if (s.state === 'installing' || s.state === 'confirm') { show('Installing\u2026'); note.textContent = 'Confirm in the install screen. If none appears, tap the button again.'; }
    else {
      idle();
      note.textContent = s.state === 'permission' ? 'Allow installs for Pet Dragon in the screen that opened, then tap again.'
        : s.state === 'none' ? 'No release published yet.' : s.message || 'Something went wrong.';
    }
  };

  function save() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(collect())], { type: 'application/json' }));
    a.download = `PetDragon-backup-${new Date().toLocaleDateString('en-CA')}.json`;
    a.click();
    note.textContent = 'Saving to Downloads/PetDragon.';
  }
  function pick() {
    if (window.AndroidBridge) send('importFile');
    else note.textContent = 'Import works in the app.';
  }
  function received(text) {
    if (!box) open();
    if (text === null) { note.textContent = 'That file could not be opened.'; return; }
    let count;
    try { count = apply(text); } catch (error) { note.textContent = 'There is not enough space to import this file.'; return; }
    if (count === null) { note.textContent = 'This file is not a Pet Dragon Chess backup.'; return; }
    done = true;
    note.textContent = `Import complete. ${count} ${count === 1 ? 'game' : 'games'} added to your history.`;
  }

  // A full page: Back sits where the gear is, the dragon where it is on the home screen.
  function open() {
    if (box) return;
    done = false;
    const gear = document.querySelector('.pd-gear'), home = document.querySelector('.pd-title .pd-crest');
    if (!gear || !home) return;
    const g = gear.getBoundingClientRect(), c = home.getBoundingClientRect();
    box = document.createElement('div');
    box.id = 'pd-data';
    const back = gear.cloneNode();
    back.className = 'pd-round';
    back.setAttribute('aria-label', 'Back');
    back.innerHTML = '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></span>';
    back.onclick = close;
    back.style.cssText = `position:absolute;left:${g.left}px;top:${g.top}px;margin:0`;
    const crest = home.cloneNode(true);
    crest.style.cssText = `position:absolute;left:${c.left}px;top:${c.top}px;margin:0;--d:${c.width}px`;
    const panel = document.createElement('div');
    panel.className = 'pd-set';
    panel.style.paddingTop = c.bottom + 40 + 'px';
    const head = text => Object.assign(document.createElement('h3'), { textContent: text });
    note = document.createElement('p');
    note.setAttribute('role', 'status');
    upd = button('Version', () => send(avail ? 'installUpdate' : 'checkUpdate'));
    const about = Object.assign(document.createElement('p'), { textContent: 'Keep a copy of your games, or bring one back. Import adds to what is on this device.' });
    panel.append(Object.assign(document.createElement('h2'), { textContent: 'Settings' }),
      head('Your data'), about, button('Export data', save), button('Import data', pick), head('App'), upd, note);
    const css = document.createElement('style');
    css.textContent = `#pd-data{position:fixed;inset:0;z-index:2100;overflow-y:auto;background:radial-gradient(115% 52% at 50% 0%,#2e2154 0%,#0c0914 55%,#000 100%);color:#f6eedc;font-family:'DM Sans',sans-serif;text-align:center}
      #pd-data .pd-set{max-width:360px;margin:0 auto;padding:0 20px 30px}
      #pd-data h2{margin:0 0 18px;font:700 34px 'Playfair Display',serif;color:#f3cd8a}
      #pd-data h3{margin:22px 0 6px;font:600 20px 'Playfair Display',serif}
      #pd-data p{margin:8px 0;font-size:14px;line-height:1.55;color:#e2daef}
      #pd-data .pd-set button{display:block;width:100%;margin-top:10px;padding:13px;border-radius:14px;border:1px solid rgba(232,184,109,.45);background-color:#2a2145;color:#f3e4c4;font:inherit;font-size:15px;cursor:pointer}`;
    box.append(panel, crest, back, css);
    document.body.append(box);
    if (!still()) { const m = morph(true); m.done.then(m.clear, () => {}); }
    idle();
    send('version');
  }

  window.pdBackup = { open, close, received, collect, apply };
})();
