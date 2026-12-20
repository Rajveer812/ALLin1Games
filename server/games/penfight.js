// Pen Fight — Classic School Desk Flick Physics Game (2 to 4 players)
// Server-authoritative 2D rigid-rod physics simulation using 3-node pen capsules.

const DESK_W = 800;
const DESK_H = 500;
const DESK_MARGIN = 22;
const PEN_HALF_LEN = 52;
const PEN_NODE_RADIUS = 11;

const PEN_THEMES = [
  { color: '#3b82f6', capColor: '#1d4ed8', name: 'Blue Gel' },
  { color: '#ef4444', capColor: '#b91c1c', name: 'Red Ballpoint' },
  { color: '#22c55e', capColor: '#15803d', name: 'Green Marker' },
  { color: '#eab308', capColor: '#a16207', name: 'Gold Highlighter' },
];

const SPAWN_POSITIONS = {
  2: [
    { x: 185, y: 250, angle: 0.15 },
    { x: 615, y: 250, angle: Math.PI - 0.15 },
  ],
  3: [
    { x: 190, y: 155, angle: 0.35 },
    { x: 610, y: 155, angle: Math.PI - 0.35 },
    { x: 400, y: 390, angle: -Math.PI / 2 },
  ],
  4: [
    { x: 185, y: 145, angle: 0.4 },
    { x: 615, y: 145, angle: Math.PI - 0.4 },
    { x: 615, y: 355, angle: Math.PI + 0.4 },
    { x: 185, y: 355, angle: -0.4 },
  ],
};

function getPenNodes(pen) {
  const cos = Math.cos(pen.angle);
  const sin = Math.sin(pen.angle);
  return [
    { rx: -PEN_HALF_LEN * 0.72 * cos, ry: -PEN_HALF_LEN * 0.72 * sin },
    { rx: 0, ry: 0 },
    { rx: PEN_HALF_LEN * 0.72 * cos, ry: PEN_HALF_LEN * 0.72 * sin },
  ];
}

class PenFightGame {
  constructor(players, ledger, options = {}) {
    if (players.length < 2 || players.length > 4) {
      throw new Error('Pen Fight requires 2 to 4 players');
    }
    this.ledger = ledger;
    this.options = options;
    this.turnTimeSec = Number(options.turnTimeSec) || 0;
    const spawns = SPAWN_POSITIONS[players.length];

    this.players = players.map((p, idx) => ({
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      isBot: Boolean(p.isBot),
      penColor: PEN_THEMES[idx].color,
      capColor: PEN_THEMES[idx].capColor,
      penName: PEN_THEMES[idx].name,
      x: spawns[idx].x,
      y: spawns[idx].y,
      angle: spawns[idx].angle,
      vx: 0,
      vy: 0,
      omega: 0,
      alive: true,
    }));

    this.turnIndex = 0;
    this.phase = 'aim'; // 'aim' | 'finished'
    this.winnerId = null;
    this.shotSeq = 0;
    this.lastShot = null;
    this.lastEvent = `${this.players[0].displayName}'s turn — drag back & flick your pen!`;
    this.turnEndsAt = this.turnTimeSec > 0 ? Date.now() + this.turnTimeSec * 1000 : null;

    this.ledger.record('match_start', {
      players: this.players.map((p) => ({ userId: p.userId, pen: p.penName, isBot: p.isBot })),
    });
  }

  refreshTurnClock() {
    this.turnEndsAt =
      this.phase !== 'finished' && this.turnTimeSec > 0
        ? Date.now() + this.turnTimeSec * 1000
        : null;
  }

  getCurrentPlayer() {
    return this.players[this.turnIndex];
  }

  isOnDesk(x, y) {
    return (
      x >= DESK_MARGIN &&
      x <= DESK_W - DESK_MARGIN &&
      y >= DESK_MARGIN &&
      y <= DESK_H - DESK_MARGIN
    );
  }

  simulatePhysics() {
    const frames = [];
    const maxSteps = 150;
    const inertia = 900; // rotational inertia proxy
    const restitution = 0.86;
    const knockedOff = [];

    for (let step = 0; step < maxSteps; step++) {
      // Integrate positions & apply desk friction
      for (const p of this.players) {
        if (!p.alive) continue;
        p.x += p.vx;
        p.y += p.vy;
        p.angle += p.omega;
        p.vx *= 0.955;
        p.vy *= 0.955;
        p.omega *= 0.945;

        if (!this.isOnDesk(p.x, p.y)) {
          p.alive = false;
          p.vx = 0;
          p.vy = 0;
          p.omega = 0;
          knockedOff.push(p.userId);
        }
      }

      // Resolve pen-to-pen collisions via 3-node rigid rod impulses
      for (let i = 0; i < this.players.length; i++) {
        const a = this.players[i];
        if (!a.alive) continue;
        const nodesA = getPenNodes(a);

        for (let j = i + 1; j < this.players.length; j++) {
          const b = this.players[j];
          if (!b.alive) continue;
          const nodesB = getPenNodes(b);

          let collided = false;
          for (const na of nodesA) {
            if (collided) break;
            for (const nb of nodesB) {
              const ax = a.x + na.rx;
              const ay = a.y + na.ry;
              const bx = b.x + nb.rx;
              const by = b.y + nb.ry;

              const dx = bx - ax;
              const dy = by - ay;
              const distSq = dx * dx + dy * dy;
              const minDist = PEN_NODE_RADIUS * 2;

              if (distSq < minDist * minDist && distSq > 0.0001) {
                const dist = Math.sqrt(distSq);
                const nx = dx / dist;
                const ny = dy / dist;

                // Separate overlap
                const overlap = (minDist - dist) * 0.55;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;

                // Velocity at contact points
                const vax = a.vx - a.omega * na.ry;
                const vay = a.vy + a.omega * na.rx;
                const vbx = b.vx - b.omega * nb.ry;
                const vby = b.vy + b.omega * nb.rx;

                const rvx = vbx - vax;
                const rvy = vby - vay;
                const velAlongNormal = rvx * nx + rvy * ny;

                if (velAlongNormal < 0) {
                  const raCrossN = na.rx * ny - na.ry * nx;
                  const rbCrossN = nb.rx * ny - nb.ry * nx;
                  const invMassSum =
                    2 + (raCrossN * raCrossN) / inertia + (rbCrossN * rbCrossN) / inertia;
                  const impulse = (-(1 + restitution) * velAlongNormal) / invMassSum;

                  const jx = impulse * nx;
                  const jy = impulse * ny;

                  a.vx -= jx;
                  a.vy -= jy;
                  a.omega -= (na.rx * jy - na.ry * jx) / inertia;

                  b.vx += jx;
                  b.vy += jy;
                  b.omega += (nb.rx * jy - nb.ry * jx) / inertia;
                }
                collided = true;
                break;
              }
            }
          }
        }
      }

      // Record every 2nd step as a smooth keyframe (~30fps keyframes interpolated on client)
      if (step % 2 === 0) {
        frames.push(
          this.players.map((p) => ({
            userId: p.userId,
            x: Math.round(p.x * 10) / 10,
            y: Math.round(p.y * 10) / 10,
            angle: Math.round(p.angle * 1000) / 1000,
            alive: p.alive,
          }))
        );
      }

      const moving = this.players.some(
        (p) =>
          p.alive &&
          (Math.abs(p.vx) > 0.14 || Math.abs(p.vy) > 0.14 || Math.abs(p.omega) > 0.005)
      );
      if (!moving) break;
    }

    // Always append exact final resting frame
    frames.push(
      this.players.map((p) => ({
        userId: p.userId,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        angle: Math.round(p.angle * 1000) / 1000,
        alive: p.alive,
      }))
    );

    return { frames, knockedOff };
  }

  pickBotAction(botUserId) {
    if (this.phase !== 'aim') return null;
    const current = this.getCurrentPlayer();
    if (!current || current.userId !== botUserId) return null;

    const targets = this.players.filter((p) => p.alive && p.userId !== botUserId);
    if (targets.length === 0) return null;

    // Pick closest alive opponent pen
    let closest = targets[0];
    let bestD = Infinity;
    for (const t of targets) {
      const d = Math.hypot(t.x - current.x, t.y - current.y);
      if (d < bestD) {
        bestD = d;
        closest = t;
      }
    }

    const angle = Math.atan2(closest.y - current.y, closest.x - current.x);
    const power = Math.min(0.95, Math.max(0.45, bestD / 360));
    return { action: 'flick', payload: { angle, power } };
  }

  handleTurnTimeout() {
    if (this.phase !== 'aim') return false;
    const current = this.getCurrentPlayer();
    const move = this.pickBotAction(current.userId);
    if (!move) return false;
    this.handleAction(current.userId, move.action, move.payload);
    this.lastEvent = `⏱️ Turn timer expired for ${current.displayName} — auto-flicked!`;
    return true;
  }

  handleAction(userId, action, payload = {}) {
    if (this.phase === 'finished') {
      return { ok: false, error: 'Game is already finished' };
    }
    const current = this.getCurrentPlayer();
    if (current.userId !== userId) {
      return { ok: false, error: 'Not your turn' };
    }

    if (action === 'flick') {
      const angle = Number(payload.angle);
      const rawPower = Number(payload.power);
      if (!Number.isFinite(angle) || !Number.isFinite(rawPower)) {
        return { ok: false, error: 'Invalid aim parameters' };
      }

      const power = Math.max(0.15, Math.min(1.0, rawPower));
      const speed = 7 + power * 21; // max ~28 px/tick
      current.vx = Math.cos(angle) * speed;
      current.vy = Math.sin(angle) * speed;
      // Subtle natural spin based on angle relative to pen orientation
      current.omega = Math.sin(angle - current.angle) * power * 0.16;

      const { frames, knockedOff } = this.simulatePhysics();
      this.shotSeq += 1;
      this.lastShot = {
        seq: this.shotSeq,
        shooterId: userId,
        shooterName: current.displayName,
        frames,
        knockedOff,
      };

      this.ledger.record('pen_flick', {
        userId,
        angle: Math.round(angle * 100) / 100,
        power: Math.round(power * 100) / 100,
        knockedOff,
      });

      const alivePlayers = this.players.filter((p) => p.alive);
      if (alivePlayers.length <= 1) {
        const survivor = alivePlayers[0] || current;
        this.phase = 'finished';
        this.winnerId = survivor.userId;
        this.turnEndsAt = null;
        this.lastEvent = `🏆 ${survivor.displayName} is the last pen on the desk and WON!`;
        this.ledger.reveal();
        return { ok: true, finished: true };
      }

      // Advance to next alive player
      let nextIdx = (this.turnIndex + 1) % this.players.length;
      while (!this.players[nextIdx].alive) {
        nextIdx = (nextIdx + 1) % this.players.length;
      }
      this.turnIndex = nextIdx;

      const knockedNames = knockedOff
        .map((id) => this.players.find((p) => p.userId === id)?.displayName)
        .filter(Boolean);
      const koNote =
        knockedNames.length > 0 ? `💥 ${knockedNames.join(', ')} knocked off the desk! ` : '';
      this.lastEvent = `${koNote}${this.getCurrentPlayer().displayName}'s turn!`;
      this.refreshTurnClock();
      return { ok: true, knockedOff };
    }

    return { ok: false, error: 'Unknown action' };
  }

  getStateForPlayer(_userId) {
    const current = this.getCurrentPlayer();
    return {
      gameType: 'penfight',
      phase: this.phase,
      deskWidth: DESK_W,
      deskHeight: DESK_H,
      deskMargin: DESK_MARGIN,
      turnUserId: current ? current.userId : null,
      turnEndsAt: this.turnEndsAt,
      turnTimeSec: this.turnTimeSec,
      lastShot: this.lastShot,
      lastEvent: this.lastEvent,
      winnerId: this.winnerId,
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        isBot: p.isBot,
        penColor: p.penColor,
        capColor: p.capColor,
        penName: p.penName,
        x: p.x,
        y: p.y,
        angle: p.angle,
        alive: p.alive,
      })),
      fairness: this.ledger.getSummary(),
    };
  }
}

module.exports = { PenFightGame };
