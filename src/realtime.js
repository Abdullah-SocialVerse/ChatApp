// Real-time layer (Socket.io): live messages, typing, online status, alerts.
// Each logged-in browser joins a private room named after its user id, so the
// server can push an event to one person on all their devices.
let io = null;
const online = new Map(); // userId -> number of open connections

function isOnline(userId) {
  return online.has(userId);
}

function toUsers(userIds, event, payload) {
  if (!io) return;
  for (const id of new Set(userIds)) io.to('user:' + id).emit(event, payload);
}

function setup(server, { verifyToken, q }) {
  const { Server } = require('socket.io');
  io = new Server(server, { maxHttpBufferSize: 1e5 });

  io.use((socket, next) => {
    const decoded = verifyToken(socket.handshake.auth && socket.handshake.auth.token);
    if (!decoded) return next(new Error('unauthorized'));
    socket.userId = decoded.id;
    next();
  });

  io.on('connection', (socket) => {
    const userId = socket.userId;
    socket.join('user:' + userId);
    const wasOffline = !online.has(userId);
    online.set(userId, (online.get(userId) || 0) + 1);
    if (wasOffline) io.emit('presence', { userId, online: true });
    socket.emit('presence:list', [...online.keys()]);

    // Typing indicator: only relayed to people who share the chat.
    socket.on('typing', async (data) => {
      try {
        const chatId = data && String(data.chatId || '');
        if (!chatId) return;
        const members = await q(`SELECT user_id FROM chat_members WHERE chat_id = $1`, [chatId]);
        const ids = members.map((m) => m.user_id);
        if (!ids.includes(userId)) return;
        toUsers(ids.filter((id) => id !== userId), 'typing', { chatId, userId, typing: !!data.typing });
      } catch (e) {
        /* ignore */
      }
    });

    socket.on('disconnect', async () => {
      const left = (online.get(userId) || 1) - 1;
      if (left > 0) return online.set(userId, left);
      online.delete(userId);
      const at = Date.now();
      io.emit('presence', { userId, online: false, lastSeen: at });
      try {
        await q(`UPDATE users SET last_seen = $1 WHERE id = $2`, [at, userId]);
      } catch (e) {
        /* ignore */
      }
    });
  });
}

module.exports = { setup, toUsers, isOnline };
