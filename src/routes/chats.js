// Direct messages, groups and channels.
const express = require('express');
const { q, one, newId, now } = require('../db');
const { wrap, fail, requireAuth, upload, saveMedia, mediaUrl, userShape, USER_COLS, notify, clean } = require('../util');
const realtime = require('../realtime');

const router = express.Router();
router.use(requireAuth);

// ---------- helpers ----------
async function member(chatId, userId) {
  const row = await one(
    `SELECT c.*, m.role, m.last_read_at FROM chats c JOIN chat_members m ON m.chat_id = c.id AND m.user_id = $2 WHERE c.id = $1`,
    [chatId, userId]
  );
  if (!row) fail(404, 'Chat not found');
  return row;
}
const isAdmin = (chat) => chat.role === 'owner' || chat.role === 'admin';
async function memberIds(chatId) {
  return (await q(`SELECT user_id FROM chat_members WHERE chat_id = $1`, [chatId])).map((r) => r.user_id);
}
async function broadcast(chatId, event, payload) {
  realtime.toUsers(await memberIds(chatId), event, payload);
}

const MSG_SQL = `
  SELECT m.id, m.chat_id, m.text, m.media_id, m.media_type, m.reply_to_id, m.pinned, m.created_at, m.edited_at, m.deleted_at,
    ${USER_COLS('u', 's_')},
    r.text AS r_text, r.media_type AS r_media_type, r.deleted_at AS r_deleted, ru.display_name AS r_name,
    (SELECT json_object_agg(z.emoji, z.ids) FROM
       (SELECT emoji, json_agg(user_id) AS ids FROM message_reactions WHERE message_id = m.id GROUP BY emoji) z) AS reactions
  FROM messages m JOIN users u ON u.id = m.sender_id
  LEFT JOIN messages r ON r.id = m.reply_to_id LEFT JOIN users ru ON ru.id = r.sender_id`;

function messageShape(r) {
  const deleted = !!r.deleted_at;
  return {
    id: r.id,
    chatId: r.chat_id,
    sender: userShape(r, 's_'),
    text: deleted ? '' : r.text,
    media: deleted ? null : mediaUrl(r.media_id),
    mediaType: deleted ? null : r.media_type,
    replyTo: r.reply_to_id && r.r_name
      ? { id: r.reply_to_id, name: r.r_name, text: r.r_deleted ? 'Deleted message' : r.r_text || (r.r_media_type === 'video' ? 'Video' : 'Photo') }
      : null,
    pinned: r.pinned && !deleted,
    createdAt: r.created_at,
    editedAt: r.edited_at,
    deleted,
    reactions: deleted ? {} : r.reactions || {}
  };
}
const getMessage = async (id) => messageShape(await one(`${MSG_SQL} WHERE m.id = $1`, [id]));

const CHAT_SQL = `
  SELECT c.*, m.role, m.last_read_at,
    (SELECT COUNT(*)::int FROM chat_members WHERE chat_id = c.id) AS member_count,
    (SELECT COUNT(*)::int FROM messages x WHERE x.chat_id = c.id AND x.created_at > m.last_read_at
       AND x.sender_id <> $1 AND x.deleted_at IS NULL) AS unread,
    (SELECT row_to_json(l) FROM (SELECT x.text, x.media_type, x.sender_id, x.created_at, x.deleted_at, xu.display_name
       FROM messages x JOIN users xu ON xu.id = x.sender_id WHERE x.chat_id = c.id ORDER BY x.created_at DESC LIMIT 1) l) AS last,
    (SELECT row_to_json(p) FROM (SELECT pu.id, pu.username, pu.display_name, pu.avatar_media, pu.accent, pu.last_seen, pm.last_read_at
       FROM chat_members pm JOIN users pu ON pu.id = pm.user_id WHERE pm.chat_id = c.id AND pm.user_id <> $1 LIMIT 1) p) AS peer
  FROM chats c JOIN chat_members m ON m.chat_id = c.id AND m.user_id = $1`;

function chatShape(r) {
  const peer = r.type === 'dm' && r.peer ? { ...userShape(r.peer), lastSeen: r.peer.last_seen, lastReadAt: r.peer.last_read_at } : null;
  const last = r.last
    ? {
        text: r.last.deleted_at ? 'Deleted message' : r.last.text || (r.last.media_type === 'video' ? '🎬 Video' : '📷 Photo'),
        senderId: r.last.sender_id,
        senderName: r.last.display_name,
        createdAt: r.last.created_at
      }
    : null;
  return {
    id: r.id,
    type: r.type,
    name: r.type === 'dm' ? (peer ? peer.displayName : 'Deleted account') : r.name,
    description: r.description,
    avatar: r.type === 'dm' ? peer && peer.avatar : mediaUrl(r.avatar_media),
    accent: peer ? peer.accent : '#7c5cff',
    isPublic: r.is_public,
    role: r.role,
    canPost: r.type !== 'channel' || r.role !== 'member',
    memberCount: r.member_count,
    unread: r.unread,
    last,
    peer,
    updatedAt: last ? last.createdAt : r.created_at
  };
}
const getChat = async (chatId, userId) => {
  const row = await one(`${CHAT_SQL} WHERE c.id = $2`, [userId, chatId]);
  return row ? chatShape(row) : null;
};

// ---------- chat list / discovery ----------
router.get('/chats', wrap(async (req, res) => {
  const rows = await q(CHAT_SQL, [req.user.id]);
  res.json(rows.map(chatShape).sort((a, b) => b.updatedAt - a.updatedAt));
}));

// Public groups and channels anyone can join.
router.get('/chats/discover', wrap(async (req, res) => {
  const term = clean(req.query.q, 40);
  const like = '%' + term.replace(/[\\%_]/g, '\\$&') + '%';
  const rows = await q(
    `SELECT c.id, c.type, c.name, c.description, c.avatar_media,
       (SELECT COUNT(*)::int FROM chat_members WHERE chat_id = c.id) AS member_count,
       EXISTS (SELECT 1 FROM chat_members WHERE chat_id = c.id AND user_id = $1) AS joined
     FROM chats c WHERE c.is_public AND c.type <> 'dm' AND ($2 = '%%' OR c.name ILIKE $2 OR c.description ILIKE $2)
     ORDER BY member_count DESC, c.created_at DESC LIMIT 40`,
    [req.user.id, like]
  );
  res.json(rows.map((r) => ({
    id: r.id, type: r.type, name: r.name, description: r.description,
    avatar: mediaUrl(r.avatar_media), memberCount: r.member_count, joined: r.joined
  })));
}));

// Open (or create) a direct message with one person.
router.post('/chats/dm', wrap(async (req, res) => {
  const otherId = String(req.body.userId || '');
  if (otherId === req.user.id) fail(400, 'You cannot message yourself');
  const other = await one(`SELECT id FROM users WHERE id = $1 AND NOT is_system`, [otherId]);
  if (!other) fail(404, 'Account not found');
  const key = [req.user.id, other.id].sort().join(':');
  let chat = await one(`SELECT id FROM chats WHERE dm_key = $1`, [key]);
  if (!chat) {
    chat = { id: newId() };
    const t = now();
    const made = await q(
      `INSERT INTO chats (id, type, dm_key, created_at) VALUES ($1, 'dm', $2, $3) ON CONFLICT (dm_key) DO NOTHING RETURNING id`,
      [chat.id, key, t]
    );
    if (!made.length) chat = await one(`SELECT id FROM chats WHERE dm_key = $1`, [key]);
    else {
      await q(
        `INSERT INTO chat_members (chat_id, user_id, role, joined_at, last_read_at) VALUES ($1, $2, 'member', $4, $4), ($1, $3, 'member', $4, $4)`,
        [chat.id, req.user.id, other.id, t]
      );
    }
  }
  res.json(await getChat(chat.id, req.user.id));
}));

// Create a group or channel.
router.post('/chats', upload.single('media'), wrap(async (req, res) => {
  const type = req.body.type === 'channel' ? 'channel' : 'group';
  const name = clean(req.body.name, 60);
  if (!name) fail(400, `Give your ${type} a name`);
  let ids = [];
  try {
    ids = Array.isArray(req.body.memberIds) ? req.body.memberIds : JSON.parse(req.body.memberIds || '[]');
  } catch (e) {
    ids = [];
  }
  ids = [...new Set(ids.map(String))].filter((id) => id !== req.user.id).slice(0, 200);
  const valid = ids.length ? (await q(`SELECT id FROM users WHERE id = ANY($1) AND NOT is_system`, [ids])).map((r) => r.id) : [];
  const avatar = await saveMedia(req.file, req.user.id, { allowVideo: false });
  const id = newId();
  const t = now();
  await q(
    `INSERT INTO chats (id, type, name, description, avatar_media, owner_id, is_public, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, type, name, clean(req.body.description, 300), avatar && avatar.id, req.user.id, String(req.body.isPublic) === 'true', t]
  );
  await q(`INSERT INTO chat_members (chat_id, user_id, role, joined_at, last_read_at) VALUES ($1, $2, 'owner', $3, $3)`, [id, req.user.id, t]);
  for (const uid of valid) {
    await q(`INSERT INTO chat_members (chat_id, user_id, role, joined_at, last_read_at) VALUES ($1, $2, 'member', $3, 0)`, [id, uid, t]);
    await notify({ userId: uid, actorId: req.user.id, type: 'added', chatId: id, preview: name });
  }
  realtime.toUsers(valid, 'chat:update', { chatId: id });
  res.status(201).json(await getChat(id, req.user.id));
}));

// ---------- one chat ----------
router.get('/chats/:id', wrap(async (req, res) => {
  await member(req.params.id, req.user.id);
  const chat = await getChat(req.params.id, req.user.id);
  const members = await q(
    `SELECT u.id, u.username, u.display_name, u.avatar_media, u.accent, m.role, m.last_read_at
     FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.chat_id = $1
     ORDER BY (m.role = 'owner') DESC, (m.role = 'admin') DESC, u.display_name LIMIT 500`,
    [req.params.id]
  );
  const pinned = await one(`${MSG_SQL} WHERE m.chat_id = $1 AND m.pinned AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1`, [req.params.id]);
  res.json({
    ...chat,
    members: members.map((r) => ({ ...userShape(r), role: r.role, lastReadAt: r.last_read_at })),
    pinned: pinned ? messageShape(pinned) : null
  });
}));

router.patch('/chats/:id', upload.single('media'), wrap(async (req, res) => {
  const chat = await member(req.params.id, req.user.id);
  if (chat.type === 'dm' || !isAdmin(chat)) fail(403, 'Only admins can change this');
  const name = req.body.name !== undefined ? clean(req.body.name, 60) : chat.name;
  if (!name) fail(400, 'Name cannot be empty');
  const description = req.body.description !== undefined ? clean(req.body.description, 300) : chat.description;
  const isPublic = req.body.isPublic !== undefined ? String(req.body.isPublic) === 'true' : chat.is_public;
  const avatar = await saveMedia(req.file, req.user.id, { allowVideo: false });
  await q(`UPDATE chats SET name = $1, description = $2, is_public = $3, avatar_media = COALESCE($4, avatar_media) WHERE id = $5`, [
    name, description, isPublic, avatar && avatar.id, chat.id
  ]);
  if (avatar && chat.avatar_media) await q(`DELETE FROM media WHERE id = $1`, [chat.avatar_media]);
  await broadcast(chat.id, 'chat:update', { chatId: chat.id });
  res.json(await getChat(chat.id, req.user.id));
}));

router.delete('/chats/:id', wrap(async (req, res) => {
  const chat = await member(req.params.id, req.user.id);
  if (chat.type === 'dm' || chat.role !== 'owner') fail(403, 'Only the owner can delete this');
  const ids = await memberIds(chat.id);
  await q(`DELETE FROM media WHERE id IN (SELECT media_id FROM messages WHERE chat_id = $1 AND media_id IS NOT NULL)`, [chat.id]);
  if (chat.avatar_media) await q(`DELETE FROM media WHERE id = $1`, [chat.avatar_media]);
  await q(`DELETE FROM chats WHERE id = $1`, [chat.id]);
  realtime.toUsers(ids, 'chat:removed', { chatId: chat.id });
  res.json({ ok: true });
}));

router.post('/chats/:id/join', wrap(async (req, res) => {
  const chat = await one(`SELECT id FROM chats WHERE id = $1 AND is_public AND type <> 'dm'`, [req.params.id]);
  if (!chat) fail(404, 'Chat not found');
  await q(
    `INSERT INTO chat_members (chat_id, user_id, role, joined_at, last_read_at) VALUES ($1, $2, 'member', $3, 0) ON CONFLICT DO NOTHING`,
    [chat.id, req.user.id, now()]
  );
  await broadcast(chat.id, 'chat:update', { chatId: chat.id });
  res.json(await getChat(chat.id, req.user.id));
}));

router.post('/chats/:id/leave', wrap(async (req, res) => {
  const chat = await member(req.params.id, req.user.id);
  if (chat.type === 'dm') fail(400, 'You cannot leave a direct message');
  await q(`DELETE FROM chat_members WHERE chat_id = $1 AND user_id = $2`, [chat.id, req.user.id]);
  if (chat.role === 'owner') {
    // Hand the chat to the longest-standing admin or member; delete it if nobody is left.
    const next = await one(
      `SELECT user_id FROM chat_members WHERE chat_id = $1 ORDER BY (role = 'admin') DESC, joined_at LIMIT 1`,
      [chat.id]
    );
    if (next) {
      await q(`UPDATE chat_members SET role = 'owner' WHERE chat_id = $1 AND user_id = $2`, [chat.id, next.user_id]);
      await q(`UPDATE chats SET owner_id = $2 WHERE id = $1`, [chat.id, next.user_id]);
    } else {
      await q(`DELETE FROM chats WHERE id = $1`, [chat.id]);
    }
  }
  realtime.toUsers([req.user.id], 'chat:removed', { chatId: chat.id });
  await broadcast(chat.id, 'chat:update', { chatId: chat.id });
  res.json({ ok: true });
}));

router.post('/chats/:id/members', wrap(async (req, res) => {
  const chat = await member(req.params.id, req.user.id);
  if (chat.type === 'dm' || !isAdmin(chat)) fail(403, 'Only admins can add people');
  const ids = (Array.isArray(req.body.userIds) ? req.body.userIds : []).map(String).slice(0, 100);
  const valid = ids.length ? (await q(`SELECT id FROM users WHERE id = ANY($1) AND NOT is_system`, [ids])).map((r) => r.id) : [];
  for (const uid of valid) {
    const added = await q(
      `INSERT INTO chat_members (chat_id, user_id, role, joined_at, last_read_at) VALUES ($1, $2, 'member', $3, 0)
       ON CONFLICT DO NOTHING RETURNING user_id`,
      [chat.id, uid, now()]
    );
    if (added.length) await notify({ userId: uid, actorId: req.user.id, type: 'added', chatId: chat.id, preview: chat.name });
  }
  await broadcast(chat.id, 'chat:update', { chatId: chat.id });
  res.json({ ok: true });
}));

router.patch('/chats/:id/members/:userId', wrap(async (req, res) => {
  const chat = await member(req.params.id, req.user.id);
  if (chat.type === 'dm' || chat.role !== 'owner') fail(403, 'Only the owner can change roles');
  const role = req.body.role === 'admin' ? 'admin' : 'member';
  const changed = await q(
    `UPDATE chat_members SET role = $3 WHERE chat_id = $1 AND user_id = $2 AND role <> 'owner' RETURNING user_id`,
    [chat.id, req.params.userId, role]
  );
  if (!changed.length) fail(404, 'Member not found');
  await broadcast(chat.id, 'chat:update', { chatId: chat.id });
  res.json({ ok: true });
}));

router.delete('/chats/:id/members/:userId', wrap(async (req, res) => {
  const chat = await member(req.params.id, req.user.id);
  if (chat.type === 'dm' || !isAdmin(chat)) fail(403, 'Only admins can remove people');
  const target = await one(`SELECT role FROM chat_members WHERE chat_id = $1 AND user_id = $2`, [chat.id, req.params.userId]);
  if (!target) fail(404, 'Member not found');
  if (target.role === 'owner' || (target.role === 'admin' && chat.role !== 'owner')) fail(403, 'You cannot remove this person');
  await q(`DELETE FROM chat_members WHERE chat_id = $1 AND user_id = $2`, [chat.id, req.params.userId]);
  realtime.toUsers([req.params.userId], 'chat:removed', { chatId: chat.id });
  await broadcast(chat.id, 'chat:update', { chatId: chat.id });
  res.json({ ok: true });
}));

router.post('/chats/:id/read', wrap(async (req, res) => {
  const chat = await member(req.params.id, req.user.id);
  const t = now();
  await q(`UPDATE chat_members SET last_read_at = $3 WHERE chat_id = $1 AND user_id = $2`, [chat.id, req.user.id, t]);
  if (chat.type !== 'channel') await broadcast(chat.id, 'chat:read', { chatId: chat.id, userId: req.user.id, at: t });
  res.json({ ok: true });
}));

// ---------- messages ----------
router.get('/chats/:id/messages', wrap(async (req, res) => {
  await member(req.params.id, req.user.id);
  const before = Number(req.query.before) > 0 ? Number(req.query.before) : Number.MAX_SAFE_INTEGER;
  const rows = await q(`${MSG_SQL} WHERE m.chat_id = $1 AND m.created_at < $2 ORDER BY m.created_at DESC LIMIT 40`, [req.params.id, before]);
  res.json(rows.reverse().map(messageShape));
}));

router.post('/chats/:id/messages', upload.single('media'), wrap(async (req, res) => {
  const chat = await member(req.params.id, req.user.id);
  if (chat.type === 'channel' && !isAdmin(chat)) fail(403, 'Only admins can post in this channel');
  const text = clean(req.body.text, 4000);
  if (!text && !req.file) fail(400, 'Message is empty');
  let replyTo = null;
  if (req.body.replyToId) {
    const target = await one(`SELECT id FROM messages WHERE id = $1 AND chat_id = $2`, [String(req.body.replyToId), chat.id]);
    replyTo = target && target.id;
  }
  const media = await saveMedia(req.file, req.user.id);
  const id = newId();
  const t = now();
  await q(
    `INSERT INTO messages (id, chat_id, sender_id, text, media_id, media_type, reply_to_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, chat.id, req.user.id, text, media && media.id, media && media.type, replyTo, t]
  );
  await q(`UPDATE chat_members SET last_read_at = $3 WHERE chat_id = $1 AND user_id = $2`, [chat.id, req.user.id, t]);
  const message = await getMessage(id);
  await broadcast(chat.id, 'message:new', message);
  res.status(201).json(message);
}));

async function ownMessage(id, userId) {
  const msg = await one(`SELECT * FROM messages WHERE id = $1 AND deleted_at IS NULL`, [id]);
  if (!msg) fail(404, 'Message not found');
  const chat = await member(msg.chat_id, userId);
  return { msg, chat };
}

router.patch('/messages/:id', wrap(async (req, res) => {
  const { msg } = await ownMessage(req.params.id, req.user.id);
  if (msg.sender_id !== req.user.id) fail(403, 'You can only edit your own messages');
  const text = clean(req.body.text, 4000);
  if (!text) fail(400, 'Message is empty');
  await q(`UPDATE messages SET text = $1, edited_at = $2 WHERE id = $3`, [text, now(), msg.id]);
  const message = await getMessage(msg.id);
  await broadcast(msg.chat_id, 'message:update', message);
  res.json(message);
}));

router.delete('/messages/:id', wrap(async (req, res) => {
  const { msg, chat } = await ownMessage(req.params.id, req.user.id);
  const adminRemoval = chat.type !== 'dm' && isAdmin(chat);
  if (msg.sender_id !== req.user.id && !adminRemoval) fail(403, 'You cannot delete this message');
  await q(`UPDATE messages SET deleted_at = $1, text = '', media_id = NULL, media_type = NULL, pinned = FALSE WHERE id = $2`, [now(), msg.id]);
  if (msg.media_id) await q(`DELETE FROM media WHERE id = $1`, [msg.media_id]);
  await q(`DELETE FROM message_reactions WHERE message_id = $1`, [msg.id]);
  const message = await getMessage(msg.id);
  await broadcast(msg.chat_id, 'message:update', message);
  res.json(message);
}));

const EMOJI = ['❤️', '👍', '😂', '😮', '😢', '🔥', '🎉', '👏'];
router.post('/messages/:id/react', wrap(async (req, res) => {
  const { msg } = await ownMessage(req.params.id, req.user.id);
  const emoji = String(req.body.emoji || '');
  if (!EMOJI.includes(emoji)) fail(400, 'Pick one of the reactions');
  const removed = await q(
    `DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3 RETURNING emoji`,
    [msg.id, req.user.id, emoji]
  );
  if (!removed.length) {
    // One reaction per person per message: a new one replaces the old one.
    await q(`DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2`, [msg.id, req.user.id]);
    await q(`INSERT INTO message_reactions (message_id, user_id, emoji, created_at) VALUES ($1, $2, $3, $4)`, [msg.id, req.user.id, emoji, now()]);
  }
  const message = await getMessage(msg.id);
  await broadcast(msg.chat_id, 'message:update', message);
  res.json(message);
}));

router.post('/messages/:id/pin', wrap(async (req, res) => {
  const { msg, chat } = await ownMessage(req.params.id, req.user.id);
  if (chat.type !== 'dm' && !isAdmin(chat)) fail(403, 'Only admins can pin messages');
  const pin = !msg.pinned;
  await q(`UPDATE messages SET pinned = FALSE WHERE chat_id = $1 AND pinned`, [msg.chat_id]);
  if (pin) await q(`UPDATE messages SET pinned = TRUE WHERE id = $1`, [msg.id]);
  await broadcast(msg.chat_id, 'chat:update', { chatId: msg.chat_id });
  res.json({ pinned: pin });
}));

module.exports = router;
