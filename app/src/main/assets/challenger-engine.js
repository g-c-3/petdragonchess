// Challenger Chess page: Stockfish answers the page's search call (DECISIONS.md 39).
// Same request and answer shape as the Pet Dragon search worker; evaluation is returned from White's side.
(function () {
  const SF_URL = new URL('./stockfish/stockfish-19-lite-single.js', document.baseURI).href;

  window.challengerSpawnEngine = function () {
    const sf = new Worker(SF_URL);
    const pending = new Map();
    let onLine = null;
    let queue = Promise.resolve();

    const send = (cmd) => sf.postMessage(cmd);

    const readyPromise = new Promise((resolve, reject) => {
      let ready = false;
      sf.onmessage = (e) => {
        const line = String(e.data);
        if (ready) { if (onLine) onLine(line); return; }
        if (line === 'uciok') { send('setoption name Hash value 16'); send('isready'); }
        else if (line === 'readyok') { ready = true; resolve(); }
      };
      sf.onerror = (err) => reject(err);
      send('uci');
    });

    function search(req) {
      return readyPromise.then(() => new Promise((resolve) => {
        const f = String(req.fen).trim().split(/\s+/).slice(0, 6);
        while (f.length < 6) f.push(f.length === 4 ? '0' : '1');
        const white = f[1] !== 'b';
        const skill = Math.max(0, Math.min(20, typeof req.skill === 'number' ? req.skill : 20));
        let cp = 0, mate = null, depth = null;
        onLine = (line) => {
          if (line.startsWith('info ') && line.includes(' score ') && !/ (lowerbound|upperbound)/.test(line)) {
            const m = / score (cp|mate) (-?\d+)/.exec(line);
            const d = / depth (\d+)/.exec(line);
            if (m) { if (m[1] === 'cp') { cp = +m[2]; mate = null; } else { mate = +m[2]; } }
            if (d) depth = +d[1];
          } else if (line.startsWith('bestmove')) {
            onLine = null;
            let best = line.split(/\s+/)[1];
            if (!best || best === '(none)') best = '0000';
            const sign = white ? 1 : -1;
            resolve(mate !== null
              ? { bestmove: best, evalCp: null, isMate: true, mateIn: sign * mate, depth }
              : { bestmove: best, evalCp: sign * cp, isMate: false, mateIn: 0, depth });
          }
        };
        send('setoption name Skill Level value ' + skill);
        send('position fen ' + f.join(' '));
        send('go movetime ' + Math.max(1, req.ms | 0));
      }));
    }

    // Same surface the page uses on its search worker: postMessage(request) and terminate().
    const worker = {
      postMessage(req) {
        queue = queue.then(() => search(req)).then((res) => {
          const p = pending.get(req.reqId);
          if (p) { pending.delete(req.reqId); p.resolve(res); }
        });
      },
      terminate() { onLine = null; sf.terminate(); },
    };
    return { worker, pending, readyPromise };
  };
})();
