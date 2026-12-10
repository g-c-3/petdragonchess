// Challenger Chess mutation core as a browser module (DECISIONS.md 39, 46): board model, availability, candidate
// generation and validators. Same logic as tools/challenger-proto/mutate.js; no page, engine or storage access.
import { Chess } from './lib/chess.js';

const CONFIG = {
  GAP_CHOICES: [{ moves: 4, weight: 0.2 }, { moves: 5, weight: 0.6 }, { moves: 6, weight: 0.2 }],
  MIN_GAP_FULL_MOVES: 4,
  MAX_PIECES: 32,
  ADD_BLOCKED_ABOVE: 30,
  DELETE_BLOCKED_AT_OR_BELOW: 8,
  ENDGAME_MAX: 12,
  HEAVY_MIN: 25,
  WEIGHTS: {
    endgame: { add: 0.70, swap: 0.25, del: 0.05 },
    balanced: { add: 1 / 3, swap: 1 / 3, del: 1 / 3 },
    heavy: { add: 0.10, swap: 0.45, del: 0.45 },
  },
  PIECE_WEIGHTS: { p: 0.35, n: 0.20, b: 0.20, r: 0.20, q: 0.05 },
  FILTER_DEPTH: 8,
  MAX_CANDIDATES: 25,
  RELAX_TIER_LIMITS_CP: [120, 150, 250],
  FILTER_TIME_BUDGET_MS: 2000,
  REJECT_SIDE_TO_MOVE_IN_CHECK: true,
  HANGING_GAIN_CP: 250,
  ALT_FAIR: false,
  ALT_MIN_CP: 20,
  CHECK_RULE: 'only_if_new',
};
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VAL = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };
const FILES = 'abcdefgh';
const TYPES = ['p', 'n', 'b', 'r', 'q'];

// ---------- seeded RNG ----------
function hashStr(s) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeRng(seed, idx, purpose) {
  const r = mulberry32(hashStr(seed + '|' + idx + '|' + purpose));
  const api = {
    next: r,
    int: (n) => Math.floor(r() * n),
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
    pick(a) { return a[Math.floor(r() * a.length)]; },
    weighted(items, wf) {
      const tot = items.reduce((s, x) => s + wf(x), 0);
      let t = r() * tot;
      for (const x of items) { t -= wf(x); if (t <= 0) return x; }
      return items[items.length - 1];
    },
  };
  return api;
}

// ---------- board ----------
function parseFen(fen) {
  const [pl, turn, castling, ep, half, full] = fen.split(' ');
  const b = {};
  pl.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += +ch;
      else { b[FILES[f] + (8 - i)] = { c: ch === ch.toUpperCase() ? 'w' : 'b', t: ch.toLowerCase() }; f++; }
    }
  });
  return { b, turn, castling, ep, half: +half, full: +full };
}
function placement(b) {
  const rows = [];
  for (let r = 8; r >= 1; r--) {
    let s = '', e = 0;
    for (let f = 0; f < 8; f++) {
      const p = b[FILES[f] + r];
      if (!p) e++;
      else { if (e) { s += e; e = 0; } s += p.c === 'w' ? p.t.toUpperCase() : p.t; }
    }
    if (e) s += e;
    rows.push(s);
  }
  return rows.join('/');
}
const clone = (b) => Object.assign({}, b);
const rankOf = (sq) => +sq[1];
const fileOf = (sq) => FILES.indexOf(sq[0]);
function counts(b) {
  const c = { w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 } };
  for (const sq in b) c[b[sq].c][b[sq].t]++;
  return c;
}
const total = (b) => Object.keys(b).length;
function slack(cc) {
  let extra = 0;
  for (const t of ['n', 'b', 'r', 'q']) extra += Math.max(0, cc[t] - START[t]);
  return 8 - cc.p - extra;
}
function materialOk(cc) {
  return cc.p <= 8 && (cc.p + cc.n + cc.b + cc.r + cc.q + cc.k) <= 16 && slack(cc) >= 0 && cc.k === 1;
}
function band(n) { return n <= CONFIG.ENDGAME_MAX ? 'endgame' : n >= CONFIG.HEAVY_MIN ? 'heavy' : 'balanced'; }
const squaresOf = (b, c, t) => Object.keys(b).filter((s) => b[s].c === c && b[s].t === t);
const mirror = (sq) => sq[0] + (9 - rankOf(sq));
const isLight = (sq) => (fileOf(sq) + rankOf(sq)) % 2 === 1;

// ---------- fix-ups ----------
function fixups(before, after, castling) {
  let out = '';
  const same = (sq) => before[sq] && after[sq] && before[sq].c === after[sq].c && before[sq].t === after[sq].t;
  const rule = [['K', 'e1', 'h1', 'w'], ['Q', 'e1', 'a1', 'w'], ['k', 'e8', 'h8', 'b'], ['q', 'e8', 'a8', 'b']];
  for (const [ch, ks, rs] of rule) {
    if (castling.includes(ch) && same(ks) && same(rs)) out += ch;
  }
  return out || '-';
}
function buildFen(b, castling, full) {
  return placement(b) + ' w ' + castling + ' - 0 ' + full;
}

// ---------- add availability ----------
function canAdd(cc, t) {
  if (t === 'p') return cc.p < 8 && slack(cc) >= 1;
  if (cc[t] < START[t]) return true;
  return slack(cc) >= 1;
}
function addPools(b, c, t) {
  const lo = c === 'w' ? (t === 'p' ? 2 : 1) : (t === 'p' ? 5 : 5);
  const hi = c === 'w' ? 4 : (t === 'p' ? 7 : 8);
  const out = [];
  for (let r = lo; r <= hi; r++) for (let f = 0; f < 8; f++) { const sq = FILES[f] + r; if (!b[sq]) out.push(sq); }
  return out;
}
function availableAddTypes(b) {
  const n = total(b);
  if (n > CONFIG.ADD_BLOCKED_ABOVE) return [];
  const cc = counts(b);
  return TYPES.filter((t) => canAdd(cc.w, t) && canAdd(cc.b, t) && addPools(b, 'w', t).length && addPools(b, 'b', t).length);
}
const SWAP_PAIRS = [['n', 'b'], ['r', 'n'], ['b', 'r'], ['q', 'r'], ['q', 'b'], ['q', 'n'], ['p', 'n'], ['p', 'b'], ['p', 'r'], ['p', 'q']];
function swapOptions(b, c, [x, y]) {
  const res = [];
  for (const sa of squaresOf(b, c, x)) for (const sb of squaresOf(b, c, y)) {
    const pawnSq = x === 'p' ? sa : y === 'p' ? sb : null;
    const pieceSq = x === 'p' ? sb : y === 'p' ? sa : null;
    if (pawnSq && (rankOf(pieceSq) < 2 || rankOf(pieceSq) > 7)) continue; // pawn lands on piece square
    res.push([sa, sb]);
  }
  return res;
}
function availableSwapPairs(b) {
  return SWAP_PAIRS.filter((p) => swapOptions(b, 'w', p).length && swapOptions(b, 'b', p).length);
}
function availableDelTypes(b) {
  if (total(b) <= CONFIG.DELETE_BLOCKED_AT_OR_BELOW) return [];
  const cc = counts(b);
  return TYPES.filter((t) => cc.w[t] >= 1 && cc.b[t] >= 1);
}
function availableKinds(b) {
  const k = [];
  if (availableAddTypes(b).length) k.push('add');
  if (availableSwapPairs(b).length) k.push('swap');
  if (availableDelTypes(b).length) k.push('del');
  return k;
}
function kindOrder(kinds, n, rng) {
  const w = CONFIG.WEIGHTS[band(n)];
  const left = kinds.slice(), out = [];
  while (left.length) {
    const k = rng.weighted(left, (x) => Math.max(w[x], 1e-6));
    out.push(k); left.splice(left.indexOf(k), 1);
  }
  return out;
}

// ---------- candidate generation ----------
const HOME = { n: ['b', 'g'], b: ['c', 'f'], r: ['a', 'h'], q: ['d'] };
function interleave(lists, rng, cap) {
  // lists: [{w, items}] drawn by weight, order inside list kept
  const out = [];
  const L = lists.map((l) => ({ w: l.w, items: l.items.slice() })).filter((l) => l.items.length);
  while (L.length && out.length < cap) {
    const l = rng.weighted(L, (x) => x.w);
    out.push(l.items.shift());
    if (!l.items.length) L.splice(L.indexOf(l), 1);
  }
  return out;
}
function genAdd(b, rng, cap = 200) {
  const cc = counts(b), lists = [];
  for (const t of availableAddTypes(b)) {
    const wp = addPools(b, 'w', t), bp = addPools(b, 'b', t);
    const restoring = cc.w[t] < START[t] && cc.b[t] < START[t];
    const seen = new Set(), items = [];
    const push = (ws, bs, rank) => {
      const key = ws + bs; if (seen.has(key)) return; seen.add(key);
      const lightMiss = (t === 'b') ? 0 : 0;
      items.push({ ws, bs, rank, lightMiss });
    };
    if (restoring && HOME[t]) {
      const hw = HOME[t].map((f) => f + '1').filter((s) => wp.includes(s));
      const hb = HOME[t].map((f) => f + '8').filter((s) => bp.includes(s));
      for (const w of rng.shuffle(hw.slice())) for (const bb of rng.shuffle(hb.slice())) push(w, bb, 0);
    }
    const mir = rng.shuffle(wp.filter((s) => bp.includes(mirror(s))));
    for (const w of mir) push(w, mirror(w), 1);
    const randPairs = [];
    for (let i = 0; i < 40; i++) randPairs.push([rng.pick(wp), rng.pick(bp)]);
    for (const [w, bb] of randPairs) push(w, bb, 2);
    if (t === 'b') {
      // prefer colour complex of the missing bishop (per side)
      const miss = (c) => {
        const have = squaresOf(b, c, 'b');
        if (have.length !== 1) return null;
        return isLight(have[0]) ? false : true; // true = light complex missing
      };
      const mw = miss('w'), mb = miss('b');
      for (const it of items) {
        it.lightMiss = (mw === null || isLight(it.ws) === mw ? 0 : 1) + (mb === null || isLight(it.bs) === mb ? 0 : 1);
      }
    }
    items.sort((a, c) => a.rank - c.rank || a.lightMiss - c.lightMiss);
    lists.push({
      w: CONFIG.PIECE_WEIGHTS[t],
      items: items.map((it) => {
        const nb = clone(b); nb[it.ws] = { c: 'w', t }; nb[it.bs] = { c: 'b', t };
        return { kind: 'add', types: [t], b: nb, desc: { t, ws: it.ws, bs: it.bs, restored: restoring } };
      }),
    });
  }
  return interleave(lists, rng, cap);
}
function genSwap(b, rng, cap = 200) {
  const lists = [];
  for (const pair of availableSwapPairs(b)) {
    const wo = swapOptions(b, 'w', pair), bo = swapOptions(b, 'b', pair);
    const items = [];
    const seen = new Set();
    const tries = Math.min(60, wo.length * bo.length);
    let guard = 0;
    while (items.length < tries && guard++ < 400) {
      const w = rng.pick(wo), bb = rng.pick(bo), key = w.join() + bb.join();
      if (seen.has(key)) continue; seen.add(key);
      const nb = clone(b);
      const sw = (s) => { const t = nb[s[0]]; nb[s[0]] = nb[s[1]]; nb[s[1]] = t; };
      sw(w); sw(bb);
      items.push({ kind: 'swap', types: pair, b: nb, desc: { pair, w, bb } });
    }
    lists.push({ w: (CONFIG.PIECE_WEIGHTS[pair[0]] + CONFIG.PIECE_WEIGHTS[pair[1]]) / 2, items });
  }
  return interleave(lists, rng, cap);
}
function genDel(b, rng, cap = 200) {
  const lists = [];
  for (const t of availableDelTypes(b)) {
    const ws = squaresOf(b, 'w', t), bs = squaresOf(b, 'b', t);
    const items = [], seen = new Set();
    const tries = Math.min(60, ws.length * bs.length);
    let guard = 0;
    while (items.length < tries && guard++ < 400) {
      const w = rng.pick(ws), bb = rng.pick(bs), key = w + bb;
      if (seen.has(key)) continue; seen.add(key);
      const nb = clone(b); delete nb[w]; delete nb[bb];
      items.push({ kind: 'del', types: [t], b: nb, desc: { t, ws: w, bs: bb } });
    }
    lists.push({ w: CONFIG.PIECE_WEIGHTS[t], items });
  }
  return interleave(lists, rng, cap);
}
const GEN = { add: genAdd, swap: genSwap, del: genDel };

// ---------- validators ----------
function kingSq(b, c) { return Object.keys(b).find((s) => b[s].c === c && b[s].t === 'k'); }
const KN_OFF = [[-1, -2], [1, -2], [-2, -1], [2, -1], [-2, 1], [2, 1], [-1, 2], [1, 2]];
const KG_OFF = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const DIAG = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
// Pieces of colour `by` attacking a square, as sorted strings like 'e1bq' (square, colour, type).
function attackersOf(b, sq, by) {
  const f = FILES.indexOf(sq[0]), r = +sq[1], out = [];
  const hit = (ff, rr, ts) => {
    const p = ff >= 0 && ff < 8 && rr >= 1 && rr <= 8 ? b[FILES[ff] + rr] : null;
    if (p && p.c === by && ts.includes(p.t)) out.push(FILES[ff] + rr + p.c + p.t);
  };
  const pr = by === 'w' ? r - 1 : r + 1;
  hit(f - 1, pr, 'p'); hit(f + 1, pr, 'p');
  for (const [df, dr] of KN_OFF) hit(f + df, r + dr, 'n');
  for (const [df, dr] of KG_OFF) hit(f + df, r + dr, 'k');
  for (const [dirs, ts] of [[DIAG, 'bq'], [ORTH, 'rq']]) {
    for (const [df, dr] of dirs) {
      let ff = f + df, rr = r + dr;
      while (ff >= 0 && ff < 8 && rr >= 1 && rr <= 8) {
        if (b[FILES[ff] + rr]) { hit(ff, rr, ts); break; }
        ff += df; rr += dr;
      }
    }
  }
  return out.sort();
}
// The pieces giving check to White's king (the side to move after an event), empty when White is not in check.
function whiteCheckers(b) { return attackersOf(b, kingSq(b, 'w'), 'b'); }
// baseCheckers (optional): the check against White before the event; a mutation may not disturb it (DECISIONS.md 61).
function hardValidate(b, full, baseCheckers) {
  const cc = counts(b);
  if (cc.w.k !== 1 || cc.b.k !== 1) return 'kings';
  for (const sq in b) if (b[sq].t === 'p' && (rankOf(sq) === 1 || rankOf(sq) === 8)) return 'pawn_rank';
  if (total(b) > CONFIG.MAX_PIECES) return 'cap32';
  if (!materialOk(cc.w) || !materialOk(cc.b)) return 'reachable';
  let g;
  try { g = new Chess(buildFen(b, '-', full)); } catch (e) { return 'load'; }
  if (g.isAttacked(kingSq(b, 'b'), 'w')) return 'opp_in_check';
  if (baseCheckers && whiteCheckers(b).join() !== baseCheckers.join()) return 'check_changed';
  if (g.moves().length === 0) return 'no_moves';
  return null;
}
function softValidate(b, full, baseInCheck) {
  const g = new Chess(buildFen(b, '-', full));
  if (CONFIG.REJECT_SIDE_TO_MOVE_IN_CHECK && g.inCheck() && !(CONFIG.CHECK_RULE === 'only_if_new' && baseInCheck)) return 'stm_in_check';
  if (g.isInsufficientMaterial()) return 'insufficient';
  return null;
}
function hangs(fen) {
  const g = new Chess(fen);
  for (const m of g.moves({ verbose: true })) {
    if (!m.captured) continue;
    const victim = VAL[m.captured], att = VAL[m.piece];
    g.move(m);
    const rec = g.moves({ verbose: true }).some((x) => x.to === m.to && x.captured);
    g.undo();
    const gain = victim - (rec ? att : 0);
    if (gain >= CONFIG.HANGING_GAIN_CP) return true;
  }
  return false;
}

export {
  CONFIG, START, FILES, TYPES, makeRng, parseFen, placement, buildFen, fixups, clone, counts, total, band,
  availableKinds, kindOrder, GEN, hardValidate, softValidate, hangs, squaresOf, kingSq,
  availableAddTypes, availableSwapPairs, availableDelTypes, hashStr, attackersOf, whiteCheckers,
};
