'use strict';
// usage: node proto.js <tag> <selfplayEvents> <synthPerN> <outfile> [budgetMs]
const fs = require('fs');
const { Chess } = require('chess.js');
const M = require('./mutate');
const { Engine, runEvent } = require('./pipeline');
const { CONFIG } = M;

const [tag, nSelf, synthPer, outfile, budgetArg, mode] = process.argv.slice(2);
const USE_ENG = mode === 'eng';
const TARGET_SELF = +nSelf, SYNTH_PER = +synthPer, BUDGET = budgetArg ? +budgetArg : CONFIG.FILTER_TIME_BUDGET_MS;

function independentCheck(fen) {
  // re-validate an accepted position with plain chess.js, independent of the pipeline's validators
  const st = M.parseFen(fen), c = M.counts(st.b);
  let g;
  try { g = new Chess(fen); } catch (e) { return 'load'; }
  if (c.w.k !== 1 || c.b.k !== 1) return 'kings';
  if (M.total(st.b) > 32) return 'cap32';
  for (const sq in st.b) if (st.b[sq].t === 'p' && (sq[1] === '1' || sq[1] === '8')) return 'pawn_rank';
  if (g.isAttacked(M.kingSq(st.b, 'b'), 'w')) return 'opp_in_check';
  if (g.moves().length === 0) return 'no_moves';
  return null;
}

function drawGap(rng) {
  const g = rng.weighted(CONFIG.GAP_CHOICES, (x) => x.weight).moves;
  return Math.max(g, CONFIG.MIN_GAP_FULL_MOVES);
}

function synthPosition(rng, n) {
  for (let tries = 0; tries < 200; tries++) {
    const st = M.parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    const b = st.b;
    const removable = Object.keys(b).filter((s) => b[s].t !== 'k');
    rng.shuffle(removable);
    while (M.total(b) > n && removable.length) delete b[removable.pop()];
    // shuffle a few pawns forward so structure varies (ranks 3-6 only)
    for (const sq of Object.keys(b)) {
      if (b[sq].t === 'p' && rng.next() < 0.5) {
        const dir = b[sq].c === 'w' ? 1 : -1, to = sq[0] + (+sq[1] + dir * (1 + rng.int(2)));
        if (!b[to] && +to[1] >= 3 && +to[1] <= 6) { b[to] = b[sq]; delete b[sq]; }
      }
    }
    const fen = M.placement(b) + ' w - - 0 1';
    try {
      const g = new Chess(fen);
      const st2 = M.parseFen(fen);
      if (M.total(b) !== n) continue;
      if (g.isAttacked(M.kingSq(b, 'b'), 'w') || g.inCheck() || g.moves().length === 0) continue;
      return fen;
    } catch (e) { /* retry */ }
  }
  return null;
}

(async () => {
  const eng = new Engine(); await eng.init();
  const rows = [], failures = [], invalid = [], warnErrors = [];
  let evIdx = 0, games = 0;
  const seedBase = 'proto-' + tag;

  // --- self-play events through the scheduler ---
  while (rows.length < TARGET_SELF) {
    const seed = seedBase + '-g' + (games++);
    const mrng = M.makeRng(seed, 0, 'play'), grng = M.makeRng(seed, 0, 'gap');
    let g = new Chess();
    let gap = drawGap(grng), counter = 0, warned = false, idxInGame = 0, full = 0;
    const state = { bias: 0 };
    while (!g.isGameOver() && full < 90 && rows.length < TARGET_SELF) {
      const moves = g.moves({ verbose: true });
      let m;
      if (USE_ENG && (full >= 4 || idxInGame > 0) && mrng.next() < 0.85) {
        const u = await eng.bestMove(g.fen(), 3);
        m = moves.find((x) => x.from + x.to + (x.promotion || '') === u) || mrng.pick(moves);
      } else {
        const caps = moves.filter((x) => x.captured);
        m = (!USE_ENG && caps.length && mrng.next() < 0.5) ? mrng.pick(caps) : mrng.pick(moves);
      }
      const wasBlack = g.turn() === 'b';
      g.move(m);
      if (!wasBlack) continue;
      full++; counter++;
      if (counter === gap - 1) { if (warned) warnErrors.push('double warn'); warned = true; }
      if (counter === gap) {
        if (!warned) warnErrors.push('no warning before event');
        const fenBefore = g.fen();
        const r = await runEvent(fenBefore, seed, idxInGame++, eng, { budgetMs: BUDGET, state });
        state.bias += (r.stats.signed || 0); r.stats.biasAfter = Math.abs(state.bias);
        r.stats.source = USE_ENG ? 'eng' : 'self'; r.stats.gap = gap;
        if (!r.fenAfter) { failures.push({ fenBefore, stats: r.stats }); break; }
        const bad = independentCheck(r.fenAfter);
        if (bad) invalid.push({ fenBefore, fenAfter: r.fenAfter, bad, event: r.event });
        rows.push(r.stats);
        try { g = new Chess(r.fenAfter); } catch (e) { break; }
        counter = 0; warned = false; gap = drawGap(grng);
      }
    }
  }

  // --- synthetic positions at fixed piece counts ---
  const NS = [3, 4, 6, 8, 9, 12, 13, 18, 24, 25, 30, 31, 32];
  const srng = M.makeRng(seedBase, 1, 'synth');
  for (const n of NS) {
    for (let i = 0; i < SYNTH_PER; i++) {
      const fen = n === 32 ? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' : synthPosition(srng, n);
      if (!fen) continue;
      const r = await runEvent(fen, seedBase + '-s' + n, i, eng, { budgetMs: BUDGET });
      r.stats.source = 'synth' + n;
      if (!r.fenAfter) { failures.push({ fenBefore: fen, stats: r.stats }); continue; }
      const bad = independentCheck(r.fenAfter);
      if (bad) invalid.push({ fenBefore: fen, fenAfter: r.fenAfter, bad, event: r.event });
      rows.push(r.stats);
    }
  }
  const startKinds = M.availableKinds(M.parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').b);
  fs.writeFileSync(outfile, JSON.stringify({ rows, failures, invalid, warnErrors, games, startKinds }));
  eng.terminate();
  console.log(tag, 'events', rows.length, 'failures', failures.length, 'invalid', invalid.length, 'warnErr', warnErrors.length);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
