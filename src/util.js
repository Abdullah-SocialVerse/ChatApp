// Shared helpers: login check, file uploads, response shapes, notifications.
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { q, one, newId, now, state } = require('./db');
const realtime = require('./realtime');

// Wraps an async route so a thrown error becomes a JSON error response.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

function signToken(user) {
  return jwt.sign({ id: user.id }, state.jwtSecret, { expiresIn: '30d' });
}

function verifyToken(token) {
  try {
    return jwt.verify(token, state.jwtSecret);
  } catch (e) {
    return null;
  }
}

const requireAuth = wrap(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const decoded = token && verifyToken(token);
  if (!decoded) fail(401, 'Please log in again');
  const user = await one(`SELECT id, username FROM users WHERE id = $1 AND NOT is_system`, [decoded.id]);
  if (!user) fail(401, 'Please log in again');
  req.user = user;
  next();
});

// Simple per-IP limiter for login and sign-up attempts.
function rateLimit(max, windowMs) {
  const hits = new Map();
  setInterval(() => hits.clear(), windowMs).unref();
  return (req, res, next) => {
    const count = (hits.get(req.ip) || 0) + 1;
    hits.set(req.ip, count);
    if (count > max) return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
    next();
  };
}

// ---------- uploads ----------
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_VIDEO = 40 * 1024 * 1024;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_VIDEO, files: 1 } });

async function saveMedia(file, ownerId, { allowVideo = true } = {}) {
  if (!file) return null;
  const isImage = IMAGE_TYPES.includes(file.mimetype);
  const isVideo = VIDEO_TYPES.includes(file.mimetype);
  if (!isImage && !(isVideo && allowVideo)) {
    fail(400, allowVideo ? 'Use a JPG, PNG, GIF or WebP image, or an MP4 or WebM video' : 'Use a JPG, PNG, GIF or WebP image');
  }
  if (isImage && file.size > MAX_IMAGE) fail(400, 'Images can be up to 10 MB');
  const id = newId();
  await q(`INSERT INTO media (id, owner_id, mime, size, data, created_at) VALUES ($1, $2, $3, $4, $5, $6)`, [
    id, ownerId, file.mimetype, file.size, file.buffer, now()
  ]);
  return { id, type: isImage ? 'image' : 'video' };
}

const mediaUrl = (id) => (id ? `/media/${id}` : null);

// ---------- response shapes ----------
// Builds a user object from a row whose user columns carry an optional prefix.
function userShape(row, prefix = '') {
  if (!row || !row[prefix + 'id']) return null;
  return {
    id: row[prefix + 'id'],
    username: row[prefix + 'username'],
    displayName: row[prefix + 'display_name'],
    avatar: mediaUrl(row[prefix + 'avatar_media']),
    accent: row[prefix + 'accent'],
    online: realtime.isOnline(row[prefix + 'id'])
  };
}

const USER_COLS = (alias, prefix) =>
  ['id', 'username', 'display_name', 'avatar_media', 'accent'].map((c) => `${alias}.${c} AS ${prefix}${c}`).join(', ');

// ---------- notifications ----------
async function notify({ userId, actorId, type, postId = null, chatId = null, preview = '' }) {
  if (userId === actorId) return;
  const id = newId();
  await q(
    `INSERT INTO notifications (id, user_id, actor_id, type, post_id, chat_id, preview, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, userId, actorId, type, postId, chatId, String(preview).slice(0, 140), now()]
  );
  realtime.toUsers([userId], 'notification:new', { id, type });
}

const clean = (value, max) => String(value == null ? '' : value).replace(/\u0000/g, '').trim().slice(0, max);

module.exports = {
  wrap, fail, HttpError, signToken, verifyToken, requireAuth, rateLimit,
  upload, saveMedia, mediaUrl, userShape, USER_COLS, notify, clean
};
