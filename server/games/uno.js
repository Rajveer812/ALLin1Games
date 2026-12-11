const { shuffle } = require('../fairness');

const COLORS = ['red', 'yellow', 'green', 'blue'];
const VALUES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];

function buildDeck() {
  const deck = [];
  let idCounter = 1;
  for (const color of COLORS) {
    for (const value of VALUES) {
      deck.push({ id: `c${idCounter++}`, color, value });
      if (value !== '0') {
        deck.push({ id: `c${idCounter++}`, color, value });
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `c${idCounter++}`, color: 'wild', value: 'wild' });
    deck.push({ id: `c${idCounter++}`, color: 'wild', value: 'wild4' });
  }
  return shuffle(deck);
}

class UnoGame {
  constructor(players, ledger, options = {}) {
    if (players.length < 2 || players.length > 8) {
      throw new Error('UNO requires 2 to 8 players');
    }
    this.ledger = ledger;
    this.options = options;
    this.turnTimeSec = Number(options.turnTimeSec) || 0;
    this.deck = buildDeck();
    this.discardPile = [];
    this.direction = 1;
    this.turnIndex = 0;
    this.phase = 'playing';
    this.winnerId = null;
    this.drewThisTurn = false;
    this.unoCalled = new Set();
    this.unoVulnerableUserId = null;

    this.players = players.map((p) => ({
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      isBot: Boolean(p.isBot),
      hand: [],
    }));

    for (let r = 0; r < 7; r++) {
      for (const player of this.players) {
        player.hand.push(this.drawOneFromDeck());
      }
    }

    let starter = this.drawOneFromDeck();
    while (starter.color === 'wild') {
      this.deck.unshift(starter);
      this.deck = shuffle(this.deck);
      starter = this.drawOneFromDeck();
    }
    this.discardPile.push(starter);
    this.activeColor = starter.color;
    this.lastEvent = `UNO started! Top card is ${starter.color.toUpperCase()} ${starter.value.toUpperCase()}.`;
    this.turnEndsAt = this.turnTimeSec > 0 ? Date.now() + this.turnTimeSec * 1000 : null;

    this.ledger.record('deck_dealt', {
      playerCount: this.players.length,
      starterCard: { color: starter.color, value: starter.value },
    });
  }

  refreshTurnClock() {
    this.turnEndsAt =
      this.phase !== 'finished' && this.turnTimeSec > 0
        ? Date.now() + this.turnTimeSec * 1000
        : null;
  }

  drawOneFromDeck() {
    if (this.deck.length === 0) {
      if (this.discardPile.length <= 1) {
        const fresh = buildDeck();
        this.deck.push(...fresh);
      } else {
        const top = this.discardPile.pop();
        const recycled = shuffle(this.discardPile);
        this.discardPile = [top];
        this.deck.push(...recycled);
        this.ledger.record('deck_reshuffled', { count: recycled.length });
      }
    }
    return this.deck.pop();
  }

  getTopCard() {
    return this.discardPile[this.discardPile.length - 1];
  }

  getCurrentPlayer() {
    return this.players[this.turnIndex];
  }

  nextIndex(steps = 1) {
    const n = this.players.length;
    return ((this.turnIndex + this.direction * steps) % n + n) % n;
  }

  isCardPlayable(card) {
    const top = this.getTopCard();
    if (card.color === 'wild') return true;
    if (card.color === this.activeColor) return true;
    if (card.value === top.value) return true;
    return false;
  }

  advanceTurn(steps = 1) {
    this.drewThisTurn = false;
    this.turnIndex = this.nextIndex(steps);
    this.refreshTurnClock();
  }

  pickBotAction(botUserId) {
    if (this.phase !== 'playing') return null;
    const current = this.getCurrentPlayer();
    if (!current || current.userId !== botUserId) return null;

    if (current.hand.length === 2 && !this.unoCalled.has(botUserId)) {
      const hasPlayable = current.hand.some((c) => this.isCardPlayable(c));
      if (hasPlayable) {
        this.unoCalled.add(botUserId);
      }
    }

    const playable = current.hand.filter((c) => this.isCardPlayable(c));
    if (playable.length > 0) {
      // Prefer colored cards over wilds
      const colored = playable.filter((c) => c.color !== 'wild');
      const pick = colored.length > 0 ? colored[0] : playable[0];

      let chosenColor = undefined;
      if (pick.color === 'wild') {
        const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
        for (const c of current.hand) {
          if (c.id !== pick.id && counts[c.color] !== undefined) counts[c.color] += 1;
        }
        chosenColor = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
      }

      return {
        action: 'play_card',
        payload: { cardId: pick.id, chosenColor },
      };
    }

    if (this.drewThisTurn) {
      return { action: 'pass_turn', payload: {} };
    }
    return { action: 'draw_card', payload: {} };
  }

  handleTurnTimeout() {
    if (this.phase !== 'playing') return false;
    const current = this.getCurrentPlayer();
    if (!current) return false;

    if (this.drewThisTurn) {
      this.handleAction(current.userId, 'pass_turn');
      this.lastEvent = `⏱️ Turn timer expired for ${current.displayName} — passed.`;
      return true;
    }

    const drawRes = this.handleAction(current.userId, 'draw_card');
    if (drawRes.ok && this.drewThisTurn) {
      this.handleAction(current.userId, 'pass_turn');
    }
    this.lastEvent = `⏱️ Turn timer expired for ${current.displayName} — auto-drew & passed!`;
    return true;
  }

  handleAction(userId, action, payload = {}) {
    if (this.phase === 'finished') {
      return { ok: false, error: 'Game is already finished' };
    }

    if (action === 'call_uno') {
      const me = this.players.find((p) => p.userId === userId);
      if (!me) return { ok: false, error: 'Player not found' };
      if (me.hand.length > 2) {
        return { ok: false, error: 'You can only call UNO when you have 1 or 2 cards!' };
      }
      this.unoCalled.add(userId);
      if (this.unoVulnerableUserId === userId) {
        this.unoVulnerableUserId = null;
      }
      this.lastEvent = `${me.displayName} shouted UNO! 🔥`;
      this.ledger.record('uno_called', { userId });
      return { ok: true };
    }

    if (action === 'catch_uno') {
      if (!this.unoVulnerableUserId) {
        return { ok: false, error: 'Nobody forgot to call UNO right now' };
      }
      if (this.unoVulnerableUserId === userId) {
        return { ok: false, error: 'You cannot catch yourself!' };
      }
      const target = this.players.find((p) => p.userId === this.unoVulnerableUserId);
      const catcher = this.players.find((p) => p.userId === userId);
      if (!target || target.hand.length !== 1) {
        this.unoVulnerableUserId = null;
        return { ok: false, error: 'Too late!' };
      }
      target.hand.push(this.drawOneFromDeck(), this.drawOneFromDeck());
      this.unoVulnerableUserId = null;
      this.lastEvent = `${catcher.displayName} caught ${target.displayName} without UNO! +2 penalty cards!`;
      this.ledger.record('uno_caught', { catcherId: userId, targetId: target.userId });
      return { ok: true };
    }

    const current = this.getCurrentPlayer();
    if (current.userId !== userId) {
      return { ok: false, error: 'Not your turn' };
    }

    if (action === 'draw_card') {
      if (this.drewThisTurn) {
        return { ok: false, error: 'You already drew a card this turn' };
      }
      const drawn = this.drawOneFromDeck();
      current.hand.push(drawn);
      this.unoCalled.delete(current.userId);
      if (this.unoVulnerableUserId === current.userId) {
        this.unoVulnerableUserId = null;
      }
      this.ledger.record('draw_card', { userId });

      if (this.isCardPlayable(drawn)) {
        this.drewThisTurn = true;
        this.lastEvent = `${current.displayName} drew a card and can play it or pass.`;
        return { ok: true, canPlayDrawn: true };
      }

      this.lastEvent = `${current.displayName} drew a card and passed.`;
      this.advanceTurn(1);
      return { ok: true, canPlayDrawn: false };
    }

    if (action === 'pass_turn') {
      if (!this.drewThisTurn) {
        return { ok: false, error: 'Draw a card before passing' };
      }
      this.lastEvent = `${current.displayName} passed their turn.`;
      this.advanceTurn(1);
      return { ok: true };
    }

    if (action === 'play_card') {
      const { cardId, chosenColor } = payload;
      const idx = current.hand.findIndex((c) => c.id === cardId);
      if (idx === -1) {
        return { ok: false, error: 'Card not in your hand' };
      }
      const card = current.hand[idx];
      if (!this.isCardPlayable(card)) {
        return { ok: false, error: 'That card cannot be played on the current pile' };
      }

      let nextColor = card.color;
      if (card.color === 'wild') {
        if (!COLORS.includes(chosenColor)) {
          return { ok: false, error: 'Choose a valid color (red, yellow, green, blue)' };
        }
        nextColor = chosenColor;
      }

      current.hand.splice(idx, 1);
      this.discardPile.push(card);
      this.activeColor = nextColor;
      this.unoVulnerableUserId = null;

      this.ledger.record('play_card', {
        userId,
        card: { color: card.color, value: card.value },
        chosenColor: nextColor,
      });

      if (current.hand.length === 0) {
        this.phase = 'finished';
        this.winnerId = current.userId;
        this.turnEndsAt = null;
        this.lastEvent = `${current.displayName} played their final card and WON UNO! 🎉`;
        this.ledger.reveal();
        return { ok: true, won: true };
      }

      if (current.hand.length === 1 && !this.unoCalled.has(current.userId)) {
        this.unoVulnerableUserId = current.userId;
      } else if (current.hand.length !== 1) {
        this.unoCalled.delete(current.userId);
      }

      let steps = 1;
      let extraNote = '';

      if (card.value === 'reverse') {
        if (this.players.length === 2) {
          steps = 2;
          extraNote = ' (Reverse skips opponent!)';
        } else {
          this.direction *= -1;
          extraNote = ' (Direction reversed!)';
        }
      } else if (card.value === 'skip') {
        const skipped = this.players[this.nextIndex(1)];
        steps = 2;
        extraNote = ` (${skipped.displayName} skipped!)`;
      } else if (card.value === 'draw2') {
        const victim = this.players[this.nextIndex(1)];
        victim.hand.push(this.drawOneFromDeck(), this.drawOneFromDeck());
        this.unoCalled.delete(victim.userId);
        steps = 2;
        extraNote = ` (${victim.displayName} draws 2!)`;
      } else if (card.value === 'wild4') {
        const victim = this.players[this.nextIndex(1)];
        for (let k = 0; k < 4; k++) victim.hand.push(this.drawOneFromDeck());
        this.unoCalled.delete(victim.userId);
        steps = 2;
        extraNote = ` (${victim.displayName} draws 4, color → ${nextColor.toUpperCase()}!)`;
      } else if (card.value === 'wild') {
        extraNote = ` (Color → ${nextColor.toUpperCase()})`;
      }

      this.lastEvent = `${current.displayName} played ${card.color === 'wild' ? card.value.toUpperCase() : `${card.color.toUpperCase()} ${card.value.toUpperCase()}`}${extraNote}`;
      this.advanceTurn(steps);
      return { ok: true };
    }

    return { ok: false, error: 'Unknown action' };
  }

  getStateForPlayer(userId) {
    const current = this.getCurrentPlayer();
    const me = this.players.find((p) => p.userId === userId);
    const topCard = this.getTopCard();

    return {
      gameType: 'uno',
      phase: this.phase,
      turnUserId: current ? current.userId : null,
      turnEndsAt: this.turnEndsAt,
      turnTimeSec: this.turnTimeSec,
      direction: this.direction,
      activeColor: this.activeColor,
      topCard,
      deckCount: this.deck.length,
      drewThisTurn: current && current.userId === userId ? this.drewThisTurn : false,
      unoVulnerableUserId: this.unoVulnerableUserId,
      unoCalledUserIds: Array.from(this.unoCalled),
      lastEvent: this.lastEvent,
      winnerId: this.winnerId,
      myHand: me
        ? me.hand.map((c) => ({
            ...c,
            playable:
              this.phase === 'playing' &&
              current &&
              current.userId === userId &&
              this.isCardPlayable(c),
          }))
        : [],
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        isBot: p.isBot,
        cardCount: p.hand.length,
        saidUno: this.unoCalled.has(p.userId),
      })),
      fairness: this.ledger.getSummary(),
    };
  }
}

module.exports = { UnoGame };
