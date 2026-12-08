// Checks the browser fairness filter against the prototype with the real engine.
// Run: npm install && node test-filter.mjs [games] [takeTurns 0|1]. Not part of the APK.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const A = path.resolve(import.meta.dirname, '../../app/src/main/assets');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chfl-'));
fs.mkdirSync(path.join(tmp, 'lib'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
for (const f of ['challenger-mutate.js', 'challenger-event.js', 'challenger-filter.js', 'lib/chess.js']) fs.copyFileSync(path.join(A, f), path.join(tmp, f));
const load = (f) => import(pathToFileURL(path.join(tmp, f)).href);
const ev = await load('challenger-event.js'), fl = await load('challenger-filter.js');
const proto = require('./mutate.js');
const { Engine, runEvent } = require('./pipeline.js');
const { Chess } = require('chess.js');

const real = new Engine();
await real.init();
const memo = new Map(); // both sides must see identical scores
const engine = { async evalWhite(f, d) { const k = d + f; if (!memo.has(k)) memo.set(k, await real.evalWhite(f, d)); return memo.get(k); } };
const games = +(process.argv[2] || 6), takeTurns = process.argv[3] === '1';
proto.CONFIG.ALT_FAIR = takeTurns;

let n = 0, same = 0, guarded = 0, mateLeft = 0, bad = 0, bias = 0, maxMs = 0, sumMs = 0;
const tiers = [0, 0, 0, 0];
for (let g = 0; g < games; g++) {
  const rng = proto.makeRng('fl', g, 'game');
  const chess = new Chess();
  for (let ply = 0; ply < 80 && !chess.isGameOver(); ply++) {
    const mv = chess.moves();
    chess.move(mv[rng.int(mv.length)]);
    if (chess.turn() !== 'w' || ply < 7 || ply % 10 !== 7) continue;
    const fen = chess.fen();
    n++;
    const p = await runEvent(fen, 'fl', n, engine, { budgetMs: 1e9, state: { bias } });
    const t0 = Date.now();
    const f = await fl.createFilter(fen, engine, { takeTurns, bias });
    let picked;
    const r = await ev.chooseEvent(fen, 'fl', n, {
      budgetMs: 1e9, prefer: f.prefer,
      accept: async (c, t) => { const ok = await f.accept(c, t); if (ok) picked = c; return ok; },
      fallback: async (all) => (picked = await f.fallback(all)),
    });
    const ms = Date.now() - t0; sumMs += ms; maxMs = Math.max(maxMs, ms);
    if (!r.fenAfter) { bad++; console.log('FAIL skipped', fen); continue; }
    const res = await f.result(picked);
    tiers[r.stats.tier]++;
    if (res.mate) mateLeft++;
    if (r.stats.tier < 3 && res.shift > proto.CONFIG.RELAX_TIER_LIMITS_CP[r.stats.tier]) { bad++; console.log('FAIL limit', fen); }
    if (r.fenAfter === p.fenAfter) same++;
    else if (r.stats.tier === 3 && p.stats.tier === 3) guarded++;
    else { bad++; console.log('FAIL differs', fen, r.stats.tier, p.stats.tier); }
    bias += res.signed;
  }
}
console.log(`filter: ${n} events, same as prototype ${same}, tier 3 guard differences ${guarded}, tiers ${tiers.join('/')}, new mates left ${mateLeft}, final balance ${bias} cp, ms avg ${Math.round(sumMs / n)} max ${maxMs} (memo-assisted, not a timing)`);
real.terminate();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `FAILED ${bad}` : 'all checks passed');
process.exit(bad ? 1 : 0);
