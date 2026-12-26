export type GameType =
  | 'ludo'
  | 'scribbl'
  | 'uno'
  | 'bingo'
  | 'penfight'
  | 'deskslide'
  | 'wordhunt';

export interface User {
  id: number;
  username: string;
  displayName: string;
  avatarEmoji: string;
  avatarColor: string;
  lastSeen?: number;
}

export interface FriendItem {
  friendshipId: number;
  status: 'pending' | 'accepted';
  direction: 'incoming' | 'outgoing';
  user: User;
  online: boolean;
  presence: string;
  unreadDMs: number;
}

export interface DirectMessage {
  id: number;
  sender_id: number;
  receiver_id: number;
  content: string;
  created_at: number;
  read_at: number | null;
  reactions?: Array<{ user_id: number; emoji: string }>;
}

export interface GameMeta {
  id: GameType;
  name: string;
  tagline: string;
  minPlayers: number;
  maxPlayers: number;
  accent: string;
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  gameType: GameType;
  gameName: string;
  playerCount: number;
  spectatorCount?: number;
  maxPlayers: number;
  inProgress: boolean;
  hostName: string;
}

export interface RoomMember {
  userId: number;
  username: string;
  displayName: string;
  avatarEmoji: string;
  avatarColor: string;
  isBot?: boolean;
  online: boolean;
  reconnectDeadline?: number | null;
}

export interface VoicePeer {
  userId: number;
  muted: boolean;
}

export interface PlayerStat {
  game_type: GameType;
  games_played: number;
  wins: number;
  elo: number;
  updated_at: number;
}

export interface BadgeItem {
  id: string;
  label: string;
  emoji: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  username: string;
  displayName: string;
  avatarEmoji: string;
  avatarColor: string;
  gamesPlayed: number;
  wins: number;
  winRate: number;
  elo: number;
}

export interface ChatMessage {
  id: string;
  type: 'user' | 'system' | 'success' | 'close' | 'guessed_chat';
  userId?: number;
  senderName: string;
  avatarEmoji?: string;
  avatarColor?: string;
  text: string;
  createdAt: number;
}

export interface RoomInvite {
  id: string;
  roomCode: string;
  roomName: string;
  gameType: GameType;
  gameName: string;
  fromUser: User;
}

export interface FloatingReaction {
  id: string;
  userId: number;
  displayName: string;
  avatarEmoji: string;
  emoji: string;
  xPercent: number;
}

export interface FairnessSummary {
  gameType: GameType;
  roomCode: string;
  seedHash: string;
  serverSeed: string | null;
  revealed: boolean;
  recentEvents: Array<{
    seq: number;
    event: string;
    detail: unknown;
    timestamp: number;
    proof: string;
  }>;
  totalEvents: number;
}

export interface LudoPlayerState {
  userId: number;
  username: string;
  displayName: string;
  avatarEmoji: string;
  avatarColor: string;
  isBot?: boolean;
  color: 'red' | 'green' | 'yellow' | 'blue';
  tokens: number[];
  finishedCount: number;
  rank: number | null;
}

export interface LudoState {
  gameType: 'ludo';
  phase: 'roll' | 'move' | 'finished';
  turnUserId: number;
  turnEndsAt?: number | null;
  turnTimeSec?: number;
  diceValue: number | null;
  lastRoll?: {
    seq: number;
    userId: number;
    displayName: string;
    color: 'red' | 'green' | 'yellow' | 'blue';
    value: number;
    outcome: 'move' | 'no_moves' | 'forfeited';
  } | null;
  lastMove?: {
    seq: number;
    userId: number;
    color: 'red' | 'green' | 'yellow' | 'blue';
    tokenIndex: number;
    from: number;
    to: number;
    captured: { victimName: string; victimColor: string } | null;
  } | null;
  legalTokenIndices: number[];
  lastEvent: string;
  winnerId: number | null;
  players: LudoPlayerState[];
  fairness: FairnessSummary;
}

export interface ScribblDrawEvent {
  type: 'stroke' | 'fill' | 'clear' | 'undo';
  strokeId?: string;
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  x?: number;
  y?: number;
  color?: string;
  size?: number;
}

export interface ScribblState {
  gameType: 'scribbl';
  phase: 'choosing' | 'drawing' | 'turn_end' | 'finished';
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  round: number;
  totalRounds: number;
  drawerUserId: number;
  phaseEndsAt: number;
  wordChoices: string[] | null;
  secretWord: string | null;
  wordMask: string;
  wordLength: number;
  guessedUserIds: number[];
  lastEvent: string;
  winnerId: number | null;
  canvasHistory?: ScribblDrawEvent[];
  players: Array<{
    userId: number;
    username: string;
    displayName: string;
    avatarEmoji: string;
    avatarColor: string;
    score: number;
    turnGain: number;
    hasGuessed: boolean;
  }>;
  fairness: FairnessSummary;
}

export interface UnoCard {
  id: string;
  color: 'red' | 'yellow' | 'green' | 'blue' | 'wild';
  value: string;
  playable?: boolean;
}

export interface UnoState {
  gameType: 'uno';
  phase: 'playing' | 'finished';
  turnUserId: number;
  turnEndsAt?: number | null;
  turnTimeSec?: number;
  direction: 1 | -1;
  activeColor: 'red' | 'yellow' | 'green' | 'blue';
  topCard: UnoCard;
  deckCount: number;
  drewThisTurn: boolean;
  unoVulnerableUserId: number | null;
  unoCalledUserIds: number[];
  lastEvent: string;
  winnerId: number | null;
  myHand: UnoCard[];
  players: Array<{
    userId: number;
    username: string;
    displayName: string;
    avatarEmoji: string;
    avatarColor: string;
    isBot?: boolean;
    cardCount: number;
    saidUno: boolean;
  }>;
  fairness: FairnessSummary;
}

export interface BingoState {
  gameType: 'bingo';
  phase: 'playing' | 'finished';
  autoDraw: boolean;
  calledNumbers: number[];
  lastBall: { number: number; label: string } | null;
  remainingCount: number;
  lastEvent: string;
  winnerId: number | null;
  winningLine: Array<[number, number]> | null;
  myCard: Array<Array<number | 'FREE'>> | null;
  myDaubed: boolean[][] | null;
  players: Array<{
    userId: number;
    username: string;
    displayName: string;
    avatarEmoji: string;
    avatarColor: string;
    daubCount: number;
  }>;
  fairness: FairnessSummary;
}

export interface PenFightPlayerState {
  userId: number;
  username: string;
  displayName: string;
  avatarEmoji: string;
  avatarColor: string;
  isBot?: boolean;
  penColor: string;
  capColor: string;
  penName: string;
  x: number;
  y: number;
  angle: number;
  alive: boolean;
}

export interface PenFightState {
  gameType: 'penfight';
  phase: 'aim' | 'finished';
  deskWidth: number;
  deskHeight: number;
  deskMargin: number;
  turnUserId: number;
  turnEndsAt?: number | null;
  turnTimeSec?: number;
  lastShot?: {
    seq: number;
    shooterId: number;
    shooterName: string;
    frames: Array<
      Array<{
        userId: number;
        x: number;
        y: number;
        angle: number;
        alive: boolean;
      }>
    >;
    knockedOff: number[];
  } | null;
  lastEvent: string;
  winnerId: number | null;
  players: PenFightPlayerState[];
  fairness: FairnessSummary;
}

export interface DeskSlideState {
  gameType: 'deskslide';
  phase: 'placing' | 'sliding' | 'finished';
  turnUserId: number;
  turnEndsAt?: number | null;
  turnTimeSec?: number;
  board: Array<{ seat: 0 | 1; itemIndex: number } | null>;
  winningLine: number[] | null;
  lastMove?: {
    seq: number;
    type: 'place' | 'slide';
    seat: 0 | 1;
    from?: number;
    to: number;
  } | null;
  lastEvent: string;
  winnerId: number | null;
  mySeat: 0 | 1 | null;
  players: Array<{
    userId: number;
    username: string;
    displayName: string;
    avatarEmoji: string;
    avatarColor: string;
    isBot?: boolean;
    seat: 0 | 1;
    color: string;
    items: string[];
    placedCount: number;
  }>;
  fairness: FairnessSummary;
}

export interface WordHuntState {
  gameType: 'wordhunt';
  phase: 'playing' | 'finished';
  grid: string[];
  bonusTiles: Record<number, number>;
  bonusLetter: string;
  endsAt: number;
  totalPossibleWords: number;
  missedWords: string[];
  lastEvent: string;
  winnerId: number | null;
  myFoundWords: Array<{
    word: string;
    points: number;
    hasBonus: boolean;
    isFirst: boolean;
  }>;
  players: Array<{
    userId: number;
    username: string;
    displayName: string;
    avatarEmoji: string;
    avatarColor: string;
    score: number;
    wordCount: number;
  }>;
  fairness: FairnessSummary;
}

export type AnyGameState =
  | LudoState
  | ScribblState
  | UnoState
  | BingoState
  | PenFightState
  | DeskSlideState
  | WordHuntState;

export interface RoomState {
  code: string;
  name: string;
  gameType: GameType;
  isPublic: boolean;
  hostId: number;
  options: Record<string, unknown>;
  members: RoomMember[];
  spectators?: RoomMember[];
  voicePeers?: VoicePeer[];
  chat: ChatMessage[];
  game: AnyGameState | null;
}
