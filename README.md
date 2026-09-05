# ChatApp MVP — Telegram + Instagram Hybrid Foundation

A working app with two sides, like your idea calls for:

- **Chat side (Telegram-style):** accounts, 1-on-1 chat, group chat,
  message history, typing indicators, online status — all real-time.
- **Feed side (Instagram-style):** photo posts with captions, likes,
  comments, follow/unfollow, and profile pages with a post grid.

This is a **learning/starter foundation** for your startup idea, not a
finished product — see "What's still missing" below.

## Setup (choose one)

### Option A: Direct (no Docker)

1. **Install Node.js** if you don't have it: https://nodejs.org (LTS version).
2. Unzip this folder anywhere on your laptop.
3. Open a terminal **inside the `chatapp` folder** and run:
   ```
   npm install
   npm start
   ```
4. Open **http://localhost:3000** in your browser.

### Option B: Docker Desktop (recommended for sharing / deploying later)

1. **Install Docker Desktop:** see `DOCKER_SETUP.md` for detailed instructions
2. Unzip this folder anywhere on your laptop.
3. Open a terminal **inside the `chatapp` folder** and run:
   ```
   docker-compose up
   ```
4. Open **http://localhost:3000** in your browser.

### Testing (both options)

Open a **second browser window in Incognito/Private mode**, register a
second account there, and test: message between the two accounts, follow
each other, post a photo, like and comment on it.

## File structure (and why it's split this way)

```
chatapp/
  server.js          entry point — wires everything together
  db.js              the shared "database" (a JSON file) + save/load
  sockets.js          real-time layer: messages, typing, online status
  middleware/
    auth.js          checks your login token on every protected request
  routes/
    auth.js          POST /api/register, /api/login
    users.js         profiles, follow/unfollow, bio
    chats.js         chat list, creating chats, message history
    posts.js         feed, creating posts, likes, comments
  utils/
    id.js            generates random IDs for users/chats/posts
  public/            the frontend (plain HTML/CSS/JS — open index.html
                      mentally as the "app shell", app.js as the logic)
  uploads/           photos people post land here (created automatically)
  data.json          your "database" (created automatically on first run)
```

Splitting the backend this way mirrors how a real Node/Express app is
usually organized once it grows past a single file — each route file
owns one part of the product, and they all share the same `db.js`.

## How the two sides connect (and stay separate)

- **Messaging** (Socket.io) and the **feed** (plain REST) are intentionally
  separate systems — real chat apps and real feeds work differently under
  the hood (instant push vs. pull-to-refresh), so this keeps each piece
  simple instead of forcing both through one mechanism.
- **Following** someone (Instagram-style) and **messaging** someone
  (Telegram-style) are also separate: you can follow someone without
  chatting, or chat with someone without following them. That's the real
  Instagram/Telegram distinction, kept intact here.

## What's still missing on purpose

- Phone number verification (currently username/password)
- Stories / disappearing content
- Video posts (images only for now)
- A feed ranking algorithm (this one is purely chronological)
- Search/discovery — right now you find people via the "New chat" list or
  by clicking a post author's name
- Notifications (likes, comments, follows don't alert anyone yet)
- A real database — swap `data.json` for PostgreSQL once you have real users
- Encryption
- A mobile app — this is the web version; the same REST + Socket.io API
  can be called from React Native the same way this frontend calls it

## Where to make it yours

- `public/style.css` — colors, fonts, layout. `#101828` (navy) and
  `#E8A33D` (gold) are used consistently, so two find-and-replaces
  re-themes the whole app.
- `routes/posts.js` — this is where Stories, video, or a "for you" ranking
  would get added later.
- `routes/users.js` — this is where search/discovery would get added.

## Before you show this to anyone outside your laptop

Change `JWT_SECRET` in `middleware/auth.js` (or set it as an environment
variable) to a long random string — the placeholder is not safe to use in
anything public. Also note that uploaded photos are stored unencrypted on
whatever machine runs this server — fine for local testing, not fine for
production without real cloud storage.
