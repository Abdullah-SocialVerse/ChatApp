const express = require('express');
const { db, saveDB } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { generateId } = require('../utils/id');

const router = express.Router();
router.use(authenticateToken);

// All chats the logged-in user is part of (plus public broadcast channels)
router.get('/', (req, res) => {
  const myChats = (db.chats || [])
    .filter(c => c.memberIds && c.memberIds.includes(req.user.id))
    .map(c => {
      const messages = (db.messages || []).filter(m => m.chatId === c.id);
      const lastMessage = [...messages].sort((a, b) => b.createdAt - a.createdAt)[0];

      let displayName = c.name;
      let avatarUrl = c.avatarUrl || null;
      let isOnline = false;

      if (c.type === '1on1') {
        const otherId = c.memberIds.find(id => id !== req.user.id);
        const otherUser = (db.users || []).find(u => u.id === otherId);
        displayName = otherUser ? (otherUser.displayName || otherUser.username) : 'Unknown user';
        avatarUrl = otherUser ? otherUser.avatarUrl : null;
        isOnline = otherUser ? otherUser.online : false;
      }

      return {
        id: c.id,
        type: c.type,
        name: displayName,
        avatarUrl,
        isOnline,
        pinnedMessage: c.pinnedMessage || null,
        memberIds: c.memberIds,
        lastMessage: lastMessage ? (lastMessage.type === 'voice' ? '🎙️ Voice message' : lastMessage.text) : null,
        lastMessageAt: lastMessage ? lastMessage.createdAt : c.createdAt
      };
    })
    .sort((a, b) => b.lastMessageAt - a.lastMessageAt);

  res.json(myChats);
});

// Create new chat — 1-on-1, group, or channel
router.post('/', (req, res) => {
  const { memberIds, type, name, pinnedMessage } = req.body;

  if (!memberIds || !Array.isArray(memberIds) || memberIds.length === 0) {
    return res.status(400).json({ error: 'memberIds array is required' });
  }

  const allMembers = [...new Set([req.user.id, ...memberIds])];
  const chatType = type || '1on1';

  // Prevent duplicate 1-on-1 chats between the same two people
  if (chatType === '1on1' && allMembers.length === 2) {
    const existing = (db.chats || []).find(c =>
      c.type === '1on1' &&
      c.memberIds.length === 2 &&
      c.memberIds.every(id => allMembers.includes(id))
    );
    if (existing) return res.json(existing);
  }

  const newChat = {
    id: generateId(),
    type: chatType,
    name: name || (chatType === 'group' ? 'New Supergroup' : null),
    memberIds: allMembers,
    pinnedMessage: pinnedMessage || null,
    createdAt: Date.now()
  };

  db.chats = db.chats || [];
  db.chats.push(newChat);
  saveDB(db);

  res.status(201).json(newChat);
});

// Message history for one chat
router.get('/:chatId/messages', (req, res) => {
  const chat = (db.chats || []).find(c => c.id === req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'Chat not found' });

  const messages = (db.messages || [])
    .filter(m => m.chatId === req.params.chatId)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(m => {
      const sender = (db.users || []).find(u => u.id === m.senderId);
      return {
        id: m.id,
        chatId: m.chatId,
        senderId: m.senderId,
        senderUsername: sender ? sender.username : 'Unknown',
        senderDisplayName: sender ? (sender.displayName || sender.username) : 'Unknown',
        text: m.text,
        type: m.type || 'text',
        voiceDuration: m.voiceDuration,
        audioWaveform: m.audioWaveform,
        createdAt: m.createdAt,
        reactions: m.reactions || {},
        status: m.status || 'read'
      };
    });

  res.json(messages);
});

// Add reaction to message
router.post('/:chatId/messages/:messageId/reactions', (req, res) => {
  const { emoji } = req.body;
  if (!emoji) return res.status(400).json({ error: 'Emoji required' });

  const msg = (db.messages || []).find(m => m.id === req.params.messageId);
  if (!msg) return res.status(404).json({ error: 'Message not found' });

  msg.reactions = msg.reactions || {};
  msg.reactions[emoji] = (msg.reactions[emoji] || 0) + 1;
  saveDB(db);

  res.json({ success: true, reactions: msg.reactions });
});

// Telegram Broadcast Channels
router.get('/channels/all', (req, res) => {
  db.channels = db.channels || [
    {
      id: 'chan_nexo',
      title: 'NEXOGRAM Official Hub',
      handle: '@nexogram_official',
      avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=200&q=80',
      subscribers: 482400,
      description: 'Official releases, engineering updates, and product roadmap announcements.',
      verified: true,
      category: 'Platform Updates',
      isSubscribed: true,
      broadcasts: [
        {
          id: 'bc_1',
          author: 'NEXOGRAM Core Team',
          content: '🚀 **NEXOGRAM 2.0 Web Engine Deployed!**\n\nWe have merged the best of Instagram (Reels, Stories, Visual feed) with Telegram (Instant messages, supergroups, broadcast channels).\n\nEnjoy the future of connection!',
          timestamp: 'Just now',
          views: '248.6K',
          reactions: { '🔥': 4120, '🚀': 8910, '❤️': 5420 }
        }
      ]
    },
    {
      id: 'chan_tech',
      title: 'Silicon Tech Radar',
      handle: '@tech_insider',
      avatar: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=200&q=80',
      subscribers: 284100,
      description: 'Fast-breaking AI models, hardware innovations, and founder insights.',
      verified: true,
      category: 'Tech & Science',
      isSubscribed: true,
      broadcasts: [
        {
          id: 'bc_2',
          author: 'Tech Radar Desk',
          content: '⚡ Edge WebSockets with local caching achieve sub-8ms latency worldwide.',
          timestamp: '3h ago',
          views: '89.4K',
          reactions: { '🧠': 1540, '🔥': 920 }
        }
      ]
    }
  ];
  res.json(db.channels);
});

// Ask @NexoAI Bot
router.post('/nexo-ai', (req, res) => {
  const { prompt } = req.body;
  if (!prompt || !prompt.trim()) return res.status(400).json({ error: 'Prompt required' });

  const query = prompt.trim().toLowerCase();
  let reply = '';

  if (query.includes('hashtag') || query.includes('caption') || query.includes('instagram')) {
    reply = "✨ **NexoAI Caption Studio**:\n\n\"Building the next-gen social architecture. Speed meets aesthetics ⚡🚀 #NEXOGRAM #FounderMode #CyberLuxury\"\n\n*Hashtags:* `#nexogram #tech #speed #socialrevolution #web3`";
  } else if (query.includes('startup') || query.includes('scale') || query.includes('billion')) {
    reply = "💡 **NEXOGRAM Strategy Engine**:\n1. **Network Effects**: Unthrottled broadcast channels attract large communities.\n2. **Visual Retention**: Instagram-grade media feed keeps users engaged.\n3. **Real-time Engine**: Fast WebSockets ensure 0ms friction.";
  } else {
    reply = `🤖 **NexoAI response to:** *"${prompt.trim()}"*\n\nNEXOGRAM is synchronized and running at peak performance. All systems are operational on Railway and GitHub! Let me know if you need code snippets or growth tactics.`;
  }

  res.json({
    reply,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  });
});

module.exports = router;
