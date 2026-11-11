// Profiles, search, follow/unfollow, notifications.
const express = require('express');
const { q, one, now } = require('../db');
const { wrap, fail, requireAuth, userShape, USER_COLS, notify, clean } = require('../util');

const router = express.Router();
router.use(requireAuth);

const LIST_SQL = `
  SELECT u.id, u.username, u.display_name, u.avatar_media, u.accent, u.bio,
    EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = u.id) AS following
  FROM users u`;
const listShape = (r, me) => ({ ...userShape(r), bio: r.bio, following: r.following, isMe: r.id === me });

router.get('/users/search', wrap(async (req, res) => {
  const term = clean(req.query.q, 40).replace(/^@/, '');
  if (!term) return res.json([]);
  const like = '%' + term.replace(/[\\%_]/g, '\\$&') + '%';
  const rows = await q(
    `${LIST_SQL} WHERE NOT u.is_system AND (u.username ILIKE $2 OR u.display_name ILIKE $2)
     ORDER BY (LOWER(u.username) = LOWER($3)) DESC, u.username LIMIT 30`,
    [req.user.id, like, term]
  );
  res.json(rows.map((r) => listShape(r, req.user.id)));
}));

// People you don't follow yet, most-followed first.
router.get('/users/suggested', wrap(async (req, res) => {
  const rows = await q(
    `${LIST_SQL} WHERE NOT u.is_system AND u.id <> $1
       AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = u.id)
     ORDER BY (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) DESC, u.created_at DESC LIMIT 12`,
    [req.user.id]
  );
  res.json(rows.map((r) => listShape(r, req.user.id)));
}));

router.get('/users/:username', wrap(async (req, res) => {
  const u = await one(
    `SELECT u.*,
       (SELECT COUNT(*)::int FROM follows WHERE following_id = u.id) AS followers,
       (SELECT COUNT(*)::int FROM follows WHERE follower_id = u.id) AS following_count,
       (SELECT COUNT(*)::int FROM posts WHERE author_id = u.id) AS post_count,
       EXISTS (SELECT 1 FROM follows WHERE follower_id = $2 AND following_id = u.id) AS following,
       EXISTS (SELECT 1 FROM follows WHERE follower_id = u.id AND following_id = $2) AS follows_me
     FROM users u WHERE LOWER(u.username) = LOWER($1)`,
    [req.params.username, req.user.id]
  );
  if (!u) fail(404, 'No account with that username');
  res.json({
    ...userShape(u),
    bio: u.bio,
    isSystem: u.is_system,
    isMe: u.id === req.user.id,
    followers: u.followers,
    followingCount: u.following_count,
    postCount: u.post_count,
    following: u.following,
    followsMe: u.follows_me,
    lastSeen: u.last_seen,
    createdAt: u.created_at
  });
}));

router.get('/users/:id/followers', wrap(async (req, res) => {
  const rows = await q(
    `${LIST_SQL} JOIN follows x ON x.follower_id = u.id WHERE x.following_id = $2 ORDER BY x.created_at DESC LIMIT 200`,
    [req.user.id, req.params.id]
  );
  res.json(rows.map((r) => listShape(r, req.user.id)));
}));

router.get('/users/:id/following', wrap(async (req, res) => {
  const rows = await q(
    `${LIST_SQL} JOIN follows x ON x.following_id = u.id WHERE x.follower_id = $2 ORDER BY x.created_at DESC LIMIT 200`,
    [req.user.id, req.params.id]
  );
  res.json(rows.map((r) => listShape(r, req.user.id)));
}));

router.post('/users/:id/follow', wrap(async (req, res) => {
  if (req.params.id === req.user.id) fail(400, 'You cannot follow yourself');
  const target = await one(`SELECT id FROM users WHERE id = $1 AND NOT is_system`, [req.params.id]);
  if (!target) fail(404, 'Account not found');
  const added = await q(
    `INSERT INTO follows (follower_id, following_id, created_at) VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING RETURNING follower_id`,
    [req.user.id, target.id, now()]
  );
  if (added.length) await notify({ userId: target.id, actorId: req.user.id, type: 'follow' });
  res.json({ following: true });
}));

router.delete('/users/:id/follow', wrap(async (req, res) => {
  await q(`DELETE FROM follows WHERE follower_id = $1 AND following_id = $2`, [req.user.id, req.params.id]);
  res.json({ following: false });
}));

// ---------- notifications ----------
router.get('/notifications', wrap(async (req, res) => {
  const rows = await q(
    `SELECT n.*, ${USER_COLS('u', 'a_')}, p.media_id AS post_media, p.media_type AS post_media_type
     FROM notifications n JOIN users u ON u.id = n.actor_id LEFT JOIN posts p ON p.id = n.post_id
     WHERE n.user_id = $1 ORDER BY n.created_at DESC LIMIT 60`,
    [req.user.id]
  );
  res.json(rows.map((r) => ({
    id: r.id,
    type: r.type,
    actor: userShape(r, 'a_'),
    postId: r.post_id,
    postThumb: r.post_media_type === 'image' ? `/media/${r.post_media}` : null,
    chatId: r.chat_id,
    preview: r.preview,
    read: r.is_read,
    createdAt: r.created_at
  })));
}));

router.get('/notifications/unread', wrap(async (req, res) => {
  const row = await one(`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND NOT is_read`, [req.user.id]);
  res.json({ count: row.n });
}));

router.post('/notifications/read', wrap(async (req, res) => {
  await q(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND NOT is_read`, [req.user.id]);
  res.json({ ok: true });
}));

module.exports = router;
