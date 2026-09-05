const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db, saveDB } = require('../db');
const { generateId } = require('../utils/id');
const { JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

router.post('/register', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const existing = db.users.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'Username already taken' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const newUser = {
    id: generateId(),
    username,
    passwordHash,
    bio: '',
    avatarColor: '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'),
    createdAt: Date.now(),
    online: false
  };

  db.users.push(newUser);
  saveDB(db);

  const token = jwt.sign({ id: newUser.id, username: newUser.username }, JWT_SECRET, { expiresIn: '30d' });
  res.status(201).json({
    token,
    user: { id: newUser.id, username: newUser.username, avatarColor: newUser.avatarColor }
  });
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  const user = db.users.find(u => u.username.toLowerCase() === (username || '').toLowerCase());
  if (!user) return res.status(401).json({ error: 'Invalid username or password' });

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return res.status(401).json({ error: 'Invalid username or password' });

  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '30d' });
  res.json({
    token,
    user: { id: user.id, username: user.username, avatarColor: user.avatarColor }
  });
});

module.exports = router;
