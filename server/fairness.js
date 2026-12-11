const crypto = require('node:crypto');

function randomInt(min, maxExclusive) {
  return crypto.randomInt(min, maxExclusive);
}

function shuffle(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function generateRoomCode(length = 6) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return code;
}

class FairnessLedger {
  constructor(gameType, roomCode) {
    this.gameType = gameType;
    this.roomCode = roomCode;
    this.serverSeed = crypto.randomBytes(32).toString('hex');
    this.seedHash = crypto.createHash('sha256').update(this.serverSeed).digest('hex');
    this.events = [];
    this.revealed = false;
  }

  record(event, detail) {
    const seq = this.events.length + 1;
    const timestamp = Date.now();
    const payload = `${seq}|${event}|${JSON.stringify(detail)}|${timestamp}`;
    const proof = crypto
      .createHmac('sha256', this.serverSeed)
      .update(payload)
      .digest('hex')
      .slice(0, 16);

    const entry = { seq, event, detail, timestamp, proof };
    this.events.push(entry);
    // Keep at most last 200 events in memory for long games
    if (this.events.length > 200) {
      this.events.shift();
    }
    return entry;
  }

  reveal() {
    this.revealed = true;
    return this.getSummary();
  }

  getSummary() {
    return {
      gameType: this.gameType,
      roomCode: this.roomCode,
      seedHash: this.seedHash,
      serverSeed: this.revealed ? this.serverSeed : null,
      revealed: this.revealed,
      recentEvents: this.events.slice(-25),
      totalEvents: this.events.length,
    };
  }
}

module.exports = {
  randomInt,
  shuffle,
  generateRoomCode,
  FairnessLedger,
};
