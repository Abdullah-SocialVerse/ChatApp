// Feed, posts, likes, saves, comments, hashtags, stories.
const express = require('express');
const { q, one, newId, now } = require('../db');
const { wrap, fail, requireAuth, upload, saveMedia, mediaUrl, userShape, USER_COLS, notify, clean } = require('../util');

const router = express.Router();
router.use(requireAuth);

const POST_SQL = `
  SELECT p.id, p.caption, p.media_id, p.media_type, p.created_at, ${USER_COLS('u', 'a_')},
    (SELECT COUNT(*)::int FROM post_likes WHERE post_id = p.id) AS like_count,
    (SELECT COUNT(*)::int FROM comments WHERE post_id = p.id) AS comment_count,
    EXISTS (SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = $1) AS liked,
    EXISTS (SELECT 1 FROM post_saves WHERE post_id = p.id AND user_id = $1) AS saved
  FROM posts p JOIN users u ON u.id = p.author_id`;

const postShape = (r, me) => ({
  id: r.id,
  author: userShape(r, 'a_'),
  caption: r.caption,
  media: mediaUrl(r.media_id),
  mediaType: r.media_type,
  createdAt: r.created_at,
  likeCount: r.like_count,
  commentCount: r.comment_count,
  liked: r.liked,
  saved: r.saved,
  mine: r.a_id === me
});

// "before" is a timestamp used to load older posts as you scroll.
function page(req) {
  const before = Number(req.query.before);
  return Number.isFinite(before) && before > 0 ? before : Number.MAX_SAFE_INTEGER;
}
const send = (res, rows, me) => res.json(rows.map((r) => postShape(r, me)));

// Home feed: your posts and posts from people you follow.
router.get('/posts/feed', wrap(async (req, res) => {
  const rows = await q(
    `${POST_SQL} WHERE p.created_at < $2 AND (p.author_id = $1
       OR p.author_id IN (SELECT following_id FROM follows WHERE follower_id = $1))
     ORDER BY p.created_at DESC LIMIT 12`,
    [req.user.id, page(req)]
  );
  send(res, rows, req.user.id);
}));

// Explore: every post that has a photo or video, newest first.
router.get('/posts/explore', wrap(async (req, res) => {
  const rows = await q(
    `${POST_SQL} WHERE p.created_at < $2 AND p.media_id IS NOT NULL ORDER BY p.created_at DESC LIMIT 30`,
    [req.user.id, page(req)]
  );
  send(res, rows, req.user.id);
}));

// Clips: video posts only.
router.get('/posts/clips', wrap(async (req, res) => {
  const rows = await q(
    `${POST_SQL} WHERE p.created_at < $2 AND p.media_type = 'video' ORDER BY p.created_at DESC LIMIT 10`,
    [req.user.id, page(req)]
  );
  send(res, rows, req.user.id);
}));

router.get('/posts/saved', wrap(async (req, res) => {
  const rows = await q(
    `${POST_SQL} JOIN post_saves s ON s.post_id = p.id AND s.user_id = $1 ORDER BY s.created_at DESC LIMIT 100`,
    [req.user.id]
  );
  send(res, rows, req.user.id);
}));

router.get('/posts/tag/:tag', wrap(async (req, res) => {
  const rows = await q(
    `${POST_SQL} JOIN post_tags t ON t.post_id = p.id AND t.tag = $2 ORDER BY p.created_at DESC LIMIT 60`,
    [req.user.id, String(req.params.tag).toLowerCase()]
  );
  send(res, rows, req.user.id);
}));

router.get('/posts/by/:userId', wrap(async (req, res) => {
  const rows = await q(
    `${POST_SQL} WHERE p.author_id = $2 AND p.created_at < $3 ORDER BY p.created_at DESC LIMIT 60`,
    [req.user.id, req.params.userId, page(req)]
  );
  send(res, rows, req.user.id);
}));

// Hashtags used most in the last 7 days.
router.get('/tags/trending', wrap(async (req, res) => {
  const rows = await q(
    `SELECT t.tag, COUNT(*)::int AS count FROM post_tags t JOIN posts p ON p.id = t.post_id
     WHERE p.created_at > $1 GROUP BY t.tag ORDER BY count DESC, t.tag LIMIT 10`,
    [now() - 7 * 24 * 3600 * 1000]
  );
  res.json(rows);
}));

router.get('/posts/:id', wrap(async (req, res) => {
  const row = await one(`${POST_SQL} WHERE p.id = $2`, [req.user.id, req.params.id]);
  if (!row) fail(404, 'This post is no longer available');
  res.json(postShape(row, req.user.id));
}));

router.post('/posts', upload.single('media'), wrap(async (req, res) => {
  const caption = clean(req.body.caption, 2000);
  if (!caption && !req.file) fail(400, 'Write something or add a photo or video');
  const media = await saveMedia(req.file, req.user.id);
  const id = newId();
  await q(`INSERT INTO posts (id, author_id, caption, media_id, media_type, created_at) VALUES ($1, $2, $3, $4, $5, $6)`, [
    id, req.user.id, caption, media && media.id, media && media.type, now()
  ]);
  const tags = [...new Set((caption.match(/#[\p{L}\p{N}_]{1,40}/gu) || []).map((t) => t.slice(1).toLowerCase()))].slice(0, 20);
  for (const tag of tags) await q(`INSERT INTO post_tags (post_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [id, tag]);
  const row = await one(`${POST_SQL} WHERE p.id = $2`, [req.user.id, id]);
  res.status(201).json(postShape(row, req.user.id));
}));

router.delete('/posts/:id', wrap(async (req, res) => {
  const post = await one(`DELETE FROM posts WHERE id = $1 AND author_id = $2 RETURNING media_id`, [req.params.id, req.user.id]);
  if (!post) fail(404, 'Post not found');
  if (post.media_id) await q(`DELETE FROM media WHERE id = $1`, [post.media_id]);
  await q(`DELETE FROM notifications WHERE post_id = $1`, [req.params.id]);
  res.json({ ok: true });
}));

// Like and save are toggles: call once to turn on, again to turn off.
router.post('/posts/:id/like', wrap(async (req, res) => {
  const post = await one(`SELECT id, author_id, caption FROM posts WHERE id = $1`, [req.params.id]);
  if (!post) fail(404, 'Post not found');
  const removed = await q(`DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2 RETURNING post_id`, [post.id, req.user.id]);
  if (!removed.length) {
    await q(`INSERT INTO post_likes (post_id, user_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [post.id, req.user.id, now()]);
    const already = await one(
      `SELECT 1 FROM notifications WHERE user_id = $1 AND actor_id = $2 AND type = 'like' AND post_id = $3`,
      [post.author_id, req.user.id, post.id]
    );
    if (!already) await notify({ userId: post.author_id, actorId: req.user.id, type: 'like', postId: post.id, preview: post.caption });
  }
  const count = await one(`SELECT COUNT(*)::int AS n FROM post_likes WHERE post_id = $1`, [post.id]);
  res.json({ liked: !removed.length, likeCount: count.n });
}));

router.post('/posts/:id/save', wrap(async (req, res) => {
  const post = await one(`SELECT id FROM posts WHERE id = $1`, [req.params.id]);
  if (!post) fail(404, 'Post not found');
  const removed = await q(`DELETE FROM post_saves WHERE post_id = $1 AND user_id = $2 RETURNING post_id`, [post.id, req.user.id]);
  if (!removed.length) {
    await q(`INSERT INTO post_saves (post_id, user_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [post.id, req.user.id, now()]);
  }
  res.json({ saved: !removed.length });
}));

router.get('/posts/:id/likes', wrap(async (req, res) => {
  const rows = await q(
    `SELECT u.id, u.username, u.display_name, u.avatar_media, u.accent FROM post_likes l JOIN users u ON u.id = l.user_id
     WHERE l.post_id = $1 ORDER BY l.created_at DESC LIMIT 200`,
    [req.params.id]
  );
  res.json(rows.map((r) => userShape(r)));
}));

const commentShape = (r, me, postAuthor) => ({
  id: r.id,
  text: r.text,
  createdAt: r.created_at,
  author: userShape(r, 'a_'),
  canDelete: r.a_id === me || postAuthor === me
});

router.get('/posts/:id/comments', wrap(async (req, res) => {
  const post = await one(`SELECT author_id FROM posts WHERE id = $1`, [req.params.id]);
  if (!post) fail(404, 'Post not found');
  const rows = await q(
    `SELECT c.id, c.text, c.created_at, ${USER_COLS('u', 'a_')} FROM comments c JOIN users u ON u.id = c.author_id
     WHERE c.post_id = $1 ORDER BY c.created_at LIMIT 300`,
    [req.params.id]
  );
  res.json(rows.map((r) => commentShape(r, req.user.id, post.author_id)));
}));

router.post('/posts/:id/comments', wrap(async (req, res) => {
  const post = await one(`SELECT id, author_id FROM posts WHERE id = $1`, [req.params.id]);
  if (!post) fail(404, 'Post not found');
  const text = clean(req.body.text, 500);
  if (!text) fail(400, 'Write a comment first');
  const id = newId();
  await q(`INSERT INTO comments (id, post_id, author_id, text, created_at) VALUES ($1, $2, $3, $4, $5)`, [
    id, post.id, req.user.id, text, now()
  ]);
  await notify({ userId: post.author_id, actorId: req.user.id, type: 'comment', postId: post.id, preview: text });
  const row = await one(
    `SELECT c.id, c.text, c.created_at, ${USER_COLS('u', 'a_')} FROM comments c JOIN users u ON u.id = c.author_id WHERE c.id = $1`,
    [id]
  );
  res.status(201).json(commentShape(row, req.user.id, post.author_id));
}));

router.delete('/comments/:id', wrap(async (req, res) => {
  const removed = await q(
    `DELETE FROM comments c USING posts p WHERE c.id = $1 AND p.id = c.post_id AND (c.author_id = $2 OR p.author_id = $2)
     RETURNING c.id`,
    [req.params.id, req.user.id]
  );
  if (!removed.length) fail(404, 'Comment not found');
  res.json({ ok: true });
}));

// ---------- stories (vanish after 24 hours) ----------
router.get('/stories', wrap(async (req, res) => {
  const rows = await q(
    `SELECT s.id, s.media_id, s.media_type, s.caption, s.created_at, ${USER_COLS('u', 'a_')},
       EXISTS (SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.user_id = $1) AS seen,
       (SELECT COUNT(*)::int FROM story_views v WHERE v.story_id = s.id AND v.user_id <> s.user_id) AS views
     FROM stories s JOIN users u ON u.id = s.user_id
     WHERE s.expires_at > $2 AND (s.user_id = $1 OR s.user_id IN (SELECT following_id FROM follows WHERE follower_id = $1))
     ORDER BY s.created_at`,
    [req.user.id, now()]
  );
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.a_id)) groups.set(r.a_id, { user: userShape(r, 'a_'), isMe: r.a_id === req.user.id, items: [] });
    groups.get(r.a_id).items.push({
      id: r.id,
      media: mediaUrl(r.media_id),
      mediaType: r.media_type,
      caption: r.caption,
      createdAt: r.created_at,
      seen: r.seen,
      views: r.a_id === req.user.id ? r.views : undefined
    });
  }
  const list = [...groups.values()].map((g) => ({ ...g, allSeen: g.items.every((i) => i.seen) }));
  // Your own story first, then unseen, then seen.
  list.sort((a, b) => (b.isMe - a.isMe) || (a.allSeen - b.allSeen));
  res.json(list);
}));

router.post('/stories', upload.single('media'), wrap(async (req, res) => {
  if (!req.file) fail(400, 'Choose a photo or video for your story');
  const media = await saveMedia(req.file, req.user.id);
  const id = newId();
  const t = now();
  await q(
    `INSERT INTO stories (id, user_id, media_id, media_type, caption, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, req.user.id, media.id, media.type, clean(req.body.caption, 200), t, t + 24 * 3600 * 1000]
  );
  res.status(201).json({ id });
}));

router.post('/stories/:id/view', wrap(async (req, res) => {
  await q(
    `INSERT INTO story_views (story_id, user_id, viewed_at) SELECT id, $2, $3 FROM stories WHERE id = $1 ON CONFLICT DO NOTHING`,
    [req.params.id, req.user.id, now()]
  );
  res.json({ ok: true });
}));

router.get('/stories/:id/viewers', wrap(async (req, res) => {
  const story = await one(`SELECT user_id FROM stories WHERE id = $1`, [req.params.id]);
  if (!story || story.user_id !== req.user.id) fail(404, 'Story not found');
  const rows = await q(
    `SELECT u.id, u.username, u.display_name, u.avatar_media, u.accent FROM story_views v JOIN users u ON u.id = v.user_id
     WHERE v.story_id = $1 AND v.user_id <> $2 ORDER BY v.viewed_at DESC`,
    [req.params.id, req.user.id]
  );
  res.json(rows.map((r) => userShape(r)));
}));

router.delete('/stories/:id', wrap(async (req, res) => {
  const story = await one(`DELETE FROM stories WHERE id = $1 AND user_id = $2 RETURNING media_id`, [req.params.id, req.user.id]);
  if (!story) fail(404, 'Story not found');
  await q(`DELETE FROM media WHERE id = $1`, [story.media_id]);
  res.json({ ok: true });
}));

module.exports = router;
