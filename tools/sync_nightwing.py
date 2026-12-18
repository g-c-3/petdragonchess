#!/usr/bin/env python3
"""Copy the Nightwing chess engine into the app's assets (DECISIONS.md 80).

    python3 tools/sync_nightwing.py --in <folder with nightwing.js and nightwing.wasm>

The engine is the owner's own (github.com/g-c-3/nightwing, GPL-3.0-or-later). Its Emscripten loader refuses to start in
every Chrome browser (it was built with MIN_CHROME_VERSION unset), and the Android WebView is Chrome. The two version
checks are switched off here, each patch asserted; nothing else in the loader changes. The engine runs only on a page
that is cross-origin isolated, which the app's asset handler provides (MimeAssetsHandler.kt). Unchanged input leaves no diff.
"""
import argparse
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parent.parent / 'app/src/main/assets/nightwing'
GATE = 'if(currentChromeVersion<2147483647)throw'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='src', required=True)
    args = ap.parse_args()
    src = pathlib.Path(args.src)
    js = (src / 'nightwing.js').read_text(encoding='utf-8')
    wasm = (src / 'nightwing.wasm').read_bytes()
    if wasm[:8] != b'\0asm\x01\0\0\0':
        sys.exit('nightwing.wasm is not a WebAssembly module')
    if b'id name Nightwing ' not in wasm or b'id author Gokul Chandar' not in wasm:
        sys.exit('nightwing.wasm does not identify itself as Nightwing by Gokul Chandar')
    if js.count(GATE) != 2:
        sys.exit(f'expected 2 Chrome version checks in nightwing.js, found {js.count(GATE)}: fix this script')
    js = js.replace(GATE, 'if(0)throw')
    for needle in ('nightwing.wasm', 'em-pthread', 'Module["stdin"]'):
        if needle not in js:
            sys.exit(f'nightwing.js no longer contains {needle!r}: fix this script')
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'nightwing.js').write_text(js, encoding='utf-8')
    (OUT / 'nightwing.wasm').write_bytes(wasm)
    print(f'synced Nightwing: js {len(js)} bytes, wasm {len(wasm)} bytes')


if __name__ == '__main__':
    main()
