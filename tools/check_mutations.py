#!/usr/bin/env python3
"""Mutation checker for Challenger Chess (DECISIONS.md 61). Build tooling, not part of the APK; no pip packages.

Plays random games to get positions with White to move after Black's move, asks the app's own event picker
(tools/challenger-proto/choose-driver.mjs, run with node) for one mutation each, and verifies the result with an
independent move generator written here (proved by perft counts, --selftest):

  1. the check against White is not disturbed: the same pieces give check before and after (none, or the same ones);
  2. White's next move is not checkmate and not stalemate (White has a legal move);
  3. Black's king is not attacked (the side not to move cannot be in check).

Usage: python3 tools/check_mutations.py [--n 1500] [--seed 1] [--reject 0.0] [--in-check-share 0.0] [--selftest]
Exit code 1 when a rule is broken or the selftest fails. --reject 0.7 makes the fairness filter reject most candidates,
which pushes the picker into its relaxed tiers where earlier rule breaks came from.
"""
import argparse, collections, json, pathlib, random, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DRIVER = ROOT / "tools/challenger-proto/choose-driver.mjs"
START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
KN = [(-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1)]
KG = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
BD = [(-1, -1), (-1, 1), (1, -1), (1, 1)]
RD = [(-1, 0), (1, 0), (0, -1), (0, 1)]


def is_white(p): return p.isupper()


class Pos:
    __slots__ = ("b", "turn", "castle", "ep", "half", "full")

    def __init__(self, b, turn, castle, ep, half, full):
        self.b, self.turn, self.castle, self.ep, self.half, self.full = b, turn, castle, ep, half, full


def parse(fen):
    f = fen.split()
    b = []
    for row in f[0].split("/"):
        for c in row:
            b.extend([""] * int(c)) if c.isdigit() else b.append(c)
    assert len(b) == 64, fen
    ep = -1 if f[3] == "-" else (8 - int(f[3][1])) * 8 + ord(f[3][0]) - 97
    return Pos(b, f[1], "" if f[2] == "-" else f[2], ep, int(f[4]), int(f[5]))


def to_fen(p):
    rows = []
    for r in range(8):
        s, e = "", 0
        for c in p.b[r * 8:r * 8 + 8]:
            if c: s += (str(e) if e else "") + c; e = 0
            else: e += 1
        rows.append(s + (str(e) if e else ""))
    ep = "-" if p.ep < 0 else "abcdefgh"[p.ep % 8] + str(8 - p.ep // 8)
    return "%s %s %s %s %d %d" % ("/".join(rows), p.turn, p.castle or "-", ep, p.half, p.full)


def attackers(b, sq, by):
    """Pieces of colour `by` ('w' or 'b') attacking square sq, as a frozenset of (square, piece)."""
    r, f = divmod(sq, 8)
    out = []
    pawn, knight, king, bishop, rook, queen = ("P", "N", "K", "B", "R", "Q") if by == "w" else ("p", "n", "k", "b", "r", "q")
    pr = r + 1 if by == "w" else r - 1
    for df in (-1, 1):
        if 0 <= pr < 8 and 0 <= f + df < 8 and b[pr * 8 + f + df] == pawn: out.append((pr * 8 + f + df, pawn))
    for dr, df in KN:
        rr, ff = r + dr, f + df
        if 0 <= rr < 8 and 0 <= ff < 8 and b[rr * 8 + ff] == knight: out.append((rr * 8 + ff, knight))
    for dr, df in KG:
        rr, ff = r + dr, f + df
        if 0 <= rr < 8 and 0 <= ff < 8 and b[rr * 8 + ff] == king: out.append((rr * 8 + ff, king))
    for dirs, sliders in ((BD, (bishop, queen)), (RD, (rook, queen))):
        for dr, df in dirs:
            rr, ff = r + dr, f + df
            while 0 <= rr < 8 and 0 <= ff < 8:
                p = b[rr * 8 + ff]
                if p:
                    if p in sliders: out.append((rr * 8 + ff, p))
                    break
                rr += dr; ff += df
    return frozenset(out)


def king_sq(b, k): return b.index(k)


def pseudo(p):
    b, side = p.b, p.turn
    own = (lambda c: c and is_white(c)) if side == "w" else (lambda c: c and not is_white(c))
    foe = (lambda c: c and not is_white(c)) if side == "w" else (lambda c: c and is_white(c))
    for i, c in enumerate(b):
        if not own(c): continue
        r, f = divmod(i, 8)
        t = c.upper()
        if t == "P":
            d, start, last = (-1, 6, 0) if side == "w" else (1, 1, 7)
            rr = r + d
            if 0 <= rr < 8:
                if not b[rr * 8 + f]:
                    if rr == last:
                        for q in "QRBN": yield (i, rr * 8 + f, q, "n")
                    else:
                        yield (i, rr * 8 + f, "", "n")
                        if r == start and not b[(r + 2 * d) * 8 + f]: yield (i, (r + 2 * d) * 8 + f, "", "dp")
                for df in (-1, 1):
                    ff = f + df
                    if not 0 <= ff < 8: continue
                    to = rr * 8 + ff
                    if foe(b[to]):
                        if rr == last:
                            for q in "QRBN": yield (i, to, q, "n")
                        else: yield (i, to, "", "n")
                    elif to == p.ep: yield (i, to, "", "ep")
        elif t in "NK":
            for dr, df in (KN if t == "N" else KG):
                rr, ff = r + dr, f + df
                if 0 <= rr < 8 and 0 <= ff < 8 and not own(b[rr * 8 + ff]): yield (i, rr * 8 + ff, "", "n")
            if t == "K":
                home, foe_c = (60, "b") if side == "w" else (4, "w")
                if i == home and not attackers(b, i, foe_c):
                    k, q = ("K", "Q") if side == "w" else ("k", "q")
                    rk = "R" if side == "w" else "r"
                    if k in p.castle and b[home + 3] == rk and not b[home + 1] and not b[home + 2] \
                            and not attackers(b, home + 1, foe_c) and not attackers(b, home + 2, foe_c):
                        yield (i, home + 2, "", "ck")
                    if q in p.castle and b[home - 4] == rk and not b[home - 1] and not b[home - 2] and not b[home - 3] \
                            and not attackers(b, home - 1, foe_c) and not attackers(b, home - 2, foe_c):
                        yield (i, home - 2, "", "cq")
        else:
            dirs = BD if t == "B" else RD if t == "R" else BD + RD
            for dr, df in dirs:
                rr, ff = r + dr, f + df
                while 0 <= rr < 8 and 0 <= ff < 8:
                    x = b[rr * 8 + ff]
                    if own(x): break
                    yield (i, rr * 8 + ff, "", "n")
                    if x: break
                    rr += dr; ff += df


def make(p, m):
    frm, to, promo, kind = m
    b = p.b[:]
    piece = b[frm]
    cap = b[to]
    b[frm] = ""
    b[to] = (promo if p.turn == "w" else promo.lower()) if promo else piece
    if kind == "ep": b[to + (8 if p.turn == "w" else -8)] = ""
    if kind == "ck": b[to - 1] = b[to + 1]; b[to + 1] = ""
    if kind == "cq": b[to + 1] = b[to - 2]; b[to - 2] = ""
    castle = p.castle
    for sq, rights in ((60, "KQ"), (4, "kq"), (63, "K"), (56, "Q"), (7, "k"), (0, "q")):
        if frm == sq or to == sq: castle = "".join(c for c in castle if c not in rights)
    ep = (frm + to) // 2 if kind == "dp" else -1
    half = 0 if (piece.upper() == "P" or cap) else p.half + 1
    return Pos(b, "b" if p.turn == "w" else "w", castle, ep, half, p.full + (1 if p.turn == "b" else 0))


def legal(p):
    me, foe = ("K", "b") if p.turn == "w" else ("k", "w")
    for m in pseudo(p):
        q = make(p, m)
        if not attackers(q.b, king_sq(q.b, me), foe): yield m, q


def has_legal(p):
    return next(legal(p), None) is not None


def perft(p, d):
    if d == 0: return 1
    return sum(perft(q, d - 1) for _, q in legal(p))


PERFT = [  # fen, depth, nodes (published reference counts)
    (START, 3, 8902),
    ("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 3, 97862),
    ("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4, 43238),
    ("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 3, 9467),
    ("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3, 62379),
]


def selftest():
    bad = 0
    for fen, d, want in PERFT:
        got = perft(parse(fen), d)
        print("perft depth %d %s" % (d, "ok" if got == want else "FAIL got %d want %d" % (got, want)), "|", fen[:40])
        bad += got != want
    return bad


def random_position(rng, want_check):
    """A position with White to move after Black's move, from random play. want_check: keep only White in check."""
    while True:
        p = parse(START)
        plies = rng.randrange(8, 61) // 2 * 2
        ok = True
        for _ in range(plies):
            moves = list(legal(p))
            if not moves: ok = False; break
            p = rng.choice(moves)[1]
        if not ok or p.turn != "w" or not has_legal(p): continue
        wk = king_sq(p.b, "K")
        in_check = bool(attackers(p.b, wk, "b"))
        if want_check and not in_check: continue
        if sum(1 for c in p.b if c) < 12: continue
        return p


def verify(before, after):
    """Rule breaks of one mutation, as a list of short codes."""
    b, a = parse(before), parse(after)
    errs = []
    if a.turn != "w": return ["turn"]
    if a.b.count("K") != 1 or a.b.count("k") != 1: return ["kings"]
    cb = attackers(b.b, king_sq(b.b, "K"), "b")
    ca = attackers(a.b, king_sq(a.b, "K"), "b")
    if cb != ca: errs.append("check_new" if not cb else "check_removed" if not ca else "check_changed")
    if attackers(a.b, king_sq(a.b, "k"), "w"): errs.append("black_king_attacked")
    if not has_legal(a): errs.append("checkmate" if ca else "stalemate")
    return errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=1500)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--reject", type=float, default=0.0)
    ap.add_argument("--in-check-share", type=float, default=0.0)
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        sys.exit(1 if selftest() else 0)

    rng = random.Random(a.seed)
    cases, lines = [], []
    for i in range(a.n):
        p = random_position(rng, rng.random() < a.in_check_share)
        cases.append(to_fen(p))
        lines.append(json.dumps({"fen": cases[-1], "seed": "chk-%d-%d" % (a.seed, i), "idx": i, "rejectP": a.reject}))
    run = subprocess.run(["node", str(DRIVER)], input="\n".join(lines) + "\n", capture_output=True, text=True, timeout=280)
    if run.returncode:
        sys.exit("driver failed: " + run.stderr[:400])
    results = [json.loads(x) for x in run.stdout.splitlines() if x.strip()]
    if len(results) != len(cases):
        sys.exit("driver answered %d of %d" % (len(results), len(cases)))

    kinds, tiers, breaks = collections.Counter(), collections.Counter(), collections.Counter()
    skipped, in_check, samples = 0, 0, collections.defaultdict(list)
    for fen, r in zip(cases, results):
        in_check += r["baseInCheck"]
        if not r["fenAfter"]:
            skipped += 1
            continue
        kinds[r["kind"]] += 1
        tiers[r["tier"]] += 1
        for e in verify(fen, r["fenAfter"]):
            breaks[(e, r["kind"], r["tier"])] += 1
            if len(samples[e]) < 2: samples[e].append((fen, r["fenAfter"], r["kind"], r["tier"]))
    print("positions %d (White in check before: %d), events %d, no event possible %d" % (a.n, in_check, sum(kinds.values()), skipped))
    print("kinds", dict(kinds), "| tiers", dict(sorted(tiers.items())))
    if not breaks:
        print("rule breaks: 0")
        return
    total = sum(breaks.values())
    print("rule breaks: %d" % total)
    for (e, k, t), n in sorted(breaks.items()):
        print("  %-19s kind=%-4s tier=%s  x%d" % (e, k, t, n))
    for e, ss in samples.items():
        for before, after, k, t in ss:
            print("  e.g. %s (%s, tier %s)\n    before %s\n    after  %s" % (e, k, t, before, after))
    sys.exit(1)


if __name__ == "__main__":
    main()
