const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db, saveDB } = require('../db');
const { generateId } = require('../utils/id');
const { JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

// Helper to find or create demo users
function getOrCreateUser(username, displayName, avatarColor, bio = '') {
  let user = db.users.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (!user) {
    user = {
      id: generateId(),
      username,
      displayName: displayName || username,
      passwordHash: '$2a$10$M9Oy/7FDNE2Y0Fllf7VsBeVQkrqAQAZf6IzRxnUqSr2GIZmJk/4/S', // 'password123'
      bio: bio || `Welcome to ${username}'s NEXOGRAM space 🚀`,
      avatarColor: avatarColor || '#8b5cf6',
      avatarUrl: null,
      createdAt: Date.now(),
      online: true
    };
    db.users.push(user);
    saveDB(db);
  }
  return user;
}

// REGISTER
router.post('/register', async (req, res) => {
  const { username, password, email } = req.body;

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
    displayName: username,
    email: email || '',
    passwordHash,
    bio: 'Just joined NEXOGRAM! ✨',
    avatarColor: '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'),
    avatarUrl: null,
    createdAt: Date.now(),
    online: true
  };

  db.users.push(newUser);
  saveDB(db);

  const token = jwt.sign({ id: newUser.id, username: newUser.username }, JWT_SECRET, { expiresIn: '30d' });
  res.status(201).json({
    token,
    user: {
      id: newUser.id,
      username: newUser.username,
      displayName: newUser.displayName,
      avatarColor: newUser.avatarColor,
      avatarUrl: newUser.avatarUrl,
      bio: newUser.bio
    }
  });
});

// LOGIN
router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  const user = db.users.find(u => 
    u.username.toLowerCase() === username.toLowerCase() || 
    (u.email && u.email.toLowerCase() === username.toLowerCase())
  );
  
  if (!user) return res.status(401).json({ error: 'Invalid username or password' });

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return res.status(401).json({ error: 'Invalid username or password' });

  user.online = true;
  saveDB(db);

  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '30d' });
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName || user.username,
      avatarColor: user.avatarColor,
      avatarUrl: user.avatarUrl,
      bio: user.bio || ''
    }
  });
});

// DEMO LOGIN (Instant 1-Click Login for testing)
router.post('/demo-login', (req, res) => {
  const { role } = req.body; // 'founder' | 'creator'
  let user;

  if (role === 'creator') {
    user = getOrCreateUser('Elena_Rostova', 'Elena Rostova', '#ff0080', 'Cyber 3D visual artist & Tokyo visualist ⚡');
  } else {
    // Default founder
    user = getOrCreateUser('Abdullah', 'Abdullah (Founder)', '#00f2fe', 'Building NEXOGRAM 🚀 The fusion of Telegram & Instagram.');
  }

  user.online = true;
  saveDB(db);

  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '30d' });
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      avatarUrl: user.avatarUrl,
      bio: user.bio
    }
  });
});

// FIREBASE AUTH SYNC (Seamlessly link Firebase Auth with Backend Session)
router.post('/firebase-auth', (req, res) => {
  const { uid, email, displayName, photoURL } = req.body;
  if (!uid) return res.status(400).json({ error: 'Firebase UID required' });

  let username = (displayName || (email ? email.split('@')[0] : 'user')).replace(/\s+/g, '_');
  let user = db.users.find(u => u.firebaseUid === uid || (email && u.email === email));

  if (!user) {
    user = {
      id: generateId(),
      firebaseUid: uid,
      username,
      displayName: displayName || username,
      email: email || '',
      passwordHash: '',
      bio: 'Verified via Firebase Auth 🔒',
      avatarColor: '#7928ca',
      avatarUrl: photoURL || null,
      createdAt: Date.now(),
      online: true
    };
    db.users.push(user);
  } else {
    user.online = true;
    if (photoURL) user.avatarUrl = photoURL;
  }
  saveDB(db);

  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '30d' });
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      avatarUrl: user.avatarUrl,
      bio: user.bio
    }
  });
});

module.exports = router;
