'use strict';
const fs = require('fs');
const files = process.argv.slice(2);
let rows = [], failures = [], invalid = [], warnErrors = [], games = 0, startKinds = null;
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f)); rows = rows.concat(d.rows); failures = failures.concat(d.failures);
  invalid = invalid.concat(d.invalid); warnErrors = warnErrors.concat(d.warnErrors); games += d.games; startKinds = d.startKinds;
}
const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '0.0') + '%';
const q = (arr, p) => { if (!arr.length) return 0; const s = arr.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const out = [];
const p = (s) => out.push(s);
p(`Events produced: ${rows.length}; failed (no event): ${failures.length}; invalid positions: ${invalid.length}; scheduler warning errors: ${warnErrors.length}; self-play games: ${games}`);
p(`Add possible at the start position: ${startKinds.includes('add')} (kinds: ${startKinds.join(',')})`);
const tiers = [0, 1, 2, 3].map((t) => rows.filter((r) => r.tier === t).length);
p(`Tier use: t0 ${tiers[0]} (${pct(tiers[0], rows.length)}), t1 ${tiers[1]}, t2 ${tiers[2]}, t3 ${tiers[3]}`);
const self = rows.filter((r) => r.source === 'self' || r.source === 'eng'), syn = rows.filter((r) => r.source !== 'self');
for (const [name, set] of [['self-play', self], ['synthetic', syn]]) {
  const t0 = set.filter((r) => r.tier === 0).length;
  p(`  ${name}: ${set.length} events, tier 0: ${pct(t0, set.length)}, switched kind: ${pct(set.filter((r) => r.switched).length, set.length)}`);
}
p(`Events over the 2000 ms budget: ${rows.filter((r) => r.ms > 2000).length}`);
p(`Events where White was already in check before the event: ${rows.filter((r) => r.baseInCheck).length} (${pct(rows.filter((r) => r.baseInCheck).length, rows.length)})`);
const ba = rows.filter((r) => r.biasAfter !== undefined).map((r) => r.biasAfter);
const pa = rows.filter((r) => r.prefActive);
p(`Running balance after each event (cp, absolute, self-play): median ${q(ba, 0.5)}, p90 ${q(ba, 0.9)}, p99 ${q(ba, 0.99)}, mean ${avg(ba).toFixed(0)}`);
p(`Take-turns preference active in ${pa.length} events; honoured in ${pct(pa.filter((r) => r.prefHonored).length, pa.length)}`);
const ms = rows.map((r) => r.ms), ev = rows.map((r) => r.evals);
p(`Time per event (desktop sandbox, 1 core): avg ${avg(ms).toFixed(0)} ms, p95 ${q(ms, 0.95)} ms, max ${Math.max(...ms)} ms; engine evals per event avg ${avg(ev).toFixed(1)}`);
p('Event mix per band (final kind) and Add availability:');
for (const b of ['endgame', 'balanced', 'heavy']) {
  const s = rows.filter((r) => r.band === b);
  const k = (x) => s.filter((r) => r.final === x).length;
  p(`  ${b}: n=${s.length} add ${pct(k('add'), s.length)} swap ${pct(k('swap'), s.length)} del ${pct(k('del'), s.length)}; add blocked ${pct(s.filter((r) => r.addBlocked).length, s.length)}; rolled add ${pct(s.filter((r) => r.rolled === 'add').length, s.length)}`);
}
p('Rejections (all candidates):');
const rj = {}; for (const r of rows) for (const k in r.rejects) rj[k] = (rj[k] || 0) + r.rejects[k];
const totRej = Object.values(rj).reduce((a, b) => a + b, 0);
for (const k of Object.keys(rj).sort((a, b) => rj[b] - rj[a])) p(`  ${k}: ${rj[k]} (${pct(rj[k], totRej)})`);
const sh = rows.filter((r) => r.shift !== null && r.shift !== undefined && r.shift < 1e5).map((r) => r.shift);
const t0sh = rows.filter((r) => r.tier === 0).map((r) => r.shift);
p(`Eval shift of accepted events (cp): median ${q(sh, 0.5)}, p90 ${q(sh, 0.9)}, max ${Math.max(...sh)}; tier 0 max ${Math.max(...t0sh)} (limit 80)`);
const bins = [0, 20, 40, 60, 80, 150, 250, 1e9]; const hist = [];
for (let i = 0; i < bins.length - 1; i++) hist.push(`${bins[i]}-${bins[i + 1] === 1e9 ? '+' : bins[i + 1]}: ${sh.filter((x) => x >= bins[i] && x < bins[i + 1]).length}`);
p('Shift histogram: ' + hist.join(' | '));
p('By synthetic piece count (events, tier0 %, avg ms, final kinds a/s/d):');
for (const n of [3, 4, 6, 8, 9, 12, 13, 18, 24, 25, 30, 31, 32]) {
  const s = rows.filter((r) => r.source === 'synth' + n); if (!s.length) continue;
  const k = (x) => s.filter((r) => r.final === x).length;
  p(`  n=${n}: ${s.length} events, tier0 ${pct(s.filter((r) => r.tier === 0).length, s.length)}, ${avg(s.map((r) => r.ms)).toFixed(0)} ms, ${k('add')}/${k('swap')}/${k('del')}`);
}
if (failures.length) { p('FAILURES (first 3):'); for (const f of failures.slice(0, 3)) p('  ' + JSON.stringify({ fen: f.fenBefore, st: f.stats })); }
if (invalid.length) { p('INVALID (first 3):'); for (const f of invalid.slice(0, 3)) p('  ' + JSON.stringify(f)); }
if (warnErrors.length) p('WARN ERRORS: ' + warnErrors.slice(0, 3).join('; '));
console.log(out.join('\n'));
