const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.SQUADPLAY_DB_PATH || path.join(dataDir, 'squadplay.db');
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_emoji TEXT NOT NULL DEFAULT '🎮',
    avatar_color TEXT NOT NULL DEFAULT '#6366f1',
    created_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS friendships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    requester_id INTEGER NOT NULL,
    addressee_id INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending', 'accepted')),
    created_at INTEGER NOT NULL,
    UNIQUE(requester_id, addressee_id),
    FOREIGN KEY(requester_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(addressee_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS direct_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL,
    receiver_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    read_at INTEGER,
    FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(receiver_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_dm_pair ON direct_messages(sender_id, receiver_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_dm_unread ON direct_messages(receiver_id, read_at);

  CREATE TABLE IF NOT EXISTS match_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_code TEXT NOT NULL,
    game_type TEXT NOT NULL,
    winner_id INTEGER,
    winner_name TEXT,
    players_json TEXT NOT NULL,
    seed_hash TEXT NOT NULL,
    ended_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS player_stats (
    user_id INTEGER NOT NULL,
    game_type TEXT NOT NULL,
    games_played INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    elo INTEGER NOT NULL DEFAULT 1000,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, game_type),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_friend_req ON friendships(requester_id, status);
  CREATE INDEX IF NOT EXISTS idx_friend_addr ON friendships(addressee_id, status);
  CREATE INDEX IF NOT EXISTS idx_stats_lb ON player_stats(game_type, elo DESC, wins DESC);

  CREATE TABLE IF NOT EXISTS dm_reactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    emoji TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE(message_id, user_id),
    FOREIGN KEY(message_id) REFERENCES direct_messages(id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarEmoji: row.avatar_emoji,
    avatarColor: row.avatar_color,
    lastSeen: row.last_seen,
  };
}

const stmts = {
  findUserByUsername: db.prepare('SELECT * FROM users WHERE username = ?'),
  findUserById: db.prepare('SELECT * FROM users WHERE id = ?'),
  createUser: db.prepare(
    'INSERT INTO users (username, display_name, password_hash, avatar_emoji, avatar_color, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ),
  updateLastSeen: db.prepare('UPDATE users SET last_seen = ? WHERE id = ?'),
  updateProfile: db.prepare(
    'UPDATE users SET display_name = ?, avatar_emoji = ?, avatar_color = ? WHERE id = ?'
  ),
  searchUsers: db.prepare(
    'SELECT id, username, display_name, avatar_emoji, avatar_color, last_seen FROM users WHERE (username LIKE ? OR display_name LIKE ?) AND id != ? LIMIT 15'
  ),

  getFriendshipPair: db.prepare(
    'SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
  ),
  createFriendRequest: db.prepare(
    "INSERT INTO friendships (requester_id, addressee_id, status, created_at) VALUES (?, ?, 'pending', ?)"
  ),
  acceptFriendRequest: db.prepare(
    "UPDATE friendships SET status = 'accepted' WHERE id = ? AND addressee_id = ?"
  ),
  deleteFriendship: db.prepare(
    'DELETE FROM friendships WHERE id = ? AND (requester_id = ? OR addressee_id = ?)'
  ),
  listFriends: db.prepare(`
    SELECT
      f.id AS friendship_id,
      f.status,
      f.requester_id,
      f.addressee_id,
      f.created_at,
      u.id AS user_id,
      u.username,
      u.display_name,
      u.avatar_emoji,
      u.avatar_color,
      u.last_seen
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
    WHERE f.requester_id = ? OR f.addressee_id = ?
    ORDER BY f.status ASC, u.display_name ASC
  `),

  insertDM: db.prepare(
    'INSERT INTO direct_messages (sender_id, receiver_id, content, created_at) VALUES (?, ?, ?, ?)'
  ),
  getDMThread: db.prepare(`
    SELECT id, sender_id, receiver_id, content, created_at, read_at
    FROM direct_messages
    WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
    ORDER BY created_at ASC
    LIMIT 100
  `),
  markDMsRead: db.prepare(
    'UPDATE direct_messages SET read_at = ? WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL'
  ),
  getUnreadCounts: db.prepare(`
    SELECT sender_id, COUNT(*) AS unread_count
    FROM direct_messages
    WHERE receiver_id = ? AND read_at IS NULL
    GROUP BY sender_id
  `),
  getDMById: db.prepare('SELECT * FROM direct_messages WHERE id = ?'),
  getDMReactionsByMsg: db.prepare(
    'SELECT user_id, emoji FROM dm_reactions WHERE message_id = ?'
  ),
  getDMReactionsForPair: db.prepare(`
    SELECT r.message_id, r.user_id, r.emoji
    FROM dm_reactions r
    JOIN direct_messages m ON m.id = r.message_id
    WHERE (m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)
  `),
  getUserDMReaction: db.prepare(
    'SELECT id, emoji FROM dm_reactions WHERE message_id = ? AND user_id = ?'
  ),
  upsertDMReaction: db.prepare(`
    INSERT INTO dm_reactions (message_id, user_id, emoji, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(message_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = excluded.created_at
  `),
  deleteDMReaction: db.prepare(
    'DELETE FROM dm_reactions WHERE message_id = ? AND user_id = ?'
  ),

  insertMatch: db.prepare(
    'INSERT INTO match_history (room_code, game_type, winner_id, winner_name, players_json, seed_hash, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ),
  getRecentMatches: db.prepare(
    'SELECT * FROM match_history ORDER BY ended_at DESC LIMIT 20'
  ),

  getPlayerStats: db.prepare(
    'SELECT game_type, games_played, wins, elo, updated_at FROM player_stats WHERE user_id = ?'
  ),
  getStatRow: db.prepare(
    'SELECT * FROM player_stats WHERE user_id = ? AND game_type = ?'
  ),
  upsertStatRow: db.prepare(`
    INSERT INTO player_stats (user_id, game_type, games_played, wins, elo, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, game_type) DO UPDATE SET
      games_played = excluded.games_played,
      wins = excluded.wins,
      elo = excluded.elo,
      updated_at = excluded.updated_at
  `),
  getLeaderboardByGame: db.prepare(`
    SELECT
      u.id, u.username, u.display_name, u.avatar_emoji, u.avatar_color,
      s.game_type, s.games_played, s.wins, s.elo
    FROM player_stats s
    JOIN users u ON u.id = s.user_id
    WHERE s.game_type = ?
    ORDER BY s.elo DESC, s.wins DESC
    LIMIT 25
  `),
  getOverallLeaderboard: db.prepare(`
    SELECT
      u.id, u.username, u.display_name, u.avatar_emoji, u.avatar_color,
      SUM(s.games_played) AS games_played,
      SUM(s.wins) AS wins,
      ROUND(AVG(s.elo)) AS elo
    FROM player_stats s
    JOIN users u ON u.id = s.user_id
    GROUP BY u.id
    ORDER BY elo DESC, wins DESC
    LIMIT 25
  `),
};

function computeBadges(statsRows) {
  const totalGames = statsRows.reduce((s, r) => s + r.games_played, 0);
  const totalWins = statsRows.reduce((s, r) => s + r.wins, 0);
  const maxElo = statsRows.reduce((m, r) => Math.max(m, r.elo), 1000);
  const distinctWonGames = statsRows.filter((r) => r.wins > 0).length;

  const badges = [];
  if (totalWins >= 1) badges.push({ id: 'first_win', label: 'First Victory', emoji: '🏆' });
  if (totalWins >= 5) badges.push({ id: 'veteran', label: '5+ Wins', emoji: '🔥' });
  if (totalGames >= 10) badges.push({ id: 'grinder', label: '10+ Matches', emoji: '⚡' });
  if (maxElo >= 1080) badges.push({ id: 'master', label: 'ELO 1080+', emoji: '👑' });
  if (distinctWonGames >= 3) badges.push({ id: 'all_rounder', label: 'All-Rounder', emoji: '🌟' });
  return badges;
}

function recordMatchStats(players, winnerId, gameType) {
  const humans = players.filter((p) => p.userId > 0);
  if (humans.length === 0) return;

  const now = Date.now();
  const hasHumanOpponent = humans.length >= 2;

  for (const p of humans) {
    const existing = stmts.getStatRow.get(p.userId, gameType) || {
      games_played: 0,
      wins: 0,
      elo: 1000,
    };
    const won = p.userId === winnerId;
    // Award full ELO against humans, smaller ELO gain/loss vs AI bots
    const k = hasHumanOpponent ? 28 : 10;
    const eloDelta = won ? k : hasHumanOpponent ? -Math.round(k / Math.max(1, humans.length - 1)) : -4;
    const nextElo = Math.max(600, existing.elo + eloDelta);

    stmts.upsertStatRow.run(
      p.userId,
      gameType,
      existing.games_played + 1,
      existing.wins + (won ? 1 : 0),
      nextElo,
      now
    );
  }
}

module.exports = {
  db,
  stmts,
  sanitizeUser,
  computeBadges,
  recordMatchStats,
};
