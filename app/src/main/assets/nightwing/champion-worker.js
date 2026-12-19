// One Nightwing run for one move (DECISIONS.md 81). The page sends the whole UCI session as text; the engine reads it as
// its standard input, searches, prints "bestmove" and ends. Its lines go back to the page as they are printed.
// A fresh run per move avoids a blocking read of live input, which would stop the engine's own threads from reporting.
// The engine starts its search threads as copies of this same script (name "em-pthread-N"); they just load the engine.
const root = self.location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

if (self.name && self.name.startsWith('em-pthread')) {
  importScripts(root + 'nightwing.js');
} else {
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
    try { importScripts(root + 'nightwing.js'); } catch (error) { postMessage({ err: 'load failed: ' + error }); }
  };
}
