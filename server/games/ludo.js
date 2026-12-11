const { randomInt } = require('../fairness');

const COLOR_ASSIGNMENTS = {
  2: ['red', 'yellow'],
  3: ['red', 'green', 'yellow'],
  4: ['red', 'green', 'yellow', 'blue'],
};

const START_OFFSETS = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

function getTrackIndex(color, progress) {
  if (progress < 0 || progress > 50) return null;
  return (START_OFFSETS[color] + progress) % 52;
}

class LudoGame {
  constructor(players, ledger, options = {}) {
    if (players.length < 2 || players.length > 4) {
      throw new Error('Ludo requires 2 to 4 players');
    }
    this.ledger = ledger;
    this.options = options;
    this.turnTimeSec = Number(options.turnTimeSec) || 0;
    const colors = COLOR_ASSIGNMENTS[players.length];
    this.players = players.map((p, idx) => ({
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      isBot: Boolean(p.isBot),
      color: colors[idx],
      tokens: [-1, -1, -1, -1],
      finishedCount: 0,
      rank: null,
    }));

    this.turnIndex = 0;
    this.phase = 'roll'; // 'roll' | 'move' | 'finished'
    this.diceValue = null;
    this.rollSeq = 0;
    this.lastRoll = null;
    this.moveSeq = 0;
    this.lastMove = null;
    this.consecutiveSixes = 0;
    this.legalTokenIndices = [];
    this.lastEvent = `${this.players[0].displayName}'s turn to roll!`;
    this.winnerId = null;
    this.winners = [];
    this.turnEndsAt = this.turnTimeSec > 0 ? Date.now() + this.turnTimeSec * 1000 : null;
    this.ledger.record('match_start', {
      players: this.players.map((p) => ({ userId: p.userId, color: p.color, isBot: p.isBot })),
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

  computeLegalMoves(player, dice) {
    const legal = [];
    for (let i = 0; i < 4; i++) {
      const prog = player.tokens[i];
      if (prog === -1) {
        if (dice === 6) legal.push(i);
      } else if (prog < 56 && prog + dice <= 56) {
        legal.push(i);
      }
    }
    return legal;
  }

  advanceTurn(customNote = null) {
    this.diceValue = null;
    this.legalTokenIndices = [];
    this.consecutiveSixes = 0;

    const activePlayers = this.players.filter((p) => p.finishedCount < 4);
    if (activePlayers.length <= 1) {
      if (activePlayers.length === 1 && !activePlayers[0].rank) {
        activePlayers[0].rank = this.winners.length + 1;
        this.winners.push(activePlayers[0].userId);
      }
      this.phase = 'finished';
      this.winnerId = this.winners[0] || this.players[0].userId;
      this.turnEndsAt = null;
      this.ledger.reveal();
      return;
    }

    let next = (this.turnIndex + 1) % this.players.length;
    while (this.players[next].finishedCount >= 4) {
      next = (next + 1) % this.players.length;
    }
    this.turnIndex = next;
    this.phase = 'roll';
    const nextName = this.getCurrentPlayer().displayName;
    this.lastEvent = customNote ? `${customNote} ${nextName}'s turn!` : `${nextName}'s turn to roll!`;
    this.refreshTurnClock();
  }

  pickBotAction(botUserId) {
    if (this.phase === 'finished') return null;
    const current = this.getCurrentPlayer();
    if (!current || current.userId !== botUserId) return null;

    if (this.phase === 'roll') {
      return { action: 'roll_dice', payload: {} };
    }

    if (this.phase === 'move' && this.legalTokenIndices.length > 0) {
      let bestToken = this.legalTokenIndices[0];
      let bestScore = -999;

      for (const idx of this.legalTokenIndices) {
        const prog = current.tokens[idx];
        const nextProg = prog === -1 ? 0 : prog + this.diceValue;
        let score = nextProg * 0.5;

        if (nextProg === 56) score += 200; // Reaches home
        if (prog === -1) score += 90; // Exits yard

        if (nextProg >= 0 && nextProg <= 50) {
          const trackIdx = getTrackIndex(current.color, nextProg);
          if (SAFE_TRACK_INDICES.has(trackIdx)) {
            score += 55;
          } else {
            // Check for capture opportunity
            for (const opp of this.players) {
              if (opp.userId === current.userId) continue;
              if (opp.tokens.some((t) => getTrackIndex(opp.color, t) === trackIdx)) {
                score += 160;
              }
            }
          }
        }

        if (score > bestScore) {
          bestScore = score;
          bestToken = idx;
        }
      }
      return { action: 'move_token', payload: { tokenIndex: bestToken } };
    }
    return null;
  }

  handleTurnTimeout() {
    if (this.phase === 'finished') return false;
    const current = this.getCurrentPlayer();
    if (!current) return false;

    if (this.phase === 'roll') {
      const rollRes = this.handleAction(current.userId, 'roll_dice');
      if (rollRes.ok && this.phase === 'move' && this.legalTokenIndices.length > 0) {
        this.handleAction(current.userId, 'move_token', {
          tokenIndex: this.legalTokenIndices[0],
        });
      }
      this.lastEvent = `⏱️ Turn timer expired for ${current.displayName} — auto-played!`;
      return true;
    }

    if (this.phase === 'move' && this.legalTokenIndices.length > 0) {
      this.handleAction(current.userId, 'move_token', {
        tokenIndex: this.legalTokenIndices[0],
      });
      this.lastEvent = `⏱️ Turn timer expired for ${current.displayName} — auto-moved!`;
      return true;
    }

    return false;
  }

  handleAction(userId, action, payload = {}) {
    if (this.phase === 'finished') {
      return { ok: false, error: 'Game is already finished' };
    }
    const current = this.getCurrentPlayer();
    if (current.userId !== userId) {
      return { ok: false, error: 'Not your turn' };
    }

    if (action === 'roll_dice') {
      if (this.phase !== 'roll') {
        return { ok: false, error: 'You already rolled. Choose a token to move.' };
      }

      const roll = randomInt(1, 7);
      this.diceValue = roll;
      this.rollSeq += 1;
      this.ledger.record('dice_roll', {
        userId,
        color: current.color,
        roll,
      });

      if (roll === 6) {
        this.consecutiveSixes += 1;
        if (this.consecutiveSixes >= 3) {
          this.lastRoll = {
            seq: this.rollSeq,
            userId,
            displayName: current.displayName,
            color: current.color,
            value: roll,
            outcome: 'forfeited',
          };
          this.advanceTurn(`${current.displayName} rolled three 6s! Turn forfeited.`);
          return { ok: true, roll, forfeited: true };
        }
      } else {
        this.consecutiveSixes = 0;
      }

      const legal = this.computeLegalMoves(current, roll);
      this.legalTokenIndices = legal;

      if (legal.length === 0) {
        this.lastRoll = {
          seq: this.rollSeq,
          userId,
          displayName: current.displayName,
          color: current.color,
          value: roll,
          outcome: 'no_moves',
        };
        this.advanceTurn(`${current.displayName} rolled ${roll} (no legal moves).`);
        return { ok: true, roll, noMoves: true };
      }

      this.lastRoll = {
        seq: this.rollSeq,
        userId,
        displayName: current.displayName,
        color: current.color,
        value: roll,
        outcome: 'move',
      };
      this.phase = 'move';
      this.lastEvent = `${current.displayName} rolled a ${roll}! Pick a highlighted token.`;
      this.refreshTurnClock();
      return { ok: true, roll, legalTokenIndices: legal };
    }

    if (action === 'move_token') {
      if (this.phase !== 'move') {
        return { ok: false, error: 'Roll the dice first' };
      }
      const tokenIndex = Number(payload.tokenIndex);
      if (!Number.isInteger(tokenIndex) || !this.legalTokenIndices.includes(tokenIndex)) {
        return { ok: false, error: 'Invalid token move' };
      }

      const roll = this.diceValue;
      const oldProg = current.tokens[tokenIndex];
      const newProg = oldProg === -1 ? 0 : oldProg + roll;
      current.tokens[tokenIndex] = newProg;

      let capturedInfo = null;
      let reachedHome = false;

      if (newProg === 56) {
        current.finishedCount += 1;
        reachedHome = true;
      } else if (newProg >= 0 && newProg <= 50) {
        const trackIdx = getTrackIndex(current.color, newProg);
        if (!SAFE_TRACK_INDICES.has(trackIdx)) {
          for (const opp of this.players) {
            if (opp.userId === current.userId) continue;
            for (let t = 0; t < 4; t++) {
              const oppTrack = getTrackIndex(opp.color, opp.tokens[t]);
              if (oppTrack === trackIdx) {
                opp.tokens[t] = -1;
                capturedInfo = {
                  victimName: opp.displayName,
                  victimColor: opp.color,
                };
              }
            }
          }
        }
      }

      this.moveSeq += 1;
      this.lastMove = {
        seq: this.moveSeq,
        userId,
        color: current.color,
        tokenIndex,
        from: oldProg,
        to: newProg,
        captured: capturedInfo,
      };

      this.ledger.record('token_move', {
        userId,
        tokenIndex,
        from: oldProg,
        to: newProg,
        captured: capturedInfo,
      });

      if (current.finishedCount === 4 && !current.rank) {
        current.rank = this.winners.length + 1;
        this.winners.push(current.userId);
        this.phase = 'finished';
        this.winnerId = current.userId;
        this.turnEndsAt = null;
        this.lastEvent = `${current.displayName} got all 4 tokens home and WON!`;
        this.ledger.reveal();
        return { ok: true, finished: true };
      }

      if (roll === 6 || capturedInfo || reachedHome) {
        this.phase = 'roll';
        this.legalTokenIndices = [];
        const reasons = [];
        if (roll === 6) reasons.push('rolled a 6');
        if (capturedInfo) reasons.push(`captured ${capturedInfo.victimName}`);
        if (reachedHome) reasons.push('reached Home');
        this.lastEvent = `${current.displayName} ${reasons.join(' & ')} — bonus roll!`;
        this.refreshTurnClock();
        return { ok: true, bonusRoll: true, captured: capturedInfo };
      }

      this.advanceTurn(`${current.displayName} moved a token (${roll}).`);
      return { ok: true };
    }

    return { ok: false, error: 'Unknown action' };
  }

  getStateForPlayer(userId) {
    const current = this.getCurrentPlayer();
    return {
      gameType: 'ludo',
      phase: this.phase,
      turnUserId: current ? current.userId : null,
      turnEndsAt: this.turnEndsAt,
      turnTimeSec: this.turnTimeSec,
      diceValue: this.diceValue,
      lastRoll: this.lastRoll,
      lastMove: this.lastMove,
      legalTokenIndices: current && current.userId === userId ? this.legalTokenIndices : [],
      lastEvent: this.lastEvent,
      winnerId: this.winnerId,
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        isBot: p.isBot,
        color: p.color,
        tokens: [...p.tokens],
        finishedCount: p.finishedCount,
        rank: p.rank,
      })),
      fairness: this.ledger.getSummary(),
    };
  }
}

module.exports = { LudoGame, START_OFFSETS, SAFE_TRACK_INDICES };
