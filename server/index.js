const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const express = require('express');
const { Server } = require('socket.io');
const { stmts, sanitizeUser, computeBadges } = require('./db');
const {
  COOKIE_NAME,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  parseCookies,
  setAuthCookie,
  clearAuthCookie,
  authMiddleware,
} = require('./auth');
const { GAME_REGISTRY } = require('./games');
const { RoomManager } = require('./rooms');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

// Sliding-window in-memory rate limiter (zero external dependencies)
function createRateLimiter({ windowMs, max, keyFn, message }) {
  const hits = new Map();
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(k);
      else hits.set(k, fresh);
    }
  }, Math.min(windowMs, 60_000)).unref();

  return (req, res, next) => {
    const key = keyFn ? keyFn(req) : req.ip || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const list = (hits.get(key) || []).filter((t) => t > cutoff);
    if (list.length >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: message || 'Too many requests. Please slow down.' });
    }
    list.push(now);
    hits.set(key, list);
    return next();
  };
}

const authLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please wait a few minutes.',
});

const dmLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 45,
  keyFn: (req) => `dm:${req.user?.id || req.ip}`,
  message: 'Sending messages too fast. Please wait a moment.',
});

// Lightweight gzip compression for JSON API responses
app.use((req, res, next) => {
  const accept = req.headers['accept-encoding'] || '';
  if (!accept.includes('gzip') || !req.path.startsWith('/api/')) return next();
  const origJson = res.json.bind(res);
  res.json = (body) => {
    const raw = Buffer.from(JSON.stringify(body));
    if (raw.length < 512) return origJson(body);
    zlib.gzip(raw, (err, compressed) => {
      if (err) return origJson(body);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(compressed);
    });
    return res;
  };
  return next();
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  perMessageDeflate: {
    threshold: 1024,
  },
});

// Track active sockets per userId for online presence, friend invites, and DMs
const userSockets = new Map(); // Map<userId, Set<socketId>>
const roomManager = new RoomManager(io, userSockets);

function isUserOnline(userId) {
  const set = userSockets.get(userId);
  return Boolean(set && set.size > 0);
}

function getUserPresenceStatus(userId) {
  if (!isUserOnline(userId)) return 'offline';
  const room = roomManager.getUserRoom(userId);
  if (!room) return 'online';
  if (room.game && room.game.phase !== 'finished') {
    return `playing:${room.gameType}`;
  }
  return `lobby:${room.code}`;
}

function buildFriendsPayload(userId) {
  const rows = stmts.listFriends.all(userId, userId, userId);
  const unreadRows = stmts.getUnreadCounts.all(userId);
  const unreadMap = new Map(unreadRows.map((r) => [r.sender_id, r.unread_count]));

  return rows.map((r) => ({
    friendshipId: r.friendship_id,
    status: r.status,
    direction: r.requester_id === userId ? 'outgoing' : 'incoming',
    user: {
      id: r.user_id,
      username: r.username,
      displayName: r.display_name,
      avatarEmoji: r.avatar_emoji,
      avatarColor: r.avatar_color,
      lastSeen: r.last_seen,
    },
    online: isUserOnline(r.user_id),
    presence: getUserPresenceStatus(r.user_id),
    unreadDMs: unreadMap.get(r.user_id) || 0,
  }));
}

function notifyFriendsPresence(userId) {
  const rows = stmts.listFriends.all(userId, userId, userId);
  for (const r of rows) {
    if (r.status !== 'accepted') continue;
    const targetSockets = userSockets.get(r.user_id);
    if (!targetSockets) continue;
    for (const sid of targetSockets) {
      io.to(sid).emit('friends_updated', buildFriendsPayload(r.user_id));
    }
  }
}

function emitFriendsUpdate(userId) {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const payload = buildFriendsPayload(userId);
  for (const sid of sockets) {
    io.to(sid).emit('friends_updated', payload);
  }
}

// ---------------- REST API ----------------

const distDir = path.join(__dirname, '..', 'dist');
const APP_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
})();
const BUILD_ID = (() => {
  try {
    const htmlPath = path.join(distDir, 'index.html');
    if (fs.existsSync(htmlPath)) {
      return crypto.createHash('sha1').update(fs.readFileSync(htmlPath)).digest('hex').slice(0, 10);
    }
  } catch {}
  return String(Date.now());
})();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, games: Object.keys(GAME_REGISTRY) });
});

app.get('/api/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    version: APP_VERSION,
    buildId: BUILD_ID,
    notes: 'Fast WebP game covers, PWA installability, DM emoji reactions & live updates!',
  });
});

app.get('/api/ice-servers', authMiddleware, (_req, res) => {
  const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  if (process.env.TURN_URL) {
    const turnEntry = { urls: process.env.TURN_URL };
    if (process.env.TURN_USERNAME) turnEntry.username = process.env.TURN_USERNAME;
    if (process.env.TURN_CREDENTIAL) turnEntry.credential = process.env.TURN_CREDENTIAL;
    iceServers.push(turnEntry);
  }
  res.json({ iceServers });
});

app.get('/api/games', (_req, res) => {
  const games = Object.values(GAME_REGISTRY).map((g) => ({
    id: g.id,
    name: g.name,
    tagline: g.tagline,
    minPlayers: g.minPlayers,
    maxPlayers: g.maxPlayers,
    accent: g.accent,
  }));
  res.json({ games });
});

app.post('/api/auth/register', authLimiter, (req, res) => {
  const username = String(req.body.username || '').trim();
  const displayName = String(req.body.displayName || username).trim();
  const password = String(req.body.password || '');
  const avatarEmoji = String(req.body.avatarEmoji || '🎮').slice(0, 4);
  const avatarColor = String(req.body.avatarColor || '#6366f1').slice(0, 16);

  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return res
      .status(400)
      .json({ error: 'Username must be 3-20 characters (letters, numbers, underscore).' });
  }
  if (password.length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters.' });
  }
  if (stmts.findUserByUsername.get(username)) {
    return res.status(409).json({ error: 'Username is already taken.' });
  }

  const now = Date.now();
  const info = stmts.createUser.run(
    username,
    displayName.slice(0, 24) || username,
    hashPassword(password),
    avatarEmoji,
    avatarColor,
    now,
    now
  );
  const user = sanitizeUser(stmts.findUserById.get(info.lastInsertRowid));
  const token = signToken(user);
  const remember = req.body.remember !== false;
  setAuthCookie(req, res, token, remember);
  return res.json({ token, user });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const row = stmts.findUserByUsername.get(username);
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  stmts.updateLastSeen.run(Date.now(), row.id);
  const user = sanitizeUser(row);
  const token = signToken(user);
  const remember = req.body.remember !== false;
  setAuthCookie(req, res, token, remember);
  return res.json({ token, user });
});

app.post('/api/auth/logout', (req, res) => {
  clearAuthCookie(req, res);
  return res.json({ ok: true });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const refreshedToken = signToken(req.user);
  setAuthCookie(req, res, refreshedToken, true);
  res.json({ user: req.user, token: refreshedToken });
});

app.put('/api/profile', authMiddleware, (req, res) => {
  const displayName = String(req.body.displayName || req.user.displayName).trim().slice(0, 24);
  const avatarEmoji = String(req.body.avatarEmoji || req.user.avatarEmoji).slice(0, 4);
  const avatarColor = String(req.body.avatarColor || req.user.avatarColor).slice(0, 16);
  stmts.updateProfile.run(displayName || req.user.username, avatarEmoji, avatarColor, req.user.id);
  const updated = sanitizeUser(stmts.findUserById.get(req.user.id));
  const sockets = userSockets.get(req.user.id);
  if (sockets) {
    for (const sid of sockets) {
      const sock = io.sockets.sockets.get(sid);
      if (sock) sock.user = updated;
    }
  }
  notifyFriendsPresence(req.user.id);
  res.json({ user: updated });
});

// Users search for adding friends
app.get('/api/users/search', authMiddleware, (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ users: [] });
  const pattern = `%${q}%`;
  const rows = stmts.searchUsers.all(pattern, pattern, req.user.id);
  res.json({
    users: rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      avatarEmoji: r.avatar_emoji,
      avatarColor: r.avatar_color,
      online: isUserOnline(r.id),
    })),
  });
});

// Friendships
app.get('/api/friends', authMiddleware, (req, res) => {
  res.json({ friends: buildFriendsPayload(req.user.id) });
});

app.post('/api/friends/request', authMiddleware, (req, res) => {
  const username = String(req.body.username || '').trim();
  const target = stmts.findUserByUsername.get(username);
  if (!target) {
    return res.status(404).json({ error: `User "@${username}" not found.` });
  }
  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'You cannot add yourself as a friend.' });
  }
  const existing = stmts.getFriendshipPair.get(req.user.id, target.id, target.id, req.user.id);
  if (existing) {
    if (existing.status === 'accepted') {
      return res.status(409).json({ error: 'Already friends!' });
    }
    // If target already requested us, auto-accept!
    if (existing.requester_id === target.id) {
      stmts.acceptFriendRequest.run(existing.id, req.user.id);
      emitFriendsUpdate(req.user.id);
      emitFriendsUpdate(target.id);
      return res.json({ ok: true, status: 'accepted' });
    }
    return res.status(409).json({ error: 'Friend request already pending.' });
  }

  stmts.createFriendRequest.run(req.user.id, target.id, Date.now());
  emitFriendsUpdate(req.user.id);
  emitFriendsUpdate(target.id);

  // Toast notification if target is online
  const targetSockets = userSockets.get(target.id);
  if (targetSockets) {
    for (const sid of targetSockets) {
      io.to(sid).emit('friend_request_received', {
        from: req.user,
      });
    }
  }
  return res.json({ ok: true, status: 'pending' });
});

app.post('/api/friends/:friendshipId/accept', authMiddleware, (req, res) => {
  const fid = Number(req.params.friendshipId);
  const info = stmts.acceptFriendRequest.run(fid, req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Pending request not found' });
  }
  emitFriendsUpdate(req.user.id);
  // Also notify requester
  const all = stmts.listFriends.all(req.user.id, req.user.id, req.user.id);
  const row = all.find((r) => r.friendship_id === fid);
  if (row) emitFriendsUpdate(row.user_id);
  return res.json({ ok: true });
});

app.delete('/api/friends/:friendshipId', authMiddleware, (req, res) => {
  const fid = Number(req.params.friendshipId);
  const all = stmts.listFriends.all(req.user.id, req.user.id, req.user.id);
  const row = all.find((r) => r.friendship_id === fid);
  stmts.deleteFriendship.run(fid, req.user.id, req.user.id);
  emitFriendsUpdate(req.user.id);
  if (row) emitFriendsUpdate(row.user_id);
  return res.json({ ok: true });
});

// Direct / Personal Messages
app.get('/api/dms/:friendId', authMiddleware, (req, res) => {
  const friendId = Number(req.params.friendId);
  const pair = stmts.getFriendshipPair.get(req.user.id, friendId, friendId, req.user.id);
  if (!pair || pair.status !== 'accepted') {
    return res.status(403).json({ error: 'You can only message accepted friends.' });
  }
  const now = Date.now();
  stmts.markDMsRead.run(now, friendId, req.user.id);
  const messages = stmts.getDMThread.all(req.user.id, friendId, friendId, req.user.id);
  const reactionRows = stmts.getDMReactionsForPair.all(
    req.user.id,
    friendId,
    friendId,
    req.user.id
  );
  const reactionMap = new Map();
  for (const r of reactionRows) {
    if (!reactionMap.has(r.message_id)) reactionMap.set(r.message_id, []);
    reactionMap.get(r.message_id).push({ user_id: r.user_id, emoji: r.emoji });
  }
  const enriched = messages.map((m) => ({
    ...m,
    reactions: reactionMap.get(m.id) || [],
  }));
  emitFriendsUpdate(req.user.id);
  return res.json({ messages: enriched });
});

app.post('/api/dms/:messageId/react', authMiddleware, dmLimiter, (req, res) => {
  const messageId = Number(req.params.messageId);
  const emoji = String(req.body.emoji || '').trim();
  const allowed = ['❤️', '😂', '🔥', '👍', '😮', '🎉'];
  if (!allowed.includes(emoji)) {
    return res.status(400).json({ error: 'Invalid reaction emoji' });
  }

  const dm = stmts.getDMById.get(messageId);
  if (!dm || (dm.sender_id !== req.user.id && dm.receiver_id !== req.user.id)) {
    return res.status(404).json({ error: 'Message not found' });
  }

  const existing = stmts.getUserDMReaction.get(messageId, req.user.id);
  if (existing && existing.emoji === emoji) {
    stmts.deleteDMReaction.run(messageId, req.user.id);
  } else {
    stmts.upsertDMReaction.run(messageId, req.user.id, emoji, Date.now());
  }

  const reactions = stmts.getDMReactionsByMsg.all(messageId);
  for (const uid of [dm.sender_id, dm.receiver_id]) {
    const sockets = userSockets.get(uid);
    if (sockets) {
      for (const sid of sockets) {
        io.to(sid).emit('dm_reaction_updated', { messageId, reactions });
      }
    }
  }
  return res.json({ messageId, reactions });
});

app.post('/api/dms/:friendId', authMiddleware, dmLimiter, (req, res) => {
  const friendId = Number(req.params.friendId);
  const content = String(req.body.content || '').trim().slice(0, 1000);
  if (!content) return res.status(400).json({ error: 'Message cannot be empty' });

  const pair = stmts.getFriendshipPair.get(req.user.id, friendId, friendId, req.user.id);
  if (!pair || pair.status !== 'accepted') {
    return res.status(403).json({ error: 'You can only message accepted friends.' });
  }

  const now = Date.now();
  const info = stmts.insertDM.run(req.user.id, friendId, content, now);
  const msg = {
    id: Number(info.lastInsertRowid),
    sender_id: req.user.id,
    receiver_id: friendId,
    content,
    created_at: now,
    read_at: null,
  };

  for (const uid of [req.user.id, friendId]) {
    const sockets = userSockets.get(uid);
    if (sockets) {
      for (const sid of sockets) {
        io.to(sid).emit('new_dm', { message: msg, fromUser: req.user });
      }
    }
  }
  emitFriendsUpdate(friendId);
  return res.json({ message: msg });
});

app.get('/api/rooms/public', authMiddleware, (_req, res) => {
  res.json({ rooms: roomManager.getPublicRoomsSummary() });
});

app.get('/api/matches/recent', authMiddleware, (_req, res) => {
  const rows = stmts.getRecentMatches.all();
  res.json({
    matches: rows.map((r) => ({
      id: r.id,
      roomCode: r.room_code,
      gameType: r.game_type,
      winnerName: r.winner_name,
      players: JSON.parse(r.players_json),
      seedHash: r.seed_hash,
      endedAt: r.ended_at,
    })),
  });
});

app.get('/api/stats/me', authMiddleware, (req, res) => {
  const stats = stmts.getPlayerStats.all(req.user.id);
  const badges = computeBadges(stats);
  res.json({ user: req.user, stats, badges });
});

app.get('/api/users/:userId/profile', authMiddleware, (req, res) => {
  const uid = Number(req.params.userId);
  const row = stmts.findUserById.get(uid);
  if (!row) return res.status(404).json({ error: 'User not found' });
  const stats = stmts.getPlayerStats.all(uid);
  const badges = computeBadges(stats);
  res.json({
    user: sanitizeUser(row),
    online: isUserOnline(uid),
    stats,
    badges,
  });
});

app.get('/api/leaderboard', authMiddleware, (req, res) => {
  const game = String(req.query.game || 'overall');
  const rows =
    game === 'overall'
      ? stmts.getOverallLeaderboard.all()
      : stmts.getLeaderboardByGame.all(game);
  res.json({
    game,
    entries: rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.id,
      username: r.username,
      displayName: r.display_name,
      avatarEmoji: r.avatar_emoji,
      avatarColor: r.avatar_color,
      gamesPlayed: r.games_played,
      wins: r.wins,
      winRate: r.games_played > 0 ? Math.round((r.wins / r.games_played) * 100) : 0,
      elo: r.elo,
    })),
  });
});

// ---------------- SOCKET.IO ----------------

io.use((socket, next) => {
  const cookies = parseCookies(socket.handshake.headers?.cookie);
  const token = socket.handshake.auth?.token || cookies[COOKIE_NAME];
  const user = verifyToken(token);
  if (!user) return next(new Error('Unauthorized'));
  socket.user = user;
  return next();
});

io.on('connection', (socket) => {
  const user = socket.user;
  if (!userSockets.has(user.id)) {
    userSockets.set(user.id, new Set());
  }
  userSockets.get(user.id).add(socket.id);
  stmts.updateLastSeen.run(Date.now(), user.id);

  // Restore room if user refreshed while in a room
  roomManager.setMemberOnline(user.id, true);
  const currentRoom = roomManager.getUserRoom(user.id);
  if (currentRoom) {
    socket.join(`room:${currentRoom.code}`);
    socket.emit('room_state', roomManager.getSerializedRoomForUser(currentRoom, user.id, true));
  }

  socket.emit('public_rooms', roomManager.getPublicRoomsSummary());
  socket.emit('friends_updated', buildFriendsPayload(user.id));
  notifyFriendsPresence(user.id);

  socket.on('create_room', (payload, cb) => {
    try {
      const room = roomManager.createRoom(user, payload || {});
      notifyFriendsPresence(user.id);
      const state = roomManager.getSerializedRoomForUser(room, user.id, true);
      socket.emit('room_state', state);
      cb?.({ ok: true, room: state });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('join_room', ({ code, spectate }, cb) => {
    try {
      const room = roomManager.joinRoom(user, code, { spectate: Boolean(spectate) });
      notifyFriendsPresence(user.id);
      const state = roomManager.getSerializedRoomForUser(room, user.id, true);
      cb?.({ ok: true, room: state });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('add_bot', (_payload, cb) => {
    try {
      roomManager.addBot(user.id);
      cb?.({ ok: true });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('remove_bot', ({ botUserId }, cb) => {
    try {
      roomManager.removeBot(user.id, Number(botUserId));
      cb?.({ ok: true });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('spectate_to_player', (_payload, cb) => {
    try {
      roomManager.joinAsPlayerFromSpectator(user.id);
      cb?.({ ok: true });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('update_room_options', ({ options }, cb) => {
    try {
      roomManager.updateOptions(user.id, options);
      cb?.({ ok: true });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('voice_state', ({ joined, muted }) => {
    roomManager.setVoiceState(user.id, { joined, muted });
  });

  socket.on('webrtc_signal', ({ targetUserId, signal }) => {
    const room = roomManager.getUserRoom(user.id);
    if (!room) return;
    const sockets = userSockets.get(Number(targetUserId));
    if (!sockets) return;
    for (const sid of sockets) {
      io.to(sid).emit('webrtc_signal', {
        fromUserId: user.id,
        signal,
      });
    }
  });

  socket.on('leave_room', (_payload, cb) => {
    roomManager.leaveRoom(user.id);
    notifyFriendsPresence(user.id);
    socket.emit('room_state', null);
    cb?.({ ok: true });
  });

  socket.on('kick_member', ({ targetUserId }, cb) => {
    try {
      roomManager.kickMember(user.id, targetUserId);
      cb?.({ ok: true });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('change_game', (payload, cb) => {
    try {
      roomManager.changeGame(user.id, payload || {});
      cb?.({ ok: true });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('start_game', (_payload, cb) => {
    try {
      roomManager.startGame(user.id);
      notifyFriendsPresence(user.id);
      cb?.({ ok: true });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  socket.on('return_to_lobby', (_payload, cb) => {
    try {
      roomManager.returnToLobby(user.id);
      notifyFriendsPresence(user.id);
      cb?.({ ok: true });
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  });

  // Per-socket sliding-window rate limiter
  const socketHits = new Map();
  const allowSocketEvent = (bucket, windowMs, max) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const list = (socketHits.get(bucket) || []).filter((t) => t > cutoff);
    if (list.length >= max) return false;
    list.push(now);
    socketHits.set(bucket, list);
    return true;
  };

  socket.on('game_action', ({ action, payload }, cb) => {
    if (action === 'draw_event') {
      if (!allowSocketEvent('draw', 1000, 120)) return cb?.({ ok: false, error: 'Drawing too fast' });
    } else if (!allowSocketEvent('action', 3000, 20)) {
      return cb?.({ ok: false, error: 'Too many actions, slow down!' });
    }
    const res = roomManager.handleGameAction(user.id, action, payload);
    cb?.(res);
  });

  socket.on('room_chat', ({ text }) => {
    if (!allowSocketEvent('chat', 5000, 8)) {
      socket.emit('room_toast', { type: 'info', message: 'Slow down! Chat rate limit reached.' });
      return;
    }
    roomManager.handleRoomChat(user, text);
  });

  socket.on('room_reaction', ({ emoji }) => {
    if (!allowSocketEvent('react', 4000, 8)) return;
    roomManager.sendEmojiReaction(user, emoji);
  });

  socket.on('dm_typing', ({ toUserId, typing }) => {
    if (!allowSocketEvent('typing', 1000, 10)) return;
    const targetId = Number(toUserId);
    const pair = stmts.getFriendshipPair.get(user.id, targetId, targetId, user.id);
    if (!pair || pair.status !== 'accepted') return;
    const targetSockets = userSockets.get(targetId);
    if (!targetSockets) return;
    for (const sid of targetSockets) {
      io.to(sid).emit('dm_typing', {
        fromUserId: user.id,
        typing: Boolean(typing),
      });
    }
  });

  socket.on('invite_friend', ({ friendId }, cb) => {
    const room = roomManager.getUserRoom(user.id);
    if (!room) return cb?.({ ok: false, error: 'Create or join a room first!' });

    const pair = stmts.getFriendshipPair.get(user.id, friendId, friendId, user.id);
    if (!pair || pair.status !== 'accepted') {
      return cb?.({ ok: false, error: 'You can only invite accepted friends.' });
    }

    const targetSockets = userSockets.get(friendId);
    if (!targetSockets || targetSockets.size === 0) {
      return cb?.({ ok: false, error: 'Friend is currently offline.' });
    }

    const meta = GAME_REGISTRY[room.gameType];
    for (const sid of targetSockets) {
      io.to(sid).emit('room_invite', {
        id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomCode: room.code,
        roomName: room.name,
        gameType: room.gameType,
        gameName: meta.name,
        fromUser: user,
      });
    }
    return cb?.({ ok: true });
  });

  socket.on('mark_dm_read', ({ friendId }) => {
    stmts.markDMsRead.run(Date.now(), Number(friendId), user.id);
    emitFriendsUpdate(user.id);
  });

  socket.on('disconnect', () => {
    const set = userSockets.get(user.id);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        userSockets.delete(user.id);
        stmts.updateLastSeen.run(Date.now(), user.id);
        roomManager.setMemberOnline(user.id, false);
        notifyFriendsPresence(user.id);
      }
    }
  });
});

// Serve built frontend in production with immutable caching on hashed assets & game images
if (fs.existsSync(distDir)) {
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '30d',
      immutable: true,
      etag: true,
    })
  );
  app.use(
    '/games',
    express.static(path.join(distDir, 'games'), {
      maxAge: '30d',
      immutable: true,
      etag: true,
    })
  );
  app.use(express.static(distDir, { maxAge: 0, etag: true }));
  app.get('/{*splat}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = Number(process.env.PORT) || 3001;
server.listen(PORT, () => {
  console.log(`SquadPlay server listening on http://localhost:${PORT}`);
});
