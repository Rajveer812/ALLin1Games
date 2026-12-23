const { shuffle, randomInt } = require('../fairness');
const { WORD_LEVELS, WORD_BANK } = require('../wordBank');

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

class ScribblGame {
  constructor(players, ledger, options = {}) {
    if (players.length < 2 || players.length > 10) {
      throw new Error('Scribbl requires 2 to 10 players');
    }
    this.ledger = ledger;
    this.totalRounds = Math.min(Math.max(Number(options.rounds) || 3, 1), 6);
    this.drawTimeSec = Math.min(Math.max(Number(options.drawTimeSec) || 75, 30), 120);
    this.chooseTimeSec = 15;
    const validDifficulties = ['easy', 'medium', 'hard', 'mixed'];
    this.difficulty = validDifficulties.includes(options.difficulty) ? options.difficulty : 'medium';

    // Parse optional custom word pack
    const rawCustom = Array.isArray(options.customWords)
      ? options.customWords
      : String(options.customWords || '')
          .split(',')
          .map((w) => w.trim())
          .filter((w) => w.length >= 2 && w.length <= 28);
    this.customWords = Array.from(new Set(rawCustom.map((w) => w.toLowerCase())));

    const basePool =
      this.difficulty === 'mixed'
        ? WORD_BANK
        : WORD_LEVELS[this.difficulty] || WORD_LEVELS.medium;
    this.wordPool =
      this.customWords.length >= 3 ? [...this.customWords] : [...this.customWords, ...basePool];

    this.players = players.map((p) => ({
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      score: 0,
      turnGain: 0,
    }));

    this.round = 1;
    this.drawerIndex = 0;
    this.phase = 'choosing'; // 'choosing' | 'drawing' | 'turn_end' | 'finished'
    this.wordChoices = [];
    this.secretWord = null;
    this.revealedIndices = new Set();
    this.guessedUserIds = new Set();
    this.canvasHistory = []; // stroke/fill/clear events for late joiners
    // Reuse room-level usedWords Set if provided so words never repeat across games
    this.usedWords = options.usedWords instanceof Set ? options.usedWords : new Set();
    this.phaseEndsAt = Date.now() + this.chooseTimeSec * 1000;
    this.winnerId = null;
    this.lastEvent = '';

    this.startChoosingTurn();
  }

  getDrawer() {
    return this.players[this.drawerIndex];
  }

  pickWordChoices() {
    if (this.difficulty === 'mixed' && this.customWords.length < 3) {
      const picks = [];
      for (const lvl of ['easy', 'medium', 'hard']) {
        let pool = WORD_LEVELS[lvl].filter((w) => !this.usedWords.has(w));
        if (pool.length === 0) {
          // Clear only this tier's words from usedWords
          for (const w of WORD_LEVELS[lvl]) this.usedWords.delete(w);
          pool = [...WORD_LEVELS[lvl]];
        }
        const chosen = shuffle(pool)[0];
        if (chosen) {
          picks.push(chosen);
          this.usedWords.add(chosen);
        }
      }
      return picks;
    }

    let available = this.wordPool.filter((w) => !this.usedWords.has(w));
    if (available.length < 3) {
      // Only clear words belonging to this pool before picking
      for (const w of this.wordPool) this.usedWords.delete(w);
      available = [...this.wordPool];
    }
    const choices = shuffle(available).slice(0, 3);
    // Mark ALL 3 offered choices as used so other players never get repeated options
    for (const c of choices) {
      this.usedWords.add(c);
    }
    return choices;
  }

  startChoosingTurn() {
    this.phase = 'choosing';
    this.secretWord = null;
    this.revealedIndices.clear();
    this.guessedUserIds.clear();
    this.canvasHistory = [];
    for (const p of this.players) p.turnGain = 0;

    this.wordChoices = this.pickWordChoices();
    this.phaseEndsAt = Date.now() + this.chooseTimeSec * 1000;
    const drawer = this.getDrawer();
    this.lastEvent = `${drawer.displayName} is choosing a word...`;
    this.ledger.record('turn_choosing', { round: this.round, drawerId: drawer.userId });
  }

  selectWord(word) {
    this.secretWord = word;
    this.usedWords.add(word);
    this.phase = 'drawing';
    this.phaseEndsAt = Date.now() + this.drawTimeSec * 1000;
    this.revealedIndices.clear();
    const drawer = this.getDrawer();
    this.lastEvent = `${drawer.displayName} is drawing! Type your guess in chat!`;
    this.ledger.record('word_chosen', {
      round: this.round,
      drawerId: drawer.userId,
      wordLength: word.length,
    });
  }

  revealOneHint() {
    if (!this.secretWord) return false;
    const candidates = [];
    for (let i = 0; i < this.secretWord.length; i++) {
      if (this.secretWord[i] !== ' ' && !this.revealedIndices.has(i)) {
        candidates.push(i);
      }
    }
    if (candidates.length <= 1) return false;
    const pick = candidates[randomInt(0, candidates.length)];
    this.revealedIndices.add(pick);
    return true;
  }

  getMaskedWord() {
    if (!this.secretWord) return '';
    return this.secretWord
      .split('')
      .map((ch, idx) => {
        if (ch === ' ') return '  ';
        if (this.revealedIndices.has(idx)) return ch.toUpperCase();
        return '_';
      })
      .join(' ');
  }

  endTurn(reason = 'Time is up!') {
    this.phase = 'turn_end';
    this.phaseEndsAt = Date.now() + 4500;
    this.lastEvent = `${reason} The word was "${this.secretWord?.toUpperCase()}".`;
    this.ledger.record('turn_ended', {
      round: this.round,
      word: this.secretWord,
      guessersCount: this.guessedUserIds.size,
    });
  }

  advanceAfterTurnEnd() {
    if (this.drawerIndex + 1 < this.players.length) {
      this.drawerIndex += 1;
      this.startChoosingTurn();
      return;
    }
    if (this.round < this.totalRounds) {
      this.round += 1;
      this.drawerIndex = 0;
      this.startChoosingTurn();
      return;
    }

    // Match finished
    this.phase = 'finished';
    const sorted = [...this.players].sort((a, b) => b.score - a.score);
    this.winnerId = sorted[0]?.userId || null;
    this.lastEvent = `Game Over! ${sorted[0]?.displayName} wins with ${sorted[0]?.score} points!`;
    this.ledger.reveal();
  }

  tick() {
    if (this.phase === 'finished') return false;
    const now = Date.now();

    if (this.phase === 'choosing' && now >= this.phaseEndsAt) {
      const autoWord = this.wordChoices[randomInt(0, this.wordChoices.length)];
      this.selectWord(autoWord);
      return true;
    }

    if (this.phase === 'drawing') {
      const remainingMs = this.phaseEndsAt - now;
      if (remainingMs <= 0) {
        this.endTurn("Time's up!");
        return true;
      }

      const totalMs = this.drawTimeSec * 1000;
      if (this.difficulty === 'hard') {
        // Hard mode: only 1 late hint at 25% time remaining
        if (remainingMs < totalMs * 0.25 && this.revealedIndices.size === 0) {
          this.revealOneHint();
          return true;
        }
      } else {
        // Progressive hints at 50% and 25% time left
        if (remainingMs < totalMs * 0.5 && this.revealedIndices.size === 0) {
          this.revealOneHint();
          return true;
        }
        if (remainingMs < totalMs * 0.25 && this.revealedIndices.size === 1) {
          this.revealOneHint();
          return true;
        }
      }
      return false;
    }

    if (this.phase === 'turn_end' && now >= this.phaseEndsAt) {
      this.advanceAfterTurnEnd();
      return true;
    }

    return false;
  }

  handleAction(userId, action, payload = {}) {
    if (this.phase === 'finished') {
      return { ok: false, error: 'Game is finished' };
    }
    const drawer = this.getDrawer();

    if (action === 'choose_word') {
      if (this.phase !== 'choosing') {
        return { ok: false, error: 'Not in word selection phase' };
      }
      if (drawer.userId !== userId) {
        return { ok: false, error: 'Only the drawer can choose the word' };
      }
      const { word } = payload;
      if (!this.wordChoices.includes(word)) {
        return { ok: false, error: 'Invalid word choice' };
      }
      this.selectWord(word);
      return { ok: true };
    }

    if (action === 'draw_event') {
      if (this.phase !== 'drawing' || drawer.userId !== userId) {
        return { ok: false, error: 'Only the active drawer can draw right now' };
      }
      const ev = payload.event;
      if (!ev || typeof ev !== 'object') return { ok: false, error: 'Invalid draw event' };

      if (ev.type === 'clear') {
        this.canvasHistory = [];
      } else if (ev.type === 'undo') {
        // Remove strokes belonging to last strokeId
        if (this.canvasHistory.length > 0) {
          const lastStrokeId = this.canvasHistory[this.canvasHistory.length - 1].strokeId;
          if (lastStrokeId) {
            this.canvasHistory = this.canvasHistory.filter((item) => item.strokeId !== lastStrokeId);
          } else {
            this.canvasHistory.pop();
          }
        }
      } else if (ev.type === 'stroke' || ev.type === 'fill') {
        if (this.canvasHistory.length < 4000) {
          this.canvasHistory.push(ev);
        }
      }
      return { ok: true, broadcastDrawEvent: ev };
    }

    if (action === 'guess') {
      if (this.phase !== 'drawing') {
        return { ok: true, passToChat: true };
      }
      const text = String(payload.text || '').trim();
      if (!text) return { ok: false, error: 'Empty guess' };

      if (drawer.userId === userId) {
        return { ok: false, error: "Drawer can't send guesses during drawing!" };
      }
      if (this.guessedUserIds.has(userId)) {
        return { ok: true, alreadyGuessedChat: true, text };
      }

      const normalizedGuess = text.toLowerCase();
      const normalizedSecret = this.secretWord.toLowerCase();

      if (normalizedGuess === normalizedSecret) {
        this.guessedUserIds.add(userId);
        const player = this.players.find((p) => p.userId === userId);
        const remainingRatio = Math.max(
          0,
          (this.phaseEndsAt - Date.now()) / (this.drawTimeSec * 1000)
        );
        const points = Math.round(120 + 380 * remainingRatio);
        player.score += points;
        player.turnGain += points;

        // Drawer bonus
        const drawerBonus = 60;
        drawer.score += drawerBonus;
        drawer.turnGain += drawerBonus;

        this.ledger.record('correct_guess', { userId, points });

        const nonDrawersCount = this.players.length - 1;
        if (this.guessedUserIds.size >= nonDrawersCount) {
          this.endTurn('Everyone guessed the word!');
        }

        return {
          ok: true,
          correctGuess: true,
          points,
          guesserName: player.displayName,
        };
      }

      // Close guess check
      if (
        normalizedSecret.length >= 4 &&
        levenshtein(normalizedGuess, normalizedSecret) <= 2
      ) {
        return {
          ok: true,
          closeGuess: true,
          text,
        };
      }

      return { ok: true, passToChat: true, text };
    }

    return { ok: false, error: 'Unknown action' };
  }

  getStateForPlayer(userId, includeCanvas = true) {
    const drawer = this.getDrawer();
    const isDrawer = drawer && drawer.userId === userId;
    const hasGuessed = this.guessedUserIds.has(userId);

    const state = {
      gameType: 'scribbl',
      phase: this.phase,
      difficulty: this.difficulty,
      round: this.round,
      totalRounds: this.totalRounds,
      drawerUserId: drawer ? drawer.userId : null,
      phaseEndsAt: this.phaseEndsAt,
      wordChoices: isDrawer && this.phase === 'choosing' ? this.wordChoices : null,
      secretWord:
        this.phase === 'turn_end' || this.phase === 'finished' || isDrawer || hasGuessed
          ? this.secretWord
          : null,
      wordMask: this.phase === 'drawing' ? this.getMaskedWord() : '',
      wordLength: this.secretWord ? this.secretWord.replace(/\s/g, '').length : 0,
      guessedUserIds: Array.from(this.guessedUserIds),
      lastEvent: this.lastEvent,
      winnerId: this.winnerId,
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        score: p.score,
        turnGain: p.turnGain,
        hasGuessed: this.guessedUserIds.has(p.userId),
      })),
      fairness: this.ledger.getSummary(),
    };

    if (includeCanvas) {
      state.canvasHistory = this.canvasHistory;
    }
    return state;
  }
}

module.exports = { ScribblGame };
