// Challenger Chess game loop (DECISIONS.md 51): when an event is due, which one, and the take-turns balance.
// One instance per game. No page or storage access; the caller owns the board and the opponent.
import { Chess } from './lib/chess.js';
import { CONFIG } from './challenger-mutate.js';
import { Scheduler, chooseEvent } from './challenger-event.js';
import { createFilter } from './challenger-filter.js';

export class ChallengerGame {
  // seed: any string, fixes the schedule and the candidates. engine: evalWhite(fen, depth).
  constructor(seed, engine) {
    this.seed = seed;
    this.engine = engine;
    this.scheduler = new Scheduler(seed);
    this.events = 0;
    this.bias = 0; // running signed shift of this game's events, centipawns, White's side
    this.postponed = 0; // events in a row that found no candidate
  }

  /**
   * Call after every Black move with the position (White to move).
   * Returns {type: 'none'} | {type: 'warn'} | {type: 'event', fen, event, stats} | {type: 'over'}.
   * After an 'event' the caller continues from `fen` and starts its repetition history again.
   */
  async afterBlackMove(fen) {
    if (new Chess(fen).isGameOver()) return { type: 'over' };
    const due = this.scheduler.afterBlackMove();
    if (due !== 'event') return { type: due };
    return this.fire(fen);
  }

  /**
   * An event that is due is never dropped: if fire() throws (engine error or timeout), the event stays pending.
   * The caller starts a new engine and calls retry with the same position.
   */
  retry(fen, engine) {
    this.engine = engine;
    return this.fire(fen);
  }

  async fire(fen) {
    const result = await this.runEvent(fen);
    if (result.type === 'none' && result.fail === 'no_hard_valid_candidate' && this.postponed < 5) {
      this.postponed++; // a due event is not dropped: it waits, with a new warning
      this.scheduler.postpone();
      return { type: 'none', postponed: true };
    }
    this.postponed = 0;
    this.scheduler.eventDone();
    return result;
  }

  async runEvent(fen) {
    const t0 = Date.now();
    const filter = await createFilter(fen, this.engine, { takeTurns: true, bias: this.bias });
    let picked = null;
    const res = await chooseEvent(fen, this.seed, this.events + 1, {
      // the base evaluation counts against the event's time budget
      budgetMs: Math.max(1, CONFIG.FILTER_TIME_BUDGET_MS - (Date.now() - t0)),
      prefer: filter.prefer,
      accept: async (c, tier) => {
        const ok = await filter.accept(c, tier);
        if (ok) picked = c; // the chooser returns the last accepted candidate
        return ok;
      },
      fallback: async (all) => (picked = await filter.fallback(all)),
    });
    if (!res.fenAfter) return { type: 'none', fail: res.stats.fail };
    const shift = await filter.result(picked);
    this.events++;
    this.bias += shift.signed;
    res.stats.ms = Date.now() - t0;
    return { type: 'event', fen: res.fenAfter, event: res.event, stats: { ...res.stats, ...shift, bias: this.bias } };
  }
}
