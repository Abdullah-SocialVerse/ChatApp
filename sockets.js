// ============================================
// SOCKET.IO — REAL-TIME LAYER (chat only)
// The feed is deliberately plain REST — this module is just for instant
// message delivery, typing indicators, and online status.
// ============================================

const jwt = require('jsonwebtoken');
const { db, saveDB } = require('./db');
const { generateId } = require('./utils/id');
const { JWT_SECRET } = require('./middleware/auth');

const userSockets = new Map(); // userId -> socket.id

// Deliver an event to every member of a chat who is currently online.
// Looking sockets up by user id (rather than Socket.io "rooms") means a
// brand-new chat works immediately — no separate room-joining step to
// get out of sync.
function emitToChatMembers(io, chat, event, payload) {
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

      const { chatId, text } = data;
      const chat = db.chats.find(c => c.id === chatId);
      if (!chat || !chat.memberIds.includes(currentUserId)) {
        return socket.emit('error', 'Not a member of this chat');
      }
      if (!text || !text.trim()) return;

      const message = {
        id: generateId(),
        chatId,
        senderId: currentUserId,
        text: text.trim(),
        createdAt: Date.now(),
        status: 'sent'
      };

      db.messages.push(message);
      saveDB(db);

      const sender = db.users.find(u => u.id === currentUserId);
      const outgoing = { ...message, senderUsername: sender.username };

      emitToChatMembers(io, chat, 'new_message', outgoing);
    });

    socket.on('typing', ({ chatId }) => {
      if (!currentUserId) return;
      const chat = db.chats.find(c => c.id === chatId);
      if (!chat) return;
      const others = { ...chat, memberIds: chat.memberIds.filter(id => id !== currentUserId) };
      emitToChatMembers(io, others, 'user_typing', { chatId, userId: currentUserId });
    });

    socket.on('stop_typing', ({ chatId }) => {
      if (!currentUserId) return;
      const chat = db.chats.find(c => c.id === chatId);
      if (!chat) return;
      const others = { ...chat, memberIds: chat.memberIds.filter(id => id !== currentUserId) };
      emitToChatMembers(io, others, 'user_stop_typing', { chatId, userId: currentUserId });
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
