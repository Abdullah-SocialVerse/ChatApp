const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db, saveDB } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { generateId } = require('../utils/id');

const router = express.Router();
router.use(authenticateToken);

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, generateId() + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image files are allowed'));
    }
    cb(null, true);
  }
});

// Format post for client
function formatPost(post, viewerId) {
  const author = db.users.find(u => u.id === post.authorId);
  const comments = (db.comments || [])
    .filter(c => c.postId === post.id)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(c => {
      const commentAuthor = db.users.find(u => u.id === c.authorId);
      return { 
        ...c, 
        authorUsername: commentAuthor ? commentAuthor.username : 'Unknown',
        authorAvatar: commentAuthor ? commentAuthor.avatarUrl : null
      };
    });

  const imgUrl = post.imageFilename 
    ? (post.imageFilename.startsWith('http') ? post.imageFilename : `/uploads/${post.imageFilename}`)
    : (post.imageUrl || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1000&q=80');

  return {
    id: post.id,
    authorId: post.authorId,
    authorUsername: author ? author.username : (post.authorUsername || 'NexoCreator'),
    authorDisplayName: author ? (author.displayName || author.username) : 'Nexo Creator',
    authorAvatar: author ? (author.avatarUrl || null) : null,
    authorColor: author ? author.avatarColor : '#8b5cf6',
    imageUrl: imgUrl,
    caption: post.caption || '',
    tags: post.tags || ['#nexogram'],
    createdAt: post.createdAt,
    likeCount: (post.likedBy || []).length,
    likedByMe: (post.likedBy || []).includes(viewerId),
    comments
  };
}

// GET FEED (Followed + Global Feed so new users always have content)
router.get('/feed', (req, res) => {
  const followingIds = (db.follows || []).filter(f => f.followerId === req.user.id).map(f => f.followingId);
  const visibleAuthorIds = new Set([req.user.id, ...followingIds]);

  let posts = (db.posts || [])
    .filter(p => visibleAuthorIds.has(p.authorId))
    .sort((a, b) => b.createdAt - a.createdAt);

  // If feed has few posts, include global trending posts
  if (posts.length < 5) {
    posts = [...db.posts].sort((a, b) => b.createdAt - a.createdAt);
  }

  res.json(posts.map(p => formatPost(p, req.user.id)));
});

// CREATE POST (Supports file upload OR direct image URL)
router.post('/', upload.single('image'), (req, res) => {
  let imageFilename = req.file ? req.file.filename : null;
  const imageUrl = req.body.imageUrl || null;

  if (!imageFilename && !imageUrl) {
    // Default fallback image if text-only
    imageFilename = 'default.jpg';
  }

  const post = {
    id: generateId(),
    authorId: req.user.id,
    imageFilename: imageFilename || imageUrl,
    imageUrl: imageUrl,
    caption: String(req.body.caption || '').slice(0, 500),
    tags: req.body.tags ? (Array.isArray(req.body.tags) ? req.body.tags : req.body.tags.split(',').map(t => t.trim())) : ['#nexogram'],
    createdAt: Date.now(),
    likedBy: []
  };

  db.posts.unshift(post);
  saveDB(db);

  res.status(201).json(formatPost(post, req.user.id));
});

// TOGGLE LIKE
router.post('/:id/like', (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });

  post.likedBy = post.likedBy || [];
  const idx = post.likedBy.indexOf(req.user.id);
  if (idx === -1) post.likedBy.push(req.user.id);
  else post.likedBy.splice(idx, 1);
  saveDB(db);

  res.json({ likeCount: post.likedBy.length, likedByMe: idx === -1 });
});

// ADD COMMENT
router.post('/:id/comments', (req, res) => {
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Comment text is required' });

  db.comments = db.comments || [];
  const comment = {
    id: generateId(),
    postId: post.id,
    authorId: req.user.id,
    text: text.slice(0, 300),
    createdAt: Date.now()
  };
  db.comments.push(comment);
  saveDB(db);

  const author = db.users.find(u => u.id === req.user.id);
  res.status(201).json({ ...comment, authorUsername: author.username });
});

// STORIES (Instagram Stories Feature)
router.get('/stories', (req, res) => {
  db.stories = db.stories || [
    {
      id: 'story_1',
      username: 'Your story',
      isMe: true,
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
      hasUnseen: false,
      items: [{ mediaUrl: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=800&q=80', caption: 'Launching NEXOGRAM Live! 🔥' }]
    },
    {
      id: 'story_2',
      username: 'Elena',
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80',
      hasUnseen: true,
      items: [{ mediaUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80', caption: 'Cyberpunk visuals in Tokyo 🌌' }]
    },
    {
      id: 'story_3',
      username: 'Sophia',
      avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=300&q=80',
      hasUnseen: true,
      items: [{ mediaUrl: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=80', caption: 'AI neural synthesis testing ⚡' }]
    }
  ];
  res.json(db.stories);
});

// REELS (Instagram Reels Feature)
router.get('/reels', (req, res) => {
  const reels = [
    {
      id: 'reel_1',
      author: 'Elena_Rostova',
      name: 'Elena Rostova',
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
      videoUrl: 'https://assets.mixkit.co/videos/preview/mixkit-futuristic-city-with-neon-lights-and-flying-cars-42861-large.mp4',
      posterUrl: 'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?auto=format&fit=crop&w=800&q=80',
      caption: 'The next billion-dollar social architecture. Fast & visual. ⚡ #nexogram #reels',
      audioTrack: 'Cyberpunk Horizons - Original Mix',
      likes: '142K',
      comments: '3,210',
      shares: '12.4K'
    },
    {
      id: 'reel_2',
      author: 'Abdullah',
      name: 'Abdullah (Founder)',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
      videoUrl: 'https://assets.mixkit.co/videos/preview/mixkit-set-of-plateaus-seen-from-the-sky-in-a-sunset-26070-large.mp4',
      posterUrl: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=800&q=80',
      caption: 'Golden hour drone cruise. Building the future. 🏔️ #founder #nexus',
      audioTrack: 'Sunset Echoes - Chillwave',
      likes: '89.5K',
      comments: '1,540',
      shares: '6.8K'
    }
  ];
  res.json(reels);
});

module.exports = router;
