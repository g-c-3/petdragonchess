// Two Players Chaos (DECISIONS.md 101): the Pet Dragon page's own rules behind the calls two-player.js makes on
// chess.js. The page keeps its position in globals, so each call lends them this game's state and gives them back.
/* global customBoard:writable, customTurn:writable, enPassantSq:writable, movedKings:writable, movedRooks:writable,
   movedPawns:writable, pawnStartSquares:writable, positionCounts:writable, halfMoveClock:writable, uciMoveHistory:writable */
const take = () => ({ customBoard, customTurn, enPassantSq, movedKings, movedRooks, movedPawns, pawnStartSquares,
  positionCounts, halfMoveClock, uciMoveHistory });
const put = s => {
  ({ customBoard, customTurn, enPassantSq, movedKings, movedRooks, movedPawns, pawnStartSquares,
    positionCounts, halfMoveClock, uciMoveHistory } = s);
};
const index = name => (8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97;
const square = i => 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));

// A new opening from the page's generator: no seed or code left over from a single-player game.
export function chaosOpening() {
  const kept = [window.chMode, window.pdNextFen, window.pdChaosRandom];
  window.chMode = false;
  window.pdNextFen = null;
  window.pdChaosRandom = null;
  const fen = window.generateChaosFen();
  [window.chMode, window.pdNextFen, window.pdChaosRandom] = kept;
  return fen;
}

export class ChaosGame {
  constructor(fen) {
    this.fen = fen;
    this.made = [];
    const own = take();
    const board = window.boardStateFromFen(fen);
    board.forEach((p, i) => { if (p && p.type === 'p') p._id = i; });
    this.state = { customBoard: board, customTurn: 'w', enPassantSq: -1, movedKings: new Set(), movedRooks: new Set(),
      movedPawns: new Set(), pawnStartSquares: [], positionCounts: {}, halfMoveClock: 0, uciMoveHistory: [] };
    put(this.state);
    try {
      window._recordPawnStartSquares(customBoard);
      window.recordPosition();
    } finally { this.state = take(); put(own); }
  }
  with(run) {
    const own = take();
    put(this.state);
    try { return run(); } finally { this.state = take(); put(own); }
  }
  turn() { return this.state.customTurn; }
  board() { return this.state.customBoard.slice(); }
  get(name) { return this.state.customBoard[index(name)]; }
  legal() { return this.with(() => window.getCustomMoves(customBoard, customTurn, false)); }
  moves({ square: from }) {
    return this.legal().filter(m => m.from === index(from))
      .map(m => ({ from, to: square(m.to), promotion: m.promotion }));
  }
  move({ from, to, promotion }) {
    const found = this.moves({ square: from }).find(m => m.to === to && (!m.promotion || m.promotion === (promotion || 'q')));
    if (!found) throw new Error('Illegal move');
    const piece = this.get(from), color = piece.color;
    // A pawn that changes file onto an empty square takes the pawn beside it.
    const taken = this.get(to) || (piece.type === 'p' && from[0] !== to[0] ? this.get(to[0] + from[1]) : null);
    const made = { color, from, to, captured: taken?.type, uci: from + to + (found.promotion || '') };
    this.with(() => {
      window.applyCustomMove(from, to, found.promotion);
      customTurn = color === 'w' ? 'b' : 'w';
      window.recordPosition();
    });
    this.made.push(made);
    return made;
  }
  history(options) { return this.made.map(m => (options?.verbose ? m : m.uci)); }
  isCheck() { return this.with(() => window.isInCheck(customBoard, customTurn)); }
  isCheckmate() { return this.isCheck() && !this.legal().length; }
  isStalemate() { return !this.isCheck() && !this.legal().length; }
  isThreefoldRepetition() { return this.with(() => positionCounts[window.currentPositionKey()] >= 3); }
  // The page's own list: bare kings, one minor, or a bishop each on the same square colour.
  isInsufficientMaterial() {
    const left = this.state.customBoard.map((p, i) => p && p.type !== 'k' && { ...p, shade: (i % 8 + Math.floor(i / 8)) % 2 })
      .filter(Boolean);
    if (!left.length) return true;
    if (left.length === 1) return 'nb'.includes(left[0].type);
    const [a, b] = left;
    return left.length === 2 && a.type === 'b' && b.type === 'b' && a.color !== b.color && a.shade === b.shade;
  }
  isDraw() {
    return this.isStalemate() || this.isInsufficientMaterial() || this.isThreefoldRepetition() || this.state.halfMoveClock >= 100;
  }
}
