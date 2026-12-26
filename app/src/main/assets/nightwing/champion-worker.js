// One Nightwing run for one move (DECISIONS.md 81, 83, 87). The page sends the whole UCI session as text; the engine
// reads it as its standard input, searches, prints "bestmove" and ends. Its lines go back to the page as they are printed.
// A fresh run per move keeps the engine free of live input to wait for.
// With more than one thread the threaded build runs: its threads start from a copy of the engine script held in memory,
// because a worker inside a worker cannot load the file in the Android WebView. Otherwise the no-threads build runs.
// With a shared buffer (`channel`) one no-threads run stays alive and reads later commands from it: the fairness check asks
// many questions, and a fresh start for each is slow (DECISIONS.md 91).
const root = self.location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

self.onmessage = async (e) => {
  self.onmessage = null;
  const { input = '', threads = 1, channel } = e.data;
  let pos = 0;
  const readInput = () => (pos < input.length ? input.charCodeAt(pos++) : null);
  let chunk = '', at = 0, seen = 0, paused = true;
  const readChannel = () => {
    if (at < chunk.length) return chunk.charCodeAt(at++);
    if (!paused) { paused = true; return undefined; } // ends this read, so the engine gets the lines so far
    const control = new Int32Array(channel, 0, 2);
    Atomics.wait(control, 0, seen);
    seen = Atomics.load(control, 0);
    chunk = String.fromCharCode(...new Uint8Array(channel, 8, control[1]));
    at = 0;
    paused = false;
    return chunk.charCodeAt(at++);
  };
  self.Module = {
    arguments: [],
    locateFile: (path) => root + path,
    stdin: channel ? readChannel : readInput,
    print: (line) => postMessage({ line }),
    printErr: (line) => postMessage({ err: String(line) }),
    onExit: (code) => postMessage({ exit: code }),
  };
  try {
    let file = 'nightwing-st.js';
    if (threads > 1) {
      file = 'nightwing.js';
      const response = await fetch(root + file);
      if (!response.ok) throw new Error('engine script not found');
      self.pdThreadScript = URL.createObjectURL(new Blob([await response.text()], { type: 'text/javascript' }));
    }
    importScripts(root + file);
  } catch (error) { postMessage({ failed: 'load failed: ' + error }); }
};
