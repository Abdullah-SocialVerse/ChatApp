const express = require('express');
const { db, saveDB } = require('../db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();
router.use(authenticateToken);

// All other users — used to start chats and to discover people to follow
router.get('/', (req, res) => {
  const users = db.users
    .filter(u => u.id !== req.user.id)
    .map(u => ({ id: u.id, username: u.username, avatarColor: u.avatarColor, online: u.online }));
  res.json(users);
});

// A user's public profile: bio, post grid, follower/following counts.
// Note: this is Instagram-style "following", separate from Telegram-style
// chat membership — you can message someone without following them, or
// follow someone without ever messaging them.
router.get('/:id/profile', (req, res) => {
  const user = db.users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const posts = db.posts
    .filter(p => p.authorId === user.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(p => ({ id: p.id, imageUrl: `/uploads/${p.imageFilename}`, createdAt: p.createdAt }));

  const followerCount = db.follows.filter(f => f.followingId === user.id).length;
  const followingCount = db.follows.filter(f => f.followerId === user.id).length;
  const isFollowing = db.follows.some(f => f.followerId === req.user.id && f.followingId === user.id);

  res.json({
    id: user.id,
    username: user.username,
    bio: user.bio || '',
    avatarColor: user.avatarColor,
    followerCount,
    followingCount,
    isFollowing,
    isMe: user.id === req.user.id,
    posts
  });
});

router.post('/:id/follow', (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: "You can't follow yourself" });
  }
  const target = db.users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });

  const already = db.follows.some(f => f.followerId === req.user.id && f.followingId === req.params.id);
  if (!already) {
    db.follows.push({ followerId: req.user.id, followingId: req.params.id, createdAt: Date.now() });
    saveDB(db);
  }
  res.json({ following: true });
});

router.delete('/:id/follow', (req, res) => {
  db.follows = db.follows.filter(f => !(f.followerId === req.user.id && f.followingId === req.params.id));
  saveDB(db);
  res.json({ following: false });
});

router.patch('/me/bio', (req, res) => {
  const me = db.users.find(u => u.id === req.user.id);
  me.bio = String(req.body.bio || '').slice(0, 150);
  saveDB(db);
  res.json({ bio: me.bio });
});

module.exports = router;
