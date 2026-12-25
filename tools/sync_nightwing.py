#!/usr/bin/env python3
"""Copy the Nightwing chess engine into the app's assets (DECISIONS.md 80, 83, 87).

    python3 tools/sync_nightwing.py --in <folder with nightwing.js, nightwing.wasm, nightwing-st.js, nightwing-st.wasm>

The engine is the owner's own (github.com/g-c-3/nightwing, GPL-3.0-or-later). Two flavours from one release
(v13.1.9 and later): `nightwing` searches with threads and `nightwing-st` without. The app uses the threaded one where
the WebView gives shared memory and the other everywhere else. `nightwing-st` is copied unchanged. `nightwing.js` gets
two patches: its Chrome version check is removed, and its threads may start from a script address the app supplies (a
copy held in memory), because a worker inside a worker cannot load the file in the Android WebView. Each file is checked
for what it must and must not contain; unchanged input leaves no diff.
"""
import argparse
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parent.parent / 'app/src/main/assets/nightwing'
GATE = b'if(currentChromeVersion<2147483647)throw'
SPAWN = b'var pthreadMainJs=_scriptName;'
SPAWN_PATCHED = b'var pthreadMainJs=self.pdThreadScript||_scriptName;'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='src', required=True)
    args = ap.parse_args()
    src = pathlib.Path(args.src)
    files = {}
    for name in ('nightwing-st', 'nightwing'):
        js = (src / f'{name}.js').read_bytes()
        wasm = (src / f'{name}.wasm').read_bytes()
        if wasm[:8] != b'\0asm\x01\0\0\0':
            sys.exit(f'{name}.wasm is not a WebAssembly module')
        if b'id name Nightwing ' not in wasm or b'id author Gokul Chandar' not in wasm:
            sys.exit(f'{name}.wasm does not identify itself as Nightwing by Gokul Chandar')
        for needle in (f'{name}.wasm'.encode(), b'ENVIRONMENT_IS_WEB'):
            if needle not in js:
                sys.exit(f'{name}.js does not contain {needle!r}: wrong build, or fix this script')
        files[name] = (js, wasm)
    for needle in (b'em-pthread', b'shared:true', b'SharedArrayBuffer(', b'currentChromeVersion<2147483647'):
        if needle in files['nightwing-st'][0]:
            sys.exit(f'nightwing-st.js contains {needle!r}: this is not the no-threads browser build')

    js = files['nightwing'][0]
    for old, new, count in ((GATE, b'if(0)throw', 2), (SPAWN, SPAWN_PATCHED, 1)):
        if js.count(old) != count:
            sys.exit(f'expected {count} of {old!r} in nightwing.js, found {js.count(old)}: fix this script')
        js = js.replace(old, new)
    for needle in (b'em-pthread', b'Module["stdin"]'):
        if needle not in js:
            sys.exit(f'nightwing.js no longer contains {needle!r}: fix this script')
    files['nightwing'] = (js, files['nightwing'][1])

    OUT.mkdir(parents=True, exist_ok=True)
    for name, (js, wasm) in files.items():
        (OUT / f'{name}.js').write_bytes(js)
        (OUT / f'{name}.wasm').write_bytes(wasm)
        print(f'synced {name}: js {len(js)} bytes, wasm {len(wasm)} bytes')


if __name__ == '__main__':
    main()
