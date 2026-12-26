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

  let box = null, note = null, done = false;
  function close() {
    if (!box) return false;
    box.remove();
    box = null;
    if (done) location.reload(); // the page reads its data when it starts
    return true;
  }
  const button = (text, act) => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick: act });

  function save() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(collect())], { type: 'application/json' }));
    a.download = `PetDragon-backup-${new Date().toLocaleDateString('en-CA')}.json`;
    a.click();
    note.textContent = 'Saving to Downloads/PetDragon.';
  }

  function pick() {
    if (window.AndroidBridge) window.AndroidBridge.postMessage('importFile');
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

  function open() {
    if (box) return;
    done = false;
    box = document.createElement('div');
    box.id = 'pd-data';
    const panel = document.createElement('div');
    const title = Object.assign(document.createElement('h2'), { textContent: 'Your data' });
    const text = Object.assign(document.createElement('p'), { textContent: 'Keep a copy of your games, or bring one back. Import adds to what is on this device.' });
    note = document.createElement('p');
    note.setAttribute('role', 'status');
    panel.append(title, text, button('Export data', save), button('Import data', pick), note, button('Close', close));
    box.append(panel);
    const css = document.createElement('style');
    css.textContent = `#pd-data{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(10,8,20,.82)}
      #pd-data>div{width:100%;max-width:320px;box-sizing:border-box;padding:22px;border-radius:18px;border:1px solid rgba(232,184,109,.32);background:#1a1a2e;color:#e9dcc4;text-align:center}
      #pd-data h2{margin:0 0 8px;font-size:1.25rem;color:#f3cd8a}
      #pd-data p{margin:0 0 14px;font-size:.88rem;line-height:1.45}
      #pd-data p:empty{display:none}
      #pd-data button{display:block;width:100%;margin-top:10px;padding:12px;border-radius:12px;border:1px solid rgba(232,184,109,.45);background:#2a2145;color:#f3e4c4;font:inherit;cursor:pointer}
      #pd-data button:last-child{background:transparent;border-color:transparent;color:#cdb48a}`;
    box.append(css);
    document.body.append(box);
  }

  window.pdBackup = { open, close, received, collect, apply };
})();
