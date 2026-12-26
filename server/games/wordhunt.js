const { randomInt, shuffle } = require('../fairness');
const { WORD_HUNT_WORDS, WORD_HUNT_DICT } = require('../wordHuntBank');

const GRID_SIZE = 5; // 5x5 = 25 cells (indices 0..24)

function getNeighbors(idx) {
  const r = Math.floor(idx / GRID_SIZE);
  const c = idx % GRID_SIZE;
  const res = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
        res.push(nr * GRID_SIZE + nc);
      }
    }
  }
  return res;
}

const NEIGHBORS = Array.from({ length: 25 }, (_, i) => getNeighbors(i));

const WEIGHTED_LETTERS =
  'EEEEEEEEAAAAAARRRRRIIIIIOOOOOOTTTTTNNNNNSSSSSLLLLCCCDDDPPPMMMHHHGGGBBYYFFWWKVXZJQ';

function generateWordHuntGrid() {
  const grid = new Array(25).fill(null);
  const planted = shuffle(WORD_HUNT_WORDS).slice(0, 14);

  // Plant several guaranteed 4- and 5-letter words along valid paths
  for (const word of planted) {
    const starts = shuffle(Array.from({ length: 25 }, (_, i) => i));
    for (const startIdx of starts) {
      if (grid[startIdx] && grid[startIdx] !== word[0]) continue;
      const path = findPlacementPath(grid, word, 0, startIdx, new Set([startIdx]));
      if (path) {
        for (let k = 0; k < word.length; k++) {
          grid[path[k]] = word[k];
        }
        break;
      }
    }
  }

  // Fill remaining cells with weighted letters
  for (let i = 0; i < 25; i++) {
    if (!grid[i]) {
      grid[i] = WEIGHTED_LETTERS[randomInt(0, WEIGHTED_LETTERS.length)];
    }
  }
  return grid;
}

function findPlacementPath(grid, word, pos, cellIdx, used) {
  if (pos === word.length - 1) return [cellIdx];
  const nextChar = word[pos + 1];
  const nbrs = shuffle(NEIGHBORS[cellIdx]);
  for (const nxt of nbrs) {
    if (used.has(nxt)) continue;
    if (grid[nxt] && grid[nxt] !== nextChar) continue;
    used.add(nxt);
    const rest = findPlacementPath(grid, word, pos + 1, nxt, used);
    if (rest) return [cellIdx, ...rest];
    used.delete(nxt);
  }
  return null;
}

// Find all valid 4- and 5-letter dictionary words on the grid (returns Map<word, path[]>)
function solveGridWords(grid) {
  const prefixSet = new Set();
  for (const w of WORD_HUNT_WORDS) {
    for (let len = 1; len <= w.length; len++) {
      prefixSet.add(w.slice(0, len));
    }
  }

  const found = new Map();

  function dfs(cellIdx, currentStr, path, visited) {
    if (currentStr.length >= 4 && WORD_HUNT_DICT.has(currentStr)) {
      if (!found.has(currentStr)) {
        found.set(currentStr, [...path]);
      }
    }
    if (currentStr.length === 5) return;

    for (const nxt of NEIGHBORS[cellIdx]) {
      if (visited.has(nxt)) continue;
      const nextStr = currentStr + grid[nxt];
      if (!prefixSet.has(nextStr)) continue;
      visited.add(nxt);
      path.push(nxt);
      dfs(nxt, nextStr, path, visited);
      path.pop();
      visited.delete(nxt);
    }
  }

  for (let i = 0; i < 25; i++) {
    const ch = grid[i];
    if (!prefixSet.has(ch)) continue;
    dfs(i, ch, [i], new Set([i]));
  }
  return found;
}

function isPathValidOnGrid(grid, tileIndices) {
  if (!Array.isArray(tileIndices)) return false;
  if (tileIndices.length !== 4 && tileIndices.length !== 5) return false;
  const seen = new Set();
  for (let i = 0; i < tileIndices.length; i++) {
    const idx = Number(tileIndices[i]);
    if (!Number.isInteger(idx) || idx < 0 || idx >= 25 || seen.has(idx)) return false;
    seen.add(idx);
    if (i > 0 && !NEIGHBORS[tileIndices[i - 1]].includes(idx)) return false;
  }
  const word = tileIndices.map((idx) => grid[idx]).join('');
  return WORD_HUNT_DICT.has(word) ? word : false;
}

class WordHuntGame {
  constructor(players, ledger, options = {}) {
    if (players.length < 2 || players.length > 8) {
      throw new Error('Word Hunt requires 2 to 8 players');
    }
    this.ledger = ledger;
    this.options = options;
    this.durationSec = Math.min(Math.max(Number(options.wordHuntSec) || 90, 45), 180);

    // Generate a rich 5x5 grid with at least 12 valid 4/5-letter words
    let grid = generateWordHuntGrid();
    let solved = solveGridWords(grid);
    for (let attempt = 0; attempt < 5 && solved.size < 12; attempt++) {
      grid = generateWordHuntGrid();
      solved = solveGridWords(grid);
    }

    this.grid = grid;
    this.solvedWordsMap = solved;

    // Pick 2 distinct Bonus Tiles (2x & 3x) + 1 global Bonus Letter that actually appears on the grid
    const tilePool = shuffle(Array.from({ length: 25 }, (_, i) => i));
    this.bonusTiles = {
      [tilePool[0]]: 2,
      [tilePool[1]]: 2,
      [tilePool[2]]: 3,
    };
    this.bonusLetter = grid[tilePool[2]];

    this.phase = 'playing'; // 'playing' | 'finished'
    this.endsAt = Date.now() + this.durationSec * 1000;
    this.winnerId = null;
    this.firstFoundByWord = new Map(); // word -> userId

    this.players = players.map((p) => ({
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      score: 0,
      foundWords: [], // { word, points, hasBonus, isFirst }
      foundSet: new Set(),
    }));

    this.lastEvent = `Find 4 & 5-letter words! Bonus Letter "${this.bonusLetter}" & 2×/3× tiles give extra points!`;
    this.ledger.record('grid_generated', {
      totalPossibleWords: this.solvedWordsMap.size,
      bonusLetter: this.bonusLetter,
      bonusTiles: this.bonusTiles,
    });
  }

  tick() {
    if (this.phase === 'finished') return false;
    if (Date.now() >= this.endsAt) {
      this.finishMatch();
      return true;
    }
    return false;
  }

  finishMatch() {
    this.phase = 'finished';
    const sorted = [...this.players].sort((a, b) => b.score - a.score);
    this.winnerId = sorted[0]?.userId || null;
    this.lastEvent = `Time's up! 🏆 ${sorted[0]?.displayName} wins with ${sorted[0]?.score} pts!`;
    this.ledger.reveal();
  }

  handleAction(userId, action, payload = {}) {
    if (this.phase === 'finished') {
      return { ok: false, error: 'Match is already finished' };
    }
    const player = this.players.find((p) => p.userId === userId);
    if (!player) return { ok: false, error: 'Player not found' };

    if (action === 'submit_word') {
      let word = '';
      let usedPath = null;

      if (Array.isArray(payload.tileIndices) && payload.tileIndices.length > 0) {
        const validWord = isPathValidOnGrid(this.grid, payload.tileIndices);
        if (!validWord) {
          return { ok: false, error: 'Not a valid 4 or 5-letter word path on the grid!' };
        }
        word = validWord;
        usedPath = payload.tileIndices.map(Number);
      } else {
        const typed = String(payload.word || '').trim().toUpperCase();
        if (typed.length !== 4 && typed.length !== 5) {
          return { ok: false, error: 'Word must be 4 or 5 letters long!' };
        }
        if (!this.solvedWordsMap.has(typed)) {
          return { ok: false, error: `"${typed}" is not a valid word on this grid!` };
        }
        word = typed;
        usedPath = this.solvedWordsMap.get(typed);
      }

      if (player.foundSet.has(word)) {
        return { ok: false, error: `You already found "${word}"!` };
      }

      // Calculate points: 4-letter = 100, 5-letter = 160
      let points = word.length === 5 ? 160 : 100;
      let bonusReason = [];

      // Tile multiplier bonus
      let tileMult = 1;
      for (const idx of usedPath) {
        const m = this.bonusTiles[idx] || 1;
        if (m > tileMult) tileMult = m;
      }
      if (tileMult === 2) {
        points += 60;
        bonusReason.push('2× Tile');
      } else if (tileMult === 3) {
        points += 120;
        bonusReason.push('3× Tile');
      }

      // Bonus letter check
      const hasBonusLetter = word.includes(this.bonusLetter);
      if (hasBonusLetter) {
        points += 50;
        bonusReason.push(`Bonus "${this.bonusLetter}"`);
      }

      // First finder bonus
      let isFirst = false;
      if (!this.firstFoundByWord.has(word)) {
        this.firstFoundByWord.set(word, userId);
        points += 40;
        isFirst = true;
        bonusReason.push('First!');
      }

      player.foundSet.add(word);
      player.foundWords.push({
        word,
        points,
        hasBonus: tileMult > 1 || hasBonusLetter,
        isFirst,
      });
      player.score += points;

      this.lastEvent = `${player.displayName} found "${word}" (+${points} pts${
        bonusReason.length > 0 ? ` • ${bonusReason.join(', ')}` : ''
      })!`;

      this.ledger.record('word_found', { userId, word, points, bonusReason });
      return { ok: true, word, points };
    }

    return { ok: false, error: 'Unknown action' };
  }

  getStateForPlayer(userId) {
    const me = this.players.find((p) => p.userId === userId);
    const allGridWords = Array.from(this.solvedWordsMap.keys());
    return {
      gameType: 'wordhunt',
      phase: this.phase,
      grid: [...this.grid],
      bonusTiles: this.bonusTiles,
      bonusLetter: this.bonusLetter,
      endsAt: this.endsAt,
      totalPossibleWords: allGridWords.length,
      missedWords:
        this.phase === 'finished'
          ? allGridWords.filter((w) => !me?.foundSet.has(w)).slice(0, 24)
          : [],
      lastEvent: this.lastEvent,
      winnerId: this.winnerId,
      myFoundWords: me ? [...me.foundWords].reverse() : [],
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        score: p.score,
        wordCount: p.foundWords.length,
      })),
      fairness: this.ledger.getSummary(),
    };
  }
}

module.exports = { WordHuntGame, solveGridWords };
