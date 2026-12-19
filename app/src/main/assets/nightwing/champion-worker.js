// One Nightwing run for one move (DECISIONS.md 81, 83). The page sends the whole UCI session as text; the engine reads it
// as its standard input, searches inline (the no-threads build, `nightwing-st`), prints "bestmove" and ends. Its lines go
// back to the page as they are printed. A fresh run per move keeps the engine free of live input to wait for.
const root = self.location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

self.onmessage = (e) => {
  self.onmessage = null;
  const { input } = e.data;
  let pos = 0;
  self.Module = {
    arguments: [],
    locateFile: (path) => root + path,
    stdin: () => (pos < input.length ? input.charCodeAt(pos++) : null),
    print: (line) => postMessage({ line }),
    printErr: (line) => postMessage({ err: String(line) }),
    onExit: (code) => postMessage({ exit: code }),
  };
  try { importScripts(root + 'nightwing-st.js'); } catch (error) { postMessage({ err: 'load failed: ' + error }); }
};
