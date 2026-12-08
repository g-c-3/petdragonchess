// Checks the browser scheduler and chooser (app assets) against the prototype. Run: npm install && node test-event.mjs
// Not part of the APK.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const A = path.resolve(import.meta.dirname, '../../app/src/main/assets');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chev-'));
fs.mkdirSync(path.join(tmp, 'lib'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
for (const f of ['challenger-mutate.js', 'challenger-event.js', 'lib/chess.js']) fs.copyFileSync(path.join(A, f), path.join(tmp, f));
const ev = await import(pathToFileURL(path.join(tmp, 'challenger-event.js')).href);
const port = await import(pathToFileURL(path.join(tmp, 'challenger-mutate.js')).href);
const proto = require('./mutate.js');
const { Chess } = require('chess.js');

let bad = 0;
const fail = (m) => { bad++; if (bad <= 8) console.log('FAIL', m); };

// 1. Scheduler: warn right before every event, gaps 4 to 6, same gap sequence as the prototype, weights near 20/60/20.
const gapCount = { 4: 0, 5: 0, 6: 0 };
let events = 0;
for (let s = 0; s < 400; s++) {
  const seed = 'sched-' + s;
  const sch = new ev.Scheduler(seed);
  const grng = proto.makeRng(seed, 0, 'gap');
  let expectGap = Math.max(proto.CONFIG.GAP_CHOICES ? grng.weighted(proto.CONFIG.GAP_CHOICES, (x) => x.weight).moves : 0, proto.CONFIG.MIN_GAP_FULL_MOVES);
  let prev = 'none', since = 0;
  for (let m = 0; m < 70; m++) {
    const r = sch.afterBlackMove();
    since++;
    if (r === 'event') {
      events++;
      if (prev !== 'warn') fail('event without warning ' + seed);
      if (since !== expectGap) fail(`gap ${since} expected ${expectGap} ${seed}`);
      if (since < 4 || since > 6) fail('gap out of range ' + since);
      gapCount[since]++;
      sch.eventDone(); since = 0;
      expectGap = Math.max(grng.weighted(proto.CONFIG.GAP_CHOICES, (x) => x.weight).moves, proto.CONFIG.MIN_GAP_FULL_MOVES);
    } else if (r === 'warn' && prev === 'warn') fail('double warning');
    prev = r;
  }
}
const tot = events;
console.log(`scheduler: ${tot} events, gaps 4/5/6 = ${(100 * gapCount[4] / tot).toFixed(1)} / ${(100 * gapCount[5] / tot).toFixed(1)} / ${(100 * gapCount[6] / tot).toFixed(1)} %`);
if (Math.abs(gapCount[5] / tot - 0.6) > 0.05) fail('gap weights off');

// 2. Chooser on positions from random games (White to move after Black's move).
function independentCheck(fen) {
  const st = port.parseFen(fen), c = port.counts(st.b);
  let g;
  try { g = new Chess(fen); } catch (e) { return 'load'; }
  if (c.w.k !== 1 || c.b.k !== 1) return 'kings';
  if (port.total(st.b) > 32) return 'cap32';
  for (const sq in st.b) if (st.b[sq].t === 'p' && (sq[1] === '1' || sq[1] === '8')) return 'pawn_rank';
  if (g.isAttacked(port.kingSq(st.b, 'b'), 'w')) return 'opp_in_check';
  if (g.moves().length === 0) return 'no_moves';
  return null;
}
const tiers = [0, 0, 0, 0], kindsSeen = { add: 0, swap: 0, del: 0 };
let positions = 0, orderCompared = 0, t0 = Date.now(), maxMs = 0;
const games = +(process.argv[2] || 40);
for (let g = 0; g < games; g++) {
  const rng = port.makeRng('ev', g, 'game');
  const chess = new Chess();
  for (let ply = 0; ply < 100 && !chess.isGameOver(); ply++) {
    const mv = chess.moves();
    chess.move(mv[rng.int(mv.length)]);
    if (chess.turn() !== 'w' || ply < 7 || ply % 6 !== 1) continue;
    const fen = chess.fen();
    positions++;
    const bq = port.parseFen(fen).b, bp = proto.parseFen(fen).b;
    const kinds = port.availableKinds(bq);
    if (kinds.length) {
      const o1 = port.kindOrder(kinds, port.total(bq), port.makeRng('ko', positions, 'k'));
      const o2 = proto.kindOrder(proto.availableKinds(bp), proto.total(bp), proto.makeRng('ko', positions, 'k'));
      orderCompared++;
      if (JSON.stringify(o1) !== JSON.stringify(o2)) fail('kindOrder ' + fen);
    }
    const r1 = await ev.chooseEvent(fen, 'ev', positions);
    const r2 = await ev.chooseEvent(fen, 'ev', positions);
    if (!r1.fenAfter) { fail('event skipped ' + fen + ' ' + JSON.stringify(r1.stats.fail)); continue; }
    if (r1.fenAfter !== r2.fenAfter) fail('not deterministic ' + fen);
    const why = independentCheck(r1.fenAfter);
    if (why) fail('invalid ' + why + ' ' + fen + ' -> ' + r1.fenAfter);
    tiers[r1.stats.tier]++; kindsSeen[r1.event.kind]++;
    maxMs = Math.max(maxMs, r1.stats.ms);
  }
}
console.log(`chooser: ${positions} positions, tiers ${tiers.join('/')}, kinds ${JSON.stringify(kindsSeen)}, kindOrder compared ${orderCompared}, max ${maxMs} ms, ${Date.now() - t0} ms total`);

// 3. Hooks: a filter that rejects everything in tiers 0 to 2 ends in tier 3 with the fallback candidate.
{
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
  const r = await ev.chooseEvent(fen, 'hook', 1, { accept: () => false, fallback: (all) => all[all.length - 1] });
  if (r.stats.tier !== 3 || !r.fenAfter) fail('hook tier 3');
  const r2 = await ev.chooseEvent(fen, 'hook', 1, { accept: async () => false, budgetMs: 1 });
  if (!r2.fenAfter) fail('hook with budget');
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `FAILED ${bad}` : 'all checks passed');
process.exit(bad ? 1 : 0);
