// Sign-up, login, and "my account" settings.
const express = require('express');
const bcrypt = require('bcryptjs');
const { q, one, newId, now, state } = require('../db');
const { wrap, fail, signToken, requireAuth, rateLimit, upload, saveMedia, mediaUrl, clean } = require('../util');

const router = express.Router();
const limiter = rateLimit(20, 60 * 1000);
const ACCENTS = ['#ff4d8d', '#ff8a3d', '#ffc233', '#2ed3a0', '#27b8ff', '#7c5cff', '#e04dff'];

function meShape(u) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    email: u.email,
    bio: u.bio,
    avatar: mediaUrl(u.avatar_media),
    accent: u.accent,
    createdAt: u.created_at
  };
}

router.post('/auth/register', limiter, wrap(async (req, res) => {
  const username = clean(req.body.username, 40);
  const password = String(req.body.password || '');
  const displayName = clean(req.body.displayName, 40) || username;
  const email = clean(req.body.email, 120).toLowerCase();

  if (!/^[a-zA-Z0-9_.]{3,20}$/.test(username)) {
    fail(400, 'Username must be 3–20 characters: letters, numbers, dots or underscores');
  }
  if (password.length < 8) fail(400, 'Password must be at least 8 characters');
  if (password.length > 200) fail(400, 'Password is too long');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'That email address does not look right');
  if (await one(`SELECT 1 FROM users WHERE LOWER(username) = LOWER($1)`, [username])) {
    fail(409, 'That username is taken');
  }

  const user = {
    id: newId(),
    username,
    display_name: displayName,
    email,
    password_hash: await bcrypt.hash(password, 10),
    bio: '',
    avatar_media: null,
    accent: ACCENTS[Math.floor(Math.random() * ACCENTS.length)],
    created_at: now()
  };
  try {
    await q(
      `INSERT INTO users (id, username, display_name, email, password_hash, accent, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [user.id, user.username, user.display_name, user.email, user.password_hash, user.accent, user.created_at]
    );
  } catch (e) {
    if (e.code === '23505') fail(409, 'That username is taken');
    throw e;
  }
  // Everyone starts in the Hellohub News channel so the app is never empty.
  await q(
    `INSERT INTO chat_members (chat_id, user_id, role, joined_at, last_read_at) VALUES ($1, $2, 'member', $3, 0)
     ON CONFLICT DO NOTHING`,
    [state.welcomeChannelId, user.id, now()]
  );
  res.status(201).json({ token: signToken(user), user: meShape(user) });
}));

router.post('/auth/login', limiter, wrap(async (req, res) => {
  const username = clean(req.body.username, 120);
  const password = String(req.body.password || '');
  if (!username || !password) fail(400, 'Enter your username and password');
  const user = await one(
    `SELECT * FROM users WHERE NOT is_system AND (LOWER(username) = LOWER($1) OR (email <> '' AND email = LOWER($1)))
     ORDER BY (LOWER(username) = LOWER($1)) DESC LIMIT 1`,
    [username]
  );
  const ok = user && user.password_hash && (await bcrypt.compare(password, user.password_hash));
  if (!ok) fail(401, 'Wrong username or password');
  res.json({ token: signToken(user), user: meShape(user) });
}));

router.get('/me', requireAuth, wrap(async (req, res) => {
  res.json(meShape(await one(`SELECT * FROM users WHERE id = $1`, [req.user.id])));
}));

router.patch('/me', requireAuth, wrap(async (req, res) => {
  const current = await one(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
  const displayName = req.body.displayName !== undefined ? clean(req.body.displayName, 40) : current.display_name;
  const bio = req.body.bio !== undefined ? clean(req.body.bio, 160) : current.bio;
  const accent = req.body.accent !== undefined ? String(req.body.accent) : current.accent;
  if (!displayName) fail(400, 'Name cannot be empty');
  if (!/^#[0-9a-fA-F]{6}$/.test(accent)) fail(400, 'Pick one of the colours');
  const user = await one(
    `UPDATE users SET display_name = $1, bio = $2, accent = $3 WHERE id = $4 RETURNING *`,
    [displayName, bio, accent, req.user.id]
  );
  res.json(meShape(user));
}));

router.post('/me/avatar', requireAuth, upload.single('media'), wrap(async (req, res) => {
  if (!req.file) fail(400, 'Choose a photo');
  const media = await saveMedia(req.file, req.user.id, { allowVideo: false });
  const old = await one(`SELECT avatar_media FROM users WHERE id = $1`, [req.user.id]);
  const user = await one(`UPDATE users SET avatar_media = $1 WHERE id = $2 RETURNING *`, [media.id, req.user.id]);
  if (old && old.avatar_media) await q(`DELETE FROM media WHERE id = $1`, [old.avatar_media]);
  res.json(meShape(user));
}));

router.delete('/me/avatar', requireAuth, wrap(async (req, res) => {
  const old = await one(`SELECT avatar_media FROM users WHERE id = $1`, [req.user.id]);
  const user = await one(`UPDATE users SET avatar_media = NULL WHERE id = $1 RETURNING *`, [req.user.id]);
  if (old && old.avatar_media) await q(`DELETE FROM media WHERE id = $1`, [old.avatar_media]);
  res.json(meShape(user));
}));

router.post('/me/password', requireAuth, limiter, wrap(async (req, res) => {
  const current = String(req.body.currentPassword || '');
  const next = String(req.body.newPassword || '');
  if (next.length < 8 || next.length > 200) fail(400, 'New password must be at least 8 characters');
  const user = await one(`SELECT password_hash FROM users WHERE id = $1`, [req.user.id]);
  if (!(await bcrypt.compare(current, user.password_hash))) fail(400, 'Current password is wrong');
  await q(`UPDATE users SET password_hash = $1 WHERE id = $2`, [await bcrypt.hash(next, 10), req.user.id]);
  res.json({ ok: true });
}));

module.exports = router;
