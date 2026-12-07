// Parity test: the browser module (app assets) must give the same results as mutate.js on the same seeded positions.
// Run: npm install && node test-core.mjs [games]. Not part of the APK.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const A = path.resolve(import.meta.dirname, '../../app/src/main/assets');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chmut-'));
fs.mkdirSync(path.join(tmp, 'lib'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
fs.copyFileSync(path.join(A, 'challenger-mutate.js'), path.join(tmp, 'challenger-mutate.js'));
fs.copyFileSync(path.join(A, 'lib/chess.js'), path.join(tmp, 'lib/chess.js'));
const port = await import(pathToFileURL(path.join(tmp, 'challenger-mutate.js')).href);
const proto = require('./mutate.js');
const { Chess } = require('chess.js');

const games = +(process.argv[2] || 20);
let positions = 0, compared = 0, bad = 0;
const fail = (msg) => { bad++; if (bad <= 5) console.log('MISMATCH', msg); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const startB = port.parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').b;
if (port.availableAddTypes(startB).length !== 0) fail('add available at the start position');

for (let g = 0; g < games; g++) {
  const rng = port.makeRng('core', g, 'game');
  const chess = new Chess();
  for (let ply = 0; ply < 90 && !chess.isGameOver(); ply++) {
    const mv = chess.moves();
    chess.move(mv[rng.int(mv.length)]);
    if (ply % 4 !== 3) continue;
    const fen = chess.fen();
    const bp = proto.parseFen(fen).b, bq = port.parseFen(fen).b;
    positions++;
    if (!same(bp, bq)) { fail('parseFen ' + fen); continue; }
    const kp = proto.availableKinds(bp), kq = port.availableKinds(bq);
    compared++;
    if (!same(kp, kq)) { fail('kinds ' + fen); continue; }
    for (const k of kq) {
      const lp = proto.GEN[k](bp, proto.makeRng('s', g * 1000 + ply, k));
      const lq = port.GEN[k](bq, port.makeRng('s', g * 1000 + ply, k));
      compared++;
      if (!same(lp.map((c) => [c.kind, c.types, proto.placement(c.b)]), lq.map((c) => [c.kind, c.types, port.placement(c.b)]))) { fail('gen ' + k + ' ' + fen); continue; }
      for (let i = 0; i < Math.min(15, lq.length); i++) {
        const hp = proto.hardValidate(lp[i].b, 12), hq = port.hardValidate(lq[i].b, 12);
        compared++;
        if (hp !== hq) { fail('hard ' + fen); continue; }
        if (hq) continue;
        const sp = proto.softValidate(lp[i].b, 12, false), sq = port.softValidate(lq[i].b, 12, false);
        const gp = proto.hangs(proto.buildFen(lp[i].b, '-', 12)), gq = port.hangs(port.buildFen(lq[i].b, '-', 12));
        compared += 2;
        if (sp !== sq || gp !== gq) fail('soft/hangs ' + fen);
      }
    }
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`positions ${positions}, comparisons ${compared}, mismatches ${bad}`);
process.exit(bad ? 1 : 0);
