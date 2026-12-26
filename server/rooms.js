const { generateRoomCode, FairnessLedger } = require('./fairness');
const { GAME_REGISTRY } = require('./games');
const { stmts, recordMatchStats } = require('./db');

const BOT_PROFILES = [
  { name: 'Bot Rex', emoji: '🤖', color: '#06b6d4' },
  { name: 'Bot Vega', emoji: '👾', color: '#a855f7' },
  { name: 'Bot Pip', emoji: '🦊', color: '#f59e0b' },
  { name: 'Bot Nova', emoji: '🛸', color: '#ec4899' },
  { name: 'Bot Byte', emoji: '⚡', color: '#10b981' },
];

class RoomManager {
  constructor(io, userSockets) {
    this.io = io;
    this.userSockets = userSockets;
    this.rooms = new Map();
    this.userToRoom = new Map();
    this.nextBotId = -1;

    setInterval(() => this.tickRooms(), 450);
  }

  tickRooms() {
    if (this.rooms.size === 0) return;
    const now = Date.now();
    for (const room of Array.from(this.rooms.values())) {
      // 1. Reconnection grace timer expiry for disconnected members
      const graceMs = (Number(room.options?.reconnectGraceSec) || 60) * 1000;
      const expiredMembers = room.members.filter(
        (m) => !m.isBot && !m.online && m.disconnectedAt && now - m.disconnectedAt >= graceMs
      );
      for (const exp of expiredMembers) {
        this.pushSystemChat(room, `⏱️ ${exp.displayName}'s reconnect grace timer expired.`);
        this.leaveRoom(exp.userId);
      }

      if (!this.rooms.has(room.code) || !room.game || room.game.phase === 'finished') continue;

      // 2. Game-specific timers & Turn Clocks
      if (room.gameType === 'scribbl' || room.gameType === 'wordhunt') {
        const changed = room.game.tick();
        if (changed) {
          this.broadcastRoomState(room, false);
          if (room.game.phase === 'finished') {
            this.recordMatchEnd(room);
          }
        }
      } else if (room.gameType === 'bingo' && room.game.autoDraw) {
        if (now - (room.lastBingoDrawAt || 0) >= room.game.drawIntervalMs) {
          room.lastBingoDrawAt = now;
          const res = room.game.drawNextBall();
          if (res.ok) {
            this.broadcastRoomState(room, false);
          }
        }
      } else if (
        room.gameType === 'ludo' ||
        room.gameType === 'uno' ||
        room.gameType === 'penfight' ||
        room.gameType === 'deskslide'
      ) {
        const current = room.game.getCurrentPlayer?.();
        // AI Bot turn pacing (~850ms)
        if (current && current.isBot) {
          if (now - (room.lastBotActionAt || 0) >= 850) {
            room.lastBotActionAt = now;
            const botMove = room.game.pickBotAction(current.userId);
            if (botMove) {
              const res = room.game.handleAction(current.userId, botMove.action, botMove.payload);
              if (res.ok) {
                if (room.game.phase === 'finished') {
                  this.recordMatchEnd(room);
                }
                this.broadcastRoomState(room, false);
                continue;
              }
            }
          }
        }

        // Human Turn Clock timeout
        if (room.game.turnEndsAt && now >= room.game.turnEndsAt) {
          const changed = room.game.handleTurnTimeout();
          if (changed) {
            if (room.game.phase === 'finished') {
              this.recordMatchEnd(room);
            }
            this.broadcastRoomState(room, false);
          }
        }
      }
    }
  }

  createRoom(hostUser, { gameType = 'ludo', isPublic = true, name = '', options = {} }) {
    const meta = GAME_REGISTRY[gameType];
    if (!meta) throw new Error('Invalid game type');

    const existingCode = this.userToRoom.get(hostUser.id);
    if (existingCode) {
      this.leaveRoom(hostUser.id);
    }

    let code = generateRoomCode(6);
    while (this.rooms.has(code)) {
      code = generateRoomCode(6);
    }

    const room = {
      code,
      name: (name || `${hostUser.displayName}'s Squad`).slice(0, 40),
      gameType,
      isPublic: Boolean(isPublic),
      hostId: hostUser.id,
      options: {
        turnTimeSec: 0,
        reconnectGraceSec: 60,
        rounds: 3,
        drawTimeSec: 75,
        difficulty: 'medium',
        customWords: '',
        ...(options || {}),
      },
      scribblUsedWords: new Set(),
      members: [
        {
          userId: hostUser.id,
          username: hostUser.username,
          displayName: hostUser.displayName,
          avatarEmoji: hostUser.avatarEmoji,
          avatarColor: hostUser.avatarColor,
          isBot: false,
          online: true,
          disconnectedAt: null,
        },
      ],
      spectators: [],
      voicePeers: new Map(), // Map<userId, { muted: boolean }>
      chat: [],
      game: null,
      ledger: null,
      lastBingoDrawAt: 0,
      lastBotActionAt: 0,
      matchRecorded: false,
      createdAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.userToRoom.set(hostUser.id, code);
    this.joinUserSocketsToRoom(hostUser.id, code);
    this.pushSystemChat(room, `${hostUser.displayName} created the room (${code}).`);
    this.broadcastPublicRooms();
    return room;
  }

  joinRoom(user, rawCode, { spectate = false } = {}) {
    const code = String(rawCode || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) throw new Error('Team code not found');

    const prevCode = this.userToRoom.get(user.id);
    if (prevCode && prevCode !== code) {
      this.leaveRoom(user.id);
    }

    const existingMember = room.members.find((m) => m.userId === user.id);
    const existingSpectator = room.spectators.find((s) => s.userId === user.id);

    if (existingMember) {
      existingMember.online = true;
      existingMember.disconnectedAt = null;
      existingMember.displayName = user.displayName;
      existingMember.avatarEmoji = user.avatarEmoji;
      existingMember.avatarColor = user.avatarColor;
    } else if (existingSpectator) {
      existingSpectator.online = true;
    } else {
      const meta = GAME_REGISTRY[room.gameType];
      const matchActive = Boolean(room.game && room.game.phase !== 'finished');
      const isFull = room.members.length >= meta.maxPlayers;

      if (spectate || matchActive || isFull) {
        if (!spectate && !matchActive && isFull) {
          // Allow seamless fallback to spectator when full
        } else if (!spectate && matchActive) {
          // Auto-join as spectator if match in progress
        }
        room.spectators.push({
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarEmoji: user.avatarEmoji,
          avatarColor: user.avatarColor,
          online: true,
        });
        this.pushSystemChat(room, `👀 ${user.displayName} joined as a spectator.`);
      } else {
        room.members.push({
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarEmoji: user.avatarEmoji,
          avatarColor: user.avatarColor,
          isBot: false,
          online: true,
          disconnectedAt: null,
        });
        this.pushSystemChat(room, `${user.displayName} joined via team code.`);
      }
    }

    this.userToRoom.set(user.id, code);
    this.joinUserSocketsToRoom(user.id, code);
    this.broadcastRoomState(room, true);
    this.broadcastPublicRooms();
    return room;
  }

  leaveRoom(userId) {
    const code = this.userToRoom.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    this.userToRoom.delete(userId);
    this.leaveUserSocketsFromRoom(userId, code);

    if (!room) return;
    room.voicePeers.delete(userId);

    const member = room.members.find((m) => m.userId === userId);
    const spectator = room.spectators.find((s) => s.userId === userId);

    room.members = room.members.filter((m) => m.userId !== userId);
    room.spectators = room.spectators.filter((s) => s.userId !== userId);

    const humanMembers = room.members.filter((m) => !m.isBot);
    if (humanMembers.length === 0 && room.spectators.length === 0) {
      this.rooms.delete(code);
      this.broadcastPublicRooms();
      return;
    }

    if (member) {
      this.pushSystemChat(room, `${member.displayName} left the room.`);
    } else if (spectator) {
      this.pushSystemChat(room, `${spectator.displayName} stopped spectating.`);
    }

    if (room.hostId === userId) {
      const nextHost = humanMembers[0] || room.spectators[0];
      if (nextHost) {
        room.hostId = nextHost.userId;
        this.pushSystemChat(room, `${nextHost.displayName} is now the host.`);
      }
    }

    if (room.game && room.game.phase !== 'finished') {
      const remainingInGame = room.game.players.filter((gp) =>
        room.members.some((m) => m.userId === gp.userId)
      );
      if (remainingInGame.length < 2) {
        room.game.phase = 'finished';
        room.game.winnerId = remainingInGame[0]?.userId || null;
        room.game.lastEvent = 'Match ended because other players left.';
        room.ledger?.reveal();
      }
    }

    this.broadcastRoomState(room, true);
    this.broadcastPublicRooms();
  }

  addBot(hostId) {
    const code = this.userToRoom.get(hostId);
    const room = this.rooms.get(code);
    if (!room || room.hostId !== hostId) throw new Error('Only host can add AI bots');
    if (room.game && room.game.phase !== 'finished') {
      throw new Error('Cannot add bots during an active match');
    }
    const botGames = ['ludo', 'uno', 'penfight', 'deskslide'];
    if (!botGames.includes(room.gameType)) {
      throw new Error('AI bots are supported for Ludo, UNO, Pen Fight, and Desk Slide');
    }
    const meta = GAME_REGISTRY[room.gameType];
    if (room.members.length >= meta.maxPlayers) {
      throw new Error(`Room is full (max ${meta.maxPlayers} players)`);
    }

    const botCount = room.members.filter((m) => m.isBot).length;
    const profile = BOT_PROFILES[botCount % BOT_PROFILES.length];
    const botId = this.nextBotId--;
    room.members.push({
      userId: botId,
      username: `bot_${Math.abs(botId)}`,
      displayName: profile.name,
      avatarEmoji: profile.emoji,
      avatarColor: profile.color,
      isBot: true,
      online: true,
      disconnectedAt: null,
    });
    this.pushSystemChat(room, `${profile.emoji} ${profile.name} (AI) joined the squad.`);
    this.broadcastRoomState(room, true);
    this.broadcastPublicRooms();
  }

  removeBot(hostId, botUserId) {
    const code = this.userToRoom.get(hostId);
    const room = this.rooms.get(code);
    if (!room || room.hostId !== hostId) throw new Error('Only host can remove AI bots');
    if (room.game && room.game.phase !== 'finished') {
      throw new Error('Cannot remove bots during an active match');
    }
    const bot = room.members.find((m) => m.userId === botUserId && m.isBot);
    if (!bot) throw new Error('Bot not found');
    room.members = room.members.filter((m) => m.userId !== botUserId);
    this.pushSystemChat(room, `${bot.displayName} was removed.`);
    this.broadcastRoomState(room, true);
    this.broadcastPublicRooms();
  }

  joinAsPlayerFromSpectator(userId) {
    const code = this.userToRoom.get(userId);
    const room = this.rooms.get(code);
    if (!room) throw new Error('Room not found');
    if (room.game && room.game.phase !== 'finished') {
      throw new Error('Wait until current match returns to lobby');
    }
    const spec = room.spectators.find((s) => s.userId === userId);
    if (!spec) return;
    const meta = GAME_REGISTRY[room.gameType];
    if (room.members.length >= meta.maxPlayers) {
      throw new Error('Player seats are full');
    }
    room.spectators = room.spectators.filter((s) => s.userId !== userId);
    room.members.push({ ...spec, isBot: false, disconnectedAt: null });
    this.pushSystemChat(room, `${spec.displayName} took a player seat.`);
    this.broadcastRoomState(room, true);
    this.broadcastPublicRooms();
  }

  kickMember(hostId, targetUserId) {
    const code = this.userToRoom.get(hostId);
    const room = this.rooms.get(code);
    if (!room || room.hostId !== hostId) throw new Error('Only host can kick players');
    if (hostId === targetUserId) throw new Error('Cannot kick yourself');
    if (targetUserId < 0) {
      return this.removeBot(hostId, targetUserId);
    }
    const sockets = this.userSockets.get(targetUserId);
    if (sockets) {
      for (const sid of sockets) {
        this.io.to(sid).emit('kicked_from_room', { code, reason: 'Removed by room host' });
      }
    }
    this.leaveRoom(targetUserId);
  }

  updateOptions(hostId, newOptions) {
    const code = this.userToRoom.get(hostId);
    const room = this.rooms.get(code);
    if (!room || room.hostId !== hostId) throw new Error('Only host can update room settings');
    if (room.game && room.game.phase !== 'finished') {
      throw new Error('Finish current game before changing settings');
    }
    room.options = { ...room.options, ...(newOptions || {}) };
    this.broadcastRoomState(room, true);
  }

  changeGame(hostId, { gameType, options }) {
    const code = this.userToRoom.get(hostId);
    const room = this.rooms.get(code);
    if (!room || room.hostId !== hostId) throw new Error('Only host can change game');
    const meta = GAME_REGISTRY[gameType];
    if (!meta) throw new Error('Invalid game type');
    if (room.game && room.game.phase !== 'finished') {
      throw new Error('Finish or reset current game before switching');
    }
    // Strip bots if switching to a game that doesn't support bots
    const botGames = ['ludo', 'uno', 'penfight', 'deskslide'];
    if (!botGames.includes(gameType)) {
      room.members = room.members.filter((m) => !m.isBot);
    }
    if (room.members.length > meta.maxPlayers) {
      throw new Error(`Too many players in room for ${meta.name} (max ${meta.maxPlayers})`);
    }
    room.gameType = gameType;
    if (options) room.options = { ...room.options, ...options };
    room.game = null;
    room.ledger = null;
    room.matchRecorded = false;
    this.pushSystemChat(room, `Host switched the game to ${meta.name}!`);
    this.broadcastRoomState(room, true);
    this.broadcastPublicRooms();
  }

  startGame(hostId) {
    const code = this.userToRoom.get(hostId);
    const room = this.rooms.get(code);
    if (!room) throw new Error('Room not found');
    if (room.hostId !== hostId) throw new Error('Only the host can start the game');

    const meta = GAME_REGISTRY[room.gameType];
    if (room.members.length < meta.minPlayers) {
      throw new Error(`${meta.name} needs at least ${meta.minPlayers} players`);
    }
    if (room.members.length > meta.maxPlayers) {
      throw new Error(`${meta.name} allows at most ${meta.maxPlayers} players`);
    }

    const ledger = new FairnessLedger(room.gameType, room.code);
    room.ledger = ledger;
    room.matchRecorded = false;
    room.lastBingoDrawAt = Date.now();
    room.lastBotActionAt = Date.now();
    room.game = new meta.Engine(room.members, ledger, {
      ...room.options,
      usedWords: room.scribblUsedWords,
    });

    this.pushSystemChat(room, `Started ${meta.name}! Fair seed committed: ${ledger.seedHash.slice(0, 12)}...`);
    this.broadcastRoomState(room, true);
    this.broadcastPublicRooms();
  }

  returnToLobby(hostId) {
    const code = this.userToRoom.get(hostId);
    const room = this.rooms.get(code);
    if (!room || room.hostId !== hostId) throw new Error('Only host can reset to lobby');
    room.game = null;
    room.ledger = null;
    room.matchRecorded = false;
    this.pushSystemChat(room, 'Returned to room lobby.');
    this.broadcastRoomState(room, true);
    this.broadcastPublicRooms();
  }

  handleGameAction(userId, action, payload) {
    const code = this.userToRoom.get(userId);
    const room = this.rooms.get(code);
    if (!room || !room.game) return { ok: false, error: 'No active game' };

    const isSpectator = room.spectators.some((s) => s.userId === userId);
    if (isSpectator) {
      return { ok: false, error: 'Spectators cannot make game moves' };
    }

    const result = room.game.handleAction(userId, action, payload, room.hostId === userId);
    if (!result.ok) return result;

    if (result.broadcastDrawEvent) {
      this.io.to(`room:${room.code}`).emit('scribbl_draw_event', {
        ...result.broadcastDrawEvent,
        senderId: userId,
      });
      return result;
    }

    if (room.game.phase === 'finished') {
      this.recordMatchEnd(room);
    }

    this.broadcastRoomState(room, false);
    return result;
  }

  handleRoomChat(user, text) {
    const code = this.userToRoom.get(user.id);
    const room = this.rooms.get(code);
    if (!room) return;
    const clean = String(text || '').trim().slice(0, 300);
    if (!clean) return;

    const isSpectator = room.spectators.some((s) => s.userId === user.id);

    if (!isSpectator && room.game && room.gameType === 'scribbl' && room.game.phase === 'drawing') {
      const res = room.game.handleAction(user.id, 'guess', { text: clean });
      if (!res.ok) {
        const sockets = this.userSockets.get(user.id);
        if (sockets) {
          for (const sid of sockets) {
            this.io.to(sid).emit('room_toast', { type: 'info', message: res.error });
          }
        }
        return;
      }

      if (res.correctGuess) {
        this.pushSystemChat(
          room,
          `🎉 ${res.guesserName} guessed the word! (+${res.points} pts)`,
          'success'
        );
        if (room.game.phase === 'finished') {
          this.recordMatchEnd(room);
        }
        this.broadcastRoomState(room, false);
        return;
      }

      if (res.closeGuess) {
        const sockets = this.userSockets.get(user.id);
        if (sockets) {
          for (const sid of sockets) {
            this.io.to(sid).emit('room_chat_message', {
              id: `close-${Date.now()}`,
              type: 'close',
              senderName: 'Hint',
              text: `"${clean}" is very close!`,
              createdAt: Date.now(),
            });
          }
        }
        return;
      }

      if (res.alreadyGuessedChat) {
        const msg = {
          id: `gchat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'guessed_chat',
          userId: user.id,
          senderName: user.displayName,
          avatarEmoji: user.avatarEmoji,
          text: clean,
          createdAt: Date.now(),
        };
        for (const m of room.members) {
          if (
            m.userId === room.game.getDrawer().userId ||
            room.game.guessedUserIds.has(m.userId)
          ) {
            const sockets = this.userSockets.get(m.userId);
            if (sockets) {
              for (const sid of sockets) {
                this.io.to(sid).emit('room_chat_message', msg);
              }
            }
          }
        }
        return;
      }
    }

    const msg = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'user',
      userId: user.id,
      senderName: isSpectator ? `${user.displayName} (Spec)` : user.displayName,
      avatarEmoji: user.avatarEmoji,
      avatarColor: user.avatarColor,
      text: clean,
      createdAt: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 80) room.chat.shift();
    this.io.to(`room:${room.code}`).emit('room_chat_message', msg);
  }

  sendEmojiReaction(user, emoji) {
    const code = this.userToRoom.get(user.id);
    const room = this.rooms.get(code);
    if (!room) return;
    const allowed = ['🔥', '😂', '🎉', '👏', '😱', '💀', '❤️', '🥳', '😎', '🤔', '😭', '⚡'];
    if (!allowed.includes(emoji)) return;
    this.io.to(`room:${room.code}`).emit('room_reaction', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      displayName: user.displayName,
      avatarEmoji: user.avatarEmoji,
      emoji,
    });
  }

  // Voice Chat (WebRTC) room tracking
  setVoiceState(userId, { joined, muted }) {
    const code = this.userToRoom.get(userId);
    const room = this.rooms.get(code);
    if (!room) return;
    if (joined === false) {
      room.voicePeers.delete(userId);
    } else if (joined === true) {
      room.voicePeers.set(userId, { muted: Boolean(muted) });
    } else if (room.voicePeers.has(userId) && muted !== undefined) {
      room.voicePeers.set(userId, { muted: Boolean(muted) });
    }
    this.broadcastRoomState(room, false);
  }

  pushSystemChat(room, text, tone = 'system') {
    const msg = {
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: tone,
      senderName: 'System',
      text,
      createdAt: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 80) room.chat.shift();
    this.io.to(`room:${room.code}`).emit('room_chat_message', msg);
  }

  recordMatchEnd(room) {
    if (room.matchRecorded || !room.game) return;
    room.matchRecorded = true;
    const winner = room.members.find((m) => m.userId === room.game.winnerId);
    try {
      stmts.insertMatch.run(
        room.code,
        room.gameType,
        winner && winner.userId > 0 ? winner.userId : null,
        winner ? winner.displayName : 'Draw',
        JSON.stringify(room.members.map((m) => ({ id: m.userId, name: m.displayName }))),
        room.ledger?.seedHash || '',
        Date.now()
      );
      recordMatchStats(room.game.players, room.game.winnerId, room.gameType);
    } catch (err) {
      console.error('Failed to record match history/stats:', err);
    }
  }

  setMemberOnline(userId, online) {
    const code = this.userToRoom.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) return;
    const member = room.members.find((m) => m.userId === userId);
    const spectator = room.spectators.find((s) => s.userId === userId);
    if (member) {
      member.online = online;
      member.disconnectedAt = online ? null : Date.now();
      if (online) {
        this.joinUserSocketsToRoom(userId, code);
      } else {
        room.voicePeers.delete(userId);
      }
      this.broadcastRoomState(room, true);
    } else if (spectator) {
      spectator.online = online;
      if (online) {
        this.joinUserSocketsToRoom(userId, code);
      } else {
        room.voicePeers.delete(userId);
      }
      this.broadcastRoomState(room, true);
    }
  }

  joinUserSocketsToRoom(userId, code) {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;
    for (const sid of sockets) {
      const sock = this.io.sockets.sockets.get(sid);
      if (sock) sock.join(`room:${code}`);
    }
  }

  leaveUserSocketsFromRoom(userId, code) {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;
    for (const sid of sockets) {
      const sock = this.io.sockets.sockets.get(sid);
      if (sock) sock.leave(`room:${code}`);
    }
  }

  getSerializedRoomForUser(room, userId, includeFull = true) {
    const graceMs = (Number(room.options?.reconnectGraceSec) || 60) * 1000;
    const payload = {
      code: room.code,
      name: room.name,
      gameType: room.gameType,
      isPublic: room.isPublic,
      hostId: room.hostId,
      options: room.options,
      members: room.members.map((m) => ({
        ...m,
        reconnectDeadline: !m.online && m.disconnectedAt ? m.disconnectedAt + graceMs : null,
      })),
      spectators: room.spectators,
      voicePeers: Array.from(room.voicePeers.entries()).map(([uid, info]) => ({
        userId: uid,
        muted: info.muted,
      })),
      game: room.game ? room.game.getStateForPlayer(userId, includeFull) : null,
    };
    if (includeFull) {
      payload.chat = room.chat;
    }
    return payload;
  }

  broadcastRoomState(room, includeFull = true) {
    const recipients = [...room.members.filter((m) => !m.isBot), ...room.spectators];
    for (const person of recipients) {
      const sockets = this.userSockets.get(person.userId);
      if (!sockets) continue;
      const payload = this.getSerializedRoomForUser(room, person.userId, includeFull);
      for (const sid of sockets) {
        this.io.to(sid).emit('room_state', payload);
      }
    }
  }

  getPublicRoomsSummary() {
    const list = [];
    for (const room of this.rooms.values()) {
      if (!room.isPublic) continue;
      const meta = GAME_REGISTRY[room.gameType];
      list.push({
        code: room.code,
        name: room.name,
        gameType: room.gameType,
        gameName: meta.name,
        playerCount: room.members.length,
        spectatorCount: room.spectators.length,
        maxPlayers: meta.maxPlayers,
        inProgress: Boolean(room.game && room.game.phase !== 'finished'),
        hostName: room.members.find((m) => m.userId === room.hostId)?.displayName || 'Host',
      });
    }
    return list;
  }

  broadcastPublicRooms() {
    this.io.emit('public_rooms', this.getPublicRoomsSummary());
  }

  getUserRoom(userId) {
    const code = this.userToRoom.get(userId);
    return code ? this.rooms.get(code) : null;
  }
}

module.exports = { RoomManager };
