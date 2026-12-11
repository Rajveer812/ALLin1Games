const { LudoGame } = require('./ludo');
const { ScribblGame } = require('./scribbl');
const { UnoGame } = require('./uno');
const { BingoGame } = require('./bingo');

const GAME_REGISTRY = {
  ludo: {
    id: 'ludo',
    name: 'Ludo',
    tagline: 'Classic 4-corner race with safe stars & captures',
    minPlayers: 2,
    maxPlayers: 4,
    accent: '#f59e0b',
    Engine: LudoGame,
  },
  scribbl: {
    id: 'scribbl',
    name: 'Scribbl',
    tagline: 'Draw fast, guess clever, climb the leaderboard',
    minPlayers: 2,
    maxPlayers: 10,
    accent: '#06b6d4',
    Engine: ScribblGame,
  },
  uno: {
    id: 'uno',
    name: 'UNO',
    tagline: 'Action cards, color shifts, and UNO callouts',
    minPlayers: 2,
    maxPlayers: 8,
    accent: '#ef4444',
    Engine: UnoGame,
  },
  bingo: {
    id: 'bingo',
    name: 'Bingo',
    tagline: '75-ball live draws with server-verified BINGO claims',
    minPlayers: 2,
    maxPlayers: 12,
    accent: '#8b5cf6',
    Engine: BingoGame,
  },
};

module.exports = { GAME_REGISTRY };
