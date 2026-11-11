// Hellohub server entry point. Wires together the database, the API routes,
// the real-time layer and the web app in /public.
const express = require('express');
const http = require('http');
const path = require('path');
const db = require('./src/db');
const { verifyToken, HttpError } = require('./src/util');
const realtime = require('./src/realtime');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.disable('x-powered-by');

// Basic browser security headers.
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; " +
      "connect-src 'self' ws: wss:; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
  );
  next();
});

app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, name: 'hellohub' }));

// Photos and videos are stored in the database and served from here.
// Supports byte ranges so videos can be scrubbed and play on iPhone.
app.get('/media/:id', async (req, res, next) => {
  try {
    const m = await db.one(`SELECT mime, size, data FROM media WHERE id = $1`, [req.params.id]);
    if (!m) return res.status(404).end();
    res.setHeader('Content-Type', m.mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : m.size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : m.size - 1;
      start = Math.max(0, start);
      end = Math.min(end, m.size - 1);
      if (start > end) return res.status(416).setHeader('Content-Range', `bytes */${m.size}`).end();
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${m.size}`);
      return res.end(m.data.subarray(start, end + 1));
    }
    res.end(m.data);
  } catch (e) {
    next(e);
  }
});

app.use('/api', require('./src/routes/auth'));
app.use('/api', require('./src/routes/users'));
app.use('/api', require('./src/routes/posts'));
app.use('/api', require('./src/routes/chats'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0 }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// Every error becomes a short JSON message the app can show.
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err && err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'That file is too big. Videos can be up to 40 MB.' });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

db.init()
  .then(() => {
    realtime.setup(server, { verifyToken, q: db.q });
    server.listen(PORT, () => console.log(`Hellohub is running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('Could not start Hellohub:', err);
    process.exit(1);
  });
