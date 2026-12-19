#!/usr/bin/env python3
"""Copy the Nightwing chess engine into the app's assets (DECISIONS.md 80, 83).

    python3 tools/sync_nightwing.py --in <folder with nightwing-st.js and nightwing-st.wasm>

The engine is the owner's own (github.com/g-c-3/nightwing, GPL-3.0-or-later). The files are the "no threads" flavour
(`nightwing-st`, release v13.1.9 and later): it searches inside the thread that reads `go`, needs no shared memory and no
cross-origin isolation, and its Emscripten glue supports browsers, so nothing in the files is patched. The threaded
flavour (`nightwing.js`) cannot run in the Android WebView (no SharedArrayBuffer, decision 82). Each file is checked for
what it must and must not contain; unchanged input leaves no diff.
"""
import argparse
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parent.parent / 'app/src/main/assets/nightwing'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='src', required=True)
    args = ap.parse_args()
    src = pathlib.Path(args.src)
    js = (src / 'nightwing-st.js').read_bytes()
    wasm = (src / 'nightwing-st.wasm').read_bytes()
    if wasm[:8] != b'\0asm\x01\0\0\0':
        sys.exit('nightwing-st.wasm is not a WebAssembly module')
    if b'id name Nightwing ' not in wasm or b'id author Gokul Chandar' not in wasm:
        sys.exit('nightwing-st.wasm does not identify itself as Nightwing by Gokul Chandar')
    for needle in (b'nightwing-st.wasm', b'ENVIRONMENT_IS_WEB'):
        if needle not in js:
            sys.exit(f'nightwing-st.js does not contain {needle!r}: wrong build, or fix this script')
    for needle in (b'em-pthread', b'shared:true', b'SharedArrayBuffer(', b'currentChromeVersion<2147483647'):
        if needle in js:
            sys.exit(f'nightwing-st.js contains {needle!r}: this is not the no-threads browser build')
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'nightwing-st.js').write_bytes(js)
    (OUT / 'nightwing-st.wasm').write_bytes(wasm)
    print(f'synced Nightwing (no threads): js {len(js)} bytes, wasm {len(wasm)} bytes')


if __name__ == '__main__':
    main()
