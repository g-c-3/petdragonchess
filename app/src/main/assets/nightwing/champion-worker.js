// One Nightwing run for one move (DECISIONS.md 81, 83, 87). The page sends the whole UCI session as text; the engine
// reads it as its standard input, searches, prints "bestmove" and ends. Its lines go back to the page as they are printed.
// A fresh run per move keeps the engine free of live input to wait for.
// With more than one thread the threaded build runs: its threads start from a copy of the engine script held in memory,
// because a worker inside a worker cannot load the file in the Android WebView. Otherwise the no-threads build runs.
const root = self.location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

self.onmessage = async (e) => {
  self.onmessage = null;
  const { input, threads } = e.data;
  let pos = 0;
  self.Module = {
    arguments: [],
    locateFile: (path) => root + path,
    stdin: () => (pos < input.length ? input.charCodeAt(pos++) : null),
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
