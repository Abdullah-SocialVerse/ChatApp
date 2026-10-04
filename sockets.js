// ============================================
// SOCKET.IO — REAL-TIME LAYER
// Instant message delivery, typing indicators, reactions, online status
// ============================================

const jwt = require('jsonwebtoken');
const { db, saveDB } = require('./db');
const { generateId } = require('./utils/id');
const { JWT_SECRET } = require('./middleware/auth');

const userSockets = new Map(); // userId -> socket.id

function emitToChatMembers(io, chat, event, payload) {
  if (!chat || !chat.memberIds) return;
  chat.memberIds.forEach(memberId => {
    const socketId = userSockets.get(memberId);
    if (socketId) io.to(socketId).emit(event, payload);
  });
}

function setupSockets(io) {
  io.on('connection', (socket) => {
    let currentUserId = null;

    socket.on('authenticate', (token) => {
      jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err) {
          socket.emit('auth_error', 'Invalid token');
          return;
        }
        currentUserId = decoded.id;
        userSockets.set(currentUserId, socket.id);

        const user = db.users.find(u => u.id === currentUserId);
        if (user) {
          user.online = true;
          saveDB(db);
        }
        socket.broadcast.emit('user_status', { userId: currentUserId, online: true });
        socket.emit('authenticated', { userId: currentUserId });
      });
    });

    socket.on('send_message', (data) => {
      if (!currentUserId) return socket.emit('error', 'Not authenticated');

      const { chatId, text, type, voiceDuration, audioWaveform } = data;
      const chat = db.chats.find(c => c.id === chatId);
      if (!chat || !chat.memberIds.includes(currentUserId)) {
        return socket.emit('error', 'Not a member of this chat');
      }
      if (!text && type !== 'voice') return;

      const message = {
        id: generateId(),
        chatId,
        senderId: currentUserId,
        text: (text || '').trim(),
        type: type || 'text',
        voiceDuration: voiceDuration || null,
        audioWaveform: audioWaveform || null,
        createdAt: Date.now(),
        reactions: {},
        status: 'sent'
      };

      db.messages = db.messages || [];
      db.messages.push(message);
      saveDB(db);

      const sender = db.users.find(u => u.id === currentUserId);
      const outgoing = { 
        ...message, 
        senderUsername: sender ? sender.username : 'Unknown',
        senderDisplayName: sender ? (sender.displayName || sender.username) : 'Unknown'
      };

      emitToChatMembers(io, chat, 'new_message', outgoing);

      // Auto-reply simulation if talking to Elena or NexoAI bot
      const otherId = chat.memberIds.find(id => id !== currentUserId);
      const otherUser = db.users.find(u => u.id === otherId);

      if (otherUser && (otherUser.username.toLowerCase().includes('elena') || otherUser.username.toLowerCase().includes('nexo'))) {
        setTimeout(() => {
          const replies = [
            "Love this! Let's feature it on the official channel 🚀",
            "Checking the feed now — the design is super clean! ✨",
            "Got it! Telegram speed + Instagram visuals is winning.",
            "Sub-millisecond WebSockets are working perfectly!"
          ];
          const chosenReply = replies[Math.floor(Math.random() * replies.length)];
          const autoMsg = {
            id: generateId(),
            chatId,
            senderId: otherUser.id,
            text: chosenReply,
            type: 'text',
            createdAt: Date.now(),
            reactions: {},
            status: 'sent'
          };
          db.messages.push(autoMsg);
          saveDB(db);

          const autoOutgoing = {
            ...autoMsg,
            senderUsername: otherUser.username,
            senderDisplayName: otherUser.displayName || otherUser.username
          };
          emitToChatMembers(io, chat, 'new_message', autoOutgoing);
        }, 1200);
      }
    });

    socket.on('typing', ({ chatId }) => {
      if (!currentUserId) return;
      const chat = db.chats.find(c => c.id === chatId);
      if (!chat) return;
      const sender = db.users.find(u => u.id === currentUserId);
      const others = { ...chat, memberIds: chat.memberIds.filter(id => id !== currentUserId) };
      emitToChatMembers(io, others, 'user_typing', { 
        chatId, 
        userId: currentUserId,
        username: sender ? sender.username : 'Someone'
      });
    });

    socket.on('stop_typing', ({ chatId }) => {
      if (!currentUserId) return;
      const chat = db.chats.find(c => c.id === chatId);
      if (!chat) return;
      const others = { ...chat, memberIds: chat.memberIds.filter(id => id !== currentUserId) };
      emitToChatMembers(io, others, 'user_stop_typing', { chatId, userId: currentUserId });
    });

    socket.on('react_message', ({ chatId, messageId, emoji }) => {
      if (!currentUserId) return;
      const chat = db.chats.find(c => c.id === chatId);
      const msg = db.messages.find(m => m.id === messageId);
      if (!chat || !msg) return;

      msg.reactions = msg.reactions || {};
      msg.reactions[emoji] = (msg.reactions[emoji] || 0) + 1;
      saveDB(db);

      emitToChatMembers(io, chat, 'message_reaction_updated', {
        chatId,
        messageId,
        reactions: msg.reactions
      });
    });

    socket.on('disconnect', () => {
      if (currentUserId) {
        userSockets.delete(currentUserId);
        const user = db.users.find(u => u.id === currentUserId);
        if (user) {
          user.online = false;
          saveDB(db);
        }
        socket.broadcast.emit('user_status', { userId: currentUserId, online: false });
      }
    });
  });
}

module.exports = { setupSockets };
