// Challenger Chess page: Nightwing answers the page's search call (DECISIONS.md 39, 91), through champion-engine.js.
// The request carries the whole position, castling rights and counters included.
(function () {
  window.challengerSpawnEngine = () => window.championSpawnEngine((req) => {
    const f = String(req.fen).trim().split(/\s+/).slice(0, 6);
    while (f.length < 6) f.push(f.length === 4 ? '0' : '1');
    return f.join(' ');
  });
})();
