const { LudoGame } = require('./ludo');
const { ScribblGame } = require('./scribbl');
const { UnoGame } = require('./uno');
const { BingoGame } = require('./bingo');
const { PenFightGame } = require('./penfight');
const { DeskSlideGame } = require('./deskslide');
const { WordHuntGame } = require('./wordhunt');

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
  penfight: {
    id: 'penfight',
    name: 'Pen Fight',
    tagline: 'Flick your pen on the school desk & knock rivals off!',
    minPlayers: 2,
    maxPlayers: 4,
    accent: '#10b981',
    Engine: PenFightGame,
  },
  deskslide: {
    id: 'deskslide',
    name: 'Desk Slide',
    tagline: '3-piece school classic: place, slide on lines & align 3!',
    minPlayers: 2,
    maxPlayers: 2,
    accent: '#ec4899',
    Engine: DeskSlideGame,
  },
  wordhunt: {
    id: 'wordhunt',
    name: 'Word Hunt',
    tagline: 'Find 4 & 5-letter words on a 5×5 grid with bonus letters!',
    minPlayers: 2,
    maxPlayers: 8,
    accent: '#14b8a6',
    Engine: WordHuntGame,
  },
};

module.exports = { GAME_REGISTRY };
