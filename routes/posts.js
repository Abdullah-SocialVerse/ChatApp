const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db, saveDB } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { generateId } = require('../utils/id');

const router = express.Router();
router.use(authenticateToken);

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, generateId() + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB per photo
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image files are allowed'));
    }
    cb(null, true);
  }
});

// Turn a raw post record into what the frontend actually needs,
// including whether the current viewer has liked it.
function formatPost(post, viewerId) {
  const author = db.users.find(u => u.id === post.authorId);
  const comments = db.comments
    .filter(c => c.postId === post.id)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(c => {
      const commentAuthor = db.users.find(u => u.id === c.authorId);
      return { ...c, authorUsername: commentAuthor ? commentAuthor.username : 'Unknown' };
    });

  return {
    id: post.id,
    authorId: post.authorId,
    authorUsername: author ? author.username : 'Unknown',
    imageUrl: `/uploads/${post.imageFilename}`,
    caption: post.caption,
    createdAt: post.createdAt,
    likeCount: post.likedBy.length,
    likedByMe: post.likedBy.includes(viewerId),
    comments
  };
}

// Feed = posts from people you follow, plus your own, newest first.
// (Deliberately not pushed over Socket.io — a feed you pull/refresh is
// simpler to reason about than one that reflows while you're reading it.)
router.get('/feed', (req, res) => {
  const followingIds = db.follows.filter(f => f.followerId === req.user.id).map(f => f.followingId);
  const visibleAuthorIds = new Set([req.user.id, ...followingIds]);

  const posts = db.posts
    .filter(p => visibleAuthorIds.has(p.authorId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(p => formatPost(p, req.user.id));

  res.json(posts);
});

router.post('/', upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'An image is required' });

  const post = {
    id: generateId(),
    authorId: req.user.id,
    imageFilename: req.file.filename,
    caption: String(req.body.caption || '').slice(0, 500),
    createdAt: Date.now(),
    likedBy: []
  };
  db.posts.push(post);
  saveDB(db);
  res.status(201).json(formatPost(post, req.user.id));
});

router.post('/:id/like', (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const idx = post.likedBy.indexOf(req.user.id);
  if (idx === -1) post.likedBy.push(req.user.id);
  else post.likedBy.splice(idx, 1);
  saveDB(db);

  res.json({ likeCount: post.likedBy.length, likedByMe: idx === -1 });
});

router.post('/:id/comments', (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Comment text is required' });

  const comment = {
    id: generateId(),
    postId: post.id,
    authorId: req.user.id,
    text: text.slice(0, 300),
    createdAt: Date.now()
  };
  db.comments.push(comment);
  saveDB(db);

  const author = db.users.find(u => u.id === req.user.id);
  res.status(201).json({ ...comment, authorUsername: author.username });
});

router.delete('/:id', (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.authorId !== req.user.id) return res.status(403).json({ error: 'Not your post' });

  db.posts = db.posts.filter(p => p.id !== req.params.id);
  db.comments = db.comments.filter(c => c.postId !== req.params.id);
  saveDB(db);

  fs.unlink(path.join(UPLOADS_DIR, post.imageFilename), () => {}); // best-effort cleanup
  res.json({ deleted: true });
});

module.exports = router;
