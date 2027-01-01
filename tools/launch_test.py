#!/usr/bin/env python3
"""Launch test on a running emulator (DECISIONS.md 33).

Installs a debug APK (sideload or play), checks its permissions, opens the game, starts a game as Black and waits for the bot's first
move. Results go to the log and to workflow annotations (readable through the API).
Exit 0 only when the permissions match the variant, the page loaded and the engine answered.
Usage: launch_test.py sideload|play <apk>
"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

APP = "com.petdragon.app"
ACTIVITY = APP + "/.MainActivity"
NETWORK = "android.permission.INTERNET"
INSTALL = "android.permission.REQUEST_INSTALL_PACKAGES"
PAGE_TIMEOUT = 90
ENGINE_TIMEOUT = 60
MOVE = re.compile(r"\b(O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x?[a-h]?[1-8])[+#]?\b")


def adb(*args, check=True):
    r = subprocess.run(["adb", *args], capture_output=True, text=True, timeout=120)
    if check and r.returncode != 0:
        raise RuntimeError("adb %s failed: %s" % (" ".join(args), r.stderr.strip()))
    return r.stdout


def note(level, title, msg):
    title = title.replace("%", "%25").replace(":", "%3A").replace(",", "%2C")
    msg = msg.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    print("::%s title=%s::%s" % (level, title, msg[:3500]), flush=True)


def parse_nodes(xml_text):
    """Return [(label, (cx, cy))] for every node that has a text or content description."""
    out = []
    root = ET.fromstring(xml_text)
    for n in root.iter("node"):
        label = (n.get("text") or n.get("content-desc") or "").strip()
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds") or "")
        if label and m:
            x1, y1, x2, y2 = map(int, m.groups())
            out.append((label, ((x1 + x2) // 2, (y1 + y2) // 2)))
    return out


def dump():
    adb("shell", "uiautomator", "dump", "/sdcard/pd.xml", check=False)
    xml_text = adb("shell", "cat", "/sdcard/pd.xml", check=False)
    start = xml_text.find("<?xml")
    return parse_nodes(xml_text[start:]) if start >= 0 else []


def find(nodes, word):
    exact = [n for n in nodes if n[0].lower() == word.lower()]
    part = [n for n in nodes if word.lower() in n[0].lower()]
    return (exact or part or [None])[0]


DIALOG_TAPS = [0]  # isn't-responding dialogs seen in this run


def dismiss_system_dialog(nodes):
    """The emulator is slow; Android may show an isn't-responding dialog over the app. Tap Wait. A dialog
    of the system launcher or the system UI is closed with Close app from its second sighting on, because
    the restarted process stops the repeats; any other dialog is closed after three taps (DECISIONS.md 33)."""
    if not any("isn't responding" in n[0].lower() for n in nodes):
        return False
    DIALOG_TAPS[0] += 1
    system = any(w in n[0].lower() for n in nodes for w in ("pixel launcher", "system ui"))
    close = find(nodes, "Close app") if DIALOG_TAPS[0] > (1 if system else 3) else None
    target = close or find(nodes, "Wait")
    if not target:
        return False
    tap(target[1])
    note("warning", "system dialog dismissed", "isn't-responding dialog, tapped %s (sighting %d)" % (target[0], DIALOG_TAPS[0]))
    return True


def wait_for(word, timeout):
    end = time.time() + timeout
    nodes = []
    while time.time() < end:
        nodes = dump()
        if dismiss_system_dialog(nodes):
            time.sleep(2)
            continue
        hit = find(nodes, word)
        if hit:
            return hit, nodes
        time.sleep(2)
    return None, nodes


def wait_for_cards(word, timeout):
    """Wait for a mode card. A tap meant for an isn't-responding dialog can land on a card once the dialog has gone;
    only after such a dialog, go back to the cards with the Back button (NOTES.md 48)."""
    hit, nodes = wait_for(word, timeout)
    back = None if hit else find(nodes, "\u2039 Back")
    if back and DIALOG_TAPS[0]:
        tap(back[1])
        note("warning", "back to the mode cards", "a mode was chosen after a system dialog, tapped Back")
        hit, nodes = wait_for(word, timeout)
    return hit, nodes


def tap(point):
    adb("shell", "input", "tap", str(point[0]), str(point[1]))


def fail(title, nodes):
    # Why the screen could not be read, and what the page logged.
    r = subprocess.run(["adb", "shell", "uiautomator", "dump", "/sdcard/pd.xml"], capture_output=True, text=True)
    note("warning", "screen reader says", (r.stdout + r.stderr)[-600:])
    try:
        note("warning", "page log", adb("logcat", "-d", "-t", "40", "-s", "chromium:I", "AndroidRuntime:E", check=False)[-1800:])
    except subprocess.TimeoutExpired:
        note("warning", "page log", "the emulator stopped answering")
    labels = sorted({n[0] for n in nodes})
    note("error", title, "Labels seen (%d): %s" % (len(labels), " | ".join(labels)[:2800]))
    log = adb("logcat", "-d", "-t", "400", "-s", "chromium:W", "WebView:W", "AndroidRuntime:E", check=False)
    note("error", "logcat", log[-1800:] or "(empty)")
    sys.exit(1)


def check_permissions(variant):
    """Sideload asks for network and install permissions (decision 22); play asks for none (decision 34)."""
    info = adb("shell", "dumpsys", "package", APP)
    block = info.split("requested permissions:")[1].split("install permissions:")[0] if "requested permissions:" in info else ""
    asked = sorted({l.strip().split(":")[0] for l in block.splitlines() if l.strip().startswith("android.permission.")})
    note("notice", "permissions " + variant, " ".join(asked) or "(none)")
    has = {NETWORK, INSTALL} & set(asked)
    want = {NETWORK, INSTALL} if variant == "sideload" else set()
    if has != want:
        note("error", "permissions wrong for " + variant, "network or install permission mismatch")
        sys.exit(1)


def main():
    variant, apk = sys.argv[1], sys.argv[2]
    adb("uninstall", APP, check=False)
    adb("install", apk)
    check_permissions(variant)
    time.sleep(5)
    adb("logcat", "-c", check=False)
    out = adb("shell", "am", "start", "-W", "-n", ACTIVITY)
    times = " ".join(l.strip() for l in out.splitlines() if "Time" in l)
    note("notice", "emulator launch", "am start: %s (emulator timing, not a phone measurement)" % times)

    read_information()
    card, nodes = wait_for_cards("Chaos Round", PAGE_TIMEOUT)
    if not card:
        fail("Mode cards not shown", nodes)
    open_setup(card, "Chaos Round", variant)
    play(variant)
    # Challenger page (DECISIONS.md 52): fresh start, switch mode on the card, same check.
    adb("shell", "pm", "clear", APP)
    adb("shell", "am", "start", "-W", "-n", ACTIVITY)
    read_information()
    mode, nodes = wait_for_cards("Challenger Round", PAGE_TIMEOUT)
    if not mode:
        fail("Mode choice not shown", nodes)
    open_setup(mode, "Challenger Round", variant + " challenger")
    play(variant + " challenger")
    print("launch test passed")


def read_information():
    """A fresh install is locked until the information screen has been opened. A tap made while the page is
    still settling can be lost, so it is tried up to three times."""
    for attempt in range(1, 4):
        hit, nodes = wait_for("Information", PAGE_TIMEOUT)
        if not hit:
            fail("Information button not shown", nodes)
        time.sleep(3)
        tap(hit[1])
        back, nodes = wait_for("Back", 15)
        if back:
            note("notice", "information screen", "opened after %d tap(s)" % attempt)
            tap(back[1])
            time.sleep(2)
            return
    fail("information screen did not open", nodes)


def open_setup(card, name, variant):
    """Tap a mode card until the setup is listed; report the taps used. A system dialog is
    dismissed first and does not count as a tap."""
    attempt = 0
    end = time.time() + PAGE_TIMEOUT
    while attempt < 5 and time.time() < end:
        nodes = dump()
        if dismiss_system_dialog(nodes):
            time.sleep(2)
            continue
        # Chaos Round asks for one or two players first (DECISIONS.md 101).
        card = find(nodes, "Single Player") or find(nodes, name) or card
        attempt += 1
        tap(card[1])
        time.sleep(5)
        nodes = dump()
        if dismiss_system_dialog(nodes):
            time.sleep(2)
            nodes = dump()
        if find(nodes, "Start Game"):
            note("notice", "mode card " + variant, "setup opened after %d tap(s)" % attempt)
            return
    fail("mode card did not open the setup", dump())


def play(variant):
    """Start a game as Black from the New Game card and wait for the bot's first move."""
    hit, nodes = wait_for("Start Game", PAGE_TIMEOUT)
    if not hit:
        fail("page did not show the New Game card", nodes)
    note("notice", "page loaded " + variant, "New Game card found")

    black = find(nodes, "Black")
    if black:
        tap(black[1])
        time.sleep(1)
    before = {n[0] for n in dump()}
    now = find(dump(), "Start Game")
    note("notice", "start tap " + variant, "tapped %s; button now at %s" % (hit[1], now[1] if now else "not listed"))
    tap(hit[1])
    time.sleep(2)
    card = find(dump(), "CHOOSE YOUR SIDE") is not None
    note("notice", "after start tap " + variant, "New Game card still listed: %s" % card)

    end = time.time() + ENGINE_TIMEOUT
    seen_engine = False
    new_moves = []
    nodes = []
    while time.time() < end:
        time.sleep(2)
        nodes = dump()
        if dismiss_system_dialog(nodes):
            continue
        labels = {n[0] for n in nodes}
        if any("thinking" in l.lower() or l.strip().lower() == "ready" for l in labels):
            seen_engine = True
        new_moves = [l for l in labels - before if MOVE.search(l) and "start game" not in l.lower()]
        if new_moves:
            break

    if not new_moves:
        fail("bot did not answer (engine panel seen: %s)" % seen_engine, nodes)
    note("notice", "engine answered " + variant, "New move labels: %s" % " | ".join(sorted(new_moves))[:800])


if __name__ == "__main__":
    main()
