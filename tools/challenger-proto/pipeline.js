'use strict';
const M = require('./mutate');
const { CONFIG } = M;

class Engine {
  constructor() { this.cb = null; this.sf = require('stockfish')('lite-single', (l) => { if (this.cb) this.cb(l); }); }
  wait(cmd, re) { return new Promise((res) => { this.cb = (l) => { if (re.test(l)) { this.cb = null; res(l); } }; this.sf.processCommand(cmd); }); }
  async init() {
    await this.wait('uci', /^uciok/);
    this.sf.processCommand('setoption name UCI_LimitStrength value false');
    this.sf.processCommand('setoption name Hash value 16');
    await this.wait('isready', /^readyok/);
  }
  // White-perspective score. mate => +-100000 - plies.
  evalWhite(fen, depth) {
    const stm = fen.split(' ')[1];
    return new Promise((res) => {
      let last = null;
      this.cb = (l) => {
        if (l.startsWith('info') && / score (cp|mate) /.test(l) && !/bound/.test(l)) last = l;
        else if (l.startsWith('bestmove')) {
          this.cb = null;
          if (!last) { res({ e: 0, mate: true, none: true }); return; }
          const m = last.match(/score (cp|mate) (-?\d+)/);
          let v = +m[2]; const isMate = m[1] === 'mate';
          if (isMate) v = (v > 0 ? 100000 - v : -100000 - v);
          if (stm === 'b') v = -v;
          res({ e: v, mate: isMate });
        }
      };
      this.sf.processCommand('position fen ' + fen);
      this.sf.processCommand('go depth ' + depth);
    });
  }
  bestMove(fen, depth) {
    return new Promise((res) => {
      this.cb = (l) => { if (l.startsWith('bestmove')) { this.cb = null; res(l.split(' ')[1]); } };
      this.sf.processCommand('position fen ' + fen);
      this.sf.processCommand('go depth ' + depth);
    });
  }
  terminate() { this.sf.terminate(); }
}

function shiftOf(e0, e1) {
  if (e0.mate && e1.mate && e0.e === e1.e) return 0;
  if (e1.mate && !e0.mate) return 1e6;
  return Math.abs(e1.e - e0.e);
}

/**
 * Produce exactly one event for a position (White to move, after Black's move).
 * Never skips. Returns {fenAfter, event, stats}.
 */
async function runEvent(fenBefore, seed, idx, engine, opts = {}) {
  const t0 = Date.now();
  const budget = opts.budgetMs || CONFIG.FILTER_TIME_BUDGET_MS;
  const rng = M.makeRng(seed, idx, 'event');
  const st = M.parseFen(fenBefore);
  const b0 = st.b;
  const n = M.total(b0);
  const stats = { n, band: M.band(n), rejects: {}, evals: 0, tier: null, rolled: null, final: null, switched: false, addBlocked: false };
  const rej = (k) => { stats.rejects[k] = (stats.rejects[k] || 0) + 1; };

  const kinds = M.availableKinds(b0);
  stats.addBlocked = !kinds.includes('add');
  stats.kindsAvailable = kinds.slice();
  if (!kinds.length) { stats.fail = 'no_kind_available'; return { fenAfter: null, event: null, stats }; }
  const order = M.kindOrder(kinds, n, rng);
  stats.rolled = order[0];

  const baseInCheck = new (require('chess.js').Chess)(fenBefore).inCheck();
  stats.baseInCheck = baseInCheck;
  const bias = opts.state ? opts.state.bias : 0;
  const pref = !!(CONFIG.ALT_FAIR && opts.state && Math.abs(bias) >= CONFIG.ALT_MIN_CP);
  const wantSign = bias > 0 ? -1 : 1;
  const cache = new Map();
  const E0 = await engine.evalWhite(fenBefore, CONFIG.FILTER_DEPTH); stats.evals++;
  const evalCand = async (c, depth = CONFIG.FILTER_DEPTH) => {
    if (c._e) return c._e;
    const fen = M.buildFen(c.b, c.castling, st.full);
    if (!cache.has(fen)) { cache.set(fen, await engine.evalWhite(fen, depth)); stats.evals++; }
    c._e = cache.get(fen); c._shift = shiftOf(E0, c._e); c._fen = fen;
    return c._e;
  };
  const allHard = [];
  const finish = (c, tier, kind) => {
    stats.tier = tier; stats.final = kind; stats.switched = kind !== order[0];
    stats.shift = c._shift === undefined ? null : c._shift; stats.ms = Date.now() - t0;
    return { fenAfter: c._fen || M.buildFen(c.b, c.castling, st.full), event: { kind: c.kind, types: c.types, desc: c.desc, tier }, stats };
  };

  let over = false;
  for (const kind of order) {
    const cands = M.GEN[kind](b0, rng);
    const pool = [];
    for (const c of cands) {
      const r = M.hardValidate(c.b, st.full);
      if (r) { rej('hard:' + r); continue; }
      c.castling = M.fixups(b0, c.b, st.castling);
      pool.push(c); allHard.push(c);
      if (pool.length >= CONFIG.MAX_CANDIDATES) break;
    }
    if (!pool.length) continue;
    for (let tier = 0; tier <= 2 && !over; tier++) {
     const passes = (tier === 0 && pref) ? [true, false] : [false];
     for (const needPref of passes) {
      for (const c of pool) {
        if (tier < 2) {
          if (c._soft === undefined) c._soft = M.softValidate(c.b, st.full, baseInCheck) || null;
          if (c._soft) { if (tier === 0) rej('soft:' + c._soft); continue; }
        }
        if (Date.now() - t0 > budget) { over = true; break; }
        await evalCand(c);
        if (c._shift > CONFIG.RELAX_TIER_LIMITS_CP[tier]) { if (tier === 0) rej('fair:shift'); continue; }
        if (tier < 2) {
          if (c._hang === undefined) c._hang = M.hangs(c._fen);
          if (c._hang) { if (tier === 0) rej('fair:hang'); continue; }
        }
        if (needPref && !((c._e.e - E0.e) * wantSign >= 0)) continue;
        stats.prefActive = pref; stats.prefHonored = needPref; stats.signed = c._e.mate ? 0 : c._e.e - E0.e;
        return finish(c, tier, kind);
      }
     }
    }
    if (over) break;
  }
  // tier 3: best hard-valid candidate seen
  let best = null;
  for (const c of allHard) if (c._shift !== undefined && (!best || c._shift < best._shift)) best = c;
  if (!best && allHard.length) {
    for (const c of allHard.slice(0, 3)) { await evalCand(c, 6); if (!best || c._shift < best._shift) best = c; }
  }
  if (best) return finish(best, 3, best.kind);
  stats.fail = 'no_hard_valid_candidate'; stats.ms = Date.now() - t0;
  return { fenAfter: null, event: null, stats };
}

module.exports = { Engine, runEvent, shiftOf };
