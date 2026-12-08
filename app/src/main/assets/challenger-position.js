// Loads a changed position into the page's own game state (DECISIONS.md 52). Challenger page only.
window.challengerLoadPosition = function (fen) {
  const [, turn, rights, , , full] = fen.split(' ');
  customBoard = boardStateFromFen(fen);
  customTurn = turn;
  movedPawns = new Set();
  movedKings = new Set();
  movedRooks = new Set();
  if (!/[KQ]/.test(rights)) movedKings.add('w');
  if (!/[kq]/.test(rights)) movedKings.add('b');
  for (const [flag, sq] of [['K', 63], ['Q', 56], ['k', 7], ['q', 0]]) {
    if (!rights.includes(flag)) movedRooks.add(sq);
  }
  let pawnId = 0;
  customBoard.forEach(p => { if (p && p.type === 'p') p._id = pawnId++; });
  // Standard chess: a double step only from the second rank.
  _recordPawnStartSquares(customBoard.map((p, i) =>
    p && p.type === 'p' && (i >> 3) === (p.color === 'w' ? 6 : 1) ? p : null));
  enPassantSq = -1;
  halfMoveClock = 0;
  fullmoveNumber = Number(full) || fullmoveNumber;
  selectedSq = null;
  legalMoves = [];
  lastMove = null;
  positionCounts = {};
  recordPosition();
  customInCheck = false; // the caller sets the check state with the page's own test
  renderBoard();
};
