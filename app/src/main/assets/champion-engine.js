// Champion Mode: Nightwing answers the page's search call (DECISIONS.md 81).
// Same request and answer shape as challenger-engine.js; evaluation is returned from White's side.
// Every move is one fresh run of the engine (nightwing/champion-worker.js): start-up each move, and no state is kept.
// It thinks on up to three cores where the WebView gives shared memory, on one everywhere else (DECISIONS.md 87).
(function () {
  const ROOT = new URL('./nightwing/', document.baseURI).href;
  const WORKER_URL = ROOT + 'champion-worker.js';

  // The position the page keeps beyond the piece placement: castling rights, en passant, move counters.
  function restOfFen() {
    const at = (i, color, type) => { const p = customBoard[i]; return !!p && p.color === color && p.type === type; };
    let rights = '';
    if (at(60, 'w', 'k') && !movedKings.has('w')) {
      if (at(63, 'w', 'r') && !movedRooks.has(63)) rights += 'K';
      if (at(56, 'w', 'r') && !movedRooks.has(56)) rights += 'Q';
    }
    if (at(4, 'b', 'k') && !movedKings.has('b')) {
      if (at(7, 'b', 'r') && !movedRooks.has(7)) rights += 'k';
      if (at(0, 'b', 'r') && !movedRooks.has(0)) rights += 'q';
    }
    const ep = enPassantSq >= 0 ? toSqName(enPassantSq) : '-';
    return `${rights || '-'} ${ep} ${halfMoveClock | 0} ${Math.max(1, fullmoveNumber | 0)}`;
  }

  window.championPositionRest = restOfFen; // read by the desktop tests

  let threadsFailed = false; // set once a threaded run fails: one core for the rest of this app run
  const threadCount = () => (threadsFailed || typeof SharedArrayBuffer === 'undefined'
    ? 1 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)));

  // fenOf: the full position for a request; Challenger Mode passes its own, Champion reads the page's state.
  window.championSpawnEngine = function (fenOf) {
    const pending = new Map();
    let queue = Promise.resolve();
    let live = null; // the worker of the search in progress
    let stopped = false;
    const readyPromise = Promise.resolve(); // nothing to load in advance: every move starts its own run

    // A threaded run that fails is repeated on one core, so the move is never lost.
    function search(req) {
      const threads = threadCount();
      return run(req, threads).catch((error) => {
        if (threads === 1 || stopped) throw error;
        console.warn('Nightwing threads failed, using one core:', error);
        threadsFailed = true;
        return run(req, 1);
      });
    }

    function run(req, threads) {
      return readyPromise.then(() => new Promise((resolve, reject) => {
        const [placement, turn] = String(req.fen).trim().split(/\s+/);
        const white = turn !== 'b';
        const position = fenOf ? fenOf(req) : `${placement} ${white ? 'w' : 'b'} ${restOfFen()}`;
        const skill = Math.max(0, Math.min(20, typeof req.skill === 'number' ? req.skill : 20));
        const ms = Math.max(1, req.ms | 0);
        const input = [
          'uci',
          `setoption name Skill Level value ${skill}`,
          ...(threads > 1 ? [`setoption name Threads value ${threads}`] : []),
          'isready',
          `position fen ${position}`,
          `go movetime ${ms}`,
        ].join('\n') + '\n';
        const worker = new Worker(WORKER_URL);
        live = worker;
        let cp = 0, mate = null, depth = null, settled = false;
        const finish = (fn, value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          worker.terminate();
          if (live === worker) live = null;
          fn(value);
        };
        const timer = setTimeout(() => finish(reject, new Error('Nightwing did not answer')), ms + (threads > 1 ? 8000 : 15000));
        worker.onerror = (e) => finish(reject, new Error('Nightwing failed to start: ' + (e.message || 'worker error')));
        worker.onmessage = (e) => {
          const d = e.data;
          if (d.failed !== undefined) { finish(reject, new Error(d.failed)); return; }
          if (d.line === undefined) return;
          const line = String(d.line);
          if (line.startsWith('info ') && line.includes(' score ') && !/ (lowerbound|upperbound)/.test(line)) {
            const m = / score (cp|mate) (-?\d+)/.exec(line);
            const dp = / depth (\d+)/.exec(line);
            if (m) { if (m[1] === 'cp') { cp = +m[2]; mate = null; } else { mate = +m[2]; } }
            if (dp) depth = +dp[1];
          } else if (line.startsWith('bestmove')) {
            let best = line.split(/\s+/)[1];
            if (!best || best === '(none)') best = '0000';
            const sign = white ? 1 : -1;
            finish(resolve, mate !== null
              ? { bestmove: best, evalCp: null, isMate: true, mateIn: sign * mate, depth }
              : { bestmove: best, evalCp: sign * cp, isMate: false, mateIn: 0, depth });
          }
        };
        worker.postMessage({ input, threads });
      }));
    }

    // Same surface the page uses on its search worker: postMessage(request) and terminate().
    const worker = {
      postMessage(req) {
        queue = queue.then(() => search(req)).then(
          (res) => { const p = pending.get(req.reqId); if (p) { pending.delete(req.reqId); p.resolve(res); } },
          (err) => { const p = pending.get(req.reqId); if (p) { pending.delete(req.reqId); p.reject(err); } });
      },
      terminate() { stopped = true; if (live) live.terminate(); live = null; },
    };
    return { worker, pending, readyPromise };
  };
})();
