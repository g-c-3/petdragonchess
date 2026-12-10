// Runs the app's event picker (app assets) on positions read from stdin, one JSON object per line:
// {"fen": ..., "seed": ..., "idx": ..., "rejectP": 0..1}. Prints one JSON object per line with the chosen event.
// rejectP makes the fairness filter reject that share of candidates, which pushes the picker into its relaxed tiers.
// Used by tools/check_mutations.py. Not part of the APK.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';

const A = path.resolve(import.meta.dirname, '../../app/src/main/assets');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chdrv-'));
fs.mkdirSync(path.join(tmp, 'lib'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
for (const f of ['challenger-mutate.js', 'challenger-event.js', 'lib/chess.js']) fs.copyFileSync(path.join(A, f), path.join(tmp, f));
const ev = await import(pathToFileURL(path.join(tmp, 'challenger-event.js')).href);
const M = await import(pathToFileURL(path.join(tmp, 'challenger-mutate.js')).href);

const rl = readline.createInterface({ input: process.stdin });
for await (const line of rl) {
  if (!line.trim()) continue;
  const { fen, seed, idx, rejectP = 0 } = JSON.parse(line);
  const rng = M.makeRng(seed, idx, 'reject');
  const accept = rejectP > 0 ? async () => rng.next() >= rejectP : undefined;
  const r = await ev.chooseEvent(fen, seed, idx, accept ? { accept } : {});
  console.log(JSON.stringify({
    fenAfter: r.fenAfter, kind: r.event ? r.event.kind : null, tier: r.event ? r.event.tier : null,
    fail: r.stats.fail || null, baseInCheck: !!r.stats.baseInCheck,
  }));
}
fs.rmSync(tmp, { recursive: true, force: true });
