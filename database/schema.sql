-- ============================================================
-- ChatApp Advanced Database Schema
-- PostgreSQL foundation for social + messaging features
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    avatar_color TEXT NOT NULL DEFAULT '#5865F2',
    avatar_url TEXT,
    created_at BIGINT NOT NULL,
    online BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen BIGINT
);

CREATE INDEX IF NOT EXISTS idx_users_username
ON users (LOWER(username));


-- ============================================================
-- CHATS
-- ============================================================

CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('1on1', 'group', 'channel')),
    name TEXT,
    description TEXT,
    avatar_url TEXT,
    owner_id TEXT,
    created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chats_owner
ON chats(owner_id);


-- ============================================================
-- CHAT MEMBERS
-- ============================================================

CREATE TABLE IF NOT EXISTS chat_members (
    chat_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member'
        CHECK (role IN ('owner', 'admin', 'member')),
    joined_at BIGINT NOT NULL,

    PRIMARY KEY (chat_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_members_user
ON chat_members(user_id);


-- ============================================================
-- MESSAGES
-- ============================================================

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    message_type TEXT NOT NULL DEFAULT 'text',
    reply_to_id TEXT,
    forwarded_from_id TEXT,
    created_at BIGINT NOT NULL,
    edited_at BIGINT,
    deleted_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_messages_chat_time
ON messages(chat_id, created_at);

CREATE INDEX IF NOT EXISTS idx_messages_sender
ON messages(sender_id);


-- ============================================================
-- MESSAGE REACTIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS message_reactions (
    message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    reaction TEXT NOT NULL,
    created_at BIGINT NOT NULL,

    PRIMARY KEY (message_id, user_id, reaction)
);


-- ============================================================
-- POSTS
-- ============================================================

CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL,
    updated_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_posts_author_time
ON posts(author_id, created_at);


-- ============================================================
-- POST MEDIA
-- ============================================================

CREATE TABLE IF NOT EXISTS post_media (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    media_type TEXT NOT NULL DEFAULT 'image',
    position INTEGER NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_post_media_post
ON post_media(post_id);


-- ============================================================
-- POST LIKES
-- ============================================================

CREATE TABLE IF NOT EXISTS post_likes (
    post_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at BIGINT NOT NULL,

    PRIMARY KEY (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_post_likes_user
ON post_likes(user_id);


-- ============================================================
-- COMMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    parent_comment_id TEXT,
    text TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_comments_post
ON comments(post_id, created_at);


-- ============================================================
-- FOLLOWS
-- ============================================================

CREATE TABLE IF NOT EXISTS follows (
    follower_id TEXT NOT NULL,
    following_id TEXT NOT NULL,
    created_at BIGINT NOT NULL,

    PRIMARY KEY (follower_id, following_id)
);

CREATE INDEX IF NOT EXISTS idx_follows_following
ON follows(following_id);


-- ============================================================
-- STORIES
-- ============================================================

CREATE TABLE IF NOT EXISTS stories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    media_url TEXT NOT NULL,
    media_type TEXT NOT NULL DEFAULT 'image',
    caption TEXT NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stories_user_time
ON stories(user_id, created_at);


-- ============================================================
-- STORY VIEWS
-- ============================================================

CREATE TABLE IF NOT EXISTS story_views (
    story_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    viewed_at BIGINT NOT NULL,

    PRIMARY KEY (story_id, user_id)
);


-- ============================================================
-- SAVED POSTS
-- ============================================================

CREATE TABLE IF NOT EXISTS saved_posts (
    post_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at BIGINT NOT NULL,

    PRIMARY KEY (post_id, user_id)
);


-- ============================================================
-- NOTIFICATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    actor_id TEXT,
    type TEXT NOT NULL,
    post_id TEXT,
    comment_id TEXT,
    message_id TEXT,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_time
ON notifications(user_id, created_at DESC);


-- ============================================================
-- BLOCKS
-- ============================================================

CREATE TABLE IF NOT EXISTS user_blocks (
    blocker_id TEXT NOT NULL,
    blocked_id TEXT NOT NULL,
    created_at BIGINT NOT NULL,

    PRIMARY KEY (blocker_id, blocked_id)
);


-- ============================================================
-- HASHTAGS
-- ============================================================

CREATE TABLE IF NOT EXISTS hashtags (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS post_hashtags (
    post_id TEXT NOT NULL,
    hashtag_id TEXT NOT NULL,

    PRIMARY KEY (post_id, hashtag_id)
);


-- ============================================================
-- PRIVATE ACCOUNT / FOLLOW REQUESTS
-- ============================================================

CREATE TABLE IF NOT EXISTS follow_requests (
    requester_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    created_at BIGINT NOT NULL,

    PRIMARY KEY (requester_id, target_id)
);


-- ============================================================
-- PINNED MESSAGES
-- ============================================================

CREATE TABLE IF NOT EXISTS pinned_messages (
    chat_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    pinned_by TEXT NOT NULL,
    created_at BIGINT NOT NULL,

    PRIMARY KEY (chat_id, message_id)
);


-- ============================================================
-- MESSAGE READ STATUS
-- ============================================================

CREATE TABLE IF NOT EXISTS message_reads (
    message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    read_at BIGINT NOT NULL,

    PRIMARY KEY (message_id, user_id)
);