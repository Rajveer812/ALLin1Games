const { shuffle } = require('../fairness');

function generateBingoCard() {
  const ranges = [
    [1, 15],
    [16, 30],
    [31, 45],
    [46, 60],
    [61, 75],
  ];

  // card[row][col]
  const cols = ranges.map(([min, max], colIdx) => {
    const pool = [];
    for (let n = min; n <= max; n++) pool.push(n);
    const picked = shuffle(pool).slice(0, 5);
    if (colIdx === 2) {
      picked[2] = 'FREE';
    }
    return picked;
  });

  const grid = [];
  for (let r = 0; r < 5; r++) {
    const row = [];
    for (let c = 0; c < 5; c++) {
      row.push(cols[c][r]);
    }
    grid.push(row);
  }
  return grid;
}

function getLetterForNumber(n) {
  if (n <= 15) return 'B';
  if (n <= 30) return 'I';
  if (n <= 45) return 'N';
  if (n <= 60) return 'G';
  return 'O';
}

const WIN_LINES = [
  // Rows
  ...Array.from({ length: 5 }, (_, r) => Array.from({ length: 5 }, (_, c) => [r, c])),
  // Cols
  ...Array.from({ length: 5 }, (_, c) => Array.from({ length: 5 }, (_, r) => [r, c])),
  // Diagonals
  [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
  ],
  [
    [0, 4],
    [1, 3],
    [2, 2],
    [3, 1],
    [4, 0],
  ],
];

class BingoGame {
  constructor(players, ledger, options = {}) {
    if (players.length < 2 || players.length > 12) {
      throw new Error('Bingo requires 2 to 12 players');
    }
    this.ledger = ledger;
    this.options = options;
    this.autoDraw = options.autoDraw !== false;
    this.drawIntervalMs = Number(options.drawIntervalMs) || 3500;
    this.phase = 'playing'; // 'playing' | 'finished'
    this.winnerId = null;
    this.winningLine = null;

    // 75 balls shuffled fairly on server; uncalled balls stay hidden
    const allBalls = [];
    for (let i = 1; i <= 75; i++) allBalls.push(i);
    this.drawQueue = shuffle(allBalls);
    this.calledNumbers = [];
    this.calledSet = new Set();

    this.players = players.map((p) => {
      const card = generateBingoCard();
      const daubed = Array.from({ length: 5 }, (_, r) =>
        Array.from({ length: 5 }, (_, c) => r === 2 && c === 2)
      );
      return {
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        card,
        daubed,
      };
    });

    this.lastEvent = 'Bingo started! Wait for numbers or draw the first ball.';
    this.ledger.record('bingo_setup', { playerCount: this.players.length });

    // Draw first ball immediately so board isn't empty
    this.drawNextBall();
  }

  drawNextBall() {
    if (this.phase === 'finished') return { ok: false, error: 'Game is already finished' };
    if (this.drawQueue.length === 0) {
      this.lastEvent = 'All 75 balls have been called!';
      return { ok: false, error: 'All 75 balls have been called' };
    }
    const ball = this.drawQueue.pop();
    this.calledNumbers.push(ball);
    this.calledSet.add(ball);
    const label = `${getLetterForNumber(ball)}-${ball}`;
    this.lastEvent = `Ball drawn: ${label}!`;
    this.ledger.record('ball_drawn', { ball, label, totalCalled: this.calledNumbers.length });
    return { ok: true, ball, label };
  }

  handleAction(userId, action, payload = {}, isHost = false) {
    if (this.phase === 'finished') {
      return { ok: false, error: 'Game is already finished' };
    }

    if (action === 'draw_ball') {
      if (!isHost) {
        return { ok: false, error: 'Only the room host can manually draw balls' };
      }
      return this.drawNextBall();
    }

    if (action === 'toggle_auto_draw') {
      if (!isHost) {
        return { ok: false, error: 'Only the room host can toggle auto-draw' };
      }
      this.autoDraw = !this.autoDraw;
      this.lastEvent = `Auto-draw ${this.autoDraw ? 'enabled' : 'paused'} by host.`;
      return { ok: true, autoDraw: this.autoDraw };
    }

    const player = this.players.find((p) => p.userId === userId);
    if (!player) return { ok: false, error: 'Player not found' };

    if (action === 'daub_cell') {
      const row = Number(payload.row);
      const col = Number(payload.col);
      if (
        !Number.isInteger(row) ||
        !Number.isInteger(col) ||
        row < 0 ||
        row > 4 ||
        col < 0 ||
        col > 4
      ) {
        return { ok: false, error: 'Invalid cell' };
      }
      if (row === 2 && col === 2) {
        return { ok: true }; // FREE space stays daubed
      }
      const val = player.card[row][col];
      if (!this.calledSet.has(val)) {
        return { ok: false, error: `${getLetterForNumber(val)}-${val} has not been called yet!` };
      }
      player.daubed[row][col] = !player.daubed[row][col];
      return { ok: true };
    }

    if (action === 'claim_bingo') {
      // Strictly verify against BOTH player's daubed cells AND server's calledSet
      for (const line of WIN_LINES) {
        const validLine = line.every(([r, c]) => {
          const val = player.card[r][c];
          const isCalledOrFree = val === 'FREE' || this.calledSet.has(val);
          return player.daubed[r][c] && isCalledOrFree;
        });
        if (validLine) {
          this.phase = 'finished';
          this.winnerId = player.userId;
          this.winningLine = line;
          this.lastEvent = `🎉 BINGO! ${player.displayName} completed a verified line and WON!`;
          this.ledger.record('bingo_verified', { userId, line });
          this.ledger.reveal();
          return { ok: true, won: true };
        }
      }
      this.ledger.record('bingo_false_claim', { userId });
      return { ok: false, error: 'Not a valid Bingo yet! Make sure a full row, column, or diagonal is daubed.' };
    }

    return { ok: false, error: 'Unknown action' };
  }

  getStateForPlayer(userId) {
    const me = this.players.find((p) => p.userId === userId);
    const lastBall =
      this.calledNumbers.length > 0
        ? this.calledNumbers[this.calledNumbers.length - 1]
        : null;

    return {
      gameType: 'bingo',
      phase: this.phase,
      autoDraw: this.autoDraw,
      calledNumbers: [...this.calledNumbers],
      lastBall: lastBall ? { number: lastBall, label: `${getLetterForNumber(lastBall)}-${lastBall}` } : null,
      remainingCount: this.drawQueue.length,
      lastEvent: this.lastEvent,
      winnerId: this.winnerId,
      winningLine: this.winningLine,
      myCard: me ? me.card : null,
      myDaubed: me ? me.daubed : null,
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        daubCount: p.daubed.flat().filter(Boolean).length,
      })),
      fairness: this.ledger.getSummary(),
    };
  }
}

module.exports = { BingoGame };
