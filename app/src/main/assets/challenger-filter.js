// Challenger Chess fairness filter (DECISIONS.md 39, 42): the engine side of chooseEvent in challenger-event.js.
// Same rules as tools/challenger-proto/pipeline.js, plus the mate guard in tier 3. No page or storage access.
import * as M from './challenger-mutate.js';

const { CONFIG } = M;
const NEW_MATE = 1e6;

// Size of the evaluation change between two White-side scores.
export function shiftOf(e0, e1) {
  if (e0.mate && e1.mate && e0.e === e1.e) return 0;
  if (e1.mate && !e0.mate) return NEW_MATE;
  return Math.abs(e1.e - e0.e);
}

// True when the event would leave a forced mate that was not there for the same side.
const mates = (e0, e1) => e1.mate && !(e0.mate && Math.sign(e0.e) === Math.sign(e1.e));

/**
 * Hooks for one event. engine.evalWhite(fen, depth) -> {e, mate}.
 * takeTurns (off by default) prefers, in tier 0, a candidate that moves the running balance `bias` back toward zero.
 * Returns {accept, fallback, prefer, result(candidate)}.
 */
export async function createFilter(fenBefore, engine, { takeTurns = false, bias = 0 } = {}) {
  const full = M.parseFen(fenBefore).full;
  const e0 = await engine.evalWhite(fenBefore, CONFIG.FILTER_DEPTH);
  const evaluate = async (c, depth = CONFIG.FILTER_DEPTH) => {
    if (!c._e) {
      c._fen = M.buildFen(c.b, c.castling, full);
      c._e = await engine.evalWhite(c._fen, depth);
      c._shift = shiftOf(e0, c._e);
    }
    return c;
  };
  const sign = bias > 0 ? -1 : 1;
  const active = takeTurns && Math.abs(bias) >= CONFIG.ALT_MIN_CP;

  return {
    async accept(c, tier) {
      await evaluate(c);
      if (c._shift > CONFIG.RELAX_TIER_LIMITS_CP[tier]) return false;
      if (tier < 2) {
        if (c._hang === undefined) c._hang = M.hangs(c._fen);
        if (c._hang) return false;
      }
      return true;
    },
    prefer: active ? (c) => (c._e.e - e0.e) * sign >= 0 : null,
    // Tier 3: smallest shift that creates no mate. Evaluates further candidates only while none is mate-free.
    async fallback(all) {
      const smallest = (list) => list.reduce((a, c) => (!a || c._shift < a._shift ? c : a), null);
      const safe = () => all.filter((c) => c._e && !mates(e0, c._e));
      // As the prototype: with nothing evaluated yet, look at the first three.
      if (!all.some((c) => c._e)) for (const c of all.slice(0, 3)) await evaluate(c, 6);
      for (const c of all) {
        if (safe().length) break;
        await evaluate(c, 6);
      }
      return smallest(safe()) || smallest(all.filter((c) => c._e));
    },
    // For the game loop: signed shift (0 for a mate score) added to the running balance.
    async result(c) {
      await evaluate(c);
      return { shift: c._shift, signed: c._e.mate ? 0 : c._e.e - e0.e, mate: mates(e0, c._e) };
    },
  };
}

// Nightwing's centipawns to the scale the limits above were set on (DECISIONS.md 91).
export const EVAL_SCALE = 1.3;
const SEARCH_TIMEOUT = 20000;

// One command batch to Nightwing, resolved by done(line). Two forms: one running engine fed through shared memory,
// or a fresh run for each batch where the WebView has no shared memory.
function liveEngine(url) {
  const channel = new SharedArrayBuffer(4104);
  const control = new Int32Array(channel, 0, 2);
  const worker = new Worker(url);
  let onLine = null, onError = null;
  worker.onmessage = (ev) => {
    if (ev.data.failed !== undefined) { if (onError) onError(new Error(ev.data.failed)); return; }
    if (ev.data.line !== undefined && onLine) onLine(String(ev.data.line));
  };
  worker.onerror = () => { if (onError) onError(new Error('engine failed')); };
  worker.postMessage({ channel });
  return {
    ask(commands, done) {
      return new Promise((resolve, reject) => {
        // a silent engine counts as failed, so that the caller can start a new one
        const timer = setTimeout(() => { onLine = null; reject(new Error('engine timeout')); }, SEARCH_TIMEOUT);
        onError = (err) => { clearTimeout(timer); reject(err); };
        onLine = (line) => { const r = done(line); if (r !== undefined) { clearTimeout(timer); onLine = null; resolve(r); } };
        const bytes = new TextEncoder().encode(commands.join('\n') + '\n');
        new Uint8Array(channel, 8).set(bytes);
        control[1] = bytes.length;
        Atomics.add(control, 0, 1);
        Atomics.notify(control, 0);
      });
    },
    terminate() { worker.terminate(); },
  };
}

function freshEngine(url, setup) {
  const running = new Set();
  return {
    ask(commands, done) {
      return new Promise((resolve, reject) => {
        const worker = new Worker(url);
        running.add(worker);
        const finish = (fn, value) => { clearTimeout(timer); running.delete(worker); worker.terminate(); fn(value); };
        const timer = setTimeout(() => finish(reject, new Error('engine timeout')), SEARCH_TIMEOUT);
        worker.onerror = () => finish(reject, new Error('engine failed'));
        worker.onmessage = (ev) => {
          if (ev.data.failed !== undefined) { finish(reject, new Error(ev.data.failed)); return; }
          if (ev.data.line === undefined) return;
          const r = done(String(ev.data.line));
          if (r !== undefined) finish(resolve, r);
        };
        worker.postMessage({ input: [...setup, ...commands].join('\n') + '\n', threads: 1 });
      });
    },
    terminate() { for (const worker of running) worker.terminate(); running.clear(); },
  };
}

// Own Nightwing for the filter, full strength, separate from the page's opponent. Its opening book is off:
// a book move comes without a score.
export function createEvalEngine(url = new URL('./nightwing/champion-worker.js', import.meta.url)) {
  const setup = ['uci', 'setoption name OwnBook value false', 'setoption name Hash value 16'];
  const shared = typeof SharedArrayBuffer !== 'undefined';
  const engine = shared ? liveEngine(url) : freshEngine(url, setup);
  const ready = shared ? engine.ask([...setup, 'isready'], (l) => (l === 'readyok' ? true : undefined)) : Promise.resolve();
  ready.catch(() => {}); // reported by the first evaluation
  return {
    async evalWhite(fen, depth) {
      await ready;
      const side = fen.split(' ')[1] === 'b' ? -1 : 1;
      let score = null;
      return engine.ask(['position fen ' + fen, 'go depth ' + depth], (line) => {
        const m = / score (cp|mate) (-?\d+)/.exec(line);
        if (line.startsWith('info') && m && !/bound/.test(line)) score = m;
        if (!line.startsWith('bestmove')) return undefined;
        if (!score) return { e: 0, mate: true };
        let v = +score[2];
        const mate = score[1] === 'mate';
        if (mate) v = v > 0 ? 100000 - v : -100000 - v;
        else v = Math.round(v * EVAL_SCALE);
        return { e: side * v, mate };
      });
    },
    terminate() { engine.terminate(); },
  };
}
