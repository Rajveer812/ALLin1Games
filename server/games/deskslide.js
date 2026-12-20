// Desk Slide (Three Men's Morris / Tapatan)
// 9 intersection nodes on a 3x3 matrix with horizontal, vertical, and diagonal lines:
// 0 - 1 - 2
// | \ | / |
// 3 - 4 - 5
// | / | \ |
// 6 - 7 - 8

const ADJACENCY = {
  0: [1, 3, 4],
  1: [0, 2, 4],
  2: [1, 5, 4],
  3: [0, 6, 4],
  4: [0, 1, 2, 3, 5, 6, 7, 8],
  5: [2, 8, 4],
  6: [3, 7, 4],
  7: [6, 8, 4],
  8: [5, 7, 4],
};

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const DEFAULT_LOADOUTS = [
  ['🖊️', '🧽', '✏️'], // Pen cap, Eraser, Sharpener/Pencil
  ['🪙', '📎', '🎲'], // Coin, Paperclip, Die
];

class DeskSlideGame {
  constructor(players, ledger, options = {}) {
    if (players.length !== 2) {
      throw new Error('Desk Slide requires exactly 2 players');
    }
    this.ledger = ledger;
    this.options = options;
    this.turnTimeSec = Number(options.turnTimeSec) || 0;

    this.players = players.map((p, idx) => ({
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      isBot: Boolean(p.isBot),
      seat: idx, // 0 or 1
      color: idx === 0 ? '#38bdf8' : '#fb7185',
      items: DEFAULT_LOADOUTS[idx],
      placedCount: 0,
    }));

    // board[0..8]: null or { seat: 0|1, itemIndex: 0|1|2 }
    this.board = new Array(9).fill(null);
    this.turnIndex = 0;
    this.phase = 'placing'; // 'placing' | 'sliding' | 'finished'
    this.winnerId = null;
    this.winningLine = null;
    this.lastMove = null;
    this.moveSeq = 0;
    this.lastEvent = `${this.players[0].displayName} places their first piece!`;
    this.turnEndsAt = this.turnTimeSec > 0 ? Date.now() + this.turnTimeSec * 1000 : null;

    this.ledger.record('match_start', {
      players: this.players.map((p) => ({ userId: p.userId, seat: p.seat, isBot: p.isBot })),
    });
  }

  refreshTurnClock() {
    this.turnEndsAt =
      this.phase !== 'finished' && this.turnTimeSec > 0
        ? Date.now() + this.turnTimeSec * 1000
        : null;
  }

  getCurrentPlayer() {
    return this.players[this.turnIndex];
  }

  checkWinner(seat) {
    for (const line of WIN_LINES) {
      if (line.every((idx) => this.board[idx] && this.board[idx].seat === seat)) {
        return line;
      }
    }
    return null;
  }

  getLegalSlidesForSeat(seat) {
    const moves = [];
    for (let from = 0; from < 9; from++) {
      if (this.board[from]?.seat !== seat) continue;
      for (const to of ADJACENCY[from]) {
        if (!this.board[to]) {
          moves.push({ from, to });
        }
      }
    }
    return moves;
  }

  advanceTurn() {
    this.turnIndex = this.turnIndex === 0 ? 1 : 0;
    const next = this.getCurrentPlayer();

    if (this.phase === 'placing' && this.players.every((p) => p.placedCount >= 3)) {
      this.phase = 'sliding';
    }

    if (this.phase === 'sliding') {
      const legal = this.getLegalSlidesForSeat(next.seat);
      if (legal.length === 0) {
        const other = this.players[this.turnIndex === 0 ? 1 : 0];
        this.phase = 'finished';
        this.winnerId = other.userId;
        this.turnEndsAt = null;
        this.lastEvent = `${next.displayName} has no legal slides! ${other.displayName} wins!`;
        this.ledger.reveal();
        return;
      }
      this.lastEvent = `${next.displayName}'s turn to slide a piece!`;
    } else {
      this.lastEvent = `${next.displayName}'s turn to place a piece (${next.placedCount}/3).`;
    }
    this.refreshTurnClock();
  }

  pickBotAction(botUserId) {
    if (this.phase === 'finished') return null;
    const current = this.getCurrentPlayer();
    if (!current || current.userId !== botUserId) return null;

    const mySeat = current.seat;
    const oppSeat = mySeat === 0 ? 1 : 0;

    if (this.phase === 'placing') {
      const empty = [];
      for (let i = 0; i < 9; i++) if (!this.board[i]) empty.push(i);

      // 1. Immediate win
      for (const pos of empty) {
        this.board[pos] = { seat: mySeat, itemIndex: current.placedCount };
        const win = this.checkWinner(mySeat);
        this.board[pos] = null;
        if (win) return { action: 'place', payload: { node: pos } };
      }
      // 2. Block opponent win
      for (const pos of empty) {
        this.board[pos] = { seat: oppSeat, itemIndex: 0 };
        const oppWin = this.checkWinner(oppSeat);
        this.board[pos] = null;
        if (oppWin) return { action: 'place', payload: { node: pos } };
      }
      // 3. Center or corners
      if (!this.board[4]) return { action: 'place', payload: { node: 4 } };
      return { action: 'place', payload: { node: empty[0] } };
    }

    if (this.phase === 'sliding') {
      const legal = this.getLegalSlidesForSeat(mySeat);
      if (legal.length === 0) return null;

      for (const mv of legal) {
        const piece = this.board[mv.from];
        this.board[mv.from] = null;
        this.board[mv.to] = piece;
        const win = this.checkWinner(mySeat);
        this.board[mv.to] = null;
        this.board[mv.from] = piece;
        if (win) return { action: 'slide', payload: mv };
      }
      // Prefer center or block
      const centerMove = legal.find((m) => m.to === 4);
      return { action: 'slide', payload: centerMove || legal[0] };
    }
    return null;
  }

  handleTurnTimeout() {
    if (this.phase === 'finished') return false;
    const current = this.getCurrentPlayer();
    const move = this.pickBotAction(current.userId);
    if (!move) return false;
    this.handleAction(current.userId, move.action, move.payload);
    this.lastEvent = `⏱️ Turn timer expired for ${current.displayName} — auto-played!`;
    return true;
  }

  handleAction(userId, action, payload = {}) {
    if (this.phase === 'finished') {
      return { ok: false, error: 'Game is already finished' };
    }
    const current = this.getCurrentPlayer();
    if (current.userId !== userId) {
      return { ok: false, error: 'Not your turn' };
    }

    if (action === 'place') {
      if (this.phase !== 'placing') {
        return { ok: false, error: 'All pieces placed — slide a piece instead!' };
      }
      const node = Number(payload.node);
      if (!Number.isInteger(node) || node < 0 || node > 8) {
        return { ok: false, error: 'Invalid board position' };
      }
      if (this.board[node]) {
        return { ok: false, error: 'That intersection is already occupied' };
      }

      const itemIndex = current.placedCount;
      this.board[node] = { seat: current.seat, itemIndex };
      current.placedCount += 1;
      this.moveSeq += 1;
      this.lastMove = { seq: this.moveSeq, type: 'place', seat: current.seat, to: node };
      this.ledger.record('place_piece', { userId, node, itemIndex });

      const winLine = this.checkWinner(current.seat);
      if (winLine) {
        this.phase = 'finished';
        this.winnerId = current.userId;
        this.winningLine = winLine;
        this.turnEndsAt = null;
        this.lastEvent = `🎉 ${current.displayName} connected 3 in a row and WON!`;
        this.ledger.reveal();
        return { ok: true, won: true };
      }

      this.advanceTurn();
      return { ok: true };
    }

    if (action === 'slide') {
      if (this.phase !== 'sliding') {
        return { ok: false, error: 'Place all 3 pieces before sliding!' };
      }
      const from = Number(payload.from);
      const to = Number(payload.to);
      if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        from > 8 ||
        to < 0 ||
        to > 8
      ) {
        return { ok: false, error: 'Invalid slide coordinates' };
      }
      const piece = this.board[from];
      if (!piece || piece.seat !== current.seat) {
        return { ok: false, error: 'Select one of your own pieces' };
      }
      if (!ADJACENCY[from].includes(to)) {
        return { ok: false, error: 'You can only slide along a drawn line to an adjacent spot' };
      }
      if (this.board[to]) {
        return { ok: false, error: 'Target spot is occupied' };
      }

      this.board[from] = null;
      this.board[to] = piece;
      this.moveSeq += 1;
      this.lastMove = { seq: this.moveSeq, type: 'slide', seat: current.seat, from, to };
      this.ledger.record('slide_piece', { userId, from, to });

      const winLine = this.checkWinner(current.seat);
      if (winLine) {
        this.phase = 'finished';
        this.winnerId = current.userId;
        this.winningLine = winLine;
        this.turnEndsAt = null;
        this.lastEvent = `🎉 ${current.displayName} connected 3 in a row and WON!`;
        this.ledger.reveal();
        return { ok: true, won: true };
      }

      this.advanceTurn();
      return { ok: true };
    }

    return { ok: false, error: 'Unknown action' };
  }

  getStateForPlayer(userId) {
    const current = this.getCurrentPlayer();
    return {
      gameType: 'deskslide',
      phase: this.phase,
      turnUserId: current ? current.userId : null,
      turnEndsAt: this.turnEndsAt,
      turnTimeSec: this.turnTimeSec,
      board: this.board.map((cell) => (cell ? { ...cell } : null)),
      winningLine: this.winningLine,
      lastMove: this.lastMove,
      lastEvent: this.lastEvent,
      winnerId: this.winnerId,
      mySeat: this.players.find((p) => p.userId === userId)?.seat ?? null,
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        isBot: p.isBot,
        seat: p.seat,
        color: p.color,
        items: p.items,
        placedCount: p.placedCount,
      })),
      fairness: this.ledger.getSummary(),
    };
  }
}

module.exports = { DeskSlideGame, ADJACENCY, WIN_LINES };
