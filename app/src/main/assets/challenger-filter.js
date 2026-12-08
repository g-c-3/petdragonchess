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

// Own Stockfish worker for the filter, full strength, separate from the page's opponent.
export function createEvalEngine(url = new URL('./stockfish/stockfish-19-lite-single.js', import.meta.url)) {
  const sf = new Worker(url);
  let onLine = null, onError = null;
  sf.onmessage = (ev) => { if (onLine) onLine(String(ev.data)); };
  sf.onerror = (err) => { if (onError) onError(err); };
  const until = (cmds, done) => new Promise((resolve, reject) => {
    // a silent engine counts as failed, so that the caller can start a new one
    const timer = setTimeout(() => { onLine = null; reject(new Error('engine timeout')); }, 10000);
    onError = (err) => { clearTimeout(timer); reject(err); };
    onLine = (line) => { const r = done(line); if (r !== undefined) { clearTimeout(timer); onLine = null; resolve(r); } };
    cmds.forEach((c) => sf.postMessage(c));
  });
  const ready = until(['uci'], (l) => (l === 'uciok' ? true : undefined)).then(() =>
    until(['setoption name UCI_LimitStrength value false', 'setoption name Hash value 16', 'isready'],
      (l) => (l === 'readyok' ? true : undefined)));
  return {
    async evalWhite(fen, depth) {
      await ready;
      const side = fen.split(' ')[1] === 'b' ? -1 : 1;
      let score = null;
      return until(['position fen ' + fen, 'go depth ' + depth], (line) => {
        const m = / score (cp|mate) (-?\d+)/.exec(line);
        if (line.startsWith('info') && m && !/bound/.test(line)) score = m;
        if (!line.startsWith('bestmove')) return undefined;
        if (!score) return { e: 0, mate: true };
        let v = +score[2];
        const mate = score[1] === 'mate';
        if (mate) v = v > 0 ? 100000 - v : -100000 - v;
        return { e: side * v, mate };
      });
    },
    terminate() { sf.terminate(); },
  };
}
