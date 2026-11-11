// Hellohub — messages: direct chats, groups and channels, all live.
'use strict';

const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🔥', '🎉', '👏'];
const chat = {
  id: null,        // chat currently open
  info: null,      // its details (members, pinned message)
  messages: [],
  replyTo: null,
  editing: null,
  file: null,
  typing: new Map(), // userId -> timeout
  filter: ''
};

async function loadChats() {
  const chats = await api('GET', '/chats').catch(() => null);
  if (chats) state.chats = chats;
  refreshBadges();
  renderChatList();
}

const chatAvatar = (c, size = 48) =>
  c.type === 'dm' ? avatar(c.peer || { displayName: c.name, accent: c.accent }, size)
    : c.avatar ? avatar({ avatar: c.avatar }, size)
    : `<span class="av group-av ${c.type}" style="width:${size}px;height:${size}px">${icon(c.type === 'channel' ? 'megaphone' : 'users')}</span>`;

function renderChatList() {
  const box = $('#chat-list');
  if (!box) return;
  const term = chat.filter.toLowerCase();
  const list = state.chats.filter((c) => !term || (c.name || '').toLowerCase().includes(term));
  box.innerHTML = list.length ? list.map((c) => `
    <a class="chat-row ${c.id === chat.id ? 'on' : ''}" href="#/chats/${c.id}">
      ${chatAvatar(c)}
      <div class="grow">
        <div class="chat-row-top"><b class="clamp1">${c.type === 'channel' ? icon('megaphone', 'tiny') : c.type === 'group' ? icon('users', 'tiny') : ''}${esc(c.name)}</b>
          <span class="muted small">${c.last ? timeAgo(c.last.createdAt) : ''}</span></div>
        <div class="chat-row-bottom"><span class="muted clamp1">${c.last
          ? `${c.last.senderId === state.me.id ? 'You: ' : c.type === 'group' ? esc(c.last.senderName.split(' ')[0]) + ': ' : ''}${esc(c.last.text)}`
          : 'No messages yet'}</span>${c.unread ? `<b class="badge">${c.unread > 99 ? '99+' : c.unread}</b>` : ''}</div>
      </div>
    </a>`).join('')
    : term ? '<p class="muted center pad">No chats match your search.</p>'
    : emptyState('chat', 'No chats yet', 'Start a conversation or join a public group.', '<button class="btn primary" data-act="new-chat">New chat</button>');
}

// ================= LAYOUT =================
async function viewChats(id) {
  if (!$('.chat-layout')) {
    view().innerHTML = `
    <div class="chat-layout">
      <aside class="chat-side">
        <header><h1>Messages</h1>
          <button class="icon-btn" data-act="discover-chats" aria-label="Find groups and channels">${icon('compass')}</button>
          <button class="icon-btn accent" data-act="new-chat" aria-label="New chat">${icon('edit')}</button></header>
        <div class="search-box sm">${icon('search')}<input type="search" placeholder="Search chats" data-input="chat-filter" autocomplete="off"></div>
        <div id="chat-list">${spinner}</div>
      </aside>
      <section class="chat-pane" id="chat-pane"></section>
    </div>`;
    chat.filter = '';
    chat.id = null;
    chat.info = null;
    loadChats();
  }
  $('.chat-layout').classList.toggle('has-open', !!id);
  if (id) openChat(id);
  else {
    chat.id = null;
    chat.info = null;
    $('#chat-pane').innerHTML = emptyState('chat', 'Your messages', 'Pick a chat on the left, or start a new one.', '<button class="btn primary" data-act="new-chat">New chat</button>');
    renderChatList();
  }
}
inputs['chat-filter'] = (el) => {
  chat.filter = el.value.trim();
  renderChatList();
};

function statusLine() {
  const c = chat.info;
  if (!c) return '';
  const typers = [...chat.typing.keys()].map((id) => (c.members.find((m) => m.id === id) || {}).displayName).filter(Boolean);
  if (typers.length) return `<span class="typing">${esc(c.type === 'dm' ? 'typing' : typers.map((n) => n.split(' ')[0]).join(', ') + (typers.length > 1 ? ' are typing' : ' is typing'))}<i></i><i></i><i></i></span>`;
  if (c.type === 'dm') {
    if (!c.peer) return '';
    if (state.online.has(c.peer.id)) return '<span class="online-text">online</span>';
    return c.peer.lastSeen ? `last seen ${timeAgo(c.peer.lastSeen)}${Date.now() - c.peer.lastSeen > 45000 ? ' ago' : ''}`.replace('now ago', 'just now') : 'offline';
  }
  return `${plural(c.memberCount, c.type === 'channel' ? 'subscriber' : 'member')}`;
}
const refreshStatus = () => {
  const s = $('#chat-status');
  if (s) s.innerHTML = statusLine();
};

async function openChat(id) {
  const pane = $('#chat-pane');
  const same = chat.id === id && chat.info;
  chat.id = id;
  if (!same) {
    chat.info = null;
    chat.messages = [];
    chat.replyTo = chat.editing = chat.file = null;
    chat.typing.clear();
    chat.noMore = false;
    pane.innerHTML = spinner;
  }
  renderChatList();
  const [info, messages] = await Promise.all([
    api('GET', `/chats/${id}`).catch(() => null),
    same ? Promise.resolve(chat.messages) : api('GET', `/chats/${id}/messages`).catch(() => [])
  ]);
  if (chat.id !== id || !$('#chat-pane')) return;
  if (!info) {
    pane.innerHTML = emptyState('chat', 'Chat not found', 'You may have left it, or it was deleted.', '<a class="btn primary" href="#/chats">Back to messages</a>');
    return;
  }
  chat.info = info;
  chat.messages = messages;
  if (!same) renderPane();
  else {
    renderPaneHead();
    renderMessages(false);
  }
  markRead();
}

function renderPaneHead() {
  const c = chat.info;
  const head = $('#chat-head');
  if (!head) return;
  const link = c.type === 'dm' && c.peer ? `href="#/u/${esc(c.peer.username)}"` : `href="#/chats/${c.id}" data-act="chat-info"`;
  head.innerHTML = `
    <a class="icon-btn back-btn" href="#/chats" aria-label="Back">${icon('back')}</a>
    <a class="chat-title" ${link}>${chatAvatar(c, 42)}<div><b class="clamp1">${esc(c.name)}</b><span class="muted small" id="chat-status">${statusLine()}</span></div></a>
    <button class="icon-btn" data-act="chat-info" aria-label="Chat details">${icon('info')}</button>`;
  const pin = $('#chat-pin');
  pin.hidden = !c.pinned;
  if (c.pinned) {
    pin.innerHTML = `${icon('pin')}<button class="grow clamp1" data-act="jump-msg" data-id="${c.pinned.id}"><b>Pinned</b> ${esc(c.pinned.text || (c.pinned.mediaType === 'video' ? 'Video' : 'Photo'))}</button>
      ${c.type === 'dm' || c.role !== 'member' ? `<button class="icon-btn" data-act="msg-pin" data-id="${c.pinned.id}" aria-label="Unpin">${icon('x')}</button>` : ''}`;
  }
}

function renderPane() {
  const c = chat.info;
  $('#chat-pane').innerHTML = `
    <header class="chat-head" id="chat-head"></header>
    <div class="chat-pin" id="chat-pin" hidden></div>
    <div class="msgs" id="msgs"></div>
    ${c.canPost ? `
    <div class="composer-bar">
      <div class="composer-note" id="composer-note" hidden></div>
      <form class="composer" data-form="send">
        <label class="icon-btn" aria-label="Attach a photo or video">${icon('image')}<input type="file" accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime" data-input="msg-file" hidden></label>
        <textarea name="text" rows="1" maxlength="4000" placeholder="Message" data-input="msg-text"></textarea>
        <button class="icon-btn send" type="submit" aria-label="Send">${icon('send')}</button>
      </form>
    </div>` : `<div class="composer-bar readonly">${icon('megaphone')} Only admins can post in this channel</div>`}`;
  renderPaneHead();
  renderMessages(true);
  const ta = $('.composer textarea');
  if (ta && innerWidth > 900) ta.focus();
}

function msgHtml(m, prev) {
  const mine = m.sender.id === state.me.id;
  const c = chat.info;
  const grouped = prev && prev.sender.id === m.sender.id && m.createdAt - prev.createdAt < 5 * 60000 && dayLabel(prev.createdAt) === dayLabel(m.createdAt);
  const day = !prev || dayLabel(prev.createdAt) !== dayLabel(m.createdAt) ? `<div class="day"><span>${dayLabel(m.createdAt)}</span></div>` : '';
  const showName = !mine && c.type === 'group' && !grouped;
  let seen = '';
  if (mine && c.type === 'dm' && !m.deleted) {
    const read = c.peer && c.peer.lastReadAt >= m.createdAt;
    seen = `<i class="tick ${read ? 'read' : ''}">${icon(read ? 'checks' : 'check')}</i>`;
  }
  const reactions = Object.entries(m.reactions || {});
  return `${day}
  <div class="msg ${mine ? 'mine' : ''} ${grouped ? 'grouped' : ''}" data-msg="${m.id}">
    ${!mine && c.type === 'group' ? `<a class="msg-av" href="#/u/${esc(m.sender.username)}">${grouped ? '' : avatar(m.sender, 30)}</a>` : ''}
    <div class="bubble-wrap">
      <div class="bubble ${m.deleted ? 'deleted' : ''} ${m.media && !m.text ? 'media-only' : ''}" ${m.deleted ? '' : `data-act="msg-menu" data-id="${m.id}" tabindex="0"`}>
        ${showName ? `<b class="msg-name" style="color:${esc(m.sender.accent)}">${esc(m.sender.displayName)}</b>` : ''}
        ${m.replyTo ? `<div class="quote"><b>${esc(m.replyTo.name)}</b><span class="clamp1">${esc(m.replyTo.text)}</span></div>` : ''}
        ${m.media ? (m.mediaType === 'video'
          ? `<video class="msg-media" src="${esc(m.media)}" controls playsinline preload="metadata"></video>`
          : `<img class="msg-media" src="${esc(m.media)}" alt="" loading="lazy" data-act="zoom" data-src="${esc(m.media)}">`) : ''}
        ${m.deleted ? '<span class="muted">Message deleted</span>' : m.text ? `<span class="msg-text">${rich(m.text)}</span>` : ''}
        <span class="msg-meta">${m.editedAt && !m.deleted ? 'edited · ' : ''}${clock(m.createdAt)}${seen}</span>
      </div>
      ${reactions.length ? `<div class="reacts">${reactions.map(([e, ids]) =>
        `<button class="${ids.includes(state.me.id) ? 'on' : ''}" data-act="react" data-id="${m.id}" data-emoji="${e}">${e} ${ids.length}</button>`).join('')}</div>` : ''}
    </div>
  </div>`;
}

function renderMessages(toBottom) {
  const box = $('#msgs');
  if (!box) return;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const c = chat.info;
  box.innerHTML =
    (chat.messages.length >= 40 && !chat.noMore ? `<button class="btn ghost sm older" data-act="older">Load earlier messages</button>` : '') +
    (chat.messages.length ? chat.messages.map((m, i) => msgHtml(m, chat.messages[i - 1])).join('')
      : emptyState(c.type === 'channel' ? 'megaphone' : 'chat', c.type === 'dm' ? `Say hello to ${c.name}` : 'No messages yet',
          c.type === 'channel' ? (c.canPost ? 'Post your first update to subscribers.' : 'Updates from this channel will appear here.') : 'Send the first message.'));
  if (toBottom || nearBottom) box.scrollTop = box.scrollHeight;
}
actions.older = async (el) => {
  const first = chat.messages[0];
  const older = await busy(el, () => api('GET', `/chats/${chat.id}/messages?before=${first.createdAt}`));
  if (!older) return;
  const box = $('#msgs');
  const before = box.scrollHeight;
  chat.noMore = older.length < 40;
  chat.messages = [...older, ...chat.messages];
  renderMessages(false);
  box.scrollTop = box.scrollHeight - before;
};

const markRead = debounce(() => {
  if (!chat.id || document.hidden || !location.hash.startsWith('#/chats/')) return;
  const c = state.chats.find((x) => x.id === chat.id);
  if (c && c.unread) {
    c.unread = 0;
    refreshBadges();
    renderChatList();
  }
  api('POST', `/chats/${chat.id}/read`).catch(() => {});
}, 300);
document.addEventListener('visibilitychange', () => !document.hidden && markRead());

// ================= SENDING =================
function renderNote() {
  const note = $('#composer-note');
  if (!note) return;
  const m = chat.editing || chat.replyTo;
  const parts = [];
  if (m) parts.push(`<div class="note-row">${icon(chat.editing ? 'edit' : 'reply')}<div class="grow clamp1"><b>${chat.editing ? 'Editing message' : 'Replying to ' + esc(m.sender.displayName)}</b> ${esc(m.text || 'Photo')}</div>
    <button class="icon-btn" data-act="note-clear" aria-label="Cancel">${icon('x')}</button></div>`);
  if (chat.file) parts.push(`<div class="note-row">${chat.file.info.type === 'video' ? `<video src="${chat.file.info.url}" muted></video>` : `<img src="${chat.file.info.url}" alt="">`}
    <div class="grow clamp1"><b>${chat.file.info.type === 'video' ? 'Video' : 'Photo'} attached</b> ${esc(chat.file.file.name)}</div>
    <button class="icon-btn" data-act="file-clear" aria-label="Remove attachment">${icon('x')}</button></div>`);
  note.hidden = !parts.length;
  note.innerHTML = parts.join('');
}
actions['note-clear'] = () => {
  if (chat.editing) $('.composer textarea').value = '';
  chat.editing = chat.replyTo = null;
  renderNote();
};
actions['file-clear'] = () => {
  chat.file = null;
  const f = $('.composer input[type=file]');
  if (f) f.value = '';
  renderNote();
};
inputs['msg-file'] = (el) => {
  const file = el.files[0];
  const info = checkFile(file);
  if (!info) return (el.value = '');
  chat.file = { file, info };
  chat.editing = null;
  renderNote();
  $('.composer textarea').focus();
};

let typingSent = 0;
inputs['msg-text'] = (el) => {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
  if (state.socket && Date.now() - typingSent > 2000 && el.value) {
    typingSent = Date.now();
    state.socket.emit('typing', { chatId: chat.id, typing: true });
  }
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && e.target.matches && e.target.matches('.composer textarea') && innerWidth > 700) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});

forms.send = async (form) => {
  const ta = form.text;
  const text = ta.value.trim();
  const btn = $('.send', form);
  if (chat.editing) {
    if (!text) return;
    const id = chat.editing.id;
    const ok = await busy(btn, () => api('PATCH', `/messages/${id}`, { text }));
    if (!ok) return;
    chat.editing = null;
  } else {
    if (!text && !chat.file) return;
    const fd = new FormData();
    fd.append('text', text);
    if (chat.replyTo) fd.append('replyToId', chat.replyTo.id);
    if (chat.file) fd.append('media', chat.file.file);
    const sent = await busy(btn, () => api('POST', `/chats/${chat.id}/messages`, fd));
    if (!sent) return;
    addMessage(sent);
    chat.replyTo = chat.file = null;
    const f = $('input[type=file]', form);
    if (f) f.value = '';
  }
  ta.value = '';
  ta.style.height = 'auto';
  typingSent = 0;
  if (state.socket) state.socket.emit('typing', { chatId: chat.id, typing: false });
  renderNote();
  ta.focus();
};

function addMessage(m) {
  if (m.chatId !== chat.id || chat.messages.some((x) => x.id === m.id)) return;
  chat.messages.push(m);
  renderMessages(m.sender.id === state.me.id);
}

// ================= MESSAGE ACTIONS =================
actions['msg-menu'] = (el, e) => {
  if (e.target.closest('a, video, [data-act="zoom"]')) return;
  const m = chat.messages.find((x) => x.id === el.dataset.id);
  if (!m) return;
  const c = chat.info;
  const mine = m.sender.id === state.me.id;
  const admin = c.type !== 'dm' && c.role !== 'member';
  openMenu(el, [
    { html: `<div class="emoji-row">${REACTIONS.map((r) => `<button data-act="react" data-id="${m.id}" data-emoji="${r}">${r}</button>`).join('')}</div>` },
    c.canPost && { icon: 'reply', label: 'Reply', run: () => { chat.replyTo = m; chat.editing = null; renderNote(); $('.composer textarea').focus(); } },
    m.text && { icon: 'copy', label: 'Copy text', run: () => copyText(m.text) },
    mine && m.text && { icon: 'edit', label: 'Edit', run: () => {
      chat.editing = m; chat.replyTo = null; chat.file = null;
      const ta = $('.composer textarea'); ta.value = m.text; renderNote(); ta.focus();
    } },
    (c.type === 'dm' || admin) && { icon: 'pin', label: m.pinned ? 'Unpin' : 'Pin', run: () => actions['msg-pin']({ dataset: { id: m.id } }) },
    (mine || admin) && { icon: 'trash', label: 'Delete', danger: true, run: async () => {
      if (await confirmBox('Delete this message?', 'It will be removed for everyone in the chat.', 'Delete')) attempt(() => api('DELETE', `/messages/${m.id}`));
    } }
  ]);
};
actions.react = (el) => {
  closeMenu();
  attempt(() => api('POST', `/messages/${el.dataset.id}/react`, { emoji: el.dataset.emoji }));
};
actions['msg-pin'] = (el) => attempt(() => api('POST', `/messages/${el.dataset.id}/pin`));
actions['jump-msg'] = (el) => {
  const node = $(`[data-msg="${el.dataset.id}"]`);
  if (!node) return toast('That message is further back. Load earlier messages to see it.');
  node.scrollIntoView({ block: 'center', behavior: 'smooth' });
  node.classList.add('flash');
  setTimeout(() => node.classList.remove('flash'), 1400);
};
actions.zoom = (el) => openModal(`<button class="icon-btn zoom-close" data-act="close-modal" aria-label="Close">${icon('x')}</button><img src="${esc(el.dataset.src)}" alt="">`, { cls: 'zoom' });

// ================= NEW CHAT / DISCOVER =================
actions.dm = async (el) => {
  const c = await busy(el, () => api('POST', '/chats/dm', { userId: el.dataset.id }));
  if (!c) return;
  closeAllModals();
  location.hash = `#/chats/${c.id}`;
};

let picked = new Map();
const pickedHtml = () => [...picked.values()].map((u) => `<button type="button" class="chip" data-act="unpick" data-id="${u.id}">${esc(u.displayName)} ${icon('x', 'tiny')}</button>`).join('');
function newChatModal(tab = 'dm') {
  closeAllModals();
  picked = new Map();
  const isRoom = tab !== 'dm';
  openModal(`
    ${modalHead('New chat')}
    <div class="tabs">
      <button class="${tab === 'dm' ? 'on' : ''}" data-act="new-chat-tab" data-tab="dm">Message</button>
      <button class="${tab === 'group' ? 'on' : ''}" data-act="new-chat-tab" data-tab="group">Group</button>
      <button class="${tab === 'channel' ? 'on' : ''}" data-act="new-chat-tab" data-tab="channel">Channel</button>
    </div>
    <form class="modal-body" data-form="create-room" data-type="${tab}">
      ${isRoom ? `
      <label>${tab === 'group' ? 'Group' : 'Channel'} name<input name="name" maxlength="60" required autofocus placeholder="${tab === 'group' ? 'Weekend plans' : 'My updates'}"></label>
      <label>Description <span class="muted">(optional)</span><input name="description" maxlength="300"></label>
      <label class="check"><input type="checkbox" name="isPublic"> <span><b>Public</b> — anyone can find and join it</span></label>
      <p class="muted small">${tab === 'group' ? 'Everyone in a group can send messages.' : 'In a channel only you and admins post; everyone else reads.'}</p>
      <div class="chips" id="picked"></div>` : ''}
      <div class="search-box sm">${icon('search')}<input type="search" placeholder="${isRoom ? 'Add people…' : 'Search people'}" data-input="people-search" data-mode="${isRoom ? 'pick' : 'dm'}" autocomplete="off" ${isRoom ? '' : 'autofocus'}></div>
      <div class="list" id="people-results"></div>
      ${isRoom ? `<button class="btn primary wide" type="submit">Create ${tab}</button>` : ''}
    </form>`);
  peopleSearch('', isRoom ? 'pick' : 'dm');
}
actions['new-chat'] = () => newChatModal('dm');
actions['new-chat-tab'] = (el) => newChatModal(el.dataset.tab);

async function peopleSearch(term, mode) {
  const users = await api('GET', term ? `/users/search?q=${encodeURIComponent(term)}` : '/users/suggested').catch(() => []);
  const box = $('#people-results');
  if (!box) return;
  const list = users.filter((u) => !u.isMe && !(chat.info && mode === 'add' && chat.info.members.some((m) => m.id === u.id)));
  box.innerHTML = list.length ? list.map((u) => `
    <div class="user-row">${avatar(u, 40)}<div class="grow"><div class="name">${esc(u.displayName)}</div><div class="muted small">@${esc(u.username)}</div></div>
      ${mode === 'dm' ? `<button type="button" class="btn sm primary" data-act="dm" data-id="${u.id}">Message</button>`
        : mode === 'add' ? `<button type="button" class="btn sm primary" data-act="add-member" data-id="${u.id}">Add</button>`
        : `<button type="button" class="btn sm ${picked.has(u.id) ? 'ghost' : 'primary'}" data-act="pick" data-id="${u.id}" data-name="${esc(u.displayName)}">${picked.has(u.id) ? 'Added' : 'Add'}</button>`}
    </div>`).join('')
    : `<p class="muted center pad">${term ? 'No one found.' : 'Search for someone by name or @username.'}</p>`;
}
inputs['people-search'] = debounce((el) => peopleSearch(el.value.trim(), el.dataset.mode));
actions.pick = (el) => {
  if (picked.has(el.dataset.id)) picked.delete(el.dataset.id);
  else picked.set(el.dataset.id, { id: el.dataset.id, displayName: el.dataset.name });
  el.textContent = picked.has(el.dataset.id) ? 'Added' : 'Add';
  el.classList.toggle('primary', !picked.has(el.dataset.id));
  el.classList.toggle('ghost', picked.has(el.dataset.id));
  $('#picked').innerHTML = pickedHtml();
};
actions.unpick = (el) => {
  picked.delete(el.dataset.id);
  $('#picked').innerHTML = pickedHtml();
  const b = $(`[data-act="pick"][data-id="${el.dataset.id}"]`);
  if (b) {
    b.textContent = 'Add';
    b.classList.add('primary');
    b.classList.remove('ghost');
  }
};
forms['create-room'] = async (form) => {
  if (form.dataset.type === 'dm') return;
  const body = {
    type: form.dataset.type,
    name: form.name.value,
    description: form.description.value,
    isPublic: String(form.isPublic.checked),
    memberIds: [...picked.keys()]
  };
  const c = await busy($('button[type=submit]', form), () => api('POST', '/chats', body));
  if (!c) return;
  closeModal(form);
  toast(`${c.type === 'group' ? 'Group' : 'Channel'} created`, 'good');
  await loadChats();
  location.hash = `#/chats/${c.id}`;
};

actions['discover-chats'] = () => {
  openModal(`${modalHead('Groups and channels')}
    <div class="modal-body"><div class="search-box sm">${icon('search')}<input type="search" placeholder="Search public groups and channels" data-input="discover-search" autocomplete="off" autofocus></div>
    <div class="list" id="discover-results">${spinner}</div></div>`);
  discoverSearch('');
};
async function discoverSearch(term) {
  const rooms = await api('GET', `/chats/discover?q=${encodeURIComponent(term)}`).catch(() => []);
  const box = $('#discover-results');
  if (!box) return;
  box.innerHTML = rooms.length ? rooms.map((r) => `
    <div class="user-row">${chatAvatar(r, 44)}<div class="grow"><div class="name">${esc(r.name)}</div>
      <div class="muted small clamp1">${r.type === 'channel' ? 'Channel' : 'Group'} · ${plural(r.memberCount, r.type === 'channel' ? 'subscriber' : 'member')}${r.description ? ' · ' + esc(r.description) : ''}</div></div>
      ${r.joined ? `<a class="btn sm ghost" href="#/chats/${r.id}" data-act="close-modal">Open</a>` : `<button class="btn sm primary" data-act="join-chat" data-id="${r.id}">Join</button>`}</div>`).join('')
    : '<p class="muted center pad">No public groups or channels found. Create one from New chat.</p>';
}
inputs['discover-search'] = debounce((el) => discoverSearch(el.value.trim()));
actions['join-chat'] = async (el) => {
  const c = await busy(el, () => api('POST', `/chats/${el.dataset.id}/join`));
  if (!c) return;
  closeAllModals();
  await loadChats();
  location.hash = `#/chats/${c.id}`;
};

// ================= CHAT DETAILS =================
actions['chat-info'] = () => {
  const c = chat.info;
  if (!c) return;
  if (c.type === 'dm') return c.peer && (location.hash = `#/u/${c.peer.username}`);
  const admin = c.role !== 'member';
  const owner = c.role === 'owner';
  closeAllModals();
  openModal(`
    ${modalHead(c.type === 'channel' ? 'Channel details' : 'Group details')}
    <div class="modal-body">
      <div class="room-head">${chatAvatar(c, 76)}<div><h2>${esc(c.name)}</h2>
        <p class="muted small">${c.isPublic ? 'Public' : 'Private'} ${c.type} · ${plural(c.memberCount, c.type === 'channel' ? 'subscriber' : 'member')}</p></div></div>
      ${c.description ? `<p>${rich(c.description)}</p>` : ''}
      ${admin ? `<details class="edit-room"><summary class="btn ghost sm">${icon('edit')} Edit</summary>
        <form data-form="edit-room">
          <label>Name<input name="name" maxlength="60" value="${esc(c.name)}" required></label>
          <label>Description<input name="description" maxlength="300" value="${esc(c.description)}"></label>
          <label>Picture<input type="file" name="media" accept="image/jpeg,image/png,image/gif,image/webp"></label>
          <label class="check"><input type="checkbox" name="isPublic" ${c.isPublic ? 'checked' : ''}> <span><b>Public</b> — anyone can find and join it</span></label>
          <button class="btn primary sm" type="submit">Save changes</button>
        </form></details>` : ''}
      <h3 class="section">${c.type === 'channel' ? 'Subscribers' : 'Members'}</h3>
      ${admin ? `<div class="search-box sm">${icon('search')}<input type="search" placeholder="Add people…" data-input="people-search" data-mode="add" autocomplete="off"></div><div class="list" id="people-results"></div>` : ''}
      <div class="list">${c.members.map((m) => `
        <div class="user-row"><a href="#/u/${esc(m.username)}" data-act="close-modal">${avatar(m, 40)}</a>
          <a class="grow" href="#/u/${esc(m.username)}" data-act="close-modal"><div class="name">${esc(m.displayName)}${m.id === state.me.id ? ' <span class="muted">(you)</span>' : ''}</div><div class="muted small">@${esc(m.username)}</div></a>
          ${m.role !== 'member' ? `<span class="pill">${m.role}</span>` : ''}
          ${m.id !== state.me.id && m.role !== 'owner' && (owner || (admin && m.role === 'member'))
            ? `<button class="icon-btn" data-act="member-menu" data-id="${m.id}" data-role="${m.role}" data-name="${esc(m.displayName)}" aria-label="Member options">${icon('more')}</button>` : ''}
        </div>`).join('')}</div>
      <div class="row-end pad-top">
        <button class="btn ghost" data-act="leave-chat">${icon('logout')} Leave</button>
        ${owner ? `<button class="btn danger" data-act="delete-chat">${icon('trash')} Delete ${c.type}</button>` : ''}
      </div>
    </div>`);
};
forms['edit-room'] = async (form) => {
  const fd = new FormData();
  fd.append('name', form.name.value);
  fd.append('description', form.description.value);
  fd.append('isPublic', String(form.isPublic.checked));
  if (form.media.files[0]) {
    if (!checkFile(form.media.files[0], { allowVideo: false })) return;
    fd.append('media', form.media.files[0]);
  }
  const ok = await busy($('button[type=submit]', form), () => api('PATCH', `/chats/${chat.id}`, fd));
  if (!ok) return;
  closeModal(form);
  toast('Saved', 'good');
};
actions['add-member'] = async (el) => {
  const ok = await busy(el, () => api('POST', `/chats/${chat.id}/members`, { userIds: [el.dataset.id] }));
  if (!ok) return;
  toast('Added', 'good');
  await openChat(chat.id);
  actions['chat-info']();
};
actions['member-menu'] = (el) => {
  const { id, role, name } = el.dataset;
  const refresh = async () => { await openChat(chat.id); actions['chat-info'](); };
  openMenu(el, [
    chat.info.role === 'owner' && {
      icon: 'user', label: role === 'admin' ? 'Remove admin role' : 'Make admin',
      run: async () => { if (await attempt(() => api('PATCH', `/chats/${chat.id}/members/${id}`, { role: role === 'admin' ? 'member' : 'admin' }))) refresh(); }
    },
    {
      icon: 'trash', label: 'Remove from chat', danger: true,
      run: async () => {
        if (!(await confirmBox(`Remove ${name}?`, 'They will no longer see this chat.', 'Remove'))) return;
        if (await attempt(() => api('DELETE', `/chats/${chat.id}/members/${id}`))) refresh();
      }
    }
  ]);
};
actions['leave-chat'] = async () => {
  if (!(await confirmBox(`Leave ${chat.info.name}?`, 'You will stop receiving its messages.', 'Leave'))) return;
  if (!(await attempt(() => api('POST', `/chats/${chat.id}/leave`)))) return;
  closeAllModals();
  location.hash = '#/chats';
  loadChats();
};
actions['delete-chat'] = async () => {
  if (!(await confirmBox(`Delete ${chat.info.name}?`, 'All messages will be removed for everyone. This cannot be undone.', 'Delete'))) return;
  if (!(await attempt(() => api('DELETE', `/chats/${chat.id}`)))) return;
  closeAllModals();
  location.hash = '#/chats';
  loadChats();
};

// ================= SHARE A POST INTO A CHAT =================
async function sharePost(postId) {
  if (!state.chats.length) await loadChats();
  const rooms = state.chats.filter((c) => c.canPost);
  openModal(`${modalHead('Send to')}<div class="modal-body list">${rooms.length ? rooms.map((c) => `
    <div class="user-row">${chatAvatar(c, 42)}<div class="grow name">${esc(c.name)}</div>
      <button class="btn sm primary" data-act="share-to" data-chat="${c.id}" data-post="${postId}">Send</button></div>`).join('')
    : '<p class="muted center pad">You have no chats yet. Start one from Messages.</p>'}</div>`);
}
actions['share-to'] = async (el) => {
  const fd = new FormData();
  fd.append('text', `${location.origin}/#/post/${el.dataset.post}`);
  const ok = await busy(el, () => api('POST', `/chats/${el.dataset.chat}/messages`, fd));
  if (!ok) return;
  el.textContent = 'Sent';
  el.disabled = true;
  el.classList.replace('primary', 'ghost');
};

// ================= LIVE UPDATES =================
function bindChatSocket(socket) {
  socket.on('message:new', (m) => {
    const open = m.chatId === chat.id && location.hash.startsWith('#/chats/');
    if (open) {
      addMessage(m);
      chat.typing.delete(m.sender.id);
      refreshStatus();
      markRead();
    } else if (m.sender.id !== state.me.id) {
      toast(`${m.sender.displayName}: ${m.text || (m.mediaType === 'video' ? 'sent a video' : 'sent a photo')}`.slice(0, 90));
    }
    loadChats();
  });
  socket.on('message:update', (m) => {
    if (m.chatId !== chat.id) return;
    const i = chat.messages.findIndex((x) => x.id === m.id);
    if (i < 0) return;
    chat.messages[i] = m;
    renderMessages(false);
    loadChats();
  });
  socket.on('chat:read', ({ chatId, userId, at }) => {
    if (chatId !== chat.id || !chat.info || userId === state.me.id) return;
    if (chat.info.peer && chat.info.peer.id === userId) {
      chat.info.peer.lastReadAt = at;
      renderMessages(false);
    }
  });
  socket.on('chat:update', ({ chatId }) => {
    loadChats();
    if (chatId === chat.id && location.hash.startsWith('#/chats/')) openChat(chatId);
  });
  socket.on('chat:removed', ({ chatId }) => {
    state.chats = state.chats.filter((c) => c.id !== chatId);
    refreshBadges();
    renderChatList();
    if (chatId === chat.id && location.hash.startsWith('#/chats/')) {
      closeAllModals();
      location.hash = '#/chats';
    }
  });
  socket.on('typing', ({ chatId, userId, typing }) => {
    if (chatId !== chat.id) return;
    clearTimeout(chat.typing.get(userId));
    if (typing) chat.typing.set(userId, setTimeout(() => { chat.typing.delete(userId); refreshStatus(); }, 4000));
    else chat.typing.delete(userId);
    refreshStatus();
  });
  socket.on('presence', ({ userId, online, lastSeen }) => {
    if (online) state.online.add(userId);
    else state.online.delete(userId);
    if (chat.info && chat.info.peer && chat.info.peer.id === userId) {
      if (lastSeen) chat.info.peer.lastSeen = lastSeen;
      refreshStatus();
    }
  });
}
