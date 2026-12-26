const crypto = require('node:crypto');
const { stmts, sanitizeUser } = require('./db');

const TOKEN_SECRET =
  process.env.SQUADPLAY_SECRET ||
  crypto.createHash('sha256').update(__dirname + '|squadplay-dev-secret-2026').digest('hex');

if (!process.env.SQUADPLAY_SECRET && process.env.NODE_ENV === 'production') {
  console.warn(
    '[SquadPlay] Warning: SQUADPLAY_SECRET env var is not set in production. Set a strong secret for persistent session signing.'
  );
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const COOKIE_NAME = 'squadplay_session';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, originalHex] = String(storedHash).split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function signToken(userOrId) {
  const isObj = typeof userOrId === 'object' && userOrId !== null;
  const body = isObj
    ? {
        uid: userOrId.id,
        uname: userOrId.username,
        dname: userOrId.displayName,
        emoji: userOrId.avatarEmoji,
        color: userOrId.avatarColor,
        exp: Date.now() + TOKEN_TTL_MS,
      }
    : { uid: userOrId, exp: Date.now() + TOKEN_TTL_MS };

  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function isHttpsRequest(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setAuthCookie(req, res, token, persistent = true) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (persistent) {
    parts.push(`Max-Age=${Math.floor(TOKEN_TTL_MS / 1000)}`);
  }
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAuthCookie(req, res) {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7);
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || null;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    let row = stmts.findUserById.get(parsed.uid);

    if (row && parsed.uname && row.username.toLowerCase() !== String(parsed.uname).toLowerCase()) {
      row = stmts.findUserByUsername.get(parsed.uname) || null;
    }

    // If ephemeral host wiped SQLite DB, seamlessly restore profile from verified signed cookie
    if (!row && parsed.uname) {
      const existingByName = stmts.findUserByUsername.get(parsed.uname);
      if (existingByName) {
        row = existingByName;
      } else {
        const now = Date.now();
        const info = stmts.createUser.run(
          String(parsed.uname).slice(0, 20),
          String(parsed.dname || parsed.uname).slice(0, 24),
          hashPassword(crypto.randomBytes(16).toString('hex')),
          String(parsed.emoji || '🎮').slice(0, 4),
          String(parsed.color || '#6366f1').slice(0, 16),
          now,
          now
        );
        row = stmts.findUserById.get(info.lastInsertRowid);
      }
    }

    return sanitizeUser(row);
  } catch {
    return null;
  }
}

function authMiddleware(req, res, next) {
  const token = extractToken(req);
  const user = verifyToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  req.user = user;
  req.authToken = token;
  return next();
}

module.exports = {
  COOKIE_NAME,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  parseCookies,
  setAuthCookie,
  clearAuthCookie,
  authMiddleware,
};
