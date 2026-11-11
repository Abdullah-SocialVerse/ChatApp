# Hellohub

A social app that puts a feed and a messenger in one place.

**Feed side:** photo, video and text posts · hashtags and trending · likes, comments, saves ·
stories that vanish after 24 hours · Clips (a full-screen video feed) · profiles, follow/unfollow ·
search · activity alerts.

**Chat side:** direct messages, groups and broadcast channels · live delivery, typing and online
status · read receipts · replies, edits, deletes, reactions, pinned messages · photo and video
messages · public groups/channels anyone can find and join · admin roles.

Dark and light themes. Works on phones and desktops.

## How it is built

| Part | What it uses |
| --- | --- |
| Server | Node.js + Express (`server.js`, `src/`) |
| Live updates | Socket.io (`src/realtime.js`) |
| Database | PostgreSQL — tables are created automatically on start (`src/schema.sql`) |
| Web app | Plain HTML, CSS and JavaScript in `public/` — no build step |

Photos and videos are stored in the database, so nothing is lost when the server restarts.

```
server.js            starts everything
src/db.js            database connection + first-run setup
src/schema.sql       all tables
src/util.js          login check, uploads, shared helpers
src/realtime.js      live events
src/routes/auth.js   sign up, log in, account settings
src/routes/users.js  profiles, search, follows, activity
src/routes/posts.js  feed, posts, comments, hashtags, stories
src/routes/chats.js  chats, groups, channels, messages
public/              the web app (core.js, views.js, chat.js, main.js, styles.css)
```

## Run it on your computer

You need Node.js 20+ and a PostgreSQL database.

```
npm install
DATABASE_URL=postgres://user:password@localhost:5432/hellohub npm start
```

Then open http://localhost:3000.

## Deploy on Railway

1. Add a PostgreSQL database to the project.
2. On the app service set `DATABASE_URL` to `${{Postgres.DATABASE_URL}}`.
3. Point the service at this branch. Railway runs `node server.js` (see `railway.json`).

Optional: set `JWT_SECRET` to a long random string. If you do not, Hellohub creates one and keeps
it in the database.
