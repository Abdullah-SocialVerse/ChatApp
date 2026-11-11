// Database access. One PostgreSQL pool shared by the whole app.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool, types } = require('pg');

// BIGINT timestamps come back as JS numbers instead of strings.
types.setTypeParser(20, Number);

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Hellohub needs a PostgreSQL database.');
  process.exit(1);
}

function needsSsl(connectionString) {
  if (process.env.PGSSLMODE === 'disable') return false;
  try {
    const host = new URL(connectionString).hostname;
    if (!host || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.internal')) return false;
  } catch (e) {
    return false;
  }
  return true;
}

const pool = new Pool({
  connectionString: url,
  ssl: needsSsl(url) ? { rejectUnauthorized: false } : false,
  max: 10,
  options: '-c search_path=hellohub'
});
pool.on('error', (err) => console.error('PostgreSQL pool error:', err.message));

async function q(text, params) {
  const res = await pool.query(text, params);
  return res.rows;
}
async function one(text, params) {
  const rows = await q(text, params);
  return rows[0] || null;
}

const newId = () => crypto.randomBytes(12).toString('hex');
const now = () => Date.now();

const state = { jwtSecret: null, systemUserId: null, welcomeChannelId: null };

async function init() {
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

  // The login-token secret: use JWT_SECRET if provided, otherwise create one
  // once and keep it in the database so logins survive restarts.
  if (process.env.JWT_SECRET) {
    state.jwtSecret = process.env.JWT_SECRET;
  } else {
    await q(
      `INSERT INTO settings (key, value) VALUES ('jwt_secret', $1) ON CONFLICT (key) DO NOTHING`,
      [crypto.randomBytes(48).toString('hex')]
    );
    state.jwtSecret = (await one(`SELECT value FROM settings WHERE key = 'jwt_secret'`)).value;
  }

  // The official Hellohub account and its news channel. Nobody can log in as
  // this account because it has no password.
  let sys = await one(`SELECT id FROM users WHERE is_system LIMIT 1`);
  if (!sys) {
    sys = { id: newId() };
    await q(
      `INSERT INTO users (id, username, display_name, password_hash, bio, accent, is_system, created_at)
       VALUES ($1, 'hellohub', 'Hellohub', '', 'The official Hellohub account.', '#ff4d8d', TRUE, $2)`,
      [sys.id, now()]
    );
  }
  state.systemUserId = sys.id;

  let channel = await one(`SELECT id FROM chats WHERE owner_id = $1 AND type = 'channel' LIMIT 1`, [sys.id]);
  if (!channel) {
    channel = { id: newId() };
    await q(
      `INSERT INTO chats (id, type, name, description, owner_id, is_public, created_at)
       VALUES ($1, 'channel', 'Hellohub News', 'Updates and tips from the Hellohub team.', $2, TRUE, $3)`,
      [channel.id, sys.id, now()]
    );
    await q(
      `INSERT INTO chat_members (chat_id, user_id, role, joined_at, last_read_at) VALUES ($1, $2, 'owner', $3, $3)`,
      [channel.id, sys.id, now()]
    );
    await q(
      `INSERT INTO messages (id, chat_id, sender_id, text, created_at) VALUES ($1, $2, $3, $4, $5)`,
      [
        newId(), channel.id, sys.id,
        'Welcome to Hellohub 👋\n\nPost photos, videos and thoughts on your feed. Share stories that vanish after 24 hours. Message friends, start groups, or broadcast on your own channel.\n\nTap Explore to find people to follow.',
        now()
      ]
    );
  }
  state.welcomeChannelId = channel.id;

  // Stories expire after 24 hours; clear them (and their media) hourly.
  const sweep = async () => {
    try {
      const old = await q(`DELETE FROM stories WHERE expires_at < $1 RETURNING media_id`, [now()]);
      if (old.length) await q(`DELETE FROM media WHERE id = ANY($1)`, [old.map((r) => r.media_id)]);
    } catch (e) {
      console.error('Story cleanup failed:', e.message);
    }
  };
  sweep();
  setInterval(sweep, 60 * 60 * 1000).unref();
}

module.exports = { pool, q, one, newId, now, init, state };
