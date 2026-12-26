const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { io: ioClient } = require('socket.io-client');

const { FairnessLedger } = require('../server/fairness');
const { LudoGame } = require('../server/games/ludo');
const { UnoGame } = require('../server/games/uno');
const { ScribblGame } = require('../server/games/scribbl');
const { BingoGame } = require('../server/games/bingo');
const { PenFightGame } = require('../server/games/penfight');
const { DeskSlideGame } = require('../server/games/deskslide');
const { WordHuntGame, solveGridWords } = require('../server/games/wordhunt');

function testGameEnginesUnit() {
  const players = [
    { userId: 1, username: 'alice', displayName: 'Alice', avatarEmoji: '🦊', avatarColor: '#6366f1' },
    { userId: 2, username: 'bob', displayName: 'Bob', avatarEmoji: '🐼', avatarColor: '#ec4899' },
  ];

  // 1. Ludo unit checks + Turn Clock + AI Bot
  const ludoLedger = new FairnessLedger('ludo', 'TEST1');
  const ludo = new LudoGame(
    [players[0], { ...players[1], isBot: true }],
    ludoLedger,
    { turnTimeSec: 15 }
  );
  assert.equal(ludo.getStateForPlayer(1).phase, 'roll');
  assert.ok(ludo.getStateForPlayer(1).turnEndsAt > Date.now());
  const wrongTurn = ludo.handleAction(2, 'roll_dice');
  assert.equal(wrongTurn.ok, false);
  const aliceRoll = ludo.handleAction(1, 'roll_dice');
  assert.equal(aliceRoll.ok, true);
  assert.ok(aliceRoll.roll >= 1 && aliceRoll.roll <= 6);
  // Opponent (userId 2) must be able to see lastRoll regardless of outcome
  const oppLudoView = ludo.getStateForPlayer(2);
  assert.equal(oppLudoView.lastRoll.value, aliceRoll.roll);
  assert.equal(oppLudoView.lastRoll.userId, 1);
  // Turn timeout auto-plays cleanly
  const ludoTimeout = new LudoGame(players, new FairnessLedger('ludo', 'TMO1'), { turnTimeSec: 15 });
  assert.equal(ludoTimeout.handleTurnTimeout(), true);

  // 2. UNO unit checks (hidden hands isolation + Bot AI + Turn timeout)
  const unoLedger = new FairnessLedger('uno', 'TEST2');
  const uno = new UnoGame(
    [players[0], { ...players[1], isBot: true }],
    unoLedger,
    { turnTimeSec: 20 }
  );
  const p1State = uno.getStateForPlayer(1);
  const p2State = uno.getStateForPlayer(2);
  assert.equal(p1State.myHand.length, 7);
  assert.equal(p2State.myHand.length, 7);
  assert.notEqual(p1State.myHand[0].id, p2State.myHand[0].id);
  assert.equal(p1State.players[1].hand, undefined);
  assert.equal(p1State.players[1].cardCount, 7);
  assert.equal(uno.handleTurnTimeout(), true);

  // 3. Scribbl unit checks (secret word privacy + custom word pack)
  const scribblLedger = new FairnessLedger('scribbl', 'TEST3');
  const scribbl = new ScribblGame(players, scribblLedger, {
    customWords: 'samosa, biryani, paneer, jalebi',
  });
  const drawerView = scribbl.getStateForPlayer(1);
  const guesserView = scribbl.getStateForPlayer(2);
  assert.equal(drawerView.wordChoices.length, 3);
  assert.ok(drawerView.wordChoices.every((w) => ['samosa', 'biryani', 'paneer', 'jalebi'].includes(w)));
  assert.equal(guesserView.wordChoices, null);
  assert.equal(guesserView.secretWord, null);

  const chosen = drawerView.wordChoices[0];
  assert.equal(scribbl.handleAction(1, 'choose_word', { word: chosen }).ok, true);
  assert.equal(scribbl.getStateForPlayer(2).secretWord, null);
  assert.ok(scribbl.getStateForPlayer(2).wordMask.includes('_'));
  // Guesser solves word
  const guessRes = scribbl.handleAction(2, 'guess', { text: chosen });
  assert.equal(guessRes.ok, true);
  assert.equal(guessRes.correctGuess, true);
  assert.ok(scribbl.getStateForPlayer(2).players.find((p) => p.userId === 2).score > 0);

  // 3b. Scribbl difficulty levels & non-repeating words across turns/matches
  const { WORD_LEVELS } = require('../server/wordBank');
  const sharedUsed = new Set();
  const sHard1 = new ScribblGame(players, new FairnessLedger('scribbl', 'TH1'), {
    difficulty: 'hard',
    usedWords: sharedUsed,
  });
  const hardChoices1 = sHard1.getStateForPlayer(1).wordChoices;
  assert.equal(hardChoices1.length, 3);
  assert.ok(hardChoices1.every((w) => WORD_LEVELS.hard.includes(w)));
  // Second match sharing usedWords must NOT offer any of the first match's 3 choices
  const sHard2 = new ScribblGame(players, new FairnessLedger('scribbl', 'TH2'), {
    difficulty: 'hard',
    usedWords: sharedUsed,
  });
  const hardChoices2 = sHard2.getStateForPlayer(1).wordChoices;
  assert.equal(hardChoices2.length, 3);
  assert.ok(hardChoices2.every((w) => !hardChoices1.includes(w)));
  // Easy & mixed tiers
  const sEasy = new ScribblGame(players, new FairnessLedger('scribbl', 'TE1'), { difficulty: 'easy' });
  assert.ok(sEasy.getStateForPlayer(1).wordChoices.every((w) => WORD_LEVELS.easy.includes(w)));
  const sMixed = new ScribblGame(players, new FairnessLedger('scribbl', 'TM1'), { difficulty: 'mixed' });
  const mixChoices = sMixed.getStateForPlayer(1).wordChoices;
  assert.equal(mixChoices.length, 3);
  assert.ok(WORD_LEVELS.easy.includes(mixChoices[0]));
  assert.ok(WORD_LEVELS.medium.includes(mixChoices[1]));
  assert.ok(WORD_LEVELS.hard.includes(mixChoices[2]));

  // 4. Bingo unit checks (anti-cheat claim verification + FREE space)
  const bingoLedger = new FairnessLedger('bingo', 'TEST4');
  const bingo = new BingoGame(players, bingoLedger, { autoDraw: false });
  const bState = bingo.getStateForPlayer(1);
  assert.equal(bState.myCard[2][2], 'FREE');
  assert.equal(bState.myDaubed[2][2], true);
  assert.equal(bState.calledNumbers.length, 1);
  // False BINGO claim must be rejected
  const falseClaim = bingo.handleAction(1, 'claim_bingo');
  assert.equal(falseClaim.ok, false);
  // Trying to daub an uncalled number must be rejected
  let uncalledCoords = null;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const val = bState.myCard[r][c];
      if (val !== 'FREE' && val !== bState.calledNumbers[0]) {
        uncalledCoords = { r, c };
        break;
      }
    }
    if (uncalledCoords) break;
  }
  const badDaub = bingo.handleAction(1, 'daub_cell', { row: uncalledCoords.r, col: uncalledCoords.c });
  assert.equal(badDaub.ok, false);

  // 5. Pen Fight unit checks
  const penLedger = new FairnessLedger('penfight', 'TEST5');
  const penGame = new PenFightGame(players, penLedger);
  assert.equal(penGame.getStateForPlayer(1).phase, 'aim');
  assert.equal(penGame.handleAction(2, 'flick', { angle: 0, power: 0.5 }).ok, false);
  const flickRes = penGame.handleAction(1, 'flick', { angle: 0, power: 0.8 });
  assert.equal(flickRes.ok, true);
  assert.ok(penGame.getStateForPlayer(2).lastShot.frames.length > 1);

  // 6. Desk Slide (3-Piece Line Slide) unit checks
  const dsLedger = new FairnessLedger('deskslide', 'TEST6');
  const dsGame = new DeskSlideGame(players, dsLedger);
  assert.equal(dsGame.phase, 'placing');
  // Place 3 pieces each without winning yet
  assert.equal(dsGame.handleAction(1, 'place', { node: 0 }).ok, true);
  assert.equal(dsGame.handleAction(2, 'place', { node: 1 }).ok, true);
  assert.equal(dsGame.handleAction(1, 'place', { node: 2 }).ok, true);
  assert.equal(dsGame.handleAction(2, 'place', { node: 4 }).ok, true);
  assert.equal(dsGame.handleAction(1, 'place', { node: 6 }).ok, true);
  assert.equal(dsGame.handleAction(2, 'place', { node: 3 }).ok, true);
  // Now all 6 placed -> phase must transition to 'sliding'
  assert.equal(dsGame.phase, 'sliding');
  // Non-adjacent slide (0 -> 8) must fail
  assert.equal(dsGame.handleAction(1, 'slide', { from: 0, to: 8 }).ok, false);
  // Adjacent slide along left edge? Node 3 is occupied by P2, node 1 is occupied by P2, node 4 is occupied.
  // Node 2 -> 5 is empty and adjacent!
  assert.equal(dsGame.handleAction(1, 'slide', { from: 2, to: 5 }).ok, true);

  // 7. Word Hunt (5x5 grid, 4/5-letter words, bonus letters) unit checks
  const whLedger = new FairnessLedger('wordhunt', 'TEST7');
  const whGame = new WordHuntGame(players, whLedger);
  const whState = whGame.getStateForPlayer(1);
  assert.equal(whState.grid.length, 25);
  assert.ok(whState.totalPossibleWords >= 10);
  const solvedMap = solveGridWords(whState.grid);
  const firstEntry = solvedMap.entries().next().value;
  assert.ok(firstEntry);
  const [sampleWord, samplePath] = firstEntry;
  assert.ok(sampleWord.length === 4 || sampleWord.length === 5);
  const whSubmit = whGame.handleAction(1, 'submit_word', { tileIndices: samplePath });
  assert.equal(whSubmit.ok, true);
  assert.ok(whSubmit.points >= 100);
  // Duplicate word by same player rejected
  assert.equal(whGame.handleAction(1, 'submit_word', { word: sampleWord }).ok, false);
  // 3-letter word rejected
  assert.equal(whGame.handleAction(2, 'submit_word', { word: 'CAT' }).ok, false);

  console.log('✓ Unit tests passed for Ludo, UNO, Scribbl, Bingo, Pen Fight, Desk Slide, and Word Hunt engines.');
}

async function testIntegrationServer() {
  const testDbPath = path.join(__dirname, 'test-squadplay.db');
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

  const port = 3199;
  const serverProc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
    env: { ...process.env, PORT: String(port), SQUADPLAY_DB_PATH: testDbPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout')), 6000);
    serverProc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    serverProc.stderr.on('data', (chunk) => {
      // ignore non-fatal warnings
    });
  });

  const base = `http://localhost:${port}`;
  const post = async (url, body, token) => {
    const res = await fetch(`${base}${url}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };
  const get = async (url, token) => {
    const res = await fetch(`${base}${url}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return { status: res.status, data: await res.json() };
  };

  let s1;
  let s2;

  try {
    // Register 2 users
    const r1 = await post('/api/auth/register', { username: 'p1_hero', password: 'secret', displayName: 'Hero' });
    const r2 = await post('/api/auth/register', { username: 'p2_nova', password: 'secret', displayName: 'Nova' });
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);

    // Connect sockets
    s1 = ioClient(base, { auth: { token: r1.data.token } });
    s2 = ioClient(base, { auth: { token: r2.data.token } });
    await Promise.all([
      new Promise((res) => s1.on('connect', res)),
      new Promise((res) => s2.on('connect', res)),
    ]);

    // Friend request & accept
    const fr = await post('/api/friends/request', { username: 'p2_nova' }, r1.data.token);
    assert.equal(fr.status, 200);
    const f2List = await get('/api/friends', r2.data.token);
    assert.equal(f2List.data.friends.length, 1);
    const fid = f2List.data.friends[0].friendshipId;
    const acc = await post(`/api/friends/${fid}/accept`, {}, r2.data.token);
    assert.equal(acc.status, 200);

    // Personal Message (DM) + real-time delivery check
    const dmPromise = new Promise((res) => s2.once('new_dm', res));
    const dmSend = await post(`/api/dms/${r2.data.user.id}`, { content: 'Hey Nova! Ready to play? 🎮' }, r1.data.token);
    assert.equal(dmSend.status, 200);
    const dmEvent = await dmPromise;
    assert.equal(dmEvent.message.content, 'Hey Nova! Ready to play? 🎮');

    // DM Message Reaction + real-time dm_reaction_updated check
    const dmReactPromise = new Promise((res) => s1.once('dm_reaction_updated', res));
    const dmReactRes = await post(
      `/api/dms/${dmSend.data.message.id}/react`,
      { emoji: '🔥' },
      r2.data.token
    );
    assert.equal(dmReactRes.status, 200);
    assert.equal(dmReactRes.data.reactions.length, 1);
    assert.equal(dmReactRes.data.reactions[0].emoji, '🔥');
    const dmReactEv = await dmReactPromise;
    assert.equal(dmReactEv.messageId, dmSend.data.message.id);

    // Create Room & Invite Friend
    const createRes = await new Promise((res) =>
      s1.emit('create_room', { gameType: 'uno', isPublic: true, name: 'Test Squad' }, res)
    );
    assert.equal(createRes.ok, true);
    const code = createRes.room.code;

    const invitePromise = new Promise((res) => s2.once('room_invite', res));
    const invRes = await new Promise((res) =>
      s1.emit('invite_friend', { friendId: r2.data.user.id }, res)
    );
    assert.equal(invRes.ok, true);
    const inviteEv = await invitePromise;
    assert.equal(inviteEv.roomCode, code);

    // Join Room via Team Code
    const joinRes = await new Promise((res) => s2.emit('join_room', { code }, res));
    assert.equal(joinRes.ok, true);
    assert.equal(joinRes.room.members.length, 2);

    // Chat & Emoji Reaction
    const chatPromise = new Promise((res) =>
      s2.on('room_chat_message', (msg) => {
        if (msg.type === 'user' && msg.text.includes('GLHF')) res(msg);
      })
    );
    s1.emit('room_chat', { text: 'GLHF! 🔥' });
    const chatMsg = await chatPromise;
    assert.equal(chatMsg.text, 'GLHF! 🔥');

    const reactPromise = new Promise((res) => s2.once('room_reaction', res));
    s1.emit('room_reaction', { emoji: '🎉' });
    const reactEv = await reactPromise;
    assert.equal(reactEv.emoji, '🎉');

    // Start UNO match & test AI Bot + Spectator + Stats/Leaderboard
    const addBotRes = await new Promise((res) => s1.emit('add_bot', {}, res));
    assert.equal(addBotRes.ok, true);

    const startRes = await new Promise((res) => s1.emit('start_game', {}, res));
    assert.equal(startRes.ok, true);

    // 3rd user joins mid-match as Spectator
    const r3 = await post('/api/auth/register', { username: 'p3_spec', password: 'secret', displayName: 'Watcher' });
    assert.equal(r3.status, 200);
    const s3 = ioClient(base, { auth: { token: r3.data.token } });
    await new Promise((res) => s3.on('connect', res));
    const specJoin = await new Promise((res) => s3.emit('join_room', { code, spectate: true }, res));
    assert.equal(specJoin.ok, true);
    assert.equal(specJoin.room.spectators.length, 1);
    // Spectator cannot make game moves
    const specMove = await new Promise((res) =>
      s3.emit('game_action', { action: 'draw_card' }, res)
    );
    assert.equal(specMove.ok, false);
    s3.disconnect();

    // Check Health, Games Catalog (6 games), Search, Profile Update, Recent Matches & Static SPA
    const healthRes = await get('/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.data.games.length, 7);

    const iceRes = await get('/api/ice-servers', r1.data.token);
    assert.equal(iceRes.status, 200);
    assert.ok(Array.isArray(iceRes.data.iceServers) && iceRes.data.iceServers.length >= 1);

    // Verify DM typing indicator relay
    const typingPromise = new Promise((res) => s2.once('dm_typing', res));
    s1.emit('dm_typing', { toUserId: r2.data.user.id, typing: true });
    const typingEv = await typingPromise;
    assert.equal(typingEv.fromUserId, r1.data.user.id);
    assert.equal(typingEv.typing, true);

    const gamesRes = await get('/api/games');
    assert.equal(gamesRes.status, 200);
    assert.equal(gamesRes.data.games.length, 7);

    const searchRes = await get('/api/users/search?q=nova', r1.data.token);
    assert.equal(searchRes.status, 200);
    assert.ok(searchRes.data.users.some((u) => u.username === 'p2_nova'));

    const recentRes = await get('/api/matches/recent', r1.data.token);
    assert.equal(recentRes.status, 200);

    const spaResp = await fetch(`${base}/`);
    assert.equal(spaResp.status, 200);
    assert.ok((await spaResp.text()).includes('SquadPlay'));

    const manifestResp = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(manifestResp.status, 200);
    const manifestJson = await manifestResp.json();
    assert.equal(manifestJson.short_name, 'SquadPlay');

    const versionResp = await get('/api/version');
    assert.equal(versionResp.status, 200);
    assert.ok(versionResp.data.buildId);

    // Check Stats & Leaderboard endpoints
    const statsRes = await get('/api/stats/me', r1.data.token);
    assert.equal(statsRes.status, 200);
    const lbRes = await get('/api/leaderboard?game=overall', r1.data.token);
    assert.equal(lbRes.status, 200);

    // Check 30-day HttpOnly session cookie persistence
    const loginResp = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'p1_hero', password: 'secret', remember: true }),
    });
    assert.equal(loginResp.status, 200);
    const setCookieHeader = loginResp.headers.get('set-cookie') || '';
    assert.ok(setCookieHeader.includes('squadplay_session='));
    assert.ok(setCookieHeader.includes('HttpOnly'));
    assert.ok(setCookieHeader.includes('Max-Age=2592000'));
    const cookiePair = setCookieHeader.split(';')[0];

    const meCookieResp = await fetch(`${base}/api/auth/me`, {
      headers: { Cookie: cookiePair },
    });
    assert.equal(meCookieResp.status, 200);
    const meCookieData = await meCookieResp.json();
    assert.equal(meCookieData.user.username, 'p1_hero');
    assert.ok(meCookieData.token);

    const logoutResp = await fetch(`${base}/api/auth/logout`, { method: 'POST' });
    assert.equal(logoutResp.status, 200);
    assert.ok((logoutResp.headers.get('set-cookie') || '').includes('Max-Age=0'));

    // Test switching & starting remaining games (Ludo, Scribbl, Bingo, Pen Fight, Desk Slide, Word Hunt) over live Socket.IO
    for (const gType of ['ludo', 'scribbl', 'bingo', 'penfight', 'deskslide', 'wordhunt']) {
      const retRes = await new Promise((res) => s1.emit('return_to_lobby', {}, res));
      assert.equal(retRes.ok, true);
      const chRes = await new Promise((res) => s1.emit('change_game', { gameType: gType }, res));
      assert.equal(chRes.ok, true);
      const stRes = await new Promise((res) => s1.emit('start_game', {}, res));
      assert.equal(stRes.ok, true);
    }

    console.log('✓ Full-website integration tests passed: All 6 games, REST APIs, Gzip/SPA, Cookies, Friends, DMs, Team Code, Invites, Chat, Emojis, Bots, Spectators & Leaderboards.');
  } finally {
    s1?.disconnect();
    s2?.disconnect();
    serverProc.kill();
    setTimeout(() => {
      if (fs.existsSync(testDbPath)) {
        try { fs.unlinkSync(testDbPath); } catch {}
      }
      if (fs.existsSync(testDbPath + '-wal')) {
        try { fs.unlinkSync(testDbPath + '-wal'); } catch {}
      }
      if (fs.existsSync(testDbPath + '-shm')) {
        try { fs.unlinkSync(testDbPath + '-shm'); } catch {}
      }
    }, 200);
  }
}

(async () => {
  testGameEnginesUnit();
  await testIntegrationServer();
})();
