// Plays engine games through the browser game loop. Run: npm install && node test-game.mjs [games] [first]
// Not part of the APK.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const A = path.resolve(import.meta.dirname, '../../app/src/main/assets');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chgm-'));
fs.mkdirSync(path.join(tmp, 'lib'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
for (const f of ['challenger-mutate.js', 'challenger-event.js', 'challenger-filter.js', 'challenger-game.js', 'lib/chess.js']) fs.copyFileSync(path.join(A, f), path.join(tmp, f));
const { ChallengerGame } = await import(pathToFileURL(path.join(tmp, 'challenger-game.js')).href);
const { Engine } = require('./pipeline.js');
const { Chess } = require('chess.js');
const proto = require('./mutate.js');

const engine = new Engine();
await engine.init();
const games = +(process.argv[2] || 2), first = +(process.argv[3] || 0);
const tiers = [0, 0, 0, 0], times = [], balances = [];
let bad = 0, warned = false, mates = 0;
for (let g = first; g < first + games; g++) {
  const game = new ChallengerGame('gm-' + g, engine), rng = proto.makeRng('gm', g, 'move');
  let chess = new Chess();
  for (let ply = 0; ply < 160 && !chess.isGameOver(); ply++) {
    // engine moves, one in five random, so that games differ
    if (rng.int(5) === 0) { const mv = chess.moves(); chess.move(mv[rng.int(mv.length)]); }
    else { const u = await engine.bestMove(chess.fen(), 6); chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); }
    if (chess.turn() !== 'w') continue;
    const r = await game.afterBlackMove(chess.fen());
    if (r.type === 'event') {
      if (!warned) bad++;
      try { chess = new Chess(r.fen); } catch (e) { bad++; break; }
      tiers[r.stats.tier]++; times.push(r.stats.ms); balances.push(Math.abs(r.stats.bias)); if (r.stats.mate) mates++;
    }
    warned = r.type === 'warn';
  }
}
// an engine error keeps the event, and the retry gives the same event
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const flat = { evalWhite: async () => ({ e: 0, mate: false }) };
const broken = { evalWhite: async () => { throw new Error('down'); } };
const until = async (g) => { let r; do r = await g.afterBlackMove(START); while (r.type !== 'event'); return r; };
const wanted = await until(new ChallengerGame('err', flat));
const hurt = new ChallengerGame('err', broken);
let failed = false;
try { await until(hurt); } catch (e) { failed = true; }
const again = await hurt.retry(START, flat);
if (!failed || again.type !== 'event' || again.fen !== wanted.fen || hurt.events !== 1) { bad++; console.log('FAIL retry'); }
console.log(JSON.stringify({ events: times.length, tiers, times, balances, mates, bad }));
engine.terminate();
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
