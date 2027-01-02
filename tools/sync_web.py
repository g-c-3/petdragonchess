#!/usr/bin/env python3
"""Build the app's web assets from the engine repository (DECISIONS.md 3, 7).

Usage: sync_web.py --index <engine web/index.html> --pkg <dir with pet_dragon.js and pet_dragon_bg.wasm>

Writes app/src/main/assets/index.html (patched copy, both game modes, DECISIONS.md 55, 68) and assets/pkg/. Every patch asserts the exact number of matches, so a changed page
fails loudly instead of shipping half patched. The written pages are minified last (whitespace and comments only, no
renaming; DECISIONS.md 48). Needs the pip packages rjsmin and rcssmin; build-time only, not part of the APK.
"""
import argparse, pathlib, re, shutil, sys

try:
    import rjsmin, rcssmin
except ImportError:
    sys.exit("sync_web.py needs: pip install rjsmin rcssmin")

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS = ROOT / "app/src/main/assets"

FONT_IMPORT = ("@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700"
               "&family=DM+Mono:wght@400;500&family=DM+Sans:wght@300;400;500&display=swap');")
FONTS = [("Playfair Display", "playfair-display-latin-400-normal", 400),
         ("Playfair Display", "playfair-display-latin-700-normal", 700),
         ("DM Mono", "dm-mono-latin-400-normal", 400),
         ("DM Mono", "dm-mono-latin-500-normal", 500),
         ("DM Sans", "dm-sans-latin-300-normal", 300),
         ("DM Sans", "dm-sans-latin-400-normal", 400),
         ("DM Sans", "dm-sans-latin-500-normal", 500)]
H2C = '<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>'
TW_SCRIPT = ('<script src="https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/twemoji.min.js" '
             'crossorigin="anonymous"></script>')
TW_BASE = "base: 'https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/'"
# Share card strip and share text: the page puts its own address after "Play at"; inside the app that is
# the internal asset address, so the app shows a plain text label instead (DECISIONS.md 26).
SHARE_STRIP = "`▶  Play at: ${gameUrl}`"
SHARE_TEXT = "Play at: ${gameUrl}`;"
SHARE_PAYLOAD = "text: `Play at: ${gameUrl}`"
START_BTN = '<button class="setup-start-btn" onclick="setupStart()">\u25b6 Start Game</button>'
# App-only look changes live in assets/app-overrides.css, linked last in the head (DECISIONS.md 36).
HEAD_END = "</head>"
LOGO = "https://raw.githubusercontent.com/g-c-3/pet-dragon/main/assets/pet-dragon-logo-dark-chip.png"

# Challenger Chess page (DECISIONS.md 39): the page above, search worker swapped for the app’s own, standard start.
CH_SCRIPT_AT = "<script>\n  const _dragonPkgUrl"
CH_SPAWN = "  function _spawnDragonWorker() {"
CH_CHAOS = "function generateChaosFen() {"
CH_START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1"
# Pet Dragon opening: a stored opening is used once when set (replay, DECISIONS.md 76); the shuffle takes its random
# numbers from window.pdChaosRandom when the app has set one (for a game code, not used yet), else from Math.random as before.
PD_NEXT_FEN = "\n  if (window.pdNextFen) { const fen = window.pdNextFen; window.pdNextFen = null; return fen; }"
PD_SHUFFLE = "      const j = Math.floor(Math.random() * (i + 1));\n      [arr[i], arr[j]] = [arr[j], arr[i]];"
PD_SHUFFLE_SEEDED = "      const j = Math.floor((window.pdChaosRandom || Math.random)() * (i + 1));\n      [arr[i], arr[j]] = [arr[j], arr[i]];"
SHARE_MUT_DRAW = "  if (d.mutLines) y += await window.pdShareChips(ctx, d, { W, S, PAD, y, roundRect });\n"


# The engine-assist switch cancels any running search when switched off, the opponent's own included.
SWITCH_OFF = "    engineThinking = false;\n    setEngineStatus('ready');\n  }\n\n  updateGameActionBtns();\n\n  // Wake Lock"
SWITCH_RESTART = ("    engineThinking = false;\n    setEngineStatus('ready');\n"
                  "    // The cancelled search may be the opponent's: start it again (DECISIONS.md 63).\n"
                  "    if (customTurn !== playerColor && !customGameOver && gameStartFired) setTimeout(engineMove, 150);\n"
                  "  }\n\n  updateGameActionBtns();\n\n  // Wake Lock")


# The player panels count every missing piece as captured; mutation removals are added back first (DECISIONS.md 64).
PANEL_COUNT = "  for (const p of srcBoard) {\n    if (!p) continue;\n    counts[p.color][p.type]"
PANEL_REMOVED = ("  for (const p of srcBoard.concat(window.pdRemovedPieces ? window.pdRemovedPieces(board) : [])) {\n"
                 "    if (!p) continue;\n    counts[p.color][p.type]")


def patch(src: str, old: str, new: str, count: int) -> str:
    found = src.count(old)
    if found != count:
        sys.exit(f"patch target found {found} times, expected {count}: {old[:70]}")
    return src.replace(old, new)


NOTICE = re.compile(r"^([ \t]*)//([^\n]*(?:[Cc]opyright|[Ll]icen[sc]e)[^\n]*)$", re.M)


def minify_page(src: str) -> str:
    """Strip whitespace and comments in inline scripts and styles; copyright and licence comments stay."""
    def js(m):
        attrs, body = m.group(1), m.group(2)
        if "src=" in attrs or not body.strip():
            return m.group(0)
        body = NOTICE.sub(lambda n: "/*!" + n.group(2) + " */", body)
        return "<script" + attrs + ">" + rjsmin.jsmin(body, keep_bang_comments=True) + "</script>"
    out = re.sub(r"<script([^>]*)>(.*?)</script>", js, src, flags=re.S)
    out = re.sub(r"<style([^>]*)>(.*?)</style>",
                 lambda m: "<style" + m.group(1) + ">" + rcssmin.cssmin(m.group(2)) + "</style>", out, flags=re.S)
    assert "Copyright (c) 2026 Gokul Chandar" in out and "Copyrighted to Gokul Chandar" in out, "notice lost"
    return out


def one_page(src: str) -> str:
    """index.html swaps engine and opening in place (DECISIONS.md 55)."""
    src = patch(src, CH_SCRIPT_AT, '<script src="challenger-engine.js"></script>\n'
                '<script src="champion-engine.js"></script>\n'
                '<script src="challenger-position.js"></script>\n'
                '<script defer src="challenger-screen.js"></script>\n'
                '<script defer src="share-card.js"></script>\n'
                '<script type="module" src="challenger-loop.js"></script>\n'
                '<script type="module" src="challenger-save.js"></script>\n' + CH_SCRIPT_AT, 1)
    src = patch(src, CH_SPAWN, CH_SPAWN + "\n    if (window.chMode) return window.challengerSpawnEngine();"
                "\n    if (window.cmMode) return window.championSpawnEngine();", 1)
    src = patch(src, CH_CHAOS, CH_CHAOS + f"\n  if (window.chMode) return '{CH_START_FEN}';" + PD_NEXT_FEN, 1)
    src = patch(src, PD_SHUFFLE, PD_SHUFFLE_SEEDED, 1)
    ready = "  _dragon = _spawnDragonWorker();\n  window.petDragonWorkerReadyPromise = _dragon.readyPromise;\n"
    src = patch(src, ready, ready +
                "  window.pdSetChallenger = function (on, champion) {\n"
                "    champion = !!champion; // Champion Mode: a third mode with its own engine (DECISIONS.md 81)\n"
                "    if (!!window.chMode === on && !!window.cmMode === champion) return;\n"
                "    window.chMode = on;\n"
                "    window.cmMode = champion;\n"
                "    _dragon.pending.forEach(p => p.reject(new Error('mode changed')));\n"
                "    _dragon.worker.terminate();\n"
                "    _dragon = _spawnDragonWorker();\n"
                "    window.petDragonWorkerReadyPromise = _dragon.readyPromise;\n"
                "  };\n", 1)
    return src


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--index", required=True)
    ap.add_argument("--pkg", required=True)
    a = ap.parse_args()

    src = pathlib.Path(a.index).read_text(encoding="utf8")
    faces = "\n  ".join(
        f"@font-face{{font-family:'{fam}';font-style:normal;font-weight:{w};font-display:swap;"
        f"src:url('fonts/{f}.woff2') format('woff2');}}" for fam, f, w in FONTS)
    src = patch(src, FONT_IMPORT, faces, 1)
    src = patch(src, SWITCH_OFF, SWITCH_RESTART, 1)
    src = patch(src, PANEL_COUNT, PANEL_REMOVED, 1)
    src = patch(src, H2C, '<script src="lib/html2canvas.min.js"></script>', 1)
    src = patch(src, LOGO, "logo.png", 2)
    src = patch(src, TW_SCRIPT, '<script src="lib/twemoji.min.js"></script>', 1)
    src = patch(src, TW_BASE, "base: 'twemoji/'", 1)
    src = patch(src, SHARE_STRIP, "'\u25b6  Download Pet Dragon Chess'", 1)
    src = patch(src, SHARE_TEXT, "Download Pet Dragon Chess`;", 1)
    src = patch(src, SHARE_PAYLOAD, "text: 'Download Pet Dragon Chess'", 1)
    src = patch(src, "</script>\n<style>\n  @font-face",
                '</script>\n<script src="android-bridge.js"></script>\n<style>\n  @font-face', 1)
    src = patch(src, START_BTN,
                '<button class="setup-start-btn" onclick="setupStart()"><span class="play-ico"></span>Start Game</button>', 1)
    # Hardest tier thinks 6 s, every other level 3 s, for both sides (DECISIONS.md 38).
    src = patch(src, "const ENGINE_MOVE_TIME_MS = 3000;\n",
                "const ENGINE_MOVE_TIME_MS = 3000;\nconst HARDEST_MOVE_TIME_MS = 6000;  // Hardest tier only (DECISIONS.md 38)\n"
                "function _moveTimeFor(p) { return p && p.tier === 4 ? HARDEST_MOVE_TIME_MS : ENGINE_MOVE_TIME_MS; }\n", 1)
    src = patch(src, "  engineMoveTime = ENGINE_MOVE_TIME_MS; // fixed", "  engineMoveTime = _moveTimeFor(preset); // fixed", 1)
    src = patch(src, "    engineMoveTime   = ENGINE_MOVE_TIME_MS;\n", "    engineMoveTime   = _moveTimeFor(preset);\n", 1)
    src = patch(src, "  playerEngineSkillLevel = preset.skill;\n  playerEngineMoveTime   = ENGINE_MOVE_TIME_MS;",
                "  playerEngineSkillLevel = preset.skill;\n  playerEngineMoveTime   = _moveTimeFor(preset);", 1)
    src = patch(src, "    playerEngineSkillLevel = preset.skill;\n    playerEngineMoveTime   = ENGINE_MOVE_TIME_MS;",
                "    playerEngineSkillLevel = preset.skill;\n    playerEngineMoveTime   = _moveTimeFor(preset);", 1)
    src = patch(src, "const budget = Math.max(1, engineMoveTime);",
                "const budget = Math.max(1, turn === playerColor ? playerEngineMoveTime : engineMoveTime);", 1)
    # Share card (DECISIONS.md 60): Challenger games add the final position and a mutation summary through
    # _shareData.boardLabel and .mutLines; other games leave both unset and look as before.
    src = patch(src, "  const GAP       = 10 * S;\n",
                "  const GAP       = 10 * S;\n  const MUT_H     = d.mutLines ? window.pdShareChipsHeight(d, W, S) : 0;\n", 1)
    src = patch(src, "LABEL_H + BOARD_H + GAP + LINK_H + FOOTER_H + PAD;",
                "LABEL_H + BOARD_H + GAP + LINK_H + FOOTER_H + PAD + MUT_H;", 1)
    src = patch(src, "  y += STATS_H + GAP;\n", "  y += STATS_H + GAP;\n" + SHARE_MUT_DRAW, 1)
    src = patch(src, "const labelText = 'THE GAME STARTED IN THIS UNBELIEVABLE POSITION';",
                "const labelText = d.boardLabel || 'THE GAME STARTED IN THIS UNBELIEVABLE POSITION';", 1)
    # Share card (DECISIONS.md 70): title and result on one line, stat fonts, no label for Challenger.
    # Room for the taller header with the dragon and the round (DECISIONS.md 91).
    src = patch(src, "const TITLE_H   = 40 * S;", "const TITLE_H   = 96 * S;", 1)
    start = "  ctx.fillStyle = '#e8e8e8';\n  ctx.font = `bold ${14 * S}px Arial, sans-serif`;"
    end = "  y += BADGE_H + GAP;"
    if src.count(start) != 1 or src.count(end) != 1:
        sys.exit("share card header block not found once")
    i = src.index(start)
    src = src[:i] + ("  await window.pdShareHead(ctx, d, dragonLogo, { W, S, PAD, y, TITLE_H, roundRect });\n"
                     "  y += TITLE_H + GAP;") + src[src.index(end, i) + len(end):]
    src = patch(src, "TITLE_H + GAP + BADGE_H + GAP + STATS_H", "TITLE_H + GAP + STATS_H", 1)
    src = patch(src, "ctx.font = `bold ${valFontSize}px Arial, sans-serif`;",
                "ctx.font = `500 ${valFontSize * 1.35}px \"DM Sans\", Arial, sans-serif`;", 1)
    src = patch(src, "ctx.font = `${8 * S}px Arial, sans-serif`;\n    ctx.fillText(st.lbl.toUpperCase()",
                "ctx.font = `500 ${7.5 * S}px \"DM Sans\", Arial, sans-serif`;\n    ctx.fillText(st.lbl.toUpperCase()", 1)
    src = patch(src, "  const LABEL_H   = 22 * S;", "  const LABEL_H   = d.boardLabel === '' ? 6 * S : 22 * S;", 1)
    src = patch(src, "const labelText = d.boardLabel || 'THE GAME STARTED IN THIS UNBELIEVABLE POSITION';",
                "const labelText = d.boardLabel === '' ? '' : (d.boardLabel || 'THE GAME STARTED IN THIS UNBELIEVABLE POSITION');", 1)
    src = patch(src, "  ctx.fillText(labelText, W / 2, labelY);", "  if (labelText) ctx.fillText(labelText, W / 2, labelY);", 1)
    # Two Players share card (DECISIONS.md 106): its own label under the first figure, and no "I played".
    tiers = "['Easiest','Easy','Medium','Hard','Hardest'][d.preset.tier]"
    src = patch(src, tiers, "(d.preset.label || " + tiers + ")", 3)
    src = patch(src, " | I played: ${d.playerColorLabel}", "${d.two ? '' : ' | I played: ' + d.playerColorLabel}", 1)
    src = patch(src, HEAD_END, '<link rel="stylesheet" href="app-overrides.css">\n'
                '<script src="backup.js"></script><script src="dragon.js"></script><script src="challenger-mode.js"></script>\n</head>', 1)
    (ASSETS / "index.html").write_text(minify_page(one_page(src)), encoding="utf8")

    pkg = ASSETS / "pkg"
    pkg.mkdir(parents=True, exist_ok=True)
    for name in ("pet_dragon.js", "pet_dragon_bg.wasm"):
        shutil.copyfile(pathlib.Path(a.pkg) / name, pkg / name)
    print("synced:", len(src), "bytes of index.html")


if __name__ == "__main__":
    main()
