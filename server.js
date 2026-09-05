// ============================================
// CHAT APP SERVER — ENTRY POINT
// The actual logic lives in db.js, middleware/, routes/, and sockets.js.
// This file just wires everything together.
// ============================================

const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const chatRoutes = require('./routes/chats');
const postRoutes = require('./routes/posts');
const { setupSockets } = require('./sockets');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' } // In production, restrict this to your actual domain
});

const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use('/api', authRoutes);       // /api/register, /api/login
app.use('/api/users', userRoutes); // /api/users, /api/users/:id/profile, follow
app.use('/api/chats', chatRoutes); // /api/chats, /api/chats/:id/messages
app.use('/api/posts', postRoutes); // /api/posts/feed, /api/posts, likes, comments

// Turns upload errors (bad file type, too large) into clean JSON instead
// of Express's default HTML error page.
app.use((err, req, res, next) => {
  if (err) return res.status(400).json({ error: err.message || 'Something went wrong' });
  next();
});

setupSockets(io);

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
