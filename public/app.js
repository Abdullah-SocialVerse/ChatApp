// ============================================
// CHAT APP — FRONTEND LOGIC
// One file, organized by section. Ctrl+F the banner comments to jump
// straight to auth / chat / feed / profile / modal code.
// ============================================

let socket = null;
let currentUser = null;
let token = null;
let activeChat = null;
let typingTimeout = null;
let selectedPostImage = null;
let selectedGroupMembers = new Set();

// ---------- AUTH ----------

function showRegister() {
  document.getElementById('login-form').style.display = 'none';
  document.getElementById('register-form').style.display = 'block';
}

function showLogin() {
  document.getElementById('register-form').style.display = 'none';
  document.getElementById('login-form').style.display = 'block';
}

function showError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  setTimeout(() => { el.textContent = ''; }, 4000);
}

async function register() {
  const username = document.getElementById('register-username').value.trim();
  const password = document.getElementById('register-password').value;
  if (!username || !password) return showError('Fill in all fields');

  try {
    const res = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) return showError(data.error);
    onAuthSuccess(data);
  } catch (err) {
    showError('Could not connect to server');
  }
}

async function login() {
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  if (!username || !password) return showError('Fill in all fields');

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) return showError(data.error);
    onAuthSuccess(data);
  } catch (err) {
    showError('Could not connect to server');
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

// ---------- APP SHELL / NAVIGATION ----------

function enterApp() {
  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'flex';
  document.getElementById('my-username').textContent = currentUser.username;

  connectSocket();
  loadChats();
}

function switchView(view) {
  document.querySelectorAll('.view').forEach(v => v.style.display = 'none');
  document.getElementById('view-' + view).style.display = view === 'chats' ? 'flex' : 'block';
  document.querySelectorAll('.nav-tab').forEach(t => t.classList.toggle('active', t.dataset.view === view));

  if (view === 'feed') loadFeed();
  if (view === 'profile') loadProfile(currentUser.id);
}

function connectSocket() {
  socket = io();

  socket.on('connect', () => socket.emit('authenticate', token));
  socket.on('auth_error', () => logout());

  socket.on('new_message', (message) => {
    if (activeChat && message.chatId === activeChat.id) {
      renderMessage(message);
      scrollToBottom();
    }
    loadChats(); // refresh sidebar preview/order
  });

  socket.on('user_status', ({ userId, online }) => {
    const dot = document.querySelector(`.online-dot[data-user="${userId}"]`);
    if (dot) dot.style.display = online ? 'inline-block' : 'none';
  });

  socket.on('user_typing', ({ chatId }) => {
    if (activeChat && chatId === activeChat.id) {
      document.getElementById('typing-indicator').textContent = 'typing...';
    }
  });

  socket.on('user_stop_typing', ({ chatId }) => {
    if (activeChat && chatId === activeChat.id) {
      document.getElementById('typing-indicator').textContent = '';
    }
  });
}

// ---------- CHATS ----------

async function loadChats() {
  const res = await fetch('/api/chats', { headers: authHeaders() });
  const chats = await res.json();

  const list = document.getElementById('chat-list');
  list.innerHTML = '';

  chats.forEach(chat => {
    const item = document.createElement('div');
    item.className = 'chat-item' + (activeChat && activeChat.id === chat.id ? ' active' : '');
    item.onclick = () => openChat(chat);
    item.innerHTML = `
      <div class="chat-item-name">${escapeHtml(chat.name || 'Chat')}</div>
      <div class="chat-item-preview">${escapeHtml(chat.lastMessage || 'No messages yet')}</div>
    `;
    list.appendChild(item);
  });
}

async function openChat(chat) {
  activeChat = chat;

  document.getElementById('chat-header').textContent = chat.name || 'Chat';
  document.getElementById('message-input').disabled = false;
  document.getElementById('send-btn').disabled = false;

  loadChats(); // refresh the 'active' highlight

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
  bubble.className = 'message-bubble ' + (isMine ? 'mine' : 'theirs');

  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  bubble.innerHTML = `
    ${!isMine && activeChat.type === 'group' ? `<div class="message-sender">${escapeHtml(message.senderUsername)}</div>` : ''}
    <div>${escapeHtml(message.text)}</div>
    <div class="message-time">${time}</div>
  `;

  container.appendChild(bubble);
}

function scrollToBottom() {
  const container = document.getElementById('messages');
  container.scrollTop = container.scrollHeight;
}

function sendMessage() {
  const input = document.getElementById('message-input');
  const text = input.value.trim();
  if (!text || !activeChat) return;

  socket.emit('send_message', { chatId: activeChat.id, text });
  input.value = '';
  socket.emit('stop_typing', { chatId: activeChat.id });
}

// ---------- NEW CHAT / NEW GROUP MODAL ----------

async function showNewChatModal() {
  const res = await fetch('/api/users', { headers: authHeaders() });
  const users = await res.json();
  selectedGroupMembers = new Set();

  renderDirectUserList(users);
  renderGroupUserList(users);
  switchModalTab('direct');

  document.getElementById('new-chat-modal').style.display = 'flex';
}

function closeNewChatModal() {
  document.getElementById('new-chat-modal').style.display = 'none';
}

function switchModalTab(tab) {
  document.querySelectorAll('.modal-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  document.getElementById('modal-direct').style.display = tab === 'direct' ? 'block' : 'none';
  document.getElementById('modal-group').style.display = tab === 'group' ? 'block' : 'none';
}

function renderDirectUserList(users) {
  const list = document.getElementById('user-list');
  list.innerHTML = '';

  if (users.length === 0) {
    list.innerHTML = '<p class="empty-feed">No other users yet. Register a second account (in an incognito window) to test this.</p>';
    return;
  }

  users.forEach(user => {
    const item = document.createElement('div');
    item.className = 'user-list-item';
    item.innerHTML = `
      <span class="user-list-name" onclick="viewProfile('${user.id}'); closeNewChatModal();">
        ${escapeHtml(user.username)}
        <span class="online-dot" data-user="${user.id}" style="display:${user.online ? 'inline-block' : 'none'}"></span>
      </span>
      <button class="message-btn" onclick="startChat('${user.id}')">Message</button>
    `;
    list.appendChild(item);
  });
}

function renderGroupUserList(users) {
  const list = document.getElementById('group-user-list');
  list.innerHTML = '';

  users.forEach(user => {
    const item = document.createElement('label');
    item.className = 'user-list-item group-checkbox-item';
    item.innerHTML = `
      <span>${escapeHtml(user.username)}</span>
      <input type="checkbox" value="${user.id}" onchange="toggleGroupMember('${user.id}', this.checked)">
    `;
    list.appendChild(item);
  });
}

function toggleGroupMember(userId, checked) {
  if (checked) selectedGroupMembers.add(userId);
  else selectedGroupMembers.delete(userId);
}

function showGroupError(msg) {
  const el = document.getElementById('group-error');
  el.textContent = msg;
  setTimeout(() => { el.textContent = ''; }, 4000);
}

async function startChat(otherUserId) {
  const res = await fetch('/api/chats', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ memberIds: [otherUserId], type: '1on1' })
  });
  const chat = await res.json();
  closeNewChatModal();
  switchView('chats');
  await loadChats();
  openChat(chat);
}

async function createGroup() {
  const name = document.getElementById('group-name-input').value.trim();
  if (!name) return showGroupError('Give the group a name');
  if (selectedGroupMembers.size === 0) return showGroupError('Pick at least one person');

  const res = await fetch('/api/chats', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ memberIds: [...selectedGroupMembers], type: 'group', name })
  });
  const data = await res.json();
  if (!res.ok) return showGroupError(data.error);

  document.getElementById('group-name-input').value = '';
  selectedGroupMembers = new Set();

  closeNewChatModal();
  switchView('chats');
  await loadChats();
  openChat(data);
}

// ---------- FEED (Instagram-style side) ----------

async function loadFeed() {
  const res = await fetch('/api/posts/feed', { headers: authHeaders() });
  const posts = await res.json();

  const list = document.getElementById('feed-list');
  list.innerHTML = '';

  if (posts.length === 0) {
    list.innerHTML = '<p class="empty-feed">No posts yet. Follow people from their profile, or share your first photo above.</p>';
    return;
  }

  posts.forEach(post => list.appendChild(renderPost(post)));
}

function renderPost(post) {
  const el = document.createElement('div');
  el.className = 'post-card';

  const time = new Date(post.createdAt).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const commentsHtml = post.comments
    .map(c => `<div class="post-comment"><b>${escapeHtml(c.authorUsername)}</b> ${escapeHtml(c.text)}</div>`)
    .join('');

  const deleteButton = post.authorId === currentUser.id
    ? `<button class="delete-post-btn" onclick="deletePost('${post.id}')">Delete</button>`
    : '';

  el.innerHTML = `
    <div class="post-header">
      <span class="post-author" onclick="viewProfile('${post.authorId}')">${escapeHtml(post.authorUsername)}</span>
      <span class="post-time">${time}</span>
      ${deleteButton}
    </div>
    <img class="post-image" src="${post.imageUrl}" alt="">
    <div class="post-actions">
      <button class="like-btn ${post.likedByMe ? 'liked' : ''}" onclick="toggleLike('${post.id}', this)">
        ${post.likedByMe ? 'Liked' : 'Like'} (<span class="like-count">${post.likeCount}</span>)
      </button>
    </div>
    ${post.caption ? `<div class="post-caption"><b>${escapeHtml(post.authorUsername)}</b> ${escapeHtml(post.caption)}</div>` : ''}
    <div class="post-comments">${commentsHtml}</div>
    <div class="post-comment-input">
      <input type="text" placeholder="Add a comment..." onkeypress="if(event.key==='Enter') submitComment('${post.id}', this)">
    </div>
  `;

  return el;
}

async function toggleLike(postId, btnEl) {
  const res = await fetch(`/api/posts/${postId}/like`, {
    method: 'POST',
    headers: authHeaders()
  });

  const data = await res.json();

  btnEl.classList.toggle('liked', data.likedByMe);
  btnEl.innerHTML = `${data.likedByMe ? 'Liked' : 'Like'} (<span class="like-count">${data.likeCount}</span>)`;
}  
async function submitComment(postId, inputEl) {
  const text = inputEl.value.trim();
  if (!text) return;

  const res = await fetch(`/api/posts/${postId}/comments`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ text })
  });
  const comment = await res.json();

  const commentsContainer = inputEl.closest('.post-card').querySelector('.post-comments');
  const div = document.createElement('div');
  div.className = 'post-comment';
  div.innerHTML = `<b>${escapeHtml(comment.authorUsername)}</b> ${escapeHtml(comment.text)}`;
  commentsContainer.appendChild(div);
  inputEl.value = '';
}async function deletePost(postId) {
  if (!confirm('Are you sure you want to delete this post?')) return;

  const res = await fetch(`/api/posts/${postId}`, {
    method: 'DELETE',
    headers: authHeaders()
  });

  const data = await res.json();

  if (!res.ok) {
    alert(data.error || 'Could not delete post');
    return;
  }

  loadFeed();
}

function previewPostImage() {
  const input = document.getElementById('post-image-input');
  const file = input.files[0];
  if (!file) return;
  selectedPostImage = file;

  const preview = document.getElementById('post-image-preview');
  const reader = new FileReader();
  reader.onload = (e) => { preview.innerHTML = `<img src="${e.target.result}" alt="">`; };
  reader.readAsDataURL(file);
}

function showPostError(msg) {
  const el = document.getElementById('post-error');
  el.textContent = msg;
  setTimeout(() => { el.textContent = ''; }, 4000);
}

async function createPost() {
  if (!selectedPostImage) return showPostError('Choose a photo first');
  const caption = document.getElementById('post-caption-input').value.trim();

  const formData = new FormData();
  formData.append('image', selectedPostImage);
  formData.append('caption', caption);

  const res = await fetch('/api/posts', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` }, // no Content-Type — the browser sets the multipart boundary
    body: formData
  });

  if (!res.ok) {
    const err = await res.json();
    return showPostError(err.error || 'Could not create post');
  }

  selectedPostImage = null;
  document.getElementById('post-image-preview').innerHTML = '<span>+ Add a photo</span>';
  document.getElementById('post-caption-input').value = '';
  document.getElementById('post-image-input').value = '';

  loadFeed();
}

// ---------- PROFILE (follow graph) ----------

async function viewProfile(userId) {
  switchView('profile');
  loadProfile(userId);
}

async function loadProfile(userId) {
  const res = await fetch(`/api/users/${userId}/profile`, { headers: authHeaders() });
  const profile = await res.json();

  const gridHtml = profile.posts.length
    ? profile.posts.map(p => `<div class="profile-grid-item"><img src="${p.imageUrl}" alt=""></div>`).join('')
    : '<p class="empty-feed">No posts yet.</p>';

  const actionHtml = profile.isMe
    ? `<button class="edit-bio-btn" onclick="editBio()">Edit bio</button>`
    : `<button class="follow-btn ${profile.isFollowing ? 'following' : ''}" onclick="toggleFollow('${profile.id}', this)">${profile.isFollowing ? 'Following' : 'Follow'}</button>`;

  document.getElementById('profile-content').innerHTML = `
    <div class="profile-header">
      <div class="profile-avatar" style="background:${profile.avatarColor}"></div>
      <div class="profile-info">
        <h2>${escapeHtml(profile.username)}</h2>
        <div class="profile-stats">
          <span><b>${profile.posts.length}</b> posts</span>
          <span><b>${profile.followerCount}</b> followers</span>
          <span><b>${profile.followingCount}</b> following</span>
        </div>
        ${profile.bio ? `<p class="profile-bio">${escapeHtml(profile.bio)}</p>` : ''}
        ${actionHtml}
      </div>
    </div>
    <div class="profile-grid">${gridHtml}</div>
  `;
}

async function toggleFollow(userId, btnEl) {
  const isFollowing = btnEl.classList.contains('following');
  const res = await fetch(`/api/users/${userId}/follow`, {
    method: isFollowing ? 'DELETE' : 'POST',
    headers: authHeaders()
  });
  const data = await res.json();
  btnEl.classList.toggle('following', data.following);
  btnEl.textContent = data.following ? 'Following' : 'Follow';
  loadProfile(userId); // refresh counts
}

function editBio() {
  const newBio = prompt('Update your bio (max 150 characters):');
  if (newBio === null) return;

  fetch('/api/users/me/bio', {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ bio: newBio })
  }).then(() => loadProfile(currentUser.id));
}

// ---------- HELPERS ----------

function authHeaders() {
  return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ---------- STARTUP ----------

document.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('message-input');
  if (input) {
    input.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMessage(); });
    input.addEventListener('input', () => {
      if (!activeChat) return;
      socket.emit('typing', { chatId: activeChat.id });
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => socket.emit('stop_typing', { chatId: activeChat.id }), 1500);
    });
  }

  const savedToken = localStorage.getItem('chatapp_token');
  const savedUser = localStorage.getItem('chatapp_user');
  if (savedToken && savedUser) {
    token = savedToken;
    currentUser = JSON.parse(savedUser);
    enterApp();
  }
});
