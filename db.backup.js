// ============================================
// SHARED DATABASE
// One JSON file acting as the "database" for the whole app. Every route
// file imports { db, saveDB } from here so they're all reading/writing
// the same in-memory object, which gets flushed to disk on every change.
// ============================================

const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'data.json');

function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    const initial = { users: [], chats: [], messages: [], posts: [], comments: [], follows: [] };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  // Fill in collections that didn't exist yet if you're upgrading from
  // the chat-only version of this project.
  data.posts = data.posts || [];
  data.comments = data.comments || [];
  data.follows = data.follows || [];
  return data;
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

const db = loadDB();

module.exports = { db, saveDB };
