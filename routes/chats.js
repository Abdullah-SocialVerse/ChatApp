const express = require('express');
const { db, saveDB } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { generateId } = require('../utils/id');

const router = express.Router();
router.use(authenticateToken);

// All chats the logged-in user is part of
router.get('/', (req, res) => {
  const myChats = db.chats
    .filter(c => c.memberIds.includes(req.user.id))
    .map(c => {
      const lastMessage = [...db.messages]
        .filter(m => m.chatId === c.id)
        .sort((a, b) => b.createdAt - a.createdAt)[0];

      let displayName = c.name;
      if (c.type === '1on1') {
        const otherId = c.memberIds.find(id => id !== req.user.id);
        const otherUser = db.users.find(u => u.id === otherId);
        displayName = otherUser ? otherUser.username : 'Unknown user';
      }

      return {
        id: c.id,
        type: c.type,
        name: displayName,
        memberIds: c.memberIds,
        lastMessage: lastMessage ? lastMessage.text : null,
        lastMessageAt: lastMessage ? lastMessage.createdAt : c.createdAt
      };
    })
    .sort((a, b) => b.lastMessageAt - a.lastMessageAt);

  res.json(myChats);
});

// Create a new chat — 1-on-1 or group
router.post('/', (req, res) => {
  const { memberIds, type, name } = req.body;

  if (!memberIds || !Array.isArray(memberIds) || memberIds.length === 0) {
    return res.status(400).json({ error: 'memberIds array is required' });
  }

  const allMembers = [...new Set([req.user.id, ...memberIds])];
  const chatType = type === 'group' ? 'group' : '1on1';

  if (chatType === 'group' && allMembers.length < 3) {
    return res.status(400).json({ error: 'A group needs at least 2 other members' });
  }

  // Prevent duplicate 1-on-1 chats between the same two people
  if (chatType === '1on1' && allMembers.length === 2) {
    const existing = db.chats.find(c =>
      c.type === '1on1' &&
      c.memberIds.length === 2 &&
      c.memberIds.every(id => allMembers.includes(id))
    );
    if (existing) return res.json(existing);
  }

  const newChat = {
    id: generateId(),
    type: chatType,
    name: chatType === 'group' ? (name || 'New Group') : null,
    memberIds: allMembers,
    createdAt: Date.now()
  };

  db.chats.push(newChat);
  saveDB(db);
  res.status(201).json(newChat);
});

// Message history for one chat
router.get('/:chatId/messages', (req, res) => {
  const chat = db.chats.find(c => c.id === req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'Chat not found' });
  if (!chat.memberIds.includes(req.user.id)) {
    return res.status(403).json({ error: 'Not a member of this chat' });
  }

  const messages = db.messages
    .filter(m => m.chatId === req.params.chatId)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(m => {
      const sender = db.users.find(u => u.id === m.senderId);
      return { ...m, senderUsername: sender ? sender.username : 'Unknown' };
    });

  res.json(messages);
});

module.exports = router;
