// Challenger Chess scheduler and chooser as a browser module (DECISIONS.md 39, 49). Same logic as the scheduler in
// tools/challenger-proto/proto.js and the tier walk of pipeline.js, the engine filter
// (challenger-filter.js) plugs in through opts.accept, opts.prefer and opts.fallback. No page, engine or storage access.
import { Chess } from './lib/chess.js';
import * as M from './challenger-mutate.js';

const { CONFIG } = M;

// Gap in full moves between two events: 4, 5 or 6 with the configured weights, never below the minimum.
export function drawGap(rng) {
  const g = rng.weighted(CONFIG.GAP_CHOICES, (x) => x.weight).moves;
  return Math.max(g, CONFIG.MIN_GAP_FULL_MOVES);
}

// Counts Black's finished moves. 'warn' comes one move before 'event'; after an event the next gap is drawn.
export class Scheduler {
  constructor(seed) {
    this.rng = M.makeRng(seed, 0, 'gap');
    this.gap = drawGap(this.rng);
    this.counter = 0;
  }
  afterBlackMove() {
    this.counter++;
    if (this.counter === this.gap - 1) return 'warn';
    if (this.counter === this.gap) return 'event';
    return 'none';
  }
  eventDone() {
    this.counter = 0;
    this.gap = drawGap(this.rng);
  }
  // No event could be made now: warn again on the next move and make it on the one after (DECISIONS.md 61).
  postpone() {
    this.counter = this.gap - 2;
  }
}

/**
 * One event for a position (White to move, after Black's move). Never skips while a hard-valid candidate exists.
 * Kinds are tried in the rolled order; within a kind tier 0 and 1 need the soft rules, tier 2 only the hard rules.
 * opts.accept(candidate, tier) -> boolean (default: accept) is the fairness filter.
 * opts.prefer(candidate) -> boolean (optional) is tried first in tier 0.
 * opts.fallback(hardValidCandidates) -> candidate (default: the first) picks the tier 3 candidate.
 * Returns {fenAfter, event, stats}; fenAfter is null only when no event is possible.
 */
export async function chooseEvent(fenBefore, seed, idx, opts = {}) {
  const t0 = Date.now();
  const budget = opts.budgetMs || CONFIG.FILTER_TIME_BUDGET_MS;
  const accept = opts.accept || (() => true);
  const rng = M.makeRng(seed, idx, 'event');
  const st = M.parseFen(fenBefore);
  const b0 = st.b;
  const n = M.total(b0);
  const stats = { n, band: M.band(n), rejects: {}, tier: null, rolled: null, final: null, switched: false, addBlocked: false };
  const rej = (k) => { stats.rejects[k] = (stats.rejects[k] || 0) + 1; };

  const kinds = M.availableKinds(b0);
  stats.addBlocked = !kinds.includes('add');
  stats.kindsAvailable = kinds.slice();
  if (!kinds.length) { stats.fail = 'no_kind_available'; return { fenAfter: null, event: null, stats }; }
  const order = M.kindOrder(kinds, n, rng);
  stats.rolled = order[0];

  const baseInCheck = new Chess(fenBefore).inCheck();
  const baseCk = M.whiteCheckers(b0);
  stats.baseInCheck = baseInCheck;
  const allHard = [];
  const finish = (c, tier) => {
    stats.tier = tier; stats.final = c.kind; stats.switched = c.kind !== order[0]; stats.ms = Date.now() - t0;
    return { fenAfter: M.buildFen(c.b, c.castling, st.full), event: { kind: c.kind, types: c.types, desc: c.desc, tier }, stats };
  };

  let over = false;
  for (const kind of order) {
    const pool = [];
    for (const c of M.GEN[kind](b0, rng)) {
      const r = M.hardValidate(c.b, st.full, baseCk);
      if (r) { rej('hard:' + r); continue; }
      c.castling = M.fixups(b0, c.b, st.castling);
      pool.push(c); allHard.push(c);
      if (pool.length >= CONFIG.MAX_CANDIDATES) break;
    }
    if (!pool.length) continue;
    for (let tier = 0; tier <= 2 && !over; tier++) {
      // Tier 0 with a preference: first only preferred candidates, then any.
      for (const needPref of tier === 0 && opts.prefer ? [true, false] : [false]) for (const c of pool) {
        if (tier < 2) {
          if (c._soft === undefined) c._soft = M.softValidate(c.b, st.full, baseInCheck) || null;
          if (c._soft) { if (tier === 0) rej('soft:' + c._soft); continue; }
        }
        if (Date.now() - t0 > budget) { over = true; break; }
        if (!(await accept(c, tier))) continue;
        if (needPref && !opts.prefer(c)) continue;
        return finish(c, tier);
      }
    }
    if (over) break;
  }
  if (allHard.length) {
    const best = opts.fallback ? await opts.fallback(allHard) : allHard[0];
    return finish(best, 3);
  }
  stats.fail = 'no_hard_valid_candidate'; stats.ms = Date.now() - t0;
  return { fenAfter: null, event: null, stats };
}
