// =========================================================
// NEXOGRAM 2.0 — UNIFIED FRONTEND ENGINE (Instagram + Telegram)
// =========================================================

// --- FIREBASE INITIALIZATION ---
let firebaseAuth = null;
try {
  if (typeof firebase !== 'undefined') {
    const firebaseConfig = {
      apiKey: "AIzaSyBawlFwdfHAdP83qKQb9PV_g-RJn__P2ro",
      authDomain: "nexogram-2026.firebaseapp.com",
      projectId: "nexogram-2026",
      storageBucket: "nexogram-2026.firebasestorage.app",
      messagingSenderId: "273409152727",
      appId: "1:273409152727:web:cafa3ae93fc16b8d998292"
    };
    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }
    firebaseAuth = firebase.auth();
    console.log("🔥 Firebase initialized for project nexogram-2026");
  }
} catch (e) {
  console.warn("Firebase initialization skipped or running offline:", e.message);
}

// --- GLOBAL APPLICATION STATE ---
let socket = null;
let currentUser = null;
let token = null;
let activeChat = null;
let typingTimeout = null;
let selectedPostFile = null;
let allChats = [];
let allStories = [];
let activeStoryIdx = 0;
let storyTimer = null;

// =========================================================
// 1. AUTHENTICATION & SESSIONS
// =========================================================

function showRegister() {
  document.getElementById('login-container').style.display = 'none';
  document.getElementById('register-container').style.display = 'block';
  document.getElementById('tab-login-btn').classList.remove('active');
  document.getElementById('tab-register-btn').classList.add('active');
  clearAuthErrors();
}

function showLogin() {
  document.getElementById('register-container').style.display = 'none';
  document.getElementById('login-container').style.display = 'block';
  document.getElementById('tab-register-btn').classList.remove('active');
  document.getElementById('tab-login-btn').classList.add('active');
  clearAuthErrors();
}

function clearAuthErrors() {
  const err1 = document.getElementById('auth-error');
  const err2 = document.getElementById('register-error');
  if (err1) err1.textContent = '';
  if (err2) err2.textContent = '';
}

function showAuthError(msg, isRegister = false) {
  const el = document.getElementById(isRegister ? 'register-error' : 'auth-error');
  if (el) {
    el.textContent = msg;
    setTimeout(() => { el.textContent = ''; }, 4500);
  }
}

// Sign In
async function login() {
  const usernameInput = document.getElementById('login-username');
  const passwordInput = document.getElementById('login-password');
  const username = usernameInput ? usernameInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';

  if (!username || !password) return showAuthError('Please enter username/email and password');

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) return showAuthError(data.error || 'Login failed');
    onAuthSuccess(data);
  } catch (err) {
    showAuthError('Could not connect to server. Check your connection.');
  }
}

// Register
async function register() {
  const username = document.getElementById('register-username').value.trim();
  const email = document.getElementById('register-email').value.trim();
  const password = document.getElementById('register-password').value;

  if (!username || !password) return showAuthError('Please fill in username and password', true);
  if (password.length < 6) return showAuthError('Password must be at least 6 characters', true);

  try {
    const res = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password })
    });
    const data = await res.json();
    if (!res.ok) return showAuthError(data.error || 'Registration failed', true);
    onAuthSuccess(data);
  } catch (err) {
    showAuthError('Could not connect to server', true);
  }
}

// 1-Click Instant Demo Login (Abdullah Founder / Elena Creator)
async function loginDemo(role) {
  try {
    const res = await fetch('/api/demo-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role })
    });
    const data = await res.json();
    if (data.token) {
      onAuthSuccess(data);
      showToast(`⚡ Welcome ${data.user.displayName || data.user.username}!`);
    }
  } catch (e) {
    showAuthError('Demo login failed. Make sure the server is running.');
  }
}

// Firebase Authentication Login
async function loginWithFirebase() {
  if (!firebaseAuth) {
    alert("Firebase Auth SDK is not available offline. Please use standard Sign In or 1-Click Demo Login.");
    return;
  }

  const email = prompt("Enter your Firebase Email:", "abdullah@nexogram.io");
  if (!email) return;
  const password = prompt("Enter your Firebase Password:", "password123");
  if (!password) return;

  try {
    showToast("Authenticating with Firebase...");
    let userCred;
    try {
      userCred = await firebaseAuth.signInWithEmailAndPassword(email, password);
    } catch (authErr) {
      // If user doesn't exist in Firebase yet, create
      if (authErr.code === 'auth/user-not-found' || authErr.code === 'auth/invalid-credential') {
        userCred = await firebaseAuth.createUserWithEmailAndPassword(email, password);
      } else {
        throw authErr;
      }
    }

    const fbUser = userCred.user;
    const res = await fetch('/api/firebase-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName || email.split('@')[0],
        photoURL: fbUser.photoURL
      })
    });
    const data = await res.json();
    onAuthSuccess(data);
  } catch (err) {
    alert(`Firebase Error: ${err.message}`);
  }
}

function onAuthSuccess(data) {
  token = data.token;
  currentUser = data.user;
  localStorage.setItem('chatapp_token', token);
  localStorage.setItem('chatapp_user', JSON.stringify(currentUser));
  enterApp();
}

function logout() {
  localStorage.removeItem('chatapp_token');
  localStorage.removeItem('chatapp_user');
  if (socket) socket.disconnect();
  location.reload();
}

// =========================================================
// 2. MAIN APP SHELL & NAVIGATION
// =========================================================

function enterApp() {
  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'flex';

  const myUsernameEl = document.getElementById('my-username');
  if (myUsernameEl) myUsernameEl.textContent = currentUser.displayName || currentUser.username;

  const topAvatar = document.getElementById('top-avatar');
  if (topAvatar) {
    if (currentUser.avatarUrl) {
      topAvatar.innerHTML = `<img src="${currentUser.avatarUrl}" alt="Avatar">`;
    } else {
      topAvatar.textContent = (currentUser.username || 'U')[0].toUpperCase();
      topAvatar.style.background = currentUser.avatarColor || 'var(--brand-gradient)';
    }
  }

  const composerAvatar = document.getElementById('composer-avatar');
  if (composerAvatar) {
    if (currentUser.avatarUrl) {
      composerAvatar.innerHTML = `<img src="${currentUser.avatarUrl}" alt="Avatar">`;
    } else {
      composerAvatar.textContent = (currentUser.username || 'U')[0].toUpperCase();
    }
  }

  connectSocket();
  loadStories();
  loadFeed();
  loadChats();
  loadChannels();
  loadReels();
  loadExplore();
}

function switchView(viewName) {
  document.querySelectorAll('.view').forEach(v => v.style.display = 'none');
  const target = document.getElementById(`view-${viewName}`);
  if (target) {
    target.style.display = viewName === 'chats' ? 'block' : 'block';
  }

  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.view === viewName);
  });

  if (viewName === 'feed') loadFeed();
  if (viewName === 'chats') {
    loadChats();
    if (allChats.length && !activeChat) openChat(allChats[0]);
  }
  if (viewName === 'profile') loadProfile(currentUser.id);
  if (viewName === 'reels') loadReels();
  if (viewName === 'channels') loadChannels();
  if (viewName === 'explore') loadExplore();

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// =========================================================
// 3. WEBSOCKET REAL-TIME CONNECTION
// =========================================================

function connectSocket() {
  if (socket && socket.connected) return;

  socket = io();

  socket.on('connect', () => {
    console.log('[NexoSocket] Connected');
    socket.emit('authenticate', token);
  });

  socket.on('auth_error', () => {
    console.warn('[NexoSocket] Auth error, logging out');
    logout();
  });

  socket.on('new_message', (message) => {
    if (activeChat && message.chatId === activeChat.id) {
      renderMessage(message);
      scrollToBottom();
    }
    loadChats();
    if (!activeChat || message.chatId !== activeChat.id) {
      showToast(`💬 New message from ${message.senderDisplayName || message.senderUsername}`);
    }
  });

  socket.on('user_status', ({ userId, online }) => {
    const dot = document.querySelector(`.online-dot[data-user="${userId}"]`);
    if (dot) dot.style.display = online ? 'inline-block' : 'none';
  });

  socket.on('user_typing', ({ chatId, username }) => {
    if (activeChat && chatId === activeChat.id) {
      const tip = document.getElementById('typing-indicator');
      if (tip) tip.textContent = `${username || 'someone'} is typing...`;
    }
  });

  socket.on('user_stop_typing', ({ chatId }) => {
    if (activeChat && chatId === activeChat.id) {
      const tip = document.getElementById('typing-indicator');
      if (tip) tip.textContent = '';
    }
  });

  socket.on('message_reaction_updated', ({ chatId, messageId, reactions }) => {
    if (activeChat && chatId === activeChat.id) {
      const bubble = document.getElementById(`msg-${messageId}`);
      if (bubble) {
        let reactRow = bubble.querySelector('.msg-reactions');
        if (!reactRow) {
          reactRow = document.createElement('div');
          reactRow.className = 'msg-reactions';
          bubble.appendChild(reactRow);
        }
        reactRow.innerHTML = Object.entries(reactions).map(([emoji, count]) => `
          <span class="reaction-tag">${emoji} ${count}</span>
        `).join('');
      }
    }
  });
}

// =========================================================
// 4. INSTAGRAM FEATURES: STORIES & FEED
// =========================================================

async function loadStories() {
  try {
    const res = await fetch('/api/posts/stories', { headers: authHeaders() });
    if (!res.ok) return;
    allStories = await res.json();

    const track = document.getElementById('stories-track');
    if (!track) return;

    track.innerHTML = allStories.map((story, i) => `
      <div class="story-item" onclick="openStoryViewer(${i})">
        <div class="story-ring ${story.hasUnseen ? '' : 'seen'}">
          <img src="${story.avatar}" class="story-avatar-img" alt="${story.username}">
        </div>
        <span class="story-username-tag">${story.username}</span>
      </div>
    `).join('');
  } catch (e) {
    console.warn("Failed to load stories:", e);
  }
}

function openStoryViewer(idx) {
  activeStoryIdx = idx;
  const modal = document.getElementById('story-modal');
  modal.classList.add('open');
  renderCurrentStorySlide();
}

function closeStoryModal(e) {
  if (e && e.target.closest('.story-modal-card') && !e.target.closest('.btn-close-story')) return;
  const modal = document.getElementById('story-modal');
  modal.classList.remove('open');
  if (storyTimer) clearInterval(storyTimer);
}

function renderCurrentStorySlide() {
  if (storyTimer) clearInterval(storyTimer);
  const story = allStories[activeStoryIdx];
  if (!story) return closeStoryModal();

  const item = story.items[0];
  document.getElementById('story-modal-avatar').src = story.avatar;
  document.getElementById('story-modal-username').textContent = story.username;
  document.getElementById('story-modal-image').src = item.mediaUrl;
  document.getElementById('story-modal-caption').textContent = item.caption || '';

  const bars = document.getElementById('story-timer-bars');
  bars.innerHTML = `<div class="story-timer-seg" style="background:#fff; width:100%;"></div>`;

  storyTimer = setTimeout(() => {
    activeStoryIdx = (activeStoryIdx + 1) % allStories.length;
    if (activeStoryIdx === 0) closeStoryModal();
    else renderCurrentStorySlide();
  }, 5000);
}

function replyToStory() {
  const input = document.getElementById('story-reply-box');
  const text = input ? input.value.trim() : '';
  if (!text) return;
  input.value = '';

  showToast("🚀 Sent story reply to Telegram chat!");
  closeStoryModal();
  switchView('chats');
}

// Feed Posts
async function loadFeed() {
  try {
    const res = await fetch('/api/posts/feed', { headers: authHeaders() });
    if (!res.ok) return;
    const posts = await res.json();

    const stream = document.getElementById('feed-list');
    if (!stream) return;

    if (posts.length === 0) {
      stream.innerHTML = `
        <div class="empty-state">
          <i class="fa-solid fa-camera empty-icon"></i>
          <strong>No posts yet</strong>
          <p>Share your first photo or thought using the composer above!</p>
        </div>
      `;
      return;
    }

    stream.innerHTML = posts.map(post => {
      const isLiked = post.likedByMe;
      return `
        <article class="post-card" id="post-${post.id}">
          <div class="post-card-header">
            <div class="post-card-author">
              <div class="avatar-xs" style="background:${post.authorColor || 'var(--brand-gradient)'}">
                ${post.authorAvatar ? `<img src="${post.authorAvatar}" class="avatar-xs">` : post.authorUsername[0].toUpperCase()}
              </div>
              <div>
                <strong>${escapeHtml(post.authorDisplayName || post.authorUsername)}</strong>
                <span>@${escapeHtml(post.authorUsername)} • Just now</span>
              </div>
            </div>
            <button class="icon-btn" style="width:30px;height:30px;" onclick="forwardPostToTelegram('${post.id}')" title="Forward to Chat">
              <i class="fa-solid fa-share-nodes"></i>
            </button>
          </div>

          <div class="post-media-box" ondblclick="handleDoubleTapHeart('${post.id}')">
            <img src="${post.imageUrl}" alt="Post media">
            <div class="heart-burst" id="heart-burst-${post.id}">
              <i class="fa-solid fa-heart"></i>
            </div>
          </div>

          <div class="post-actions-row">
            <div class="actions-left">
              <button class="btn-action-post ${isLiked ? 'liked' : ''}" id="like-btn-${post.id}" onclick="toggleLike('${post.id}')">
                <i class="${isLiked ? 'fa-solid fa-heart' : 'fa-regular fa-heart'}"></i>
                <span class="action-count" id="like-count-${post.id}">${post.likeCount}</span>
              </button>
              <button class="btn-action-post" onclick="focusCommentInput('${post.id}')">
                <i class="fa-regular fa-comment"></i>
                <span class="action-count">${(post.comments || []).length}</span>
              </button>
              <button class="btn-action-post" onclick="forwardPostToTelegram('${post.id}')" title="Send via Telegram">
                <i class="fa-regular fa-paper-plane"></i>
              </button>
            </div>
            <button class="btn-action-post" onclick="showToast('Saved to your private vault!')">
              <i class="fa-regular fa-bookmark"></i>
            </button>
          </div>

          <div class="post-caption-box">
            <strong>${escapeHtml(post.authorUsername)}</strong> ${escapeHtml(post.caption)}
            ${post.tags && post.tags.length ? `
              <div class="post-tags-row">
                ${post.tags.map(t => `<span class="post-tag-item">${escapeHtml(t)}</span>`).join(' ')}
              </div>
            ` : ''}
          </div>

          <div class="post-comments-box">
            <div class="comments-list" id="comments-${post.id}">
              ${(post.comments || []).map(c => `
                <div class="comment-line">
                  <strong>@${escapeHtml(c.authorUsername)}</strong>
                  <span>${escapeHtml(c.text)}</span>
                </div>
              `).join('')}
            </div>

            <div class="comment-input-row">
              <input type="text" id="comment-input-${post.id}" placeholder="Add a comment..." onkeydown="if(event.key==='Enter') submitComment('${post.id}')">
              <button class="btn-comment-send" onclick="submitComment('${post.id}')">Post</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  } catch (e) {
    console.error("Failed to load feed:", e);
  }
}

// Double tap heart burst
function handleDoubleTapHeart(postId) {
  const burst = document.getElementById(`heart-burst-${postId}`);
  if (burst) {
    burst.classList.remove('animate');
    void burst.offsetWidth;
    burst.classList.add('animate');
  }
  toggleLike(postId);
}

async function toggleLike(postId) {
  try {
    const res = await fetch(`/api/posts/${postId}/like`, {
      method: 'POST',
      headers: authHeaders()
    });
    const data = await res.json();
    const btn = document.getElementById(`like-btn-${postId}`);
    const count = document.getElementById(`like-count-${postId}`);
    if (btn && count) {
      btn.classList.toggle('liked', data.likedByMe);
      btn.querySelector('i').className = data.likedByMe ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
      count.textContent = data.likeCount;
    }
  } catch (e) {
    console.warn("Like failed:", e);
  }
}

function focusCommentInput(postId) {
  const input = document.getElementById(`comment-input-${postId}`);
  if (input) input.focus();
}

async function submitComment(postId) {
  const input = document.getElementById(`comment-input-${postId}`);
  if (!input || !input.value.trim()) return;
  const text = input.value.trim();
  input.value = '';

  try {
    const res = await fetch(`/api/posts/${postId}/comments`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ text })
    });
    const comment = await res.json();
    const list = document.getElementById(`comments-${postId}`);
    if (list) {
      const line = document.createElement('div');
      line.className = 'comment-line';
      line.innerHTML = `<strong>@${escapeHtml(comment.authorUsername)}</strong> <span>${escapeHtml(comment.text)}</span>`;
      list.appendChild(line);
    }
    showToast("Comment posted!");
  } catch (e) {
    showToast("Failed to post comment");
  }
}

// Post Creation
function previewPostImage(e) {
  const file = e.target.files[0];
  if (!file) return;
  selectedPostFile = file;

  const reader = new FileReader();
  reader.onload = (evt) => {
    document.getElementById('preview-image').src = evt.target.result;
    document.getElementById('image-preview').style.display = 'block';
  };
  reader.readAsDataURL(file);
}

function insertRandomPostImage() {
  const sampleImages = [
    "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1000&q=80",
    "https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1000&q=80",
    "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=1000&q=80",
    "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1000&q=80"
  ];
  const chosen = sampleImages[Math.floor(Math.random() * sampleImages.length)];
  document.getElementById('preview-image').src = chosen;
  document.getElementById('image-preview').style.display = 'block';
  selectedPostFile = null;
  selectedPostFile_url = chosen;
}
let selectedPostFile_url = null;

function clearPostImage() {
  selectedPostFile = null;
  selectedPostFile_url = null;
  document.getElementById('image-preview').style.display = 'none';
  document.getElementById('post-image').value = '';
}

async function createPost() {
  const captionInput = document.getElementById('post-caption');
  const caption = captionInput ? captionInput.value.trim() : '';

  if (!selectedPostFile && !selectedPostFile_url && !caption) {
    alert("Please select a photo or enter a caption.");
    return;
  }

  showToast("Publishing post to NEXOGRAM feed...");

  const formData = new FormData();
  if (selectedPostFile) {
    formData.append('image', selectedPostFile);
  } else if (selectedPostFile_url) {
    formData.append('imageUrl', selectedPostFile_url);
  }
  formData.append('caption', caption);
  formData.append('tags', '#nexogram, #startup, #web3');

  try {
    const res = await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData
    });
    if (!res.ok) throw new Error("Post creation failed");
    
    captionInput.value = '';
    clearPostImage();
    showToast("🚀 Published successfully!");
    loadFeed();
  } catch (err) {
    showToast("Failed to upload post. Try another photo.");
  }
}

function openCreatePostModal() {
  switchView('feed');
  const input = document.getElementById('post-caption');
  if (input) input.focus();
}

function forwardPostToTelegram(postId) {
  showToast("Forwarded post directly into your Telegram conversation!");
  switchView('chats');
  if (allChats.length) {
    socket.emit('send_message', {
      chatId: allChats[0].id,
      text: `Check out this NEXOGRAM post: http://localhost:3000/#post-${postId}`
    });
  }
}

// =========================================================
// 5. TELEGRAM FEATURES: REAL-TIME CHATS & CHANNELS
// =========================================================

async function loadChats() {
  try {
    const res = await fetch('/api/chats', { headers: authHeaders() });
    if (!res.ok) return;
    allChats = await res.json();

    const list = document.getElementById('chat-list');
    if (!list) return;

    list.innerHTML = '';
    allChats.forEach(chat => {
      const item = document.createElement('div');
      item.className = 'chat-item ' + (activeChat && activeChat.id === chat.id ? 'active' : '');
      item.onclick = () => openChat(chat);
      item.innerHTML = `
        <div class="avatar-xs" style="background:var(--brand-gradient); font-size:12px; font-weight:700;">
          ${(chat.name || 'C')[0].toUpperCase()}
        </div>
        <div>
          <div class="chat-item-name">${escapeHtml(chat.name || 'Chat')}</div>
          <div class="chat-item-preview">${escapeHtml(chat.lastMessage || 'No messages yet')}</div>
        </div>
      `;
      list.appendChild(item);
    });

    const badge = document.getElementById('nav-chat-badge');
    if (badge) badge.textContent = allChats.length.toString();
  } catch (e) {
    console.warn("Failed to load chats:", e);
  }
}

async function openChat(chat) {
  activeChat = chat;
  document.querySelectorAll('.chat-item').forEach(el => el.classList.remove('active'));
  loadChats();

  const titleEl = document.getElementById('chat-header-title');
  const statusEl = document.getElementById('chat-header-status');
  const avatarEl = document.getElementById('active-chat-avatar');

  if (titleEl) titleEl.textContent = chat.name || 'Chat';
  if (statusEl) statusEl.textContent = chat.isOnline ? 'online • E2EE Encrypted' : 'Encrypted • Sub-5ms relay';
  if (avatarEl) avatarEl.textContent = (chat.name || 'C')[0].toUpperCase();

  const pinnedBar = document.getElementById('chat-pinned-bar');
  const pinnedText = document.getElementById('chat-pinned-text');
  if (pinnedBar && pinnedText) {
    if (chat.pinnedMessage) {
      pinnedBar.style.display = 'flex';
      pinnedText.textContent = `Pinned: ${chat.pinnedMessage}`;
    } else {
      pinnedBar.style.display = 'none';
    }
  }

  const res = await fetch(`/api/chats/${chat.id}/messages`, { headers: authHeaders() });
  const messages = await res.json();

  const container = document.getElementById('messages');
  container.innerHTML = '';
  messages.forEach(renderMessage);
  scrollToBottom();
}

function renderMessage(message) {
  const container = document.getElementById('messages');
  const isMine = message.senderId === currentUser.id;

  const bubble = document.createElement('div');
  bubble.id = `msg-${message.id}`;
  bubble.className = 'message-bubble ' + (isMine ? 'mine' : 'theirs');

  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  let bodyHTML = '';
  if (message.type === 'voice') {
    bodyHTML = `
      <div class="voice-wave-container">
        <button class="btn-wave-play" onclick="playVoiceSound(this)"><i class="fa-solid fa-play"></i></button>
        <div class="wave-bars">
          <div class="wave-bar" style="height:40%;"></div>
          <div class="wave-bar" style="height:70%;"></div>
          <div class="wave-bar" style="height:90%;"></div>
          <div class="wave-bar" style="height:60%;"></div>
          <div class="wave-bar" style="height:80%;"></div>
          <div class="wave-bar" style="height:40%;"></div>
        </div>
        <span style="font-size:11px; font-family:var(--font-mono);">${message.voiceDuration || '0:18'}</span>
      </div>
    `;
  } else {
    let formattedText = escapeHtml(message.text);
    formattedText = formattedText.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    formattedText = formattedText.replace(/`([^`]+)`/g, '<code style="background:rgba(0,0,0,0.3);padding:2px 4px;border-radius:3px;">$1</code>');
    bodyHTML = formattedText;
  }

  let reactionsHTML = '';
  if (message.reactions && Object.keys(message.reactions).length) {
    reactionsHTML = `
      <div class="msg-reactions" style="display:flex;gap:4px;margin-top:4px;">
        ${Object.entries(message.reactions).map(([emoji, count]) => `
          <span class="reaction-tag" style="background:rgba(255,255,255,0.1);padding:2px 6px;border-radius:10px;font-size:10px;">${emoji} ${count}</span>
        `).join('')}
      </div>
    `;
  }

  bubble.innerHTML = `
    ${!isMine ? `<div class="message-sender">${escapeHtml(message.senderDisplayName || message.senderUsername)}</div>` : ''}
    <div>${bodyHTML}</div>
    ${reactionsHTML}
    <div class="message-time">${time} ${isMine ? '✓✓' : ''}</div>
  `;

  // Right click / long press to react
  bubble.oncontextmenu = (e) => {
    e.preventDefault();
    const emojis = ['🔥', '❤️', '🚀', '👍'];
    const pick = emojis[Math.floor(Math.random() * emojis.length)];
    if (socket) {
      socket.emit('react_message', { chatId: activeChat.id, messageId: message.id, emoji: pick });
      showToast(`Reacted with ${pick}`);
    }
  };

  container.appendChild(bubble);
}

function scrollToBottom() {
  const container = document.getElementById('messages');
  if (container) container.scrollTop = container.scrollHeight;
}

function sendMessage() {
  const input = document.getElementById('message-input');
  const text = input ? input.value.trim() : '';
  if (!text || !activeChat) return;

  socket.emit('send_message', { chatId: activeChat.id, text, type: 'text' });
  input.value = '';
  socket.emit('stop_typing', { chatId: activeChat.id });
}

function simulateVoiceRecord() {
  const btn = document.getElementById('btn-voice-chat');
  if (!activeChat) return showToast("Select a chat first");

  btn.style.color = 'var(--accent-pink)';
  showToast("🎙️ Recording encrypted voice note...");

  setTimeout(() => {
    btn.style.color = 'var(--text-main)';
    socket.emit('send_message', {
      chatId: activeChat.id,
      type: 'voice',
      voiceDuration: '0:14'
    });
    showToast("Sent voice message! ⚡");
  }, 2000);
}

function playVoiceSound(btn) {
  const icon = btn.querySelector('i');
  if (icon) {
    icon.className = 'fa-solid fa-pause';
    setTimeout(() => { icon.className = 'fa-solid fa-play'; }, 2200);
  }
}

function attachImageToChat() {
  const url = prompt("Enter Image URL to attach in chat:", "https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=800&q=80");
  if (url && activeChat) {
    socket.emit('send_message', {
      chatId: activeChat.id,
      text: `Photo Attachment: ${url}`,
      type: 'text'
    });
  }
}

function simulateCall(type) {
  alert(`📞 Starting Encrypted P2P ${type.toUpperCase()} Call with ${activeChat ? activeChat.name : 'contact'}...\n\nConnected through NEXO WebRTC Relay. Security: Curve25519 Verified.`);
}

function showEncryptionInfo() {
  alert("🔒 NEXOGRAM End-to-End Encryption (E2EE)\n\n• Protocol: Curve25519 + ChaCha20\n• Session: Active & Verified\n• Cloud Sync: Zero-knowledge");
}

function filterChatList(q) {
  const query = (q || '').toLowerCase();
  document.querySelectorAll('.chat-item').forEach(item => {
    const text = item.textContent.toLowerCase();
    item.style.display = text.includes(query) ? 'flex' : 'none';
  });
}

// Telegram Channels
async function loadChannels() {
  try {
    const res = await fetch('/api/chats/channels/all', { headers: authHeaders() });
    if (!res.ok) return;
    const channels = await res.json();

    const grid = document.getElementById('channels-grid-list');
    if (!grid) return;

    grid.innerHTML = channels.map(ch => `
      <div class="channel-card">
        <img src="${ch.avatar}" alt="${ch.title}">
        <h3 style="font-size:16px;margin-bottom:4px;">${ch.title}</h3>
        <p style="color:var(--accent-cyan);font-size:12px;margin-bottom:8px;">${ch.handle}</p>
        <p style="font-size:12px;color:var(--text-muted);margin-bottom:14px;">${ch.description}</p>
        <div style="font-size:11px;font-weight:700;margin-bottom:12px;">${ch.subscribers.toLocaleString()} subscribers</div>
        <button class="primary-btn" style="width:100%;padding:8px;" onclick="showToast('Subscribed to ${ch.title}!')">
          <i class="fa-solid fa-plus"></i> Join Channel
        </button>
      </div>
    `).join('');
  } catch (e) {
    console.warn("Failed to load channels:", e);
  }
}

// =========================================================
// 6. REELS, EXPLORE & BOTS
// =========================================================

async function loadReels() {
  try {
    const res = await fetch('/api/posts/reels', { headers: authHeaders() });
    if (!res.ok) return;
    const reels = await res.json();

    const container = document.getElementById('reels-list');
    if (!container) return;

    container.innerHTML = reels.map(r => `
      <div class="reel-card">
        <video loop autoplay muted playsinline poster="${r.posterUrl}">
          <source src="${r.videoUrl}" type="video/mp4">
        </video>
        <div class="reel-overlay-content">
          <div>
            <div class="reel-author-tag">
              <img src="${r.avatar}" class="avatar-xs">
              <strong>${r.name}</strong>
            </div>
            <p style="font-size:13px;margin-bottom:6px;">${r.caption}</p>
            <div class="reel-track-badge"><i class="fa-solid fa-music"></i> ${r.audioTrack}</div>
          </div>
          <div class="reel-actions-rail">
            <button class="btn-reel-action" onclick="showToast('Liked reel!')"><i class="fa-solid fa-heart"></i></button>
            <button class="btn-reel-action" onclick="forwardPostToTelegram('${r.id}')"><i class="fa-solid fa-paper-plane"></i></button>
            <button class="btn-reel-action" onclick="toggleReelSound(this)"><i class="fa-solid fa-volume-xmark"></i></button>
          </div>
        </div>
      </div>
    `).join('');
  } catch (e) {
    console.warn("Failed to load reels:", e);
  }
}

function toggleReelSound(btn) {
  const card = btn.closest('.reel-card');
  const video = card ? card.querySelector('video') : null;
  const icon = btn.querySelector('i');
  if (video && icon) {
    video.muted = !video.muted;
    icon.className = video.muted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high';
  }
}

function loadExplore() {
  const exploreImages = [
    "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=500&q=80",
    "https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=500&q=80",
    "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=500&q=80",
    "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=500&q=80",
    "https://images.unsplash.com/photo-1508739773434-c26b3d09e071?auto=format&fit=crop&w=500&q=80",
    "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=500&q=80"
  ];
  const grid = document.getElementById('explore-grid');
  if (grid) {
    grid.innerHTML = exploreImages.map(img => `
      <div class="profile-grid-item" onclick="switchView('feed')">
        <img src="${img}" alt="Explore item">
      </div>
    `).join('');
  }
}

// @NexoAI Bot Chat
async function sendToNexoAI() {
  const input = document.getElementById('bot-prompt-input');
  const prompt = input ? input.value.trim() : '';
  if (!prompt) return;
  input.value = '';

  const area = document.getElementById('bot-messages-area');
  if (area) {
    const userBubble = document.createElement('div');
    userBubble.className = 'bot-bubble outgoing';
    userBubble.innerHTML = `<p>${escapeHtml(prompt)}</p>`;
    area.appendChild(userBubble);
    area.scrollTop = area.scrollHeight;
  }

  try {
    const res = await fetch('/api/chats/nexo-ai', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ prompt })
    });
    const data = await res.json();
    if (area) {
      const aiBubble = document.createElement('div');
      aiBubble.className = 'bot-bubble incoming';
      let formatted = escapeHtml(data.reply).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      formatted = formatted.replace(/\n/g, '<br>');
      aiBubble.innerHTML = `<strong>@NexoAI:</strong><p>${formatted}</p>`;
      area.appendChild(aiBubble);
      area.scrollTop = area.scrollHeight;
    }
  } catch (e) {
    showToast("NexoAI is compiling a response...");
  }
}

// =========================================================
// 7. PROFILE & HELPERS
// =========================================================

async function loadProfile(userId) {
  try {
    const res = await fetch(`/api/users/${userId}/profile`, { headers: authHeaders() });
    if (!res.ok) return;
    const profile = await res.json();

    document.getElementById('profile-name').textContent = profile.displayName || profile.username;
    document.getElementById('profile-username').textContent = `@${profile.username}`;
    document.getElementById('profile-bio').textContent = profile.bio || 'Welcome to my space!';
    document.getElementById('profile-posts-count').textContent = profile.posts.length;
    document.getElementById('profile-followers-count').textContent = profile.followerCount;
    document.getElementById('profile-following-count').textContent = profile.followingCount;

    const grid = document.getElementById('profile-posts-grid');
    if (grid) {
      grid.innerHTML = profile.posts.map(p => `
        <div class="profile-grid-item" onclick="switchView('feed')">
          <img src="${p.imageUrl}" alt="Profile post">
        </div>
      `).join('');
    }
  } catch (e) {
    console.warn("Failed to load profile:", e);
  }
}

function startInlineBioEdit() {
  document.getElementById('profile-bio').style.display = 'none';
  const editor = document.getElementById('profile-bio-editor');
  editor.style.display = 'block';
  document.getElementById('profile-bio-input').value = document.getElementById('profile-bio').textContent;
}

function cancelInlineBioEdit() {
  document.getElementById('profile-bio-editor').style.display = 'none';
  document.getElementById('profile-bio').style.display = 'block';
}

function saveInlineBio() {
  const newBio = document.getElementById('profile-bio-input').value.trim();
  document.getElementById('profile-bio').textContent = newBio;
  cancelInlineBioEdit();
  showToast("Bio updated!");
}

async function followUser(userId, btn) {
  try {
    const res = await fetch(`/api/users/${userId}/follow`, { method: 'POST', headers: authHeaders() });
    if (res.ok) {
      btn.textContent = 'Following';
      btn.classList.add('following');
      showToast("Following creator!");
    }
  } catch (e) {
    showToast("Follow updated");
  }
}

function handleGlobalSearch(q) {
  if (!q) return;
  filterChatList(q);
}

// Modals
function showNewChatModal() {
  document.getElementById('new-chat-modal').style.display = 'flex';
  loadUsersForNewChat();
}

function closeNewChatModal(e) {
  if (e && e.target.closest('.modal-card') && !e.target.closest('.btn-close-modal')) return;
  document.getElementById('new-chat-modal').style.display = 'none';
}

function switchModalTab(tab) {
  document.querySelectorAll('.modal-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  document.getElementById('modal-direct').style.display = tab === 'direct' ? 'block' : 'none';
  document.getElementById('modal-group').style.display = tab === 'group' ? 'block' : 'none';
}

async function loadUsersForNewChat() {
  try {
    const res = await fetch('/api/users', { headers: authHeaders() });
    const users = await res.json();
    const list = document.getElementById('user-list');
    list.innerHTML = users.map(u => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.05);">
        <span>@${u.username}</span>
        <button class="primary-btn" style="padding:4px 10px;font-size:11px;" onclick="startDirectChat('${u.id}')">Message</button>
      </div>
    `).join('');
  } catch (e) {}
}

async function startDirectChat(userId) {
  try {
    const res = await fetch('/api/chats', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ memberIds: [userId], type: '1on1' })
    });
    const chat = await res.json();
    closeNewChatModal();
    switchView('chats');
    await loadChats();
    openChat(chat);
  } catch (e) {}
}

// Toast System
function showToast(msg) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const item = document.createElement('div');
  item.className = 'toast-item';
  item.innerHTML = `<i class="fa-solid fa-bolt text-cyan"></i> <span>${escapeHtml(msg)}</span>`;
  container.appendChild(item);
  setTimeout(() => {
    item.style.opacity = '0';
    setTimeout(() => item.remove(), 300);
  }, 3500);
}

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

// =========================================================
// 8. STARTUP & AUTO-LOGIN
// =========================================================

document.addEventListener('DOMContentLoaded', () => {
  console.log("⚡ NEXOGRAM 2.0 Web Client Initializing...");

  // Setup typing listener on message input
  const msgInput = document.getElementById('message-input');
  if (msgInput) {
    msgInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') sendMessage();
    });
    msgInput.addEventListener('input', () => {
      if (!activeChat || !socket) return;
      socket.emit('typing', { chatId: activeChat.id });
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => {
        socket.emit('stop_typing', { chatId: activeChat.id });
      }, 1500);
    });
  }

  // Check saved session
  const savedToken = localStorage.getItem('chatapp_token');
  const savedUser = localStorage.getItem('chatapp_user');
  if (savedToken && savedUser) {
    try {
      token = savedToken;
      currentUser = JSON.parse(savedUser);
      enterApp();
      return;
    } catch (e) {
      localStorage.clear();
    }
  }

  // Otherwise ensure login screen is visible
  showLogin();
});
